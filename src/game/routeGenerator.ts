import * as THREE from 'three';
import type { RouteConfig, RouteThemeId, Vec3Tuple } from '../types/game';
import {
  createProceduralWeatherSystem,
  createWindGustParticleSystem,
  getBiomeSequence,
  type SixLevelBiomes,
} from './weatherSystem';
import {
  addAnimeOutline,
  applyAnimeRimShader,
  applyStepWindShader,
  getAnimeOutlineMaterial,
  getToonGradientTexture,
} from './toonMaterials';

export type PlatformKind =
  | 'solid'
  | 'felt'
  | 'gingham'
  | 'ramp'
  | 'slide'
  | 'lift'
  | 'seesaw'
  | 'fragile'
  | 'rune'
  | 'ice'
  | 'puddle'
  | 'bounce'
  | 'narrow_beam'
  | 'rock_step'
  | 'stairs'
  | 'arch_bridge'
  | 'turntable'
  | 'stone_pillar'
  | 'winding_ridge'
  | 'roller_beam';

export interface RouteWaypoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
  cumDist: number;
  zoneIdx: number;
}

export interface CheckpointNode {
  index: number;
  levelNum: 1 | 2 | 3 | 4 | 5 | 6;
  isLevelGate: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  biomeName: string;
  levelTitle: string;
  seasonTag: string;
  reached: boolean;
  ringMat: THREE.MeshBasicMaterial;
  flagMat: THREE.MeshToonMaterial;
  ringMesh?: THREE.Mesh;
  chevMesh?: THREE.Mesh;
  lod?: THREE.LOD;
}

export interface CollectibleOrb {
  id: string;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  instanceIdx: number;
}

export interface SnowHazardPickup {
  id: string;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  instanceIdx: number;
  damagePct: number;
}

export interface PlatformSegment {
  id: string;
  kind: PlatformKind;
  baseX: number;
  baseY: number;
  baseZ: number;
  headingYaw: number;
  width: number;
  height: number;
  depth: number;
  slopeX?: number;
  amp?: number;
  freq?: number;
  phase?: number;
  spinSpeed?: number;
  currX: number;
  currY: number;
  currZ: number;
  currRoll: number;
  currSpin: number;
  active: boolean;
  telegraphing: boolean;
  fragileTimer: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshToonMaterial;
  outlineMeshes?: THREE.Mesh[];
  lodDetails?: THREE.Object3D[];
}

export interface HazardObstacle {
  id: string;
  kind:
    | 'swing_bar'
    | 'gate_pillar'
    | 'spin_gate'
    | 'arcane_pendulum'
    | 'crystal_spinner'
    | 'rune_pulse_pillar'
    | 'hammer_gantry'
    | 'damage_pad'
    | 'damage_crate';
  baseX: number;
  baseY: number;
  baseZ: number;
  headingYaw: number;
  length: number;
  radius: number;
  freq: number;
  phase: number;
  currX: number;
  currY: number;
  currZ: number;
  currAngle: number;
  damagePct?: number;
  cooldownKey?: string;
  mesh: THREE.Object3D;
  extraMesh?: THREE.Object3D;
  outlineMeshes?: THREE.Mesh[];
  controlsMesh?: boolean;
}

export interface PathProgressInfo {
  progressPct: number;
  currentDist: number;
  pathYaw: number;
  distToGoal: number;
  nearestY: number;
  zoneIdx: number;
}

export interface SceneCullingStats {
  visiblePlatforms: number;
  totalPlatforms: number;
  visibleObstacles: number;
  totalObstacles: number;
  visibleInstances: number;
  totalInstances: number;
  occludedCount: number;
}

export interface GeneratedRoute {
  group: THREE.Group;
  platforms: PlatformSegment[];
  obstacles: HazardObstacle[];
  checkpoints: CheckpointNode[];
  orbs: CollectibleOrb[];
  snowHazards: SnowHazardPickup[];
  biomeSequence: SixLevelBiomes;
  occludables: THREE.Mesh[];
  weatherPoints: THREE.Points | null;
  waypoints: RouteWaypoint[];
  totalLength: number;
  goalPos: Vec3Tuple;
  goalYaw: number;
  goalZ: number;
  minPlatformY: number;
  collectOrb: (orb: CollectibleOrb) => void;
  collectSnowHazard: (hazard: SnowHazardPickup) => void;
  computePathProgress: (pos: Vec3Tuple) => PathProgressInfo;
  updateCullingAndLOD: (
    camera: THREE.Camera,
    frustum: THREE.Frustum,
    camForward: THREE.Vector3,
    qualityTier: 'low' | 'medium' | 'high',
    outStats?: SceneCullingStats,
  ) => void;
  updateDynamicWorld: (
    elapsed: number,
    dt: number,
    qualityRatio: number,
    fallSpeedOverride?: number,
    focusPos?: Vec3Tuple,
    weatherCtx?: {
      biomeId?: RouteThemeId;
      windBiasX?: number;
      eventIntensity?: number;
      pixelRatio?: number;
      cargoIntegrity?: number;
      currentDist?: number;
      syncIntensity?: number;
      nightFactor?: number;
      fogColor?: THREE.Color;
      fogNear?: number;
      fogFar?: number;
    },
  ) => void;
  dispose: () => void;
}

function createRng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function configureTex(tex: THREE.CanvasTexture, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

function createCheckeredGoalTexture(accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 8; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : accent;
      ctx.fillRect(x * 32, y * 32, 32, 32);
    }
  }
  return configureTex(new THREE.CanvasTexture(c));
}

function createLevelBannerTexture(
  levelNum: number,
  title: string,
  accentHex: string,
  isFinishGate = false,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 128);

  if (isFinishGate) {
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : accentHex;
      ctx.fillRect(i * 32, 0, 32, 16);
      ctx.fillRect(i * 32, 112, 32, 16);
    }
  } else {
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 112);
  }

  ctx.setLineDash([10, 8]);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 22, 476, 84);
  ctx.setLineDash([]);

  ctx.fillStyle = accentHex;
  ctx.font = '800 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    isFinishGate ? `GARIS FINISH LEVEL ${levelNum - 1} -> LEVEL ${levelNum}/6` : `LEVEL ${levelNum} / 6`,
    256,
    54,
  );

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px sans-serif';
  ctx.fillText(title.toUpperCase(), 256, 92);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createTurnChevronTexture(accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(28, 78);
  ctx.lineTo(64, 34);
  ctx.lineTo(100, 78);
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(36, 98);
  ctx.lineTo(64, 64);
  ctx.lineTo(92, 98);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTactileCraftTexture(
  kind: 'felt' | 'wood' | 'trim' | 'gingham' | 'mural' | 'ice' | 'rune',
  primaryHex = '#ffffff',
  secondaryHex = '#e2e8f0',
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  if (kind === 'felt') {
    ctx.fillStyle = primaryHex;
    ctx.fillRect(0, 0, 256, 256);
    // Soft woven felt fibers
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.09)';
      const fx = (i * 73) % 256;
      const fy = (i * 139) % 256;
      ctx.fillRect(fx, fy, 4, 2);
    }
    // Quilted diamond stitch pattern
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    for (let i = -256; i < 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 256, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + 256, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  } else if (kind === 'wood') {
    ctx.fillStyle = primaryHex;
    ctx.fillRect(0, 0, 256, 256);
    // Horizontal planks like Sackboy wood deck
    for (let y = 0; y < 256; y += 42) {
      ctx.fillStyle = (y / 42) % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, y, 256, 40);
      ctx.strokeStyle = 'rgba(25, 14, 7, 0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      // Subtle wood grain waves
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(30, 15, 5, 0.18)';
      ctx.beginPath();
      ctx.moveTo(0, y + 20);
      ctx.bezierCurveTo(80, y + 14, 175, y + 27, 256, y + 19);
      ctx.stroke();
      // Craft nail dots
      ctx.fillStyle = 'rgba(255, 240, 220, 0.35)';
      ctx.beginPath();
      ctx.arc(16, y + 20, 2.5, 0, Math.PI * 2);
      ctx.arc(240, y + 20, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'trim') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 256);
    // Fabric weave + stitched seam lines
    for (let i = 0; i < 256; i += 8) {
      ctx.fillStyle = i % 16 === 0 ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, i, 256, 3);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(10, 10, 236, 236);
    ctx.setLineDash([]);
  } else if (kind === 'gingham') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 256);
    const cell = 32;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        if ((x + y) % 2 === 0) {
          ctx.fillStyle = primaryHex;
          ctx.globalAlpha = 0.78;
          ctx.fillRect(x * cell, y * cell, cell, cell);
        } else if (x % 2 === 0) {
          ctx.fillStyle = primaryHex;
          ctx.globalAlpha = 0.34;
          ctx.fillRect(x * cell, y * cell, cell, cell);
        }
      }
    }
    ctx.globalAlpha = 1;
  } else if (kind === 'mural') {
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, 0, 256, 256);
    // Framed timber paneling + leaf stencil mural like Sackboy backdrop walls
    ctx.strokeStyle = 'rgba(40, 24, 15, 0.55)';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 242, 242);
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.strokeRect(20, 20, 216, 216);
    // Stenciled organic leaf/petal motif
    ctx.strokeStyle = 'rgba(217, 119, 6, 0.42)';
    ctx.lineWidth = 5;
    for (let i = 0; i < 3; i++) {
      const cy = 72 + i * 56;
      ctx.beginPath();
      ctx.ellipse(98, cy, 24, 12, -0.45, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(158, cy, 24, 12, 0.45, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (kind === 'ice') {
    ctx.fillStyle = '#f0f9ff';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 34, 0);
      ctx.lineTo(i * 34 + 54, 256);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.72)';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, 232, 232);
    ctx.beginPath();
    ctx.arc(128, 128, 66, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(128, 36);
    ctx.lineTo(220, 128);
    ctx.lineTo(128, 220);
    ctx.lineTo(36, 128);
    ctx.closePath();
    ctx.stroke();
  }

  void secondaryHex;
  return configureTex(new THREE.CanvasTexture(c));
}

function createSurfaceBumpTexture(kind: 'rock' | 'bark'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);

  if (kind === 'rock') {
    for (let i = 0; i < 160; i++) {
      const shade = 75 + ((i * 37) % 120);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect((i * 53) % 120, (i * 89) % 120, 6 + (i % 8), 5 + (i % 7));
    }
    ctx.strokeStyle = '#383838';
    ctx.lineWidth = 2;
    for (let y = 16; y < 128; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(48, y + 6);
      ctx.lineTo(96, y - 5);
      ctx.lineTo(128, y + 2);
      ctx.stroke();
    }
  } else {
    for (let x = 0; x < 128; x += 12) {
      const shade = 80 + ((x * 23) % 90);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(x, 0, 7, 128);
      ctx.strokeStyle = '#3c3c3c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 3, 0);
      ctx.lineTo(x + (x % 24 === 0 ? 6 : 1), 64);
      ctx.lineTo(x + 4, 128);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export function buildRouteWorld(
  route: RouteConfig,
  seed: number,
  skyCubeTex?: THREE.CubeTexture,
): GeneratedRoute {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const platforms: PlatformSegment[] = [];
  const obstacles: HazardObstacle[] = [];
  const checkpoints: CheckpointNode[] = [];
  const orbs: CollectibleOrb[] = [];
  const snowHazards: SnowHazardPickup[] = [];
  const occludables: THREE.Mesh[] = [];
  const disposableTextures: THREE.Texture[] = [];
  const waypoints: RouteWaypoint[] = [];
  const biomeSequence = getBiomeSequence(route.id);

  // Occlusion Culling, Frustum Culling & Multi-Tier LOD registries (zero per-frame GC)
  interface TerrainOccluderAABB {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
    cx: number;
    cy: number;
    cz: number;
  }
  interface CullableInstanceBatch {
    inst: THREE.InstancedMesh;
    totalCount: number;
    matrices: Float32Array;
    colors: Float32Array | null;
    px: Float32Array;
    py: Float32Array;
    pz: Float32Array;
    radius: number;
    maxDistLow: number;
    maxDistMed: number;
    maxDistHigh: number;
    allowOcclusion: boolean;
    prevVisibleCount: number;
  }
  interface CullablePropMesh {
    obj: THREE.Object3D;
    x: number;
    y: number;
    z: number;
    radius: number;
    maxDistLow: number;
    maxDistMed: number;
    maxDistHigh: number;
    allowOcclusion: boolean;
  }

  const terrainOccluders: TerrainOccluderAABB[] = [];
  const instancedBatches: CullableInstanceBatch[] = [];
  const cullableProps: CullablePropMesh[] = [];
  const lodNodes: THREE.LOD[] = [];
  const _cullSphere = new THREE.Sphere();
  const _camPosTmp = new THREE.Vector3();

  const registerCullableBatch = (
    inst: THREE.InstancedMesh,
    totalCount: number,
    radius: number,
    maxDists: [number, number, number],
    allowOcclusion = true,
  ) => {
    inst.frustumCulled = false;
    const srcMat = inst.instanceMatrix.array as Float32Array;
    const matrices = new Float32Array(totalCount * 16);
    matrices.set(srcMat.subarray(0, totalCount * 16));

    const px = new Float32Array(totalCount);
    const py = new Float32Array(totalCount);
    const pz = new Float32Array(totalCount);
    for (let i = 0; i < totalCount; i++) {
      const off = i * 16;
      px[i] = matrices[off + 12];
      py[i] = matrices[off + 13];
      pz[i] = matrices[off + 14];
    }

    let colors: Float32Array | null = null;
    if (inst.instanceColor) {
      const srcCol = inst.instanceColor.array as Float32Array;
      colors = new Float32Array(totalCount * 3);
      colors.set(srcCol.subarray(0, totalCount * 3));
    }

    instancedBatches.push({
      inst,
      totalCount,
      matrices,
      colors,
      px,
      py,
      pz,
      radius,
      maxDistLow: maxDists[0],
      maxDistMed: maxDists[1],
      maxDistHigh: maxDists[2],
      allowOcclusion,
      prevVisibleCount: totalCount,
    });
  };

  // Shared tactile craft CanvasTextures
  const woodTex = createTactileCraftTexture('wood', '#d6b69c');
  const trimTex = createTactileCraftTexture('trim');
  const muralTex = createTactileCraftTexture('mural');
  const iceTex = createTactileCraftTexture('ice');
  const runeTex = createTactileCraftTexture('rune');
  const turnTex = createTurnChevronTexture('#fbbf24');
  const rockBumpTex = createSurfaceBumpTexture('rock');
  const barkBumpTex = createSurfaceBumpTexture('bark');
  disposableTextures.push(woodTex, trimTex, muralTex, iceTex, runeTex, turnTex, rockBumpTex, barkBumpTex);

  // Cel-shaded anime toon gradient, outline material & stepped wind shader uniform
  const toonGradient = getToonGradientTexture();
  const outlineMat = getAnimeOutlineMaterial();
  const windTimeUniform = { value: 0 };

  // Per-Level Pooled Anime Toon Materials
  const levelFeltMats: THREE.MeshToonMaterial[] = [];
  const levelWoodMats: THREE.MeshToonMaterial[] = [];
  const levelGinghamMats: THREE.MeshToonMaterial[] = [];
  const levelTrimMats: THREE.MeshToonMaterial[] = [];
  const levelRampMats: THREE.MeshToonMaterial[] = [];
  const levelRockMats: THREE.MeshToonMaterial[] = [];
  const levelTurntableMats: THREE.MeshToonMaterial[] = [];

  biomeSequence.forEach((b) => {
    const fTex = createTactileCraftTexture('felt', '#ffffff');
    const gTex = createTactileCraftTexture('gingham', b.checkeredHex);
    disposableTextures.push(fTex, gTex);

    levelFeltMats.push(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          map: fTex,
          color: b.grassHex,
          gradientMap: toonGradient,
        }),
        0.58,
      ),
    );
    levelWoodMats.push(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          map: woodTex,
          color: b.woodHex,
          gradientMap: toonGradient,
        }),
        0.62,
      ),
    );
    levelGinghamMats.push(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          map: gTex,
          color: '#ffffff',
          gradientMap: toonGradient,
        }),
        0.58,
      ),
    );
    levelTrimMats.push(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          map: trimTex,
          color: b.trimHex,
          gradientMap: toonGradient,
        }),
        0.75,
      ),
    );
    levelRampMats.push(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          map: woodTex,
          color: b.groundSecondary,
          gradientMap: toonGradient,
        }),
        0.62,
      ),
    );
    levelRockMats.push(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          color: b.rockHex,
          bumpMap: rockBumpTex,
          bumpScale: 0.06,
          gradientMap: toonGradient,
        }),
        0.78,
      ),
    );
    levelTurntableMats.push(
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          map: woodTex,
          color: b.trimHex,
          gradientMap: toonGradient,
        }),
        0.72,
      ),
    );
  });

  const sharedCheckpointPoleMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#7c4a2d',
      gradientMap: toonGradient,
    }),
    0.72,
  );

  // Shared obstacle & special platform anime cel materials
  const sharedBarMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#fb7185',
      gradientMap: toonGradient,
    }),
    0.92,
  );
  const sharedSpinMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#ef4444',
      gradientMap: toonGradient,
    }),
    0.92,
  );
  const sharedPillarMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#5c3a21',
      gradientMap: toonGradient,
      transparent: true,
      opacity: 1,
    }),
    0.75,
  );
  const sharedIceMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      map: iceTex,
      color: '#bae6fd',
      gradientMap: toonGradient,
    }),
    0.88,
  );
  const sharedPuddleMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      map: iceTex,
      color: '#38bdf8',
      gradientMap: toonGradient,
    }),
    0.88,
  );
  const sharedSeesawMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      map: woodTex,
      color: '#d97706',
      gradientMap: toonGradient,
    }),
    0.78,
  );
  const sharedBounceMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      map: trimTex,
      color: '#ec4899',
      gradientMap: toonGradient,
    }),
    0.95,
  );
  const sharedSlideMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      map: woodTex,
      color: '#c27438',
      gradientMap: toonGradient,
    }),
    0.78,
  );
  const sharedRollerOrangeMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#ea580c',
      gradientMap: toonGradient,
    }),
    0.85,
  );
  const sharedRollerYellowMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#facc15',
      gradientMap: toonGradient,
    }),
    0.92,
  );
  const sharedRollerSeamMat = new THREE.MeshToonMaterial({
    color: '#1e293b',
    gradientMap: toonGradient,
  });
  const sharedCyanDiscMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#06b6d4',
      gradientMap: toonGradient,
    }),
    0.86,
  );
  const sharedGantryGreenMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#22c55e',
      gradientMap: toonGradient,
    }),
    0.88,
  );
  const sharedGantrySlateMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#475569',
      gradientMap: toonGradient,
    }),
    0.78,
  );
  const hazardStripeCanvas = document.createElement('canvas');
  hazardStripeCanvas.width = 128;
  hazardStripeCanvas.height = 128;
  const hCtx = hazardStripeCanvas.getContext('2d')!;
  hCtx.fillStyle = '#dc2626';
  hCtx.fillRect(0, 0, 128, 128);
  hCtx.fillStyle = '#facc15';
  for (let s = -128; s < 256; s += 32) {
    hCtx.beginPath();
    hCtx.moveTo(s, 0);
    hCtx.lineTo(s + 16, 0);
    hCtx.lineTo(s + 144, 128);
    hCtx.lineTo(s + 128, 128);
    hCtx.closePath();
    hCtx.fill();
  }
  const hazardStripeTex = new THREE.CanvasTexture(hazardStripeCanvas);
  hazardStripeTex.colorSpace = THREE.SRGBColorSpace;
  hazardStripeTex.wrapS = THREE.RepeatWrapping;
  hazardStripeTex.wrapT = THREE.RepeatWrapping;
  disposableTextures.push(hazardStripeTex);

  const sharedDamagePadMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      map: hazardStripeTex,
      color: '#ffffff',
      emissive: '#991b1b',
      emissiveIntensity: 0.35,
      gradientMap: toonGradient,
    }),
    0.92,
  );
  const sharedDamageBeaconMat = new THREE.MeshToonMaterial({
    color: '#fb7185',
    emissive: '#ef4444',
    emissiveIntensity: 0.68,
    gradientMap: toonGradient,
  });
  const chevronMat = new THREE.MeshBasicMaterial({
    map: turnTex,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const chevronGeo = new THREE.PlaneGeometry(3.2, 3.2);

  // Collect decorative & platform sub-part instances to batch into InstancedMeshes at the end
  const trimPlacements: { x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; color: string }[] = [];
  const scallopPlacements: { x: number; y: number; z: number; yaw: number; color: string }[] = [];
  const tuftPlacements: { x: number; y: number; z: number; s: number; color: string }[] = [];
  const fencePlacements: { x: number; y: number; z: number; yaw: number }[] = [];
  const subBoxPlacements: { x: number; y: number; z: number; yaw: number; slopeX: number; sx: number; sy: number; sz: number; color: string }[] = [];
  const subOctCapPlacements: { x: number; y: number; z: number; yaw: number; r: number; h: number; color: string }[] = [];
  const subRockSpurPlacements: { x: number; y: number; z: number; yaw: number; s: number; color: string }[] = [];
  const checkpointPolePlacements: { x: number; y: number; z: number; yaw: number; h: number }[] = [];

  const subEuler = new THREE.Euler();
  const subOffset = new THREE.Vector3();
  const pushLocalSubBox = (
    cx: number,
    cy: number,
    cz: number,
    yaw: number,
    slopeX: number,
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number,
    color: string,
  ) => {
    subEuler.set(slopeX, yaw, 0, 'YXZ');
    subOffset.set(lx, ly, lz).applyEuler(subEuler);
    subBoxPlacements.push({
      x: cx + subOffset.x,
      y: cy + subOffset.y,
      z: cz + subOffset.z,
      yaw,
      slopeX,
      sx,
      sy,
      sz,
      color,
    });
  };

  let minPlatformY = 0;
  let totalOrbCounter = 0;
  let totalSnowHazardCounter = 0;

  const forwardVec = (yaw: number) => ({ fx: -Math.sin(yaw), fz: -Math.cos(yaw) });
  const rightVec = (yaw: number) => ({ rx: Math.cos(yaw), rz: -Math.sin(yaw) });

  const makePlatform = (
    id: string,
    kind: PlatformKind,
    zoneIdx: number,
    x: number,
    y: number,
    z: number,
    headingYaw: number,
    w: number,
    h: number,
    d: number,
    opts?: {
      slopeX?: number;
      amp?: number;
      freq?: number;
      phase?: number;
      spinSpeed?: number;
      turntableTheme?: 'sky_disc';
    },
  ) => {
    const zIdx = Math.max(0, Math.min(5, zoneIdx));
    const biome = biomeSequence[zIdx];

    let mat: THREE.MeshToonMaterial;
    if (kind === 'ice') {
      mat = sharedIceMat;
    } else if (kind === 'puddle') {
      mat = sharedPuddleMat;
    } else if (kind === 'seesaw') {
      mat = sharedSeesawMat;
    } else if (kind === 'bounce') {
      mat = sharedBounceMat;
    } else if (kind === 'slide') {
      mat = sharedSlideMat;
    } else if (kind === 'roller_beam') {
      mat = sharedRollerOrangeMat;
    } else if (kind === 'gingham') {
      mat = levelGinghamMats[zIdx];
    } else if (kind === 'felt') {
      mat = levelFeltMats[zIdx];
    } else if (kind === 'ramp' || kind === 'stairs') {
      mat = levelRampMats[zIdx];
    } else if (kind === 'rock_step' || kind === 'stone_pillar' || kind === 'winding_ridge') {
      mat = levelRockMats[zIdx];
    } else if (kind === 'turntable') {
      mat = opts?.turntableTheme === 'sky_disc' ? sharedCyanDiscMat : levelTurntableMats[zIdx];
    } else if (kind === 'rune') {
      mat = new THREE.MeshToonMaterial({
        map: runeTex,
        color: '#2dd4bf',
        gradientMap: toonGradient,
        transparent: true,
        opacity: 0.92,
      });
    } else if (kind === 'fragile') {
      mat = new THREE.MeshToonMaterial({
        map: woodTex,
        color: '#f59e0b',
        gradientMap: toonGradient,
      });
    } else {
      mat = levelWoodMats[zIdx];
    }

    let geo: THREE.BufferGeometry;
    if (kind === 'turntable') {
      geo = new THREE.CylinderGeometry(w * 0.5, w * 0.54, h, 20);
    } else if (kind === 'stone_pillar') {
      geo = new THREE.CylinderGeometry(w * 0.5, w * 0.58, h, 8);
    } else if (kind === 'roller_beam') {
      geo = new THREE.CylinderGeometry(w * 0.5, w * 0.5, d, 18);
      geo.rotateX(Math.PI / 2);
    } else {
      geo = new THREE.BoxGeometry(w, h, d);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = headingYaw;
    if (opts?.slopeX) {
      mesh.rotation.x = opts.slopeX;
    }
    const meshY = kind === 'roller_beam' ? y - w * 0.5 : y - h / 2;
    mesh.position.set(x, meshY, z);
    mesh.receiveShadow = true;
    mesh.castShadow =
      kind === 'turntable' ||
      kind === 'seesaw' ||
      kind === 'lift' ||
      kind === 'bounce' ||
      kind === 'slide' ||
      kind === 'stone_pillar' ||
      kind === 'winding_ridge' ||
      kind === 'narrow_beam' ||
      kind === 'roller_beam';
    const outlineMeshes: THREE.Mesh[] = [];
    const lodDetails: THREE.Object3D[] = [];
    if (
      kind === 'turntable' ||
      kind === 'seesaw' ||
      kind === 'lift' ||
      kind === 'bounce' ||
      kind === 'slide' ||
      kind === 'stone_pillar' ||
      kind === 'narrow_beam' ||
      kind === 'winding_ridge' ||
      kind === 'roller_beam'
    ) {
      outlineMeshes.push(addAnimeOutline(mesh, 1.028, outlineMat));
    }
    group.add(mesh);

    // Register large static decks as terrain occluders for downstream props/obstacles
    if (
      w >= 4.6 &&
      d >= 3.8 &&
      h >= 0.9 &&
      kind !== 'slide' &&
      kind !== 'lift' &&
      kind !== 'seesaw' &&
      kind !== 'turntable' &&
      kind !== 'roller_beam'
    ) {
      const cosH = Math.abs(Math.cos(headingYaw));
      const sinH = Math.abs(Math.sin(headingYaw));
      const halfSpanX = (w * cosH + d * sinH) * 0.5 - 0.28;
      const halfSpanZ = (w * sinH + d * cosH) * 0.5 - 0.28;
      if (halfSpanX > 0.6 && halfSpanZ > 0.6) {
        terrainOccluders.push({
          minX: x - halfSpanX,
          maxX: x + halfSpanX,
          minY: meshY - h * 0.5 + 0.08,
          maxY: meshY + h * 0.5 - 0.08,
          minZ: z - halfSpanZ,
          maxZ: z + halfSpanZ,
          cx: x,
          cy: meshY,
          cz: z,
        });
      }
    }

    const slopeRad = opts?.slopeX || 0;

    // Batched static 3D sculpted sub-parts per platform type (zero per-segment draw calls!)
    if (kind === 'roller_beam') {
      const rBeam = w * 0.5;
      for (const ringZ of [-d * 0.34, 0, d * 0.34]) {
        const collar = new THREE.Mesh(
          new THREE.TorusGeometry(rBeam + 0.03, 0.085, 8, 22),
          sharedRollerYellowMat,
        );
        collar.position.z = ringZ;
        mesh.add(collar);
        lodDetails.push(collar);
      }
      const seamA = new THREE.Mesh(new THREE.BoxGeometry(0.11, rBeam * 2.04, d * 0.99), sharedRollerSeamMat);
      const seamB = new THREE.Mesh(new THREE.BoxGeometry(rBeam * 2.04, 0.11, d * 0.99), sharedRollerSeamMat);
      mesh.add(seamA, seamB);
      lodDetails.push(seamA, seamB);
    } else if (kind === 'rock_step') {
      pushLocalSubBox(x, meshY, z, headingYaw, slopeRad, 0, h / 2 - 0.04, 0, w * 0.92, 0.14, d * 0.92, biome.grassHex);
      subEuler.set(slopeRad, headingYaw, 0, 'YXZ');
      subOffset.set(-w * 0.28, -h * 0.18, d * 0.22).applyEuler(subEuler);
      subRockSpurPlacements.push({
        x: x + subOffset.x,
        y: meshY + subOffset.y,
        z: z + subOffset.z,
        yaw: headingYaw,
        s: Math.min(w, d) * 0.42,
        color: biome.rockHex,
      });
    } else if (kind === 'stairs') {
      const numSteps = 5;
      for (let st = 0; st < numSteps; st++) {
        const frac = (st + 0.5) / numSteps - 0.5;
        pushLocalSubBox(x, meshY, z, headingYaw, slopeRad, 0, h / 2 + 0.05, -frac * d, w * 0.96, 0.16, d / numSteps, biome.trimHex);
      }
    } else if (kind === 'narrow_beam') {
      pushLocalSubBox(x, meshY, z, headingYaw, slopeRad, -w * 0.5 + 0.07, h / 2 + 0.09, 0, 0.14, 0.18, d, biome.trimHex);
      pushLocalSubBox(x, meshY, z, headingYaw, slopeRad, w * 0.5 - 0.07, h / 2 + 0.09, 0, 0.14, 0.18, d, biome.trimHex);
    } else if (kind === 'arch_bridge') {
      pushLocalSubBox(x, meshY, z, headingYaw, slopeRad, -w * 0.48, h / 2 + 0.28, 0, 0.16, 0.55, d * 0.94, biome.trimHex);
      pushLocalSubBox(x, meshY, z, headingYaw, slopeRad, w * 0.48, h / 2 + 0.28, 0, 0.16, 0.55, d * 0.94, biome.trimHex);
    } else if (kind === 'turntable') {
      const isSkyDisc = opts?.turntableTheme === 'sky_disc';
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(w * 0.46, isSkyDisc ? 0.14 : 0.12, 8, 22),
        isSkyDisc ? sharedRollerYellowMat : levelGinghamMats[zIdx],
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = h / 2 + 0.02;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.88, 0.09, isSkyDisc ? 0.36 : 0.24),
        isSkyDisc ? sharedRollerYellowMat : levelWoodMats[zIdx],
      );
      spoke.position.y = h / 2 + 0.03;
      mesh.add(ring, spoke);
      lodDetails.push(ring, spoke);
      if (isSkyDisc) {
        const crossSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, w * 0.88), sharedRollerYellowMat);
        crossSpoke.position.y = h / 2 + 0.03;
        mesh.add(crossSpoke);
        lodDetails.push(crossSpoke);
      }
    } else if (kind === 'stone_pillar') {
      subOctCapPlacements.push({ x, y: meshY + h / 2 - 0.11, z, yaw: headingYaw, r: w * 0.53, h: 0.22, color: biome.trimHex });
      subOctCapPlacements.push({ x, y: meshY + h / 2 - 0.01, z, yaw: headingYaw, r: w * 0.45, h: 0.08, color: biome.grassHex });
      subOctCapPlacements.push({ x, y: meshY + h / 2 - 1.65, z, yaw: headingYaw, r: w * 0.57, h: 0.35, color: biome.trimHex });
    } else if (kind === 'winding_ridge') {
      pushLocalSubBox(x, meshY, z, headingYaw, slopeRad, 0, h / 2 - 0.02, 0, w * 0.84, 0.1, d * 0.96, biome.grassHex);
      subEuler.set(slopeRad, headingYaw, 0, 'YXZ');
      for (let side = -1; side <= 1; side += 2) {
        for (let r = -1; r <= 1; r++) {
          subOffset.set(side * (w * 0.46), -0.15, r * (d * 0.28)).applyEuler(subEuler);
          subRockSpurPlacements.push({
            x: x + subOffset.x,
            y: meshY + subOffset.y,
            z: z + subOffset.z,
            yaw: headingYaw + r,
            s: 0.45,
            color: biome.rockHex,
          });
        }
      }
    }

    const isStaticDeck =
      kind === 'solid' ||
      kind === 'felt' ||
      kind === 'gingham' ||
      kind === 'ice' ||
      kind === 'puddle' ||
      kind === 'arch_bridge';
    if (isStaticDeck) {
      const { rx, rz } = rightVec(headingYaw);
      const { fx, fz } = forwardVec(headingYaw);

      if (kind === 'felt') {
        const sideStep = Math.max(1.15, d / Math.max(2, Math.round(d / 1.35)));
        for (let off = -d * 0.42; off <= d * 0.42 + 0.05; off += sideStep) {
          scallopPlacements.push({
            x: x - rx * (w * 0.5 + 0.04) + fx * off,
            y: y - 0.18,
            z: z - rz * (w * 0.5 + 0.04) + fz * off,
            yaw: headingYaw + Math.PI / 2,
            color: biome.grassHex,
          });
          scallopPlacements.push({
            x: x + rx * (w * 0.5 + 0.04) + fx * off,
            y: y - 0.18,
            z: z + rz * (w * 0.5 + 0.04) + fz * off,
            yaw: headingYaw - Math.PI / 2,
            color: biome.grassHex,
          });
        }
        for (let t = 0; t < 4; t++) {
          const edgeSide = t % 2 === 0 ? -1 : 1;
          const fOff = (rng() - 0.5) * (d * 0.72);
          tuftPlacements.push({
            x: x + rx * edgeSide * (w * 0.41) + fx * fOff,
            y,
            z: z + rz * edgeSide * (w * 0.41) + fz * fOff,
            s: 0.75 + rng() * 0.45,
            color: biome.foliageHex,
          });
        }
      } else if (kind === 'solid' || kind === 'gingham') {
        const railColor = kind === 'gingham' ? biome.checkeredHex : biome.trimHex;
        trimPlacements.push({
          x: x - rx * (w * 0.5 + 0.14),
          y: y - 0.06,
          z: z - rz * (w * 0.5 + 0.14),
          yaw: headingYaw,
          sx: 0.36,
          sy: 0.28,
          sz: d + 0.28,
          color: railColor,
        });
        trimPlacements.push({
          x: x + rx * (w * 0.5 + 0.14),
          y: y - 0.06,
          z: z + rz * (w * 0.5 + 0.14),
          yaw: headingYaw,
          sx: 0.36,
          sy: 0.28,
          sz: d + 0.28,
          color: railColor,
        });

        if (rng() > 0.34) {
          const fenceSide = rng() > 0.5 ? -1 : 1;
          fencePlacements.push({
            x: x + rx * fenceSide * (w * 0.52),
            y,
            z: z + rz * fenceSide * (w * 0.52),
            yaw: headingYaw,
          });
        }
      }
    } else if (kind === 'lift' || kind === 'bounce' || kind === 'slide') {
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.08, 0.09, d + 0.08),
        levelTrimMats[zIdx],
      );
      trim.position.y = h / 2 - 0.04;
      mesh.add(trim);
      lodDetails.push(trim);
    }

    minPlatformY = Math.min(minPlatformY, y);

    platforms.push({
      id,
      kind,
      baseX: x,
      baseY: y,
      baseZ: z,
      headingYaw,
      width: w,
      height: h,
      depth: d,
      slopeX: opts?.slopeX,
      amp: opts?.amp ?? 0,
      freq: opts?.freq ?? 1,
      phase: opts?.phase ?? rng() * Math.PI * 2,
      spinSpeed: opts?.spinSpeed ?? (kind === 'turntable' ? 0.65 : 0),
      currX: x,
      currY: y,
      currZ: z,
      currRoll: 0,
      currSpin: 0,
      active: true,
      telegraphing: false,
      fragileTimer: 0,
      mesh,
      mat,
      outlineMeshes,
      lodDetails,
    });
  };

  // 1. Start Pickup Platform (Felt & Wood Craft Courtyard)
  makePlatform('start', 'felt', 0, 0, 0, 1.5, 0, 10, 1.6, 10);

  const archMat = levelTrimMats[0];
  const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 3.8, 8), archMat);
  postL.position.set(-4.4, 1.9, 0.5);
  const postR = postL.clone();
  postR.position.x = 4.4;
  const startBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(7.6, 1.45),
    new THREE.MeshToonMaterial({
      map: createLevelBannerTexture(1, biomeSequence[0].levelTitle, biomeSequence[0].trimHex),
      gradientMap: toonGradient,
      side: THREE.DoubleSide,
    }),
  );
  startBanner.position.set(0, 3.8, 0.5);
  group.add(postL, postR, startBanner);
  occludables.push(postL, postR);
  cullableProps.push(
    { obj: postL, x: -4.4, y: 1.9, z: 0.5, radius: 2.2, maxDistLow: 55, maxDistMed: 78, maxDistHigh: 110, allowOcclusion: false },
    { obj: postR, x: 4.4, y: 1.9, z: 0.5, radius: 2.2, maxDistLow: 55, maxDistMed: 78, maxDistHigh: 110, allowOcclusion: false },
    { obj: startBanner, x: 0, y: 3.8, z: 0.5, radius: 4.2, maxDistLow: 55, maxDistMed: 78, maxDistHigh: 110, allowOcclusion: false },
  );

  let cursorX = 0;
  let cursorY = 0;
  let cursorZ = -3.5;
  let cursorYaw = 0;
  let cumDist = 0;
  waypoints.push({ x: 0, y: 0, z: 1.5, yaw: 0, cumDist: 0, zoneIdx: 0 });
  cumDist += 5.0;
  waypoints.push({ x: cursorX, y: cursorY, z: cursorZ, yaw: cursorYaw, cumDist, zoneIdx: 0 });

  const advanceCursor = (dist: number, zoneIdx: number, deltaY = 0) => {
    const { fx, fz } = forwardVec(cursorYaw);
    cursorX += fx * dist;
    cursorY += deltaY;
    cursorZ += fz * dist;
    cumDist += Math.hypot(dist, deltaY);
    waypoints.push({ x: cursorX, y: cursorY, z: cursorZ, yaw: cursorYaw, cumDist, zoneIdx });
  };

  const maybeSpawnOrb = (x: number, y: number, z: number) => {
    orbs.push({
      id: `orb-${totalOrbCounter}`,
      x,
      y: y + 1.05,
      z,
      collected: false,
      instanceIdx: totalOrbCounter,
    });
    totalOrbCounter++;
  };

  const maybeSpawnSnowHazard = (x: number, y: number, z: number, yaw: number, latOffset = 0) => {
    const { rx, rz } = rightVec(yaw);
    snowHazards.push({
      id: `snowhaz-${totalSnowHazardCounter}`,
      x: x + rx * latOffset,
      y: y + 0.92,
      z: z + rz * latOffset,
      collected: false,
      instanceIdx: totalSnowHazardCounter,
      damagePct: 10,
    });
    totalSnowHazardCounter++;
  };

  // Level Finish Gate / Checkpoint Turning Plaza (enters new Level!)
  const placeCheckpointGate = (
    cpIndex: number,
    levelNum: 1 | 2 | 3 | 4 | 5 | 6,
    isLevelGate: boolean,
    turnDeltaRad: number,
    zoneIdx: number,
  ) => {
    const activeBiome = biomeSequence[zoneIdx];
    const plazaSize = isLevelGate ? 9.8 : 7.4;
    const { fx, fz } = forwardVec(cursorYaw);
    const centerX = cursorX + fx * (plazaSize * 0.5 + 0.55);
    const centerZ = cursorZ + fz * (plazaSize * 0.5 + 0.55);
    const nextYaw = cursorYaw + turnDeltaRad;

    makePlatform(
      `cp-${cpIndex}-plaza`,
      isLevelGate ? 'gingham' : 'felt',
      zoneIdx,
      centerX,
      cursorY,
      centerZ,
      nextYaw,
      plazaSize,
      1.4,
      plazaSize,
    );

    let chevMesh: THREE.Mesh | undefined;
    if (turnDeltaRad !== 0) {
      chevMesh = new THREE.Mesh(chevronGeo, chevronMat);
      chevMesh.rotation.order = 'YXZ';
      chevMesh.rotation.y = nextYaw;
      chevMesh.rotation.x = -Math.PI / 2;
      chevMesh.position.set(centerX, cursorY + 0.04, centerZ);
      group.add(chevMesh);
    }

    const ringMat = new THREE.MeshBasicMaterial({
      color: isLevelGate ? activeBiome.trimHex : '#fbbf24',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.75, 24), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(centerX, cursorY + 0.05, centerZ);
    group.add(ring);

    const cpLod = new THREE.LOD();
    cpLod.position.set(centerX, cursorY, centerZ);

    const cpArchGroup = new THREE.Group();
    cpArchGroup.rotation.y = nextYaw;
    const flagMat = new THREE.MeshToonMaterial({
      color: activeBiome.trimHex,
      emissive: activeBiome.accentHex,
      emissiveIntensity: 0.32,
      gradientMap: toonGradient,
    });
    const halfGateW = plazaSize * 0.42;
    const { rx: grx, rz: grz } = rightVec(nextYaw);
    checkpointPolePlacements.push({
      x: centerX - grx * halfGateW,
      y: cursorY + 2.05,
      z: centerZ - grz * halfGateW,
      yaw: nextYaw,
      h: 4.1,
    });
    checkpointPolePlacements.push({
      x: centerX + grx * halfGateW,
      y: cursorY + 2.05,
      z: centerZ + grz * halfGateW,
      yaw: nextYaw,
      h: 4.1,
    });

    if (isLevelGate) {
      const bannerTex = createLevelBannerTexture(levelNum, activeBiome.levelTitle, activeBiome.trimHex, true);
      disposableTextures.push(bannerTex);
      const bannerMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(halfGateW * 1.95, 1.65),
        new THREE.MeshToonMaterial({ map: bannerTex, gradientMap: toonGradient, side: THREE.DoubleSide }),
      );
      bannerMesh.position.set(0, 3.85, 0);
      cpArchGroup.add(bannerMesh);
    } else {
      const cpBeam = new THREE.Mesh(new THREE.BoxGeometry(halfGateW * 2.05, 0.34, 0.34), flagMat);
      cpBeam.position.set(0, 3.7, 0);
      cpArchGroup.add(cpBeam);
    }

    // THREE.LOD levels for checkpoint banner/beam (full detail < 52m, culled >= 92m)
    cpLod.addLevel(cpArchGroup, 0);
    cpLod.addLevel(new THREE.Group(), 92);
    group.add(cpLod);
    lodNodes.push(cpLod);

    checkpoints.push({
      index: cpIndex,
      levelNum,
      isLevelGate,
      x: centerX,
      y: cursorY,
      z: centerZ,
      yaw: nextYaw,
      biomeName: activeBiome.name,
      levelTitle: activeBiome.levelTitle,
      seasonTag: activeBiome.seasonTag,
      reached: false,
      ringMat,
      flagMat,
      ringMesh: ring,
      chevMesh,
      lod: cpLod,
    });

    cumDist += plazaSize * 0.5 + 0.55;
    waypoints.push({ x: centerX, y: cursorY, z: centerZ, yaw: nextYaw, cumDist, zoneIdx });

    const { fx: nfx, fz: nfz } = forwardVec(nextYaw);
    cursorX = centerX + nfx * (plazaSize * 0.5);
    cursorZ = centerZ + nfz * (plazaSize * 0.5);
    cursorYaw = nextYaw;
    cumDist += plazaSize * 0.5;
    waypoints.push({ x: cursorX, y: cursorY, z: cursorZ, yaw: cursorYaw, cumDist, zoneIdx });
  };

  const addSwingBar = (id: string, cx: number, cy: number, cz: number, yaw: number, phaseOverride?: number) => {
    const barGroup = new THREE.Group();
    const barMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 4.2, 8), sharedBarMat);
    barMesh.rotation.z = Math.PI / 2;
    const outlineMeshes = [addAnimeOutline(barMesh, 1.06, outlineMat)];
    barGroup.add(barMesh);
    barGroup.position.set(cx, cy, cz);
    barGroup.rotation.y = yaw;
    group.add(barGroup);
    obstacles.push({
      id,
      kind: 'swing_bar',
      baseX: cx,
      baseY: cy,
      baseZ: cz,
      headingYaw: yaw,
      length: 4.2,
      radius: 0.26,
      freq: 1.32,
      phase: phaseOverride ?? rng() * Math.PI * 2,
      currX: cx,
      currY: cy,
      currZ: cz,
      currAngle: 0,
      mesh: barGroup,
      outlineMeshes,
    });
  };

  const addDualSwingBars = (idPrefix: string, cx: number, cy: number, cz: number, yaw: number, depth: number) => {
    const { fx, fz } = forwardVec(yaw);
    const offset = Math.max(1.5, depth * 0.24);
    const basePhase = rng() * Math.PI * 2;
    addSwingBar(`${idPrefix}-swA`, cx - fx * offset, cy, cz - fz * offset, yaw, basePhase);
    addSwingBar(`${idPrefix}-swB`, cx + fx * offset, cy, cz + fz * offset, yaw, basePhase + Math.PI);
  };

  const addSlalomPillars = (idPrefix: string, cx: number, cy: number, cz: number, yaw: number, depth: number) => {
    const { fx, fz } = forwardVec(yaw);
    const { rx, rz } = rightVec(yaw);
    const span = Math.max(1.8, depth * 0.28);
    const points: [number, number][] = [
      [-span, -1.65],
      [0, 1.65],
      [span, -1.55],
    ];
    points.forEach(([fwdOff, latOff], pi) => {
      const px = cx + fx * fwdOff + rx * latOff;
      const pz = cz + fz * fwdOff + rz * latOff;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.15, 8), sharedPillarMat);
      pillar.position.set(px, cy + 0.58, pz);
      pillar.castShadow = true;
      const outlineMeshes = [addAnimeOutline(pillar, 1.055, outlineMat)];
      const capRing = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.18, 8), sharedBarMat);
      capRing.position.set(0, 0.42, 0);
      pillar.add(capRing);
      group.add(pillar);
      occludables.push(pillar);
      obstacles.push({
        id: `${idPrefix}-sl${pi}`,
        kind: 'gate_pillar',
        baseX: px,
        baseY: cy + 0.58,
        baseZ: pz,
        headingYaw: yaw,
        length: 0.7,
        radius: 0.4,
        freq: 0,
        phase: 0,
        currX: px,
        currY: cy + 0.58,
        currZ: pz,
        currAngle: 0,
        mesh: pillar,
        outlineMeshes,
      });
    });
  };

  const addLowHurdleBeam = (idPrefix: string, cx: number, cy: number, cz: number, yaw: number) => {
    const { rx, rz } = rightVec(yaw);
    const hurdleGroup = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.24, 0.24), sharedBarMat);
    beam.position.set(0, 0.36, 0);
    const outlineMeshes = [addAnimeOutline(beam, 1.055, outlineMat)];
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.65, 6), sharedPillarMat);
    postL.position.set(-2.35, 0.32, 0);
    const postR = postL.clone();
    postR.position.x = 2.35;
    hurdleGroup.add(beam, postL, postR);
    hurdleGroup.position.set(cx, cy, cz);
    hurdleGroup.rotation.y = yaw;
    group.add(hurdleGroup);

    [-1.4, 0, 1.4].forEach((latOff, hi) => {
      const hx = cx + rx * latOff;
      const hz = cz + rz * latOff;
      obstacles.push({
        id: `${idPrefix}-hd${hi}`,
        kind: 'gate_pillar',
        baseX: hx,
        baseY: cy + 0.36,
        baseZ: hz,
        headingYaw: yaw,
        length: 0.5,
        radius: 0.28,
        freq: 0,
        phase: 0,
        currX: hx,
        currY: cy + 0.36,
        currZ: hz,
        currAngle: 0,
        mesh: hurdleGroup,
        outlineMeshes: hi === 1 ? outlineMeshes : undefined,
        controlsMesh: hi === 1,
      });
    });
  };

  const addSpinGate = (id: string, cx: number, cy: number, cz: number, yaw: number) => {
    const spinGroup = new THREE.Group();
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 1.5, 8), sharedPillarMat);
    const oHub = addAnimeOutline(hub, 1.06, outlineMat);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.26, 0.26), sharedSpinMat);
    arm.position.y = 0.25;
    const oArm = addAnimeOutline(arm, 1.055, outlineMat);
    spinGroup.add(hub, arm);
    spinGroup.position.set(cx, cy + 0.75, cz);
    spinGroup.rotation.y = yaw;
    group.add(spinGroup);
    obstacles.push({
      id,
      kind: 'spin_gate',
      baseX: cx,
      baseY: cy + 0.95,
      baseZ: cz,
      headingYaw: yaw,
      length: 4.4,
      radius: 0.3,
      freq: 1.12,
      phase: rng() * Math.PI * 2,
      currX: cx,
      currY: cy + 0.95,
      currZ: cz,
      currAngle: yaw,
      mesh: spinGroup,
      outlineMeshes: [oHub, oArm],
    });
  };

  const addGatePillars = (idPrefix: string, cx: number, cy: number, cz: number, yaw: number) => {
    const { rx, rz } = rightVec(yaw);
    [-2.8, 2.8].forEach((offset, pi) => {
      const px = cx + rx * offset;
      const pz = cz + rz * offset;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.25, 8), sharedPillarMat);
      pillar.position.set(px, cy + 0.62, pz);
      pillar.castShadow = true;
      const outlineMeshes = [addAnimeOutline(pillar, 1.055, outlineMat)];
      group.add(pillar);
      occludables.push(pillar);
      obstacles.push({
        id: `${idPrefix}-p${pi}`,
        kind: 'gate_pillar',
        baseX: px,
        baseY: cy + 0.62,
        baseZ: pz,
        headingYaw: yaw,
        length: 0.7,
        radius: 0.4,
        freq: 0,
        phase: 0,
        currX: px,
        currY: cy + 0.62,
        currZ: pz,
        currAngle: 0,
        mesh: pillar,
        outlineMeshes,
      });
    });
  };

  const sharedArcaneGlowMat = new THREE.MeshToonMaterial({
    color: '#c084fc',
    emissive: '#9333ea',
    emissiveIntensity: 0.55,
    gradientMap: toonGradient,
  });
  const sharedCrystalBladeMat = new THREE.MeshToonMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 0.48,
    gradientMap: toonGradient,
  });
  const sharedRuneGoldMat = new THREE.MeshToonMaterial({
    color: '#fde047',
    emissive: '#d97706',
    emissiveIntensity: 0.42,
    gradientMap: toonGradient,
  });

  const addArcanePendulum = (id: string, cx: number, cy: number, cz: number, yaw: number) => {
    const pendGroup = new THREE.Group();
    const pivotFrame = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.1, 6, 12), sharedRuneGoldMat);
    pivotFrame.position.set(0, 3.6, 0);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.55, 6), sharedPillarMat);
    arm.position.set(0, 2.25, 0);
    const blade = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), sharedArcaneGlowMat);
    blade.scale.set(1.35, 0.85, 0.75);
    blade.position.set(0, 0.95, 0);
    const outlineMeshes = [addAnimeOutline(blade, 1.07, outlineMat)];
    pendGroup.add(pivotFrame, arm, blade);
    pendGroup.position.set(cx, cy, cz);
    pendGroup.rotation.y = yaw;
    group.add(pendGroup);

    obstacles.push({
      id,
      kind: 'arcane_pendulum',
      baseX: cx,
      baseY: cy + 0.95,
      baseZ: cz,
      headingYaw: yaw,
      length: 3.4,
      radius: 0.48,
      freq: 1.55,
      phase: rng() * Math.PI * 2,
      currX: cx,
      currY: cy + 0.95,
      currZ: cz,
      currAngle: 0,
      mesh: pendGroup,
      outlineMeshes,
    });
  };

  const addCrystalSpinner = (id: string, cx: number, cy: number, cz: number, yaw: number) => {
    const spinGroup = new THREE.Group();
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), sharedRuneGoldMat);
    const oCore = addAnimeOutline(core, 1.07, outlineMat);
    const crystalL = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.1, 6), sharedCrystalBladeMat);
    crystalL.rotation.z = Math.PI / 2;
    crystalL.position.set(-1.35, 0.15, 0);
    const oL = addAnimeOutline(crystalL, 1.06, outlineMat);
    const crystalR = crystalL.clone();
    crystalR.rotation.z = -Math.PI / 2;
    crystalR.position.set(1.35, 0.15, 0);
    const oR = addAnimeOutline(crystalR, 1.06, outlineMat);
    spinGroup.add(core, crystalL, crystalR);
    spinGroup.position.set(cx, cy + 0.85, cz);
    spinGroup.rotation.y = yaw;
    group.add(spinGroup);

    obstacles.push({
      id,
      kind: 'crystal_spinner',
      baseX: cx,
      baseY: cy + 1.0,
      baseZ: cz,
      headingYaw: yaw,
      length: 4.5,
      radius: 0.34,
      freq: 1.45,
      phase: rng() * Math.PI * 2,
      currX: cx,
      currY: cy + 1.0,
      currZ: cz,
      currAngle: yaw,
      mesh: spinGroup,
      outlineMeshes: [oCore, oL, oR],
    });
  };

  const addRunePulsePillar = (idPrefix: string, cx: number, cy: number, cz: number, yaw: number) => {
    const { rx, rz } = rightVec(yaw);
    [-1.45, 1.45].forEach((latOff, idx) => {
      const px = cx + rx * latOff;
      const pz = cz + rz * latOff;
      const totemGroup = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.9, 6), sharedPillarMat);
      shaft.position.y = 0.95;
      const oShaft = addAnimeOutline(shaft, 1.06, outlineMat);
      const runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.08, 6, 12), sharedArcaneGlowMat);
      runeRing.rotation.x = Math.PI / 2;
      runeRing.position.y = 1.45;
      const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), sharedRuneGoldMat);
      crown.position.y = 2.1;
      const oCrown = addAnimeOutline(crown, 1.07, outlineMat);
      totemGroup.add(shaft, runeRing, crown);
      totemGroup.position.set(px, cy - 0.3, pz);
      totemGroup.rotation.y = yaw;
      group.add(totemGroup);

      obstacles.push({
        id: `${idPrefix}-rp${idx}`,
        kind: 'rune_pulse_pillar',
        baseX: px,
        baseY: cy + 0.8,
        baseZ: pz,
        headingYaw: yaw,
        length: 0.78,
        radius: 0.44,
        freq: 1.75,
        phase: idx * Math.PI + rng() * 1.2,
        currX: px,
        currY: cy + 0.8,
        currZ: pz,
        currAngle: 0,
        mesh: totemGroup,
        outlineMeshes: [oShaft, oCrown],
      });
    });
  };

  const addHammerGantry = (id: string, cx: number, cy: number, cz: number, yaw: number) => {
    const gantryGroup = new THREE.Group();
    gantryGroup.position.set(cx, cy, cz);
    gantryGroup.rotation.y = yaw;

    // Wide open-center portal frame (green & slate beams matching obstacle gantry reference)
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 3.85, 0.44), sharedGantrySlateMat);
    legL.position.set(-3.45, 1.92, 0);
    const legR = legL.clone();
    legR.position.x = 3.45;
    const trimL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.3, 0.5), sharedGantryGreenMat);
    trimL.position.set(-3.45, 1.92, 0);
    const trimR = trimL.clone();
    trimR.position.x = 3.45;
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(7.35, 0.42, 0.56), sharedGantrySlateMat);
    topBeam.position.set(0, 3.85, 0);
    const topTrim = new THREE.Mesh(new THREE.BoxGeometry(7.1, 0.16, 0.62), sharedGantryGreenMat);
    topTrim.position.set(0, 3.92, 0);
    const cornerL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.64), sharedRollerYellowMat);
    cornerL.position.set(-3.48, 3.85, 0);
    const cornerR = cornerL.clone();
    cornerR.position.x = 3.48;
    gantryGroup.add(legL, legR, trimL, trimR, topBeam, topTrim, cornerL, cornerR);
    group.add(gantryGroup);

    // Swinging overhead hammer arm pivoted at y = 3.85
    const pivotGroup = new THREE.Group();
    pivotGroup.rotation.order = 'YXZ';
    pivotGroup.position.set(cx, cy + 3.85, cz);
    pivotGroup.rotation.y = yaw;

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.25, 8), sharedRollerSeamMat);
    rod.position.set(0, -1.12, 0);
    const hammerHead = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 1.72, 14), sharedRollerOrangeMat);
    hammerHead.rotation.x = Math.PI / 2;
    hammerHead.position.set(0, -2.25, 0);
    const outlineMeshes = [addAnimeOutline(hammerHead, 1.055, outlineMat)];
    const bumperRing = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.08, 8, 18), sharedRollerSeamMat);
    bumperRing.position.set(0, -2.25, 0);
    pivotGroup.add(rod, hammerHead, bumperRing);
    group.add(pivotGroup);

    obstacles.push({
      id,
      kind: 'hammer_gantry',
      baseX: cx,
      baseY: cy + 3.85,
      baseZ: cz,
      headingYaw: yaw,
      length: 2.25,
      radius: 0.78,
      freq: 1.52,
      phase: rng() * Math.PI * 2,
      currX: cx,
      currY: cy + 1.6,
      currZ: cz,
      currAngle: 0,
      mesh: pivotGroup,
      extraMesh: gantryGroup,
      outlineMeshes,
    });
  };

  const addCargoDamageHazard = (
    id: string,
    cx: number,
    cy: number,
    cz: number,
    yaw: number,
    kind: 'damage_pad' | 'damage_crate',
    latOffset = 0,
  ) => {
    const { rx, rz } = rightVec(yaw);
    const hx = cx + rx * latOffset;
    const hz = cz + rz * latOffset;
    const hazGroup = new THREE.Group();
    hazGroup.position.set(hx, cy, hz);
    hazGroup.rotation.y = yaw;
    const outlineMeshes: THREE.Mesh[] = [];

    if (kind === 'damage_pad') {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.14, 1.3), sharedDamagePadMat);
      strip.position.y = 0.07;
      outlineMeshes.push(addAnimeOutline(strip, 1.04, outlineMat));
      const coilL = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 6), sharedDamageBeaconMat);
      coilL.position.set(-0.78, 0.34, 0);
      const coilR = coilL.clone();
      coilR.position.x = 0.78;
      hazGroup.add(strip, coilL, coilR);
    } else {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.92, 0.95), sharedDamagePadMat);
      crate.position.y = 0.46;
      outlineMeshes.push(addAnimeOutline(crate, 1.055, outlineMat));
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), sharedDamageBeaconMat);
      beacon.position.y = 1.15;
      outlineMeshes.push(addAnimeOutline(beacon, 1.07, outlineMat));
      hazGroup.add(crate, beacon);
    }
    group.add(hazGroup);

    obstacles.push({
      id,
      kind,
      baseX: hx,
      baseY: cy + (kind === 'damage_pad' ? 0.15 : 0.46),
      baseZ: hz,
      headingYaw: yaw,
      length: 1.3,
      radius: kind === 'damage_pad' ? 0.98 : 0.72,
      freq: 2.2,
      phase: rng() * Math.PI * 2,
      currX: hx,
      currY: cy + (kind === 'damage_pad' ? 0.15 : 0.46),
      currZ: hz,
      currAngle: 0,
      damagePct: kind === 'damage_pad' ? 11 : 14,
      mesh: hazGroup,
      outlineMeshes,
    });
  };

  const placeChallengeSegment = (
    segIndex: number,
    zoneIdx: number,
    forcedKind?:
      | 'uphill'
      | 'downhill'
      | 'spin'
      | 'rune'
      | 'ice'
      | 'puddle'
      | 'seesaw'
      | 'bounce'
      | 'felt'
      | 'gingham'
      | 'narrow_beam'
      | 'rock_step'
      | 'stairs'
      | 'arch_bridge'
      | 'turntable'
      | 'turntable_cluster'
      | 'roller_beam'
      | 'stone_pillar'
      | 'winding_ridge',
  ) => {
    const biome = biomeSequence[zoneIdx];
    const { fx, fz } = forwardVec(cursorYaw);
    const { rx, rz } = rightVec(cursorYaw);
    const roll = rng();

    if (forcedKind === 'roller_beam' || (!forcedKind && roll > 0.42 && roll <= 0.49)) {
      // Giant rotating ribbed orange roller cylinder bridge leading onto a grey/yellow hammer-gantry deck
      const beamDepth = 10.8;
      const bx = cursorX + fx * (beamDepth * 0.5 + 0.45);
      const bz = cursorZ + fz * (beamDepth * 0.5 + 0.45);
      makePlatform(`seg-${segIndex}-roller`, 'roller_beam', zoneIdx, bx, cursorY, bz, cursorYaw, 2.38, 2.38, beamDepth, {
        spinSpeed: segIndex % 2 === 0 ? 1.55 : -1.55,
      });
      maybeSpawnOrb(bx, cursorY + 0.18, bz);
      advanceCursor(beamDepth + 0.45, zoneIdx);

      const deckDepth = 7.4;
      const dx = cursorX + fx * (deckDepth * 0.5 + 0.4);
      const dz = cursorZ + fz * (deckDepth * 0.5 + 0.4);
      makePlatform(`seg-${segIndex}-rdeck`, 'solid', zoneIdx, dx, cursorY, dz, cursorYaw, 7.6, 1.15, deckDepth);
      if (segIndex % 2 === 0) {
        addHammerGantry(`obs-hg-${segIndex}`, dx, cursorY, dz, cursorYaw);
      } else {
        addCargoDamageHazard(`haz-rpad-${segIndex}`, dx, cursorY, dz, cursorYaw, 'damage_pad', (segIndex % 3 - 1) * 1.45);
      }
      if (segIndex % 2 === 0) {
        maybeSpawnSnowHazard(dx, cursorY, dz, cursorYaw, segIndex % 4 === 0 ? 1.55 : -1.55);
      }
      advanceCursor(deckDepth + 0.4, zoneIdx);
      return;
    }

    if (forcedKind === 'turntable_cluster' || (!forcedKind && roll > 0.49 && roll <= 0.55)) {
      // Flat staging bridge -> staggered cyan-and-yellow spinning disc turntables -> landing deck with hammer gantry
      const preDepth = 5.4;
      const px0 = cursorX + fx * (preDepth * 0.5 + 0.4);
      const pz0 = cursorZ + fz * (preDepth * 0.5 + 0.4);
      makePlatform(`seg-${segIndex}-ttpre`, 'solid', zoneIdx, px0, cursorY, pz0, cursorYaw, 6.8, 1.0, preDepth);
      if (segIndex % 2 === 1) {
        maybeSpawnSnowHazard(px0, cursorY, pz0, cursorYaw, 1.45);
      }
      advanceCursor(preDepth + 0.4, zoneIdx);

      const discSpecs = [
        { dia: 4.9, lat: -1.45, dir: 1 },
        { dia: 4.8, lat: 1.5, dir: -1 },
        { dia: 5.1, lat: -0.2, dir: 1 },
      ];
      discSpecs.forEach((ds, di) => {
        const gap = 0.55;
        const cx = cursorX + fx * (ds.dia * 0.5 + gap) + rx * ds.lat;
        const cz = cursorZ + fz * (ds.dia * 0.5 + gap) + rz * ds.lat;
        makePlatform(`seg-${segIndex}-ttc${di}`, 'turntable', zoneIdx, cx, cursorY, cz, cursorYaw, ds.dia, 0.88, ds.dia, {
          spinSpeed: ds.dir * 0.88,
          turntableTheme: 'sky_disc',
        });
        if (di === 1) maybeSpawnOrb(cx, cursorY, cz);
        advanceCursor(ds.dia + gap, zoneIdx);
      });

      const postDepth = 6.8;
      const gx = cursorX + fx * (postDepth * 0.5 + 0.45);
      const gz = cursorZ + fz * (postDepth * 0.5 + 0.45);
      makePlatform(`seg-${segIndex}-ttpost`, 'solid', zoneIdx, gx, cursorY, gz, cursorYaw, 7.6, 1.15, postDepth);
      addHammerGantry(`obs-hg-tt-${segIndex}`, gx, cursorY, gz, cursorYaw);
      if (segIndex % 2 === 0) {
        addCargoDamageHazard(`haz-tt-${segIndex}`, gx, cursorY, gz, cursorYaw, 'damage_crate', 1.75);
      } else {
        maybeSpawnSnowHazard(gx, cursorY, gz, cursorYaw, -1.6);
      }
      advanceCursor(postDepth + 0.45, zoneIdx);
      return;
    }

    if (forcedKind === 'stone_pillar' || (!forcedKind && roll > 0.55 && roll <= 0.6)) {
      // Elevated vertical stone pillars forcing stepped hops & balance
      const pillarSteps = [0.55, 0.48, -0.5, -0.35];
      for (let pIdx = 0; pIdx < pillarSteps.length; pIdx++) {
        const dy = pillarSteps[pIdx];
        const dia = pIdx === 1 || pIdx === 2 ? 4.1 : 4.5;
        const gap = 0.65;
        const latOff = (pIdx % 2 === 0 ? -0.55 : 0.55) * (segIndex % 2 === 0 ? 1 : -1);
        const px = cursorX + fx * (dia * 0.5 + gap) + rx * latOff;
        const pz = cursorZ + fz * (dia * 0.5 + gap) + rz * latOff;
        makePlatform(`seg-${segIndex}-pil${pIdx}`, 'stone_pillar', zoneIdx, px, cursorY + dy, pz, cursorYaw, dia, 12.5, dia);
        if (pIdx === 1) maybeSpawnOrb(px, cursorY + dy, pz);
        advanceCursor(dia + gap, zoneIdx, dy);
      }
      return;
    }

    if (forcedKind === 'winding_ridge' || (!forcedKind && roll > 0.6 && roll <= 0.65)) {
      // Narrow zigzagging mountain ridge forcing careful single-file/angled steering
      const ridgeAngles = [0.26, -0.26, -0.24, 0.24];
      const savedYaw = cursorYaw;
      for (let rIdx = 0; rIdx < ridgeAngles.length; rIdx++) {
        const subYaw = savedYaw + ridgeAngles[rIdx];
        const { fx: sfx, fz: sfz } = forwardVec(subYaw);
        const segLen = 4.6;
        const rxPos = cursorX + sfx * (segLen * 0.5 + 0.25);
        const rzPos = cursorZ + sfz * (segLen * 0.5 + 0.25);
        const dy = rIdx === 1 ? 0.25 : rIdx === 3 ? -0.25 : 0;
        makePlatform(`seg-${segIndex}-wdg${rIdx}`, 'winding_ridge', zoneIdx, rxPos, cursorY + dy, rzPos, subYaw, 2.85, 1.35, segLen);
        if (rIdx === 2) maybeSpawnOrb(rxPos, cursorY + dy, rzPos);
        cursorX = rxPos + sfx * (segLen * 0.5);
        cursorY += dy;
        cursorZ = rzPos + sfz * (segLen * 0.5);
        cumDist += segLen + 0.25;
        waypoints.push({ x: cursorX, y: cursorY, z: cursorZ, yaw: savedYaw, cumDist, zoneIdx });
      }
      cursorYaw = savedYaw;
      return;
    }

    if (forcedKind === 'narrow_beam' || (!forcedKind && roll > 0.65 && roll <= 0.7)) {
      const depth = 9.2;
      const cx = cursorX + fx * (depth * 0.5 + 0.45);
      const cz = cursorZ + fz * (depth * 0.5 + 0.45);
      makePlatform(`seg-${segIndex}-beam`, 'narrow_beam', zoneIdx, cx, cursorY, cz, cursorYaw, 2.75, 0.85, depth);
      maybeSpawnOrb(cx, cursorY, cz);
      advanceCursor(depth + 0.45, zoneIdx);
      return;
    }

    if (forcedKind === 'rock_step' || (!forcedKind && roll > 0.7 && roll <= 0.78)) {
      // Stepping boulders of varying heights (±0.35m)
      const stepCount = 3;
      for (let s = 0; s < stepCount; s++) {
        const d = 3.6;
        const deltaY = s === 0 ? 0.35 : s === 1 ? 0.3 : -0.35;
        const latOff = (s === 1 ? 0.65 : -0.45) * (segIndex % 2 === 0 ? 1 : -1);
        const sx = cursorX + fx * (d * 0.5 + 0.5) + rx * latOff;
        const sz = cursorZ + fz * (d * 0.5 + 0.5) + rz * latOff;
        makePlatform(`seg-${segIndex}-rk${s}`, 'rock_step', zoneIdx, sx, cursorY + deltaY, sz, cursorYaw, 5.2, 1.3, d);
        if (s === 1) maybeSpawnOrb(sx, cursorY + deltaY, sz);
        advanceCursor(d + 0.5, zoneIdx, deltaY);
      }
      return;
    }

    if (forcedKind === 'stairs' || (!forcedKind && roll > 0.78 && roll <= 0.84)) {
      const stairDepth = 7.2;
      const slopeRad = segIndex % 2 === 0 ? 0.17 : -0.15;
      const deltaH = Math.tan(slopeRad) * stairDepth;
      const cx = cursorX + fx * (stairDepth * 0.5 + 0.45);
      const cz = cursorZ + fz * (stairDepth * 0.5 + 0.45);
      makePlatform(`seg-${segIndex}-str`, 'stairs', zoneIdx, cx, cursorY + deltaH * 0.5, cz, cursorYaw, 6.6, 1.0, stairDepth, {
        slopeX: slopeRad,
      });
      advanceCursor(stairDepth + 0.45, zoneIdx, deltaH);
      return;
    }

    if (forcedKind === 'arch_bridge') {
      const bridgeDepth = 8.4;
      const cx = cursorX + fx * (bridgeDepth * 0.5 + 0.45);
      const cz = cursorZ + fz * (bridgeDepth * 0.5 + 0.45);
      makePlatform(`seg-${segIndex}-brg`, 'arch_bridge', zoneIdx, cx, cursorY + 0.25, cz, cursorYaw, 5.8, 0.9, bridgeDepth);
      addLowHurdleBeam(`obs-brg-${segIndex}`, cx, cursorY + 0.25, cz, cursorYaw);
      maybeSpawnOrb(cx, cursorY + 0.25, cz);
      advanceCursor(bridgeDepth + 0.45, zoneIdx);
      return;
    }

    if (forcedKind === 'turntable' || (!forcedKind && roll > 0.84 && roll <= 0.9)) {
      const size = 6.8;
      const cx = cursorX + fx * (size * 0.5 + 0.5);
      const cz = cursorZ + fz * (size * 0.5 + 0.5);
      makePlatform(`seg-${segIndex}-tt`, 'turntable', zoneIdx, cx, cursorY, cz, cursorYaw, size, 0.85, size, {
        spinSpeed: segIndex % 2 === 0 ? 0.62 : -0.62,
      });
      if (zoneIdx >= 2 || segIndex % 2 === 0) {
        addCrystalSpinner(`obs-cry-tt-${segIndex}`, cx, cursorY, cz, cursorYaw);
      }
      maybeSpawnOrb(cx, cursorY, cz);
      advanceCursor(size + 0.5, zoneIdx);
      return;
    }

    if (forcedKind === 'felt') {
      const depth = 7.6;
      const cx = cursorX + fx * (depth * 0.5 + 0.45);
      const cz = cursorZ + fz * (depth * 0.5 + 0.45);
      makePlatform(`seg-${segIndex}-felt`, 'felt', zoneIdx, cx, cursorY, cz, cursorYaw, 7.8, 1.3, depth);
      if (segIndex > 1) {
        if (segIndex % 4 === 1) {
          addCargoDamageHazard(`haz-fpad-${segIndex}`, cx, cursorY, cz, cursorYaw, 'damage_pad', (segIndex % 2 === 0 ? 1 : -1) * 1.45);
        } else if (zoneIdx >= 3) {
          addArcanePendulum(`obs-arc-flt-${segIndex}`, cx, cursorY, cz, cursorYaw);
        } else if (segIndex % 2 === 0) {
          addLowHurdleBeam(`obs-flt-${segIndex}`, cx, cursorY, cz, cursorYaw);
        } else {
          addSlalomPillars(`obs-flt-${segIndex}`, cx, cursorY, cz, cursorYaw, depth);
        }
      }
      if (segIndex % 3 === 0) maybeSpawnOrb(cx, cursorY, cz);
      if (segIndex % 2 === 1) maybeSpawnSnowHazard(cx, cursorY, cz, cursorYaw, segIndex % 4 === 1 ? -1.45 : 1.45);
      advanceCursor(depth + 0.45, zoneIdx);
      return;
    }

    if (forcedKind === 'gingham') {
      const depth = 7.4;
      const cx = cursorX + fx * (depth * 0.5 + 0.45);
      const cz = cursorZ + fz * (depth * 0.5 + 0.45);
      makePlatform(`seg-${segIndex}-ging`, 'gingham', zoneIdx, cx, cursorY, cz, cursorYaw, 8.2, 1.2, depth);
      if (segIndex % 3 === 0) addHammerGantry(`obs-hg-gng-${segIndex}`, cx, cursorY, cz, cursorYaw);
      else if (zoneIdx >= 3) addRunePulsePillar(`obs-rp-gng-${segIndex}`, cx, cursorY, cz, cursorYaw);
      else if (segIndex % 2 === 0) addDualSwingBars(`obs-gng-${segIndex}`, cx, cursorY + 1.15, cz, cursorYaw, depth);
      else addCargoDamageHazard(`haz-gcrate-${segIndex}`, cx, cursorY, cz, cursorYaw, 'damage_crate', (segIndex % 2 === 0 ? -1 : 1) * 1.4);
      maybeSpawnOrb(cx, cursorY, cz);
      if (segIndex % 2 === 0) maybeSpawnSnowHazard(cx, cursorY, cz, cursorYaw, segIndex % 4 === 0 ? 1.75 : -1.75);
      advanceCursor(depth + 0.45, zoneIdx);
      return;
    }

    if (forcedKind === 'uphill' || (!forcedKind && roll > 0.9 && roll <= 0.95)) {
      const rampDepth = 7.6;
      const slopeRad = 0.15;
      const rise = Math.tan(slopeRad) * rampDepth;
      const cx = cursorX + fx * (rampDepth * 0.5 + 0.45);
      const cz = cursorZ + fz * (rampDepth * 0.5 + 0.45);
      makePlatform(`seg-${segIndex}-up`, 'ramp', zoneIdx, cx, cursorY + rise * 0.5, cz, cursorYaw, 6.8, 0.9, rampDepth, {
        slopeX: slopeRad,
      });
      advanceCursor(rampDepth + 0.45, zoneIdx, rise);

      const deckDepth = 4.8;
      const dx = cursorX + fx * (deckDepth * 0.5);
      const dz = cursorZ + fz * (deckDepth * 0.5);
      makePlatform(`seg-${segIndex}-updeck`, 'felt', zoneIdx, dx, cursorY, dz, cursorYaw, 7.2, 1.2, deckDepth);
      addGatePillars(`seg-${segIndex}`, dx, cursorY, dz, cursorYaw);
      if (segIndex % 2 === 0) maybeSpawnOrb(dx, cursorY, dz);
      advanceCursor(deckDepth, zoneIdx);
      return;
    }

    if (forcedKind === 'downhill' || (!forcedKind && roll > 0.95)) {
      const rampDepth = 7.6;
      const slopeRad = -0.14;
      const drop = Math.tan(slopeRad) * rampDepth;
      const cx = cursorX + fx * (rampDepth * 0.5 + 0.45);
      const cz = cursorZ + fz * (rampDepth * 0.5 + 0.45);
      makePlatform(`seg-${segIndex}-dn`, 'ramp', zoneIdx, cx, cursorY + drop * 0.5, cz, cursorYaw, 6.8, 0.9, rampDepth, {
        slopeX: slopeRad,
      });
      advanceCursor(rampDepth + 0.45, zoneIdx, drop);

      const deckDepth = 4.8;
      const dx = cursorX + fx * (deckDepth * 0.5);
      const dz = cursorZ + fz * (deckDepth * 0.5);
      makePlatform(`seg-${segIndex}-dndeck`, 'solid', zoneIdx, dx, cursorY, dz, cursorYaw, 7.0, 1.1, deckDepth);
      addLowHurdleBeam(`obs-dn-${segIndex}`, dx, cursorY, dz, cursorYaw);
      advanceCursor(deckDepth, zoneIdx);
      return;
    }

    if (forcedKind === 'spin') {
      const depth = 7.4;
      const cx = cursorX + fx * (depth * 0.5 + 0.5);
      const cz = cursorZ + fz * (depth * 0.5 + 0.5);
      makePlatform(`seg-${segIndex}-spin`, 'solid', zoneIdx, cx, cursorY, cz, cursorYaw, 7.8, 1.1, depth);
      if (zoneIdx >= 2 || segIndex % 2 === 1) {
        addCrystalSpinner(`cry-spin-${segIndex}`, cx, cursorY, cz, cursorYaw);
      } else {
        addSpinGate(`spin-${segIndex}`, cx, cursorY, cz, cursorYaw);
      }
      advanceCursor(depth + 0.5, zoneIdx);
      return;
    }

    if (forcedKind === 'rune' || (biome.id === 'rune_bridge' && segIndex % 3 === 0)) {
      const depth = 6.2;
      const cx = cursorX + fx * (depth * 0.5 + 0.65);
      const cz = cursorZ + fz * (depth * 0.5 + 0.65);
      makePlatform(`seg-${segIndex}-rune`, 'rune', zoneIdx, cx, cursorY, cz, cursorYaw, 6.4, 0.55, depth, {
        freq: 0.85,
        phase: (segIndex % 4) * 1.1,
      });
      if (segIndex % 2 === 0) addArcanePendulum(`obs-arc-rn-${segIndex}`, cx, cursorY, cz, cursorYaw);
      if (segIndex % 4 === 0) maybeSpawnOrb(cx, cursorY, cz);
      advanceCursor(depth + 0.65, zoneIdx);
      return;
    }

    if (forcedKind === 'ice' || (biome.id === 'snow' && segIndex % 3 === 1)) {
      const d1 = 6.8;
      const c1x = cursorX + fx * (d1 * 0.5 + 0.45);
      const c1z = cursorZ + fz * (d1 * 0.5 + 0.45);
      makePlatform(`seg-${segIndex}a`, 'ice', zoneIdx, c1x, cursorY, c1z, cursorYaw, 7.2, 0.9, d1);
      addSlalomPillars(`obs-ice-${segIndex}`, c1x, cursorY, c1z, cursorYaw, d1);
      maybeSpawnSnowHazard(c1x, cursorY, c1z, cursorYaw, segIndex % 2 === 0 ? 1.5 : -1.5);
      advanceCursor(d1 + 0.45, zoneIdx);

      const d2 = 4.6;
      const c2x = cursorX + fx * (d2 * 0.5 + 0.55);
      const c2z = cursorZ + fz * (d2 * 0.5 + 0.55);
      makePlatform(`seg-${segIndex}b`, 'lift', zoneIdx, c2x, cursorY + 0.55, c2z, cursorYaw, 6.4, 0.65, d2, {
        amp: 0.85,
        freq: 1.0,
      });
      maybeSpawnOrb(c2x, cursorY + 0.9, c2z);
      advanceCursor(d2 + 0.55, zoneIdx);
      return;
    }

    if (forcedKind === 'puddle' || (biome.id === 'rain' && segIndex % 3 === 1)) {
      const depth = 7.4;
      const cx = cursorX + fx * (depth * 0.5 + 0.5);
      const cz = cursorZ + fz * (depth * 0.5 + 0.5);
      makePlatform(`seg-${segIndex}-pud`, 'puddle', zoneIdx, cx, cursorY, cz, cursorYaw, 7.2, 0.9, depth);
      addDualSwingBars(`obs-pud-${segIndex}`, cx, cursorY + 1.15, cz, cursorYaw, depth);
      if (segIndex % 2 === 0) maybeSpawnSnowHazard(cx, cursorY, cz, cursorYaw, 1.35);
      advanceCursor(depth + 0.5, zoneIdx);
      return;
    }

    if (forcedKind === 'seesaw' || roll < 0.16) {
      const depth = 6.0;
      const cx = cursorX + fx * (depth * 0.5 + 0.65);
      const cz = cursorZ + fz * (depth * 0.5 + 0.65);
      makePlatform(`seg-${segIndex}-see`, 'seesaw', zoneIdx, cx, cursorY, cz, cursorYaw, 7.0, 0.5, depth);
      advanceCursor(depth + 0.65, zoneIdx);
    } else if (roll < 0.3) {
      const depth = 5.2;
      const cx = cursorX + fx * (depth * 0.5 + 0.65);
      const cz = cursorZ + fz * (depth * 0.5 + 0.65);
      makePlatform(`seg-${segIndex}-sld`, 'slide', zoneIdx, cx, cursorY, cz, cursorYaw, 6.4, 0.75, depth, {
        amp: 2.0,
        freq: 0.92,
      });
      advanceCursor(depth + 0.65, zoneIdx);
    } else if (roll < 0.42) {
      const depth = 5.0;
      const cx = cursorX + fx * (depth * 0.5 + 0.55);
      const cz = cursorZ + fz * (depth * 0.5 + 0.55);
      makePlatform(`seg-${segIndex}a`, 'fragile', zoneIdx, cx - rx * 1.85, cursorY, cz - rz * 1.85, cursorYaw, 3.3, 0.65, depth);
      makePlatform(`seg-${segIndex}b`, 'fragile', zoneIdx, cx + rx * 1.85, cursorY, cz + rz * 1.85, cursorYaw, 3.3, 0.65, depth);
      advanceCursor(depth + 0.55, zoneIdx);
    } else {
      const kind: PlatformKind =
        forcedKind === 'bounce' || (biome.id === 'magic_forest' && segIndex % 3 === 0)
          ? 'bounce'
          : segIndex % 2 === 0
            ? 'felt'
            : 'solid';
      const depth = 7.4;
      const cx = cursorX + fx * (depth * 0.5 + 0.5);
      const cz = cursorZ + fz * (depth * 0.5 + 0.5);
      makePlatform(`seg-${segIndex}-sol`, kind, zoneIdx, cx, cursorY, cz, cursorYaw, 7.6, 1.2, depth);
      if (kind !== 'bounce') {
        if (segIndex % 4 === 2) addCargoDamageHazard(`haz-sol-${segIndex}`, cx, cursorY, cz, cursorYaw, segIndex % 8 === 2 ? 'damage_crate' : 'damage_pad', (segIndex % 2 === 0 ? 1 : -1) * 1.25);
        else if (segIndex % 4 === 3) addHammerGantry(`obs-hg-sol-${segIndex}`, cx, cursorY, cz, cursorYaw);
        else if (zoneIdx >= 2 && segIndex % 3 === 0) addArcanePendulum(`obs-arc-${segIndex}`, cx, cursorY, cz, cursorYaw);
        else if (zoneIdx >= 3 && segIndex % 3 === 1) addRunePulsePillar(`obs-rp-${segIndex}`, cx, cursorY, cz, cursorYaw);
        else if (segIndex % 3 === 0) addDualSwingBars(`obs-${segIndex}`, cx, cursorY + 1.15, cz, cursorYaw, depth);
        else if (segIndex % 3 === 1) addSlalomPillars(`obs-${segIndex}`, cx, cursorY, cz, cursorYaw, depth);
        else addLowHurdleBeam(`obs-${segIndex}`, cx, cursorY, cz, cursorYaw);
      }
      if (segIndex % 2 === 1) maybeSpawnOrb(cx, cursorY, cz);
      if (kind !== 'bounce' && segIndex % 3 === 2) {
        maybeSpawnSnowHazard(cx, cursorY, cz, cursorYaw, segIndex % 2 === 0 ? -1.45 : 1.45);
      }
      advanceCursor(depth + 0.5, zoneIdx);
    }
  };

  // 2. Build 1,520–1,740m 6-Level Grand Expedition (Musim -> Fantasi, Finish Gate at EVERY Level!)
  // Non-overlapping Serpentine: L1 (-Z) -> L2 (+X) -> L3 (-Z) -> L4 (-X) -> L5 (-Z) -> L6 (+X) -> Grand Finish!
  const totalGoal = Math.max(1500, route.lengthMeters);
  const levelSpan = totalGoal / 6;
  let segIndex = 0;
  let cpIndex = 0;

  const levelTurns = [-Math.PI / 2, Math.PI / 2, Math.PI / 2, -Math.PI / 2, -Math.PI / 2, 0];

  for (let lvl = 0; lvl < 6; lvl++) {
    const levelTarget = (lvl + 1) * levelSpan;
    const midTarget = lvl * levelSpan + levelSpan * 0.5;
    const biome = biomeSequence[lvl];

    // Signature opening deck + screenshot-inspired obstacle showcase right from Level 1!
    placeChallengeSegment(++segIndex, lvl, lvl === 0 ? 'roller_beam' : 'gingham');
    placeChallengeSegment(
      ++segIndex,
      lvl,
      lvl === 0
        ? 'turntable_cluster'
        : biome.id === 'snow'
          ? 'ice'
          : biome.id === 'rain'
            ? 'arch_bridge'
            : biome.id === 'rune_bridge'
              ? 'rune'
              : lvl % 2 === 1
                ? 'roller_beam'
                : 'turntable_cluster',
    );

    // First half of Level -> Mid-Level Checkpoint
    let safety = 0;
    while (cumDist < midTarget && safety < 24) {
      safety++;
      const forced =
        safety === 2
          ? 'roller_beam'
          : safety === 3
            ? 'stone_pillar'
            : safety === 4
              ? 'turntable_cluster'
              : safety === 6
                ? 'arch_bridge'
                : safety % 5 === 0
                  ? 'spin'
                  : undefined;
      placeChallengeSegment(++segIndex, lvl, forced);
    }
    placeCheckpointGate(++cpIndex, (lvl + 1) as 1 | 2 | 3 | 4 | 5 | 6, false, 0, lvl);

    // Second half of Level -> Finish Line Gate into Next Level (or Grand Finish after Level 6!)
    safety = 0;
    const endCutoff = lvl < 5 ? levelTarget - 9.5 : levelTarget - 11.5;
    while (cumDist < endCutoff && safety < 24) {
      safety++;
      const forced =
        safety === 1
          ? 'winding_ridge'
          : safety === 3
            ? 'turntable_cluster'
            : safety === 5
              ? 'roller_beam'
              : safety === 7
                ? 'rock_step'
                : safety % 6 === 0
                  ? 'gingham'
                  : safety % 4 === 0
                    ? 'spin'
                    : undefined;
      placeChallengeSegment(++segIndex, lvl, forced);
    }

    if (lvl < 5) {
      placeCheckpointGate(
        ++cpIndex,
        (lvl + 2) as 1 | 2 | 3 | 4 | 5 | 6,
        true,
        levelTurns[lvl],
        lvl + 1,
      );
    }
  }

  // 3. Grand Finish Delivery Castle Plaza (Level 6 Climax)
  const { fx: gfx, fz: gfz } = forwardVec(cursorYaw);
  const goalCenterX = cursorX + gfx * 6.0;
  const goalCenterZ = cursorZ + gfz * 6.0;
  makePlatform('goal', 'gingham', 5, goalCenterX, cursorY, goalCenterZ, cursorYaw, 11.5, 1.8, 11.5);
  cumDist += 6.0;
  const goalPos: Vec3Tuple = { x: goalCenterX, y: cursorY, z: goalCenterZ };
  waypoints.push({ x: goalCenterX, y: cursorY, z: goalCenterZ, yaw: cursorYaw, cumDist, zoneIdx: 5 });

  const goalTex = createCheckeredGoalTexture(biomeSequence[5].trimHex);
  disposableTextures.push(goalTex);
  const goalLod = new THREE.LOD();
  goalLod.position.set(goalCenterX, cursorY, goalCenterZ);

  const goalGroup = new THREE.Group();
  goalGroup.rotation.y = cursorYaw;

  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 2.0),
    new THREE.MeshToonMaterial({ map: goalTex, gradientMap: toonGradient, side: THREE.DoubleSide }),
  );
  banner.position.set(0, 3.8, 0);
  const goalPostMat = new THREE.MeshToonMaterial({ color: '#f8fafc', gradientMap: toonGradient });
  const goalPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.8, 8), goalPostMat);
  goalPostL.position.set(-4.3, 2.4, 0);
  addAnimeOutline(goalPostL, 1.055, outlineMat);
  const goalPostR = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.8, 8), goalPostMat);
  goalPostR.position.set(4.3, 2.4, 0);
  addAnimeOutline(goalPostR, 1.055, outlineMat);
  goalGroup.add(banner, goalPostL, goalPostR);

  // Mid-distance LOD tier for Goal Arch (no outlines) & Far LOD tier (culled)
  const goalGroupMid = new THREE.Group();
  goalGroupMid.rotation.y = cursorYaw;
  const bannerMid = banner.clone();
  const postLMid = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.8, 6), goalPostMat);
  postLMid.position.set(-4.3, 2.4, 0);
  const postRMid = postLMid.clone();
  postRMid.position.x = 4.3;
  goalGroupMid.add(bannerMid, postLMid, postRMid);

  goalLod.addLevel(goalGroup, 0);
  goalLod.addLevel(goalGroupMid, 44);
  goalLod.addLevel(new THREE.Group(), 110);
  group.add(goalLod);
  lodNodes.push(goalLod);
  cullableProps.push({
    obj: goalLod,
    x: goalCenterX,
    y: cursorY + 2.4,
    z: goalCenterZ,
    radius: 5.8,
    maxDistLow: 82,
    maxDistMed: 112,
    maxDistHigh: 145,
    allowOcclusion: false,
  });

  // 4. Dedicated "World Populate" Scenery System (High-Density Anime Props, Rocks, Trees, Crates & Clouds!)
  const dummy = new THREE.Object3D();
  const tempColor = new THREE.Color();

  // 4a. Platform Padded Trim Rails
  if (trimPlacements.length > 0) {
    const trimInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshToonMaterial({ map: trimTex, color: '#ffffff', gradientMap: toonGradient }),
      trimPlacements.length,
    );
    trimPlacements.forEach((tp, idx) => {
      dummy.position.set(tp.x, tp.y, tp.z);
      dummy.rotation.set(0, tp.yaw, 0);
      dummy.scale.set(tp.sx, tp.sy, tp.sz);
      dummy.updateMatrix();
      trimInst.setMatrixAt(idx, dummy.matrix);
      tempColor.set(tp.color);
      trimInst.setColorAt(idx, tempColor);
    });
    trimInst.computeBoundingSphere();
    if (trimInst.instanceColor) trimInst.instanceColor.needsUpdate = true;
    group.add(trimInst);
    registerCullableBatch(trimInst, trimPlacements.length, 4.8, [56, 82, 115], true);
  }

  // 4b. Scalloped Felt Overhang Flaps
  if (scallopPlacements.length > 0) {
    const scGeo = new THREE.ConeGeometry(0.55, 0.65, 4);
    scGeo.rotateX(Math.PI);
    const scInst = new THREE.InstancedMesh(
      scGeo,
      new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGradient }),
      scallopPlacements.length,
    );
    scallopPlacements.forEach((sp, idx) => {
      dummy.position.set(sp.x, sp.y, sp.z);
      dummy.rotation.set(0, sp.yaw, 0);
      dummy.scale.set(1.15, 0.9, 0.45);
      dummy.updateMatrix();
      scInst.setMatrixAt(idx, dummy.matrix);
      tempColor.set(sp.color).offsetHSL(0, 0, -0.05);
      scInst.setColorAt(idx, tempColor);
    });
    scInst.computeBoundingSphere();
    if (scInst.instanceColor) scInst.instanceColor.needsUpdate = true;
    group.add(scInst);
    registerCullableBatch(scInst, scallopPlacements.length, 0.9, [34, 52, 74], true);
  }

  // 4c. Tactile Grass Tuft Clusters on felt platforms (with step-based anime wind)
  if (tuftPlacements.length > 0) {
    const tuftGeo = new THREE.ConeGeometry(0.24, 0.46, 5);
    tuftGeo.translate(0, 0.23, 0);
    const tuftMat = applyStepWindShader(
      new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGradient }),
      windTimeUniform,
      0.065,
      7.0,
    );
    const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftPlacements.length);
    tuftPlacements.forEach((tf, idx) => {
      dummy.position.set(tf.x, tf.y, tf.z);
      dummy.rotation.set((rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
      dummy.scale.setScalar(tf.s);
      dummy.updateMatrix();
      tuftInst.setMatrixAt(idx, dummy.matrix);
      tempColor.set(tf.color).offsetHSL((rng() - 0.5) * 0.04, 0, 0.06);
      tuftInst.setColorAt(idx, tempColor);
    });
    tuftInst.computeBoundingSphere();
    if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
    group.add(tuftInst);
    registerCullableBatch(tuftInst, tuftPlacements.length, 0.65, [26, 42, 62], true);
  }

  // 4d. Wooden Picket Fences & Finial Posts along walkways
  if (fencePlacements.length > 0) {
    const picketsPerSegment = 4;
    const fGeo = new THREE.BoxGeometry(0.16, 1.05, 0.48);
    fGeo.translate(0, 0.525, 0);
    const fenceInst = new THREE.InstancedMesh(
      fGeo,
      new THREE.MeshToonMaterial({ map: woodTex, color: '#9c6644', gradientMap: toonGradient }),
      fencePlacements.length * picketsPerSegment,
    );
    let fIdx = 0;
    fencePlacements.forEach((fp) => {
      const { fx, fz } = forwardVec(fp.yaw);
      for (let p = 0; p < picketsPerSegment; p++) {
        const off = (p - 1.5) * 0.95;
        dummy.position.set(fp.x + fx * off, fp.y, fp.z + fz * off);
        dummy.rotation.set(0, fp.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        fenceInst.setMatrixAt(fIdx++, dummy.matrix);
      }
    });
    fenceInst.computeBoundingSphere();
    group.add(fenceInst);
    registerCullableBatch(fenceInst, fencePlacements.length * picketsPerSegment, 0.95, [44, 66, 94], true);
  }

  // 4e. Under-deck Wooden Support Piers
  const fixedDecks = platforms.filter(
    (p) =>
      p.kind === 'solid' ||
      p.kind === 'felt' ||
      p.kind === 'gingham' ||
      p.kind === 'ice' ||
      p.kind === 'puddle' ||
      p.kind === 'arch_bridge',
  );
  if (fixedDecks.length > 0 && route.id !== 'floating_ruins') {
    const pierInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.55, 0.8, 20, 8),
      new THREE.MeshToonMaterial({ map: woodTex, color: '#5b4030', gradientMap: toonGradient }),
      fixedDecks.length,
    );
    fixedDecks.forEach((p, idx) => {
      dummy.position.set(p.baseX, p.baseY - p.height - 9.5, p.baseZ);
      dummy.rotation.set(0, p.headingYaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pierInst.setMatrixAt(idx, dummy.matrix);
    });
    pierInst.computeBoundingSphere();
    group.add(pierInst);
    registerCullableBatch(pierInst, fixedDecks.length, 10.5, [56, 84, 118], true);
  }

  // 4f. Batched Static Platform Sub-Parts & Checkpoint Gate Poles
  if (subBoxPlacements.length > 0) {
    const subBoxInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGradient }),
      subBoxPlacements.length,
    );
    subBoxInst.receiveShadow = true;
    subBoxPlacements.forEach((sb, idx) => {
      dummy.position.set(sb.x, sb.y, sb.z);
      dummy.rotation.order = 'YXZ';
      dummy.rotation.set(sb.slopeX, sb.yaw, 0);
      dummy.scale.set(sb.sx, sb.sy, sb.sz);
      dummy.updateMatrix();
      subBoxInst.setMatrixAt(idx, dummy.matrix);
      tempColor.set(sb.color);
      subBoxInst.setColorAt(idx, tempColor);
    });
    dummy.rotation.order = 'XYZ';
    subBoxInst.computeBoundingSphere();
    if (subBoxInst.instanceColor) subBoxInst.instanceColor.needsUpdate = true;
    group.add(subBoxInst);
    registerCullableBatch(subBoxInst, subBoxPlacements.length, 2.4, [56, 82, 114], false);
  }

  if (subOctCapPlacements.length > 0) {
    const octCapInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(1, 1.02, 1, 8),
      new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGradient }),
      subOctCapPlacements.length,
    );
    octCapInst.receiveShadow = true;
    subOctCapPlacements.forEach((sc, idx) => {
      dummy.position.set(sc.x, sc.y, sc.z);
      dummy.rotation.set(0, sc.yaw, 0);
      dummy.scale.set(sc.r, sc.h, sc.r);
      dummy.updateMatrix();
      octCapInst.setMatrixAt(idx, dummy.matrix);
      tempColor.set(sc.color);
      octCapInst.setColorAt(idx, tempColor);
    });
    octCapInst.computeBoundingSphere();
    if (octCapInst.instanceColor) octCapInst.instanceColor.needsUpdate = true;
    group.add(octCapInst);
    registerCullableBatch(octCapInst, subOctCapPlacements.length, 2.2, [56, 82, 114], false);
  }

  if (subRockSpurPlacements.length > 0) {
    const spurInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1, 0),
      new THREE.MeshToonMaterial({
        bumpMap: rockBumpTex,
        bumpScale: 0.05,
        color: '#ffffff',
        gradientMap: toonGradient,
      }),
      subRockSpurPlacements.length,
    );
    spurInst.receiveShadow = true;
    subRockSpurPlacements.forEach((sr, idx) => {
      dummy.position.set(sr.x, sr.y, sr.z);
      dummy.rotation.set(0, sr.yaw, 0);
      dummy.scale.setScalar(sr.s);
      dummy.updateMatrix();
      spurInst.setMatrixAt(idx, dummy.matrix);
      tempColor.set(sr.color);
      spurInst.setColorAt(idx, tempColor);
    });
    spurInst.computeBoundingSphere();
    if (spurInst.instanceColor) spurInst.instanceColor.needsUpdate = true;
    group.add(spurInst);
    registerCullableBatch(spurInst, subRockSpurPlacements.length, 1.6, [48, 74, 102], true);
  }

  if (checkpointPolePlacements.length > 0) {
    const cpPoleInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.18, 0.24, 1, 8),
      sharedCheckpointPoleMat,
      checkpointPolePlacements.length,
    );
    checkpointPolePlacements.forEach((cp, idx) => {
      dummy.position.set(cp.x, cp.y, cp.z);
      dummy.rotation.set(0, cp.yaw, 0);
      dummy.scale.set(1, cp.h, 1);
      dummy.updateMatrix();
      cpPoleInst.setMatrixAt(idx, dummy.matrix);
    });
    cpPoleInst.computeBoundingSphere();
    group.add(cpPoleInst);
    registerCullableBatch(cpPoleInst, checkpointPolePlacements.length, 2.8, [68, 96, 130], false);
  }

  const orbCount = Math.max(1, orbs.length);
  const orbInst = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.38, 1),
    applyAnimeRimShader(
      new THREE.MeshToonMaterial({
        color: '#fde047',
        emissive: '#f59e0b',
        emissiveIntensity: 0.62,
        gradientMap: toonGradient,
      }),
      1.05,
    ),
    orbCount,
  );
  orbInst.frustumCulled = false;
  orbs.forEach((orb) => {
    dummy.position.set(orb.x, orb.y, orb.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    orbInst.setMatrixAt(orb.instanceIdx, dummy.matrix);
  });
  orbInst.computeBoundingSphere();
  group.add(orbInst);

  // Collectible Frost / Snow Hazard Crystals: touching them chills & damages cargo (+10% damage)
  const snowHazardCount = Math.max(1, snowHazards.length);
  const snowHazardInst = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.42, 0),
    applyAnimeRimShader(
      new THREE.MeshToonMaterial({
        color: '#f0f9ff',
        emissive: '#7dd3fc',
        emissiveIntensity: 0.78,
        gradientMap: toonGradient,
      }),
      1.12,
    ),
    snowHazardCount,
  );
  snowHazardInst.frustumCulled = false;
  snowHazards.forEach((h) => {
    dummy.position.set(h.x, h.y, h.z);
    dummy.rotation.set(0.35, 0, 0.35);
    dummy.scale.set(1.06, 1.32, 1.06);
    dummy.updateMatrix();
    snowHazardInst.setMatrixAt(h.instanceIdx, dummy.matrix);
  });
  snowHazardInst.computeBoundingSphere();
  group.add(snowHazardInst);

  // Compute global floor bounds before populating surrounding diorama
  let minX = 0, maxX = 0, minZ = 0, maxZ = 0;
  for (const wp of waypoints) {
    minX = Math.min(minX, wp.x);
    maxX = Math.max(maxX, wp.x);
    minZ = Math.min(minZ, wp.z);
    maxZ = Math.max(maxZ, wp.z);
  }
  const centerFloorX = (minX + maxX) * 0.5;
  const centerFloorZ = (minZ + maxZ) * 0.5;
  const floorSpan = Math.max(1650, maxX - minX + 460, maxZ - minZ + 460);

  const safePropPos = (wp: RouteWaypoint, latDist: number, fwdJitter: number, minClearance = 10.5) => {
    const { rx, rz } = rightVec(wp.yaw);
    const { fx, fz } = forwardVec(wp.yaw);
    let px = wp.x + rx * latDist + fx * fwdJitter;
    let pz = wp.z + rz * latDist + fz * fwdJitter;
    const sideSign = Math.sign(latDist || 1);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < platforms.length; i++) {
        const pl = platforms[i];
        if (Math.abs(px - pl.baseX) > 15 || Math.abs(pz - pl.baseZ) > 15) continue;
        const req = Math.max(minClearance, Math.max(pl.width, pl.depth) * 0.65 + 4.8);
        if (Math.hypot(px - pl.baseX, pz - pl.baseZ) < req) {
          px += rx * sideSign * 8.5;
          pz += rz * sideSign * 8.5;
        }
      }
      for (let i = 0; i < waypoints.length; i += 2) {
        const w2 = waypoints[i];
        if (Math.abs(px - w2.x) > minClearance || Math.abs(pz - w2.z) > minClearance) continue;
        if (Math.hypot(px - w2.x, pz - w2.z) < minClearance) {
          px += rx * sideSign * 7.5;
          pz += rz * sideSign * 7.5;
        }
      }
    }
    return { px, pz };
  };

  // Dedicated World Populate system: lush cel-shaded anime diorama props kept outside sightlines for crisp FPS
  const populateWorldScenery = () => {
    const wallCount = Math.min(200, Math.max(140, Math.floor(waypoints.length * 0.95)));
    const cliffWallInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(5.5, 18, 9.5),
      new THREE.MeshToonMaterial({ map: muralTex, bumpMap: rockBumpTex, bumpScale: 0.04, color: '#ffffff', gradientMap: toonGradient }),
      wallCount,
    );

    const treeCount = 340;
    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.18, 0.34, 2.3, 6),
      new THREE.MeshToonMaterial({ map: woodTex, bumpMap: barkBumpTex, bumpScale: 0.05, color: '#78482a', gradientMap: toonGradient }),
      treeCount,
    );
    const crownLowerMat = applyStepWindShader(
      new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGradient }),
      windTimeUniform,
      0.08,
      7.0,
    );
    const crownLowerInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.4, 2.1, 6),
      crownLowerMat,
      treeCount,
    );
    const crownUpperMat = applyStepWindShader(
      new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGradient }),
      windTimeUniform,
      0.11,
      7.0,
    );
    const crownUpperInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.0, 0),
      crownUpperMat,
      treeCount,
    );

    const rockCount = 260;
    const rockInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.1, 0),
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({ bumpMap: rockBumpTex, bumpScale: 0.06, color: '#ffffff', gradientMap: toonGradient }),
        0.72,
      ),
      rockCount,
    );

    const shrubCount = 220;
    const shrubMat = applyStepWindShader(
      new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGradient }),
      windTimeUniform,
      0.065,
      7.0,
    );
    const shrubInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.62, 0),
      shrubMat,
      shrubCount,
    );

    const flowerCount = 160;
    const flowerMat = applyStepWindShader(
      new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGradient }),
      windTimeUniform,
      0.075,
      7.0,
    );
    const flowerInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.3, 0.14, 0.32, 5),
      flowerMat,
      flowerCount,
    );

    const crateCount = 110;
    const crateInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.92, 0.92, 0.92),
      applyAnimeRimShader(
        new THREE.MeshToonMaterial({ map: woodTex, bumpMap: barkBumpTex, bumpScale: 0.03, color: '#ffffff', gradientMap: toonGradient }),
        0.7,
      ),
      crateCount,
    );

    const lanternCount = 110;
    const lPostInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.09, 0.14, 2.5, 5),
      new THREE.MeshToonMaterial({ color: '#4a3525', gradientMap: toonGradient }),
      lanternCount,
    );
    const lBulbInst = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.3, 0),
      new THREE.MeshBasicMaterial({ color: '#fde047' }),
      lanternCount,
    );

    const pennantCount = 84;
    const pennantPoleInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.06, 0.08, 2.8, 5),
      new THREE.MeshToonMaterial({ color: '#334155', gradientMap: toonGradient }),
      pennantCount,
    );
    const flagGeo = new THREE.ConeGeometry(0.42, 1.1, 4);
    flagGeo.rotateZ(Math.PI / 2);
    const pennantFlagMat = applyStepWindShader(
      new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGradient }),
      windTimeUniform,
      0.13,
      7.0,
    );
    const pennantFlagInst = new THREE.InstancedMesh(
      flagGeo,
      pennantFlagMat,
      pennantCount,
    );

    const crystalCount = 72;
    const crystalInst = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.52, 0),
      new THREE.MeshToonMaterial({
        color: '#ffffff',
        emissive: '#38bdf8',
        emissiveIntensity: 0.38,
        gradientMap: toonGradient,
      }),
      crystalCount,
    );

    // Rich Chasm / Abyss Vista: stratified canyon cliffs, tall chasm rock spires & sunken floating islands
    const chasmCliffCount = 100;
    const abyssCliffInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(9.5, 14, 14),
      new THREE.MeshToonMaterial({ map: muralTex, bumpMap: rockBumpTex, bumpScale: 0.06, color: '#ffffff', gradientMap: toonGradient }),
      chasmCliffCount,
    );
    const chasmSpireCount = 64;
    const abyssSpireInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(3.8, 22, 6),
      new THREE.MeshToonMaterial({ bumpMap: rockBumpTex, bumpScale: 0.06, color: '#ffffff', gradientMap: toonGradient }),
      chasmSpireCount,
    );
    const floatingIslandCount = 28;
    const floatingIslandInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(4.0, 6.0, 6),
      new THREE.MeshToonMaterial({ bumpMap: rockBumpTex, bumpScale: 0.05, color: '#ffffff', gradientMap: toonGradient }),
      floatingIslandCount,
    );
    const floatingIslandCapInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(4.1, 3.9, 0.85, 6),
      new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGradient }),
      floatingIslandCount,
    );

    const mountainCount = 40;
    const mountainInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(42, 74, 6),
      new THREE.MeshToonMaterial({ bumpMap: rockBumpTex, bumpScale: 0.08, color: '#ffffff', gradientMap: toonGradient }),
      mountainCount,
    );
    const cloudCount = 68;
    const cloudInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(2.8, 0),
      new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGradient, transparent: true, opacity: 0.94 }),
      cloudCount,
    );

    for (let i = 0; i < wallCount; i++) {
      const wp = waypoints[Math.floor((i / wallCount) * waypoints.length)] || waypoints[0];
      const side = i % 2 === 0 ? -1 : 1;
      const { px, pz } = safePropPos(wp, side * (24.0 + rng() * 9.5), (rng() - 0.5) * 4, 15.0);
      const s = 0.65 + rng() * 0.42;
      // Keep chasm terrace walls strictly below deck level so camera sightlines stay 100% clear
      const wy = wp.y - 12.2 - rng() * 3.5;
      const wsx = 0.9;
      const wsz = 1 + rng() * 0.3;
      dummy.position.set(px, wy, pz);
      dummy.scale.set(wsx, s, wsz);
      dummy.rotation.set(0, wp.yaw + (rng() - 0.5) * 0.15, 0);
      dummy.updateMatrix();
      cliffWallInst.setMatrixAt(i, dummy.matrix);
      const zDef = biomeSequence[wp.zoneIdx] || biomeSequence[0];
      tempColor.set(zDef.wallHex).offsetHSL(0, 0, (rng() - 0.5) * 0.08);
      cliffWallInst.setColorAt(i, tempColor);

      const hw = 2.75 * wsx;
      const hh = 9.0 * s;
      const hd = 4.75 * wsz;
      const rSpan = Math.max(hw, hd) * 0.85;
      terrainOccluders.push({
        minX: px - rSpan,
        maxX: px + rSpan,
        minY: wy - hh,
        maxY: wy + hh,
        minZ: pz - rSpan,
        maxZ: pz + rSpan,
        cx: px,
        cy: wy,
        cz: pz,
      });
    }

    for (let i = 0; i < treeCount; i++) {
      const wp = waypoints[Math.floor((i / treeCount) * waypoints.length)] || waypoints[0];
      const side = i % 2 === 0 ? -1 : 1;
      const { px, pz } = safePropPos(wp, side * (13.5 + rng() * 18.0), (rng() - 0.5) * 6, 12.2);
      const py = wp.y - 2.6 + rng() * 1.4;
      const s = 0.68 + rng() * 0.57;

      dummy.position.set(px, py, pz);
      dummy.scale.set(s, s, s);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, py + 1.7 * s, pz);
      dummy.scale.set(s, s * 1.05, s);
      dummy.updateMatrix();
      crownLowerInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, py + 2.6 * s, pz);
      dummy.scale.set(s * 0.85, s * 0.85, s * 0.85);
      dummy.updateMatrix();
      crownUpperInst.setMatrixAt(i, dummy.matrix);

      const zDef = biomeSequence[wp.zoneIdx] || biomeSequence[0];
      tempColor.set(zDef.foliageHex).offsetHSL((rng() - 0.5) * 0.05, 0, (rng() - 0.5) * 0.08);
      crownLowerInst.setColorAt(i, tempColor);
      tempColor.offsetHSL(0, 0, 0.07);
      crownUpperInst.setColorAt(i, tempColor);
    }

    for (let i = 0; i < rockCount; i++) {
      const wp = waypoints[Math.floor((i / rockCount) * waypoints.length)] || waypoints[0];
      const side = i % 2 === 0 ? 1 : -1;
      const { px, pz } = safePropPos(wp, side * (12.5 + rng() * 16.0), (rng() - 0.5) * 6, 11.5);
      const py = wp.y - 2.4 + rng() * 1.1;
      const sx = 0.8 + rng() * 1.25;
      const sy = 0.55 + rng() * 0.95;
      const sz = 0.8 + rng() * 1.2;

      dummy.position.set(px, py, pz);
      dummy.scale.set(sx, sy, sz);
      dummy.rotation.set(rng() * 0.35, rng() * Math.PI * 2, rng() * 0.35);
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);

      const zDef = biomeSequence[wp.zoneIdx] || biomeSequence[0];
      tempColor.set(zDef.rockHex).offsetHSL(0, 0, (rng() - 0.5) * 0.12);
      rockInst.setColorAt(i, tempColor);
    }

    for (let i = 0; i < shrubCount; i++) {
      const wp = waypoints[Math.floor((i / shrubCount) * waypoints.length)] || waypoints[0];
      const side = i % 2 === 0 ? -1 : 1;
      const { px, pz } = safePropPos(wp, side * (8.2 + rng() * 9.5), (rng() - 0.5) * 4.5, 7.2);
      const s = 0.65 + rng() * 0.85;
      dummy.position.set(px, wp.y - 0.55, pz);
      dummy.scale.set(s * 1.15, s * 0.85, s * 1.15);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.updateMatrix();
      shrubInst.setMatrixAt(i, dummy.matrix);

      const zDef = biomeSequence[wp.zoneIdx] || biomeSequence[0];
      tempColor.set(zDef.foliageHex).offsetHSL(0.02, 0, 0.06);
      shrubInst.setColorAt(i, tempColor);
    }

    for (let i = 0; i < flowerCount; i++) {
      const wp = waypoints[Math.floor((i / flowerCount) * waypoints.length)] || waypoints[0];
      const side = i % 2 === 0 ? -1 : 1;
      const { px, pz } = safePropPos(wp, side * (6.8 + rng() * 6.5), (rng() - 0.5) * 4, 6.2);
      const s = 0.8 + rng() * 0.7;
      dummy.position.set(px, wp.y - 0.15, pz);
      dummy.scale.setScalar(s);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(i, dummy.matrix);

      const flowerPalette = ['#f472b6', '#fbbf24', '#38bdf8', '#c084fc', '#fb7185'];
      tempColor.set(flowerPalette[i % flowerPalette.length]);
      flowerInst.setColorAt(i, tempColor);
    }

    for (let i = 0; i < crateCount; i++) {
      const wp = waypoints[Math.floor((i / crateCount) * waypoints.length)] || waypoints[0];
      const side = i % 2 === 0 ? -1 : 1;
      const { px, pz } = safePropPos(wp, side * (7.2 + rng() * 5.8), (rng() - 0.5) * 3.5, 6.5);
      const s = 0.72 + rng() * 0.55;
      dummy.position.set(px, wp.y + 0.15 * s, pz);
      dummy.scale.set(s, s, s);
      dummy.rotation.set(0, wp.yaw + (rng() - 0.5) * 0.6, 0);
      dummy.updateMatrix();
      crateInst.setMatrixAt(i, dummy.matrix);
      const zDef = biomeSequence[wp.zoneIdx] || biomeSequence[0];
      tempColor.set(i % 3 === 0 ? zDef.trimHex : zDef.woodHex);
      crateInst.setColorAt(i, tempColor);
    }

    for (let i = 0; i < lanternCount; i++) {
      const wp = waypoints[Math.floor((i / lanternCount) * waypoints.length)] || waypoints[0];
      const side = i % 2 === 0 ? -1 : 1;
      const { px, pz } = safePropPos(wp, side * 7.2, (rng() - 0.5) * 2, 6.5);
      dummy.position.set(px, wp.y + 0.7, pz);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, wp.yaw, 0);
      dummy.updateMatrix();
      lPostInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, wp.y + 2.05, pz);
      dummy.updateMatrix();
      lBulbInst.setMatrixAt(i, dummy.matrix);
    }

    for (let i = 0; i < pennantCount; i++) {
      const wp = waypoints[Math.floor((i / pennantCount) * waypoints.length)] || waypoints[0];
      const side = i % 2 === 0 ? -1 : 1;
      const { px, pz } = safePropPos(wp, side * (7.8 + rng() * 2.5), (rng() - 0.5) * 3, 7.0);
      dummy.position.set(px, wp.y + 1.0, pz);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, wp.yaw + (side > 0 ? 0.35 : -0.35), 0);
      dummy.updateMatrix();
      pennantPoleInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, wp.y + 2.15, pz);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, wp.yaw + (rng() - 0.5) * 0.4, 0);
      dummy.updateMatrix();
      pennantFlagInst.setMatrixAt(i, dummy.matrix);

      const zDef = biomeSequence[wp.zoneIdx] || biomeSequence[0];
      tempColor.set(i % 2 === 0 ? zDef.trimHex : zDef.accentHex);
      pennantFlagInst.setColorAt(i, tempColor);
    }

    for (let i = 0; i < crystalCount; i++) {
      const wp = waypoints[Math.floor((i / crystalCount) * waypoints.length)] || waypoints[0];
      const side = i % 2 === 0 ? 1 : -1;
      const { px, pz } = safePropPos(wp, side * (11.5 + rng() * 9.5), (rng() - 0.5) * 4, 10.5);
      const s = 0.72 + rng() * 0.85;
      dummy.position.set(px, wp.y - 0.35 + 0.3 * s, pz);
      dummy.scale.set(s * 0.72, s * 1.32, s * 0.72);
      dummy.rotation.set((rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35);
      dummy.updateMatrix();
      crystalInst.setMatrixAt(i, dummy.matrix);

      const zDef = biomeSequence[wp.zoneIdx] || biomeSequence[0];
      tempColor.set(zDef.accentHex).offsetHSL((rng() - 0.5) * 0.06, 0.05, 0.08);
      crystalInst.setColorAt(i, tempColor);
    }

    const mountainRingRadius = floorSpan * 0.45;
    for (let i = 0; i < mountainCount; i++) {
      const ang = (i / mountainCount) * Math.PI * 2 + rng() * 0.2;
      const dist = mountainRingRadius + (rng() - 0.5) * 35;
      const s = 0.9 + rng() * 0.85;
      dummy.position.set(
        centerFloorX + Math.cos(ang) * dist,
        minPlatformY - 18 + 30 * s,
        centerFloorZ + Math.sin(ang) * dist,
      );
      dummy.scale.set(s, s, s);
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.updateMatrix();
      mountainInst.setMatrixAt(i, dummy.matrix);
      const zDef = biomeSequence[i % 6];
      tempColor.set(zDef.rockHex).offsetHSL(0, -0.1, -0.1);
      mountainInst.setColorAt(i, tempColor);
    }

    // Populate Chasm Cliffs, Rock Spires & Sunken Floating Islands beneath & far outside the route (never blocking view)
    for (let i = 0; i < chasmCliffCount; i++) {
      const wp = waypoints[Math.floor((i / chasmCliffCount) * waypoints.length)] || waypoints[0];
      const side = i % 2 === 0 ? -1 : 1;
      const { px, pz } = safePropPos(wp, side * (25 + rng() * 16), (rng() - 0.5) * 6, 16.0);
      const sy = 0.75 + rng() * 0.85;
      dummy.position.set(px, wp.y - 15.0 - rng() * 5, pz);
      dummy.scale.set(0.9 + rng() * 0.55, sy, 0.9 + rng() * 0.5);
      dummy.rotation.set(0, wp.yaw + (rng() - 0.5) * 0.45, 0);
      dummy.updateMatrix();
      abyssCliffInst.setMatrixAt(i, dummy.matrix);
      const zDef = biomeSequence[wp.zoneIdx] || biomeSequence[0];
      tempColor.set(zDef.wallHex).offsetHSL(0, 0.04, -0.06 + (rng() - 0.5) * 0.08);
      abyssCliffInst.setColorAt(i, tempColor);
    }

    for (let i = 0; i < chasmSpireCount; i++) {
      const wp = waypoints[Math.floor((i / chasmSpireCount) * waypoints.length)] || waypoints[0];
      const side = i % 2 === 0 ? 1 : -1;
      const { px, pz } = safePropPos(wp, side * (18 + rng() * 20), (rng() - 0.5) * 7, 14.5);
      const s = 0.6 + rng() * 0.75;
      dummy.position.set(px, wp.y - 17.5 + s * 2.2, pz);
      dummy.scale.set(s, s * (0.85 + rng() * 0.35), s);
      dummy.rotation.set((rng() - 0.5) * 0.12, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
      dummy.updateMatrix();
      abyssSpireInst.setMatrixAt(i, dummy.matrix);
      const zDef = biomeSequence[wp.zoneIdx] || biomeSequence[0];
      tempColor.set(zDef.rockHex).offsetHSL(0, 0.05, (rng() - 0.5) * 0.1);
      abyssSpireInst.setColorAt(i, tempColor);
    }

    for (let i = 0; i < floatingIslandCount; i++) {
      const wp = waypoints[Math.floor((i / floatingIslandCount) * waypoints.length)] || waypoints[0];
      const side = i % 2 === 0 ? -1 : 1;
      const { px, pz } = safePropPos(wp, side * (26 + rng() * 19), (rng() - 0.5) * 8, 17.0);
      // Strictly below deck level so camera sightlines stay 100% clear
      const py = wp.y - 7.5 - rng() * 6.5;
      const s = 0.68 + rng() * 0.72;
      dummy.position.set(px, py - 2.6 * s, pz);
      dummy.scale.set(s, s, s);
      dummy.rotation.set(Math.PI, rng() * Math.PI * 2, 0);
      dummy.updateMatrix();
      floatingIslandInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, py + 0.5 * s, pz);
      dummy.scale.set(s, s, s);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.updateMatrix();
      floatingIslandCapInst.setMatrixAt(i, dummy.matrix);

      const zDef = biomeSequence[wp.zoneIdx] || biomeSequence[0];
      tempColor.set(zDef.rockHex);
      floatingIslandInst.setColorAt(i, tempColor);
      tempColor.set(zDef.grassHex);
      floatingIslandCapInst.setColorAt(i, tempColor);
    }

    for (let i = 0; i < cloudCount; i++) {
      const wp = waypoints[Math.floor((i / cloudCount) * waypoints.length)] || waypoints[0];
      const puffClusterOffset = (i % 3) * 3.1;
      dummy.position.set(
        wp.x + (rng() - 0.5) * 90 + puffClusterOffset,
        wp.y + 21 + (i % 4) * 2.5 + rng() * 6,
        wp.z + (rng() - 0.5) * 90,
      );
      dummy.scale.set(1.6 + rng() * 1.4, 0.72 + rng() * 0.42, 1.2 + rng() * 0.9);
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.updateMatrix();
      cloudInst.setMatrixAt(i, dummy.matrix);
    }

    cliffWallInst.computeBoundingSphere();
    if (cliffWallInst.instanceColor) cliffWallInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    crownLowerInst.computeBoundingSphere();
    if (crownLowerInst.instanceColor) crownLowerInst.instanceColor.needsUpdate = true;
    crownUpperInst.computeBoundingSphere();
    if (crownUpperInst.instanceColor) crownUpperInst.instanceColor.needsUpdate = true;
    rockInst.computeBoundingSphere();
    if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
    shrubInst.computeBoundingSphere();
    if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
    flowerInst.computeBoundingSphere();
    if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
    crateInst.computeBoundingSphere();
    if (crateInst.instanceColor) crateInst.instanceColor.needsUpdate = true;
    lPostInst.computeBoundingSphere();
    lBulbInst.computeBoundingSphere();
    pennantPoleInst.computeBoundingSphere();
    pennantFlagInst.computeBoundingSphere();
    if (pennantFlagInst.instanceColor) pennantFlagInst.instanceColor.needsUpdate = true;
    crystalInst.computeBoundingSphere();
    if (crystalInst.instanceColor) crystalInst.instanceColor.needsUpdate = true;
    abyssCliffInst.computeBoundingSphere();
    if (abyssCliffInst.instanceColor) abyssCliffInst.instanceColor.needsUpdate = true;
    abyssSpireInst.computeBoundingSphere();
    if (abyssSpireInst.instanceColor) abyssSpireInst.instanceColor.needsUpdate = true;
    floatingIslandInst.computeBoundingSphere();
    if (floatingIslandInst.instanceColor) floatingIslandInst.instanceColor.needsUpdate = true;
    floatingIslandCapInst.computeBoundingSphere();
    if (floatingIslandCapInst.instanceColor) floatingIslandCapInst.instanceColor.needsUpdate = true;
    mountainInst.computeBoundingSphere();
    if (mountainInst.instanceColor) mountainInst.instanceColor.needsUpdate = true;
    cloudInst.computeBoundingSphere();

    group.add(
      cliffWallInst,
      trunkInst,
      crownLowerInst,
      crownUpperInst,
      rockInst,
      shrubInst,
      flowerInst,
      crateInst,
      lPostInst,
      lBulbInst,
      pennantPoleInst,
      pennantFlagInst,
      crystalInst,
      abyssCliffInst,
      abyssSpireInst,
      floatingIslandInst,
      floatingIslandCapInst,
      mountainInst,
      cloudInst,
    );

    // Register all static scenery batches for Frustum Culling, Terrain Occlusion & LOD Compaction
    registerCullableBatch(cliffWallInst, wallCount, 10.5, [70, 96, 130], false);
    registerCullableBatch(trunkInst, treeCount, 2.2, [46, 70, 100], true);
    registerCullableBatch(crownLowerInst, treeCount, 2.6, [46, 70, 100], true);
    registerCullableBatch(crownUpperInst, treeCount, 2.2, [28, 46, 76], true); // Upper canopy LOD drops sooner
    registerCullableBatch(rockInst, rockCount, 2.4, [44, 68, 96], true);
    registerCullableBatch(shrubInst, shrubCount, 1.25, [30, 48, 74], true);
    registerCullableBatch(flowerInst, flowerCount, 0.8, [22, 36, 56], true);
    registerCullableBatch(crateInst, crateCount, 1.3, [36, 56, 82], true);
    registerCullableBatch(lPostInst, lanternCount, 2.0, [44, 68, 94], true);
    registerCullableBatch(lBulbInst, lanternCount, 0.85, [44, 68, 94], true);
    registerCullableBatch(pennantPoleInst, pennantCount, 2.1, [44, 68, 94], true);
    registerCullableBatch(pennantFlagInst, pennantCount, 1.35, [36, 58, 84], true);
    registerCullableBatch(crystalInst, crystalCount, 1.65, [44, 68, 96], true);
    registerCullableBatch(abyssCliffInst, chasmCliffCount, 11.5, [74, 104, 140], false);
    registerCullableBatch(abyssSpireInst, chasmSpireCount, 12.0, [78, 108, 145], false);
    registerCullableBatch(floatingIslandInst, floatingIslandCount, 5.5, [72, 100, 136], true);
    registerCullableBatch(floatingIslandCapInst, floatingIslandCount, 5.5, [72, 100, 136], true);
    registerCullableBatch(mountainInst, mountainCount, 56.0, [950, 1150, 1450], false);
    registerCullableBatch(cloudInst, cloudCount, 6.2, [105, 140, 185], false);
  };

  populateWorldScenery();

  // 4f-2. Detailed Anime Chasm Ocean/River with CubeMap Sky Reflections + Multi-Layer Cloud Sea
  const waterUniforms = {
    uTime: { value: 0 },
    uNightFactor: { value: 0 },
    uDeepColor: { value: new THREE.Color('#0284c7') },
    uShallowColor: { value: new THREE.Color('#38bdf8') },
    uFoamColor: { value: new THREE.Color('#f0f9ff') },
    uFogColor: { value: new THREE.Color(biomeSequence[0]?.skyHex || '#bae6fd') },
    uFogNear: { value: 42 },
    uFogFar: { value: 130 },
    uSkyCube: { value: skyCubeTex ?? null },
    uHasCube: { value: skyCubeTex ? 1 : 0 },
  };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNightFactor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      uniform samplerCube uSkyCube;
      uniform float uHasCube;

      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vec2 p = vWorldPos.xz * 0.09;
        float flowA = sin(p.x * 2.1 + uTime * 0.85) * cos(p.y * 1.7 - uTime * 0.65);
        float flowB = sin((p.x + p.y) * 3.4 - uTime * 1.15) * 0.5 + 0.5;
        float band = clamp(flowA * 0.38 + flowB * 0.62, 0.0, 1.0);

        // Stepped cel-shaded anime river & ocean bands
        float celBand = smoothstep(0.32, 0.38, band) * 0.55 + smoothstep(0.64, 0.70, band) * 0.45;
        vec3 baseWater = mix(uDeepColor, uShallowColor, celBand);

        // Procedural CubeMap sky & cloud reflections with wave normal ripple
        if (uHasCube > 0.5) {
          vec3 N = normalize(vec3(
            sin(p.x * 3.5 + uTime * 1.9) * 0.12,
            1.0,
            cos(p.y * 3.2 - uTime * 1.6) * 0.12
          ));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 R = reflect(-V, N);
          R.y = abs(R.y) * 0.75 + 0.12;
          vec3 envRefl = textureCube(uSkyCube, normalize(R)).rgb;
          float fresnel = pow(1.0 - max(dot(V, N), 0.0), 2.2);
          baseWater = mix(baseWater, envRefl, mix(0.24, 0.58, fresnel));
        }

        // Crisp stylized foam crests & sun/moon glints
        float foam = smoothstep(0.84, 0.89, band + sin(p.x * 8.0 + uTime * 1.8) * 0.08);
        float glint = smoothstep(0.93, 0.96, sin(p.x * 13.0 - uTime * 2.4) * cos(p.y * 11.0 + uTime * 1.9));
        vec3 col = mix(baseWater, uFoamColor, foam * 0.75 + glint * 0.55);

        // Nighttime moonlit ocean tint
        vec3 nightCol = mix(vec3(0.05, 0.14, 0.34), vec3(0.28, 0.48, 0.78), celBand);
        col = mix(col, nightCol + uFoamColor * (foam * 0.35 + glint * 0.45), uNightFactor * 0.72);

        float dist = length(cameraPosition - vWorldPos);
        float fogF = smoothstep(uFogNear, uFogFar, dist);
        col = mix(col, uFogColor, fogF);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const abyssWaterPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(floorSpan, floorSpan),
    waterMat,
  );
  abyssWaterPlane.rotation.x = -Math.PI / 2;
  abyssWaterPlane.position.set(centerFloorX, minPlatformY - 21.5, centerFloorZ);
  group.add(abyssWaterPlane);

  const cloudSeaUniforms = {
    uTime: { value: 0 },
    uNightFactor: { value: 0 },
    uCloudBright: { value: new THREE.Color('#ffffff') },
    uCloudShade: { value: new THREE.Color('#bae6fd') },
  };
  const cloudSeaMat = new THREE.ShaderMaterial({
    uniforms: cloudSeaUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNightFactor;
      uniform vec3 uCloudBright;
      uniform vec3 uCloudShade;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = vWorldPos.xz * 0.045;
        float w1 = sin(p.x * 2.2 + uTime * 0.16) * cos(p.y * 1.9 - uTime * 0.11);
        float w2 = sin(p.x * 4.5 - p.y * 3.1 + uTime * 0.24) * 0.5 + 0.5;
        float density = w1 * 0.45 + w2 * 0.55;
        // Leave clear blue sea openings so the shimmering river/ocean remains visible below
        float mask = smoothstep(0.44, 0.52, density);
        if (mask < 0.02) discard;
        float topLit = smoothstep(0.58, 0.67, density);
        vec3 dayCol = mix(uCloudShade, uCloudBright, topLit);
        vec3 nightCol = mix(vec3(0.14, 0.20, 0.36), vec3(0.44, 0.56, 0.78), topLit);
        vec3 col = mix(dayCol, nightCol, uNightFactor * 0.7);
        gl_FragColor = vec4(col, mask * 0.62);
      }
    `,
  });
  const abyssCloudSea = new THREE.Mesh(
    new THREE.PlaneGeometry(floorSpan * 0.95, floorSpan * 0.95),
    cloudSeaMat,
  );
  abyssCloudSea.rotation.x = -Math.PI / 2;
  abyssCloudSea.position.set(centerFloorX, minPlatformY - 12.2, centerFloorZ);
  group.add(abyssCloudSea);

  const abyssCloudSeaUpper = new THREE.Mesh(
    new THREE.PlaneGeometry(floorSpan * 0.92, floorSpan * 0.92),
    cloudSeaMat,
  );
  abyssCloudSeaUpper.rotation.x = -Math.PI / 2;
  abyssCloudSeaUpper.rotation.z = 0.65;
  abyssCloudSeaUpper.position.set(centerFloorX, minPlatformY - 8.4, centerFloorZ);
  group.add(abyssCloudSeaUpper);

  // Cascading stylized waterfalls pouring down chasm cliffs toward the ocean below
  const waterfallMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: waterUniforms.uTime,
      uNightFactor: waterUniforms.uNightFactor,
    },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNightFactor;
      varying vec2 vUv;
      void main() {
        float streak = sin(vUv.x * 18.0) * 0.25 + sin(vUv.y * 14.0 + uTime * 5.2) * 0.5 + 0.5;
        float edgeFade = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
        float splashFoam = 1.0 - smoothstep(0.0, 0.22, vUv.y);
        float topRim = smoothstep(0.88, 1.0, vUv.y);
        vec3 waterCol = mix(vec3(0.22, 0.74, 0.97), vec3(0.92, 0.98, 1.0), smoothstep(0.55, 0.72, streak) + splashFoam * 0.65 + topRim * 0.5);
        waterCol = mix(waterCol, waterCol * vec3(0.58, 0.74, 0.95), uNightFactor * 0.65);
        gl_FragColor = vec4(waterCol, edgeFade * (0.72 + splashFoam * 0.24));
      }
    `,
  });
  for (let w = 0; w < 5; w++) {
    const wpIdx = Math.min(waypoints.length - 1, Math.floor(((w + 0.6) / 5.2) * (waypoints.length - 1)));
    const wp = waypoints[wpIdx];
    const sideSign = w % 2 === 0 ? -1 : 1;
    const rx = Math.cos(wp.yaw) * sideSign;
    const rz = -Math.sin(wp.yaw) * sideSign;
    const wfMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 18.0, 1, 8), waterfallMat);
    const wfx = wp.x + rx * 14.5;
    const wfy = minPlatformY - 12.6;
    const wfz = wp.z + rz * 14.5;
    wfMesh.position.set(wfx, wfy, wfz);
    wfMesh.rotation.y = Math.atan2(-rx, -rz);
    group.add(wfMesh);
    cullableProps.push({
      obj: wfMesh,
      x: wfx,
      y: wfy,
      z: wfz,
      radius: 9.5,
      maxDistLow: 76,
      maxDistMed: 105,
      maxDistHigh: 140,
      allowOcclusion: false,
    });
  }

  // 4f-3. Glowing Spline-Trail Ribbon Shader Ahead of Players
  const splinePoints: RouteWaypoint[] = [];
  if (waypoints.length >= 2) {
    splinePoints.push(waypoints[0]);
    for (let i = 1; i < waypoints.length; i++) {
      const prev = splinePoints[splinePoints.length - 1];
      const cur = waypoints[i];
      const segD = Math.hypot(cur.x - prev.x, cur.z - prev.z);
      if (segD > 1.8) {
        const steps = Math.ceil(segD / 1.6);
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          splinePoints.push({
            x: THREE.MathUtils.lerp(prev.x, cur.x, t),
            y: THREE.MathUtils.lerp(prev.y, cur.y, t),
            z: THREE.MathUtils.lerp(prev.z, cur.z, t),
            yaw: cur.yaw,
            cumDist: THREE.MathUtils.lerp(prev.cumDist, cur.cumDist, t),
            zoneIdx: cur.zoneIdx,
          });
        }
      } else {
        splinePoints.push(cur);
      }
    }
  }

  const trailVertCount = splinePoints.length * 2;
  const trailPositions = new Float32Array(trailVertCount * 3);
  const trailUvs = new Float32Array(trailVertCount * 2);
  const trailDists = new Float32Array(trailVertCount);
  const trailIndices: number[] = [];
  const halfRibbonW = 0.42;

  for (let i = 0; i < splinePoints.length; i++) {
    const pt = splinePoints[i];
    const next = splinePoints[Math.min(splinePoints.length - 1, i + 1)];
    const prev = splinePoints[Math.max(0, i - 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tLen = Math.hypot(tx, tz) || 1;
    tx /= tLen;
    tz /= tLen;
    const nx = -tz;
    const nz = tx;

    const vIdx = i * 2;
    trailPositions[vIdx * 3 + 0] = pt.x - nx * halfRibbonW;
    trailPositions[vIdx * 3 + 1] = pt.y + 0.09;
    trailPositions[vIdx * 3 + 2] = pt.z - nz * halfRibbonW;
    trailUvs[vIdx * 2 + 0] = 0;
    trailUvs[vIdx * 2 + 1] = pt.cumDist;
    trailDists[vIdx] = pt.cumDist;

    trailPositions[(vIdx + 1) * 3 + 0] = pt.x + nx * halfRibbonW;
    trailPositions[(vIdx + 1) * 3 + 1] = pt.y + 0.09;
    trailPositions[(vIdx + 1) * 3 + 2] = pt.z + nz * halfRibbonW;
    trailUvs[(vIdx + 1) * 2 + 0] = 1;
    trailUvs[(vIdx + 1) * 2 + 1] = pt.cumDist;
    trailDists[vIdx + 1] = pt.cumDist;

    if (i < splinePoints.length - 1) {
      const a = vIdx;
      const b = vIdx + 1;
      const c = vIdx + 2;
      const d = vIdx + 3;
      trailIndices.push(a, b, c, b, d, c);
    }
  }

  const splineTrailGeo = new THREE.BufferGeometry();
  splineTrailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  splineTrailGeo.setAttribute('uv', new THREE.BufferAttribute(trailUvs, 2));
  splineTrailGeo.setAttribute('aDist', new THREE.BufferAttribute(trailDists, 1));
  splineTrailGeo.setIndex(trailIndices);

  const splineTrailUniforms = {
    uTime: { value: 0 },
    uCurrentDist: { value: 0 },
    uSyncIntensity: { value: 0.35 },
    uBaseColor: { value: new THREE.Color('#38bdf8') },
    uSyncColor: { value: new THREE.Color('#fde047') },
  };
  const splineTrailMat = new THREE.ShaderMaterial({
    uniforms: splineTrailUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aDist;
      varying vec2 vUv;
      varying float vDist;
      void main() {
        vUv = uv;
        vDist = aDist;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCurrentDist;
      uniform float uSyncIntensity;
      uniform vec3 uBaseColor;
      uniform vec3 uSyncColor;

      varying vec2 vUv;
      varying float vDist;

      void main() {
        float ahead = vDist - uCurrentDist;
        // Show glowing path trail ahead of the squad (+0.8m .. +26m)
        float rangeMask = smoothstep(-0.8, 2.2, ahead) * (1.0 - smoothstep(17.5, 27.5, ahead));
        if (rangeMask < 0.01) discard;

        float center = abs(vUv.x - 0.5) * 2.0;
        float coreBeam = 1.0 - smoothstep(0.18, 0.85, center);
        float edgeRail = smoothstep(0.62, 0.84, center) * (1.0 - smoothstep(0.86, 1.0, center));

        // Animated forward anime chevron arrows flowing along route
        float chevCoord = fract(vDist * 0.42 - uTime * (1.35 + uSyncIntensity * 0.95) - center * 0.48);
        float chev = smoothstep(0.32, 0.42, chevCoord) * (1.0 - smoothstep(0.66, 0.78, chevCoord));
        float celPulse = step(0.55, chev) * 0.55 + chev * 0.45;

        vec3 tint = mix(uBaseColor, uSyncColor, clamp(uSyncIntensity, 0.0, 1.0));
        vec3 col = mix(tint, vec3(1.0), celPulse * 0.48 + edgeRail * 0.35);

        float intensity = 0.34 + uSyncIntensity * 0.62;
        float alpha = rangeMask * (coreBeam * (0.28 + celPulse * 0.48) + edgeRail * 0.55) * intensity;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.9));
      }
    `,
  });
  const splineTrailMesh = new THREE.Mesh(splineTrailGeo, splineTrailMat);
  splineTrailMesh.renderOrder = 3;
  splineTrailMesh.frustumCulled = false;
  group.add(splineTrailMesh);

  // 4g. Interactive Static & Moving NPCs (3D Patrol Guides + Billboard-Shader Villagers) with Look-At, Wave & Randomized Bubbles
  interface NpcActor {
    root: THREE.Group;
    bodyGroup: THREE.Group;
    headGroup: THREE.Group;
    rightArm: THREE.Group;
    leftArm: THREE.Group;
    legL: THREE.Mesh;
    legR: THREE.Mesh;
    outlineMeshes: THREE.Mesh[];
    bubbleSprite: THREE.Sprite;
    bubbleMat: THREE.SpriteMaterial;
    baseX: number;
    baseY: number;
    baseZ: number;
    x: number;
    y: number;
    z: number;
    patrolDirX: number;
    patrolDirZ: number;
    patrolSpan: number;
    patrolSpeed: number;
    idleYaw: number;
    phase: number;
    waveTimer: number;
    greetedCooldown: number;
  }

  interface BillboardNpcActor {
    root: THREE.Group;
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    bubbleSprite: THREE.Sprite;
    bubbleMat: THREE.SpriteMaterial;
    baseX: number;
    baseY: number;
    baseZ: number;
    x: number;
    y: number;
    z: number;
    patrolDirX: number;
    patrolDirZ: number;
    patrolSpan: number;
    patrolSpeed: number;
    phase: number;
    waveTimer: number;
    greetedCooldown: number;
  }

  interface CrowdBystanderActor {
    root: THREE.Group;
    mat: THREE.ShaderMaterial;
    bubbleSprite: THREE.Sprite;
    bubbleMat: THREE.SpriteMaterial;
    x: number;
    y: number;
    z: number;
    phase: number;
    rankNorm: number;
    popScale: number;
    waveTimer: number;
    greetedCooldown: number;
  }

  const npcActors: NpcActor[] = [];
  const billboardNpcs: BillboardNpcActor[] = [];
  const crowdBystanders: CrowdBystanderActor[] = [];

  const createNpcFaceTexture = (): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fde2c8';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(251, 113, 133, 0.45)';
    ctx.beginPath();
    ctx.ellipse(28, 76, 14, 9, 0, 0, Math.PI * 2);
    ctx.ellipse(100, 76, 14, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e1b4b';
    ctx.beginPath();
    ctx.ellipse(42, 54, 9, 12, 0, 0, Math.PI * 2);
    ctx.ellipse(86, 54, 9, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(39, 49, 3.5, 0, Math.PI * 2);
    ctx.arc(83, 49, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(64, 74, 14, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    disposableTextures.push(tex);
    return tex;
  };

  const createNpcBubbleTexture = (message: string, accentHex: string): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 110;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 320, 110);

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1e1b4b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(10, 8, 300, 74, 24);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(146, 80);
    ctx.lineTo(160, 102);
    ctx.lineTo(174, 80);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(36, 45, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 23px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message, 170, 46);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    disposableTextures.push(tex);
    return tex;
  };

  const createBillboardVillagerTexture = (
    tunicHex: string,
    hatHex: string,
    hairHex: string,
    hasWizardHat: boolean,
  ): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 208;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 160, 208);

    // Subtle ground contact shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(80, 196, 36, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Boots & legs with crisp anime ink outline
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#1e1b4b';
    ctx.fillStyle = '#452b18';
    ctx.beginPath();
    ctx.roundRect(54, 160, 20, 34, 8);
    ctx.roundRect(86, 160, 20, 34, 8);
    ctx.fill();
    ctx.stroke();

    // Raised waving right arm
    ctx.save();
    ctx.translate(106, 114);
    ctx.rotate(-0.65);
    ctx.fillStyle = tunicHex;
    ctx.beginPath();
    ctx.roundRect(-6, -42, 16, 46, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde2c8';
    ctx.beginPath();
    ctx.arc(2, -46, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Left arm resting
    ctx.fillStyle = tunicHex;
    ctx.beginPath();
    ctx.roundRect(38, 112, 16, 42, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde2c8';
    ctx.beginPath();
    ctx.arc(46, 156, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Torso tunic
    ctx.fillStyle = tunicHex;
    ctx.beginPath();
    ctx.roundRect(48, 102, 64, 62, 18);
    ctx.fill();
    ctx.stroke();

    // Belt + brass buckle
    ctx.fillStyle = '#5c3a21';
    ctx.fillRect(50, 144, 60, 10);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(72, 142, 16, 14);

    // Scarf collar
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.roundRect(58, 95, 44, 15, 7);
    ctx.fill();
    ctx.stroke();

    // Hair back + Head
    ctx.fillStyle = hairHex;
    ctx.beginPath();
    ctx.arc(80, 62, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fde2c8';
    ctx.beginPath();
    ctx.arc(80, 66, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eyes & Blush & Smile
    ctx.fillStyle = 'rgba(251, 113, 133, 0.5)';
    ctx.beginPath();
    ctx.ellipse(61, 74, 6, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(99, 74, 6, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1e1b4b';
    ctx.beginPath();
    ctx.ellipse(69, 64, 4.5, 6, 0, 0, Math.PI * 2);
    ctx.ellipse(91, 64, 4.5, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(67.5, 61.5, 1.8, 0, Math.PI * 2);
    ctx.arc(89.5, 61.5, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(80, 74, 7, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    // Hat / Hood
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#1e1b4b';
    ctx.fillStyle = hatHex;
    if (hasWizardHat) {
      ctx.beginPath();
      ctx.moveTo(42, 42);
      ctx.lineTo(80, 6);
      ctx.lineTo(118, 42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(80, 44, 30, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    disposableTextures.push(tex);
    return tex;
  };

  const billboardPlaneGeo = new THREE.PlaneGeometry(1.12, 1.44);
  billboardPlaneGeo.translate(0, 0.72, 0);

  const createBillboardNpcMaterial = (
    spriteTex: THREE.CanvasTexture,
    tintHex: string,
    phase: number,
  ): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({
      uniforms: {
        tSprite: { value: spriteTex },
        uTime: { value: 0 },
        uPhase: { value: phase },
        uWave: { value: 0 },
        uMoveSpeed: { value: 0 },
        uFacingFlip: { value: 1 },
        uTint: { value: new THREE.Color(tintHex) },
      },
      transparent: true,
      alphaTest: 0.12,
      depthWrite: true,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPhase;
        uniform float uWave;
        uniform float uMoveSpeed;
        varying vec2 vUv;

        void main() {
          vUv = uv;
          // Transform origin into view space so quad always billboards cleanly toward camera
          vec4 mvOrigin = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float sway = sin(uTime * (uWave > 0.05 ? 9.5 : 3.2) + uPhase) * (0.04 + uWave * 0.09);
          float hop = abs(sin(uTime * (uWave > 0.05 ? 6.8 : 4.2) + uPhase)) * (uWave * 0.11 + uMoveSpeed * 0.06);

          vec2 offset = position.xy;
          offset.x += sway * smoothstep(0.25, 1.4, position.y);
          offset.y += hop;

          mvOrigin.xy += offset;
          gl_Position = projectionMatrix * mvOrigin;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tSprite;
        uniform float uFacingFlip;
        uniform vec3 uTint;
        varying vec2 vUv;

        void main() {
          vec2 uv = vec2(uFacingFlip < 0.0 ? 1.0 - vUv.x : vUv.x, vUv.y);
          vec4 tex = texture2D(tSprite, uv);
          if (tex.a < 0.14) discard;
          vec3 col = tex.rgb * mix(vec3(1.0), uTint, 0.18);
          gl_FragColor = vec4(col, tex.a);
        }
      `,
    });

  const greetingsPool = [
    'Semangat Kurir!',
    'Hati-hati jurang!',
    'Tahan tombol Stabil!',
    'Keren kerja samanya!',
    'Ayo sedikit lagi!',
    'Jaga keseimbangan!',
    'Mantap sekali!',
    'Jangan sampai jatuh!',
    'Kompak selalu tim!',
    'Awas angin kencang!',
    'Kargo aman terkendali!',
    'Gas terus ke garis akhir!',
  ];
  const bubbleAccentPool = ['#f59e0b', '#38bdf8', '#10b981', '#a855f7', '#fb7185', '#f97316'];
  const bubbleTexturesPool = greetingsPool.map((msg, i) =>
    createNpcBubbleTexture(msg, bubbleAccentPool[i % bubbleAccentPool.length]),
  );

  const populateInteractiveNpcs = () => {
    const npcFaceTex = createNpcFaceTexture();
    const npcSkinMat = applyAnimeRimShader(
      new THREE.MeshToonMaterial({ color: '#fde2c8', gradientMap: toonGradient }),
      0.95,
    );
    const npcFaceMat = applyAnimeRimShader(
      new THREE.MeshToonMaterial({ map: npcFaceTex, gradientMap: toonGradient }),
      0.85,
    );
    const npcBootMat = applyAnimeRimShader(
      new THREE.MeshToonMaterial({ color: '#452b18', gradientMap: toonGradient }),
      0.85,
    );
    const npcTorsoGeo = new THREE.CapsuleGeometry(0.19, 0.22, 6, 10);
    const npcHeadGeo = new THREE.SphereGeometry(0.31, 14, 12);
    const npcFaceGeo = new THREE.PlaneGeometry(0.34, 0.28);
    const npcArmGeo = new THREE.CapsuleGeometry(0.062, 0.17, 4, 8);
    const npcLegGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.28, 8);
    const npcHatConeGeo = new THREE.ConeGeometry(0.34, 0.36, 8);
    const npcBeanieGeo = new THREE.SphereGeometry(0.33, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);

    const wideDecks = platforms.filter(
      (p) =>
        (p.kind === 'felt' || p.kind === 'solid' || p.kind === 'gingham') &&
        p.width >= 6.8 &&
        p.depth >= 4.5 &&
        p.id !== 'start',
    );
    const step = Math.max(1, Math.floor(wideDecks.length / 14));
    const maxNpcs = 14;

    for (let i = 0; i < wideDecks.length && npcActors.length < maxNpcs; i += step) {
      const plat = wideDecks[i];
      const idxNum = npcActors.length;
      const side = idxNum % 2 === 0 ? -1 : 1;
      const { rx, rz } = rightVec(plat.headingYaw);
      const { fx, fz } = forwardVec(plat.headingYaw);
      const lat = side * (plat.width * 0.5 - 0.85);
      const fwd = (rng() - 0.5) * (plat.depth * 0.22);
      const nx = plat.baseX + rx * lat + fx * fwd;
      const nz = plat.baseZ + rz * lat + fz * fwd;
      const ny = plat.baseY;

      const zoneIdx = Math.min(5, Math.floor((i / Math.max(1, wideDecks.length)) * 6));
      const bDef = biomeSequence[zoneIdx] || biomeSequence[0];
      const tunicColor = idxNum % 3 === 0 ? bDef.trimHex : idxNum % 3 === 1 ? bDef.accentHex : '#38bdf8';

      const tunicMat = applyAnimeRimShader(
        new THREE.MeshToonMaterial({ color: tunicColor, gradientMap: toonGradient }),
        0.95,
      );
      const hatMat = applyAnimeRimShader(
        new THREE.MeshToonMaterial({
          color: idxNum % 2 === 0 ? '#fef3c7' : bDef.groundSecondary,
          gradientMap: toonGradient,
        }),
        0.95,
      );

      const npcRoot = new THREE.Group();
      const idleYaw = plat.headingYaw + (side > 0 ? -Math.PI * 0.55 : Math.PI * 0.55);
      npcRoot.position.set(nx, ny, nz);
      npcRoot.rotation.y = idleYaw;

      const bodyGroup = new THREE.Group();
      npcRoot.add(bodyGroup);

      const legL = new THREE.Mesh(npcLegGeo, npcBootMat);
      legL.position.set(-0.095, 0.14, 0);
      const legR = new THREE.Mesh(npcLegGeo, npcBootMat);
      legR.position.set(0.095, 0.14, 0);

      const outlineMeshes: THREE.Mesh[] = [];
      const torso = new THREE.Mesh(npcTorsoGeo, tunicMat);
      torso.position.y = 0.44;
      outlineMeshes.push(addAnimeOutline(torso, 1.055, outlineMat));

      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.84, 0);
      const head = new THREE.Mesh(npcHeadGeo, npcSkinMat);
      outlineMeshes.push(addAnimeOutline(head, 1.05, outlineMat));
      const facePlane = new THREE.Mesh(npcFaceGeo, npcFaceMat);
      facePlane.position.set(0, -0.01, 0.302);
      headGroup.add(head, facePlane);

      if (zoneIdx >= 4 || idxNum % 3 === 0) {
        const hat = new THREE.Mesh(npcHatConeGeo, hatMat);
        hat.position.set(0, 0.34, -0.02);
        hat.rotation.x = -0.14;
        outlineMeshes.push(addAnimeOutline(hat, 1.05, outlineMat));
        headGroup.add(hat);
      } else {
        const beanie = new THREE.Mesh(npcBeanieGeo, hatMat);
        beanie.position.set(0, 0.04, -0.01);
        outlineMeshes.push(addAnimeOutline(beanie, 1.05, outlineMat));
        headGroup.add(beanie);
      }

      const leftArm = new THREE.Group();
      leftArm.position.set(-0.23, 0.54, 0);
      const armMeshL = new THREE.Mesh(npcArmGeo, tunicMat);
      armMeshL.position.y = -0.1;
      leftArm.add(armMeshL);

      const rightArm = new THREE.Group();
      rightArm.position.set(0.23, 0.54, 0);
      const armMeshR = new THREE.Mesh(npcArmGeo, tunicMat);
      armMeshR.position.y = -0.1;
      rightArm.add(armMeshR);

      bodyGroup.add(legL, legR, torso, headGroup, leftArm, rightArm);

      const initBubble = bubbleTexturesPool[Math.floor(rng() * bubbleTexturesPool.length)];
      const bubbleMat = new THREE.SpriteMaterial({
        map: initBubble,
        transparent: true,
        depthTest: false,
      });
      const bubbleSprite = new THREE.Sprite(bubbleMat);
      bubbleSprite.position.set(0, 1.56, 0);
      bubbleSprite.scale.set(1.75, 0.62, 1);
      bubbleSprite.visible = false;
      npcRoot.add(bubbleSprite);

      // Odd-indexed 3D NPCs gently patrol back & forth along deck margin
      const isMover = idxNum % 2 === 1;
      const patrolSpan = isMover ? Math.max(0.7, plat.depth * 0.24) : 0;

      group.add(npcRoot);
      npcActors.push({
        root: npcRoot,
        bodyGroup,
        headGroup,
        rightArm,
        leftArm,
        legL,
        legR,
        outlineMeshes,
        bubbleSprite,
        bubbleMat,
        baseX: nx,
        baseY: ny,
        baseZ: nz,
        x: nx,
        y: ny,
        z: nz,
        patrolDirX: fx,
        patrolDirZ: fz,
        patrolSpan,
        patrolSpeed: isMover ? 0.75 + rng() * 0.45 : 0,
        idleYaw,
        phase: rng() * Math.PI * 2,
        waveTimer: 0,
        greetedCooldown: 0,
      });
    }

    // 4h. Billboard-Shader Villagers (Static & Moving spectators perched along scenic decks & ledges)
    const villagerSpriteTexs = [
      createBillboardVillagerTexture('#f97316', '#fde68a', '#3b2416', false),
      createBillboardVillagerTexture('#0ea5e9', '#e0f2fe', '#1e293b', false),
      createBillboardVillagerTexture('#10b981', '#a7f3d0', '#7c2d12', true),
      createBillboardVillagerTexture('#a855f7', '#f5d0fe', '#1e1b4b', true),
    ];

    const scenicDecks = platforms.filter((p) => p.id !== 'start' && p.width >= 4.2 && p.depth >= 3.2);
    const bbStep = Math.max(1, Math.floor(scenicDecks.length / 16));
    const maxBillboards = 16;

    for (let i = 0; i < scenicDecks.length && billboardNpcs.length < maxBillboards; i += bbStep) {
      const plat = scenicDecks[i];
      const bIdx = billboardNpcs.length;
      const side = bIdx % 2 === 0 ? 1 : -1;
      const { rx, rz } = rightVec(plat.headingYaw);
      const { fx, fz } = forwardVec(plat.headingYaw);
      const lat = side * (plat.width * 0.5 + 0.65);
      const fwd = (rng() - 0.5) * (plat.depth * 0.4);
      const bx = plat.baseX + rx * lat + fx * fwd;
      const bz = plat.baseZ + rz * lat + fz * fwd;
      const by = plat.baseY - 0.12;

      const zoneIdx = Math.min(5, Math.floor((i / Math.max(1, scenicDecks.length)) * 6));
      const bDef = biomeSequence[zoneIdx] || biomeSequence[0];
      const spriteTex = villagerSpriteTexs[bIdx % villagerSpriteTexs.length];
      const phase = rng() * Math.PI * 2;

      const bbMat = createBillboardNpcMaterial(spriteTex, bDef.horizonHex, phase);
      const bbMesh = new THREE.Mesh(billboardPlaneGeo, bbMat);
      const bbRoot = new THREE.Group();
      bbRoot.position.set(bx, by, bz);
      bbRoot.add(bbMesh);

      const initBubble = bubbleTexturesPool[Math.floor(rng() * bubbleTexturesPool.length)];
      const bubbleMat = new THREE.SpriteMaterial({
        map: initBubble,
        transparent: true,
        depthTest: false,
      });
      const bubbleSprite = new THREE.Sprite(bubbleMat);
      bubbleSprite.position.set(0, 1.72, 0);
      bubbleSprite.scale.set(1.75, 0.62, 1);
      bubbleSprite.visible = false;
      bbRoot.add(bubbleSprite);

      const isMover = bIdx % 2 === 0;
      const patrolSpan = isMover ? 1.15 + rng() * 0.75 : 0;

      group.add(bbRoot);
      billboardNpcs.push({
        root: bbRoot,
        mesh: bbMesh,
        mat: bbMat,
        bubbleSprite,
        bubbleMat,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        x: bx,
        y: by,
        z: bz,
        patrolDirX: fx,
        patrolDirZ: fz,
        patrolSpan,
        patrolSpeed: isMover ? 0.85 + rng() * 0.45 : 0,
        phase,
        waveTimer: 0,
        greetedCooldown: 0,
      });
    }

    // 4i. Crowd Density Manager Pool — pre-allocated static anime bystanders revealed on high-integrity segments
    const crowdTextures = [
      ...villagerSpriteTexs,
      createBillboardVillagerTexture('#ec4899', '#fbcfe8', '#312e81', false),
      createBillboardVillagerTexture('#eab308', '#fef08a', '#451a03', true),
    ];
    const crowdDecks = platforms.filter(
      (p) =>
        p.id !== 'start' &&
        (p.kind === 'felt' || p.kind === 'gingham' || p.kind === 'solid' || p.kind === 'arch_bridge') &&
        p.width >= 4.4 &&
        p.depth >= 3.0,
    );
    const maxCrowd = 22;
    const crowdStep = Math.max(1, Math.floor(crowdDecks.length / maxCrowd));

    for (let i = 0; i < crowdDecks.length && crowdBystanders.length < maxCrowd; i += crowdStep) {
      const plat = crowdDecks[i];
      const cIdx = crowdBystanders.length;
      const side = cIdx % 2 === 0 ? -1 : 1;
      const { rx, rz } = rightVec(plat.headingYaw);
      const { fx, fz } = forwardVec(plat.headingYaw);
      const lat = side * (plat.width * 0.5 + 0.55 + (cIdx % 3) * 0.16);
      const fwd = (rng() - 0.5) * (plat.depth * 0.65);
      const cx = plat.baseX + rx * lat + fx * fwd;
      const cz = plat.baseZ + rz * lat + fz * fwd;
      const cy = plat.baseY - 0.12;

      const zoneIdx = Math.min(5, Math.floor((i / Math.max(1, crowdDecks.length)) * 6));
      const bDef = biomeSequence[zoneIdx] || biomeSequence[0];
      const spriteTex = crowdTextures[cIdx % crowdTextures.length];
      const phase = rng() * Math.PI * 2;

      const cMat = createBillboardNpcMaterial(spriteTex, bDef.accentHex, phase);
      const cMesh = new THREE.Mesh(billboardPlaneGeo, cMat);
      const cRoot = new THREE.Group();
      cRoot.position.set(cx, cy, cz);
      cRoot.scale.setScalar(0.001);
      cRoot.visible = false;
      cRoot.add(cMesh);

      const cBubble = bubbleTexturesPool[Math.floor(rng() * bubbleTexturesPool.length)];
      const bubbleMat = new THREE.SpriteMaterial({
        map: cBubble,
        transparent: true,
        depthTest: false,
      });
      const bubbleSprite = new THREE.Sprite(bubbleMat);
      bubbleSprite.position.set(0, 1.72, 0);
      bubbleSprite.scale.set(1.7, 0.6, 1);
      bubbleSprite.visible = false;
      cRoot.add(bubbleSprite);

      group.add(cRoot);
      crowdBystanders.push({
        root: cRoot,
        mat: cMat,
        bubbleSprite,
        bubbleMat,
        x: cx,
        y: cy,
        z: cz,
        phase,
        rankNorm: ((cIdx * 7 + 3) % maxCrowd) / maxCrowd,
        popScale: 0,
        waveTimer: 0,
        greetedCooldown: 0,
      });
    }
  };
  populateInteractiveNpcs();

  // 5. Dynamic GPU Procedural Weather & Wind Gust Particle Systems
  const weatherSystem = createProceduralWeatherSystem(biomeSequence[0].id, seed);
  const weatherPoints: THREE.Points | null = weatherSystem.points;
  const gustSystem = createWindGustParticleSystem(biomeSequence[0].id, seed + 511);
  group.add(weatherSystem.points, gustSystem.points);

  const totalLength = Math.max(1, cumDist);

  const collectOrb = (orb: CollectibleOrb) => {
    if (orb.collected) return;
    orb.collected = true;
    dummy.position.set(orb.x, orb.y, orb.z);
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    orbInst.setMatrixAt(orb.instanceIdx, dummy.matrix);
    orbInst.instanceMatrix.needsUpdate = true;
  };

  const collectSnowHazard = (hazard: SnowHazardPickup) => {
    if (hazard.collected) return;
    hazard.collected = true;
    dummy.position.set(hazard.x, hazard.y, hazard.z);
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    snowHazardInst.setMatrixAt(hazard.instanceIdx, dummy.matrix);
    snowHazardInst.instanceMatrix.needsUpdate = true;
  };

  const computePathProgress = (pos: Vec3Tuple): PathProgressInfo => {
    let bestDistSq = Infinity;
    let bestCumDist = 0;
    let bestYaw = 0;
    let bestY = 0;
    let bestZone = 0;

    for (let i = 0; i < waypoints.length - 1; i++) {
      const a = waypoints[i];
      const b = waypoints[i + 1];
      const segDx = b.x - a.x;
      const segDz = b.z - a.z;
      const segLenSq = segDx * segDx + segDz * segDz;
      let t = 0;
      if (segLenSq > 0.0001) {
        t = ((pos.x - a.x) * segDx + (pos.z - a.z) * segDz) / segLenSq;
        t = Math.max(0, Math.min(1, t));
      }
      const px = a.x + segDx * t;
      const pz = a.z + segDz * t;
      const dx = pos.x - px;
      const dz = pos.z - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestCumDist = a.cumDist + (b.cumDist - a.cumDist) * t;
        bestYaw = t > 0.75 ? b.yaw : a.yaw;
        bestY = a.y + (b.y - a.y) * t;
        bestZone = t > 0.5 ? b.zoneIdx : a.zoneIdx;
      }
    }

    const distToGoal = Math.hypot(pos.x - goalPos.x, pos.z - goalPos.z);
    return {
      progressPct: THREE.MathUtils.clamp((bestCumDist / totalLength) * 100, 0, 100),
      currentDist: bestCumDist,
      pathYaw: bestYaw,
      distToGoal,
      nearestY: bestY,
      zoneIdx: bestZone,
    };
  };

  // Zero-GC slab intersection helper for terrain occlusion culling
  const segmentHitsAABB = (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    b: TerrainOccluderAABB,
  ): boolean => {
    let tmin = 0.04;
    let tmax = 0.94;

    if (Math.abs(dx) < 1e-6) {
      if (ox < b.minX || ox > b.maxX) return false;
    } else {
      const inv = 1 / dx;
      let t1 = (b.minX - ox) * inv;
      let t2 = (b.maxX - ox) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }

    if (Math.abs(dy) < 1e-6) {
      if (oy < b.minY || oy > b.maxY) return false;
    } else {
      const inv = 1 / dy;
      let t1 = (b.minY - oy) * inv;
      let t2 = (b.maxY - oy) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }

    if (Math.abs(dz) < 1e-6) {
      if (oz < b.minZ || oz > b.maxZ) return false;
    } else {
      const inv = 1 / dz;
      let t1 = (b.minZ - oz) * inv;
      let t2 = (b.maxZ - oz) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }

    return true;
  };

  // Pre-filtered list of candidate occluders near the camera (reused with zero GC)
  const activeOccluders: TerrainOccluderAABB[] = [];

  const isOccludedByTerrain = (
    camX: number,
    camY: number,
    camZ: number,
    tx: number,
    ty: number,
    tz: number,
    radius: number,
    distSq: number,
  ): boolean => {
    if (distSq < 196 || activeOccluders.length === 0) return false; // Never occlusion-cull within 14m
    const dx = tx - camX;
    const dy = ty - camY;
    const dz = tz - camZ;
    const topY = ty + radius * 0.65;
    const dyTop = topY - camY;
    for (let i = 0; i < activeOccluders.length; i++) {
      const oc = activeOccluders[i];
      const odx = oc.cx - camX;
      const ody = oc.cy - camY;
      const odz = oc.cz - camZ;
      const oDistSq = odx * odx + ody * ody + odz * odz;
      if (oDistSq >= distSq - 4) continue;
      if (odx * dx + ody * dy + odz * dz <= 0) continue;
      // Both center and upper silhouette must be occluded to avoid popping
      if (
        segmentHitsAABB(camX, camY, camZ, dx, dy, dz, oc) &&
        segmentHitsAABB(camX, camY, camZ, dx, dyTop, dz, oc)
      ) {
        return true;
      }
    }
    return false;
  };

  let lastNpcCameraCutoff = 34;
  let lastNpcOutlineCutoff = 24;

  const updateCullingAndLOD = (
    camera: THREE.Camera,
    frustum: THREE.Frustum,
    camForward: THREE.Vector3,
    qualityTier: 'low' | 'medium' | 'high',
    outStats?: SceneCullingStats,
  ) => {
    camera.getWorldPosition(_camPosTmp);
    const camX = _camPosTmp.x;
    const camY = _camPosTmp.y;
    const camZ = _camPosTmp.z;
    const fwdX = camForward.x;
    const fwdY = camForward.y;
    const fwdZ = camForward.z;

    const maxPlatDist = qualityTier === 'low' ? 68 : qualityTier === 'medium' ? 96 : 128;
    const maxPlatDistSq = maxPlatDist * maxPlatDist;
    const maxObsDist = qualityTier === 'low' ? 62 : qualityTier === 'medium' ? 88 : 118;
    const maxObsDistSq = maxObsDist * maxObsDist;
    const outlineCutoff = qualityTier === 'low' ? 17 : qualityTier === 'medium' ? 28 : 42;
    const detailCutoff = qualityTier === 'low' ? 24 : qualityTier === 'medium' ? 38 : 54;
    const outlineCutoffSq = outlineCutoff * outlineCutoff;
    const detailCutoffSq = detailCutoff * detailCutoff;
    lastNpcCameraCutoff = qualityTier === 'low' ? 24 : qualityTier === 'medium' ? 30 : 36;
    lastNpcOutlineCutoff = qualityTier === 'low' ? 14 : qualityTier === 'medium' ? 22 : 30;

    // Collect candidate nearby terrain occluders (within 58m of camera & generally ahead)
    activeOccluders.length = 0;
    for (let i = 0; i < terrainOccluders.length; i++) {
      const oc = terrainOccluders[i];
      const ox = oc.cx - camX;
      const oy = oc.cy - camY;
      const oz = oc.cz - camZ;
      if (ox * ox + oy * oy + oz * oz > 3600) continue;
      if (ox * fwdX + oy * fwdY + oz * fwdZ < -12) continue;
      activeOccluders.push(oc);
    }

    let visiblePlatforms = 0;
    let visibleObstacles = 0;
    let visibleInstances = 0;
    let totalInstances = 0;
    let occludedCount = 0;

    // 1. Platforms: Behind-camera + Frustum + Terrain Occlusion + Detail/Outline LOD
    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      if (p.kind === 'fragile' && !p.active) {
        p.mesh.visible = false;
        continue;
      }
      const px = p.currX;
      const py = p.currY - p.height * 0.5;
      const pz = p.currZ;
      const dx = px - camX;
      const dy = py - camY;
      const dz = pz - camZ;
      const distSq = dx * dx + dy * dy + dz * dz;
      const radius = Math.hypot(p.width, p.height, p.depth) * 0.5 + 0.75;

      // Shadow-safe behind-camera margin for nearby casters
      const behindMargin = distSq < 256 ? -(radius + 6.5) : -(radius + 2.5);
      const fwdDot = dx * fwdX + dy * fwdY + dz * fwdZ;
      if (distSq > maxPlatDistSq || fwdDot < behindMargin) {
        p.mesh.visible = false;
        continue;
      }

      _cullSphere.center.set(px, py, pz);
      _cullSphere.radius = radius;
      if (!frustum.intersectsSphere(_cullSphere)) {
        p.mesh.visible = false;
        continue;
      }

      if (distSq > 484 && isOccludedByTerrain(camX, camY, camZ, px, py, pz, radius, distSq)) {
        p.mesh.visible = false;
        occludedCount++;
        continue;
      }

      p.mesh.visible = true;
      visiblePlatforms++;

      if (p.outlineMeshes && p.outlineMeshes.length > 0) {
        const showOutline = distSq <= outlineCutoffSq;
        for (let k = 0; k < p.outlineMeshes.length; k++) {
          p.outlineMeshes[k].visible = showOutline;
        }
      }
      if (p.lodDetails && p.lodDetails.length > 0) {
        const showDetail = distSq <= detailCutoffSq;
        for (let k = 0; k < p.lodDetails.length; k++) {
          p.lodDetails[k].visible = showDetail;
        }
      }
    }

    // 2. Obstacles: Behind-camera + Frustum + Terrain Occlusion + Outline LOD
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (obs.controlsMesh === false) continue;
      const ox = obs.currX;
      const oy = obs.currY;
      const oz = obs.currZ;
      const dx = ox - camX;
      const dy = oy - camY;
      const dz = oz - camZ;
      const distSq = dx * dx + dy * dy + dz * dz;
      const radius = Math.max(obs.radius, obs.length * 0.55) + 0.75;

      const fwdDot = dx * fwdX + dy * fwdY + dz * fwdZ;
      if (distSq > maxObsDistSq || fwdDot < -(radius + 4.0)) {
        obs.mesh.visible = false;
        if (obs.extraMesh) obs.extraMesh.visible = false;
        continue;
      }

      _cullSphere.center.set(ox, oy, oz);
      _cullSphere.radius = radius;
      if (!frustum.intersectsSphere(_cullSphere)) {
        obs.mesh.visible = false;
        if (obs.extraMesh) obs.extraMesh.visible = false;
        continue;
      }

      if (distSq > 324 && isOccludedByTerrain(camX, camY, camZ, ox, oy, oz, radius, distSq)) {
        obs.mesh.visible = false;
        if (obs.extraMesh) obs.extraMesh.visible = false;
        occludedCount++;
        continue;
      }

      obs.mesh.visible = true;
      if (obs.extraMesh) obs.extraMesh.visible = true;
      visibleObstacles++;

      if (obs.outlineMeshes && obs.outlineMeshes.length > 0) {
        const showOutline = distSq <= outlineCutoffSq;
        for (let k = 0; k < obs.outlineMeshes.length; k++) {
          obs.outlineMeshes[k].visible = showOutline;
        }
      }
    }

    // 3. Checkpoints, Goal & Start/Waterfall Landmarks (THREE.LOD + Frustum Culling)
    for (let i = 0; i < lodNodes.length; i++) {
      lodNodes[i].update(camera);
    }
    for (let i = 0; i < checkpoints.length; i++) {
      const cp = checkpoints[i];
      const dx = cp.x - camX;
      const dy = cp.y - camY;
      const dz = cp.z - camZ;
      const distSq = dx * dx + dy * dy + dz * dz;
      const fwdDot = dx * fwdX + dy * fwdY + dz * fwdZ;
      _cullSphere.center.set(cp.x, cp.y + 1.8, cp.z);
      _cullSphere.radius = 5.4;
      const vis = distSq <= maxPlatDistSq && fwdDot >= -7.5 && frustum.intersectsSphere(_cullSphere);
      if (cp.lod) cp.lod.visible = vis;
      if (cp.ringMesh) cp.ringMesh.visible = vis;
      if (cp.chevMesh) cp.chevMesh.visible = vis;
    }
    for (let i = 0; i < cullableProps.length; i++) {
      const prop = cullableProps[i];
      const maxD =
        qualityTier === 'low'
          ? prop.maxDistLow
          : qualityTier === 'medium'
            ? prop.maxDistMed
            : prop.maxDistHigh;
      const dx = prop.x - camX;
      const dy = prop.y - camY;
      const dz = prop.z - camZ;
      const distSq = dx * dx + dy * dy + dz * dz;
      const fwdDot = dx * fwdX + dy * fwdY + dz * fwdZ;
      if (distSq > maxD * maxD || fwdDot < -(prop.radius + 2.5)) {
        prop.obj.visible = false;
        continue;
      }
      _cullSphere.center.set(prop.x, prop.y, prop.z);
      _cullSphere.radius = prop.radius;
      if (!frustum.intersectsSphere(_cullSphere)) {
        prop.obj.visible = false;
        continue;
      }
      if (prop.allowOcclusion && isOccludedByTerrain(camX, camY, camZ, prop.x, prop.y, prop.z, prop.radius, distSq)) {
        prop.obj.visible = false;
        occludedCount++;
        continue;
      }
      prop.obj.visible = true;
    }

    // 4. InstancedMesh Scenery Compaction (Behind-Camera + Frustum + Terrain Occlusion + Tier LOD)
    for (let b = 0; b < instancedBatches.length; b++) {
      const batch = instancedBatches[b];
      totalInstances += batch.totalCount;
      const maxD =
        qualityTier === 'low'
          ? batch.maxDistLow
          : qualityTier === 'medium'
            ? batch.maxDistMed
            : batch.maxDistHigh;
      const maxDSq = maxD * maxD;
      const rad = batch.radius;
      const behindLimit = -(rad + 2.5);
      const dstMat = batch.inst.instanceMatrix.array as Float32Array;
      const srcMat = batch.matrices;
      const dstCol = batch.inst.instanceColor ? (batch.inst.instanceColor.array as Float32Array) : null;
      const srcCol = batch.colors;

      let vCount = 0;
      for (let i = 0; i < batch.totalCount; i++) {
        const ix = batch.px[i];
        const iy = batch.py[i];
        const iz = batch.pz[i];
        const dx = ix - camX;
        const dy = iy - camY;
        const dz = iz - camZ;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq > maxDSq) continue;
        if (dx * fwdX + dy * fwdY + dz * fwdZ < behindLimit) continue;

        _cullSphere.center.set(ix, iy, iz);
        _cullSphere.radius = rad;
        if (!frustum.intersectsSphere(_cullSphere)) continue;

        if (batch.allowOcclusion && isOccludedByTerrain(camX, camY, camZ, ix, iy, iz, rad, distSq)) {
          occludedCount++;
          continue;
        }

        const srcOff = i * 16;
        const dstOff = vCount * 16;
        for (let m = 0; m < 16; m++) dstMat[dstOff + m] = srcMat[srcOff + m];
        if (dstCol && srcCol) {
          const cSrc = i * 3;
          const cDst = vCount * 3;
          dstCol[cDst] = srcCol[cSrc];
          dstCol[cDst + 1] = srcCol[cSrc + 1];
          dstCol[cDst + 2] = srcCol[cSrc + 2];
        }
        vCount++;
      }

      batch.inst.count = vCount;
      batch.inst.visible = vCount > 0;
      if (vCount > 0 || batch.prevVisibleCount > 0) {
        batch.inst.instanceMatrix.needsUpdate = true;
        if (batch.inst.instanceColor) batch.inst.instanceColor.needsUpdate = true;
      }
      batch.prevVisibleCount = vCount;
      visibleInstances += vCount;
    }

    if (outStats) {
      outStats.visiblePlatforms = visiblePlatforms;
      outStats.totalPlatforms = platforms.length;
      outStats.visibleObstacles = visibleObstacles;
      outStats.totalObstacles = obstacles.length;
      outStats.visibleInstances = visibleInstances;
      outStats.totalInstances = totalInstances;
      outStats.occludedCount = occludedCount;
    }
  };

  return {
    group,
    platforms,
    obstacles,
    checkpoints,
    orbs,
    snowHazards,
    biomeSequence,
    occludables,
    weatherPoints,
    waypoints,
    totalLength,
    goalPos,
    goalYaw: cursorYaw,
    goalZ: goalCenterZ,
    minPlatformY,
    collectOrb,
    collectSnowHazard,
    computePathProgress,
    updateCullingAndLOD,

    updateDynamicWorld(
      elapsed: number,
      dt: number,
      qualityRatio: number,
      fallSpeedOverride?: number,
      focusPos?: Vec3Tuple,
      weatherCtx?: {
        biomeId?: RouteThemeId;
        windBiasX?: number;
        eventIntensity?: number;
        pixelRatio?: number;
        cargoIntegrity?: number;
        currentDist?: number;
        syncIntensity?: number;
        nightFactor?: number;
        fogColor?: THREE.Color;
        fogNear?: number;
        fogFar?: number;
      },
    ) {
      windTimeUniform.value = elapsed;
      waterUniforms.uTime.value = elapsed;
      cloudSeaUniforms.uTime.value = elapsed;
      const nightFactor = weatherCtx?.nightFactor ?? 0;
      waterUniforms.uNightFactor.value = nightFactor;
      cloudSeaUniforms.uNightFactor.value = nightFactor;
      if (weatherCtx?.fogColor) waterUniforms.uFogColor.value.copy(weatherCtx.fogColor);
      if (typeof weatherCtx?.fogNear === 'number') waterUniforms.uFogNear.value = weatherCtx.fogNear;
      if (typeof weatherCtx?.fogFar === 'number') waterUniforms.uFogFar.value = weatherCtx.fogFar;

      splineTrailUniforms.uTime.value = elapsed;
      splineTrailUniforms.uSyncIntensity.value = weatherCtx?.syncIntensity ?? 0.25;
      if (typeof weatherCtx?.currentDist === 'number') {
        splineTrailUniforms.uCurrentDist.value = weatherCtx.currentDist;
      } else if (focusPos) {
        splineTrailUniforms.uCurrentDist.value = computePathProgress(focusPos).currentDist;
      }

      const fxFocus = focusPos ? focusPos.x : 0;
      const fyFocus = focusPos ? focusPos.y : 0;
      const fzFocus = focusPos ? focusPos.z : -8;

      for (const p of platforms) {
        // Skip animating dynamic platforms far outside active camera window for high FPS!
        if (Math.abs(p.baseX - fxFocus) > 48 || Math.abs(p.baseZ - fzFocus) > 48) {
          continue;
        }
        if (p.kind === 'slide') {
          const offset = Math.sin(elapsed * (p.freq || 1) + (p.phase || 0)) * (p.amp || 2);
          const cosH = Math.cos(p.headingYaw);
          const sinH = Math.sin(p.headingYaw);
          p.currX = p.baseX + cosH * offset;
          p.currZ = p.baseZ - sinH * offset;
          p.mesh.position.x = p.currX;
          p.mesh.position.z = p.currZ;
        } else if (p.kind === 'lift') {
          p.currY = p.baseY + Math.sin(elapsed * (p.freq || 1) + (p.phase || 0)) * (p.amp || 1);
          p.mesh.position.y = p.currY - p.height / 2;
        } else if (p.kind === 'rune') {
          const cycle = (elapsed + (p.phase || 0)) % 5.0;
          if (cycle < 2.8) {
            p.active = true;
            p.telegraphing = false;
            p.mat.opacity = 0.92;
            p.mat.emissive.set('#0f766e');
          } else if (cycle < 3.9) {
            p.active = true;
            p.telegraphing = true;
            p.mat.opacity = 0.45 + Math.sin(elapsed * 26) * 0.35;
            p.mat.emissive.set('#f59e0b');
          } else {
            p.active = false;
            p.telegraphing = false;
            p.mat.opacity = 0.12;
            p.mat.emissive.set('#ef4444');
          }
        } else if (p.kind === 'fragile') {
          if (p.fragileTimer > 0) {
            p.fragileTimer += dt;
            if (p.fragileTimer < 1.1) {
              p.telegraphing = true;
              p.mesh.position.x = p.baseX + Math.sin(elapsed * 45) * 0.06;
              p.mat.emissive.set('#b91c1c');
            } else if (p.fragileTimer < 3.8) {
              p.active = false;
              p.telegraphing = false;
              p.mesh.visible = false;
            } else {
              p.active = true;
              p.fragileTimer = 0;
              p.mesh.visible = true;
              p.mesh.position.x = p.baseX;
              p.mat.emissive.set('#000000');
            }
          }
        } else if (p.kind === 'seesaw') {
          p.mesh.rotation.z = p.currRoll;
        } else if (p.kind === 'turntable') {
          p.currSpin += (p.spinSpeed || 0.65) * dt;
          p.mesh.rotation.y = p.headingYaw + p.currSpin;
        } else if (p.kind === 'roller_beam') {
          p.currRoll += (p.spinSpeed || 1.55) * dt;
          p.mesh.rotation.z = p.currRoll;
        }
      }

      for (const obs of obstacles) {
        if (Math.abs(obs.baseX - fxFocus) > 48 || Math.abs(obs.baseZ - fzFocus) > 48) {
          continue;
        }
        if (obs.kind === 'swing_bar') {
          const swing = Math.sin(elapsed * obs.freq + obs.phase);
          const cosH = Math.cos(obs.headingYaw);
          const sinH = Math.sin(obs.headingYaw);
          obs.currX = obs.baseX + cosH * swing * 2.0;
          obs.currZ = obs.baseZ - sinH * swing * 2.0;
          obs.currAngle = obs.headingYaw + swing * 0.65;
          obs.mesh.position.x = obs.currX;
          obs.mesh.position.z = obs.currZ;
          obs.mesh.rotation.y = obs.currAngle;
        } else if (obs.kind === 'spin_gate' || obs.kind === 'crystal_spinner') {
          obs.currAngle = obs.headingYaw + elapsed * obs.freq + obs.phase;
          obs.mesh.rotation.y = obs.currAngle;
        } else if (obs.kind === 'arcane_pendulum') {
          const swing = Math.sin(elapsed * obs.freq + obs.phase);
          const cosH = Math.cos(obs.headingYaw);
          const sinH = Math.sin(obs.headingYaw);
          obs.currX = obs.baseX + cosH * swing * 2.15;
          obs.currZ = obs.baseZ - sinH * swing * 2.15;
          obs.currY = obs.baseY + (1 - Math.cos(swing * 0.72)) * 1.15;
          obs.mesh.rotation.z = swing * 0.68;
          obs.currAngle = obs.headingYaw;
        } else if (obs.kind === 'hammer_gantry') {
          const swingAngle = Math.sin(elapsed * obs.freq + obs.phase) * 0.94;
          const armLen = obs.length || 2.25;
          const lateral = Math.sin(swingAngle) * armLen;
          const cosH = Math.cos(obs.headingYaw);
          const sinH = Math.sin(obs.headingYaw);
          obs.currX = obs.baseX + cosH * lateral;
          obs.currZ = obs.baseZ - sinH * lateral;
          obs.currY = obs.baseY - Math.cos(swingAngle) * armLen;
          obs.currAngle = swingAngle;
          obs.mesh.rotation.z = swingAngle;
        } else if (obs.kind === 'damage_crate') {
          const beacon = obs.mesh.children[1];
          if (beacon) {
            beacon.rotation.y = elapsed * 2.6 + obs.phase;
            beacon.position.y = 1.15 + Math.sin(elapsed * 4.2 + obs.phase) * 0.08;
          }
        } else if (obs.kind === 'rune_pulse_pillar') {
          const pulse = (Math.sin(elapsed * obs.freq + obs.phase) + 1) * 0.5;
          const lift = pulse * 1.25;
          obs.currY = obs.baseY - 0.6 + lift;
          obs.mesh.position.y = obs.currY - 1.1;
        }
      }

      // Spin nearby collectible craft orbs smoothly
      let orbMoved = false;
      for (const orb of orbs) {
        if (orb.collected) continue;
        if (Math.abs(orb.x - fxFocus) > 34 || Math.abs(orb.z - fzFocus) > 34) continue;
        dummy.position.set(orb.x, orb.y + Math.sin(elapsed * 3.2 + orb.instanceIdx) * 0.16, orb.z);
        dummy.rotation.set(elapsed * 1.4, elapsed * 2.1, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        orbInst.setMatrixAt(orb.instanceIdx, dummy.matrix);
        orbMoved = true;
      }
      if (orbMoved) orbInst.instanceMatrix.needsUpdate = true;

      // Spin nearby collectible snow hazard crystals smoothly
      let snowHazMoved = false;
      for (const h of snowHazards) {
        if (h.collected) continue;
        if (Math.abs(h.x - fxFocus) > 34 || Math.abs(h.z - fzFocus) > 34) continue;
        dummy.position.set(h.x, h.y + Math.sin(elapsed * 3.6 + h.instanceIdx) * 0.14, h.z);
        dummy.rotation.set(0.35 + Math.sin(elapsed * 2.0 + h.instanceIdx) * 0.18, elapsed * 2.3, 0.35);
        dummy.scale.set(1.06, 1.32, 1.06);
        dummy.updateMatrix();
        snowHazardInst.setMatrixAt(h.instanceIdx, dummy.matrix);
        snowHazMoved = true;
      }
      if (snowHazMoved) snowHazardInst.instanceMatrix.needsUpdate = true;

      // Update Interactive 3D & Billboard-Shader NPCs with quality-scaled distance + outline LOD for high FPS
      const npcCutoff = lastNpcCameraCutoff;
      const npcOutlineCutoffSq = lastNpcOutlineCutoff * lastNpcOutlineCutoff;
      for (const npc of npcActors) {
        const dxN = fxFocus - npc.x;
        const dzN = fzFocus - npc.z;
        const nearNpc = Math.abs(dxN) <= npcCutoff && Math.abs(dzN) <= npcCutoff;
        npc.root.visible = nearNpc;
        if (!nearNpc) {
          npc.bubbleSprite.visible = false;
          continue;
        }
        const npcDistSq = dxN * dxN + dzN * dzN;
        const showNpcOutline = npcDistSq <= npcOutlineCutoffSq;
        for (let oi = 0; oi < npc.outlineMeshes.length; oi++) {
          npc.outlineMeshes[oi].visible = showNpcOutline;
        }

        if (npc.patrolSpan > 0 && npc.waveTimer <= 0) {
          const walkArg = elapsed * npc.patrolSpeed + npc.phase;
          const offset = Math.sin(walkArg) * npc.patrolSpan;
          const walkVel = Math.cos(walkArg);
          npc.x = npc.baseX + npc.patrolDirX * offset;
          npc.z = npc.baseZ + npc.patrolDirZ * offset;
          npc.root.position.set(npc.x, npc.y, npc.z);
          npc.legL.rotation.x = Math.sin(elapsed * 7.5 + npc.phase) * 0.42;
          npc.legR.rotation.x = -Math.sin(elapsed * 7.5 + npc.phase) * 0.42;
          const patrolYaw = Math.atan2(
            npc.patrolDirX * (walkVel >= 0 ? 1 : -1),
            npc.patrolDirZ * (walkVel >= 0 ? 1 : -1),
          );
          let pDiff = patrolYaw - npc.root.rotation.y;
          while (pDiff > Math.PI) pDiff -= Math.PI * 2;
          while (pDiff < -Math.PI) pDiff += Math.PI * 2;
          npc.root.rotation.y += pDiff * Math.min(1, dt * 5);
        }

        const distN = Math.hypot(dxN, dzN);
        if (npc.greetedCooldown > 0) npc.greetedCooldown = Math.max(0, npc.greetedCooldown - dt);
        if (distN <= 11.2 && npc.waveTimer <= 0 && npc.greetedCooldown <= 0) {
          npc.waveTimer = 3.5;
          npc.greetedCooldown = 7.5;
          npc.bubbleMat.map = bubbleTexturesPool[Math.floor(Math.random() * bubbleTexturesPool.length)];
        }

        if (npc.waveTimer > 0) {
          npc.waveTimer = Math.max(0, npc.waveTimer - dt);
          const targetYaw = Math.atan2(dxN, dzN);
          let yDiff = targetYaw - npc.root.rotation.y;
          while (yDiff > Math.PI) yDiff -= Math.PI * 2;
          while (yDiff < -Math.PI) yDiff += Math.PI * 2;
          npc.root.rotation.y += yDiff * Math.min(1, dt * 8);

          const waveOsc = Math.sin(elapsed * 11.5 + npc.phase);
          npc.bodyGroup.position.y = Math.abs(Math.sin(elapsed * 6.5 + npc.phase)) * 0.11;
          npc.rightArm.rotation.x = THREE.MathUtils.damp(npc.rightArm.rotation.x, -2.55, 14, dt);
          npc.rightArm.rotation.z = -0.35 + waveOsc * 0.45;
          npc.leftArm.rotation.x = THREE.MathUtils.damp(npc.leftArm.rotation.x, -0.45, 10, dt);
          npc.headGroup.rotation.z = Math.sin(elapsed * 5.2 + npc.phase) * 0.12;
          npc.legL.rotation.x = THREE.MathUtils.damp(npc.legL.rotation.x, 0, 10, dt);
          npc.legR.rotation.x = THREE.MathUtils.damp(npc.legR.rotation.x, 0, 10, dt);

          npc.bubbleSprite.visible = true;
          npc.bubbleSprite.position.y = 1.58 + Math.sin(elapsed * 5.0 + npc.phase) * 0.05;
        } else {
          if (npc.patrolSpan <= 0) {
            let yDiff = npc.idleYaw - npc.root.rotation.y;
            while (yDiff > Math.PI) yDiff -= Math.PI * 2;
            while (yDiff < -Math.PI) yDiff += Math.PI * 2;
            npc.root.rotation.y += yDiff * Math.min(1, dt * 3.5);
            npc.legL.rotation.x = 0;
            npc.legR.rotation.x = 0;
          }

          npc.bodyGroup.position.y = Math.sin(elapsed * 2.2 + npc.phase) * 0.025;
          npc.rightArm.rotation.x = THREE.MathUtils.damp(npc.rightArm.rotation.x, -0.12, 8, dt);
          npc.rightArm.rotation.z = THREE.MathUtils.damp(npc.rightArm.rotation.z, -0.1, 8, dt);
          npc.leftArm.rotation.x = THREE.MathUtils.damp(npc.leftArm.rotation.x, 0.12, 8, dt);
          npc.headGroup.rotation.z = Math.sin(elapsed * 1.4 + npc.phase) * 0.04;
          npc.bubbleSprite.visible = false;
        }
      }

      for (const bb of billboardNpcs) {
        const dxB = fxFocus - bb.x;
        const dzB = fzFocus - bb.z;
        const nearBb = Math.abs(dxB) <= 34 && Math.abs(dzB) <= 34;
        bb.root.visible = nearBb;
        if (!nearBb) {
          bb.bubbleSprite.visible = false;
          continue;
        }

        if (bb.patrolSpan > 0 && bb.waveTimer <= 0) {
          const walkArg = elapsed * bb.patrolSpeed + bb.phase;
          const offset = Math.sin(walkArg) * bb.patrolSpan;
          bb.x = bb.baseX + bb.patrolDirX * offset;
          bb.z = bb.baseZ + bb.patrolDirZ * offset;
          bb.root.position.set(bb.x, bb.y, bb.z);
          bb.mat.uniforms.uMoveSpeed.value = 1.0;
        } else {
          bb.mat.uniforms.uMoveSpeed.value = 0.0;
        }

        bb.mat.uniforms.uTime.value = elapsed;
        // Look-at horizontal flip toward passing players
        bb.mat.uniforms.uFacingFlip.value = dxB >= 0 ? 1.0 : -1.0;

        const distB = Math.hypot(dxB, dzB);
        if (bb.greetedCooldown > 0) bb.greetedCooldown = Math.max(0, bb.greetedCooldown - dt);
        if (distB <= 12.2 && bb.waveTimer <= 0 && bb.greetedCooldown <= 0) {
          bb.waveTimer = 3.6;
          bb.greetedCooldown = 7.5;
          bb.bubbleMat.map = bubbleTexturesPool[Math.floor(Math.random() * bubbleTexturesPool.length)];
        }

        if (bb.waveTimer > 0) {
          bb.waveTimer = Math.max(0, bb.waveTimer - dt);
          bb.mat.uniforms.uWave.value = 1.0;
          bb.bubbleSprite.visible = true;
          bb.bubbleSprite.position.y = 1.74 + Math.sin(elapsed * 5.2 + bb.phase) * 0.05;
        } else {
          bb.mat.uniforms.uWave.value = 0.0;
          bb.bubbleSprite.visible = false;
        }
      }

      // Crowd Density Manager: dynamically reveals static anime bystanders during high-integrity segments
      const integrityVal = weatherCtx?.cargoIntegrity ?? 100;
      const baseDensity =
        integrityVal >= 75
          ? 1.0
          : integrityVal >= 50
            ? THREE.MathUtils.lerp(0.45, 0.9, (integrityVal - 50) / 25)
            : THREE.MathUtils.lerp(0.08, 0.4, Math.max(0, integrityVal) / 50);
      const effectiveDensity = THREE.MathUtils.clamp(baseDensity * (0.45 + qualityRatio * 0.55), 0.05, 1.0);

      for (const cb of crowdBystanders) {
        const dxC = fxFocus - cb.x;
        const dzC = fzFocus - cb.z;
        const inRange = Math.abs(dxC) <= 34 && Math.abs(dzC) <= 34;
        const targetPop = inRange && cb.rankNorm <= effectiveDensity ? 1.0 : 0.0;
        cb.popScale = THREE.MathUtils.damp(cb.popScale, targetPop, 8.5, dt);

        if (cb.popScale < 0.03) {
          cb.root.visible = false;
          cb.bubbleSprite.visible = false;
          continue;
        }

        cb.root.visible = true;
        cb.root.scale.setScalar(cb.popScale);
        cb.mat.uniforms.uTime.value = elapsed;
        cb.mat.uniforms.uFacingFlip.value = dxC >= 0 ? 1.0 : -1.0;

        const distC = Math.hypot(dxC, dzC);
        if (cb.greetedCooldown > 0) cb.greetedCooldown = Math.max(0, cb.greetedCooldown - dt);
        if (distC <= 12.5 && cb.waveTimer <= 0 && cb.greetedCooldown <= 0) {
          cb.waveTimer = 3.2;
          cb.greetedCooldown = 8.0;
          cb.bubbleMat.map = bubbleTexturesPool[Math.floor(Math.random() * bubbleTexturesPool.length)];
        }

        if (cb.waveTimer > 0) {
          cb.waveTimer = Math.max(0, cb.waveTimer - dt);
          cb.mat.uniforms.uWave.value = 1.0;
          cb.bubbleSprite.visible = cb.popScale > 0.72;
          cb.bubbleSprite.position.y = 1.74 + Math.sin(elapsed * 5.0 + cb.phase) * 0.05;
        } else {
          cb.mat.uniforms.uWave.value = 0.0;
          cb.bubbleSprite.visible = false;
        }
      }

      // Update Procedural GPU Weather & Biome Wind Gust Particle Systems
      weatherSystem.update({
        elapsed,
        focusPos: { x: fxFocus, y: fyFocus, z: fzFocus },
        biomeId: weatherCtx?.biomeId ?? biomeSequence[0].id,
        fallSpeed: fallSpeedOverride ?? biomeSequence[0].fallSpeed,
        windBiasX: weatherCtx?.windBiasX ?? 0,
        eventIntensity: weatherCtx?.eventIntensity ?? 0,
        qualityRatio,
        pixelRatio: weatherCtx?.pixelRatio ?? 1.0,
      });
      gustSystem.update({
        elapsed,
        focusPos: { x: fxFocus, y: fyFocus, z: fzFocus },
        biomeId: weatherCtx?.biomeId ?? biomeSequence[0].id,
        windBiasX: weatherCtx?.windBiasX ?? 0,
        eventIntensity: weatherCtx?.eventIntensity ?? 0,
        qualityRatio,
        pixelRatio: weatherCtx?.pixelRatio ?? 1.0,
      });
    },

    dispose() {
      disposableTextures.forEach((t) => t.dispose());
      weatherSystem.dispose();
      gustSystem.dispose();
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          const disposeMat = (mt: THREE.Material) => {
            if (mt !== outlineMat) mt.dispose();
          };
          if (Array.isArray(m.material)) m.material.forEach(disposeMat);
          else disposeMat(m.material);
        } else if ((obj as THREE.Sprite).isSprite) {
          (obj as THREE.Sprite).material.dispose();
        }
      });
    },
  };
}
