import test from 'node:test';
import assert from 'node:assert/strict';
import { diskAtlas } from '../scripts/world/load';
import { Navigator } from '../packages/navigation/route';
import { seedGame, claim, reservations } from '../packages/game-core/territory';
import { issue } from '../packages/game-core/orders';
import { Simulation } from '../packages/game-core/simulation';
import { contact, clashes, type Sweep } from '../packages/game-core/collisions';
import { widthFor } from '../packages/game-core/formation';
import type { Point } from '../packages/world/types';
const atlas = await diskAtlas(),
  nav = new Navigator(atlas);
function setup() {
  const g = seedGame(atlas, 0);
  claim(atlas, g, 'alice', 1);
  return g;
}
test('emission conserves each troop and uses equal row assembly intervals', () => {
  const g = setup();
  const origin = atlas.provinces.get(1)!.center;
  const id = issue(nav, g, 1, {
    source: { kind: 'province', id: 1 },
    target: [origin[0] + 16, origin[1]],
    percent: 50,
    queue: false,
  });
  const a = g.armies[0];
  assert.equal(a.id, id);
  assert.equal(a.troops.length, 25);
  assert.equal(g.garrisons[1].count, 25);
  assert.equal(new Set(a.troops.map((t) => t.id)).size, 25);
  assert(widthFor(5000) > widthFor(50));
  assert(widthFor(50000) <= 100);
  const sim = new Simulation(nav, g);
  for (let i = 0; i < 150; i++) {
    sim.tick();
    for (const t of a.troops) assert(atlas.clear(t.p, t.p, reservations(atlas, g)));
  }
  assert(a.troops.some((t) => t.p[0] !== origin[0]));
  assert.equal(a.troops.length, 25);
});
test('swept collisions detect tunneling and ignore friendly spheres', () => {
  function sweep(id: number, owner: number, from: Point, to: Point) {
    return { troop: { id }, army: { owner }, from, to, start: 0 } as Sweep;
  }
  const a = sweep(1, 1, [0, 0], [12, 0]),
    b = sweep(2, 2, [12, 0], [0, 0]);
  assert(contact(a, b) < 0.5);
  assert.equal(contact(a, { ...b, fromHeight: 4, toHeight: 4 }), Infinity);
  assert.equal(clashes([a, b]).length, 1);
  b.army.owner = 1;
  assert.equal(clashes([a, b]).length, 0);
});
test('center attack and continuation draw only the surviving arrivals', () => {
  const g = setup(),
    origin = atlas.provinces.get(1)!.center;
  const near = atlas.provinces.get(
    atlas.provinces.get(1)!.neighbors.find((n) => !reservations(atlas, g).has(n))!,
  )!;
  const id = issue(nav, g, 1, {
    source: { kind: 'province', id: 1 },
    target: near.center,
    percent: 100,
    queue: false,
  });
  issue(nav, g, 1, { source: { kind: 'army', id }, target: origin, percent: 100, queue: true });
  const sim = new Simulation(nav, g);
  for (let i = 0; i < 20000 && g.armies.length; i++) sim.tick();
  assert.equal(g.garrisons[near.id].owner, 1);
  assert.equal(g.armies.length, 0);
  assert(g.garrisons[1].count > 20);
});
