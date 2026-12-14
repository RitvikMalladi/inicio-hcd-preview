import { createClient } from '@supabase/supabase-js';

const DRAFT_FIELDS =
  'id,title,slug,excerpt,body,author_name,revision,first_published_at,created_at,updated_at,cover_image_url,cover_image_alt';
const LIST_FIELDS = 'id,slug,title,excerpt,author_name,published_at,updated_at,cover_image_url,cover_image_alt';
const RESERVED = new Set(['preview-template', 'admin', 'index', 'new']);
export const BUCKET = 'article-images';

export function readConfig() {
  const c = window.InicioArticlesConfig || {};
  const url = typeof c.supabaseUrl === 'string' ? c.supabaseUrl.trim() : '';
  const key = typeof c.publishableKey === 'string' ? c.publishableKey.trim() : '';
  if (!url || !key) return { ready: false };
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || key.startsWith('sb_secret_')) return { ready: false };
    return {
      ready: true,
      url: u.origin,
      key,
      siteUrl: typeof c.siteUrl === 'string' ? c.siteUrl.trim() : '',
      authorName: (typeof c.authorName === 'string' && c.authorName.trim()) || 'Sreedhar Pothupalem',
    };
  } catch {
    return { ready: false };
  }
}

// "Keep me signed in" decides where the session lives: this tab only, or this device.
const REMEMBER = 'inicio-articles-remember';
const storage = {
  getItem: (k) => {
    try {
      return sessionStorage.getItem(k) ?? localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k, v) => {
    try {
      const keep = localStorage.getItem(REMEMBER) === '1';
      (keep ? localStorage : sessionStorage).setItem(k, v);
      (keep ? sessionStorage : localStorage).removeItem(k);
    } catch {}
  },
  removeItem: (k) => {
    try {
      sessionStorage.removeItem(k);
      localStorage.removeItem(k);
    } catch {}
  },
};
export function setRemember(on) {
  try {
    if (on) localStorage.setItem(REMEMBER, '1');
    else localStorage.removeItem(REMEMBER);
  } catch {}
}
export function getRemember() {
  try {
    return localStorage.getItem(REMEMBER) === '1';
  } catch {
    return false;
  }
}

let client;
export function getClient(cfg) {
  if (!client)
    client = createClient(cfg.url, cfg.key, {
      auth: {
        storage,
        storageKey: 'inicio-article-editor-session',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  return client;
}

function must(res) {
  if (res.error) throw res.error;
  return res.data;
}

export function slugify(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 90)
    .replace(/-$/, '');
}
export function validSlug(s) {
  return typeof s === 'string' && s.length >= 3 && s.length <= 100 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && !RESERVED.has(s);
}

export function friendlyError(e) {
  const code = e?.code;
  if (code === 'conflict' || code === '40001')
    return 'This article was changed in another window. Reload it before saving again.';
  if (code === '23505') return 'Another article already uses this web address. Change the address and try again.';
  if (code === '42501' || e?.status === 401 || e?.status === 403)
    return 'Your session has ended. Please sign in again.';
  if (code === '23514') return 'Please check the title, summary, address and content, then try again.';
  if (e?.message && /Failed to fetch|NetworkError|network/i.test(e.message))
    return 'No connection. Your writing is kept on this device; try again when you are back online.';
  return 'Something went wrong. Your writing is still here. Please try again.';
}

export function api(sb) {
  return {
    async published() {
      return must(await sb.from('inicio_published_articles').select(LIST_FIELDS + ',body').order('published_at', { ascending: false }).limit(100)) || [];
    },
    async article(slug) {
      return must(await sb.from('inicio_published_articles').select(LIST_FIELDS + ',body').eq('slug', slug).maybeSingle());
    },
    async isAdmin() {
      const { data, error } = await sb.auth.getUser();
      if (error || !data?.user) return false;
      const r = await sb.rpc('inicio_is_article_admin');
      if (r.error) throw r.error;
      return r.data === true;
    },
    async user() {
      const { data } = await sb.auth.getUser();
      return data?.user || null;
    },
    async drafts() {
      return must(await sb.from('inicio_article_drafts').select(DRAFT_FIELDS).order('updated_at', { ascending: false }).limit(200)) || [];
    },
    async draft(id) {
      return must(await sb.from('inicio_article_drafts').select(DRAFT_FIELDS).eq('id', id).maybeSingle());
    },
    async save(a) {
      const row = {
        title: a.title.trim(),
        slug: a.slug,
        excerpt: a.excerpt.trim(),
        body: a.body,
        author_name: a.author_name.trim(),
        cover_image_url: a.cover_image_url || null,
        cover_image_alt: (a.cover_image_alt || '').trim() || null,
      };
      const res = a.id
        ? await sb.from('inicio_article_drafts').update(row).eq('id', a.id).eq('revision', a.revision).select(DRAFT_FIELDS).maybeSingle()
        : await sb.from('inicio_article_drafts').insert(row).select(DRAFT_FIELDS).single();
      const out = must(res);
      if (!out) throw { code: 'conflict' };
      return out;
    },
    async publish(a) {
      must(await sb.rpc('inicio_publish_article', { article_id: a.id, expected_revision: a.revision }));
    },
    async unpublish(id) {
      must(await sb.rpc('inicio_unpublish_article', { article_id: id }));
    },
    async remove(id) {
      must(await sb.from('inicio_article_drafts').delete().eq('id', id));
    },
    async upload(file, name) {
      const path = `${new Date().getFullYear()}/${name}`;
      must(await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false }));
      return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    },
  };
}
