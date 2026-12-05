import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { diskAtlas } from '../world/load';
import { WorldStore } from '../../apps/game-server/persistence';
import { openDotsAuth } from '../../apps/auth-server/auth';
import { testServer } from './server';
import { battle } from './battle';
const { values } = parseArgs({
  options: {
    troops: { type: 'string', default: '5000' },
    advance: { type: 'string', default: '1800' },
    speed: { type: 'string', default: '20' },
  },
});
const count = Number(values.troops),
  seconds = Number(values.advance),
  speed = Number(values.speed);
if (
  !Number.isSafeInteger(count) ||
  count <= 0 ||
  !Number.isSafeInteger(seconds) ||
  seconds < 0 ||
  !Number.isFinite(speed) ||
  speed <= 0 ||
  speed > 86400
)
  throw Error('Check troop count, elapsed seconds and simulation speed');
const atlas = await diskAtlas(),
  password = randomBytes(12).toString('base64url');
const server = await testServer(async (directory) => {
  const { auth, close } = openDotsAuth(directory);
  let ids: [string, string];
  try {
    const blue = await auth.register({ username: 'Blue commander', password });
    const red = await auth.register({ username: 'Red commander', password });
    ids = [blue.account.id, red.account.id];
  } finally {
    close();
  }
  const sim = battle(atlas, count, 23114, ids);
  for (let i = 0; i < seconds; i++) sim.tick();
  const db = new WorldStore(join(directory, 'world.sqlite'));
  db.save({ game: sim.game, wall: Date.now(), speed });
  db.close();
}, speed);
console.log(
  'Local battle at ' +
    server.url +
    '\nSign in as Blue commander or Red commander.\nTemporary password: ' +
    password +
    '\nCtrl+C closes the test world.',
);
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  await server.close();
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
