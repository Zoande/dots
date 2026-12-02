import { el, icon } from './shell';
import { Orders, duration } from './orders';
import type { Lobby } from './lobby';
import type { MapView } from '../render/map';
import type { Connection } from '../connection';
import { playable } from '../../../packages/world/types';
import { completion } from '../../../packages/game-core/formation';
import { RULES } from '../../../packages/game-core/model';
export function selection(view: MapView, conn: Connection, lobby: Lobby, orders: Orders) {
  const atlas = view.atlas,
    countryName = (id: number) => atlas.world.countries.find((c) => c.id === id)?.name ?? 'Neutral';
  let selectedArmy: number | null = null,
    selected: number | null = null;
  function details() {
    const p = selected === null ? undefined : atlas.provinces.get(selected),
      g = p && conn.state?.garrisons[p.id],
      box = el('context');
    const army = conn.state?.armies.find((a) => a.id === selectedArmy);
    if (army) {
      const target =
        army.objective === null ? 'Field position' : atlas.provinces.get(army.objective)!.name;
      const finish = army.troops.reduce(
        (latest, t) =>
          Math.max(
            latest,
            completion(
              army.tracks[t.track],
              t.release,
              army.objective === null ? t.row * RULES.spacing : 0,
            ),
          ),
        0,
      );
      box.hidden = false;
      box.innerHTML =
        '<button class="tool close" aria-label="Close army details">' +
        icon('x') +
        '</button><span class="eyebrow">' +
        icon('flag') +
        countryName(army.owner) +
        '</span><h3>Army ' +
        army.id +
        '</h3><div class="detail-line"><b>' +
        army.troops.length +
        ' troops</b><span>' +
        army.queue.length +
        ' queued</span></div><p>' +
        target +
        ' · ' +
        (finish <= conn.now
          ? 'Holding position'
          : 'Arrival in ' + duration((finish - conn.now) / 1000)) +
        '</p>';
      box.querySelector('button')!.onclick = () => {
        selectedArmy = null;
        selected = null;
        box.hidden = true;
      };
      return;
    }
    if (!p || !g || view.state.lobby) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const terrain = p.terrain === 'land' ? 'Plains' : p.terrain === 'city' ? 'City' : 'Mountain';
    box.innerHTML =
      '<button class="tool close" aria-label="Close province details">' +
      icon('x') +
      '</button><span class="eyebrow">' +
      icon('map-pin') +
      terrain +
      '</span><h3>' +
      p.name +
      '</h3><div class="detail-line"><b>' +
      countryName(g.owner) +
      '</b><span>' +
      g.count +
      ' troops</span></div><p>' +
      (view.state.reserved.has(p.id)
        ? 'Reserved starting territory'
        : g.owner
          ? (p.terrain === 'city'
              ? 2 * RULES.productionMultiplier
              : RULES.productionMultiplier) +
            ' troops / hour (' +
            RULES.productionMultiplier +
            '×)' +
            (g.next
              ? ' · Next in ' + duration(Math.max(0, (g.next - conn.now) / 1000))
              : ' · Production paused')
          : 'Neutral garrison') +
      (p.terrain === 'mountain' ? ' · +50% defense' : '') +
      '</p>';
    box.querySelector('button')!.onclick = () => {
      selected = null;
      box.hidden = true;
      view.state.selected = null;
      view.dirty();
    };
  }
  orders.onArmy = (id) => {
    selectedArmy = id;
    details();
  };
  orders.onPick = (id) => {
    selectedArmy = null;
    if (view.state.lobby) {
      const c = playable(atlas.world).find(
        (c) => c.id === atlas.provinces.get(id)?.historical && !lobby.claimed.includes(c.id),
      );
      if (c) lobby.select(c);
      return;
    }
    selected = id;
    view.state.selected = id;
    view.dirty();
    details();
  };
  return {
    details,
    reset() {
      selected = null;
      selectedArmy = null;
    },
  };
}
