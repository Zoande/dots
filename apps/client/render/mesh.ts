import earcut from 'earcut';
import { distance, mix, type Point } from '../../../packages/world/types';
import type { Atlas } from '../../../packages/world/atlas';
export function landscape(atlas: Atlas) {
  const vertices: number[] = [];
  const vertex = (x: number, y: number, z: number, shade: number, id: number) =>
    vertices.push(x, y, z, shade, id);
  function face(a: Point, b: Point, c: Point, id: number, depth: number): void {
    const longest = Math.max(distance(a, b), distance(b, c), distance(c, a));
    if (longest > 42 && depth < 8) {
      // Bisect the longest edge to keep the coastline identical to the source polygon.
      if (longest !== distance(a, b) && longest === distance(b, c)) return face(b, c, a, id, depth);
      if (longest === distance(c, a) && longest !== distance(a, b)) return face(c, a, b, id, depth);
      const m = mix(a, b, 0.5);
      face(a, m, c, id, depth + 1);
      face(m, b, c, id, depth + 1);
      return;
    }
    for (const p of [a, b, c]) {
      const h = atlas.height(p),
        slope = (atlas.height([p[0] - 4, p[1] - 4]) - atlas.height([p[0] + 4, p[1] + 4])) / 8;
      vertex(p[0], h, p[1], Math.max(0.7, Math.min(1.2, 1 + slope * 0.33)), id);
    }
  }
  for (const p of atlas.world.provinces) {
    for (const ring of p.rings) {
      const indices = earcut(ring.flat());
      for (let i = 0; i < indices.length; i += 3)
        face(ring[indices[i]], ring[indices[i + 1]], ring[indices[i + 2]], p.id, 0);
    }
    if (p.terrain === 'city')
      for (const [dx, dz, size, h] of [
        [-7, -3, 2.4, 4],
        [-3, -7, 2, 6],
        [1, -5, 2.3, 3.8],
      ]) {
        const x = p.center[0] + dx,
          z = p.center[1] + dz,
          y = atlas.height([x, z]);
        const corners = [
          [x, y, z],
          [x + size, y, z],
          [x + size, y, z + size],
          [x, y, z + size],
        ];
        corners.push(...corners.map(([u, v, w]) => [u, v + h, w]));
        for (const [i, j, k, l, s] of [
          [4, 5, 6, 7, 1.1],
          [0, 1, 5, 4, 0.86],
          [1, 2, 6, 5, 0.67],
          [2, 3, 7, 6, 0.72],
          [3, 0, 4, 7, 0.92],
        ])
          for (const n of [i, j, k, i, k, l]) {
            const [u, v, w] = corners[n];
            vertex(u, v, w, s, 2047);
          }
      }
  }
  return new Float32Array(vertices);
}
