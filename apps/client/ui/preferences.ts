import { el, icon, modal } from './shell';
import type { Lobby } from './lobby';
import type { MapView } from '../render/map';
import { api, type Connection } from '../connection';
export function preferences(
  view: MapView,
  conn: Connection,
  lobby: Lobby,
  renderChoice: () => boolean,
) {
  el('guide').onclick = () =>
    modal(
      '<span class="eyebrow">' +
        icon('compass') +
        ' Field guide</span><h2>Map controls</h2><dl><dt>Move troops</dt><dd>Drag from your capital, garrison or army to a land coordinate.</dd><dt>Queue a destination</dt><dd>Hold Shift and click the next waypoint after an order.</dd><dt>Navigate</dt><dd>Drag open terrain or use WASD to pan. Scroll to zoom. Right-drag to rotate and tilt.</dd><dt>Capture</dt><dd>Reach the center, defeat its garrison and occupy it with a surviving troop.</dd></dl>',
    );
  el('settings').onclick = () => {
    modal(
      '<span class="eyebrow">' +
        icon('settings-2') +
        ' Preferences</span><h2>Map settings</h2><label>Renderer<select id="renderer"><option value="auto">Automatic · WebGPU preferred</option><option value="canvas">Canvas 2D</option></select></label><p class="intro" id="renderer-info"></p><p class="intro">World timezone · ' +
        view.zone +
        '</p>' +
        (lobby.username ? '<button class="secondary" id="logout">Sign out</button>' : ''),
    );
    el<HTMLSelectElement>('renderer').value = renderChoice() ? 'canvas' : 'auto';
    el('renderer-info').textContent = 'Active renderer · ' + view.mode;
    el<HTMLSelectElement>('renderer').onchange = async (e) => {
      const value = (e.target as HTMLSelectElement).value;
      localStorage.setItem('dots-renderer', value);
      await view.renderer(value === 'canvas');
      el('renderer-info').textContent = 'Active renderer · ' + view.mode;
    };
    if (lobby.username)
      el('logout').onclick = async () => {
        await api('logout', {});
        conn.close();
        location.reload();
      };
  };
}
