import * as THREE from 'three';
import type { CargoSkinId, CargoType, PlayerSlot, RouteThemeId, Vec3Tuple, WeatherStage } from '../types/game';
import type { PlatformKind } from './routeGenerator';
import { CARGO_PROFILES } from '../data/routes';
import type { VerletNode, VerletRopeChains } from './cargoPhysics';
import {
  addAnimeOutline,
  applyAnimeRimShader,
  getAnimeOutlineMaterial,
  getToonGradientTexture,
} from './toonMaterials';

export interface SurfaceParticleStyle {
  colors: [string, string, string];
  gravity: number;
  lift: number;
  drag: number;
}

const SURFACE_STYLE_PUDDLE: SurfaceParticleStyle = {
  colors: ['#6b4423', '#38bdf8', '#8b5e34'],
  gravity: 6.4,
  lift: 1.55,
  drag: 0.9,
};
const SURFACE_STYLE_ICE: SurfaceParticleStyle = {
  colors: ['#e0f2fe', '#7dd3fc', '#ffffff'],
  gravity: 1.2,
  lift: 0.7,
  drag: 0.94,
};
const SURFACE_STYLE_RUNE: SurfaceParticleStyle = {
  colors: ['#5eead4', '#a78bfa', '#38bdf8'],
  gravity: -0.4,
  lift: 1.05,
  drag: 0.93,
};
const SURFACE_STYLE_SAND: SurfaceParticleStyle = {
  colors: ['#f5d08a', '#d97706', '#fde68a'],
  gravity: 2.3,
  lift: 0.85,
  drag: 0.91,
};
const SURFACE_STYLE_AUTUMN: SurfaceParticleStyle = {
  colors: ['#d9a773', '#fb923c', '#a3e635'],
  gravity: 1.7,
  lift: 0.78,
  drag: 0.92,
};
const SURFACE_STYLE_RAIN: SurfaceParticleStyle = {
  colors: ['#64748b', '#93c5fd', '#78563a'],
  gravity: 5.0,
  lift: 1.2,
  drag: 0.9,
};
const SURFACE_STYLE_DEFAULT: SurfaceParticleStyle = {
  colors: ['#e7d7bd', '#cbd5e1', '#f1e3cc'],
  gravity: 1.8,
  lift: 0.75,
  drag: 0.92,
};

export function resolveSurfaceParticleStyle(
  surfaceKind?: PlatformKind | null,
  biomeId?: RouteThemeId,
): SurfaceParticleStyle {
  if (surfaceKind === 'puddle') return SURFACE_STYLE_PUDDLE;
  if (surfaceKind === 'ice') return SURFACE_STYLE_ICE;
  if (surfaceKind === 'rune' || surfaceKind === 'arch_bridge') {
    if (biomeId === 'snow') return SURFACE_STYLE_ICE;
    if (biomeId === 'floating_ruins' || biomeId === 'rune_bridge' || biomeId === 'magic_forest') {
      return SURFACE_STYLE_RUNE;
    }
  }
  if (surfaceKind === 'rock_step' || surfaceKind === 'stone_pillar' || surfaceKind === 'winding_ridge') {
    return biomeId === 'snow' ? SURFACE_STYLE_ICE : SURFACE_STYLE_SAND;
  }
  if (biomeId === 'rain') return SURFACE_STYLE_RAIN;
  if (biomeId === 'snow') return SURFACE_STYLE_ICE;
  if (biomeId === 'summer') return SURFACE_STYLE_SAND;
  if (biomeId === 'floating_ruins' || biomeId === 'rune_bridge' || biomeId === 'magic_forest') {
    return SURFACE_STYLE_RUNE;
  }
  if (surfaceKind === 'felt' || surfaceKind === 'gingham' || biomeId === 'autumn') {
    return SURFACE_STYLE_AUTUMN;
  }
  return SURFACE_STYLE_DEFAULT;
}

export interface CargoRig {
  root: THREE.Group;
  meshGroup: THREE.Group;
  indicatorRing: THREE.Mesh;
  indicatorMat: THREE.MeshBasicMaterial;
  setCrackStage: (stage: 0 | 1 | 2 | 3) => void;
  setStressVisual: (stressRatio: number, integrity: number, elapsed: number) => void;
  setBiomeAmbient: (
    biomeId: RouteThemeId,
    stage: WeatherStage,
    eventIntensity: number,
    dt: number,
  ) => void;
  updateTaliGlow: (
    carriers: { slot: PlayerSlot; pos: Vec3Tuple }[],
    cargoPos: Vec3Tuple,
    inIdealRange: boolean,
    beatPulse: number,
    beatPhase: number,
    elapsed: number,
    dt: number,
    pixelRatio: number,
  ) => void;
  updateIndicator: (stressRatio: number, isBracing: boolean, elapsed: number) => void;
  updateTether: (
    p1Pos: { x: number; y: number; z: number },
    p2Pos: { x: number; y: number; z: number },
    cargoPos: { x: number; y: number; z: number },
    isRescueActive: boolean,
    showCarrierTether?: boolean,
    verletChains?: VerletRopeChains,
  ) => void;
  updateMultiTether: (
    carriers: { slot: PlayerSlot; pos: Vec3Tuple }[],
    cargoPos: Vec3Tuple,
    isRescueActive: boolean,
    showCarrierTether?: boolean,
    verletChains?: VerletRopeChains,
  ) => void;
  emitDustBurst: (count: number, surfaceKind?: PlatformKind | null, biomeId?: RouteThemeId) => void;
  emitSparkleBurst: (count: number) => void;
  emitCrackBurst: (count: number, scaleMult?: number) => void;
  updateParticles: (
    dt: number,
    cargoPos: { x: number; y: number; z: number },
    integrity: number,
    stressRatio: number,
    speed: number,
    isBracing: boolean,
    surfaceKind?: PlatformKind | null,
    biomeId?: RouteThemeId,
  ) => void;
  updateSecondaryMotion: (
    springPitch: number,
    springRoll: number,
    stressRatio: number,
    isBracing: boolean,
    elapsed: number,
  ) => void;
  dispose: () => void;
}

const _tStart = new THREE.Vector3();
const _tEnd = new THREE.Vector3();
const _tDir = new THREE.Vector3();
const _tMid = new THREE.Vector3();
const _tUp = new THREE.Vector3(0, 1, 0);
const _tQuat = new THREE.Quaternion();

function drawGlassCrackTexture(
  canvas: HTMLCanvasElement,
  stage: 0 | 1 | 2 | 3,
  skinId: CargoSkinId,
) {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Skin-specific glass reflection sheen
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  if (skinId === 'gold_plate') {
    grad.addColorStop(0, 'rgba(254, 240, 138, 0.48)');
    grad.addColorStop(0.5, 'rgba(245, 158, 11, 0.25)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.5)');
  } else if (skinId === 'festive_gift') {
    grad.addColorStop(0, 'rgba(251, 113, 133, 0.42)');
    grad.addColorStop(0.5, 'rgba(253, 224, 71, 0.28)');
    grad.addColorStop(1, 'rgba(52, 211, 153, 0.42)');
  } else if (skinId === 'crystal_prism') {
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.46)');
    grad.addColorStop(0.5, 'rgba(192, 132, 252, 0.35)');
    grad.addColorStop(1, 'rgba(244, 114, 182, 0.44)');
  } else if (skinId === 'rune_forged') {
    grad.addColorStop(0, 'rgba(45, 212, 191, 0.42)');
    grad.addColorStop(0.5, 'rgba(20, 184, 166, 0.22)');
    grad.addColorStop(1, 'rgba(153, 246, 228, 0.45)');
  } else {
    grad.addColorStop(0, 'rgba(224, 242, 254, 0.38)');
    grad.addColorStop(0.5, 'rgba(125, 211, 252, 0.22)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.42)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (skinId === 'festive_gift') {
    ctx.fillStyle = 'rgba(225, 29, 72, 0.35)';
    for (let x = 24; x < 256; x += 48) {
      for (let y = 24; y < 256; y += 48) {
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (skinId === 'rune_forged') {
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, 220, 220);
    ctx.beginPath();
    ctx.arc(128, 128, 44, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (stage === 0) return;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.lineWidth = stage >= 2 ? 3 : 2;
  ctx.lineCap = 'round';

  const fractures = [
    [
      [40, 20],
      [90, 75],
      [140, 62],
      [185, 118],
    ],
    [
      [215, 25],
      [172, 88],
      [198, 145],
      [140, 195],
    ],
    [
      [35, 190],
      [95, 152],
      [126, 215],
      [210, 228],
    ],
  ];

  for (let s = 0; s < stage; s++) {
    const pts = fractures[s];
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.stroke();
  }
}

type CargoDecalKind = 'crack' | 'tape' | 'dent';

interface CargoDecalSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  kind: CargoDecalKind;
  integrityThreshold: number;
  baseScale: number;
  popMix: number;
}

function createDamageDecalTexture(kind: CargoDecalKind, variant: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  if (kind === 'crack') {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Crisp dark outer fissure + subtle bright fracture edge
    ctx.strokeStyle = 'rgba(24, 24, 38, 0.94)';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    if (variant % 2 === 0) {
      ctx.moveTo(16, 24);
      ctx.lineTo(48, 54);
      ctx.lineTo(66, 48);
      ctx.lineTo(106, 98);
      ctx.moveTo(52, 52);
      ctx.lineTo(36, 94);
      ctx.moveTo(76, 62);
      ctx.lineTo(108, 40);
    } else {
      ctx.moveTo(22, 98);
      ctx.lineTo(54, 68);
      ctx.lineTo(74, 78);
      ctx.lineTo(110, 26);
      ctx.moveTo(56, 66);
      ctx.lineTo(42, 22);
      ctx.moveTo(76, 76);
      ctx.lineTo(104, 102);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (kind === 'tape') {
    const drawStrip = (angleRad: number, w: number, h: number, tint: string) => {
      ctx.save();
      ctx.translate(64, 64);
      ctx.rotate(angleRad);
      // Soft drop shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(-w * 0.5 + 3, -h * 0.5 + 4, w, h);
      // Tape strip body
      ctx.fillStyle = tint;
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      // Serrated adhesive ends + highlight rib
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(-w * 0.44, -h * 0.25, w * 0.88, h * 0.22);
      ctx.restore();
    };
    if (variant % 2 === 0) {
      drawStrip(-0.58, 92, 24, '#e9c46a');
      drawStrip(0.56, 86, 22, '#f4d58d');
    } else {
      drawStrip(0.24, 96, 26, '#e9c46a');
      drawStrip(-0.42, 72, 20, '#f3d285');
    }
  } else {
    // Stylized concave dent / impact scuff bruise
    const rx = variant % 2 === 0 ? 40 : 34;
    const ry = variant % 2 === 0 ? 30 : 38;
    ctx.save();
    ctx.translate(64, 64);
    ctx.rotate(variant % 2 === 0 ? -0.25 : 0.32);

    const grad = ctx.createRadialGradient(-4, -4, 4, 0, 0, 44);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.86)');
    grad.addColorStop(0.55, 'rgba(51, 65, 85, 0.62)');
    grad.addColorStop(0.85, 'rgba(148, 163, 184, 0.28)');
    grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rim crease highlight on lower-right lip
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(3, 3, rx * 0.84, ry * 0.82, 0, 0.15, Math.PI * 0.95);
    ctx.stroke();

    // Scuff scratch marks radiating from dent
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.72)';
    ctx.lineWidth = 2.5;
    for (let s = -1; s <= 1; s++) {
      ctx.beginPath();
      ctx.moveTo(s * 11, -ry * 0.45);
      ctx.lineTo(s * 14 + 5, ry * 0.42);
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSurfaceTexture(skinId: CargoSkinId): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  if (skinId === 'festive_gift') {
    ctx.fillStyle = '#be123c';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#fb7185';
    for (let i = -32; i < 288; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 14, 0);
      ctx.lineTo(i - 22, 128);
      ctx.lineTo(i - 36, 128);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#fde047';
    ctx.fillRect(0, 52, 256, 24);
  } else if (skinId === 'gold_plate') {
    const g = ctx.createLinearGradient(0, 0, 256, 128);
    g.addColorStop(0, '#d97706');
    g.addColorStop(0.5, '#fde047');
    g.addColorStop(1, '#b45309');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, 240, 112);
  } else if (skinId === 'crystal_prism') {
    const g = ctx.createLinearGradient(0, 0, 256, 128);
    g.addColorStop(0, '#0284c7');
    g.addColorStop(0.5, '#8b5cf6');
    g.addColorStop(1, '#38bdf8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 2;
    for (let x = 0; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 28, 128);
      ctx.stroke();
    }
  } else if (skinId === 'rune_forged') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, 244, 116);
    for (let x = 28; x < 240; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 34);
      ctx.lineTo(x + 14, 64);
      ctx.lineTo(x, 94);
      ctx.lineTo(x - 14, 64);
      ctx.closePath();
      ctx.stroke();
    }
  } else if (skinId === 'royal_mahogany') {
    ctx.fillStyle = '#5c1d0c';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#3b0d05';
    ctx.lineWidth = 3;
    for (let y = 8; y < 128; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(85, y + (y % 28 === 0 ? 5 : -5), 170, y - 4, 256, y + 2);
      ctx.stroke();
    }
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 120);
  } else {
    ctx.fillStyle = '#b4692e';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#7c3f16';
    ctx.lineWidth = 3;
    for (let y = 8; y < 128; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(85, y + (y % 28 === 0 ? 5 : -5), 170, y - 4, 256, y + 2);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRopeBraidTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d9b073';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#8b5e34';
  ctx.lineWidth = 7;
  for (let i = -128; i < 256; i += 22) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
  }
  ctx.strokeStyle = '#f5d7a3';
  ctx.lineWidth = 3;
  for (let i = -128; i < 256; i += 22) {
    ctx.beginPath();
    ctx.moveTo(i + 5, 0);
    ctx.lineTo(i + 133, 128);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

interface CargoFractureUniforms {
  uStressRatio: { value: number };
  uIntegrityRatio: { value: number };
  uFractureTime: { value: number };
  uBiomeKind: { value: number };
  uBiomeMix: { value: number };
}

/**
 * Chains a procedural Voronoi-crack 'Fracture Overlay', real-time stress desaturation,
 * and biome-specific surface interaction shader (ice frost, fantasy iridescence, wet rain sheen,
 * warm summer glint) onto MeshToonMaterial after applyAnimeRimShader.
 */
function applyCargoFractureShader<T extends THREE.Material>(
  material: T,
  uniforms: CargoFractureUniforms,
  crackStrength = 1.0,
): T {
  const prevOnBeforeCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey;

  material.customProgramCacheKey = () =>
    `${prevCacheKey ? prevCacheKey.call(material) : 'base'}|cargo_fracture_biome_${crackStrength.toFixed(2)}`;

  material.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) {
      prevOnBeforeCompile.call(material, shader, renderer);
    }
    shader.uniforms.uStressRatio = uniforms.uStressRatio;
    shader.uniforms.uIntegrityRatio = uniforms.uIntegrityRatio;
    shader.uniforms.uFractureTime = uniforms.uFractureTime;
    shader.uniforms.uBiomeKind = uniforms.uBiomeKind;
    shader.uniforms.uBiomeMix = uniforms.uBiomeMix;
    shader.uniforms.uCrackStrength = { value: crackStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vCargoFracturePos;
varying vec3 vCargoNormalObj;
`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vCargoFracturePos = position;
vCargoNormalObj = normalize(normal);
`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uStressRatio;
uniform float uIntegrityRatio;
uniform float uFractureTime;
uniform float uBiomeKind;
uniform float uBiomeMix;
uniform float uCrackStrength;
varying vec3 vCargoFracturePos;
varying vec3 vCargoNormalObj;

vec2 cargoFracHash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453123);
}

// Returns distance to nearest Voronoi cell border (near 0 along sharp cracks)
float cargoFracVoronoiEdge(vec2 x) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  vec2 mg = vec2(0.0);
  vec2 mr = vec2(0.0);
  float md = 8.0;

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = cargoFracHash2(n + g);
      vec2 r = g + (0.18 + 0.64 * o) - f;
      float d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
      }
    }
  }

  float edgeDist = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 o = cargoFracHash2(n + g);
      vec2 r = g + (0.18 + 0.64 * o) - f;
      if (dot(mr - r, mr - r) > 0.00001) {
        edgeDist = min(edgeDist, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    }
  }
  return edgeDist;
}
`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float cfStress = clamp(uStressRatio, 0.0, 1.25);
float cfDamage = clamp(1.0 - uIntegrityRatio, 0.0, 1.0);

// 1) Dynamic De-saturation: turns vibrant cargo dull/weathered as stressRatio climbs
float cfDesat = clamp(smoothstep(0.10, 0.96, cfStress) * 0.74 + cfDamage * 0.44, 0.0, 0.86);
float cfLuma = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
vec3 cfDull = vec3(cfLuma * 0.86);
outgoingLight = mix(outgoingLight, cfDull, cfDesat);

// 1b) Biome-Specific Ambient Surface Interaction (Frost / Arcane Shimmer / Rain Sheen / Heat Glint)
float cfBMix = clamp(uBiomeMix, 0.0, 1.0);
if (cfBMix > 0.02 && uBiomeKind > 0.5) {
  float topMask = smoothstep(-0.15, 0.72, vCargoNormalObj.y);
  if (uBiomeKind < 1.5) {
    // Snow / Frozen glaze: icy frost coat + sparkling snow facets on upper & rim surfaces
    float frostVor = cargoFracVoronoiEdge(vCargoFracturePos.xz * 4.4 + vCargoFracturePos.y * 2.1);
    float crystalSpark = pow(max(0.0, sin(vCargoFracturePos.x * 16.0 + uFractureTime * 3.1) * cos(vCargoFracturePos.z * 16.0 - uFractureTime * 2.4)), 6.0);
    float frostMask = clamp((0.26 + topMask * 0.48 + (1.0 - smoothstep(0.0, 0.18, frostVor)) * 0.24) * cfBMix, 0.0, 0.78);
    outgoingLight = mix(outgoingLight, vec3(0.84, 0.95, 1.0), frostMask * 0.68);
    outgoingLight += vec3(0.58, 0.86, 1.0) * (crystalSpark * 0.42 + topMask * 0.14) * cfBMix;
  } else if (uBiomeKind < 2.5) {
    // Fantasy Arcane Biomes (floating_ruins / rune_bridge / magic_forest): iridescent magic shimmer
    float wave = sin(vCargoFracturePos.x * 4.8 + vCargoFracturePos.y * 5.2 - uFractureTime * 3.6);
    float shimmer = smoothstep(0.35, 0.98, wave * 0.5 + 0.5);
    vec3 arcaneA = vec3(0.32, 0.94, 0.85);
    vec3 arcaneB = vec3(0.76, 0.48, 0.98);
    vec3 arcaneCol = mix(arcaneA, arcaneB, 0.5 + 0.5 * sin(uFractureTime * 2.2 + vCargoFracturePos.z * 3.5));
    float glint = pow(max(0.0, sin(vCargoFracturePos.x * 13.0 + uFractureTime * 4.5) * sin(vCargoFracturePos.y * 13.0 + uFractureTime * 3.8)), 8.0);
    outgoingLight += arcaneCol * (0.12 + shimmer * 0.22 + glint * 0.55) * cfBMix;
  } else if (uBiomeKind < 3.5) {
    // Rain / Storm: cool wet sheen & specular rain-streak glints
    float streak = smoothstep(0.65, 0.98, sin(vCargoFracturePos.x * 9.0 + vCargoFracturePos.y * 14.0 + uFractureTime * 8.5));
    outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.82, 0.90, 1.02), 0.34 * cfBMix);
    outgoingLight += vec3(0.55, 0.78, 1.0) * (topMask * 0.16 + streak * 0.26) * cfBMix;
  } else {
    // Summer / Autumn warmth: crisp golden sun-rim sparkle
    float warmGlint = smoothstep(0.55, 0.98, sin(vCargoFracturePos.x * 6.0 - uFractureTime * 2.8));
    outgoingLight += vec3(1.0, 0.78, 0.36) * (0.10 + warmGlint * 0.16) * cfBMix;
  }
}

// 2) Procedural Hairline Fracture Overlay scaled by stressRatio + integrity loss
float cfCrackLoad = clamp(max(smoothstep(0.14, 0.96, cfStress), cfDamage * 1.12), 0.0, 1.0);
if (cfCrackLoad > 0.02 && uCrackStrength > 0.01) {
  vec2 pPrimary = vCargoFracturePos.xy * 3.1 + vec2(vCargoFracturePos.z * 2.4, -vCargoFracturePos.z * 1.9);
  vec2 pSecondary = vCargoFracturePos.zy * 5.6 + vec2(-vCargoFracturePos.x * 2.7, vCargoFracturePos.x * 2.1);

  float e1 = cargoFracVoronoiEdge(pPrimary);
  float e2 = cargoFracVoronoiEdge(pSecondary);

  float w1 = mix(0.014, 0.068, cfCrackLoad);
  float w2 = mix(0.008, 0.045, max(0.0, cfCrackLoad - 0.25));

  float c1 = 1.0 - smoothstep(w1 * 0.35, w1, e1);
  float c2 = (1.0 - smoothstep(w2 * 0.35, w2, e2)) * smoothstep(0.22, 0.78, cfCrackLoad);
  float crackMask = clamp(max(c1, c2 * 0.85) * smoothstep(0.10, 0.42, cfCrackLoad) * uCrackStrength, 0.0, 0.94);

  // Dark charcoal fissure with subtle crimson-amber strain pulse at critical stress
  float critPulse = (0.55 + 0.45 * sin(uFractureTime * 11.0)) * smoothstep(0.58, 1.0, max(cfStress, cfDamage));
  vec3 crackDark = vec3(0.06, 0.04, 0.08);
  vec3 crackEmber = vec3(0.95, 0.24, 0.16);
  vec3 crackCol = mix(crackDark, crackEmber, critPulse * 0.62);
  outgoingLight = mix(outgoingLight, crackCol, crackMask);
}
#include <opaque_fragment>`,
      );
  };
  material.needsUpdate = true;
  return material;
}

export function buildCargoRig(type: CargoType, skinId: CargoSkinId = 'classic'): CargoRig {
  const profile = CARGO_PROFILES[type];
  const root = new THREE.Group();
  const meshGroup = new THREE.Group();
  root.add(meshGroup);

  const fractureUniforms: CargoFractureUniforms = {
    uStressRatio: { value: 0 },
    uIntegrityRatio: { value: 1 },
    uFractureTime: { value: 0 },
    uBiomeKind: { value: 0 },
    uBiomeMix: { value: 0 },
  };

  let glassCanvas: HTMLCanvasElement | null = null;
  let glassTex: THREE.CanvasTexture | null = null;
  let surfaceTex: THREE.CanvasTexture | null = null;
  let ropeTex: THREE.CanvasTexture | null = null;
  const fragileParts: { obj: THREE.Object3D; baseY: number; baseRotZ: number; phase: number }[] = [];
  const gripHandles: THREE.Object3D[] = [];
  let slingMainRef: THREE.Object3D | null = null;
  let slingSubRef: THREE.Object3D | null = null;
  let slingKnotRef: THREE.Object3D | null = null;

  const toonGradient = getToonGradientTexture();
  const outlineMat = getAnimeOutlineMaterial();

  const frameColor =
    skinId === 'gold_plate'
      ? '#facc15'
      : skinId === 'festive_gift'
        ? '#e11d48'
        : skinId === 'crystal_prism'
          ? '#a78bfa'
          : skinId === 'rune_forged'
            ? '#0f766e'
            : skinId === 'royal_mahogany'
              ? '#fbbf24'
              : '#334155';

  const metalMat = applyCargoFractureShader(
    applyAnimeRimShader(
      new THREE.MeshToonMaterial({
        color: frameColor,
        gradientMap: toonGradient,
        emissive: skinId === 'rune_forged' ? '#14b8a6' : '#000000',
        emissiveIntensity: skinId === 'rune_forged' ? 0.35 : 0,
      }),
      0.95,
    ),
    fractureUniforms,
    0.85,
  );

  const handleMat = applyCargoFractureShader(
    applyAnimeRimShader(
      new THREE.MeshToonMaterial({
        color: skinId === 'festive_gift' ? '#34d399' : skinId === 'crystal_prism' ? '#38bdf8' : '#f59e0b',
        gradientMap: toonGradient,
      }),
      0.9,
    ),
    fractureUniforms,
    0.65,
  );

  ropeTex = createRopeBraidTexture();
  const tetherMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      map: ropeTex,
      color: skinId === 'rune_forged' ? '#5eead4' : '#fde68a',
      gradientMap: toonGradient,
    }),
    0.75,
  );
  const rescueTetherMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#fbbf24',
      emissive: '#f59e0b',
      emissiveIntensity: 0.45,
      gradientMap: toonGradient,
    }),
    0.95,
  );

  if (type === 'glass') {
    glassCanvas = document.createElement('canvas');
    glassCanvas.width = 256;
    glassCanvas.height = 256;
    drawGlassCrackTexture(glassCanvas, 0, skinId);
    glassTex = new THREE.CanvasTexture(glassCanvas);
    glassTex.colorSpace = THREE.SRGBColorSpace;

    const glassTint =
      skinId === 'gold_plate'
        ? '#fef08a'
        : skinId === 'festive_gift'
          ? '#fecdd3'
          : skinId === 'crystal_prism'
            ? '#c4b5fd'
            : skinId === 'rune_forged'
              ? '#99f6e4'
              : skinId === 'royal_mahogany'
                ? '#fed7aa'
                : '#bae6fd';

    const glassMat = applyCargoFractureShader(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          map: glassTex,
          color: glassTint,
          gradientMap: toonGradient,
          transparent: true,
          opacity: 0.78,
        }),
        1.05,
      ),
      fractureUniforms,
      1.2,
    );
    const pane = new THREE.Mesh(
      new THREE.BoxGeometry(profile.dimensions[0], profile.dimensions[1], profile.dimensions[2]),
      glassMat,
    );
    pane.castShadow = true;
    addAnimeOutline(pane, 1.035, outlineMat);
    fragileParts.push({ obj: pane, baseY: 0, baseRotZ: 0, phase: 0 });
    meshGroup.add(pane);

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(profile.dimensions[0] + 0.1, 0.1, 0.22), metalMat);
    topBar.position.y = profile.dimensions[1] / 2;
    const botBar = topBar.clone();
    botBar.position.y = -profile.dimensions[1] / 2;
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.1, profile.dimensions[1] + 0.08, 0.22), metalMat);
    sideL.position.x = -profile.dimensions[0] / 2;
    const sideR = sideL.clone();
    sideR.position.x = profile.dimensions[0] / 2;
    meshGroup.add(topBar, botBar, sideL, sideR);
  } else if (type === 'timber') {
    surfaceTex = createSurfaceTexture(skinId);
    const woodMat = applyCargoFractureShader(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          map: surfaceTex,
          gradientMap: toonGradient,
        }),
        0.85,
      ),
      fractureUniforms,
      1.05,
    );
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(profile.dimensions[0], profile.dimensions[1], profile.dimensions[2]),
      woodMat,
    );
    beam.castShadow = true;
    addAnimeOutline(beam, 1.04, outlineMat);
    meshGroup.add(beam);

    [-1.1, 0, 1.1].forEach((x) => {
      const strap = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, profile.dimensions[1] + 0.05, profile.dimensions[2] + 0.05),
        metalMat,
      );
      strap.position.x = x;
      meshGroup.add(strap);
    });
  } else if (type === 'rope') {
    // Compact Coiled Rope Harness Bundle (avoids overlapping the live Verlet tether ropes)
    const poleMat = applyCargoFractureShader(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          color: skinId === 'classic' ? '#78350f' : frameColor,
          gradientMap: toonGradient,
        }),
        0.85,
      ),
      fractureUniforms,
      0.95,
    );
    const coilRopeMat = applyCargoFractureShader(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          map: ropeTex,
          color: skinId === 'rune_forged' ? '#5eead4' : '#fde68a',
          gradientMap: toonGradient,
        }),
        0.82,
      ),
      fractureUniforms,
      0.9,
    );
    const carabinerMat = applyCargoFractureShader(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          color: skinId === 'festive_gift' ? '#34d399' : '#ef4444',
          gradientMap: toonGradient,
        }),
        0.95,
      ),
      fractureUniforms,
      0.8,
    );
    const mainCoil = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.068, 10, 24), coilRopeMat);
    mainCoil.rotation.x = Math.PI / 2 - 0.18;
    mainCoil.position.set(0, -0.06, 0);
    mainCoil.castShadow = true;
    addAnimeOutline(mainCoil, 1.05, outlineMat);

    const secondaryCoil = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.052, 8, 20), coilRopeMat);
    secondaryCoil.rotation.x = Math.PI / 2 + 0.28;
    secondaryCoil.rotation.y = 0.42;
    secondaryCoil.position.set(0, -0.02, 0);
    secondaryCoil.castShadow = true;

    const centerKnot = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), poleMat);
    centerKnot.scale.set(1.2, 0.88, 1.12);
    centerKnot.position.set(0, -0.04, 0.02);
    addAnimeOutline(centerKnot, 1.09, outlineMat);

    const anchorCrossbar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.038, profile.gripSpan * 0.94, 10),
      metalMat,
    );
    anchorCrossbar.rotation.z = Math.PI / 2;
    anchorCrossbar.position.set(0, -0.1, 0);

    [-profile.gripSpan * 0.46, profile.gripSpan * 0.46].forEach((bx) => {
      const biner = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.024, 8, 14), carabinerMat);
      biner.position.set(bx, -0.1, 0);
      meshGroup.add(biner);
    });

    slingMainRef = mainCoil;
    slingSubRef = secondaryCoil;
    slingKnotRef = centerKnot;
    meshGroup.add(mainCoil, secondaryCoil, centerKnot, anchorCrossbar);
  } else if (type === 'barrel') {
    // Staved Oak Supply Barrel with Riveted Iron Hoops & Rope Cradle
    surfaceTex = createSurfaceTexture(skinId);
    const barrelWoodMat = applyCargoFractureShader(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          map: surfaceTex,
          color: skinId === 'classic' ? '#c26d18' : '#ffffff',
          gradientMap: toonGradient,
        }),
        0.9,
      ),
      fractureUniforms,
      1.05,
    );
    const barrelBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, profile.dimensions[0] * 0.64, 18),
      barrelWoodMat,
    );
    barrelBody.rotation.z = Math.PI / 2;
    barrelBody.scale.set(1.12, 1.0, 1.12);
    barrelBody.castShadow = true;
    addAnimeOutline(barrelBody, 1.045, outlineMat);
    meshGroup.add(barrelBody);

    [-0.48, -0.22, 0.22, 0.48].forEach((hx) => {
      const hoop = new THREE.Mesh(
        new THREE.TorusGeometry(hx === -0.48 || hx === 0.48 ? 0.425 : 0.465, 0.032, 8, 22),
        metalMat,
      );
      hoop.rotation.y = Math.PI / 2;
      hoop.position.x = hx;
      meshGroup.add(hoop);
    });

    const beamBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, profile.dimensions[0], 10),
      metalMat,
    );
    beamBar.rotation.z = Math.PI / 2;
    beamBar.position.y = 0.48;
    meshGroup.add(beamBar);
  } else if (type === 'crystal') {
    // Luminous Octahedral Crystal Cluster in Cushioned Timber Cradle
    surfaceTex = createSurfaceTexture(skinId);
    const cradleMat = applyCargoFractureShader(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          map: surfaceTex,
          gradientMap: toonGradient,
        }),
        0.85,
      ),
      fractureUniforms,
      0.95,
    );
    const baseCradle = new THREE.Mesh(
      new THREE.BoxGeometry(profile.dimensions[0] * 0.86, 0.18, 0.78),
      cradleMat,
    );
    baseCradle.position.y = -0.24;
    baseCradle.castShadow = true;
    addAnimeOutline(baseCradle, 1.045, outlineMat);
    meshGroup.add(baseCradle);

    const crystalMat = applyCargoFractureShader(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          color: skinId === 'gold_plate' ? '#fde047' : skinId === 'festive_gift' ? '#fb7185' : '#38bdf8',
          emissive: skinId === 'gold_plate' ? '#ca8a04' : '#0284c7',
          emissiveIntensity: 0.45,
          gradientMap: toonGradient,
          transparent: true,
          opacity: 0.92,
        }),
        1.15,
      ),
      fractureUniforms,
      1.25,
    );

    const mainSpire = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), crystalMat);
    mainSpire.scale.set(0.75, 1.55, 0.75);
    mainSpire.position.set(0, 0.22, 0);
    mainSpire.castShadow = true;
    addAnimeOutline(mainSpire, 1.055, outlineMat);

    const sideSpireL = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), crystalMat);
    sideSpireL.scale.set(0.65, 1.35, 0.65);
    sideSpireL.position.set(-0.34, 0.08, 0.08);
    sideSpireL.rotation.z = 0.42;
    addAnimeOutline(sideSpireL, 1.06, outlineMat);

    const sideSpireR = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), crystalMat);
    sideSpireR.scale.set(0.65, 1.35, 0.65);
    sideSpireR.position.set(0.34, 0.08, -0.08);
    sideSpireR.rotation.z = -0.42;
    addAnimeOutline(sideSpireR, 1.06, outlineMat);

    const band = new THREE.Mesh(new THREE.BoxGeometry(profile.dimensions[0] * 0.88, 0.08, 0.82), metalMat);
    band.position.y = -0.14;
    fragileParts.push(
      { obj: mainSpire, baseY: 0.22, baseRotZ: 0, phase: 0 },
      { obj: sideSpireL, baseY: 0.08, baseRotZ: 0.42, phase: 1.2 },
      { obj: sideSpireR, baseY: 0.08, baseRotZ: -0.42, phase: 2.4 },
    );
    meshGroup.add(mainSpire, sideSpireL, sideSpireR, band);
  } else {
    surfaceTex = createSurfaceTexture(skinId);
    const cabinetMat = applyCargoFractureShader(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          map: surfaceTex,
          color: skinId === 'classic' ? '#c27824' : '#ffffff',
          gradientMap: toonGradient,
        }),
        0.9,
      ),
      fractureUniforms,
      1.05,
    );
    const brassMat = applyCargoFractureShader(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          color: skinId === 'rune_forged' ? '#2dd4bf' : skinId === 'crystal_prism' ? '#e0f2fe' : '#fbbf24',
          gradientMap: toonGradient,
          emissive: skinId === 'rune_forged' ? '#0d9488' : '#000000',
          emissiveIntensity: skinId === 'rune_forged' ? 0.4 : 0,
        }),
        1.0,
      ),
      fractureUniforms,
      0.75,
    );
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(profile.dimensions[0], profile.dimensions[1], profile.dimensions[2]),
      cabinetMat,
    );
    body.castShadow = true;
    addAnimeOutline(body, 1.04, outlineMat);
    const lid = new THREE.Mesh(
      new THREE.BoxGeometry(profile.dimensions[0] + 0.08, 0.12, profile.dimensions[2] + 0.08),
      cabinetMat,
    );
    lid.position.y = profile.dimensions[1] / 2;
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.09), brassMat);
    latch.position.set(0, 0.15, profile.dimensions[2] / 2 + 0.03);
    fragileParts.push(
      { obj: lid, baseY: profile.dimensions[1] / 2, baseRotZ: 0, phase: 0.3 },
      { obj: latch, baseY: 0.15, baseRotZ: 0, phase: 1.1 },
    );
    meshGroup.add(body, lid, latch);
  }

  // Festive Gift Ribbon + Top Bow Accent
  if (skinId === 'festive_gift') {
    const ribbonMat = applyCargoFractureShader(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          color: '#fde047',
          gradientMap: toonGradient,
        }),
        0.95,
      ),
      fractureUniforms,
      0.9,
    );
    const ribbonCross = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, profile.dimensions[1] + 0.16, profile.dimensions[2] + 0.16),
      ribbonMat,
    );
    meshGroup.add(ribbonCross);

    [-1, 1].forEach((side) => {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.045, 6, 12), ribbonMat);
      loop.position.set(side * 0.14, profile.dimensions[1] / 2 + 0.16, 0);
      loop.rotation.z = side * -0.45;
      meshGroup.add(loop);
    });
  }

  // Left and right grip handles
  [-1, 1].forEach((side) => {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 10), handleMat);
    grip.rotation.x = Math.PI / 2;
    grip.position.set(side * (profile.gripSpan / 2), -0.1, 0);
    addAnimeOutline(grip, 1.08, outlineMat);
    gripHandles.push(grip);
    meshGroup.add(grip);
  });

  // 3D Physical Damage Decals (Cracks, Tape Patches, Dents) mounted flush onto every cargo mesh
  const decalTextures: THREE.CanvasTexture[] = [
    createDamageDecalTexture('dent', 0),
    createDamageDecalTexture('crack', 0),
    createDamageDecalTexture('tape', 0),
    createDamageDecalTexture('crack', 1),
    createDamageDecalTexture('dent', 1),
    createDamageDecalTexture('tape', 1),
  ];
  const decalSlots: CargoDecalSlot[] = [];
  const mountDecal = (
    kind: CargoDecalKind,
    variant: number,
    px: number,
    py: number,
    pz: number,
    rx: number,
    ry: number,
    rz: number,
    sizeW: number,
    sizeH: number,
    integrityThreshold: number,
  ) => {
    const texIdx =
      kind === 'dent' ? (variant % 2 === 0 ? 0 : 4) : kind === 'crack' ? (variant % 2 === 0 ? 1 : 3) : variant % 2 === 0 ? 2 : 5;
    const mat = new THREE.MeshBasicMaterial({
      map: decalTextures[texIdx],
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sizeW, sizeH), mat);
    m.position.set(px, py, pz);
    m.rotation.set(rx, ry, rz);
    m.visible = false;
    m.renderOrder = 6;
    meshGroup.add(m);
    decalSlots.push({
      mesh: m,
      mat,
      kind,
      integrityThreshold,
      baseScale: 1,
      popMix: 0,
    });
  };

  const [cw, ch, cd] = profile.dimensions;
  const eps = 0.008;
  if (type === 'barrel') {
    const rBar = 0.44 + eps;
    mountDecal('dent', 0, -0.32, 0.14, rBar * 0.96, -0.28, 0, 0.2, 0.34, 0.34, 86);
    mountDecal('crack', 0, 0.28, 0.22, rBar * 0.9, -0.52, 0, -0.15, 0.38, 0.38, 74);
    mountDecal('tape', 0, -0.02, 0.34, rBar * 0.72, -0.82, 0, 0.35, 0.42, 0.42, 62);
    mountDecal('crack', 1, -0.25, 0.18, -rBar * 0.92, 0.38, Math.PI, 0.1, 0.38, 0.38, 48);
    mountDecal('tape', 1, 0.34, -0.1, -rBar * 0.96, -0.22, Math.PI, -0.2, 0.4, 0.4, 36);
    mountDecal('dent', 1, 0.0, 0.45 + eps, 0.05, -Math.PI / 2, 0, 0.4, 0.36, 0.36, 24);
  } else if (type === 'crystal') {
    mountDecal('crack', 0, 0.02, 0.24, 0.22, -0.35, 0.25, 0.1, 0.32, 0.42, 86);
    mountDecal('dent', 0, -0.25, -0.22, cd * 0.39 + eps, 0, 0, 0, 0.3, 0.24, 74);
    mountDecal('tape', 0, 0.28, -0.22, cd * 0.39 + eps, 0, 0, 0.12, 0.36, 0.28, 62);
    mountDecal('crack', 1, -0.32, 0.1, 0.24, -0.25, -0.3, 0.42, 0.3, 0.36, 48);
    mountDecal('tape', 1, 0.0, -0.22, -cd * 0.39 - eps, 0, Math.PI, -0.15, 0.42, 0.28, 36);
    mountDecal('crack', 0, 0.32, 0.08, -0.24, 0.25, Math.PI, -0.4, 0.3, 0.36, 24);
  } else if (type === 'rope') {
    mountDecal('dent', 0, -0.22, -0.02, 0.22, -0.75, 0, 0.2, 0.26, 0.26, 86);
    mountDecal('tape', 0, 0.16, 0.04, 0.18, -0.85, 0.3, -0.25, 0.3, 0.3, 66);
    mountDecal('crack', 0, 0.0, 0.06, 0.15, -0.9, 0, 0.1, 0.28, 0.28, 50);
    mountDecal('tape', 1, -0.16, 0.02, -0.2, 0.8, Math.PI, 0.2, 0.3, 0.3, 35);
    mountDecal('dent', 1, 0.24, -0.06, -0.14, 0.5, Math.PI, -0.2, 0.26, 0.26, 22);
  } else {
    // Box-shaped cargo: glass, timber, furniture
    const hz = cd * 0.5 + eps;
    const hy = ch * 0.5 + eps;
    const hx = cw * 0.5 + eps;
    mountDecal('dent', 0, -cw * 0.24, ch * 0.1, hz, 0, 0, 0.15, Math.min(0.42, ch * 0.55), Math.min(0.42, ch * 0.55), 86);
    mountDecal('crack', 0, cw * 0.22, -ch * 0.06, hz, 0, 0, -0.1, Math.min(0.46, ch * 0.65), Math.min(0.46, ch * 0.65), 74);
    mountDecal('tape', 0, 0.0, ch * 0.16, hz, 0, 0, 0.08, Math.min(0.48, ch * 0.68), Math.min(0.48, ch * 0.68), 62);
    mountDecal('crack', 1, -cw * 0.18, 0.0, -hz, 0, Math.PI, 0.12, Math.min(0.46, ch * 0.65), Math.min(0.46, ch * 0.65), 50);
    mountDecal('tape', 1, cw * 0.18, -ch * 0.08, -hz, 0, Math.PI, -0.18, Math.min(0.46, ch * 0.65), Math.min(0.46, ch * 0.65), 38);
    mountDecal('dent', 1, cw * 0.14, hy, 0.0, -Math.PI / 2, 0, 0.25, Math.min(0.42, cd * 0.72), Math.min(0.42, cd * 0.72), 28);
    mountDecal('crack', 0, -hx, 0.04, 0.0, 0, -Math.PI / 2, 0.0, Math.min(0.42, cd * 0.72), Math.min(0.42, ch * 0.68), 18);
  }

  // Dynamic Flexible Multi-Segment Catenary Tether Ropes + Joint Beads for 2–4 Carriers (zero GC)
  const ROPE_SEGS = 8;
  const ropeSegGeo = new THREE.CylinderGeometry(0.026, 0.026, 1, 7);
  const rescueSegGeo = new THREE.CylinderGeometry(0.034, 0.034, 1, 7);
  const ropeJointGeo = new THREE.SphereGeometry(0.028, 7, 6);
  const rescueJointGeo = new THREE.SphereGeometry(0.036, 7, 6);

  const tetherP1Segs: THREE.Mesh[] = [];
  const tetherP2Segs: THREE.Mesh[] = [];
  const tetherP3Segs: THREE.Mesh[] = [];
  const tetherP4Segs: THREE.Mesh[] = [];
  const rescueBridgeSegs: THREE.Mesh[] = [];

  const tetherP1Joints: THREE.Mesh[] = [];
  const tetherP2Joints: THREE.Mesh[] = [];
  const tetherP3Joints: THREE.Mesh[] = [];
  const tetherP4Joints: THREE.Mesh[] = [];
  const rescueBridgeJoints: THREE.Mesh[] = [];

  for (let i = 0; i < ROPE_SEGS; i++) {
    const s1 = new THREE.Mesh(ropeSegGeo, tetherMat);
    const s2 = new THREE.Mesh(ropeSegGeo, tetherMat);
    const s3 = new THREE.Mesh(ropeSegGeo, tetherMat);
    const s4 = new THREE.Mesh(ropeSegGeo, tetherMat);
    const sr = new THREE.Mesh(rescueSegGeo, rescueTetherMat);
    s1.visible = false;
    s2.visible = false;
    s3.visible = false;
    s4.visible = false;
    sr.visible = false;
    tetherP1Segs.push(s1);
    tetherP2Segs.push(s2);
    tetherP3Segs.push(s3);
    tetherP4Segs.push(s4);
    rescueBridgeSegs.push(sr);
    root.add(s1, s2, s3, s4, sr);
  }

  for (let i = 0; i <= ROPE_SEGS; i++) {
    const j1 = new THREE.Mesh(ropeJointGeo, tetherMat);
    const j2 = new THREE.Mesh(ropeJointGeo, tetherMat);
    const j3 = new THREE.Mesh(ropeJointGeo, tetherMat);
    const j4 = new THREE.Mesh(ropeJointGeo, tetherMat);
    const jr = new THREE.Mesh(rescueJointGeo, rescueTetherMat);
    j1.visible = false;
    j2.visible = false;
    j3.visible = false;
    j4.visible = false;
    jr.visible = false;
    tetherP1Joints.push(j1);
    tetherP2Joints.push(j2);
    tetherP3Joints.push(j3);
    tetherP4Joints.push(j4);
    rescueBridgeJoints.push(jr);
    root.add(j1, j2, j3, j4, jr);
  }

  const hideChainVisual = (segs: THREE.Mesh[], joints: THREE.Mesh[]) => {
    for (let i = 0; i < segs.length; i++) segs[i].visible = false;
    for (let i = 0; i < joints.length; i++) joints[i].visible = false;
  };

  const orientSegment = (
    seg: THREE.Mesh,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ) => {
    _tStart.set(ax, ay, az);
    _tEnd.set(bx, by, bz);
    _tDir.subVectors(_tEnd, _tStart);
    const len = _tDir.length();
    if (len < 0.015) {
      seg.visible = false;
      return;
    }
    seg.visible = true;
    _tMid.addVectors(_tStart, _tEnd).multiplyScalar(0.5);
    seg.position.copy(_tMid);
    seg.scale.set(1, len, 1);
    _tDir.divideScalar(len);
    _tQuat.setFromUnitVectors(_tUp, _tDir);
    seg.quaternion.copy(_tQuat);
  };

  const orientFlexibleChain = (
    segs: THREE.Mesh[],
    joints: THREE.Mesh[],
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    restLen: number,
  ) => {
    const dist = Math.hypot(bx - ax, by - ay, bz - az);
    const slack = Math.max(0, restLen - dist);
    const sagDepth = THREE.MathUtils.clamp(0.08 + slack * 0.44, 0.04, 0.72);
    let prevX = ax;
    let prevY = ay;
    let prevZ = az;
    if (joints[0]) {
      joints[0].visible = true;
      joints[0].position.set(ax, ay, az);
    }
    for (let i = 1; i <= ROPE_SEGS; i++) {
      const t = i / ROPE_SEGS;
      const nx = ax + (bx - ax) * t;
      const nz = az + (bz - az) * t;
      const ny = ay + (by - ay) * t - 4 * t * (1 - t) * sagDepth;
      orientSegment(segs[i - 1], prevX, prevY, prevZ, nx, ny, nz);
      if (joints[i]) {
        joints[i].visible = true;
        joints[i].position.set(nx, ny, nz);
      }
      prevX = nx;
      prevY = ny;
      prevZ = nz;
    }
  };

  const orientVerletChain = (
    segs: THREE.Mesh[],
    joints: THREE.Mesh[],
    chain: VerletNode[],
    cargoPos: { x: number; y: number; z: number },
  ) => {
    const count = Math.min(ROPE_SEGS, chain.length - 1);
    for (let i = 0; i <= count; i++) {
      const n = chain[i];
      if (joints[i]) {
        joints[i].visible = true;
        joints[i].position.set(n.x - cargoPos.x, n.y - cargoPos.y, n.z - cargoPos.z);
      }
    }
    for (let i = 0; i < count; i++) {
      const a = chain[i];
      const b = chain[i + 1];
      orientSegment(
        segs[i],
        a.x - cargoPos.x,
        a.y - cargoPos.y,
        a.z - cargoPos.z,
        b.x - cargoPos.x,
        b.y - cargoPos.y,
        b.z - cargoPos.z,
      );
    }
  };

  // Thin world-space balance indicator ring around cargo
  const indicatorMat = new THREE.MeshBasicMaterial({
    color: '#22c55e',
    transparent: true,
    opacity: 0.7,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const indicatorRing = new THREE.Mesh(
    new THREE.RingGeometry(profile.gripSpan * 0.54, profile.gripSpan * 0.59, 48),
    indicatorMat,
  );
  indicatorRing.rotation.x = -Math.PI / 2;
  indicatorRing.position.y = -0.35;
  root.add(indicatorRing);

  // Zero-GC Pooled 3D Cargo Particle System (Dust / Sparkle / Integrity Crack Shards / Biome Ambient)
  const MAX_PARTICLES = 96;
  const pGeo = new THREE.OctahedronGeometry(0.11, 0);
  const pMat = new THREE.MeshToonMaterial({
    color: '#ffffff',
    gradientMap: toonGradient,
    emissive: '#334155',
    emissiveIntensity: 0.25,
  });
  const pMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
  pMesh.frustumCulled = false;

  const pActive = new Uint8Array(MAX_PARTICLES);
  const pKind = new Uint8Array(MAX_PARTICLES);
  const px = new Float32Array(MAX_PARTICLES);
  const py = new Float32Array(MAX_PARTICLES);
  const pz = new Float32Array(MAX_PARTICLES);
  const vx = new Float32Array(MAX_PARTICLES);
  const vy = new Float32Array(MAX_PARTICLES);
  const vz = new Float32Array(MAX_PARTICLES);
  const pLife = new Float32Array(MAX_PARTICLES);
  const pMaxLife = new Float32Array(MAX_PARTICLES);
  const pScale = new Float32Array(MAX_PARTICLES);
  const pGrav = new Float32Array(MAX_PARTICLES);
  const pDrag = new Float32Array(MAX_PARTICLES);

  const pDummy = new THREE.Object3D();
  const pColor = new THREE.Color();
  let nextSlot = 0;
  let dustAccum = 0;
  let crackAccum = 0;
  let biomeAmbientAccum = 0;
  let lastCargoX = 0;
  let lastCargoY = 0;
  let lastCargoZ = 0;
  let hasLastPos = false;

  pDummy.scale.set(0, 0, 0);
  pDummy.updateMatrix();
  pColor.set('#ffffff');
  for (let i = 0; i < MAX_PARTICLES; i++) {
    pMesh.setMatrixAt(i, pDummy.matrix);
    pMesh.setColorAt(i, pColor);
  }
  pMesh.instanceMatrix.needsUpdate = true;
  if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
  root.add(pMesh);

  // Beat-Synced 'Tali Glow' Additive Star-Spark Particle Stream between Co-op Carriers
  const TALI_GLOW_COUNT = 56;
  const taliPositions = new Float32Array(TALI_GLOW_COUNT * 3);
  const taliColors = new Float32Array(TALI_GLOW_COUNT * 3);
  const taliSizes = new Float32Array(TALI_GLOW_COUNT);
  const taliSeeds = new Float32Array(TALI_GLOW_COUNT);
  const taliPalette = [
    new THREE.Color('#38bdf8'),
    new THREE.Color('#5eead4'),
    new THREE.Color('#fde047'),
    new THREE.Color('#c084fc'),
  ];
  for (let i = 0; i < TALI_GLOW_COUNT; i++) {
    const col = taliPalette[i % taliPalette.length];
    taliColors[i * 3] = col.r;
    taliColors[i * 3 + 1] = col.g;
    taliColors[i * 3 + 2] = col.b;
    taliSizes[i] = 0.72 + (i % 5) * 0.24;
    taliSeeds[i] = (i * 0.6180339887) % 1;
  }
  const taliGlowGeo = new THREE.BufferGeometry();
  const taliPosAttr = new THREE.BufferAttribute(taliPositions, 3);
  taliPosAttr.setUsage(THREE.DynamicDrawUsage);
  taliGlowGeo.setAttribute('position', taliPosAttr);
  taliGlowGeo.setAttribute('aColor', new THREE.BufferAttribute(taliColors, 3));
  taliGlowGeo.setAttribute('aSize', new THREE.BufferAttribute(taliSizes, 1));
  taliGlowGeo.setAttribute('aSeed', new THREE.BufferAttribute(taliSeeds, 1));

  const taliGlowUniforms = {
    uBeatPulse: { value: 0 },
    uGlowAlpha: { value: 0 },
    uPixelRatio: { value: 1 },
    uTime: { value: 0 },
  };
  const taliGlowMat = new THREE.ShaderMaterial({
    uniforms: taliGlowUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aSeed;
      uniform float uBeatPulse;
      uniform float uGlowAlpha;
      uniform float uPixelRatio;
      uniform float uTime;
      varying vec3 vColor;
      varying float vSeed;
      varying float vTwinkle;

      void main() {
        vColor = aColor;
        vSeed = aSeed;
        float twinkle = 0.62 + 0.38 * sin(uTime * 8.5 + aSeed * 18.84);
        vTwinkle = twinkle;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float beatScale = 1.0 + uBeatPulse * 0.92;
        gl_PointSize = clamp(aSize * beatScale * twinkle * uGlowAlpha * uPixelRatio * (155.0 / max(1.2, -mvPosition.z)), 0.0, 52.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uBeatPulse;
      uniform float uGlowAlpha;
      varying vec3 vColor;
      varying float vSeed;
      varying float vTwinkle;

      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float r = length(uv);
        if (r > 1.0) discard;

        // Soft luminous core + crisp 4-point anime star rays pulsing on the beat
        float core = exp(-r * r * 5.4);
        float rayX = exp(-abs(uv.y) * 9.5) * exp(-abs(uv.x) * 2.2);
        float rayY = exp(-abs(uv.x) * 9.5) * exp(-abs(uv.y) * 2.2);
        float star = max(core, (rayX + rayY) * 0.68);
        float alpha = star * uGlowAlpha * (0.45 + uBeatPulse * 0.65) * vTwinkle;
        vec3 col = mix(vColor, vec3(1.0, 0.99, 0.92), core * (0.35 + uBeatPulse * 0.45));
        gl_FragColor = vec4(col * (1.15 + uBeatPulse * 0.85), clamp(alpha, 0.0, 1.0));
      }
    `,
  });
  const taliGlowPoints = new THREE.Points(taliGlowGeo, taliGlowMat);
  taliGlowPoints.frustumCulled = false;
  taliGlowPoints.visible = false;
  taliGlowPoints.renderOrder = 18;
  root.add(taliGlowPoints);
  let taliGlowBlend = 0;

  const spawnParticle = (
    kind: 0 | 1 | 2 | 3,
    ox: number,
    oy: number,
    oz: number,
    svx: number,
    svy: number,
    svz: number,
    life: number,
    scale: number,
    hexColor: string,
    gravity = 1.8,
    drag = 0.92,
  ) => {
    const idx = nextSlot;
    nextSlot = (nextSlot + 1) % MAX_PARTICLES;
    pActive[idx] = 1;
    pKind[idx] = kind;
    px[idx] = ox;
    py[idx] = oy;
    pz[idx] = oz;
    vx[idx] = svx;
    vy[idx] = svy;
    vz[idx] = svz;
    pLife[idx] = life;
    pMaxLife[idx] = life;
    pScale[idx] = scale;
    pGrav[idx] = gravity;
    pDrag[idx] = drag;
    pColor.set(hexColor);
    pMesh.setColorAt(idx, pColor);
    if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
  };

  const emitDustBurst = (
    count: number,
    surfaceKind?: PlatformKind | null,
    biomeId?: RouteThemeId,
  ) => {
    const style = resolveSurfaceParticleStyle(surfaceKind, biomeId);
    const halfSpan = profile.dimensions[0] * 0.42;
    for (let i = 0; i < count; i++) {
      const side = (Math.random() - 0.5) * 2 * halfSpan;
      const zOff = (Math.random() - 0.5) * 0.65;
      spawnParticle(
        0,
        side,
        -0.45 + Math.random() * 0.25,
        zOff,
        (Math.random() - 0.5) * 1.15,
        style.lift + Math.random() * 0.85,
        (Math.random() - 0.5) * 1.15,
        0.52 + Math.random() * 0.28,
        0.85 + Math.random() * 0.65,
        style.colors[i % style.colors.length],
        style.gravity,
        style.drag,
      );
    }
  };

  const emitSparkleBurst = (count: number) => {
    const palette = ['#fde047', '#38bdf8', '#6ee7b7', '#f472b6'];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 0.4 + Math.random() * (profile.dimensions[0] * 0.48);
      spawnParticle(
        1,
        Math.cos(ang) * rad,
        (Math.random() - 0.2) * 0.85,
        Math.sin(ang) * 0.55,
        Math.cos(ang) * (1.2 + Math.random() * 1.4),
        1.6 + Math.random() * 2.2,
        Math.sin(ang) * (1.2 + Math.random() * 1.4),
        0.65 + Math.random() * 0.35,
        0.8 + Math.random() * 0.7,
        palette[i % palette.length],
        1.2,
        0.95,
      );
    }
  };

  const emitCrackBurst = (count: number, scaleMult = 1.0) => {
    const shardPalette =
      type === 'glass' || type === 'crystal'
        ? ['#bae6fd', '#ef4444', '#ffffff']
        : ['#ef4444', '#f97316', '#f59e0b'];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      spawnParticle(
        2,
        (Math.random() - 0.5) * profile.dimensions[0] * 0.72,
        (Math.random() - 0.5) * 0.7,
        (Math.random() - 0.5) * 0.45,
        Math.cos(ang) * (1.6 + Math.random() * 1.8),
        1.1 + Math.random() * 2.1,
        Math.sin(ang) * (1.6 + Math.random() * 1.8),
        0.5 + Math.random() * 0.35,
        (0.75 + Math.random() * 0.65) * scaleMult,
        shardPalette[i % shardPalette.length],
        7.8,
        0.97,
      );
    }
  };

  return {
    root,
    meshGroup,
    indicatorRing,
    indicatorMat,
    setCrackStage(stage: 0 | 1 | 2 | 3) {
      if (!glassCanvas || !glassTex) return;
      drawGlassCrackTexture(glassCanvas, stage, skinId);
      glassTex.needsUpdate = true;
    },
    setStressVisual(stressRatio: number, integrity: number, elapsed: number) {
      fractureUniforms.uStressRatio.value = stressRatio;
      fractureUniforms.uIntegrityRatio.value = THREE.MathUtils.clamp(integrity / 100, 0, 1);
      fractureUniforms.uFractureTime.value = elapsed;

      for (let i = 0; i < decalSlots.length; i++) {
        const d = decalSlots[i];
        const active = integrity <= d.integrityThreshold;
        if (!active) {
          d.mesh.visible = false;
          d.popMix = 0;
          continue;
        }
        d.mesh.visible = true;
        d.popMix = Math.min(1, d.popMix + 0.14);
        const popScale = d.baseScale * (0.65 + 0.35 * d.popMix);
        d.mesh.scale.setScalar(popScale);
        if (d.kind === 'crack') {
          const strainPulse = stressRatio > 0.68 ? 0.85 + Math.sin(elapsed * 12 + i) * 0.15 : 0.92;
          d.mat.opacity = strainPulse * d.popMix;
        } else if (d.kind === 'tape') {
          d.mat.opacity = 0.96 * d.popMix;
        } else {
          d.mat.opacity = 0.88 * d.popMix;
        }
      }
    },
    setBiomeAmbient(biomeId: RouteThemeId, stage: WeatherStage, eventIntensity: number, dt: number) {
      const isSnow = biomeId === 'snow' || stage === 'snowy';
      const isFantasy =
        biomeId === 'floating_ruins' || biomeId === 'rune_bridge' || biomeId === 'magic_forest';
      const isRain = biomeId === 'rain' || stage === 'rainy' || stage === 'storm';
      const isSummer = biomeId === 'summer';

      const targetKind = isSnow ? 1 : isFantasy ? 2 : isRain ? 3 : isSummer ? 4 : 0;
      const targetMix =
        targetKind === 0
          ? eventIntensity * 0.45
          : Math.min(1, (isSnow || isFantasy ? 0.78 : 0.62) + eventIntensity * 0.35);

      fractureUniforms.uBiomeKind.value = targetKind;
      fractureUniforms.uBiomeMix.value = THREE.MathUtils.damp(
        fractureUniforms.uBiomeMix.value,
        targetMix,
        4.5,
        dt,
      );

      // Continuous biome-specific ambient cargo particles
      const baseRate = isSnow
        ? 11
        : isFantasy
          ? 12
          : isRain
            ? 10
            : isSummer
              ? 6.5
              : 5.0;
      biomeAmbientAccum += dt * (baseRate + eventIntensity * 9.0);
      if (biomeAmbientAccum < 1) return;

      const emitCount = Math.min(3, Math.floor(biomeAmbientAccum));
      biomeAmbientAccum -= emitCount;
      const halfW = profile.dimensions[0] * 0.56;
      const halfH = profile.dimensions[1] * 0.52;
      const halfD = profile.dimensions[2] * 0.68;

      for (let i = 0; i < emitCount; i++) {
        const rx = (Math.random() - 0.5) * 2 * halfW;
        const ry = (Math.random() - 0.4) * 2 * halfH;
        const rz = (Math.random() - 0.5) * 2 * halfD;

        if (isSnow) {
          const cols = ['#e0f2fe', '#bae6fd', '#ffffff'];
          spawnParticle(
            3,
            rx,
            ry + 0.16,
            rz,
            (Math.random() - 0.5) * 0.42,
            -0.38 - Math.random() * 0.35,
            (Math.random() - 0.5) * 0.42,
            0.95 + Math.random() * 0.45,
            0.42 + Math.random() * 0.38,
            cols[i % cols.length],
            0.22,
            0.96,
          );
        } else if (isFantasy) {
          const cols = ['#5eead4', '#c084fc', '#fde047', '#38bdf8'];
          const ang = Math.random() * Math.PI * 2;
          spawnParticle(
            3,
            rx,
            ry,
            rz,
            Math.cos(ang) * 0.52,
            0.55 + Math.random() * 0.65,
            Math.sin(ang) * 0.52,
            0.85 + Math.random() * 0.45,
            0.48 + Math.random() * 0.42,
            cols[Math.floor(Math.random() * cols.length)],
            -0.35,
            0.95,
          );
        } else if (isRain) {
          const cols = ['#7dd3fc', '#e0f2fe', '#93c5fd'];
          spawnParticle(
            3,
            rx,
            halfH * 0.65,
            rz,
            (Math.random() - 0.5) * 0.85,
            0.45 + Math.random() * 0.65,
            (Math.random() - 0.5) * 0.85,
            0.42 + Math.random() * 0.25,
            0.38 + Math.random() * 0.28,
            cols[i % cols.length],
            5.4,
            0.93,
          );
        } else if (isSummer) {
          const cols = ['#fde047', '#fb923c', '#fed7aa'];
          spawnParticle(
            3,
            rx,
            ry - 0.1,
            rz,
            (Math.random() - 0.5) * 0.35,
            0.65 + Math.random() * 0.55,
            (Math.random() - 0.5) * 0.35,
            0.78 + Math.random() * 0.38,
            0.38 + Math.random() * 0.32,
            cols[i % cols.length],
            -0.45,
            0.94,
          );
        } else {
          // Autumn gentle fluttering gold/orange leaf flecks
          const cols = ['#fb923c', '#f59e0b', '#fde047'];
          spawnParticle(
            3,
            rx,
            ry + 0.15,
            rz,
            (Math.random() - 0.5) * 0.72,
            0.12 + Math.random() * 0.35,
            (Math.random() - 0.5) * 0.72,
            0.88 + Math.random() * 0.42,
            0.44 + Math.random() * 0.35,
            cols[i % cols.length],
            0.55,
            0.95,
          );
        }
      }
    },
    updateTaliGlow(
      carriers,
      cargoPos,
      inIdealRange,
      beatPulse,
      beatPhase,
      elapsed,
      dt,
      pixelRatio,
    ) {
      const targetBlend = inIdealRange && carriers.length >= 2 ? 1 : 0;
      taliGlowBlend = THREE.MathUtils.damp(taliGlowBlend, targetBlend, 6.5, dt);

      taliGlowUniforms.uBeatPulse.value = beatPulse;
      taliGlowUniforms.uGlowAlpha.value = taliGlowBlend;
      taliGlowUniforms.uPixelRatio.value = Math.max(1, pixelRatio);
      taliGlowUniforms.uTime.value = elapsed;

      if (taliGlowBlend <= 0.015 || carriers.length < 2) {
        taliGlowPoints.visible = false;
        tetherMat.emissive.set('#000000');
        tetherMat.emissiveIntensity = 0;
        return;
      }

      taliGlowPoints.visible = true;
      if (type !== 'rope') {
        tetherMat.emissive.set('#000000');
        tetherMat.emissiveIntensity = 0;
        const auraRadius = profile.gripSpan * 0.44 + 0.14 + beatPulse * 0.1;
        for (let i = 0; i < TALI_GLOW_COUNT; i++) {
          const seed = taliSeeds[i];
          const angle = seed * Math.PI * 2 + elapsed * 1.85 + beatPhase * 0.4;
          const rMod = auraRadius + Math.sin(seed * 19.0 + elapsed * 2.8) * 0.11;
          taliPositions[i * 3] = Math.cos(angle) * rMod;
          taliPositions[i * 3 + 1] = Math.sin(angle * 2.0 + elapsed * 3.1) * 0.13 + beatPulse * 0.05;
          taliPositions[i * 3 + 2] = Math.sin(angle) * rMod;
        }
        taliPosAttr.needsUpdate = true;
        return;
      }

      tetherMat.emissive.set('#38bdf8');
      tetherMat.emissiveIntensity = taliGlowBlend * (0.28 + beatPulse * 0.92);

      const nCarriers = carriers.length;
      const pairCount = nCarriers === 2 ? 1 : nCarriers;
      const cx = cargoPos.x;
      const cy = cargoPos.y;
      const cz = cargoPos.z;

      for (let i = 0; i < TALI_GLOW_COUNT; i++) {
        const pairIdx = i % pairCount;
        const a = carriers[pairIdx].pos;
        const b = carriers[(pairIdx + 1) % nCarriers].pos;

        // Flow along the tether arc smoothly in sync with the beat cycle
        const seed = taliSeeds[i];
        const tRaw = (seed + elapsed * 0.42 + beatPhase * 0.12) % 1;
        const t = pairIdx % 2 === 0 ? tRaw : 1 - tRaw;

        const ax = a.x - cx;
        const ay = a.y + 0.82 - cy;
        const az = a.z - cz;
        const bx = b.x - cx;
        const by = b.y + 0.82 - cy;
        const bz = b.z - cz;

        const sag = 4 * t * (1 - t) * 0.18;
        const spiralAngle = elapsed * 4.4 + seed * Math.PI * 6 + t * Math.PI * 2;
        const spiralRad = (0.06 + beatPulse * 0.14) * Math.sin(t * Math.PI);

        taliPositions[i * 3] = THREE.MathUtils.lerp(ax, bx, t) + Math.cos(spiralAngle) * spiralRad;
        taliPositions[i * 3 + 1] =
          THREE.MathUtils.lerp(ay, by, t) - sag + Math.sin(spiralAngle) * spiralRad + beatPulse * 0.06;
        taliPositions[i * 3 + 2] =
          THREE.MathUtils.lerp(az, bz, t) + Math.sin(spiralAngle * 0.85) * spiralRad;
      }
      taliPosAttr.needsUpdate = true;
    },
    updateIndicator(stressRatio: number, isBracing: boolean, elapsed: number) {
      if (isBracing) {
        indicatorMat.color.set('#38bdf8');
        indicatorMat.opacity = 0.85;
      } else if (stressRatio > 0.72) {
        indicatorMat.color.set('#ef4444');
        indicatorMat.opacity = 0.65 + Math.sin(elapsed * 18) * 0.28;
      } else if (stressRatio > 0.42) {
        indicatorMat.color.set('#f59e0b');
        indicatorMat.opacity = 0.72;
      } else {
        indicatorMat.color.set('#22c55e');
        indicatorMat.opacity = 0.45;
      }
    },
    updateTether(p1Pos, p2Pos, cargoPos, isRescueActive, showCarrierTether = true, verletChains) {
      const allowRope = type === 'rope' && showCarrierTether;
      if (!allowRope) {
        hideChainVisual(tetherP1Segs, tetherP1Joints);
        hideChainVisual(tetherP2Segs, tetherP2Joints);
        hideChainVisual(tetherP3Segs, tetherP3Joints);
        hideChainVisual(tetherP4Segs, tetherP4Joints);
        hideChainVisual(rescueBridgeSegs, rescueBridgeJoints);
        return;
      }

      hideChainVisual(tetherP3Segs, tetherP3Joints);
      hideChainVisual(tetherP4Segs, tetherP4Joints);

      if (verletChains && verletChains.p1Chain.length >= ROPE_SEGS + 1) {
        orientVerletChain(tetherP1Segs, tetherP1Joints, verletChains.p1Chain, cargoPos);
        orientVerletChain(tetherP2Segs, tetherP2Joints, verletChains.p2Chain, cargoPos);
        if (isRescueActive) {
          orientVerletChain(rescueBridgeSegs, rescueBridgeJoints, verletChains.rescueChain, cargoPos);
        } else {
          hideChainVisual(rescueBridgeSegs, rescueBridgeJoints);
        }
        return;
      }

      const p1x = p1Pos.x - cargoPos.x;
      const p1y = p1Pos.y + 0.78 - cargoPos.y;
      const p1z = p1Pos.z - cargoPos.z;

      const p2x = p2Pos.x - cargoPos.x;
      const p2y = p2Pos.y + 0.78 - cargoPos.y;
      const p2z = p2Pos.z - cargoPos.z;

      const halfSpan = profile.gripSpan * 0.46;
      const yaw = meshGroup.rotation.y;
      const gx = Math.cos(yaw) * halfSpan;
      const gz = -Math.sin(yaw) * halfSpan;

      orientFlexibleChain(tetherP1Segs, tetherP1Joints, p1x, p1y, p1z, -gx, -0.08, -gz, 1.05);
      orientFlexibleChain(tetherP2Segs, tetherP2Joints, p2x, p2y, p2z, gx, -0.08, gz, 1.05);

      if (isRescueActive) {
        orientFlexibleChain(
          rescueBridgeSegs,
          rescueBridgeJoints,
          p1x,
          p1y + 0.08,
          p1z,
          p2x,
          p2y + 0.08,
          p2z,
          profile.gripSpan + 0.9,
        );
      } else {
        hideChainVisual(rescueBridgeSegs, rescueBridgeJoints);
      }
    },
    updateMultiTether(carriers, cargoPos, isRescueActive, showCarrierTether = true, verletChains) {
      const allowRope = type === 'rope' && showCarrierTether;
      const segPools: Record<PlayerSlot, THREE.Mesh[]> = {
        1: tetherP1Segs,
        2: tetherP2Segs,
        3: tetherP3Segs,
        4: tetherP4Segs,
      };
      const jointPools: Record<PlayerSlot, THREE.Mesh[]> = {
        1: tetherP1Joints,
        2: tetherP2Joints,
        3: tetherP3Joints,
        4: tetherP4Joints,
      };
      const activeSlots = new Set<PlayerSlot>();
      for (const c of carriers) activeSlots.add(c.slot);

      ([1, 2, 3, 4] as PlayerSlot[]).forEach((slot) => {
        if (!allowRope || !activeSlots.has(slot)) {
          hideChainVisual(segPools[slot], jointPools[slot]);
        }
      });

      if (!allowRope) {
        hideChainVisual(rescueBridgeSegs, rescueBridgeJoints);
        return;
      }

      const yaw = meshGroup.rotation.y;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const halfSpan = profile.gripSpan * 0.46;
      const count = carriers.length;

      for (const c of carriers) {
        const pool = segPools[c.slot];
        const jPool = jointPools[c.slot];
        const chain = verletChains?.chainsBySlot?.[c.slot];
        if (chain && chain.length >= ROPE_SEGS + 1) {
          orientVerletChain(pool, jPool, chain, cargoPos);
          continue;
        }
        let localX = 0;
        let localZ = 0;
        if (count <= 2) {
          localX = c.slot === 1 ? -halfSpan : halfSpan;
        } else if (count === 3) {
          if (c.slot === 1) { localX = -halfSpan; localZ = -0.22; }
          else if (c.slot === 2) { localX = halfSpan; localZ = -0.22; }
          else { localX = 0; localZ = 0.42; }
        } else {
          localX = c.slot === 1 || c.slot === 3 ? -halfSpan : halfSpan;
          localZ = c.slot <= 2 ? -0.32 : 0.32;
        }
        const gx = cosY * localX + sinY * localZ;
        const gz = -sinY * localX + cosY * localZ;
        orientFlexibleChain(
          pool,
          jPool,
          c.pos.x - cargoPos.x,
          c.pos.y + 0.78 - cargoPos.y,
          c.pos.z - cargoPos.z,
          gx,
          -0.08,
          gz,
          1.05,
        );
      }

      if (isRescueActive && verletChains && verletChains.rescueChain.length >= ROPE_SEGS + 1) {
        orientVerletChain(rescueBridgeSegs, rescueBridgeJoints, verletChains.rescueChain, cargoPos);
      } else if (isRescueActive && carriers.length >= 2) {
        orientFlexibleChain(
          rescueBridgeSegs,
          rescueBridgeJoints,
          carriers[0].pos.x - cargoPos.x,
          carriers[0].pos.y + 0.86 - cargoPos.y,
          carriers[0].pos.z - cargoPos.z,
          carriers[1].pos.x - cargoPos.x,
          carriers[1].pos.y + 0.86 - cargoPos.y,
          carriers[1].pos.z - cargoPos.z,
          profile.gripSpan + 1.1,
        );
      } else {
        hideChainVisual(rescueBridgeSegs, rescueBridgeJoints);
      }
    },
    emitDustBurst,
    emitSparkleBurst,
    emitCrackBurst,
    updateParticles(dt, cargoPos, integrity, stressRatio, speed, isBracing, surfaceKind, biomeId) {
      if (!hasLastPos) {
        lastCargoX = cargoPos.x;
        lastCargoY = cargoPos.y;
        lastCargoZ = cargoPos.z;
        hasLastPos = true;
      }
      const dx = cargoPos.x - lastCargoX;
      const dy = cargoPos.y - lastCargoY;
      const dz = cargoPos.z - lastCargoZ;
      lastCargoX = cargoPos.x;
      lastCargoY = cargoPos.y;
      lastCargoZ = cargoPos.z;

      if (speed > 2.1 || (isBracing && speed > 0.85)) {
        dustAccum += dt * (speed * 2.3 + (isBracing ? 2.5 : 0));
        if (dustAccum >= 1) {
          const n = Math.min(3, Math.floor(dustAccum));
          dustAccum -= n;
          emitDustBurst(n, surfaceKind, biomeId);
        }
      }

      if (integrity < 68 || stressRatio > 0.76) {
        const damageSeverity = Math.max(0, (68 - integrity) / 68);
        const rate = 2.5 + damageSeverity * 11 + (stressRatio > 0.76 ? 4 : 0);
        const crackScaleMult = 0.75 + damageSeverity * 1.45;
        crackAccum += dt * rate;
        if (crackAccum >= 1) {
          const n = Math.min(3, Math.floor(crackAccum));
          crackAccum -= n;
          emitCrackBurst(n, crackScaleMult);
        }
      }

      let hasParticleWork = false;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        if (pActive[i] === 0) continue;
        hasParticleWork = true;
        pLife[i] -= dt;
        if (pLife[i] <= 0) {
          pActive[i] = 0;
          pDummy.scale.set(0, 0, 0);
          pDummy.updateMatrix();
          pMesh.setMatrixAt(i, pDummy.matrix);
          continue;
        }

        px[i] = px[i] - dx + vx[i] * dt;
        py[i] = py[i] - dy + vy[i] * dt;
        pz[i] = pz[i] - dz + vz[i] * dt;

        if (pKind[i] === 0) {
          vx[i] *= pDrag[i];
          vz[i] *= pDrag[i];
          vy[i] -= pGrav[i] * dt;
        } else if (pKind[i] === 1) {
          vy[i] -= 1.2 * dt;
        } else if (pKind[i] === 3) {
          vx[i] = vx[i] * pDrag[i] + Math.sin(pLife[i] * 7.0 + i) * 0.45 * dt;
          vz[i] = vz[i] * pDrag[i] + Math.cos(pLife[i] * 6.0 + i) * 0.45 * dt;
          vy[i] -= pGrav[i] * dt;
        } else {
          vy[i] -= 7.8 * dt;
        }

        const lifeRatio = Math.max(0, pLife[i] / pMaxLife[i]);
        const s =
          pKind[i] === 0
            ? pScale[i] * (0.45 + (1 - lifeRatio) * 0.7) * Math.min(1, lifeRatio * 2.2)
            : pKind[i] === 3
              ? pScale[i] * Math.sin(Math.min(1, lifeRatio) * Math.PI) * 1.1
              : pScale[i] * lifeRatio;
        pDummy.position.set(px[i], py[i], pz[i]);
        pDummy.rotation.set(lifeRatio * 5.2, lifeRatio * 4.1, i);
        pDummy.scale.setScalar(s);
        pDummy.updateMatrix();
        pMesh.setMatrixAt(i, pDummy.matrix);
      }
      if (hasParticleWork) {
        pMesh.instanceMatrix.needsUpdate = true;
      }
    },
    updateSecondaryMotion(springPitch, springRoll, stressRatio, isBracing, elapsed) {
      const swayMag = Math.abs(springPitch) + Math.abs(springRoll);
      const rattle =
        stressRatio > 0.48
          ? Math.sin(elapsed * 32) * (stressRatio - 0.48) * (isBracing ? 0.025 : 0.065)
          : 0;

      // Dangle grip handles smoothly opposite to cargo spring roll/pitch
      for (let i = 0; i < gripHandles.length; i++) {
        const g = gripHandles[i];
        g.rotation.z = -springRoll * 1.35 + Math.sin(elapsed * 9.5 + i * Math.PI) * swayMag * 0.18;
        g.rotation.y = springPitch * 0.85;
      }

      // Rope bundle secondary pendulum sway
      if (slingMainRef && slingSubRef && slingKnotRef) {
        slingMainRef.rotation.z = springRoll * 0.9;
        slingMainRef.rotation.x = Math.PI / 2 - 0.18 + springPitch * 0.85;
        slingSubRef.rotation.z = -springRoll * 0.65;
        slingSubRef.rotation.x = Math.PI / 2 + 0.28 + springPitch * 1.05;
        slingKnotRef.position.x = THREE.MathUtils.clamp(-springRoll * 0.25, -0.1, 0.1);
        slingKnotRef.position.z = THREE.MathUtils.clamp(0.02 + springPitch * 0.2, -0.1, 0.12);
      }

      // Delicate internal elements (crystal spires, glass pane, chest lid/latch) quiver with fragile inertia
      for (let i = 0; i < fragileParts.length; i++) {
        const fp = fragileParts[i];
        const microOsc = Math.sin(elapsed * 13.5 + fp.phase) * Math.min(0.045, swayMag * 0.16);
        if (type === 'crystal') {
          fp.obj.position.y = fp.baseY + Math.sin(elapsed * 4.2 + fp.phase) * 0.022 + microOsc * 0.65;
          fp.obj.rotation.z = fp.baseRotZ + springRoll * 0.55 + rattle * 1.4;
          fp.obj.rotation.x = springPitch * 0.55;
        } else if (type === 'glass') {
          fp.obj.position.y = fp.baseY + rattle * 0.45;
          fp.obj.rotation.z = fp.baseRotZ + rattle * 0.65;
        } else {
          fp.obj.position.y = fp.baseY + Math.abs(microOsc) * 0.35;
          fp.obj.rotation.z = fp.baseRotZ + rattle * 0.8;
        }
      }
    },
    dispose() {
      glassTex?.dispose();
      surfaceTex?.dispose();
      ropeTex?.dispose();
      decalTextures.forEach((t) => t.dispose());
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
          const m = obj as THREE.Mesh | THREE.Points;
          m.geometry.dispose();
          const disposeMat = (mt: THREE.Material) => {
            if (mt !== outlineMat) mt.dispose();
          };
          if (Array.isArray(m.material)) m.material.forEach(disposeMat);
          else disposeMat(m.material);
        }
      });
    },
  };
}

export interface CargoTrailSystem {
  mesh: THREE.InstancedMesh;
  update: (
    dt: number,
    cargoPos: { x: number; y: number; z: number },
    groundSurface: { y: number; kind: string } | null,
    cargoYaw: number,
    cargoSpeed: number,
    weightFactor: number,
    wobbleIntensity: number,
    biomeId: string,
  ) => void;
  clear: () => void;
  dispose: () => void;
}

export function createCargoTrailSystem(): CargoTrailSystem {
  const MAX_TRAIL = 156;
  const geom = new THREE.BoxGeometry(1, 0.028, 1);
  const mat = new THREE.MeshToonMaterial({
    color: '#ffffff',
    gradientMap: getToonGradientTexture(),
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const mesh = new THREE.InstancedMesh(geom, mat, MAX_TRAIL);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;

  const tx = new Float32Array(MAX_TRAIL);
  const ty = new Float32Array(MAX_TRAIL);
  const tz = new Float32Array(MAX_TRAIL);
  const tYaw = new Float32Array(MAX_TRAIL);
  const tLen = new Float32Array(MAX_TRAIL);
  const tWid = new Float32Array(MAX_TRAIL);
  const tLife = new Float32Array(MAX_TRAIL);
  const tMaxLife = new Float32Array(MAX_TRAIL);
  const tKind = new Uint8Array(MAX_TRAIL); // 0=dust, 1=snow(thinning), 2=mud/wet, 3=fantasy arcane
  const tActive = new Uint8Array(MAX_TRAIL);

  const dummy = new THREE.Object3D();
  const cDustA = new THREE.Color('#d9a773');
  const cDustB = new THREE.Color('#c49363');
  const cSnowA = new THREE.Color('#e0f2fe');
  const cSnowB = new THREE.Color('#bae6fd');
  const cMudA = new THREE.Color('#5c4033');
  const cMudB = new THREE.Color('#38bdf8');
  const cArcaneA = new THREE.Color('#5eead4');
  const cArcaneB = new THREE.Color('#a78bfa');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < MAX_TRAIL; i++) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, cDustA);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  let cursor = 0;
  let lastSpawnX = 0;
  let lastSpawnZ = 0;
  let hasLastSpawn = false;
  let parity = 0;

  return {
    mesh,
    update(dt, cargoPos, groundSurface, cargoYaw, cargoSpeed, weightFactor, wobbleIntensity, biomeId) {
      if (groundSurface && cargoPos.y - groundSurface.y < 2.25 && (cargoSpeed > 0.35 || wobbleIntensity > 0.3)) {
        const distSinceLast = hasLastSpawn
          ? Math.hypot(cargoPos.x - lastSpawnX, cargoPos.z - lastSpawnZ)
          : 999;
        if (distSinceLast >= 0.24) {
          lastSpawnX = cargoPos.x;
          lastSpawnZ = cargoPos.z;
          hasLastSpawn = true;
          parity = (parity + 1) % 2;

          const idx = cursor;
          cursor = (cursor + 1) % MAX_TRAIL;

          const sk = groundSurface.kind;
          let kind = 0;
          if (sk === 'ice' || biomeId === 'snow') kind = 1;
          else if (sk === 'puddle' || biomeId === 'rain') kind = 2;
          else if (
            sk === 'rune' ||
            biomeId === 'floating_ruins' ||
            biomeId === 'rune_bridge' ||
            biomeId === 'magic_forest'
          ) {
            kind = 3;
          }

          const sideOffset = (parity === 0 ? 1 : -1) * (0.14 + wobbleIntensity * 0.24);
          const cosY = Math.cos(cargoYaw);
          const sinY = Math.sin(cargoYaw);

          tx[idx] = cargoPos.x + cosY * sideOffset;
          ty[idx] = groundSurface.y + 0.022;
          tz[idx] = cargoPos.z - sinY * sideOffset;
          tYaw[idx] = cargoYaw;
          tWid[idx] = THREE.MathUtils.clamp((0.36 + weightFactor * 0.34 + wobbleIntensity * 0.2) * (kind === 1 ? 1.08 : 1.0), 0.34, 0.96);
          tLen[idx] = THREE.MathUtils.clamp(0.4 + Math.min(0.45, cargoSpeed * 0.08) + weightFactor * 0.14, 0.42, 0.94);
          const maxL = kind === 1 ? 3.2 : kind === 3 ? 2.4 : 2.1;
          tMaxLife[idx] = maxL;
          tLife[idx] = maxL;
          tKind[idx] = kind;
          tActive[idx] = 1;

          if (kind === 1) tmpColor.copy(parity === 0 ? cSnowA : cSnowB);
          else if (kind === 2) tmpColor.copy(parity === 0 ? cMudA : cMudB);
          else if (kind === 3) tmpColor.copy(parity === 0 ? cArcaneA : cArcaneB);
          else tmpColor.copy(parity === 0 ? cDustA : cDustB);
          mesh.setColorAt(idx, tmpColor);
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
      }

      let dirty = false;
      for (let i = 0; i < MAX_TRAIL; i++) {
        if (tActive[i] === 0) continue;
        dirty = true;
        tLife[i] -= dt;
        if (tLife[i] <= 0) {
          tActive[i] = 0;
          dummy.scale.set(0, 0, 0);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const ratio = Math.max(0, tLife[i] / tMaxLife[i]);
        const kind = tKind[i];
        let sx = tWid[i];
        let sy = 1;
        let sz = tLen[i];

        if (kind === 1) {
          // Carved snow track visibly thins & narrows as fresh snow fills it in
          sx *= ratio * ratio;
          sy = Math.max(0.12, ratio);
          sz *= 0.65 + 0.35 * ratio;
        } else if (kind === 0) {
          // Dry dust widens slightly as wind disperses it before fading out
          sx *= 1 + (1 - ratio) * 0.36;
          sy = Math.max(0.08, ratio);
          sz *= 0.8 + 0.2 * ratio;
        } else {
          // Wet mud / arcane glow gradually shrinks cleanly
          const fade = Math.pow(ratio, 0.72);
          sx *= 0.45 + 0.55 * fade;
          sy = Math.max(0.1, fade);
          sz *= 0.6 + 0.4 * fade;
        }

        dummy.position.set(tx[i], ty[i], tz[i]);
        dummy.rotation.set(0, tYaw[i], 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }

      if (dirty) {
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    clear() {
      hasLastSpawn = false;
      cursor = 0;
      for (let i = 0; i < MAX_TRAIL; i++) {
        tActive[i] = 0;
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geom.dispose();
      mat.dispose();
    },
  };
}

