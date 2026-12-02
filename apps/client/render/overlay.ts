import { line as strokePath, polygon } from './paths';
import type { Frame } from './scene';
import { project, countryColor } from './scene';
import { playable, type Point } from '../../../packages/world/types';
let hatch: CanvasPattern | null = null;
function reservationPattern(c: CanvasRenderingContext2D) {
  if (hatch) return hatch;
  const tile = document.createElement('canvas');
  tile.width = tile.height = 9;
  const pen = tile.getContext('2d')!;
  pen.strokeStyle = '#64563833';
  pen.lineWidth = 1;
  pen.beginPath();
  pen.moveTo(-2, 2);
  pen.lineTo(2, -2);
  pen.moveTo(0, 9);
  pen.lineTo(9, 0);
  pen.moveTo(7, 11);
  pen.lineTo(11, 7);
  pen.stroke();
  return (hatch = c.createPattern(tile, 'repeat'));
}
export function chart(c: CanvasRenderingContext2D, f: Frame) {
  const { world } = f.atlas,
    zoom = f.height / f.camera.distance;
  const line = (points: Point[], raised = true) => strokePath(c, f, points, raised);
  // Survey grid and engraved marine type stay anchored to the map while orbiting.
  c.lineWidth = 0.65;
  c.strokeStyle = f.day > 0.4 ? '#26495422' : '#b1d6dc1e';
  for (let i = 0; i < world.width; i += 240)
    line(
      [
        [i, 0],
        [i, world.height],
      ],
      false,
    );
  for (let i = 0; i < world.height; i += 220)
    line(
      [
        [0, i],
        [world.width, i],
      ],
      false,
    );
  c.strokeStyle = f.day > 0.4 ? 'rgba(234,244,226,.27)' : 'rgba(156,188,190,.18)';
  c.lineWidth = 0.8;
  for (const coast of world.marine) line(coast, false);
  if (!f.state.lobby) {
    c.fillStyle = reservationPattern(c) ?? 'transparent';
    for (const id of f.state.reserved)
      for (const ring of f.atlas.provinces.get(id)!.rings) {
        if (polygon(c, f, ring)) c.fill();
      }
  }
  for (const b of world.borders) {
    const owner = (id: number) =>
      f.state.lobby ? f.atlas.provinces.get(id)!.historical : (f.state.owners[id] ?? 0);
    const coast = b.b === null,
      different = coast || owner(b.a) !== owner(b.b!);
    const inner = Math.max(0, Math.min(0.48, (zoom - 0.17) * 0.65));
    if (!different && inner < 0.02) continue;
    c.strokeStyle = coast
      ? 'rgba(48,66,65,.56)'
      : different
        ? 'rgba(65,62,54,.52)'
        : 'rgba(72,73,61,' + inner + ')';
    c.lineWidth = coast ? 1.05 : different ? 1 : 0.75;
    line(b.line);
  }
  for (const cross of world.crossings) {
    c.lineWidth = Math.max(1.7, zoom * 3);
    c.strokeStyle = '#635e51';
    line([cross.a, cross.b], false);
    c.lineWidth = Math.max(0.8, zoom * 1.6);
    c.strokeStyle = '#efdfb9';
    line([cross.a, cross.b], false);
  }
  const waters: [string, Point, number][] = [
    ['Atlantic Ocean', [2260, 1925], -0.22],
    ['North Sea', [3470, 1350], -0.15],
    ['Mediterranean Sea', [3870, 3005], -0.06],
    ['Baltic Sea', [4135, 1425], -0.3],
    ['Black Sea', [5160, 2430], 0.02],
    ['Bay of Biscay', [2830, 2200], -0.13],
    ['Norwegian Sea', [3310, 840], -0.25],
  ];
  for (const [name, p, angle] of waters) {
    const [x, y] = project(f, p);
    c.save();
    c.translate(x, y);
    c.rotate(angle - f.camera.yaw);
    c.textAlign = 'center';
    c.fillStyle = f.day > 0.45 ? '#345865bd' : '#b3cbd2af';
    c.font = 'italic ' + Math.min(26, Math.max(14, 17 * zoom)) + 'px "Instrument Serif",Georgia';
    c.fillText(name, 0, 0);
    c.restore();
  }
  const capitals = new Map(playable(world).map((n) => [n.capital, n]));
  const labels: { x: number; y: number }[] = [];
  const ordered = [...world.provinces].sort(
    (a, b) => Number(b.id === f.state.selected) - Number(a.id === f.state.selected),
  );
  for (const p of ordered) {
    const cap = capitals.get(p.id),
      sel = p.id === f.state.selected;
    if (f.state.lobby && !cap && !sel) continue;
    if (!f.state.lobby && !sel && !f.state.owners[p.id] && zoom < 0.5) continue;
    const [x, y] = project(f, p.center, f.atlas.height(p.center) + 0.5);
    if (x < 0 || x > f.width || y < 0 || y > f.height) continue;
    if (sel) {
      c.beginPath();
      c.arc(x, y, 13, 0, Math.PI * 2);
      c.strokeStyle = '#f9ebce';
      c.lineWidth = 2;
      c.stroke();
      c.beginPath();
      c.arc(x, y, 15, 0, Math.PI * 2);
      c.strokeStyle = '#393d36';
      c.lineWidth = 1;
      c.stroke();
    }
    c.beginPath();
    c.arc(x, y, sel ? 5 : cap ? 3.7 : 2.4, 0, 2 * Math.PI);
    c.fillStyle =
      f.state.owners[p.id] && !f.state.lobby
        ? countryColor(f.state.owners[p.id])
        : f.state.reserved.has(p.id) && !f.state.lobby
          ? '#997745'
          : '#39443d';
    c.fill();
    c.strokeStyle = '#f5ecd7';
    c.lineWidth = 1.2;
    c.stroke();
    if (f.state.lobby || zoom > 0.6 || sel) {
      const label = f.state.lobby ? p.name : String(f.state.counts[p.id] ?? 0);
      if (!sel && labels.some((l) => Math.abs(l.x - x) < 48 && Math.abs(l.y - y) < 17)) continue;
      labels.push({ x, y });
      c.font = (sel ? 'bold ' : '') + (sel ? 14 : 11) + 'px "DM Sans",sans-serif';
      c.textAlign = 'center';
      c.lineWidth = 3.5;
      c.lineJoin = 'round';
      c.strokeStyle = '#e6dec8';
      c.strokeText(label, x, y - 9);
      c.fillStyle = '#303c35';
      c.fillText(label, x, y - 9);
    }
  }
}
export function activity(c: CanvasRenderingContext2D, f: Frame) {
  const path = f.state.path;
  if (path.length > 1) {
    c.save();
    c.setLineDash([6, 5]);
    c.strokeStyle = '#fff4c9';
    c.lineWidth = 3;
    c.beginPath();
    path.forEach((p, i) => {
      const q = project(f, p, f.atlas.height(p) + 1);
      i ? c.lineTo(...q) : c.moveTo(...q);
    });
    c.stroke();
    c.restore();
  }
  for (const e of f.state.impacts) {
    const age = (performance.now() - e.born) / 600;
    if (age > 1) continue;
    const q = project(f, e.p, f.atlas.height(e.p));
    c.strokeStyle = 'rgba(255,235,184,' + (1 - age) + ')';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(...q, 2 + age * 9, 0, Math.PI * 2);
    c.stroke();
  }
}
