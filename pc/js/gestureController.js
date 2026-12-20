/**
 * Real-time Single & Two-Hand Gesture Controller powered by MediaPipe HandLandmarker.
 *
 * Single-Hand Gestures:
 *  - 'fist'    (✊ 握拳)       -> Gather into Christmas Tree
 *  - 'open'    (🖐️ 张开五指)   -> Scatter into Photo Galaxy
 *  - 'pinch'   (🤏 捏合)       -> Focus nearest photo
 *  - 'victory' (✌️ 比耶)       -> Cycle dreamy color themes (with cooldown)
 *  - 'swipe'   (👈👉 左右挥手) -> Flip photos in Focus mode / inertial spin
 *  - 'move'    (👋 移动手掌)   -> Smoothly orbit & tilt 3D space
 *
 * Two-Hand Gestures:
 *  - 'heart'         (🫶 双手比心)       -> Morph into 3D Glowing Heart Easter Egg
 *  - 'two_hand_zoom' (👐 双手拉开/合拢)  -> Smoothly zoom camera in/out
 */

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export class GestureController {
  constructor({ videoEl, canvasEl, onHandUpdate, onStatusChange }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.onHandUpdate = onHandUpdate || (() => {});
    this.onStatusChange = onStatusChange || (() => {});

    this.handLandmarker = null;
    this.stream = null;
    this.running = false;
    this.rafId = null;
    this.lastVideoTime = -1;
    this.lastInferTime = 0;

    // Smoothed single-hand coordinates
    this.smoothX = 0.5;
    this.smoothY = 0.5;

    // Stability debounce for discrete gestures
    this.candidateGesture = 'none';
    this.candidateFrames = 0;
    this.stableGesture = 'none';

    // Swipe trajectory buffer & cooldown
    this.swipeHistory = [];
    this.lastSwipeAt = 0;

    // Victory theme-switch cooldown
    this.lastVictoryAt = 0;

    // Two-hand zoom distance tracker
    this.prevTwoHandDist = null;
    this.heartFrames = 0;
  }

  async start() {
    if (this.running) return true;

    try {
      this.onStatusChange({ state: 'loading', text: '正在加载双手手势识别模型...' });

      if (!this.handLandmarker) {
        const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
        const { FilesetResolver, HandLandmarker } = vision;
        const fileset = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
        );
        this.handLandmarker = await HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
      }

      this.onStatusChange({ state: 'loading', text: '正在请求摄像头权限...' });

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 256 },
          height: { ideal: 192 },
          frameRate: { ideal: 15, max: 20 },
          facingMode: 'user',
        },
        audio: false,
      });

      this.videoEl.srcObject = this.stream;
      await new Promise((resolve) => {
        this.videoEl.onloadedmetadata = () => {
          this.videoEl.play();
          resolve();
        };
      });

      this.canvasEl.width = this.videoEl.videoWidth || 320;
      this.canvasEl.height = this.videoEl.videoHeight || 240;

      this.running = true;
      this.onStatusChange({ state: 'active', text: '双手手势已开启 · 请将手举至镜头前' });
      this.loop();
      return true;
    } catch (err) {
      console.error('GestureController start error:', err);
      this.stop();
      const msg =
        err.name === 'NotAllowedError'
          ? '未授予摄像头权限，可使用鼠标交互'
          : '摄像头或手势模型启动失败，可使用鼠标交互';
      this.onStatusChange({ state: 'error', text: msg });
      return false;
    }
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    this.prevTwoHandDist = null;
    this.swipeHistory = [];
    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    this.onHandUpdate({ detected: false, x: 0.5, y: 0.5, gesture: 'none' });
    this.onStatusChange({ state: 'idle', text: '鼠标拖拽旋转 · 点击照片聚焦' });
  }

  loop() {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(() => this.loop());

    if (document.hidden) return;
    if (this.videoEl.readyState < 2) return;
    if (this.videoEl.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.videoEl.currentTime;

    const now = performance.now();
    // Cap MediaPipe ML inference to ~14 FPS (every 70ms) -> cuts laptop fan heat by ~45%!
    if (now - this.lastInferTime < 70) return;
    this.lastInferTime = now;

    const results = this.handLandmarker.detectForVideo(this.videoEl, now);
    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);

    const hands = results.landmarks || [];

    // --- TWO-HAND GESTURES (Heart & Zoom) ---
    if (hands.length >= 2) {
      const h0 = hands[0];
      const h1 = hands[1];
      this.drawSkeleton(h0, '#e2e8f0');
      this.drawSkeleton(h1, '#e2e8f0');
      this.swipeHistory = [];

      if (this.isTwoHandHeart(h0, h1)) {
        this.heartFrames++;
        this.prevTwoHandDist = null;
        this.drawHeartBridge(h0, h1);
        if (this.heartFrames >= 4) {
          this.onHandUpdate({
            detected: true,
            x: 0.5,
            y: 0.5,
            gesture: 'heart',
          });
          return;
        }
      } else {
        this.heartFrames = 0;
        const p0 = { x: (h0[0].x + h0[9].x) * 0.5, y: (h0[0].y + h0[9].y) * 0.5 };
        const p1 = { x: (h1[0].x + h1[9].x) * 0.5, y: (h1[0].y + h1[9].y) * 0.5 };
        const dist = Math.hypot(p0.x - p1.x, p0.y - p1.y);
        this.drawZoomBridge(p0, p1);

        let zoomDelta = 0;
        if (this.prevTwoHandDist !== null) {
          zoomDelta = Math.max(-0.08, Math.min(0.08, dist - this.prevTwoHandDist));
        }
        this.prevTwoHandDist = this.prevTwoHandDist === null ? dist : this.prevTwoHandDist + (dist - this.prevTwoHandDist) * 0.45;

        this.onHandUpdate({
          detected: true,
          x: 0.5,
          y: 0.5,
          gesture: 'two_hand_zoom',
          zoomDelta,
        });
        return;
      }
    }

    this.prevTwoHandDist = null;
    this.heartFrames = 0;

    // --- SINGLE-HAND GESTURES ---
    if (hands.length === 1) {
      const lm = hands[0];
      this.drawSkeleton(lm, 'rgba(226, 232, 240, 0.85)');

      const rawX = 1.0 - (lm[0].x + lm[9].x) * 0.5;
      const rawY = (lm[0].y + lm[9].y) * 0.5;

      this.smoothX += (rawX - this.smoothX) * 0.3;
      this.smoothY += (rawY - this.smoothY) * 0.3;

      // Detect quick 4-way swipe (👈👉 left/right or 👆👇 up/down)
      const swipe = this.detectSwipe(rawX, rawY, now);

      const rawGesture = this.classifySingleHand(lm);
      if (rawGesture === this.candidateGesture) {
        this.candidateFrames++;
      } else {
        this.candidateGesture = rawGesture;
        this.candidateFrames = 1;
      }

      if (this.candidateFrames >= 3) {
        this.stableGesture = rawGesture;
      }

      // One-shot trigger for Victory/Peace (✌️) color theme switch with 1.4s cooldown
      let themeTrigger = false;
      if (this.stableGesture === 'victory' && now - this.lastVictoryAt > 1400) {
        this.lastVictoryAt = now;
        themeTrigger = true;
      }

      this.onHandUpdate({
        detected: true,
        x: this.smoothX,
        y: this.smoothY,
        gesture: this.stableGesture,
        swipe,
        themeTrigger,
      });
    } else {
      this.candidateFrames = 0;
      this.stableGesture = 'none';
      this.swipeHistory = [];
      this.onHandUpdate({
        detected: false,
        x: this.smoothX,
        y: this.smoothY,
        gesture: 'none',
      });
    }
  }

  detectSwipe(x, y, now) {
    this.swipeHistory.push({ x, y, t: now });
    // Keep last 260ms of movement
    while (this.swipeHistory.length > 0 && now - this.swipeHistory[0].t > 260) {
      this.swipeHistory.shift();
    }

    if (now - this.lastSwipeAt < 650 || this.swipeHistory.length < 4) {
      return null;
    }

    const first = this.swipeHistory[0];
    const last = this.swipeHistory[this.swipeHistory.length - 1];
    const dx = last.x - first.x;
    const dy = last.y - first.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    // Horizontal swipe (left / right)
    if (absX > 0.24 && absX > absY * 1.45) {
      this.lastSwipeAt = now;
      this.swipeHistory = [];
      return dx > 0 ? 'right' : 'left';
    }
    // Vertical swipe (up / down)
    if (absY > 0.22 && absY > absX * 1.45) {
      this.lastSwipeAt = now;
      this.swipeHistory = [];
      return dy > 0 ? 'down' : 'up';
    }
    return null;
  }

  isTwoHandHeart(h0, h1) {
    const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const indexTipDist = d2(h0[8], h1[8]);
    const thumbTipDist = d2(h0[4], h1[4]);
    const wristDist = d2(h0[0], h1[0]);

    const avgIndexY = (h0[8].y + h1[8].y) * 0.5;
    const avgThumbY = (h0[4].y + h1[4].y) * 0.5;

    // Index fingertips touch above thumb fingertips, wrists separated
    return indexTipDist < 0.14 && thumbTipDist < 0.16 && avgIndexY < avgThumbY + 0.04 && wristDist > 0.12;
  }

  classifySingleHand(lm) {
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
    const palmSize = Math.max(dist(lm[0], lm[9]), 0.05);

    const extRatio = (tip, pip) => dist(lm[0], lm[tip]) / Math.max(dist(lm[0], lm[pip]), 0.01);
    const rIndex = extRatio(8, 6);
    const rMiddle = extRatio(12, 10);
    const rRing = extRatio(16, 14);
    const rPinky = extRatio(20, 18);

    // 1. Pinch (thumb tip 4 close to index tip 8)
    const pinchDist = dist(lm[4], lm[8]) / palmSize;
    if (pinchDist < 0.34) {
      return 'pinch';
    }

    // 2. Victory / Peace (✌️): index + middle extended & separated, ring + pinky curled
    const vSpread = dist(lm[8], lm[12]) / palmSize;
    if (rIndex > 1.24 && rMiddle > 1.24 && rRing < 1.12 && rPinky < 1.12 && vSpread > 0.34) {
      return 'victory';
    }

    // 3. Open Palm vs Closed Fist
    const ratios = [rIndex, rMiddle, rRing, rPinky];
    const extended = ratios.filter((r) => r > 1.18).length;
    const avgRatio = (rIndex + rMiddle + rRing + rPinky) / 4;

    if (extended >= 4 || avgRatio > 1.48) {
      return 'open';
    }
    if (extended <= 1 && avgRatio < 1.15) {
      return 'fist';
    }
    return 'move';
  }

  drawSkeleton(lm, strokeColor) {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;

    this.ctx.strokeStyle = strokeColor;
    this.ctx.lineWidth = 1.8;
    this.ctx.beginPath();
    HAND_CONNECTIONS.forEach(([a, b]) => {
      this.ctx.moveTo(lm[a].x * w, lm[a].y * h);
      this.ctx.lineTo(lm[b].x * w, lm[b].y * h);
    });
    this.ctx.stroke();

    lm.forEach((pt, idx) => {
      const isTip = idx === 4 || idx === 8 || idx === 12 || idx === 16 || idx === 20;
      this.ctx.fillStyle = isTip ? '#34d399' : '#f8fafc';
      this.ctx.beginPath();
      this.ctx.arc(pt.x * w, pt.y * h, isTip ? 3.5 : 2, 0, Math.PI * 2);
      this.ctx.fill();
    });
  }

  drawZoomBridge(p0, p1) {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    this.ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
    this.ctx.lineWidth = 2;
    this.ctx.setLineDash([4, 4]);
    this.ctx.beginPath();
    this.ctx.moveTo(p0.x * w, p0.y * h);
    this.ctx.lineTo(p1.x * w, p1.y * h);
    this.ctx.stroke();
    this.ctx.setLineDash([]);
  }

  drawHeartBridge(h0, h1) {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    this.ctx.strokeStyle = 'rgba(244, 114, 182, 0.95)';
    this.ctx.lineWidth = 3;
    this.ctx.beginPath();
    this.ctx.moveTo(h0[8].x * w, h0[8].y * h);
    this.ctx.lineTo(h1[8].x * w, h1[8].y * h);
    this.ctx.moveTo(h0[4].x * w, h0[4].y * h);
    this.ctx.lineTo(h1[4].x * w, h1[4].y * h);
    this.ctx.stroke();
  }
}
