import { ChristmasScene } from './scene.js';
import { GestureController } from './gestureController.js';
import { MusicBox } from './musicBox.js';
import {
  loadGalleryFromServer,
  loadGalleryFromFiles,
  generateDefaultPhotosAsync,
} from './photoGenerator.js';

const GESTURE_LABELS = {
  fist: '✊ 握拳 · 收拢回圣诞树',
  open: '🖐️ 张开五指 · 展开/放回长廊',
  pinch: '🤏 捏合 · 选中放大照片',
  victory: '✌️ 比耶 · 切换主题配色',
  heart: '🫶 双手比心 · 3D 发光爱心',
  two_hand_zoom: '👐 双手拉合 · 放大/缩小',
  move: '👋 移动手掌 · 转动选择图片',
  none: '等待识别手势...',
};

// DOM Elements
const loadingScreen = document.getElementById('loading-screen');
const loadingStatus = document.getElementById('loading-status');
const loadingBarFill = document.getElementById('loading-bar-fill');
const loadingPercent = document.getElementById('loading-percent');

const container = document.getElementById('canvas-container');
const modeButtons = document.querySelectorAll('.mode-btn');
const btnCamera = document.getElementById('btn-camera');
const btnCameraLabel = document.getElementById('btn-camera-label');
const btnCloseCamera = document.getElementById('btn-close-camera');
const cameraPip = document.getElementById('camera-pip');
const pipBadge = document.getElementById('pip-gesture-badge');
const btnPipGuide = document.getElementById('btn-pip-guide');
const pipGuide = document.getElementById('pip-guide');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('gesture-status-text');

const galleryPill = document.getElementById('gallery-pill');
const galleryPillText = document.getElementById('gallery-pill-text');
const btnGalleryMenu = document.getElementById('btn-gallery-menu');
const galleryPopover = document.getElementById('gallery-popover');
const folderUpload = document.getElementById('folder-upload');
const photoUpload = document.getElementById('photo-upload');

const btnApplePhotos = document.getElementById('btn-apple-photos');
const appleModal = document.getElementById('apple-modal');
const btnCloseApple = document.getElementById('btn-close-apple');
const appleAlbumList = document.getElementById('apple-album-list');
const appleStatus = document.getElementById('apple-status');
const appleMaxCount = document.getElementById('apple-max-count');
const appleClearExisting = document.getElementById('apple-clear-existing');
const btnRefreshApple = document.getElementById('btn-refresh-apple');
const btnImportApple = document.getElementById('btn-import-apple');

const btnAurora = document.getElementById('btn-aurora');
const btnQuality = document.getElementById('btn-quality');
const btnQualityIcon = document.getElementById('btn-quality-icon');
const btnTheme = document.getElementById('btn-theme');
const btnMusic = document.getElementById('btn-music');
const btnHelp = document.getElementById('btn-help');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnCloseHelp = document.getElementById('btn-close-help');
const helpModal = document.getElementById('help-modal');
const btnToggleHud = document.getElementById('btn-toggle-hud');

const captionBar = document.getElementById('photo-caption-bar');
const captionTitle = document.getElementById('caption-title');
const captionSub = document.getElementById('caption-sub');
const captionIndex = document.getElementById('caption-index');
const btnPrevPhoto = document.getElementById('btn-prev-photo');
const btnNextPhoto = document.getElementById('btn-next-photo');
const btnExitFocus = document.getElementById('btn-exit-focus');
const heartBlessing = document.getElementById('heart-blessing');
const toastPill = document.getElementById('toast-pill');
const dropOverlay = document.getElementById('drop-overlay');

let toastTimer = null;
function showToast(text) {
  toastPill.textContent = text;
  toastPill.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastPill.classList.add('hidden');
  }, 1900);
}

function updateLoader(percent, text) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  if (loadingBarFill) loadingBarFill.style.width = `${clamped}%`;
  if (loadingPercent) loadingPercent.textContent = `${clamped}%`;
  if (text && loadingStatus) loadingStatus.textContent = text;
}

function hideLoader() {
  updateLoader(100, '冬夜星光已就绪 ✦');
  setTimeout(() => {
    loadingScreen?.classList.add('fade-out');
  }, 260);
}

updateLoader(18, '正在编织 3D 星光圣诞树...');

// Initialize 3D Scene (defer photo generation so we only load the active gallery once!)
const scene = new ChristmasScene(container, {
  deferPhotos: true,
  onModeChange: (mode) => {
    modeButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    heartBlessing.classList.toggle('hidden', mode !== 'heart');
  },
  onFocusChange: ({ active, index, total, title, subtitle }) => {
    captionBar.classList.toggle('hidden', !active);
    if (active) {
      captionTitle.textContent = title;
      captionSub.textContent = subtitle || 'STARLIGHT ARCHIVE';
      captionIndex.textContent = `${index + 1} / ${total}`;
    }
  },
  onThemeChange: ({ name }) => {
    showToast(`✦ 主题已切换 · ${name}`);
  },
  onTargetChange: ({ index, total, title }) => {
    if (scene.mode === 'scatter' && gestureController.running) {
      statusText.textContent = `当前对准：${title} (${index + 1}/${total}) · 🤏 捏合放大`;
    }
  },
  onQualityChange: ({ mode, reason }) => {
    const isCinema = mode === 'cinema';
    btnQuality.classList.toggle('cinema-on', isCinema);
    btnQualityIcon.textContent = isCinema ? '✨' : '🍃';
    btnQuality.title = isCinema
      ? '画质模式：当前「✨ 电影柔光（低发热版）」 · 点击切回静音省电 (Q)'
      : '画质模式：当前「🍃 静音省电」 · 点击切换电影柔光 (Q)';
    if (reason === 'cooldown') {
      showToast('🍃 检测到负载偏高，已自动切回静音省电模式');
    } else if (reason === 'manual') {
      showToast(isCinema ? '✨ 电影柔光已开启（低功耗 1/4 辉光）' : '🍃 已切换至静音省电模式');
    }
  },
});

// Auto-load from ./photos/ folder via server.py `/api/photos` (or progressive default gallery)
async function syncServerPhotosFolder(showFeedback = false, isInitialBoot = false) {
  if (showFeedback) {
    galleryPillText.textContent = '正在扫描 photos/ ...';
  }
  if (isInitialBoot) {
    updateLoader(32, '正在扫描本地相册图库...');
  }

  const result = await loadGalleryFromServer((done, total) => {
    if (isInitialBoot && total > 0) {
      const pct = 35 + (done / total) * 58;
      updateLoader(pct, `正在装裱相册画框 (${done} / ${total})...`);
    }
  });

  if (result.photos.length > 0) {
    scene.setGalleryPhotos(result.photos, false);
    galleryPillText.textContent = `photos 图库 · ${result.photos.length} 张`;
    if (showFeedback) showToast(`📁 已读取 photos 图库 (${result.photos.length} 张)`);
  } else {
    if (isInitialBoot || (showFeedback && !scene.usingDefaultPhotos) || scene.photoItems.length === 0) {
      const defaults = await generateDefaultPhotosAsync((done, total) => {
        if (isInitialBoot) {
          const pct = 35 + (done / total) * 58;
          updateLoader(pct, `正在绘制冬日画框 (${done} / ${total})...`);
        }
      });
      scene.setGalleryPhotos(defaults, true);
    }
    galleryPillText.textContent = `默认图库 · ${scene.photoItems.length} 张`;
    if (showFeedback) showToast('photos/ 暂无图片 · 使用默认图库');
  }

  if (isInitialBoot) {
    // Allow 2 WebGL frames to warm shaders before lifting the curtain smoothly
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    hideLoader();
  }
}

syncServerPhotosFolder(false, true);
galleryPill.addEventListener('click', () => syncServerPhotosFolder(true, false));

// Initialize Music Box
const musicBox = new MusicBox();

// Initialize Gesture Controller
const gestureController = new GestureController({
  videoEl: document.getElementById('webcam'),
  canvasEl: document.getElementById('hand-canvas'),
  onHandUpdate: (state) => {
    scene.applyHandState(state);
    if (state.detected) {
      if (state.swipe) {
        const swipeMap = {
          left: scene.mode === 'focus' ? '👈 左挥 · 下一张' : '👈 左挥旋转',
          right: scene.mode === 'focus' ? '👉 右挥 · 上一张' : '👉 右挥旋转',
          up: scene.mode === 'focus' ? '👆 上挥 · 下一张' : '👆 上挥仰视',
          down: scene.mode === 'focus' ? '👇 下挥 · 上一张' : '👇 下挥俯视',
        };
        showToast(swipeMap[state.swipe] || '👋 挥手切换');
      }
      const label = GESTURE_LABELS[state.gesture] || GESTURE_LABELS.move;
      pipBadge.textContent = label;
      statusText.textContent = label;
    } else if (gestureController.running) {
      pipBadge.textContent = '未检测到手掌';
      statusText.textContent = '双手手势已开启 · 请将手举至镜头前';
    }
  },
  onStatusChange: ({ state, text }) => {
    statusText.textContent = text;
    statusDot.className = 'status-dot';
    if (state === 'active') statusDot.classList.add('active');
    if (state === 'loading') statusDot.classList.add('loading');
  },
});

// Mode Switcher Buttons
modeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    scene.setMode(btn.dataset.mode);
  });
});

// Aurora Borealis Toggle
function handleToggleAurora() {
  const isOn = scene.toggleAurora();
  btnAurora.classList.toggle('aurora-on', isOn);
  showToast(isOn ? '🌌 顶部极光已开启' : '🌌 顶部极光已关闭');
}
btnAurora.addEventListener('click', handleToggleAurora);

// Quality Mode Toggle (Eco Quiet <-> Low-Heat Cinema Bloom)
btnQuality.addEventListener('click', () => {
  scene.toggleQualityMode();
});

// Theme Switcher Button
btnTheme.addEventListener('click', () => {
  scene.cycleTheme();
});

// Compact Gallery Popover Toggle
btnGalleryMenu.addEventListener('click', (e) => {
  e.stopPropagation();
  galleryPopover.classList.toggle('hidden');
});
window.addEventListener('click', (e) => {
  if (!galleryPopover.classList.contains('hidden') && !e.target.closest('.menu-anchor')) {
    galleryPopover.classList.add('hidden');
  }
});

// Camera Toggle
async function toggleCamera() {
  if (gestureController.running) {
    gestureController.stop();
    cameraPip.classList.add('hidden');
    btnCamera.classList.remove('camera-on');
    btnCameraLabel.textContent = '手势';
  } else {
    btnCamera.disabled = true;
    btnCameraLabel.textContent = '启动...';
    const ok = await gestureController.start();
    btnCamera.disabled = false;
    if (ok) {
      cameraPip.classList.remove('hidden');
      btnCamera.classList.add('camera-on');
      btnCameraLabel.textContent = '关闭';
    } else {
      btnCameraLabel.textContent = '手势';
    }
  }
}

btnCamera.addEventListener('click', toggleCamera);
btnCloseCamera.addEventListener('click', () => {
  if (gestureController.running) toggleCamera();
});

// Collapsible gesture cheat-sheet inside camera PiP (collapsed by default)
btnPipGuide.addEventListener('click', () => {
  const isHidden = pipGuide.classList.toggle('hidden');
  btnPipGuide.setAttribute('aria-expanded', String(!isHidden));
});

// Folder Picker
folderUpload.addEventListener('change', async (e) => {
  galleryPopover.classList.add('hidden');
  if (e.target.files && e.target.files.length > 0) {
    galleryPillText.textContent = '正在读取文件夹...';
    const firstPath = e.target.files[0].webkitRelativePath || '';
    const folderName = firstPath.split('/')[0] || '自定义文件夹';
    const loaded = await loadGalleryFromFiles(e.target.files);
    if (loaded.length > 0) {
      scene.setGalleryPhotos(loaded, false);
      galleryPillText.textContent = `${folderName} · ${loaded.length} 张`;
      showToast(`📁 已挂上「${folderName}」(${loaded.length} 张)`);
    } else {
      galleryPillText.textContent = `未找到图片 · 保持当前图库`;
    }
    e.target.value = '';
  }
});

// Individual / Multi Photo Upload
photoUpload.addEventListener('change', async (e) => {
  galleryPopover.classList.add('hidden');
  if (e.target.files && e.target.files.length > 0) {
    const loaded = await loadGalleryFromFiles(e.target.files);
    if (loaded.length > 0) {
      scene.addCustomPhotos(loaded);
      galleryPillText.textContent = `自定义图库 · ${scene.photoItems.length} 张`;
      showToast(`✨ 已新增 ${loaded.length} 张照片`);
    }
    e.target.value = '';
  }
});

// Drag & Drop Photos (supports files AND dragged folders)
async function collectDroppedFiles(dataTransfer) {
  const files = [];
  const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];

  const readEntry = (entry) =>
    new Promise((resolve) => {
      if (entry.isFile) {
        entry.file((file) => {
          files.push(file);
          resolve();
        }, () => resolve());
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        const readBatch = () => {
          reader.readEntries(async (entries) => {
            if (entries.length === 0) {
              resolve();
              return;
            }
            for (const sub of entries) {
              await readEntry(sub);
            }
            readBatch();
          }, () => resolve());
        };
        readBatch();
      } else {
        resolve();
      }
    });

  const entries = items
    .map((it) => (typeof it.webkitGetAsEntry === 'function' ? it.webkitGetAsEntry() : null))
    .filter(Boolean);

  if (entries.length > 0) {
    for (const entry of entries) {
      await readEntry(entry);
    }
    return files;
  }
  return Array.from(dataTransfer.files || []);
}

let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  dropOverlay.classList.remove('hidden');
});
window.addEventListener('dragover', (e) => {
  e.preventDefault();
});
window.addEventListener('dragleave', () => {
  dragDepth--;
  if (dragDepth <= 0) {
    dragDepth = 0;
    dropOverlay.classList.add('hidden');
  }
});
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.add('hidden');
  if (e.dataTransfer) {
    const files = await collectDroppedFiles(e.dataTransfer);
    const loaded = await loadGalleryFromFiles(files);
    if (loaded.length > 0) {
      scene.addCustomPhotos(loaded);
      galleryPillText.textContent = `自定义图库 · ${scene.photoItems.length} 张`;
      showToast(`✨ 已挂上 ${loaded.length} 张照片`);
    }
  }
});

// Photo Prev / Next / Exit Focus
btnPrevPhoto.addEventListener('click', () => scene.stepPhoto(-1));
btnNextPhoto.addEventListener('click', () => scene.stepPhoto(1));
btnExitFocus.addEventListener('click', () => scene.setMode('scatter'));

// Music Toggle
btnMusic.addEventListener('click', () => {
  const isPlaying = musicBox.toggle();
  btnMusic.classList.toggle('music-on', isPlaying);
});

// Fullscreen Toggle
function getFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function syncFullscreenButton() {
  const active = Boolean(getFullscreenElement());
  btnFullscreen.classList.toggle('is-fullscreen', active);
  btnFullscreen.title = active ? '退出全屏 (F / Esc)' : '进入全屏 (F)';
}

async function toggleFullscreen() {
  try {
    if (!getFullscreenElement()) {
      const el = document.documentElement;
      if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    }
  } catch (err) {
    console.warn('Fullscreen toggle failed:', err);
    showToast('当前窗口暂不支持全屏切换');
  }
}

btnFullscreen.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', syncFullscreenButton);
document.addEventListener('webkitfullscreenchange', syncFullscreenButton);

// Help Modal
btnHelp.addEventListener('click', () => helpModal.classList.remove('hidden'));
btnCloseHelp.addEventListener('click', () => helpModal.classList.add('hidden'));
helpModal.addEventListener('click', (e) => {
  if (e.target === helpModal) helpModal.classList.add('hidden');
});

// Apple Photos Album Picker & Importer
let selectedAppleAlbum = null;
let appleImporting = false;

function setAppleStatus(text, type = '') {
  if (!text) {
    appleStatus.className = 'apple-status hidden';
    appleStatus.textContent = '';
    return;
  }
  appleStatus.className = `apple-status ${type}`.trim();
  appleStatus.textContent = text;
}

async function fetchAppleAlbums() {
  selectedAppleAlbum = null;
  btnImportApple.disabled = true;
  setAppleStatus('');
  appleAlbumList.innerHTML = '<div class="apple-placeholder">正在连接 macOS「照片」App 读取相册列表，首次可能需要几秒钟...</div>';

  try {
    const res = await fetch('/api/apple-photos/albums', { cache: 'no-store' });
    const data = await res.json();
    if (!data.ok) {
      appleAlbumList.innerHTML = '<div class="apple-placeholder">未能读取到苹果相册列表</div>';
      setAppleStatus(`${data.error || '读取失败'}${data.hint ? `\n\n${data.hint}` : ''}`, 'error');
      return;
    }

    const albums = data.albums || [];
    if (albums.length === 0) {
      appleAlbumList.innerHTML = '<div class="apple-placeholder">苹果「照片」App 中暂无可导入的照片或相册。</div>';
      return;
    }

    appleAlbumList.innerHTML = '';
    albums.forEach((album, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'apple-album-item';
      btn.innerHTML = `<span class="album-name"></span><span class="album-count"></span>`;
      btn.querySelector('.album-name').textContent = album.name;
      btn.querySelector('.album-count').textContent = `${album.count} 项`;
      btn.addEventListener('click', () => {
        appleAlbumList.querySelectorAll('.apple-album-item').forEach((el) => el.classList.remove('selected'));
        btn.classList.add('selected');
        selectedAppleAlbum = album;
        btnImportApple.disabled = appleImporting;
      });
      appleAlbumList.appendChild(btn);

      if (idx === 0) {
        btn.click();
      }
    });
  } catch (err) {
    appleAlbumList.innerHTML = '<div class="apple-placeholder">连接本地服务失败</div>';
    setAppleStatus('请确认通过 `python3 server.py` 启动了本地服务。', 'error');
  }
}

async function runAppleImport() {
  if (!selectedAppleAlbum || appleImporting) return;
  appleImporting = true;
  btnImportApple.disabled = true;
  btnRefreshApple.disabled = true;
  const origLabel = btnImportApple.textContent;
  btnImportApple.textContent = '正在拷贝照片...';
  setAppleStatus(`正在从「${selectedAppleAlbum.name}」导出高清 JPG 到本地 photos/ 文件夹，请稍候...`);

  try {
    const res = await fetch('/api/apple-photos/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        albumId: selectedAppleAlbum.id,
        albumName: selectedAppleAlbum.name.replace(/^[^\u4e00-\u9fa5a-zA-Z0-9]+/, '').trim() || 'ApplePhotos',
        maxCount: Number(appleMaxCount.value) || 24,
        clearExisting: appleClearExisting.checked,
      }),
    });
    const data = await res.json();

    if (!data.ok) {
      setAppleStatus(`${data.error || '导出失败'}${data.hint ? `\n\n${data.hint}` : ''}`, 'error');
    } else if (data.importedCount === 0) {
      setAppleStatus('该相册中没有可导出的静态图片（可能全为视频或 iCloud 尚未下载）。', 'error');
    } else {
      setAppleStatus(`✅ 已成功拷贝 ${data.importedCount} 张照片到 ${data.folder}，正在挂上圣诞树！`, 'success');
      await syncServerPhotosFolder(false);
      showToast(`🍎 已导入「${data.folderName}」(${data.importedCount} 张)`);
      setTimeout(() => {
        appleModal.classList.add('hidden');
      }, 900);
    }
  } catch (err) {
    setAppleStatus(`导出过程出错：${err.message}`, 'error');
  } finally {
    appleImporting = false;
    btnImportApple.textContent = origLabel;
    btnImportApple.disabled = !selectedAppleAlbum;
    btnRefreshApple.disabled = false;
  }
}

btnApplePhotos.addEventListener('click', () => {
  galleryPopover.classList.add('hidden');
  appleModal.classList.remove('hidden');
  fetchAppleAlbums();
});
btnCloseApple.addEventListener('click', () => appleModal.classList.add('hidden'));
appleModal.addEventListener('click', (e) => {
  if (e.target === appleModal && !appleImporting) appleModal.classList.add('hidden');
});
btnRefreshApple.addEventListener('click', fetchAppleAlbums);
btnImportApple.addEventListener('click', runAppleImport);

// Toggle HUD Visibility
btnToggleHud.addEventListener('click', () => {
  document.body.classList.toggle('hud-hidden');
});

// Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') {
    document.body.classList.toggle('hud-hidden');
  } else if (e.key === '1') {
    scene.setMode('tree');
  } else if (e.key === '2') {
    scene.setMode('scatter');
  } else if (e.key === '3') {
    scene.setMode('focus');
  } else if (e.key === '4') {
    scene.setMode('heart');
  } else if (e.key === 't' || e.key === 'T') {
    scene.cycleTheme();
  } else if (e.key === 'a' || e.key === 'A') {
    handleToggleAurora();
  } else if (e.key === 'f' || e.key === 'F') {
    toggleFullscreen();
  } else if (e.key === 'q' || e.key === 'Q') {
    scene.toggleQualityMode();
  } else if (e.key === 'ArrowLeft') {
    scene.stepPhoto(-1);
  } else if (e.key === 'ArrowRight') {
    scene.stepPhoto(1);
  } else if (e.key === 'Escape') {
    galleryPopover.classList.add('hidden');
    helpModal.classList.add('hidden');
    if (!appleImporting) appleModal.classList.add('hidden');
    if (scene.mode === 'focus') scene.setMode('scatter');
  }
});
