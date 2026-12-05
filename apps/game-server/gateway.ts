import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'node:http';
import { command, type Packet } from '../../packages/protocol';
import { watchGameSession, type createGameTickets } from '@elitedevs-org/auth/game-ticket';
import type { SessionAuthority } from '@elitedevs-org/auth';
import { claim } from '../../packages/game-core/territory';
import { issue } from '../../packages/game-core/orders';
import type { Impact } from '../../packages/game-core/model';
import { RateLimiter } from './rate-limit';
import { originOK } from '../server/http';
import { zone } from '../server/config';
import type { Runtime } from './runtime';
import { Publisher, snapshot } from './publisher';
export function gateway(
  server: Server,
  runtime: Runtime,
  tickets: ReturnType<typeof createGameTickets>,
  isSessionActive: (reference: SessionAuthority) => boolean | Promise<boolean>,
) {
  const ws = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  const pub = new Publisher(),
    clients = new Map<WebSocket, string>(),
    throttle = new RateLimiter(60, 60_000);
  pub.delta(runtime.game, [], runtime.checkpoint.wall);
  function broadcast(events: Impact[]) {
    const payload = JSON.stringify(pub.delta(runtime.game, events, runtime.checkpoint.wall));
    for (const socket of clients.keys())
      if (socket.readyState === WebSocket.OPEN) {
        if (socket.bufferedAmount > 4_000_000) socket.close(1013, 'Reconnect to synchronize');
        else socket.send(payload);
      }
  }
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/play') return;
    if (!originOK(req)) {
      socket.destroy();
      return;
    }
    ws.handleUpgrade(req, socket, head, (connection) => ws.emit('connection', connection));
  });
  ws.on('connection', (socket) => {
    const send = (packet: Packet) => socket.send(JSON.stringify(packet));
    const baseline = (account: string) =>
      send({
        type: 'baseline',
        revision: pub.revision,
        world: runtime.atlas.id,
        country: runtime.game.seats.find((s) => s.account === account)?.country ?? null,
        state: snapshot(runtime.game),
        speed: runtime.checkpoint.speed,
        zone,
        epoch: Date.now(),
        anchorWall: runtime.checkpoint.wall,
      });
    const deadline = setTimeout(() => socket.close(1008, 'Ticket required'), 8000);
    let authenticating = false;
    let stopWatching: (() => void) | undefined;
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      clearTimeout(deadline);
      stopWatching?.();
      clients.delete(socket);
    });
    socket.on('message', async (raw) => {
      if (socket.readyState !== WebSocket.OPEN || authenticating) return;
      let key: string | undefined;
      try {
        const input = JSON.parse(raw.toString()),
          account = clients.get(socket);
        if (!account) {
          if (
            input.type !== 'hello' ||
            input.world !== runtime.atlas.id ||
            typeof input.ticket !== 'string'
          )
            throw Error('World or ticket mismatch');
          authenticating = true;
          const claims = await tickets.accept(input.ticket, {
            replay: { consume: (key, expiry, now) => runtime.store.consume(key, expiry, now) },
            isSessionActive,
          });
          if (socket.readyState !== WebSocket.OPEN) return;
          clients.set(socket, claims.accountId);
          stopWatching = watchGameSession(claims, isSessionActive, () => {
            clients.delete(socket);
            socket.close(4401, 'Session ended');
          });
          clearTimeout(deadline);
          baseline(claims.accountId);
          return;
        }
        if (!throttle.consume(account)) throw Error('Too many commands');
        const cmd = command.parse(input);
        if (cmd.type === 'sync') {
          baseline(account);
          return;
        }
        key = cmd.key;
        const prior = runtime.store.receipt(account, key);
        if (prior) {
          send(prior);
          return;
        }
        const { complete, events } = runtime.advance(Date.now());
        if (!complete) throw Error('World is catching up. Try again shortly.');
        const ack: Extract<Packet, { type: 'ack' }> = { type: 'ack', key };
        if (cmd.type === 'claim') {
          claim(runtime.atlas, runtime.game, account, cmd.country);
          ack.country = cmd.country;
        } else {
          const seat = runtime.game.seats.find((s) => s.account === account);
          if (!seat || seat.eliminated) throw Error('Select an available country to play');
          ack.army = issue(runtime.sim.nav, runtime.game, seat.country, cmd.order);
        }
        // If durability fails, terminate before publishing an uncommitted command.
        try {
          runtime.store.save(runtime.checkpoint, account, ack);
        } catch (e) {
          console.error(e);
          process.exit(1);
        }
        broadcast(events);
        send(ack);
        if (cmd.type === 'claim') baseline(account);
      } catch (e) {
        const error = e instanceof Error ? e.message : 'Invalid command';
        if (key) send({ type: 'ack', key, error });
        else socket.close(1008, error.slice(0, 100));
      } finally {
        authenticating = false;
      }
    });
  });
  let pending: Impact[] = [],
    lastPublish = 0,
    stopped = false,
    pulse: ReturnType<typeof setTimeout>;
  function step() {
    if (stopped) return;
    const now = Date.now(),
      result = runtime.advance(now, 18);
    pending.push(...result.events);
    if (now - lastPublish >= 1000) {
      broadcast(pending);
      pending = [];
      lastPublish = now;
    }
    pulse = setTimeout(step, result.complete ? 100 : 0);
  }
  step();
  const save = setInterval(() => {
    runtime.store.save(runtime.checkpoint);
    throttle.cleanup();
  }, 15000);
  return () => {
    stopped = true;
    clearTimeout(pulse);
    clearInterval(save);
    for (const socket of ws.clients) socket.terminate();
    ws.close();
  };
}
