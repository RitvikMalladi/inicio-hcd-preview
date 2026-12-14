import {
  Undo2, Redo2, Bold, Italic, Underline, Strikethrough, Superscript, Subscript, Code, Baseline, Highlighter,
  AlignLeft, AlignCenter, AlignRight, AlignJustify, List, ListOrdered, ListChecks, IndentIncrease, IndentDecrease,
  Link2, Unlink, ImagePlus, SquarePlay, Table2, Quote, Minus, SquareCode, RemoveFormatting, Maximize2, Minimize2,
  Trash2, ArrowUpToLine, ArrowDownToLine, ArrowLeftToLine, ArrowRightToLine, Columns2, Rows2, TableCellsMerge,
  TableCellsSplit, Heading, Replace, Type, Captions,
} from 'lucide';
import { h, icon, dialog, field, toast } from './dom.js';
import {
  FONT_FAMILIES, FONT_SIZES, TEXT_COLOURS, HIGHLIGHTS, LINE_HEIGHTS, PARAGRAPH_SPACING, IMAGE_SIZES,
} from './extensions.js';
import { pickImage, uploadImage } from './images.js';
import { isValidYoutubeUrl } from '@tiptap/extension-youtube';

function tbButton(label, iconNode, run, isActive, isDisabled) {
  const b = h('button', { type: 'button', className: 'ia-tb', title: label, 'aria-label': label }, [icon(iconNode, 18)]);
  b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the text selection
  b.addEventListener('click', run);
  b._update = () => {
    if (isActive) {
      const on = !!isActive();
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    if (isDisabled) b.disabled = !!isDisabled();
  };
  return b;
}

function tbSelect(label, options, onChange, current, className = '') {
  const s = h(
    'select',
    { className: `ia-tb-select ${className}`, title: label, 'aria-label': label },
    options.map((o) => h('option', { value: o.value, text: o.label })),
  );
  s.addEventListener('change', () => onChange(s.value));
  s._update = () => {
    const v = current();
    s.value = options.some((o) => o.value === v) ? v : options.some((o) => o.value === '__custom') ? '__custom' : options[0].value;
  };
  return s;
}

function group(...items) {
  return h('div', { className: 'ia-tb-group', role: 'group' }, items);
}

// Colour picker popover: swatches plus a custom colour.
function colourButton(label, iconNode, swatches, apply, clear, current) {
  const bar = h('span', { className: 'ia-tb-colourbar' });
  const btn = h('button', { type: 'button', className: 'ia-tb', title: label, 'aria-label': label, 'aria-haspopup': 'true', 'aria-expanded': 'false' }, [icon(iconNode, 18), bar]);
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  const custom = h('input', { type: 'color', 'aria-label': `Custom ${label.toLowerCase()}`, value: '#133e30' });
  const pop = h('div', { className: 'ia-pop', hidden: true, role: 'dialog', 'aria-label': label }, [
    h('div', { className: 'ia-swatches' }, swatches.map((s) => {
      const sw = h('button', { type: 'button', className: 'ia-swatch', title: s.label, 'aria-label': s.label, style: { background: s.value } });
      sw.addEventListener('mousedown', (e) => e.preventDefault());
      sw.addEventListener('click', () => { apply(s.value); close(); });
      return sw;
    })),
    h('div', { className: 'ia-pop-row' }, [
      h('label', { className: 'ia-custom-colour' }, [custom, h('span', { text: 'Custom' })]),
      h('button', { type: 'button', className: 'ia-link-btn', text: 'Remove', onClick: () => { clear(); close(); } }),
    ]),
  ]);
  custom.addEventListener('change', () => { apply(custom.value); close(); });
  const wrap = h('div', { className: 'ia-pop-wrap' }, [btn, pop]);
  const outside = (e) => { if (!wrap.contains(e.target)) close(); };
  function close() {
    pop.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', outside, true);
  }
  btn.addEventListener('click', () => {
    if (!pop.hidden) return close();
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    document.addEventListener('mousedown', outside, true);
  });
  wrap._update = () => { bar.style.background = current() || 'transparent'; };
  return wrap;
}

function headingValue(editor) {
  for (const l of [2, 3, 4]) if (editor.isActive('heading', { level: l })) return `h${l}`;
  return 'p';
}

export function buildToolbar(editor, { client, onFullscreen }) {
  const chain = () => editor.chain().focus();
  const blockAttr = (k) => editor.getAttributes(editor.isActive('heading') ? 'heading' : 'paragraph')[k] || '';

  async function insertLink() {
    const prev = editor.getAttributes('link').href || '';
    const url = h('input', { type: 'url', value: prev, placeholder: 'https://example.com' });
    const res = await dialog({
      title: prev ? 'Edit Link' : 'Add Link',
      body: [field('Web Address', url, 'Select some text first, then add the link. It opens in a new tab.')],
      actions: [
        { label: 'Cancel', value: null },
        ...(prev ? [{ label: 'Remove Link', value: 'remove' }] : []),
        { label: 'Save Link', value: () => url.value.trim(), variant: 'primary' },
      ],
    });
    if (res === 'remove') return chain().extendMarkRange('link').unsetLink().run();
    if (!res) return;
    let href = res;
    if (!/^(https?:|mailto:|tel:)/i.test(href)) href = 'https://' + href;
    if (editor.state.selection.empty && !prev) chain().insertContent({ type: 'text', text: res, marks: [{ type: 'link', attrs: { href } }] }).run();
    else chain().extendMarkRange('link').setLink({ href }).run();
  }

  async function insertImage(replace = false) {
    const file = await pickImage();
    if (!file) return;
    toast('Uploading image…', 'info');
    try {
      const src = await uploadImage(client, file);
      if (replace) chain().updateAttributes('image', { src }).run();
      else chain().setImage({ src, alt: '' }).run();
      toast('Image added. Click it to add a caption or change its size.');
    } catch (e) {
      toast(e?.message?.length < 120 ? e.message : 'The image could not be uploaded. Please try again.', 'error');
    }
  }

  async function insertVideo() {
    const url = h('input', { type: 'url', placeholder: 'https://www.youtube.com/watch?v=…' });
    const res = await dialog({
      title: 'Add YouTube Video',
      body: [field('YouTube Link', url, 'Paste the address of a YouTube video.')],
      actions: [{ label: 'Cancel', value: null }, { label: 'Add Video', value: () => url.value.trim(), variant: 'primary' }],
    });
    if (!res) return;
    if (!isValidYoutubeUrl(res)) return toast('That does not look like a YouTube link.', 'error');
    chain().setYoutubeVideo({ src: res }).run();
  }

  async function editImageText(key) {
    const now = editor.getAttributes('image')[key] || '';
    const input = key === 'alt' ? h('textarea', { rows: 3, value: now, maxLength: 300 }) : h('input', { type: 'text', value: now, maxLength: 300 });
    const res = await dialog({
      title: key === 'alt' ? 'Image Description' : 'Image Caption',
      body: [field(key === 'alt' ? 'Describe The Image' : 'Caption', input,
        key === 'alt' ? 'Read aloud to people who cannot see the image, and used by search engines.' : 'Shown in small text under the image.')],
      actions: [{ label: 'Cancel', value: null }, { label: 'Save', value: () => input.value, variant: 'primary' }],
    });
    if (res !== null) chain().updateAttributes('image', { [key]: res.trim() }).run();
  }

  const blockType = tbSelect('Text style', [
    { value: 'p', label: 'Normal Text' },
    { value: 'h2', label: 'Heading 1' },
    { value: 'h3', label: 'Heading 2' },
    { value: 'h4', label: 'Heading 3' },
  ], (v) => (v === 'p' ? chain().setParagraph().run() : chain().setHeading({ level: +v.slice(1) }).run()), () => headingValue(editor), 'ia-w-block');

  const fontFamily = tbSelect('Font', FONT_FAMILIES, (v) => (v ? chain().setFontFamily(v).run() : chain().unsetFontFamily().run()),
    () => editor.getAttributes('textStyle').fontFamily || '', 'ia-w-font');

  const fontSize = tbSelect('Text size', [{ value: '', label: 'Size' }, ...FONT_SIZES.map((s) => ({ value: s, label: s.replace('px', '') }))],
    (v) => (v ? chain().setFontSize(v).run() : chain().unsetFontSize().run()), () => editor.getAttributes('textStyle').fontSize || '', 'ia-w-size');

  const lineHeight = tbSelect('Line spacing', LINE_HEIGHTS, (v) => chain().setBlockStyle('lineHeight', v).run(), () => blockAttr('lineHeight'), 'ia-w-spacing');
  const spaceAfter = tbSelect('Space after paragraph', PARAGRAPH_SPACING, (v) => chain().setBlockStyle('spaceAfter', v).run(), () => blockAttr('spaceAfter'), 'ia-w-spacing');

  const quoteSel = tbSelect('Quote style', [
    { value: '', label: 'Quote…' },
    { value: 'quote', label: 'Quote' },
    { value: 'pull', label: 'Pull Quote (Large)' },
    { value: 'callout', label: 'Highlighted Note' },
    { value: 'off', label: 'Remove Quote' },
  ], (v) => {
    if (v === 'off') chain().lift('blockquote').run();
    else if (v) {
      if (!editor.isActive('blockquote')) chain().setBlockquote().updateAttributes('blockquote', { variant: v }).run();
      else chain().updateAttributes('blockquote', { variant: v }).run();
    }
  }, () => (editor.isActive('blockquote') ? editor.getAttributes('blockquote').variant || 'quote' : ''), 'ia-w-quote');

  const main = h('div', { className: 'ia-toolbar-row' }, [
    group(
      tbButton('Undo (Ctrl+Z)', Undo2, () => chain().undo().run(), null, () => !editor.can().undo()),
      tbButton('Redo (Ctrl+Shift+Z)', Redo2, () => chain().redo().run(), null, () => !editor.can().redo()),
    ),
    group(blockType, fontFamily, fontSize),
    group(
      tbButton('Bold (Ctrl+B)', Bold, () => chain().toggleBold().run(), () => editor.isActive('bold')),
      tbButton('Italic (Ctrl+I)', Italic, () => chain().toggleItalic().run(), () => editor.isActive('italic')),
      tbButton('Underline (Ctrl+U)', Underline, () => chain().toggleUnderline().run(), () => editor.isActive('underline')),
      tbButton('Strikethrough', Strikethrough, () => chain().toggleStrike().run(), () => editor.isActive('strike')),
      tbButton('Superscript', Superscript, () => chain().toggleSuperscript().run(), () => editor.isActive('superscript')),
      tbButton('Subscript', Subscript, () => chain().toggleSubscript().run(), () => editor.isActive('subscript')),
      tbButton('Inline code', Code, () => chain().toggleCode().run(), () => editor.isActive('code')),
    ),
    group(
      colourButton('Text colour', Baseline, TEXT_COLOURS, (c) => chain().setColor(c).run(), () => chain().unsetColor().run(), () => editor.getAttributes('textStyle').color),
      colourButton('Highlight colour', Highlighter, HIGHLIGHTS, (c) => chain().setHighlight({ color: c }).run(), () => chain().unsetHighlight().run(), () => editor.getAttributes('highlight').color),
    ),
    group(
      tbButton('Align left', AlignLeft, () => chain().setTextAlign('left').run(), () => editor.isActive({ textAlign: 'left' })),
      tbButton('Align centre', AlignCenter, () => chain().setTextAlign('center').run(), () => editor.isActive({ textAlign: 'center' })),
      tbButton('Align right', AlignRight, () => chain().setTextAlign('right').run(), () => editor.isActive({ textAlign: 'right' })),
      tbButton('Justify', AlignJustify, () => chain().setTextAlign('justify').run(), () => editor.isActive({ textAlign: 'justify' })),
    ),
    group(
      tbButton('Bulleted list', List, () => chain().toggleBulletList().run(), () => editor.isActive('bulletList')),
      tbButton('Numbered list', ListOrdered, () => chain().toggleOrderedList().run(), () => editor.isActive('orderedList')),
      tbButton('Checklist', ListChecks, () => chain().toggleTaskList().run(), () => editor.isActive('taskList')),
      tbButton('Decrease indent', IndentDecrease, () => chain().changeIndent(-1).run()),
      tbButton('Increase indent', IndentIncrease, () => chain().changeIndent(1).run()),
    ),
    group(lineHeight, spaceAfter),
    group(
      tbButton('Link (Ctrl+K)', Link2, insertLink, () => editor.isActive('link')),
      tbButton('Remove link', Unlink, () => chain().extendMarkRange('link').unsetLink().run(), null, () => !editor.isActive('link')),
      tbButton('Insert image', ImagePlus, () => insertImage(false)),
      tbButton('Insert YouTube video', SquarePlay, insertVideo),
      tbButton('Insert table', Table2, () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()),
    ),
    group(
      quoteSel,
      tbButton('Divider line', Minus, () => chain().setHorizontalRule().run()),
      tbButton('Code block', SquareCode, () => chain().toggleCodeBlock().run(), () => editor.isActive('codeBlock')),
      tbButton('Clear formatting', RemoveFormatting, () => chain().unsetAllMarks().clearNodes().setBlockStyle('lineHeight', '').setBlockStyle('spaceAfter', '').run()),
    ),
    group(tbButton('Focus mode (full screen)', Maximize2, onFullscreen, () => document.querySelector('.ia-editor-shell.is-full'))),
  ]);

  // Shown only when an image is selected.
  const imageRow = h('div', { className: 'ia-toolbar-row ia-context', hidden: true }, [
    h('span', { className: 'ia-context-label', text: 'Image' }),
    group(...IMAGE_SIZES.map((s) => {
      const b = h('button', { type: 'button', className: 'ia-tb ia-tb-text', text: s.label });
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => chain().updateAttributes('image', { size: s.value }).run());
      b._update = () => b.classList.toggle('is-on', editor.getAttributes('image').size === s.value);
      return b;
    })),
    group(
      tbButton('Image on left, text wraps', ArrowLeftToLine, () => chain().updateAttributes('image', { align: 'left' }).run(), () => editor.getAttributes('image').align === 'left'),
      tbButton('Image centred', AlignCenter, () => chain().updateAttributes('image', { align: 'center' }).run(), () => editor.getAttributes('image').align === 'center'),
      tbButton('Image on right, text wraps', ArrowRightToLine, () => chain().updateAttributes('image', { align: 'right' }).run(), () => editor.getAttributes('image').align === 'right'),
    ),
    group(
      tbButton('Caption', Captions, () => editImageText('caption')),
      tbButton('Image description (alt text)', Type, () => editImageText('alt')),
      tbButton('Replace image', Replace, () => insertImage(true)),
      tbButton('Remove image', Trash2, () => chain().deleteSelection().run()),
    ),
  ]);

  // Shown only when the cursor is in a table.
  const tableRow = h('div', { className: 'ia-toolbar-row ia-context', hidden: true }, [
    h('span', { className: 'ia-context-label', text: 'Table' }),
    group(
      tbButton('Add row above', ArrowUpToLine, () => chain().addRowBefore().run()),
      tbButton('Add row below', ArrowDownToLine, () => chain().addRowAfter().run()),
      tbButton('Delete row', Rows2, () => chain().deleteRow().run()),
    ),
    group(
      tbButton('Add column left', ArrowLeftToLine, () => chain().addColumnBefore().run()),
      tbButton('Add column right', ArrowRightToLine, () => chain().addColumnAfter().run()),
      tbButton('Delete column', Columns2, () => chain().deleteColumn().run()),
    ),
    group(
      tbButton('Merge cells', TableCellsMerge, () => chain().mergeCells().run(), null, () => !editor.can().mergeCells()),
      tbButton('Split cell', TableCellsSplit, () => chain().splitCell().run(), null, () => !editor.can().splitCell()),
      tbButton('Header row on or off', Heading, () => chain().toggleHeaderRow().run()),
      tbButton('Delete table', Trash2, () => chain().deleteTable().run()),
    ),
  ]);

  const bar = h('div', { className: 'ia-toolbar', role: 'toolbar', 'aria-label': 'Formatting' }, [main, imageRow, tableRow]);
  const all = () => bar.querySelectorAll('button, select, .ia-pop-wrap');
  const update = () => {
    imageRow.hidden = !editor.isActive('image');
    tableRow.hidden = !editor.isActive('table');
    for (const el of all()) el._update?.();
  };
  editor.on('transaction', update);
  editor.on('selectionUpdate', update);
  editor.on('focus', update);
  update();

  return { el: bar, insertLink, setFullscreenIcon: (full) => {
    const b = [...bar.querySelectorAll('.ia-tb')].find((x) => x.title.startsWith('Focus mode'));
    b?.replaceChildren(icon(full ? Minimize2 : Maximize2, 18));
  } };
}
