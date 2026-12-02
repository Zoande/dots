import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { testServer } from './server';
import { diskAtlas } from '../world/load';
import { playable, type Point } from '../../packages/world/types';
import type { Command, Packet } from '../../packages/protocol';
const world = await diskAtlas(),
  server = await testServer(),
  countries = playable(world.world);
class Peer {
  packets: Packet[] = [];
  cursor = 0;
  constructor(readonly socket: WebSocket) {
    socket.on('message', (buffer) => {
      this.packets.push(JSON.parse(buffer.toString()));
    });
  }
  async next<T extends Packet['type']>(
    type: T,
    match: (p: Extract<Packet, { type: T }>) => boolean = () => true,
  ) {
    const end = Date.now() + 15000;
    while (Date.now() < end) {
      while (this.cursor < this.packets.length) {
        const packet = this.packets[this.cursor++];
        if (packet.type === type && match(packet as Extract<Packet, { type: T }>))
          return packet as Extract<Packet, { type: T }>;
      }
      await new Promise((r) => setTimeout(r, 10));
    }
    throw Error('Timed out waiting for ' + type);
  }
  send(cmd: Command) {
    this.socket.send(JSON.stringify(cmd));
  }
}
const peers: Peer[] = [];
async function open(index: number) {
  const call = (route: string, data: unknown, cookie = '') =>
    fetch(server.url + '/api/' + route, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(data),
    });
  const r = await call('register', {
    username: 'Surveyor ' + index,
    password: 'test-password-only',
  });
  assert.equal(r.status, 200);
  const cookie = r.headers.get('set-cookie')!.split(';')[0],
    ticket = await (await call('ticket', {}, cookie)).json();
  const socket = new WebSocket(server.url.replace('http', 'ws') + '/play'),
    peer = new Peer(socket);
  peers.push(peer);
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'hello', world: world.id, ...ticket }));
  await peer.next('baseline');
  return peer;
}
try {
  const clients = await Promise.all(countries.map((_, i) => open(i)));
  const claims = await Promise.all(
    clients.map(async (p, i) => {
      const key = randomUUID();
      p.send({ type: 'claim', key, country: countries[i].id });
      const ack = await p.next('ack', (packet) => packet.key === key);
      assert.equal(ack.country, countries[i].id);
      return ack;
    }),
  );
  assert.equal(claims.length, countries.length);
  const armyIds = await Promise.all(
    clients.map(async (p, i) => {
      const id = countries[i].capital,
        center = world.provinces.get(id)!.center;
      const targets: Point[] = [
        [16, 0],
        [-16, 0],
        [0, 16],
        [0, -16],
      ].map(([x, y]) => [center[0] + x, center[1] + y]);
      const target = targets.find((v) => world.at(v) === id && world.clear(center, v, new Set()))!;
      assert(target, 'Expected a safe deployment coordinate at ' + countries[i].name);
      const cmd: Command = {
        type: 'order',
        key: randomUUID(),
        order: { source: { kind: 'province', id }, target, percent: 50, queue: false },
      };
      p.send(cmd);
      const ack = await p.next('ack', (a) => a.key === cmd.key);
      assert(ack.army, ack.error);
      p.send(cmd);
      assert.deepEqual(await p.next('ack', (a) => a.key === cmd.key), ack);
      return ack.army;
    }),
  );
  assert.equal(new Set(armyIds).size, countries.length);
  const snapshots = await Promise.all(
    clients.map(async (p) => {
      p.send({ type: 'sync' });
      return (await p.next('baseline')).state;
    }),
  );
  for (const s of snapshots) {
    assert.equal(s.seats.length, countries.length);
    assert.equal(s.armies.length, countries.length);
    for (const c of countries) assert.equal(s.garrisons[c.capital].count, 25);
    assert.equal(
      new Set(s.armies.flatMap((a) => a.troops.map((t) => t.id))).size,
      25 * countries.length,
    );
  }
  const steady = await clients[0].next(
    'delta',
    (p) => !p.add.length && !Object.keys(p.garrisons).length,
  );
  console.log(
    countries.length +
      ' concurrent country seats, ' +
      armyIds.length +
      ' idempotent deployments, ' +
      25 * countries.length +
      ' unique troops, ' +
      Buffer.byteLength(JSON.stringify(steady)) +
      ' bytes in a steady-state update.',
  );
} finally {
  for (const p of peers) p.socket.terminate();
  await server.close();
}
