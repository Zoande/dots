import type { Atlas } from '../../../packages/world/atlas';
import type { Point } from '../../../packages/world/types';
import { StrategyCamera } from './camera';
import { CanvasMap } from './canvas';
import { makeGPU } from './gpu';
import { chart, activity } from './overlay';
import { artificialDaylight, daylight, type MapState, type Surface, type Frame } from './scene';
export class MapView {
  camera = new StrategyCamera();
  state: MapState = {
    lobby: true,
    selected: 27,
    owners: {},
    counts: {},
    reserved: new Set(),
    troops: [],
    path: [],
    impacts: [],
  };
  private surface?: Surface;
  private transition?: {
    from: Point;
    to: Point;
    start: number;
    near: number;
    far: number;
    yaw: number;
    pitch: number;
  };
  private renderRequest = 0;
  private canvas: HTMLCanvasElement;
  readonly input: HTMLCanvasElement;
  private labels = document.createElement('canvas');
  private hadTroops = false;
  private activityKey = '';
  private chartKey = '';
  private surfaceKey = '';
  private revision = 0;
  private day = 1;
  private sample = -Infinity;
  private last = performance.now();
  private epochOffset = 0;
  zone = 'UTC';
  mode = 'Canvas 2D';
  cycleMode: 'real' | 'artificial' = 'artificial';
  onFrame?: () => void;
  constructor(
    readonly atlas: Atlas,
    private stage: HTMLElement,
  ) {
    this.canvas = document.createElement('canvas');
    this.input = document.createElement('canvas');
    this.input.id = 'map-input';
    this.input.setAttribute('aria-label', 'Interactive map of Europe');
    this.input.tabIndex = 0;
    stage.append(this.canvas, this.input);
    this.camera.configureWorld(atlas.world.width, atlas.world.height, false);
    this.camera.attach(this.input);
    const cancel = () => {
      this.transition = undefined;
    };
    this.input.addEventListener('pointerdown', cancel, { capture: true });
    this.input.addEventListener('wheel', cancel, { passive: true });
    window.addEventListener('keydown', cancel);
    this.overview();
  }
  overview() {
    this.focus([innerWidth > 780 ? 3780 : 3510, 1930], innerWidth > 780 ? 2550 : 3450);
  }
  focus(p: Point, distance = 720) {
    if (this.surface && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.transition = {
        from: [this.camera.target[0], this.camera.target[2]],
        to: p,
        start: performance.now(),
        near: this.camera.distance,
        far: distance,
        yaw: this.camera.yaw,
        pitch: this.camera.pitch,
      };
      return;
    }
    this.camera.target[0] = p[0];
    this.camera.target[2] = p[1];
    this.camera.distance = distance;
    this.camera.pitch = 1.35;
    this.camera.yaw = 0;
    this.camera.update(0);
  }
  sync(epoch: number, zone: string) {
    this.zone = zone;
    this.epochOffset = epoch - Date.now();
    this.sample = -Infinity;
  }
  dirty() {
    this.revision++;
  }
  setCycleMode(mode: 'real' | 'artificial') {
    this.cycleMode = mode;
    this.sample = -Infinity;
    this.dirty();
  }
  async renderer(forceCanvas: boolean) {
    const request = ++this.renderRequest;
    this.surface?.dispose();
    this.surface = undefined;
    const fresh = document.createElement('canvas');
    this.canvas.replaceWith(fresh);
    this.canvas = fresh;
    if (!forceCanvas) {
      try {
        const gpu = await makeGPU(fresh, this.atlas, () => {
          if (request === this.renderRequest) void this.renderer(true);
        });
        if (request !== this.renderRequest) {
          gpu.dispose();
          return;
        }
        this.surface = gpu;
        this.mode = 'WebGPU';
        this.dirty();
        return;
      } catch (e) {
        if (request !== this.renderRequest) return;
        console.info('Using Canvas 2D', e);
        const next = document.createElement('canvas');
        fresh.replaceWith(next);
        this.canvas = next;
      }
    }
    this.surface = new CanvasMap(this.canvas.getContext('2d', { alpha: false })!);
    this.mode = 'Canvas 2D';
    this.dirty();
  }
  start() {
    requestAnimationFrame(this.draw);
  }
  private draw = (now: number) => {
    const width = this.stage.clientWidth,
      height = this.stage.clientHeight,
      dpr = Math.min(devicePixelRatio, 2);
    for (const c of [this.canvas, this.input, this.labels])
      if (c.width !== Math.round(width * dpr) || c.height !== Math.round(height * dpr)) {
        c.width = Math.round(width * dpr);
        c.height = Math.round(height * dpr);
      }
    if (!this.surface) {
      requestAnimationFrame(this.draw);
      return;
    }
    if (this.transition) {
      const t = this.transition,
        v = Math.min(1, Math.max(0, (now - t.start) / 440)),
        u = v * v * (3 - 2 * v);
      this.camera.target[0] = t.from[0] + (t.to[0] - t.from[0]) * u;
      this.camera.target[2] = t.from[1] + (t.to[1] - t.from[1]) * u;
      this.camera.distance = t.near + (t.far - t.near) * u;
      this.camera.yaw = t.yaw * (1 - u);
      this.camera.pitch = t.pitch + (1.35 - t.pitch) * u;
      if (v === 1) this.transition = undefined;
    }
    this.camera.resize(width, height);
    this.camera.update(Math.min(0.05, (now - this.last) / 1000));
    this.last = now;
    this.onFrame?.();
    if (now - this.sample > 1000) {
      const epoch = Date.now() + this.epochOffset,
        value =
          this.cycleMode === 'artificial'
            ? artificialDaylight(epoch)
            : daylight(epoch, this.zone);
      this.day = Math.round(value * 255) / 255;
      this.sample = now;
    }
    const f: Frame = {
      revision: this.revision,
      atlas: this.atlas,
      camera: this.camera,
      state: this.state,
      day: this.day,
      width,
      height,
    };
    const key = [this.revision, this.camera.revision, this.day, width, height, dpr].join('/');
    if (this.surfaceKey !== key || this.state.troops.length || this.hadTroops) {
      this.surface.draw(f);
      this.surfaceKey = key;
      this.hadTroops = !!this.state.troops.length;
    }
    if (this.chartKey !== key) {
      const c = this.labels.getContext('2d')!;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, width, height);
      chart(c, f);
      this.chartKey = key;
    }
    const dynamicKey = key + JSON.stringify(this.state.path);
    if (this.activityKey !== dynamicKey || this.state.impacts.length) {
      const c = this.input.getContext('2d')!;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, width, height);
      c.drawImage(this.labels, 0, 0, width, height);
      activity(c, f);
      this.activityKey = this.state.impacts.length ? '' : dynamicKey;
    }
    requestAnimationFrame(this.draw);
  };
}
