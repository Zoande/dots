import { Atlas } from '../world/atlas';
import { DIRECTIONS, distance, mix, type Point } from '../world/types';
export const SPEED_MULTIPLIER = 50;
export const SPEED = 0.048 * SPEED_MULTIPLIER; // Map units per simulated second.
export function travelCost(atlas: Atlas, a: Point, b: Point) {
  const length = distance(a, b),
    steps = Math.max(1, Math.ceil(length / 12));
  let cost = 0,
    previous = atlas.height(a);
  for (let i = 1; i <= steps; i++) {
    const p = mix(a, b, i / steps),
      h = atlas.height(p);
    const mountain = atlas.provinces.get(atlas.at(p))?.terrain === 'mountain';
    cost +=
      (length / steps) * (1 + (mountain ? 0.2 : 0) + 0.55 * Math.min(1, h / 22)) +
      Math.max(0, h - previous) * 2;
    previous = h;
  }
  return cost;
}
export function eta(atlas: Atlas, path: Point[]) {
  return path.slice(1).reduce((s, p, i) => s + travelCost(atlas, path[i], p) / SPEED, 0);
}
class Frontier {
  items: { node: number; rank: number }[] = [];
  push(node: number, rank: number) {
    const item = { node, rank };
    let i = this.items.length;
    this.items.push(item);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent].rank <= rank) break;
      this.items[i] = this.items[parent];
      i = parent;
    }
    this.items[i] = item;
  }
  pop() {
    const root = this.items[0],
      last = this.items.pop()!;
    if (this.items.length) {
      let i = 0;
      while (i * 2 + 1 < this.items.length) {
        let j = i * 2 + 1;
        if (j + 1 < this.items.length && this.items[j + 1].rank < this.items[j].rank) j++;
        if (this.items[j].rank >= last.rank) break;
        this.items[i] = this.items[j];
        i = j;
      }
      this.items[i] = last;
    }
    return root.node;
  }
}
export class Navigator {
  private regions: Int32Array;
  constructor(readonly atlas: Atlas) {
    const { cols } = atlas.world,
      queue = new Int32Array(atlas.grid.length);
    this.regions = new Int32Array(queue.length);
    let region = 0;
    for (let root = 0; root < queue.length; root++) {
      if (this.regions[root] || atlas.grid[root] === -1) continue;
      this.regions[root] = ++region;
      let head = 0,
        tail = 1;
      queue[0] = root;
      while (head < tail) {
        const n = queue[head++];
        for (let dir = 0; dir < 8; dir++)
          if (atlas.links[n] & (1 << dir)) {
            const [dx, dy] = DIRECTIONS[dir],
              next = n + dy * cols + dx;
            if (!this.regions[next]) {
              this.regions[next] = region;
              queue[tail++] = next;
            }
          }
      }
    }
  }
  route(start: Point, end: Point, blocked: ReadonlySet<number>): Point[] {
    const a = this.atlas,
      w = a.world;
    for (const p of [start, end]) {
      if (a.at(p) === -1) throw Error('Water is impassable');
      if (blocked.has(a.at(p))) throw Error('Reserved starting territory');
    }
    if (a.clear(start, end, blocked)) return [start, end];
    const attach = (p: Point) => {
      const base = a.index(p),
        nodes: number[] = [];
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const n = base + dy * w.cols + dx;
          if (
            n >= 0 &&
            n < a.grid.length &&
            a.grid[n] !== -1 &&
            !blocked.has(a.grid[n]) &&
            a.clear(p, a.point(n), blocked)
          )
            nodes.push(n);
        }
      return nodes;
    };
    const goals = new Set(attach(end)),
      front = new Frontier(),
      parents = new Map<number, number>(),
      costs = new Map<number, number>(),
      done = new Set<number>();
    const reachableRegions = new Set([...goals].map((n) => this.regions[n]));
    for (const n of attach(start).filter((n) => reachableRegions.has(this.regions[n]))) {
      costs.set(n, distance(start, a.point(n)));
      front.push(n, costs.get(n)! + distance(a.point(n), end));
    }
    while (goals.size && front.items.length) {
      const n = front.pop();
      if (done.has(n)) continue;
      done.add(n);
      const p = a.point(n);
      if (goals.has(n)) {
        const path = [end, p];
        let k = n;
        while (parents.has(k)) {
          k = parents.get(k)!;
          path.push(a.point(k));
        }
        path.push(start);
        path.reverse();
        const smooth = [start];
        for (let i = 1; i < path.length - 1; i++)
          if (!a.clear(smooth[smooth.length - 1], path[i + 1], blocked)) smooth.push(path[i]);
        smooth.push(end);
        return smooth;
      }
      for (let dir = 0; dir < 8; dir++) {
        if (!(a.links[n] & (1 << dir)) || w.via[n * 8 + dir]?.some((id) => blocked.has(id)))
          continue;
        const [dx, dy] = DIRECTIONS[dir];
        const j = n + dy * w.cols + dx;
        if (
          j < 0 ||
          j >= a.grid.length ||
          a.grid[j] === -1 ||
          blocked.has(a.grid[j]) ||
          done.has(j)
        )
          continue;
        const q = a.point(j),
          next = costs.get(n)! + travelCost(a, p, q);
        if (next >= (costs.get(j) ?? Infinity)) continue;
        parents.set(j, n);
        costs.set(j, next);
        front.push(j, next + distance(q, end));
      }
    }
    throw Error('No land route to this destination');
  }
}
