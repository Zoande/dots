import { CenterIndex } from './centers';
import { mix, type Point } from '../world/types';
import { Navigator } from '../navigation/route';
import { RULES, enemies, type Game, type Impact, type Army } from './model';
import { arrive, produce, refreshTimer } from './territory';
import { march } from './formation';
import { clashes, type Sweep } from './collisions';
import { issue } from './orders';
export class Simulation {
  readonly nav: Navigator;
  private centers: CenterIndex;
  constructor(
    nav: Navigator,
    readonly game: Game,
  ) {
    this.nav = nav;
    this.centers = new CenterIndex(nav.atlas);
  }
  tick() {
    const g = this.game,
      atlas = this.nav.atlas,
      start = g.time;
    g.time += RULES.tickMs;
    produce(atlas, g);
    const sweeps: Sweep[] = [],
      removed = new Set<number>(),
      events: Impact[] = [];
    for (const army of g.armies)
      for (const t of army.troops) {
        if (t.born > g.time) continue;
        const from = t.p;
        const pose = march(
          army.tracks[t.track],
          t,
          g.time,
          army.objective === null ? t.row * RULES.spacing : 0,
        );
        t.p = pose.p;
        t.status = pose.done ? 'holding' : 'moving';
        sweeps.push({
          army,
          troop: t,
          from,
          to: t.p,
          fromHeight: atlas.height(from),
          toHeight: atlas.height(t.p),
          start: Math.max(0, (t.born - start) / RULES.tickMs),
        });
      }
    type Encounter = { time: number; a: Sweep; b?: Sweep; center?: number };
    const encounters: Encounter[] = clashes(sweeps);
    for (const a of sweeps)
      for (const hit of this.centers.contacts(a))
        encounters.push({ a, time: hit.time, center: hit.id });
    encounters.sort(
      (p, q) =>
        p.time - q.time ||
        p.a.troop.id - q.a.troop.id ||
        (p.b?.troop.id ?? 0) - (q.b?.troop.id ?? 0),
    );
    for (const hit of encounters) {
      const { a, b } = hit,
        t = a.troop,
        army = a.army;
      if (removed.has(t.id)) continue;
      const impact = mix(a.from, a.to, a.start === 1 ? 0 : (hit.time - a.start) / (1 - a.start));
      if (b) {
        if (removed.has(b.troop.id)) continue;
        removed.add(t.id);
        removed.add(b.troop.id);
        events.push({ p: impact, kind: 'clash', at: g.time });
        continue;
      }
      const id = hit.center!,
        fort = g.garrisons[id];
      if (fort.owner === army.owner && army.objective !== id) continue;
      // A headland across a strait cannot attack a nearby center through water.
      if (atlas.at(impact) !== id) continue;
      const result = arrive(atlas, g, id, army.owner);
      removed.add(t.id);
      if (result !== 'loss' && id === army.objective) {
        if (army.arrivalGeneration !== fort.generation) army.arrived = 0;
        army.arrivalGeneration = fort.generation;
        army.arrived++;
      }
      if (result !== 'reinforce')
        events.push({ p: impact, kind: result === 'capture' ? 'capture' : 'clash', at: g.time });
    }
    const exposed = new Map<Army, { id: number; p: Point }[]>();
    // Evaluate exposure after every capture in this step.
    for (const s of sweeps)
      if (
        !removed.has(s.troop.id) &&
        enemies(s.army.owner, g.garrisons[atlas.at(s.to)]?.owner ?? 0)
      ) {
        const list = exposed.get(s.army) ?? [];
        list.push({ id: s.troop.id, p: s.to });
        exposed.set(s.army, list);
      }
    for (const [army, troops] of exposed) {
      army.exposure += RULES.tickMs;
      if (army.exposure >= RULES.attritionMs) {
        const t = troops[0];
        removed.add(t.id);
        army.exposure -= RULES.attritionMs;
        events.push({ p: t.p, kind: 'attrition', at: g.time });
      }
    }
    for (const army of [...g.armies]) {
      army.troops = army.troops.filter((t) => !removed.has(t.id));
      if (army.troops.some((t) => t.status !== 'holding')) continue;
      this.continueQueue(army);
    }
    g.armies = g.armies.filter((a) => a.troops.length);
    for (const s of g.seats)
      if (
        !s.eliminated &&
        !g.armies.some((a) => a.owner === s.country) &&
        !Object.values(g.garrisons).some((p) => p.owner === s.country)
      )
        s.eliminated = true;
    return events;
  }
  private continueQueue(a: Army) {
    const g = this.game,
      fort = a.objective === null ? undefined : g.garrisons[a.objective];
    const fromField = !!a.troops.length;
    const available = fromField
      ? a.troops.length
      : fort?.owner === a.owner && fort.generation === a.arrivalGeneration
        ? Math.min(a.arrived, fort.count)
        : 0;
    if (!available) return;
    while (a.queue.length) {
      const target = a.queue.shift()!;
      // Reserve precisely the arriving contingent, even after outside reinforcements.
      const previous = fort?.count;
      if (!fromField && fort) fort.count = available;
      try {
        const id = issue(this.nav, g, a.owner, {
          source: fromField ? { kind: 'army', id: a.id } : { kind: 'province', id: a.objective! },
          target,
          percent: 100,
          queue: false,
        });
        const next = g.armies.find((army) => army.id === id)!;
        next.queue = a.queue;
        next.exposure = fromField ? next.exposure : a.exposure;
        break;
      } catch {
        /* A queued destination can become inaccessible. Try the next order. */
      } finally {
        if (!fromField && fort && previous !== undefined) {
          fort.count += previous - available;
          refreshTimer(this.nav.atlas, g, a.objective!);
        }
      }
    }
  }
}
