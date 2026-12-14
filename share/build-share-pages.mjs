// Builds the site for GitHub Pages and adds one small page per published article at a/<slug>/.
// LinkedIn, WhatsApp and others read the title, summary and photo from that page,
// because they ignore everything after "#" in a link. Readers are sent straight on to the article.
// Usage: node share/build-share-pages.mjs <outDir>   (env: SITE_URL, SUPABASE_URL, SUPABASE_KEY, FORCE_DEPLOY)
import { mkdirSync, writeFileSync, readFileSync, cpSync, existsSync, appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const OUT = process.argv[2] || '_site';
const SITE = (process.env.SITE_URL || 'https://ritvikmalladi.github.io/inicio-hcd-preview/').replace(/\/?$/, '/');
const SB = process.env.SUPABASE_URL || 'https://eccfmbebgmeacqarjlpf.supabase.co';
const KEY = process.env.SUPABASE_KEY || 'sb_publishable_MvI3RH3BhXvzXdBHfby-Ww_amifTEuK'; // public read-only key
const VERSION = 'share-pages-1';
const DEFAULT_IMAGE = `${SITE}share/og-default.jpg`;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const httpsOnly = (u) => (/^https:\/\/[^\s"'<>]+$/.test(u || '') ? u : null);
const clip = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };

async function published(sources = { sb: SB, key: KEY }) {
  if (process.env.ARTICLES_JSON) return JSON.parse(readFileSync(process.env.ARTICLES_JSON, 'utf8')); // local testing
  const url = `${sources.sb}/rest/v1/inicio_published_articles?select=slug,title,excerpt,author_name,cover_image_url,cover_image_alt,published_at,updated_at&order=published_at.desc&limit=1000`;
  const res = await fetch(url, { headers: { apikey: sources.key, Authorization: `Bearer ${sources.key}` } });
  if (!res.ok) throw new Error(`Supabase answered ${res.status}: ${await res.text()}`);
  return res.json();
}

function sharePage(a) {
  const pageUrl = `${SITE}a/${a.slug}/`;
  const target = `../../#/articles/${a.slug}/`;
  const title = clip(a.title, 150);
  const desc = clip(a.excerpt, 300);
  const img = httpsOnly(a.cover_image_url) || DEFAULT_IMAGE;
  const alt = clip(a.cover_image_url ? a.cover_image_alt || a.title : 'Inicio HCD Articles', 200);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | Inicio HCD</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(pageUrl)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Inicio HCD">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(pageUrl)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:alt" content="${esc(alt)}">
<meta property="article:author" content="${esc(a.author_name)}">
<meta property="article:published_time" content="${esc(a.published_at)}">
<meta property="article:modified_time" content="${esc(a.updated_at)}">
<meta name="author" content="${esc(a.author_name)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(img)}">
<meta name="ia-version" content="${esc(a.updated_at)}">
<script>location.replace(${JSON.stringify(target)});</script>
<style>body{font-family:Manrope,Arial,sans-serif;color:#133e30;background:#faf9f6;display:grid;place-items:center;min-height:90vh;margin:0;text-align:center;padding:20px}a{color:#1f6a50;font-weight:700}</style>
</head>
<body>
<main><p>Opening the article…</p><h1>${esc(title)}</h1><p><a href="${esc(target)}">Read the article</a></p></main>
</body>
</html>
`;
}

function siteMeta() {
  return [
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Inicio HCD">`,
    `<meta property="og:title" content="Inicio HCD — Structuring Performance">`,
    `<meta property="og:description" content="Business transformation and organisation development.">`,
    `<meta property="og:url" content="${esc(SITE)}">`,
    `<meta property="og:image" content="${esc(DEFAULT_IMAGE)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join('');
}

const rows = (await published()).filter((a) => SLUG.test(a.slug || ''));
const fingerprint = createHash('sha256')
  .update(JSON.stringify([VERSION, SITE, rows.map((a) => [a.slug, a.title, a.excerpt, a.author_name, a.cover_image_url, a.cover_image_alt, a.updated_at])]))
  .digest('hex');

// Is the live site already up to date?
let liveFingerprint = null;
try {
  const r = await fetch(`${SITE}a/manifest.json?t=${Date.now()}`, { cache: 'no-store' });
  if (r.ok) liveFingerprint = (await r.json()).fingerprint;
} catch {}
const deploy = process.env.FORCE_DEPLOY === 'true' || liveFingerprint !== fingerprint;

mkdirSync(OUT, { recursive: true });
for (const f of ['.nojekyll', '404.html']) cpSync(f, join(OUT, f));
cpSync('licenses', join(OUT, 'licenses'), { recursive: true });
mkdirSync(join(OUT, 'share'), { recursive: true });
cpSync('share/og-default.jpg', join(OUT, 'share/og-default.jpg'));

let html = readFileSync('index.html', 'utf8');
if (!html.includes('property="og:title"')) html = html.replace('</title>', `</title>${siteMeta()}`);
writeFileSync(join(OUT, 'index.html'), html);

mkdirSync(join(OUT, 'a'), { recursive: true });
for (const a of rows) {
  mkdirSync(join(OUT, 'a', a.slug), { recursive: true });
  writeFileSync(join(OUT, 'a', a.slug, 'index.html'), sharePage(a));
}
writeFileSync(join(OUT, 'a', 'manifest.json'), JSON.stringify({ fingerprint, articles: rows.map((a) => ({ slug: a.slug, version: a.updated_at })) }));

console.log(`${rows.length} article page(s). Live site ${deploy ? 'needs an update' : 'is already up to date'}.`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `deploy=${deploy}\n`);
