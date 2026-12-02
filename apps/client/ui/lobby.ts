import { playable, type Country } from '../../../packages/world/types';
import type { MapView } from '../render/map';
import { el, icon, modal, message } from './shell';
import { api } from '../connection';
const stems: Record<number, string> = {
  1: 'de',
  2: 'fr',
  3: 'gb',
  4: 'it-1861-1946',
  5: 'es-1938-1945',
  6: 'su-1936-1955',
  7: 'se',
  8: 'yu-1918-1941',
  9: 'ro',
  12: 'tr',
  14: 'us',
  15: 'ca',
  19: 'fi',
  23: 'pl',
  36: 'us',
  39: 'ma',
  40: 'fr',
  42: 'it-1861-1946',
  43: 'eg-1922-1958',
  45: 'su-1936-1955',
  46: 'su-1936-1955',
  48: 'ru',
};
export const flag = (id: number) =>
  stems[id] === 'ru'
    ? '<span class="flag russian"></span>'
    : '<img class="flag" alt="" src="/flags/' + stems[id] + '.svg">';
export class Lobby {
  selected = 2;
  claimed: number[] = [];
  username: string | null = null;
  constructor(
    private view: MapView,
    private join: (country?: number) => Promise<void>,
  ) {
    el<HTMLInputElement>('filter').oninput = () => this.draw();
    el('enter').onclick = () =>
      this.username ? void this.enter() : this.login(true, this.selected);
    el('account').onclick = () => this.login(false);
  }
  select(c: Country, focus = false) {
    this.selected = c.id;
    this.view.state.selected = c.capital;
    this.view.dirty();
    if (focus) {
      const p = this.view.atlas.provinces.get(c.capital)!;
      this.view.focus([p.center[0] + 380, p.center[1]], 1800);
    }
    this.draw();
  }
  private async enter() {
    const b = el<HTMLButtonElement>('enter');
    b.disabled = true;
    try {
      await this.join(this.selected);
    } catch (e) {
      this.draw();
      throw e;
    }
  }
  draw() {
    const w = this.view.atlas.world,
      all = playable(w),
      filter = el<HTMLInputElement>('filter').value.toLowerCase();
    if (this.claimed.includes(this.selected))
      this.selected = all.find((c) => !this.claimed.includes(c.id))?.id ?? 0;
    el('open-count').textContent = all.length - this.claimed.length + ' open';
    const list = el('countries');
    list.replaceChildren();
    for (const c of all.filter((c) => c.name.toLowerCase().includes(filter))) {
      const used = this.claimed.includes(c.id),
        active = c.id === this.selected;
      const b = document.createElement('button');
      b.className = 'country' + (active ? ' active' : '');
      b.disabled = used;
      b.setAttribute('aria-pressed', String(active));
      b.innerHTML =
        flag(c.id) +
        '<span><strong>' +
        c.name +
        '</strong><small>' +
        this.view.atlas.provinces.get(c.capital)!.name +
        (used ? ' · Claimed' : '') +
        '</small></span><span class="radio">' +
        (active ? icon('check') : '') +
        '</span>';
      b.onclick = () => this.select(c, true);
      list.append(b);
    }
    if (!list.children.length) list.textContent = 'No countries match your search.';
    const c = all.find((c) => c.id === this.selected),
      b = el<HTMLButtonElement>('enter');
    b.disabled = !c;
    b.innerHTML = c ? 'Enter as ' + c.name + icon('arrow-right') : 'All seats claimed';
    el('account').hidden = !!this.username;
  }
  login(register: boolean, country?: number) {
    modal(
      '<span class="eyebrow">' +
        icon('flag') +
        ' Commander account</span><h2>' +
        (register ? 'Create your account' : 'Welcome back') +
        '</h2><form id="auth"><label>Username<input id="username" autocomplete="username" required minlength="3" maxlength="32"></label><label>Password<input id="password" type="password" autocomplete="' +
        (register ? 'new-password' : 'current-password') +
        '" required minlength="8" maxlength="256"></label><p class="error" id="auth-error"></p><button class="primary">' +
        (register ? 'Create account & enter' : 'Sign in') +
        icon('arrow-right') +
        '</button></form><button class="text-btn" id="swap">' +
        (register ? 'Already registered? Sign in' : 'New commander? Create an account') +
        '</button>',
    );
    el('swap').onclick = () => this.login(!register, country);
    el<HTMLFormElement>('auth').onsubmit = async (e) => {
      e.preventDefault();
      const button = el('auth').querySelector('button')!;
      button.disabled = true;
      try {
        const a = await api<{ username: string }>(register ? 'register' : 'login', {
          username: el<HTMLInputElement>('username').value,
          password: el<HTMLInputElement>('password').value,
        });
        this.username = a.username;
        await this.join(country);
        el<HTMLDialogElement>('modal').close();
        this.draw();
      } catch (err) {
        el('auth-error').textContent = message(err);
      } finally {
        button.disabled = false;
      }
    };
  }
}
