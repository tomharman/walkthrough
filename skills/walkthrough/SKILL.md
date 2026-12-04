---
name: walkthrough
description: Add recorded walkthroughs to a web prototype using the walkthrough kit (github.com/tomharman/walkthrough). The presenter talks and taps, and viewers play it back in the live prototype with audio, a cursor, chapters, ±30 s, a scrubber and speed up to 2×. Also adds the kit's tools panel, a dark panel of dropdowns for switching screens, data and design variants. Use when someone wants to record, narrate or share a walkthrough or demo of a prototype, add a Record button, add a tools or design-variants panel, write or fix a walkthrough adapter, bake or publish recorded walkthroughs, update the kit in a project, or fix a walkthrough whose playback drifts or taps the wrong thing.
---

# walkthrough

The kit is three files with no dependencies:

| File | What it does |
|---|---|
| `walkthrough.js` | Recording and playback. Sets `window.Walkthrough`. |
| `tools-panel.js` | The tools panel. Sets `window.ToolsPanel`. Optional. |
| `bake.mjs` | Node. Bakes recordings into self-contained pages. |

They're classic scripts rather than modules, so they work from `file://` and in single-file prototypes. The source, docs and a demo are at https://github.com/tomharman/walkthrough. Read `README.md`, `docs/adapter.md` and `docs/format.md` there when you need detail beyond this file.

## Getting the kit

Use a local clone if there is one (look for a `walkthrough` folder beside the project, or in `~/Projects/walkthrough`). Otherwise:

```sh
git clone --depth 1 https://github.com/tomharman/walkthrough.git /tmp/walkthrough-kit
```

Copy the three files into the project at `vendor/walkthrough/`, unless the project already has a vendor folder convention. Copy them rather than linking to a CDN. Copies work offline and behind password gates, and a frozen walkthrough can't break when the kit changes.

## Adding it to a prototype

### 1. Read the prototype first

Answer these from the code before writing anything:

- **Is it one page?** Hash routes and client-side routing are fine. A prototype that loads another page partway through a flow won't replay across it, so say so.
- **Where does the prototype's UI live?** Is it in a scaled or centred device frame? That element goes in `regions`.
- **Where does state live?** One object, a store, React state, or the DOM itself? This decides the adapter.
- **Does it already have a controls panel**, settings drawer or `?params`?
- **Does it save to localStorage?** If so, it needs the `onMode` guard.
- **Are durations centralised?** One helper for animation times or delays makes `setFast` and `setRate` easy.
- **How is it built and published?** Is there a build script, a `dist/` folder, a host with a password gate?

### 2. Add the scripts

In `<head>`, or before the prototype's own script:

```html
<script src="vendor/walkthrough/tools-panel.js"></script>
<script src="vendor/walkthrough/walkthrough.js"></script>
```

Call `Walkthrough.init()` once the prototype has rendered its first state, at the end of its own startup. On a baked page it starts playback straight away, so it must come after the prototype is ready.

### 3. The tools panel, as the default

If the prototype has no panel, offer one, and propose its controls from what the prototype can already switch between: screens, data states, design variants, theme, device. Put the two or three that matter most in `controls`, and the rest under `more`.

```js
const panel = ToolsPanel.create({
  title: 'Design variants', id: '<project>-tools',
  controls: [{ key: 'screen', label: 'Screen', options: [['home', 'Home'], ['cart', 'Cart']] }],
  more: [{ heading: 'View', controls: [{ key: 'theme', label: 'Theme', options: ['Light', 'Dark'] }] }],
  onChange: (key, value, state) => render(),
});
```

- If the prototype already has controls, keep them working. Give each panel control `get` and `set` that drive the existing ones, rather than duplicating state.
- Call `panel.sync()` wherever the prototype changes those values itself.
- Mount the Record button in the panel with `Walkthrough.init({ mount: panel.slot })`. Playback then happens in the panel too: a play button in its title row, which opens out into the scrubber and chapters, and the panel is titled "Walkthrough" (`playerTitle`). `player: 'bar'` keeps the bottom bar instead.
- Ask before replacing an existing panel the user designed. Mounting the Record button in it is often enough.

### 4. Init options

```js
Walkthrough.init({
  id: '<project>',                  // storage name; unique per prototype on one origin
  page: '<file name without .html>',// only if the URL won't match the file the bake step should use
  mount: panel.slot,
  regions: ['#device', '.tp-panel'],// cursor positions line up at any size; the panel last
  anchors: ['[data-screen]'],       // stable containers, if ids are rare
  skipData: ['state'],              // data-* attributes that change with state
  leaving: '.is-leaving',           // elements animating out
  ignoreScroll: '#stage',           // layout scrollers, not user scrolling
  drags: '.sheet',                  // where pointer drags matter (sheets, sliders)
  press: true,                      // false if the app treats pointerdown as a drag start on everything
  adapter,                          // see below
  onMode: (m) => { if (m === 'playback') noSave = true; },
});
```

The defaults are fine for most options. Only set what the prototype needs.

### 5. Decide on the adapter

| The prototype… | Give it |
|---|---|
| is small, renders from scratch, keeps nothing in localStorage | nothing |
| has one known start (home, empty state) | `reset` |
| keeps state in one place | `snapshot` and `restore` |
| has animations or `setTimeout` delays in its own code | `setFast`, `isBusy` |
| has its own animation timings | `setRate` |

Read `docs/adapter.md` before writing one. Things that matter:

- **`snapshot` is saved as JSON.** Keep it to plain data, and deep-copy it with `structuredClone` or `JSON.parse(JSON.stringify())`.
- **`restore` must be instant and complete.**
  - Close every layer with no animation.
  - Put the state back.
  - Re-render.
  - Restore scroll positions in every scroller.
  - Clear inputs, toasts and half-open menus.
  - Restart any timer that should be running in that state, and stop the others.
- **`setFast(true)` must make every duration zero.** That includes delays the code awaits. The clean way is one helper, `const D = (ms) => fast ? 0 : ms / rate`, used everywhere. If durations are scattered, centralising them is worth doing first. Tell the user, since it touches their code.
- **`isBusy` should cover everything async:** animations in flight, closing flags, running timers, locks during a commit.
- **Panel controls without `get`/`set`** are saved and restored by the kit. Controls with them belong in the snapshot.
- **The "More options" open state** belongs in the snapshot: `panel.isMore()`, then `panel.setMore()` on restore.

### 6. Baking and publishing

Recordings go in a folder (`walkthroughs/` or next to the page). Then:

```sh
node vendor/walkthrough/bake.mjs --recordings walkthroughs --pages . --out dist
```

Or from the project's build:

```js
import { bakeWalkthroughs, inlineScripts } from './vendor/walkthrough/bake.mjs';
bakeWalkthroughs({ recordings: 'walkthroughs', pages: '.', out: 'dist', defaultPage: 'index' });
```

- The first bake writes `<name>.page.html` beside the recording: the page frozen, with its scripts inlined. Commit the recording and its frozen page together.
- If the build copies pages into `dist/`, run them through `inlineScripts(html, dir)`, so the published page is one file and survives password gates.
- If the project has a publishing skill or script (Ooda, Netlify, Vercel), use it. Keep whatever access protection the site already has.

### 7. Test it before saying it works

Follow `references/testing.md`. In short:
1. Fake the microphone and catch the download in the browser.
2. Record about 30 seconds with real (trusted) clicks.
3. Play it back at 2×.
4. Check the end state matches the recording.
5. Jump back and check it's fast.

Report what you verified and what you couldn't, such as a real microphone or Safari.

## Sharing a recording someone made

1. Put the `.json` in the walkthroughs folder, with a short name: `walkthrough-2026-12-03.json` or `onboarding-v2.json`.
2. Run the build or bake.
3. Open the baked page locally. Check it loads with the right length and chapters, and that jumping to a late chapter works with no console errors.
4. Commit the `.json` and its `.page.html`, then publish if asked.
5. Give the user the URL. If the site is password-protected, say so.

The audio is inside the JSON as base64. There's no separate audio file.

## Updating the kit in a project

1. Diff the vendored copy against the latest kit, and copy the new files in.
2. Already-baked walkthroughs use their frozen page, so they won't change.
3. If a fix must reach an old walkthrough (a player bug, say), apply it to that recording's `.page.html` too, or delete the frozen page to re-bake on today's prototype. The second only works if the prototype hasn't changed in ways that break the old recording.

## When playback goes wrong

| Symptom | Likely cause | Fix |
|---|---|---|
| A tap lands on the wrong element | Selector not stable: generated classes, state classes, reordering | Add `data-wt-id` to a nearby container, or add it to `anchors`. Add changing classes or attributes to `skipData`. |
| Taps do nothing | The app acts on pointerdown or mousedown, not click | `press: true` (the default) |
| Double actions | The app does its own drag handling on pointerdown everywhere | `press: false`, and record drags with `drags` |
| Catching up is slow | Real timers in the app | `setFast` in an adapter |
| End state differs | Something async wasn't settled before the next event | Make `isBusy` cover it |
| Playback start differs between viewers | localStorage or URL state | `snapshot`/`restore`, or panel controls without `get`/`set` |
| "No sound in this browser" | Audio couldn't be decoded | Check the file has `audio`. Try Chrome. |
| The viewer's own settings changed after watching | The prototype saved during playback | The `onMode` guard |

## Working rules

- Don't change how the prototype looks or behaves to fit the kit, beyond the hooks above. If centralising durations or adding `data-wt-id` touches a lot of code, say so first.
- If the project keeps a changelog or design-decision log, add a line for the walkthrough wiring.
- Recording needs the microphone. Pages must be served over `https` or from `localhost`.
