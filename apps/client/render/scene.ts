import type { Atlas } from '../../../packages/world/atlas';
import type { Point, Province } from '../../../packages/world/types';
import type { StrategyCamera } from './camera';
export type RGB = [number, number, number];
export interface MapState {
  lobby: boolean;
  selected: number | null;
  owners: Record<number, number>;
  counts: Record<number, number>;
  reserved: Set<number>;
  troops: { id: number; p: Point; color: string }[];
  path: Point[];
  impacts: { p: Point; born: number }[];
}
export interface Frame {
  revision: number;
  atlas: Atlas;
  camera: StrategyCamera;
  state: MapState;
  day: number;
  width: number;
  height: number;
}
export const palette = [
  '#c37f66',
  '#7fa1c4',
  '#d4a976',
  '#b4a1bf',
  '#a6b87d',
  '#cc929b',
  '#97b4a7',
  '#b2ac84',
  '#cda276',
  '#8cacb5',
  '#bbb185',
  '#bf8f77',
  '#84ada5',
  '#af94ab',
  '#c29f6a',
  '#8ca8ba',
  '#a1b58a',
  '#c58781',
  '#b59e84',
  '#96b5bd',
  '#a9a0bb',
  '#bbab76',
];
const seatIds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 14, 15, 19, 23, 36, 39, 40, 42, 43, 45, 46, 48];
export const countryColor = (id: number) =>
  palette[seatIds.includes(id) ? seatIds.indexOf(id) : (id * 7) % palette.length];
export function rgb(hex: string): RGB {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
}
export function paint(p: Province, state: MapState): RGB {
  const owner = state.lobby ? p.historical : state.owners[p.id];
  const base = rgb(owner ? countryColor(owner) : state.reserved.has(p.id) ? '#bcb197' : '#c3c6a9');
  const noise = 0.965 + (0.035 * ((p.id * 7919) % 17)) / 16;
  return base.map((v) => v * noise) as RGB;
}
export function lit(color: RGB, day: number) {
  return (
    'rgb(' +
    color
      .map((v, i) => Math.round(v * 255 * ([0.49, 0.61, 0.73][i] + day * [0.51, 0.39, 0.27][i])))
      .join(',') +
    ')'
  );
}
export function daylight(epoch: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(epoch);
  const h =
    Number(parts.find((p) => p.type === 'hour')!.value) +
    Number(parts.find((p) => p.type === 'minute')!.value) / 60 +
    Number(parts.find((p) => p.type === 'second')!.value) / 3600;
  const sun = Math.max(0, Math.min(1, 0.5 + 1.5 * Math.cos(((h - 12) * Math.PI) / 12)));
  return sun * sun * (3 - 2 * sun);
}
/** Five minutes of day followed by three minutes of night, aligned to the world clock. */
export function artificialDaylight(epoch: number) {
  const dayMs = 5 * 60_000,
    nightMs = 3 * 60_000,
    fadeMs = 20_000,
    phase = ((epoch % (dayMs + nightMs)) + dayMs + nightMs) % (dayMs + nightMs);
  if (phase < fadeMs) {
    const t = phase / fadeMs;
    return t * t * (3 - 2 * t);
  }
  if (phase < dayMs - fadeMs) return 1;
  if (phase < dayMs) {
    const t = (phase - (dayMs - fadeMs)) / fadeMs,
      smooth = t * t * (3 - 2 * t);
    return 1 - smooth;
  }
  return 0;
}
export function project(f: Frame, p: Point, height = 0): Point {
  const m = f.camera.viewProjection,
    x = p[0],
    z = p[1],
    w = m[3] * x + m[7] * height + m[11] * z + m[15];
  if (w <= 0) return [-1e6, -1e6];
  return [
    ((1 + (m[0] * x + m[4] * height + m[8] * z + m[12]) / w) * f.width) / 2,
    ((1 - (m[1] * x + m[5] * height + m[9] * z + m[13]) / w) * f.height) / 2,
  ];
}
export function pick(atlas: Atlas, cam: StrategyCamera, x: number, y: number): Point {
  const { origin: o, direction: d } = cam.screenRay(x, y);
  let t = -o[1] / d[1],
    p: Point = [0, 0];
  for (let i = 0; i < 6; i++) {
    p = [o[0] + t * d[0], o[2] + t * d[2]];
    t = (atlas.height(p) - o[1]) / d[1];
  }
  return p;
}
export function water(day: number): RGB {
  return [0.09 + day * 0.42, 0.18 + day * 0.49, 0.22 + day * 0.48];
}
export interface Surface {
  draw(f: Frame): void;
  dispose(): void;
}
