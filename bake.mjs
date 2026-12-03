// bake · part of walkthrough · MIT · https://github.com/tomharman/walkthrough
//
// Turns each recording (walkthrough-….json) into its own page: the prototype with the recording baked in,
// so it plays with nothing to upload and passes a host's password gate like any other page.
//
// The first time a recording is baked, the page it was recorded on is frozen beside it (<name>.page.html),
// with its local scripts inlined, so later changes to the prototype can't knock an older walkthrough out of
// step. Commit the frozen copy with the recording. Delete it to re-bake on today's prototype.
//
//   node bake.mjs --recordings walkthroughs --pages . --out dist
//
//   import { bakeWalkthroughs, inlineScripts } from './bake.mjs';
//   bakeWalkthroughs({ recordings: 'walkthroughs', pages: '.', out: 'dist' });
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

// <script src="local.js"></script> becomes the script itself. Remote scripts (http, https, //) are left alone.
export function inlineScripts(html, baseDir) {
  return html.replace(/<script([^>]*?)\ssrc="([^"]+)"([^>]*)><\/script>/g, (tag, before, src, after) => {
    if (/^(https?:)?\/\//.test(src) || src.startsWith('data:')) return tag;
    const file = join(baseDir, src.split(/[?#]/)[0]);
    if (!existsSync(file)) throw new Error(`bake: can't inline ${src} (looked for ${file})`);
    const code = readFileSync(file, 'utf8').replace(/<\/script/gi, '<\\/script');
    return `<script${before}${after}>\n${code}\n</script>`;
  });
}

// the recording goes in as <script type="application/json" id="wt-data">, first thing in <head>
export function bakePage(html, json) {
  const data = (typeof json === 'string' ? json : JSON.stringify(json)).trim().replace(/<\//g, '<\\/');
  const tag = `<script type="application/json" id="wt-data">${data}</script>`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => `${m}\n${tag}`);
  return tag + '\n' + html;
}

export function bakeWalkthroughs({ recordings, pages, out, defaultPage = 'index', freeze = true, log = console.log } = {}) {
  const abs = (p) => (isAbsolute(p) ? p : resolve(process.cwd(), p));
  const recDir = abs(recordings), pageDir = abs(pages || recordings), outDir = abs(out);
  let files;
  try { files = readdirSync(recDir).filter((f) => f.endsWith('.json')); } catch (e) { return []; }
  mkdirSync(outDir, { recursive: true });
  return files.map((f) => {
    const name = f.replace(/\.json$/, '');
    const json = readFileSync(join(recDir, f), 'utf8');
    const frozen = join(recDir, `${name}.page.html`);
    let page;
    if (existsSync(frozen)) page = readFileSync(frozen, 'utf8');
    else {
      const rec = JSON.parse(json);
      const src = join(pageDir, `${rec.page || defaultPage}.html`);
      if (!existsSync(src)) throw new Error(`bake: ${f} was recorded on "${rec.page}", but ${src} doesn't exist`);
      page = inlineScripts(readFileSync(src, 'utf8'), dirname(src));
      if (freeze) { writeFileSync(frozen, page); log(`froze ${frozen}`); }
    }
    const html = bakePage(page, json);
    const dest = join(outDir, `${name}.html`);
    writeFileSync(dest, html);
    log(`${dest} written (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(1)} MB)`);
    return dest;
  });
}

// run from the command line
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = {};
  for (let i = 2, argv = process.argv; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2), v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) args[k] = true; else { args[k] = v; i++; }
  }
  if (!args.recordings || !args.out) {
    console.log('usage: node bake.mjs --recordings <folder of .json> --out <folder> [--pages <folder of pages>] [--default-page index] [--no-freeze]');
    process.exit(1);
  }
  bakeWalkthroughs({ recordings: args.recordings, pages: args.pages, out: args.out, defaultPage: args['default-page'] || 'index', freeze: !args['no-freeze'] });
}
