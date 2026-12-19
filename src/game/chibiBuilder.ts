import * as THREE from 'three';
import type {
  AvatarConfig,
  ExpressionState,
  PlayerEmojiId,
  ProximityEmoteId,
  RouteThemeId,
  VictoryEmoteId,
} from '../types/game';
import type { PlatformKind } from './routeGenerator';
import { resolveSurfaceParticleStyle } from './cargoBuilder';
import {
  addAnimeOutline,
  applyAnimeRimShader,
  getAnimeOutlineMaterial,
  getToonGradientTexture,
} from './toonMaterials';

export type AssistAnimState =
  | 'none'
  | 'panic-struggle'
  | 'panic-reach'
  | 'bracing-heave'
  | 'bracing-resistance';
export type IdleBehaviorState = 'none' | 'wipe_sweat' | 'adjust_clothes' | 'look_around';

export interface ChibiPoseFlags {
  hanging?: boolean;
  pulling?: boolean;
  resisting?: boolean;
  reachingOut?: boolean;
  syncPhase?: number;
  pivotTension?: number;
  cargoWeight?: number;
  isFragile?: boolean;
  surfaceKind?: PlatformKind | null;
  biomeId?: RouteThemeId;
}

export interface ChibiRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  faceMat: THREE.MeshToonMaterial;
  faceTexture: THREE.CanvasTexture;
  faceCanvas: HTMLCanvasElement;
  pingSprite: THREE.Sprite;
  pingTimer: number;
  highFiveTimer: number;
  proximityEmote: ProximityEmoteId | null;
  proximityEmoteTimer: number;
  playerEmoji: PlayerEmojiId | null;
  playerEmojiTimer: number;
  victoryEmote: VictoryEmoteId | null;
  victoryEmoteTimer: number;
  currentExpression: ExpressionState;
  assistAnimState: AssistAnimState;
  setAssistAnimState: (state: AssistAnimState) => void;
  setExpression: (expr: ExpressionState) => void;
  showPing: (text: string, color: string) => void;
  triggerHighFive: (armSide?: -1 | 1) => void;
  triggerProximityEmote: (emoteId: ProximityEmoteId, partnerSide?: -1 | 1) => void;
  triggerPlayerEmoji: (emojiId: PlayerEmojiId) => void;
  triggerVictoryEmote: (emoteId: VictoryEmoteId) => void;
  animate: (
    dt: number,
    speed: number,
    grounded: boolean,
    isBracing: boolean,
    elapsed: number,
    poseFlags?: ChibiPoseFlags,
  ) => void;
  dispose: () => void;
}

// Cached procedural AnimationClips shared across all ChibiRig instances
let cachedPanicClip: THREE.AnimationClip | null = null;
let cachedPanicReachClip: THREE.AnimationClip | null = null;
let cachedBracingClip: THREE.AnimationClip | null = null;
let cachedBracingResistanceClip: THREE.AnimationClip | null = null;

function getAssistAnimationClips(): {
  panicClip: THREE.AnimationClip;
  panicReachClip: THREE.AnimationClip;
  bracingClip: THREE.AnimationClip;
  bracingResistanceClip: THREE.AnimationClip;
} {
  if (
    cachedPanicClip &&
    cachedPanicReachClip &&
    cachedBracingClip &&
    cachedBracingResistanceClip
  ) {
    return {
      panicClip: cachedPanicClip,
      panicReachClip: cachedPanicReachClip,
      bracingClip: cachedBracingClip,
      bracingResistanceClip: cachedBracingResistanceClip,
    };
  }

  // 1. 'panic-struggle' (0.68s rapid seamless loop): dangling ledge panic kicks, frantic alternating arm scramble & worried look up
  const panicTimes = [0, 0.17, 0.34, 0.51, 0.68];
  cachedPanicClip = new THREE.AnimationClip('panic-struggle', 0.68, [
    new THREE.NumberKeyframeTrack('bodyGroup.position[y]', panicTimes, [0.0, 0.055, 0.0, -0.055, 0.0]),
    new THREE.NumberKeyframeTrack('bodyGroup.rotation[x]', panicTimes, [0.12, 0.20, 0.12, 0.20, 0.12]),
    new THREE.NumberKeyframeTrack('bodyGroup.rotation[y]', panicTimes, [0.0, 0.18, 0.0, -0.18, 0.0]),
    new THREE.NumberKeyframeTrack('bodyGroup.rotation[z]', panicTimes, [0.0, 0.14, 0.0, -0.14, 0.0]),
    new THREE.NumberKeyframeTrack('leftArm.rotation[x]', panicTimes, [-2.96, -3.22, -2.92, -2.72, -2.96]),
    new THREE.NumberKeyframeTrack('rightArm.rotation[x]', panicTimes, [-2.96, -2.72, -2.92, -3.22, -2.96]),
    new THREE.NumberKeyframeTrack('leftArm.rotation[z]', panicTimes, [0.22, 0.38, 0.22, 0.12, 0.22]),
    new THREE.NumberKeyframeTrack('rightArm.rotation[z]', panicTimes, [-0.22, -0.12, -0.22, -0.38, -0.22]),
    new THREE.NumberKeyframeTrack('leftLeg.rotation[x]', panicTimes, [-0.86, 0.82, -0.88, 0.84, -0.86]),
    new THREE.NumberKeyframeTrack('rightLeg.rotation[x]', panicTimes, [0.84, -0.86, 0.86, -0.88, 0.84]),
    new THREE.NumberKeyframeTrack('leftLeg.rotation[z]', panicTimes, [0.16, 0.32, 0.14, 0.32, 0.16]),
    new THREE.NumberKeyframeTrack('rightLeg.rotation[z]', panicTimes, [-0.16, -0.32, -0.14, -0.32, -0.16]),
    new THREE.NumberKeyframeTrack('headGroup.rotation[x]', panicTimes, [-0.32, -0.22, -0.36, -0.24, -0.32]),
    new THREE.NumberKeyframeTrack('headGroup.rotation[z]', panicTimes, [0.0, 0.18, 0.0, -0.18, 0.0]),
  ]);

  // 1b. 'panic-reach' (0.56s synchronized seamless loop): frantic forward lean with both arms stretched out ('tangan terulur')
  const reachTimes = [0, 0.14, 0.28, 0.42, 0.56];
  cachedPanicReachClip = new THREE.AnimationClip('panic-reach', 0.56, [
    new THREE.NumberKeyframeTrack('bodyGroup.position[y]', reachTimes, [-0.05, -0.01, -0.07, -0.01, -0.05]),
    new THREE.NumberKeyframeTrack('bodyGroup.rotation[x]', reachTimes, [0.44, 0.54, 0.40, 0.54, 0.44]),
    new THREE.NumberKeyframeTrack('bodyGroup.rotation[y]', reachTimes, [0.0, 0.12, 0.0, -0.12, 0.0]),
    new THREE.NumberKeyframeTrack('bodyGroup.rotation[z]', reachTimes, [0.0, -0.08, 0.0, 0.08, 0.0]),
    new THREE.NumberKeyframeTrack('leftArm.rotation[x]', reachTimes, [-1.96, -2.26, -1.78, -2.14, -1.96]),
    new THREE.NumberKeyframeTrack('rightArm.rotation[x]', reachTimes, [-1.96, -1.78, -2.26, -2.14, -1.96]),
    new THREE.NumberKeyframeTrack('leftArm.rotation[z]', reachTimes, [-0.12, -0.24, -0.08, -0.22, -0.12]),
    new THREE.NumberKeyframeTrack('rightArm.rotation[z]', reachTimes, [0.12, 0.22, 0.08, 0.24, 0.12]),
    new THREE.NumberKeyframeTrack('leftLeg.rotation[x]', reachTimes, [-0.42, 0.36, -0.46, 0.34, -0.42]),
    new THREE.NumberKeyframeTrack('rightLeg.rotation[x]', reachTimes, [0.36, -0.44, 0.38, -0.46, 0.36]),
    new THREE.NumberKeyframeTrack('leftLeg.rotation[z]', reachTimes, [0.09, 0.16, 0.08, 0.16, 0.09]),
    new THREE.NumberKeyframeTrack('rightLeg.rotation[z]', reachTimes, [-0.09, -0.16, -0.08, -0.16, -0.09]),
    new THREE.NumberKeyframeTrack('headGroup.rotation[x]', reachTimes, [0.22, 0.32, 0.18, 0.30, 0.22]),
    new THREE.NumberKeyframeTrack('headGroup.rotation[z]', reachTimes, [0.0, 0.14, 0.0, -0.14, 0.0]),
  ]);

  // 2. 'bracing-heave' (0.86s seamless loop): crouched deep backward lean, staggered planted legs & rhythmic heavy heave pulls
  const heaveTimes = [0, 0.215, 0.43, 0.645, 0.86];
  cachedBracingClip = new THREE.AnimationClip('bracing-heave', 0.86, [
    new THREE.NumberKeyframeTrack('bodyGroup.position[y]', heaveTimes, [-0.15, -0.09, -0.17, -0.10, -0.15]),
    new THREE.NumberKeyframeTrack('bodyGroup.rotation[x]', heaveTimes, [-0.46, -0.68, -0.36, -0.64, -0.46]),
    new THREE.NumberKeyframeTrack('bodyGroup.rotation[y]', heaveTimes, [0.0, 0.13, 0.0, -0.13, 0.0]),
    new THREE.NumberKeyframeTrack('bodyGroup.rotation[z]', heaveTimes, [0.0, 0.10, 0.0, -0.10, 0.0]),
    new THREE.NumberKeyframeTrack('leftArm.rotation[x]', heaveTimes, [-1.52, -2.34, -1.32, -2.26, -1.52]),
    new THREE.NumberKeyframeTrack('rightArm.rotation[x]', heaveTimes, [-1.52, -2.34, -1.32, -2.26, -1.52]),
    new THREE.NumberKeyframeTrack('leftArm.rotation[z]', heaveTimes, [0.28, 0.42, 0.24, 0.40, 0.28]),
    new THREE.NumberKeyframeTrack('rightArm.rotation[z]', heaveTimes, [-0.28, -0.42, -0.24, -0.40, -0.28]),
    new THREE.NumberKeyframeTrack('leftLeg.rotation[x]', heaveTimes, [-0.74, -0.92, -0.58, -0.88, -0.74]),
    new THREE.NumberKeyframeTrack('rightLeg.rotation[x]', heaveTimes, [0.62, 0.44, 0.74, 0.48, 0.62]),
    new THREE.NumberKeyframeTrack('leftLeg.rotation[z]', heaveTimes, [-0.14, -0.19, -0.12, -0.18, -0.14]),
    new THREE.NumberKeyframeTrack('rightLeg.rotation[z]', heaveTimes, [0.14, 0.19, 0.12, 0.18, 0.14]),
    new THREE.NumberKeyframeTrack('headGroup.rotation[x]', heaveTimes, [0.28, 0.42, 0.20, 0.38, 0.28]),
    new THREE.NumberKeyframeTrack('headGroup.rotation[z]', heaveTimes, [0.0, -0.11, 0.0, 0.11, 0.0]),
  ]);

  // 3. 'bracing-resistance' (0.64s high-tension skid & heel-dig loop): deep backward lean resisting dynamic-pivot chasm drag
  const resTimes = [0, 0.16, 0.32, 0.48, 0.64];
  cachedBracingResistanceClip = new THREE.AnimationClip('bracing-resistance', 0.64, [
    new THREE.NumberKeyframeTrack('bodyGroup.position[y]', resTimes, [-0.19, -0.15, -0.21, -0.14, -0.19]),
    new THREE.NumberKeyframeTrack('bodyGroup.rotation[x]', resTimes, [-0.60, -0.76, -0.56, -0.74, -0.60]),
    new THREE.NumberKeyframeTrack('bodyGroup.rotation[y]', resTimes, [-0.08, 0.11, -0.06, 0.12, -0.08]),
    new THREE.NumberKeyframeTrack('bodyGroup.rotation[z]', resTimes, [-0.07, 0.08, -0.07, 0.08, -0.07]),
    new THREE.NumberKeyframeTrack('leftArm.rotation[x]', resTimes, [-1.42, -1.62, -1.36, -1.58, -1.42]),
    new THREE.NumberKeyframeTrack('rightArm.rotation[x]', resTimes, [-1.42, -1.58, -1.36, -1.62, -1.42]),
    new THREE.NumberKeyframeTrack('leftArm.rotation[z]', resTimes, [0.34, 0.46, 0.32, 0.46, 0.34]),
    new THREE.NumberKeyframeTrack('rightArm.rotation[z]', resTimes, [-0.34, -0.46, -0.32, -0.46, -0.34]),
    new THREE.NumberKeyframeTrack('leftLeg.rotation[x]', resTimes, [-0.94, -0.76, -0.98, -0.72, -0.94]),
    new THREE.NumberKeyframeTrack('rightLeg.rotation[x]', resTimes, [0.54, 0.72, 0.48, 0.74, 0.54]),
    new THREE.NumberKeyframeTrack('leftLeg.rotation[z]', resTimes, [-0.24, -0.3, -0.22, -0.28, -0.24]),
    new THREE.NumberKeyframeTrack('rightLeg.rotation[z]', resTimes, [0.24, 0.3, 0.22, 0.28, 0.24]),
    new THREE.NumberKeyframeTrack('headGroup.rotation[x]', resTimes, [0.34, 0.44, 0.30, 0.42, 0.34]),
    new THREE.NumberKeyframeTrack('headGroup.rotation[z]', resTimes, [0.06, -0.09, 0.06, -0.09, 0.06]),
  ]);

  return {
    panicClip: cachedPanicClip,
    panicReachClip: cachedPanicReachClip,
    bracingClip: cachedBracingClip,
    bracingResistanceClip: cachedBracingResistanceClip,
  };
}

// Shared lightweight contact shadow & PBR bump textures cached across characters
let cachedShadowTex: THREE.CanvasTexture | null = null;
function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.45)');
  grad.addColorStop(0.65, 'rgba(15, 23, 42, 0.16)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  cachedShadowTex = new THREE.CanvasTexture(c);
  cachedShadowTex.colorSpace = THREE.SRGBColorSpace;
  return cachedShadowTex;
}

let cachedFabricBump: THREE.CanvasTexture | null = null;
function getFabricBumpTexture(): THREE.CanvasTexture {
  if (cachedFabricBump) return cachedFabricBump;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 4) {
      const checker = ((x + y) / 4) % 2 === 0;
      ctx.fillStyle = checker ? '#9e9e9e' : '#666666';
      ctx.fillRect(x, y, 3, 3);
    }
  }
  cachedFabricBump = new THREE.CanvasTexture(c);
  cachedFabricBump.wrapS = THREE.RepeatWrapping;
  cachedFabricBump.wrapT = THREE.RepeatWrapping;
  cachedFabricBump.repeat.set(3, 3);
  return cachedFabricBump;
}

let cachedLeatherBump: THREE.CanvasTexture | null = null;
function getLeatherBumpTexture(): THREE.CanvasTexture {
  if (cachedLeatherBump) return cachedLeatherBump;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7e7e7e';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 420; i++) {
    const x = (i * 53) % 128;
    const y = (i * 97) % 128;
    ctx.fillStyle = i % 2 === 0 ? '#969696' : '#646464';
    ctx.fillRect(x, y, 2, 2);
  }
  cachedLeatherBump = new THREE.CanvasTexture(c);
  cachedLeatherBump.wrapS = THREE.RepeatWrapping;
  cachedLeatherBump.wrapT = THREE.RepeatWrapping;
  cachedLeatherBump.repeat.set(2, 2);
  return cachedLeatherBump;
}

const STICKER_ROW_MAP: Record<PlayerEmojiId, number> = {
  wave: 0,
  thumbs: 1,
  fire: 2,
  laugh: 3,
  panic: 4,
  dance: 5,
};

let cachedStickerSheetTex: THREE.CanvasTexture | null = null;
function getAnimeStickerSheetTexture(): THREE.CanvasTexture {
  if (cachedStickerSheetTex) return cachedStickerSheetTex;

  const cols = 4;
  const rows = 6;
  const cell = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const drawStarburst = (
    cx: number,
    cy: number,
    outerR: number,
    innerR: number,
    spikes: number,
    fill: string,
    stroke: string,
    rot = 0,
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i / (spikes * 2)) * Math.PI * 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke;
    ctx.stroke();
    ctx.restore();
  };

  const drawStickerLabel = (cx: number, y: number, text: string, accent: string) => {
    ctx.save();
    ctx.font = '900 18px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#090d1e';
    ctx.strokeText(text, cx, y);
    ctx.fillStyle = accent;
    ctx.fillText(text, cx, y);
    ctx.restore();
  };

  const drawSparkle = (x: number, y: number, r: number, col: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = col;
    ctx.strokeStyle = '#090d1e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.quadraticCurveTo(0, 0, 0, r);
    ctx.quadraticCurveTo(0, 0, -r, 0);
    ctx.quadraticCurveTo(0, 0, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const ox = col * cell;
      const oy = row * cell;
      const cx = ox + cell * 0.5;
      const cy = oy + cell * 0.48;
      const phase = (col / cols) * Math.PI * 2;
      const pulse = 1 + Math.sin(phase) * 0.08;
      const tilt = Math.sin(phase) * 0.16;

      ctx.save();
      if (row === 0) {
        // Row 0: WAVE (Sky starburst + anime gloved waving hand + HALO!)
        drawStarburst(cx, cy, 48 * pulse, 36, 10, '#e0f2fe', '#0284c7', phase * 0.15);
        ctx.save();
        ctx.translate(cx, cy - 4);
        ctx.rotate(tilt * 1.4 - 0.15);
        // Manga motion arcs
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-26, -12, 10, Math.PI * 0.7, Math.PI * 1.35);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(26, -12, 10, -Math.PI * 0.35, Math.PI * 0.3);
        ctx.stroke();
        // Hand silhouette
        ctx.fillStyle = '#fde68a';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(-16, -8, 32, 30, 11);
        ctx.fill();
        ctx.stroke();
        for (let f = -1.5; f <= 1.5; f += 1) {
          ctx.beginPath();
          ctx.roundRect(f * 8 - 3.5, -24 + Math.abs(f) * 2.5, 7, 19, 3.5);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
        drawSparkle(cx - 34, cy - 30 + col * 2, 7, '#fbbf24');
        drawSparkle(cx + 35, cy - 26 - col * 2, 6, '#38bdf8');
        drawStickerLabel(cx, oy + 106, 'HALO!', '#38bdf8');
      } else if (row === 1) {
        // Row 1: THUMBS (Emerald shield badge + bold thumbs-up + MANTAP!)
        drawStarburst(cx, cy, 47 * pulse, 38, 12, '#d1fae5', '#059669', -phase * 0.12);
        ctx.save();
        ctx.translate(cx, cy - 2);
        ctx.rotate(-0.12 + tilt * 0.9);
        ctx.scale(pulse, pulse);
        ctx.fillStyle = '#fbbf24';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4;
        // Fist + Thumb
        ctx.beginPath();
        ctx.roundRect(-12, -4, 28, 26, 8);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(-8, -26, 12, 24, 6);
        ctx.fill();
        ctx.stroke();
        // Cuff
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.roundRect(-24, 0, 13, 22, 4);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        drawSparkle(cx + 30, cy - 30, 8 - (col % 2) * 2, '#fef08a');
        drawStickerLabel(cx, oy + 106, 'MANTAP!', '#34d399');
      } else if (row === 2) {
        // Row 2: FIRE (Fiery anime flame + speedlines + GAS!!)
        drawStarburst(cx, cy, 50 * pulse, 34, 14, '#fef3c7', '#ea580c', phase * 0.2);
        ctx.save();
        ctx.translate(cx, cy + 4);
        ctx.scale(1 + Math.sin(phase) * 0.06, 1.05 - Math.sin(phase) * 0.08);
        // Outer crimson-orange flame
        ctx.fillStyle = '#f97316';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, -36);
        ctx.bezierCurveTo(22, -16, 26, 14, 0, 22);
        ctx.bezierCurveTo(-26, 14, -22, -16, 0, -36);
        ctx.fill();
        ctx.stroke();
        // Inner yellow flame
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(0, -18);
        ctx.bezierCurveTo(11, -6, 13, 12, 0, 17);
        ctx.bezierCurveTo(-13, 12, -11, -6, 0, -18);
        ctx.fill();
        ctx.restore();
        drawSparkle(cx - 34, cy - 22, 6, '#fb923c');
        drawSparkle(cx + 34, cy - 28, 7, '#fde047');
        drawStickerLabel(cx, oy + 106, 'GAS!!', '#fb923c');
      } else if (row === 3) {
        // Row 3: LAUGH (Pink comic pop + XD laughing anime sticker + WKWK!)
        drawStarburst(cx, cy, 48 * pulse, 37, 10, '#fce7f3', '#db2777', phase * 0.1);
        ctx.save();
        ctx.translate(cx, cy - 3);
        ctx.rotate(tilt * 0.8);
        // Chibi round comic face
        ctx.fillStyle = '#fde68a';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // > < squinting eyes
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-16, -8);
        ctx.lineTo(-7, -3);
        ctx.lineTo(-16, 2);
        ctx.moveTo(16, -8);
        ctx.lineTo(7, -3);
        ctx.lineTo(16, 2);
        ctx.stroke();
        // Big open D mouth
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(0, 6, 11, 0, Math.PI);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Flying laugh tear drops
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(-25 - (col % 2) * 3, -2, 5, 0, Math.PI * 2);
        ctx.arc(25 + (col % 2) * 3, -2, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        drawStickerLabel(cx, oy + 106, 'WKWK!', '#f472b6');
      } else if (row === 4) {
        // Row 4: PANIC (Red jagged manga shock + bold !! + AWAS!)
        drawStarburst(cx, cy, 52 * pulse, 30, 12, '#fee2e2', '#dc2626', -phase * 0.25);
        ctx.save();
        ctx.translate(cx, cy - 4);
        ctx.rotate(tilt * 1.1);
        [-10, 10].forEach((bx) => {
          ctx.fillStyle = '#ef4444';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.roundRect(bx - 5.5, -26, 11, 28, 5);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(bx, 11, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
        ctx.restore();
        drawSparkle(cx - 35, cy - 28, 6, '#ef4444');
        drawSparkle(cx + 35, cy - 28, 6, '#fbbf24');
        drawStickerLabel(cx, oy + 106, 'AWAS!!', '#f87171');
      } else {
        // Row 5: DANCE (Violet rhythm burst + glowing anime music notes + JOGET!)
        drawStarburst(cx, cy, 48 * pulse, 37, 10, '#f3e8ff', '#7c3aed', phase * 0.14);
        ctx.save();
        ctx.translate(cx, cy - 2);
        ctx.rotate(tilt);
        ctx.fillStyle = '#a855f7';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3.5;
        // Double eighth note
        ctx.beginPath();
        ctx.ellipse(-12, 12, 8.5, 6.5, -0.3, 0, Math.PI * 2);
        ctx.ellipse(12, 8, 8.5, 6.5, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-5, 11);
        ctx.lineTo(-5, -18);
        ctx.lineTo(19, -22);
        ctx.lineTo(19, 7);
        ctx.stroke();
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(-6, -22, 26, 7);
        ctx.strokeRect(-6, -22, 26, 7);
        ctx.restore();
        drawSparkle(cx - 32, cy - 26, 7, '#f472b6');
        drawSparkle(cx + 33, cy - 24, 7, '#fde047');
        drawStickerLabel(cx, oy + 106, 'JOGET!', '#c084fc');
      }
      ctx.restore();
    }
  }

  cachedStickerSheetTex = new THREE.CanvasTexture(canvas);
  cachedStickerSheetTex.colorSpace = THREE.SRGBColorSpace;
  cachedStickerSheetTex.minFilter = THREE.LinearFilter;
  cachedStickerSheetTex.magFilter = THREE.LinearFilter;
  cachedStickerSheetTex.generateMipmaps = false;
  return cachedStickerSheetTex;
}

function createAnimeIrisTexture(eyeColor: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  // Base gradient iris (darker top shadow -> vibrant mid -> luminous lower bounce)
  const baseGrad = ctx.createLinearGradient(0, 12, 0, 118);
  baseGrad.addColorStop(0, '#0f172a');
  baseGrad.addColorStop(0.42, eyeColor);
  baseGrad.addColorStop(0.84, '#ffffff');
  baseGrad.addColorStop(1, eyeColor);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 128, 128);

  // Colored lower crescent glow
  ctx.save();
  ctx.globalAlpha = 0.65;
  ctx.fillStyle = eyeColor;
  ctx.fillRect(0, 0, 128, 128);
  ctx.restore();

  const bounce = ctx.createRadialGradient(64, 92, 4, 64, 92, 42);
  bounce.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
  bounce.addColorStop(0.6, 'rgba(255, 255, 255, 0.18)');
  bounce.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = bounce;
  ctx.fillRect(0, 0, 128, 128);

  // Upper eyelid shadow band
  const topShadow = ctx.createLinearGradient(0, 0, 0, 56);
  topShadow.addColorStop(0, 'rgba(10, 10, 22, 0.78)');
  topShadow.addColorStop(1, 'rgba(10, 10, 22, 0)');
  ctx.fillStyle = topShadow;
  ctx.fillRect(0, 0, 128, 56);

  // Crisp center anime pupil
  ctx.fillStyle = '#090914';
  ctx.beginPath();
  ctx.ellipse(64, 60, 22, 26, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const EXPRESSION_ROW_INDEX: Record<ExpressionState, number> = {
  neutral: 0,
  focus: 1,
  panic: 2,
  shock: 3,
  celebrate: 4,
};

function drawLowerFaceCell(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  ox: number,
  oy: number,
  avatar: AvatarConfig,
  expr: ExpressionState,
  variant = 0,
) {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();

  ctx.fillStyle = avatar.skinTone;
  ctx.fillRect(0, 0, w, h);

  const blushBoost = variant === 1 ? 0.1 : variant === 3 ? 0.16 : 0;

  // Soft anime radial blush + delicate diagonal manga strokes
  const drawBlush = (cx: number, cy: number) => {
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34);
    grad.addColorStop(0, avatar.blushColor);
    grad.addColorStop(1, 'rgba(255, 180, 180, 0)');
    ctx.save();
    ctx.globalAlpha = Math.min(0.85, (expr === 'celebrate' ? 0.68 : 0.48) + blushBoost);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 34 + variant * 1.4, 21 + variant, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = Math.min(0.75, (expr === 'celebrate' ? 0.55 : 0.34) + blushBoost * 0.7);
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (let s = -1; s <= 1; s++) {
      ctx.beginPath();
      ctx.moveTo(cx + s * 10 - 3, cy + 5);
      ctx.lineTo(cx + s * 10 + 4, cy - 6);
      ctx.stroke();
    }
    ctx.restore();
  };
  drawBlush(w * 0.24, h * 0.55);
  drawBlush(w * 0.76, h * 0.55);

  // Subtle nose bridge & chin shading for non-flat depth
  ctx.fillStyle = 'rgba(120, 62, 48, 0.14)';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.43, 8, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.86, 20, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Optional Face Markings for Extra Character Variety
  const mark = avatar.faceMark || 'none';
  if (mark === 'freckles') {
    ctx.fillStyle = 'rgba(161, 86, 56, 0.58)';
    const dots = [
      [-12, -2], [-2, 4], [9, -1], [-8, 8], [5, 8],
    ];
    for (const sideX of [w * 0.24, w * 0.76]) {
      for (const [dx, dy] of dots) {
        ctx.beginPath();
        ctx.arc(sideX + dx, h * 0.53 + dy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (mark === 'cheek_star') {
    ctx.save();
    ctx.translate(w * 0.78, h * 0.55);
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 11 : 5;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (mark === 'bandaid') {
    ctx.save();
    ctx.translate(w * 0.24, h * 0.52);
    ctx.rotate(-0.22);
    ctx.fillStyle = '#fef3c7';
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-17, -7, 34, 14, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
  }

  // Anime mouth variants across atlas columns (0..3) for smooth shader morphing
  const mouthY = h * 0.71;
  const mouthHalf = 17 * avatar.smileWidth;
  ctx.strokeStyle = '#472125';
  ctx.fillStyle = '#fb7185';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (expr === 'celebrate') {
    const scaleX = variant === 1 ? 1.18 : variant === 2 ? 0.92 : variant === 3 ? 1.24 : 1.0;
    const scaleY = variant === 1 ? 1.15 : variant === 2 ? 0.72 : variant === 3 ? 1.28 : 1.0;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, mouthY - 4, mouthHalf * scaleX, mouthHalf * 0.78 * scaleY, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (variant >= 2) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(w * 0.5 - mouthHalf * 0.55, mouthY - 3, mouthHalf * 1.1, 4);
    }
  } else if (expr === 'panic') {
    const amp = variant === 1 ? 1.3 : variant === 2 ? -1.1 : variant === 3 ? 1.5 : 1.0;
    if (variant === 2) {
      ctx.beginPath();
      ctx.ellipse(w * 0.5, mouthY + 2, 11, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(w * 0.5 - mouthHalf, mouthY + 4 * amp);
      ctx.quadraticCurveTo(w * 0.5 - mouthHalf * 0.4, mouthY - 6 * amp, w * 0.5, mouthY + 2);
      ctx.quadraticCurveTo(w * 0.5 + mouthHalf * 0.4, mouthY + 9 * amp, w * 0.5 + mouthHalf, mouthY);
      ctx.stroke();
    }
  } else if (expr === 'shock') {
    const rx = variant === 1 ? 12.5 : variant === 2 ? 8.5 : variant === 3 ? 11.5 : 10;
    const ry = variant === 1 ? 15.5 : variant === 2 ? 10.5 : variant === 3 ? 14 : 13;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, mouthY + 2, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (expr === 'focus') {
    if (variant === 1 || variant === 3) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(w * 0.5 - 12, mouthY - 3, 24, variant === 3 ? 9 : 7, 3);
      ctx.fill();
      ctx.stroke();
    } else {
      const dip = variant === 2 ? 3 : 0;
      ctx.beginPath();
      ctx.moveTo(w * 0.5 - 13, mouthY + 2 + dip);
      ctx.quadraticCurveTo(w * 0.5, mouthY - dip, w * 0.5 + 13, mouthY + 2 + dip);
      ctx.stroke();
    }
  } else {
    // Neutral: col 0 = gentle smile, col 1 = lively ':3' smile, col 2 = soft open hum, col 3 = happy open smile
    if (variant === 1) {
      ctx.beginPath();
      ctx.arc(w * 0.5 - 7, mouthY - 3, 7.5, 0.05 * Math.PI, 0.9 * Math.PI);
      ctx.arc(w * 0.5 + 7, mouthY - 3, 7.5, 0.1 * Math.PI, 0.95 * Math.PI);
      ctx.stroke();
    } else if (variant === 2) {
      ctx.beginPath();
      ctx.ellipse(w * 0.5, mouthY + 1, 8.5, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (variant === 3) {
      ctx.beginPath();
      ctx.arc(w * 0.5, mouthY - 5, mouthHalf * 0.85, 0.08 * Math.PI, 0.92 * Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(w * 0.5, mouthY - 7, mouthHalf * 0.72, 0.18 * Math.PI, 0.82 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, mouthY + 7, 5, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

// Draws anime cheek blush hatch strokes & expressive cel-shaded mouth
function drawLowerFace(
  canvas: HTMLCanvasElement,
  avatar: AvatarConfig,
  expr: ExpressionState,
) {
  const ctx = canvas.getContext('2d')!;
  drawLowerFaceCell(ctx, canvas.width, canvas.height, 0, 0, avatar, expr, 0);
}

// Builds a 4x5 expression morph atlas (5 rows = ExpressionState, 4 cols = morph frames)
function drawLowerFaceAtlas(canvas: HTMLCanvasElement, avatar: AvatarConfig) {
  const ctx = canvas.getContext('2d')!;
  const cellW = Math.floor(canvas.width / 4);
  const cellH = Math.floor(canvas.height / 5);
  const exprOrder: ExpressionState[] = ['neutral', 'focus', 'panic', 'shock', 'celebrate'];
  for (let row = 0; row < exprOrder.length; row++) {
    for (let col = 0; col < 4; col++) {
      drawLowerFaceCell(ctx, cellW, cellH, col * cellW, row * cellH, avatar, exprOrder[row], col);
    }
  }
}

function drawSelfiePhotoFace(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  avatar: AvatarConfig,
  expr: ExpressionState,
) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = avatar.skinTone;
  ctx.fillRect(0, 0, w, h);

  // Softly feathered circular/oval real selfie portrait centered on character face
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.5, w * 0.44, h * 0.45, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(img, w * 0.04, h * 0.04, w * 0.92, h * 0.92);
  ctx.restore();

  // Radial skin-tone vignette feathering for seamless 3D head integration
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.31, w * 0.5, h * 0.5, w * 0.48);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.75, 'rgba(0,0,0,0)');
  vig.addColorStop(1, avatar.skinTone);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  // Subtle expression rim cue so emotions remain readable
  if (expr === 'panic' || expr === 'shock') {
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.5, w * 0.43, h * 0.44, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (expr === 'celebrate') {
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.5, w * 0.43, h * 0.44, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function buildSculptedHair(
  avatar: AvatarConfig,
  hairMat: THREE.Material,
  accentMat: THREE.Material,
  outlineMat: THREE.Material,
): THREE.Group {
  const hair = new THREE.Group();

  // Base full hair dome wrapping top & back seamlessly + subtle ink contour
  const crownGeo = new THREE.SphereGeometry(0.438, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const crown = new THREE.Mesh(crownGeo, hairMat);
  crown.rotation.x = -0.24;
  crown.position.set(0, 0.035, -0.02);
  crown.scale.set(1.04, 0.98, 1.02);

  const crownOutline = new THREE.Mesh(crownGeo, outlineMat);
  crownOutline.scale.set(1.045, 1.045, 1.045);
  crown.add(crownOutline);
  hair.add(crown);

  const addLock = (
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number,
  ) => {
    const lock = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), hairMat);
    lock.position.set(x, y, z);
    lock.rotation.set(rx, ry, rz);
    lock.scale.set(sx, sy, sz);
    hair.add(lock);
    return lock;
  };

  if (avatar.hairStyle === 'short_crop') {
    addLock(-0.14, 0.34, 0.24, 0.3, 0.2, 0.45, 1.35, 0.75, 1.0);
    addLock(0.08, 0.37, 0.22, 0.25, -0.1, -0.35, 1.45, 0.8, 1.0);
    addLock(0.24, 0.28, 0.18, 0.2, -0.4, -0.6, 1.15, 0.7, 0.9);
    addLock(-0.28, 0.25, 0.14, 0.2, 0.4, 0.6, 1.1, 0.7, 0.9);
    addLock(0, 0.43, 0.05, 0.1, 0, 0.2, 1.4, 0.65, 1.2);
    addLock(-0.37, 0.04, 0.13, 0.1, 0, 0.15, 0.55, 1.15, 0.7);
    addLock(0.37, 0.04, 0.13, 0.1, 0, -0.15, 0.55, 1.15, 0.7);
  } else if (avatar.hairStyle === 'spiky') {
    for (let i = -2; i <= 2; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.3, 7), hairMat);
      spike.position.set(i * 0.115, 0.39 - Math.abs(i) * 0.035, 0.11 + (Math.abs(i) % 2) * 0.07);
      spike.rotation.x = 0.48;
      spike.rotation.z = -i * 0.25;
      hair.add(spike);
    }
    for (let i = -1; i <= 1; i++) {
      const bSpike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 7), hairMat);
      bSpike.position.set(i * 0.14, 0.36, -0.2);
      bSpike.rotation.x = -0.55;
      bSpike.rotation.z = -i * 0.22;
      hair.add(bSpike);
    }
    addLock(-0.36, 0.05, 0.14, 0, 0, 0.2, 0.6, 1.25, 0.75);
    addLock(0.36, 0.05, 0.14, 0, 0, -0.2, 0.6, 1.25, 0.75);
  } else if (avatar.hairStyle === 'bob_cut') {
    addLock(-0.18, 0.29, 0.25, 0.2, 0.3, 0.55, 1.4, 0.75, 0.9);
    addLock(0.18, 0.29, 0.25, 0.2, -0.3, -0.55, 1.4, 0.75, 0.9);
    [-1, 1].forEach((side) => {
      addLock(side * 0.39, 0.02, 0.1, 0, 0, side * -0.15, 0.85, 1.45, 0.9);
      addLock(side * 0.42, -0.19, 0.04, 0.1, 0, side * -0.25, 0.95, 1.35, 0.95);
      addLock(side * 0.35, -0.34, -0.02, 0.15, 0, side * 0.2, 0.85, 1.15, 0.9);
    });
    const backHair = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 16, 12, Math.PI * 0.55, Math.PI * 1.9, Math.PI * 0.25, Math.PI * 0.62),
      hairMat,
    );
    backHair.position.set(0, -0.12, -0.08);
    backHair.scale.set(1.06, 1.15, 0.9);
    hair.add(backHair);
  } else if (avatar.hairStyle === 'ponytail') {
    addLock(-0.16, 0.29, 0.26, 0.25, 0.3, 0.5, 1.35, 0.7, 0.9);
    addLock(0.16, 0.29, 0.26, 0.25, -0.3, -0.5, 1.35, 0.7, 0.9);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.03, 8, 12), accentMat);
    tie.position.set(0, 0.16, -0.43);
    tie.rotation.x = Math.PI / 2;
    const tailTop = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), hairMat);
    tailTop.position.set(0, 0.05, -0.5);
    tailTop.scale.set(0.9, 1.5, 0.9);
    tailTop.rotation.x = -0.3;
    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.34, 10), hairMat);
    tailTip.position.set(0, -0.18, -0.54);
    tailTip.rotation.x = Math.PI - 0.22;
    hair.add(tie, tailTop, tailTip);
  } else if (avatar.hairStyle === 'curly_puff') {
    const offsets: [number, number, number, number][] = [
      [-0.24, 0.3, 0.16, 0.16],
      [0.24, 0.3, 0.16, 0.16],
      [0, 0.38, 0.08, 0.18],
      [-0.36, 0.12, -0.02, 0.17],
      [0.36, 0.12, -0.02, 0.17],
      [-0.28, -0.06, -0.16, 0.16],
      [0.28, -0.06, -0.16, 0.16],
      [0, 0.22, -0.35, 0.19],
    ];
    offsets.forEach(([x, y, z, r]) => {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), hairMat);
      puff.position.set(x, y, z);
      hair.add(puff);
    });
  } else if (avatar.hairStyle === 'hijab_wrap') {
    const wrap = new THREE.Mesh(new THREE.SphereGeometry(0.45, 18, 14), accentMat);
    wrap.position.set(0, 0.015, -0.025);
    wrap.scale.set(1.04, 1.0, 1.02);
    const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.48, 0.34, 14), accentMat);
    drape.position.set(0, -0.27, -0.02);
    hair.add(wrap, drape);
  } else if (avatar.hairStyle === 'twin_tails') {
    addLock(-0.15, 0.31, 0.25, 0.25, 0.3, 0.45, 1.35, 0.72, 0.9);
    addLock(0.15, 0.31, 0.25, 0.25, -0.3, -0.45, 1.35, 0.72, 0.9);
    ([-1, 1] as const).forEach((side) => {
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.026, 7, 12), accentMat);
      tie.position.set(side * 0.43, 0.18, -0.1);
      tie.rotation.y = side * 0.75;
      const tailUpper = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), hairMat);
      tailUpper.position.set(side * 0.5, 0.03, -0.15);
      tailUpper.scale.set(0.85, 1.45, 0.85);
      tailUpper.rotation.z = side * -0.28;
      const tailLower = new THREE.Mesh(new THREE.ConeGeometry(0.125, 0.36, 10), hairMat);
      tailLower.position.set(side * 0.56, -0.24, -0.16);
      tailLower.rotation.z = side * -0.18 + Math.PI;
      hair.add(tie, tailUpper, tailLower);
    });
  } else if (avatar.hairStyle === 'wolf_cut') {
    for (let i = -2; i <= 2; i++) {
      addLock(i * 0.12, 0.34 - Math.abs(i) * 0.02, 0.24, 0.32, -i * 0.12, -i * 0.22, 0.85, 1.05, 0.78);
    }
    ([-1, 1] as const).forEach((side) => {
      addLock(side * 0.39, -0.02, 0.12, 0.05, 0, side * -0.22, 0.72, 1.4, 0.82);
      const flare = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 7), hairMat);
      flare.position.set(side * 0.42, -0.26, -0.08);
      flare.rotation.z = side * 0.55;
      flare.rotation.x = 0.25;
      hair.add(flare);
    });
    for (let i = -1; i <= 1; i++) {
      const mullet = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 8), hairMat);
      mullet.position.set(i * 0.17, -0.28, -0.36);
      mullet.rotation.x = Math.PI + 0.35;
      mullet.rotation.z = i * 0.18;
      hair.add(mullet);
    }
  } else if (avatar.hairStyle === 'messy_bun') {
    addLock(-0.14, 0.3, 0.25, 0.28, 0.22, 0.45, 1.3, 0.72, 0.88);
    addLock(0.16, 0.29, 0.25, 0.25, -0.25, -0.45, 1.25, 0.72, 0.88);
    addLock(-0.37, 0.02, 0.14, 0, 0, 0.18, 0.48, 1.05, 0.65);
    addLock(0.37, 0.02, 0.14, 0, 0, -0.18, 0.48, 1.05, 0.65);
    const bunTie = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.032, 8, 16), accentMat);
    bunTie.position.set(0, 0.43, -0.12);
    bunTie.rotation.x = Math.PI / 2 - 0.3;
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), hairMat);
    bun.position.set(0, 0.52, -0.15);
    bun.scale.set(1.08, 0.92, 1.02);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.38, 6), accentMat);
    pin.position.set(0, 0.53, -0.15);
    pin.rotation.z = 0.65;
    hair.add(bunTie, bun, pin);
  } else {
    addLock(0.1, 0.31, 0.24, 0.25, -0.2, -0.45, 1.75, 0.78, 0.95);
    addLock(-0.24, 0.26, 0.2, 0.2, 0.3, 0.4, 1.05, 0.72, 0.85);
    addLock(-0.36, 0.04, 0.13, 0, 0, 0.15, 0.55, 1.15, 0.7);
    addLock(0.36, 0.04, 0.13, 0, 0, -0.15, 0.55, 1.15, 0.7);
  }

  return hair;
}

export function buildChibiCharacter(avatar: AvatarConfig): ChibiRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'bodyGroup';
  root.add(bodyGroup);

  const fabricBump = getFabricBumpTexture();
  const leatherBump = getLeatherBumpTexture();
  const toonGradient = getToonGradientTexture();
  const outlineMat = getAnimeOutlineMaterial();

  const addInkOutline = (mesh: THREE.Mesh, scale = 1.048) => {
    addAnimeOutline(mesh, scale, outlineMat);
  };

  const skinMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: avatar.skinTone,
      gradientMap: toonGradient,
    }),
    1.05,
  );
  const outfitMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: avatar.outfitColor,
      gradientMap: toonGradient,
      bumpMap: fabricBump,
      bumpScale: 0.014,
    }),
    1.05,
  );
  const collarMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#f8fafc',
      gradientMap: toonGradient,
    }),
    0.95,
  );
  const accentMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: avatar.accentColor,
      gradientMap: toonGradient,
    }),
    1.05,
  );
  const pantsMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: avatar.pantsColor || '#25324a',
      gradientMap: toonGradient,
      bumpMap: fabricBump,
      bumpScale: 0.015,
    }),
    0.95,
  );
  const bootUpperMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#5c3a21',
      gradientMap: toonGradient,
      bumpMap: leatherBump,
      bumpScale: 0.018,
    }),
    0.9,
  );
  const soleMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#f1f5f9',
      gradientMap: toonGradient,
    }),
    0.85,
  );
  const brassHardwareMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: '#fbbf24',
      gradientMap: toonGradient,
    }),
    1.1,
  );
  const hairMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      color: avatar.hairColor,
      gradientMap: toonGradient,
    }),
    1.12,
  );

  // Grounded radial contact shadow disc
  const shadowTex = getContactShadowTexture();
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.98, 0.98),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.74 }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.015;
  root.add(shadowPlane);

  // 1. Short Cute Legs + Rolled Cuffs + Detailed Leather Hiking Boots
  const createLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.135, 0.35, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.12, 6, 12), pantsMat);
    thigh.position.y = -0.1;
    thigh.castShadow = true;

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.045, 12), collarMat);
    cuff.position.y = -0.19;

    const shoeUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.084, 0.095, 6, 12), bootUpperMat);
    shoeUpper.rotation.x = Math.PI / 2;
    shoeUpper.position.set(0, -0.265, 0.035);
    shoeUpper.castShadow = true;
    addInkOutline(shoeUpper, 1.07);

    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), accentMat);
    toeCap.position.set(0, -0.275, 0.115);
    toeCap.scale.set(1.06, 0.72, 0.75);

    const kneePatch = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.035), bootUpperMat);
    kneePatch.position.set(0, -0.09, 0.08);

    const lace1 = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.014, 0.02), soleMat);
    lace1.position.set(0, -0.21, 0.055);
    const lace2 = lace1.clone();
    lace2.position.set(0, -0.225, 0.092);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.055, 0.25), soleMat);
    sole.position.set(0, -0.32, 0.035);

    legPivot.add(thigh, cuff, shoeUpper, toeCap, kneePatch, lace1, lace2, sole);
    return legPivot;
  };

  const leftLeg = createLeg(-1);
  leftLeg.name = 'leftLeg';
  const rightLeg = createLeg(1);
  rightLeg.name = 'rightLeg';
  bodyGroup.add(leftLeg, rightLeg);

  // 2. Layered Anime Courier Outfit Silhouette (Jacket / Hoodie / Adventurer Vest) + Straps + Pack
  const outfitStyle = avatar.outfitStyle || 'jacket';
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.225, 0.22, 8, 14), outfitMat);
  torso.position.y = 0.56;
  torso.scale.set(1.05, 1.0, 0.92);
  torso.castShadow = true;
  addInkOutline(torso, 1.05);
  bodyGroup.add(torso);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.033, 6, 14), collarMat);
  collar.rotation.x = Math.PI / 2 + 0.15;
  collar.position.set(0, 0.73, 0.03);
  bodyGroup.add(collar);

  if (outfitStyle === 'hoodie') {
    const hoodBack = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.065, 8, 16, Math.PI * 1.25), outfitMat);
    hoodBack.position.set(0, 0.74, -0.06);
    hoodBack.rotation.set(Math.PI / 2 + 0.45, 0, -Math.PI * 0.12);
    const kangarooPocket = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.055), accentMat);
    kangarooPocket.position.set(0, 0.49, 0.195);
    ([-0.05, 0.05] as const).forEach((dx) => {
      const stringCord = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.16, 6), collarMat);
      stringCord.position.set(dx, 0.65, 0.21);
      bodyGroup.add(stringCord);
    });
    bodyGroup.add(hoodBack, kangarooPocket);
  } else if (outfitStyle === 'vest_adventurer') {
    const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.03), collarMat);
    shirtFront.position.set(0, 0.57, 0.195);
    ([-0.125, 0.125] as const).forEach((vx) => {
      const vestPanel = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.3, 0.05), accentMat);
      vestPanel.position.set(vx, 0.57, 0.188);
      addInkOutline(vestPanel, 1.05);
      bodyGroup.add(vestPanel);
    });
    const chestCompass = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.025, 10), brassHardwareMat);
    chestCompass.rotation.x = Math.PI / 2;
    chestCompass.position.set(-0.11, 0.63, 0.22);
    bodyGroup.add(shirtFront, chestCompass);
  } else {
    const zipperStrip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.28, 0.025), brassHardwareMat);
    zipperStrip.position.set(0, 0.57, 0.205);
    bodyGroup.add(zipperStrip);

    [-0.105, 0.105].forEach((px) => {
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.045), accentMat);
      pocket.position.set(px, 0.52, 0.195);
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.116, 0.028, 0.05), collarMat);
      flap.position.set(px, 0.565, 0.198);
      bodyGroup.add(pocket, flap);
    });
  }

  // Shoulder straps connecting front torso to courier backpack
  [-0.13, 0.13].forEach((sx) => {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.29, 0.29), bootUpperMat);
    strap.position.set(sx, 0.59, -0.02);
    bodyGroup.add(strap);
  });

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.236, 0.236, 0.068, 16), bootUpperMat);
  belt.position.y = 0.415;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.072, 0.052), brassHardwareMat);
  buckle.position.set(0, 0.415, 0.224);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.28, 0.16), accentMat);
  pack.position.set(0, 0.57, -0.22);
  pack.castShadow = true;
  const packRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.28, 10), collarMat);
  packRoll.rotation.z = Math.PI / 2;
  packRoll.position.set(0, 0.72, -0.22);
  bodyGroup.add(belt, buckle, pack, packRoll);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.105, 0.09, 10), skinMat);
  neck.position.y = 0.77;
  bodyGroup.add(neck);

  // 3. Arms + Cuffed Sleeves + Rounded Hands
  const createArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.275, 0.68, 0);
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.17, 6, 12), outfitMat);
    sleeve.position.y = -0.11;
    sleeve.castShadow = true;
    addInkOutline(sleeve, 1.07);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.084, 0.042, 12), collarMat);
    cuff.position.y = -0.19;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), skinMat);
    hand.position.y = -0.255;
    armPivot.add(sleeve, cuff, hand);
    return armPivot;
  };

  const leftArm = createArm(-1);
  const rightArm = createArm(1);
  bodyGroup.add(leftArm, rightArm);

  // 4. Sculpted Non-Flat Anime Chibi Head + 3D Cheek/Chin Contours + Layered Eyes & Auto-Blink
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.11, 0);
  bodyGroup.add(headGroup);

  const headSphere = new THREE.Mesh(new THREE.SphereGeometry(0.41, 24, 18), skinMat);
  headSphere.scale.set(1.06, 0.96, 1.0);
  headSphere.castShadow = true;
  addInkOutline(headSphere, 1.038);
  headGroup.add(headSphere);

  // 3D Sculpted Cheek & Chin Contours + Nose Bridge so silhouette isn't flat
  const cheekL = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), skinMat);
  cheekL.position.set(-0.215, -0.135, 0.295);
  cheekL.scale.set(1.08, 0.86, 0.72);
  const cheekR = cheekL.clone();
  cheekR.position.x = 0.215;

  const chinMesh = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), skinMat);
  chinMesh.position.set(0, -0.255, 0.285);
  chinMesh.scale.set(1.22, 0.78, 0.84);

  const earGeo = new THREE.SphereGeometry(0.078, 10, 8);
  const earL = new THREE.Mesh(earGeo, skinMat);
  earL.position.set(-0.42, -0.02, -0.01);
  earL.scale.set(0.75, 1.1, 0.9);
  const earR = earL.clone();
  earR.position.x = 0.42;

  const noseGroup = new THREE.Group();
  const noseBridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.036, 4, 6), skinMat);
  noseBridge.position.set(0, -0.025, 0.405);
  noseBridge.rotation.x = 0.25;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), skinMat);
  nose.position.set(0, -0.055, 0.418);
  nose.scale.set(1.0, 0.82, 0.9);
  noseGroup.add(noseBridge, nose);
  headGroup.add(cheekL, cheekR, chinMesh, earL, earR, noseGroup);

  const hasRealSelfie = Boolean(avatar.hasSelfiePhoto && avatar.selfieDataUrl);

  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = hasRealSelfie ? 512 : 1024;
  faceCanvas.height = hasRealSelfie ? 512 : 960;
  if (hasRealSelfie) {
    drawLowerFace(faceCanvas, avatar, 'neutral');
  } else {
    drawLowerFaceAtlas(faceCanvas, avatar);
  }
  const faceTexture = new THREE.CanvasTexture(faceCanvas);
  faceTexture.colorSpace = THREE.SRGBColorSpace;
  faceTexture.wrapS = THREE.ClampToEdgeWrapping;
  faceTexture.wrapT = THREE.ClampToEdgeWrapping;
  if (!hasRealSelfie) {
    faceTexture.generateMipmaps = false;
    faceTexture.minFilter = THREE.LinearFilter;
    faceTexture.magFilter = THREE.LinearFilter;
  }

  const faceUniforms = {
    uFaceRow: { value: 0 },
    uFaceColA: { value: 0 },
    uFaceColB: { value: 1 },
    uFaceMorphT: { value: 0 },
    uFaceUvScroll: { value: new THREE.Vector2(0, 0) },
    uFaceBlushPulse: { value: 0.25 },
    uIsAtlas: { value: hasRealSelfie ? 0 : 1 },
  };

  const faceMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({
      map: faceTexture,
      gradientMap: toonGradient,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    0.85,
  );
  const prevFaceCompile = faceMat.onBeforeCompile;
  const prevFaceCacheKey = faceMat.customProgramCacheKey;
  faceMat.customProgramCacheKey = () => `${prevFaceCacheKey ? prevFaceCacheKey() : 'toon'}-face-morph-v1`;
  faceMat.onBeforeCompile = (shader, renderer) => {
    prevFaceCompile(shader, renderer);
    shader.uniforms.uFaceRow = faceUniforms.uFaceRow;
    shader.uniforms.uFaceColA = faceUniforms.uFaceColA;
    shader.uniforms.uFaceColB = faceUniforms.uFaceColB;
    shader.uniforms.uFaceMorphT = faceUniforms.uFaceMorphT;
    shader.uniforms.uFaceUvScroll = faceUniforms.uFaceUvScroll;
    shader.uniforms.uFaceBlushPulse = faceUniforms.uFaceBlushPulse;
    shader.uniforms.uIsAtlas = faceUniforms.uIsAtlas;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uFaceRow;
uniform float uFaceColA;
uniform float uFaceColB;
uniform float uFaceMorphT;
uniform vec2 uFaceUvScroll;
uniform float uFaceBlushPulse;
uniform float uIsAtlas;
`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  vec2 scrolledFaceUv = clamp(vMapUv + uFaceUvScroll, vec2(0.002), vec2(0.998));
  vec4 sampledDiffuseColor;
  if (uIsAtlas > 0.5) {
    float cellW = 0.25;
    float cellH = 0.20;
    float rowV = (4.0 - clamp(uFaceRow, 0.0, 4.0)) * cellH;
    vec2 uvA = vec2(clamp(uFaceColA, 0.0, 3.0) * cellW + scrolledFaceUv.x * cellW, rowV + scrolledFaceUv.y * cellH);
    vec2 uvB = vec2(clamp(uFaceColB, 0.0, 3.0) * cellW + scrolledFaceUv.x * cellW, rowV + scrolledFaceUv.y * cellH);
    vec4 texA = texture2D(map, uvA);
    vec4 texB = texture2D(map, uvB);
    sampledDiffuseColor = mix(texA, texB, clamp(uFaceMorphT, 0.0, 1.0));
    float cheekDist = distance(vec2(abs(scrolledFaceUv.x - 0.5), scrolledFaceUv.y), vec2(0.26, 0.45));
    float cheekGlow = (1.0 - smoothstep(0.08, 0.34, cheekDist)) * clamp(uFaceBlushPulse, 0.0, 1.0);
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(1.0, 0.54, 0.64), cheekGlow * 0.16);
  } else {
    sampledDiffuseColor = texture2D(map, scrolledFaceUv);
  }
  diffuseColor *= sampledDiffuseColor;
#endif`,
      );
  };

  // Use curved spherical face patch hugging front +Z when rendering real selfie photo
  const faceGeo = hasRealSelfie
    ? new THREE.SphereGeometry(0.413, 24, 18, Math.PI * 0.5 - 0.62, 1.24, Math.PI * 0.5 - 0.56, 1.12)
    : new THREE.CylinderGeometry(0.414, 0.402, 0.36, 18, 1, true, -0.62, 1.24);
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  if (hasRealSelfie) {
    faceMesh.scale.set(1.06, 0.96, 1.005);
  } else {
    faceMesh.position.set(0, -0.09, 0.014);
  }
  headGroup.add(faceMesh);

  // Expressive 3D Anime Eyes (eyelid fold, gradient iris, cornea gloss, twin catchlights, arched lash)
  const irisTex = createAnimeIrisTexture(avatar.eyeColor);
  irisTex.wrapS = THREE.ClampToEdgeWrapping;
  irisTex.wrapT = THREE.ClampToEdgeWrapping;
  const irisUniforms = {
    uEyeUvScroll: { value: new THREE.Vector2(0, 0) },
    uEyeSparkle: { value: 0.35 },
  };
  const scleraMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const irisMat = new THREE.MeshBasicMaterial({ map: irisTex });
  irisMat.customProgramCacheKey = () => 'anime-iris-uv-scroll-v1';
  irisMat.onBeforeCompile = (shader) => {
    shader.uniforms.uEyeUvScroll = irisUniforms.uEyeUvScroll;
    shader.uniforms.uEyeSparkle = irisUniforms.uEyeSparkle;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec2 uEyeUvScroll;
uniform float uEyeSparkle;
`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  vec2 irisUv = clamp(vMapUv + uEyeUvScroll, vec2(0.02), vec2(0.98));
  vec4 sampledDiffuseColor = texture2D(map, irisUv);
  float shimmerBand = exp(-pow((irisUv.y - 0.32) * 8.5, 2.0)) * uEyeSparkle;
  sampledDiffuseColor.rgb += vec3(0.24, 0.3, 0.42) * shimmerBand;
  diffuseColor *= sampledDiffuseColor;
#endif`,
      );
  };
  const catchlightMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const lashMat = new THREE.MeshBasicMaterial({ color: '#141022' });
  const browMat = applyAnimeRimShader(
    new THREE.MeshToonMaterial({ color: avatar.hairColor, gradientMap: toonGradient }),
    0.9,
  );

  const openEyesGroup = new THREE.Group();
  const happyEyesGroup = new THREE.Group();
  happyEyesGroup.visible = false;
  headGroup.add(openEyesGroup, happyEyesGroup);

  const eyeSockets: THREE.Group[] = [];
  const eyeY = 0.016;
  const eyeScaleY = avatar.eyeShape === 'almond' ? 0.92 : avatar.eyeShape === 'bright' ? 1.18 : 1.06;

  ([-1, 1] as const).forEach((side) => {
    const ex = side * 0.145;
    const eyeSocket = new THREE.Group();
    eyeSocket.position.set(ex, eyeY, 0.364);
    eyeSocket.rotation.y = side * 0.24;

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.094, 12, 10), scleraMat);
    sclera.scale.set(1.04, 1.14 * eyeScaleY, 0.42);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 12), irisMat);
    iris.scale.set(0.98, 1.16 * eyeScaleY, 0.44);
    iris.position.set(-side * 0.004, -0.004, 0.015);

    const catchBig = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), catchlightMat);
    catchBig.scale.set(1.15, 0.9, 0.5);
    catchBig.position.set(-0.028, 0.032 * eyeScaleY, 0.044);

    const catchSmall = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), catchlightMat);
    catchSmall.position.set(0.024, -0.026 * eyeScaleY, 0.044);

    const lash = new THREE.Mesh(
      new THREE.TorusGeometry(0.095, 0.018, 6, 14, Math.PI * 0.92),
      lashMat,
    );
    lash.rotation.z = Math.PI * 0.04;
    lash.position.set(0, 0.009, 0.019);

    const lowerLash = new THREE.Mesh(
      new THREE.TorusGeometry(0.088, 0.008, 5, 12, Math.PI * 0.55),
      lashMat,
    );
    lowerLash.rotation.z = Math.PI * 1.22;
    lowerLash.position.set(0, -0.012, 0.016);

    const eyelidFold = new THREE.Mesh(
      new THREE.TorusGeometry(0.105, 0.009, 5, 14, Math.PI * 0.72),
      skinMat,
    );
    eyelidFold.rotation.z = Math.PI * 0.14;
    eyelidFold.position.set(0, 0.032 * eyeScaleY, 0.014);

    const outerWing = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.014, 0.016), lashMat);
    outerWing.position.set(side * 0.092, 0.032 * eyeScaleY, 0.022);
    outerWing.rotation.z = side * 0.42;

    eyeSocket.add(sclera, iris, catchBig, catchSmall, lash, lowerLash, eyelidFold, outerWing);
    eyeSockets.push(eyeSocket);
    openEyesGroup.add(eyeSocket);

    const arc = new THREE.Mesh(
      new THREE.TorusGeometry(0.068, 0.016, 6, 12, Math.PI * 0.85),
      lashMat,
    );
    arc.position.set(ex, eyeY - 0.01, 0.395);
    arc.rotation.y = side * 0.24;
    arc.rotation.z = Math.PI * 0.08;
    happyEyesGroup.add(arc);
  });

  const browH = 0.022 * avatar.eyebrowThick;
  const leftBrow = new THREE.Mesh(new THREE.CapsuleGeometry(browH, 0.085, 4, 8), browMat);
  leftBrow.rotation.z = Math.PI / 2;
  leftBrow.position.set(-0.145, 0.135, 0.388);
  leftBrow.rotation.y = -0.22;

  const rightBrow = new THREE.Mesh(new THREE.CapsuleGeometry(browH, 0.085, 4, 8), browMat);
  rightBrow.rotation.z = Math.PI / 2;
  rightBrow.position.set(0.145, 0.135, 0.388);
  rightBrow.rotation.y = 0.22;
  headGroup.add(leftBrow, rightBrow);

  // Load real selfie photo asynchronously onto curved face + chest portrait ID badge
  let loadedSelfieImg: HTMLImageElement | null = null;
  let badgeTex: THREE.CanvasTexture | null = null;
  let shirtPatternTex: THREE.CanvasTexture | null = null;

  if (avatar.hasSelfiePhoto && avatar.shirtPatternDataUrl) {
    const pCanvas = document.createElement('canvas');
    pCanvas.width = 128;
    pCanvas.height = 128;
    const pCtx = pCanvas.getContext('2d')!;
    const pImg = new Image();
    pImg.onload = () => {
      pCtx.drawImage(pImg, 0, 0, 128, 128);
      // Subtle anime cel-fabric seam highlights over photo-mapped garment
      pCtx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      pCtx.lineWidth = 2;
      pCtx.strokeRect(4, 4, 120, 120);
      shirtPatternTex = new THREE.CanvasTexture(pCanvas);
      shirtPatternTex.colorSpace = THREE.SRGBColorSpace;
      shirtPatternTex.wrapS = THREE.RepeatWrapping;
      shirtPatternTex.wrapT = THREE.RepeatWrapping;
      shirtPatternTex.repeat.set(1.3, 1.1);
      outfitMat.map = shirtPatternTex;
      outfitMat.color.set('#ffffff');
      outfitMat.needsUpdate = true;
    };
    pImg.src = avatar.shirtPatternDataUrl;
  }

  if (hasRealSelfie && avatar.selfieDataUrl) {
    openEyesGroup.visible = false;
    happyEyesGroup.visible = false;
    noseGroup.visible = false;
    leftBrow.visible = false;
    rightBrow.visible = false;

    const badgeCanvas = document.createElement('canvas');
    badgeCanvas.width = 128;
    badgeCanvas.height = 128;
    const bCtx = badgeCanvas.getContext('2d')!;
    bCtx.fillStyle = '#0f172a';
    bCtx.fillRect(0, 0, 128, 128);
    badgeTex = new THREE.CanvasTexture(badgeCanvas);
    badgeTex.colorSpace = THREE.SRGBColorSpace;

    const badgeFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.125, 0.125, 0.02),
      brassHardwareMat,
    );
    badgeFrame.position.set(0.105, 0.625, 0.212);
    const badgePhoto = new THREE.Mesh(
      new THREE.PlaneGeometry(0.1, 0.1),
      new THREE.MeshBasicMaterial({ map: badgeTex }),
    );
    badgePhoto.position.set(0.105, 0.625, 0.224);
    bodyGroup.add(badgeFrame, badgePhoto);

    const img = new Image();
    img.onload = () => {
      loadedSelfieImg = img;
      drawSelfiePhotoFace(faceCanvas, img, avatar, rig.currentExpression);
      faceTexture.needsUpdate = true;

      bCtx.drawImage(img, 4, 4, 120, 120);
      if (badgeTex) badgeTex.needsUpdate = true;
    };
    img.src = avatar.selfieDataUrl;
  }

  // 5. Sculpted Layered Anime Hair
  const hairGroup = buildSculptedHair(avatar, hairMat, accentMat, outlineMat);
  headGroup.add(hairGroup);

  // 6. Optional Glasses
  if (avatar.glasses !== 'none') {
    const frameMat = new THREE.MeshToonMaterial({ color: '#1e293b', gradientMap: toonGradient });
    const lensMat = new THREE.MeshToonMaterial({
      color: '#e0f2fe',
      gradientMap: toonGradient,
      transparent: true,
      opacity: 0.34,
    });
    const glassesGroup = new THREE.Group();
    glassesGroup.position.set(0, 0.018, 0.425);

    [-0.142, 0.142].forEach((gx) => {
      if (avatar.glasses === 'round') {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.013, 6, 16), frameMat);
        rim.position.x = gx;
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.088, 14), lensMat);
        lens.position.set(gx, 0, -0.002);
        glassesGroup.add(rim, lens);
      } else {
        const rim = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.145, 0.02), frameMat);
        rim.position.x = gx;
        const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.155, 0.115), lensMat);
        lens.position.set(gx, 0, 0.012);
        glassesGroup.add(rim, lens);
      }
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.016, 0.02), frameMat);
    glassesGroup.add(bridge);
    headGroup.add(glassesGroup);
  }

  // 6b. Courier Accessories (Varied Character Silhouettes!)
  const accessory = avatar.accessory || 'none';
  if (accessory === 'scarf') {
    const scarfCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.155, 0.048, 8, 16),
      accentMat,
    );
    scarfCollar.rotation.x = Math.PI / 2 + 0.1;
    scarfCollar.position.set(0, 0.76, 0.03);
    addInkOutline(scarfCollar, 1.06);
    const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.045), accentMat);
    scarfTail.position.set(0.12, 0.63, 0.16);
    scarfTail.rotation.set(-0.22, 0, 0.18);
    addInkOutline(scarfTail, 1.07);
    bodyGroup.add(scarfCollar, scarfTail);
  } else if (accessory === 'explorer_cap') {
    const capDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.435, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      accentMat,
    );
    capDome.position.set(0, 0.07, -0.02);
    capDome.rotation.x = -0.18;
    addInkOutline(capDome, 1.04);
    const capBrim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.44, 0.045, 16, 1, false, -0.95, 1.9),
      collarMat,
    );
    capBrim.position.set(0, 0.13, 0.16);
    capBrim.rotation.x = 0.22;
    addInkOutline(capBrim, 1.05);
    const capBadge = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), brassHardwareMat);
    capBadge.position.set(0, 0.28, 0.36);
    headGroup.add(capDome, capBrim, capBadge);
  } else if (accessory === 'headband') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.035, 6, 20), accentMat);
    band.rotation.x = Math.PI / 2 - 0.12;
    band.position.set(0, 0.15, 0);
    addInkOutline(band, 1.045);
    const jewel = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.04), brassHardwareMat);
    jewel.position.set(0, 0.16, 0.42);
    headGroup.add(band, jewel);
  } else if (accessory === 'capelet') {
    const cape = new THREE.Mesh(
      new THREE.ConeGeometry(0.36, 0.42, 12, 1, true, Math.PI * 0.65, Math.PI * 0.7),
      accentMat,
    );
    cape.position.set(0, 0.56, -0.06);
    cape.rotation.x = 0.22;
    addInkOutline(cape, 1.045);
    const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), brassHardwareMat);
    clasp.position.set(0, 0.72, 0.18);
    bodyGroup.add(cape, clasp);
  } else if (accessory === 'mini_wings') {
    const wingMat = applyAnimeRimShader(
      new THREE.MeshToonMaterial({
        color: '#f8fafc',
        emissive: avatar.accentColor,
        emissiveIntensity: 0.22,
        gradientMap: toonGradient,
      }),
      1.05,
    );
    ([-1, 1] as const).forEach((side) => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.04), wingMat);
      wing.position.set(side * 0.24, 0.66, -0.25);
      wing.rotation.set(0.15, side * -0.38, side * 0.42);
      addInkOutline(wing, 1.06);
      const wingTip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.035), accentMat);
      wingTip.position.set(side * 0.14, 0.04, 0);
      wingTip.rotation.z = side * 0.25;
      wing.add(wingTip);
      bodyGroup.add(wing);
    });
  } else if (accessory === 'cat_ears') {
    const innerPinkMat = applyAnimeRimShader(
      new THREE.MeshToonMaterial({ color: '#fda4af', gradientMap: toonGradient }),
      0.95,
    );
    ([-1, 1] as const).forEach((side) => {
      const outerEar = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.22, 6), hairMat);
      outerEar.position.set(side * 0.26, 0.41, 0.04);
      outerEar.rotation.z = side * -0.34;
      outerEar.rotation.x = 0.14;
      addInkOutline(outerEar, 1.06);
      const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.15, 6), innerPinkMat);
      innerEar.position.set(0, -0.01, 0.032);
      outerEar.add(innerEar);
      headGroup.add(outerEar);
    });
  } else if (accessory === 'wizard_hat') {
    const hatMat = applyAnimeRimShader(
      new THREE.MeshToonMaterial({ color: avatar.accentColor, gradientMap: toonGradient }),
      1.05,
    );
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.62, 0.038, 22), hatMat);
    brim.position.set(0, 0.36, -0.02);
    brim.rotation.x = -0.14;
    addInkOutline(brim, 1.04);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.56, 18), hatMat);
    cone.position.set(0, 0.62, -0.08);
    cone.rotation.x = -0.22;
    cone.rotation.z = 0.08;
    addInkOutline(cone, 1.05);
    const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.036, 7, 18), brassHardwareMat);
    ribbon.rotation.x = Math.PI / 2 - 0.16;
    ribbon.position.set(0, 0.39, -0.03);
    headGroup.add(brim, cone, ribbon);
  } else if (accessory === 'visor_goggles') {
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.432, 0.032, 6, 22), bootUpperMat);
    strap.rotation.x = Math.PI / 2 - 0.15;
    strap.position.set(0, 0.19, -0.02);
    const goggleLensMat = new THREE.MeshToonMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.38,
      gradientMap: toonGradient,
    });
    ([-0.13, 0.13] as const).forEach((gx) => {
      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.07, 14), brassHardwareMat);
      bezel.rotation.x = Math.PI / 2 - 0.25;
      bezel.position.set(gx, 0.25, 0.37);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.082, 12), goggleLensMat);
      lens.rotation.x = Math.PI / 2 - 0.25;
      lens.position.set(gx, 0.25, 0.375);
      headGroup.add(bezel, lens);
    });
    headGroup.add(strap);
  }

  // 6c. Anime Strain Sweat Drops (visible during struggling pull or panic ledge hang)
  const sweatGroup = new THREE.Group();
  sweatGroup.visible = false;
  const sweatMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc' });
  const sweatDropGeo = new THREE.ConeGeometry(0.032, 0.095, 7);
  const sweatDrops: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const drop = new THREE.Mesh(sweatDropGeo, sweatMat);
    drop.position.set((i - 1) * 0.28, 0.28, 0.24);
    drop.rotation.z = (i - 1) * -0.55;
    sweatGroup.add(drop);
    sweatDrops.push(drop);
  }
  headGroup.add(sweatGroup);

  // 7. World-Space Quick Ping / High-Five Speech Bubble Sprite
  const pingCanvas = document.createElement('canvas');
  pingCanvas.width = 256;
  pingCanvas.height = 96;
  const pingTex = new THREE.CanvasTexture(pingCanvas);
  pingTex.colorSpace = THREE.SRGBColorSpace;
  const pingMat = new THREE.SpriteMaterial({ map: pingTex, transparent: true, depthTest: false });
  const pingSprite = new THREE.Sprite(pingMat);
  pingSprite.position.set(0, 1.88, 0);
  pingSprite.scale.set(1.5, 0.56, 1);
  pingSprite.visible = false;
  root.add(pingSprite);

  // 7b. Floating 2D Anime Reaction Sticker Billboard (Sprite-Animation ShaderMaterial)
  const stickerUniforms = {
    tSheet: { value: getAnimeStickerSheetTexture() },
    uTime: { value: 0 },
    uRow: { value: 0 },
    uProgress: { value: 0 },
  };
  const stickerMat = new THREE.ShaderMaterial({
    uniforms: stickerUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        // Elastic anime pop-in overshoot & gentle tail shrink
        float pop = smoothstep(0.0, 0.16, uProgress);
        float overshoot = sin(min(1.0, uProgress * 5.2) * 3.14159) * 0.22 * (1.0 - smoothstep(0.18, 0.42, uProgress));
        float shrink = 1.0 - smoothstep(0.80, 1.0, uProgress);
        float s = (pop + overshoot) * shrink * 1.18;

        // Subtle playful wobble in view plane
        float wob = sin(uTime * 7.5) * 0.06;
        float cw = cos(wob);
        float sw = sin(wob);
        vec2 rotated = mat2(cw, -sw, sw, cw) * (position.xy * s);

        // Camera-facing billboard in view space anchored above head
        vec4 mvCenter = modelViewMatrix * vec4(0.0, 2.24 + uProgress * 0.24 + sin(uTime * 5.5) * 0.04, 0.0, 1.0);
        mvCenter.xy += rotated;
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSheet;
      uniform float uTime;
      uniform float uRow;
      uniform float uProgress;
      varying vec2 vUv;

      void main() {
        float col = floor(mod(uTime * 9.5, 4.0));
        float uCell = (col + vUv.x) / 4.0;
        // CanvasTexture flipY = true puts canvas row 0 at v = [5/6 .. 1.0]
        float vCell = (5.0 - uRow + vUv.y) / 6.0;
        vec4 tex = texture2D(tSheet, vec2(uCell, vCell));

        // Crisp pop rim flash during arrival
        float arrivalFlash = (1.0 - smoothstep(0.0, 0.22, uProgress)) * 0.26;
        vec3 colOut = tex.rgb + vec3(arrivalFlash);
        float fadeOut = 1.0 - smoothstep(0.84, 1.0, uProgress);
        float alpha = tex.a * fadeOut;
        if (alpha < 0.05) discard;
        gl_FragColor = vec4(colOut, alpha);
      }
    `,
  });
  const stickerMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), stickerMat);
  stickerMesh.position.set(0, 0, 0);
  stickerMesh.visible = false;
  stickerMesh.renderOrder = 22;
  root.add(stickerMesh);
  let stickerTimer = 0;
  const STICKER_DURATION = 2.2;

  // 8. Zero-GC Surface-Reactive Pooled Footstep & Landing Particles
  const MAX_DUST = 28;
  const dustGeo = new THREE.IcosahedronGeometry(0.085, 0);
  const dustMat = new THREE.MeshToonMaterial({
    color: '#ffffff',
    gradientMap: toonGradient,
    transparent: true,
    opacity: 0.88,
  });
  const dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, MAX_DUST);
  dustMesh.frustumCulled = false;
  const dActive = new Uint8Array(MAX_DUST);
  const dxArr = new Float32Array(MAX_DUST);
  const dyArr = new Float32Array(MAX_DUST);
  const dzArr = new Float32Array(MAX_DUST);
  const dvxArr = new Float32Array(MAX_DUST);
  const dvyArr = new Float32Array(MAX_DUST);
  const dvzArr = new Float32Array(MAX_DUST);
  const dLife = new Float32Array(MAX_DUST);
  const dMaxLife = new Float32Array(MAX_DUST);
  const dGravArr = new Float32Array(MAX_DUST);
  const dDragArr = new Float32Array(MAX_DUST);
  const dDummy = new THREE.Object3D();
  const dColor = new THREE.Color('#f1e3cc');
  dDummy.scale.set(0, 0, 0);
  dDummy.updateMatrix();
  for (let i = 0; i < MAX_DUST; i++) {
    dustMesh.setMatrixAt(i, dDummy.matrix);
    dustMesh.setColorAt(i, dColor);
  }
  dustMesh.instanceMatrix.needsUpdate = true;
  if (dustMesh.instanceColor) dustMesh.instanceColor.needsUpdate = true;
  root.add(dustMesh);

  let dustSlot = 0;
  let dustStepTimer = 0;
  let wasGrounded = true;
  let prevRootX = 0;
  let prevRootY = 0;
  let prevRootZ = 0;
  let hasPrevRoot = false;
  let blinkCountdown = 2.4 + Math.random() * 2.2;
  let blinkProgress = -1;
  let idleAccum = 0;
  let idleBehavior: IdleBehaviorState = 'none';
  let idleBehaviorTimer = 0;
  let idleBehaviorDuration = 2.4;
  let nextIdleThreshold = 2.6 + Math.random() * 1.4;
  let lastIdlePickIdx = -1;

  const spawnDust = (
    ox: number,
    oy: number,
    oz: number,
    svx: number,
    svy: number,
    svz: number,
    life: number,
    hexColor: string,
    gravity: number,
    drag: number,
  ) => {
    const idx = dustSlot;
    dustSlot = (dustSlot + 1) % MAX_DUST;
    dActive[idx] = 1;
    dxArr[idx] = ox;
    dyArr[idx] = oy;
    dzArr[idx] = oz;
    dvxArr[idx] = svx;
    dvyArr[idx] = svy;
    dvzArr[idx] = svz;
    dLife[idx] = life;
    dMaxLife[idx] = life;
    dGravArr[idx] = gravity;
    dDragArr[idx] = drag;
    dColor.set(hexColor);
    dustMesh.setColorAt(idx, dColor);
    if (dustMesh.instanceColor) dustMesh.instanceColor.needsUpdate = true;
  };

  leftArm.name = 'leftArm';
  rightArm.name = 'rightArm';
  headGroup.name = 'headGroup';

  // State-driven AnimationMixer controller for assist-pull ('panic-struggle', 'panic-reach', 'bracing-heave', 'bracing-resistance')
  const mixer = new THREE.AnimationMixer(root);
  const { panicClip, panicReachClip, bracingClip, bracingResistanceClip } = getAssistAnimationClips();
  const panicAction = mixer.clipAction(panicClip);
  const panicReachAction = mixer.clipAction(panicReachClip);
  const bracingAction = mixer.clipAction(bracingClip);
  const resistanceAction = mixer.clipAction(bracingResistanceClip);
  panicAction.setLoop(THREE.LoopRepeat, Infinity);
  panicReachAction.setLoop(THREE.LoopRepeat, Infinity);
  bracingAction.setLoop(THREE.LoopRepeat, Infinity);
  resistanceAction.setLoop(THREE.LoopRepeat, Infinity);

  let highFiveArmSide: -1 | 1 = 1;
  let proximityPartnerSide: -1 | 1 = 1;

  const rig: ChibiRig = {
    root,
    bodyGroup,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    faceMat,
    faceTexture,
    faceCanvas,
    pingSprite,
    pingTimer: 0,
    highFiveTimer: 0,
    proximityEmote: null,
    proximityEmoteTimer: 0,
    playerEmoji: null,
    playerEmojiTimer: 0,
    victoryEmote: null,
    victoryEmoteTimer: 0,
    currentExpression: 'neutral',
    assistAnimState: 'none',

    setAssistAnimState(nextState: AssistAnimState) {
      if (this.assistAnimState === nextState) return;
      const prev = this.assistAnimState;
      this.assistAnimState = nextState;

      if (prev === 'panic-struggle') panicAction.fadeOut(0.14);
      else if (prev === 'panic-reach') panicReachAction.fadeOut(0.12);
      else if (prev === 'bracing-heave') bracingAction.fadeOut(0.14);
      else if (prev === 'bracing-resistance') resistanceAction.fadeOut(0.14);

      if (nextState === 'panic-struggle') {
        panicAction.reset().setEffectiveWeight(1).fadeIn(0.14).play();
      } else if (nextState === 'panic-reach') {
        panicReachAction.reset().setEffectiveWeight(1).fadeIn(0.1).play();
      } else if (nextState === 'bracing-heave') {
        bracingAction.reset().setEffectiveWeight(1).fadeIn(0.14).play();
      } else if (nextState === 'bracing-resistance') {
        resistanceAction.reset().setEffectiveWeight(1).fadeIn(0.12).play();
      }
    },

    setExpression(expr: ExpressionState) {
      const effectiveExpr: ExpressionState =
        this.highFiveTimer > 0 ||
        this.proximityEmoteTimer > 0 ||
        (this.playerEmojiTimer > 0 && this.playerEmoji !== 'panic') ||
        this.victoryEmote
          ? 'celebrate'
          : this.playerEmojiTimer > 0 && this.playerEmoji === 'panic'
            ? 'panic'
            : expr;
      if (this.currentExpression === effectiveExpr) return;
      this.currentExpression = effectiveExpr;

      if (hasRealSelfie) {
        if (loadedSelfieImg) {
          drawSelfiePhotoFace(faceCanvas, loadedSelfieImg, avatar, effectiveExpr);
          faceTexture.needsUpdate = true;
        }
        return;
      }

      openEyesGroup.visible = effectiveExpr !== 'celebrate';
      happyEyesGroup.visible = effectiveExpr === 'celebrate';

      if (effectiveExpr === 'focus') {
        leftBrow.rotation.z = Math.PI / 2 - 0.28;
        rightBrow.rotation.z = Math.PI / 2 + 0.28;
        leftBrow.position.y = 0.12;
        rightBrow.position.y = 0.12;
      } else if (effectiveExpr === 'panic' || effectiveExpr === 'shock') {
        leftBrow.rotation.z = Math.PI / 2 + 0.26;
        rightBrow.rotation.z = Math.PI / 2 - 0.26;
        leftBrow.position.y = 0.155;
        rightBrow.position.y = 0.155;
      } else {
        leftBrow.rotation.z = Math.PI / 2;
        rightBrow.rotation.z = Math.PI / 2;
        leftBrow.position.y = 0.135;
        rightBrow.position.y = 0.135;
      }

      faceUniforms.uFaceRow.value = EXPRESSION_ROW_INDEX[effectiveExpr] ?? 0;
    },

    showPing(text: string, color: string) {
      const ctx = pingCanvas.getContext('2d')!;
      ctx.clearRect(0, 0, 256, 96);
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = color;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(10, 10, 236, 62, 22);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 128, 41);
      pingTex.needsUpdate = true;
      pingSprite.visible = true;
      this.pingTimer = 2.2;
    },

    triggerHighFive(armSide: -1 | 1 = 1) {
      highFiveArmSide = armSide;
      this.highFiveTimer = 1.15;
      this.setExpression('celebrate');
      this.showPing('HIGH-FIVE!', '#fbbf24');
    },

    triggerProximityEmote(emoteId: ProximityEmoteId, partnerSide: -1 | 1 = 1) {
      proximityPartnerSide = partnerSide;
      this.proximityEmote = emoteId;
      this.proximityEmoteTimer = 1.45;
      this.setExpression(emoteId === 'panic_flail' ? 'panic' : 'celebrate');
      const labels: Record<ProximityEmoteId, [string, string]> = {
        high_five: ['HIGH-FIVE! +3.5%', '#fbbf24'],
        pat_back: ['TEPUK BAHU! +4%', '#34d399'],
        panic_flail: ['PANIK KOCAK! +2%', '#fb7185'],
        chest_bump: ['ADU BAHU! +4%', '#fbbf24'],
        sync_salute: ['HORMAT TIM!', '#38bdf8'],
        spin_hug: ['PUTAR KOMPAK!', '#a855f7'],
        power_flex: ['GAS TANGGUH!', '#10b981'],
      };
      const [txt, col] = labels[emoteId];
      this.showPing(txt, col);
    },

    triggerPlayerEmoji(emojiId: PlayerEmojiId) {
      this.playerEmoji = emojiId;
      this.playerEmojiTimer = 1.6;
      this.setExpression(emojiId === 'panic' ? 'panic' : 'celebrate');
      stickerUniforms.uRow.value = STICKER_ROW_MAP[emojiId] ?? 0;
      stickerUniforms.uProgress.value = 0;
      stickerTimer = STICKER_DURATION;
      stickerMesh.visible = true;
    },

    triggerVictoryEmote(emoteId: VictoryEmoteId) {
      this.victoryEmote = emoteId;
      this.victoryEmoteTimer = 0;
      this.setExpression('celebrate');
      const labels: Record<VictoryEmoteId, [string, string]> = {
        spin_joy: ['PUTAR JUARA!', '#fbbf24'],
        wave_cheer: ['HOREE!!', '#38bdf8'],
        dab_pose: ['DAB POSE!', '#f43f5e'],
        jump_disco: ['DISKO TIME!', '#a855f7'],
        bow_hero: ['HORMAT KURIR!', '#10b981'],
      };
      const [txt, col] = labels[emoteId];
      this.showPing(txt, col);
    },

    animate(
      dt: number,
      speed: number,
      grounded: boolean,
      isBracing: boolean,
      elapsed: number,
      poseFlags?: ChibiPoseFlags,
    ) {
      // Automatic natural anime blinking & eye-iris UV scrolling + mouth texture morphing
      const styleMult =
        avatar.faceAnimStyle === 'expressive' ? 1.38 : avatar.faceAnimStyle === 'calm' ? 0.65 : 1.0;
      let blinkDip = 0;
      if (!hasRealSelfie && openEyesGroup.visible) {
        if (blinkProgress >= 0) {
          blinkProgress += dt / 0.16;
          const eyeSquash = blinkProgress < 0.5 ? 1 - blinkProgress * 1.84 : (blinkProgress - 0.5) * 1.84 + 0.08;
          const clampedScale = THREE.MathUtils.clamp(eyeSquash, 0.08, 1);
          blinkDip = 1 - clampedScale;
          for (let e = 0; e < eyeSockets.length; e++) {
            eyeSockets[e].scale.y = clampedScale;
          }
          if (blinkProgress >= 1) {
            blinkProgress = -1;
            blinkCountdown = (2.2 + Math.random() * 2.2) / Math.max(0.75, styleMult);
            for (let e = 0; e < eyeSockets.length; e++) {
              eyeSockets[e].scale.y = 1;
            }
          }
        } else {
          blinkCountdown -= dt;
          if (blinkCountdown <= 0) blinkProgress = 0;
        }
      }

      // Drive iris UV scrolling (glance micro-saccades + look-around tracking + shimmer)
      const lookAroundBias =
        idleBehavior === 'look_around' ? Math.sin(elapsed * 2.6) * 0.048 : 0;
      const panicDart =
        this.currentExpression === 'panic' || this.currentExpression === 'shock'
          ? Math.sin(elapsed * 14.0) * 0.032
          : Math.sin(elapsed * 1.35 * styleMult) * 0.024;
      irisUniforms.uEyeUvScroll.value.set(
        THREE.MathUtils.clamp(panicDart + lookAroundBias, -0.06, 0.06),
        THREE.MathUtils.clamp(
          Math.cos(elapsed * 0.9 * styleMult) * 0.015 - blinkDip * 0.035,
          -0.055,
          0.04,
        ),
      );
      irisUniforms.uEyeSparkle.value =
        this.currentExpression === 'celebrate'
          ? 0.65 + Math.sin(elapsed * 8.0) * 0.25
          : 0.25 + Math.sin(elapsed * 3.2) * 0.12;

      // Drive facial expression texture atlas morphing & UV micro-scroll
      if (hasRealSelfie) {
        faceUniforms.uFaceUvScroll.value.set(
          Math.sin(elapsed * 1.6) * 0.003 * styleMult,
          Math.cos(elapsed * 2.2) * 0.0035 * styleMult,
        );
        faceUniforms.uFaceBlushPulse.value =
          this.currentExpression === 'celebrate' ? 0.6 : 0.18;
      } else {
        const exprCycleSpeed =
          this.currentExpression === 'panic' || this.currentExpression === 'shock'
            ? 5.8 * styleMult
            : this.currentExpression === 'celebrate'
              ? 3.8 * styleMult
              : speed > 0.6 || isBracing || poseFlags?.pulling
                ? 2.4 * styleMult
                : 1.15 * styleMult;
        const morphPhase = (elapsed * exprCycleSpeed) % 4;
        const colA = Math.floor(morphPhase) % 4;
        const colB = (colA + 1) % 4;
        const frac = morphPhase - Math.floor(morphPhase);
        faceUniforms.uFaceColA.value = colA;
        faceUniforms.uFaceColB.value = colB;
        faceUniforms.uFaceMorphT.value = frac * frac * (3 - 2 * frac);
        faceUniforms.uFaceUvScroll.value.set(
          this.currentExpression === 'panic' ? Math.sin(elapsed * 24) * 0.007 : 0,
          Math.sin(elapsed * 3.4) * 0.004 * styleMult - blinkDip * 0.006,
        );
        faceUniforms.uFaceBlushPulse.value =
          this.currentExpression === 'celebrate'
            ? 0.62 + Math.sin(elapsed * 4.2) * 0.28
            : this.currentExpression === 'panic'
              ? 0.45 + Math.sin(elapsed * 9.0) * 0.2
              : 0.2 + Math.sin(elapsed * 1.8) * 0.12;
      }

      // Update Surface-Reactive Footstep & Landing Particles in root-compensated local space
      const surfStyle = resolveSurfaceParticleStyle(poseFlags?.surfaceKind, poseFlags?.biomeId);
      const cargoWeight = poseFlags?.cargoWeight ?? 1.0;
      const isFragile = Boolean(poseFlags?.isFragile);

      if (!hasPrevRoot) {
        prevRootX = root.position.x;
        prevRootY = root.position.y;
        prevRootZ = root.position.z;
        hasPrevRoot = true;
      }
      const rdx = root.position.x - prevRootX;
      const rdy = root.position.y - prevRootY;
      const rdz = root.position.z - prevRootZ;
      prevRootX = root.position.x;
      prevRootY = root.position.y;
      prevRootZ = root.position.z;

      if (!wasGrounded && grounded && !poseFlags?.hanging) {
        const burstCount = cargoWeight > 1.1 ? 7 : 5;
        for (let b = 0; b < burstCount; b++) {
          const ang = (b / burstCount) * Math.PI * 2 + Math.random() * 0.4;
          spawnDust(
            Math.cos(ang) * 0.16,
            0.06,
            Math.sin(ang) * 0.16,
            Math.cos(ang) * (0.95 + Math.random() * 0.65),
            surfStyle.lift * 0.72 + Math.random() * 0.45,
            Math.sin(ang) * (0.95 + Math.random() * 0.65),
            0.42,
            surfStyle.colors[b % surfStyle.colors.length],
            surfStyle.gravity,
            surfStyle.drag,
          );
        }
      } else if (grounded && !poseFlags?.hanging && (speed > 1.2 || poseFlags?.resisting)) {
        const rate = poseFlags?.resisting
          ? 7.5 + (poseFlags.pivotTension ?? 0.5) * 6.5
          : (2.5 + speed * 1.45) * THREE.MathUtils.clamp(cargoWeight, 0.8, 1.35);
        dustStepTimer += dt * rate;
        if (dustStepTimer >= 1) {
          dustStepTimer -= 1;
          const side = (dustSlot % 2 === 0 ? -1 : 1) * 0.13;
          spawnDust(
            side,
            0.05,
            poseFlags?.resisting ? 0.12 : -0.14,
            (Math.random() - 0.5) * 0.55,
            surfStyle.lift * 0.55 + Math.random() * 0.42,
            poseFlags?.resisting ? 0.35 + Math.random() * 0.35 : -0.35 - Math.random() * 0.45,
            0.4,
            surfStyle.colors[dustSlot % surfStyle.colors.length],
            surfStyle.gravity,
            surfStyle.drag,
          );
        }
      }
      wasGrounded = grounded;

      let dustDirty = false;
      for (let i = 0; i < MAX_DUST; i++) {
        if (dActive[i] === 0) continue;
        dustDirty = true;
        dLife[i] -= dt;
        if (dLife[i] <= 0) {
          dActive[i] = 0;
          dDummy.scale.set(0, 0, 0);
          dDummy.updateMatrix();
          dustMesh.setMatrixAt(i, dDummy.matrix);
          continue;
        }
        dxArr[i] = dxArr[i] - rdx + dvxArr[i] * dt;
        dyArr[i] = dyArr[i] - rdy + dvyArr[i] * dt;
        dzArr[i] = dzArr[i] - rdz + dvzArr[i] * dt;
        dvxArr[i] *= dDragArr[i];
        dvzArr[i] *= dDragArr[i];
        dvyArr[i] -= dGravArr[i] * 0.42 * dt;
        const frac = Math.max(0, dLife[i] / dMaxLife[i]);
        const s = (0.55 + (1 - frac) * 0.78) * Math.min(1, frac * 2.1);
        dDummy.position.set(dxArr[i], dyArr[i], dzArr[i]);
        dDummy.rotation.set(frac * 3, i, 0);
        dDummy.scale.setScalar(s);
        dDummy.updateMatrix();
        dustMesh.setMatrixAt(i, dDummy.matrix);
      }
      if (dustDirty) {
        dustMesh.instanceMatrix.needsUpdate = true;
      }

      if (this.pingTimer > 0) {
        this.pingTimer -= dt;
        pingSprite.position.y = 1.88 + Math.sin(elapsed * 6) * 0.05;
        if (this.pingTimer <= 0) {
          pingSprite.visible = false;
        }
      }

      if (stickerTimer > 0) {
        stickerTimer = Math.max(0, stickerTimer - dt);
        stickerUniforms.uTime.value = elapsed;
        stickerUniforms.uProgress.value = 1 - stickerTimer / STICKER_DURATION;
        if (stickerTimer <= 0) {
          stickerMesh.visible = false;
        }
      }

      // Sync assist-pull state-driven AnimationMixer controller when poseFlags are supplied
      if (poseFlags) {
        const targetState: AssistAnimState = poseFlags.hanging
          ? 'panic-struggle'
          : poseFlags.resisting
            ? 'bracing-resistance'
            : poseFlags.reachingOut
              ? 'panic-reach'
              : poseFlags.pulling
                ? 'bracing-heave'
                : 'none';
        this.setAssistAnimState(targetState);
      }

      const isStraining = this.assistAnimState !== 'none';
      sweatGroup.visible = isStraining;
      if (isStraining) {
        for (let i = 0; i < sweatDrops.length; i++) {
          const cycle = (elapsed * 2.4 + i * 0.34) % 1.0;
          const sideSign = i === 0 ? -1 : i === 2 ? 1 : 0.35;
          sweatDrops[i].position.set(
            sideSign * (0.34 + cycle * 0.22),
            0.22 + cycle * 0.26 - cycle * cycle * 0.18,
            0.22,
          );
          sweatDrops[i].rotation.z = -sideSign * (0.5 + cycle * 0.65);
          sweatDrops[i].scale.setScalar(1.15 - cycle * 0.75);
        }

        if (this.assistAnimState === 'bracing-resistance') {
          const tension = poseFlags?.pivotTension ?? 0.65;
          resistanceAction.timeScale = 0.95 + tension * 0.55;
          mixer.update(dt);
          const skidTremor = Math.sin(elapsed * 42.0) * (0.025 + tension * 0.022);
          bodyGroup.rotation.y += skidTremor;
          bodyGroup.rotation.z += skidTremor * 0.65;
          headGroup.rotation.z -= skidTremor * 1.1;
        } else if (this.assistAnimState === 'panic-reach') {
          panicReachAction.timeScale = 1.18;
          if (typeof poseFlags?.syncPhase === 'number') {
            const targetClipTime = (((poseFlags.syncPhase * 1.18) % 0.56) + 0.56) % 0.56;
            if (Math.abs(panicReachAction.time - targetClipTime) > 0.08) {
              panicReachAction.time = targetClipTime;
            }
          }
          mixer.update(dt);
          const panicTremor = Math.sin(elapsed * 38.0) * 0.028;
          bodyGroup.rotation.z += panicTremor;
          headGroup.rotation.z -= panicTremor * 1.35;
        } else if (this.assistAnimState === 'bracing-heave') {
          bracingAction.timeScale = isBracing || speed > 0.2 ? 1.24 : 0.78;
          mixer.update(dt);
          const tremor = Math.sin(elapsed * 34.0) * (isBracing ? 0.03 : 0.018);
          bodyGroup.rotation.y += tremor;
          headGroup.rotation.z += tremor * 1.25;
        } else {
          panicAction.timeScale = 1.12;
          mixer.update(dt);
        }
        return;
      }

      // Advance mixer briefly if fading out toward normal locomotion
      if (
        panicAction.isRunning() ||
        panicReachAction.isRunning() ||
        bracingAction.isRunning() ||
        resistanceAction.isRunning()
      ) {
        mixer.update(dt);
      }

      leftLeg.rotation.z = THREE.MathUtils.damp(leftLeg.rotation.z, 0, 12, dt);
      rightLeg.rotation.z = THREE.MathUtils.damp(rightLeg.rotation.z, 0, 12, dt);

      if (this.playerEmojiTimer > 0 && this.playerEmoji) {
        this.playerEmojiTimer = Math.max(0, this.playerEmojiTimer - dt);
        const p = 1 - this.playerEmojiTimer / 1.6;
        if (this.playerEmoji === 'wave') {
          bodyGroup.position.y = Math.abs(Math.sin(p * Math.PI * 3)) * 0.1;
          rightArm.rotation.x = -2.5;
          rightArm.rotation.z = -0.35 + Math.sin(p * Math.PI * 10) * 0.4;
          leftArm.rotation.x = -1.1;
          headGroup.rotation.z = Math.sin(p * Math.PI * 4) * 0.1;
        } else if (this.playerEmoji === 'laugh') {
          bodyGroup.position.y = Math.abs(Math.sin(p * Math.PI * 6)) * 0.14;
          bodyGroup.rotation.x = -0.1 + Math.sin(p * Math.PI * 8) * 0.1;
          leftArm.rotation.x = -1.35;
          rightArm.rotation.x = -1.35;
          headGroup.rotation.x = -0.15 + Math.sin(p * Math.PI * 10) * 0.12;
        } else if (this.playerEmoji === 'fire') {
          bodyGroup.position.y = Math.abs(Math.sin(p * Math.PI * 4)) * 0.16;
          leftArm.rotation.x = -2.35;
          rightArm.rotation.x = -2.35;
          leftArm.rotation.z = 0.55;
          rightArm.rotation.z = -0.55;
        } else if (this.playerEmoji === 'thumbs') {
          bodyGroup.position.y = Math.sin(p * Math.PI) * 0.08;
          rightArm.rotation.x = -1.95;
          rightArm.rotation.z = -0.2;
          headGroup.rotation.z = -0.12;
        } else if (this.playerEmoji === 'panic') {
          bodyGroup.rotation.z = Math.sin(p * Math.PI * 14) * 0.12;
          leftArm.rotation.x = -2.7;
          rightArm.rotation.x = -2.7;
          leftArm.rotation.z = 0.45 + Math.sin(p * Math.PI * 12) * 0.25;
          rightArm.rotation.z = -0.45 - Math.sin(p * Math.PI * 12) * 0.25;
        } else {
          // dance
          const beat = Math.sin(p * Math.PI * 8);
          bodyGroup.rotation.y = Math.sin(p * Math.PI * 4) * 0.55;
          bodyGroup.position.y = Math.abs(beat) * 0.15;
          leftArm.rotation.x = beat > 0 ? -2.4 : -0.8;
          rightArm.rotation.x = beat > 0 ? -0.8 : -2.4;
          leftLeg.rotation.x = beat * 0.3;
          rightLeg.rotation.x = -beat * 0.3;
        }
        if (this.playerEmojiTimer <= 0) {
          this.playerEmoji = null;
          bodyGroup.rotation.y = 0;
          bodyGroup.rotation.x = 0;
          bodyGroup.rotation.z = 0;
        }
        return;
      }

      if (this.victoryEmote) {
        this.victoryEmoteTimer += dt;
        const t = this.victoryEmoteTimer;
        if (this.victoryEmote === 'spin_joy') {
          bodyGroup.rotation.y = t * 5.2;
          bodyGroup.position.y = Math.abs(Math.sin(t * 6.5)) * 0.22;
          leftArm.rotation.x = -2.4;
          rightArm.rotation.x = -2.4;
          leftArm.rotation.z = 0.55;
          rightArm.rotation.z = -0.55;
          leftLeg.rotation.x = Math.sin(t * 9) * 0.28;
          rightLeg.rotation.x = -Math.sin(t * 9) * 0.28;
          headGroup.rotation.z = Math.sin(t * 6) * 0.1;
          headGroup.rotation.x = 0;
        } else if (this.victoryEmote === 'wave_cheer') {
          bodyGroup.rotation.y = Math.sin(t * 2.5) * 0.18;
          bodyGroup.position.y = Math.abs(Math.sin(t * 5.2)) * 0.16;
          leftArm.rotation.x = -2.6;
          leftArm.rotation.z = 0.45 + Math.sin(t * 10) * 0.35;
          rightArm.rotation.x = -2.6;
          rightArm.rotation.z = -0.45 - Math.sin(t * 10) * 0.35;
          leftLeg.rotation.x = Math.sin(t * 5.2) * 0.2;
          rightLeg.rotation.x = -Math.sin(t * 5.2) * 0.2;
          headGroup.rotation.z = Math.sin(t * 5) * 0.12;
          headGroup.rotation.x = -0.05;
        } else if (this.victoryEmote === 'dab_pose') {
          bodyGroup.rotation.y = -0.42 + Math.sin(t * 2.2) * 0.12;
          bodyGroup.position.y = Math.abs(Math.sin(t * 3.8)) * 0.08;
          leftArm.rotation.x = -2.25;
          leftArm.rotation.z = -0.85;
          rightArm.rotation.x = -2.35;
          rightArm.rotation.z = -1.15;
          leftLeg.rotation.x = -0.18;
          rightLeg.rotation.x = 0.18;
          headGroup.rotation.x = 0.35;
          headGroup.rotation.z = 0.28;
        } else if (this.victoryEmote === 'jump_disco') {
          const beat = Math.sin(t * 7.5);
          bodyGroup.rotation.y = Math.sin(t * 3.75) * 0.45;
          bodyGroup.position.y = Math.abs(beat) * 0.18;
          rightArm.rotation.x = beat > 0 ? -2.65 : -0.6;
          rightArm.rotation.z = -0.35;
          leftArm.rotation.x = beat > 0 ? -0.6 : -2.65;
          leftArm.rotation.z = 0.35;
          leftLeg.rotation.x = beat * 0.4;
          rightLeg.rotation.x = -beat * 0.4;
          headGroup.rotation.z = beat * 0.15;
          headGroup.rotation.x = 0;
        } else {
          // bow_hero
          const bow = (Math.sin(t * 3.0) * 0.5 + 0.5) * 0.42;
          bodyGroup.rotation.y = 0;
          bodyGroup.position.y = 0;
          bodyGroup.rotation.x = bow;
          leftArm.rotation.x = -0.5;
          rightArm.rotation.x = -1.9 + bow;
          leftArm.rotation.z = 0.25;
          rightArm.rotation.z = -0.3;
          leftLeg.rotation.x = 0;
          rightLeg.rotation.x = 0;
          headGroup.rotation.x = bow * 0.4;
          headGroup.rotation.z = 0;
        }
        return;
      }

      if (this.proximityEmoteTimer > 0 && this.proximityEmote) {
        this.proximityEmoteTimer = Math.max(0, this.proximityEmoteTimer - dt);
        const p = 1 - this.proximityEmoteTimer / 1.45;
        const pulse = Math.sin(p * Math.PI);

        if (this.proximityEmote === 'high_five') {
          const swing = Math.sin(Math.min(1, p * 1.25) * Math.PI);
          bodyGroup.position.y = Math.sin(p * Math.PI) * 0.28;
          bodyGroup.rotation.y = proximityPartnerSide * 0.28 * pulse;
          if (proximityPartnerSide > 0) {
            rightArm.rotation.x = -2.65 * swing - 0.3;
            rightArm.rotation.z = 0.35 * swing;
            leftArm.rotation.x = -0.8;
            leftArm.rotation.z = 0.32;
          } else {
            leftArm.rotation.x = -2.65 * swing - 0.3;
            leftArm.rotation.z = -0.35 * swing;
            rightArm.rotation.x = -0.8;
            rightArm.rotation.z = -0.32;
          }
          leftLeg.rotation.x = -0.24 * pulse;
          rightLeg.rotation.x = 0.24 * pulse;
          headGroup.rotation.z = Math.sin(p * Math.PI * 2) * 0.14;
        } else if (this.proximityEmote === 'pat_back') {
          const patCycle = Math.sin(p * Math.PI * 5);
          bodyGroup.position.y = Math.abs(patCycle) * 0.04;
          bodyGroup.rotation.y = proximityPartnerSide * 0.42 * pulse;
          bodyGroup.rotation.x = 0.08 * pulse;
          if (proximityPartnerSide > 0) {
            rightArm.rotation.x = -1.65 + patCycle * 0.35;
            rightArm.rotation.z = -0.35 - Math.abs(patCycle) * 0.2;
            leftArm.rotation.x = -0.7;
          } else {
            leftArm.rotation.x = -1.65 + patCycle * 0.35;
            leftArm.rotation.z = 0.35 + Math.abs(patCycle) * 0.2;
            rightArm.rotation.x = -0.7;
          }
          headGroup.rotation.x = Math.sin(p * Math.PI * 4) * 0.14;
          headGroup.rotation.z = -proximityPartnerSide * 0.1 * pulse;
        } else if (this.proximityEmote === 'panic_flail') {
          const flail = Math.sin(p * Math.PI * 12);
          bodyGroup.position.y = Math.abs(Math.sin(p * Math.PI * 8)) * 0.18;
          bodyGroup.rotation.z = flail * 0.18;
          bodyGroup.rotation.y = Math.cos(p * Math.PI * 6) * 0.24;
          leftArm.rotation.x = -2.55 + flail * 0.45;
          rightArm.rotation.x = -2.55 - flail * 0.45;
          leftArm.rotation.z = 0.55 + Math.abs(flail) * 0.45;
          rightArm.rotation.z = -0.55 - Math.abs(flail) * 0.45;
          leftLeg.rotation.x = flail * 0.42;
          rightLeg.rotation.x = -flail * 0.42;
          headGroup.rotation.z = -flail * 0.22;
        } else if (this.proximityEmote === 'chest_bump') {
          bodyGroup.position.y = Math.sin(p * Math.PI) * 0.3;
          bodyGroup.rotation.z = proximityPartnerSide * 0.24 * pulse;
          bodyGroup.rotation.y = proximityPartnerSide * 0.35 * pulse;
          leftArm.rotation.x = -2.2 * pulse;
          rightArm.rotation.x = -2.2 * pulse;
          leftArm.rotation.z = 0.45 * pulse;
          rightArm.rotation.z = -0.45 * pulse;
          leftLeg.rotation.x = -0.3 * pulse;
          rightLeg.rotation.x = 0.25 * pulse;
          headGroup.rotation.z = -proximityPartnerSide * 0.14 * pulse;
        } else if (this.proximityEmote === 'sync_salute') {
          bodyGroup.position.y = pulse * 0.08;
          bodyGroup.rotation.x = 0.08 * pulse;
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -2.55, 18, dt);
          rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, 0.32, 18, dt);
          leftArm.rotation.x = -0.4;
          leftArm.rotation.z = 0.15;
          headGroup.rotation.x = -0.06 * pulse;
        } else if (this.proximityEmote === 'spin_hug') {
          bodyGroup.rotation.y = p * Math.PI * 2 * proximityPartnerSide;
          bodyGroup.position.y = Math.abs(Math.sin(p * Math.PI * 2)) * 0.16;
          leftArm.rotation.x = -1.6;
          rightArm.rotation.x = -1.6;
          leftArm.rotation.z = 0.75 * pulse;
          rightArm.rotation.z = -0.75 * pulse;
          headGroup.rotation.z = Math.sin(p * Math.PI * 4) * 0.12;
        } else {
          // power_flex
          bodyGroup.position.y = Math.abs(Math.sin(p * Math.PI * 2)) * 0.1;
          bodyGroup.rotation.y = Math.sin(p * Math.PI * 2) * 0.22;
          leftArm.rotation.x = -2.1;
          rightArm.rotation.x = -2.1;
          leftArm.rotation.z = 0.95;
          rightArm.rotation.z = -0.95;
          headGroup.rotation.x = -0.1 * pulse;
        }

        if (this.proximityEmoteTimer <= 0) {
          this.proximityEmote = null;
          bodyGroup.rotation.z = 0;
        }
        return;
      }

      bodyGroup.rotation.y = THREE.MathUtils.damp(bodyGroup.rotation.y, 0, 12, dt);
      bodyGroup.rotation.x = THREE.MathUtils.damp(bodyGroup.rotation.x, 0, 12, dt);
      bodyGroup.rotation.z = THREE.MathUtils.damp(bodyGroup.rotation.z, 0, 12, dt);

      if (this.highFiveTimer > 0) {
        this.highFiveTimer = Math.max(0, this.highFiveTimer - dt);
        const progress = 1 - this.highFiveTimer / 1.15;
        const hop = Math.sin(progress * Math.PI) * 0.24;
        bodyGroup.position.y = hop;
        leftLeg.rotation.x = -0.25 * Math.sin(progress * Math.PI);
        rightLeg.rotation.x = 0.25 * Math.sin(progress * Math.PI);

        // Raise high-five arm high & inward toward partner
        const swing = Math.sin(Math.min(1, progress * 1.3) * Math.PI);
        if (highFiveArmSide === 1) {
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -2.55 * swing - 0.5, 22, dt);
          rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, 0.35 * swing, 18, dt);
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.85, 14, dt);
          leftArm.rotation.z = 0.35;
        } else {
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -2.55 * swing - 0.5, 22, dt);
          leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, -0.35 * swing, 18, dt);
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.85, 14, dt);
          rightArm.rotation.z = -0.35;
        }
        headGroup.rotation.z = Math.sin(progress * Math.PI * 2) * 0.14;
        headGroup.rotation.x = -0.08 * swing;
        return;
      }

      const walkAmp = Math.min(1, speed / 3.8);
      const isStationaryIdle =
        grounded &&
        speed < 0.22 &&
        !isBracing &&
        !poseFlags?.hanging &&
        !poseFlags?.pulling;

      if (isStationaryIdle) {
        idleAccum += dt;
        if (idleBehavior === 'none' && idleAccum >= nextIdleThreshold) {
          const choices: IdleBehaviorState[] = ['wipe_sweat', 'adjust_clothes', 'look_around'];
          let pick = Math.floor(Math.random() * choices.length);
          if (pick === lastIdlePickIdx) pick = (pick + 1) % choices.length;
          lastIdlePickIdx = pick;
          idleBehavior = choices[pick];
          idleBehaviorDuration = 2.15 + Math.random() * 0.55;
          idleBehaviorTimer = idleBehaviorDuration;
        }
      } else {
        idleAccum = 0;
        idleBehavior = 'none';
        idleBehaviorTimer = 0;
      }

      if (idleBehavior !== 'none' && idleBehaviorTimer > 0) {
        idleBehaviorTimer = Math.max(0, idleBehaviorTimer - dt);
        const p = 1 - idleBehaviorTimer / Math.max(0.1, idleBehaviorDuration);
        const env = Math.sin(p * Math.PI);

        leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0, 10, dt);
        rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, 0, 10, dt);

        if (idleBehavior === 'wipe_sweat') {
          const wipeOsc = Math.sin(p * Math.PI * 5);
          bodyGroup.position.y = THREE.MathUtils.damp(bodyGroup.position.y, -0.025 * env, 10, dt);
          bodyGroup.rotation.x = THREE.MathUtils.damp(bodyGroup.rotation.x, 0.09 * env, 10, dt);
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -2.35 * env, 14, dt);
          rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, 0.42 + wipeOsc * 0.28, 16, dt);
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.25, 10, dt);
          leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, 0.24, 10, dt);
          headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, -0.14 * env, 10, dt);
          headGroup.rotation.z = THREE.MathUtils.damp(headGroup.rotation.z, 0.1 * env, 10, dt);
          headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, 0.08 * env, 10, dt);
        } else if (idleBehavior === 'adjust_clothes') {
          const patOsc = Math.sin(p * Math.PI * 6);
          bodyGroup.position.y = THREE.MathUtils.damp(bodyGroup.position.y, Math.abs(patOsc) * 0.022, 12, dt);
          bodyGroup.rotation.y = THREE.MathUtils.damp(bodyGroup.rotation.y, patOsc * 0.08, 12, dt);
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -1.08 + patOsc * 0.18, 14, dt);
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -1.08 - patOsc * 0.18, 14, dt);
          leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, -0.26, 14, dt);
          rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, 0.26, 14, dt);
          headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, 0.18 * env, 12, dt);
          headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, patOsc * 0.08, 12, dt);
        } else {
          // look_around
          const scanYaw = Math.sin(p * Math.PI * 2) * 0.56;
          bodyGroup.position.y = THREE.MathUtils.damp(bodyGroup.position.y, Math.sin(elapsed * 2.5) * 0.015, 8, dt);
          bodyGroup.rotation.z = THREE.MathUtils.damp(bodyGroup.rotation.z, Math.sin(p * Math.PI * 2) * 0.05, 8, dt);
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.35, 10, dt);
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.35, 10, dt);
          leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, 0.18, 10, dt);
          rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, -0.18, 10, dt);
          headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, scanYaw, 10, dt);
          headGroup.rotation.z = THREE.MathUtils.damp(headGroup.rotation.z, -scanYaw * 0.18, 10, dt);
          headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, -0.05 * env, 10, dt);
        }

        if (idleBehaviorTimer <= 0) {
          idleBehavior = 'none';
          idleAccum = 0;
          nextIdleThreshold = 2.8 + Math.random() * 1.8;
        }
        return;
      }

      headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, 0, 10, dt);

      // Cargo-Weight Visual Indicator: shifts gait speed, squat crouch, torso lean, and foot-plant pressure
      const walkFreq = THREE.MathUtils.clamp(11.4 / Math.pow(Math.max(0.45, cargoWeight), 0.42), 7.8, 13.8);
      const stride = Math.sin(elapsed * walkFreq) * (0.54 + Math.max(0, cargoWeight - 1) * 0.08) * walkAmp;
      const weightSquat = Math.max(0, cargoWeight - 0.82) * 0.068;
      const fragileCareLean = isFragile ? 0.06 * walkAmp : 0;

      if (!grounded) {
        leftLeg.rotation.x = -0.35;
        rightLeg.rotation.x = 0.25;
        bodyGroup.position.y = THREE.MathUtils.damp(bodyGroup.position.y, 0.05, 10, dt);
        shadowPlane.scale.setScalar(0.84);
        (shadowPlane.material as THREE.MeshBasicMaterial).opacity = 0.42;
      } else {
        leftLeg.rotation.x = stride;
        rightLeg.rotation.x = -stride;
        const stepImpact = Math.abs(Math.cos(elapsed * walkFreq));
        const bounce = isBracing
          ? -0.06 - weightSquat * 0.65
          : Math.abs(Math.sin(elapsed * walkFreq)) * (isFragile ? 0.028 : 0.045) * walkAmp - weightSquat * (0.4 + 0.6 * walkAmp);
        bodyGroup.position.y = THREE.MathUtils.damp(bodyGroup.position.y, bounce, 14, dt);
        bodyGroup.rotation.x = THREE.MathUtils.damp(
          bodyGroup.rotation.x,
          Math.min(0.24, Math.max(0, cargoWeight - 0.72) * 0.14) * walkAmp + fragileCareLean,
          10,
          dt,
        );

        // Foot-planting pressure feedback on contact shadow disc
        const pressure = 0.94 + Math.max(0, cargoWeight - 0.8) * 0.16 + stepImpact * 0.12 * walkAmp;
        shadowPlane.scale.setScalar(pressure);
        (shadowPlane.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(
          0.68 + Math.max(0, cargoWeight - 0.8) * 0.18 + stepImpact * 0.08 * walkAmp,
          0.55,
          0.95,
        );
      }

      // Arms adjust carry grip height & strain tension based on cargo weight/fragility
      const heavyGripOffset = Math.max(0, cargoWeight - 0.9) * 0.14;
      const targetArmX = isBracing
        ? -1.42 - heavyGripOffset * 0.5
        : -1.16 - heavyGripOffset + Math.sin(elapsed * walkFreq) * 0.06 * walkAmp;
      leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, targetArmX, 12, dt);
      rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, targetArmX, 12, dt);
      const armSpread = 0.16 + (isFragile ? 0.06 : 0);
      leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, armSpread, 12, dt);
      rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, -armSpread, 12, dt);

      headGroup.rotation.z = THREE.MathUtils.damp(
        headGroup.rotation.z,
        Math.sin(elapsed * (walkFreq * 0.5)) * 0.03 * walkAmp,
        12,
        dt,
      );
      headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, isBracing ? 0.1 : fragileCareLean * 0.5, 12, dt);
    },

    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      faceTexture.dispose();
      irisTex.dispose();
      badgeTex?.dispose();
      shirtPatternTex?.dispose();
      pingTex.dispose();
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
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

  return rig;
}
