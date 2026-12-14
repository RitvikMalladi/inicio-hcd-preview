import { Editor } from '@tiptap/core';
import { Placeholder, CharacterCount } from '@tiptap/extensions';
import {
  Plus, LogOut, KeyRound, ArrowLeft, Save, Eye, Send, Link as LinkIcon, EyeOff, Trash2, ImagePlus,
  X, Search, FileText, Settings2,
} from 'lucide';
import { h, icon, button, notice, field, dialog, toast, formatDate, timeAgo } from './dom.js';
import { api, friendlyError, slugify, validSlug } from './api.js';
import { articleExtensions } from './extensions.js';
import { buildToolbar } from './toolbar.js';
import { articleHTML, toDoc, hasContent, readingMinutes, plainText } from './render.js';
import { pickImage, uploadImage } from './images.js';
import { renderLogin } from './login.js';
import { shareUrl } from './reader.js';

const BACKUP_PREFIX = 'inicio-article-backup:';

export function mountAdmin(el, { cfg, sb, registerDirty }) {
  const db = api(sb);
  let alive = true;
  // Sir's private pages: hide the public "Start A Conversation" button in the menu.
  document.body.classList.add('ia-admin-mode');
  let drafts = [];
  let published = [];
  let editor = null;
  let dirty = false;
  let authSub = null;

  registerDirty({ isDirty: () => dirty, allowLeave: () => !dirty || window.confirm('Leave without saving your latest changes?') });
  const beforeUnload = (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', beforeUnload);

  const render = (...nodes) => {
    if (alive) el.replaceChildren(h('div', { className: 'ia-app' }, nodes));
  };
  const show = (...nodes) => {
    destroyEditor();
    render(...nodes);
  };
  function destroyEditor() {
    if (editor) {
      editor.destroy();
      editor = null;
    }
    document.body.classList.remove('ia-no-scroll');
  }
  const okToLeave = () => !dirty || window.confirm('Leave without saving your latest changes?');

  async function start() {
    show(notice('Loading…'));
    try {
      const { data } = await sb.auth.getSession();
      if (!data?.session) return login();
      if (!(await db.isAdmin())) {
        await sb.auth.signOut({ scope: 'local' });
        return login('This account does not have access to the article editor.');
      }
      await dashboard();
    } catch (e) {
      show(notice(friendlyError(e), 'error'), button('Try Again', start, { variant: 'secondary' }));
    }
  }

  function login(message) {
    dirty = false;
    show(renderLogin({ sb, message, onSignedIn: start }));
  }

  async function signOut() {
    if (!okToLeave()) return;
    dirty = false;
    await sb.auth.signOut({ scope: 'local' });
    login();
  }

  async function reload() {
    [drafts, published] = await Promise.all([db.drafts(), db.published()]);
  }

  function statusOf(d) {
    const p = published.find((x) => x.id === d.id);
    if (!p) return { label: 'Draft', kind: 'draft' };
    if (new Date(d.updated_at) - new Date(p.updated_at) > 2000) return { label: 'Published · Unpublished Changes', kind: 'changed' };
    return { label: 'Published', kind: 'live' };
  }

  function header(extra = []) {
    return h('div', { className: 'ia-admin-head' }, [
      h('div', {}, [h('p', { className: 'ia-eyebrow', text: 'Private Editor' }), h('h1', { className: 'ia-admin-title', text: 'Your Articles' })]),
      h('div', { className: 'ia-head-actions' }, [
        ...extra,
        button('Change Password', changePassword, { variant: 'ghost', iconNode: KeyRound }),
        button('Sign Out', signOut, { variant: 'ghost', iconNode: LogOut }),
      ]),
    ]);
  }

  async function dashboard(flash) {
    dirty = false;
    show(notice('Loading your articles…'));
    try {
      await reload();
    } catch (e) {
      return show(notice(friendlyError(e), 'error'), button('Try Again', () => dashboard(), { variant: 'secondary' }));
    }
    const search = h('input', { type: 'search', placeholder: 'Search your articles', 'aria-label': 'Search your articles' });
    const listEl = h('div', { className: 'ia-list' });
    const draw = () => {
      const q = search.value.trim().toLowerCase();
      const rows = drafts.filter((d) => !q || d.title.toLowerCase().includes(q));
      listEl.replaceChildren(
        ...(rows.length
          ? rows.map((d) => {
              const st = statusOf(d);
              return h('button', { type: 'button', className: 'ia-row', onClick: () => openEditor(d) }, [
                d.cover_image_url
                  ? h('img', { className: 'ia-row-thumb', src: d.cover_image_url, alt: '' })
                  : h('span', { className: 'ia-row-thumb ia-row-thumb-empty' }, [icon(FileText, 22)]),
                h('span', { className: 'ia-row-main' }, [
                  h('strong', { text: d.title }),
                  h('span', { className: 'ia-row-meta', text: `Edited ${timeAgo(d.updated_at)} · ${readingMinutes(d.body)} min read` }),
                ]),
                h('span', { className: `ia-chip ia-chip-${st.kind}`, text: st.label }),
              ]);
            })
          : [h('div', { className: 'ia-empty' }, [
              h('h2', { text: q ? 'No articles match your search.' : 'Your first article starts here.' }),
              q ? null : h('p', { text: 'Write privately, preview it, and publish when you are ready. Nothing is public until you press Publish.' }),
              q ? null : button('Write A New Article', () => openEditor(null), { iconNode: Plus }),
            ])]),
      );
    };
    search.addEventListener('input', draw);
    draw();
    const counts = `${drafts.length} article${drafts.length === 1 ? '' : 's'} · ${published.length} published`;
    show(
      header([button('Write A New Article', () => openEditor(null), { iconNode: Plus })]),
      flash ? notice(flash, 'ok') : null,
      h('div', { className: 'ia-list-tools' }, [h('p', { className: 'ia-muted', text: counts }), h('div', { className: 'ia-search' }, [icon(Search, 17), search])]),
      listEl,
    );
  }

  async function changePassword() {
    const p1 = h('input', { type: 'password', autocomplete: 'new-password', minLength: 8, maxLength: 72 });
    const p2 = h('input', { type: 'password', autocomplete: 'new-password', minLength: 8, maxLength: 72 });
    const msg = h('div', { 'aria-live': 'polite' });
    const res = await dialog({
      title: 'Change Password',
      body: [msg, field('New Password', p1, 'At least 8 characters. A short sentence is easy to remember and hard to guess.'), field('Confirm New Password', p2)],
      actions: [
        { label: 'Cancel', value: null },
        { label: 'Update Password', value: () => ({ a: p1.value, b: p2.value }), variant: 'primary' },
      ],
    });
    if (!res) return;
    if (res.a.length < 8) return toast('Use at least 8 characters. Password not changed.', 'error');
    if (res.a !== res.b) return toast('The two passwords did not match. Password not changed.', 'error');
    const { error } = await sb.auth.updateUser({ password: res.a });
    if (error) toast(/different/i.test(error.message || '') ? 'Choose a password different from the current one.' : 'Password could not be changed. Please try again.', 'error');
    else toast('Password updated. Use it the next time you sign in.');
  }

  // ---------- The editor ----------
  function openEditor(draft) {
    if (!okToLeave()) return;
    destroyEditor();
    let article = draft
      ? { ...draft }
      : { id: null, revision: 0, title: '', slug: '', excerpt: '', body: { type: 'doc', content: [{ type: 'paragraph' }] }, author_name: cfg.authorName, cover_image_url: null, cover_image_alt: '', first_published_at: null };
    const isLive = () => !!published.find((p) => p.id === article.id);
    const backupKey = BACKUP_PREFIX + (article.id || 'new');

    const titleIn = h('textarea', { className: 'ia-title-input', rows: 1, placeholder: 'Article Title', maxLength: 180, value: article.title, 'aria-label': 'Article title' });
    const excerptIn = h('textarea', { className: 'ia-excerpt-input', rows: 2, placeholder: 'A short summary, shown in the articles list and when the link is shared', maxLength: 500, value: article.excerpt, 'aria-label': 'Short summary' });
    const slugIn = h('input', { type: 'text', value: article.slug, maxLength: 100, readOnly: !!article.first_published_at });
    const authorIn = h('input', { type: 'text', value: article.author_name, maxLength: 120 });
    const coverAltIn = h('input', { type: 'text', value: article.cover_image_alt || '', maxLength: 300 });
    let slugTouched = !!article.slug;
    const autosize = (t) => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };

    const saveState = h('span', { className: 'ia-save-state', 'aria-live': 'polite' });
    const counter = h('span', { className: 'ia-counter' });
    const feedback = h('div', { className: 'ia-feedback', 'aria-live': 'polite' });

    // Cover image
    const coverBox = h('div', { className: 'ia-cover' });
    function drawCover() {
      coverBox.replaceChildren(
        article.cover_image_url
          ? h('div', { className: 'ia-cover-has' }, [
              h('img', { src: article.cover_image_url, alt: '' }),
              h('div', { className: 'ia-cover-actions' }, [
                button('Change Cover', setCover, { variant: 'secondary', iconNode: ImagePlus }),
                button('Remove', () => { article.cover_image_url = null; drawCover(); markDirty(); }, { variant: 'ghost', iconNode: X }),
              ]),
            ])
          : h('button', { type: 'button', className: 'ia-cover-empty', onClick: setCover }, [icon(ImagePlus, 22), h('span', { text: 'Add A Cover Image' }), h('small', { text: 'Shown at the top of the article and in the articles list' })]),
      );
    }
    async function setCover() {
      const f = await pickImage();
      if (!f) return;
      toast('Uploading cover image…', 'info');
      try {
        article.cover_image_url = await uploadImage(db, f, { jpeg: true }); // JPG so LinkedIn can show it
        drawCover();
        markDirty();
      } catch (e) {
        toast(e?.message?.length < 120 ? e.message : 'The image could not be uploaded.', 'error');
      }
    }
    drawCover();

    // Editor
    const surface = h('div', { className: 'ia-surface ia-prose' });
    editor = new Editor({
      element: surface,
      extensions: articleExtensions({ placeholder: Placeholder.configure({ placeholder: 'Start writing your article… Use the toolbar above for headings, sizes, colours, images and more.' }) }).concat(CharacterCount),
      content: toDoc(article.body),
      editorProps: {
        attributes: { 'aria-label': 'Article content', spellcheck: 'true' },
        handleKeyDown: (_v, e) => {
          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            tools.insertLink();
            return true;
          }
          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            save(false);
            return true;
          }
          return false;
        },
        handlePaste: (_v, e) => {
          const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
          if (!files.length) return false;
          e.preventDefault();
          files.forEach(insertFile);
          return true;
        },
        handleDrop: (_v, e) => {
          const files = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith('image/'));
          if (!files.length) return false;
          e.preventDefault();
          files.forEach(insertFile);
          return true;
        },
      },
    });
    async function insertFile(f) {
      toast('Uploading image…', 'info');
      try {
        const src = await uploadImage(db, f);
        editor?.chain().focus().setImage({ src, alt: '' }).run();
      } catch (e) {
        toast(e?.message?.length < 120 ? e.message : 'The image could not be uploaded.', 'error');
      }
    }

    let full = false;
    const shell = h('div', { className: 'ia-editor-shell' });
    const tools = buildToolbar(editor, {
      client: db,
      onFullscreen: () => {
        full = !full;
        shell.classList.toggle('is-full', full);
        document.body.classList.toggle('ia-no-scroll', full);
        tools.setFullscreenIcon(full);
        editor.commands.focus();
      },
    });

    const updateCount = () => {
      const words = editor.storage.characterCount.words();
      counter.textContent = `${words} word${words === 1 ? '' : 's'} · ${Math.max(1, Math.round(words / 220))} min read`;
    };

    const collect = () => ({
      ...article,
      title: titleIn.value.trim(),
      excerpt: excerptIn.value.trim(),
      slug: slugIn.value.trim(),
      author_name: authorIn.value.trim(),
      cover_image_alt: coverAltIn.value.trim(),
      body: editor.getJSON(),
    });
    let backupTimer;
    function markDirty() {
      dirty = true;
      saveState.textContent = 'Unsaved changes';
      saveState.className = 'ia-save-state is-dirty';
      clearTimeout(backupTimer);
      backupTimer = setTimeout(() => {
        try {
          localStorage.setItem(backupKey, JSON.stringify({ at: Date.now(), article: collect() }));
        } catch {}
      }, 800);
    }
    editor.on('update', () => { markDirty(); updateCount(); });
    titleIn.addEventListener('input', () => {
      autosize(titleIn);
      if (!slugTouched && !article.first_published_at) slugIn.value = slugify(titleIn.value);
      markDirty();
    });
    excerptIn.addEventListener('input', () => { autosize(excerptIn); markDirty(); });
    slugIn.addEventListener('input', () => { slugTouched = true; markDirty(); });
    authorIn.addEventListener('input', markDirty);
    coverAltIn.addEventListener('input', markDirty);

    function check(forPublish) {
      const a = collect();
      const errs = [];
      if (a.title.length < (forPublish ? 8 : 3)) errs.push(forPublish ? 'Add a title of at least 8 characters.' : 'Add a title (at least 3 characters).');
      if (!validSlug(a.slug)) errs.push('Set a web address in Article Settings: lower-case words joined by hyphens, like my-first-article.');
      if (a.author_name.length < 2) errs.push('Add the author name in Article Settings.');
      if (forPublish && a.excerpt.length < 20) errs.push('Add a short summary of at least 20 characters under the title.');
      if (forPublish && !hasContent(a.body)) errs.push('Write some content before publishing.');
      if (forPublish && plainText(a.body).length < 100 && !/"type":"(image|youtube)"/.test(JSON.stringify(a.body))) errs.push('Write at least a few sentences (100 characters) before publishing.');
      const size = new Blob([JSON.stringify(a.body)]).size;
      if (size > 900000) errs.push('This article is too long to save. Please split it into two articles.');
      return { a, errs };
    }

    async function save(forPublish) {
      const { a, errs } = check(forPublish);
      if (errs.length) {
        feedback.replaceChildren(h('div', { className: 'ia-notice ia-notice-error', role: 'alert' }, [h('strong', { text: 'Please fix the following:' }), h('ul', {}, errs.map((e) => h('li', { text: e })))]));
        if (errs.some((e) => /web address|author/.test(e))) settings.open = true;
        return null;
      }
      feedback.replaceChildren();
      saveState.textContent = 'Saving…';
      saveState.className = 'ia-save-state';
      try {
        const saved = await db.save(a);
        const wasNew = !article.id;
        article = saved;
        dirty = false;
        try {
          localStorage.removeItem(backupKey);
          if (wasNew) localStorage.removeItem(BACKUP_PREFIX + 'new');
        } catch {}
        saveState.textContent = `Saved ${new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
        saveState.className = 'ia-save-state is-saved';
        if (!forPublish) toast(isLive() ? 'Draft saved. The published version has not changed yet. Press Update Published Article to publish it.' : 'Draft saved privately.');
        drawActions();
        return saved;
      } catch (e) {
        saveState.textContent = 'Not saved';
        saveState.className = 'ia-save-state is-dirty';
        feedback.replaceChildren(notice(friendlyError(e), 'error'));
        return null;
      }
    }

    async function publish() {
      const live = isLive();
      const ok = await dialog({
        title: live ? 'Update The Published Article?' : 'Publish This Article?',
        body: [live ? 'Readers will see your latest changes straight away.' : 'Anyone with the link will be able to read it, and it will appear on the Articles page.'],
        actions: [{ label: 'Cancel', value: false }, { label: live ? 'Update Now' : 'Publish Now', value: true, variant: 'primary' }],
      });
      if (!ok) return;
      const saved = await save(true);
      if (!saved) return;
      try {
        await db.publish(saved);
        article = await db.draft(saved.id);
        await reload();
        dirty = false;
        drawActions();
        shareDialog(true);
      } catch (e) {
        feedback.replaceChildren(notice(friendlyError(e), 'error'));
      }
    }

    async function unpublish() {
      const ok = await dialog({
        title: 'Take This Article Down?',
        body: ['It will disappear from the website and its link will stop working. Your draft stays here and you can publish it again later.'],
        actions: [{ label: 'Keep It Published', value: false }, { label: 'Unpublish', value: true, variant: 'danger' }],
      });
      if (!ok) return;
      try {
        await db.unpublish(article.id);
        await reload();
        drawActions();
        toast('Article unpublished. The draft is still here.');
      } catch (e) {
        feedback.replaceChildren(notice(friendlyError(e), 'error'));
      }
    }

    async function remove() {
      const ok = await dialog({
        title: 'Delete This Article?',
        body: ['This permanently deletes the draft' + (isLive() ? ' and removes the published article from the website' : '') + '. This cannot be undone.'],
        actions: [{ label: 'Cancel', value: false }, { label: 'Delete Forever', value: true, variant: 'danger' }],
      });
      if (!ok) return;
      try {
        await db.remove(article.id);
        try { localStorage.removeItem(backupKey); } catch {}
        dirty = false;
        dashboard('Article deleted.');
      } catch (e) {
        feedback.replaceChildren(notice(friendlyError(e), 'error'));
      }
    }

    // Tells Sir whether LinkedIn will already show this article's own title and photo.
    function previewStatus(url) {
      const el = h('p', { className: 'ia-share-status is-checking', role: 'status', text: 'Checking the LinkedIn preview…' });
      if (!/^https:\/\//.test(url)) { el.hidden = true; return el; }
      const want = published.find((p) => p.id === article.id)?.updated_at;
      let tries = 0;
      const check = async () => {
        if (tries > 0 && !el.isConnected) return;
        tries += 1;
        let state = 'waiting';
        try {
          const r = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
          if (r.ok) {
            const v = ((await r.text()).match(/name="ia-version" content="([^"]*)"/) || [])[1];
            state = !want || (v && new Date(v).getTime() >= new Date(want).getTime()) ? 'ready' : 'updating';
          }
        } catch {}
        el.className = `ia-share-status is-${state}`;
        el.textContent = state === 'ready'
          ? 'LinkedIn Preview Ready: your post will show this article\'s title, summary and cover photo.'
          : state === 'updating'
            ? 'Updating the LinkedIn preview with your latest changes. This usually takes 5 to 15 minutes. Posts you already shared keep their old preview.'
            : 'Preparing the LinkedIn preview with this article\'s title and photo. This usually takes 5 to 15 minutes. You can copy the link now, but for the best preview, post on LinkedIn once this says Ready.';
        if (state !== 'ready' && tries < 60) setTimeout(check, 30000);
      };
      setTimeout(check, 50);
      return el;
    }

    function shareDialog(justPublished) {
      const url = shareUrl(article.slug, cfg);
      const input = h('input', { type: 'text', readOnly: true, value: url, onFocus: (e) => e.target.select() });
      const copy = async () => {
        try {
          await navigator.clipboard.writeText(url);
          toast('Link copied.');
        } catch {
          input.select();
          toast('Press Ctrl+C (or Cmd+C) to copy the selected link.', 'info');
        }
        return null;
      };
      const linkedInText = `I have written a new article: ${article.title}\n\n${url}`;
      dialog({
        title: justPublished ? 'Your Article Is Live' : 'Share This Article',
        body: [
          justPublished ? 'Copy the link and add it to your LinkedIn post. Anyone can open it without signing in.' : 'Anyone can open this link without signing in.',
          field('Article Link', input),
          previewStatus(url),
        ],
        actions: [
          { label: 'Close', value: null },
          { label: 'Open In New Tab', value: () => (window.open(url, '_blank', 'noopener'), null) },
          { label: 'Post On LinkedIn', value: () => (window.open('https://www.linkedin.com/feed/?shareActive=true&text=' + encodeURIComponent(linkedInText), '_blank', 'noopener'), null) },
          { label: 'Copy Link', value: copy, variant: 'primary' },
        ],
      });
    }

    function preview() {
      const a = collect();
      const html = articleHTML(a.body);
      const prose = h('div', { className: 'ia-prose ia-reading-body' });
      prose.innerHTML = html;
      const box = h('div', { className: 'ia-preview', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Preview' }, [
        h('div', { className: 'ia-preview-bar' }, [
          h('span', { text: 'Preview · Only you can see this' }),
          button('Close Preview', () => { box.remove(); document.body.classList.remove('ia-no-scroll'); }, { variant: 'secondary', iconNode: X }),
        ]),
        h('article', { className: 'ia-reading' }, [
          a.cover_image_url ? h('img', { className: 'ia-reading-cover', src: a.cover_image_url, alt: a.cover_image_alt || '' }) : null,
          h('h1', { className: 'ia-reading-title', text: a.title || 'Untitled' }),
          a.excerpt ? h('p', { className: 'ia-reading-excerpt', text: a.excerpt }) : null,
          h('p', { className: 'ia-reading-byline', text: `${a.author_name} · ${formatDate(new Date().toISOString())} · ${readingMinutes(a.body)} min read` }),
          prose,
        ]),
      ]);
      document.body.append(box);
      document.body.classList.add('ia-no-scroll');
      box.querySelector('button').focus();
    }

    const actions = h('div', { className: 'ia-editor-actions' });
    function drawActions() {
      const live = isLive();
      actions.replaceChildren(
        saveState,
        button('Preview', preview, { variant: 'secondary', iconNode: Eye }),
        button('Save Draft', () => save(false), { variant: 'secondary', iconNode: Save, title: 'Save (Ctrl+S)' }),
        button(live ? 'Update Published Article' : 'Publish', publish, { variant: 'primary', iconNode: Send }),
      );
      more.replaceChildren(...[
        live ? button('Share Link', () => shareDialog(false), { variant: 'ghost', iconNode: LinkIcon }) : null,
        live ? button('Unpublish', unpublish, { variant: 'ghost', iconNode: EyeOff }) : null,
        article.id ? button('Delete', remove, { variant: 'ghost-danger', iconNode: Trash2 }) : null,
      ].filter(Boolean));
      statusChip.textContent = live ? 'Published' : article.id ? 'Private Draft' : 'New Draft';
      statusChip.className = `ia-chip ia-chip-${live ? 'live' : 'draft'}`;
    }
    const more = h('div', { className: 'ia-more' });
    const statusChip = h('span', { className: 'ia-chip' });

    const settings = h('details', { className: 'ia-settings' }, [
      h('summary', {}, [icon(Settings2, 17), h('span', { text: 'Article Settings · Web Address, Author, Cover Description' })]),
      h('div', { className: 'ia-settings-grid' }, [
        field('Web Address', slugIn, article.first_published_at ? 'This stays fixed after the article is first published, so shared links keep working.' : 'Filled in from the title. Lower-case words joined by hyphens.'),
        field('Author Name', authorIn),
        field('Cover Image Description', coverAltIn, 'Describe the cover image for people who cannot see it.'),
      ]),
    ]);

    shell.append(tools.el, h('div', { className: 'ia-page' }, [coverBox, titleIn, excerptIn, surface]));

    const topBar = h('div', { className: 'ia-editor-top' }, [
        button('All Articles', () => { if (okToLeave()) dashboard(); }, { variant: 'ghost', iconNode: ArrowLeft }),
        statusChip,
        actions,
      ]);
    render(
      topBar,
      feedback,
      shell,
      h('div', { className: 'ia-editor-foot' }, [counter, more]),
      settings,
    );
    // Keep the formatting bar just under the Save/Publish bar, whatever its height.
    if ('ResizeObserver' in window && topBar.parentElement) {
      const host = topBar.parentElement;
      new ResizeObserver(() => host.style.setProperty('--ia-top-h', `${topBar.offsetHeight}px`)).observe(topBar);
    }
    drawActions();
    updateCount();
    requestAnimationFrame(() => { autosize(titleIn); autosize(excerptIn); });

    // Offer to restore writing kept on this device if it is newer than the saved copy.
    try {
      const raw = localStorage.getItem(backupKey);
      if (raw) {
        const b = JSON.parse(raw);
        const newer = !article.updated_at || b.at > new Date(article.updated_at).getTime() + 1000;
        if (newer && b.article) {
          const restore = h('div', { className: 'ia-notice ia-notice-info' }, [
            h('span', { text: `Unsaved writing from ${timeAgo(new Date(b.at).toISOString())} was found on this device. ` }),
            h('button', { type: 'button', className: 'ia-link-btn', text: 'Restore It', onClick: () => {
              titleIn.value = b.article.title || '';
              excerptIn.value = b.article.excerpt || '';
              if (!article.first_published_at) slugIn.value = b.article.slug || '';
              authorIn.value = b.article.author_name || authorIn.value;
              coverAltIn.value = b.article.cover_image_alt || '';
              article.cover_image_url = b.article.cover_image_url || article.cover_image_url;
              drawCover();
              editor.commands.setContent(toDoc(b.article.body));
              markDirty();
              restore.remove();
              autosize(titleIn);
              autosize(excerptIn);
            } }),
            h('button', { type: 'button', className: 'ia-link-btn', text: 'Discard', onClick: () => { localStorage.removeItem(backupKey); restore.remove(); } }),
          ]);
          feedback.append(restore);
        } else localStorage.removeItem(backupKey);
      }
    } catch {}
    (article.id ? editor : null)?.commands.focus('start');
    if (!article.id) titleIn.focus();
  }

  start();
  authSub = sb.auth.onAuthStateChange((evt) => {
    if (evt === 'SIGNED_OUT' && alive) setTimeout(() => alive && login('You have been signed out.'), 0);
  }).data?.subscription;

  return () => {
    alive = false;
    document.body.classList.remove('ia-admin-mode');
    authSub?.unsubscribe();
    window.removeEventListener('beforeunload', beforeUnload);
    if (editor) editor.destroy();
    editor = null;
    document.body.classList.remove('ia-no-scroll');
    document.querySelectorAll('.ia-preview').forEach((n) => n.remove());
  };
}
