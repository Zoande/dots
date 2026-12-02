import type { Atlas } from '../../../packages/world/atlas';
import { project, type Frame } from './scene';
// A shared normal field supplies continuous shading across province borders.
// The sparse tiles follow camera perspective and retain detail at close zoom.
export class Relief {
  private tiles: { x: number; y: number; size: number; image: HTMLCanvasElement }[] = [];
  constructor(atlas: Atlas) {
    const { cols, rows, cell } = atlas.world,
      size = 16;
    for (let y = 0; y < rows; y += size)
      for (let x = 0; x < cols; x += size) {
        const image = document.createElement('canvas');
        image.width = image.height = size;
        const c = image.getContext('2d')!,
          data = c.createImageData(size, size);
        let visible = false;
        for (let j = 0; j < size && y + j < rows; j++)
          for (let i = 0; i < size && x + i < cols; i++) {
            const k = (y + j) * cols + x + i,
              h = atlas.heights[k] / 3;
            if (h < 0.5) continue;
            const sample = (n: number) =>
              atlas.heights[Math.max(0, Math.min(n, atlas.heights.length - 1))] / 3;
            const slope =
              (sample(k + 1) - sample(k - 1) + sample(k + cols) - sample(k - cols)) / (4 * cell);
            const value = Math.min(0.35, Math.abs(slope) * 0.9),
              o = (j * size + i) * 4;
            const color = slope > 0 ? [255, 251, 222] : [43, 52, 49];
            data.data.set([...color, Math.round(value * 255)], o);
            visible ||= value > 0.018;
          }
        if (visible) {
          c.putImageData(data, 0, 0);
          this.tiles.push({ x: x * cell, y: y * cell, size: size * cell, image });
        }
      }
  }
  draw(ctx: CanvasRenderingContext2D, f: Frame) {
    for (const t of this.tiles) {
      const a = project(f, [t.x, t.y]),
        b = project(f, [t.x + t.size, t.y]),
        d = project(f, [t.x, t.y + t.size]);
      const margin = Math.max(Math.abs(b[0] - a[0]), Math.abs(d[1] - a[1])) * 2;
      if (a[0] < -margin || a[1] < -margin || a[0] > f.width + margin || a[1] > f.height + margin)
        continue;
      ctx.save();
      ctx.transform(
        (b[0] - a[0]) / 16,
        (b[1] - a[1]) / 16,
        (d[0] - a[0]) / 16,
        (d[1] - a[1]) / 16,
        ...a,
      );
      ctx.drawImage(t.image, 0, 0);
      ctx.restore();
    }
  }
}
