import type { Atlas } from '../world/atlas';
import type { Point, Province } from '../world/types';
import { RULES } from './model';
import type { Sweep } from './collisions';
const size = 48;
export class CenterIndex {
  private bins = new Map<number, Province[]>();
  constructor(atlas: Atlas) {
    for (const p of atlas.world.provinces) {
      const key = Math.floor(p.center[1] / size) * 2048 + Math.floor(p.center[0] / size);
      const bin = this.bins.get(key) ?? [];
      bin.push(p);
      this.bins.set(key, bin);
    }
  }
  contacts(s: Sweep) {
    const hits: { id: number; time: number }[] = [],
      r = RULES.centerRadius;
    const min = (axis: number) => Math.floor((Math.min(s.from[axis], s.to[axis]) - r) / size);
    const max = (axis: number) => Math.floor((Math.max(s.from[axis], s.to[axis]) + r) / size);
    for (let y = min(1); y <= max(1); y++)
      for (let x = min(0); x <= max(0); x++)
        for (const p of this.bins.get(y * 2048 + x) ?? []) {
          const t = entry(s.from, s.to, p.center, r);
          if (t !== Infinity) hits.push({ id: p.id, time: s.start + (1 - s.start) * t });
        }
    return hits;
  }
}
function entry(a: Point, b: Point, c: Point, r: number) {
  const x = a[0] - c[0],
    y = a[1] - c[1],
    dx = b[0] - a[0],
    dy = b[1] - a[1];
  const q = x * x + y * y - r * r;
  if (q <= 0) return 0;
  const v = dx * dx + dy * dy,
    d = x * dx + y * dy,
    disc = d * d - v * q;
  if (!v || disc < 0) return Infinity;
  const t = (-d - Math.sqrt(disc)) / v;
  return t >= 0 && t <= 1 ? t : Infinity;
}
