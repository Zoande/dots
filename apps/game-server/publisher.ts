import type { Game, Impact, Garrison } from '../../packages/game-core/model';
import type { Packet, Replica } from '../../packages/protocol';
const seats = (g: Game) => g.seats.map(({ country, eliminated }) => ({ country, eliminated }));
export function snapshot(g: Game): Replica {
  return { time: g.time, seats: seats(g), garrisons: g.garrisons, armies: g.armies };
}
export class Publisher {
  revision = 0;
  private forts = new Map<number, string>();
  private armies = new Map<number, { ids: Set<number>; queue: string }>();
  delta(g: Game, impacts: Impact[], anchorWall: number): Extract<Packet, { type: 'delta' }> {
    const garrisons: Record<number, Garrison> = {},
      add: Game['armies'] = [],
      remove: number[] = [],
      casualties: Record<number, number[]> = {},
      queues: Record<number, Game['armies'][number]['queue']> = {};
    for (const [key, value] of Object.entries(g.garrisons)) {
      const id = Number(key),
        stamp = JSON.stringify(value);
      if (this.forts.get(id) !== stamp) {
        garrisons[id] = value;
        this.forts.set(id, stamp);
      }
    }
    const live = new Set(g.armies.map((a) => a.id));
    for (const id of this.armies.keys())
      if (!live.has(id)) {
        remove.push(id);
        this.armies.delete(id);
      }
    for (const army of g.armies) {
      const old = this.armies.get(army.id),
        ids = new Set(army.troops.map((t) => t.id)),
        queue = JSON.stringify(army.queue);
      if (!old) add.push(army);
      else {
        const lost = [...old.ids].filter((id) => !ids.has(id));
        if (lost.length) casualties[army.id] = lost;
        if (old.queue !== queue) queues[army.id] = army.queue;
      }
      this.armies.set(army.id, { ids, queue });
    }
    return {
      type: 'delta',
      base: this.revision,
      revision: ++this.revision,
      time: g.time,
      epoch: Date.now(),
      anchorWall,
      seats: seats(g),
      garrisons,
      add,
      remove,
      casualties,
      queues,
      impacts,
    };
  }
}
