# Writing an adapter

Without an adapter, the walkthrough treats a fresh page load as the start, reloads to go back, and waits for the page to go quiet between taps. That's fine for short walkthroughs and simple prototypes.

An adapter is worth writing when:

- **walkthroughs are long.** Going back to minute 12 replays 12 minutes of taps after a reload.
- **the prototype has timers.** A 3-second "Analysing…" step takes 3 seconds every time it's caught up past, unless the adapter can skip it.
- **the prototype remembers things** in localStorage. A fresh page load isn't the same start for everyone, unless the adapter restores it.
- **the start isn't a fresh page.** You want to record from a particular screen or data set.

Every function is optional. Add the ones that help.

```js
Walkthrough.init({
  adapter: {
    snapshot,   // () => state         where a recording starts
    restore,    // (state) => void     put that back (may be async)
    reset,      // () => void          or: a known start, if you can't snapshot
    setFast,    // (on) => void        skip animations and delays while catching up
    setRate,    // (rate) => void      play animations at 1, 1.25, 1.5 or 2× during playback
    isBusy,     // () => boolean       is anything still moving?
  },
});
```

## snapshot and restore

`snapshot()` runs when recording starts. Whatever it returns is saved in the file as JSON, so keep it to plain data: state, which screen is open, scroll positions.

`restore(snap)` runs whenever playback needs the start again: on load, when going backwards, and when a viewer has clicked around and presses play. It should leave the page exactly as it was when recording started, with no animation. If your render is async, return a promise.

```js
snapshot: () => ({ state: structuredClone(state), scroll: list.scrollTop }),
restore: async (snap) => {
  closeEverything({ instant: true });
  state = structuredClone(snap.state);
  render();
  list.scrollTop = snap.scroll;
},
```

Things people forget to put back:

- scroll positions, in lists and in sheets
- anything half-open: menus, sheets, toasts
- text typed into inputs that isn't in state
- timers still running from before. Stop them, and restart the ones that should be running in the restored state.

If the tools panel's values are kept by the panel itself (no `get`/`set`), the walkthrough saves and restores them for you. If your controls use `get`/`set`, they're part of your state, so they're in your snapshot already.

## reset

If you can't snapshot, but you can always get back to one known start (the home screen, empty basket), `reset()` is enough. Recording calls it first, so recordings always start there.

## setFast

While catching up, the walkthrough replays every tap up to the moment you picked. `setFast(true)` is your cue to make that instant: every animation zero length, every delay resolved immediately. `setFast(false)` puts it back.

The pattern that works: run every duration in your prototype through one function.

```js
let fast = false;
const D = (ms) => (fast ? 0 : ms);
const wait = (ms) => (fast ? Promise.resolve() : new Promise((r) => setTimeout(r, D(ms))));
el.animate(frames, { duration: D(300) });
```

and

```js
setFast: (on) => { fast = on; },
```

For CSS transitions, drive their durations from a custom property and set it to 0:

```css
.sheet { transition: transform calc(0.3s * var(--k, 1)); }
```

```js
setFast: (on) => document.documentElement.style.setProperty('--k', on ? 0 : 1),
```

## setRate

Called with 1, 1.25, 1.5 or 2 when playback starts or the speed changes, and with 1 when it pauses. The audio and the clock already follow the speed. This is for your animations and delays, so a sheet opening doesn't lag behind the voice.

```js
let rate = 1;
const D = (ms) => (fast ? 0 : ms / rate);
setRate: (r) => { rate = r; document.documentElement.style.setProperty('--k', 1 / r); },
```

Without `setRate`, the walkthrough speeds up CSS transitions and Web Animations itself, but not your timers.

## isBusy

After each tap while catching up, the walkthrough waits until the page has settled before the next one. Without `isBusy` it watches for DOM changes and running animations. With it, it asks you. That's faster and exact.

Count what's in flight:

```js
let busy = 0;
function anim(el, frames, ms) {
  const a = el.animate(frames, { duration: D(ms), fill: 'forwards' });
  if (fast) { a.finish(); return Promise.resolve(); }
  busy++;
  return a.finished.finally(() => busy--);
}
isBusy: () => busy > 0 || sheetIsClosing || analysisTimer !== null,
```

## Not saving the viewer's settings

During playback the prototype is being driven by someone else's recording. If it saves settings to localStorage, the viewer's own saved settings get overwritten. Use `onMode` to stop that:

```js
let noSave = Walkthrough.baked();   // true on a page with a walkthrough baked in
Walkthrough.init({ onMode: (m) => { if (m === 'playback') noSave = true; } });
function save(k, v) { if (!noSave) localStorage.setItem(k, JSON.stringify(v)); }
```

## Checking it works

1. Record a minute: open things, type something, change a setting in the panel.
2. **Stop and save**, then **Play it back** at 2×. It should end exactly where you stopped.
3. Jump back to the start and forward to the middle. It should take a fraction of a second, with no reload.
4. Pause, click around, press play. It should rebuild and carry on correctly.

If a replayed tap lands on the wrong thing, the element's selector isn't stable enough. Add `data-wt-id` to a container near it, or add a stable selector to `anchors`.
