import test from 'node:test';
import assert from 'node:assert/strict';
import { diskAtlas } from '../scripts/world/load';
import { Navigator } from '../packages/navigation/route';
import { seedGame, claim } from '../packages/game-core/territory';
import { Simulation } from '../packages/game-core/simulation';
import { columns, makeTrack } from '../packages/game-core/formation';
import { issue } from '../packages/game-core/orders';
import type { Point } from '../packages/world/types';
const atlas = await diskAtlas(),
  nav = new Navigator(atlas),
  empty = new Set<number>();
test('Danish and intercontinental passages carry individually legal flanks', () => {
  for (const b of atlas.world.crossings) {
    const p = atlas.provinces.get(b.provinces[0])!,
      q = atlas.provinces.get(b.provinces[1])!,
      path = nav.route(p.center, q.center, empty);
    for (const track of columns(nav, path, 31, empty, true)) {
      for (let i = 1; i < track.points.length; i++)
        assert(
          atlas.clear(track.points[i - 1], track.points[i], empty),
          b.name + ' column cuts through water',
        );
    }
  }
  assert.throws(
    () => nav.route(atlas.provinces.get(55)!.center, atlas.provinces.get(27)!.center, empty),
    /No land route/,
  );
});
test('attrition selects an exposed troop; fractional minutes survive new commands', () => {
  const g = seedGame(atlas, 0);
  claim(atlas, g, 'A', 1);
  claim(atlas, g, 'B', 2);
  const sim = new Simulation(nav, g),
    home = atlas.provinces.get(1)!.center;
  issue(nav, g, 1, {
    source: { kind: 'province', id: 1 },
    target: [home[0] + 16, home[1]],
    percent: 4,
    queue: false,
  });
  const a = g.armies[0],
    p = atlas.provinces.get(27)!.center,
    hostile: Point = [p[0] + 12, p[1]];
  const friendly: Point = [home[0] + 12, home[1]];
  a.tracks = [makeTrack(atlas, [friendly, friendly]), makeTrack(atlas, [hostile, hostile])];
  a.troops.forEach((t, i) => {
    t.track = i;
    t.born = 0;
    t.release = 0;
    t.p = a.tracks[i].points[0];
  });
  const friendlyId = a.troops[0].id;
  a.exposure = 59000;
  sim.tick();
  assert.deepEqual(
    a.troops.map((t) => t.id),
    [friendlyId],
  );
  assert.equal(a.exposure, 0);
  a.exposure = 31500;
  issue(nav, g, 1, {
    source: { kind: 'army', id: a.id },
    target: [home[0] + 18, home[1]],
    percent: 100,
    queue: false,
  });
  assert.equal(g.armies[0].exposure, 31500);
  assert.equal(g.armies[0].troops[0].id, friendlyId);
});
test('losing a capital leaves pending troops alive and the last casualty eliminates the country', () => {
  const g = seedGame(atlas, 0);
  claim(atlas, g, 'A', 1);
  const home = atlas.provinces.get(1)!.center;
  issue(nav, g, 1, {
    source: { kind: 'province', id: 1 },
    target: [home[0] + 16, home[1]],
    percent: 100,
    queue: false,
  });
  g.garrisons[1].owner = 2;
  g.garrisons[1].count = 200;
  const sim = new Simulation(nav, g);
  sim.tick();
  assert.equal(g.seats[0].eliminated, false);
  for (let i = 0; i < 1000 && g.armies.length; i++) sim.tick();
  assert.equal(g.seats[0].eliminated, true);
  assert.throws(() => claim(atlas, g, 'A', 2));
});
