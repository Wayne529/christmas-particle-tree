import * as THREE from 'three';
import { createCardBackTexture } from './photoLoader.js';

const TREE_HEIGHT = 11.4;
const TREE_BASE_RADIUS = 4.6;
const TREE_Y_OFFSET = -5.85;
const GROUND_Y = TREE_Y_OFFSET - 0.4;
const MAX_LANDED_SNOW = 1600;
const MAX_PILE_HEIGHT = 0.65;

export const MOBILE_THEMES = [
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

const TREE_VS = /* glsl */ `
  uniform float uTime;
  uniform float uScatterMorph;
  uniform float uHeartMorph;
  uniform float uSnowAccum;
  uniform float uBlizzard;
  uniform float uPixelRatio;

  uniform vec3 uColorCore;
  uniform vec3 uColorEdge;
  uniform vec3 uColorRibbon;
  uniform vec3 uColorAccent;
  uniform vec3 uColorFrost;

  attribute vec3 aScatterPos;
  attribute vec3 aHeartPos;
  attribute float aRole;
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

    float swirl = sin(sT * 3.14159265) * 1.65 * (0.45 + fract(aPhase * 1.73));
    vec3 basePos = mix(position, aScatterPos, sT);
    float cs = cos(swirl);
    float sn = sin(swirl);
    basePos.xz = mat2(cs, -sn, sn, cs) * basePos.xz;

    float heartBeat = 1.0 + 0.045 * sin(uTime * 3.2) * hT;
    vec3 targetHeart = aHeartPos * heartBeat;
    float hSwirl = sin(hT * 3.14159265) * 1.35;
    vec3 finalPos = mix(basePos, targetHeart, hT);
    float hcs = cos(hSwirl);
    float hsn = sin(hSwirl);
    finalPos.xz = mat2(hcs, -hsn, hsn, hcs) * finalPos.xz;

    // Gentle breeze + joyful swirl burst when phone is shaken
    float floatAmp = mix(0.025, 0.22, max(sT, hT * 0.25)) + uBlizzard * 0.24;
    finalPos.x += sin(uTime * (0.9 + uBlizzard * 3.0) + aPhase * 6.2831) * floatAmp;
    finalPos.y += cos(uTime * (0.8 + uBlizzard * 2.5) + aPhase * 9.4247) * floatAmp;
    finalPos.z += sin(uTime * (0.85 + uBlizzard * 2.8) + aPhase * 4.7123) * floatAmp;

    float hNorm = clamp((position.y - (${TREE_Y_OFFSET.toFixed(2)})) / ${TREE_HEIGHT.toFixed(2)}, 0.0, 1.0);
    float wave = pow(max(0.0, sin(hNorm * 8.0 - uTime * 1.9 + aPhase * 2.0)), 5.0);

    vec4 mvPos = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float twinkle = 0.74 + 0.26 * sin(uTime * (1.8 + aSparkle * 3.2) + aPhase * 24.0);
    float distScale = 275.0 / max(2.0, -mvPos.z);
    gl_PointSize = aSize * twinkle * (1.0 + wave * 0.28 + uBlizzard * 0.35) * uPixelRatio * distScale;

    vec3 col;
    if (aRole < 1.01) {
      col = mix(uColorCore, uColorEdge, clamp(aRole, 0.0, 1.0));
      float tipMask = smoothstep(0.84, 1.0, aRole) * uSnowAccum * 0.4 * (1.0 - max(sT, hT));
      col = mix(col, uColorFrost, tipMask);
    } else if (aRole < 2.5) {
      col = uColorRibbon;
    } else if (aRole < 3.5) {
      col = uColorAccent;
    } else if (aRole < 4.5) {
      col = uColorFrost;
    } else {
      col = vec3(0.38, 0.24, 0.14);
    }

    vec3 heartCol = mix(vec3(0.98, 0.36, 0.58), vec3(1.0, 0.82, 0.56), fract(aPhase * 3.7));
    col = mix(col, heartCol, hT * 0.88);

    vColor = col;
    vAlpha = mix(0.72, 0.94, aSparkle) * (0.8 + 0.2 * twinkle);
    vSparkle = aSparkle;
    vHDR = aHDR * (0.95 + 0.28 * twinkle + wave * 0.32 + uBlizzard * 0.45);
  }
`;

const TREE_FS = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;
  varying float vHDR;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d2 = dot(uv, uv);
    if (d2 > 0.25) discard;

    float inv = max(0.0, 1.0 - d2 * 4.0);
    float body = inv * inv * 0.72;
    float core = body * inv * inv * 1.48;

    float glint = 0.0;
    if (vSparkle > 0.05) {
      float ax = abs(uv.x);
      float ay = abs(uv.y);
      float sx = max(0.0, 1.0 - ay * 16.0) * max(0.0, 1.0 - ax * 2.4);
      float sy = max(0.0, 1.0 - ax * 16.0) * max(0.0, 1.0 - ay * 2.4);
      glint = (sx * sx + sy * sy) * 0.74 * vSparkle;
    }

    float alpha = clamp((core + body + glint) * vAlpha, 0.0, 1.0);
    vec3 tinted = mix(vColor, vec3(1.0, 0.97, 0.90), clamp(core * 0.25 + glint * 0.42, 0.0, 0.55));
    gl_FragColor = vec4(tinted * vHDR, alpha);
  }
`;

const AURORA_VS = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const AURORA_FS = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005) discard;
    float x = vUv.x * 6.28318;
    float t = uTime * 0.25;
    float wave = sin(x * 1.6 + t * 1.1) * 0.14 + sin(x * 3.1 - t * 0.85 + 1.4) * 0.08 + cos(x * 5.0 + t * 1.4) * 0.04;
    float yRel = vUv.y - (0.28 + wave);
    float vMask = smoothstep(-0.08, 0.12, yRel) * smoothstep(0.68, 0.08, yRel);

    float ray1 = 0.55 + 0.45 * sin(vUv.x * 26.0 + sin(vUv.x * 6.5 + t) * 2.4 + t * 1.7);
    float ray2 = 0.60 + 0.40 * cos(vUv.x * 42.0 - t * 1.2 + vUv.y * 3.2);
    float rays = pow(ray1 * ray2, 1.3);

    float edgeX = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
    float edgeY = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
    float intensity = vMask * (0.45 + 0.95 * rays) * edgeX * edgeY;

    float hGrad = clamp(yRel / 0.55, 0.0, 1.0);
    vec3 col = mix(vec3(0.18, 0.83, 0.75), vec3(0.22, 0.74, 0.97), smoothstep(0.0, 0.48, hGrad));
    col = mix(col, vec3(0.66, 0.34, 0.96), smoothstep(0.45, 1.0, hGrad));

    gl_FragColor = vec4(col * 0.95, clamp(intensity * 0.58 * uOpacity, 0.0, 0.68));
  }
`;

const LANDED_SNOW_VS = /* glsl */ `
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
    float t = smoothstep(0.0, 1.0, uMorph);
    pos.y -= t * 2.2;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = aSize * uPixelRatio * (225.0 / max(2.2, -mvPos.z));
    vDist = d;
    vPhase = aPhase;
    vAlpha = smoothstep(15.5, 4.5, d) * (1.0 - t * 0.94);
  }
`;

const LANDED_SNOW_FS = /* glsl */ `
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
    vec3 snowBase = mix(vec3(0.78, 0.88, 0.99), vec3(0.96, 0.98, 1.0), inv);
    float treeWarm = max(0.0, 1.0 - vDist * 0.15);
    vec3 col = mix(snowBase, snowBase + uWarmGlow * 0.25, treeWarm * treeWarm);
    float glint = pow(max(0.0, sin(uTime * 2.4 + vPhase * 31.4)), 8.0) * 0.3;
    gl_FragColor = vec4(col + vec3(glint), inv * inv * 0.86 * vAlpha);
  }
`;

const SNOW_VS = /* glsl */ `
  uniform float uTime;
  uniform float uBlizzard;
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
    float sway = 0.85 + uBlizzard * 2.1;
    pos.x += sin(uTime * (0.4 + uBlizzard * 1.4) + aPhase) * sway;
    pos.z += cos(uTime * (0.34 + uBlizzard * 1.2) + aPhase * 1.3) * sway;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = aSize * (1.0 + uBlizzard * 0.28) * uPixelRatio * (225.0 / max(2.5, -mvPos.z));
    float fade = smoothstep(bottomY - 0.1, bottomY + 0.35, pos.y) * smoothstep(topY, topY - 3.2, pos.y);
    vAlpha = fade * (0.68 + uBlizzard * 0.25);
    vAngle = uTime * (0.42 + aSpeed * 0.2) + aPhase * 6.2831;
    vCrystal = aCrystal;
  }
`;

const SNOW_FS = /* glsl */ `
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
      shape = clamp(fluff * fluff + c3_4 * c3_4 * inv * 0.9 + fluff * 0.2, 0.0, 1.0);
    }
    gl_FragColor = vec4(0.86, 0.94, 1.0, shape * vAlpha);
  }
`;

export class MobileChristmasScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onModeChange = callbacks.onModeChange || (() => {});
    this.onFocusChange = callbacks.onFocusChange || (() => {});
    this.onThemeChange = callbacks.onThemeChange || (() => {});

    this.mode = 'tree'; // 'tree' | 'scatter' | 'focus' | 'heart'
    this.scatterMorph = 0;
    this.targetScatterMorph = 0;
    this.heartMorph = 0;
    this.targetHeartMorph = 0;

    this.themeIndex = 0;
    this.curColors = {
      cCore: MOBILE_THEMES[0].cCore.clone(),
      cEdge: MOBILE_THEMES[0].cEdge.clone(),
      cRibbon: MOBILE_THEMES[0].cRibbon.clone(),
      cAccent: MOBILE_THEMES[0].cAccent.clone(),
      cFrost: MOBILE_THEMES[0].cFrost.clone(),
    };

    this.focusedIndex = 0;
    this.photoItems = [];
    this.cardBackTexture = createCardBackTexture();

    this.rotY = 0;
    this.targetRotY = 0;
    this.rotX = 0.06;
    this.targetRotX = 0.06;
    this.spinVelocity = 0;
    this.isTouching = false;

    // Pull-to-dismiss vertical drag offset in Focus mode
    this.focusDragY = 0;

    // Gyroscope 3D snow-globe parallax
    this.gyroX = 0;
    this.gyroY = 0;
    this.targetGyroX = 0;
    this.targetGyroY = 0;

    // Shake blizzard excitement boost (0..1)
    this.blizzard = 0;
    this.snowAccum = 0;
    this.landedSnowCount = 0;
    this.auroraEnabled = true;
    this.auroraOpacity = 1.0;

    this.cameraZ = this.computeIdealCameraZ();
    this.targetCameraZ = this.cameraZ;

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();
    this.clock = new THREE.Clock();
    this._lastRenderTime = 0;
    this._isHidden = document.hidden;

    // Zero-GC scratch objects
    this._invWorldQuat = new THREE.Quaternion();
    this._focusWorldPos = new THREE.Vector3();
    this._focusLocalPos = new THREE.Vector3();
    this._focusLocalQuat = new THREE.Quaternion();
    this._hoverPos = new THREE.Vector3();
    this._basePos = new THREE.Vector3();
    this._baseQuat = new THREE.Quaternion();
    this._scaleVec = new THREE.Vector3();

    this.initRenderer();
    this.initScene();
    this.buildStars();
    this.buildAurora();
    this.buildTreeParticles();
    this.buildLandedSnow();
    this.buildTreeStar();
    this.buildSnowflakes();
    this.bindResize();
    this.animate(0);
  }

  getPixelRatio() {
    return Math.min(window.devicePixelRatio || 1, 1.5);
  }

  computeIdealCameraZ() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    // Portrait phone screens pull camera slightly further back so full tree + star + snow frame cleanly!
    if (aspect < 0.62) return 23.5;
    if (aspect < 0.8) return 20.5;
    return 17.8;
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'default',
    });
    this.renderer.setPixelRatio(this.getPixelRatio());
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setClearColor(0x040814, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.container.appendChild(this.renderer.domElement);
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x040814, 0.012);

    this.camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 130);
    this.camera.position.set(0, 0.55, this.cameraZ);

    this.scene.add(new THREE.AmbientLight(0xdbeafe, 1.0));
    const keyLight = new THREE.DirectionalLight(0xffdfa0, 1.3);
    keyLight.position.set(3, 8, 6);
    this.scene.add(keyLight);

    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.photoGroup = new THREE.Group();
    this.worldGroup.add(this.photoGroup);
  }

  buildStars() {
    const count = 520;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 34 + Math.random() * 44;
      const t = Math.random() * Math.PI * 2;
      const p = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(p) * Math.cos(t);
      pos[i * 3 + 1] = r * Math.cos(p);
      pos[i * 3 + 2] = r * Math.sin(p) * Math.sin(t);
      const c = new THREE.Color().setHSL(0.58 + Math.random() * 0.1, 0.35, 0.78);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.bgStars = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.14, vertexColors: true, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.scene.add(this.bgStars);
  }

  buildAurora() {
    const arc = Math.PI * 0.56;
    const geo = new THREE.CylinderGeometry(35, 35, 16.5, 40, 1, true, Math.PI - arc * 0.5, arc);
    this.auroraMat = new THREE.ShaderMaterial({
      vertexShader: AURORA_VS,
      fragmentShader: AURORA_FS,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1.0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.auroraMesh = new THREE.Mesh(geo, this.auroraMat);
    this.auroraMesh.position.set(0, 11.4, 2.0);
    this.auroraMesh.rotation.x = 0.14;
    this.scene.add(this.auroraMesh);
  }

  buildTreeParticles() {
    const foliageCount = 4600;
    const garlandCount = 850;
    const ornamentCount = 280;
    const trunkCount = 170;
    const total = foliageCount + garlandCount + ornamentCount + trunkCount;

    const treePos = new Float32Array(total * 3);
    const scatterPos = new Float32Array(total * 3);
    const heartPos = new Float32Array(total * 3);
    const roles = new Float32Array(total);
    const sizes = new Float32Array(total);
    const phases = new Float32Array(total);
    const sparkles = new Float32Array(total);
    const hdrs = new Float32Array(total);

    const setAux = (idx) => {
      const sr = 5.2 + Math.random() * 9.5;
      const st = Math.random() * Math.PI * 2;
      const sp = Math.acos(2 * Math.random() - 1);
      scatterPos[idx * 3] = sr * Math.sin(sp) * Math.cos(st);
      scatterPos[idx * 3 + 1] = sr * Math.cos(sp) * 0.72;
      scatterPos[idx * 3 + 2] = sr * Math.sin(sp) * Math.sin(st);

      const ht = Math.random() * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(ht), 3);
      const hy = 13 * Math.cos(ht) - 5 * Math.cos(2 * ht) - 2 * Math.cos(3 * ht) - Math.cos(4 * ht);
      const shell = Math.pow(Math.random(), 0.35);
      const depth = (Math.random() - 0.5) * 4.0 * (1 - shell * 0.35) * Math.sqrt(Math.max(0.15, Math.abs(Math.sin(ht))));
      const sc = 0.24;
      heartPos[idx * 3] = hx * sc * (0.45 + 0.55 * shell);
      heartPos[idx * 3 + 1] = hy * sc * (0.45 + 0.55 * shell) + 0.5;
      heartPos[idx * 3 + 2] = depth * 0.65;
    };

    const TIERS = 7;
    const tierR = (hNorm) => {
      const cone = Math.pow(1.0 - hNorm, 0.92) * TREE_BASE_RADIUS;
      const tp = (hNorm * TIERS) % 1.0;
      return cone * (0.68 + 0.42 * Math.pow(1.0 - tp, 0.72));
    };

    let idx = 0;
    for (let i = 0; i < foliageCount; i++, idx++) {
      const hNorm = 1.0 - Math.pow(Math.random(), 0.62);
      const yBase = TREE_Y_OFFSET + 0.55 + hNorm * (TREE_HEIGHT - 0.55);
      const maxR = tierR(hNorm);
      const shell = Math.random() < 0.78 ? 0.68 + Math.pow(Math.random(), 0.45) * 0.32 : Math.random() * 0.68;
      const ang = Math.random() * Math.PI * 2;
      const lobes = Math.round(5 + (1 - hNorm) * 7);
      const r = maxR * shell * (0.9 + 0.14 * Math.cos(ang * lobes + Math.floor(hNorm * TIERS) * 1.1));
      const droop = shell * shell * (1 - hNorm) * 0.36;

      treePos[idx * 3] = Math.cos(ang) * r;
      treePos[idx * 3 + 1] = yBase - droop + (Math.random() - 0.5) * 0.14;
      treePos[idx * 3 + 2] = Math.sin(ang) * r;
      setAux(idx);

      if (shell > 0.94 && Math.random() > 0.62) {
        roles[idx] = 4.0; sizes[idx] = 0.16 + Math.random() * 0.14; sparkles[idx] = 0.45; hdrs[idx] = 0.95;
      } else {
        roles[idx] = shell; sizes[idx] = 0.17 + Math.random() * 0.16; sparkles[idx] = 0.0; hdrs[idx] = 0.62 + shell * 0.42;
      }
      phases[idx] = Math.random();
    }

    for (let i = 0; i < garlandCount; i++, idx++) {
      const hNorm = i / garlandCount;
      const y = TREE_Y_OFFSET + 0.65 + hNorm * (TREE_HEIGHT - 0.85);
      const ang = hNorm * Math.PI * 2 * 6.0;
      const r = tierR(hNorm) + 0.12 + (Math.random() - 0.5) * 0.12;
      treePos[idx * 3] = Math.cos(ang) * r;
      treePos[idx * 3 + 1] = y + (Math.random() - 0.5) * 0.1;
      treePos[idx * 3 + 2] = Math.sin(ang) * r;
      setAux(idx);
      roles[idx] = 2.0; sizes[idx] = 0.19 + Math.random() * 0.18; phases[idx] = hNorm;
      sparkles[idx] = Math.random() > 0.5 ? 0.85 : 0.3; hdrs[idx] = 1.25 + Math.random() * 0.4;
    }

    for (let i = 0; i < ornamentCount; i++, idx++) {
      const hNorm = 0.06 + (1.0 - Math.pow(Math.random(), 0.7)) * 0.88;
      const y = TREE_Y_OFFSET + 0.65 + hNorm * (TREE_HEIGHT - 0.9);
      const ang = Math.random() * Math.PI * 2;
      const r = tierR(hNorm) * (0.94 + Math.random() * 0.12);
      treePos[idx * 3] = Math.cos(ang) * r;
      treePos[idx * 3 + 1] = y;
      treePos[idx * 3 + 2] = Math.sin(ang) * r;
      setAux(idx);
      roles[idx] = i % 3 === 0 ? 2.0 : 3.0; sizes[idx] = 0.32 + Math.random() * 0.2;
      phases[idx] = Math.random(); sparkles[idx] = 1.0; hdrs[idx] = 1.45 + Math.random() * 0.4;
    }

    for (let i = 0; i < trunkCount; i++, idx++) {
      const th = Math.random();
      const y = TREE_Y_OFFSET - 0.32 + th * 1.25;
      const r = (0.45 - th * 0.12) * Math.pow(Math.random(), 0.35);
      const ang = Math.random() * Math.PI * 2;
      treePos[idx * 3] = Math.cos(ang) * r;
      treePos[idx * 3 + 1] = y;
      treePos[idx * 3 + 2] = Math.sin(ang) * r;
      setAux(idx);
      roles[idx] = 5.0; sizes[idx] = 0.2; phases[idx] = Math.random(); sparkles[idx] = 0; hdrs[idx] = 0.7;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(treePos, 3));
    geo.setAttribute('aScatterPos', new THREE.BufferAttribute(scatterPos, 3));
    geo.setAttribute('aHeartPos', new THREE.BufferAttribute(heartPos, 3));
    geo.setAttribute('aRole', new THREE.BufferAttribute(roles, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1));
    geo.setAttribute('aHDR', new THREE.BufferAttribute(hdrs, 1));

    const theme = MOBILE_THEMES[0];
    this.treeMaterial = new THREE.ShaderMaterial({
      vertexShader: TREE_VS,
      fragmentShader: TREE_FS,
      uniforms: {
        uTime: { value: 0 },
        uScatterMorph: { value: 0 },
        uHeartMorph: { value: 0 },
        uSnowAccum: { value: 0 },
        uBlizzard: { value: 0 },
        uPixelRatio: { value: this.getPixelRatio() },
        uColorCore: { value: theme.cCore.clone() },
        uColorEdge: { value: theme.cEdge.clone() },
        uColorRibbon: { value: theme.cRibbon.clone() },
        uColorAccent: { value: theme.cAccent.clone() },
        uColorFrost: { value: theme.cFrost.clone() },
      },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });

    this.treePoints = new THREE.Points(geo, this.treeMaterial);
    this.worldGroup.add(this.treePoints);
  }

  buildLandedSnow() {
    this._pileRes = 24;
    this._pileRange = 13.0;
    this._pileGrid = new Float32Array(this._pileRes * this._pileRes);
    this._landedPos = new Float32Array(MAX_LANDED_SNOW * 3);
    this._landedSizes = new Float32Array(MAX_LANDED_SNOW);
    this._landedPhases = new Float32Array(MAX_LANDED_SNOW);

    this.landedGeo = new THREE.BufferGeometry();
    this.landedGeo.setAttribute('position', new THREE.BufferAttribute(this._landedPos, 3));
    this.landedGeo.setAttribute('aSize', new THREE.BufferAttribute(this._landedSizes, 1));
    this.landedGeo.setAttribute('aPhase', new THREE.BufferAttribute(this._landedPhases, 1));
    this.landedGeo.setDrawRange(0, 0);

    this.landedMat = new THREE.ShaderMaterial({
      vertexShader: LANDED_SNOW_VS,
      fragmentShader: LANDED_SNOW_FS,
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 },
        uPixelRatio: { value: this.getPixelRatio() },
        uWarmGlow: { value: MOBILE_THEMES[0].cRibbon.clone() },
      },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });

    this.landedPoints = new THREE.Points(this.landedGeo, this.landedMat);
    this.landedPoints.frustumCulled = false;
    this.worldGroup.add(this.landedPoints);
  }

  buildTreeStar() {
    this.starGroup = new THREE.Group();
    this.starGroup.position.set(0, TREE_Y_OFFSET + TREE_HEIGHT + 0.34, 0);

    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.56 : 0.23;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 2 });
    geo.center();
    this.starMat = new THREE.MeshStandardMaterial({ color: 0xffe082, emissive: 0xf59e0b, emissiveIntensity: 1.5, metalness: 0.5, roughness: 0.2 });
    this.starMesh = new THREE.Mesh(geo, this.starMat);
    this.starGroup.add(this.starMesh);

    const c = document.createElement('canvas');
    c.width = 192; c.height = 192;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(96, 96, 4, 96, 96, 96);
    gr.addColorStop(0, 'rgba(255,244,195,0.82)');
    gr.addColorStop(0.3, 'rgba(251,191,36,0.36)');
    gr.addColorStop(1, 'rgba(251,191,36,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 192, 192);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    sprite.scale.set(2.6, 2.6, 1);
    this.starGroup.add(sprite);

    this.worldGroup.add(this.starGroup);
  }

  buildSnowflakes() {
    const count = 880;
    const pos = new Float32Array(count * 3);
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
    const range = topY - bottomY;

    for (let i = 0; i < count; i++) {
      const inZone = i < count * 0.68;
      const sx = inZone ? (Math.random() - 0.5) * 18 : (Math.random() - 0.5) * 32;
      const sy = bottomY + Math.random() * range;
      const sz = inZone ? (Math.random() - 0.5) * 18 : (Math.random() - 0.5) * 28;
      pos[i * 3] = sx; pos[i * 3 + 1] = sy; pos[i * 3 + 2] = sz;
      x0[i] = sx; y0[i] = sy; z0[i] = sz;
      lastCycle[i] = Math.floor(-(sy - bottomY) / range);

      const isCrys = i % 3 === 0 ? 1.0 : 0.0;
      crystals[i] = isCrys;
      sizes[i] = isCrys ? (0.28 + Math.random() * 0.26) : (0.16 + Math.random() * 0.2);
      speeds[i] = 0.55 + Math.random() * 1.1;
      phases[i] = Math.random() * Math.PI * 2;
    }

    this._snowMeta = { count, x0, y0, z0, sizes, speeds, phases, lastCycle };
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aCrystal', new THREE.BufferAttribute(crystals, 1));

    this.snowMat = new THREE.ShaderMaterial({
      vertexShader: SNOW_VS,
      fragmentShader: SNOW_FS,
      uniforms: { uTime: { value: 0 }, uBlizzard: { value: 0 }, uPixelRatio: { value: this.getPixelRatio() } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.scene.add(new THREE.Points(geo, this.snowMat));
  }

  createRoundedShape(w, h, r) {
    const hw = w * 0.5, hh = h * 0.5;
    const shape = new THREE.Shape();
    shape.absarc(hw - r, -hh + r, r, -Math.PI * 0.5, 0, false);
    shape.absarc(hw - r, hh - r, r, 0, Math.PI * 0.5, false);
    shape.absarc(-hw + r, hh - r, r, Math.PI * 0.5, Math.PI, false);
    shape.absarc(-hw + r, -hh + r, r, Math.PI, Math.PI * 1.5, false);
    shape.closePath();
    return shape;
  }

  createRoundedPlane(w, h, r) {
    const geo = new THREE.ShapeGeometry(this.createRoundedShape(w, h, r), 16);
    const p = geo.attributes.position;
    const uvs = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uvs[i * 2] = p.getX(i) / w + 0.5;
      uvs[i * 2 + 1] = p.getY(i) / h + 0.5;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return geo;
  }

  setPhotos(list) {
    this.photoItems.forEach((it) => {
      it.frontMesh.material.map?.dispose();
      it.frontMesh.material.dispose();
      it.backMesh.material.dispose();
      it.edgeMat.dispose();
    });
    while (this.photoGroup.children.length) this.photoGroup.remove(this.photoGroup.children[0]);
    this.photoItems = [];
    if (!list || !list.length) return;

    const count = list.length;
    const sf = count > 20 ? 0.84 : 0.96;
    const cardW = 1.32 * sf;
    const cardH = 1.65 * sf;
    const cornerR = cardW * (26 / 560);
    const depth = 0.012;

    const frontGeo = this.createRoundedPlane(cardW, cardH, cornerR);
    const backGeo = this.createRoundedPlane(cardW, cardH, cornerR);
    backGeo.rotateY(Math.PI);
    const rimGeo = new THREE.ExtrudeGeometry(this.createRoundedShape(cardW - 0.004, cardH - 0.004, cornerR - 0.002), { depth, bevelEnabled: false, curveSegments: 16 });
    rimGeo.translate(0, 0, -depth * 0.5);

    list.forEach((data, i) => {
      const holder = new THREE.Group();
      const edgeMat = new THREE.MeshBasicMaterial({ color: 0x334155, transparent: false, opacity: 1 });
      const backMat = new THREE.MeshBasicMaterial({ map: this.cardBackTexture, transparent: false, opacity: 1 });
      const frontMat = new THREE.MeshBasicMaterial({ map: data.texture, side: THREE.FrontSide, transparent: false, opacity: 1 });

      const frameMesh = new THREE.Mesh(rimGeo, edgeMat);
      frameMesh.userData = { photoIndex: i };
      const frontMesh = new THREE.Mesh(frontGeo, frontMat);
      frontMesh.position.z = depth * 0.5 + 0.002;
      frontMesh.userData = { photoIndex: i };
      const backMesh = new THREE.Mesh(backGeo, backMat);
      backMesh.position.z = -depth * 0.5 - 0.002;
      backMesh.userData = { photoIndex: i };

      holder.add(frameMesh, frontMesh, backMesh);

      const t = (i + 0.5) / (count + 0.5);
      const y = TREE_Y_OFFSET + 1.45 + t * (TREE_HEIGHT - 2.95);
      const hNorm = (y - TREE_Y_OFFSET) / TREE_HEIGHT;
      const coneR = Math.pow(1 - hNorm, 0.92) * TREE_BASE_RADIUS + 0.55;
      const ang = i * 2.39996;
      const treePos = new THREE.Vector3(Math.cos(ang) * coneR, y, Math.sin(ang) * coneR);
      const dummy = new THREE.Object3D();
      dummy.position.copy(treePos);
      dummy.lookAt(treePos.x * 2, treePos.y + 0.2, treePos.z * 2);
      const treeQuat = dummy.quaternion.clone();

      const rAng = (i / count) * Math.PI * 2;
      const rRad = 6.2 + (i % 3) * 1.45;
      const rY = ((i % 5) - 2.0) * 1.3;
      const scatterPos = new THREE.Vector3(Math.cos(rAng) * rRad, rY, Math.sin(rAng) * rRad);
      dummy.position.copy(scatterPos);
      dummy.lookAt(scatterPos.x * 2, scatterPos.y, scatterPos.z * 2);
      const scatterQuat = dummy.quaternion.clone();

      const hRad = 5.8;
      const heartOrbitPos = new THREE.Vector3(Math.cos(rAng) * hRad, Math.sin(rAng * 2) * 1.0, Math.sin(rAng) * hRad);
      dummy.position.copy(heartOrbitPos);
      dummy.lookAt(heartOrbitPos.x * 2, heartOrbitPos.y, heartOrbitPos.z * 2);
      const heartOrbitQuat = dummy.quaternion.clone();

      holder.position.copy(treePos);
      holder.quaternion.copy(treeQuat);
      this.photoGroup.add(holder);

      this.photoItems.push({
        index: i, title: data.title, subtitle: data.subtitle || '',
        group: holder, frontMesh, backMesh, edgeMat,
        treePos, treeQuat, scatterPos, scatterQuat, heartOrbitPos, heartOrbitQuat,
        phase: Math.random() * Math.PI * 2,
      });
    });

    this.focusedIndex = 0;
    this.notifyFocus();
  }

  // --- Public Controls for Mobile Touch / Sensor Controller ---

  setMode(newMode, specificIdx = null) {
    if (this.photoItems.length === 0 && newMode === 'focus') return;
    if (specificIdx !== null) {
      this.focusedIndex = ((specificIdx % this.photoItems.length) + this.photoItems.length) % this.photoItems.length;
    } else if (newMode === 'focus' && this.mode !== 'focus') {
      this.focusedIndex = this.findNearestPhotoIndex();
    }
    this.mode = newMode;
    this.focusDragY = 0;
    this.targetScatterMorph = (newMode === 'scatter' || newMode === 'focus') ? 1 : 0;
    this.targetHeartMorph = newMode === 'heart' ? 1 : 0;
    this.onModeChange(this.mode);
    this.notifyFocus();
  }

  stepPhoto(delta) {
    if (!this.photoItems.length) return;
    this.focusedIndex = (this.focusedIndex + delta + this.photoItems.length) % this.photoItems.length;
    if (this.mode !== 'focus') this.setMode('focus', this.focusedIndex);
    else this.notifyFocus();
  }

  pickRandomPhoto() {
    if (!this.photoItems.length) return;
    let next = Math.floor(Math.random() * this.photoItems.length);
    if (this.photoItems.length > 1 && next === this.focusedIndex) {
      next = (next + 1) % this.photoItems.length;
    }
    this.triggerBlizzard(0.9);
    this.setMode('focus', next);
  }

  triggerBlizzard(power = 1.0) {
    this.blizzard = Math.min(1.0, Math.max(this.blizzard, power));
    this.spinVelocity += 1.6;
  }

  cycleTheme() {
    this.themeIndex = (this.themeIndex + 1) % MOBILE_THEMES.length;
    const t = MOBILE_THEMES[this.themeIndex];
    this.onThemeChange({ index: this.themeIndex, name: t.name });
    return t;
  }

  toggleAurora() {
    this.auroraEnabled = !this.auroraEnabled;
    return this.auroraEnabled;
  }

  setGyroParallax(nx, ny) {
    this.targetGyroX = THREE.MathUtils.clamp(nx, -1, 1);
    this.targetGyroY = THREE.MathUtils.clamp(ny, -1, 1);
  }

  setFocusDragOffset(dy) {
    this.focusDragY = Math.max(0, dy);
  }

  hitTestPhoto(clientX, clientY) {
    this.pointerNDC.x = (clientX / window.innerWidth) * 2 - 1;
    this.pointerNDC.y = -(clientY / window.innerHeight) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.photoGroup.children, true);
    if (hits.length > 0 && typeof hits[0].object.userData.photoIndex === 'number') {
      return hits[0].object.userData.photoIndex;
    }
    return -1;
  }

  findNearestPhotoIndex() {
    let best = 0, bestD = Infinity;
    const wp = new THREE.Vector3();
    this.photoItems.forEach((it, idx) => {
      it.group.getWorldPosition(wp);
      const d = wp.distanceTo(this.camera.position);
      if (d < bestD) { bestD = d; best = idx; }
    });
    return best;
  }

  notifyFocus() {
    const it = this.photoItems[this.focusedIndex];
    this.onFocusChange({
      active: this.mode === 'focus',
      index: this.focusedIndex,
      total: this.photoItems.length,
      title: it ? it.title : '',
      subtitle: it ? it.subtitle : '',
    });
  }

  updateSnowLanding(elapsed) {
    if (this.landedSnowCount >= MAX_LANDED_SNOW || !this._snowMeta) return;
    const topY = 14.5, bottomY = GROUND_Y, fallRange = topY - bottomY;
    const m = this._snowMeta;
    let added = false;
    const res = this._pileRes, range = this._pileRange;

    for (let i = 0; i < m.count; i++) {
      if (this.landedSnowCount >= MAX_LANDED_SNOW) break;
      const cycles = Math.floor((elapsed * m.speeds[i] - (m.y0[i] - bottomY)) / fallRange);
      if (cycles > m.lastCycle[i]) {
        m.lastCycle[i] = cycles;
        const wx = m.x0[i] + Math.sin(elapsed * 0.4 + m.phases[i]) * 0.85;
        const wz = m.z0[i] + Math.cos(elapsed * 0.34 + m.phases[i] * 1.3) * 0.85;
        const cs = Math.cos(-this.rotY), sn = Math.sin(-this.rotY);
        const lx = wx * cs - wz * sn, lz = wx * sn + wz * cs;
        const dist = Math.hypot(lx, lz);
        if (dist > 13.5) continue;

        const gx = Math.max(0, Math.min(res - 1, Math.floor(((lx + range) / (range * 2)) * res)));
        const gz = Math.max(0, Math.min(res - 1, Math.floor(((lz + range) / (range * 2)) * res)));
        const ci = gz * res + gx;
        const cap = MAX_PILE_HEIGHT * Math.max(0.28, 1.0 - (dist / 14.2) * 0.72);
        const nh = Math.min(cap, this._pileGrid[ci] + 0.045);
        this._pileGrid[ci] = nh;

        const k = this.landedSnowCount;
        this._landedPos[k * 3] = lx;
        this._landedPos[k * 3 + 1] = GROUND_Y + nh;
        this._landedPos[k * 3 + 2] = lz;
        this._landedSizes[k] = Math.max(0.16, Math.min(0.34, m.sizes[i] * 0.9));
        this._landedPhases[k] = Math.random();
        this.landedSnowCount++;
        added = true;
      }
    }

    if (added) {
      this.landedGeo.attributes.position.needsUpdate = true;
      this.landedGeo.attributes.aSize.needsUpdate = true;
      this.landedGeo.attributes.aPhase.needsUpdate = true;
      this.landedGeo.setDrawRange(0, this.landedSnowCount);
      this.snowAccum = this.landedSnowCount / MAX_LANDED_SNOW;
    }
  }

  bindResize() {
    document.addEventListener('visibilitychange', () => {
      this._isHidden = document.hidden;
      if (!this._isHidden) this.clock.getDelta();
    });

    window.addEventListener('resize', () => {
      const pr = this.getPixelRatio();
      this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.targetCameraZ = this.computeIdealCameraZ();
      this.treeMaterial.uniforms.uPixelRatio.value = pr;
      this.snowMat.uniforms.uPixelRatio.value = pr;
      this.landedMat.uniforms.uPixelRatio.value = pr;
    });
  }

  animate(now = 0) {
    requestAnimationFrame((t) => this.animate(t));
    if (this._isHidden) return;

    const targetFps = (this.isTouching || this.blizzard > 0.05) ? 56 : 34;
    if (now - this._lastRenderTime < (1000 / targetFps) - 1) return;
    this._lastRenderTime = now;

    const delta = Math.min(this.clock.getDelta(), 0.06);
    const elapsed = this.clock.getElapsedTime();

    const ml = 1 - Math.exp(-3.5 * delta);
    this.scatterMorph = THREE.MathUtils.lerp(this.scatterMorph, this.targetScatterMorph, ml);
    this.heartMorph = THREE.MathUtils.lerp(this.heartMorph, this.targetHeartMorph, ml);
    this.blizzard *= Math.exp(-1.15 * delta);

    const theme = MOBILE_THEMES[this.themeIndex];
    const cl = 1 - Math.exp(-3.5 * delta);
    this.curColors.cCore.lerp(theme.cCore, cl);
    this.curColors.cEdge.lerp(theme.cEdge, cl);
    this.curColors.cRibbon.lerp(theme.cRibbon, cl);
    this.curColors.cAccent.lerp(theme.cAccent, cl);
    this.curColors.cFrost.lerp(theme.cFrost, cl);

    this.updateSnowLanding(elapsed);

    const u = this.treeMaterial.uniforms;
    u.uTime.value = elapsed;
    u.uScatterMorph.value = this.scatterMorph;
    u.uHeartMorph.value = this.heartMorph;
    u.uSnowAccum.value = this.snowAccum;
    u.uBlizzard.value = this.blizzard;
    u.uColorCore.value.copy(this.curColors.cCore);
    u.uColorEdge.value.copy(this.curColors.cEdge);
    u.uColorRibbon.value.copy(this.curColors.cRibbon);
    u.uColorAccent.value.copy(this.curColors.cAccent);
    u.uColorFrost.value.copy(this.curColors.cFrost);

    this.starMat.color.lerp(theme.starColor, cl);
    this.starMat.emissive.lerp(theme.starEmissive, cl);

    const activeMorph = Math.max(this.scatterMorph, this.heartMorph);
    this.landedMat.uniforms.uTime.value = elapsed;
    this.landedMat.uniforms.uMorph.value = activeMorph;
    this.landedMat.uniforms.uWarmGlow.value.lerp(theme.cRibbon, cl);

    this.snowMat.uniforms.uTime.value = elapsed;
    this.snowMat.uniforms.uBlizzard.value = this.blizzard;

    const targetAurora = this.auroraEnabled ? 1.0 : 0.0;
    this.auroraOpacity = THREE.MathUtils.lerp(this.auroraOpacity, targetAurora, 1 - Math.exp(-4.5 * delta));
    this.auroraMesh.visible = this.auroraOpacity > 0.005;
    if (this.auroraMesh.visible) {
      this.auroraMat.uniforms.uTime.value = elapsed;
      this.auroraMat.uniforms.uOpacity.value = this.auroraOpacity;
    }

    // Smooth inertial spin + gentle idle auto-rotation
    if (Math.abs(this.spinVelocity) > 0.004) {
      this.targetRotY += this.spinVelocity * delta;
      this.spinVelocity *= Math.exp(-3.4 * delta);
    }
    if (!this.isTouching) {
      this.targetRotY += (this.mode === 'focus' ? 0.04 : 0.14) * delta;
    }

    this.rotY = THREE.MathUtils.lerp(this.rotY, this.targetRotY, 1 - Math.exp(-7.0 * delta));
    this.rotX = THREE.MathUtils.lerp(this.rotX, this.targetRotX, 1 - Math.exp(-7.0 * delta));
    this.worldGroup.rotation.y = this.rotY;
    this.worldGroup.rotation.x = this.rotX;

    // Smooth Gyroscope 3D Snow-Globe Parallax
    this.gyroX = THREE.MathUtils.lerp(this.gyroX, this.targetGyroX, 1 - Math.exp(-4.0 * delta));
    this.gyroY = THREE.MathUtils.lerp(this.gyroY, this.targetGyroY, 1 - Math.exp(-4.0 * delta));
    this.cameraZ = THREE.MathUtils.lerp(this.cameraZ, this.targetCameraZ, 1 - Math.exp(-6.0 * delta));
    this.camera.position.set(this.gyroX * 1.15, 0.55 + this.gyroY * 0.75, this.cameraZ);
    this.camera.lookAt(0, 0.15, 0);

    // Top star animation
    this.starMesh.rotation.y = elapsed * 0.85;
    const starVis = Math.max(0.01, 1.0 - Math.max(this.scatterMorph * 0.72, this.heartMorph * 0.98));
    this.starGroup.scale.setScalar(starVis * (1 + 0.07 * Math.sin(elapsed * 2.6)));
    this.bgStars.rotation.y = elapsed * 0.01;

    this.updatePhotos(elapsed, delta);
    this.renderer.render(this.scene, this.camera);
  }

  updatePhotos(elapsed, delta) {
    if (!this.photoItems.length) return;
    const lf = 1 - Math.exp(-5.8 * delta);
    this._invWorldQuat.copy(this.worldGroup.quaternion).invert();

    // Adapt focused card distance cleanly to portrait vs landscape screens
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const focusDist = aspect < 0.7 ? 6.2 : 5.1;
    const pullY = -this.focusDragY * 0.012;
    this._focusWorldPos.set(this.gyroX * 0.4, 0.55 + pullY, this.cameraZ - focusDist);
    this._focusLocalPos.copy(this._focusWorldPos);
    this.worldGroup.worldToLocal(this._focusLocalPos);
    this._focusLocalQuat.copy(this._invWorldQuat).multiply(this.camera.quaternion);

    const hasHeart = this.heartMorph > 0.001;
    const activeMorph = Math.max(this.scatterMorph, this.heartMorph);
    const bobAmp = THREE.MathUtils.lerp(0.05, 0.22, activeMorph);
    const bgScale = this.mode === 'focus' ? 0.62 : this.mode === 'heart' ? 0.85 : THREE.MathUtils.lerp(0.68, 1.1, this.scatterMorph);
    const bgOp = this.mode === 'focus' ? 0.22 : 1.0;

    for (let i = 0; i < this.photoItems.length; i++) {
      const it = this.photoItems[i];
      const isFocused = this.mode === 'focus' && it.index === this.focusedIndex;

      if (isFocused) {
        this._hoverPos.copy(this._focusLocalPos);
        this._hoverPos.y += Math.sin(elapsed * 1.4) * 0.04;
        it.group.position.lerp(this._hoverPos, lf * 1.4);
        it.group.quaternion.slerp(this._focusLocalQuat, lf * 1.4);
        const s = Math.max(1.2, (aspect < 0.7 ? 1.85 : 1.75) * (1 - Math.min(0.25, this.focusDragY / 420)));
        this._scaleVec.set(s, s, s);
        it.group.scale.lerp(this._scaleVec, lf * 1.4);

        const op = THREE.MathUtils.lerp(it.frontMesh.material.opacity, 1.0, lf * 1.5);
        const tr = op < 0.985;
        it.frontMesh.material.opacity = op; it.backMesh.material.opacity = op; it.edgeMat.opacity = op;
        if (it.frontMesh.material.transparent !== tr) {
          it.frontMesh.material.transparent = tr; it.backMesh.material.transparent = tr; it.edgeMat.transparent = tr;
        }
      } else {
        this._basePos.lerpVectors(it.treePos, it.scatterPos, this.scatterMorph);
        if (hasHeart) this._basePos.lerp(it.heartOrbitPos, this.heartMorph);
        this._basePos.y += Math.sin(elapsed * 1.3 + it.phase) * bobAmp;

        this._baseQuat.slerpQuaternions(it.treeQuat, it.scatterQuat, this.scatterMorph);
        if (hasHeart) this._baseQuat.slerp(it.heartOrbitQuat, this.heartMorph);

        it.group.position.lerp(this._basePos, lf);
        it.group.quaternion.slerp(this._baseQuat, lf);
        this._scaleVec.set(bgScale, bgScale, bgScale);
        it.group.scale.lerp(this._scaleVec, lf);

        const op = THREE.MathUtils.lerp(it.frontMesh.material.opacity, bgOp, lf);
        const tr = op < 0.985;
        it.frontMesh.material.opacity = op; it.backMesh.material.opacity = op; it.edgeMat.opacity = op;
        if (it.frontMesh.material.transparent !== tr) {
          it.frontMesh.material.transparent = tr; it.backMesh.material.transparent = tr; it.edgeMat.transparent = tr;
        }
      }
    }
  }
}
