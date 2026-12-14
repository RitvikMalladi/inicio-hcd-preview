// The article "schema": every formatting option the editor offers and the reader can show.
// The editor and the public reader use this same list, so what Sir sees is what readers see.
import { Extension } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Blockquote } from '@tiptap/extension-blockquote';
import { TextStyle, Color, FontFamily, FontSize } from '@tiptap/extension-text-style';
import { Highlight } from '@tiptap/extension-highlight';
import { TextAlign } from '@tiptap/extension-text-align';
import { Image } from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import { Subscript } from '@tiptap/extension-subscript';
import { Superscript } from '@tiptap/extension-superscript';
import { Youtube } from '@tiptap/extension-youtube';
import { Typography } from '@tiptap/extension-typography';

export const FONT_FAMILIES = [
  { label: 'Site Default', value: '' },
  { label: 'Lora (Serif)', value: 'Lora, Georgia, serif' },
  { label: 'Merriweather (Serif)', value: 'Merriweather, Georgia, serif' },
  { label: 'Playfair Display', value: '"Playfair Display", Georgia, serif' },
  { label: 'Source Sans', value: '"Source Sans 3", Arial, sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Typewriter', value: '"Courier New", Courier, monospace' },
];

export const GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,700;1,400;1,700' +
  '&family=Merriweather:ital,wght@0,400;0,700;1,400;1,700' +
  '&family=Playfair+Display:ital,wght@0,400;0,700;1,400;1,700' +
  '&family=Source+Sans+3:ital,wght@0,400;0,700;1,400;1,700&display=swap';

export const FONT_SIZES = ['14px', '16px', '18px', '20px', '24px', '28px', '32px', '40px', '48px'];

export const TEXT_COLOURS = [
  { label: 'Inicio Green', value: '#133e30' },
  { label: 'Leaf Green', value: '#1f6a50' },
  { label: 'Inicio Orange', value: '#c9672f' },
  { label: 'Bright Orange', value: '#f36523' },
  { label: 'Ink', value: '#18334d' },
  { label: 'Grey', value: '#5b6770' },
  { label: 'Red', value: '#b42318' },
  { label: 'Blue', value: '#1d5fa8' },
  { label: 'Purple', value: '#6b3fa0' },
  { label: 'Black', value: '#111111' },
];

export const HIGHLIGHTS = [
  { label: 'Yellow', value: '#fff1a8' },
  { label: 'Peach', value: '#ffe0cc' },
  { label: 'Mint', value: '#d9f2e6' },
  { label: 'Sky', value: '#dcebfb' },
  { label: 'Lilac', value: '#ece3f7' },
  { label: 'Grey', value: '#eceff1' },
];

export const LINE_HEIGHTS = [
  { label: 'Single (1.2)', value: '1.2' },
  { label: 'Compact (1.5)', value: '1.5' },
  { label: 'Normal (1.8)', value: '' },
  { label: 'Relaxed (2.0)', value: '2' },
  { label: 'Double (2.4)', value: '2.4' },
];

export const PARAGRAPH_SPACING = [
  { label: 'No Space After', value: 'none' },
  { label: 'Small Space After', value: 'small' },
  { label: 'Normal Space After', value: '' },
  { label: 'Large Space After', value: 'large' },
];

const BLOCK_TYPES = ['paragraph', 'heading'];

// Line spacing, space after a paragraph and indent, for paragraphs and headings.
const BlockStyle = Extension.create({
  name: 'blockStyle',
  addGlobalAttributes() {
    return [
      {
        types: BLOCK_TYPES,
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el) => {
              const v = el.style.lineHeight;
              return /^\d(\.\d+)?$/.test(v) ? v : null;
            },
            renderHTML: (a) => (a.lineHeight ? { style: `line-height: ${a.lineHeight}` } : {}),
          },
          spaceAfter: {
            default: null,
            parseHTML: (el) => (['none', 'small', 'large'].includes(el.dataset.spaceAfter) ? el.dataset.spaceAfter : null),
            renderHTML: (a) => (a.spaceAfter ? { 'data-space-after': a.spaceAfter } : {}),
          },
          indent: {
            default: 0,
            parseHTML: (el) => Math.min(4, Math.max(0, parseInt(el.dataset.indent || '0', 10) || 0)),
            renderHTML: (a) => (a.indent ? { 'data-indent': String(a.indent) } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setBlockStyle:
        (key, value) =>
        ({ commands }) =>
          BLOCK_TYPES.map((t) => commands.updateAttributes(t, { [key]: value || null })).some(Boolean),
      changeIndent:
        (delta) =>
        ({ editor, commands }) => {
          if (editor.isActive('listItem') || editor.isActive('taskItem')) {
            const item = editor.isActive('taskItem') ? 'taskItem' : 'listItem';
            return delta > 0 ? commands.sinkListItem(item) : commands.liftListItem(item);
          }
          const type = editor.isActive('heading') ? 'heading' : 'paragraph';
          const now = editor.getAttributes(type).indent || 0;
          return commands.updateAttributes(type, { indent: Math.min(4, Math.max(0, now + delta)) });
        },
    };
  },
});

// Quote, pull quote and highlighted note box share one node with a "variant".
const StyledBlockquote = Blockquote.extend({
  addAttributes() {
    return {
      variant: {
        default: 'quote',
        parseHTML: (el) => (['quote', 'pull', 'callout'].includes(el.dataset.variant) ? el.dataset.variant : 'quote'),
        renderHTML: (a) => ({ 'data-variant': a.variant }),
      },
    };
  },
});

// Images are figures: picture + optional caption, with a size and a position.
export const IMAGE_SIZES = [
  { label: 'Small', value: '40' },
  { label: 'Medium', value: '70' },
  { label: 'Full Width', value: '100' },
];

const Figure = Image.extend({
  draggable: true,
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: '' },
      size: { default: '100' },
      align: { default: 'center' },
      caption: { default: '' },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'figure[data-ia-image]',
        getAttrs: (el) => {
          const img = el.querySelector('img');
          return {
            src: img?.getAttribute('src') || null,
            alt: img?.getAttribute('alt') || '',
            size: ['40', '70', '100'].includes(el.dataset.size) ? el.dataset.size : '100',
            align: ['left', 'center', 'right'].includes(el.dataset.align) ? el.dataset.align : 'center',
            caption: el.querySelector('figcaption')?.textContent || '',
          };
        },
      },
      {
        tag: 'img[src]',
        getAttrs: (el) => {
          const src = el.getAttribute('src') || '';
          if (!/^https:\/\//i.test(src)) return false; // no pasted data: or http: images
          return { src, alt: el.getAttribute('alt') || '' };
        },
      },
    ];
  },
  renderHTML({ node }) {
    const a = node.attrs;
    const figure = [
      'figure',
      { 'data-ia-image': '', 'data-size': a.size, 'data-align': a.align, class: 'ia-figure' },
      ['img', { src: a.src, alt: a.alt || '', loading: 'lazy' }],
    ];
    if (a.caption) figure.push(['figcaption', {}, a.caption]);
    return figure;
  },
});

export function articleExtensions({ placeholder } = {}) {
  const list = [
    StarterKit.configure({
      heading: { levels: [2, 3, 4] },
      blockquote: false,
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        protocols: ['https', 'http', 'mailto', 'tel'],
        HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
      },
    }),
    StyledBlockquote,
    TextStyle,
    Color,
    FontFamily,
    FontSize,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Figure.configure({ allowBase64: false }),
    TableKit.configure({ table: { resizable: false } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Subscript,
    Superscript,
    Youtube.configure({ nocookie: true, modestBranding: true, width: 640, height: 360 }),
    Typography,
    BlockStyle,
  ];
  if (placeholder) list.push(placeholder);
  return list;
}
