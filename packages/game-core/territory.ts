import type { Atlas } from '../world/atlas';
import { playable } from '../world/types';
import { RULES, type Game, type Garrison } from './model';
const period = (atlas: Atlas, id: number) =>
  (atlas.provinces.get(id)!.terrain === 'city' ? RULES.cityMs : RULES.landMs) /
  RULES.productionMultiplier;
export function seedGame(atlas: Atlas, now: number, seed = 23114): Game {
  const garrisons: Record<number, Garrison> = {};
  for (const p of atlas.world.provinces) {
    let hash = Math.imul(p.id ^ seed, 0x45d9f3b);
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    const min = p.terrain === 'city' ? 10 : p.terrain === 'mountain' ? 5 : 3;
    garrisons[p.id] = {
      owner: 0,
      count: min + ((hash >>> 0) % 6),
      damage: 0,
      next: null,
      generation: 0,
    };
  }
  return {
    format: 1,
    worldId: atlas.id,
    seed,
    time: now,
    nextArmy: 1,
    nextTroop: 1,
    seats: [],
    garrisons,
    armies: [],
  };
}
export function reservations(atlas: Atlas, game: { seats: { country: number }[] }) {
  const unclaimed = playable(atlas.world).filter(
    (c) => !game.seats.some((s) => s.country === c.id),
  );
  const blocked = new Set<number>();
  for (const c of unclaimed) {
    blocked.add(c.capital);
    for (const n of atlas.provinces.get(c.capital)!.neighbors) blocked.add(n);
  }
  for (const s of game.seats)
    blocked.delete(atlas.world.countries.find((c) => c.id === s.country)!.capital);
  return blocked;
}
export function claim(atlas: Atlas, game: Game, account: string, country: number) {
  const existing = game.seats.find((s) => s.account === account);
  if (existing?.country === country) return;
  if (existing) throw Error('Your country seat is permanent');
  const c = playable(atlas.world).find((c) => c.id === country);
  if (!c || game.seats.some((s) => s.country === country)) throw Error('Country is unavailable');
  game.seats.push({ account, country, eliminated: false });
  game.garrisons[c.capital] = {
    owner: country,
    count: RULES.initialTroops,
    damage: 0,
    generation: 1,
    next: game.time + period(atlas, c.capital),
  };
}
export function refreshTimer(atlas: Atlas, game: Game, id: number) {
  const g = game.garrisons[id];
  if (!g.owner || g.count >= RULES.productionCap) g.next = null;
  else g.next ??= game.time + period(atlas, id);
}
export function produce(atlas: Atlas, game: Game) {
  for (const p of atlas.world.provinces) {
    const g = game.garrisons[p.id];
    if (g.next === null || g.next > game.time) continue;
    const every = period(atlas, p.id),
      n = 1 + Math.floor((game.time - g.next) / every);
    g.count = Math.min(RULES.productionCap, g.count + n);
    g.next = g.count >= RULES.productionCap ? null : g.next + n * every;
  }
}
// A normal defender has two half-strength units, a mountain defender three.
// Residual damage stays on the front defender across every attacking order.
export function arrive(atlas: Atlas, game: Game, id: number, owner: number) {
  const g = game.garrisons[id];
  if (g.owner !== owner && g.count) {
    const hp = atlas.provinces.get(id)!.terrain === 'mountain' ? 3 : 2;
    g.damage += 2;
    if (g.damage >= hp) {
      g.count--;
      g.damage -= hp;
      if (!g.count) g.damage = 0;
    }
    refreshTimer(atlas, game, id);
    return 'loss';
  }
  const captured = g.owner !== owner;
  if (captured) {
    g.owner = owner;
    g.generation++;
    g.damage = 0;
    g.next = null;
  }
  g.count++;
  refreshTimer(atlas, game, id);
  return captured ? 'capture' : 'reinforce';
}
