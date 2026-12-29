// Builds the website for GitHub Pages with clean addresses (iniciohcd.com/about/).
//
// index.html in the repo is the single-file site: every page and every image is packed inside it.
// This build:
//   1. Unpacks the images, fonts and PDFs into normal files, so pages load quickly.
//   2. Writes one copy of the (now small) page per address, e.g. about/index.html, with that
//      page's own title and description, so links work directly and search engines can list them.
//   3. Writes articles/<slug>/index.html for each published article, carrying the article's own
//      title, summary and photo for LinkedIn, WhatsApp and search engines.
//   4. Keeps a/<slug>/ (the old share links) working: they send readers on to /articles/<slug>/.
//   5. 404.html is the site too, so a brand-new article opens even before its page is built.
//
// Usage: node share/build-share-pages.mjs <outDir>   (env: SITE_URL, SUPABASE_URL, SUPABASE_KEY, FORCE_DEPLOY, ARTICLES_JSON)
import { mkdirSync, writeFileSync, readFileSync, cpSync, appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';

const OUT = process.argv[2] || '_site';
const SITE = (process.env.SITE_URL || 'https://iniciohcd.com/').replace(/\/?$/, '/');
const SB = process.env.SUPABASE_URL || 'https://eccfmbebgmeacqarjlpf.supabase.co';
const KEY = process.env.SUPABASE_KEY || 'sb_publishable_MvI3RH3BhXvzXdBHfby-Ww_amifTEuK'; // public read-only key
const VERSION = 'site-2';
const DEFAULT_IMAGE = `${SITE}share/og-default.jpg`;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PRIVATE = new Set(['/admin/', '/404/', '/_article/']);
// Under construction: while true, every public address shows share/under-construction.html
// and search engines are told to stay away. /admin/ keeps working so articles can still be written.
// Set to false to show the full website again.
const UNDER_CONSTRUCTION = false;
const SITE_DESC = 'Inicio HCD helps owner-led businesses build robust processes, capable people and scalable performance.';

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (v) => String(v ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const httpsOnly = (u) => (/^https:\/\/[^\s"'<>]+$/.test(u || '') ? u : null);
const clip = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const write = (path, data) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, data); };

async function published() {
  if (process.env.ARTICLES_JSON) return JSON.parse(readFileSync(process.env.ARTICLES_JSON, 'utf8')); // local testing
  const url = `${SB}/rest/v1/inicio_published_articles?select=slug,title,excerpt,author_name,cover_image_url,cover_image_alt,published_at,updated_at&order=published_at.desc&limit=1000`;
  const res = await fetch(url, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  if (!res.ok) throw new Error(`Supabase answered ${res.status}: ${await res.text()}`);
  return res.json();
}

// ---- 1. Unpack the packed site --------------------------------------------------------------
const OPEN = '<script id="offline-content" type="application/json">';
const source = readFileSync('index.html', 'utf8');
const start = source.indexOf(OPEN) + OPEN.length;
const end = source.indexOf('</script>', start);
if (start < OPEN.length || end < 0) throw new Error('index.html: packed site content not found');
const bundle = JSON.parse(source.slice(start, end));

let unpacked = 0;
for (const [path, value] of Object.entries(bundle.assets)) {
  const m = typeof value === 'string' && value.match(/^data:[^;,]+;base64,(.*)$/s);
  if (!m || !/^\/[A-Za-z0-9._\/-]+$/.test(path) || path.includes('..')) continue;
  write(join(OUT, path), Buffer.from(m[1], 'base64'));
  bundle.assets[path] = path;
  unpacked++;
}
const packedJson = JSON.stringify(bundle).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => (c === '\u2028' ? '\\u2028' : '\\u2029'));
const base = source.slice(0, start) + packedJson + source.slice(end);

// While under construction the admin page carries only the editor: every other address opened
// from inside it (e.g. /admin/#/about/) shows the Under Construction page, and the home page
// that normally sits in the page for visitors without JavaScript is swapped for the editor.
const KEEP_ASSETS = new Set(['/images/inicio-mark-2026.svg', '/favicon-2026.svg', '/fonts/manrope-latin.woff2']);
let adminBase = base;
if (UNDER_CONSTRUCTION) {
  const holding = readFileSync('share/under-construction.html', 'utf8');
  const admin = bundle.pages['/admin/'];
  for (const m of admin.html.matchAll(/data-asset="([^"]+)"/g)) KEEP_ASSETS.add(m[1]);
  const slim = {
    ...bundle,
    pages: {
      '/admin/': admin,
      '/404/': { title: 'Under Construction | Inicio HCD', html: `<main id="main-content" tabindex="-1"><iframe title="Under Construction" srcdoc="${esc(holding)}" style="position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483647;background:#f1f7f4"></iframe></main>` },
    },
    assets: Object.fromEntries(Object.entries(bundle.assets).filter(([k]) => KEEP_ASSETS.has(k))),
  };
  const slimJson = JSON.stringify(slim).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => (c === '\u2028' ? '\\u2028' : '\\u2029'));
  const home = bundle.pages['/'].html;
  const before = source.slice(0, start);
  if (!before.includes(home)) throw new Error('index.html: home page markup not found');
  adminBase = before.replace(home, () => admin.html) + slimJson + source.slice(end);
}

// Swap the head's title, description, robots and social tags for a page's own.
function withHead(html, { title, desc, url, robots = 'index,follow', image = DEFAULT_IMAGE, imageAlt = 'Inicio HCD', type = 'website', extra = '' }) {
  const tags = [
    `<meta name="robots" content="${robots}">`,
    `<meta name="description" content="${esc(desc)}">`,
    `<title>${esc(title)}</title>`,
    `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:site_name" content="Inicio HCD">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta property="og:image:alt" content="${esc(imageAlt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(desc)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    extra,
  ].join('');
  const titleEnd = html.indexOf('</title>');
  if (titleEnd < 0) throw new Error('index.html has no <title>');
  const head = html.slice(0, titleEnd + '</title>'.length)
    .replace(/<meta name="robots"[^>]*>/, '')
    .replace(/<meta name="description"[^>]*>/, '')
    .replace(/<meta (?:property|name)="(?:og|twitter):[^"]*"[^>]*>/g, '')
    .replace(/<title>[\s\S]*?<\/title>/, '');
  return head + tags + html.slice(titleEnd + '</title>'.length);
}

// A page's description: its first proper paragraph of text.
function describe(pageHtml) {
  const main = pageHtml.slice(Math.max(0, pageHtml.indexOf('<main')));
  for (const m of main.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)) {
    const text = unesc(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (text.length >= 50) return clip(text, 160);
  }
  return SITE_DESC;
}

// ---- 2. One page per address -----------------------------------------------------------------
mkdirSync(OUT, { recursive: true });
cpSync('.nojekyll', join(OUT, '.nojekyll'));
cpSync('licenses', join(OUT, 'licenses'), { recursive: true });
write(join(OUT, 'share/og-default.jpg'), readFileSync('share/og-default.jpg'));

const sitemap = [];
for (const [route, page] of Object.entries(bundle.pages)) {
  if (route === '/404/' || route === '/_article/') continue;
  const url = `${SITE}${route.slice(1)}`;
  const isPrivate = PRIVATE.has(route);
  const html = withHead(route === '/admin/' ? adminBase : base, {
    title: unesc(page.title),
    desc: route === '/' ? SITE_DESC : describe(page.html),
    url,
    robots: isPrivate ? 'noindex,nofollow' : 'index,follow',
  });
  write(join(OUT, route, 'index.html'), html);
  if (!isPrivate) sitemap.push(url);
}
write(join(OUT, '404.html'), withHead(base, { title: 'Page Not Found | Inicio HCD', desc: SITE_DESC, url: SITE, robots: 'noindex,nofollow' }));

// ---- 3 & 4. Articles ------------------------------------------------------------------------
const rows = (await published()).filter((a) => SLUG.test(a.slug || ''));
for (const a of rows) {
  const url = `${SITE}articles/${a.slug}/`;
  const title = clip(a.title, 150);
  const desc = clip(a.excerpt, 300) || SITE_DESC;
  const image = httpsOnly(a.cover_image_url) || DEFAULT_IMAGE;
  const imageAlt = clip(a.cover_image_url ? a.cover_image_alt || a.title : 'Inicio HCD Articles', 200);
  const extra = [
    `<meta property="article:author" content="${esc(a.author_name)}">`,
    `<meta property="article:published_time" content="${esc(a.published_at)}">`,
    `<meta property="article:modified_time" content="${esc(a.updated_at)}">`,
    `<meta name="author" content="${esc(a.author_name)}">`,
    `<meta name="ia-version" content="${esc(a.updated_at)}">`,
  ].join('');
  write(join(OUT, 'articles', a.slug, 'index.html'), withHead(base, { title: `${title} | Inicio HCD`, desc, url, image, imageAlt, type: 'article', extra }));
  sitemap.push(url);

  // Old share link: same preview card, then on to the article.
  const target = `/articles/${a.slug}/`;
  write(join(OUT, 'a', a.slug, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | Inicio HCD</title><meta name="robots" content="noindex">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="Inicio HCD">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image"><meta name="ia-version" content="${esc(a.updated_at)}">
<meta http-equiv="refresh" content="0; url=${esc(target)}"><script>location.replace(${JSON.stringify(target)});</script>
</head><body><p><a href="${esc(target)}">Read the article</a></p></body></html>
`);
}

write(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join('\n')}
</urlset>
`);
write(join(OUT, 'robots.txt'), `User-agent: *\nDisallow: /admin/\nSitemap: ${SITE}sitemap.xml\n`);

// ---- Is the live site already up to date? ------------------------------------------------------
const fingerprint = createHash('sha256')
  .update(JSON.stringify([VERSION, UNDER_CONSTRUCTION, SITE, rows.map((a) => [a.slug, a.title, a.excerpt, a.author_name, a.cover_image_url, a.cover_image_alt, a.updated_at])]))
  .digest('hex');
write(join(OUT, 'a', 'manifest.json'), JSON.stringify({ fingerprint, articles: rows.map((a) => ({ slug: a.slug, version: a.updated_at })) }));
let liveFingerprint = null;
try {
  const r = await fetch(`${SITE}a/manifest.json?t=${Date.now()}`, { cache: 'no-store' });
  if (r.ok) liveFingerprint = (await r.json()).fingerprint;
} catch {}
const deploy = process.env.FORCE_DEPLOY === 'true' || liveFingerprint !== fingerprint;

// ---- Under construction: replace every public page --------------------------------------------
if (UNDER_CONSTRUCTION) {
  const { readdirSync, statSync, rmSync } = await import('node:fs');
  const holding = readFileSync('share/under-construction.html', 'utf8');
  const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  for (const file of walk(OUT)) {
    if (!file.endsWith('.html')) continue;
    if (file.startsWith(join(OUT, 'admin') + '/')) continue; // Sir's editor stays
    writeFileSync(file, holding);
  }
  // Photos, the brochure and other files come off the server; only what the holding page and the editor use stays.
  for (const path of Object.keys(bundle.assets)) if (!KEEP_ASSETS.has(path)) rmSync(join(OUT, path), { force: true });
  rmSync(join(OUT, 'licenses', 'IMAGE-SOURCES-2026-12-10.json'), { force: true }); // the photos it lists are gone
  rmSync(join(OUT, 'sitemap.xml'), { force: true });
  writeFileSync(join(OUT, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
}

console.log(`Unpacked ${unpacked} files; page size ${(base.length / 1e6).toFixed(2)} MB; ${rows.length} article page(s). Live site ${deploy ? 'needs an update' : 'is already up to date'}.`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `deploy=${deploy}\n`);
