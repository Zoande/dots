import { marineContours } from './contours';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Geography, inside } from '../../packages/world/geometry';
import {
  DIRECTIONS,
  distance,
  playable,
  type Point,
  type Province,
  type World,
  type Crossing,
} from '../../packages/world/types';
const source = (file: string) =>
  JSON.parse(readFileSync('material/europe/' + file + '.json', 'utf8'));
const meta = source('metadata/map_metadata');
const shapes = source('geometry/province_polygons_decoded').provinces as {
  province_id: number;
  components: Point[][];
}[];
const polygons = new Map(shapes.map((p) => [p.province_id, p.components]));
interface RawProvince {
  province_id: number;
  name: string;
  center_x: number;
  center_y: number;
  terrain_type: string;
  initial_owner_id: number;
}
const provinces: Province[] = source('metadata/provinces').provinces.map((p: RawProvince) => ({
  id: p.province_id,
  name: p.name,
  center: [p.center_x, p.center_y],
  historical: p.initial_owner_id,
  terrain:
    p.terrain_type === 'Urban' ? 'city' : p.terrain_type === 'Mountain' ? 'mountain' : 'land',
  rings: polygons.get(p.province_id)!,
  neighbors: [],
}));
const byId = new Map(provinces.map((p) => [p.id, p]));
function connect(a: number, b: number) {
  for (const [x, y] of [
    [a, b],
    [b, a],
  ])
    if (!byId.get(x)!.neighbors.includes(y)) byId.get(x)!.neighbors.push(y);
}
for (const edge of source('topology/province_adjacency').adjacencies)
  connect(edge.province_a_id, edge.province_b_id);
const crossings: Crossing[] = [];
function bridge(name: string, from: number, to: number) {
  const first = byId.get(from)!,
    second = byId.get(to)!;
  // Source shore vertices on the main land components, extended inland.
  let a = first.center,
    b = second.center,
    best = Infinity;
  for (const p of first.rings[0])
    for (const q of second.rings[0])
      if (distance(p, q) < best) {
        best = distance(p, q);
        a = p;
        b = q;
      }
  const inland = (shore: Point, ring: Point[], other: Point): Point => {
    const candidates: Point[] = [];
    for (let i = 0; i < 32; i++) {
      const angle = (Math.PI * i) / 16;
      const p: Point = [shore[0] + 9 * Math.cos(angle), shore[1] + 9 * Math.sin(angle)];
      if (inside(p, ring)) candidates.push(p);
    }
    return candidates.sort((p, q) => distance(q, other) - distance(p, other))[0];
  };
  const entry = inland(a, first.rings[0], b),
    exit = inland(b, second.rings[0], a);
  a = entry;
  b = exit;
  const span = distance(a, b),
    dx = (b[0] - a[0]) / span,
    dy = (b[1] - a[1]) / span;
  const corner = (p: Point, side: number): Point => [p[0] - dy * 5 * side, p[1] + dx * 5 * side];
  crossings.push({
    name,
    provinces: [from, to],
    a,
    b,
    ring: [corner(a, 1), corner(b, 1), corner(b, -1), corner(a, -1)],
  });
  connect(from, to);
}
bridge('Strait of Gibraltar', 132, 398);
bridge('Bosporus', 305, 320);
bridge('Øresund', 242, 531);
bridge('Great Belt', 424, 242);
bridge('Little Belt', 422, 424);
bridge('Suez Canal', 1449, 1452);
interface RawCountry {
  country_id: number;
  nation_name: string;
  capital_province_id: number;
  primary_color_hex: string;
}
const cell = 8,
  cols = Math.ceil(meta.width / cell),
  rows = Math.ceil(meta.height / cell);
const world: World = {
  marine: [],
  via: {},
  version: 1,
  width: meta.width,
  height: meta.height,
  cell,
  cols,
  rows,
  provinces,
  crossings,
  countries: source('metadata/countries').countries.map((c: RawCountry) => ({
    id: c.country_id,
    name: c.nation_name,
    capital: c.capital_province_id,
    color: c.primary_color_hex,
    cities: provinces.filter((p) => p.historical === c.country_id && p.terrain === 'city').length,
  })),
  borders: source('topology/logical_border_segments')
    .segments.filter(
      (s: { province_id: number; neighbor_province_id: number | null }) =>
        s.neighbor_province_id === null || s.province_id < s.neighbor_province_id,
    )
    .map(
      (s: { province_id: number; neighbor_province_id: number | null; coordinates: Point[] }) => ({
        a: s.province_id,
        b: s.neighbor_province_id,
        line: s.coordinates,
      }),
    ),
};
// Closed polygon rings are authoritative. Some logical coastline records
// omit their closing edge, which must still participate in segment tests.
const edgeKey = (a: Point, b: Point) => [a.join(','), b.join(',')].sort().join('/');
const known = new Set(
  world.borders.flatMap((s) => s.line.slice(1).map((p, i) => edgeKey(p, s.line[i]))),
);
const missing = new Map<string, { a: number; b: number | null; line: Point[] }>();
for (const p of provinces)
  for (const ring of p.rings)
    ring.forEach((v, i) => {
      const next = ring[(i + 1) % ring.length],
        key = edgeKey(v, next);
      if (known.has(key)) return;
      const prev = missing.get(key);
      if (prev) prev.b = p.id;
      else missing.set(key, { a: p.id, b: null, line: [v, next] });
    });
world.borders.push(...missing.values());
const geo = new Geography(world),
  cells = new Int16Array(rows * cols),
  heights = new Uint8Array(rows * cols);
const peaks = provinces.filter((p) => p.terrain === 'mountain').map((p) => p.center);
for (let i = 0; i < cells.length; i++) {
  const x = ((i % cols) + 0.5) * cell,
    y = (Math.floor(i / cols) + 0.5) * cell;
  cells[i] = geo.at([x, y]);
  if (cells[i] < 0) continue;
  let height = 0;
  for (const [px, py] of peaks) {
    const dx = (x - px) / 62,
      dy = (y - py) / 48,
      r = dx * dx + dy * dy;
    if (r < 6) height += 25 * Math.exp(-r * 1.35) * (0.88 + 0.12 * Math.cos((x + y) / 15));
  }
  const ridge = 1 - Math.abs(Math.sin(x * 0.047 + y * 0.032 + 1.6 * Math.sin(y * 0.021)));
  heights[i] = Math.round(
    Math.min(64, height * (0.64 + 0.44 * ridge + 0.14 * Math.sin(x * 0.09 - y * 0.058))) * 3,
  );
}
for (const p of provinces)
  if (geo.at(p.center) !== p.id) throw Error('Province center outside ' + p.name);
for (const c of playable(world)) {
  const p = byId.get(c.capital);
  if (!p || geo.at(p.center) !== p.id) throw Error('Invalid capital ' + c.name);
  const other = playable(world).filter((o) => o !== c);
  if (
    !p.neighbors.some(
      (n) => !other.some((o) => byId.get(o.capital)!.neighbors.includes(n) || o.capital === n),
    )
  )
    throw Error('Trapped capital ' + c.name);
}
world.marine = marineContours(cells, cols, rows, cell);
const links = new Uint8Array(cells.length),
  empty = new Set<number>();
const opposite = [1, 0, 3, 2, 7, 6, 5, 4];
for (let i = 0; i < cells.length; i++) {
  if (cells[i] === -1) continue;
  const x = i % cols,
    y = Math.floor(i / cols),
    p: Point = [(x + 0.5) * cell, (y + 0.5) * cell];
  for (const d of [1, 3, 6, 7]) {
    const [dx, dy] = DIRECTIONS[d],
      nx = x + dx,
      ny = y + dy,
      n = ny * cols + nx;
    if (nx < 0 || nx >= cols || ny >= rows || cells[n] === -1) continue;
    const visited = new Set<number>();
    if (!geo.clear(p, [(nx + 0.5) * cell, (ny + 0.5) * cell], empty, visited)) continue;
    links[i] |= 1 << d;
    links[n] |= 1 << opposite[d];
    visited.delete(cells[i]);
    visited.delete(cells[n]);
    if (visited.size) {
      world.via[i * 8 + d] = [...visited];
      world.via[n * 8 + opposite[d]] = [...visited];
    }
  }
}
const out = 'public/world';
mkdirSync(out, { recursive: true });
const files = {
  'map.json': Buffer.from(JSON.stringify(world)),
  'links.bin': Buffer.from(links),
  'grid.bin': Buffer.from(cells.buffer),
  'height.bin': Buffer.from(heights),
};
const hashes: Record<string, string> = {};
for (const [file, data] of Object.entries(files)) {
  writeFileSync(out + '/' + file, data);
  hashes[file] = createHash('sha256').update(data).digest('hex');
}
const id = createHash('sha256').update(Object.values(hashes).join('')).digest('hex');
writeFileSync(out + '/manifest.json', JSON.stringify({ id, hashes }));
console.log(
  provinces.length + ' provinces, ' + playable(world).length + ' playable countries, world ' + id,
);
