export type Point = [number, number];
export type Terrain = 'land' | 'city' | 'mountain';
export interface Province {
  id: number;
  name: string;
  center: Point;
  terrain: Terrain;
  historical: number;
  rings: Point[][];
  neighbors: number[];
}
export interface Country {
  id: number;
  name: string;
  capital: number;
  cities: number;
  color: string;
}
export interface Crossing {
  name: string;
  provinces: [number, number];
  a: Point;
  b: Point;
  ring: Point[];
}
export interface World {
  version: 1;
  width: number;
  height: number;
  cell: number;
  cols: number;
  rows: number;
  provinces: Province[];
  countries: Country[];
  crossings: Crossing[];
  marine: Point[][];
  via: Record<number, number[]>;
  borders: { a: number; b: number | null; line: Point[] }[];
}
export const playable = (w: World) => w.countries.filter((c) => c.cities >= 5);
export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mix = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

export const DIRECTIONS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;
