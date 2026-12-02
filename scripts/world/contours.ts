import type { Point } from '../../packages/world/types';
// A chamfer distance transform of the land mask gives smooth, reproducible
// offshore depth contours. These lines are cartographic, never navigable.
export function marineContours(grid: Int16Array, cols: number, rows: number, cell: number) {
  const stride = 2,
    w = Math.floor(cols / stride),
    h = Math.floor(rows / stride);
  const field = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      field[y * w + x] = grid[y * stride * cols + x * stride] === -1 ? 1e6 : 0;
  for (const direction of [1, -1]) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = direction === 1 ? i : w - 1 - i,
          y = direction === 1 ? j : h - 1 - j,
          n = y * w + x;
        for (const [a, b, d] of [
          [-1, 0, 1],
          [0, -1, 1],
          [-1, -1, 1.414],
          [1, -1, 1.414],
        ]) {
          const u = x + a * direction,
            v = y + b * direction;
          if (u >= 0 && u < w && v >= 0 && v < h)
            field[n] = Math.min(field[n], field[v * w + u] + d);
        }
      }
  }
  const lines: Point[][] = [];
  for (const level of [1.5, 3.8, 7.8]) {
    const edges = new Map<string, Set<string>>(),
      positions = new Map<string, Point>();
    for (let y = 0; y < h - 1; y++)
      for (let x = 0; x < w - 1; x++) {
        const corners: Point[] = [
            [x, y],
            [x + 1, y],
            [x + 1, y + 1],
            [x, y + 1],
          ],
          ends: string[] = [];
        for (let k = 0; k < 4; k++) {
          const a = corners[k],
            b = corners[(k + 1) % 4],
            v = field[a[1] * w + a[0]],
            u = field[b[1] * w + b[0]];
          if (v < level === u < level) continue;
          const t = (level - v) / (u - v);
          const p: Point = [
            Math.round((a[0] + (b[0] - a[0]) * t) * stride * cell + cell / 2),
            Math.round((a[1] + (b[1] - a[1]) * t) * stride * cell + cell / 2),
          ];
          const key = p.join(',');
          positions.set(key, p);
          ends.push(key);
        }
        for (let k = 1; k < ends.length; k += 2) {
          const a = ends[k - 1],
            b = ends[k];
          if (a === b) continue;
          for (const [from, to] of [
            [a, b],
            [b, a],
          ]) {
            if (!edges.has(from)) edges.set(from, new Set());
            edges.get(from)!.add(to);
          }
        }
      }
    for (const start of edges.keys())
      while (edges.get(start)!.size) {
        const path = [positions.get(start)!];
        let here = start;
        while (edges.get(here)?.size) {
          const next = edges.get(here)!.values().next().value!;
          edges.get(here)!.delete(next);
          edges.get(next)!.delete(here);
          path.push(positions.get(next)!);
          here = next;
        }
        if (path.length > 2) lines.push(path);
      }
  }
  return lines;
}
