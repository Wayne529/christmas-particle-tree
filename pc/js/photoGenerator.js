import * as THREE from 'three';

const DEFAULT_SCENES = [
  { title: '极光冬夜', subtitle: 'Aurora Borealis', palette: ['#071930', '#0f4c5c', '#43aa8b', '#90be6d'], draw: drawAurora },
  { title: '雪屋暖灯', subtitle: 'Cozy Cabin', palette: ['#111827', '#1e3a5f', '#f59e0b', '#fef3c7'], draw: drawCabin },
  { title: '月下松林', subtitle: 'Moonlit Pines', palette: ['#090d1f', '#1b2a4a', '#93c5fd', '#f8fafc'], draw: drawMoonPines },
  { title: '暖冬热可可', subtitle: 'Hot Cocoa', palette: ['#2b1414', '#6b2d2d', '#f59e0b', '#fde68a'], draw: drawCocoa },
  { title: '星河鹿影', subtitle: 'Starry Reindeer', palette: ['#0d1321', '#2d1e4f', '#c084fc', '#fde047'], draw: drawReindeer },
  { title: '圣诞花环', subtitle: 'Festive Wreath', palette: ['#0b251c', '#14532d', '#ef4444', '#fbbf24'], draw: drawWreath },
  { title: '平安夜钟声', subtitle: 'Silent Night', palette: ['#0c1428', '#1d3557', '#e63946', '#f1faee'], draw: drawCitySnow },
  { title: '星光礼盒', subtitle: 'Starlight Gifts', palette: ['#24121b', '#581c36', '#f59e0b', '#fef08a'], draw: drawGifts },
  { title: '雪地篝火', subtitle: 'Winter Bonfire', palette: ['#111827', '#3b1d2a', '#fb923c', '#fef08a'], draw: drawBonfire },
  { title: '冰晶雪花', subtitle: 'Crystal Snow', palette: ['#082032', '#1e4e79', '#7dd3fc', '#ffffff'], draw: drawSnowflakeArt },
  { title: '红莓冬枝', subtitle: 'Holly Berries', palette: ['#14281d', '#22543d', '#dc2626', '#fef3c7'], draw: drawHolly },
  { title: '许愿流星', subtitle: 'Shooting Star', palette: ['#070b1a', '#1e1b4b', '#818cf8', '#fde68a'], draw: drawShootingStar },
];

/**
 * Creates a pure, borderless 100% full-bleed rounded crystal-glass photo texture.
 * Zero bulky black or yellow bezels, zero text clutter — just pure crisp photography
 * with a whisper-thin translucent glass specular edge catching the starlight.
 */
function createGalleryCardTexture(drawPhotoFn) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  ctx.scale(512 / 560, 640 / 700);

  // Fill 100% of the canvas rectangle with the photo (zero black/transparent corner pixels!)
  // The smooth rounded silhouette is cut cleanly by the true-arc 3D geometry with hardware MSAA.
  drawPhotoFn(ctx, 0, 0, 560, 700);

  // Subtle translucent glass light sheen across top-left corner
  const sheen = ctx.createLinearGradient(0, 0, 320, 300);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.13)');
  sheen.addColorStop(0.32, 'rgba(255, 255, 255, 0.02)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 560, 700);

  // Whisper-thin translucent glass edge highlight aligned strictly with the 3D circular arc (r = 26)
  const edgeHighlight = ctx.createLinearGradient(0, 0, 560, 700);
  edgeHighlight.addColorStop(0, 'rgba(255, 255, 255, 0.40)');
  edgeHighlight.addColorStop(0.45, 'rgba(255, 255, 255, 0.08)');
  edgeHighlight.addColorStop(1, 'rgba(255, 255, 255, 0.22)');
  ctx.strokeStyle = edgeHighlight;
  ctx.lineWidth = 2.4;
  roundRect(ctx, 1.5, 1.5, 557, 697, 25.5);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Minimalist translucent midnight-glass back (zero thick frame).
 */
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

  // Subtle minimalist 4-point star emblem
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
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  return tex;
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

export function generateDefaultPhotos() {
  return DEFAULT_SCENES.map((scene) => ({
    title: scene.title,
    subtitle: scene.subtitle,
    texture: createGalleryCardTexture(
      (ctx, x, y, w, h) => scene.draw(ctx, x, y, w, h, scene.palette),
      scene.title,
      scene.subtitle
    ),
  }));
}

export async function generateDefaultPhotosAsync(onProgress = () => {}) {
  const result = [];
  const total = DEFAULT_SCENES.length;
  for (let i = 0; i < total; i++) {
    const scene = DEFAULT_SCENES[i];
    result.push({
      title: scene.title,
      subtitle: scene.subtitle,
      texture: createGalleryCardTexture(
        (ctx, x, y, w, h) => scene.draw(ctx, x, y, w, h, scene.palette),
        scene.title,
        scene.subtitle
      ),
    });
    onProgress(i + 1, total);
    if (i % 3 === 2) await nextFrame();
  }
  return result;
}

export function createUserPhotoTexture(image, filename = '美好回忆', subtitle = 'Merry Christmas') {
  const cleanTitle = filename.replace(/\.[^/.]+$/, '').slice(0, 16) || '圣诞回忆';
  const cleanSub = (subtitle || 'Merry Christmas').slice(0, 24);
  return {
    title: cleanTitle,
    subtitle: cleanSub,
    texture: createGalleryCardTexture(
      (ctx, x, y, w, h) => {
        const imgRatio = image.width / image.height;
        const boxRatio = w / h;
        let sx = 0, sy = 0, sw = image.width, sh = image.height;
        if (imgRatio > boxRatio) {
          sw = image.height * boxRatio;
          sx = (image.width - sw) / 2;
        } else {
          sh = image.width / boxRatio;
          sy = (image.height - sh) / 2;
        }
        ctx.drawImage(image, sx, sy, sw, sh, x, y, w, h);
      },
      cleanTitle,
      cleanSub
    ),
  };
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function loadGalleryFromServer(onProgress = () => {}) {
  let list = [];
  let folderPath = './photos';

  try {
    const res = await fetch('/api/photos', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      list = Array.isArray(data.photos) ? data.photos : [];
      folderPath = data.folder || './photos';
    }
  } catch {
    try {
      const res = await fetch('./photos/manifest.json', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const raw = Array.isArray(data) ? data : data.photos || [];
        list = raw.map((item) =>
          typeof item === 'string'
            ? { url: `./photos/${item}`, title: item.replace(/\.[^/.]+$/, ''), subtitle: 'Merry Christmas' }
            : item
        );
      }
    } catch {
      // ignore
    }
  }

  if (list.length === 0) {
    return { photos: [], source: 'empty', folderPath };
  }

  const loaded = [];
  let doneCount = 0;
  const BATCH_SIZE = 4;

  for (let i = 0; i < list.length; i += BATCH_SIZE) {
    const batch = list.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async (item) => {
        try {
          const img = await loadImageElement(item.url);
          return createUserPhotoTexture(img, item.title || item.filename || '圣诞回忆', item.subtitle || 'Merry Christmas');
        } catch (e) {
          console.warn('Skipped unreadable photo:', item.url, e);
          return null;
        } finally {
          doneCount++;
          onProgress(doneCount, list.length);
        }
      })
    );
    batchResults.forEach((p) => { if (p) loaded.push(p); });
    await nextFrame();
  }

  return { photos: loaded, source: 'server-folder', folderPath };
}

export async function loadGalleryFromFiles(fileList, onProgress = () => {}) {
  const imageFiles = Array.from(fileList)
    .filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(f.name))
    .sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, 'zh-CN'));

  const loaded = [];
  let doneCount = 0;
  const BATCH_SIZE = 3;

  for (let i = 0; i < imageFiles.length; i += BATCH_SIZE) {
    const batch = imageFiles.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async (file) => {
        try {
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
          const img = await loadImageElement(dataUrl);
          let subtitle = 'Merry Christmas';
          if (file.webkitRelativePath) {
            const parts = file.webkitRelativePath.split('/');
            if (parts.length >= 2) {
              subtitle = parts[parts.length - 2];
            }
          }
          return createUserPhotoTexture(img, file.name, subtitle);
        } catch (e) {
          console.warn('Skipped file:', file.name, e);
          return null;
        } finally {
          doneCount++;
          onProgress(doneCount, imageFiles.length);
        }
      })
    );
    batchResults.forEach((p) => { if (p) loaded.push(p); });
    await nextFrame();
  }
  return loaded;
}

// --- Helper Art Generators ---

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawStars(ctx, x, y, w, h, count = 55) {
  for (let i = 0; i < count; i++) {
    const sx = x + ((i * 97.3) % w);
    const sy = y + ((i * 53.7) % (h * 0.65));
    const r = i % 3 === 0 ? 2.4 : 1.3;
    ctx.fillStyle = `rgba(255, 250, 235, ${0.42 + (i % 5) * 0.11})`;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPineTree(ctx, cx, baseY, height, color) {
  ctx.fillStyle = color;
  for (let tier = 0; tier < 3; tier++) {
    const ty = baseY - height * (0.28 * tier);
    const tw = height * (0.48 - tier * 0.11);
    const th = height * 0.45;
    ctx.beginPath();
    ctx.moveTo(cx, ty - th);
    ctx.lineTo(cx - tw, ty);
    ctx.lineTo(cx + tw, ty);
    ctx.closePath();
    ctx.fill();
  }
}

function drawAurora(ctx, x, y, w, h, p) {
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, p[0]);
  bg.addColorStop(0.65, p[1]);
  bg.addColorStop(1, '#091826');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  drawStars(ctx, x, y, w, h, 60);

  for (let i = 0; i < 3; i++) {
    const grad = ctx.createLinearGradient(x, y + 80, x + w, y + 320);
    grad.addColorStop(0, 'rgba(67, 170, 139, 0)');
    grad.addColorStop(0.4, i === 1 ? 'rgba(144, 190, 109, 0.55)' : 'rgba(56, 189, 248, 0.48)');
    grad.addColorStop(0.75, 'rgba(167, 139, 250, 0.42)');
    grad.addColorStop(1, 'rgba(67, 170, 139, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x, y + 220 + i * 35);
    ctx.bezierCurveTo(x + w * 0.3, y + 70 + i * 25, x + w * 0.65, y + 290 - i * 35, x + w, y + 140 + i * 28);
    ctx.lineTo(x + w, y + 260 + i * 28);
    ctx.bezierCurveTo(x + w * 0.65, y + 390 - i * 30, x + w * 0.3, y + 170 + i * 25, x, y + 310 + i * 35);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#d9ecf2';
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.quadraticCurveTo(x + w * 0.35, y + h - 140, x + w, y + h - 90);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();

  drawPineTree(ctx, x + 100, y + h - 85, 145, '#0b2530');
  drawPineTree(ctx, x + 175, y + h - 95, 105, '#123644');
  drawPineTree(ctx, x + 420, y + h - 88, 160, '#091f28');
}

function drawCabin(ctx, x, y, w, h, p) {
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, p[0]);
  bg.addColorStop(0.7, p[1]);
  bg.addColorStop(1, '#cbd5e1');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  drawStars(ctx, x, y, w, h, 48);

  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h + 30, w * 0.72, 230, 0, Math.PI, 0);
  ctx.fill();

  const cx = x + w * 0.5, cy = y + h * 0.68;
  ctx.fillStyle = '#5c3a21';
  ctx.fillRect(cx - 95, cy - 85, 190, 95);

  ctx.fillStyle = '#3b2314';
  ctx.beginPath();
  ctx.moveTo(cx - 118, cy - 82);
  ctx.lineTo(cx, cy - 165);
  ctx.lineTo(cx + 118, cy - 82);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 114, cy - 84);
  ctx.lineTo(cx, cy - 166);
  ctx.lineTo(cx + 114, cy - 84);
  ctx.stroke();

  const glow = ctx.createRadialGradient(cx, cy - 40, 10, cx, cy - 40, 145);
  glow.addColorStop(0, 'rgba(251, 191, 36, 0.58)');
  glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - 160, cy - 150, 320, 220);

  ctx.fillStyle = '#fde68a';
  ctx.fillRect(cx - 64, cy - 58, 38, 38);
  ctx.fillRect(cx + 26, cy - 58, 38, 38);

  drawPineTree(ctx, x + 78, y + h - 105, 160, '#12312a');
  drawPineTree(ctx, x + w - 78, y + h - 95, 170, '#0f2922');
}

function drawMoonPines(ctx, x, y, w, h, p) {
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, p[0]);
  bg.addColorStop(0.7, p[1]);
  bg.addColorStop(1, '#263f6b');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  drawStars(ctx, x, y, w, h, 70);

  const mx = x + w * 0.52, my = y + 175;
  const moonGlow = ctx.createRadialGradient(mx, my, 36, mx, my, 180);
  moonGlow.addColorStop(0, 'rgba(255, 252, 230, 0.96)');
  moonGlow.addColorStop(0.35, 'rgba(186, 230, 253, 0.35)');
  moonGlow.addColorStop(1, 'rgba(186, 230, 253, 0)');
  ctx.fillStyle = moonGlow;
  ctx.beginPath();
  ctx.arc(mx, my, 180, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.arc(mx, my, 62, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#dbeafe';
  ctx.fillRect(x, y + h - 115, w, 115);
  [58, 130, 215, 315, 395, 470].forEach((px, idx) => {
    drawPineTree(ctx, x + px, y + h - 88, 150 + (idx % 3) * 52, idx % 2 === 0 ? '#0b172a' : '#132642');
  });
}

function drawCocoa(ctx, x, y, w, h, p) {
  const bg = ctx.createRadialGradient(x + w / 2, y + h * 0.45, 25, x + w / 2, y + h * 0.5, 390);
  bg.addColorStop(0, '#7c2d12');
  bg.addColorStop(0.6, p[1]);
  bg.addColorStop(1, p[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  for (let i = 0; i < 20; i++) {
    ctx.fillStyle = `rgba(253, 224, 71, ${0.12 + (i % 4) * 0.06})`;
    ctx.beginPath();
    ctx.arc(x + ((i * 89) % w), y + ((i * 53) % (h * 0.55)), 14 + (i % 4) * 9, 0, Math.PI * 2);
    ctx.fill();
  }

  const cx = x + w / 2, cy = y + h * 0.62;
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.arc(cx + 84, cy, 40, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();

  ctx.fillStyle = '#dc2626';
  roundRect(ctx, cx - 84, cy - 72, 168, 144, 22);
  ctx.fill();

  ctx.fillStyle = '#fffbeb';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.arc(cx + i * 28, cy - 74 + Math.abs(i) * 5, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  [-32, 0, 32].forEach((ox) => {
    ctx.beginPath();
    ctx.moveTo(cx + ox, cy - 115);
    ctx.quadraticCurveTo(cx + ox - 20, cy - 165, cx + ox + 12, cy - 215);
    ctx.stroke();
  });
}

function drawReindeer(ctx, x, y, w, h, p) {
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, p[0]);
  bg.addColorStop(0.6, p[1]);
  bg.addColorStop(1, '#1e1b4b');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  drawStars(ctx, x, y, w, h, 80);

  const cx = x + w * 0.5, cy = y + h * 0.46;
  const halo = ctx.createRadialGradient(cx, cy, 24, cx, cy, 210);
  halo.addColorStop(0, 'rgba(253, 224, 71, 0.45)');
  halo.addColorStop(0.55, 'rgba(192, 132, 252, 0.18)');
  halo.addColorStop(1, 'rgba(192, 132, 252, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, 210, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 30, 68, 26, -0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + 42, cy + 14);
  ctx.lineTo(cx + 74, cy - 46);
  ctx.lineTo(cx + 104, cy - 38);
  ctx.lineTo(cx + 80, cy - 14);
  ctx.lineTo(cx + 60, cy + 34);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(cx + 76, cy - 46);
  ctx.lineTo(cx + 66, cy - 94);
  ctx.moveTo(cx + 70, cy - 70);
  ctx.lineTo(cx + 90, cy - 86);
  ctx.moveTo(cx + 80, cy - 48);
  ctx.lineTo(cx + 100, cy - 82);
  ctx.stroke();

  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx + 38, cy + 38);
  ctx.lineTo(cx + 78, cy + 92);
  ctx.moveTo(cx - 40, cy + 44);
  ctx.lineTo(cx - 82, cy + 102);
  ctx.stroke();
}

function drawWreath(ctx, x, y, w, h, p) {
  const bg = ctx.createRadialGradient(x + w / 2, y + h * 0.46, 25, x + w / 2, y + h * 0.46, 360);
  bg.addColorStop(0, '#1e3a2f');
  bg.addColorStop(1, p[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  const cx = x + w / 2, cy = y + h * 0.46;
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    const rx = cx + Math.cos(a) * 132;
    const ry = cy + Math.sin(a) * 132;
    ctx.fillStyle = i % 2 === 0 ? '#15803d' : '#166534';
    ctx.beginPath();
    ctx.ellipse(rx, ry, 32, 16, a + 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rx = cx + Math.cos(a) * 132;
    const ry = cy + Math.sin(a) * 132;
    ctx.fillStyle = i % 2 === 0 ? '#ef4444' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(rx, ry, 11.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(cx, cy + 128);
  ctx.lineTo(cx - 56, cy + 174);
  ctx.lineTo(cx - 30, cy + 108);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx, cy + 128);
  ctx.lineTo(cx + 56, cy + 174);
  ctx.lineTo(cx + 30, cy + 108);
  ctx.closePath();
  ctx.fill();
}

function drawCitySnow(ctx, x, y, w, h, p) {
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, p[0]);
  bg.addColorStop(1, p[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  drawStars(ctx, x, y, w, h, 60);

  const buildings = [
    { bx: 20, bw: 88, bh: 260 },
    { bx: 114, bw: 102, bh: 340 },
    { bx: 222, bw: 84, bh: 285 },
    { bx: 312, bw: 112, bh: 375 },
    { bx: 430, bw: 86, bh: 255 },
  ];
  buildings.forEach((b) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x + b.bx, y + h - b.bh, b.bw, b.bh);
    ctx.fillStyle = '#fde68a';
    for (let wy = y + h - b.bh + 26; wy < y + h - 110; wy += 36) {
      for (let wx = x + b.bx + 16; wx < x + b.bx + b.bw - 20; wx += 26) {
        if ((wx + wy) % 3 !== 0) {
          ctx.fillRect(wx, wy, 13, 18);
        }
      }
    }
  });
}

function drawGifts(ctx, x, y, w, h, p) {
  const bg = ctx.createRadialGradient(x + w / 2, y + h * 0.45, 35, x + w / 2, y + h * 0.5, 400);
  bg.addColorStop(0, p[1]);
  bg.addColorStop(1, p[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  const drawBox = (bx, by, bw, bh, boxCol, ribCol) => {
    ctx.fillStyle = boxCol;
    roundRect(ctx, bx, by, bw, bh, 10);
    ctx.fill();
    ctx.fillStyle = ribCol;
    ctx.fillRect(bx + bw / 2 - 11, by, 22, bh);
    ctx.fillRect(bx, by + bh / 2 - 11, bw, 22);
  };

  drawBox(x + 76, y + 290, 155, 155, '#b91c1c', '#fbbf24');
  drawBox(x + 260, y + 245, 185, 200, '#047857', '#fde68a');
  drawBox(x + 172, y + 365, 140, 118, '#d97706', '#fef3c7');
  drawStars(ctx, x, y, w, h, 45);
}

function drawBonfire(ctx, x, y, w, h, p) {
  const bg = ctx.createRadialGradient(x + w / 2, y + h * 0.62, 24, x + w / 2, y + h * 0.52, 380);
  bg.addColorStop(0, '#ea580c');
  bg.addColorStop(0.45, p[1]);
  bg.addColorStop(1, p[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  drawStars(ctx, x, y, w, h, 45);

  const cx = x + w / 2, cy = y + h * 0.68;
  ctx.fillStyle = '#fb923c';
  ctx.beginPath();
  ctx.moveTo(cx - 68, cy);
  ctx.quadraticCurveTo(cx - 56, cy - 135, cx, cy - 205);
  ctx.quadraticCurveTo(cx + 56, cy - 135, cx + 68, cy);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy);
  ctx.quadraticCurveTo(cx - 28, cy - 82, cx, cy - 130);
  ctx.quadraticCurveTo(cx + 28, cy - 82, cx + 34, cy);
  ctx.closePath();
  ctx.fill();
}

function drawSnowflakeArt(ctx, x, y, w, h, p) {
  const bg = ctx.createRadialGradient(x + w / 2, y + h * 0.46, 12, x + w / 2, y + h * 0.46, 360);
  bg.addColorStop(0, p[1]);
  bg.addColorStop(1, p[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  const cx = x + w / 2, cy = y + h * 0.46;
  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const dx = Math.cos(a), dy = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + dx * 160, cy + dy * 160);
    ctx.stroke();

    [68, 114].forEach((dist) => {
      const bx = cx + dx * dist, by = cy + dy * dist;
      [-0.65, 0.65].forEach((da) => {
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(a + da) * 38, by + Math.sin(a + da) * 38);
        ctx.stroke();
      });
    });
  }
}

function drawHolly(ctx, x, y, w, h, p) {
  const bg = ctx.createRadialGradient(x + w / 2, y + h * 0.46, 24, x + w / 2, y + h * 0.46, 360);
  bg.addColorStop(0, p[1]);
  bg.addColorStop(1, p[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  const cx = x + w / 2, cy = y + h * 0.46;
  [-0.7, 0.7, Math.PI].forEach((rot) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.ellipse(90, 0, 90, 40, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  [[0, 0], [-28, 22], [28, 22]].forEach(([ox, oy]) => {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(cx + ox, cy + oy, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.arc(cx + ox - 7, cy + oy - 7, 6, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawShootingStar(ctx, x, y, w, h, p) {
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, p[0]);
  bg.addColorStop(1, p[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  drawStars(ctx, x, y, w, h, 90);

  const grad = ctx.createLinearGradient(x + 85, y + 340, x + 445, y + 125);
  grad.addColorStop(0, 'rgba(253, 230, 138, 0)');
  grad.addColorStop(1, 'rgba(254, 249, 195, 0.98)');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 85, y + 340);
  ctx.lineTo(x + 445, y + 125);
  ctx.stroke();

  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.arc(x + 445, y + 125, 11, 0, Math.PI * 2);
  ctx.fill();
}
