import { MobileChristmasScene } from './mobileScene.js';
import { MobileTouchController } from './touchController.js';
import { MusicBox } from './musicBox.js';
import {
  loadStaticManifestPhotos,
  generateFallbackPhotosAsync,
  loadUploadedMobileFiles,
} from './photoLoader.js';

// DOM Elements
const splashScreen = document.getElementById('splash-screen');
const splashProgressWrap = document.getElementById('splash-progress-wrap');
const splashBarFill = document.getElementById('splash-bar-fill');
const splashStatus = document.getElementById('splash-status');
const btnEnter = document.getElementById('btn-enter');
const splashHint = document.getElementById('splash-hint');

const container = document.getElementById('canvas-container');
const dockButtons = document.querySelectorAll('.dock-btn[data-mode]');
const btnAurora = document.getElementById('btn-aurora');
const btnTheme = document.getElementById('btn-theme');
const btnMusic = document.getElementById('btn-music');
const btnShakeSim = document.getElementById('btn-shake-sim');
const photoUpload = document.getElementById('mobile-photo-upload');

const btnGuide = document.getElementById('btn-guide');
const guideSheet = document.getElementById('guide-sheet');
const btnCloseGuide = document.getElementById('btn-close-guide');

const focusBar = document.getElementById('focus-bar');
const focusTitle = document.getElementById('focus-title');
const focusSub = document.getElementById('focus-sub');
const btnPrev = document.getElementById('btn-prev');
const btnNext = document.getElementById('btn-next');
const heartBlessing = document.getElementById('heart-blessing');
const toastPill = document.getElementById('toast-pill');

let toastTimer = null;
function showToast(msg) {
  toastPill.textContent = msg;
  toastPill.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastPill.classList.add('hidden'), 1900);
}

function setProgress(pct, text) {
  splashBarFill.style.width = `${Math.max(4, Math.min(100, Math.round(pct)))}%`;
  if (text) splashStatus.textContent = text;
}

// Initialize Mobile 3D Scene
const scene = new MobileChristmasScene(container, {
  onModeChange: (mode) => {
    dockButtons.forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    heartBlessing.classList.toggle('hidden', mode !== 'heart');
  },
  onFocusChange: ({ active, index, total, title }) => {
    focusBar.classList.toggle('hidden', !active);
    if (active) {
      focusTitle.textContent = title || '圣诞回忆';
      focusSub.textContent = `${index + 1} / ${total} · 左右滑翻页 · 下滑放回`;
    }
  },
  onThemeChange: ({ name }) => {
    showToast(`✦ 主题切换 · ${name}`);
  },
});

const musicBox = new MusicBox();
const touchCtrl = new MobileTouchController(scene.renderer.domElement, scene, {
  onToast: showToast,
});

// Boot: load compressed static manifest gallery (or fallback winter art)
async function boot() {
  setProgress(22, '正在加载星光相册...');
  let photos = await loadStaticManifestPhotos((done, total) => {
    setProgress(25 + (done / Math.max(1, total)) * 70, `正在装裱冬日回忆 (${done}/${total})...`);
  });

  if (photos.length === 0) {
    photos = await generateFallbackPhotosAsync((done, total) => {
      setProgress(25 + (done / Math.max(1, total)) * 70, `正在绘制冬夜星光 (${done}/${total})...`);
    });
  }

  scene.setPhotos(photos);
  setProgress(100, '准备就绪 ✦');

  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  splashProgressWrap.classList.add('hidden');
  btnEnter.classList.remove('hidden');
  splashHint.classList.remove('hidden');
}

boot();

// Tap Splash Enter Button -> unlocks iOS Audio + Gyroscope/Shake permissions cleanly!
btnEnter.addEventListener('click', async () => {
  musicBox.start();
  btnMusic.classList.add('playing');
  await touchCtrl.enableMotionSensors();
  scene.triggerBlizzard(0.6);
  splashScreen.classList.add('fade-out');
});

// Dock Mode Switchers
dockButtons.forEach((btn) => {
  btn.addEventListener('click', () => scene.setMode(btn.dataset.mode));
});

// Aurora Toggle
btnAurora.addEventListener('click', () => {
  const on = scene.toggleAurora();
  btnAurora.classList.toggle('aurora-on', on);
  showToast(on ? '🌌 极光已点亮' : '🌌 极光已关闭');
});

// Theme Switcher
btnTheme.addEventListener('click', () => scene.cycleTheme());

// Music Toggle
btnMusic.addEventListener('click', () => {
  const playing = musicBox.toggle();
  btnMusic.classList.toggle('playing', playing);
});

// Shake / Random Memory Button (great for testing or when sitting still!)
btnShakeSim.addEventListener('click', () => {
  scene.pickRandomPhoto();
  showToast('❄️ 抽出一张冬日回忆！');
});

// Focus Prev / Next
btnPrev.addEventListener('click', () => scene.stepPhoto(-1));
btnNext.addEventListener('click', () => scene.stepPhoto(1));

// Mobile Photo Picker (let visitors hang their own phone photos locally!)
photoUpload.addEventListener('change', async (e) => {
  if (!e.target.files?.length) return;
  showToast('正在加载你的照片...');
  const loaded = await loadUploadedMobileFiles(e.target.files);
  if (loaded.length > 0) {
    scene.setPhotos(loaded);
    showToast(`✨ 已挂上 ${loaded.length} 张照片`);
  }
  e.target.value = '';
});

// Bottom Guide Sheet
btnGuide.addEventListener('click', () => guideSheet.classList.remove('hidden'));
btnCloseGuide.addEventListener('click', () => guideSheet.classList.add('hidden'));
guideSheet.addEventListener('click', (e) => {
  if (e.target === guideSheet) guideSheet.classList.add('hidden');
});
