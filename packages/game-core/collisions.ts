import { RULES, enemies, type Army, type Troop } from './model';
import { mix, type Point } from '../world/types';
export interface Sweep {
  troop: Troop;
  army: Army;
  from: Point;
  to: Point;
  start: number;
  fromHeight?: number;
  toHeight?: number;
}
export function contact(a: Sweep, b: Sweep) {
  const start = Math.max(a.start, b.start);
  const at = (s: Sweep) => mix(s.from, s.to, s.start === 1 ? 0 : (start - s.start) / (1 - s.start));
  const pa = at(a),
    pb = at(b),
    x = pa[0] - pb[0],
    y = pa[1] - pb[1];
  const vx = a.to[0] - b.to[0] - x,
    vy = a.to[1] - b.to[1] - y;
  const altitude = (s: Sweep) =>
    s.start === 1
      ? (s.toHeight ?? 0)
      : (s.fromHeight ?? 0) +
        (((s.toHeight ?? 0) - (s.fromHeight ?? 0)) * (start - s.start)) / (1 - s.start);
  const z = altitude(a) - altitude(b),
    vz = (a.toHeight ?? 0) - (b.toHeight ?? 0) - z;
  const c = x * x + y * y + z * z - (RULES.radius * 2) ** 2;
  if (c <= 0) return start;
  const v = vx * vx + vy * vy + vz * vz,
    d = x * vx + y * vy + z * vz,
    disc = d * d - v * c;
  if (v === 0 || disc < 0) return Infinity;
  const t = (-d - Math.sqrt(disc)) / v;
  return t >= 0 && t <= 1 ? start + t * (1 - start) : Infinity;
}
export function clashes(sweeps: Sweep[]) {
  if (!sweeps.some((s) => s.army.owner !== sweeps[0]?.army.owner)) return [];
  const grid = new Map<number, Map<number, Sweep[]>>(),
    pairs: { a: Sweep; b: Sweep; time: number }[] = [],
    cell = 8,
    r = RULES.radius;
  for (const s of sweeps) {
    const seen = new Set<Sweep>();
    for (
      let y = Math.floor((Math.min(s.from[1], s.to[1]) - r) / cell);
      y <= Math.floor((Math.max(s.from[1], s.to[1]) + r) / cell);
      y++
    )
      for (
        let x = Math.floor((Math.min(s.from[0], s.to[0]) - r) / cell);
        x <= Math.floor((Math.max(s.from[0], s.to[0]) + r) / cell);
        x++
      ) {
        const k = y * 2048 + x,
          bucket = grid.get(k) ?? new Map<number, Sweep[]>();
        for (const [owner, opponents] of bucket)
          if (enemies(s.army.owner, owner))
            for (const other of opponents) {
              if (seen.has(other)) continue;
              seen.add(other);
              const time = contact(s, other);
              if (Number.isFinite(time)) pairs.push({ a: other, b: s, time });
            }
        const friends = bucket.get(s.army.owner) ?? [];
        friends.push(s);
        bucket.set(s.army.owner, friends);
        grid.set(k, bucket);
      }
  }
  return pairs.sort(
    (p, q) => p.time - q.time || p.a.troop.id - q.a.troop.id || p.b.troop.id - q.b.troop.id,
  );
}
