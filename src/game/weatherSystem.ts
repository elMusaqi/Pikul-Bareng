import * as THREE from 'three';
import type {
  LevelStageDef,
  RandomWeatherEvent,
  RandomWeatherEventId,
  RouteConfig,
  RouteThemeId,
  WeatherStage,
  WeatherStatus,
} from '../types/game';
import { globalAnimeShaderUniforms } from './toonMaterials';

export interface BiomeZoneDef {
  id: RouteThemeId;
  name: string;
  levelTitle: string;
  seasonTag: string;
  weatherStage: WeatherStage;
  weatherLabel: string;
  skyHex: string;
  zenithHex: string;
  horizonHex: string;
  sunColorHex: string;
  ambientGroundHex: string;
  fogNear: number;
  fogFar: number;
  groundPrimary: string;
  groundSecondary: string;
  accentHex: string;
  trimHex: string;
  grassHex: string;
  woodHex: string;
  checkeredHex: string;
  wallHex: string;
  foliageHex: string;
  rockHex: string;
  keyIntensity: number;
  hemiIntensity: number;
  particleColor: string;
  particleSize: number;
  fallSpeed: number;
  windMult: number;
  frictionMult: number;
}

const BIOME_DEFS: Record<RouteThemeId, BiomeZoneDef> = {
  autumn: {
    id: 'autumn',
    name: 'Taman Rajut Musim Gugur',
    levelTitle: 'Taman Papan & Kain Felt',
    seasonTag: 'Musim Gugur',
    weatherStage: 'windy',
    weatherLabel: 'Angin Gugur',
    skyHex: '#f5d2b8',
    zenithHex: '#3b82f6',
    horizonHex: '#fde0c2',
    sunColorHex: '#fff7ed',
    ambientGroundHex: '#8a5d47',
    fogNear: 38,
    fogFar: 112,
    groundPrimary: '#946243',
    groundSecondary: '#34d399',
    accentHex: '#f472b6',
    trimHex: '#fb7185',
    grassHex: '#43a047',
    woodHex: '#7d563f',
    checkeredHex: '#8b7ec8',
    wallHex: '#b38b6d',
    foliageHex: '#5cb85c',
    rockHex: '#a36a4a',
    keyIntensity: 1.95,
    hemiIntensity: 1.18,
    particleColor: '#fb923c',
    particleSize: 0.24,
    fallSpeed: 2.5,
    windMult: 1.05,
    frictionMult: 0.98,
  },
  summer: {
    id: 'summer',
    name: 'Ngarai Terik Perca',
    levelTitle: 'Ngarai Terakota & Kayu',
    seasonTag: 'Musim Panas',
    weatherStage: 'sunny',
    weatherLabel: 'Terik Cerah',
    skyHex: '#fde4a6',
    zenithHex: '#2563eb',
    horizonHex: '#fef08a',
    sunColorHex: '#fffbeb',
    ambientGroundHex: '#b4743c',
    fogNear: 40,
    fogFar: 118,
    groundPrimary: '#d97724',
    groundSecondary: '#f59e0b',
    accentHex: '#fbbf24',
    trimHex: '#f59e0b',
    grassHex: '#7cb342',
    woodHex: '#9c5a2b',
    checkeredHex: '#fb923c',
    wallHex: '#d98c5f',
    foliageHex: '#8bc34a',
    rockHex: '#c96414',
    keyIntensity: 2.05,
    hemiIntensity: 1.22,
    particleColor: '#fde047',
    particleSize: 0.17,
    fallSpeed: 1.4,
    windMult: 0.85,
    frictionMult: 1.05,
  },
  rain: {
    id: 'rain',
    name: 'Dermaga Kain Hujan',
    levelTitle: 'Pelabuhan Papan & Hujan',
    seasonTag: 'Musim Hujan',
    weatherStage: 'rainy',
    weatherLabel: 'Hujan Segar',
    skyHex: '#a4c2de',
    zenithHex: '#2563eb',
    horizonHex: '#bae6fd',
    sunColorHex: '#f0f9ff',
    ambientGroundHex: '#47627d',
    fogNear: 30,
    fogFar: 86,
    groundPrimary: '#64748b',
    groundSecondary: '#38bdf8',
    accentHex: '#38bdf8',
    trimHex: '#38bdf8',
    grassHex: '#2ca58d',
    woodHex: '#5f738a',
    checkeredHex: '#0ea5e9',
    wallHex: '#647f99',
    foliageHex: '#10b981',
    rockHex: '#4e637a',
    keyIntensity: 1.62,
    hemiIntensity: 1.06,
    particleColor: '#7dd3fc',
    particleSize: 0.17,
    fallSpeed: 14.0,
    windMult: 1.25,
    frictionMult: 0.74,
  },
  snow: {
    id: 'snow',
    name: 'Puncak Rajut Salju',
    levelTitle: 'Gletser Felt & Kristal Es',
    seasonTag: 'Musim Dingin',
    weatherStage: 'snowy',
    weatherLabel: 'Hujan Salju',
    skyHex: '#dff1fd',
    zenithHex: '#38bdf8',
    horizonHex: '#f0f9ff',
    sunColorHex: '#ffffff',
    ambientGroundHex: '#7c96b0',
    fogNear: 30,
    fogFar: 88,
    groundPrimary: '#e2e8f0',
    groundSecondary: '#38bdf8',
    accentHex: '#0ea5e9',
    trimHex: '#60a5fa',
    grassHex: '#e6f4fd',
    woodHex: '#6d849e',
    checkeredHex: '#818cf8',
    wallHex: '#9eb8cf',
    foliageHex: '#bae6fd',
    rockHex: '#94aec4',
    keyIntensity: 1.78,
    hemiIntensity: 1.18,
    particleColor: '#ffffff',
    particleSize: 0.26,
    fallSpeed: 3.3,
    windMult: 1.18,
    frictionMult: 0.65,
  },
  floating_ruins: {
    id: 'floating_ruins',
    name: 'Kastil Awan Perca',
    levelTitle: 'Reruntuhan Langit Indigo',
    seasonTag: 'Fantasi Awan',
    weatherStage: 'windy',
    weatherLabel: 'Arus Angin Atas',
    skyHex: '#c4ccff',
    zenithHex: '#4338ca',
    horizonHex: '#e9d5ff',
    sunColorHex: '#f5f3ff',
    ambientGroundHex: '#4f46e5',
    fogNear: 36,
    fogFar: 112,
    groundPrimary: '#6b70f0',
    groundSecondary: '#6366f1',
    accentHex: '#d8b4fe',
    trimHex: '#c084fc',
    grassHex: '#5b8df0',
    woodHex: '#5b56a8',
    checkeredHex: '#f472b6',
    wallHex: '#8584d4',
    foliageHex: '#a5b4fc',
    rockHex: '#6366f1',
    keyIntensity: 1.88,
    hemiIntensity: 1.14,
    particleColor: '#f3e8ff',
    particleSize: 0.21,
    fallSpeed: 2.0,
    windMult: 1.32,
    frictionMult: 0.95,
  },
  rune_bridge: {
    id: 'rune_bridge',
    name: 'Benteng Jembatan Rune',
    levelTitle: 'Istana Rune & Cahaya',
    seasonTag: 'Fantasi Badai',
    weatherStage: 'storm',
    weatherLabel: 'Badai Rune',
    skyHex: '#6fb5c9',
    zenithHex: '#0284c7',
    horizonHex: '#99f6e4',
    sunColorHex: '#ccfbf1',
    ambientGroundHex: '#115e59',
    fogNear: 28,
    fogFar: 84,
    groundPrimary: '#334155',
    groundSecondary: '#14b8a6',
    accentHex: '#2dd4bf',
    trimHex: '#2dd4bf',
    grassHex: '#149e91',
    woodHex: '#3b4e68',
    checkeredHex: '#2dd4bf',
    wallHex: '#3c5875',
    foliageHex: '#2dd4bf',
    rockHex: '#2b3f57',
    keyIntensity: 1.68,
    hemiIntensity: 1.05,
    particleColor: '#5eead4',
    particleSize: 0.2,
    fallSpeed: 12.5,
    windMult: 1.38,
    frictionMult: 0.85,
  },
  magic_forest: {
    id: 'magic_forest',
    name: 'Hutan Felt Bercahaya',
    levelTitle: 'Rimba Taman Spora',
    seasonTag: 'Fantasi Rimba',
    weatherStage: 'sunny',
    weatherLabel: 'Spora Magis',
    skyHex: '#a8f0cf',
    zenithHex: '#047857',
    horizonHex: '#d1fae5',
    sunColorHex: '#ecfdf5',
    ambientGroundHex: '#166534',
    fogNear: 36,
    fogFar: 108,
    groundPrimary: '#15805b',
    groundSecondary: '#34d399',
    accentHex: '#34d399',
    trimHex: '#f472b6',
    grassHex: '#34a866',
    woodHex: '#704d39',
    checkeredHex: '#c084fc',
    wallHex: '#3b8269',
    foliageHex: '#4ade80',
    rockHex: '#287357',
    keyIntensity: 1.85,
    hemiIntensity: 1.12,
    particleColor: '#bbf7d0',
    particleSize: 0.22,
    fallSpeed: 1.5,
    windMult: 0.95,
    frictionMult: 1.0,
  },
};

interface BiomeEventTemplate {
  id: RandomWeatherEventId;
  title: string;
  description: string;
  windDir: 'left' | 'right' | 'swirl' | 'fog';
  windMult: number;
  fogScale: number;
  durationSec: number;
}

const BIOME_EVENT_TEMPLATES: Record<RouteThemeId, BiomeEventTemplate[]> = {
  autumn: [
    {
      id: 'crosswind_gale',
      title: 'Angin Lintas Kencang!',
      description: 'Hembusan angin samping mendadak. Tahan keseimbangan!',
      windDir: 'right',
      windMult: 2.15,
      fogScale: 0.86,
      durationSec: 10,
    },
    {
      id: 'spore_haze',
      title: 'Pusaran Daun Tebal',
      description: 'Dedaunan berputar mengaburkan jarak pandang.',
      windDir: 'swirl',
      windMult: 1.65,
      fogScale: 0.55,
      durationSec: 9,
    },
  ],
  summer: [
    {
      id: 'sandstorm_fog',
      title: 'Badai Debu Gurun!',
      description: 'Kabut debu pekat membatasi jarak pandang.',
      windDir: 'fog',
      windMult: 1.55,
      fogScale: 0.36,
      durationSec: 11,
    },
    {
      id: 'crosswind_gale',
      title: 'Angin Panas Mendadak',
      description: 'Dorongan angin terik dari sisi ngarai.',
      windDir: 'left',
      windMult: 1.95,
      fogScale: 0.72,
      durationSec: 9,
    },
  ],
  rain: [
    {
      id: 'monsoon_squall',
      title: 'Badai Monsun Ekstrem!',
      description: 'Hujan badai deras mendorong kurir & melicinkan jalur.',
      windDir: 'left',
      windMult: 2.1,
      fogScale: 0.48,
      durationSec: 11,
    },
    {
      id: 'arcane_fog',
      title: 'Kabut Badai Tebal',
      description: 'Jarak pandang berkurang drastis karena kabut hujan.',
      windDir: 'fog',
      windMult: 1.45,
      fogScale: 0.4,
      durationSec: 10,
    },
  ],
  snow: [
    {
      id: 'blizzard_whiteout',
      title: 'Badai Salju Whiteout!',
      description: 'Jarak pandang putih pekat + hembusan angin beku.',
      windDir: 'fog',
      windMult: 1.95,
      fogScale: 0.34,
      durationSec: 11,
    },
    {
      id: 'crosswind_gale',
      title: 'Angin Puncak Gletser',
      description: 'Angin samping kencang di atas permukaan es licin.',
      windDir: 'right',
      windMult: 2.1,
      fogScale: 0.65,
      durationSec: 9.5,
    },
  ],
  floating_ruins: [
    {
      id: 'updraft_turbulence',
      title: 'Turbulensi Jetstream!',
      description: 'Arus udara tinggi mengguncang kargo dari segala arah.',
      windDir: 'swirl',
      windMult: 2.25,
      fogScale: 0.72,
      durationSec: 10,
    },
  ],
  rune_bridge: [
    {
      id: 'arcane_fog',
      title: 'Kabut Arcane & Petir!',
      description: 'Kabut energi menyelimuti jembatan disertai angin badai.',
      windDir: 'fog',
      windMult: 1.85,
      fogScale: 0.38,
      durationSec: 11,
    },
    {
      id: 'monsoon_squall',
      title: 'Gelombang Badai Rune',
      description: 'Badai samping berkecepatan tinggi melintasi jembatan.',
      windDir: 'right',
      windMult: 2.15,
      fogScale: 0.54,
      durationSec: 10,
    },
  ],
  magic_forest: [
    {
      id: 'spore_haze',
      title: 'Kabut Spora Pekat!',
      description: 'Awan spora magis menebalkan kabut hutan.',
      windDir: 'fog',
      windMult: 1.4,
      fogScale: 0.4,
      durationSec: 10.5,
    },
    {
      id: 'updraft_turbulence',
      title: 'Pusaran Angin Rimba',
      description: 'Arus magis berputar mendorong pijakan kurir.',
      windDir: 'swirl',
      windMult: 1.8,
      fogScale: 0.66,
      durationSec: 9.5,
    },
  ],
};

export class RandomWeatherController {
  private cooldownTimer = 6.5;
  private activeEvent: RandomWeatherEvent | null = null;
  private lastDirSign: -1 | 1 = 1;
  private lastTemplateIdx = -1;

  public reset(seed: number) {
    // First dynamic weather shift arrives early (~6.5s - 9.5s) for lively tactical adaptation
    this.cooldownTimer = 6.5 + (seed % 4);
    this.activeEvent = null;
    this.lastDirSign = seed % 2 === 0 ? 1 : -1;
    this.lastTemplateIdx = -1;
  }

  public getEvent(): RandomWeatherEvent | null {
    return this.activeEvent;
  }

  public setExternalEvent(ev: RandomWeatherEvent | null) {
    this.activeEvent = ev ? { ...ev } : null;
  }

  public step(
    dt: number,
    biomeId: RouteThemeId,
    allowTrigger: boolean,
  ): {
    event: RandomWeatherEvent | null;
    justStartedTelegraph: boolean;
    justActivated: boolean;
    justEnded: boolean;
  } {
    let justStartedTelegraph = false;
    let justActivated = false;
    let justEnded = false;

    if (this.activeEvent) {
      this.activeEvent.remainingSec -= dt;
      if (this.activeEvent.remainingSec <= 0) {
        if (this.activeEvent.phase === 'telegraph') {
          this.activeEvent = {
            ...this.activeEvent,
            phase: 'active',
            remainingSec: this.activeEvent.durationSec,
          };
          justActivated = true;
        } else {
          this.activeEvent = null;
          this.cooldownTimer = 10.5 + Math.random() * 5.5;
          justEnded = true;
        }
      }
    } else if (allowTrigger) {
      this.cooldownTimer -= dt;
      if (this.cooldownTimer <= 0) {
        const pool = BIOME_EVENT_TEMPLATES[biomeId] || BIOME_EVENT_TEMPLATES.autumn;
        let pickIdx = Math.floor(Math.random() * pool.length);
        if (pool.length > 1 && pickIdx === this.lastTemplateIdx) {
          pickIdx = (pickIdx + 1) % pool.length;
        }
        this.lastTemplateIdx = pickIdx;
        const tpl = pool[pickIdx];
        this.lastDirSign = this.lastDirSign === 1 ? -1 : 1;
        const dir =
          tpl.windDir === 'left' || tpl.windDir === 'right'
            ? this.lastDirSign === 1
              ? 'right'
              : 'left'
            : tpl.windDir;

        this.activeEvent = {
          id: tpl.id,
          biomeId,
          title: tpl.title,
          description: tpl.description,
          phase: 'telegraph',
          remainingSec: 2.5,
          durationSec: tpl.durationSec,
          windDir: dir,
          windMult: tpl.windMult,
          fogScale: tpl.fogScale,
        };
        justStartedTelegraph = true;
      }
    }

    return {
      event: this.activeEvent ? { ...this.activeEvent } : null,
      justStartedTelegraph,
      justActivated,
      justEnded,
    };
  }
}

export type SixLevelBiomes = [
  BiomeZoneDef,
  BiomeZoneDef,
  BiomeZoneDef,
  BiomeZoneDef,
  BiomeZoneDef,
  BiomeZoneDef,
];

export function getBiomeSequence(startRouteId: RouteThemeId): SixLevelBiomes {
  const sequences: Record<
    RouteThemeId,
    [RouteThemeId, RouteThemeId, RouteThemeId, RouteThemeId, RouteThemeId, RouteThemeId]
  > = {
    autumn: ['autumn', 'summer', 'rain', 'snow', 'floating_ruins', 'magic_forest'],
    rain: ['rain', 'autumn', 'summer', 'snow', 'rune_bridge', 'floating_ruins'],
    summer: ['summer', 'autumn', 'rain', 'snow', 'floating_ruins', 'rune_bridge'],
    snow: ['snow', 'autumn', 'rain', 'floating_ruins', 'rune_bridge', 'magic_forest'],
    floating_ruins: ['floating_ruins', 'summer', 'rain', 'snow', 'magic_forest', 'rune_bridge'],
    rune_bridge: ['rune_bridge', 'autumn', 'summer', 'snow', 'floating_ruins', 'magic_forest'],
    magic_forest: ['magic_forest', 'autumn', 'summer', 'rain', 'snow', 'floating_ruins'],
  };
  const ids = sequences[startRouteId] || sequences.autumn;
  return [
    BIOME_DEFS[ids[0]],
    BIOME_DEFS[ids[1]],
    BIOME_DEFS[ids[2]],
    BIOME_DEFS[ids[3]],
    BIOME_DEFS[ids[4]],
    BIOME_DEFS[ids[5]],
  ];
}

export function getLevelSequence(startRouteId: RouteThemeId): LevelStageDef[] {
  const seq = getBiomeSequence(startRouteId);
  return seq.map((b, idx) => ({
    level: (idx + 1) as 1 | 2 | 3 | 4 | 5 | 6,
    name: b.levelTitle,
    biomeId: b.id,
    trimHex: b.trimHex,
    grassHex: b.grassHex,
    woodHex: b.woodHex,
    fogHex: b.skyHex,
    skyHex: b.skyHex,
    startPct: Math.round((idx * 100) / 6),
    endPct: Math.round(((idx + 1) * 100) / 6),
  }));
}

export interface WeatherRuntimeState {
  status: WeatherStatus;
  biome: BiomeZoneDef;
  levelNum: 1 | 2 | 3 | 4 | 5 | 6;
  windMult: number;
  windBiasX: number;
  frictionMult: number;
  fallSpeed: number;
  eventIntensity: number;
  nightFactor: number;
  sunDir: THREE.Vector3;
  todPhaseName: string;
}

const _targetColor = new THREE.Color();
const _currColor = new THREE.Color();
const _stormTint = new THREE.Color('#475569');
const _nightSkyZenith = new THREE.Color('#0b132b');
const _nightSkyHorizon = new THREE.Color('#1e293b');
const _zenithTarget = new THREE.Color();
const _horizonTarget = new THREE.Color();
const _sunTarget = new THREE.Color();
const _groundTarget = new THREE.Color();

export interface SkyDomeHandle {
  updateColors: (zenith: THREE.Color, horizon: THREE.Color) => void;
  updateSunDir?: (sunDir: THREE.Vector3) => void;
  updateNightFactor?: (nightFactor: number, moonDir: THREE.Vector3) => void;
}

export interface TimeOfDaySnapshot {
  phaseName: string;
  sunDir: THREE.Vector3;
  moonDir: THREE.Vector3;
  nightFactor: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  zenithTint: THREE.Color;
  horizonTint: THREE.Color;
  skyTintMix: number;
  lightIntensityMult: number;
}

interface TodKeyframe {
  t: number;
  name: string;
  sunDir: [number, number, number];
  moonDir: [number, number, number];
  nightFactor: number;
  rimColor: string;
  rimIntensity: number;
  zenithTint: string;
  horizonTint: string;
  skyTintMix: number;
  lightIntensityMult: number;
}

const TOD_KEYFRAMES: TodKeyframe[] = [
  {
    t: 0.0,
    name: 'Pagi Cerah',
    sunDir: [0.58, 0.54, -0.61],
    moonDir: [-0.55, 0.25, 0.78],
    nightFactor: 0.0,
    rimColor: '#bae6fd',
    rimIntensity: 0.68,
    zenithTint: '#38bdf8',
    horizonTint: '#fef3c7',
    skyTintMix: 0.16,
    lightIntensityMult: 0.98,
  },
  {
    t: 0.22,
    name: 'Siang Terik',
    sunDir: [0.22, 0.88, -0.42],
    moonDir: [-0.35, -0.2, 0.9],
    nightFactor: 0.0,
    rimColor: '#fffbeb',
    rimIntensity: 0.52,
    zenithTint: '#2563eb',
    horizonTint: '#f0f9ff',
    skyTintMix: 0.08,
    lightIntensityMult: 1.06,
  },
  {
    t: 0.46,
    name: 'Senja Emas',
    sunDir: [-0.68, 0.28, -0.68],
    moonDir: [0.52, 0.34, -0.78],
    nightFactor: 0.08,
    rimColor: '#fdba74',
    rimIntensity: 1.24,
    zenithTint: '#7c3aed',
    horizonTint: '#fb923c',
    skyTintMix: 0.44,
    lightIntensityMult: 0.96,
  },
  {
    t: 0.62,
    name: 'Senja Magis',
    sunDir: [-0.46, 0.38, 0.74],
    moonDir: [0.36, 0.52, -0.76],
    nightFactor: 0.42,
    rimColor: '#c4b5fd',
    rimIntensity: 1.08,
    zenithTint: '#312e81',
    horizonTint: '#f472b6',
    skyTintMix: 0.52,
    lightIntensityMult: 0.86,
  },
  {
    t: 0.78,
    name: 'Malam Berbintang',
    sunDir: [-0.28, 0.58, -0.76],
    moonDir: [0.38, 0.62, -0.68],
    nightFactor: 1.0,
    rimColor: '#93c5fd',
    rimIntensity: 1.18,
    zenithTint: '#091026',
    horizonTint: '#1e293b',
    skyTintMix: 0.78,
    lightIntensityMult: 0.74,
  },
  {
    t: 0.92,
    name: 'Fajar Menyingsing',
    sunDir: [0.64, 0.32, -0.68],
    moonDir: [-0.45, 0.46, -0.76],
    nightFactor: 0.32,
    rimColor: '#fde68a',
    rimIntensity: 0.96,
    zenithTint: '#4338ca',
    horizonTint: '#fda4af',
    skyTintMix: 0.38,
    lightIntensityMult: 0.88,
  },
];

const _todSunA = new THREE.Vector3();
const _todSunB = new THREE.Vector3();
const _todMoonA = new THREE.Vector3();
const _todMoonB = new THREE.Vector3();
const _todColorB = new THREE.Color();
const _todSnapshot: TimeOfDaySnapshot = {
  phaseName: 'Pagi Cerah',
  sunDir: new THREE.Vector3(0.58, 0.54, -0.61).normalize(),
  moonDir: new THREE.Vector3(-0.55, 0.25, 0.78).normalize(),
  nightFactor: 0,
  rimColor: new THREE.Color('#bae6fd'),
  rimIntensity: 0.68,
  zenithTint: new THREE.Color('#38bdf8'),
  horizonTint: new THREE.Color('#fef3c7'),
  skyTintMix: 0.16,
  lightIntensityMult: 0.98,
};

/**
 * Computes smoothly interpolated Time-of-Day lighting & rim parameters (~110s full cycle,
 * smoothly traversing Morning -> Noon -> Golden Sunset -> Dusk -> Starry Night -> Dawn).
 */
export function computeTimeOfDaySnapshot(elapsedSec: number, progressPct = 0): TimeOfDaySnapshot {
  const phase = ((elapsedSec * 0.009) + (progressPct * 0.005)) % 1.0;
  let idxA = 0;
  for (let i = 0; i < TOD_KEYFRAMES.length; i++) {
    if (phase >= TOD_KEYFRAMES[i].t) idxA = i;
  }
  const idxB = (idxA + 1) % TOD_KEYFRAMES.length;
  const kfA = TOD_KEYFRAMES[idxA];
  const kfB = TOD_KEYFRAMES[idxB];
  const span = idxB === 0 ? 1.0 - kfA.t + kfB.t : kfB.t - kfA.t;
  const localT = idxB === 0 && phase < kfA.t ? phase + (1.0 - kfA.t) : phase - kfA.t;
  const alpha = THREE.MathUtils.smoothstep(localT / Math.max(0.01, span), 0, 1);

  _todSunA.set(kfA.sunDir[0], kfA.sunDir[1], kfA.sunDir[2]).normalize();
  _todSunB.set(kfB.sunDir[0], kfB.sunDir[1], kfB.sunDir[2]).normalize();
  _todSnapshot.sunDir.copy(_todSunA).lerp(_todSunB, alpha).normalize();

  _todMoonA.set(kfA.moonDir[0], kfA.moonDir[1], kfA.moonDir[2]).normalize();
  _todMoonB.set(kfB.moonDir[0], kfB.moonDir[1], kfB.moonDir[2]).normalize();
  _todSnapshot.moonDir.copy(_todMoonA).lerp(_todMoonB, alpha).normalize();

  _todSnapshot.nightFactor = THREE.MathUtils.lerp(kfA.nightFactor, kfB.nightFactor, alpha);
  _todSnapshot.rimColor.set(kfA.rimColor).lerp(_todColorB.set(kfB.rimColor), alpha);
  _todSnapshot.rimIntensity = THREE.MathUtils.lerp(kfA.rimIntensity, kfB.rimIntensity, alpha);
  _todSnapshot.zenithTint.set(kfA.zenithTint).lerp(_todColorB.set(kfB.zenithTint), alpha);
  _todSnapshot.horizonTint.set(kfA.horizonTint).lerp(_todColorB.set(kfB.horizonTint), alpha);
  _todSnapshot.skyTintMix = THREE.MathUtils.lerp(kfA.skyTintMix, kfB.skyTintMix, alpha);
  _todSnapshot.lightIntensityMult = THREE.MathUtils.lerp(kfA.lightIntensityMult, kfB.lightIntensityMult, alpha);
  _todSnapshot.phaseName = alpha < 0.5 ? kfA.name : kfB.name;
  return _todSnapshot;
}

/**
 * Syncs global anime rim-shader uniforms and sky dome sun/moon direction to the current camera + Time of Day.
 */
export function syncGlobalTimeOfDayRim(
  tod: TimeOfDaySnapshot,
  camera: THREE.Camera,
  skyDome?: SkyDomeHandle | null,
  eventIntensity = 0,
): void {
  globalAnimeShaderUniforms.uRimColor.value.copy(tod.rimColor);
  // Boost dramatic silhouette rim slightly during stormy or night phases so characters stay crisp
  globalAnimeShaderUniforms.uRimIntensity.value =
    tod.rimIntensity * (1 + eventIntensity * 0.18 + tod.nightFactor * 0.14);
  globalAnimeShaderUniforms.uSunDir.value.copy(tod.sunDir);
  globalAnimeShaderUniforms.uSunDirView.value
    .copy(tod.sunDir)
    .transformDirection(camera.matrixWorldInverse)
    .normalize();
  skyDome?.updateSunDir?.(tod.sunDir);
  skyDome?.updateNightFactor?.(tod.nightFactor, tod.moonDir);
}

/**
 * Procedural GPU ShaderMaterial weather system rendering biome-specific stylized cel particles:
 * 0 = Autumn fluttering leaves
 * 1 = Summer rising glowing embers / heat motes
 * 2 = Rain angled anime streaks
 * 3 = Snow spinning crystalline flakes
 * 4 = Fantasy swirling arcane runes / luminous spores
 */
export interface ProceduralWeatherSystem {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
  update: (params: {
    elapsed: number;
    focusPos: { x: number; y: number; z: number };
    biomeId: RouteThemeId;
    fallSpeed: number;
    windBiasX: number;
    eventIntensity: number;
    qualityRatio: number;
    pixelRatio: number;
  }) => void;
  dispose: () => void;
}

function biomeToWeatherKind(biomeId: RouteThemeId): number {
  if (biomeId === 'autumn') return 0;
  if (biomeId === 'summer') return 1;
  if (biomeId === 'rain') return 2;
  if (biomeId === 'snow') return 3;
  return 4; // floating_ruins, rune_bridge, magic_forest
}

const _wColPrimary = new THREE.Color();
const _wColSecondary = new THREE.Color();

export function createProceduralWeatherSystem(
  initialBiomeId: RouteThemeId,
  seed = 2026,
): ProceduralWeatherSystem {
  const maxParticles = 210;
  const positions = new Float32Array(maxParticles * 3);
  const seeds = new Float32Array(maxParticles);
  const speeds = new Float32Array(maxParticles);
  const scales = new Float32Array(maxParticles);

  let s = seed >>> 0;
  const nextRand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < maxParticles; i++) {
    positions[i * 3] = (nextRand() - 0.5) * 32;
    positions[i * 3 + 1] = nextRand() * 16;
    positions[i * 3 + 2] = (nextRand() - 0.5) * 32;
    seeds[i] = nextRand();
    speeds[i] = 0.72 + nextRand() * 0.65;
    scales[i] = 0.68 + nextRand() * 0.72;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));

  const initDef = BIOME_DEFS[initialBiomeId] || BIOME_DEFS.autumn;

  const uniforms = {
    uTime: { value: 0 },
    uFocusPos: { value: new THREE.Vector3(0, 0, -6) },
    uWeatherKind: { value: biomeToWeatherKind(initialBiomeId) },
    uFallSpeed: { value: initDef.fallSpeed },
    uWindBiasX: { value: 0 },
    uTurbulence: { value: 1.0 },
    uSizeScale: { value: 1.0 },
    uPixelRatio: { value: 1.0 },
    uColorPrimary: { value: new THREE.Color(initDef.particleColor) },
    uColorSecondary: { value: new THREE.Color(initDef.accentHex) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aSpeed;
      attribute float aScale;

      uniform float uTime;
      uniform vec3 uFocusPos;
      uniform float uWeatherKind;
      uniform float uFallSpeed;
      uniform float uWindBiasX;
      uniform float uTurbulence;
      uniform float uSizeScale;
      uniform float uPixelRatio;

      varying float vSeed;
      varying float vKind;
      varying float vRot;
      varying float vAlpha;

      void main() {
        vSeed = aSeed;
        vKind = uWeatherKind;

        float boxW = 30.0;
        float boxH = 15.0;
        float isRising = (uWeatherKind > 0.5 && uWeatherKind < 1.5) || (uWeatherKind > 3.5) ? 1.0 : 0.0;
        float isRain = (uWeatherKind > 1.5 && uWeatherKind < 2.5) ? 1.0 : 0.0;

        float t = uTime * aSpeed;
        float dirY = isRising > 0.5 ? 1.0 : -1.0;
        float speedY = isRising > 0.5 ? max(1.1, uFallSpeed * 0.95) : max(1.6, uFallSpeed);

        float swayFreq = isRain > 0.5 ? 1.2 : 2.1;
        float swayAmp = isRain > 0.5 ? 0.15 : (1.25 * uTurbulence);
        float driftX = t * (uWindBiasX * 1.15) + sin(t * swayFreq + aSeed * 18.84) * swayAmp;
        float driftZ = cos(t * (swayFreq * 0.82) + aSeed * 25.13) * swayAmp * 0.78;

        vec3 localPos;
        localPos.x = mod(position.x + driftX + boxW * 0.5, boxW) - boxW * 0.5;
        localPos.z = mod(position.z + driftZ + boxW * 0.5, boxW) - boxW * 0.5;
        localPos.y = mod(position.y + t * speedY * dirY, boxH) - 2.0;

        vec3 worldPos = uFocusPos + localPos;
        vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * mvPos;

        float basePx = isRain > 0.5 ? 24.0 : (uWeatherKind < 0.5 ? 22.0 : 19.0);
        float distScale = 12.0 / max(2.2, -mvPos.z);
        gl_PointSize = clamp(basePx * aScale * uSizeScale * distScale * uPixelRatio, 4.0, 44.0);

        vRot = isRain > 0.5
          ? clamp(-uWindBiasX * 0.14 - 0.12, -0.55, 0.55)
          : (uTime * (1.2 + aSeed * 1.8) + aSeed * 6.2831);

        float yNorm = clamp((localPos.y + 2.0) / boxH, 0.0, 1.0);
        vAlpha = smoothstep(0.0, 0.14, yNorm) * (1.0 - smoothstep(0.84, 1.0, yNorm));
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColorPrimary;
      uniform vec3 uColorSecondary;

      varying float vSeed;
      varying float vKind;
      varying float vRot;
      varying float vAlpha;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float c = cos(vRot);
        float s = sin(vRot);
        vec2 p = mat2(c, -s, s, c) * uv;

        vec3 col = mix(uColorPrimary, uColorSecondary, step(0.48, fract(vSeed * 7.13)));
        float mask = 0.0;
        float highlight = 0.0;

        if (vKind < 0.5) {
          // Stylized anime autumn leaf (pointed oval + stem rib)
          vec2 lp = vec2(p.x * 1.55, p.y * 1.05);
          float d = length(lp) + abs(lp.x) * 0.28;
          mask = 1.0 - smoothstep(0.32, 0.38, d);
          highlight = (1.0 - smoothstep(0.015, 0.04, abs(lp.x))) * step(abs(lp.y), 0.28);
          col = mix(col, vec3(1.0, 0.94, 0.72), highlight * 0.65);
        } else if (vKind < 1.5) {
          // Summer glowing heat embers / sparks
          float d = length(p);
          float flicker = 0.7 + 0.3 * sin(uTime * 9.0 + vSeed * 20.0);
          float core = 1.0 - smoothstep(0.10, 0.22, d);
          float halo = (1.0 - smoothstep(0.18, 0.48, d)) * 0.62;
          mask = clamp(core + halo, 0.0, 1.0) * flicker;
          col = mix(col, vec3(1.0, 0.97, 0.82), core);
        } else if (vKind < 2.5) {
          // Angled crisp cel rain streak
          float dx = abs(p.x) * 6.5;
          float dy = abs(p.y) * 1.08;
          mask = (1.0 - smoothstep(0.28, 0.42, dx)) * (1.0 - smoothstep(0.34, 0.46, dy));
          col = mix(col, vec3(0.92, 0.98, 1.0), 0.35);
        } else if (vKind < 3.5) {
          // 6-armed cel crystal snowflake
          float r = length(p);
          float ang = atan(p.y, p.x);
          float arms = abs(cos(ang * 3.0));
          float star = (1.0 - smoothstep(0.14, 0.42, r / (0.62 + arms * 0.42)));
          float core = 1.0 - smoothstep(0.11, 0.16, r);
          mask = max(star, core);
          col = vec3(0.96, 0.99, 1.0);
        } else {
          // Floating fantasy arcane rune diamond + glowing aura
          float diamond = abs(p.x) + abs(p.y);
          float outer = 1.0 - smoothstep(0.32, 0.40, diamond);
          float innerCut = smoothstep(0.13, 0.19, diamond);
          float centerDot = 1.0 - smoothstep(0.08, 0.13, length(p));
          float pulse = 0.72 + 0.28 * sin(uTime * 4.5 + vSeed * 15.0);
          mask = max(outer * innerCut, centerDot) * pulse;
          col = mix(col, vec3(1.0, 0.98, 0.95), centerDot * 0.8);
        }

        float finalAlpha = mask * vAlpha * 0.9;
        if (finalAlpha < 0.04) discard;
        gl_FragColor = vec4(col, finalAlpha);
      }
    `,
  });

  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;

  return {
    points,
    material,
    update(params) {
      points.visible = params.qualityRatio > 0.25;
      if (!points.visible) return;
      const bDef = BIOME_DEFS[params.biomeId] || BIOME_DEFS.autumn;
      uniforms.uTime.value = params.elapsed;
      uniforms.uFocusPos.value.set(params.focusPos.x, params.focusPos.y + 4.2, params.focusPos.z);
      uniforms.uWeatherKind.value = biomeToWeatherKind(params.biomeId);
      uniforms.uFallSpeed.value = params.fallSpeed;
      uniforms.uWindBiasX.value = params.windBiasX;
      uniforms.uTurbulence.value = 1.0 + params.eventIntensity * 0.9;
      uniforms.uSizeScale.value =
        (params.biomeId === 'rain' ? 1.05 : 1.0) * (1.0 + params.eventIntensity * 0.28);
      uniforms.uPixelRatio.value = params.pixelRatio;
      _wColPrimary.set(bDef.particleColor);
      _wColSecondary.set(
        params.biomeId === 'autumn'
          ? '#ef4444'
          : params.biomeId === 'summer'
            ? '#f97316'
            : bDef.accentHex,
      );
      uniforms.uColorPrimary.value.lerp(_wColPrimary, 0.12);
      uniforms.uColorSecondary.value.lerp(_wColSecondary, 0.12);
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}

export interface WindGustParticleSystem {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
  update: (params: {
    elapsed: number;
    focusPos: { x: number; y: number; z: number };
    biomeId: RouteThemeId;
    windBiasX: number;
    eventIntensity: number;
    qualityRatio: number;
    pixelRatio: number;
  }) => void;
  dispose: () => void;
}

function biomeToGustConfig(biomeId: RouteThemeId): {
  kind: number;
  baseIntensity: number;
  baseSpeed: number;
  colorA: string;
  colorB: string;
} {
  switch (biomeId) {
    case 'autumn':
      return {
        kind: 0, // curling cherry/maple petals & leaves
        baseIntensity: 1.05,
        baseSpeed: 6.2,
        colorA: '#fb923c',
        colorB: '#f472b6',
      };
    case 'summer':
      return {
        kind: 1, // warm canyon golden leaves & sun motes
        baseIntensity: 0.78,
        baseSpeed: 4.8,
        colorA: '#fde047',
        colorB: '#f97316',
      };
    case 'rain':
      return {
        kind: 2, // sweeping monsoon wind-streaked mist petals
        baseIntensity: 1.38,
        baseSpeed: 9.2,
        colorA: '#bae6fd',
        colorB: '#38bdf8',
      };
    case 'snow':
      return {
        kind: 3, // swirling blizzard snow flurries
        baseIntensity: 1.48,
        baseSpeed: 8.6,
        colorA: '#ffffff',
        colorB: '#bae6fd',
      };
    case 'floating_ruins':
      return {
        kind: 0, // high-altitude sakura & cloud petals
        baseIntensity: 1.42,
        baseSpeed: 8.8,
        colorA: '#f5d0fe',
        colorB: '#c084fc',
      };
    case 'rune_bridge':
      return {
        kind: 4, // swirling storm arcane leaves & rune wisps
        baseIntensity: 1.32,
        baseSpeed: 8.4,
        colorA: '#5eead4',
        colorB: '#38bdf8',
      };
    case 'magic_forest':
    default:
      return {
        kind: 0, // gentle glowing forest petals
        baseIntensity: 0.92,
        baseSpeed: 5.0,
        colorA: '#86efac',
        colorB: '#f9a8d4',
      };
  }
}

const _gColA = new THREE.Color();
const _gColB = new THREE.Color();

export function createWindGustParticleSystem(
  initialBiomeId: RouteThemeId,
  seed = 7731,
): WindGustParticleSystem {
  const maxParticles = 240;
  const positions = new Float32Array(maxParticles * 3);
  const seeds = new Float32Array(maxParticles);
  const speeds = new Float32Array(maxParticles);
  const phases = new Float32Array(maxParticles);

  let s = seed >>> 0;
  const nextRand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < maxParticles; i++) {
    positions[i * 3] = (nextRand() - 0.5) * 36;
    positions[i * 3 + 1] = nextRand() * 10;
    positions[i * 3 + 2] = (nextRand() - 0.5) * 36;
    seeds[i] = nextRand();
    speeds[i] = 0.65 + nextRand() * 0.75;
    phases[i] = nextRand() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const initCfg = biomeToGustConfig(initialBiomeId);
  const uniforms = {
    uTime: { value: 0 },
    uFocusPos: { value: new THREE.Vector3(0, 1.5, -6) },
    uGustKind: { value: initCfg.kind },
    uGustIntensity: { value: initCfg.baseIntensity },
    uGustSpeed: { value: initCfg.baseSpeed },
    uWindDir: { value: new THREE.Vector2(1.0, -0.35).normalize() },
    uPixelRatio: { value: 1.0 },
    uActiveRatio: { value: 1.0 },
    uColorA: { value: new THREE.Color(initCfg.colorA) },
    uColorB: { value: new THREE.Color(initCfg.colorB) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aSpeed;
      attribute float aPhase;

      uniform float uTime;
      uniform vec3 uFocusPos;
      uniform float uGustKind;
      uniform float uGustIntensity;
      uniform float uGustSpeed;
      uniform vec2 uWindDir;
      uniform float uPixelRatio;
      uniform float uActiveRatio;

      varying float vSeed;
      varying float vKind;
      varying float vRot;
      varying float vAlpha;

      void main() {
        vSeed = aSeed;
        vKind = uGustKind;

        // Quality density thinning without changing buffer size
        if (aSeed > uActiveRatio) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          return;
        }

        float boxW = 36.0;
        float boxH = 10.0;

        // Periodic sweeping gust surge curve
        float gustWave = 0.65 + 0.55 * sin(uTime * 0.72 + aPhase * 0.5);
        float travel = uTime * uGustSpeed * aSpeed * (0.75 + uGustIntensity * 0.45);
        vec2 perp = vec2(-uWindDir.y, uWindDir.x);

        // Curling vortex ripple perpendicular to wind vector
        float curl = sin(uTime * (2.2 + uGustIntensity * 0.8) + aPhase + position.x * 0.25) * (0.95 + uGustIntensity * 0.7);
        vec2 horiz = position.xz + uWindDir * travel + perp * curl * gustWave;

        vec3 localPos;
        localPos.x = mod(horiz.x + boxW * 0.5, boxW) - boxW * 0.5;
        localPos.z = mod(horiz.y + boxW * 0.5, boxW) - boxW * 0.5;

        float verticalBob = sin(uTime * 2.4 + aPhase * 2.0) * (0.55 + uGustIntensity * 0.35);
        float verticalDrift = uTime * (uGustKind > 2.5 && uGustKind < 3.5 ? -0.9 : 0.35) * aSpeed;
        localPos.y = mod(position.y + verticalDrift + verticalBob, boxH) - 1.2;

        vec3 worldPos = uFocusPos + localPos;
        vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * mvPos;

        float baseSize = (uGustKind < 0.5 ? 24.0 : (uGustKind > 1.5 && uGustKind < 2.5 ? 28.0 : 21.0));
        float distScale = 11.5 / max(2.2, -mvPos.z);
        gl_PointSize = clamp(baseSize * (0.72 + aSeed * 0.58) * (0.88 + uGustIntensity * 0.24) * distScale * uPixelRatio, 3.0, 42.0);

        vRot = uTime * (2.6 + aSeed * 3.2) * (0.8 + uGustIntensity * 0.35) + aPhase;

        float edgeFadeX = 1.0 - smoothstep(13.0, 18.0, abs(localPos.x));
        float edgeFadeZ = 1.0 - smoothstep(13.0, 18.0, abs(localPos.z));
        float yNorm = clamp((localPos.y + 1.2) / boxH, 0.0, 1.0);
        float fadeY = smoothstep(0.0, 0.16, yNorm) * (1.0 - smoothstep(0.82, 1.0, yNorm));
        vAlpha = edgeFadeX * edgeFadeZ * fadeY * clamp(0.42 + uGustIntensity * 0.38 * gustWave, 0.2, 0.96);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;

      varying float vSeed;
      varying float vKind;
      varying float vRot;
      varying float vAlpha;

      void main() {
        if (vAlpha < 0.02) discard;
        vec2 uv = gl_PointCoord - 0.5;
        float c = cos(vRot);
        float s = sin(vRot);
        vec2 p = mat2(c, -s, s, c) * uv;

        vec3 col = mix(uColorA, uColorB, step(0.45, fract(vSeed * 9.31)));
        float mask = 0.0;

        if (vKind < 0.5) {
          // Stylized anime sakura / wind petal (teardrop crescent with crisp rim)
          vec2 pp = vec2(p.x * 1.45, p.y - 0.04);
          float d = length(pp) + abs(pp.x) * 0.32;
          float notch = 1.0 - smoothstep(0.05, 0.14, length(vec2(p.x, p.y + 0.34)));
          mask = (1.0 - smoothstep(0.30, 0.36, d)) * (1.0 - notch * 0.65);
          col = mix(col, vec3(1.0, 0.97, 0.98), smoothstep(0.18, 0.32, d) * 0.4);
        } else if (vKind < 1.5) {
          // Warm stylized leaf & fluttering dust mote
          vec2 lp = vec2(p.x * 1.75, p.y * 1.05);
          float d = length(lp) + abs(lp.x) * 0.25;
          mask = 1.0 - smoothstep(0.28, 0.35, d);
        } else if (vKind < 2.5) {
          // Horizontal windswept mist ribbon / squall petal
          float d = abs(p.y) * 4.4 + abs(p.x) * 0.95;
          mask = 1.0 - smoothstep(0.32, 0.45, d);
          col = mix(col, vec3(0.95, 0.99, 1.0), 0.35);
        } else if (vKind < 3.5) {
          // Swirling anime blizzard snow crystal / soft flurry puff
          float r = length(p);
          float ang = atan(p.y, p.x);
          float arms = abs(cos(ang * 3.0));
          mask = max(1.0 - smoothstep(0.14, 0.38, r / (0.64 + arms * 0.36)), 1.0 - smoothstep(0.12, 0.20, r));
          col = mix(col, vec3(1.0), 0.7);
        } else {
          // Arcane glowing wind wisp (diamond + tail flare)
          float d = abs(p.x) * 1.6 + abs(p.y) * 1.1;
          float core = 1.0 - smoothstep(0.14, 0.28, d);
          float glow = (1.0 - smoothstep(0.22, 0.44, length(p))) * 0.55;
          mask = clamp(core + glow, 0.0, 1.0);
          col = mix(col, vec3(0.95, 1.0, 0.98), core * 0.7);
        }

        float alpha = mask * vAlpha;
        if (alpha < 0.04) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;

  return {
    points,
    material,
    update(params) {
      points.visible = params.qualityRatio > 0.2;
      if (!points.visible) return;

      const cfg = biomeToGustConfig(params.biomeId);
      const surge = 0.85 + 0.35 * Math.sin(params.elapsed * 0.45);
      uniforms.uTime.value = params.elapsed;
      uniforms.uFocusPos.value.set(params.focusPos.x, params.focusPos.y + 1.8, params.focusPos.z);
      uniforms.uGustKind.value = cfg.kind;
      uniforms.uGustIntensity.value = cfg.baseIntensity * surge * (1 + params.eventIntensity * 0.65);
      uniforms.uGustSpeed.value = cfg.baseSpeed * (1 + params.eventIntensity * 0.45);

      const dirX = Math.abs(params.windBiasX) > 0.1 ? params.windBiasX : 1.0 + Math.sin(params.elapsed * 0.22) * 0.35;
      const dirZ = -0.32 + Math.cos(params.elapsed * 0.18) * 0.28;
      const len = Math.max(0.01, Math.hypot(dirX, dirZ));
      uniforms.uWindDir.value.set(dirX / len, dirZ / len);

      uniforms.uPixelRatio.value = params.pixelRatio;
      uniforms.uActiveRatio.value = Math.min(1, 0.45 + params.qualityRatio * 0.55);

      _gColA.set(cfg.colorA);
      _gColB.set(cfg.colorB);
      uniforms.uColorA.value.lerp(_gColA, 0.12);
      uniforms.uColorB.value.lerp(_gColB, 0.12);
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}

export class BiomeTransitionManager {
  private lastSegmentIdx = 0;
  private transitionPulseTimer = 0;
  private activeTransitionText: string | null = null;
  private currentZenith = new THREE.Color('#4f6d8c');
  private currentHorizon = new THREE.Color('#f4c7a1');

  public reset(startRouteId: RouteThemeId) {
    const seq = getBiomeSequence(startRouteId);
    const first = seq[0];
    this.lastSegmentIdx = 0;
    this.transitionPulseTimer = 0;
    this.activeTransitionText = null;
    this.currentZenith.set(first.zenithHex);
    this.currentHorizon.set(first.horizonHex);
  }

  public update(params: {
    route: RouteConfig;
    progressPct: number;
    dt: number;
    elapsedSec?: number;
    camera?: THREE.Camera;
    scene: THREE.Scene;
    keyLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    weatherPoints: THREE.Points | null;
    skyDome?: SkyDomeHandle | null;
    activeEvent?: RandomWeatherEvent | null;
  }): WeatherRuntimeState {
    const {
      route,
      progressPct,
      dt,
      elapsedSec = 0,
      camera,
      scene,
      keyLight,
      hemiLight,
      weatherPoints,
      skyDome,
      activeEvent,
    } = params;
    const seq = getBiomeSequence(route.id);

    const segFloat = THREE.MathUtils.clamp((progressPct / 100) * 6, 0, 5.999);
    const idx = Math.min(5, Math.max(0, Math.floor(segFloat)));
    const nextIdx = Math.min(5, idx + 1);
    const segLocalFrac = segFloat - idx;
    // Smooth environmental pre-blend over the final 16% of each segment before the gate
    const preBlendAlpha = idx < 5 && segLocalFrac > 0.84 ? (segLocalFrac - 0.84) / 0.16 : 0;

    if (idx !== this.lastSegmentIdx) {
      this.lastSegmentIdx = idx;
      this.transitionPulseTimer = 4.2;
      const entered = seq[idx];
      this.activeTransitionText = `Level ${idx + 1}/6 · ${entered.weatherLabel} · ${entered.levelTitle}`;
    }

    if (this.transitionPulseTimer > 0) {
      this.transitionPulseTimer = Math.max(0, this.transitionPulseTimer - dt);
      if (this.transitionPulseTimer <= 0) {
        this.activeTransitionText = null;
      }
    }

    const def = seq[idx];
    const nextDef = seq[nextIdx];
    const levelNum = (idx + 1) as 1 | 2 | 3 | 4 | 5 | 6;
    const bandEnd = ((idx + 1) * 100) / 6;

    let alertText: string | null = this.activeTransitionText;
    if (!alertText && idx < 5 && progressPct >= bandEnd - 3.2) {
      alertText = `Garis Finish Level ${idx + 1} · Menuju ${nextDef.levelTitle}`;
    }

    const eventActive = Boolean(activeEvent && activeEvent.phase === 'active');
    const eventIntensity = eventActive ? 1.0 : activeEvent?.phase === 'telegraph' ? 0.35 : 0;

    // Cross-blend biome palette near level boundaries + subtle Time-of-Day atmosphere tint
    const tod = computeTimeOfDaySnapshot(elapsedSec, progressPct);

    _targetColor.set(def.skyHex).lerp(_currColor.set(nextDef.skyHex), preBlendAlpha * 0.45);
    _zenithTarget.set(def.zenithHex).lerp(_currColor.set(nextDef.zenithHex), preBlendAlpha * 0.45);
    _horizonTarget.set(def.horizonHex).lerp(_currColor.set(nextDef.horizonHex), preBlendAlpha * 0.45);
    _sunTarget.set(def.sunColorHex).lerp(_currColor.set(nextDef.sunColorHex), preBlendAlpha * 0.45);
    _groundTarget.set(def.ambientGroundHex).lerp(_currColor.set(nextDef.ambientGroundHex), preBlendAlpha * 0.45);

    _zenithTarget.lerp(tod.zenithTint, tod.skyTintMix * 0.52);
    _horizonTarget.lerp(tod.horizonTint, tod.skyTintMix * 0.58);
    _targetColor.lerp(tod.horizonTint, tod.skyTintMix * 0.45);
    _sunTarget.lerp(tod.rimColor, 0.28 + tod.nightFactor * 0.25);

    if (tod.nightFactor > 0.05) {
      _zenithTarget.lerp(_nightSkyZenith, tod.nightFactor * 0.55);
      _horizonTarget.lerp(_nightSkyHorizon, tod.nightFactor * 0.45);
      _targetColor.lerp(_nightSkyHorizon, tod.nightFactor * 0.42);
      _groundTarget.lerp(_nightSkyHorizon, tod.nightFactor * 0.35);
    }

    if (eventActive && activeEvent && activeEvent.fogScale < 0.55) {
      _targetColor.lerp(_stormTint, 0.34);
      _zenithTarget.lerp(_stormTint, 0.42);
      _horizonTarget.lerp(_stormTint, 0.28);
    }

    const blendRate = Math.min(1, dt * (this.transitionPulseTimer > 0 ? 2.8 : 1.7));
    this.currentZenith.lerp(_zenithTarget, blendRate);
    this.currentHorizon.lerp(_horizonTarget, blendRate);

    if (skyDome) {
      skyDome.updateColors(this.currentZenith, this.currentHorizon);
      skyDome.updateSunDir?.(tod.sunDir);
      skyDome.updateNightFactor?.(tod.nightFactor, tod.moonDir);
    }
    if (camera) {
      syncGlobalTimeOfDayRim(tod, camera, skyDome, eventIntensity);
    }

    if (scene.background instanceof THREE.Color) {
      scene.background.lerp(_targetColor, blendRate);
    } else {
      scene.background = _targetColor.clone();
    }

    // Periodic ambient fog breathing + dynamic wind drift between storms
    const ambientFogWave = 0.88 + 0.14 * Math.sin(elapsedSec * 0.24);
    const baseFogNear = THREE.MathUtils.lerp(def.fogNear, nextDef.fogNear, preBlendAlpha * 0.45) * ambientFogWave;
    const baseFogFar = THREE.MathUtils.lerp(def.fogFar, nextDef.fogFar, preBlendAlpha * 0.45) * ambientFogWave;
    const targetFogNear = eventActive && activeEvent ? Math.max(6.5, baseFogNear * activeEvent.fogScale) : baseFogNear;
    const targetFogFar = eventActive && activeEvent ? Math.max(22, baseFogFar * activeEvent.fogScale) : baseFogFar;

    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.lerp(_targetColor, blendRate);
      scene.fog.near = THREE.MathUtils.damp(scene.fog.near, targetFogNear, 2.2, dt);
      scene.fog.far = THREE.MathUtils.damp(scene.fog.far, targetFogFar, 2.2, dt);
    }

    const baseKeyInt =
      THREE.MathUtils.lerp(def.keyIntensity, nextDef.keyIntensity, preBlendAlpha * 0.45) *
      tod.lightIntensityMult;
    const targetKeyInt =
      eventActive && activeEvent && activeEvent.fogScale < 0.6 ? baseKeyInt * 0.74 : baseKeyInt;
    keyLight.color.lerp(_sunTarget, blendRate);
    keyLight.intensity = THREE.MathUtils.damp(keyLight.intensity, targetKeyInt, 2.0, dt);

    hemiLight.color.lerp(this.currentHorizon, blendRate);
    hemiLight.groundColor.lerp(_groundTarget, blendRate);
    const targetHemiInt = def.hemiIntensity * THREE.MathUtils.lerp(1.0, 0.74, tod.nightFactor);
    hemiLight.intensity = THREE.MathUtils.damp(hemiLight.intensity, targetHemiInt, 1.8, dt);

    if (weatherPoints && !(weatherPoints.material as THREE.ShaderMaterial).isShaderMaterial) {
      const pMat = weatherPoints.material as THREE.PointsMaterial;
      _currColor.set(def.particleColor);
      pMat.color.lerp(_currColor, Math.min(1, dt * 2.5));
      const pulseSizeBoost = this.transitionPulseTimer > 1.5 ? 1.18 : 1.0;
      const targetPSize = (eventActive ? def.particleSize * 1.32 : def.particleSize) * pulseSizeBoost;
      pMat.size = THREE.MathUtils.damp(pMat.size, targetPSize, 2.5, dt);
    }

    const ambientWindOsc = Math.sin(elapsedSec * 0.28);
    let windMult = def.windMult * (0.85 + 0.35 * Math.abs(ambientWindOsc));
    let windBiasX = ambientWindOsc * 0.75;
    let frictionMult = def.frictionMult;
    let fallSpeed = def.fallSpeed * (0.9 + 0.25 * Math.sin(elapsedSec * 0.35 + 1.0));

    if (eventActive && activeEvent) {
      windMult *= activeEvent.windMult;
      fallSpeed *= 1.48;
      if (activeEvent.windDir === 'left') windBiasX = -2.45;
      else if (activeEvent.windDir === 'right') windBiasX = 2.45;
      else if (activeEvent.windDir === 'swirl') windBiasX = Math.sin(elapsedSec * 1.6) * 2.1;
      if (activeEvent.id === 'monsoon_squall' || activeEvent.id === 'blizzard_whiteout') {
        frictionMult *= 0.8;
      }
    }

    return {
      status: {
        stage: def.weatherStage,
        label: eventActive && activeEvent ? activeEvent.title : def.weatherLabel,
        alertText,
      },
      biome: def,
      levelNum,
      windMult,
      windBiasX,
      frictionMult,
      fallSpeed,
      eventIntensity,
      nightFactor: tod.nightFactor,
      sunDir: tod.sunDir,
      todPhaseName: tod.phaseName,
    };
  }
}

const defaultTransitionManager = new BiomeTransitionManager();

export function applyDynamicWeather(params: {
  route: RouteConfig;
  progressPct: number;
  dt: number;
  elapsedSec?: number;
  camera?: THREE.Camera;
  scene: THREE.Scene;
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  weatherPoints: THREE.Points | null;
  skyDome?: SkyDomeHandle | null;
  activeEvent?: RandomWeatherEvent | null;
}): WeatherRuntimeState {
  return defaultTransitionManager.update(params);
}

/**
 * Generates seamless equirectangular procedural biome sky textures (Autumn Sunset,
 * Summer Canyon Radiance, Monsoon Storm, Winter Aurora, Celestial Citadel,
 * Fantasy Nebula variants) used by DynamicSkyboxManager.
 */
function createBiomeSkyTexture(biomeId: RouteThemeId): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const fillVerticalGrad = (stops: Array<[number, string]>) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    for (const [pos, col] of stops) g.addColorStop(pos, col);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };

  if (biomeId === 'autumn') {
    // 'Autumn Sunset' — crisp cerulean-indigo zenith blending into golden coral sunset horizon
    fillVerticalGrad([
      [0.0, '#1e3a8a'],
      [0.34, '#3b82f6'],
      [0.62, '#fb923c'],
      [0.82, '#fde047'],
      [1.0, '#fed7aa'],
    ]);
    // Painted sunset horizon glow ribbon + diagonal sunbeams
    for (let i = 0; i < 6; i++) {
      const gx = (i / 6) * w + 32;
      const beam = ctx.createLinearGradient(gx, h * 0.2, gx - 45, h * 0.88);
      beam.addColorStop(0, 'rgba(254, 240, 138, 0)');
      beam.addColorStop(0.7, 'rgba(253, 186, 116, 0.22)');
      beam.addColorStop(1, 'rgba(255, 237, 213, 0.35)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(gx - 10, h * 0.2);
      ctx.lineTo(gx + 18, h * 0.2);
      ctx.lineTo(gx + 68, h * 0.9);
      ctx.lineTo(gx - 35, h * 0.9);
      ctx.closePath();
      ctx.fill();
    }
  } else if (biomeId === 'summer') {
    // Radiant cobalt summer sky with crisp apricot warmth along the canyon horizon
    fillVerticalGrad([
      [0.0, '#0369a1'],
      [0.42, '#0ea5e9'],
      [0.72, '#7dd3fc'],
      [0.88, '#fef08a'],
      [1.0, '#fed7aa'],
    ]);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    for (let i = 0; i < 10; i++) {
      const y = h * (0.48 + (i % 4) * 0.08);
      ctx.beginPath();
      ctx.ellipse((i * 79) % w, y, 68, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (biomeId === 'rain') {
    // Monsoon Storm — moody teal-slate storm bands + lightning-tinted horizon seam
    fillVerticalGrad([
      [0.0, '#0f172a'],
      [0.36, '#1e3a5f'],
      [0.68, '#335c81'],
      [0.86, '#64748b'],
      [1.0, '#94a3b8'],
    ]);
    for (let i = 0; i < 9; i++) {
      const rx = (i * 64) % w;
      const ry = h * (0.28 + (i % 3) * 0.13);
      const puff = ctx.createRadialGradient(rx, ry, 6, rx, ry, 58);
      puff.addColorStop(0, 'rgba(148, 163, 184, 0.35)');
      puff.addColorStop(1, 'rgba(30, 41, 59, 0)');
      ctx.fillStyle = puff;
      ctx.fillRect(rx - 60, ry - 40, 120, 80);
    }
  } else if (biomeId === 'snow') {
    // 'Winter Aurora' — deep arctic sapphire sky with shimmering green/cyan/magenta Aurora Borealis
    fillVerticalGrad([
      [0.0, '#0b1938'],
      [0.38, '#17376e'],
      [0.72, '#38bdf8'],
      [0.92, '#bae6fd'],
      [1.0, '#e0f2fe'],
    ]);
    // Starfield dust
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    for (let i = 0; i < 65; i++) {
      const sx = (i * 137 + 19) % w;
      const sy = (i * 53 + 7) % Math.floor(h * 0.56);
      const r = i % 5 === 0 ? 1.8 : 1.0;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Sweeping Aurora Borealis ribbons (wrap cleanly at edges)
    for (let band = 0; band < 3; band++) {
      const baseY = h * (0.24 + band * 0.08);
      for (let x = 0; x < w; x += 6) {
        const wave = Math.sin((x / w) * Math.PI * 4 + band * 1.4) * 18;
        const curtainH = 38 + Math.cos((x / w) * Math.PI * 6 + band) * 14;
        const ag = ctx.createLinearGradient(x, baseY + wave - curtainH, x, baseY + wave + 14);
        ag.addColorStop(0, 'rgba(52, 211, 153, 0)');
        ag.addColorStop(0.45, band === 1 ? 'rgba(167, 139, 250, 0.42)' : 'rgba(52, 211, 153, 0.48)');
        ag.addColorStop(0.85, 'rgba(34, 211, 238, 0.34)');
        ag.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = ag;
        ctx.fillRect(x, baseY + wave - curtainH, 7, curtainH + 14);
      }
    }
  } else if (biomeId === 'floating_ruins') {
    // Celestial Sky Citadel — royal indigo zenith, rose-violet dusk & luminous golden horizon mist
    fillVerticalGrad([
      [0.0, '#1e1b4b'],
      [0.36, '#4338ca'],
      [0.68, '#8b5cf6'],
      [0.86, '#f472b6'],
      [1.0, '#fde68a'],
    ]);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    for (let i = 0; i < 55; i++) {
      const sx = (i * 97 + 11) % w;
      const sy = (i * 41 + 5) % Math.floor(h * 0.55);
      ctx.fillRect(sx, sy, i % 4 === 0 ? 2 : 1.2, i % 4 === 0 ? 2 : 1.2);
    }
  } else if (biomeId === 'rune_bridge') {
    // Emerald Fantasy Nebula — teal cosmos + glowing mint-cyan nebula swirls + arcane sparkles
    fillVerticalGrad([
      [0.0, '#042f2e'],
      [0.34, '#0f766e'],
      [0.66, '#14b8a6'],
      [0.86, '#67e8f9'],
      [1.0, '#cffafe'],
    ]);
    for (let i = 0; i < 8; i++) {
      const nx = (i / 8) * w + 28;
      const ny = h * (0.28 + Math.sin(i * 1.3) * 0.14);
      const neb = ctx.createRadialGradient(nx, ny, 4, nx, ny, 68);
      neb.addColorStop(0, i % 2 === 0 ? 'rgba(94, 234, 212, 0.42)' : 'rgba(167, 243, 208, 0.34)');
      neb.addColorStop(1, 'rgba(15, 118, 110, 0)');
      ctx.fillStyle = neb;
      ctx.fillRect(nx - 70, ny - 55, 140, 110);
    }
    ctx.fillStyle = 'rgba(236, 253, 245, 0.85)';
    for (let i = 0; i < 70; i++) {
      const sx = (i * 113 + 7) % w;
      const sy = (i * 61 + 13) % Math.floor(h * 0.65);
      ctx.beginPath();
      ctx.arc(sx, sy, i % 6 === 0 ? 2.1 : 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // 'Fantasy Nebula' ('magic_forest') — cosmic violet-indigo + rose-gold & cyan nebula waves
    fillVerticalGrad([
      [0.0, '#1e103c'],
      [0.32, '#4c1d95'],
      [0.62, '#9333ea'],
      [0.84, '#f472b6'],
      [1.0, '#fed7aa'],
    ]);
    for (let x = 0; x < w; x += 6) {
      const bandY = h * 0.36 + Math.sin((x / w) * Math.PI * 2) * 26;
      const neb = ctx.createRadialGradient(x, bandY, 2, x, bandY, 44);
      neb.addColorStop(0, 'rgba(244, 114, 182, 0.22)');
      neb.addColorStop(0.55, 'rgba(56, 189, 248, 0.14)');
      neb.addColorStop(1, 'rgba(76, 29, 149, 0)');
      ctx.fillStyle = neb;
      ctx.fillRect(x - 44, bandY - 44, 88, 88);
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    for (let i = 0; i < 85; i++) {
      const sx = (i * 149 + 23) % w;
      const sy = (i * 67 + 9) % Math.floor(h * 0.68);
      ctx.beginPath();
      ctx.arc(sx, sy, i % 7 === 0 ? 2.2 : 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

const SKY_BIOME_KEYS: RouteThemeId[] = [
  'autumn',
  'summer',
  'rain',
  'snow',
  'floating_ruins',
  'rune_bridge',
  'magic_forest',
];

function createProceduralSkyCubeTexture(): THREE.CubeTexture {
  const size = 128;
  const canvases: HTMLCanvasElement[] = [];

  for (let face = 0; face < 6; face++) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;

    if (face === 2) {
      // +Y Zenith sky
      const g = ctx.createRadialGradient(size * 0.42, size * 0.36, 4, size * 0.5, size * 0.5, size * 0.85);
      g.addColorStop(0, '#93c5fd');
      g.addColorStop(0.55, '#3b82f6');
      g.addColorStop(1, '#2563eb');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    } else if (face === 3) {
      // -Y Ocean / chasm reflection underside
      const g = ctx.createLinearGradient(0, 0, size, size);
      g.addColorStop(0, '#0284c7');
      g.addColorStop(0.5, '#0ea5e9');
      g.addColorStop(1, '#38bdf8');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    } else {
      // Horizon sides (+X, -X, +Z, -Z) with stylized clouds
      const g = ctx.createLinearGradient(0, 0, 0, size);
      g.addColorStop(0, '#2563eb');
      g.addColorStop(0.52, '#60a5fa');
      g.addColorStop(0.76, '#bae6fd');
      g.addColorStop(1, '#38bdf8');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }

    // Soft cel-shaded cloud puffs across side & zenith faces
    if (face !== 3) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      for (let i = 0; i < 6; i++) {
        const cx = ((face * 37 + i * 29) % 104) + 12;
        const cy = face === 2 ? ((face * 19 + i * 23) % 92) + 18 : size * 0.58 + Math.sin(i * 1.4 + face) * 14;
        const rx = 18 + (i % 3) * 8;
        const ry = 8 + (i % 2) * 5;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (face === 4) {
        // Warm sun bloom hint on +Z
        const sunG = ctx.createRadialGradient(size * 0.52, size * 0.34, 2, size * 0.52, size * 0.34, 34);
        sunG.addColorStop(0, 'rgba(255, 252, 232, 0.92)');
        sunG.addColorStop(0.45, 'rgba(253, 224, 71, 0.35)');
        sunG.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = sunG;
        ctx.fillRect(0, 0, size, size);
      }
    }

    canvases.push(c);
  }

  const cubeTex = new THREE.CubeTexture(canvases);
  cubeTex.colorSpace = THREE.SRGBColorSpace;
  cubeTex.needsUpdate = true;
  return cubeTex;
}

export class DynamicSkyboxManager {
  public readonly material: THREE.ShaderMaterial;
  public readonly handle: SkyDomeHandle;
  private readonly textures = new Map<RouteThemeId, THREE.CanvasTexture>();
  private readonly cubeTexture: THREE.CubeTexture;
  private readonly uniforms: {
    tSkyA: { value: THREE.Texture };
    tSkyB: { value: THREE.Texture };
    uBiomeBlend: { value: number };
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uMoonDir: { value: THREE.Vector3 };
    uNightFactor: { value: number };
    uCloudTint: { value: THREE.Color };
    uCloudShadow: { value: THREE.Color };
    uIsStorm: { value: number };
  };

  constructor() {
    for (const key of SKY_BIOME_KEYS) {
      this.textures.set(key, createBiomeSkyTexture(key));
    }
    this.cubeTexture = createProceduralSkyCubeTexture();

    const fallbackTex = this.textures.get('autumn')!;
    this.uniforms = {
      tSkyA: { value: fallbackTex },
      tSkyB: { value: fallbackTex },
      uBiomeBlend: { value: 0 },
      uZenith: { value: new THREE.Color('#3b82f6') },
      uHorizon: { value: new THREE.Color('#fde0c2') },
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.42, 0.52, -0.74).normalize() },
      uMoonDir: { value: new THREE.Vector3(-0.38, 0.58, -0.72).normalize() },
      uNightFactor: { value: 0 },
      uCloudTint: { value: new THREE.Color('#fffdf7') },
      uCloudShadow: { value: new THREE.Color('#93c5fd') },
      uIsStorm: { value: 0 },
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vLocalDir;
        void main() {
          vLocalDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tSkyA;
        uniform sampler2D tSkyB;
        uniform float uBiomeBlend;
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uMoonDir;
        uniform float uNightFactor;
        uniform vec3 uCloudTint;
        uniform vec3 uCloudShadow;
        uniform float uIsStorm;

        varying vec3 vLocalDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float cloudBand(float az, float el, float speed, float freq, float phase) {
          float x = az * freq + uTime * speed + phase;
          float waveA = sin(x) * 0.5 + 0.5;
          float waveB = cos(x * 1.9 + 1.1 + el * 4.5) * 0.5 + 0.5;
          float waveC = sin(x * 3.3 - el * 6.0 + phase * 1.7) * 0.5 + 0.5;
          return waveA * 0.48 + waveB * 0.34 + waveC * 0.18;
        }

        void main() {
          vec3 dir = normalize(vLocalDir);
          float az = atan(dir.z, dir.x);
          float u = az / 6.2831853 + 0.5;
          float v = clamp(dir.y * 0.88 + 0.12, 0.01, 0.99);

          vec3 texA = texture2D(tSkyA, vec2(u, v)).rgb;
          vec3 texB = texture2D(tSkyB, vec2(u, v)).rgb;
          vec3 skyTexCol = mix(texA, texB, clamp(uBiomeBlend, 0.0, 1.0));

          float h = clamp(dir.y * 0.86 + 0.14, 0.0, 1.0);
          vec3 todGrad = mix(uHorizon, uZenith, pow(h, 0.65));
          vec3 col = mix(skyTexCol, todGrad, 0.34 + uNightFactor * 0.48);

          // Twinkling night sky starfield
          float starVis = clamp(uNightFactor * (1.0 - uIsStorm * 0.72), 0.0, 1.0) * smoothstep(0.06, 0.34, dir.y);
          if (starVis > 0.02) {
            vec2 starUv = vec2(u * 96.0, clamp(dir.y, 0.0, 1.0) * 42.0);
            vec2 gv = fract(starUv) - 0.5;
            vec2 id = floor(starUv);
            float rnd = hash21(id);
            if (rnd > 0.86) {
              float twinkle = 0.55 + 0.45 * sin(uTime * (2.2 + rnd * 4.0) + rnd * 62.0);
              float dStar = length(gv - vec2(fract(rnd * 17.3) - 0.5, fract(rnd * 31.7) - 0.5) * 0.45);
              float starMask = 1.0 - smoothstep(0.04, 0.19, dStar);
              vec3 starCol = mix(vec3(0.76, 0.88, 1.0), vec3(1.0, 0.96, 0.82), fract(rnd * 13.0));
              col += starCol * starMask * twinkle * starVis * 0.95;
            }
          }

          // Stylized anime sun disc & soft halo (fades gracefully at night)
          float daySunVis = clamp(1.0 - uNightFactor * 1.15, 0.0, 1.0);
          float sunAlign = max(dot(dir, normalize(uSunDir)), 0.0);
          float sunHalo = smoothstep(0.84, 0.992, sunAlign);
          float sunDisc = step(0.9935, sunAlign);
          col += vec3(1.0, 0.92, 0.72) * sunHalo * (0.30 * (1.0 - uIsStorm * 0.55)) * daySunVis;
          col = mix(col, vec3(1.0, 0.98, 0.90), sunDisc * (1.0 - uIsStorm * 0.6) * daySunVis);

          // Anime luminous Moon & silver halo during twilight/night
          float moonVis = smoothstep(0.18, 0.75, uNightFactor) * (1.0 - uIsStorm * 0.65);
          if (moonVis > 0.01) {
            float moonAlign = max(dot(dir, normalize(uMoonDir)), 0.0);
            float moonHalo = smoothstep(0.90, 0.994, moonAlign);
            float moonDisc = smoothstep(0.9955, 0.9965, moonAlign);
            col += vec3(0.62, 0.78, 1.0) * moonHalo * 0.24 * moonVis;
            col = mix(col, vec3(0.96, 0.98, 1.0), moonDisc * moonVis);
          }

          vec3 activeCloudTint = mix(uCloudTint, vec3(0.54, 0.66, 0.88), uNightFactor * 0.55);
          vec3 activeCloudShadow = mix(uCloudShadow, vec3(0.18, 0.24, 0.42), uNightFactor * 0.62);

          // 3 parallax layers of cel-shaded anime clouds drifting at distinct speeds
          // Layer 1: High distant slow clouds
          float c1Raw = cloudBand(az, dir.y, 0.022, 4.0, 0.3);
          float m1 = smoothstep(0.24, 0.36, dir.y) * (1.0 - smoothstep(0.48, 0.72, dir.y));
          float c1Fill = smoothstep(0.54, 0.57, c1Raw) * m1;
          float c1Rim = smoothstep(0.62, 0.66, c1Raw) * m1;
          vec3 c1Col = mix(activeCloudShadow, activeCloudTint, 0.78);
          col = mix(col, c1Col, c1Fill * 0.42);
          col = mix(col, activeCloudTint, c1Rim * 0.34);

          // Layer 2: Mid-altitude anime cumulus with crisp lit top & shaded belly
          float c2Raw = cloudBand(az, dir.y, 0.056, 6.0, 2.1);
          float m2 = smoothstep(0.11, 0.21, dir.y) * (1.0 - smoothstep(0.32, 0.50, dir.y));
          float c2Body = smoothstep(0.51, 0.54, c2Raw) * m2;
          float c2Lit = smoothstep(0.57, 0.60, c2Raw + (dir.y - 0.16) * 0.35) * m2;
          vec3 c2Col = mix(activeCloudShadow, activeCloudTint, smoothstep(0.2, 0.8, c2Lit));
          col = mix(col, c2Col, c2Body * 0.72);

          // Layer 3: Fast low foreground horizon cloud puffs
          float c3Raw = cloudBand(az, dir.y, 0.105, 8.0, 4.4);
          float m3 = smoothstep(0.03, 0.10, dir.y) * (1.0 - smoothstep(0.18, 0.30, dir.y));
          float c3Body = smoothstep(0.55, 0.58, c3Raw) * m3;
          float c3Lit = smoothstep(0.63, 0.66, c3Raw) * m3;
          vec3 c3Col = mix(activeCloudShadow * 0.96, activeCloudTint, 0.45 + 0.55 * c3Lit);
          col = mix(col, c3Col, c3Body * 0.78);

          // Lower-hemisphere abyss sea & cloud mist so deep downward chasm views stay rich
          if (dir.y < 0.0) {
            float belowT = clamp(-dir.y * 2.1, 0.0, 1.0);
            vec3 dayAbyssSea = mix(uHorizon * vec3(0.84, 0.94, 1.0), vec3(0.05, 0.46, 0.80), belowT);
            vec3 nightAbyssSea = mix(uHorizon * 0.48, vec3(0.05, 0.12, 0.28), belowT);
            vec3 abyssBase = mix(dayAbyssSea, nightAbyssSea, uNightFactor * 0.78);
            float abyssCloud = cloudBand(az, -dir.y, 0.045, 5.5, 1.7);
            float abyssCloudMask = smoothstep(0.52, 0.59, abyssCloud) * (1.0 - smoothstep(0.45, 0.92, belowT));
            vec3 abyssCol = mix(abyssBase, mix(activeCloudShadow, activeCloudTint, 0.65), abyssCloudMask * 0.58);
            col = mix(col, abyssCol, smoothstep(0.0, 0.16, -dir.y));
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const uRef = this.uniforms;
    this.handle = {
      updateColors(zenith: THREE.Color, horizon: THREE.Color) {
        uRef.uZenith.value.copy(zenith);
        uRef.uHorizon.value.copy(horizon);
        uRef.uCloudTint.value.copy(horizon).lerp(_cloudWhite, 0.62);
        uRef.uCloudShadow.value.copy(zenith).lerp(_cloudLavender, 0.52);
      },
      updateSunDir(sunDir: THREE.Vector3) {
        uRef.uSunDir.value.copy(sunDir);
      },
      updateNightFactor(nightFactor: number, moonDir: THREE.Vector3) {
        uRef.uNightFactor.value = nightFactor;
        uRef.uMoonDir.value.copy(moonDir);
      },
    };
  }

  public reset(routeId: RouteThemeId): void {
    const seq = getBiomeSequence(routeId);
    const first = seq[0]?.id ?? routeId;
    const tex = this.textures.get(first) ?? this.textures.get('autumn')!;
    this.uniforms.tSkyA.value = tex;
    this.uniforms.tSkyB.value = tex;
    this.uniforms.uBiomeBlend.value = 0;
    this.uniforms.uIsStorm.value = first === 'rain' ? 0.85 : 0;
  }

  public setLobbySky(): void {
    const tex = this.textures.get('summer') ?? this.textures.get('autumn')!;
    this.uniforms.tSkyA.value = tex;
    this.uniforms.tSkyB.value = tex;
    this.uniforms.uBiomeBlend.value = 0;
    this.uniforms.uIsStorm.value = 0;
  }

  public update(params: {
    routeId: RouteThemeId;
    progressPct: number;
    elapsed: number;
    eventIntensity?: number;
  }): void {
    this.uniforms.uTime.value = params.elapsed;
    const seq = getBiomeSequence(params.routeId);
    const segFloat = THREE.MathUtils.clamp((params.progressPct / 100) * 6, 0, 5.999);
    const idx = Math.min(5, Math.max(0, Math.floor(segFloat)));
    const nextIdx = Math.min(5, idx + 1);
    const segFrac = segFloat - idx;

    // Cross-fade smoothly across the final 24% before every biome boundary gate
    const blend = idx < 5 && segFrac > 0.76 ? (segFrac - 0.76) / 0.24 : 0;
    const idA = seq[idx]?.id ?? params.routeId;
    const idB = seq[nextIdx]?.id ?? idA;

    this.uniforms.tSkyA.value = this.textures.get(idA) ?? this.textures.get('autumn')!;
    this.uniforms.tSkyB.value = this.textures.get(idB) ?? this.textures.get('autumn')!;
    this.uniforms.uBiomeBlend.value = THREE.MathUtils.smoothstep(blend, 0, 1);

    const stormBase = idA === 'rain' ? 0.75 : idB === 'rain' ? 0.75 * blend : 0;
    this.uniforms.uIsStorm.value = Math.min(1, stormBase + (params.eventIntensity ?? 0) * 0.45);
  }

  public getCubeTexture(): THREE.CubeTexture {
    return this.cubeTexture;
  }

  public dispose(): void {
    for (const tex of this.textures.values()) {
      tex.dispose();
    }
    this.textures.clear();
    this.cubeTexture.dispose();
    this.material.dispose();
  }
}

const _cloudWhite = new THREE.Color('#fffef9');
const _cloudLavender = new THREE.Color('#93c5fd');

