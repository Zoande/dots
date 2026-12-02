import test from 'node:test';
import assert from 'node:assert/strict';
import { diskAtlas } from '../scripts/world/load';
import {
  seedGame,
  claim,
  produce,
  reservations,
  arrive,
  refreshTimer,
} from '../packages/game-core/territory';
const atlas = await diskAtlas();
test('permanent seat, reservations and offline production threshold', () => {
  const g = seedGame(atlas, 0);
  assert(reservations(atlas, g).has(1));
  claim(atlas, g, 'alice', 1);
  assert(!reservations(atlas, g).has(1));
  assert.equal(g.garrisons[1].count, 50);
  assert.throws(() => claim(atlas, g, 'alice', 2));
  g.time += 10 * 86400000;
  produce(atlas, g);
  assert.equal(g.garrisons[1].count, 100);
  arrive(atlas, g, 1, 1);
  assert.equal(g.garrisons[1].count, 101);
  g.garrisons[1].count = 99;
  refreshTimer(atlas, g, 1);
  assert.equal(g.garrisons[1].next, g.time + 1800000);
  assert.equal(Object.values(g.garrisons).filter((p) => p.owner).length, 1);
});
test('mountain defenders require precise damage and a living occupier', () => {
  const g = seedGame(atlas, 0),
    id = atlas.world.provinces.find((p) => p.terrain === 'mountain')!.id;
  g.garrisons[id].count = 10;
  for (let i = 0; i < 15; i++) assert.equal(arrive(atlas, g, id, 2), 'loss');
  assert.equal(g.garrisons[id].owner, 0);
  assert.equal(g.garrisons[id].count, 0);
  assert.equal(arrive(atlas, g, id, 2), 'capture');
  assert.equal(g.garrisons[id].count, 1);
});
