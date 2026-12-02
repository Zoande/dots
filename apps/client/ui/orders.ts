import type { MapView } from '../render/map';
import type { Connection } from '../connection';
import { pick } from '../render/scene';
import { distance, type Point } from '../../../packages/world/types';
import { sendCount, type Source } from '../../../packages/game-core/model';
import { el, notice, message } from './shell';
export function duration(seconds: number) {
  return seconds >= 3600
    ? (seconds / 3600).toFixed(1) + ' hr'
    : seconds >= 60
      ? Math.ceil(seconds / 60) + ' min'
      : Math.ceil(seconds) + ' sec';
}
interface Drag {
  source: Source;
  start: Point;
  target: Point;
  x: number;
  y: number;
  count: number;
  percent: number;
  queue: boolean;
  pointer: number;
  clickArmy?: number;
}
export class Orders {
  private worker = new Worker(new URL('../route-worker.ts', import.meta.url), { type: 'module' });
  private seq = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private lastArmy?: number;
  private drag?: Drag;
  onArmy?: (id: number) => void;
  onPick?: (id: number) => void;
  constructor(
    private view: MapView,
    private conn: Connection,
  ) {
    const input = view.input;
    input.addEventListener('pointerdown', this.down, { capture: true });
    input.addEventListener('pointermove', this.move);
    input.addEventListener('pointerup', this.up);
    input.addEventListener('pointercancel', () => this.reset());
    this.worker.onmessage = ({ data }) => {
      if (data.seq !== this.seq || !this.drag) return;
      this.view.state.path = data.path ?? [];
      this.preview(
        data.error ??
          (this.drag.queue ? 'Queue waypoint' : this.drag.count + ' troops') +
            ' · ' +
            duration(data.seconds) +
            (data.last - data.seconds > 60 ? ' – ' + duration(data.last) : '') +
            ' travel',
      );
    };
    const slider = el<HTMLInputElement>('percent');
    slider.oninput = () => {
      el('percentage').textContent = slider.value + '%';
    };
  }
  private target(e: PointerEvent) {
    const p = pick(this.view.atlas, this.view.camera, e.clientX, e.clientY),
      id = this.view.atlas.at(p),
      province = this.view.atlas.provinces.get(id);
    const threshold = Math.max(
      5,
      Math.min(18, (this.view.camera.distance / this.view.input.clientHeight) * 9),
    );
    return {
      id,
      p: province && distance(province.center, p) < threshold ? province.center : p,
      center: !!province && distance(province.center, p) < threshold,
    };
  }
  private down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const { p, id, center } = this.target(e),
      conn = this.conn,
      world = conn.state;
    if (this.view.state.lobby || !world || !conn.country || !conn.online) {
      this.onPick?.(id);
      return;
    }
    let source: Source | undefined,
      count = 0,
      start = p;
    const last = world.armies.find((a) => a.id === this.lastArmy);
    const radius = Math.max(3, (10 * this.view.camera.distance) / this.view.input.clientHeight);
    let nearest = radius,
      clickArmy: number | undefined;
    let armyStart = p;
    let armyCount = 0;
    for (const army of world.armies.filter((a) => a.owner === conn.country))
      for (const t of army.troops) {
        if (t.born > conn.now) continue;
        const d = distance(t.p, p);
        if (d < nearest) {
          nearest = d;
          clickArmy = army.id;
          armyCount = army.troops.length;
          armyStart = t.p;
        }
      }
    const garrison =
      center && world.garrisons[id]?.owner === conn.country && world.garrisons[id].count > 0;
    if (garrison) {
      source = { kind: 'province', id };
      count = world.garrisons[id].count;
    } else if (clickArmy !== undefined) {
      source = { kind: 'army', id: clickArmy };
      count = armyCount;
      start = armyStart;
    }
    if (e.shiftKey && last && source?.kind !== 'army') {
      source = { kind: 'army', id: last.id };
      count = last.troops.length;
      start = last.queue.at(-1) ?? last.target;
    }
    let percent = source?.kind === 'army' ? 100 : +el<HTMLInputElement>('percent').value;
    if (source?.kind === 'province' && percent === 0) {
      if (clickArmy !== undefined) {
        source = { kind: 'army', id: clickArmy };
        count = armyCount;
        start = armyStart;
        percent = 100;
      } else {
        this.onPick?.(id);
        return;
      }
    }
    if (!source) {
      this.onPick?.(id);
      return;
    }
    if (source.kind === 'army') {
      const selected = world.armies.find((a) => a.id === source!.id)!;
      this.onArmy?.(selected.id);
      if (e.shiftKey) start = selected.queue.at(-1) ?? selected.target;
    } else this.onPick?.(id);
    e.stopImmediatePropagation();
    e.preventDefault();
    inputCapture(this.view.input, e.pointerId);
    this.drag = {
      pointer: e.pointerId,
      source,
      start,
      target: p,
      x: e.clientX,
      y: e.clientY,
      count: sendCount(count, percent),
      percent,
      queue: e.shiftKey,
      clickArmy,
    };
    this.move(e);
  };
  private preview(text: string) {
    const box = el('preview');
    box.textContent = text;
    box.hidden = false;
  }
  private move = (e: PointerEvent) => {
    const { p } = this.target(e);
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    d.target = p;
    d.queue = e.shiftKey;
    clearTimeout(this.timer);
    const seq = ++this.seq;
    const id = this.view.atlas.at(p);
    this.view.state.path = [];
    if (id === -1 || this.view.state.reserved.has(id)) {
      this.preview(id === -1 ? 'Water is impassable' : 'Reserved starting territory');
      return;
    }
    this.preview('Calculating route…');
    this.timer = setTimeout(
      () =>
        this.worker.postMessage({
          seq,
          start: d.start,
          end: p,
          blocked: [...this.view.state.reserved],
          count: d.count,
          garrison: d.source.kind === 'province',
          objective: this.target(e).center,
        }),
      85,
    );
  };
  private reset() {
    this.drag = undefined;
    this.seq++;
    clearTimeout(this.timer);
    this.view.state.path = [];
    el('preview').hidden = true;
  }
  private up = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    const target = this.target(e).p;
    this.reset();
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4 && !e.shiftKey) {
      if (d.source.kind === 'province' && d.clickArmy !== undefined) this.onArmy?.(d.clickArmy);
      return;
    }
    void this.conn
      .send({
        type: 'order',
        order: {
          source: d.source,
          target,
          percent: d.percent,
          queue: e.shiftKey,
        },
      })
      .then((r) => {
        this.lastArmy = r.army;
        notice(e.shiftKey ? 'Destination queued' : 'Movement order accepted');
      })
      .catch((e) => notice(message(e)));
  };
}
function inputCapture(input: HTMLElement, id: number) {
  input.setPointerCapture(id);
}
