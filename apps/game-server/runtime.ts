import { performance } from 'node:perf_hooks';
import type { Atlas } from '../../packages/world/atlas';
import { Navigator } from '../../packages/navigation/route';
import { Simulation } from '../../packages/game-core/simulation';
import { produce, seedGame } from '../../packages/game-core/territory';
import { RULES, enemies, type Impact } from '../../packages/game-core/model';
import { WorldStore, type Checkpoint } from './persistence';
export class Runtime {
  readonly checkpoint: Checkpoint;
  readonly sim: Simulation;
  constructor(
    readonly atlas: Atlas,
    readonly store: WorldStore,
    now: number,
    speed: number,
  ) {
    this.checkpoint = store.load(atlas.id) ?? {
      game: seedGame(atlas, now, Number(process.env.WORLD_SEED ?? 23114)),
      wall: now,
      speed,
    };
    this.sim = new Simulation(new Navigator(atlas), this.checkpoint.game);
  }
  get game() {
    return this.sim.game;
  }
  // wall is the wall-clock instant already accounted for. A partial tick stays
  // outstanding across checkpoints. Batches yield between chronological ticks.
  advance(wall: number, budgetMs = 16) {
    const c = this.checkpoint,
      events: Impact[] = [],
      deadline = performance.now() + budgetMs;
    let remaining = Math.floor(((wall - c.wall) * c.speed) / RULES.tickMs + 1e-8);
    while (remaining > 0 && performance.now() < deadline) {
      const quiet = this.skipQuietTicks(remaining);
      if (quiet) {
        c.wall += (quiet * RULES.tickMs) / c.speed;
        remaining -= quiet;
        continue;
      }
      events.push(...this.sim.tick());
      c.wall += RULES.tickMs / c.speed;
      remaining--;
    }
    return { complete: remaining <= 0, events };
  }
  private skipQuietTicks(limit: number) {
    const g = this.game;
    if (g.armies.some((a) => a.queue.length || a.troops.some((t) => t.status !== 'holding')))
      return 0;
    // Every stationary contact was already resolved by the last physical tick.
    // Stop immediately before the next possible hostile casualty.
    const exposed = g.armies.filter((a) =>
      a.troops.some((t) => enemies(a.owner, g.garrisons[this.atlas.at(t.p)]?.owner ?? 0)),
    );
    let ticks = limit;
    for (const a of exposed)
      ticks = Math.min(
        ticks,
        Math.max(0, Math.ceil((RULES.attritionMs - a.exposure) / RULES.tickMs) - 1),
      );
    if (!ticks) return 0;
    for (const a of exposed) a.exposure += ticks * RULES.tickMs;
    g.time += ticks * RULES.tickMs;
    produce(this.atlas, g);
    return ticks;
  }
  async recover(wall: number, speed: number) {
    while (!this.advance(wall, 30).complete) await new Promise<void>((r) => setImmediate(r));
    if (this.checkpoint.speed !== speed) {
      const fractional = (wall - this.checkpoint.wall) * this.checkpoint.speed;
      this.checkpoint.wall = wall - fractional / speed;
      this.checkpoint.speed = speed;
    }
    this.store.save(this.checkpoint);
  }
}
