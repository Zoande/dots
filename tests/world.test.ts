import test from 'node:test';
import assert from 'node:assert/strict';
import { diskAtlas } from '../scripts/world/load';
import { playable, mix } from '../packages/world/types';
import { Navigator } from '../packages/navigation/route';
const a = await diskAtlas(),
  nav = new Navigator(a),
  empty = new Set<number>();
test('map identity, eligibility and corridor continuity', () => {
  assert.equal(a.world.provinces.length, 634);
  assert.equal(playable(a.world).length, 22);
  for (const c of a.world.crossings) {
    assert(a.clear(c.a, c.b, empty), c.name);
    const p = mix(c.a, c.b, 0.5);
    assert.notEqual(a.at(p), -1);
  }
});
test('routing preserves arbitrary endpoints and respects closed provinces', () => {
  const berlin = a.provinces.get(1)!.center,
    hamburg = a.provinces.get(0)!.center;
  const path = nav.route(berlin, hamburg, empty);
  assert.deepEqual(path.at(-1), hamburg);
  path.slice(1).forEach((p, i) => assert(a.clear(path[i], p, empty)));
  assert.throws(() => nav.route(berlin, hamburg, new Set([0])), /Reserved/);
  assert.throws(() => nav.route(berlin, [0, 0], empty));
});
