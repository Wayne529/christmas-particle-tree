import * as THREE from 'three';

/**
 * Mobile-native Multi-Touch + Gyroscope + Shake Controller.
 * - 1-finger drag: inertial 360° orbit (or swipe left/right to flip & pull down to dismiss in Focus mode)
 * - 2-finger pinch/spread: smooth zoom; deliberate wide spread explodes Tree -> Gallery, strong pinch gathers Gallery -> Tree
 * - Tap photo: Focus zoom; Tap empty in Focus: return to Gallery
 * - Double tap: toggle 🫶 3D Glowing Heart easter egg
 * - DeviceOrientation: 3D snow-globe parallax
 * - DeviceMotion shake: blizzard burst + random memory photo blind-box!
 */
export class MobileTouchController {
  constructor(domElement, scene, callbacks = {}) {
    this.dom = domElement;
    this.scene = scene;
    this.onToast = callbacks.onToast || (() => {});

    // Touch state
    this.activeTouches = new Map();
    this.dragStart = { x: 0, y: 0, t: 0 };
    this.lastSingle = { x: 0, y: 0 };
    this.moved = false;
    this.lastTapTime = 0;

    // Pinch state
    this.pinchStartDist = 0;
    this.pinchPrevDist = 0;
    this.pinchTriggeredMode = false;

    // Desktop mouse fallback for previewing on laptop
    this.mouseDown = false;
    this.mouseMoved = false;
    this.lastMouse = { x: 0, y: 0 };

    // Sensor state
    this.sensorsBound = false;
    this.lastShakeAt = 0;

    this.bindTouchEvents();
    this.bindMouseFallback();
  }

  /**
   * Call inside the user's tap on "轻触点亮圣诞树" so iOS 13+ Safari grants Gyroscope & Shake permission!
   */
  async enableMotionSensors() {
    if (this.sensorsBound) return;
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        await DeviceOrientationEvent.requestPermission();
      }
      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        await DeviceMotionEvent.requestPermission();
      }
    } catch {
      // User declined or desktop browser without sensors — touch still works 100%
    }

    window.addEventListener('deviceorientation', (e) => {
      if (e.gamma === null || e.beta === null) return;
      // Gamma: left-right tilt (-45..45), Beta: front-back tilt (resting around 45° handheld)
      const nx = THREE.MathUtils.clamp(e.gamma / 32, -1, 1);
      const ny = THREE.MathUtils.clamp((e.beta - 48) / 32, -1, 1);
      this.scene.setGyroParallax(nx, -ny);
    });

    window.addEventListener('devicemotion', (e) => {
      const acc = e.accelerationIncludingGravity;
      if (!acc) return;
      const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
      const now = performance.now();
      // Normal gravity is ~9.8 m/s²; brisk shake exceeds ~21 m/s²
      if (mag > 21.5 && now - this.lastShakeAt > 1800) {
        this.lastShakeAt = now;
        this.scene.pickRandomPhoto();
        this.onToast('❄️ 摇出了一份冬日随机回忆！');
      }
    });

    this.sensorsBound = true;
  }

  getPinchDistance() {
    const pts = Array.from(this.activeTouches.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  bindTouchEvents() {
    this.dom.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.scene.isTouching = true;

      for (const t of e.changedTouches) {
        this.activeTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
      }

      if (this.activeTouches.size === 1) {
        const t = e.touches[0];
        this.dragStart = { x: t.clientX, y: t.clientY, t: performance.now() };
        this.lastSingle = { x: t.clientX, y: t.clientY };
        this.moved = false;
      } else if (this.activeTouches.size >= 2) {
        this.moved = true;
        this.pinchStartDist = this.getPinchDistance();
        this.pinchPrevDist = this.pinchStartDist;
        this.pinchTriggeredMode = false;
        this.scene.setFocusDragOffset(0);
      }
    }, { passive: false });

    this.dom.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (this.activeTouches.has(t.identifier)) {
          this.activeTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
      }

      if (this.activeTouches.size === 1) {
        const t = e.touches[0];
        const dx = t.clientX - this.lastSingle.x;
        const dy = t.clientY - this.lastSingle.y;
        const totalDx = t.clientX - this.dragStart.x;
        const totalDy = t.clientY - this.dragStart.y;

        if (Math.hypot(totalDx, totalDy) > 7) {
          this.moved = true;
        }

        if (this.scene.mode === 'focus') {
          // Pull down vertically to preview dismissing the focused photo back to gallery!
          if (totalDy > 14 && Math.abs(totalDy) > Math.abs(totalDx) * 1.1) {
            this.scene.setFocusDragOffset(totalDy);
          }
        } else {
          this.scene.targetRotY += dx * 0.0085;
          this.scene.targetRotX = THREE.MathUtils.clamp(this.scene.targetRotX + dy * 0.0045, -0.45, 0.5);
          this.scene.spinVelocity = THREE.MathUtils.clamp(dx * 0.09, -3.5, 3.5);
        }

        this.lastSingle = { x: t.clientX, y: t.clientY };
      } else if (this.activeTouches.size >= 2) {
        const curDist = this.getPinchDistance();
        const delta = curDist - this.pinchPrevDist;
        this.pinchPrevDist = curDist;

        // Smooth camera zoom
        this.scene.targetCameraZ = THREE.MathUtils.clamp(this.scene.targetCameraZ - delta * 0.045, 11.5, 30.0);

        // Deliberate wide 2-finger spread/pinch switches Tree <-> Scatter Gallery!
        if (!this.pinchTriggeredMode && this.pinchStartDist > 20) {
          const ratio = curDist / this.pinchStartDist;
          if (ratio > 1.55 && this.scene.mode === 'tree') {
            this.pinchTriggeredMode = true;
            this.scene.setMode('scatter');
            this.onToast('✨ 双指撑开 · 展开星海长廊');
          } else if (ratio < 0.62 && (this.scene.mode === 'scatter' || this.scene.mode === 'focus')) {
            this.pinchTriggeredMode = true;
            this.scene.setMode('tree');
            this.onToast('🎄 双指合拢 · 聚回圣诞树');
          }
        }
      }
    }, { passive: false });

    const onTouchEnd = (e) => {
      for (const t of e.changedTouches) {
        this.activeTouches.delete(t.identifier);
      }

      if (this.activeTouches.size === 0) {
        this.scene.isTouching = false;
        const endTouch = e.changedTouches[0];

        if (endTouch && this.moved && this.scene.mode === 'focus') {
          const totalDx = endTouch.clientX - this.dragStart.x;
          const totalDy = endTouch.clientY - this.dragStart.y;

          if (totalDy > 72 && Math.abs(totalDy) > Math.abs(totalDx)) {
            // Pull-down dismiss -> smoothly return photo back to gallery!
            this.scene.setFocusDragOffset(0);
            this.scene.setMode('scatter');
          } else if (Math.abs(totalDx) > 48 && Math.abs(totalDx) > Math.abs(totalDy)) {
            // Horizontal swipe -> flip next / prev photo!
            this.scene.setFocusDragOffset(0);
            this.scene.stepPhoto(totalDx < 0 ? 1 : -1);
          } else {
            this.scene.setFocusDragOffset(0);
          }
        } else if (endTouch && !this.moved) {
          this.handleTap(endTouch.clientX, endTouch.clientY);
        }
      }
    };

    this.dom.addEventListener('touchend', onTouchEnd, { passive: false });
    this.dom.addEventListener('touchcancel', onTouchEnd, { passive: false });
  }

  handleTap(clientX, clientY) {
    const now = performance.now();
    const isDoubleTap = now - this.lastTapTime < 280;
    this.lastTapTime = now;

    if (isDoubleTap) {
      if (this.scene.mode === 'heart') {
        this.scene.setMode('tree');
        this.onToast('🎄 回到圣诞树');
      } else {
        this.scene.setMode('heart');
        this.onToast('🫶 3D 星光爱心彩蛋');
      }
      return;
    }

    const hitIdx = this.scene.hitTestPhoto(clientX, clientY);
    if (hitIdx >= 0) {
      if (this.scene.mode === 'focus' && this.scene.focusedIndex === hitIdx) {
        this.scene.setMode('scatter');
      } else {
        this.scene.setMode('focus', hitIdx);
      }
    } else if (this.scene.mode === 'focus') {
      this.scene.setMode('scatter');
    }
  }

  // Mouse fallback so desktop previews feel equally smooth
  bindMouseFallback() {
    this.dom.addEventListener('mousedown', (e) => {
      this.mouseDown = true;
      this.mouseMoved = false;
      this.scene.isTouching = true;
      this.dragStart = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.lastMouse = { x: e.clientX, y: e.clientY };
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.mouseDown) return;
      const dx = e.clientX - this.lastMouse.x;
      const dy = e.clientY - this.lastMouse.y;
      if (Math.hypot(e.clientX - this.dragStart.x, e.clientY - this.dragStart.y) > 4) {
        this.mouseMoved = true;
      }
      if (this.scene.mode === 'focus') {
        const totalDy = e.clientY - this.dragStart.y;
        if (totalDy > 14) this.scene.setFocusDragOffset(totalDy);
      } else {
        this.scene.targetRotY += dx * 0.007;
        this.scene.targetRotX = THREE.MathUtils.clamp(this.scene.targetRotX + dy * 0.004, -0.45, 0.5);
      }
      this.lastMouse = { x: e.clientX, y: e.clientY };
    });

    window.addEventListener('mouseup', (e) => {
      if (!this.mouseDown) return;
      this.mouseDown = false;
      this.scene.isTouching = false;

      if (this.mouseMoved && this.scene.mode === 'focus') {
        const totalDx = e.clientX - this.dragStart.x;
        const totalDy = e.clientY - this.dragStart.y;
        this.scene.setFocusDragOffset(0);
        if (totalDy > 72) this.scene.setMode('scatter');
        else if (Math.abs(totalDx) > 48) this.scene.stepPhoto(totalDx < 0 ? 1 : -1);
      } else if (!this.mouseMoved) {
        this.handleTap(e.clientX, e.clientY);
      }
    });

    this.dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.scene.targetCameraZ = THREE.MathUtils.clamp(this.scene.targetCameraZ + e.deltaY * 0.012, 11.5, 30.0);
    }, { passive: false });
  }
}
