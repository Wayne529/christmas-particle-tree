import * as THREE from 'three';

const FALLBACK_PALETTES = [
  { title: '极光冬夜', sub: 'Aurora Night', c1: '#071930', c2: '#0f4c5c', accent: '#5eead4' },
  { title: '雪屋暖灯', sub: 'Cozy Cabin', c1: '#111827', c2: '#1e3a5f', accent: '#fbbf24' },
  { title: '月下松林', sub: 'Moonlit Pines', c1: '#090d1f', c2: '#1b2a4a', accent: '#bae6fd' },
  { title: '暖冬热可可', sub: 'Hot Cocoa', c1: '#2b1414', c2: '#7c2d12', accent: '#fde68a' },
  { title: '星河鹿影', sub: 'Starry Stag', c1: '#0d1321', c2: '#312e81', accent: '#f9a8d4' },
  { title: '平安夜钟声', sub: 'Silent Night', c1: '#0c1428', c2: '#1d3557', accent: '#fcd34d' },
  { title: '冰晶雪花', sub: 'Crystal Snow', c1: '#082032', c2: '#1e4e79', accent: '#e0f2fe' },
  { title: '许愿流星', sub: 'Wishing Star', c1: '#070b1a', c2: '#1e1b4b', accent: '#fef08a' },
];

const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Pure 100% edge-to-edge full-bleed photo texture (zero dark corner triangles!).
 * Smooth rounded silhouette is cut mathematically by true-arc 3D geometry.
 */
function buildBorderlessTexture(drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = 448;
  canvas.height = 560;
  const ctx = canvas.getContext('2d');
  ctx.scale(448 / 560, 560 / 700);

  drawFn(ctx, 0, 0, 560, 700);

  // Subtle translucent crystal glass light sheen across top-left
  const sheen = ctx.createLinearGradient(0, 0, 320, 300);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.13)');
  sheen.addColorStop(0.32, 'rgba(255, 255, 255, 0.02)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 560, 700);

  // Whisper-thin translucent glass edge highlight aligned with the 3D circular arc
  const rim = ctx.createLinearGradient(0, 0, 560, 700);
  rim.addColorStop(0, 'rgba(255, 255, 255, 0.38)');
  rim.addColorStop(0.45, 'rgba(255, 255, 255, 0.07)');
  rim.addColorStop(1, 'rgba(255, 255, 255, 0.2)');
  ctx.strokeStyle = rim;
  ctx.lineWidth = 2.4;
  roundRect(ctx, 1.5, 1.5, 557, 697, 25.5);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  return tex;
}

export function createCardBackTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 256, 320);
  bg.addColorStop(0, '#131d33');
  bg.addColorStop(1, '#090e1c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 320);

  const cx = 128, cy = 160;
  ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 22);
  ctx.quadraticCurveTo(cx + 3, cy - 3, cx + 22, cy);
  ctx.quadraticCurveTo(cx + 3, cy + 3, cx, cy + 22);
  ctx.quadraticCurveTo(cx - 3, cy + 3, cx - 22, cy);
  ctx.quadraticCurveTo(cx - 3, cy - 3, cx, cy - 22);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawCoverImage(ctx, img, x, y, w, h) {
  const imgR = img.width / img.height;
  const boxR = w / h;
  let sx = 0, sy = 0, sw = img.width, sh = img.height;
  if (imgR > boxR) {
    sw = img.height * boxR;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxR;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

export async function generateFallbackPhotosAsync(onProgress = () => {}) {
  const list = [];
  for (let i = 0; i < FALLBACK_PALETTES.length; i++) {
    const p = FALLBACK_PALETTES[i];
    const tex = buildBorderlessTexture((ctx, x, y, w, h) => {
      const bg = ctx.createLinearGradient(x, y, x, y + h);
      bg.addColorStop(0, p.c1);
      bg.addColorStop(1, p.c2);
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, w, h);

      // Soft glowing winter moon / aura orb
      const gx = x + w * 0.5, gy = y + h * 0.42;
      const halo = ctx.createRadialGradient(gx, gy, 18, gx, gy, 210);
      halo.addColorStop(0, p.accent);
      halo.addColorStop(0.45, `${p.accent}44`);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(gx, gy, 210, 0, Math.PI * 2);
      ctx.fill();

      // Tiny crisp starlight dots
      for (let s = 0; s < 55; s++) {
        ctx.fillStyle = `rgba(255,252,240,${0.35 + (s % 5) * 0.12})`;
        ctx.beginPath();
        ctx.arc(x + ((s * 97 + i * 31) % w), y + ((s * 61 + i * 19) % (h * 0.72)), s % 3 === 0 ? 2.4 : 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    list.push({ title: p.title, subtitle: p.sub, texture: tex });
    onProgress(i + 1, FALLBACK_PALETTES.length);
    if (i % 3 === 2) await nextFrame();
  }
  return list;
}

/**
 * Loads compressed static WebP/JPG photos listed in `./photos/manifest.json`
 * (works on any static host like Vercel, Cloudflare Pages, GitHub Pages, or WeChat).
 */
export async function loadStaticManifestPhotos(onProgress = () => {}) {
  let items = [];
  try {
    const res = await fetch('./photos/manifest.json', { cache: 'no-cache' });
    if (res.ok) {
      const data = await res.json();
      const raw = Array.isArray(data) ? data : data.photos || [];
      items = raw.map((entry) =>
        typeof entry === 'string'
          ? { url: `./photos/${entry}`, title: entry.replace(/\.[^/.]+$/, ''), subtitle: 'Merry Christmas' }
          : entry
      );
    }
  } catch {
    // fallback if no manifest yet
  }

  if (items.length === 0) return [];

  const loaded = [];
  let done = 0;
  const BATCH = 4;

  for (let i = 0; i < items.length; i += BATCH) {
    const slice = items.slice(i, i + BATCH);
    const res = await Promise.all(
      slice.map(async (item) => {
        try {
          const img = await loadImage(item.url);
          const tex = buildBorderlessTexture((ctx, x, y, w, h) => drawCoverImage(ctx, img, x, y, w, h));
          return {
            title: item.title || '圣诞回忆',
            subtitle: item.subtitle || 'Merry Christmas',
            texture: tex,
          };
        } catch {
          return null;
        } finally {
          done++;
          onProgress(done, items.length);
        }
      })
    );
    res.forEach((p) => { if (p) loaded.push(p); });
    await nextFrame();
  }

  return loaded;
}

export async function loadUploadedMobileFiles(fileList, onProgress = () => {}) {
  const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
  const loaded = [];
  let done = 0;
  const BATCH = 3;

  for (let i = 0; i < files.length; i += BATCH) {
    const slice = files.slice(i, i + BATCH);
    const res = await Promise.all(
      slice.map(async (file) => {
        try {
          const url = URL.createObjectURL(file);
          const img = await loadImage(url);
          URL.revokeObjectURL(url);
          const tex = buildBorderlessTexture((ctx, x, y, w, h) => drawCoverImage(ctx, img, x, y, w, h));
          return {
            title: file.name.replace(/\.[^/.]+$/, '').slice(0, 16) || '我的照片',
            subtitle: '手机相册',
            texture: tex,
          };
        } catch {
          return null;
        } finally {
          done++;
          onProgress(done, files.length);
        }
      })
    );
    res.forEach((p) => { if (p) loaded.push(p); });
    await nextFrame();
  }

  return loaded;
}
