import type { Atlas } from '../world/atlas';
import { distance, mix, type Point } from '../world/types';
import { Navigator, SPEED, travelCost } from '../navigation/route';
import { RULES, type Track, type Troop } from './model';
export const widthFor = (n: number) =>
  Math.min(
    n,
    RULES.rowLimit,
    Math.max(1, Math.round(RULES.rowLimit * (1 - Math.exp(-Math.sqrt(n) / 35)))),
  );
export function makeTrack(atlas: Atlas, points: Point[]): Track {
  const costs = [0];
  for (let i = 1; i < points.length; i++)
    costs.push(costs[i - 1] + travelCost(atlas, points[i - 1], points[i]));
  return { points, costs };
}
function clipped(atlas: Atlas, base: Point, offset: Point, blocked: ReadonlySet<number>) {
  if (atlas.clear(base, offset, blocked)) return offset;
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 8; i++) {
    const m = (lo + hi) / 2;
    if (atlas.clear(base, mix(base, offset, m), blocked)) lo = m;
    else hi = m;
  }
  return mix(base, offset, lo * 0.93);
}
// Each column shares a validated track. A narrow corridor closes the lateral
// offset and a turn that blocks a flank draws that column back to the spine.
export function columns(
  nav: Navigator,
  path: Point[],
  width: number,
  blocked: ReadonlySet<number>,
  converge: boolean,
) {
  const atlas = nav.atlas,
    spine = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const length = distance(path[i - 1], path[i]),
      n = Math.max(1, Math.ceil(length / 20));
    for (let j = 1; j <= n; j++) spine.push(mix(path[i - 1], path[i], j / n));
  }
  const end = spine.at(-1)!;
  const half = ((width - 1) * RULES.spacing) / 2;
  const sections = spine.map((base, i) => {
    const a = spine[Math.max(0, i - 1)],
      b = spine[Math.min(spine.length - 1, i + 1)];
    const length = distance(a, b) || 1,
      nx = -(b[1] - a[1]) / length,
      ny = (b[0] - a[0]) / length;
    const reach = (side: number) =>
      distance(
        base,
        clipped(atlas, base, [base[0] + nx * half * side, base[1] + ny * half * side], blocked),
      );
    const left = reach(-1),
      right = reach(1);
    return {
      base,
      nx,
      ny,
      left,
      right,
      lanes: Math.max(1, Math.min(width, 1 + Math.floor((left + right + 0.01) / RULES.spacing))),
    };
  });
  return Array.from({ length: width }, (_, col) => {
    const centered = col - (width - 1) / 2;
    const points: Point[] = [spine[0]],
      delay = [0];
    let accumulated = 0;
    for (let i = 0; i < sections.length; i++) {
      const { base, nx, ny, left, right, lanes } = sections[i];
      const compression = width === 1 ? 0 : (centered / (width - 1)) * 2;
      const offset = compression * (centered < 0 ? left : right);
      const lateral =
        offset * (converge ? Math.min(1, distance(base, end) / (Math.abs(offset) * 0.85 + 8)) : 1);
      const target: Point = [base[0] + nx * lateral, base[1] + ny * lateral];
      if (i && !atlas.clear(points.at(-1)!, target, blocked)) {
        points.push(spine[i - 1], base);
        delay.push(accumulated, accumulated);
      }
      // A passage with fewer usable lanes meters successive files into the
      // opening. Retain the time spent waiting after the column spreads again.
      if (i) accumulated = Math.max(accumulated, Math.floor(col / lanes) * RULES.spacing);
      points.push(target);
      delay.push(accumulated);
    }
    const track = makeTrack(atlas, points);
    track.costs = track.costs.map((cost, i) => cost + delay[i]);
    return track;
  });
}
export function rowTiming(now: number, row: number, column: number, rowSize: number) {
  const start = now + row * Math.max(RULES.rowMs, (RULES.spacing / SPEED) * 1000);
  return { born: start + (RULES.rowMs * column) / rowSize, release: start + RULES.rowMs };
}
export function completion(track: Track, release: number, stopBefore: number) {
  return release + (Math.max(0, track.costs.at(-1)! - stopBefore - track.costs[1]) / SPEED) * 1000;
}
function position(track: Track, cost: number, first = 1): Point {
  let lo = first,
    hi = track.costs.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (track.costs[m] < cost) lo = m + 1;
    else hi = m;
  }
  const base = track.costs[lo - 1],
    den = track.costs[lo] - base;
  return mix(track.points[lo - 1], track.points[lo], den ? Math.min(1, (cost - base) / den) : 1);
}
export function march(
  track: Track,
  t: Troop,
  now: number,
  stopBefore: number,
): { p: Point; done: boolean } {
  if (now < t.born) return { p: t.join?.points[0] ?? track.points[0], done: false };
  if (now < t.release) {
    const p = t.join
      ? position(t.join, ((now - t.born) * SPEED) / 1000)
      : mix(track.points[0], track.points[1], (now - t.born) / Math.max(1, t.release - t.born));
    return { p, done: false };
  }
  const end = Math.max(track.costs[1], track.costs.at(-1)! - stopBefore);
  const cost = Math.min(end, track.costs[1] + ((now - t.release) * SPEED) / 1000);
  return { p: position(track, cost), done: cost >= end };
}
