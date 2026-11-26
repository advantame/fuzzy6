#!/usr/bin/env node
/**
 * npm run talk:bundle -- <id>
 * Build talks/<id>/index.html as dist-talks/<id>.html, suitable for file://.
 * No dev server required. Warn above 16 MB and refuse output above 64 MB.
 */
import { build } from 'vite';
import { mkdir, writeFile, rename, rm, stat } from 'node:fs/promises';
import { resolve, posix } from 'node:path';
import { deckChars, talkAssets } from '../vite.config.js';
import { safeId, supervised } from './inspect/runtime.mjs';

const max = 64_000_000;
await supervised(import.meta.url, async args => {
  const [id] = args;
  if (args.length !== 1 || !safeId(id)) throw new Error('Usage: talk:bundle <id>');
  const root = resolve(import.meta.dirname, '..'), input = `talks/${id}/index.html`;
  let sourceBytes = 0;
  const seen = new Set();
  const { output } = await build({
    configFile: false, root, base: './', publicDir: false, logLevel: 'warn',
    plugins: [deckChars(), talkAssets(), {
      name: 'talk-size-limit', enforce: 'pre',
      async load(id) {
        const path = id.split('?')[0];
        if (!path.startsWith(root + '/') || seen.has(path)) return;
        seen.add(path);
        const file = await stat(path).catch(() => null);
        if (file?.isFile() && !/\.(?:[cm]?js|ts|css|html|json)$/.test(path)) sourceBytes += file.size;
        if (sourceBytes > max) throw new Error('Embedded assets exceed 64 MB');
      },
    }],
    build: { write: false, target: 'es2022', assetsInlineLimit: () => true, modulePreload: false,
      cssCodeSplit: false, rolldownOptions: { input: resolve(root, input), output: { codeSplitting: false } } },
  });
  const files = new Map(output.map(file => [file.fileName, file]));
  let html = files.get(input)?.source;
  if (typeof html !== 'string') throw new Error('Missing HTML entry');
  files.delete(input);
  const size = output.reduce((sum, file) => sum + Buffer.byteLength(file.code ?? file.source ?? ''), 0);
  if (size > max) throw new Error(`HTML bundle exceeds 64 MB (${size} bytes)`);
  function take(url) {
    const path = posix.join(posix.dirname(input), url);
    const file = files.get(path);
    if (!file) throw new Error('Unresolved bundle asset: ' + url);
    files.delete(path);
    return file;
  }
  html = html.replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/gi, (_, url) =>
    '<script type="module">' + take(url).code.replace(/<\/script/gi, '<\\/script') + '</script>');
  html = html.replace(/<link\b(?=[^>]*rel="stylesheet")[^>]*href="([^"]+)"[^>]*>/gi, (_, url) =>
    '<style>' + take(url).source.replace(/<\/style/gi, '<\\/style') + '</style>');
  if (files.size) throw new Error('Bundle contains external files: ' + [...files.keys()].slice(0, 8).join(', '));
  const bytes = Buffer.byteLength(html);
  if (bytes > max) throw new Error(`HTML exceeds 64 MB (${bytes} bytes)`);
  if (bytes > 16_000_000) console.warn('注意: 16 MB を超えました');
  const dir = resolve(root, 'dist-talks'), file = resolve(dir, id + '.html');
  await mkdir(dir, { recursive: true });
  const temp = file + '.' + process.pid + '.tmp';
  try { await writeFile(temp, html, { flag: 'wx' }); await rename(temp, file); }
  finally { await rm(temp, { force: true }); }
  console.log(`${file} — ${bytes} bytes`);
}, 120);
