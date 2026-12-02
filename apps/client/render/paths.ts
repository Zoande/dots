import type { Point } from '../../../packages/world/types';
import type { Frame } from './scene';
type Clip = [number, number, number];
function clipPoint(f: Frame, p: Point, raised: boolean): Clip {
  const m = f.camera.viewProjection,
    x = p[0],
    z = p[1],
    y = raised ? f.atlas.height(p) : 0;
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[3] * x + m[7] * y + m[11] * z + m[15],
  ];
}
const planes = [
  (p: Clip) => p[2] - 0.01,
  (p: Clip) => p[2] + p[0],
  (p: Clip) => p[2] - p[0],
  (p: Clip) => p[2] + p[1],
  (p: Clip) => p[2] - p[1],
];
const blend = (a: Clip, b: Clip, t: number): Clip => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const screen = (f: Frame, p: Clip): Point => [
  ((1 + p[0] / p[2]) * f.width) / 2,
  ((1 - p[1] / p[2]) * f.height) / 2,
];
// Clip in homogeneous coordinates before dividing by depth. This matters when
// the camera orbits close to a province that straddles the near plane.
export function polygon(c: CanvasRenderingContext2D, f: Frame, points: Point[]) {
  let ring = points.map((p) => clipPoint(f, p, true));
  for (const side of planes) {
    if (!ring.length) return false;
    if (ring.every((p) => side(p) >= 0)) continue;
    const next: Clip[] = [];
    let previous = ring.at(-1)!,
      a = side(previous);
    for (const p of ring) {
      const b = side(p);
      if (a < 0 !== b < 0) next.push(blend(previous, p, a / (a - b)));
      if (b >= 0) next.push(p);
      previous = p;
      a = b;
    }
    ring = next;
  }
  if (ring.length < 3) return false;
  c.beginPath();
  ring.forEach((v, i) => {
    const p = screen(f, v);
    i ? c.lineTo(...p) : c.moveTo(...p);
  });
  c.closePath();
  return true;
}
export function line(c: CanvasRenderingContext2D, f: Frame, points: Point[], raised = true) {
  c.beginPath();
  let previous = clipPoint(f, points[0], raised);
  for (let i = 1; i < points.length; i++) {
    const current = clipPoint(f, points[i], raised);
    let lo = 0,
      hi = 1;
    for (const side of planes) {
      const a = side(previous),
        b = side(current);
      if (a < 0 && b < 0) {
        hi = -1;
        break;
      }
      if (a < 0) lo = Math.max(lo, a / (a - b));
      else if (b < 0) hi = Math.min(hi, a / (a - b));
    }
    if (lo <= hi) {
      c.moveTo(...screen(f, lo ? blend(previous, current, lo) : previous));
      c.lineTo(...screen(f, hi === 1 ? current : blend(previous, current, hi)));
    }
    previous = current;
  }
  c.stroke();
}
