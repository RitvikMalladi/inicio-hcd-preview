// Shrinks a photo in the browser before upload so pages stay fast, then uploads it.
const MAX_INPUT = 15 * 1024 * 1024;
const MAX_SIDE = 2000;
const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

function uid() {
  return (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '');
}

async function loadBitmap(file) {
  if ('createImageBitmap' in window) return createImageBitmap(file);
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}

export async function prepareImage(file, { jpeg = false } = {}) {
  if (!file || !OK_TYPES.includes(file.type)) throw new Error('Please choose a JPG, PNG, WebP or GIF image.');
  if (file.size > MAX_INPUT) throw new Error('This image is larger than 15 MB. Please choose a smaller one.');
  if (file.type === 'image/gif') return { blob: file, ext: 'gif' }; // keep animation
  const bmp = await loadBitmap(file);
  const w = bmp.width;
  const hgt = bmp.height;
  const scale = Math.min(1, MAX_SIDE / Math.max(w, hgt));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(hgt * scale);
  const ctx = canvas.getContext('2d');
  if (file.type !== 'image/png') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const type = 'image/webp';
  if (jpeg) return { blob: await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.86)), ext: 'jpg' };
  const blob = await new Promise((r) => canvas.toBlob(r, type, 0.85));
  if (blob && blob.type === type) return { blob, ext: 'webp' };
  const jpg = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.86));
  return { blob: jpg, ext: 'jpg' };
}

export async function uploadImage(client, file, opts) {
  const { blob, ext } = await prepareImage(file, opts);
  const typed = new File([blob], `${uid()}.${ext}`, { type: blob.type || `image/${ext}` });
  return client.upload(typed, typed.name);
}

export function pickImage() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = OK_TYPES.join(',');
    input.onchange = () => resolve(input.files?.[0] || null);
    input.click();
  });
}
