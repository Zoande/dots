import type { Point, World } from './types';
export function inside(p: Point, ring: Point[]) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x, y] = ring[i],
      [u, v] = ring[j];
    if (y > p[1] !== v > p[1] && p[0] < x + ((u - x) * (p[1] - y)) / (v - y)) hit = !hit;
  }
  return hit;
}
type Edge = { a: Point; b: Point };
export const WATER = -1,
  BRIDGE = -2;
const bucketSize = 16;
const key = (x: number, y: number) => y * 2048 + x;
function register<T>(bins: Map<number, T[]>, points: Point[], item: T) {
  const x = points.map((p) => p[0]),
    y = points.map((p) => p[1]);
  for (
    let j = Math.floor(Math.min(...y) / bucketSize);
    j <= Math.floor(Math.max(...y) / bucketSize);
    j++
  )
    for (
      let i = Math.floor(Math.min(...x) / bucketSize);
      i <= Math.floor(Math.max(...x) / bucketSize);
      i++
    ) {
      const k = key(i, j);
      if (!bins.has(k)) bins.set(k, []);
      bins.get(k)!.push(item);
    }
}
export class Geography {
  private shapes = new Map<number, { id: number; ring: Point[] }[]>();
  private edges = new Map<number, Edge[]>();
  readonly provinces;
  constructor(readonly world: World) {
    this.provinces = new Map(world.provinces.map((p) => [p.id, p]));
    for (const p of world.provinces)
      for (const ring of p.rings) register(this.shapes, ring, { id: p.id, ring });
    for (const b of world.crossings) register(this.shapes, b.ring, { id: BRIDGE, ring: b.ring });
    const add = (a: Point, b: Point) => register(this.edges, [a, b], { a, b });
    for (const border of world.borders)
      for (let i = 1; i < border.line.length; i++) add(border.line[i - 1], border.line[i]);
    for (const b of world.crossings)
      b.ring.forEach((p, i) => add(p, b.ring[(i + 1) % b.ring.length]));
  }
  at(p: Point) {
    const shapes = this.shapes.get(
      key(Math.floor(p[0] / bucketSize), Math.floor(p[1] / bucketSize)),
    );
    return shapes?.find((s) => inside(p, s.ring))?.id ?? WATER;
  }
  // Split at every intersected political/coast/corridor edge. Testing open
  // intervals catches even a channel much narrower than a navigation cell.
  clear(a: Point, b: Point, blocked: ReadonlySet<number>, crossed?: Set<number>) {
    const allowed = (p: Point) => {
      const id = this.at(p);
      crossed?.add(id);
      return id !== WATER && !blocked.has(id);
    };
    if (!allowed(a) || !allowed(b)) return false;
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      cuts = [0, 1];
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (bucketSize / 2)));
    const bins = new Set<number>();
    for (let i = 1; i <= steps; i++) {
      const prev = (i - 1) / steps,
        next = i / steps;
      const x0 = Math.floor((a[0] + dx * prev) / bucketSize),
        x1 = Math.floor((a[0] + dx * next) / bucketSize);
      const y0 = Math.floor((a[1] + dy * prev) / bucketSize),
        y1 = Math.floor((a[1] + dy * next) / bucketSize);
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) bins.add(key(x, y));
    }
    const seen = new Set<Edge>();
    for (const bucket of bins)
      for (const e of this.edges.get(bucket) ?? []) {
        if (seen.has(e)) continue;
        seen.add(e);
        const ex = e.b[0] - e.a[0],
          ey = e.b[1] - e.a[1],
          den = dx * ey - dy * ex;
        if (!den) continue;
        const ox = e.a[0] - a[0],
          oy = e.a[1] - a[1],
          t = (ox * ey - oy * ex) / den,
          u = (ox * dy - oy * dx) / den;
        if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
      }
    cuts.sort((x, y) => x - y);
    return cuts.every(
      (v, i) =>
        !i ||
        v - cuts[i - 1] < 1e-10 ||
        allowed([a[0] + (dx * (v + cuts[i - 1])) / 2, a[1] + (dy * (v + cuts[i - 1])) / 2]),
    );
  }
}
