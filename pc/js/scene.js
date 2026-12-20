import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { generateDefaultPhotos, createCardBackTexture } from './photoGenerator.js';

const TREE_HEIGHT = 12.2;
const TREE_BASE_RADIUS = 5.0;
const TREE_Y_OFFSET = -6.35;
const GROUND_Y = TREE_Y_OFFSET - 0.42;
const MAX_LANDED_SNOW = 2400;     // Maximum landed snow dots cap (stops accumulating once reached)
const MAX_PILE_HEIGHT = 0.72;     // Maximum vertical snow pile thickness cap (world units)

export const COLOR_THEMES = [
  {
    name: '翡翠流金',
    cCore: new THREE.Color('#045c43'),
    cEdge: new THREE.Color('#14b885'),
    cRibbon: new THREE.Color('#f7c948'),
    cAccent: new THREE.Color('#fb7185'),
    cFrost: new THREE.Color('#d8f3ff'),
    starColor: new THREE.Color('#ffe082'),
    starEmissive: new THREE.Color('#f59e0b'),
  },
  {
    name: '极光冰雪',
    cCore: new THREE.Color('#0b3b66'),
    cEdge: new THREE.Color('#38bdf8'),
    cRibbon: new THREE.Color('#e0f2fe'),
    cAccent: new THREE.Color('#a78bfa'),
    cFrost: new THREE.Color('#f0f9ff'),
    starColor: new THREE.Color('#e0f2fe'),
    starEmissive: new THREE.Color('#38bdf8'),
  },
  {
    name: '玫瑰星河',
    cCore: new THREE.Color('#5b1f4c'),
    cEdge: new THREE.Color('#f472b6'),
    cRibbon: new THREE.Color('#fde68a'),
    cAccent: new THREE.Color('#c084fc'),
    cFrost: new THREE.Color('#ffe4f0'),
    starColor: new THREE.Color('#ffd6e8'),
    starEmissive: new THREE.Color('#ec4899'),
  },
  {
    name: '暖冬琥珀',
    cCore: new THREE.Color('#064e3b'),
    cEdge: new THREE.Color('#d97706'),
    cRibbon: new THREE.Color('#fef08a'),
    cAccent: new THREE.Color('#ef4444'),
    cFrost: new THREE.Color('#fffbeb'),
    starColor: new THREE.Color('#fef08a'),
    starEmissive: new THREE.Color('#ea580c'),
  },
];

const TREE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uScatterMorph;
  uniform float uHeartMorph;
  uniform float uSnowAccum;
  uniform float uBloomBoost;
  uniform float uPixelRatio;

  uniform vec3 uColorCore;
  uniform vec3 uColorEdge;
  uniform vec3 uColorRibbon;
  uniform vec3 uColorAccent;
  uniform vec3 uColorFrost;

  attribute vec3 aScatterPos;
  attribute vec3 aHeartPos;
  attribute float aRole;   // 0..1 foliage gradient, 2 ribbon, 3 ornament, 4 frost tip, 5 trunk
  attribute float aSize;
  attribute float aPhase;
  attribute float aSparkle;
  attribute float aHDR;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;
  varying float vHDR;

  void main() {
    float sT = smoothstep(0.0, 1.0, uScatterMorph);
    float hT = smoothstep(0.0, 1.0, uHeartMorph);

    // First blend Tree -> Scatter with spiral swirl
    float swirlAngle = sin(sT * 3.14159265) * 1.65 * (0.45 + fract(aPhase * 1.73));
    vec3 basePos = mix(position, aScatterPos, sT);
    float cs = cos(swirlAngle);
    float sn = sin(swirlAngle);
    basePos.xz = mat2(cs, -sn, sn, cs) * basePos.xz;

    // Blend into pulsing 3D Heart when heart mode is active
    float heartBeat = 1.0 + 0.045 * sin(uTime * 3.2) * hT;
    vec3 targetHeart = aHeartPos * heartBeat;
    float heartSwirl = sin(hT * 3.14159265) * 1.4;
    vec3 finalPos = mix(basePos, targetHeart, hT);
    float hcs = cos(heartSwirl);
    float hsn = sin(heartSwirl);
    finalPos.xz = mat2(hcs, -hsn, hsn, hcs) * finalPos.xz;

    // Gentle living breeze / floating motion (very subtle in tree mode to keep silhouette crisp!)
    float floatAmp = mix(0.022, 0.24, max(sT, hT * 0.25));
    finalPos.x += sin(uTime * 0.9 + aPhase * 6.2831) * floatAmp;
    finalPos.y += cos(uTime * 0.78 + aPhase * 9.4247) * floatAmp;
    finalPos.z += sin(uTime * 0.82 + aPhase * 4.7123) * floatAmp;

    // Soft upward light shimmer along the tree
    float heightNorm = clamp((position.y - (${TREE_Y_OFFSET.toFixed(2)})) / ${TREE_HEIGHT.toFixed(2)}, 0.0, 1.0);
    float shimmerWave = pow(max(0.0, sin(heightNorm * 8.0 - uTime * 1.9 + aPhase * 2.0)), 6.0);

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.74 + 0.26 * sin(uTime * (1.8 + aSparkle * 3.2) + aPhase * 24.0);
    float distScale = 258.0 / max(1.8, -mvPosition.z);
    float waveBoost = 1.0 + shimmerWave * 0.26 * (1.0 - sT * 0.6);

    gl_PointSize = aSize * twinkle * waveBoost * uPixelRatio * distScale * mix(1.0, 1.15, sT);

    // Resolve dynamic themed color by role
    vec3 col;
    if (aRole < 1.01) {
      col = mix(uColorCore, uColorEdge, clamp(aRole, 0.0, 1.0));
      // Subtle progressive snow dusting on outer branch tips (capped gracefully)
      float tipMask = smoothstep(0.84, 1.0, aRole) * uSnowAccum * 0.42 * (1.0 - max(sT, hT));
      col = mix(col, uColorFrost, tipMask);
    } else if (aRole < 2.5) {
      col = uColorRibbon;
    } else if (aRole < 3.5) {
      col = uColorAccent;
    } else if (aRole < 4.5) {
      col = uColorFrost;
    } else {
      col = vec3(0.38, 0.24, 0.14); // warm subtle trunk
    }

    // In Heart mode, tint smoothly toward romantic rose-gold & champagne
    vec3 heartPalette = mix(vec3(0.98, 0.36, 0.58), vec3(1.0, 0.82, 0.56), fract(aPhase * 3.7));
    col = mix(col, heartPalette, hT * 0.88);

    vColor = col;
    vAlpha = mix(0.68, 0.92, aSparkle) * (0.8 + 0.2 * twinkle);
    vSparkle = aSparkle;
    vHDR = aHDR * uBloomBoost * (0.9 + 0.28 * twinkle + shimmerWave * 0.35 + hT * 0.2);
  }
`;

const TREE_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;
  varying float vHDR;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d2 = dot(uv, uv);
    if (d2 > 0.25) discard;

    // Fast polynomial falloff (no costly exp() per pixel)
    float inv = max(0.0, 1.0 - d2 * 4.0);
    float body = inv * inv * 0.68;
    float core = body * inv * inv * 1.45;

    // Fast 4-point diamond star glint on ribbons & ornaments
    float glint = 0.0;
    if (vSparkle > 0.05) {
      float ax = abs(uv.x);
      float ay = abs(uv.y);
      float sx = max(0.0, 1.0 - ay * 16.0) * max(0.0, 1.0 - ax * 2.4);
      float sy = max(0.0, 1.0 - ax * 16.0) * max(0.0, 1.0 - ay * 2.4);
      glint = (sx * sx + sy * sy) * 0.72 * vSparkle;
    }

    float alpha = clamp((core + body + glint) * vAlpha, 0.0, 1.0);
    vec3 tinted = mix(vColor, vec3(1.0, 0.97, 0.90), clamp(core * 0.24 + glint * 0.42, 0.0, 0.55));
    gl_FragColor = vec4(tinted * vHDR, alpha);
  }
`;

const FLOOR_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uMorph;
  uniform float uPixelRatio;
  uniform vec3 uFloorColor;

  attribute float aSize;
  attribute float aPhase;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 pos = position;
    float dist = length(pos.xz);
    float ripple = sin(dist * 1.8 - uTime * 1.5 + aPhase * 2.0);
    pos.y += ripple * 0.04;

    float t = smoothstep(0.0, 1.0, uMorph);
    pos.xz *= (1.0 + t * 0.65);
    pos.y -= t * 2.2;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float fadeEdge = smoothstep(6.8, 1.4, dist);
    float twinkle = 0.65 + 0.35 * sin(uTime * 2.0 + aPhase * 15.0);
    gl_PointSize = aSize * twinkle * uPixelRatio * (150.0 / max(2.0, -mvPosition.z));

    vColor = uFloorColor * (0.65 + 0.25 * max(0.0, ripple));
    vAlpha = fadeEdge * (0.28 + 0.16 * twinkle) * (1.0 - t * 0.85);
  }
`;

const FLOOR_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d2 = dot(uv, uv);
    if (d2 > 0.25) discard;
    float inv = 1.0 - d2 * 4.0;
    gl_FragColor = vec4(vColor, inv * inv * inv * vAlpha);
  }
`;

const BOKEH_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;

  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 pos = position;
    pos.x += sin(uTime * 0.18 + aPhase * 6.2831) * 1.0;
    pos.y += cos(uTime * 0.15 + aPhase * 4.5) * 0.8;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float breathe = 0.65 + 0.35 * sin(uTime * 0.7 + aPhase * 10.0);
    gl_PointSize = aSize * breathe * uPixelRatio * (260.0 / max(6.0, -mvPosition.z));
    vColor = aColor;
    vAlpha = 0.055 * breathe; // Ultra-subtle background atmosphere, never steals focus
  }
`;

const BOKEH_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float disc = smoothstep(0.5, 0.15, d);
    gl_FragColor = vec4(vColor, disc * vAlpha);
  }
`;

const AURORA_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const AURORA_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uOffset;
  uniform vec3 uColorLow;
  uniform vec3 uColorMid;
  uniform vec3 uColorHigh;

  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005) discard;

    // Flowing horizontal curtain folds (classic undulating Northern Lights)
    float x = vUv.x * 6.28318;
    float t = uTime * 0.24 + uOffset;

    float wave1 = sin(x * 1.6 + t * 1.1) * 0.14;
    float wave2 = sin(x * 3.1 - t * 0.85 + 1.4) * 0.08;
    float wave3 = cos(x * 5.2 + t * 1.45) * 0.04;
    float ribbonBase = 0.28 + wave1 + wave2 + wave3;

    // Vertical distance from curtain lower edge (brightest at bottom, tapering gracefully upward)
    float yRel = vUv.y - ribbonBase;
    float verticalMask = smoothstep(-0.08, 0.12, yRel) * smoothstep(0.66, 0.08, yRel);

    // Shimmering vertical auroral rays / striations
    float ray1 = 0.55 + 0.45 * sin(vUv.x * 28.0 + sin(vUv.x * 7.0 + t) * 2.4 + t * 1.8);
    float ray2 = 0.60 + 0.40 * cos(vUv.x * 46.0 - t * 1.3 + vUv.y * 3.5);
    float rays = pow(ray1 * ray2, 1.35);

    // Soft side & top/bottom sky fade (zero visible edges)
    float edgeX = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
    float edgeY = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.78, vUv.y);

    float intensity = verticalMask * (0.45 + 0.95 * rays) * edgeX * edgeY;

    // Authentic Aurora vertical gradient: luminous emerald/cyan bottom -> violet/rose upper tips
    float hGrad = clamp(yRel / 0.55, 0.0, 1.0);
    vec3 col = mix(uColorLow, uColorMid, smoothstep(0.0, 0.48, hGrad));
    col = mix(col, uColorHigh, smoothstep(0.45, 1.0, hGrad));

    // Gentle living brightness pulse
    float pulse = 0.84 + 0.16 * sin(uTime * 0.7 + vUv.x * 4.5 + uOffset);
    float alpha = clamp(intensity * pulse * 0.52 * uOpacity, 0.0, 0.68);

    gl_FragColor = vec4(col * 0.92, alpha);
  }
`;

const LANDED_SNOW_VERTEX_SHADER = /* glsl */ `
  uniform float uMorph;
  uniform float uPixelRatio;

  attribute float aSize;
  attribute float aPhase;

  varying float vDist;
  varying float vPhase;
  varying float vAlpha;

  void main() {
    vec3 pos = position;
    float d = length(pos.xz);

    // Gently fade & lower away when opening into Scatter gallery or Heart mode
    float t = smoothstep(0.0, 1.0, uMorph);
    pos.y -= t * 2.2;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    gl_PointSize = aSize * uPixelRatio * (215.0 / max(2.2, -mvPosition.z));
    vDist = d;
    vPhase = aPhase;
    vAlpha = smoothstep(16.5, 5.0, d) * (1.0 - t * 0.94);
  }
`;

const LANDED_SNOW_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uWarmGlow;

  varying float vDist;
  varying float vPhase;
  varying float vAlpha;

  void main() {
    if (vAlpha < 0.01) discard;
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d2 = dot(uv, uv);
    if (d2 > 0.25) discard;

    float inv = 1.0 - d2 * 4.0;
    float softDot = inv * inv;

    // Pure soft winter snow dot with gentle warm tree-light tint near center + subtle crystal glint
    vec3 snowBase = mix(vec3(0.78, 0.88, 0.99), vec3(0.96, 0.98, 1.0), inv);
    float treeWarm = max(0.0, 1.0 - vDist * 0.14);
    vec3 col = mix(snowBase, snowBase + uWarmGlow * 0.26, treeWarm * treeWarm);

    float glint = pow(max(0.0, sin(uTime * 2.4 + vPhase * 31.4)), 8.0) * 0.32;
    col += vec3(1.0) * glint;

    gl_FragColor = vec4(col, softDot * 0.86 * vAlpha);
  }
`;

const SNOW_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;

  attribute float aSize;
  attribute float aSpeed;
  attribute float aPhase;
  attribute float aCrystal;

  varying float vAlpha;
  varying float vAngle;
  varying float vCrystal;

  void main() {
    vec3 pos = position;
    float topY = 14.5;
    float bottomY = ${GROUND_Y.toFixed(2)};
    float fallRange = topY - bottomY;
    pos.y = mod(pos.y - uTime * aSpeed - bottomY, fallRange) + bottomY;
    pos.x += sin(uTime * 0.38 + aPhase) * 0.9;
    pos.z += cos(uTime * 0.32 + aPhase * 1.3) * 0.85;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    gl_PointSize = aSize * uPixelRatio * (220.0 / max(2.5, -mvPosition.z));
    // Stay crisp all the way down to ground touch-down so flakes visibly land as snow dots!
    float edgeFade = smoothstep(bottomY - 0.1, bottomY + 0.35, pos.y) * smoothstep(topY, topY - 3.2, pos.y);
    vAlpha = edgeFade * 0.68;
    vAngle = uTime * (0.4 + aSpeed * 0.2) + aPhase * 6.2831;
    vCrystal = aCrystal;
  }
`;

const SNOW_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;
  varying float vAngle;
  varying float vCrystal;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d2 = dot(uv, uv);
    if (d2 > 0.25) discard;

    float inv = 1.0 - d2 * 4.0;
    float fluff = inv * inv;
    float shape = fluff;

    if (vCrystal > 0.5) {
      float cs = cos(vAngle);
      float sn = sin(vAngle);
      vec2 ruv = mat2(cs, -sn, sn, cs) * uv;
      float ang = atan(ruv.y, ruv.x);
      float c3 = abs(cos(ang * 3.0));
      float c3_4 = c3 * c3 * c3 * c3;
      float arms = c3_4 * c3_4 * inv;
      float center = fluff * fluff;
      shape = clamp(center + arms * 0.9 + fluff * 0.2, 0.0, 1.0);
    }

    gl_FragColor = vec4(0.84, 0.92, 1.0, shape * vAlpha);
  }
`;

export class ChristmasScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onModeChange = callbacks.onModeChange || (() => {});
    this.onFocusChange = callbacks.onFocusChange || (() => {});
    this.onThemeChange = callbacks.onThemeChange || (() => {});
    this.onTargetChange = callbacks.onTargetChange || (() => {});
    this.onQualityChange = callbacks.onQualityChange || (() => {});

    this.mode = 'tree'; // 'tree' | 'scatter' | 'focus' | 'heart'
    this.scatterMorph = 0;
    this.targetScatterMorph = 0;
    this.heartMorph = 0;
    this.targetHeartMorph = 0;
    this.snowAccum = 0.0; // Normalized 0..1 progress of landed snow particles up to MAX_LANDED_SNOW
    this.landedSnowCount = 0;
    this.auroraEnabled = true;
    this.auroraOpacity = 1.0;

    // Color theme state with smooth GPU crossfade
    this.themeIndex = 0;
    this.curColors = {
      cCore: COLOR_THEMES[0].cCore.clone(),
      cEdge: COLOR_THEMES[0].cEdge.clone(),
      cRibbon: COLOR_THEMES[0].cRibbon.clone(),
      cAccent: COLOR_THEMES[0].cAccent.clone(),
      cFrost: COLOR_THEMES[0].cFrost.clone(),
    };

    this.focusedIndex = 0;
    this.targetedIndex = 0;
    this._targetCheckAccum = 0;
    this._focusEnteredAt = 0;
    this._openHoldInFocus = 0;
    this.photoItems = [];
    this.usingDefaultPhotos = true;
    this.cardBackTexture = createCardBackTexture();

    // Interactive rotation & zoom state
    this.rotY = 0;
    this.targetRotY = 0;
    this.rotX = 0.06;
    this.targetRotX = 0.06;
    this.autoRotateSpeed = 0.14;
    this.spinImpulse = 0;

    this.cameraZ = 17.6;
    this.targetCameraZ = 17.6;

    // Mouse / Touch drag state
    this.isDragging = false;
    this.dragMoved = false;
    this.lastPointer = { x: 0, y: 0 };

    // Hand gesture state
    this.handActive = false;

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();
    this.clock = new THREE.Clock();

    // Pre-allocated scratch math objects (zero per-frame GC allocations!)
    this._invWorldQuat = new THREE.Quaternion();
    this._focusWorldPos = new THREE.Vector3();
    this._focusLocalPos = new THREE.Vector3();
    this._focusLocalQuat = new THREE.Quaternion();
    this._hoverPos = new THREE.Vector3();
    this._basePos = new THREE.Vector3();
    this._baseQuat = new THREE.Quaternion();
    this._scaleVec = new THREE.Vector3();

    // Frame pacing, low-heat quality modes ('cinema' default | 'eco'), and background-tab sleep
    this.qualityMode = 'cinema'; // Default to full-effect low-heat Cinema Glow mode
    this.composer = null;
    this.bloomPass = null;
    this._lastRenderTime = 0;
    this._isPageHidden = document.hidden;
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this._lowFpsStrikes = 0;

    this.initRenderer();
    this.initScene();
    this.ensureCinemaComposer();
    this.buildBackgroundStars();
    this.buildAurora();
    this.buildSubtleBokeh();
    this.buildSculptedTreeParticles();
    this.buildSnowAccumulation();
    this.buildStardustFloor();
    this.buildTreeStar();
    this.buildSnowflakes();
    if (!callbacks.deferPhotos) {
      this.buildPhotos(generateDefaultPhotos(), true);
    }
    this.bindEvents();
    this.animate(0);
  }

  getEffectivePixelRatio() {
    // Crisp Retina rendering (1.5x in Eco, 1.65x in Cinema) -> smooth thin photo edges without 2x overheat
    const cap = this.qualityMode === 'cinema' ? 1.65 : 1.5;
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  /**
   * Lazy-initializes a super-lightweight quarter-resolution (0.35x) UnrealBloomPass
   * (~85% cheaper than full-res bloom while keeping velvety cinema glow!).
   */
  ensureCinemaComposer() {
    if (this.composer) return true;
    try {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const pr = this.getEffectivePixelRatio();
      const rt = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(w * pr)),
        Math.max(1, Math.floor(h * pr)),
        { type: THREE.HalfFloatType }
      );
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      // Quarter-res bloom buffer -> dreamy cinema halo with minimal laptop heat!
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * 0.35)), Math.max(1, Math.floor(h * 0.35))),
        0.44,
        0.58,
        0.88
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
      return true;
    } catch (err) {
      console.warn('Cinema bloom unavailable:', err);
      this.composer = null;
      return false;
    }
  }

  setQualityMode(mode, reason = 'manual') {
    const nextMode = mode === 'cinema' ? 'cinema' : 'eco';
    if (nextMode === 'cinema') {
      const ok = this.ensureCinemaComposer();
      if (!ok) {
        this.qualityMode = 'eco';
        this.onQualityChange({ mode: 'eco', reason: 'unsupported' });
        return 'eco';
      }
    }

    this.qualityMode = nextMode;
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this._lowFpsStrikes = 0;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = this.getEffectivePixelRatio();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.renderer.toneMappingExposure = nextMode === 'cinema' ? 1.06 : 1.12;

    if (this.composer && nextMode === 'cinema') {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
      this.bloomPass?.setSize(Math.max(1, Math.floor(w * 0.35)), Math.max(1, Math.floor(h * 0.35)));
    }

    this.treeMaterial.uniforms.uPixelRatio.value = pr;
    this.snowMaterial.uniforms.uPixelRatio.value = pr;
    this.landedSnowMaterial.uniforms.uPixelRatio.value = pr;
    this.floorMaterial.uniforms.uPixelRatio.value = pr;
    this.bokehMaterial.uniforms.uPixelRatio.value = pr;
    this.treeMaterial.uniforms.uBloomBoost.value = nextMode === 'cinema' ? 1.24 : 1.0;

    this.onQualityChange({ mode: this.qualityMode, reason });
    return this.qualityMode;
  }

  toggleQualityMode() {
    return this.setQualityMode(this.qualityMode === 'eco' ? 'cinema' : 'eco', 'manual');
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true, // Essential for buttery-smooth anti-aliased 3D photo frame edges!
      alpha: false,
      powerPreference: 'default',
    });
    this.renderer.setPixelRatio(this.getEffectivePixelRatio());
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setClearColor(0x040814, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.container.appendChild(this.renderer.domElement);
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x040814, 0.014);

    this.camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 130);
    this.camera.position.set(0, 0.65, this.cameraZ);

    // Lightweight lighting (only needed for the small 3D top star)
    const ambient = new THREE.AmbientLight(0xdbeafe, 1.0);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffdfa0, 1.3);
    keyLight.position.set(3, 8, 6);
    this.scene.add(keyLight);

    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.photoGroup = new THREE.Group();
    this.worldGroup.add(this.photoGroup);
  }

  buildBackgroundStars() {
    const count = 900;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const r = 32 + Math.random() * 48;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const c = new THREE.Color().setHSL(0.58 + Math.random() * 0.1, 0.35, 0.72 + Math.random() * 0.22);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.12,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.bgStars = new THREE.Points(geo, mat);
    this.scene.add(this.bgStars);
  }

  /**
   * Two curved panoramic Northern Lights (Aurora Borealis) curtains high in the night sky.
   * Toggleable via `setAuroraEnabled(bool)` with smooth fade transition.
   */
  buildAurora() {
    this.auroraGroup = new THREE.Group();
    this.auroraMaterials = [];

    const createCurtain = (radius, height, yPos, zOffset, offsetPhase, colorLow, colorMid, colorHigh) => {
      // Gently curved wide sky arc behind the Christmas tree
      const arcAngle = Math.PI * 0.58;
      const geo = new THREE.CylinderGeometry(
        radius,
        radius,
        height,
        48,
        1,
        true,
        Math.PI - arcAngle * 0.5,
        arcAngle
      );

      const mat = new THREE.ShaderMaterial({
        vertexShader: AURORA_VERTEX_SHADER,
        fragmentShader: AURORA_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 1.0 },
          uOffset: { value: offsetPhase },
          uColorLow: { value: new THREE.Color(colorLow) },
          uColorMid: { value: new THREE.Color(colorMid) },
          uColorHigh: { value: new THREE.Color(colorHigh) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, yPos, zOffset);
      mesh.rotation.x = 0.14; // Tilted slightly toward viewer so curtains soar overhead
      this.auroraMaterials.push(mat);
      this.auroraGroup.add(mesh);
    };

    // Dual layered Northern Lights curtains for lush depth & flow
    createCurtain(34, 16.0, 11.4, 2.0, 0.0, '#2dd4bf', '#38bdf8', '#a855f7');
    createCurtain(39, 17.2, 12.6, 0.0, 2.7, '#34d399', '#818cf8', '#f472b6');

    this.scene.add(this.auroraGroup);
  }

  toggleAurora() {
    this.auroraEnabled = !this.auroraEnabled;
    return this.auroraEnabled;
  }

  buildSubtleBokeh() {
    const count = 36;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);

    const palette = [
      new THREE.Color('#ffd670'),
      new THREE.Color('#7dd3fc'),
      new THREE.Color('#c4b5fd'),
      new THREE.Color('#6ee7b7'),
    ];

    for (let i = 0; i < count; i++) {
      const r = 18 + Math.random() * 18;
      const theta = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(theta) * r;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 16;
      positions[i * 3 + 2] = Math.sin(theta) * r - 8.0;

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      sizes[i] = 1.4 + Math.random() * 1.8;
      phases[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.bokehMaterial = new THREE.ShaderMaterial({
      vertexShader: BOKEH_VERTEX_SHADER,
      fragmentShader: BOKEH_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.getEffectivePixelRatio() },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.bokehPoints = new THREE.Points(geo, this.bokehMaterial);
    this.scene.add(this.bokehPoints);
  }

  /**
   * Sculpted, full-bodied 7-tier evergreen Christmas tree particle system.
   * Uses NormalBlending-like visual density with crisp outer bough silhouettes,
   * golden fairy garland, jewel ornaments, and precomputed 3D Heart & Galaxy targets.
   */
  buildSculptedTreeParticles() {
    const foliageCount = 7600;
    const garlandCount = 1300;
    const ornamentCount = 420;
    const trunkCount = 260;
    const total = foliageCount + garlandCount + ornamentCount + trunkCount;

    const treePositions = new Float32Array(total * 3);
    const scatterPositions = new Float32Array(total * 3);
    const heartPositions = new Float32Array(total * 3);
    const roles = new Float32Array(total);
    const sizes = new Float32Array(total);
    const phases = new Float32Array(total);
    const sparkles = new Float32Array(total);
    const hdrs = new Float32Array(total);

    const setAuxTargets = (idx) => {
      // 1. Dreamy spherical galaxy target (Scatter mode)
      const sr = 5.5 + Math.random() * 10.5;
      const st = Math.random() * Math.PI * 2;
      const sp = Math.acos(2 * Math.random() - 1);
      scatterPositions[idx * 3] = sr * Math.sin(sp) * Math.cos(st);
      scatterPositions[idx * 3 + 1] = sr * Math.cos(sp) * 0.68;
      scatterPositions[idx * 3 + 2] = sr * Math.sin(sp) * Math.sin(st);

      // 2. Volumetric 3D glowing heart target (Heart mode)
      const ht = Math.random() * Math.PI * 2;
      const hx0 = 16 * Math.pow(Math.sin(ht), 3);
      const hy0 = 13 * Math.cos(ht) - 5 * Math.cos(2 * ht) - 2 * Math.cos(3 * ht) - Math.cos(4 * ht);
      const shell = Math.pow(Math.random(), 0.35); // denser near outer heart surface
      const thickness = (Math.random() - 0.5) * 4.2 * (1 - shell * 0.35) * Math.sqrt(Math.max(0.15, Math.abs(Math.sin(ht))));
      const scale = 0.25;
      heartPositions[idx * 3] = hx0 * scale * (0.45 + 0.55 * shell);
      heartPositions[idx * 3 + 1] = hy0 * scale * (0.45 + 0.55 * shell) + 0.4;
      heartPositions[idx * 3 + 2] = thickness * 0.65;
    };

    let idx = 0;

    // Helper: sculpted 7-tier evergreen branch radius at normalized height hNorm (0 = bottom, 1 = top)
    const TIERS = 7;
    const getTieredRadius = (hNorm) => {
      const cone = Math.pow(1.0 - hNorm, 0.92) * TREE_BASE_RADIUS;
      const tierPhase = (hNorm * TIERS) % 1.0; // 0 at bottom of a tier, 1 at top of a tier
      // Classic spruce bough flare: wide at bottom of each tier, tucked in under the tier above
      const flare = 0.68 + 0.42 * Math.pow(1.0 - tierPhase, 0.72);
      return cone * flare;
    };

    // 1. Sculpted 7-Tier Lush Pine Foliage (concentrated on bough shells for unmistakable tree shape!)
    for (let i = 0; i < foliageCount; i++, idx++) {
      // Slightly denser near lower wider tiers for balanced density
      const hNorm = 1.0 - Math.pow(Math.random(), 0.62);
      const yBase = TREE_Y_OFFSET + 0.55 + hNorm * (TREE_HEIGHT - 0.55);
      const maxR = getTieredRadius(hNorm);

      // Push 75% of foliage onto the outer bough shell (0.68..1.0) so the tree silhouette is crisp and lush
      const shellFactor = Math.random() < 0.78
        ? 0.68 + Math.pow(Math.random(), 0.45) * 0.32
        : Math.random() * 0.68;

      // Subtle star-shaped branch lobes around circumference (more branches on lower tiers)
      const angle = Math.random() * Math.PI * 2;
      const branchLobes = Math.round(5 + (1 - hNorm) * 7);
      const lobeMod = 0.9 + 0.14 * Math.cos(angle * branchLobes + Math.floor(hNorm * TIERS) * 1.1);
      const r = maxR * shellFactor * lobeMod;

      // Gentle downward droop at the very tips of branches
      const droop = shellFactor * shellFactor * (1 - hNorm) * 0.38;

      treePositions[idx * 3] = Math.cos(angle) * r;
      treePositions[idx * 3 + 1] = yBase - droop + (Math.random() - 0.5) * 0.14;
      treePositions[idx * 3 + 2] = Math.sin(angle) * r;

      setAuxTargets(idx);

      // Outer tips get frosted snow highlights; interior stays deep velvety forest green
      if (shellFactor > 0.94 && Math.random() > 0.62) {
        roles[idx] = 4.0; // delicate silver-frost tip
        sizes[idx] = 0.14 + Math.random() * 0.13;
        sparkles[idx] = 0.45;
        hdrs[idx] = 0.92;
      } else {
        roles[idx] = shellFactor; // 0 (deep core) -> 1 (bright emerald outer edge)
        sizes[idx] = 0.15 + Math.random() * 0.15;
        sparkles[idx] = 0.0;
        hdrs[idx] = 0.55 + shellFactor * 0.42;
      }
      phases[idx] = Math.random();
    }

    // 2. Crisp Golden Fairy-Light Spiral Garland hugging the sculpted boughs
    for (let i = 0; i < garlandCount; i++, idx++) {
      const hNorm = i / garlandCount;
      const y = TREE_Y_OFFSET + 0.65 + hNorm * (TREE_HEIGHT - 0.85);
      const turns = 6.0;
      const angle = hNorm * Math.PI * 2 * turns;
      const baseR = getTieredRadius(hNorm) + 0.12;
      const spread = (Math.random() - 0.5) * 0.12;

      treePositions[idx * 3] = Math.cos(angle) * (baseR + spread);
      treePositions[idx * 3 + 1] = y + (Math.random() - 0.5) * 0.1;
      treePositions[idx * 3 + 2] = Math.sin(angle) * (baseR + spread);

      setAuxTargets(idx);

      roles[idx] = 2.0; // primary golden ribbon
      sizes[idx] = 0.16 + Math.random() * 0.17;
      phases[idx] = hNorm;
      sparkles[idx] = Math.random() > 0.55 ? 0.85 : 0.25;
      hdrs[idx] = 1.15 + Math.random() * 0.45;
    }

    // 3. Jewel Ornaments nestled along outer boughs
    for (let i = 0; i < ornamentCount; i++, idx++) {
      const hNorm = 0.06 + (1.0 - Math.pow(Math.random(), 0.7)) * 0.88;
      const y = TREE_Y_OFFSET + 0.65 + hNorm * (TREE_HEIGHT - 0.9);
      const angle = Math.random() * Math.PI * 2;
      const r = getTieredRadius(hNorm) * (0.94 + Math.random() * 0.12);

      treePositions[idx * 3] = Math.cos(angle) * r;
      treePositions[idx * 3 + 1] = y;
      treePositions[idx * 3 + 2] = Math.sin(angle) * r;

      setAuxTargets(idx);

      roles[idx] = i % 3 === 0 ? 2.0 : 3.0; // mix of gold & accent jewel color
      sizes[idx] = 0.28 + Math.random() * 0.2;
      phases[idx] = Math.random();
      sparkles[idx] = 1.0;
      hdrs[idx] = 1.35 + Math.random() * 0.45;
    }

    // 4. Subtle Warm Tree Trunk at the Base (grounds the tree silhouette!)
    for (let i = 0; i < trunkCount; i++, idx++) {
      const th = Math.random();
      const y = TREE_Y_OFFSET - 0.35 + th * 1.35;
      const r = (0.48 - th * 0.12) * Math.pow(Math.random(), 0.35);
      const angle = Math.random() * Math.PI * 2;

      treePositions[idx * 3] = Math.cos(angle) * r;
      treePositions[idx * 3 + 1] = y;
      treePositions[idx * 3 + 2] = Math.sin(angle) * r;

      setAuxTargets(idx);

      roles[idx] = 5.0;
      sizes[idx] = 0.18 + Math.random() * 0.1;
      phases[idx] = Math.random();
      sparkles[idx] = 0.0;
      hdrs[idx] = 0.65;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(treePositions, 3));
    geometry.setAttribute('aScatterPos', new THREE.BufferAttribute(scatterPositions, 3));
    geometry.setAttribute('aHeartPos', new THREE.BufferAttribute(heartPositions, 3));
    geometry.setAttribute('aRole', new THREE.BufferAttribute(roles, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1));
    geometry.setAttribute('aHDR', new THREE.BufferAttribute(hdrs, 1));

    const theme = COLOR_THEMES[0];
    this.treeMaterial = new THREE.ShaderMaterial({
      vertexShader: TREE_VERTEX_SHADER,
      fragmentShader: TREE_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uScatterMorph: { value: 0 },
        uHeartMorph: { value: 0 },
        uSnowAccum: { value: this.snowAccum },
        uBloomBoost: { value: 1.24 },
        uPixelRatio: { value: this.getEffectivePixelRatio() },
        uColorCore: { value: theme.cCore.clone() },
        uColorEdge: { value: theme.cEdge.clone() },
        uColorRibbon: { value: theme.cRibbon.clone() },
        uColorAccent: { value: theme.cAccent.clone() },
        uColorFrost: { value: theme.cFrost.clone() },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.treePoints = new THREE.Points(geometry, this.treeMaterial);
    this.worldGroup.add(this.treePoints);
  }

  /**
   * Real particle-based snow accumulation on the ground!
   * Every time a falling snowflake reaches GROUND_Y, a non-melting snow dot
   * lands and piles up organically at that spot until MAX_LANDED_SNOW / MAX_PILE_HEIGHT is reached.
   */
  buildSnowAccumulation() {
    this._pileGridRes = 28;
    this._pileGridRange = 14.0; // covers [-14, +14] in X & Z
    this._pileGrid = new Float32Array(this._pileGridRes * this._pileGridRes);

    this._landedPositions = new Float32Array(MAX_LANDED_SNOW * 3);
    this._landedSizes = new Float32Array(MAX_LANDED_SNOW);
    this._landedPhases = new Float32Array(MAX_LANDED_SNOW);

    this.landedSnowGeo = new THREE.BufferGeometry();
    this.landedSnowGeo.setAttribute('position', new THREE.BufferAttribute(this._landedPositions, 3));
    this.landedSnowGeo.setAttribute('aSize', new THREE.BufferAttribute(this._landedSizes, 1));
    this.landedSnowGeo.setAttribute('aPhase', new THREE.BufferAttribute(this._landedPhases, 1));
    this.landedSnowGeo.setDrawRange(0, 0);

    this.landedSnowMaterial = new THREE.ShaderMaterial({
      vertexShader: LANDED_SNOW_VERTEX_SHADER,
      fragmentShader: LANDED_SNOW_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 },
        uPixelRatio: { value: this.getEffectivePixelRatio() },
        uWarmGlow: { value: COLOR_THEMES[0].cRibbon.clone() },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.landedSnowPoints = new THREE.Points(this.landedSnowGeo, this.landedSnowMaterial);
    this.landedSnowPoints.frustumCulled = false;
    this.worldGroup.add(this.landedSnowPoints);
  }

  depositLandedSnow(x, z, flakeSize) {
    if (this.landedSnowCount >= MAX_LANDED_SNOW) return false;
    const dist = Math.hypot(x, z);
    if (dist > 14.8) return false;

    const res = this._pileGridRes;
    const range = this._pileGridRange;
    const gx = Math.max(0, Math.min(res - 1, Math.floor(((x + range) / (range * 2)) * res)));
    const gz = Math.max(0, Math.min(res - 1, Math.floor(((z + range) / (range * 2)) * res)));
    const cellIdx = gz * res + gx;

    const curH = this._pileGrid[cellIdx];
    // Respect strict maximum pile height cap (with slightly taller soft drift near tree base)
    const radialCap = MAX_PILE_HEIGHT * Math.max(0.28, 1.0 - (dist / 15.5) * 0.72);
    const nextH = Math.min(radialCap, curH + 0.048);
    this._pileGrid[cellIdx] = nextH;

    // Gentle neighbor smoothing so snow piles softly rather than sharp spikes
    if (gx + 1 < res) this._pileGrid[cellIdx + 1] = Math.min(radialCap, this._pileGrid[cellIdx + 1] + 0.012);
    if (gx - 1 >= 0) this._pileGrid[cellIdx - 1] = Math.min(radialCap, this._pileGrid[cellIdx - 1] + 0.012);
    if (gz + 1 < res) this._pileGrid[cellIdx + res] = Math.min(radialCap, this._pileGrid[cellIdx + res] + 0.012);
    if (gz - 1 >= 0) this._pileGrid[cellIdx - res] = Math.min(radialCap, this._pileGrid[cellIdx - res] + 0.012);

    const idx = this.landedSnowCount;
    this._landedPositions[idx * 3] = x;
    this._landedPositions[idx * 3 + 1] = GROUND_Y + nextH;
    this._landedPositions[idx * 3 + 2] = z;
    this._landedSizes[idx] = Math.max(0.16, Math.min(0.36, flakeSize * 0.92));
    this._landedPhases[idx] = Math.random();

    this.landedSnowCount++;
    return true;
  }

  updateSnowLanding(elapsed) {
    if (this.landedSnowCount >= MAX_LANDED_SNOW || !this._snowMeta) return;

    const topY = 14.5;
    const bottomY = GROUND_Y;
    const fallRange = topY - bottomY;
    const meta = this._snowMeta;
    let added = false;

    for (let i = 0; i < meta.count; i++) {
      if (this.landedSnowCount >= MAX_LANDED_SNOW) break;

      const cycles = Math.floor((elapsed * meta.speeds[i] - (meta.y0[i] - bottomY)) / fallRange);
      if (cycles > meta.lastCycle[i]) {
        meta.lastCycle[i] = cycles;
        // Exact landing (x, z) of this falling snowflake in worldGroup coordinates
        const worldX = meta.x0[i] + Math.sin(elapsed * 0.38 + meta.phases[i]) * 0.9;
        const worldZ = meta.z0[i] + Math.cos(elapsed * 0.32 + meta.phases[i] * 1.3) * 0.85;
        // Transform into rotating worldGroup local XZ so landed snow stays anchored under the tree!
        const cs = Math.cos(-this.rotY);
        const sn = Math.sin(-this.rotY);
        const lx = worldX * cs - worldZ * sn;
        const lz = worldX * sn + worldZ * cs;

        if (this.depositLandedSnow(lx, lz, meta.sizes[i])) {
          added = true;
        }
      }
    }

    if (added) {
      this.landedSnowGeo.attributes.position.needsUpdate = true;
      this.landedSnowGeo.attributes.aSize.needsUpdate = true;
      this.landedSnowGeo.attributes.aPhase.needsUpdate = true;
      this.landedSnowGeo.setDrawRange(0, this.landedSnowCount);
      this.snowAccum = this.landedSnowCount / MAX_LANDED_SNOW;
    }
  }

  buildStardustFloor() {
    const count = 650;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const r = i < 450
        ? (1.8 + (i % 3) * 1.65 + (Math.random() - 0.5) * 0.3)
        : Math.pow(Math.random(), 0.7) * 6.5;
      const angle = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(angle) * r;
      positions[i * 3 + 1] = TREE_Y_OFFSET - 0.35;
      positions[i * 3 + 2] = Math.sin(angle) * r;
      sizes[i] = 0.12 + Math.random() * 0.14;
      phases[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.floorMaterial = new THREE.ShaderMaterial({
      vertexShader: FLOOR_VERTEX_SHADER,
      fragmentShader: FLOOR_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 },
        uPixelRatio: { value: this.getEffectivePixelRatio() },
        uFloorColor: { value: new THREE.Color('#93c5fd') },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.floorPoints = new THREE.Points(geo, this.floorMaterial);
    this.worldGroup.add(this.floorPoints);
  }

  buildTreeStar() {
    this.starGroup = new THREE.Group();
    this.starGroup.position.set(0, TREE_Y_OFFSET + TREE_HEIGHT + 0.32, 0);

    const starShape = new THREE.Shape();
    const outerR = 0.54;
    const innerR = 0.22;
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) starShape.moveTo(x, y);
      else starShape.lineTo(x, y);
    }
    starShape.closePath();

    const starGeo = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    starGeo.center();

    this.starMat = new THREE.MeshStandardMaterial({
      color: 0xffe082,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
      metalness: 0.5,
      roughness: 0.2,
    });

    this.starMesh = new THREE.Mesh(starGeo, this.starMat);
    this.starGroup.add(this.starMesh);

    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 256;
    glowCanvas.height = 256;
    const gctx = glowCanvas.getContext('2d');
    const grad = gctx.createRadialGradient(128, 128, 6, 128, 128, 128);
    grad.addColorStop(0, 'rgba(255, 244, 195, 0.78)');
    grad.addColorStop(0.26, 'rgba(251, 191, 36, 0.36)');
    grad.addColorStop(0.6, 'rgba(251, 191, 36, 0.08)');
    grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 256, 256);

    gctx.strokeStyle = 'rgba(255, 240, 185, 0.45)';
    gctx.lineWidth = 2.5;
    gctx.beginPath();
    gctx.moveTo(128, 44); gctx.lineTo(128, 212);
    gctx.moveTo(44, 128); gctx.lineTo(212, 128);
    gctx.stroke();

    const glowTex = new THREE.CanvasTexture(glowCanvas);
    const spriteMat = new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.starGlow = new THREE.Sprite(spriteMat);
    this.starGlow.scale.set(2.5, 2.5, 1);
    this.starGroup.add(this.starGlow);

    this.worldGroup.add(this.starGroup);
  }

  buildSnowflakes() {
    const count = 1250;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    const crystals = new Float32Array(count);

    const x0 = new Float32Array(count);
    const y0 = new Float32Array(count);
    const z0 = new Float32Array(count);
    const lastCycle = new Int32Array(count);

    const topY = 14.5;
    const bottomY = GROUND_Y;
    const fallRange = topY - bottomY;

    for (let i = 0; i < count; i++) {
      // Concentrate ~65% of snow around the tree ground zone so snow lands evenly around the tree
      const inZone = i < count * 0.65;
      const sx = inZone ? (Math.random() - 0.5) * 20 : (Math.random() - 0.5) * 36;
      const sy = bottomY + Math.random() * fallRange;
      const sz = inZone ? (Math.random() - 0.5) * 20 : (Math.random() - 0.5) * 30;

      positions[i * 3] = sx;
      positions[i * 3 + 1] = sy;
      positions[i * 3 + 2] = sz;
      x0[i] = sx;
      y0[i] = sy;
      z0[i] = sz;
      lastCycle[i] = Math.floor(-(sy - bottomY) / fallRange);

      const isCrystal = i % 3 === 0 ? 1.0 : 0.0;
      crystals[i] = isCrystal;
      sizes[i] = isCrystal ? (0.27 + Math.random() * 0.28) : (0.15 + Math.random() * 0.20);
      speeds[i] = 0.55 + Math.random() * 1.1;
      phases[i] = Math.random() * Math.PI * 2;
    }

    this._snowMeta = { count, x0, y0, z0, sizes, speeds, phases, lastCycle };

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aCrystal', new THREE.BufferAttribute(crystals, 1));

    this.snowMaterial = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERTEX_SHADER,
      fragmentShader: SNOW_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.getEffectivePixelRatio() },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.snowPoints = new THREE.Points(geo, this.snowMaterial);
    this.scene.add(this.snowPoints);
  }

  createRoundedCardShape(w, h, r) {
    const hw = w * 0.5;
    const hh = h * 0.5;
    // True circular arcs (exact match to Canvas arcTo, zero Bezier corner bulge!)
    const shape = new THREE.Shape();
    shape.absarc(hw - r, -hh + r, r, -Math.PI * 0.5, 0, false);
    shape.absarc(hw - r, hh - r, r, 0, Math.PI * 0.5, false);
    shape.absarc(-hw + r, hh - r, r, Math.PI * 0.5, Math.PI, false);
    shape.absarc(-hw + r, -hh + r, r, Math.PI, Math.PI * 1.5, false);
    shape.closePath();
    return shape;
  }

  createRoundedPlaneGeometry(w, h, r) {
    const shape = this.createRoundedCardShape(w, h, r);
    const geo = new THREE.ShapeGeometry(shape, 16);
    const pos = geo.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = pos.getX(i) / w + 0.5;
      uvs[i * 2 + 1] = pos.getY(i) / h + 0.5;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return geo;
  }

  buildPhotos(photoDataList, isDefault = false) {
    this.photoItems.forEach((item) => {
      if (item.frontMesh?.material) {
        if (item.frontMesh.material.map) item.frontMesh.material.map.dispose();
        item.frontMesh.material.dispose();
      }
      if (item.backMesh?.material) item.backMesh.material.dispose();
      if (item.edgeMat) item.edgeMat.dispose();
    });
    while (this.photoGroup.children.length > 0) {
      this.photoGroup.remove(this.photoGroup.children[0]);
    }
    this.photoItems = [];
    this.usingDefaultPhotos = isDefault;

    const count = photoDataList.length;
    if (count === 0) return;

    const sizeFactor = count > 24 ? 0.82 : count > 16 ? 0.9 : 1.0;
    const cardW = 1.32 * sizeFactor;
    const cardH = 1.65 * sizeFactor;
    const cornerR = cardW * (26 / 560); // Exact match to borderless rounded photo radius
    const cardDepth = 0.012; // Ultra-slim floating crystal glass thickness (zero protruding rim!)

    // Flush borderless rounded-rectangle 3D card geometries
    const frontGeo = this.createRoundedPlaneGeometry(cardW, cardH, cornerR);
    const backGeo = this.createRoundedPlaneGeometry(cardW, cardH, cornerR);
    backGeo.rotateY(Math.PI);

    // Slightly inset side-slab by 0.003 so it never peeks past the front photo's circular corners
    const rimShape = this.createRoundedCardShape(cardW - 0.004, cardH - 0.004, cornerR - 0.002);
    const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
      depth: cardDepth,
      bevelEnabled: false,
      curveSegments: 16,
    });
    rimGeo.translate(0, 0, -cardDepth * 0.5);

    // Frameless floating glass photo cards
    photoDataList.forEach((data, i) => {
      const holder = new THREE.Group();

      const edgeMat = new THREE.MeshBasicMaterial({
        color: 0x334155,
        transparent: false,
        opacity: 1,
      });
      const backFaceMat = new THREE.MeshBasicMaterial({
        map: this.cardBackTexture,
        color: 0xffffff,
        transparent: false,
        opacity: 1,
      });
      const frontMat = new THREE.MeshBasicMaterial({
        map: data.texture,
        color: 0xffffff,
        side: THREE.FrontSide,
        transparent: false,
        opacity: 1,
      });

      const frameMesh = new THREE.Mesh(rimGeo, edgeMat);
      frameMesh.userData = { photoIndex: i };

      const frontMesh = new THREE.Mesh(frontGeo, frontMat);
      frontMesh.position.z = cardDepth * 0.5 + 0.002;
      frontMesh.userData = { photoIndex: i };

      const backMesh = new THREE.Mesh(backGeo, backFaceMat);
      backMesh.position.z = -cardDepth * 0.5 - 0.002;
      backMesh.userData = { photoIndex: i };

      holder.add(frameMesh);
      holder.add(frontMesh);
      holder.add(backMesh);

      // Delicate spiral placement hugging the sculpted tree tiers
      const t = (i + 0.5) / (count + 0.5);
      const y = TREE_Y_OFFSET + 1.45 + t * (TREE_HEIGHT - 2.95);
      const hNorm = (y - TREE_Y_OFFSET) / TREE_HEIGHT;
      const coneR = Math.pow(1 - hNorm, 0.92) * TREE_BASE_RADIUS + 0.55;
      const angle = i * 2.39996;

      const treePos = new THREE.Vector3(Math.cos(angle) * coneR, y, Math.sin(angle) * coneR);
      const dummy = new THREE.Object3D();
      dummy.position.copy(treePos);
      dummy.lookAt(treePos.x * 2, treePos.y + 0.2, treePos.z * 2);
      const treeQuat = dummy.quaternion.clone();

      // Spacious multi-ring gallery in Scatter mode
      const ringAngle = (i / count) * Math.PI * 2;
      const ringRadius = 6.6 + (i % 3) * 1.5 + (count > 20 ? 1.0 : 0);
      const ringY = ((i % 5) - 2.0) * 1.35;
      const scatterPos = new THREE.Vector3(Math.cos(ringAngle) * ringRadius, ringY, Math.sin(ringAngle) * ringRadius);
      dummy.position.copy(scatterPos);
      dummy.lookAt(scatterPos.x * 2, scatterPos.y, scatterPos.z * 2);
      const scatterQuat = dummy.quaternion.clone();

      // Elegant halo orbit around the 3D Heart in Heart mode
      const heartRingR = 6.2;
      const heartRingY = Math.sin(ringAngle * 2) * 1.1;
      const heartOrbitPos = new THREE.Vector3(Math.cos(ringAngle) * heartRingR, heartRingY, Math.sin(ringAngle) * heartRingR);
      dummy.position.copy(heartOrbitPos);
      dummy.lookAt(heartOrbitPos.x * 2, heartOrbitPos.y, heartOrbitPos.z * 2);
      const heartOrbitQuat = dummy.quaternion.clone();

      holder.position.copy(treePos);
      holder.quaternion.copy(treeQuat);

      this.photoGroup.add(holder);
      this.photoItems.push({
        index: i,
        title: data.title,
        subtitle: data.subtitle || '',
        group: holder,
        frontMesh,
        backMesh,
        frameMesh,
        edgeMat,
        backFaceMat,
        treePos,
        treeQuat,
        scatterPos,
        scatterQuat,
        heartOrbitPos,
        heartOrbitQuat,
        phase: Math.random() * Math.PI * 2,
      });
    });

    this.focusedIndex = 0;
    this.notifyFocus();
  }

  setGalleryPhotos(photoList, isDefault = false) {
    if (!photoList || photoList.length === 0) return;
    this.buildPhotos(photoList, isDefault);
  }

  addCustomPhotos(newPhotos) {
    if (!newPhotos || newPhotos.length === 0) return;
    if (this.usingDefaultPhotos) {
      this.buildPhotos(newPhotos, false);
      return;
    }
    const combined = this.photoItems.map((item) => ({
      title: item.title,
      subtitle: item.subtitle,
      texture: item.frontMesh.material.map.clone(),
    }));
    combined.forEach((c) => { c.texture.needsUpdate = true; });
    this.buildPhotos([...combined, ...newPhotos], false);
  }

  resetToDefaultPhotos() {
    this.buildPhotos(generateDefaultPhotos(), true);
  }

  cycleTheme(nextIdx = null) {
    this.themeIndex = nextIdx !== null
      ? ((nextIdx % COLOR_THEMES.length) + COLOR_THEMES.length) % COLOR_THEMES.length
      : (this.themeIndex + 1) % COLOR_THEMES.length;
    const theme = COLOR_THEMES[this.themeIndex];
    this.onThemeChange({ index: this.themeIndex, name: theme.name });
    return theme;
  }

  setMode(newMode, specificIndex = null) {
    if (this.photoItems.length === 0 && newMode === 'focus') return;

    if (specificIndex !== null) {
      this.focusedIndex = ((specificIndex % this.photoItems.length) + this.photoItems.length) % this.photoItems.length;
    } else if (newMode === 'focus' && this.mode !== 'focus') {
      this.focusedIndex = this.mode === 'scatter' ? this.targetedIndex : this.findNearestPhotoIndex();
    }

    if (newMode === 'focus') {
      this._focusEnteredAt = performance.now();
      this._openHoldInFocus = 0;
    }

    this.mode = newMode;
    this.targetScatterMorph = (newMode === 'scatter' || newMode === 'focus') ? 1 : 0;
    this.targetHeartMorph = newMode === 'heart' ? 1 : 0;
    this.onModeChange(this.mode);
    this.notifyFocus();
  }

  stepPhoto(delta) {
    if (this.photoItems.length === 0) return;
    this.focusedIndex = (this.focusedIndex + delta + this.photoItems.length) % this.photoItems.length;
    if (this.mode !== 'focus') {
      this.setMode('focus', this.focusedIndex);
    } else {
      this.notifyFocus();
    }
  }

  notifyFocus() {
    const item = this.photoItems[this.focusedIndex];
    this.onFocusChange({
      active: this.mode === 'focus',
      index: this.focusedIndex,
      total: this.photoItems.length,
      title: item ? item.title : '',
      subtitle: item ? item.subtitle : '',
    });
  }

  findNearestPhotoIndex() {
    let bestIdx = 0;
    let bestDist = Infinity;
    const worldPos = new THREE.Vector3();

    this.photoItems.forEach((item, idx) => {
      item.group.getWorldPosition(worldPos);
      const d = worldPos.distanceTo(this.camera.position);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }

  /**
   * Handles both single-hand and two-hand gestures from GestureController.
   */
  applyHandState(state) {
    this.handActive = state.detected;
    if (!state.detected) return;

    // 1. Two-hand Heart gesture -> 3D Glowing Heart Easter Egg
    if (state.gesture === 'heart') {
      if (this.mode !== 'heart') this.setMode('heart');
      return;
    }

    // 2. Two-hand Zoom (spread hands apart -> zoom in, bring together -> zoom out)
    if (state.gesture === 'two_hand_zoom' && typeof state.zoomDelta === 'number') {
      this.targetCameraZ = THREE.MathUtils.clamp(this.targetCameraZ - state.zoomDelta * 26.0, 10.0, 26.5);
      return;
    }

    // 3. Discrete 4-way Swipe event (👈👉 left/right or 👆👇 up/down)
    if (state.swipe) {
      if (this.mode === 'focus') {
        const delta = (state.swipe === 'left' || state.swipe === 'up') ? 1 : -1;
        this.stepPhoto(delta);
      } else {
        if (state.swipe === 'left' || state.swipe === 'right') {
          this.spinImpulse += state.swipe === 'left' ? -2.2 : 2.2;
        } else if (state.swipe === 'up' || state.swipe === 'down') {
          this.targetRotX = THREE.MathUtils.clamp(
            this.targetRotX + (state.swipe === 'up' ? -0.22 : 0.22),
            -0.45,
            0.52
          );
        }
      }
    }

    // 4. Victory / Peace gesture -> cycle color theme
    if (state.themeTrigger) {
      this.cycleTheme();
    }

    // 5. Continuous hand position -> orbit rotation & tilt (paused while admiring focused photo)
    if (this.mode !== 'focus') {
      const nx = (state.x - 0.5) * 2.0;
      const ny = (state.y - 0.5) * 2.0;
      this.targetRotY += nx * 0.044;
      this.targetRotX = THREE.MathUtils.clamp(-ny * 0.4, -0.45, 0.5);
    }

    // 6. Mode transitions with grace period in Focus mode so relaxing after Pinch never drops the photo
    if (state.gesture === 'fist' && this.mode !== 'tree') {
      this._openHoldInFocus = 0;
      this.setMode('tree');
    } else if (state.gesture === 'pinch' && this.mode !== 'focus') {
      this._openHoldInFocus = 0;
      this.setMode('focus');
    } else if (state.gesture === 'open') {
      if (this.mode === 'focus') {
        // Hold Open Palm briefly (~0.35s) after viewing to smoothly put photo back & resume spinning gallery
        if (performance.now() - this._focusEnteredAt > 750) {
          this._openHoldInFocus++;
          if (this._openHoldInFocus >= 5) {
            this._openHoldInFocus = 0;
            this.setMode('scatter');
          }
        }
      } else if (this.mode !== 'scatter') {
        this.setMode('scatter');
      }
    } else {
      this._openHoldInFocus = 0;
    }
  }

  bindEvents() {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', (e) => {
      this.isDragging = true;
      this.dragMoved = false;
      this.lastPointer.x = e.clientX;
      this.lastPointer.y = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        this.dragMoved = true;
      }
      this.targetRotY += dx * 0.0065;
      this.targetRotX = THREE.MathUtils.clamp(this.targetRotX + dy * 0.0045, -0.45, 0.55);
      this.lastPointer.x = e.clientX;
      this.lastPointer.y = e.clientY;
    });

    window.addEventListener('pointerup', (e) => {
      if (this.isDragging && !this.dragMoved) {
        this.handleClick(e.clientX, e.clientY);
      }
      this.isDragging = false;
    });

    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.targetCameraZ = THREE.MathUtils.clamp(this.targetCameraZ + e.deltaY * 0.01, 10.0, 26.5);
    }, { passive: false });

    document.addEventListener('visibilitychange', () => {
      this._isPageHidden = document.hidden;
      if (!this._isPageHidden) {
        this.clock.getDelta(); // Reset delta jump after waking from background tab
      }
    });

    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const pr = this.getEffectivePixelRatio();

      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.renderer.setPixelRatio(pr);

      if (this.composer) {
        this.composer.setSize(w, h);
        this.composer.setPixelRatio(pr);
      }
      if (this.bloomPass) {
        this.bloomPass.setSize(Math.max(1, Math.floor(w * 0.35)), Math.max(1, Math.floor(h * 0.35)));
      }

      this.treeMaterial.uniforms.uPixelRatio.value = pr;
      this.snowMaterial.uniforms.uPixelRatio.value = pr;
      this.landedSnowMaterial.uniforms.uPixelRatio.value = pr;
      this.floorMaterial.uniforms.uPixelRatio.value = pr;
      this.bokehMaterial.uniforms.uPixelRatio.value = pr;
    });
  }

  handleClick(clientX, clientY) {
    this.pointerNDC.x = (clientX / window.innerWidth) * 2 - 1;
    this.pointerNDC.y = -(clientY / window.innerHeight) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.photoGroup.children, true);

    if (hits.length > 0) {
      const idx = hits[0].object.userData.photoIndex;
      if (typeof idx === 'number') {
        if (this.mode === 'focus' && this.focusedIndex === idx) {
          this.setMode('scatter');
        } else {
          this.setMode('focus', idx);
        }
      }
    } else if (this.mode === 'focus') {
      this.setMode('scatter');
    }
  }

  animate(now = 0) {
    requestAnimationFrame((t) => this.animate(t));

    // Completely sleep GPU when browser tab is hidden
    if (this._isPageHidden) return;

    // Gentle thermal-safe FPS cap (idle 36fps, interactive 52fps; never 120Hz overheat!)
    const isCinema = this.qualityMode === 'cinema';
    const targetFps = (this.isDragging || this.handActive) ? (isCinema ? 46 : 52) : (isCinema ? 32 : 36);
    const minInterval = 1000 / targetFps;
    if (now - this._lastRenderTime < minInterval - 1) return;
    this._lastRenderTime = now;

    const delta = Math.min(this.clock.getDelta(), 0.06);
    const elapsed = this.clock.getElapsedTime();

    const morphLerp = 1 - Math.exp(-3.2 * delta);
    this.scatterMorph = THREE.MathUtils.lerp(this.scatterMorph, this.targetScatterMorph, morphLerp);
    this.heartMorph = THREE.MathUtils.lerp(this.heartMorph, this.targetHeartMorph, morphLerp);

    // Smooth GPU color theme crossfade
    const theme = COLOR_THEMES[this.themeIndex];
    const colorLerp = 1 - Math.exp(-3.5 * delta);
    this.curColors.cCore.lerp(theme.cCore, colorLerp);
    this.curColors.cEdge.lerp(theme.cEdge, colorLerp);
    this.curColors.cRibbon.lerp(theme.cRibbon, colorLerp);
    this.curColors.cAccent.lerp(theme.cAccent, colorLerp);
    this.curColors.cFrost.lerp(theme.cFrost, colorLerp);

    // Real falling snowflakes landing & staying as snow dots on the ground (up to MAX_LANDED_SNOW cap)
    this.updateSnowLanding(elapsed);

    const u = this.treeMaterial.uniforms;
    u.uTime.value = elapsed;
    u.uScatterMorph.value = this.scatterMorph;
    u.uHeartMorph.value = this.heartMorph;
    u.uSnowAccum.value = this.snowAccum;
    u.uColorCore.value.copy(this.curColors.cCore);
    u.uColorEdge.value.copy(this.curColors.cEdge);
    u.uColorRibbon.value.copy(this.curColors.cRibbon);
    u.uColorAccent.value.copy(this.curColors.cAccent);
    u.uColorFrost.value.copy(this.curColors.cFrost);

    this.starMat.color.lerp(theme.starColor, colorLerp);
    this.starMat.emissive.lerp(theme.starEmissive, colorLerp);
    this.floorMaterial.uniforms.uFloorColor.value.lerp(theme.cEdge, colorLerp);

    const activeMorph = Math.max(this.scatterMorph, this.heartMorph);
    this.floorMaterial.uniforms.uTime.value = elapsed;
    this.floorMaterial.uniforms.uMorph.value = activeMorph;

    this.landedSnowMaterial.uniforms.uTime.value = elapsed;
    this.landedSnowMaterial.uniforms.uMorph.value = activeMorph;
    this.landedSnowMaterial.uniforms.uWarmGlow.value.lerp(theme.cRibbon, colorLerp);

    this.bokehMaterial.uniforms.uTime.value = elapsed;
    this.snowMaterial.uniforms.uTime.value = elapsed;

    // Update optional top Aurora Borealis curtains with smooth fade toggle
    const targetAurora = this.auroraEnabled ? (this.qualityMode === 'cinema' ? 1.25 : 1.0) : 0.0;
    this.auroraOpacity = THREE.MathUtils.lerp(this.auroraOpacity, targetAurora, 1 - Math.exp(-4.5 * delta));
    if (this.auroraGroup) {
      this.auroraGroup.visible = this.auroraOpacity > 0.005;
      if (this.auroraGroup.visible) {
        for (let i = 0; i < this.auroraMaterials.length; i++) {
          this.auroraMaterials[i].uniforms.uTime.value = elapsed;
          this.auroraMaterials[i].uniforms.uOpacity.value = this.auroraOpacity;
        }
      }
    }

    // Apply swipe spin impulse with smooth damping
    if (Math.abs(this.spinImpulse) > 0.005) {
      this.targetRotY += this.spinImpulse * delta;
      this.spinImpulse *= Math.exp(-3.2 * delta);
    }

    // Gentle auto-rotation when idle
    if (!this.isDragging && !this.handActive) {
      const speed = this.mode === 'focus' ? 0.04 : this.autoRotateSpeed;
      this.targetRotY += speed * delta;
    }

    this.rotY = THREE.MathUtils.lerp(this.rotY, this.targetRotY, 1 - Math.exp(-5.5 * delta));
    this.rotX = THREE.MathUtils.lerp(this.rotX, this.targetRotX, 1 - Math.exp(-5.5 * delta));
    this.worldGroup.rotation.y = this.rotY;
    this.worldGroup.rotation.x = this.rotX;

    this.cameraZ = THREE.MathUtils.lerp(this.cameraZ, this.targetCameraZ, 1 - Math.exp(-5.0 * delta));
    this.camera.position.z = this.cameraZ;
    this.camera.lookAt(0, 0.25, 0);

    // Animate top star (fades gracefully when in scatter or heart mode)
    this.starMesh.rotation.y = elapsed * 0.8;
    const starVis = Math.max(0.01, 1.0 - Math.max(this.scatterMorph * 0.72, this.heartMorph * 0.98));
    this.starGroup.scale.setScalar(starVis * (1 + 0.07 * Math.sin(elapsed * 2.6)));
    this.starGroup.position.y = THREE.MathUtils.lerp(TREE_Y_OFFSET + TREE_HEIGHT + 0.32, 7.2, this.scatterMorph);

    this.bgStars.rotation.y = elapsed * 0.01;
    this.bokehPoints.rotation.y = -elapsed * 0.014;

    this.updatePhotos(elapsed, delta);

    if (this.qualityMode === 'cinema' && this.composer) {
      this.composer.render();

      // Thermal/load self-protection: auto-drop back to Quiet Eco if device drops below 22fps sustained
      this._fpsFrames++;
      this._fpsAccum += delta;
      if (this._fpsAccum >= 1.5) {
        const fps = this._fpsFrames / this._fpsAccum;
        if (fps < 22) {
          this._lowFpsStrikes++;
          if (this._lowFpsStrikes >= 2) {
            this.setQualityMode('eco', 'cooldown');
          }
        } else {
          this._lowFpsStrikes = 0;
        }
        this._fpsFrames = 0;
        this._fpsAccum = 0;
      }
    } else {
      // Single-pass whisper-quiet direct render
      this.renderer.render(this.scene, this.camera);
    }
  }

  updatePhotos(elapsed, delta) {
    if (this.photoItems.length === 0) return;

    const lerpFactor = 1 - Math.exp(-5.0 * delta);
    this._invWorldQuat.copy(this.worldGroup.quaternion).invert();

    // Reuse pre-allocated vectors/quaternions (zero GC allocations per frame!)
    this._focusWorldPos.set(0, 0.58, this.cameraZ - 5.2);
    this._focusLocalPos.copy(this._focusWorldPos);
    this.worldGroup.worldToLocal(this._focusLocalPos);
    this._focusLocalQuat.copy(this._invWorldQuat).multiply(this.camera.quaternion);

    const hasHeart = this.heartMorph > 0.001;
    const activeMorph = Math.max(this.scatterMorph, this.heartMorph);
    const bobAmp = THREE.MathUtils.lerp(0.05, 0.24, activeMorph);
    const bgScale = this.mode === 'focus'
      ? 0.65
      : this.mode === 'heart'
        ? 0.88
        : THREE.MathUtils.lerp(0.68, 1.12, this.scatterMorph);
    const bgOpacity = this.mode === 'focus' ? 0.22 : 1.0;

    // Periodically identify which photo is currently front-center in Scatter gallery
    if (this.mode === 'scatter' && this.photoItems.length > 0) {
      this._targetCheckAccum += delta;
      if (this._targetCheckAccum >= 0.12) {
        this._targetCheckAccum = 0;
        const nearest = this.findNearestPhotoIndex();
        if (nearest !== this.targetedIndex) {
          this.targetedIndex = nearest;
          const tItem = this.photoItems[nearest];
          if (tItem) {
            this.onTargetChange({ index: nearest, total: this.photoItems.length, title: tItem.title });
          }
        }
      }
    }

    for (let i = 0; i < this.photoItems.length; i++) {
      const item = this.photoItems[i];
      const isFocused = this.mode === 'focus' && item.index === this.focusedIndex;
      const isTargeted = this.mode === 'scatter' && item.index === this.targetedIndex;

      if (isFocused) {
        this._hoverPos.copy(this._focusLocalPos);
        this._hoverPos.y += Math.sin(elapsed * 1.4) * 0.045;
        item.group.position.lerp(this._hoverPos, lerpFactor * 1.4);
        item.group.quaternion.slerp(this._focusLocalQuat, lerpFactor * 1.4);
        this._scaleVec.set(1.8, 1.8, 1.8);
        item.group.scale.lerp(this._scaleVec, lerpFactor * 1.4);
        item.edgeMat.color.setHex(0x334155);

        const nextOp = THREE.MathUtils.lerp(item.frontMesh.material.opacity, 1.0, lerpFactor * 1.5);
        const isTrans = nextOp < 0.985;
        item.frontMesh.material.opacity = nextOp;
        item.edgeMat.opacity = nextOp;
        item.backFaceMat.opacity = nextOp;
        if (item.frontMesh.material.transparent !== isTrans) {
          item.frontMesh.material.transparent = isTrans;
          item.edgeMat.transparent = isTrans;
          item.backFaceMat.transparent = isTrans;
        }
      } else {
        this._basePos.lerpVectors(item.treePos, item.scatterPos, this.scatterMorph);
        if (hasHeart) {
          this._basePos.lerp(item.heartOrbitPos, this.heartMorph);
        }
        this._basePos.y += Math.sin(elapsed * 1.3 + item.phase) * bobAmp;

        this._baseQuat.slerpQuaternions(item.treeQuat, item.scatterQuat, this.scatterMorph);
        if (hasHeart) {
          this._baseQuat.slerp(item.heartOrbitQuat, this.heartMorph);
        }

        item.group.position.lerp(this._basePos, lerpFactor);
        item.group.quaternion.slerp(this._baseQuat, lerpFactor);

        // Gently pop & highlight the currently targeted center photo in Scatter gallery
        const cardScale = isTargeted ? bgScale * 1.15 : bgScale;
        this._scaleVec.set(cardScale, cardScale, cardScale);
        item.group.scale.lerp(this._scaleVec, lerpFactor);

        if (isTargeted) {
          item.edgeMat.color.setHex(0x7dd3fc);
        } else {
          item.edgeMat.color.setHex(0x334155);
        }

        const nextOp = THREE.MathUtils.lerp(item.frontMesh.material.opacity, bgOpacity, lerpFactor);
        const isTrans = nextOp < 0.985;
        item.frontMesh.material.opacity = nextOp;
        item.edgeMat.opacity = nextOp;
        item.backFaceMat.opacity = nextOp;
        if (item.frontMesh.material.transparent !== isTrans) {
          item.frontMesh.material.transparent = isTrans;
          item.edgeMat.transparent = isTrans;
          item.backFaceMat.transparent = isTrans;
        }
      }
    }
  }
}
