# The file

A walkthrough is one JSON file.

```js
{
  "v": 1,                          // format version
  "kit": "0.1.0",                  // the walkthrough.js that recorded it
  "page": "index",                 // the page it was recorded on (the bake step looks for index.html)
  "created": "2026-12-03T14:15:00.000Z",
  "dur": 719096,                   // length in ms
  "mime": "audio/webm;codecs=opus",
  "snap": { },                     // the adapter's snapshot, or null
  "tools": [{ "id": "tools", "state": { "theme": "dark" }, "more": false }],   // tools panel settings at the start
  "ev": [ ],                       // events, below
  "cur": [ ],                      // cursor track, below
  "ch": [[0, "Intro"], [57036, "Signing up"]],   // chapters: start time in ms, title
  "audio": "GkXfo59ChoEBQveBAULygQRC…"          // base64, or null for taps only
}
```

## Events

Each event is an array that starts with its time in ms and its type. Elements are located as `[selector, index, text]`: a CSS selector under the nearest stable ancestor, which match it was, and its text (or `null`) as a check.

| Type | Shape | Meaning |
|---|---|---|
| `c` | `[t, 'c', loc]` | a tap |
| `k` | `[t, 'k', key]` | a key on its own, like Escape |
| `i` | `[t, 'i', loc, value]` | an input's value changed |
| `s` | `[t, 's', loc]` | a form was submitted |
| `sc` | `[t, 'sc', loc, scrollTop]` | something scrolled (`'::window'` for the page) |
| `pd` | `[t, 'pd', loc, x, y, region]` | a drag started |
| `pm` | `[t, 'pm', x, y, region]` | a drag moved |
| `pu` | `[t, 'pu', x, y, region]` | a drag ended |

## Cursor

`cur` is flat, four numbers per sample: `t, region, x, y`. `region` is an index into the `regions` option, with x and y in that element's own unscaled pixels, or `-1` for the viewport.

## Size

Opus at 32 kbps is about 4 KB a second, so 15 minutes is about 4 MB once it's base64. Events and cursor add a few hundred KB at most.

## Baked pages

The bake step puts the file inside the page as

```html
<script type="application/json" id="wt-data">{ … }</script>
```

and `Walkthrough.init()` plays it on load. `Walkthrough.baked()` tells you if the page has one.
