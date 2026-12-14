// Builds the articles app and places it inside ../index.html (between markers),
// right before the site's page-router script so it replaces the old articles module.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const out = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  loader: { '.css': 'text' },
  legalComments: 'none',
  write: false,
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
writeFileSync('dist-articles-app.js', js);

const START = '<!-- inicio-articles-app:start -->';
const END = '<!-- inicio-articles-app:end -->';
const block = `${START}<script>${js}</script>${END}`;
let html = readFileSync('../index.html', 'utf8');
if (html.includes(START)) {
  html = html.slice(0, html.indexOf(START)) + block + html.slice(html.indexOf(END) + END.length);
} else {
  const anchor = "<script>(() => {\n  'use strict';\n  const bundle = JSON.parse(document.getElementById('offline-content')";
  const at = html.indexOf(anchor);
  if (at < 0) throw new Error('Could not find the site router script in index.html');
  html = html.slice(0, at) + block + '\n' + html.slice(at);
}
writeFileSync('../index.html', html);
console.log(`articles app: ${(js.length / 1024).toFixed(0)} KB, written into index.html`);
