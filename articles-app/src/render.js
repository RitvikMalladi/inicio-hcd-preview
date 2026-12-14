// Turns a saved article body into safe HTML for readers.
import { getSchema, getHTMLFromFragment } from '@tiptap/core';
import { Node as PMNode } from '@tiptap/pm/model';
import DOMPurify from 'dompurify';
import { articleExtensions, GOOGLE_FONTS_URL } from './extensions.js';

let schema;
function getArticleSchema() {
  if (!schema) schema = getSchema(articleExtensions());
  return schema;
}

// Articles written in the first editor were saved as a list of simple blocks.
export function legacyToDoc(blocks) {
  const text = (t) => (t ? [{ type: 'text', text: t }] : []);
  const content = [];
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (b.type === 'heading') content.push({ type: 'heading', attrs: { level: 2 }, content: text(b.text) });
    else if (b.type === 'quote')
      content.push({ type: 'blockquote', content: [{ type: 'paragraph', content: text(b.text) }] });
    else if (b.type === 'list')
      content.push({
        type: 'bulletList',
        content: (b.items || []).map((i) => ({ type: 'listItem', content: [{ type: 'paragraph', content: text(i) }] })),
      });
    else
      for (const para of String(b.text || '').split('\n'))
        content.push({ type: 'paragraph', content: text(para) });
  }
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

export function toDoc(body) {
  if (body && typeof body === 'object' && !Array.isArray(body) && body.type === 'doc') return body;
  return legacyToDoc(body);
}

const YOUTUBE_EMBED = /^https:\/\/(www\.)?(youtube-nocookie\.com|youtube\.com)\/embed\/[A-Za-z0-9_-]{6,20}(\?[^"'<>]*)?$/;

let hooked = false;
function hookPurify() {
  if (hooked) return;
  hooked = true;
  DOMPurify.addHook('uponSanitizeElement', (node, data) => {
    if (data.tagName === 'iframe') {
      const src = node.getAttribute('src') || '';
      if (!YOUTUBE_EMBED.test(src)) node.parentNode?.removeChild(node);
    }
  });
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') || '';
      if (!/^(https?:|mailto:|tel:|#)/i.test(href)) node.removeAttribute('href');
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
    if (node.tagName === 'IMG') {
      const src = node.getAttribute('src') || '';
      if (!/^https:\/\//i.test(src)) node.removeAttribute('src');
      node.setAttribute('loading', 'lazy');
    }
    if (node.hasAttribute && node.hasAttribute('style')) {
      // Only colours, fonts, sizes, alignment and spacing; nothing that loads anything.
      const style = node.getAttribute('style');
      if (/url\s*\(|expression|@import|javascript:/i.test(style)) node.removeAttribute('style');
    }
  });
}

export function articleHTML(body) {
  hookPurify();
  let html = '';
  try {
    const s = getArticleSchema();
    const node = PMNode.fromJSON(s, toDoc(body));
    html = getHTMLFromFragment(node.content, s);
  } catch {
    return '<p>This article could not be displayed. Please try again later.</p>';
  }
  return DOMPurify.sanitize(html, {
    ADD_TAGS: ['iframe'],
    ADD_ATTR: ['target', 'allow', 'allowfullscreen', 'frameborder', 'data-variant', 'data-size', 'data-align',
      'data-ia-image', 'data-space-after', 'data-indent', 'data-youtube-video', 'data-type', 'data-checked',
      'colspan', 'rowspan', 'colwidth', 'loading'],
    FORBID_TAGS: ['script', 'style', 'form', 'input', 'object', 'embed'],
  });
}

export function plainText(body) {
  const out = [];
  const walk = (n) => {
    if (!n) return;
    if (n.type === 'text') out.push(n.text);
    (n.content || []).forEach(walk);
    if (n.type !== 'text') out.push(' ');
  };
  walk(toDoc(body));
  return out.join('').replace(/\s+/g, ' ').trim();
}

export function readingMinutes(body) {
  const words = plainText(body).split(' ').filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

export function hasContent(body) {
  const doc = toDoc(body);
  const text = plainText(doc);
  const media = JSON.stringify(doc).match(/"type":"(image|youtube|table)"/);
  return text.length > 0 || !!media;
}

export function ensureFonts(html) {
  if (!/Lora|Merriweather|Playfair|Source Sans/.test(html)) return;
  if (document.querySelector('link[data-ia-fonts]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = GOOGLE_FONTS_URL;
  link.dataset.iaFonts = '';
  document.head.append(link);
}
