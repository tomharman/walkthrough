# walkthrough

Record your voice and every tap in a prototype. Then play it back in the live prototype.

Not a video. The real page moves by itself, in time with your voice, with a cursor showing where you pointed. People watching can pause at any point and try things themselves, then press play and it picks up where it was.

I built it after a 15-minute screen recording of a prototype silently failed. This one saves as you go.

- **Recording.** A Record button, a choice of microphone with a level to check it's hearing you, an optional list of chapters you step through as you talk, and one JSON file at the end.
- **Playback.** Play and pause, a scrubber split into chapters, a list of chapters to jump between, and speed up to 2× without the chipmunk voice. With the tools panel, the player sits in the panel's title row and opens out below it when you press play. Without it, it's a bar along the bottom, with back and forward 30 seconds too.
- **Sharing.** A build step bakes each recording into its own page. One HTML file, so it works behind a password and on any static host.
- **A tools panel.** Optional. The dark panel of dropdowns I use to switch a prototype's screens, data and design variants, with a slot for the Record button.

No dependencies, no build step for the kit itself. Three files.

| File | What it does |
|---|---|
| `walkthrough.js` | Recording and playback |
| `tools-panel.js` | The tools panel (optional) |
| `bake.mjs` | Turns recordings into pages (Node) |

## Try it

```sh
git clone https://github.com/tomharman/walkthrough.git
cd walkthrough
python3 -m http.server 8000
```

Open [localhost:8000/demo/](http://localhost:8000/demo/), press **Record**, order a coffee, ask the barista something, and press **Stop and save**. Then **Play it back**.

`demo/?adapter` is the same prototype with an adapter, which makes seeking instant. More on that below.

## Add it to a prototype

Copy the three files into your project (I use `vendor/walkthrough/`), then:

```html
<script src="vendor/walkthrough/tools-panel.js"></script>
<script src="vendor/walkthrough/walkthrough.js"></script>
<script>
  const panel = ToolsPanel.create({
    title: 'Design variants',
    controls: [{ key: 'screen', label: 'Screen', options: [['home', 'Home'], ['basket', 'Basket']] }],
    more: [{ heading: 'View', controls: [{ key: 'theme', label: 'Theme', options: ['Light', 'Dark'] }] }],
    onChange: (key, value, state) => render(state),
  });

  Walkthrough.init({ mount: panel.slot, regions: ['#app'] });
</script>
```

Without the panel, `Walkthrough.init()` on its own puts a floating Record button in the bottom left.

`regions` matters if your prototype is a scaled or centred device frame. Cursor positions are saved relative to it, so they line up on any screen size.

### Using Claude Code?

There's a skill that does the wiring for you. It reads your prototype, copies the kit in, sets up the panel, and writes an adapter if one is worth having. See [Claude Code skill](#claude-code-skill).

## Share a walkthrough

1. **Stop and save** downloads `walkthrough-2026-12-03-1415.json`. Rename it if you like.
2. Put it in a folder, say `walkthroughs/`.
3. Bake it:

   ```sh
   node vendor/walkthrough/bake.mjs --recordings walkthroughs --pages . --out dist
   ```

4. Publish `dist/` wherever you publish. Each recording is now `dist/<name>.html`.

The first bake also freezes a copy of the page beside the recording (`<name>.page.html`), with its scripts inlined. Commit it with the recording. Later changes to the prototype can't knock an older walkthrough out of step. Delete the frozen copy to re-bake on today's prototype.

You can also drop a recording onto the page to play it there, which is handy for checking one before you share it.

From a build script:

```js
import { bakeWalkthroughs, inlineScripts } from './vendor/walkthrough/bake.mjs';
bakeWalkthroughs({ recordings: 'walkthroughs', pages: '.', out: 'dist' });
```

## How it works

Recording keeps the starting state, then every tap, key, typed value, scroll and drag, with its time. It also keeps the cursor track and the audio. Elements are found again by their tag, classes and data attributes, under the nearest stable ancestor, with their text as a check.

Playback runs a clock off the audio and fires each event as the clock passes it. Jumping to a moment puts the starting state back and replays everything up to that moment as fast as the page allows. Going forwards, it carries on from where it is.

### With no adapter

This works on most single-page prototypes as they are.

- Recording starts from a fresh page load, so playback can start from one too. If you've been clicking around, Record reloads the page first.
- Going back reloads the page and replays quickly to the moment you picked. The viewer sees a "Carry on from 1:23" card.
- Fast-forwarding finishes CSS transitions and Web Animations early, and waits for the page to go quiet between taps.
- Speed applies to CSS transitions and Web Animations. Timers in your code still run at normal speed.
- The tools panel's settings are saved with the recording and put back on playback.

### With an adapter

If your prototype keeps its state in one place, five small functions make seeking instant and exact:

```js
Walkthrough.init({
  adapter: {
    snapshot: () => structuredClone(state),           // the state a recording starts from
    restore: (snap) => { state = structuredClone(snap); render(); },
    setFast: (on) => { fast = on; },                  // skip your animations and delays while catching up
    setRate: (r) => { rate = r; },                    // play your animations at r× speed
    isBusy: () => animating > 0,                      // true while anything is still moving
  },
});
```

All five are optional. `reset()` is a simpler alternative to `snapshot` and `restore`. See [docs/adapter.md](docs/adapter.md) for when each one is worth it, with examples.

## Options

| Option | Default | What it's for |
|---|---|---|
| `id` | `'walkthrough'` | Names its storage. Give each prototype on the same site its own. |
| `page` | the file's name | Saved in recordings. The bake step looks for `<page>.html`. |
| `mount` | none | Where the Record button goes. An element or selector, such as `panel.slot`. |
| `wide` | `false` | A full-width Record button, for a sidebar. |
| `button` | `true` | `false` hides the button. Call `Walkthrough.record()` yourself. |
| `regions` | `[]` | Elements cursor positions are measured against. |
| `anchors` | `[]` | Extra selectors for stable ancestors, used to find elements again. |
| `skipData` | `[]` | `data-*` attributes that change with state, so aren't part of an element's identity. |
| `leaving` | none | Selector for elements on their way out. They're never the target of a replayed tap. |
| `ignoreKeys` | none | Keys pressed in here aren't recorded. |
| `ignoreScroll` | none | Scrolling in here is layout, not something you did. |
| `drags` | `'[data-wt-drag]'` | Pointer drags that start in here are recorded, such as sheets and sliders. |
| `keys` | `['Escape']` | Keys recorded on their own. Typing is recorded as values. |
| `press` | `true` | Replays a tap as pointer and mouse events before the click, for UIs that act on pointerdown. |
| `adapter` | none | See above. |
| `onMode` | none | `(mode) => {}`, with `'idle'`, `'recording'` or `'playback'`. Useful for not saving the viewer's settings during playback. |
| `player` | `'auto'` | `'panel'` puts the player in the tools panel the Record button is mounted in. `'bar'` puts it along the bottom. `'auto'` uses the panel when there is one. |
| `playerTitle` | `'Walkthrough'` | The tools panel's title while it holds the player. `null` keeps yours. |

**Stable anchors.** If replays tap the wrong thing, add `data-wt-id="something"` to the containers that matter. Elements with an `id`, `data-wt-id` or `data-tp-key` are always used as anchors.

**Restyling.** Everything is dark by default. Override the `--wt-*` custom properties (`--wt-font`, `--wt-bg`, `--wt-ink`, `--wt-rec` and so on) to restyle both the player and the panel.

## The tools panel

```js
const panel = ToolsPanel.create({
  title: 'Design variants',       // the label in its title row
  id: 'my-prototype',             // names its storage
  controls: [...],                // always visible
  more: [{ heading: 'View', controls: [...] }],   // folded under "More options"
  links: [{ label: 'All controls', href: '?tools' }],
  onChange: (key, value, state) => {},
});
```

A control is `{ key, label, options }`. `options` can be `['a', 'b']`, `[['a', 'A'], ['b', 'B']]` or a function that returns either. The panel keeps the value in `panel.state`, remembers it between visits, and reads `?key=value` from the URL.

If your prototype already has its own controls, give a control `get` and `set` instead, and the panel drives yours:

```js
{ key: 'screen', label: 'Screen', options: () => screens, get: () => current, set: (v) => goTo(v) }
```

It returns `{ el, slot, state, sync, set, setMore, isMore, close }`. Call `panel.sync()` after changing state yourself.

## The file

One JSON file per recording. About 4 MB for 15 minutes, mostly audio (Opus at 32 kbps). See [docs/format.md](docs/format.md).

## What it can't do

- **Recording needs Chrome or Edge**, on `https` or `localhost`, so the microphone can be used. Playback works in Chrome and Edge. Safari and Firefox should work but haven't been tested yet.
- **One page.** Links that load another page aren't followed on playback. Hash links and client-side routing are fine.
- **No canvas apps**, and nothing inside an iframe from another site.
- **No adapter, no instant seeking.** Going back reloads the page.
- **Timers.** Without an adapter, delays in your own code can't be skipped or sped up, so catching up past one takes as long as it does. An adapter's `setFast` fixes that.

## Claude Code skill

`skills/walkthrough/` is a Claude Code skill. It can:
- add the kit to a prototype and write the adapter
- set up baking and publishing
- record a test walkthrough to check it works
- keep the copied kit up to date

```sh
git clone https://github.com/tomharman/walkthrough.git
cp -r walkthrough/skills/walkthrough ~/.claude/skills/
```

Then ask Claude Code to "add walkthroughs to this prototype", or type `/walkthrough`.

## Licence

MIT. Use it, change it, ship it.
