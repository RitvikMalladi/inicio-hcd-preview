import { createElement } from 'lucide';

// h('div', {className:'x', onClick}, [children]) — small DOM helper, text is always set safely.
export function h(tag, props = {}, children = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'text') el.textContent = v;
    else if (k === 'className') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in el && !['role', 'list', 'form'].includes(k) && !k.startsWith('aria')) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of [].concat(children)) if (c != null && c !== false) el.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}

export function icon(node, size = 18) {
  const svg = createElement(node);
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  return svg;
}

export function button(label, onClick, { variant = 'primary', iconNode, title, type = 'button', className = '' } = {}) {
  return h('button', { type, className: `ia-btn ia-btn-${variant} ${className}`.trim(), onClick, title }, [
    iconNode ? icon(iconNode, 17) : null,
    label ? h('span', { text: label }) : null,
  ]);
}

export function notice(text, kind = 'info') {
  return h('div', { className: `ia-notice ia-notice-${kind}`, role: kind === 'error' ? 'alert' : 'status', text });
}

export function formatDate(iso) {
  try {
    return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function timeAgo(iso) {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return formatDate(iso);
}

// A simple dialog that returns a promise; resolves with the clicked value.
export function dialog({ title, body, actions }) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const close = (v) => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('hashchange', onLeave);
      window.removeEventListener('inicio:route', onLeave);
      prev?.focus?.();
      resolve(v);
    };
    const onLeave = () => close(null);
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(null);
      }
    };
    const box = h('div', { className: 'ia-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [
      h('h2', { text: title }),
      ...[].concat(body || []).map((b) => (typeof b === 'string' ? h('p', { text: b }) : b)),
      h(
        'div',
        { className: 'ia-dialog-actions' },
        actions.map((a) =>
          button(a.label, () => close(typeof a.value === 'function' ? a.value() : a.value), { variant: a.variant || 'secondary' }),
        ),
      ),
    ]);
    const backdrop = h('div', { className: 'ia-backdrop', onClick: (e) => e.target === backdrop && close(null) }, [box]);
    document.body.append(backdrop);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('hashchange', onLeave);
    window.addEventListener('inicio:route', onLeave);
    (box.querySelector('input,textarea,select') || box.querySelector('.ia-dialog-actions button:last-child'))?.focus();
  });
}

export function field(labelText, control, hint) {
  const id = control.id || `ia-f-${Math.random().toString(36).slice(2, 9)}`;
  control.id = id;
  return h('div', { className: 'ia-field' }, [
    h('label', { htmlFor: id, text: labelText }),
    control,
    hint ? h('p', { className: 'ia-hint', text: hint }) : null,
  ]);
}

export function toast(text, kind = 'ok') {
  let host = document.querySelector('.ia-toasts');
  if (!host) {
    host = h('div', { className: 'ia-toasts', 'aria-live': 'polite' });
    document.body.append(host);
  }
  const t = h('div', { className: `ia-toast ia-toast-${kind}`, text });
  host.append(t);
  setTimeout(() => t.classList.add('is-out'), 2600);
  setTimeout(() => t.remove(), 3100);
}
