// Inicio HCD Articles: replaces the site's built-in articles module.
// The site router calls window.InicioArticles.mountAll / unmountAll / confirmLeave on every page change.
import css from './styles.css';
import { readConfig, getClient } from './api.js';
import { mountIndex, mountDetail } from './reader.js';
import { mountAdmin } from './admin.js';

const mounted = new Map(); // element -> unmount()
const guards = new Set();

function injectStyles() {
  if (document.getElementById('ia-styles')) return;
  const s = document.createElement('style');
  s.id = 'ia-styles';
  s.textContent = css;
  document.head.append(s);
}

function mountOne(el) {
  if (mounted.has(el)) return;
  injectStyles();
  const cfg = readConfig();
  const sb = cfg.ready ? getClient(cfg) : null;
  const kind = el.dataset.inicioArticles;
  el.classList.add('ia-host');
  if (kind === 'index') mounted.set(el, mountIndex(el, { cfg, sb }));
  else if (kind === 'detail') mounted.set(el, mountDetail(el, { cfg, sb }));
  else if (kind === 'admin') {
    if (!cfg.ready) {
      el.textContent = 'The article editor is not connected yet.';
      return;
    }
    let guard;
    const stop = mountAdmin(el, { cfg, sb, registerDirty: (g) => { guard = g; guards.add(g); } });
    mounted.set(el, () => { stop(); guards.delete(guard); });
  }
}

const InicioArticles = {
  mountAll(root = document) {
    for (const el of root.querySelectorAll('[data-inicio-articles]')) mountOne(el);
  },
  unmountAll(root = document) {
    for (const [el, stop] of mounted) {
      if (root.contains(el) || !el.isConnected) {
        try { stop(); } catch {}
        mounted.delete(el);
      }
    }
  },
  hasUnsavedChanges: () => [...guards].some((g) => g.isDirty()),
  confirmLeave: () => [...guards].every((g) => g.allowLeave()),
};

window.InicioArticles = InicioArticles;
