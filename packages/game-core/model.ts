import type { Point } from '../world/types';
export const RULES = {
  tickMs: 1000,
  cityMs: 1_800_000,
  landMs: 3_600_000,
  productionMultiplier: 100,
  productionCap: 100,
  initialTroops: 50,
  rowMs: 12_000,
  spacing: 3.4,
  rowLimit: 100,
  radius: 1.15,
  centerRadius: 5,
  attritionMs: 60_000,
  queueLimit: 32,
};
export interface Garrison {
  owner: number;
  count: number;
  damage: number;
  next: number | null;
  generation: number;
}
export interface Seat {
  account: string;
  country: number;
  eliminated: boolean;
}
export interface Track {
  points: Point[];
  costs: number[];
}
export interface Troop {
  id: number;
  column: number;
  row: number;
  born: number;
  release: number;
  track: number;
  join?: Track;
  p: Point;
  status: 'pending' | 'moving' | 'holding';
}
export interface Army {
  id: number;
  owner: number;
  target: Point;
  objective: number | null;
  queue: Point[];
  exposure: number;
  tracks: Track[];
  troops: Troop[];
  arrived: number;
  arrivalGeneration: number;
}
export interface Game {
  format: 1;
  worldId: string;
  seed: number;
  time: number;
  nextArmy: number;
  nextTroop: number;
  seats: Seat[];
  garrisons: Record<number, Garrison>;
  armies: Army[];
}
export type Source = { kind: 'province' | 'army'; id: number };
export interface Order {
  source: Source;
  target: Point;
  percent: number;
  queue: boolean;
}
export interface Impact {
  p: Point;
  kind: 'clash' | 'capture' | 'attrition';
  at: number;
}
export function enemies(a: number, b: number) {
  return a !== 0 && b !== 0 && a !== b;
}
export function sendCount(count: number, percent: number) {
  if (!Number.isInteger(percent) || percent < 1 || percent > 100)
    throw Error('Percentage must be 1–100');
  if (count <= 0) throw Error('No troops available');
  return Math.max(1, Math.floor((count * percent) / 100));
}
