/*! walkthrough · MIT · https://github.com/tomharman/walkthrough
 *
 * Record your voice and every tap in a prototype, then play it back in the live prototype: not a video,
 * the real page moving by itself in time with your voice, with a cursor, chapters, ±30 s, a scrubber and
 * speed up to 2×. A recording is one JSON file (events, cursor, chapters and the audio as base64).
 *
 *   <script src="walkthrough.js"></script>
 *   <script> Walkthrough.init({ regions: ['#app'] }); </script>
 *
 * With no adapter it works on any single-page prototype: recording starts from a fresh page load, and going
 * back reloads the page and replays quickly to the moment you picked. An adapter (snapshot, restore, setFast,
 * setRate, isBusy) makes seeking instant. See README.md.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Walkthrough = api;
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const VERSION = '0.3.0';
  const DATA_ID = 'wt-data';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const r1 = (n) => Math.round(n * 10) / 10;
  const baked = () => !!document.getElementById(DATA_ID);

  const DEFAULTS = {
    id: 'walkthrough',          // names its storage; give each prototype on the same site its own
    page: null,                 // the page name saved in recordings (the build looks for <page>.html); defaults to this file's name
    mount: null,                // where the Record button goes: an element or selector (a ToolsPanel's .slot); default floats bottom left
    wide: false,                // a full-width Record button, for a sidebar
    button: true,               // false: no Record button, call .record() yourself
    regions: [],                // elements cursor positions are measured against (selectors, elements or functions), so they line up at any screen size
    anchors: [],                // extra selectors for stable ancestors, used to find the same element again
    skipData: [],               // extra data-* attributes that change with state, so aren't part of an element's identity
    leaving: null,              // selector for elements on their way out, never the target of a replayed tap
    ignoreKeys: null,           // selector: keys pressed in here aren't recorded
    ignoreScroll: null,         // selector: scrolling in here is layout, not something you did
    drags: '[data-wt-drag]',    // selector: pointer drags that start in here are recorded (sheets, sliders)
    keys: ['Escape'],           // keys recorded on their own (typing is recorded as values)
    press: true,                // replay a tap as pointer and mouse events before the click, for UIs that act on pointerdown
    adapter: null,              // { snapshot, restore, reset, setFast, setRate, isBusy }: see README
    onMode: null,               // (mode) => {}: 'idle' | 'recording' | 'playback'
    player: 'auto',             // 'panel': the player sits in the tools panel's title row; 'bar': a bar along the bottom; 'auto': the panel when mounted in one
    playerTitle: 'Walkthrough', // the tools panel's title while it holds the player (null keeps yours)
  };

  let o = null;                 // options
  let A = {};                   // the adapter
  let P = null;                 // the walkthrough playing
  let rec = null;               // the recording in progress
  let last = null;              // the last file saved, for Play it back
  let FAST = false;
  let touched = false;          // has anyone used the page since it loaded? (without an adapter, recordings start from a fresh page)
  let lastMut = 0;

  /* ---------------------------------------------------------------------------------------------
     Styles: the same dark treatment as the tools panel. Override the --wt-* tokens to restyle.
  ---------------------------------------------------------------------------------------------- */
  const STYLE = `
:where(:root) { --wt-font: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; --wt-bg: #15181B; --wt-bg-2: #1B1F22; --wt-hover: #22272B; --wt-line: #2C3237; --wt-line-2: #5D656C; --wt-ink: #ECEFF1; --wt-dim: #9AA3AA; --wt-well: #0B0D0E; --wt-rec: #E5484D; --wt-z: 2147483000; }
.wt { font: 13px/1.35 var(--wt-font); color: var(--wt-ink); box-sizing: border-box; }
.wt *, .wt *::before, .wt *::after { box-sizing: border-box; }
.wt button { font: inherit; color: inherit; background: none; border: 0; margin: 0; cursor: pointer; }
.wt-recbtn { display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px 3px 7px; border-radius: 999px; border: 1px solid var(--wt-line) !important; background: var(--wt-bg-2) !important; color: var(--wt-ink); font: 600 11px/1.3 var(--wt-font) !important; letter-spacing: 0.02em; text-transform: none; }
.wt-recbtn i { width: 7px; height: 7px; border-radius: 50%; background: var(--wt-rec); }
.wt-recbtn:hover { background: var(--wt-hover) !important; }
.wt-recbtn.wide { width: 100%; justify-content: center; gap: 8px; margin-bottom: 4px; padding: 9px 12px; border-radius: 12px; background: var(--wt-bg) !important; font-size: 13px !important; font-weight: 500 !important; }
.wt-recbtn.float { position: fixed; left: 16px; bottom: 16px; z-index: calc(var(--wt-z) - 10); padding: 7px 12px 7px 10px; font-size: 12px !important; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); }
.wt-recbtn[hidden] { display: none; }
.wt-pill, .wt-bar { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); z-index: calc(var(--wt-z) + 2); display: flex; align-items: center; gap: 8px; padding: 6px; background: var(--wt-bg); border: 1px solid var(--wt-line); border-radius: 14px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); max-width: calc(100vw - 32px); }
.wt-pill { padding-left: 12px; white-space: nowrap; }
.wt-pill > span { overflow: hidden; text-overflow: ellipsis; }
.wt-dim { color: var(--wt-dim); }
.wt-pill b { font-weight: 600; font-variant-numeric: tabular-nums; }
.wt-btn { padding: 7px 12px !important; border-radius: 9px; background: var(--wt-hover) !important; }
.wt-btn:hover { background: var(--wt-line) !important; }
.wt-btn.primary { background: var(--wt-ink) !important; color: var(--wt-bg) !important; font-weight: 600 !important; }
.wt-btn.primary:hover { background: #fff !important; }
.wt-level { width: 10px; height: 10px; border-radius: 50%; background: var(--wt-rec); flex: none; transition: transform 90ms linear; }
.wt-bar { width: min(640px, calc(100vw - 32px)); gap: 4px; padding-right: 10px; z-index: calc(var(--wt-z) + 4); }
.wt-bar:has(.wt-chap) { width: min(800px, calc(100vw - 32px)); }
.wt-bar button { width: 36px; height: 36px; display: grid; place-items: center; border-radius: 10px; flex: none; color: var(--wt-ink); }
.wt-bar button:hover { background: var(--wt-hover); }
.wt-bar svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.wt-bar svg text { fill: currentColor; stroke: none; font: 700 6.6px/1 var(--wt-font); }
.wt-bar .wt-play { width: 40px; height: 40px; background: var(--wt-ink); color: var(--wt-bg); border-radius: 999px; margin: 0 2px; }
.wt-bar .wt-play:hover { background: #fff; }
.wt-bar .wt-play svg, .wt-big-i svg { fill: currentColor; stroke: none; width: 18px; height: 18px; }
.wt-time { flex: none; min-width: 40px; text-align: center; font-size: 12px; font-variant-numeric: tabular-nums; color: var(--wt-dim); }
.wt-time.wt-now { color: var(--wt-ink); }
.wt-track { position: relative; flex: 1; min-width: 60px; height: 28px; cursor: pointer; touch-action: none; }
.wt-track::before { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 4px; margin-top: -2px; border-radius: 2px; background: var(--wt-line); }
.wt-fill { position: absolute; left: 0; top: 50%; height: 4px; margin-top: -2px; border-radius: 2px; background: var(--wt-ink); }
.wt-knob { position: absolute; top: 50%; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; background: var(--wt-ink); }
.wt-tick { position: absolute; top: 50%; width: 2px; height: 10px; margin: -5px 0 0 -1px; border-radius: 1px; background: var(--wt-dim); }
.wt-bar[aria-busy="true"] .wt-fill, .wt-bar[aria-busy="true"] .wt-knob { opacity: 0.45; }
.wt-note { flex: none; font-size: 11.5px; color: var(--wt-dim); white-space: nowrap; }
.wt-note[hidden] { display: none; }
.wt-bar .wt-rate { width: auto; min-width: 44px; padding: 0 8px; font-size: 12.5px; font-weight: 600; font-variant-numeric: tabular-nums; }
.wt-bar .wt-chap { width: auto; max-width: 230px; display: flex; align-items: center; gap: 6px; padding: 0 8px 0 10px; font-size: 12.5px; }
.wt-bar .wt-chap span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wt-bar .wt-chap svg { width: 14px; height: 14px; flex: none; color: var(--wt-dim); }
.wt-chmenu { position: absolute; right: 6px; bottom: calc(100% + 8px); width: min(320px, calc(100vw - 32px)); max-height: 60vh; overflow: auto; display: grid; gap: 1px; padding: 4px; background: var(--wt-bg); border: 1px solid var(--wt-line); border-radius: 12px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4); }
.wt-chmenu[hidden] { display: none; }
.wt-bar .wt-chmenu button { width: 100%; height: auto; display: grid; grid-template-columns: 38px minmax(0, 1fr); gap: 8px; place-items: initial; text-align: left; padding: 8px 10px; border-radius: 8px; }
.wt-chmenu time { font-size: 12px; color: var(--wt-dim); font-variant-numeric: tabular-nums; }
.wt-bar .wt-chmenu button[aria-current="true"] { background: var(--wt-hover); }
.wt-setup { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); z-index: calc(var(--wt-z) + 2); width: min(440px, calc(100vw - 32px)); display: grid; gap: 8px; padding: 14px; background: var(--wt-bg); border: 1px solid var(--wt-line); border-radius: 14px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); }
.wt-setup b { font-size: 14px; font-weight: 600; }
.wt-setup small { font-size: 12px; color: var(--wt-dim); }
.wt-setup textarea { width: 100%; resize: vertical; padding: 10px; background: var(--wt-well); color: var(--wt-ink); border: 1px solid var(--wt-line); border-radius: 10px; font: 13px/1.5 var(--wt-font); }
.wt-setup textarea:focus { outline: none; border-color: var(--wt-line-2); }
.wt-setup b:not(:first-child) { margin-top: 6px; }
.wt-mic { display: flex; align-items: center; gap: 10px; padding: 0 6px 0 12px; background: var(--wt-well); border: 1px solid var(--wt-line); border-radius: 10px; }
.wt-mic:focus-within { border-color: var(--wt-line-2); }
.wt-mic select { flex: 1; min-width: 0; padding: 9px 0; background: none; color: var(--wt-ink); border: 0; outline: none; font: 13px/1.35 var(--wt-font); cursor: pointer; text-overflow: ellipsis; }
.wt-mic select:disabled { cursor: default; opacity: 1; appearance: none; }
.wt-mic select option { background: var(--wt-bg); color: var(--wt-ink); }
.wt-mic .wt-level { background: var(--wt-dim); }
.wt-mic.on .wt-level { background: var(--wt-ink); }
.wt-setup small[hidden] { display: none; }
.wt-row { display: flex; justify-content: flex-end; gap: 8px; }
.wt-chapnow { max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
/* the player in a tools panel: a play button in its title row, then the scrubber and chapters below */
.wt-dockbtns { display: flex; align-items: center; gap: 4px; letter-spacing: 0; text-transform: none; }
.wt-dockbtns[hidden], .wt-dockbtns [hidden], .wt-dock[hidden], .wt-dock [hidden] { display: none !important; }
.wt-dockbtns button { height: 24px; display: grid; place-items: center; border-radius: 7px; color: var(--wt-ink); }
.wt-dockbtns .wt-rate { min-width: 34px; padding: 0 6px !important; font: 600 11.5px/1 var(--wt-font) !important; font-variant-numeric: tabular-nums; color: var(--wt-dim); }
.wt-dockbtns .wt-rate:hover, .wt-dockbtns .wt-dx:hover { background: var(--wt-hover) !important; color: var(--wt-ink); }
.wt-dockbtns .wt-dx { width: 24px; color: var(--wt-dim); }
.wt-dockbtns svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
.wt-dockbtns .wt-dplay { width: 26px; height: 26px; border-radius: 999px; background: var(--wt-ink) !important; color: var(--wt-bg); }
.wt-dockbtns .wt-dplay:hover { background: #fff !important; }
.wt-dockbtns .wt-dplay svg { width: 13px; height: 13px; fill: currentColor; stroke: none; }
.wt-dockbtns .wt-dplay[data-on="false"] svg { margin-left: 2px; }
.wt-dock { display: grid; gap: 2px; padding: 0 0 4px; margin-bottom: 4px; border-bottom: 1px solid var(--wt-line); }
.wt-drow { display: flex; align-items: center; gap: 8px; padding: 2px 8px 0; }
.wt-dock .wt-time { min-width: 0; font-size: 11.5px; }
.wt-segs { display: flex; gap: 3px; height: 22px; align-items: center; }
.wt-segs::before { display: none; }
.wt-seg { position: relative; height: 4px; min-width: 2px; border-radius: 2px; background: var(--wt-line-2); overflow: hidden; transition: height 120ms ease; }
.wt-seg i { position: absolute; left: 0; top: 0; bottom: 0; background: var(--wt-ink); }
.wt-seg.hot { height: 7px; }
.wt-segs .wt-knob { width: 12px; height: 12px; margin: -6px 0 0 -6px; z-index: 1; pointer-events: none; }
.wt-tip { position: absolute; bottom: calc(100% + 2px); transform: translateX(-50%); max-width: 200px; padding: 4px 7px; border-radius: 6px; background: var(--wt-ink); color: var(--wt-bg); font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; z-index: 2; }
.wt-dch { position: relative; }
.wt-dch-btn { width: 100%; display: grid; grid-template-columns: auto minmax(0, 1fr) 14px; gap: 8px; align-items: center; padding: 7px 8px !important; border-radius: 8px; text-align: left; }
.wt-dch-btn:hover, .wt-dch-btn[aria-expanded="true"] { background: var(--wt-hover) !important; }
.wt-dch-l { color: var(--wt-dim); font-size: 12px; font-variant-numeric: tabular-nums; }
.wt-dch-v { text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wt-dch-btn svg { width: 14px; height: 14px; fill: none; stroke: var(--wt-dim); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.wt-dock .wt-chmenu { left: 100%; right: auto; top: 0; bottom: auto; margin-left: 8px; width: 280px; z-index: 3; }
.tp-right .wt-dock .wt-chmenu { left: auto; right: 100%; margin: 0 8px 0 0; }
.wt-dock .wt-chmenu button { width: 100%; display: grid; grid-template-columns: 38px minmax(0, 1fr); gap: 8px; text-align: left; padding: 8px 10px; border-radius: 8px; }
.wt-dock .wt-chmenu button:hover, .wt-dock .wt-chmenu button[aria-current="true"] { background: var(--wt-hover); }
.wt-dock .wt-note { padding: 0 8px 2px; white-space: normal; }
html[data-wt="playback"] .tp-panel:has(.wt-dock) { z-index: calc(var(--wt-z) + 1); }
html[data-wt-live] .tp-panel:has(.wt-dock) > :not(.tp-top):not(.wt-dock) { pointer-events: none; }
@media (max-width: 760px) { .wt-dock .wt-chmenu, .tp-right .wt-dock .wt-chmenu { left: 0; right: 0; top: 100%; width: auto; margin: 4px 0 0; } }
.wt-shield { position: fixed; inset: 0; z-index: var(--wt-z); }
.wt-shield[hidden], .wt-cursor[hidden] { display: none; }
.wt-cursor { position: fixed; left: 0; top: 0; z-index: calc(var(--wt-z) + 6); pointer-events: none; transition: transform 60ms linear; }
.wt-cursor svg { display: block; width: 22px; height: 22px; margin: -3px 0 0 -5px; fill: #15181B; stroke: #fff; stroke-width: 1.4; stroke-linejoin: round; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.45)); }
.wt-ripple { position: fixed; left: 0; top: 0; z-index: calc(var(--wt-z) + 5); pointer-events: none; width: 34px; height: 34px; margin: -17px 0 0 -17px; border-radius: 50%; border: 2px solid var(--wt-rec); background: rgba(229, 72, 77, 0.15); }
.wt-start { position: fixed; inset: 0; z-index: calc(var(--wt-z) + 3); display: grid; place-items: center; padding: 16px; background: rgba(0, 0, 0, 0.5); }
.wt-big { display: flex; align-items: center; gap: 16px; max-width: 420px; padding: 16px 22px 16px 16px !important; text-align: left; background: var(--wt-bg) !important; border: 1px solid var(--wt-line) !important; border-radius: 16px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45); }
.wt-big:hover { background: var(--wt-bg-2) !important; }
.wt-big-i { flex: none; width: 52px; height: 52px; border-radius: 999px; display: grid; place-items: center; background: var(--wt-ink); color: var(--wt-bg); }
.wt-big-i svg { width: 22px; height: 22px; margin-left: 2px; }
.wt-big b { display: block; font-size: 16px; font-weight: 600; }
.wt-big small { display: block; margin-top: 3px; font-size: 12.5px; color: var(--wt-dim); }
`;

  const ICON = {
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.6v12.8a.8.8 0 0 0 1.2.7l10-6.4a.8.8 0 0 0 0-1.4l-10-6.4a.8.8 0 0 0-1.2.7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M5.2 9.2A7.6 7.6 0 1 1 4.6 14"/><path d="M4.6 4.8v4.6h4.6"/><text x="12.6" y="15.4" text-anchor="middle">30</text></svg>',
    fwd: '<svg viewBox="0 0 24 24"><path d="M18.8 9.2A7.6 7.6 0 1 0 19.4 14"/><path d="M19.4 4.8v4.6h-4.6"/><text x="11.4" y="15.4" text-anchor="middle">30</text></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="M6 14.5l6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M6 9.5l6 6 6-6"/></svg>',
    cursor: '<svg viewBox="0 0 24 24"><path d="M5 3.2 18.6 11l-6 1.5-3.1 5.7z"/></svg>',
  };
  const el = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; };
  const inWT = (n) => !!(n && n.closest && n.closest('.wt'));

  /* ---------------------------------------------------------------------------------------------
     Storage: settings in localStorage, a reload's instructions in sessionStorage, and audio and
     files in IndexedDB (too big for the others).
  ---------------------------------------------------------------------------------------------- */
  const ls = {
    get(k) { try { return JSON.parse(localStorage.getItem(`${o.id}:${k}`)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(`${o.id}:${k}`, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  const ss = {
    take(k) { try { const v = sessionStorage.getItem(`${o.id}:${k}`); sessionStorage.removeItem(`${o.id}:${k}`); return v ? JSON.parse(v) : null; } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(`${o.id}:${k}`, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  const idb = (() => {
    let p;
    const db = () => (p = p || new Promise((res, rej) => { const r = indexedDB.open(`${o.id}-walkthrough`, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
    const run = (mode, fn) => db().then((d) => new Promise((res, rej) => { const tx = d.transaction('kv', mode); const req = fn(tx.objectStore('kv')); tx.oncomplete = () => res(req && req.result); tx.onerror = () => rej(tx.error); })).catch(() => null);
    const keys = () => run('readonly', (s) => s.getAllKeys());
    return {
      put: (k, v) => run('readwrite', (s) => s.put(v, k)),
      get: (k) => run('readonly', (s) => s.get(k)),
      del: (k) => run('readwrite', (s) => s.delete(k)),
      keys,
      // the draft is the recording in progress: its meta and every second of audio
      async clearDraft() { const ks = ((await keys()) || []).filter((k) => /^(meta|chunk:)/.test(String(k))); if (ks.length) await run('readwrite', (s) => { ks.forEach((k) => s.delete(k)); }); },
    };
  })();

  /* ---------------------------------------------------------------------------------------------
     Finding the same element again: its tag, classes and data attributes, under the nearest stable
     ancestor, then which match it was, with its text as a check.
  ---------------------------------------------------------------------------------------------- */
  const SKIP_CLS = /^(leaving|flash|flash-msg|shake|dragging|on|off|open|closed|sel|selected|active|picked|done|dim|cur|current|hover|focus|focused|visible|hidden|show|shown|in|out|enter|exit|is-.+|has-.+|css-.+|sc-.+|jsx-.+|.+_[a-zA-Z0-9]{5,})$/;
  const SKIP_DATA = ['state', 'headlessui-state', 'open', 'active', 'selected', 'highlighted', 'focus', 'focused', 'hover', 'disabled', 'cur', 'orientation', 'side', 'align'];
  const stableId = (id) => !!id && !/^:|\d{4,}|^radix-|^headlessui-|^react-|^ember\d/.test(id);
  const qv = (v) => String(v).replace(/["\\]/g, '\\$&');
  let skipData;
  function selfSel(n) {
    let s = n.tagName.toLowerCase();
    if (stableId(n.id)) return s + '#' + CSS.escape(n.id);
    [...n.classList].filter((c) => !SKIP_CLS.test(c)).forEach((c) => { s += '.' + CSS.escape(c); });
    [...n.attributes].forEach((a) => {
      if ((a.name.startsWith('data-') && !skipData.has(a.name.slice(5))) || ['aria-label', 'role', 'type', 'name', 'href', 'for'].includes(a.name)) s += `[${a.name}="${qv(a.value)}"]`;
    });
    return s;
  }
  let anchorSel;
  const named = (a) => stableId(a.id) || a.matches(anchorSel);
  function selOf(n) {
    for (let a = n.parentElement, k = 0; a && a !== document.body && k < 8; a = a.parentElement, k++) if (named(a)) return selfSel(a) + ' ' + selfSel(n);
    return selfSel(n);
  }
  const norm = (n) => (n.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const live = (sel) => {
    if (sel === '::window') return [document.scrollingElement || document.documentElement];
    try { return [...document.querySelectorAll(sel)].filter((x) => !(o.leaving && x.closest(o.leaving)) && !inWT(x)); } catch (e) { return []; }
  };
  const locate = (n, noText) => {
    if (n === document || n === document.documentElement || n === document.scrollingElement) return ['::window', 0, null];
    const sel = selOf(n);
    return [sel, live(sel).indexOf(n), noText ? null : norm(n)];
  };
  async function find([sel, idx, txt], wait) {
    const t0 = performance.now();
    for (;;) {
      const c = live(sel);
      if (txt === null) return c[idx] || c[0] || null;
      const hit = c[idx] && norm(c[idx]) === txt ? c[idx] : c.find((x) => norm(x) === txt);
      if (hit) return hit;
      if (performance.now() - t0 >= wait) return c[idx] || c[0] || null;
      await sleep(40);
    }
  }

  /* positions: inside a region, in its own unscaled pixels (so any screen size lines up); elsewhere, the viewport */
  const regionEls = () => o.regions.map((r) => (typeof r === 'function' ? r() : typeof r === 'string' ? $(r) : r));
  const scaleOf = (n, r) => (n.offsetWidth ? r.width / n.offsetWidth : 1) || 1;
  function toRel(x, y, target) {
    const els = regionEls();
    let i = target ? els.findIndex((n) => n && n.contains(target)) : -1;
    if (i < 0) i = els.findIndex((n) => { if (!n) return false; const r = n.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });
    if (i < 0) return [-1, x, y];
    const n = els[i], r = n.getBoundingClientRect(), s = scaleOf(n, r);
    return [i, (x - r.left) / s, (y - r.top) / s];
  }
  function toClient(i, x, y) {
    const n = i >= 0 ? regionEls()[i] : null;
    if (!n) return [x, y];
    const r = n.getBoundingClientRect(), s = scaleOf(n, r);
    return [r.left + x * s, r.top + y * s];
  }

  /* ---------------------------------------------------------------------------------------------
     The starting state, fast-forwarding and speed: the adapter's job when there is one, otherwise
     fresh page loads, finishing animations early, and DOM-quiet as "settled".
  ---------------------------------------------------------------------------------------------- */
  // can the start be put back in place? (a recording made without an adapter has no snapshot to restore)
  const canReset = () => !!(A.reset || (A.restore && (!P || P.d.snap != null)));
  async function putBack(snap) {
    if (A.restore && (snap != null || !A.reset)) await A.restore(snap);
    else await A.reset();
    toolsBack(P && P.d.tools);
  }
  function setFast(on) { FAST = on; if (A.setFast) A.setFast(on); }
  const anims = () => (document.getAnimations ? document.getAnimations() : []).filter((a) => {
    const t = a.effect && a.effect.target;
    if (t && t.closest && t.closest('.wt')) return false;
    const tm = a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming();
    return a.playState === 'running' && tm && isFinite(tm.endTime);
  });
  function isBusy() {
    if (A.isBusy) return !!A.isBusy();
    const run = anims();
    if (FAST) run.forEach((a) => { try { a.finish(); } catch (e) { /* not finishable */ } });
    return (!FAST && run.length > 0) || performance.now() - lastMut < 60;
  }
  // wait until nothing is moving
  async function settle(max = 3000) {
    const t0 = performance.now();
    let quiet = 0;
    while (performance.now() - t0 < max) {
      await sleep(A.isBusy ? 0 : 16);
      quiet = isBusy() ? 0 : quiet + 1;
      if (quiet >= 3) return;
    }
  }
  function motion(r) { if (A.setRate) A.setRate(r); }
  function mode(m) { document.documentElement.dataset.wt = m; if (o.onMode) o.onMode(m); }

  /* ---------------------------------------------------------------------------------------------
     Recording
  ---------------------------------------------------------------------------------------------- */
  const b64 = (blob) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = () => res(''); fr.readAsDataURL(blob); });
  const fileName = (iso) => { const d = new Date(iso), p = (n) => String(n).padStart(2, '0'); return `walkthrough-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`; };
  function download(obj) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: 'application/json' }));
    a.download = fileName(obj.created);
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return a.download;
  }
  const pageName = () => o.page || decodeURIComponent(location.pathname.split('/').pop() || '').replace(/\.html?$/, '') || 'index';
  const pack = (m, audio) => ({ v: 1, kit: VERSION, page: pageName(), created: m.created, dur: m.dur, mime: m.mime, snap: m.snap == null ? null : m.snap, tools: m.tools || [], ev: m.ev, cur: m.cur, ch: m.ch || [], audio });
  // tools panels on the page: where their settings started
  const panels = () => (typeof window !== 'undefined' && window.ToolsPanel && window.ToolsPanel.instances) || [];
  const toolsNow = () => panels().map((p) => p.snapshot());
  function toolsBack(list) { (list || []).forEach((t) => { const p = panels().find((x) => x.snapshot().id === t.id); if (p) p.restore(t); }); }
  const stamp = () => Math.round(performance.now() - rec.t0);
  const push = (...a) => rec.ev.push([stamp(), ...a]);
  const draft = () => rec && idb.put('meta', { created: rec.created, dur: stamp(), mime: rec.mime, snap: rec.snap, tools: rec.tools, ev: rec.ev, cur: rec.cur, ch: rec.ch });

  // first, the list you'll walk through: each line becomes a chapter you step through while recording
  function setup() {
    if (rec || P || $('.wt-setup')) return;
    pill(null);
    document.body.appendChild(el(`<div class="wt wt-setup" role="dialog" aria-label="Record a walkthrough">
      <b>Microphone</b>
      <div class="wt-mic"><i class="wt-level"></i><select aria-label="Microphone" disabled><option>Asking to use your microphone…</option></select></div>
      <small class="wt-mic-note" hidden></small>
      <b>Chapters</b><small>Optional. Put what you’ll walk through, one per line, and step through them with Next while you record. They become chapters people can jump between.</small>
      <textarea rows="8" placeholder="The home screen&#10;Signing up&#10;The settings, end to end">${esc(ls.get('chapters') || '')}</textarea>
      <div class="wt-row"><button type="button" class="wt-btn" data-wt="cancel-rec">Cancel</button><button type="button" class="wt-btn primary" data-wt="go-rec">Start recording</button></div>
    </div>`));
    $('.wt-setup textarea').focus();
    micPick(ls.get('mic'));
  }

  // the microphone is asked for as the setup card opens, so you can pick one and see it hearing you before you start
  const MIC = { echoCancellation: true, noiseSuppression: true, channelCount: 1 };
  let pre = null, micTok = 0, micNone = false;
  function hearMic(stream) { try { const ac = new AudioContext(); const an = ac.createAnalyser(); an.fftSize = 512; ac.createMediaStreamSource(stream).connect(an); return { ac, an }; } catch (e) { return {}; } }
  function micOff(keepStream) { micTok++; if (!pre) return null; const s = pre.stream; if (pre.ac) pre.ac.close(); if (!keepStream) s.getTracks().forEach((t) => t.stop()); pre = null; return s; }
  async function getMic(id) {
    if (id) { try { return await navigator.mediaDevices.getUserMedia({ audio: { ...MIC, deviceId: { exact: id } } }); } catch (e) { if (e && e.name === 'NotAllowedError') throw e; } }
    return navigator.mediaDevices.getUserMedia({ audio: MIC });   // the saved one is unplugged: use the default
  }
  async function micPick(id) {
    micOff();
    const tok = micTok, sel = $('.wt-mic select'), note = $('.wt-mic-note');
    if (!sel) return;
    micNone = false;
    let stream;
    try { stream = await getMic(id); }
    catch (e) {
      if (tok !== micTok || !$('.wt-setup')) return;
      micNone = true;
      sel.innerHTML = '<option>No microphone</option>'; sel.disabled = true;
      note.textContent = e && e.name === 'NotAllowedError' ? 'The browser isn’t allowing the microphone. Allow it from the address bar to record your voice, or record just your taps.' : 'There’s no microphone to use. You can still record your taps.';
      note.hidden = false;
      return;
    }
    if (tok !== micTok || !$('.wt-setup')) { stream.getTracks().forEach((t) => t.stop()); return; }   // closed or changed while asking
    pre = { stream, ...hearMic(stream) };
    const track = stream.getAudioTracks()[0];
    track.addEventListener('ended', () => { if (pre && pre.stream === stream) micPick(null); });
    $('.wt-mic').classList.add('on');
    micList();
  }
  async function micList() {
    const sel = $('.wt-mic select');
    if (!sel || !pre) return;
    const now = pre.stream.getAudioTracks()[0].getSettings().deviceId;
    const mics = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications');
    if (!pre) return;
    sel.innerHTML = mics.map((d, i) => `<option value="${esc(d.deviceId)}">${esc(d.label || `Microphone ${i + 1}`)}</option>`).join('') || '<option>Microphone</option>';
    sel.value = mics.some((d) => d.deviceId === now) ? now : (mics[0] ? mics[0].deviceId : '');
    sel.disabled = mics.length < 2;
    $('.wt-mic-note').hidden = true;
  }
  function recPill() {
    const r = rec;
    if (!r) return;
    const n = r.titles.length, next = r.titles[r.ci + 1];
    pill(`<i class="wt-level"></i><b class="wt-rt">0:00</b>${n ? `<span class="wt-chapnow"><span class="wt-dim">${r.ci + 1}/${n}</span> ${esc(r.titles[r.ci])}</span>` : `<span class="wt-dim">${r.stream ? 'Recording' : 'Recording taps only, no microphone'}</span>`}${next ? `<button type="button" class="wt-btn" data-wt="next" title="Start the next chapter">Next: ${esc(next)}</button>` : ''}<button type="button" class="wt-btn primary" data-wt="stop">Stop and save</button>`);
  }
  function nextChapter() {
    if (!rec || rec.ci >= rec.titles.length - 1) return;
    rec.ci++;
    rec.ch.push([stamp(), rec.titles[rec.ci]]);
    recPill();
  }
  // without an adapter, a recording starts from a fresh page load, so playback can start from one too
  function goRecord(titles, stream, none) {
    if (!A.snapshot && !canReset() && touched) { if (stream) stream.getTracks().forEach((t) => t.stop()); ss.set('record', { titles }); location.reload(); return; }
    startRec(titles, stream, none);
  }
  async function startRec(titles = [], given = null, none = false) {
    if (rec || P) { if (given) given.getTracks().forEach((t) => t.stop()); return; }
    let stream = given;
    if (!stream && !none) {
      try { stream = await getMic(ls.get('mic')); }
      catch (err) { if (!confirm('The microphone isn’t available, so this would record your taps without your voice. Record anyway?')) return; }
    }
    let snap = null;
    if (A.snapshot) { await settle(1000); snap = await A.snapshot(); }
    else if (A.reset) { setFast(true); try { await A.reset(); } finally { setFast(false); } await settle(1000); }
    const r = { created: new Date().toISOString(), snap, tools: toolsNow(), ev: [], cur: [], chunks: [], mime: '', stream, titles, ci: 0, ch: titles.length ? [[0, titles[0]]] : [] };
    await idb.clearDraft();
    if (stream) {
      const mime = ['audio/webm;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm'].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
      const mr = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32000 });
      r.mr = mr; r.mime = mr.mimeType || mime;
      // every second of audio goes to the browser's storage as it comes, so a crash or a closed tab can't lose it
      mr.ondataavailable = (e) => { if (e.data && e.data.size) { r.chunks.push(e.data); idb.put('chunk:' + String(r.chunks.length).padStart(6, '0'), e.data); } };
      try { const ac = new AudioContext(); const an = ac.createAnalyser(); an.fftSize = 512; ac.createMediaStreamSource(stream).connect(an); r.ac = ac; r.an = an; } catch (e) { /* no level meter */ }
      mr.start(1000);
    }
    r.t0 = performance.now();
    rec = r;
    r.saver = setInterval(draft, 4000);
    draft();
    recPill();
    syncRecBtn();
    mode('recording');
  }
  async function stopRec() {
    const r = rec;
    if (!r) return;
    rec = null;
    clearInterval(r.saver);
    const dur = Math.round(performance.now() - r.t0);
    pill('<span class="wt-dim">Saving…</span>');
    if (r.mr && r.mr.state !== 'inactive') await new Promise((res) => { r.mr.onstop = res; r.mr.stop(); });
    if (r.stream) r.stream.getTracks().forEach((t) => t.stop());
    if (r.ac) r.ac.close();
    const file = pack({ ...r, dur }, r.chunks.length ? await b64(new Blob(r.chunks, { type: r.mime })) : null);
    const name = download(file);
    await idb.clearDraft();
    saved(file, name);
    syncRecBtn();
    mode('idle');
  }
  function saved(file, name) {
    last = file;
    pill(`<span>Saved <b>${esc(name)}</b> <span class="wt-dim">· ${fmt(file.dur)} · in your Downloads</span></span><button type="button" class="wt-btn primary" data-wt="replay">Play it back</button><button type="button" class="wt-btn" data-wt="close">Done</button>`);
  }
  // anything left over from a recording that never got saved (a crash, a closed tab)
  async function checkDraft() {
    const meta = await idb.get('meta');
    if (!meta || !meta.dur || P || rec) return;
    pill(`<span>An unsaved walkthrough <span class="wt-dim">· ${fmt(meta.dur)} · ${new Date(meta.created).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span></span><button type="button" class="wt-btn primary" data-wt="recover">Save it</button><button type="button" class="wt-btn" data-wt="discard">Discard</button>`);
  }
  async function recover() {
    const meta = await idb.get('meta');
    if (!meta) return pill(null);
    const keys = ((await idb.keys()) || []).filter((k) => String(k).startsWith('chunk:')).sort();
    const chunks = (await Promise.all(keys.map((k) => idb.get(k)))).filter(Boolean);
    const file = pack(meta, chunks.length ? await b64(new Blob(chunks, { type: meta.mime })) : null);
    const name = download(file);
    await idb.clearDraft();
    saved(file, name);
  }

  // what gets recorded: taps, a few keys, typing, sending, scrolling, drags, and the cursor
  function listen() {
    let lastClick = null, down = null, lastCur = 0;
    const scT = new Map();
    const touch = (e) => { if (e.isTrusted && !inWT(e.target)) touched = true; };
    ['pointerdown', 'keydown', 'input'].forEach((t) => document.addEventListener(t, touch, true));
    document.addEventListener('click', (e) => {
      if (!rec || !e.isTrusted || inWT(e.target)) return;
      const n = (e.target.closest && e.target.closest('button, a, input, select, textarea, summary, label, [data-act], [data-wt-id], [role], [onclick]')) || e.target;
      if (n === document.body || n === document.documentElement) return;
      if (lastClick && lastClick.n === n && performance.now() - lastClick.t < 30) return;
      lastClick = { n, t: performance.now() };
      push('c', locate(n));
    }, true);
    document.addEventListener('keydown', (e) => {
      if (!rec || !e.isTrusted || !o.keys.includes(e.key) || inWT(e.target)) return;
      if (e.target.closest && e.target.closest(`.tp-panel${o.ignoreKeys ? ', ' + o.ignoreKeys : ''}`)) return;
      push('k', e.key);
    }, true);
    document.addEventListener('input', (e) => {
      const t = e.target;
      if (!rec || !e.isTrusted || inWT(t) || !('value' in t) || ['checkbox', 'radio', 'file'].includes(t.type)) return;
      push('i', locate(t), t.value);
    }, true);
    document.addEventListener('submit', (e) => { if (rec && !inWT(e.target)) push('s', locate(e.target)); }, true);
    document.addEventListener('scroll', (e) => {
      const n = e.target === document ? document.scrollingElement : e.target;
      if (!rec || !(n instanceof Element) || inWT(n) || scT.has(n) || (o.ignoreScroll && n.matches(o.ignoreScroll))) return;
      scT.set(n, setTimeout(() => { scT.delete(n); if (rec && n.isConnected) push('sc', locate(n, true), Math.round(n.scrollTop)); }, 120));
    }, true);
    document.addEventListener('pointerdown', (e) => {
      if (!rec || !e.isTrusted) return;
      { const [reg, x, y] = toRel(e.clientX, e.clientY, e.target); rec.cur.push(stamp(), reg, r1(x), r1(y)); }   // taps without a mouse move still place the cursor
      if (e.button !== 0 || !o.drags || inWT(e.target) || !e.target.closest || !e.target.closest(o.drags)) return;
      const [reg, x, y] = toRel(e.clientX, e.clientY, e.target);
      down = { reg };
      push('pd', locate(e.target.closest('button, [data-act]') || e.target), r1(x), r1(y), reg);
    }, true);
    window.addEventListener('pointermove', (e) => {
      if (!rec || !e.isTrusted) return;
      if (down) { const [x, y] = relIn(down.reg, e); push('pm', r1(x), r1(y), down.reg); }
      const now = performance.now();
      if (now - lastCur > 40) { lastCur = now; const [reg, x, y] = toRel(e.clientX, e.clientY, e.target); rec.cur.push(stamp(), reg, r1(x), r1(y)); }
    }, true);
    window.addEventListener('pointerup', (e) => {
      if (!rec || !down) return;
      const [x, y] = relIn(down.reg, e);
      push('pu', r1(x), r1(y), down.reg);
      down = null;
    }, true);
    window.addEventListener('beforeunload', (e) => { if (rec) { draft(); e.preventDefault(); e.returnValue = ''; } });
    // a drag stays measured against the region it started in, even when it leaves it
    function relIn(reg, e) {
      const n = reg >= 0 ? regionEls()[reg] : null;
      if (!n) return [e.clientX, e.clientY];
      const r = n.getBoundingClientRect(), s = scaleOf(n, r);
      return [(e.clientX - r.left) / s, (e.clientY - r.top) / s];
    }
  }

  /* ---------------------------------------------------------------------------------------------
     Playback. The clock follows the audio; events fire as the clock passes them. Jumping to a
     moment puts the starting state back (only when going backwards) and replays the events up to
     it, as fast as the page allows.
  ---------------------------------------------------------------------------------------------- */
  let chain = Promise.resolve();
  const queue = (fn) => (chain = chain.then(fn).catch((err) => console.error(err)));
  const nowMs = () => (!P.playing ? P.base : P.base + (performance.now() - P.p0) * P.rate);
  function startClock() {
    P.p0 = performance.now();
    P.playing = true;
    motion(P.rate);
    if (P.au && P.base < P.auDur - 50) { P.au.currentTime = P.base / 1000; P.au.playbackRate = P.rate; P.au.play().catch(() => {}); }
  }
  function stopClock() {
    if (!P.playing) return;
    P.base = Math.min(P.dur, nowMs());
    P.playing = false;
    motion(1);
    if (P.au) P.au.pause();
  }
  // the audio is the master: if the clock drifts from it (or it's still starting), follow the audio
  function sync() {
    const a = P.au;
    if (!P.playing || !a || a.paused || a.seeking || a.ended) return;
    const at = a.currentTime * 1000;
    if (at < P.auDur - 50 && Math.abs(at - nowMs()) > 120) { P.base = at; P.p0 = performance.now(); }
  }
  const RATES = [1, 1.25, 1.5, 2];
  const rateLabel = (r) => `${r}×`;
  function setRate(r) {
    if (P.playing) { P.base = nowMs(); P.p0 = performance.now(); motion(r); }
    P.rate = r;
    if (P.au) P.au.playbackRate = r;
    const b = $('.wt-rate');
    if (b) { b.textContent = rateLabel(r); b.setAttribute('aria-label', `Playback speed ${rateLabel(r)}`); }
    ls.set('rate', r);
  }
  // Safari only lets audio start from a tap: start it muted on the first one, so later plays (after catching up) are allowed
  function unlock() {
    const a = P && P.au;
    if (!a || P.unlocked) return;
    P.unlocked = true;
    if (!a.paused) return;
    a.muted = true;
    a.play().then(() => { if (!P.playing) a.pause(); a.muted = false; }).catch(() => { a.muted = false; });
  }
  // decoded audio as a WAV, so a plain audio element can play it faster without changing the pitch
  function wav(buf) {
    const d = buf.getChannelData(0), n = d.length, v = new DataView(new ArrayBuffer(44 + n * 2));
    const str = (k, t) => { for (let i = 0; i < t.length; i++) v.setUint8(k + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const x = Math.max(-1, Math.min(1, d[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return new Blob([v], { type: 'audio/wav' });
  }

  // set an input's value so frameworks that track it (React) see the change too
  function setValue(n, v) {
    const proto = n instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : n instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const set = Object.getOwnPropertyDescriptor(proto, 'value');
    if (set && set.set) set.set.call(n, v); else n.value = v;
  }
  function press(n) {
    const r = n.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const base = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, view: window };
    const p = { ...base, pointerId: 1, isPrimary: true, pointerType: 'mouse' };
    n.dispatchEvent(new PointerEvent('pointerdown', { ...p, buttons: 1 }));
    n.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 }));
    n.dispatchEvent(new PointerEvent('pointerup', { ...p, buttons: 0 }));
    n.dispatchEvent(new MouseEvent('mouseup', { ...base, buttons: 0 }));
  }
  async function apply(e, fast, g) {
    const k = e[1];
    if (k === 'c') {
      const n = await find(e[2], 1200);
      if (g !== P.gen) return false;
      const href = n && n.tagName === 'A' && n.getAttribute('href');
      if (n && !(href && href[0] !== '#')) {
        if (!fast) ripple();
        if (o.press) press(n);
        if (n.isConnected) n.click();
      }
    } else if (k === 'k') {
      const f = document.activeElement;
      (f && f !== document.body && !f.closest('.wt, .tp-panel') ? f : document.body).dispatchEvent(new KeyboardEvent('keydown', { key: e[2], bubbles: true, cancelable: true }));
    } else if (k === 'i' || k === 's') {
      const n = await find(e[2], 600);
      if (g !== P.gen) return false;
      if (n && k === 'i') { setValue(n, e[3]); n.dispatchEvent(new Event('input', { bubbles: true })); if (n.tagName === 'SELECT') n.dispatchEvent(new Event('change', { bubbles: true })); }
      if (n && k === 's') { if (n.requestSubmit) n.requestSubmit(); else n.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }
    } else if (k === 'sc') { const n = await find(e[2], 0); if (n) n.scrollTop = e[3]; }
    else {
      // drags: pd [t,'pd',loc,x,y,region], pm/pu [t,'pm',x,y,region]; older files have no region (0)
      const reg = k === 'pd' ? (e[5] == null ? 0 : e[5]) : (e[4] == null ? 0 : e[4]);
      const [x, y] = toClient(reg, e[k === 'pd' ? 3 : 2], e[k === 'pd' ? 4 : 3]);
      const p = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: k === 'pu' ? 0 : 1, pointerId: 1, isPrimary: true, pointerType: 'mouse' };
      if (k === 'pd') { const n = await find(e[2], 300); if (n) n.dispatchEvent(new PointerEvent('pointerdown', p)); }
      else window.dispatchEvent(new PointerEvent(k === 'pm' ? 'pointermove' : 'pointerup', p));
    }
    if (fast && (k === 'c' || k === 'k' || k === 's' || k === 'pu')) await settle();
    return true;
  }
  async function pump(g) {
    while (P.gen === g && P.playing) {
      const t = nowMs();
      while (P.gen === g && P.ix < P.ev.length && P.ev[P.ix][0] <= t) { if (!(await apply(P.ev[P.ix], false, g))) return; P.ix++; }
      if (P.gen !== g) return;
      if (t >= P.dur) { stopClock(); P.base = P.dur; P.want = false; return; }
      await sleep(30);
    }
  }
  // without an adapter, the way back to the start is a fresh page load
  async function reloadAt(ms, want) {
    if (P.local) await idb.put('play', P.d);
    ss.set('resume', { ms, want: !!want, local: !!P.local });
    location.reload();
    return new Promise(() => {});   // the page is going away
  }
  async function jump(ms) {
    const g = ++P.gen;
    stopClock();
    P.busy = true;
    if (!P.ready || P.dirty || (P.ix > 0 && P.ev[P.ix - 1][0] > ms)) {
      if (!canReset()) return reloadAt(ms, P.want);
      setFast(true);
      try { await putBack(P.d.snap); } finally { setFast(false); }
      P.ix = 0; P.dirty = false; P.ready = true;
    }
    setFast(true);
    try { while (P.ix < P.ev.length && P.ev[P.ix][0] <= ms) { await apply(P.ev[P.ix], true, g); P.ix++; } } finally { setFast(false); }
    await settle(1500);
    P.base = ms;
    P.busy = false;
  }
  const resume = () => { if (P.want && !P.playing) { startClock(); pump(++P.gen); } };
  function seek(ms) {
    P.target = Math.max(0, Math.min(P.dur, ms));
    queue(async () => {
      if (P.target === null) return;
      const m = P.target;
      P.target = null;
      P.going = m;   // so the time shows where you're going while it catches up
      try { await jump(m); } finally { P.going = null; }
      if (P.target === null) resume();
    });
  }
  function play() {
    P.want = true;
    $$('.wt-start').forEach((x) => x.remove());
    queue(async () => {
      if (!P.want || P.playing) return;
      if (P.base >= P.dur - 100) await jump(0);
      else if (P.dirty) await jump(P.base);
      resume();
    });
  }
  function pause() { P.want = false; P.gen++; stopClock(); }
  const skip = (d) => seek((P.target != null ? P.target : nowMs()) + d);

  async function load(data, local, from) {
    mode('playback');
    let rate = Number(ls.get('rate')) || 1;
    P = { d: data, ev: data.ev || [], cur: data.cur || [], ix: 0, base: 0, playing: false, want: false, dirty: false, gen: 0, target: null, dur: data.dur || 0, local, ch: data.ch || [], rate: RATES.includes(rate) ? rate : 1,
      ready: false };
    P.ready = !canReset();   // without a way back to the start, this fresh page load is the start
    syncRecBtn();
    if (dockHost()) dock(); else bar();
    if (!canReset()) { toolsBack(data.tools); await settle(1000); }   // this fresh page, set up the way the recording started
    const at = from ? Math.min(from.ms, P.dur) : 0;
    await new Promise((res) => queue(async () => { await jump(at); res(); }));
    if (data.audio) {
      try {
        const bin = atob(data.audio), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        let ctx;
        try { ctx = new AudioContext({ sampleRate: 16000 }); } catch (e) { ctx = new AudioContext(); }
        const buf = await ctx.decodeAudioData(bytes.buffer);
        ctx.close();
        const a = new Audio(URL.createObjectURL(wav(buf)));
        a.preload = 'auto';
        a.preservesPitch = a.mozPreservesPitch = a.webkitPreservesPitch = true;
        a.playbackRate = P.rate;
        P.au = a;
        P.auDur = buf.duration * 1000;
        P.dur = Math.max(P.dur, P.auDur);
      } catch (e) { P.noAudio = true; }
    } else P.noAudio = true;
    if (!$('.wt-dock')) startCard(at > 0 ? at : 0);
    else if (at > 0) expand();
  }
  // open a file here: straight away on a fresh page (or with an adapter), otherwise after a reload
  async function open(data, local = true) {
    if (!P && !rec && (canReset() || !touched)) return load(data, local);
    await idb.put('play', data);
    ss.set('resume', { ms: 0, want: false, local: true });
    location.reload();
  }

  /* ---------------------------------------------------------------------------------------------
     The controls
  ---------------------------------------------------------------------------------------------- */
  let toastT;
  function pill(html, ms) {
    $$('.wt-pill').forEach((p) => p.remove());
    clearTimeout(toastT);
    if (html) document.body.appendChild(el(`<div class="wt wt-pill" role="status">${html}</div>`));
    if (html && ms) toastT = setTimeout(() => pill(null), ms);
  }
  function syncRecBtn() { $$('.wt-recbtn').forEach((b) => { b.hidden = !!P || !!rec; }); }
  function overlays() {
    $$('.wt-bar, .wt-dock, .wt-dockbtns, .wt-cursor, .wt-shield').forEach((x) => x.remove());
    document.body.appendChild(el('<div class="wt wt-shield" hidden></div>'));
    document.body.appendChild(el(`<div class="wt wt-cursor" hidden>${ICON.cursor}</div>`));
  }
  // drag along the bar to move through the walkthrough
  function scrub(tr, lay) {
    const frac = (e) => { const r = tr.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
    let dragging = false;
    tr.addEventListener('pointerdown', (e) => { dragging = true; tr.setPointerCapture(e.pointerId); P.preview = frac(e) * P.dur; });
    tr.addEventListener('pointermove', (e) => { P.hover = frac(e) * P.dur; if (dragging) P.preview = P.hover; });
    tr.addEventListener('pointerleave', () => { P.hover = null; });
    tr.addEventListener('pointerup', (e) => { if (!dragging) return; dragging = false; const ms = frac(e) * P.dur; P.preview = null; if (lay) expand(); seek(ms); });
    tr.addEventListener('pointercancel', () => { dragging = false; P.preview = null; });
  }
  const chapMenu = () => P.ch.length ? `<div class="wt-chmenu" role="menu" hidden>${P.ch.map(([t, title], i) => `<button type="button" role="menuitem" data-wt="chap" data-i="${i}"><time>${fmt(t)}</time><span>${esc(title)}</span></button>`).join('')}</div>` : '';
  // the player in a tools panel, when the Record button was mounted in one
  function dockHost() {
    if (o.player === 'bar') return null;
    const slot = typeof o.mount === 'string' ? $(o.mount) : o.mount;
    const panel = slot && slot.closest && slot.closest('.tp-panel');
    return panel ? { slot, panel, top: slot.closest('.tp-top') } : null;
  }
  function dock() {
    const { slot, panel, top } = dockHost();
    overlays();
    if (o.playerTitle && top && top.firstElementChild && top.firstElementChild !== slot) { top.firstElementChild.textContent = o.playerTitle; panel.setAttribute('aria-label', o.playerTitle); }
    slot.appendChild(el(`<span class="wt wt-dockbtns">
      <button type="button" class="wt-rate" data-wt="rate" aria-label="Playback speed ${rateLabel(P.rate)}" title="Playback speed" hidden>${rateLabel(P.rate)}</button>
      ${P.local ? `<button type="button" class="wt-dx" data-wt="exit" aria-label="Close the walkthrough" title="Close the walkthrough">${ICON.x}</button>` : ''}
      <button type="button" class="wt-dplay" data-wt="toggle" data-on="false" aria-label="Play the walkthrough" title="Play the walkthrough">${ICON.play}</button>
    </span>`));
    const pane = el(`<div class="wt wt-dock" role="group" aria-label="Walkthrough" hidden>
      <div class="wt-drow"><span class="wt-time wt-now">0:00</span><div class="wt-track wt-segs" role="slider" aria-label="Position" tabindex="0"><span class="wt-tip" hidden></span><i class="wt-knob"></i></div><span class="wt-time wt-dur">0:00</span></div>
      ${P.ch.length ? `<div class="wt-dch"><button type="button" class="wt-dch-btn" data-wt="chapters" aria-haspopup="menu" aria-expanded="false"><span class="wt-dch-l"></span><span class="wt-dch-v"></span>${ICON.down}</button>${chapMenu()}</div>` : ''}
      <small class="wt-note" hidden></small>
    </div>`);
    if (top) top.after(pane); else slot.after(pane);
    scrub($('.wt-segs', pane), true);
  }
  function expand() {
    const d = $('.wt-dock');
    if (!d || !d.hidden) return;
    d.hidden = false;
    $('.wt-dockbtns .wt-rate').hidden = false;
  }
  function bar() {
    overlays();
    document.body.appendChild(el(`<div class="wt wt-bar" role="group" aria-label="Walkthrough">
      <button type="button" data-wt="back" aria-label="Back 30 seconds" title="Back 30 seconds">${ICON.back}</button>
      <button type="button" data-wt="toggle" class="wt-play" aria-label="Play">${ICON.play}</button>
      <button type="button" data-wt="fwd" aria-label="Forward 30 seconds" title="Forward 30 seconds">${ICON.fwd}</button>
      <span class="wt-time wt-now">0:00</span>
      <div class="wt-track" role="slider" aria-label="Position" tabindex="0"><i class="wt-fill"></i><i class="wt-knob"></i></div>
      <span class="wt-time wt-dur">0:00</span>
      <span class="wt-note" hidden></span>
      <button type="button" class="wt-rate" data-wt="rate" aria-label="Playback speed ${rateLabel(P.rate)}" title="Playback speed">${rateLabel(P.rate)}</button>
      ${P.ch.length ? `<button type="button" class="wt-chap" data-wt="chapters" aria-haspopup="menu" aria-expanded="false" title="Chapters"><span></span>${ICON.up}</button>${chapMenu()}` : ''}
      ${P.local ? `<button type="button" data-wt="exit" aria-label="Close the walkthrough" title="Close the walkthrough">${ICON.x}</button>` : ''}
    </div>`));
    scrub($('.wt-track'));
  }
  function startCard(from) {
    $$('.wt-start').forEach((x) => x.remove());
    document.body.appendChild(el(`<div class="wt wt-start"><button type="button" data-wt="toggle" class="wt-big">
      <span class="wt-big-i">${ICON.play}</span>
      <span><b>${from ? `Carry on from ${fmt(from)}` : 'Play the walkthrough'}</b><small>${fmt(P.dur)}${P.ch.length ? ` · ${P.ch.length} chapters` : ''} · it plays in the live prototype. Pause any time to try things yourself.</small></span>
    </button></div>`));
  }
  function ripple() {
    const c = $('.wt-cursor');
    if (!c || c.hidden) return;
    const r = el('<i class="wt wt-ripple"></i>');
    r.style.transform = c.style.transform;
    document.body.appendChild(r);
    const a = r.animate([{ opacity: 1, scale: '0.4' }, { opacity: 0, scale: '1.5' }], { duration: 500 / (P ? P.rate : 1), easing: 'ease-out' });
    a.finished.then(() => r.remove(), () => r.remove());
  }
  function curAt(ms) {
    const c = P.cur;
    let lo = 0, hi = c.length / 4 - 1, k = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (c[m * 4] <= ms) { k = m; lo = m + 1; } else hi = m - 1; }
    return k < 0 ? null : [c[k * 4 + 1], c[k * 4 + 2], c[k * 4 + 3]];
  }
  function frame() {
    requestAnimationFrame(frame);
    const hear = rec || pre;
    if (hear) {
      const t = rec && $('.wt-rt');
      if (t) t.textContent = fmt(performance.now() - rec.t0);
      const lv = $('.wt-level');
      if (lv && hear.an) { const a = new Uint8Array(hear.an.fftSize); hear.an.getByteTimeDomainData(a); let s = 0; for (const v of a) s += (v - 128) * (v - 128); lv.style.transform = `scale(${(1 + Math.min(1.4, Math.sqrt(s / a.length) / 18)).toFixed(2)})`; }
    }
    if (!P) return;
    sync();
    // without an adapter, the page's own CSS and Web Animations follow the speed while it plays
    if (!A.setRate) { const want = P.playing ? P.rate : 1; anims().forEach((a) => { if (a.playbackRate !== want) a.playbackRate = want; }); }
    const b = $('.wt-bar') || $('.wt-dock');
    if (!b) return;
    const docked = b.classList.contains('wt-dock');
    const shown = P.preview != null ? P.preview : P.target != null ? P.target : P.going != null ? P.going : nowMs();
    const f = P.dur ? Math.min(1, shown / P.dur) : 0;
    $('.wt-now', b).textContent = fmt(shown);
    $('.wt-dur', b).textContent = fmt(P.dur);
    const playBtn = $('.wt-play, .wt-dplay'), on = P.want;
    if (playBtn && playBtn.dataset.on !== String(on)) { playBtn.dataset.on = String(on); playBtn.innerHTML = on ? ICON.pause : ICON.play; const l = on ? 'Pause' : docked ? 'Play the walkthrough' : 'Play'; playBtn.setAttribute('aria-label', l); playBtn.title = l; }
    b.setAttribute('aria-busy', String(!!P.busy));
    const note = $('.wt-note', b), msg = P.busy ? 'Catching up…' : P.noAudio && P.d.audio ? 'No sound in this browser' : '';
    note.hidden = !msg; note.textContent = msg;
    const live = !!(P.playing || P.busy);
    $('.wt-shield').hidden = !live;
    document.documentElement.toggleAttribute('data-wt-live', live);
    const chAt = (ms) => { let k = 0; P.ch.forEach(([t], i) => { if (t <= ms) k = i; }); return k; };
    if (docked) {
      // one segment per chapter, like YouTube, each filling as you go
      const tr = $('.wt-segs', b);
      if (P.segDur !== P.dur && P.dur) {
        P.segDur = P.dur;
        $$('.wt-seg', tr).forEach((x) => x.remove());
        const starts = P.ch.length ? P.ch.map(([t]) => t) : [0];
        if (starts[0] > 0) starts.unshift(0);
        P.segs = starts.map((t, i) => [t, i < starts.length - 1 ? starts[i + 1] : P.dur]);
        tr.insertAdjacentHTML('afterbegin', P.segs.map(([a, z]) => `<i class="wt-seg" style="flex: ${Math.max(1, z - a)} 1 0"><i></i></i>`).join(''));
      }
      const segEls = $$('.wt-seg', tr), knob = $('.wt-knob', tr);
      const hot = P.preview != null ? P.preview : P.hover;
      let kx = 0;
      (P.segs || []).forEach(([a, z], i) => {
        const e = segEls[i]; if (!e) return;
        const g = Math.max(0, Math.min(1, (shown - a) / Math.max(1, z - a)));
        e.firstChild.style.width = `${g * 100}%`;
        e.classList.toggle('hot', hot != null && hot >= a && hot < z);
        if (shown >= a && (shown < z || i === P.segs.length - 1)) kx = e.offsetLeft + g * e.offsetWidth;
      });
      knob.style.left = `${kx}px`;
      const tip = $('.wt-tip', tr);
      if (hot != null) {
        tip.hidden = false;
        tip.textContent = P.ch.length ? `${fmt(hot)} · ${P.ch[chAt(hot)][1]}` : fmt(hot);
        const w = tr.offsetWidth, half = Math.min(tip.offsetWidth / 2, w / 2);
        tip.style.left = `${Math.max(half, Math.min(w - half, (hot / P.dur) * w))}px`;
      } else tip.hidden = true;
    } else {
      $('.wt-fill', b).style.width = `${f * 100}%`;
      $('.wt-knob', b).style.left = `${f * 100}%`;
    }
    if (P.ch.length) {
      // chapter ticks on the bar (placed once the length is known), and the one you're in
      if (!docked && P.tickDur !== P.dur) { P.tickDur = P.dur; $$('.wt-tick', b).forEach((x) => x.remove()); P.ch.slice(1).forEach(([t, title]) => $('.wt-track', b).insertAdjacentHTML('beforeend', `<i class="wt-tick" style="left:${(t / P.dur) * 100}%" title="${esc(title)}"></i>`)); }
      const ci = chAt(shown);
      if (P.ci !== ci) {
        P.ci = ci;
        if (docked) { $('.wt-dch-l', b).textContent = `Chapter ${ci + 1}/${P.ch.length}`; $('.wt-dch-v', b).textContent = P.ch[ci][1]; }
        else $('.wt-chap span', b).textContent = `${ci + 1}/${P.ch.length} · ${P.ch[ci][1]}`;
        $$('.wt-chmenu button', b).forEach((x, i) => x.setAttribute('aria-current', String(i === ci)));
      }
    }
    const p = curAt(shown), cur = $('.wt-cursor');
    if (p) { const [x, y] = toClient(p[0], p[1], p[2]); cur.hidden = false; cur.style.transform = `translate(${x}px, ${y}px)`; } else cur.hidden = true;
  }

  function controls() {
    document.addEventListener('change', (e) => {
      if (!(e.target.matches && e.target.matches('.wt-mic select'))) return;
      ls.set('mic', e.target.value);
      micPick(e.target.value);
    });
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => { if (pre) micList(); });
    document.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-wt]');
      if (!(b && b.dataset.wt === 'chapters')) { const m = $('.wt-chmenu'); if (m && !m.hidden) { m.hidden = true; $('[data-wt="chapters"]').setAttribute('aria-expanded', 'false'); } }
      if (!b) {
        // clicking around while paused means the prototype no longer matches the recording: play rebuilds it first
        if (P && !P.playing && !P.busy && e.isTrusted && !inWT(e.target)) P.dirty = true;
        return;
      }
      const a = b.dataset.wt;
      if (a === 'rec') setup();
      else if (a === 'cancel-rec') { micOff(); $('.wt-setup').remove(); }
      else if (a === 'go-rec') {
        const text = $('.wt-setup textarea').value;
        ls.set('chapters', text);
        const stream = micOff(true), none = micNone && !stream;
        $('.wt-setup').remove();
        goRecord(text.split('\n').map((x) => x.trim()).filter(Boolean), stream, none);
      } else if (a === 'next') nextChapter();
      else if (a === 'stop') stopRec();
      else if (a === 'close') pill(null);
      else if (a === 'replay') { pill(null); if (last) open(last, true); }
      else if (a === 'recover') recover();
      else if (a === 'discard') { idb.clearDraft(); pill(null); }
      else if (a === 'exit') { idb.del('play').then(() => location.reload()); }
      else if (!P) return;
      else if (a === 'toggle') { unlock(); expand(); (P.want ? pause : play)(); }
      else if (a === 'rate') setRate(RATES[(RATES.indexOf(P.rate) + 1) % RATES.length]);
      else if (a === 'back') skip(-30000);
      else if (a === 'fwd') skip(30000);
      else if (a === 'chapters') { const m = $('.wt-chmenu'); m.hidden = !m.hidden; b.setAttribute('aria-expanded', String(!m.hidden)); }
      else if (a === 'chap') { unlock(); expand(); $$('.wt-start').forEach((x) => x.remove()); P.want = true; seek(P.ch[Number(b.dataset.i)][0]); }
    });
    document.addEventListener('input', (e) => { if (P && !P.playing && e.isTrusted && !inWT(e.target)) P.dirty = true; }, true);
    document.addEventListener('keydown', (e) => {
      if (!P) return;
      const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
      if (typing) { if (!P.playing && e.isTrusted) P.dirty = true; return; }
      if (e.key === ' ') { e.preventDefault(); unlock(); expand(); (P.want ? pause : play)(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); skip(-30000); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); skip(30000); }
      else if (o.keys.includes(e.key) && !P.playing && e.isTrusted) P.dirty = true;
    }, true);
    // drop a walkthrough file on the page to play it here
    document.addEventListener('dragover', (e) => { if (!rec && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    document.addEventListener('drop', async (e) => {
      const f = e.dataTransfer && e.dataTransfer.files[0];
      if (!f || rec || !/\.json$/i.test(f.name)) return;
      e.preventDefault();
      try { const d = JSON.parse(await f.text()); if (d && d.v === 1 && Array.isArray(d.ev)) open(d, true); else throw new Error('not a walkthrough'); }
      catch (err) { pill('<span>That isn’t a walkthrough file</span>', 2500); }
    });
  }

  /* ---------------------------------------------------------------------------------------------
     Start
  ---------------------------------------------------------------------------------------------- */
  function recButton() {
    if (!o.button) return;
    const host = typeof o.mount === 'string' ? $(o.mount) : o.mount;
    const b = el(`<button type="button" class="wt wt-recbtn${o.wide ? ' wide' : ''}${host ? '' : ' float'}" data-wt="rec" title="Record your voice and taps, to play back in the live prototype"><i></i>Record${o.wide || !host ? ' a walkthrough' : ''}</button>`);
    (host || document.body).appendChild(b);
  }
  function init(options = {}) {
    if (o) return api;
    o = { ...DEFAULTS, ...options };
    A = o.adapter || {};
    skipData = new Set([...SKIP_DATA, ...(o.skipData || [])]);
    anchorSel = ['[data-wt-id]', '.tp-panel', '[data-tp-key]', ...(o.anchors || [])].join(', ');
    const style = document.createElement('style');
    style.id = 'wt-style';
    style.textContent = STYLE;
    document.head.appendChild(style);
    if (!A.isBusy) new MutationObserver((list) => { for (const m of list) { const n = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (n && !inWT(n)) { lastMut = performance.now(); return; } } })
      .observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    listen();
    controls();
    recButton();
    requestAnimationFrame(frame);
    mode('idle');
    // what this page load is for: a baked-in walkthrough, carrying on after a reload, recording, or nothing
    const from = ss.take('resume'), startNow = ss.take('record'), dataEl = document.getElementById(DATA_ID);
    if (dataEl) load(JSON.parse(dataEl.textContent), false, from);
    else if (from && from.local) idb.get('play').then((d) => (d ? load(d, true, from) : checkDraft()));
    else if (startNow) startRec(startNow.titles || []);
    else checkDraft();
    return api;
  }

  const api = {
    version: VERSION,
    init,
    baked,
    record: () => setup(),
    stop: () => stopRec(),
    open: (data) => open(data, true),
    get playing() { return !!(P && P.playing); },
    get recording() { return !!rec; },
    get mode() { return rec ? 'recording' : P ? 'playback' : 'idle'; },
  };
  return api;
});
