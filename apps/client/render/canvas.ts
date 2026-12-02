import { polygon } from './paths';
import { Relief } from './relief';
import { project, paint, lit, water, type Frame, type Surface } from './scene';
export class CanvasMap implements Surface {
  private relief?: Relief;
  constructor(private ctx: CanvasRenderingContext2D) {}
  private backdrop = document.createElement('canvas');
  private key = '';
  private background(c: CanvasRenderingContext2D, f: Frame) {
    c.fillStyle = lit(water(f.day), 1);
    c.fillRect(0, 0, f.width, f.height);
    for (const p of f.atlas.world.provinces) {
      const color = paint(p, f.state);
      c.fillStyle = lit(color, f.day);
      for (const ring of p.rings) {
        if (!polygon(c, f, ring)) continue;
        c.fill();
        c.lineWidth = 0.6;
        c.strokeStyle = lit(color, f.day);
        c.stroke();
      }
    }
    (this.relief ??= new Relief(f.atlas)).draw(c, f);
    for (const p of f.atlas.world.provinces.filter((p) => p.terrain === 'city')) {
      const [x, y] = project(f, p.center, f.atlas.height(p.center)),
        size = Math.min(12, (2.4 * f.height) / f.camera.distance);
      if (size < 1.2) continue;
      for (const [dx, dy, h] of [
        [-4, -3, 3],
        [-1, -5, 4.4],
        [2, -3, 2.8],
      ]) {
        c.fillStyle = '#827f70';
        c.fillRect(x + dx * size, y + dy * size, size * 1.8, h * size);
        c.fillStyle = f.day > 0.4 ? '#ece2c6' : '#eed49b';
        c.fillRect(x + dx * size, y + dy * size, size * 1.8, size * 0.8);
      }
    }
  }
  draw(f: Frame) {
    const c = this.ctx,
      dpr = c.canvas.width / f.width;
    const key = [f.revision, f.camera.revision, f.day, c.canvas.width, c.canvas.height].join('/');
    if (this.key !== key) {
      this.backdrop.width = c.canvas.width;
      this.backdrop.height = c.canvas.height;
      const bg = this.backdrop.getContext('2d')!;
      bg.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.background(bg, f);
      this.key = key;
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.drawImage(this.backdrop, 0, 0, f.width, f.height);
    for (const t of f.state.troops) {
      const [x, y] = project(f, t.p, f.atlas.height(t.p) + 1),
        r = Math.max(0.85, (1.7 * f.height) / f.camera.distance);
      if (x < -r || y < -r || x > f.width + r || y > f.height + r) continue;
      c.beginPath();
      c.arc(x + 1, y + 1, r, 0, 2 * Math.PI);
      c.fillStyle = '#182a3155';
      c.fill();
      c.beginPath();
      c.arc(x, y, r, 0, 2 * Math.PI);
      if (r > 2) {
        const g = c.createRadialGradient(x - r * 0.4, y - r * 0.5, 0, x, y, r);
        g.addColorStop(0, '#fff6dd');
        g.addColorStop(0.44, t.color);
        g.addColorStop(1, '#344140');
        c.fillStyle = g;
      } else c.fillStyle = t.color;
      c.fill();
    }
  }
  dispose() {}
}
