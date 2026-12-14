import { Link as LinkIcon, MessageCircle, Mail, ArrowLeft, ArrowRight, Clock } from 'lucide';
import { h, icon, notice, formatDate, toast } from './dom.js';
import { api, validSlug } from './api.js';
import { articleHTML, readingMinutes, plainText } from './render.js';

// A taste of the article for cards that have no photo.
function teaser(a, max = 320) {
  let t = '';
  try { t = plainText(a.body); } catch { t = ''; }
  if (a.excerpt && t.startsWith(a.excerpt)) t = t.slice(a.excerpt.length).trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 40)).replace(/[\s,.;:–-]+$/, '')}…`;
}

// Clean addresses (/articles/<slug>/) everywhere except when the site is opened straight from a file.
const useHash = () => location.protocol === 'file:';

export function articleUrl(slug, cfg) {
  const u = new URL(location.href);
  u.search = '';
  if (u.protocol === 'file:' && cfg?.siteUrl) {
    const s = new URL(cfg.siteUrl);
    s.hash = `/articles/${slug}/`;
    return s.href;
  }
  if (useHash()) u.hash = `/articles/${slug}/`;
  else {
    u.pathname = `/articles/${slug}/`;
    u.hash = '';
  }
  return u.href;
}
// The link people share: the article's own address. Its page carries the article's title,
// summary and photo for LinkedIn and others (built by share/build-share-pages.mjs).
export function shareUrl(slug, cfg) {
  if (cfg?.siteUrl && /^https:\/\//.test(cfg.siteUrl)) return `${cfg.siteUrl.replace(/\/?$/, '/')}articles/${slug}/`;
  return articleUrl(slug, cfg);
}
const hrefFor = (slug) => (useHash() ? `#/articles/${slug}/` : `/articles/${slug}/`);
const listHref = () => (useHash() ? '#/articles/' : '/articles/');

function emptyState() {
  return h('div', { className: 'ia-empty ia-empty-public' }, [
    h('h2', { text: 'New perspectives are on their way.' }),
    h('p', { text: 'Articles on business performance, leadership and the way organisations work will appear here as they are published.' }),
    h('a', { href: useHash() ? '#/contact/' : '/contact/', className: 'ia-text-link', text: 'Tell us about your business' }),
  ]);
}

export function mountIndex(el, { cfg, sb }) {
  let alive = true;
  (async () => {
    if (!cfg.ready) return el.replaceChildren(emptyState());
    el.replaceChildren(notice('Loading articles…'));
    try {
      const rows = await api(sb).published();
      if (!alive) return;
      if (!rows.length) return el.replaceChildren(emptyState());
      el.replaceChildren(
        h('div', { className: 'ia-cards' }, rows.map((a, i) =>
          h('article', { className: `ia-card${i === 0 && rows.length !== 2 ? ' ia-card-lead' : ''}${a.cover_image_url ? '' : ' ia-card-text'}` }, [
            a.cover_image_url
              ? h('a', { href: hrefFor(a.slug), className: 'ia-card-media', tabIndex: -1, 'aria-hidden': 'true' }, [
                h('img', { src: a.cover_image_url, alt: '', loading: 'lazy' }),
              ])
              : null,
            h('div', { className: 'ia-card-body' }, [
              h('p', { className: 'ia-card-date', text: `${formatDate(a.published_at)} · ${readingMinutes(a.body)} min read` }),
              h('h2', {}, [h('a', { href: hrefFor(a.slug), text: a.title })]),
              a.excerpt ? h('p', { className: 'ia-card-excerpt', text: a.excerpt }) : null,
              !a.cover_image_url && teaser(a) ? h('p', { className: 'ia-card-teaser', text: teaser(a) }) : null,
              h('div', { className: 'ia-card-foot' }, [
                h('p', { className: 'ia-card-author', text: a.author_name }),
                h('a', { href: hrefFor(a.slug), className: 'ia-card-more', 'aria-label': `Read ${a.title}` }, [h('span', { text: 'Read Article' }), icon(ArrowRight, 16)]),
              ]),
            ]),
          ]),
        )),
      );
    } catch {
      if (alive) el.replaceChildren(notice('Articles could not be loaded. Please check your connection and try again.', 'error'));
    }
  })();
  return () => { alive = false; };
}

export function mountDetail(el, { cfg, sb }) {
  let alive = true;
  const slug = el.dataset.articleSlug || '';
  const back = () => h('a', { href: listHref(), className: 'ia-back' }, [icon(ArrowLeft, 17), h('span', { text: 'All Articles' })]);
  const missing = () => el.replaceChildren(back(), h('div', { className: 'ia-empty ia-empty-public' }, [
    h('h1', { text: 'This article is not available.' }),
    h('p', { text: 'It may no longer be published. You can explore the latest articles instead.' }),
  ]));
  (async () => {
    if (!cfg.ready || !validSlug(slug)) return missing();
    el.replaceChildren(notice('Loading article…'));
    try {
      const a = await api(sb).article(slug);
      if (!alive) return;
      if (!a) return missing();
      const html = articleHTML(a.body);
      const prose = h('div', { className: 'ia-prose ia-reading-body' });
      prose.innerHTML = html;
      const url = shareUrl(a.slug, cfg);
      const shareText = `${a.title}\n\n${url}`;
      const copy = async () => {
        try {
          await navigator.clipboard.writeText(url);
          toast('Link copied.');
        } catch {
          window.prompt('Copy this link:', url);
        }
      };
      const shareLink = (label, iconNode, href) => h('a', { className: 'ia-share-btn', href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': label, title: label }, [iconNode ? icon(iconNode, 18) : h('span', { className: 'ia-in', text: 'in' })]);
      el.replaceChildren(
        back(),
        h('article', { className: 'ia-reading' }, [
          a.cover_image_url ? h('img', { className: 'ia-reading-cover', src: a.cover_image_url, alt: a.cover_image_alt || '' }) : null,
          h('h1', { className: 'ia-reading-title', text: a.title }),
          a.excerpt ? h('p', { className: 'ia-reading-excerpt', text: a.excerpt }) : null,
          h('p', { className: 'ia-reading-byline' }, [
            h('strong', { text: a.author_name }),
            h('span', { text: ` · ${formatDate(a.published_at)} · ` }),
            icon(Clock, 15),
            h('span', { text: ` ${readingMinutes(a.body)} min read` }),
          ]),
          prose,
          h('div', { className: 'ia-share' }, [
            h('p', { text: 'Share This Article' }),
            h('div', { className: 'ia-share-row' }, [
              h('button', { type: 'button', className: 'ia-share-btn', onClick: copy, 'aria-label': 'Copy link', title: 'Copy link' }, [icon(LinkIcon, 18)]),
              shareLink('Share on LinkedIn', null, 'https://www.linkedin.com/feed/?shareActive=true&text=' + encodeURIComponent(shareText)),
              shareLink('Share on WhatsApp', MessageCircle, 'https://wa.me/?text=' + encodeURIComponent(shareText)),
              shareLink('Share by email', Mail, `mailto:?subject=${encodeURIComponent(a.title)}&body=${encodeURIComponent(url)}`),
            ]),
          ]),
        ]),
      );
      document.title = `${a.title} | Inicio HCD`;
    } catch {
      if (alive) el.replaceChildren(back(), notice('The article could not be loaded. Please check your connection and try again.', 'error'));
    }
  })();
  return () => { alive = false; };
}
