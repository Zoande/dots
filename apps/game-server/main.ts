import { createServer, request } from 'node:http';
import { join } from 'node:path';
import { createGameSessionClient } from '@elitedevs-org/auth/game-ticket';
import sirv from 'sirv';
import { diskAtlas } from '../../scripts/world/load';
import { authPort, port, dataDir, gameAuthoritySecret, speed, zone } from '../server/config';
import { json, originOK } from '../server/http';
import { WorldStore } from './persistence';
import { Runtime } from './runtime';
import { gateway } from './gateway';
import { ticketApplication, worldTickets } from '../server/game-auth';
const atlas = await diskAtlas(),
  store = new WorldStore(join(dataDir, 'world.sqlite')),
  runtime = new Runtime(atlas, store, Date.now(), speed);
await runtime.recover(Date.now(), speed);
const files = sirv('dist', { single: true, etag: true });
const server = createServer((req, res) => {
  if (req.url?.startsWith('/internal/eliteauth/')) return json(res, 404, { error: 'Not found' });
  if (!originOK(req)) return json(res, 403, { error: 'Origin mismatch' });
  if (req.url === '/api/world')
    return json(res, 200, {
      world: atlas.id,
      seats: runtime.game.seats.map((s) => s.country),
      epoch: Date.now(),
      zone,
    });
  if (req.url === '/health')
    return json(res, 200, { ready: true, world: atlas.id, time: runtime.game.time });
  if (req.url?.startsWith('/api/')) {
    const upstream = request(
      {
        hostname: '127.0.0.1',
        port: authPort,
        path: req.url,
        method: req.method,
        headers: { ...req.headers, 'x-dots-peer': req.socket.remoteAddress ?? 'local' },
      },
      (reply) => {
        res.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.pipe(res);
      },
    );
    upstream.on('error', () => json(res, 503, { error: 'Account service is starting' }));
    req.pipe(upstream);
    return;
  }
  files(req, res);
});
const stop = gateway(
  server,
  runtime,
  worldTickets(atlas.id),
  createGameSessionClient({
    origin: 'http://127.0.0.1:' + authPort,
    application: ticketApplication,
    secret: gameAuthoritySecret(),
  }),
);
server.listen(port, process.env.HOST ?? '0.0.0.0', () =>
  console.log('Dots is listening on port ' + port),
);
function close() {
  stop();
  server.close();
  store.save(runtime.checkpoint);
  store.close();
  process.exit(0);
}
process.once('SIGTERM', close);
process.once('SIGINT', close);
