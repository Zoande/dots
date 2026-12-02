import { Geography } from './geometry';
import type { World, Point } from './types';
export class Atlas extends Geography {
  private boundaries: Uint8Array;
  constructor(
    world: World,
    readonly id: string,
    readonly grid: Int16Array,
    readonly heights: Uint8Array,
    readonly links: Uint8Array,
  ) {
    super(world);
    this.boundaries = new Uint8Array(grid.length);
    const mark = (a: Point, b: Point) => {
      const s = world.cell;
      for (
        let y = Math.max(0, Math.floor(Math.min(a[1], b[1]) / s));
        y <= Math.min(world.rows - 1, Math.floor(Math.max(a[1], b[1]) / s));
        y++
      )
        for (
          let x = Math.max(0, Math.floor(Math.min(a[0], b[0]) / s));
          x <= Math.min(world.cols - 1, Math.floor(Math.max(a[0], b[0]) / s));
          x++
        )
          this.boundaries[y * world.cols + x] = 1;
    };
    for (const p of world.provinces)
      for (const r of p.rings) r.forEach((v, i) => mark(v, r[(i + 1) % r.length]));
    for (const c of world.crossings) c.ring.forEach((v, i) => mark(v, c.ring[(i + 1) % 4]));
  }
  index([x, y]: Point) {
    const w = this.world;
    return x < 0 || y < 0 || x >= w.width || y >= w.height
      ? -1
      : Math.floor(y / w.cell) * w.cols + Math.floor(x / w.cell);
  }
  point(i: number): Point {
    return [
      ((i % this.world.cols) + 0.5) * this.world.cell,
      (Math.floor(i / this.world.cols) + 0.5) * this.world.cell,
    ];
  }
  override at(p: Point) {
    const i = this.index(p);
    return i < 0 ? -1 : this.boundaries[i] ? super.at(p) : this.grid[i];
  }
  override clear(a: Point, b: Point, blocked: ReadonlySet<number>) {
    const i = this.index(a);
    if (i >= 0 && i === this.index(b) && !this.boundaries[i])
      return this.grid[i] !== -1 && !blocked.has(this.grid[i]);
    return super.clear(a, b, blocked);
  }
  height(p: Point) {
    const { cols, rows, cell } = this.world;
    const x = Math.min(cols - 1, Math.max(0, p[0] / cell - 0.5)),
      y = Math.min(rows - 1, Math.max(0, p[1] / cell - 0.5));
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j;
    const h = (dx: number, dy: number) =>
      this.heights[Math.min(rows - 1, j + dy) * cols + Math.min(cols - 1, i + dx)] / 3;
    return (h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - v) + (h(0, 1) * (1 - u) + h(1, 1) * u) * v;
  }
}
export async function loadAtlas(read: (name: string) => Promise<ArrayBuffer>) {
  const decode = (b: ArrayBuffer) => JSON.parse(new TextDecoder().decode(b));
  const digest = async (b: ArrayBuffer) =>
    Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b)), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('');
  const manifest = decode(await read('manifest.json'));
  const names = ['map.json', 'links.bin', 'grid.bin', 'height.bin'];
  const buffers = await Promise.all(
    names.map(async (n) => {
      const b = await read(n);
      if ((await digest(b)) !== manifest.hashes[n]) throw Error('World artifact mismatch: ' + n);
      return b;
    }),
  );
  if (
    (await digest(
      new TextEncoder().encode(names.map((n) => manifest.hashes[n]).join('')).buffer,
    )) !== manifest.id
  )
    throw Error('World manifest mismatch');
  return new Atlas(
    decode(buffers[0]),
    manifest.id,
    new Int16Array(buffers[2]),
    new Uint8Array(buffers[3]),
    new Uint8Array(buffers[1]),
  );
}
