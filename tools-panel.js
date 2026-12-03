/*! tools-panel · part of walkthrough · MIT · https://github.com/tomharman/walkthrough
 *
 * A small dark panel of dropdowns for switching a prototype's variants: screens, data, design options.
 * The first few controls are always there; the rest fold under "More options". It remembers choices,
 * reads ?key=value from the URL, and has a slot in its title row for the walkthrough's Record button.
 *
 *   const panel = ToolsPanel.create({
 *     title: 'Design variants',
 *     controls: [{ key: 'screen', label: 'Screen', options: [['home', 'Home'], ['cart', 'Cart']] }],
 *     more: [{ heading: 'View', controls: [{ key: 'theme', label: 'Theme', options: ['Light', 'Dark'] }] }],
 *     onChange: (key, value, state) => render(state),
 *   });
 *   Walkthrough.init({ mount: panel.slot });
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ToolsPanel = api;
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const VERSION = '0.1.0';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const CHEV = '<svg viewBox="0 0 24 24"><path d="M6 9.5l6 6 6-6"/></svg>';

  const STYLE = `
:where(:root) { --wt-font: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; --wt-bg: #15181B; --wt-hover: #22272B; --wt-line: #2C3237; --wt-line-2: #5D656C; --wt-ink: #ECEFF1; --wt-dim: #9AA3AA; --wt-faint: #6E777E; --wt-z: 2147483000; }
.tp-panel { position: fixed; top: 16px; left: 16px; z-index: calc(var(--wt-z) - 20); width: 244px; max-height: calc(100vh - 32px); background: var(--wt-bg); border: 1px solid var(--wt-line); border-radius: 12px; padding: 6px; color: var(--wt-ink); font: 13px/1.4 var(--wt-font); display: grid; align-content: start; gap: 2px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); box-sizing: border-box; text-align: left; }
.tp-panel *, .tp-panel *::before, .tp-panel *::after { box-sizing: border-box; }
.tp-panel.tp-right { left: auto; right: 16px; }
.tp-panel.tp-inline { position: static; width: auto; max-height: none; box-shadow: none; }
.tp-panel button { font: inherit; color: inherit; background: none; border: 0; margin: 0; cursor: pointer; }
.tp-top { display: flex; align-items: center; gap: 8px; min-height: 28px; padding: 6px 8px 4px; font-size: 11px; font-weight: 600; letter-spacing: 0.07em; text-transform: uppercase; color: var(--wt-dim); }
.tp-top > span:first-child { flex: 1; }
.tp-slot { display: flex; align-items: center; gap: 6px; }
.tp-body, .tp-rest { display: grid; gap: 2px; }
.tp-rest { border-top: 1px solid var(--wt-line); margin-top: 2px; padding-top: 4px; }
.tp-rest[hidden] { display: none; }
.tp-dd { position: relative; }
.tp-dd-btn { width: 100%; display: grid; grid-template-columns: auto minmax(0, 1fr) 14px; gap: 8px; align-items: center; padding: 7px 8px !important; border-radius: 8px; text-align: left; }
.tp-dd-btn:hover, .tp-dd-btn[aria-expanded="true"], .tp-more:hover { background: var(--wt-hover) !important; }
.tp-dd-l { color: var(--wt-dim); font-size: 12px; }
.tp-dd-v { text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tp-panel svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; color: var(--wt-dim); }
.tp-menu { position: absolute; left: 100%; top: 0; margin-left: 8px; min-width: 200px; max-height: 70vh; overflow: auto; background: var(--wt-bg); border: 1px solid var(--wt-line); border-radius: 10px; padding: 4px; display: grid; gap: 1px; z-index: 2; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4); }
.tp-right .tp-menu { left: auto; right: 100%; margin: 0 8px 0 0; }
.tp-inline .tp-menu { left: 0; top: 100%; margin: 4px 0 0; }
.tp-menu[hidden] { display: none; }
.tp-menu button { display: grid; grid-template-columns: 14px minmax(0, 1fr); gap: 8px; align-items: center; text-align: left; padding: 7px 10px 7px 8px !important; border-radius: 7px; white-space: nowrap; }
.tp-menu button:hover { background: var(--wt-hover) !important; }
.tp-menu button i { width: 12px; height: 12px; border-radius: 999px; border: 1px solid var(--wt-line-2); }
.tp-menu button[aria-checked="true"] i { border: 4px solid var(--wt-ink); }
.tp-more { display: flex !important; align-items: center; gap: 6px; width: 100%; padding: 7px 8px !important; border-radius: 8px; color: var(--wt-dim) !important; font-size: 12px !important; }
.tp-more span { flex: 1; text-align: left; }
.tp-more[aria-expanded="true"] svg { transform: rotate(180deg); }
.tp-h { margin: 6px 0 0; padding: 4px 8px 2px; font-size: 10.5px; font-weight: 600; letter-spacing: 0.07em; text-transform: uppercase; color: var(--wt-faint); }
.tp-sep { display: block; height: 1px; background: var(--wt-line); margin: 4px 8px; }
.tp-link { display: block; padding: 6px 8px; font-size: 12px; color: var(--wt-dim); text-decoration: none; }
.tp-link:hover { color: var(--wt-ink); text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 760px) {
  .tp-panel { position: static; width: auto; max-height: none; margin: 12px 16px; }
  .tp-menu, .tp-right .tp-menu { left: 0; right: auto; top: 100%; margin: 4px 0 0; }
}
`;

  // options can be ['a', 'b'], [['a', 'A'], ['b', 'B']] or [{ value: 'a', label: 'A' }]
  const opts = (c) => (typeof c.options === 'function' ? c.options() : c.options || []).map((x) => (Array.isArray(x) ? { value: String(x[0]), label: x[1] } : typeof x === 'object' ? { value: String(x.value), label: x.label != null ? x.label : x.value } : { value: String(x), label: x }));

  function create(cfg = {}) {
    const c = { title: 'Prototype', id: 'tools', controls: [], more: [], moreLabel: 'More options', links: [], state: {}, persist: true, url: true, position: 'left', mount: null, ...cfg };
    if (!$('#tp-style')) { const st = document.createElement('style'); st.id = 'tp-style'; st.textContent = STYLE; document.head.appendChild(st); }
    const store = {
      get(k) { try { return JSON.parse(localStorage.getItem(`${c.id}:${k}`)); } catch (e) { return null; } },
      set(k, v) { if (!c.persist || document.getElementById('wt-data')) return; try { localStorage.setItem(`${c.id}:${k}`, JSON.stringify(v)); } catch (e) { /* private mode */ } },
    };
    // more can be a list of controls, or of groups: { heading, controls } (heading '' = no heading, null = a rule)
    const groups = (c.more || []).map((g) => (g && g.controls ? g : { heading: '', controls: [g] }));
    const all = [...c.controls, ...groups.flatMap((g) => g.controls)];
    const byKey = Object.fromEntries(all.map((x) => [x.key, x]));
    const state = c.state;
    const params = c.url ? new URLSearchParams(location.search) : null;
    const saved = (!document.getElementById('wt-data') && store.get('state')) || {};   // a baked walkthrough starts from its own settings
    // a control without get/set keeps its value in state: the URL wins, then what was chosen last time, then its default
    all.forEach((x) => {
      if (x.get) return;
      const vals = opts(x).map((v) => v.value);
      const pick = [params && params.get(x.key), saved[x.key], state[x.key], x.default, vals[0]].find((v) => v != null && vals.includes(String(v)));
      if (pick != null) state[x.key] = String(pick);
    });
    const valueOf = (x) => (x.get ? x.get() : state[x.key]);

    const host = typeof c.mount === 'string' ? $(c.mount) : c.mount;
    const panel = document.createElement('aside');
    panel.className = `tp-panel${c.position === 'right' ? ' tp-right' : ''}${host ? ' tp-inline' : ''}`;
    panel.setAttribute('aria-label', c.title);
    let more = store.get('more') === true;
    const dd = (x) => `<div class="tp-dd" data-tp-key="${esc(x.key)}"><button class="tp-dd-btn" type="button" aria-haspopup="menu" aria-expanded="false"><span class="tp-dd-l">${esc(x.label || x.key)}</span><span class="tp-dd-v"></span>${CHEV}</button><div class="tp-menu" role="menu" hidden></div></div>`;
    const links = c.links.map((l) => `<a class="tp-link" href="${esc(l.href)}">${esc(l.label)}</a>`).join('');
    panel.innerHTML = `<div class="tp-top"><span>${esc(c.title)}</span><span class="tp-slot"></span></div>
      <div class="tp-body">${c.controls.map(dd).join('')}
        ${groups.length ? `<button class="tp-more" type="button" aria-expanded="${more}"><span>${esc(c.moreLabel)}</span>${CHEV}</button>
        <div class="tp-rest" ${more ? '' : 'hidden'}>${groups.map((g) => `${g.heading ? `<p class="tp-h">${esc(g.heading)}</p>` : g.heading === null ? '<i class="tp-sep"></i>' : ''}${g.controls.map(dd).join('')}`).join('')}${links}</div>` : links}
      </div>`;
    (host || document.body).appendChild(panel);

    const close = (except) => $$('.tp-dd', panel).forEach((d) => { if (d !== except) { $('.tp-menu', d).hidden = true; $('.tp-dd-btn', d).setAttribute('aria-expanded', 'false'); } });
    function setMore(open) {
      more = !!open;
      const b = $('.tp-more', panel);
      if (!b) return;
      b.setAttribute('aria-expanded', String(more));
      $('.tp-rest', panel).hidden = !more;
      store.set('more', more);
    }
    // each dropdown shows the choice that's on; its menu is rebuilt when opened, so options can change
    function sync() {
      $$('.tp-dd', panel).forEach((d) => {
        const x = byKey[d.dataset.tpKey], v = valueOf(x), list = opts(x), on = list.find((o) => o.value === String(v));
        $('.tp-dd-v', d).textContent = on ? on.label : v != null ? v : '';
        d.hidden = x.hidden ? !!x.hidden() : false;
      });
    }
    function fill(d) {
      const x = byKey[d.dataset.tpKey], v = String(valueOf(x));
      $('.tp-menu', d).innerHTML = opts(x).map((o) => `<button type="button" role="menuitemradio" aria-checked="${o.value === v}" data-v="${esc(o.value)}"><i></i>${esc(o.label)}</button>`).join('');
    }
    function set(key, value) {
      const x = byKey[key];
      if (!x) return;
      value = String(value);
      if (x.set) x.set(value);
      else { state[key] = value; const s = store.get('state') || {}; s[key] = value; store.set('state', s); }
      if (c.onChange) c.onChange(key, value, state);
      sync();
    }
    panel.addEventListener('click', (e) => {
      if (e.target.closest('.tp-more')) { setMore(!more); return; }
      const btn = e.target.closest('.tp-dd-btn');
      if (btn) { const d = btn.closest('.tp-dd'), menu = $('.tp-menu', d), open = menu.hidden; close(d); if (open) fill(d); menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); return; }
      const item = e.target.closest('.tp-menu button');
      if (item) { const key = item.closest('.tp-dd').dataset.tpKey; close(); set(key, item.dataset.v); }
    });
    document.addEventListener('click', (e) => { if (!e.target.closest || !e.target.closest('.tp-panel')) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && e.target.closest && e.target.closest('.tp-panel')) close(); });
    sync();

    // the values it keeps itself, so a walkthrough can record where it started and put it back
    const managed = all.filter((x) => !x.get).map((x) => x.key);
    const snapshot = () => ({ id: c.id, state: Object.fromEntries(managed.map((k) => [k, state[k]])), more });
    function restore(snap) {
      if (!snap) return;
      Object.entries(snap.state || {}).forEach(([k, v]) => { if (managed.includes(k) && v != null && state[k] !== v) { state[k] = v; if (c.onChange) c.onChange(k, v, state); } });
      if (snap.more != null && $('.tp-more', panel)) { more = !!snap.more; $('.tp-more', panel).setAttribute('aria-expanded', String(more)); $('.tp-rest', panel).hidden = !more; }
      close(); sync();
    }
    const api = { el: panel, slot: $('.tp-slot', panel), state, sync, set, setMore, isMore: () => more, close: () => close(), snapshot, restore };
    instances.push(api);
    return api;
  }

  const instances = [];
  return { version: VERSION, create, instances };
});
