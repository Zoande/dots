import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { diskAtlas } from '../world/load';
import { battle } from './battle';
const { values } = parseArgs({
  options: {
    troops: { type: 'string', default: '5000' },
    seconds: { type: 'string', default: '600' },
    seed: { type: 'string', default: '23114' },
  },
});
const count = Number(values.troops),
  seconds = Number(values.seconds);
if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(seconds) || seconds < 1)
  throw Error('Use positive integral troop counts and seconds');
const atlas = await diskAtlas(),
  sim = battle(atlas, count, Number(values.seed)),
  game = sim.game;
let clashes = 0,
  peak = 0;
const start = performance.now();
for (let i = 0; i < seconds; i++) {
  const events = sim.tick();
  clashes += events.filter((e) => e.kind === 'clash').length;
  const active = game.armies.reduce(
    (sum, a) => sum + a.troops.filter((t) => t.status !== 'pending').length,
    0,
  );
  peak = Math.max(peak, active);
}
for (const a of game.armies) for (const t of a.troops) assert.notEqual(atlas.at(t.p), -1);
const time = performance.now() - start;
console.log(
  JSON.stringify(
    {
      troopsPerSide: count,
      simulatedSeconds: seconds,
      peakEmitted: peak,
      combatEvents: clashes,
      wallSeconds: +(time / 1000).toFixed(2),
      millisecondsPerTick: +(time / seconds).toFixed(2),
    },
    null,
    2,
  ),
);
