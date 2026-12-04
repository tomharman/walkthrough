# Testing a walkthrough in the browser

You can't speak into a microphone, and recording only counts trusted input. So: fake the microphone, catch the download, then drive the prototype with real clicks.

## 1. Serve it

Recording needs `https` or `localhost`. Use the project's dev server, or:

```sh
python3 -m http.server 8000
```

## 2. Fake the microphone and catch the file

Run this in the page before pressing Record, since the setup card asks for the microphone as it opens. It's lost on reload, so run it again after any reload. To test the microphone picker, also replace `navigator.mediaDevices.enumerateDevices` with one that returns a few `audioinput` devices, and have the fake `getUserMedia` read `constraints.audio.deviceId.exact`.

```js
navigator.mediaDevices.getUserMedia = async () => {
  const ac = new AudioContext(), o = ac.createOscillator(), g = ac.createGain(), d = ac.createMediaStreamDestination();
  o.frequency.value = 330; g.gain.value = 0.2; o.connect(g).connect(d); o.start();
  return d.stream;
};
const click = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function () {
  if (this.download) { fetch(this.href).then((r) => r.text()).then((t) => { window.__file = t; }); return; }
  return click.call(this);
};
```

## 3. Record

The kit's own controls don't need trusted clicks, so you can start from script:

```js
document.querySelector('[data-wt="rec"]').click();
document.querySelector('.wt-setup textarea').value = 'First part\nSecond part';
document.querySelector('[data-wt="go-rec"]').click();
```

Without an adapter, if the page has been used since it loaded, Start recording reloads it first. Then step 2 is lost. Start from a freshly loaded page.

Now use the prototype with the browser tool's real clicks and typing, not `element.click()`. Script clicks aren't trusted, so they aren't recorded. Cover:
- a tap that opens something
- typing and sending
- a setting changed in the tools panel
- Escape
- a scroll

Press `[data-wt="next"]` between chapters.

Before stopping, note the end state: the panel values (`[...document.querySelectorAll('.tp-dd-v')].map(x => x.textContent)`), what's open, and the key text on screen. Save it to `localStorage` if a reload will follow.

```js
document.querySelector('[data-wt="stop"]').click();
// after a second or two
const f = JSON.parse(window.__file);
({ dur: f.dur, events: f.ev.length, types: f.ev.map((e) => e[1]).join(''), chapters: f.ch, snap: !!f.snap, audioKB: Math.round((f.audio || '').length / 1024) });
```

Check it has:
- an event for every action
- chapters at the right times
- a snapshot, if there's an adapter
- audio

## 4. Play it back

```js
document.querySelector('[data-wt="replay"]').click();
```

With an adapter this stays on the page. Set `window.__marker = 1` before, and check it's still there after. Without one it reloads.

Then:

```js
const rate = document.querySelector('.wt-rate'); while (rate.textContent !== '2×') rate.click();
document.querySelector('.wt-start [data-wt="toggle"]').click();
// wait for half the recording's length, plus a few seconds
```

**Compare the end state with what you noted.** It should match exactly.

## 5. Seek

- **Back:** `document.querySelector('[data-wt="back"]').click()`, or a chapter: `document.querySelector('[data-wt="chap"][data-i="1"]').click()`.
- **Wait** while `.wt-bar` has `aria-busy="true"`.
- **Check** the state matches that moment.
  - With an adapter it should take well under a second, with no reload.
  - Without one, expect a reload and a "Carry on from" card.

## 6. Bake

Run the bake, open the baked page, and check:
- the duration and chapter count
- that it starts paused on the start card
- that playing reaches the same end state
- no console errors

## What you can't check here

- a real microphone
- real mouse movement (the cursor track only has samples from taps)
- Safari

Say so when you report.
