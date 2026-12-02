import type { Atlas } from '../../packages/world/atlas';
import type { Point } from '../../packages/world/types';
import { Navigator } from '../../packages/navigation/route';
import { seedGame, claim } from '../../packages/game-core/territory';
import { Simulation } from '../../packages/game-core/simulation';
import { issue } from '../../packages/game-core/orders';
export function battle(atlas: Atlas, count: number, seed: number, accounts = ['blue', 'red']) {
  const game = seedGame(atlas, 0, seed),
    nav = new Navigator(atlas),
    sim = new Simulation(nav, game);
  claim(atlas, game, accounts[0], 2);
  claim(atlas, game, accounts[1], 1);
  const paris = atlas.provinces.get(27)!,
    other = atlas.provinces.get(paris.neighbors[0])!;
  game.garrisons[other.id].owner = 1;
  for (const [id, owner, target] of [
    [27, 2, other.center],
    [other.id, 1, paris.center],
  ] as [number, number, Point][]) {
    game.garrisons[id].count = count;
    issue(nav, game, owner, {
      source: { kind: 'province', id },
      target,
      percent: 100,
      queue: false,
    });
  }
  return sim;
}
