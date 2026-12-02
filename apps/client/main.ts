import { selection } from './ui/selection';
import { preferences } from './ui/preferences';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-700.css';
import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import './style.css';
import { loadAtlas } from '../../packages/world/atlas';
import { playable } from '../../packages/world/types';
import { march } from '../../packages/game-core/formation';
import { RULES } from '../../packages/game-core/model';
import { MapView } from './render/map';
import { countryColor } from './render/scene';
import { Connection, api } from './connection';
import { el, shell, notice, message } from './ui/shell';
import { Lobby, flag } from './ui/lobby';
import { Orders } from './ui/orders';
shell();
async function start() {
  const atlas = await loadAtlas(async (n) => {
    const r = await fetch('/world/' + n);
    if (!r.ok) throw Error('World download failed');
    return r.arrayBuffer();
  });
  const view = new MapView(atlas, el('stage')),
    conn = new Connection(atlas.id);
  const renderChoice = () =>
    new URLSearchParams(location.search).get('renderer') === 'canvas' ||
    localStorage.getItem('dots-renderer') === 'canvas';
  await view.renderer(renderChoice());
  view.start();
  document.fonts.ready.then(() => view.dirty());
  const lobby = new Lobby(view, async (country?: number) => {
    if (!conn.online) await conn.connect();
    if (country !== undefined && conn.country === null) await conn.send({ type: 'claim', country });
  });
  const orders = new Orders(view, conn);
  const countryName = (id: number) =>
    atlas.world.countries.find((c) => c.id === id)?.name ?? 'Neutral';
  let previousCountry: number | null = null,
    clockOffset = 0;
  const selectionPanel = selection(view, conn, lobby, orders);
  function home() {
    if (conn.country) {
      const c = atlas.world.countries.find((c) => c.id === conn.country)!;
      view.focus(atlas.provinces.get(c.capital)!.center, 680);
    } else view.overview();
  }
  conn.onStatus = (s) => {
    el('status').textContent = s;
  };
  conn.onChange = (p) => {
    const r = conn.state!;
    clockOffset = p.epoch - Date.now();
    view.sync(p.epoch, conn.zone);
    const state = view.state;
    state.lobby = conn.country === null;
    lobby.claimed = r.seats.map((s) => s.country);
    const blocked = new Set<number>();
    for (const c of playable(atlas.world).filter((c) => !lobby.claimed.includes(c.id))) {
      blocked.add(c.capital);
      atlas.provinces.get(c.capital)!.neighbors.forEach((n) => blocked.add(n));
    }
    for (const c of playable(atlas.world).filter((c) => lobby.claimed.includes(c.id)))
      blocked.delete(c.capital);
    state.reserved = blocked;
    if (p.type === 'baseline' || Object.keys(p.garrisons).length) {
      for (const [id, g] of Object.entries(r.garrisons)) {
        state.owners[+id] = g.owner;
        state.counts[+id] = g.count;
      }
      view.dirty();
    }
    if (p.type === 'delta')
      for (const e of p.impacts) state.impacts.push({ p: e.p, born: performance.now() });
    el('lobby').hidden = !state.lobby;
    el('dispatch').hidden =
      state.lobby || !!r.seats.find((s) => s.country === conn.country)?.eliminated;
    el('identity').hidden = state.lobby;
    el('layer').textContent = state.lobby ? 'Historical atlas' : 'Territory control';
    el('stage').classList.toggle('playing', !state.lobby);
    if (state.lobby) {
      if (p.type === 'baseline' || Object.keys(p.garrisons).length) lobby.draw();
    } else {
      const mine = Object.values(r.garrisons).filter((g) => g.owner === conn.country);
      const units =
        mine.reduce((sum, g) => sum + g.count, 0) +
        r.armies
          .filter((a) => a.owner === conn.country)
          .reduce((sum, a) => sum + a.troops.length, 0);
      el('identity').innerHTML =
        flag(conn.country!) +
        '<span><b>' +
        countryName(conn.country!) +
        '</b><small>' +
        (r.seats.find((s) => s.country === conn.country)?.eliminated
          ? 'Spectating'
          : mine.length +
            (mine.length === 1 ? ' province' : ' provinces') +
            ' · ' +
            units +
            (units === 1 ? ' troop' : ' troops')) +
        '</small></span>';
      if (previousCountry !== conn.country) {
        home();
        state.selected = null;
        selectionPanel.reset();
        view.dirty();
      }
      selectionPanel.details();
    }
    previousCountry = conn.country;
  };
  view.onFrame = () => {
    const state = view.state;
    state.impacts = state.impacts.filter((e) => performance.now() - e.born < 600);
    state.troops = [];
    for (const a of conn.state?.armies ?? []) {
      const color = countryColor(a.owner),
        now = conn.now;
      for (const t of a.troops)
        if (t.born <= now) {
          const { p } = march(
            a.tracks[t.track],
            t,
            now,
            a.objective === null ? t.row * RULES.spacing : 0,
          );
          t.p = p;
          state.troops.push({ id: t.id, p, color });
        }
    }
    el('needle').style.transform = 'rotate(' + -view.camera.yaw + 'rad)';
  };
  el('home').onclick = home;
  el('plus').onclick = () => view.camera.zoomAtViewportCenter(0.75);
  el('minus').onclick = () => view.camera.zoomAtViewportCenter(1.33);
  const north = document.querySelector<HTMLElement>('.north')!;
  north.onclick = () => {
    view.camera.yaw = 0;
    view.camera.pitch = 1.35;
  };
  north.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') north.click();
  };
  preferences(view, conn, lobby, renderChoice);
  async function getLobby() {
    const w = await api<{ world: string; seats: number[]; epoch: number; zone: string }>('world');
    if (w.world !== atlas.id) throw Error('World changed. Reload the page.');
    lobby.claimed = w.seats;
    lobby.draw();
    view.sync(w.epoch, w.zone);
    clockOffset = w.epoch - Date.now();
    el('status').textContent = 'World live';
  }
  await getLobby();
  const account = await api<{ username: string | null }>('session');
  lobby.username = account.username;
  if (account.username) await conn.connect();
  lobby.draw();
  setInterval(() => {
    if (!conn.online && !lobby.username)
      getLobby().catch(() => {
        el('status').textContent = 'Offline';
      });
  }, 15000);
  function clock() {
    el('clock').textContent = new Intl.DateTimeFormat('en-GB', {
      timeZone: view.zone,
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(Date.now() + clockOffset);
  }
  clock();
  setInterval(clock, 1000);
}
window.addEventListener('unhandledrejection', (e) => notice(message(e.reason)));
start().catch((e) => {
  el('status').textContent = 'Offline';
  notice(message(e));
  el('enter').textContent = 'World unavailable';
});
