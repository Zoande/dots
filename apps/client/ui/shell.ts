export const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export const icon = (name: string) =>
  '<i class="icon" aria-hidden="true" style="--icon:url(/icons/' + name + '.svg)"></i>';
export const tool = (id: string, label: string, name: string) =>
  '<button id="' +
  id +
  '" class="tool" aria-label="' +
  label +
  '" title="' +
  label +
  '">' +
  icon(name) +
  '</button>';
export function shell() {
  document.querySelector('#app')!.innerHTML = `
 <header><div class="brand"><span class="mark"><b></b><b></b><b></b><b></b></span>Dots<span class="brand-dot">.</span></div><div class="divider"></div><span class="header-name">Campaign atlas</span>
 <div class="header-end"><span class="live"><i></i><span id="status">Connecting</span></span><span class="time">${icon('clock-3')}<time id="clock">––:––</time></span>${tool('settings', 'Settings', 'settings-2')}</div></header>
 <main id="stage"><div class="map-title"><span class="eyebrow"><span class="rule"></span> World map</span><h1>European theatre</h1></div>
 <div id="dispatch" hidden><label for="percent">Dispatch <output id="percentage">50%</output></label><input id="percent" type="range" min="1" max="100" value="50"></div>
 <div id="identity" hidden></div>
 <aside id="lobby" class="paper"><div class="panel-top"><span class="eyebrow">${icon('flag')} Country selection</span><span class="open-count" id="open-count"></span></div>
 <h2>Choose your country</h2><p class="intro">Begin with a capital and 50 troops. Your country is yours for the duration of this world.</p>
 <label class="search">${icon('search')}<input type="search" id="filter" placeholder="Find a country" aria-label="Find a country"></label>
 <div id="countries" role="group" aria-label="Country seats"></div>
 <div class="panel-foot"><button id="enter" class="primary" disabled>Loading world…</button><button id="account" class="text-btn">Sign in to an existing account</button></div></aside>
 <div class="bottom-tools"><div class="map-tools">${tool('plus', 'Zoom in', 'plus')}${tool('minus', 'Zoom out', 'minus')}<span></span>${tool('home', 'Recenter map', 'locate-fixed')}</div>${tool('guide', 'Map controls', 'circle-help')}</div>
 <div class="north" title="Reset map orientation" role="button" tabindex="0" aria-label="Reset map orientation"><small>N</small><span id="needle">✦</span></div>
 <section id="context" class="paper" hidden></section><div id="preview" hidden></div><div role="status" id="notice" hidden></div>
 <dialog id="modal" class="paper"><div id="dialog-body"></div><button id="dismiss" class="tool close" aria-label="Close">${icon('x')}</button></dialog></main>
 <footer><span>${icon('layers')} <b id="layer">Historical atlas</b></span><span class="foot-rule"></span><span>634 provinces</span><span class="footer-end" id="coords">Europe &amp; North Africa</span></footer>`;
  el('dismiss').onclick = () => el<HTMLDialogElement>('modal').close();
  el<HTMLDialogElement>('modal').onclick = (e) => {
    if (e.target === el('modal')) el<HTMLDialogElement>('modal').close();
  };
}
export function modal(html: string) {
  el('dialog-body').innerHTML = html;
  const d = el<HTMLDialogElement>('modal');
  if (!d.open) d.showModal();
}
let timer: ReturnType<typeof setTimeout>;
export function notice(message: string) {
  const box = el('notice');
  box.textContent = message;
  box.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (box.hidden = true), 4500);
}
export const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
