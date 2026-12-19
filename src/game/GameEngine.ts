import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type {
  AvatarConfig,
  CameraPreset,
  CargoModifierId,
  CargoSkinId,
  CargoType,
  GhostFrame,
  GhostRecording,
  HighFiveEvent,
  HudTelemetry,
  MatchOutcome,
  PingEvent,
  PlayerEmojiEvent,
  PlayerEmojiId,
  PlayerInputState,
  PlayerSlot,
  ProximityEmoteEvent,
  ProximityEmoteId,
  QualityTier,
  RandomWeatherEvent,
  RouteSegmentStat,
  RouteThemeId,
  VictoryEmoteEvent,
  VictoryEmoteId,
  WeatherStage,
  WeatherStatus,
} from '../types/game';
import { ROUTE_CONFIGS, DEFAULT_AVATAR_P1, DEFAULT_AVATAR_P2, DEFAULT_AVATARS } from '../data/routes';
import { PLAYER_EMOJIS, PROXIMITY_EMOTES } from '../data/skins';
import { buildChibiCharacter, type ChibiRig } from './chibiBuilder';
import { buildCargoRig, createCargoTrailSystem, type CargoRig, type CargoTrailSystem } from './cargoBuilder';
import { buildRouteWorld, type GeneratedRoute, type PlatformKind, type SceneCullingStats } from './routeGenerator';
import { CargoPhysicsWorld } from './cargoPhysics';
import { QualityManager, afterDraw } from './qualityManager';
import { addAnimeOutline, getAnimeOutlineMaterial, getToonGradientTexture } from './toonMaterials';
import {
  BiomeTransitionManager,
  DynamicSkyboxManager,
  RandomWeatherController,
  computeTimeOfDaySnapshot,
  getBiomeSequence,
  syncGlobalTimeOfDayRim,
  type SkyDomeHandle,
} from './weatherSystem';
import { soundEngine } from '../audio/soundEngine';
import { hapticEngine } from '../audio/hapticEngine';
import { voiceProximityEngine } from '../audio/voiceChat';
import type { SimPlayerSyncState, SimSyncPacket } from '../net/multiplayerClient';

/**
 * Screen-space Depth + Sobel Color Ink Outline & Cel Saturation Post-Processing Pass.
 * Renders crisp stylized anime ink lines around geometry silhouettes using the composer's depth buffer.
 */
class OutlineCelPass extends Pass {
  private fsQuad: FullScreenQuad;
  public uniforms: {
    tDiffuse: { value: THREE.Texture | null };
    tDepth: { value: THREE.Texture | null };
    uHasDepth: { value: number };
    uResolution: { value: THREE.Vector2 };
    uCameraNear: { value: number };
    uCameraFar: { value: number };
    uEdgeStrength: { value: number };
    uVibrance: { value: number };
  };

  constructor(camera: THREE.PerspectiveCamera, width: number, height: number) {
    super();
    this.needsSwap = true;

    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      uHasDepth: { value: 1 },
      uResolution: { value: new THREE.Vector2(Math.max(1, width), Math.max(1, height)) },
      uCameraNear: { value: camera.near },
      uCameraFar: { value: camera.far },
      uEdgeStrength: { value: 0.72 },
      uVibrance: { value: 1.2 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <packing>
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform float uHasDepth;
        uniform vec2 uResolution;
        uniform float uCameraNear;
        uniform float uCameraFar;
        uniform float uEdgeStrength;
        uniform float uVibrance;
        varying vec2 vUv;

        float sampleLuma(vec2 uv) {
          vec3 c = texture2D(tDiffuse, uv).rgb;
          return dot(c, vec3(0.299, 0.587, 0.114));
        }

        float readLinearDepth(vec2 uv) {
          float fragCoordZ = texture2D(tDepth, uv).x;
          float viewZ = perspectiveDepthToViewZ(fragCoordZ, uCameraNear, uCameraFar);
          return viewZToOrthographicDepth(viewZ, uCameraNear, uCameraFar);
        }

        void main() {
          vec2 texel = 1.0 / max(uResolution, vec2(1.0));
          vec4 baseSample = texture2D(tDiffuse, vUv);
          vec3 col = baseSample.rgb;

          // 1. Color Sobel edge
          float tl = sampleLuma(vUv + vec2(-texel.x,  texel.y));
          float tc = sampleLuma(vUv + vec2( 0.0,      texel.y));
          float tr = sampleLuma(vUv + vec2( texel.x,  texel.y));
          float ml = sampleLuma(vUv + vec2(-texel.x,  0.0));
          float mr = sampleLuma(vUv + vec2( texel.x,  0.0));
          float bl = sampleLuma(vUv + vec2(-texel.x, -texel.y));
          float bc = sampleLuma(vUv + vec2( 0.0,     -texel.y));
          float br = sampleLuma(vUv + vec2( texel.x, -texel.y));

          float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
          float gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
          float colorEdge = smoothstep(0.18, 0.45, sqrt(gx * gx + gy * gy));

          // 2. Depth discontinuity silhouette ink edge
          float depthEdge = 0.0;
          if (uHasDepth > 0.5) {
            float dc = readLinearDepth(vUv);
            float d1 = abs(dc - readLinearDepth(vUv + vec2( texel.x,  0.0)));
            float d2 = abs(dc - readLinearDepth(vUv + vec2(-texel.x,  0.0)));
            float d3 = abs(dc - readLinearDepth(vUv + vec2( 0.0,      texel.y)));
            float d4 = abs(dc - readLinearDepth(vUv + vec2( 0.0,     -texel.y)));
            float maxDiff = max(max(d1, d2), max(d3, d4));
            // Ignore sky far plane
            float skyFade = 1.0 - smoothstep(0.82, 0.995, dc);
            depthEdge = smoothstep(0.0045, 0.022, maxDiff) * skyFade;
          }

          float inkMask = clamp(max(depthEdge * 0.95, colorEdge * 0.55) * uEdgeStrength, 0.0, 0.88);

          // 3. Bright anime cel tonal stepping + vibrance lift
          float lum = dot(col, vec3(0.299, 0.587, 0.114));
          float steppedLum = mix(lum, floor(lum * 8.0 + 0.38) / 8.0, 0.22);
          vec3 celCol = col * (steppedLum / max(lum, 0.0001));
          vec3 satCol = mix(vec3(steppedLum), celCol, uVibrance);

          // Warm bright lift + stylized dark-indigo anime ink edge
          vec3 finalCol = mix(satCol * 1.05, vec3(0.095, 0.075, 0.175), inkMask);
          gl_FragColor = vec4(max(finalCol, vec3(0.0)), baseSample.a);
        }
      `,
    });

    this.fsQuad = new FullScreenQuad(mat);
  }

  public setSize(width: number, height: number): void {
    this.uniforms.uResolution.value.set(Math.max(1, width), Math.max(1, height));
  }

  public render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    if (readBuffer.depthTexture) {
      this.uniforms.tDepth.value = readBuffer.depthTexture;
      this.uniforms.uHasDepth.value = 1;
    } else {
      this.uniforms.tDepth.value = null;
      this.uniforms.uHasDepth.value = 0;
    }

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
    }
    this.fsQuad.render(renderer);
  }

  public dispose(): void {
    this.fsQuad.material.dispose();
    this.fsQuad.dispose();
  }
}

/**
 * Specialized Anime Bloom Post-Processing Pass.
 * Uses a half-resolution separable 9-tap Gaussian blur kernel strictly on high-brightness pixels
 * so fantasy highlights glow ethereally while keeping cel-shaded ink outlines razor-sharp.
 */
class AnimeBloomPass extends Pass {
  private rtBright: THREE.WebGLRenderTarget;
  private rtBlur: THREE.WebGLRenderTarget;
  private extractQuad: FullScreenQuad;
  private blurQuad: FullScreenQuad;
  private compQuad: FullScreenQuad;
  private extractMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;

  constructor(width: number, height: number) {
    super();
    this.needsSwap = true;

    const hw = Math.max(1, Math.floor(width * 0.5));
    const hh = Math.max(1, Math.floor(height * 0.5));
    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.rtBright = new THREE.WebGLRenderTarget(hw, hh, rtOpts);
    this.rtBlur = new THREE.WebGLRenderTarget(hw, hh, rtOpts);

    const fsVert = /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `;

    this.extractMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: 0.74 },
        uKnee: { value: 0.22 },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: fsVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float uThreshold;
        uniform float uKnee;
        varying vec2 vUv;

        void main() {
          vec3 col = texture2D(tDiffuse, vUv).rgb;
          float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          float rq = clamp(lum - uThreshold + uKnee, 0.0, 2.0 * uKnee);
          rq = (rq * rq) / (4.0 * uKnee + 0.0001);
          float weight = max(rq, lum - uThreshold) / max(lum, 0.0001);
          // Suppress dark ink edges & shadow creases completely
          float edgeGuard = smoothstep(0.32, 0.62, lum);
          gl_FragColor = vec4(col * clamp(weight, 0.0, 1.45) * edgeGuard, 1.0);
        }
      `,
    });

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uDirection: { value: new THREE.Vector2(1, 0) },
        uTexelSize: { value: new THREE.Vector2(1 / hw, 1 / hh) },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: fsVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec2 uDirection;
        uniform vec2 uTexelSize;
        varying vec2 vUv;

        void main() {
          vec2 stepUv = uDirection * uTexelSize * 1.45;
          vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.2270270270;
          sum += texture2D(tDiffuse, vUv + stepUv * 1.0).rgb * 0.1945945946;
          sum += texture2D(tDiffuse, vUv - stepUv * 1.0).rgb * 0.1945945946;
          sum += texture2D(tDiffuse, vUv + stepUv * 2.0).rgb * 0.1216216216;
          sum += texture2D(tDiffuse, vUv - stepUv * 2.0).rgb * 0.1216216216;
          sum += texture2D(tDiffuse, vUv + stepUv * 3.0).rgb * 0.0540540541;
          sum += texture2D(tDiffuse, vUv - stepUv * 3.0).rgb * 0.0540540541;
          sum += texture2D(tDiffuse, vUv + stepUv * 4.0).rgb * 0.0162162162;
          sum += texture2D(tDiffuse, vUv - stepUv * 4.0).rgb * 0.0162162162;
          gl_FragColor = vec4(sum, 1.0);
        }
      `,
    });

    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tBloom: { value: this.rtBright.texture },
        uStrength: { value: 0.36 },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: fsVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform sampler2D tBloom;
        uniform float uStrength;
        varying vec2 vUv;

        void main() {
          vec4 baseSample = texture2D(tDiffuse, vUv);
          vec3 base = baseSample.rgb;
          vec3 bloom = texture2D(tBloom, vUv).rgb;
          float baseLum = dot(base, vec3(0.2126, 0.7152, 0.0722));
          // Protect crisp dark anime ink outlines from bloom wash-out
          float inkPreserve = smoothstep(0.16, 0.38, baseLum);
          vec3 added = bloom * uStrength * mix(0.28, 1.0, inkPreserve);
          // Soft screen-hybrid blend keeps fantasy colors luminous without harsh clipping
          vec3 outCol = base + added * (1.0 - base * 0.25);
          gl_FragColor = vec4(outCol, baseSample.a);
        }
      `,
    });

    this.extractQuad = new FullScreenQuad(this.extractMat);
    this.blurQuad = new FullScreenQuad(this.blurMat);
    this.compQuad = new FullScreenQuad(this.compMat);
  }

  public setStrength(strength: number, threshold = 0.74): void {
    this.compMat.uniforms.uStrength.value = strength;
    this.extractMat.uniforms.uThreshold.value = threshold;
  }

  public setSize(width: number, height: number): void {
    const hw = Math.max(1, Math.floor(width * 0.5));
    const hh = Math.max(1, Math.floor(height * 0.5));
    this.rtBright.setSize(hw, hh);
    this.rtBlur.setSize(hw, hh);
    this.blurMat.uniforms.uTexelSize.value.set(1 / hw, 1 / hh);
  }

  public render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    // 1. Extract high-brightness highlights into half-res rtBright
    this.extractMat.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.rtBright);
    renderer.clear();
    this.extractQuad.render(renderer);

    // 2. Separable Gaussian horizontal blur: rtBright -> rtBlur
    this.blurMat.uniforms.tDiffuse.value = this.rtBright.texture;
    this.blurMat.uniforms.uDirection.value.set(1, 0);
    renderer.setRenderTarget(this.rtBlur);
    renderer.clear();
    this.blurQuad.render(renderer);

    // 3. Separable Gaussian vertical blur: rtBlur -> rtBright
    this.blurMat.uniforms.tDiffuse.value = this.rtBlur.texture;
    this.blurMat.uniforms.uDirection.value.set(0, 1);
    renderer.setRenderTarget(this.rtBright);
    renderer.clear();
    this.blurQuad.render(renderer);

    // 4. Composite bloom onto crisp cel-shaded render
    this.compMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.compMat.uniforms.tBloom.value = this.rtBright.texture;
    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
    }
    this.compQuad.render(renderer);
  }

  public dispose(): void {
    this.rtBright.dispose();
    this.rtBlur.dispose();
    this.extractMat.dispose();
    this.blurMat.dispose();
    this.compMat.dispose();
    this.extractQuad.dispose();
    this.blurQuad.dispose();
    this.compQuad.dispose();
  }
}

/**
 * Post-processing Damage Feedback Pass.
 * Triggers temporary desaturation, screen-edge shakes / subtle RGB chromatic split,
 * and crimson edge warning vignette when cargo integrity drops or crosses damage thresholds.
 */
class DamageFeedbackPass extends Pass {
  private fsQuad: FullScreenQuad;
  public uniforms: {
    tDiffuse: { value: THREE.Texture | null };
    uDesaturate: { value: number };
    uEdgeShake: { value: number };
    uVignette: { value: number };
    uTime: { value: number };
  };

  constructor() {
    super();
    this.needsSwap = true;
    this.enabled = false;

    this.uniforms = {
      tDiffuse: { value: null },
      uDesaturate: { value: 0 },
      uEdgeShake: { value: 0 },
      uVignette: { value: 0 },
      uTime: { value: 0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float uDesaturate;
        uniform float uEdgeShake;
        uniform float uVignette;
        uniform float uTime;
        varying vec2 vUv;

        void main() {
          vec2 centered = vUv - 0.5;
          float radial = length(centered) * 1.41421356;
          float edgeMask = smoothstep(0.32, 0.98, radial);

          vec2 shakeOffset = vec2(
            sin(uTime * 54.0 + vUv.y * 12.0),
            cos(uTime * 47.0 + vUv.x * 11.0)
          ) * (0.0095 * uEdgeShake * edgeMask);

          vec2 sampleUv = clamp(vUv + shakeOffset, vec2(0.001), vec2(0.999));
          float chromaShift = 0.0065 * uEdgeShake * edgeMask;

          vec4 baseSample = texture2D(tDiffuse, sampleUv);
          vec3 col = baseSample.rgb;
          if (chromaShift > 0.0003) {
            vec2 dir = length(centered) > 0.001 ? normalize(centered) : vec2(1.0, 0.0);
            float r = texture2D(tDiffuse, clamp(sampleUv + dir * chromaShift, vec2(0.001), vec2(0.999))).r;
            float b = texture2D(tDiffuse, clamp(sampleUv - dir * chromaShift, vec2(0.001), vec2(0.999))).b;
            col.r = mix(col.r, r, 0.78);
            col.b = mix(col.b, b, 0.78);
          }

          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(col, vec3(luma), clamp(uDesaturate, 0.0, 0.78));

          float vigMask = smoothstep(0.42, 1.02, radial) * clamp(uVignette, 0.0, 0.92);
          col = mix(col, vec3(0.86, 0.08, 0.14), vigMask * 0.58);

          gl_FragColor = vec4(max(col, vec3(0.0)), baseSample.a);
        }
      `,
    });

    this.fsQuad = new FullScreenQuad(mat);
  }

  public setParams(desat: number, edgeShake: number, vignette: number, time: number): void {
    this.uniforms.uDesaturate.value = desat;
    this.uniforms.uEdgeShake.value = edgeShake;
    this.uniforms.uVignette.value = vignette;
    this.uniforms.uTime.value = time;
    this.enabled = desat > 0.004 || edgeShake > 0.004 || vignette > 0.004;
  }

  public render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
    }
    this.fsQuad.render(renderer);
  }

  public dispose(): void {
    this.fsQuad.material.dispose();
    this.fsQuad.dispose();
  }
}

/**
 * Procedural Camera-Shake Controller driven by cargo stressRatio, terrain surface types,
 * landing impacts, and slip impulses (zero allocations per frame, zero camera drift).
 */
class CameraShakeController {
  private trauma = 0;
  private impulseFreq = 26;
  private phase = 0;
  public offsetX = 0;
  public offsetY = 0;
  public offsetRoll = 0;

  public reset(): void {
    this.trauma = 0;
    this.impulseFreq = 26;
    this.phase = 0;
    this.offsetX = 0;
    this.offsetY = 0;
    this.offsetRoll = 0;
  }

  public addImpulse(amount: number, freq = 28): void {
    this.trauma = Math.min(1.0, this.trauma + amount);
    this.impulseFreq = freq;
  }

  public update(
    dt: number,
    ctx: {
      stressRatio: number;
      integrity: number;
      surfaceKind: PlatformKind | null;
      playerSpeed: number;
      grounded: boolean;
      landingImpact: number;
      slipImpulse: number;
      isHanging: boolean;
    },
  ): void {
    this.phase += dt;

    if (ctx.landingImpact > 2.2) {
      this.addImpulse(Math.min(0.45, (ctx.landingImpact - 1.8) * 0.045), 24);
    }
    if (ctx.slipImpulse > 0.05) {
      this.addImpulse(ctx.slipImpulse * 0.28, 32);
    }

    // 1. Cargo stressRatio tactile tremor (ramps strongly near breaking)
    const stressNorm = THREE.MathUtils.clamp((ctx.stressRatio - 0.44) / 0.56, 0, 1.2);
    const stressAmp = stressNorm * stressNorm * 0.075;
    const lowIntegrityPulse =
      ctx.integrity < 26 ? ((26 - ctx.integrity) / 26) * 0.018 * (0.6 + 0.4 * Math.sin(this.phase * 14)) : 0;

    // 2. Surface-type procedural feedback while moving across terrain
    let surfaceAmp = 0;
    let surfaceFreq = 20;
    const speedNorm = ctx.grounded ? THREE.MathUtils.clamp(ctx.playerSpeed / 4.5, 0, 1.1) : 0;
    if (speedNorm > 0.08 && ctx.surfaceKind) {
      switch (ctx.surfaceKind) {
        case 'fragile':
          surfaceAmp = 0.032 * (0.45 + speedNorm * 0.65);
          surfaceFreq = 38;
          break;
        case 'stone_pillar':
        case 'rock_step':
        case 'stairs':
          surfaceAmp = 0.019 * speedNorm;
          surfaceFreq = 22;
          break;
        case 'winding_ridge':
        case 'narrow_beam':
        case 'seesaw':
        case 'slide':
        case 'roller_beam':
          surfaceAmp = 0.015 * speedNorm;
          surfaceFreq = 16;
          break;
        case 'rune':
          surfaceAmp = 0.014 * (0.4 + speedNorm * 0.6);
          surfaceFreq = 26;
          break;
        case 'bounce':
          surfaceAmp = 0.022 * speedNorm;
          surfaceFreq = 18;
          break;
        case 'ice':
        case 'puddle':
          surfaceAmp = 0.004 * speedNorm;
          surfaceFreq = 12;
          break;
        default:
          surfaceAmp = 0.006 * speedNorm;
          surfaceFreq = 14;
      }
    }

    const hangAmp = ctx.isHanging ? 0.016 : 0;
    const traumaAmp = this.trauma * this.trauma * 0.26;
    this.trauma *= Math.exp(-5.6 * dt);

    const t = this.phase;
    const totalX =
      Math.sin(t * this.impulseFreq) * traumaAmp +
      Math.sin(t * 41.0 + 1.3) * (stressAmp + lowIntegrityPulse + hangAmp) +
      Math.sin(t * surfaceFreq) * surfaceAmp;
    const totalY =
      Math.cos(t * (this.impulseFreq * 1.17) + 0.7) * traumaAmp * 0.9 +
      Math.cos(t * 35.5 + 2.1) * (stressAmp + lowIntegrityPulse) * 0.85 +
      Math.abs(Math.sin(t * (surfaceFreq * 0.55))) * surfaceAmp * 0.9;
    const totalRoll =
      Math.sin(t * (this.impulseFreq * 0.82) + 0.4) * traumaAmp * 0.045 +
      Math.sin(t * 27.0) * stressAmp * 0.04;

    this.offsetX = totalX;
    this.offsetY = totalY;
    this.offsetRoll = totalRoll;
  }
}

export interface SquadLobbyMemberSpec {
  slot: PlayerSlot;
  playerId?: string;
  name: string;
  avatar: AvatarConfig;
  ready?: boolean;
}

export interface SessionRosterMember {
  slot: PlayerSlot;
  playerId: string;
  name: string;
  avatar: AvatarConfig;
}

// Pre-allocated math helpers (zero GC inside render loop)
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camBasePos = new THREE.Vector3(0, 3.45, 7.6);
const _occPos = new THREE.Vector3();
const _ghostVec = { x: 0, y: 0, z: 0 };
const _cullProjMat = new THREE.Matrix4();
const _cullFrustum = new THREE.Frustum();
const _camForwardVec = new THREE.Vector3();
const _lastCullCamPos = new THREE.Vector3(1e9, 1e9, 1e9);
const _lastCullCamQuat = new THREE.Quaternion();

export interface EngineCallbacks {
  onTelemetry: (telemetry: HudTelemetry) => void;
  onOutcome: (outcome: MatchOutcome) => void;
  onSendInput?: (input: PlayerInputState) => void;
  onSendSimSync?: (packet: SimSyncPacket) => void;
  onSendHighFive?: (ev: HighFiveEvent) => void;
  onSendVictoryEmote?: (ev: VictoryEmoteEvent) => void;
  onSendProximityEmote?: (ev: ProximityEmoteEvent) => void;
  onSendPlayerEmoji?: (ev: PlayerEmojiEvent) => void;
}

export class GameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private outlineCelPass: OutlineCelPass | null = null;
  private animeBloomPass: AnimeBloomPass | null = null;
  private damageFeedbackPass: DamageFeedbackPass | null = null;
  private depthTex1: THREE.DepthTexture | null = null;
  private depthTex2: THREE.DepthTexture | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private quality: QualityManager;
  private callbacks: EngineCallbacks;

  private playerRigs = new Map<PlayerSlot, ChibiRig>();
  private p1Rig: ChibiRig | null = null;
  private p2Rig: ChibiRig | null = null;
  private activeSlots: PlayerSlot[] = [1, 2];
  private activeRoster: SessionRosterMember[] = [];
  private cargoRig: CargoRig | null = null;
  private cargoTrail: CargoTrailSystem | null = null;
  private routeWorld: GeneratedRoute | null = null;
  private physics: CargoPhysicsWorld | null = null;

  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private skyDomeMesh!: THREE.Mesh;
  private skyboxManager!: DynamicSkyboxManager;
  private skyDomeHandle!: SkyDomeHandle;

  // Dynamic Weather, Biome Transitions & Ghost Run state
  private biomeManager = new BiomeTransitionManager();
  private weatherController = new RandomWeatherController();
  private currentWeatherStatus: WeatherStatus = {
    stage: 'sunny',
    label: 'Cerah',
    alertText: null,
  };
  private currentActiveEvent: RandomWeatherEvent | null = null;
  private currentBiomeId: RouteThemeId = 'autumn';
  private ghostRun: GhostRecording | null = null;
  private ghostFrameProgress: number[] = [];
  private ghostSegmentTimes: number[] | null = null;
  private ghostP1Rig: ChibiRig | null = null;
  private ghostP2Rig: ChibiRig | null = null;
  private ghostCargoRig: CargoRig | null = null;
  private ghostProgressPct = 0;
  private recordedGhostFrames: GhostFrame[] = [];
  private lastGhostSampleTime = -1;
  private lastProximityEmoteMs = 0;
  private wasInIdealRange = false;
  private wasPartnerCrisis = false;
  private syncedPanicStartSec = 0;
  private practiceHangStartSec = -1;
  private cargoModifier: CargoModifierId = 'balanced';
  private comboMultiplier = 1;
  private comboMax = 1;
  private comboProgress = 0;
  private weatherComboActive = false;
  private lastActiveQualitySeen: 'low' | 'medium' | 'high' = 'high';

  private mode: 'diorama' | 'lobby_squad' | 'practice' | 'coop' = 'diorama';
  private lobbyGroup: THREE.Group | null = null;
  private lobbyAnimProps: {
    obj: THREE.Object3D;
    kind: 'npc' | 'cloud' | 'flag';
    baseX: number;
    baseY: number;
    baseZ: number;
    phase: number;
  }[] = [];
  private lobbyDisposableTex: THREE.Texture[] = [];
  private mySlot: PlayerSlot = 1;
  private paused = false;
  private destroyed = false;
  private frameId = 0;
  private clock = new THREE.Clock();
  private engineStartMs = performance.now();
  private lastRenderMs = 0;
  private readonly targetFrameIntervalMs = 15.4;

  // Input & Camera state
  private keysHeld = new Set<string>();
  private touchMove = { x: 0, z: 0 };
  private touchJumpQueued = false;
  private touchJumpHeld = false;
  private touchBracing = false;
  private camYawOffset = 0;
  private camPitchOffset = 0.44;
  private camZoomOffset = 1.0;
  private smoothPathYaw = 0;
  private cinematicMode = false;
  private cinematicActive = false;
  private cinematicBlend = 0;
  private currentBiomeName = 'Lembah Musim Gugur';
  private presetCycleIdx = 0;
  private inputSeq = 0;
  private lastHighFiveMs = 0;

  private remoteInputsBySlot = new Map<PlayerSlot, PlayerInputState>();
  private latestRemoteSim: SimSyncPacket | null = null;

  // Feel & Performance throttling
  private cameraShake = new CameraShakeController();
  private hitstopTimer = 0;
  private lastHudPush = 0;
  private lastNetSend = 0;
  private lastOcclusionCheck = 0;
  private pingMs = 24;
  private partnerConnected = true;

  // Occluded objects tracked to restore opacity
  private fadedMeshes = new Set<THREE.Mesh>();

  // Damage Feedback post-processing & fallback state
  private lastIntegrityForFeedback = 100;
  private damageImpactPulse = 0;
  private damageEdgeShake = 0;
  private damageDesatSmooth = 0;
  private damageVignetteSmooth = 0;
  private damageVignetteEl: HTMLDivElement | null = null;

  // Frustum Culling, Terrain Occlusion & LOD management state
  private lastCullCheckMs = 0;
  private lastCullTier: 'low' | 'medium' | 'high' = 'high';
  private cullStats: SceneCullingStats = {
    visiblePlatforms: 0,
    totalPlatforms: 0,
    visibleObstacles: 0,
    totalObstacles: 0,
    visibleInstances: 0,
    totalInstances: 0,
    occludedCount: 0,
  };

  // Hidden Collision & Physics Dev Overlay (toggled via F9 or Shift+~)
  private devOverlayEnabled = false;
  private devDebugGroup = new THREE.Group();
  private devCargoWire!: THREE.LineSegments;
  private devCargoWireMat!: THREE.LineBasicMaterial;
  private devPlayerWires: { wire: THREE.LineSegments; mat: THREE.LineBasicMaterial }[] = [];
  private devRescueRing!: THREE.LineLoop;
  private devRescueRingMat!: THREE.LineBasicMaterial;
  private devPivotRing!: THREE.LineLoop;
  private devPivotRingMat!: THREE.LineBasicMaterial;
  private devRopeLines: { line: THREE.Line; posAttr: THREE.BufferAttribute; mat: THREE.LineBasicMaterial }[] = [];
  private devPlatPool: THREE.LineSegments[] = [];
  private devObsPool: THREE.LineSegments[] = [];
  private devHudEl: HTMLDivElement | null = null;
  private lastDevHudUpdate = 0;
  private pivotSparkTimer = 0;

  private keyDownHandler: (e: KeyboardEvent) => void;
  private keyUpHandler: (e: KeyboardEvent) => void;
  private blurHandler: () => void;
  private resizeHandler: () => void;
  private wheelHandler: (e: WheelEvent) => void;
  private contextLostHandler: (e: Event) => void;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.quality = new QualityManager();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.quality.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.quality.applyToRenderer(this.renderer);
    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;
    this.renderer.setSize(initW, initH);

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const aspect = initW / Math.max(1, initH);
    this.camera = new THREE.PerspectiveCamera(48, aspect, 0.2, 220);

    // Custom Cel-Shaded Anime Post-Processing with Screen-Space Depth Ink Outline Buffer
    if (!this.quality.isSoftwareGl) {
      const pr = this.renderer.getPixelRatio();
      const rtW = Math.max(1, Math.floor(initW * pr));
      const rtH = Math.max(1, Math.floor(initH * pr));
      this.depthTex1 = new THREE.DepthTexture(rtW, rtH, THREE.UnsignedIntType);
      this.depthTex2 = new THREE.DepthTexture(rtW, rtH, THREE.UnsignedIntType);
      const rt1 = new THREE.WebGLRenderTarget(rtW, rtH, {
        type: THREE.HalfFloatType,
        depthBuffer: true,
        depthTexture: this.depthTex1,
      });
      this.composer = new EffectComposer(this.renderer, rt1);
      this.composer.renderTarget2.depthTexture = this.depthTex2;
      this.composer.setPixelRatio(pr);
      this.composer.setSize(initW, initH);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.outlineCelPass = new OutlineCelPass(this.camera, rtW, rtH);
      this.composer.addPass(this.outlineCelPass);
      this.animeBloomPass = new AnimeBloomPass(rtW, rtH);
      this.composer.addPass(this.animeBloomPass);
      this.damageFeedbackPass = new DamageFeedbackPass();
      this.composer.addPass(this.damageFeedbackPass);
      this.composer.addPass(new OutputPass());
    }

    const dmgVig = document.createElement('div');
    dmgVig.style.cssText =
      'display:none;pointer-events:none;position:fixed;inset:0;z-index:28;opacity:0;box-shadow:inset 0 0 96px rgba(220,38,38,0.88);transition:opacity 80ms linear;';
    this.container.appendChild(dmgVig);
    this.damageVignetteEl = dmgVig;

    this.setupLighting();
    this.setupDevOverlay();
    this.setupDiorama();

    this.keyDownHandler = (e) => {
      if (e.code === 'F9' || (e.shiftKey && e.code === 'Backquote')) {
        e.preventDefault();
        this.toggleDevOverlay();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.repeat) return;
      this.keysHeld.add(e.code);
      if (e.code === 'Space' || e.code === 'KeyK') {
        this.touchJumpQueued = true;
      } else if (e.code === 'KeyF') {
        this.triggerHighFive(true);
      } else if (e.code === 'KeyG') {
        this.triggerProximityEmote('chest_bump', true);
      } else if (e.code === 'KeyV') {
        this.setCinematicMode(!this.cinematicMode);
      } else if (e.code === 'KeyC') {
        const order: CameraPreset[] = ['follow', 'side', 'top', 'front'];
        this.presetCycleIdx = (this.presetCycleIdx + 1) % order.length;
        this.setCameraPreset(order[this.presetCycleIdx]);
      } else if (
        this.mode !== 'diorama' &&
        this.mode !== 'lobby_squad' &&
        e.code.startsWith('Digit')
      ) {
        const idx = Number(e.code.slice(5)) - 1;
        if (idx >= 0 && idx < PLAYER_EMOJIS.length) {
          this.triggerPlayerEmoji(PLAYER_EMOJIS[idx].id, true);
        }
      }
    };
    this.keyUpHandler = (e) => {
      this.keysHeld.delete(e.code);
    };
    this.blurHandler = () => {
      this.keysHeld.clear();
      this.touchMove.x = 0;
      this.touchMove.z = 0;
      this.touchJumpHeld = false;
      this.touchBracing = false;
    };
    this.resizeHandler = () => this.onResize();
    this.wheelHandler = (e) => {
      if (this.mode === 'diorama') return;
      this.adjustCameraZoom(e.deltaY * 0.0008);
    };
    this.contextLostHandler = (e) => {
      e.preventDefault();
    };

    window.addEventListener('keydown', this.keyDownHandler);
    window.addEventListener('keyup', this.keyUpHandler);
    window.addEventListener('blur', this.blurHandler);
    window.addEventListener('resize', this.resizeHandler);
    this.renderer.domElement.addEventListener('wheel', this.wheelHandler, { passive: true });
    this.renderer.domElement.addEventListener('webglcontextlost', this.contextLostHandler);

    if (!this.quality.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.clock.start();
    this.engineStartMs = performance.now();
    this.lastRenderMs = 0;
    this.loop();
  }

  private setupLighting() {
    this.hemiLight = new THREE.HemisphereLight('#e0f2fe', '#7dd3fc', 1.12);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fffbeb', 1.92);
    this.keyLight.position.set(10, 18, 10);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.width = 512;
    this.keyLight.shadow.mapSize.height = 512;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 52;
    const d = 11.5;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0006;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    const rimLight = new THREE.DirectionalLight('#bae6fd', 0.62);
    rimLight.position.set(-10, 8, -16);
    this.scene.add(rimLight);

    // Procedural 6-Biome Texture-Blended Skybox with 3-Layer Multi-Speed Cel Clouds
    this.skyboxManager = new DynamicSkyboxManager();
    this.skyDomeHandle = this.skyboxManager.handle;
    this.skyDomeMesh = new THREE.Mesh(
      new THREE.SphereGeometry(160, 28, 16),
      this.skyboxManager.material,
    );
    this.skyDomeMesh.frustumCulled = false;
    this.scene.add(this.skyDomeMesh);
  }

  private setupDevOverlay() {
    this.devDebugGroup.visible = false;
    this.devDebugGroup.renderOrder = 30;
    this.scene.add(this.devDebugGroup);

    const unitBoxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    const unitCylEdges = new THREE.EdgesGeometry(new THREE.CylinderGeometry(1, 1, 1, 12));

    this.devCargoWireMat = new THREE.LineBasicMaterial({ color: '#fbbf24', depthTest: false, transparent: true, opacity: 0.92 });
    this.devCargoWire = new THREE.LineSegments(unitBoxEdges, this.devCargoWireMat);
    this.devCargoWire.renderOrder = 31;
    this.devDebugGroup.add(this.devCargoWire);

    for (let i = 0; i < 4; i++) {
      const pMat = new THREE.LineBasicMaterial({ color: '#22d3ee', depthTest: false, transparent: true, opacity: 0.92 });
      const pWire = new THREE.LineSegments(unitCylEdges, pMat);
      pWire.renderOrder = 31;
      pWire.visible = false;
      this.devDebugGroup.add(pWire);
      this.devPlayerWires.push({ wire: pWire, mat: pMat });

      const ropePos = new Float32Array(6);
      const ropeGeo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(ropePos, 3);
      ropeGeo.setAttribute('position', posAttr);
      const rMat = new THREE.LineBasicMaterial({ color: '#34d399', depthTest: false, transparent: true, opacity: 0.95 });
      const rLine = new THREE.Line(ropeGeo, rMat);
      rLine.frustumCulled = false;
      rLine.renderOrder = 31;
      rLine.visible = false;
      this.devDebugGroup.add(rLine);
      this.devRopeLines.push({ line: rLine, posAttr, mat: rMat });
    }

    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    this.devRescueRingMat = new THREE.LineBasicMaterial({ color: '#f43f5e', depthTest: false, transparent: true, opacity: 0.95 });
    this.devRescueRing = new THREE.LineLoop(ringGeo, this.devRescueRingMat);
    this.devRescueRing.visible = false;
    this.devRescueRing.renderOrder = 31;
    this.devDebugGroup.add(this.devRescueRing);

    this.devPivotRingMat = new THREE.LineBasicMaterial({ color: '#f97316', depthTest: false, transparent: true, opacity: 0.95 });
    this.devPivotRing = new THREE.LineLoop(ringGeo, this.devPivotRingMat);
    this.devPivotRing.visible = false;
    this.devPivotRing.renderOrder = 31;
    this.devDebugGroup.add(this.devPivotRing);

    const platMat = new THREE.LineBasicMaterial({ color: '#38bdf8', depthTest: true, transparent: true, opacity: 0.48 });
    for (let i = 0; i < 18; i++) {
      const w = new THREE.LineSegments(unitBoxEdges, platMat);
      w.visible = false;
      this.devDebugGroup.add(w);
      this.devPlatPool.push(w);
    }

    const obsMat = new THREE.LineBasicMaterial({ color: '#fb7185', depthTest: false, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 10; i++) {
      const o = new THREE.LineSegments(unitCylEdges, obsMat);
      o.visible = false;
      o.renderOrder = 31;
      this.devDebugGroup.add(o);
      this.devObsPool.push(o);
    }

    const hud = document.createElement('div');
    hud.style.cssText =
      'display:none;position:fixed;left:12px;top:64px;z-index:45;pointer-events:none;background:rgba(7,12,28,0.88);border:1.5px solid #22d3ee;border-radius:10px;padding:8px 10px;color:#e2e8f0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;line-height:1.4;max-width:290px;';
    this.container.appendChild(hud);
    this.devHudEl = hud;
  }

  private toggleDevOverlay() {
    this.devOverlayEnabled = !this.devOverlayEnabled;
    this.devDebugGroup.visible = this.devOverlayEnabled && Boolean(this.physics);
    if (this.devHudEl) {
      this.devHudEl.style.display = this.devOverlayEnabled ? 'block' : 'none';
      if (this.devOverlayEnabled && !this.physics) {
        this.devHudEl.textContent = '[DEV COLLISION OVERLAY ON] Start match to inspect hitboxes.';
      }
    }
  }

  private updateDevOverlay(nowMs: number) {
    if (!this.devOverlayEnabled || !this.physics || !this.routeWorld) {
      this.devDebugGroup.visible = false;
      return;
    }
    this.devDebugGroup.visible = true;

    const { players, cargo, cargoProfile } = this.physics;
    const [cw, ch, cd] = cargoProfile.dimensions;
    const sy = cargo.springOffsetY ?? 0;
    const sp = cargo.springPitch ?? 0;
    const sr = cargo.springRoll ?? 0;

    this.devCargoWire.position.set(cargo.pos.x, cargo.pos.y + sy, cargo.pos.z);
    this.devCargoWire.rotation.set(cargo.tiltPitch + sp, cargo.twistYaw, cargo.tiltRoll + sr);
    this.devCargoWire.scale.set(cw, ch, cd);
    this.devCargoWireMat.color.set(cargo.stressRatio > 0.72 ? '#f43f5e' : '#fbbf24');

    const isRope = cargoProfile.id === 'rope';
    const maxSlack = isRope ? 4.8 : cargoProfile.gripSpan + 1.85;
    let hangingPlayer: (typeof players)[number] | null = null;

    for (let i = 0; i < 4; i++) {
      const pw = this.devPlayerWires[i];
      const rl = this.devRopeLines[i];
      const pl = players[i];
      if (!pl) {
        pw.wire.visible = false;
        rl.line.visible = false;
        continue;
      }
      const hitboxH = pl.isHanging ? 0.95 : 1.05;
      pw.wire.visible = true;
      pw.wire.position.set(pl.pos.x, pl.pos.y + hitboxH * 0.5, pl.pos.z);
      pw.wire.rotation.set(0, pl.yaw, 0);
      pw.wire.scale.set(0.36, hitboxH, 0.36);
      pw.mat.color.set(
        pl.isHanging
          ? '#f43f5e'
          : pl.isPulling || pl.isBracing
            ? '#34d399'
            : pl.grounded
              ? '#22d3ee'
              : '#fb923c',
      );
      if (pl.isHanging) hangingPlayer = pl;

      rl.line.visible = true;
      const arr = rl.posAttr.array as Float32Array;
      arr[0] = pl.pos.x;
      arr[1] = pl.pos.y + 0.84;
      arr[2] = pl.pos.z;
      arr[3] = cargo.pos.x;
      arr[4] = cargo.pos.y + sy;
      arr[5] = cargo.pos.z;
      rl.posAttr.needsUpdate = true;

      const distToCenter = Math.hypot(pl.pos.x - cargo.pos.x, pl.pos.z - cargo.pos.z);
      const tensionFrac = distToCenter / Math.max(0.5, maxSlack * 0.55);
      rl.mat.color.set(tensionFrac > 0.92 ? '#f43f5e' : tensionFrac > 0.72 ? '#fbbf24' : '#34d399');
    }

    if (hangingPlayer) {
      const edgeDist = THREE.MathUtils.clamp(cargoProfile.gripSpan * 0.72, 1.35, 2.25);
      const assistRadius = edgeDist + 2.4;
      this.devRescueRing.visible = true;
      this.devRescueRing.position.set(hangingPlayer.pos.x, hangingPlayer.pos.y + 0.35, hangingPlayer.pos.z);
      this.devRescueRing.scale.set(assistRadius, 1, assistRadius);
    } else {
      this.devRescueRing.visible = false;
    }

    if (this.physics.dynamicPivotPos) {
      const pv = this.physics.dynamicPivotPos;
      this.devPivotRing.visible = true;
      this.devPivotRing.position.set(pv.x, pv.y + 0.08, pv.z);
      this.devPivotRing.scale.set(0.48, 1, 0.48);
    } else {
      this.devPivotRing.visible = false;
    }

    let pIdx = 0;
    for (const p of this.routeWorld.platforms) {
      if (pIdx >= this.devPlatPool.length) break;
      if (!p.active) continue;
      if (Math.abs(p.currX - cargo.pos.x) > 22 || Math.abs(p.currZ - cargo.pos.z) > 22) continue;
      const w = this.devPlatPool[pIdx++];
      w.visible = true;
      w.position.set(p.currX, p.currY - p.height * 0.5, p.currZ);
      w.rotation.set(p.slopeX || 0, p.headingYaw + p.currSpin, p.currRoll, 'YXZ');
      w.scale.set(p.width, p.height, p.depth);
    }
    for (let i = pIdx; i < this.devPlatPool.length; i++) {
      this.devPlatPool[i].visible = false;
    }

    let oIdx = 0;
    for (const obs of this.routeWorld.obstacles) {
      if (oIdx >= this.devObsPool.length) break;
      if (Math.abs(obs.currX - cargo.pos.x) > 22 || Math.abs(obs.currZ - cargo.pos.z) > 22) continue;
      const o = this.devObsPool[oIdx++];
      o.visible = true;
      o.position.set(obs.currX, obs.currY, obs.currZ);
      o.rotation.set(0, obs.currAngle, 0);
      o.scale.set(obs.radius, Math.max(0.6, obs.radius * 2), obs.radius);
    }
    for (let i = oIdx; i < this.devObsPool.length; i++) {
      this.devObsPool[i].visible = false;
    }

    if (this.devHudEl && nowMs - this.lastDevHudUpdate > 90) {
      this.lastDevHudUpdate = nowMs;
      const pairSpan = this.physics.getProximityDist();
      const statesStr = players
        .map(
          (pl) =>
            `P${pl.slot}:${pl.isHanging ? 'HANG' : pl.isResisting ? 'RES' : pl.isPulling ? 'PULL' : pl.grounded ? 'GND' : 'AIR'}`,
        )
        .join(' ');
      this.devHudEl.innerHTML =
        `<div style="color:#22d3ee;font-weight:700">DEV COLLISION OVERLAY (F9)</div>` +
        `<div>FPS: ${this.quality.getFps()} | Span: ${pairSpan.toFixed(2)}m / ${maxSlack.toFixed(2)}m</div>` +
        `<div>Cull: P ${this.cullStats.visiblePlatforms}/${this.cullStats.totalPlatforms} | I ${this.cullStats.visibleInstances}/${this.cullStats.totalInstances} | Occ:${this.cullStats.occludedCount}</div>` +
        `<div>Cargo: (${cargo.pos.x.toFixed(1)}, ${cargo.pos.y.toFixed(1)}, ${cargo.pos.z.toFixed(1)}) Tilt:${(cargo.tiltRoll * 57.3).toFixed(0)}°</div>` +
        `<div>${statesStr}</div>` +
        (hangingPlayer
          ? `<div style="color:#fb7185">Pivot Pull: P${hangingPlayer.slot} (${Math.round(this.physics.rescueProgress * 100)}% | T:${Math.round(this.physics.pivotDragTension * 100)}%)</div>`
          : '');
    }
  }

  private applyGhostMaterial(root: THREE.Object3D) {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = false;
        m.receiveShadow = false;
        const firstMat = Array.isArray(m.material) ? m.material[0] : m.material;
        if (firstMat && firstMat.side === THREE.BackSide) {
          m.visible = false;
          return;
        }
        const cloneMat = (mat: THREE.Material) => {
          const cloned = mat.clone() as THREE.MeshStandardMaterial & THREE.MeshToonMaterial;
          if (cloned.color) {
            cloned.color.set('#38bdf8');
          }
          if ('emissive' in cloned && cloned.emissive) {
            cloned.emissive.set('#0284c7');
            cloned.emissiveIntensity = 0.45;
          }
          cloned.transparent = true;
          cloned.opacity = 0.34;
          cloned.depthWrite = false;
          return cloned;
        };
        if (Array.isArray(m.material)) {
          m.material = m.material.map(cloneMat);
        } else if (m.material) {
          m.material = cloneMat(m.material);
        }
      } else if ((obj as THREE.Sprite).isSprite) {
        obj.visible = false;
      }
    });
  }

  private clearActiveWorld() {
    for (const rig of this.playerRigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.playerRigs.clear();
    this.p1Rig = null;
    this.p2Rig = null;

    if (this.cargoRig) {
      this.scene.remove(this.cargoRig.root);
      this.cargoRig.dispose();
      this.cargoRig = null;
    }
    if (this.cargoTrail) {
      this.scene.remove(this.cargoTrail.mesh);
      this.cargoTrail.dispose();
      this.cargoTrail = null;
    }
    if (this.ghostP1Rig) {
      this.scene.remove(this.ghostP1Rig.root);
      this.ghostP1Rig.dispose();
      this.ghostP1Rig = null;
    }
    if (this.ghostP2Rig) {
      this.scene.remove(this.ghostP2Rig.root);
      this.ghostP2Rig.dispose();
      this.ghostP2Rig = null;
    }
    if (this.ghostCargoRig) {
      this.scene.remove(this.ghostCargoRig.root);
      this.ghostCargoRig.dispose();
      this.ghostCargoRig = null;
    }
    if (this.routeWorld) {
      this.scene.remove(this.routeWorld.group);
      this.routeWorld.dispose();
      this.routeWorld = null;
    }
    if (this.lobbyGroup) {
      const outlineMat = getAnimeOutlineMaterial();
      this.scene.remove(this.lobbyGroup);
      this.lobbyGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          const disposeMat = (mt: THREE.Material) => {
            if (mt !== outlineMat) mt.dispose();
          };
          if (Array.isArray(m.material)) m.material.forEach(disposeMat);
          else if (m.material) disposeMat(m.material);
        } else if ((obj as THREE.Sprite).isSprite) {
          (obj as THREE.Sprite).material?.dispose();
        }
      });
      this.lobbyGroup = null;
    }
    for (const tex of this.lobbyDisposableTex) {
      tex.dispose();
    }
    this.lobbyDisposableTex = [];
    this.lobbyAnimProps = [];
    this.physics = null;
    this.ghostRun = null;
    this.ghostFrameProgress = [];
    this.ghostSegmentTimes = null;
    this.ghostProgressPct = 0;
    this.recordedGhostFrames = [];
    this.lastGhostSampleTime = -1;
    this.currentActiveEvent = null;
    this.remoteInputsBySlot.clear();
    this.fadedMeshes.clear();
    this.resetDamageFeedback();
    this.lastCullCheckMs = 0;
    _lastCullCamPos.set(1e9, 1e9, 1e9);
  }

  private resetDamageFeedback() {
    this.lastIntegrityForFeedback = 100;
    this.damageImpactPulse = 0;
    this.damageEdgeShake = 0;
    this.damageDesatSmooth = 0;
    this.damageVignetteSmooth = 0;
    this.damageFeedbackPass?.setParams(0, 0, 0, 0);
    if (this.damageVignetteEl) {
      this.damageVignetteEl.style.display = 'none';
      this.damageVignetteEl.style.opacity = '0';
    }
  }

  private updateDamageFeedback(dt: number, elapsed: number, integrity: number, isPlaying: boolean) {
    if (isPlaying) {
      const drop = this.lastIntegrityForFeedback - integrity;
      if (drop >= 0.35) {
        const crossedCritical =
          (this.lastIntegrityForFeedback >= 70 && integrity < 70) ||
          (this.lastIntegrityForFeedback >= 50 && integrity < 50) ||
          (this.lastIntegrityForFeedback >= 30 && integrity < 30) ||
          (this.lastIntegrityForFeedback >= 15 && integrity < 15);
        const burst = Math.min(1.0, 0.34 + drop * 0.055 + (crossedCritical ? 0.36 : 0));
        this.damageImpactPulse = Math.min(1.0, Math.max(this.damageImpactPulse, burst));
        this.damageEdgeShake = Math.min(1.0, Math.max(this.damageEdgeShake, burst * 0.95));
        this.cameraShake.addImpulse(Math.min(0.75, 0.18 + drop * 0.03 + (crossedCritical ? 0.24 : 0)), 36);
      }
      this.lastIntegrityForFeedback = integrity;
    }

    this.damageImpactPulse *= Math.exp(-3.4 * dt);
    this.damageEdgeShake *= Math.exp(-5.8 * dt);

    const lowThresholdRatio = isPlaying && integrity < 55 ? (55 - integrity) / 55 : 0;
    const criticalPulse =
      isPlaying && integrity < 35
        ? ((35 - integrity) / 35) * (0.55 + 0.45 * Math.sin(elapsed * 9.5))
        : 0;

    const targetDesat = isPlaying
      ? Math.min(0.74, this.damageImpactPulse * 0.48 + lowThresholdRatio * 0.46)
      : 0;
    const targetVignette = isPlaying
      ? Math.min(0.9, this.damageImpactPulse * 0.62 + criticalPulse * 0.58 + lowThresholdRatio * 0.2)
      : 0;

    this.damageDesatSmooth = THREE.MathUtils.damp(this.damageDesatSmooth, targetDesat, 8.5, dt);
    this.damageVignetteSmooth = THREE.MathUtils.damp(this.damageVignetteSmooth, targetVignette, 9.5, dt);

    const activeEdgeShake = isPlaying ? Math.max(this.damageEdgeShake, criticalPulse * 0.24) : 0;
    const useComposer = Boolean(this.composer && !this.quality.isSoftwareGl && this.quality.shouldUseComposer());

    if (useComposer && this.damageFeedbackPass) {
      this.damageFeedbackPass.setParams(this.damageDesatSmooth, activeEdgeShake, this.damageVignetteSmooth, elapsed);
      if (this.damageVignetteEl && this.damageVignetteEl.style.display !== 'none') {
        this.damageVignetteEl.style.display = 'none';
      }
    } else if (this.damageVignetteEl) {
      this.damageFeedbackPass?.setParams(0, 0, 0, 0);
      if (this.damageVignetteSmooth > 0.015) {
        this.damageVignetteEl.style.display = 'block';
        this.damageVignetteEl.style.opacity = Math.min(0.88, this.damageVignetteSmooth).toFixed(3);
      } else if (this.damageVignetteEl.style.display !== 'none') {
        this.damageVignetteEl.style.display = 'none';
      }
    }
  }

  private runSceneCullingAndLOD(tier: 'low' | 'medium' | 'high', force = false) {
    if (!this.routeWorld) return;
    const nowMs = performance.now();
    const camMovedSq = this.camera.position.distanceToSquared(_lastCullCamPos);
    const camRotDot = Math.abs(this.camera.quaternion.dot(_lastCullCamQuat));
    if (
      !force &&
      tier === this.lastCullTier &&
      nowMs - this.lastCullCheckMs < 46 &&
      camMovedSq < 0.16 &&
      camRotDot > 0.9994
    ) {
      return;
    }

    this.camera.updateMatrixWorld();
    _cullProjMat.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    _cullFrustum.setFromProjectionMatrix(_cullProjMat);
    _camForwardVec.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

    this.routeWorld.updateCullingAndLOD(
      this.camera,
      _cullFrustum,
      _camForwardVec,
      tier,
      this.cullStats,
    );

    _lastCullCamPos.copy(this.camera.position);
    _lastCullCamQuat.copy(this.camera.quaternion);
    this.lastCullTier = tier;
    this.lastCullCheckMs = nowMs;
  }

  public getMode() {
    return this.mode;
  }

  public setupDiorama() {
    this.clearActiveWorld();
    soundEngine.stopAmbient();
    this.mode = 'diorama';
    this.paused = false;

    const route = ROUTE_CONFIGS.autumn;
    this.biomeManager.reset(route.id);
    this.skyboxManager.reset(route.id);
    const firstBiome = getBiomeSequence(route.id)[0];
    this.skyDomeMesh.visible = true;
    this.skyDomeHandle.updateColors(
      new THREE.Color(firstBiome.zenithHex),
      new THREE.Color(firstBiome.horizonHex),
    );
    this.scene.background = new THREE.Color(firstBiome.skyHex);
    this.scene.fog = new THREE.Fog(firstBiome.skyHex, firstBiome.fogNear, firstBiome.fogFar);
    this.keyLight.intensity = firstBiome.keyIntensity;
    this.hemiLight.intensity = firstBiome.hemiIntensity;

    this.routeWorld = buildRouteWorld(route, 2026, this.skyboxManager.getCubeTexture());
    this.scene.add(this.routeWorld.group);

    const r1 = buildChibiCharacter(DEFAULT_AVATAR_P1);
    const r2 = buildChibiCharacter(DEFAULT_AVATAR_P2);
    this.playerRigs.set(1, r1);
    this.playerRigs.set(2, r2);
    this.p1Rig = r1;
    this.p2Rig = r2;
    this.cargoRig = buildCargoRig('glass');

    r1.root.position.set(-1.15, 0, 1.2);
    r2.root.position.set(1.15, 0, 1.2);
    r1.root.rotation.y = Math.PI;
    r2.root.rotation.y = Math.PI;
    this.cargoRig.root.position.set(0, 1.0, 1.2);
    this.cargoRig.updateTether(
      r1.root.position,
      r2.root.position,
      this.cargoRig.root.position,
      false,
      false,
    );

    this.keyLight.position.set(10, 18, 10);
    this.keyLight.target.position.set(0, 0, 0);

    this.scene.add(r1.root, r2.root, this.cargoRig.root);
    this.camera.position.set(0, 3.45, 7.6);
    this.camera.lookAt(0, 0.35, -1.2);
    this.runSceneCullingAndLOD(this.quality.getActiveQuality(), true);
  }

  public setupLobbySquad(params: {
    members?: SquadLobbyMemberSpec[];
    p1Avatar?: AvatarConfig;
    p2Avatar?: AvatarConfig | null;
    cargoType: CargoType;
    cargoSkin?: CargoSkinId;
  }) {
    this.clearActiveWorld();
    soundEngine.stopAmbient();
    this.mode = 'lobby_squad';
    this.paused = false;

    // Bright daylight anime courtyard plaza so squad & cargo pop clearly
    this.skyDomeMesh.visible = true;
    this.skyboxManager.setLobbySky();
    this.skyDomeHandle.updateColors(new THREE.Color('#2563eb'), new THREE.Color('#bae6fd'));
    this.scene.background = new THREE.Color('#bae6fd');
    this.scene.fog = new THREE.Fog('#bae6fd', 18, 52);
    this.keyLight.intensity = 1.95;
    this.hemiLight.intensity = 1.15;
    this.keyLight.position.set(6, 13, 9);
    this.keyLight.target.position.set(0, 0.7, 0);

    const joinedMembers: SquadLobbyMemberSpec[] =
      params.members && params.members.length > 0
        ? [...params.members].sort((a, b) => a.slot - b.slot)
        : [
            {
              slot: 1,
              name: params.p1Avatar?.name || DEFAULT_AVATAR_P1.name,
              avatar: params.p1Avatar || DEFAULT_AVATAR_P1,
            },
            ...(params.p2Avatar
              ? [
                  {
                    slot: 2 as PlayerSlot,
                    name: params.p2Avatar.name,
                    avatar: params.p2Avatar,
                  },
                ]
              : []),
          ];

    const slotRingColors: Record<PlayerSlot, { main: string; glow: string }> = {
      1: { main: '#38bdf8', glow: '#0284c7' },
      2: { main: '#fb7185', glow: '#e11d48' },
      3: { main: '#34d399', glow: '#059669' },
      4: { main: '#a78bfa', glow: '#7c3aed' },
    };

    const group = new THREE.Group();
    const toonGradient = getToonGradientTexture();
    const outlineMat = getAnimeOutlineMaterial();
    const floorMat = new THREE.MeshToonMaterial({ color: '#64748b', gradientMap: toonGradient });
    const stageMat = new THREE.MeshToonMaterial({ color: '#e2e8f0', gradientMap: toonGradient });
    const plinthMat = new THREE.MeshToonMaterial({ color: '#f8fafc', gradientMap: toonGradient });

    // Checkered plaza tile pattern for courtyard floor so lobby never feels plain
    const plazaCanvas = document.createElement('canvas');
    plazaCanvas.width = 256;
    plazaCanvas.height = 256;
    const pCtx = plazaCanvas.getContext('2d')!;
    pCtx.fillStyle = '#60a5fa';
    pCtx.fillRect(0, 0, 256, 256);
    pCtx.fillStyle = '#93c5fd';
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        if ((x + y) % 2 === 0) {
          pCtx.fillRect(x * 32, y * 32, 32, 32);
        }
      }
    }
    const plazaTex = new THREE.CanvasTexture(plazaCanvas);
    plazaTex.colorSpace = THREE.SRGBColorSpace;
    plazaTex.wrapS = THREE.RepeatWrapping;
    plazaTex.wrapT = THREE.RepeatWrapping;
    plazaTex.repeat.set(6, 6);
    this.lobbyDisposableTex.push(plazaTex);

    const plazaMat = new THREE.MeshToonMaterial({ map: plazaTex, color: '#dbeafe', gradientMap: toonGradient });
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 13.4, 0.36, 36), floorMat);
    floor.position.set(0, -0.2, 0);
    floor.receiveShadow = true;
    const innerTile = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 9.6, 0.06, 32), plazaMat);
    innerTile.position.set(0, -0.01, 0);
    innerTile.receiveShadow = true;
    const trimRing = new THREE.Mesh(
      new THREE.TorusGeometry(9.65, 0.14, 8, 40),
      new THREE.MeshToonMaterial({ color: '#fbbf24', gradientMap: toonGradient }),
    );
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.set(0, 0.04, 0);
    group.add(floor, innerTile, trimRing);

    const archMat = new THREE.MeshToonMaterial({ color: '#3b82f6', gradientMap: toonGradient });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.26, 10, 32, Math.PI), archMat);
    arch.position.set(0, 0.1, -2.5);
    addAnimeOutline(arch, 1.03, outlineMat);
    group.add(arch);

    // Festive courtyard perimeter props (kept outside center squad & front pedestal so characters stay 100% clear)
    const woodMat = new THREE.MeshToonMaterial({ color: '#a16207', gradientMap: toonGradient });
    const barrelMat = new THREE.MeshToonMaterial({ color: '#b45309', gradientMap: toonGradient });
    const trunkMat = new THREE.MeshToonMaterial({ color: '#78482a', gradientMap: toonGradient });
    const leafMatA = new THREE.MeshToonMaterial({ color: '#4ade80', gradientMap: toonGradient });
    const leafMatB = new THREE.MeshToonMaterial({ color: '#22c55e', gradientMap: toonGradient });
    const canopyRedMat = new THREE.MeshToonMaterial({ color: '#f43f5e', gradientMap: toonGradient });
    const canopyCreamMat = new THREE.MeshToonMaterial({ color: '#fef3c7', gradientMap: toonGradient });
    const lanternPoleMat = new THREE.MeshToonMaterial({ color: '#334155', gradientMap: toonGradient });
    const lanternGlowMat = new THREE.MeshBasicMaterial({ color: '#fde047' });
    const cloudMat = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGradient, transparent: true, opacity: 0.94 });

    // Striped expedition market canopies framing back-left & back-right
    [-5.6, 5.6].forEach((cx, ci) => {
      const cz = -4.2;
      const tentGroup = new THREE.Group();
      tentGroup.position.set(cx, 0, cz);
      tentGroup.rotation.y = ci === 0 ? 0.42 : -0.42;
      for (const px of [-1.15, 1.15]) {
        for (const pz of [-0.95, 0.95]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.5, 6), woodMat);
          post.position.set(px, 1.25, pz);
          tentGroup.add(post);
        }
      }
      const roofMain = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.15, 4), ci === 0 ? canopyRedMat : archMat);
      roofMain.position.set(0, 2.9, 0);
      roofMain.rotation.y = Math.PI / 4;
      addAnimeOutline(roofMain, 1.03, outlineMat);
      const roofValance = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.24, 2.2), canopyCreamMat);
      roofValance.position.set(0, 2.38, 0);
      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 0.85), woodMat);
      counter.position.set(0, 0.42, 0.25);
      addAnimeOutline(counter, 1.035, outlineMat);
      tentGroup.add(roofMain, roofValance, counter);
      group.add(tentGroup);
    });

    // Crates, supply barrels & lantern posts around side & rear perimeter
    const propRingSpecs = [
      { x: -3.7, z: -2.4, crates: 2, barrel: true },
      { x: 3.7, z: -2.4, crates: 2, barrel: true },
      { x: -4.8, z: -0.6, crates: 1, barrel: true },
      { x: 4.8, z: -0.6, crates: 1, barrel: true },
      { x: -6.2, z: -2.2, crates: 2, barrel: false },
      { x: 6.2, z: -2.2, crates: 2, barrel: false },
    ];
    propRingSpecs.forEach((sp, idx) => {
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.74, 0.74), woodMat);
      c1.position.set(sp.x, 0.37, sp.z);
      c1.rotation.y = idx * 0.45;
      addAnimeOutline(c1, 1.045, outlineMat);
      group.add(c1);
      if (sp.crates > 1) {
        const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), barrelMat);
        c2.position.set(sp.x + 0.15, 1.02, sp.z - 0.1);
        c2.rotation.y = -idx * 0.3;
        addAnimeOutline(c2, 1.045, outlineMat);
        group.add(c2);
      }
      if (sp.barrel) {
        const brl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.86, 10), barrelMat);
        brl.position.set(sp.x + (sp.x < 0 ? -0.78 : 0.78), 0.43, sp.z + 0.35);
        addAnimeOutline(brl, 1.045, outlineMat);
        group.add(brl);
      }
    });

    // Warm plaza lanterns & fluttering triangular bunting along the rear rim
    for (let i = 0; i < 6; i++) {
      const ang = -Math.PI * 0.88 + (i / 5) * Math.PI * 0.76;
      const lx = Math.cos(ang) * 7.6;
      const lz = Math.sin(ang) * 7.6;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 2.75, 6), lanternPoleMat);
      pole.position.set(lx, 1.38, lz);
      const bulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), lanternGlowMat);
      bulb.position.set(lx, 2.86, lz);
      group.add(pole, bulb);
    }

    const buntingColors = ['#fb7185', '#fbbf24', '#38bdf8', '#34d399', '#a78bfa'];
    for (let f = 0; f < 11; f++) {
      const t = (f / 10) * 2 - 1;
      const fx = t * 4.1;
      const fy = 4.05 - (1 - t * t) * 0.55;
      const fz = -2.45;
      const flag = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 0.48, 4),
        new THREE.MeshToonMaterial({ color: buntingColors[f % buntingColors.length], gradientMap: toonGradient }),
      );
      flag.rotation.x = Math.PI;
      flag.position.set(fx, fy, fz);
      group.add(flag);
      this.lobbyAnimProps.push({ obj: flag, kind: 'flag', baseX: fx, baseY: fy, baseZ: fz, phase: f * 0.55 });
    }

    // Lush perimeter trees & bushes framing the backdrop
    const treeCoords: [number, number, number][] = [
      [-8.4, -3.5, 1.15],
      [-7.4, -6.2, 1.3],
      [-4.2, -7.8, 1.1],
      [0, -8.4, 1.25],
      [4.2, -7.8, 1.12],
      [7.4, -6.2, 1.28],
      [8.4, -3.5, 1.12],
      [-8.8, 0.4, 0.95],
      [8.8, 0.4, 0.95],
    ];
    treeCoords.forEach(([tx, tz, sc], ti) => {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * sc, 0.34 * sc, 2.1 * sc, 7), trunkMat);
      trunk.position.set(tx, 1.05 * sc, tz);
      const crownA = new THREE.Mesh(new THREE.ConeGeometry(1.32 * sc, 2.0 * sc, 7), ti % 2 === 0 ? leafMatA : leafMatB);
      crownA.position.set(tx, 2.35 * sc, tz);
      addAnimeOutline(crownA, 1.035, outlineMat);
      const crownB = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95 * sc, 1), ti % 2 === 0 ? leafMatB : leafMatA);
      crownB.position.set(tx, 3.25 * sc, tz);
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62 * sc, 0), leafMatA);
      bush.position.set(tx + (tx < 0 ? 1.15 : -1.15), 0.38 * sc, tz + 0.7);
      group.add(trunk, crownA, crownB, bush);
    });

    // Cheerful perimeter chibi onlookers waving in the background
    const npcOutfits = ['#fb7185', '#34d399', '#fbbf24', '#a78bfa'];
    const npcCoords: [number, number, number][] = [
      [-4.35, -3.5, 0.55],
      [4.35, -3.5, -0.55],
      [-6.3, -0.9, 1.05],
      [6.3, -0.9, -1.05],
    ];
    npcCoords.forEach(([nx, nz, nyaw], ni) => {
      const npc = new THREE.Group();
      npc.position.set(nx, 0, nz);
      npc.rotation.y = nyaw;
      const body = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.22, 0.32, 4, 8),
        new THREE.MeshToonMaterial({ color: npcOutfits[ni % npcOutfits.length], gradientMap: toonGradient }),
      );
      body.position.y = 0.52;
      addAnimeOutline(body, 1.05, outlineMat);
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 10, 8),
        new THREE.MeshToonMaterial({ color: '#fde2c8', gradientMap: toonGradient }),
      );
      head.position.y = 1.04;
      addAnimeOutline(head, 1.05, outlineMat);
      const hat = new THREE.Mesh(
        new THREE.ConeGeometry(0.26, 0.25, 8),
        new THREE.MeshToonMaterial({ color: npcOutfits[(ni + 2) % npcOutfits.length], gradientMap: toonGradient }),
      );
      hat.position.y = 1.28;
      const armR = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.06, 0.24, 4, 6),
        new THREE.MeshToonMaterial({ color: '#fde2c8', gradientMap: toonGradient }),
      );
      armR.position.set(0.28, 0.84, 0);
      armR.rotation.z = -2.4;
      armR.name = 'waveArm';
      npc.add(body, head, hat, armR);
      group.add(npc);
      this.lobbyAnimProps.push({ obj: npc, kind: 'npc', baseX: nx, baseY: 0, baseZ: nz, phase: ni * 1.4 });
    });

    // Drifting cel-shaded clouds rimming the sky backdrop
    for (let c = 0; c < 8; c++) {
      const cx = -13 + c * 3.7;
      const cy = 4.6 + (c % 3) * 1.15;
      const cz = -12 - (c % 2) * 3.5;
      const cloud = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4 + (c % 3) * 0.35, 1), cloudMat);
      cloud.scale.set(1.9, 0.72, 1.1);
      cloud.position.set(cx, cy, cz);
      group.add(cloud);
      this.lobbyAnimProps.push({ obj: cloud, kind: 'cloud', baseX: cx, baseY: cy, baseZ: cz, phase: c * 0.9 });
    }

    // Pedestal strictly in center-front so cargo stays unobstructed
    const centerPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.8, 0.2, 20), plinthMat);
    centerPedestal.position.set(0, 0.1, 1.15);
    centerPedestal.receiveShadow = true;
    addAnimeOutline(centerPedestal, 1.04, outlineMat);
    group.add(centerPedestal);

    const count = joinedMembers.length;
    const spacing = count >= 4 ? 1.24 : count === 3 ? 1.44 : 1.95;

    joinedMembers.forEach((member, idx) => {
      const x = (idx - (count - 1) / 2) * spacing;
      const z = -0.15 - Math.abs(idx - (count - 1) / 2) * 0.2;
      const yaw = -x * 0.14;

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.88, 0.22, 22), stageMat);
      base.position.set(x, 0.11, z);
      base.receiveShadow = true;
      addAnimeOutline(base, 1.035, outlineMat);

      const palette = slotRingColors[member.slot];
      const rimMat = new THREE.MeshToonMaterial({
        color: palette.main,
        emissive: palette.glow,
        emissiveIntensity: 0.65,
        gradientMap: toonGradient,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.04, 8, 28), rimMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, 0.23, z);
      group.add(base, ring);

      const rig = buildChibiCharacter(member.avatar);
      rig.root.position.set(x, 0.22, z);
      rig.root.rotation.y = yaw;
      rig.setExpression('celebrate');
      this.playerRigs.set(member.slot, rig);
      if (member.slot === 1) this.p1Rig = rig;
      if (member.slot === 2) this.p2Rig = rig;
      this.scene.add(rig.root);
    });

    this.lobbyGroup = group;
    this.scene.add(group);

    this.cargoRig = buildCargoRig(params.cargoType, params.cargoSkin || 'classic');
    this.cargoRig.root.position.set(0, 0.82, 1.15);
    this.cargoRig.indicatorRing.visible = false;
    const anchorPos = this.p1Rig ? this.p1Rig.root.position : { x: 0, y: 0.22, z: 0 };
    this.cargoRig.updateTether(anchorPos, anchorPos, this.cargoRig.root.position, false, false);
    this.scene.add(this.cargoRig.root);
  }

  public startSession(params: {
    mode: 'practice' | 'coop';
    mySlot: PlayerSlot;
    routeId: RouteThemeId;
    cargoType: CargoType;
    cargoSkin?: CargoSkinId;
    cargoModifier?: CargoModifierId;
    seed: number;
    members?: SessionRosterMember[];
    p1Avatar?: AvatarConfig;
    p2Avatar?: AvatarConfig;
    ghostRun?: GhostRecording | null;
  }) {
    this.clearActiveWorld();
    soundEngine.stopAmbient();
    this.mode = params.mode;
    this.mySlot = params.mySlot;
    this.cargoModifier = params.cargoModifier || 'balanced';
    this.comboMultiplier = 1;
    this.comboMax = 1;
    this.comboProgress = 0;
    this.weatherComboActive = false;
    this.paused = false;
    this.camYawOffset = 0;
    this.camPitchOffset = 0.44;
    this.camZoomOffset = 1.0;
    this.smoothPathYaw = 0;
    this.cinematicBlend = 0;
    this.cinematicActive = false;
    this.presetCycleIdx = 0;
    this.latestRemoteSim = null;
    this.remoteInputsBySlot.clear();
    this.cameraShake.reset();
    _camBasePos.copy(this.camera.position);
    this.hitstopTimer = 0;
    this.recordedGhostFrames = [];
    this.lastGhostSampleTime = -1;
    this.ghostProgressPct = 0;
    this.wasInIdealRange = false;
    this.wasPartnerCrisis = false;
    this.syncedPanicStartSec = 0;
    this.practiceHangStartSec = -1;

    const route = ROUTE_CONFIGS[params.routeId];
    this.biomeManager.reset(route.id);
    this.skyboxManager.reset(route.id);
    const firstBiome = getBiomeSequence(route.id)[0];
    this.skyDomeMesh.visible = true;
    this.skyDomeHandle.updateColors(
      new THREE.Color(firstBiome.zenithHex),
      new THREE.Color(firstBiome.horizonHex),
    );
    this.scene.background = new THREE.Color(firstBiome.skyHex);
    this.scene.fog = new THREE.Fog(firstBiome.skyHex, firstBiome.fogNear, firstBiome.fogFar);

    this.routeWorld = buildRouteWorld(route, params.seed, this.skyboxManager.getCubeTexture());
    this.scene.add(this.routeWorld.group);
    this.currentBiomeName = this.routeWorld.biomeSequence[0].levelTitle;
    this.currentBiomeId = this.routeWorld.biomeSequence[0].id;
    this.weatherController.reset(params.seed);
    this.currentActiveEvent = null;

    if (params.mode === 'coop' && params.members && params.members.length >= 2) {
      this.activeRoster = [...params.members].sort((a, b) => a.slot - b.slot);
    } else {
      const av1 = params.p1Avatar || DEFAULT_AVATAR_P1;
      const av2 = params.p2Avatar || DEFAULT_AVATAR_P2;
      this.activeRoster = [
        { slot: 1, playerId: 'local-p1', name: av1.name, avatar: av1 },
        { slot: 2, playerId: 'local-p2', name: av2.name, avatar: av2 },
      ];
    }

    this.activeSlots = this.activeRoster.map((m) => m.slot);
    for (const member of this.activeRoster) {
      const rig = buildChibiCharacter(member.avatar || DEFAULT_AVATARS[member.slot]);
      this.playerRigs.set(member.slot, rig);
      if (member.slot === 1) this.p1Rig = rig;
      if (member.slot === 2) this.p2Rig = rig;
      this.scene.add(rig.root);
    }

    this.cargoRig = buildCargoRig(params.cargoType, params.cargoSkin || 'classic');
    this.scene.add(this.cargoRig.root);
    this.cargoTrail = createCargoTrailSystem();
    this.scene.add(this.cargoTrail.mesh);

    if (params.ghostRun && params.ghostRun.frames.length >= 2) {
      this.ghostRun = params.ghostRun;
      let maxSoFar = 0;
      this.ghostFrameProgress = params.ghostRun.frames.map((f) => {
        const p = this.routeWorld!.computePathProgress({ x: f.cx, y: f.cy, z: f.cz }).progressPct;
        maxSoFar = Math.max(maxSoFar, p);
        return maxSoFar;
      });
      if (params.ghostRun.segmentTimes && params.ghostRun.segmentTimes.length === 20) {
        this.ghostSegmentTimes = params.ghostRun.segmentTimes;
      } else {
        const buckets = new Array(20).fill(0);
        for (let i = 1; i < params.ghostRun.frames.length; i++) {
          const dtFrame = Math.max(0, params.ghostRun.frames[i].t - params.ghostRun.frames[i - 1].t);
          const seg = Math.min(19, Math.max(0, Math.floor(this.ghostFrameProgress[i] / 5)));
          buckets[seg] += dtFrame;
        }
        this.ghostSegmentTimes = buckets;
      }
      this.ghostP1Rig = buildChibiCharacter(this.activeRoster[0]?.avatar || DEFAULT_AVATAR_P1);
      this.ghostP2Rig = buildChibiCharacter(this.activeRoster[1]?.avatar || DEFAULT_AVATAR_P2);
      this.ghostCargoRig = buildCargoRig(params.ghostRun.cargoType);
      this.applyGhostMaterial(this.ghostP1Rig.root);
      this.applyGhostMaterial(this.ghostP2Rig.root);
      this.applyGhostMaterial(this.ghostCargoRig.root);
      this.ghostCargoRig.indicatorRing.visible = false;
      this.scene.add(this.ghostP1Rig.root, this.ghostP2Rig.root, this.ghostCargoRig.root);
    }

    this.currentWeatherStatus = {
      stage: 'sunny',
      label: 'Cerah',
      alertText: null,
    };

    this.physics = new CargoPhysicsWorld(
      route,
      params.cargoType,
      this.routeWorld,
      {
        onDamage: (severity) => {
          this.cameraShake.addImpulse(Math.min(0.85, 0.24 + severity * 0.45), 34);
          this.hitstopTimer = 0.045;
          this.cargoRig?.emitCrackBurst(Math.min(14, 6 + Math.round(severity * 8)), 0.95 + severity * 0.9);
        },
        onSparkleEvent: (count) => {
          this.cargoRig?.emitSparkleBurst(count);
        },
        onOutcome: (outcome) => {
          soundEngine.stopAmbient();
          this.pushTelemetryNow();
          this.callbacks.onOutcome(outcome);
        },
      },
      params.mySlot,
      this.activeSlots,
      this.cargoModifier,
    );
  }

  public getRecordedGhostFrames(): GhostFrame[] {
    return this.recordedGhostFrames;
  }

  public getRecordedSegmentTimes(): number[] {
    return this.physics ? [...this.physics.segmentTimes] : [];
  }

  public triggerHighFive(broadcast = true): boolean {
    if (this.mode === 'diorama' || this.paused || !this.physics || this.physics.outcome !== 'playing') {
      return false;
    }
    const now = performance.now();
    if (now - this.lastHighFiveMs < 1100) return false;
    if (!this.physics.isPlayerIdle(this.mySlot)) return false;

    this.lastHighFiveMs = now;
    soundEngine.playHighFive();
    this.playerRigs.forEach((rig, slot) => {
      rig.triggerHighFive(slot % 2 === 1 ? 1 : -1);
    });

    const activeRig = this.playerRigs.get(this.mySlot);
    activeRig?.showPing('High-Five!', '#fbbf24');

    if (broadcast && this.mode === 'coop') {
      this.callbacks.onSendHighFive?.({
        fromSlot: this.mySlot,
        timestamp: Date.now(),
      });
    }
    return true;
  }

  public receiveRemoteHighFive(ev: HighFiveEvent) {
    soundEngine.playHighFive();
    this.playerRigs.forEach((rig, slot) => {
      rig.triggerHighFive(slot % 2 === 1 ? 1 : -1);
    });
    const partnerRig = this.playerRigs.get(ev.fromSlot);
    partnerRig?.showPing('High-Five!', '#38bdf8');
  }

  public triggerProximityEmote(emoteId: ProximityEmoteId, broadcast = true): boolean {
    if (this.mode === 'diorama' || this.paused || !this.physics || this.physics.outcome !== 'playing') {
      return false;
    }
    const now = performance.now();
    if (now - this.lastProximityEmoteMs < 1350) return false;
    if (!this.physics.isInProximityRange()) return false;

    this.lastProximityEmoteMs = now;
    const def = PROXIMITY_EMOTES.find((e) => e.id === emoteId) || PROXIMITY_EMOTES[0];
    const rewarded = this.physics.applyProximityCoordinationReward(def.label, emoteId);
    soundEngine.playProximityEmote(rewarded);
    hapticEngine.triggerProximityInteraction(
      emoteId === 'high_five' || emoteId === 'pat_back' || emoteId === 'panic_flail' ? emoteId : 'emote',
    );

    this.playerRigs.forEach((rig, slot) => {
      rig.triggerProximityEmote(emoteId, slot % 2 === 1 ? 1 : -1);
    });

    if (broadcast && this.mode === 'coop') {
      this.callbacks.onSendProximityEmote?.({
        fromSlot: this.mySlot,
        emoteId,
        rewarded,
        timestamp: Date.now(),
      });
    }
    this.pushTelemetryNow();
    return true;
  }

  public receiveRemoteProximityEmote(ev: ProximityEmoteEvent) {
    const def = PROXIMITY_EMOTES.find((e) => e.id === ev.emoteId) || PROXIMITY_EMOTES[0];
    if (this.physics) {
      this.physics.applyProximityCoordinationReward(def.label, ev.emoteId);
    }
    soundEngine.playProximityEmote(ev.rewarded);
    hapticEngine.triggerProximityInteraction(
      ev.emoteId === 'high_five' || ev.emoteId === 'pat_back' || ev.emoteId === 'panic_flail' ? ev.emoteId : 'emote',
    );
    this.playerRigs.forEach((rig, slot) => {
      rig.triggerProximityEmote(ev.emoteId, slot % 2 === 1 ? 1 : -1);
    });
    this.pushTelemetryNow();
  }

  public triggerVictoryEmote(emoteId: VictoryEmoteId, broadcast = true) {
    const myRig = this.playerRigs.get(this.mySlot);
    if (!myRig) return;
    myRig.triggerVictoryEmote(emoteId);
    if (this.mode === 'practice') {
      const partnerEmote: VictoryEmoteId = emoteId === 'spin_joy' ? 'wave_cheer' : 'spin_joy';
      this.p2Rig?.triggerVictoryEmote(partnerEmote);
    }
    soundEngine.playHighFive();
    if (broadcast && this.mode === 'coop') {
      this.callbacks.onSendVictoryEmote?.({
        fromSlot: this.mySlot,
        emoteId,
        timestamp: Date.now(),
      });
    }
  }

  public receiveRemoteVictoryEmote(ev: VictoryEmoteEvent) {
    const partnerRig = this.playerRigs.get(ev.fromSlot);
    if (!partnerRig) return;
    partnerRig.triggerVictoryEmote(ev.emoteId);
    soundEngine.playPing('turn_right');
  }

  public triggerPlayerEmoji(emojiId: PlayerEmojiId, broadcast = true): boolean {
    if (this.mode === 'diorama' || this.paused) return false;
    const myRig = this.playerRigs.get(this.mySlot);
    myRig?.triggerPlayerEmoji(emojiId);
    soundEngine.playPing(emojiId === 'panic' ? 'hold_steady' : 'ready_jump');
    if (broadcast && this.mode === 'coop') {
      this.callbacks.onSendPlayerEmoji?.({
        fromSlot: this.mySlot,
        emojiId,
        timestamp: Date.now(),
      });
    }
    return true;
  }

  public receiveRemotePlayerEmoji(ev: PlayerEmojiEvent) {
    const partnerRig = this.playerRigs.get(ev.fromSlot);
    if (!partnerRig) return;
    partnerRig.triggerPlayerEmoji(ev.emojiId);
    soundEngine.playPing(ev.emojiId === 'panic' ? 'hold_steady' : 'turn_right');
  }

  public setCinematicMode(enabled: boolean) {
    this.cinematicMode = enabled;
    this.pushTelemetryNow();
  }

  public getCinematicMode(): boolean {
    return this.cinematicMode;
  }

  private computeRouteSegments(): RouteSegmentStat[] {
    if (!this.physics || !this.routeWorld) return [];
    const seq = getBiomeSequence(this.physics.route.id);
    const maxSeg = Math.max(0, Math.min(19, this.physics.highestReachedSegment));

    let totalReachedTime = 0;
    let reachedCount = 0;
    for (let i = 0; i <= maxSeg; i++) {
      if (this.physics.segmentTimes[i] > 0.05) {
        totalReachedTime += this.physics.segmentTimes[i];
        reachedCount++;
      }
    }
    const avgPaceSec = reachedCount > 0 ? totalReachedTime / reachedCount : 1;

    const stats: RouteSegmentStat[] = [];
    for (let i = 0; i <= maxSeg; i++) {
      const pSec = Math.round(this.physics.segmentTimes[i] * 10) / 10;
      const gRaw = this.ghostSegmentTimes ? this.ghostSegmentTimes[i] : null;
      const gSec = gRaw !== null && gRaw > 0 ? Math.round(gRaw * 10) / 10 : null;
      const baseline = gSec !== null ? gSec : avgPaceSec;
      const deltaSec = Math.round((pSec - baseline) * 10) / 10;
      const zoneIdx = Math.min(5, Math.floor((i / 20) * 6));
      stats.push({
        index: i,
        startPct: i * 5,
        endPct: (i + 1) * 5,
        biomeName: this.physics.segmentBiomes[i] || seq[zoneIdx].name,
        playerSec: pSec,
        ghostSec: gSec,
        deltaSec,
        integrityLoss: Math.round(this.physics.segmentIntegrityLoss[i] * 10) / 10,
      });
    }
    return stats;
  }

  private computeGhostDeltaSec(playerProgPct: number, playerElapsedSec: number): number | null {
    if (!this.ghostRun || this.ghostFrameProgress.length < 2) return null;
    const frames = this.ghostRun.frames;
    const progs = this.ghostFrameProgress;

    const maxGhostProg = progs[progs.length - 1];
    if (playerProgPct >= maxGhostProg) {
      const ghostEndTime = frames[frames.length - 1].t;
      return Math.round((ghostEndTime - playerElapsedSec) * 10) / 10;
    }

    let idx = 0;
    while (idx < progs.length - 2 && progs[idx + 1] < playerProgPct) {
      idx++;
    }
    const pA = progs[idx];
    const pB = progs[idx + 1];
    const tA = frames[idx].t;
    const tB = frames[idx + 1].t;
    const denom = Math.max(0.0001, pB - pA);
    const alpha = THREE.MathUtils.clamp((playerProgPct - pA) / denom, 0, 1);
    const tGhostAtProg = THREE.MathUtils.lerp(tA, tB, alpha);
    return Math.round((tGhostAtProg - playerElapsedSec) * 10) / 10;
  }

  private pushTelemetryNow() {
    if (!this.physics || !this.routeWorld) return;
    const { p1, p2, players, cargo } = this.physics;
    const localPlayer = this.physics.getPlayer(this.mySlot) ?? p1;
    const hangingSlots = players.filter((pl) => pl.isHanging).map((pl) => pl.slot);
    const hangingSlot = hangingSlots[0] ?? null;
    const pathInfo = this.routeWorld.computePathProgress(cargo.pos);

    this.callbacks.onTelemetry({
      integrity: Math.round(cargo.integrity),
      crackStage: cargo.crackStage,
      stressRatio: cargo.stressRatio,
      progressPct: Math.round(pathInfo.progressPct),
      elapsedSec: this.physics.elapsedSec,
      warningText: this.physics.warningText,
      weather: this.currentWeatherStatus,
      activeWeatherEvent: this.currentActiveEvent,
      hasGhost: Boolean(this.ghostRun),
      ghostProgressPct: Math.round(this.ghostProgressPct),
      ghostDeltaSec: this.computeGhostDeltaSec(pathInfo.progressPct, this.physics.elapsedSec),
      cinematicMode: this.cinematicMode,
      cinematicActive: this.cinematicActive,
      currentBiomeName: this.currentBiomeName,
      currentLevel: this.physics.currentLevel,
      totalLevels: 6,
      levelName: this.physics.levelName,
      levelNotice: this.physics.levelNotice,
      craftOrbs: this.physics.craftOrbs,
      totalCraftOrbs: this.physics.totalCraftOrbs,
      isBracing: localPlayer.isBracing,
      lastSyncJumpSec: this.physics.lastSyncJumpSec,
      checkpointsReached: this.physics.checkpointsReached,
      totalCheckpoints: this.physics.totalCheckpoints,
      checkpointNotice: this.physics.checkpointNotice,
      canHighFive: this.physics.isPlayerIdle(this.mySlot),
      proximityDist: Math.round(this.physics.getProximityDist() * 100) / 100,
      inProximityRange: this.physics.isInProximityRange(),
      proximityRewardReady: this.physics.proximityRewardCooldown <= 0,
      coordinationBoostSec: Math.round(this.physics.coordinationBoostSec * 10) / 10,
      proximityEmoteCount: this.physics.proximityEmoteCount,
      p1Expression: p1.expression,
      p2Expression: p2.expression,
      p1Hanging: p1.isHanging,
      p2Hanging: p2.isHanging,
      playerCount: players.length,
      hangingSlot,
      hangingSlots,
      rescueProgress: Math.round(this.physics.rescueProgress * 100),
      isResistingEdge: Boolean(localPlayer.isResisting),
      pivotDragTension: Math.round(this.physics.pivotDragTension * 100) / 100,
      wobbleIntensity: Math.round((cargo.wobbleIntensity ?? this.physics.wobbleIntensity) * 100) / 100,
      cargoModifier: this.cargoModifier,
      comboMultiplier: this.comboMultiplier,
      comboMax: this.comboMax,
      comboProgress: Math.round(this.comboProgress * 100) / 100,
      weatherComboActive: this.weatherComboActive,
      fps: this.quality.getFps(),
      activeQuality: this.quality.getActiveQuality(),
      pingMs: this.pingMs,
      partnerConnected: this.partnerConnected,
      outcome: this.physics.outcome,
      maxStressPeak: Math.round(this.physics.maxStressPeak * 100),
      syncJumps: this.physics.syncJumps,
      integrityHistory: [...this.physics.integrityHistory],
      routeSegments: this.computeRouteSegments(),
    });
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      soundEngine.stopAmbient();
    }
  }

  public setQualityPreference(tier: QualityTier) {
    this.quality.setTierPreference(tier, this.renderer);
    if (this.composer) {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  public getQualityPreference(): QualityTier {
    return this.quality.getTierPreference();
  }

  public setTouchMove(x: number, z: number) {
    this.touchMove.x = THREE.MathUtils.clamp(x, -1, 1);
    this.touchMove.z = THREE.MathUtils.clamp(z, -1, 1);
  }

  public triggerTouchJump() {
    this.touchJumpQueued = true;
    this.touchJumpHeld = true;
  }

  public releaseTouchJump() {
    this.touchJumpHeld = false;
  }

  public setTouchBracing(bracing: boolean) {
    this.touchBracing = bracing;
  }

  public adjustCameraOrbit(deltaX: number, deltaY: number) {
    let nextYaw = this.camYawOffset - deltaX * 0.0065;
    while (nextYaw > Math.PI) nextYaw -= Math.PI * 2;
    while (nextYaw < -Math.PI) nextYaw += Math.PI * 2;
    this.camYawOffset = nextYaw;
    this.camPitchOffset = THREE.MathUtils.clamp(this.camPitchOffset + deltaY * 0.004, 0.16, 1.18);
  }

  public nudgeCameraAngle(yawDeltaRad: number, pitchDeltaRad: number) {
    let nextYaw = this.camYawOffset + yawDeltaRad;
    while (nextYaw > Math.PI) nextYaw -= Math.PI * 2;
    while (nextYaw < -Math.PI) nextYaw += Math.PI * 2;
    this.camYawOffset = nextYaw;
    this.camPitchOffset = THREE.MathUtils.clamp(this.camPitchOffset + pitchDeltaRad, 0.16, 1.18);
  }

  public adjustCameraZoom(delta: number) {
    this.camZoomOffset = THREE.MathUtils.clamp(this.camZoomOffset + delta, 0.65, 1.65);
  }

  public setCameraPreset(preset: CameraPreset) {
    if (preset === 'follow') {
      this.camYawOffset = 0;
      this.camPitchOffset = 0.44;
      this.camZoomOffset = 1.0;
    } else if (preset === 'side') {
      this.camYawOffset = Math.PI * 0.42;
      this.camPitchOffset = 0.34;
      this.camZoomOffset = 1.08;
    } else if (preset === 'top') {
      this.camYawOffset = 0;
      this.camPitchOffset = 1.12;
      this.camZoomOffset = 1.25;
    } else if (preset === 'front') {
      this.camYawOffset = Math.PI;
      this.camPitchOffset = 0.38;
      this.camZoomOffset = 1.05;
    }
  }

  public receiveRemoteInput(input: PlayerInputState, fromSlot?: PlayerSlot) {
    const slot: PlayerSlot = fromSlot ?? (this.mySlot === 1 ? 2 : 1);
    const prev = this.remoteInputsBySlot.get(slot);
    this.remoteInputsBySlot.set(slot, {
      ...input,
      jumpJustPressed: Boolean(prev?.jumpJustPressed || input.jumpJustPressed),
    });
  }

  public receiveRemoteSimSync(packet: SimSyncPacket) {
    this.latestRemoteSim = packet;
  }

  public showPingOnPlayer(ping: PingEvent) {
    const rig = this.playerRigs.get(ping.fromSlot);
    if (!rig) return;
    const colorMap: Record<PingEvent['type'], string> = {
      ready_jump: '#f59e0b',
      hold_steady: '#ef4444',
      turn_left: '#38bdf8',
      turn_right: '#10b981',
    };
    rig.showPing(ping.label, colorMap[ping.type]);
  }

  public setConnectionMeta(pingMs: number, partnerConnected: boolean) {
    this.pingMs = pingMs;
    this.partnerConnected = partnerConnected;
  }

  private sampleLocalInput(): PlayerInputState {
    let moveX = this.touchMove.x;
    let moveZ = this.touchMove.z;

    if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) moveX -= 1;
    if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) moveX += 1;
    if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) moveZ -= 1;
    if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) moveZ += 1;

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    const isBracing =
      this.touchBracing ||
      this.keysHeld.has('ShiftLeft') ||
      this.keysHeld.has('ShiftRight') ||
      this.keysHeld.has('KeyE');

    const jumpHeld = this.touchJumpHeld || this.keysHeld.has('Space');
    const jumpJustPressed = this.touchJumpQueued;
    this.touchJumpQueued = false;

    return {
      moveX,
      moveZ,
      jumpHeld,
      jumpJustPressed,
      isBracing,
      seq: ++this.inputSeq,
      camYaw: this.smoothPathYaw + this.camYawOffset,
    };
  }

  private samplePracticePartnerInput(localInput: PlayerInputState): PlayerInputState {
    if (!this.physics) return localInput;
    let mx = 0;
    let mz = 0;
    let manual = false;
    if (this.keysHeld.has('KeyJ')) { mx -= 1; manual = true; }
    if (this.keysHeld.has('KeyL')) { mx += 1; manual = true; }
    if (this.keysHeld.has('KeyI')) { mz -= 1; manual = true; }
    if (this.keysHeld.has('KeyK')) { mz += 1; manual = true; }

    if (manual) {
      const l = Math.hypot(mx, mz) || 1;
      return {
        moveX: mx / l,
        moveZ: mz / l,
        jumpHeld: this.keysHeld.has('KeyK'),
        jumpJustPressed: false,
        isBracing: this.keysHeld.has('KeyU'),
        seq: localInput.seq,
        camYaw: this.smoothPathYaw + this.camYawOffset,
      };
    }

    if (this.physics.p1.isHanging) {
      if (this.practiceHangStartSec < 0) {
        this.practiceHangStartSec = this.physics.elapsedSec;
      }
      const hangAge = this.physics.elapsedSec - this.practiceHangStartSec;
      // Show a brief synchronized 'panic-reach' (tangan terulur) reaction before bracing to hoist P1 safely
      const readyToBrace = hangAge >= 0.48;
      return {
        moveX: 0,
        moveZ: 0,
        jumpHeld: false,
        jumpJustPressed: false,
        isBracing: readyToBrace,
        seq: localInput.seq,
        camYaw: localInput.camYaw,
      };
    }
    this.practiceHangStartSec = -1;

    const span = this.physics.cargoProfile.gripSpan;
    const rightX = Math.cos(this.smoothPathYaw) * span;
    const rightZ = -Math.sin(this.smoothPathYaw) * span;
    const targetX = this.physics.p1.pos.x + rightX;
    const targetZ = this.physics.p1.pos.z + rightZ;
    const dx = targetX - this.physics.p2.pos.x;
    const dz = targetZ - this.physics.p2.pos.z;

    const invCos = Math.cos(localInput.camYaw);
    const invSin = Math.sin(localInput.camYaw);
    const corrCamX = dx * invCos - dz * invSin;
    const corrCamZ = dx * invSin + dz * invCos;

    return {
      moveX: THREE.MathUtils.clamp(localInput.moveX + corrCamX * 0.72, -1, 1),
      moveZ: THREE.MathUtils.clamp(localInput.moveZ + corrCamZ * 0.72, -1, 1),
      jumpHeld: localInput.jumpHeld,
      jumpJustPressed: localInput.jumpJustPressed,
      isBracing: localInput.isBracing,
      seq: localInput.seq,
      camYaw: localInput.camYaw,
    };
  }

  private updateOcclusionFade() {
    for (const m of this.fadedMeshes) {
      const mat = m.material as THREE.MeshToonMaterial;
      mat.opacity = 1;
    }
    this.fadedMeshes.clear();

    if (!this.routeWorld || this.routeWorld.occludables.length === 0) return;

    const ox = this.camera.position.x;
    const oy = this.camera.position.y;
    const oz = this.camera.position.z;
    const dx = _camTarget.x - ox;
    const dy = _camTarget.y - oy;
    const dz = _camTarget.z - oz;
    const lenSq = dx * dx + dy * dy + dz * dz;
    if (lenSq < 0.25) return;
    const invLenSq = 1 / lenSq;

    const list = this.routeWorld.occludables;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      m.getWorldPosition(_occPos);
      const px = _occPos.x - ox;
      const py = _occPos.y - oy;
      const pz = _occPos.z - oz;
      if (px * px + py * py + pz * pz > lenSq + 25) continue;
      const t = (px * dx + py * dy + pz * dz) * invLenSq;
      if (t <= 0.04 || t >= 0.96) continue;
      const cx = ox + dx * t - _occPos.x;
      const cy = oy + dy * t - _occPos.y;
      const cz = oz + dz * t - _occPos.z;
      if (cx * cx + cy * cy + cz * cz < 5.2) {
        const mat = m.material as THREE.MeshToonMaterial;
        mat.transparent = true;
        mat.opacity = 0.26;
        this.fadedMeshes.add(m);
      }
    }
  }

  /**
   * Drives Dynamic Pivot Point edge-tension feedback during fall-hang moments:
   * emits ledge friction dust/sparks & adds tactile camera shake proportional to edge drag.
   */
  private updateDynamicPivotSystem(dt: number) {
    if (!this.physics || !this.physics.dynamicPivotPos) {
      this.pivotSparkTimer = 0;
      return;
    }
    const tension = this.physics.pivotDragTension;
    const anyResisting = this.physics.players.some((pl) => pl.isResisting);
    if (tension > 0.55) {
      this.cameraShake.addImpulse((tension - 0.5) * (anyResisting ? 0.12 : 0.06) * dt * 10, 28);
    }
    if (anyResisting && this.cargoRig) {
      this.pivotSparkTimer += dt * (4.5 + tension * 8.0);
      if (this.pivotSparkTimer >= 1) {
        this.pivotSparkTimer -= 1;
        this.cargoRig.emitDustBurst(1, this.physics.activeSurfaceKind, this.currentBiomeId);
      }
    }
  }

  private updateBiomeCargoInteraction(
    dt: number,
    biomeId: RouteThemeId,
    stage: WeatherStage,
    eventIntensity: number,
  ) {
    this.cargoRig?.setBiomeAmbient(biomeId, stage, eventIntensity, dt);
  }

  private loop = (rafTime?: number) => {
    if (this.destroyed) return;

    const nowMs = typeof rafTime === 'number' ? rafTime : performance.now();
    if (!this.quality.isSoftwareGl) {
      this.frameId = requestAnimationFrame(this.loop);
      if (this.lastRenderMs > 0 && nowMs - this.lastRenderMs < this.targetFrameIntervalMs) {
        return;
      }
    }

    const rawDt = this.quality.isSoftwareGl
      ? this.clock.getDelta()
      : this.lastRenderMs > 0
        ? Math.max(0.001, (nowMs - this.lastRenderMs) / 1000)
        : 1 / 60;
    this.lastRenderMs = nowMs;

    const dt = Math.min(rawDt, 0.05);
    const elapsed = (nowMs - this.engineStartMs) * 0.001;
    this.quality.recordFrame(rawDt, nowMs, this.renderer);
    const curTier = this.quality.getActiveQuality();
    if (curTier !== this.lastActiveQualitySeen) {
      this.lastActiveQualitySeen = curTier;
      if (this.composer) {
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        this.composer.setPixelRatio(this.renderer.getPixelRatio());
        this.composer.setSize(w, h);
      }
    }

    if (this.mode === 'diorama') {
      const tod = computeTimeOfDaySnapshot(elapsed * 0.65, 0);
      syncGlobalTimeOfDayRim(tod, this.camera, this.skyDomeHandle, 0);
      this.skyboxManager.update({
        routeId: 'autumn',
        progressPct: 0,
        elapsed,
        eventIntensity: 0,
      });
      this.animeBloomPass?.setStrength(0.34, 0.76);
      this.routeWorld?.updateDynamicWorld(
        elapsed,
        dt,
        this.quality.getParticleRatio(),
        undefined,
        undefined,
        {
          biomeId: 'autumn',
          windBiasX: Math.sin(elapsed * 0.4) * 0.6,
          eventIntensity: 0,
          pixelRatio: this.renderer.getPixelRatio(),
          cargoIntegrity: 100,
          currentDist: 0,
          syncIntensity: 0.45,
          nightFactor: tod.nightFactor,
          fogColor: this.scene.fog instanceof THREE.Fog ? this.scene.fog.color : undefined,
          fogNear: this.scene.fog instanceof THREE.Fog ? this.scene.fog.near : undefined,
          fogFar: this.scene.fog instanceof THREE.Fog ? this.scene.fog.far : undefined,
        },
      );
      this.p1Rig?.animate(dt, 1.2, true, false, elapsed);
      this.p2Rig?.animate(dt, 1.2, true, false, elapsed + 0.4);
      if (this.cargoRig) {
        const swayRoll = Math.sin(elapsed * 2.2) * 0.045;
        const swayPitch = Math.cos(elapsed * 1.8) * 0.03;
        this.cargoRig.root.position.y = 1.0 + Math.abs(Math.sin(elapsed * 4.4)) * 0.035;
        this.cargoRig.meshGroup.rotation.set(swayPitch, 0, swayRoll);
        this.cargoRig.updateSecondaryMotion(swayPitch, swayRoll, 0.18, false, elapsed);
        this.cargoRig.setStressVisual(0, 100, elapsed);
        this.updateBiomeCargoInteraction(dt, 'autumn', 'sunny', 0);
        this.cargoRig.updateParticles(dt, this.cargoRig.root.position, 100, 0, 0, false, undefined, 'autumn');
        this.cargoRig.updateIndicator(0.18, false, elapsed);
        if (this.p1Rig && this.p2Rig) {
          const dioramaBeat = soundEngine.getMusicBeatPulse(elapsed);
          this.cargoRig.updateTaliGlow(
            [
              { slot: 1, pos: this.p1Rig.root.position },
              { slot: 2, pos: this.p2Rig.root.position },
            ],
            this.cargoRig.root.position,
            true,
            dioramaBeat.pulse,
            dioramaBeat.beatPhase,
            elapsed,
            dt,
            this.renderer.getPixelRatio(),
          );
        }
      }
      if (soundEngine.isRunning()) {
        soundEngine.updateSpatialAmbient('autumn', 'sunny', dt, 0);
      }
      // Frame the carrying duo & floating island arena clearly in the unobstructed center-upper viewport (adaptive for portrait/landscape)
      const dioramaAspectScale = 1 / THREE.MathUtils.clamp(this.camera.aspect / 1.1, 0.58, 1.0);
      this.camera.position.set(
        Math.sin(elapsed * 0.22) * 5.6 * dioramaAspectScale,
        3.45 + (dioramaAspectScale - 1) * 1.4,
        (7.6 + Math.cos(elapsed * 0.22) * 1.1) * dioramaAspectScale,
      );
      this.camera.lookAt(0, 0.35, -1.2);
      if (this.skyDomeMesh.visible) this.skyDomeMesh.position.copy(this.camera.position);
      this.runSceneCullingAndLOD(curTier, false);
      this.updateDamageFeedback(dt, elapsed, 100, false);
    } else if (this.mode === 'lobby_squad') {
      this.updateDamageFeedback(dt, elapsed, 100, false);
      const tod = computeTimeOfDaySnapshot(elapsed * 0.45, 22);
      syncGlobalTimeOfDayRim(tod, this.camera, this.skyDomeHandle, 0);
      this.skyboxManager.update({
        routeId: 'summer',
        progressPct: 0,
        elapsed,
        eventIntensity: 0,
      });
      let phase = 0;
      for (const rig of this.playerRigs.values()) {
        // Stationary speed = 0 lets chibi idle behaviors (wipe sweat, adjust clothes, look around) shine in lobby
        rig.animate(dt, 0, true, false, elapsed + phase);
        phase += 0.85;
      }
      if (this.cargoRig) {
        this.cargoRig.root.position.y = 0.82 + Math.sin(elapsed * 2.1) * 0.05;
        this.cargoRig.meshGroup.rotation.y = elapsed * 0.42;
        this.cargoRig.setStressVisual(0, 100, elapsed);
        this.updateBiomeCargoInteraction(dt, 'summer', 'sunny', 0);
        this.cargoRig.updateParticles(dt, this.cargoRig.root.position, 100, 0, 0, false, undefined, 'summer');
      }
      for (const item of this.lobbyAnimProps) {
        if (item.kind === 'npc') {
          item.obj.position.y = item.baseY + Math.abs(Math.sin(elapsed * 3.2 + item.phase)) * 0.09;
          const arm = item.obj.getObjectByName('waveArm');
          if (arm) arm.rotation.z = -2.35 + Math.sin(elapsed * 7.5 + item.phase) * 0.38;
        } else if (item.kind === 'cloud') {
          item.obj.position.x = item.baseX + Math.sin(elapsed * 0.28 + item.phase) * 1.4;
          item.obj.position.y = item.baseY + Math.cos(elapsed * 0.45 + item.phase) * 0.18;
        } else if (item.kind === 'flag') {
          item.obj.rotation.z = Math.sin(elapsed * 4.2 + item.phase) * 0.16;
        }
      }
      const nJoined = Math.max(1, this.playerRigs.size);
      const baseCamDist = nJoined >= 4 ? 8.35 : nJoined === 3 ? 7.65 : 6.95;
      const lobbyAspectScale = 1 / THREE.MathUtils.clamp(this.camera.aspect / 1.15, 0.56, 1.0);
      const camDist = baseCamDist * lobbyAspectScale;
      this.camera.position.set(
        Math.sin(elapsed * 0.2) * 0.22,
        2.08 + (lobbyAspectScale - 1) * 1.1,
        camDist,
      );
      this.camera.lookAt(0, 0.42, 0.25);
      if (this.skyDomeMesh.visible) this.skyDomeMesh.position.copy(this.camera.position);
    } else if (this.physics && this.cargoRig && this.routeWorld && !this.paused) {
      if (this.keysHeld.has('KeyQ')) this.nudgeCameraAngle(2.2 * dt, 0);
      if (this.keysHeld.has('KeyR')) this.nudgeCameraAngle(-2.2 * dt, 0);
      if (this.keysHeld.has('KeyZ')) this.nudgeCameraAngle(0, 1.1 * dt);
      if (this.keysHeld.has('KeyX')) this.nudgeCameraAngle(0, -1.1 * dt);

      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        const localInput = this.sampleLocalInput();

        const pathInfo = this.routeWorld.computePathProgress(this.physics.cargo.pos);
        let dYaw = pathInfo.pathYaw - this.smoothPathYaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        this.smoothPathYaw += dYaw * Math.min(1, dt * 2.6);

        const isAuthoritative = this.mode !== 'coop' || this.mySlot === 1;
        if (isAuthoritative) {
          const evStep = this.weatherController.step(
            dt,
            this.currentBiomeId,
            this.physics.outcome === 'playing' && pathInfo.progressPct < 94,
          );
          this.currentActiveEvent = evStep.event;
          if (evStep.justStartedTelegraph) {
            soundEngine.playWeatherWarning();
            hapticEngine.triggerWeatherShift(0.45);
          } else if (evStep.justActivated) {
            hapticEngine.triggerWeatherShift(0.85);
          }
        } else {
          if (this.latestRemoteSim?.weatherEvent !== undefined) {
            const prevId = this.currentActiveEvent?.id;
            const prevPhase = this.currentActiveEvent?.phase;
            this.weatherController.setExternalEvent(this.latestRemoteSim.weatherEvent);
            this.currentActiveEvent = this.latestRemoteSim.weatherEvent;
            if (this.currentActiveEvent && this.currentActiveEvent.id !== prevId) {
              soundEngine.playWeatherWarning();
              hapticEngine.triggerWeatherShift(0.45);
            } else if (
              this.currentActiveEvent &&
              prevPhase === 'telegraph' &&
              this.currentActiveEvent.phase === 'active'
            ) {
              hapticEngine.triggerWeatherShift(0.85);
            }
          } else if (this.currentActiveEvent) {
            const evStep = this.weatherController.step(dt, this.currentBiomeId, false);
            this.currentActiveEvent = evStep.event;
          }
        }

        const weatherState = this.biomeManager.update({
          route: this.physics.route,
          progressPct: pathInfo.progressPct,
          dt,
          elapsedSec: this.physics.elapsedSec,
          camera: this.camera,
          scene: this.scene,
          keyLight: this.keyLight,
          hemiLight: this.hemiLight,
          weatherPoints: this.routeWorld.weatherPoints,
          skyDome: this.skyDomeHandle,
          activeEvent: this.currentActiveEvent,
        });
        this.skyboxManager.update({
          routeId: this.physics.route.id,
          progressPct: pathInfo.progressPct,
          elapsed,
          eventIntensity: weatherState.eventIntensity,
        });
        const isFantasyEthereal =
          weatherState.biome.id === 'floating_ruins' ||
          weatherState.biome.id === 'rune_bridge' ||
          weatherState.biome.id === 'magic_forest' ||
          weatherState.biome.id === 'snow';
        this.animeBloomPass?.setStrength(
          isFantasyEthereal ? 0.48 + weatherState.eventIntensity * 0.1 : 0.34 + weatherState.eventIntensity * 0.08,
          isFantasyEthereal ? 0.7 : 0.76,
        );
        const inRange = this.physics.isInProximityRange();
        if (inRange && !this.wasInIdealRange && this.physics.outcome === 'playing') {
          const mePl = this.physics.getPlayer(this.mySlot) ?? this.physics.p1;
          const panX = THREE.MathUtils.clamp((this.physics.cargo.pos.x - mePl.pos.x) * 0.45, -1, 1);
          soundEngine.playCoopChime(panX, 0.35);
        }
        this.wasInIdealRange = inRange;
        const syncIntensity = THREE.MathUtils.clamp(
          (inRange ? 0.58 : 0.12) + (this.physics.coordinationBoostSec > 0 ? 0.42 : 0),
          0,
          1,
        );

        const intenseWeather =
          weatherState.eventIntensity >= 0.25 ||
          weatherState.status.stage === 'storm' ||
          weatherState.status.stage === 'rainy' ||
          weatherState.status.stage === 'snowy' ||
          Math.abs(weatherState.windBiasX) > 0.6;
        this.weatherComboActive = intenseWeather;
        if (this.physics.outcome === 'playing') {
          const anyHangingNow = this.physics.players.some((pl) => pl.isHanging);
          const goodSync = inRange && !anyHangingNow && this.physics.cargo.stressRatio < 0.78;
          if (intenseWeather && goodSync) {
            const stepRate = this.comboMultiplier >= 2.5 ? 0.22 : 0.28;
            this.comboProgress += dt * stepRate;
            if (this.comboProgress >= 1) {
              if (this.comboMultiplier < 3.0) {
                this.comboMultiplier = Math.min(3.0, Math.round((this.comboMultiplier + 0.5) * 10) / 10);
                this.comboMax = Math.max(this.comboMax, this.comboMultiplier);
                this.comboProgress = 0;
                const mePl = this.physics.getPlayer(this.mySlot) ?? this.physics.p1;
                const panX = THREE.MathUtils.clamp((this.physics.cargo.pos.x - mePl.pos.x) * 0.45, -1, 1);
                soundEngine.playCoopChime(panX, 0.55);
              } else {
                this.comboProgress = 1;
              }
            }
          } else if (!goodSync) {
            this.comboProgress = Math.max(0, this.comboProgress - dt * 0.65);
            if (this.comboProgress <= 0 && this.comboMultiplier > 1) {
              this.comboMultiplier = Math.max(1, Math.round((this.comboMultiplier - 0.5) * 10) / 10);
              this.comboProgress = this.comboMultiplier > 1 ? 0.55 : 0;
            }
          } else {
            this.comboProgress = Math.max(0, this.comboProgress - dt * 0.08);
          }
        }

        const weatherCtx = {
          biomeId: weatherState.biome.id,
          windBiasX: weatherState.windBiasX,
          eventIntensity: weatherState.eventIntensity,
          pixelRatio: this.renderer.getPixelRatio(),
          cargoIntegrity: this.physics.cargo.integrity,
          currentDist: pathInfo.currentDist,
          syncIntensity,
          nightFactor: weatherState.nightFactor,
          fogColor: this.scene.fog instanceof THREE.Fog ? this.scene.fog.color : undefined,
          fogNear: this.scene.fog instanceof THREE.Fog ? this.scene.fog.near : undefined,
          fogFar: this.scene.fog instanceof THREE.Fog ? this.scene.fog.far : undefined,
        };
        this.currentWeatherStatus = weatherState.status;
        this.currentBiomeName = weatherState.biome.levelTitle || weatherState.biome.name;
        this.currentBiomeId = weatherState.biome.id;
        this.physics.setDynamicWeather(weatherState.windMult, weatherState.frictionMult, weatherState.windBiasX);

        if (this.physics.outcome === 'playing') {
          soundEngine.updateSpatialAmbient(weatherState.biome.id, weatherState.status.stage, dt, weatherState.eventIntensity);
          soundEngine.updateBackgroundMusic(weatherState.biome.id, inRange);
          const meStressPl = this.physics.getPlayer(this.mySlot) ?? this.physics.p1;
          const stressPan = THREE.MathUtils.clamp((this.physics.cargo.pos.x - meStressPl.pos.x) * 0.45, -1, 1);
          soundEngine.updateCargoStressAudio(
            this.physics.cargo.integrity,
            this.physics.cargo.stressRatio,
            this.physics.cargo.wobbleIntensity ?? this.physics.wobbleIntensity,
            this.physics.cargoProfile.id,
            dt,
            stressPan,
          );
        } else {
          soundEngine.stopBackgroundMusic();
          soundEngine.stopCargoStressAudio();
        }
        const beat = soundEngine.getMusicBeatPulse(this.physics.elapsedSec);

        if (this.mode === 'coop') {
          const shouldSendNet = nowMs - this.lastNetSend > 32;
          if (shouldSendNet) {
            this.callbacks.onSendInput?.(localInput);
            this.lastNetSend = nowMs;
          }

          const inputsBySlot: Partial<Record<PlayerSlot, PlayerInputState>> = {};
          for (const slot of this.activeSlots) {
            if (slot === this.mySlot) {
              inputsBySlot[slot] = localInput;
            } else {
              const rem = this.remoteInputsBySlot.get(slot);
              if (rem) {
                inputsBySlot[slot] = { ...rem };
                rem.jumpJustPressed = false;
              }
            }
          }

          if (this.mySlot === 1) {
            this.physics.stepMulti(inputsBySlot, dt);
            this.routeWorld.updateDynamicWorld(
              this.physics.elapsedSec,
              dt,
              this.quality.getParticleRatio(),
              weatherState.fallSpeed,
              this.physics.cargo.pos,
              weatherCtx,
            );

            if (shouldSendNet) {
              const syncPlayers: SimPlayerSyncState[] = this.physics.players.map((pl) => ({
                slot: pl.slot,
                x: pl.pos.x,
                y: pl.pos.y,
                z: pl.pos.z,
                vx: pl.vel.x,
                vy: pl.vel.y,
                vz: pl.vel.z,
                yaw: pl.yaw,
                grounded: pl.grounded,
                bracing: pl.isBracing,
                hanging: pl.isHanging,
                pulling: pl.isPulling,
                resisting: Boolean(pl.isResisting),
                expr: pl.expression,
              }));
              const p1s = this.physics.p1;
              const p2s = this.physics.p2;
              this.callbacks.onSendSimSync?.({
                elapsedSec: this.physics.elapsedSec,
                p1: {
                  x: p1s.pos.x,
                  y: p1s.pos.y,
                  z: p1s.pos.z,
                  vx: p1s.vel.x,
                  vy: p1s.vel.y,
                  vz: p1s.vel.z,
                  yaw: p1s.yaw,
                  grounded: p1s.grounded,
                  bracing: p1s.isBracing,
                },
                p2: {
                  x: p2s.pos.x,
                  y: p2s.pos.y,
                  z: p2s.pos.z,
                  vx: p2s.vel.x,
                  vy: p2s.vel.y,
                  vz: p2s.vel.z,
                  yaw: p2s.yaw,
                  grounded: p2s.grounded,
                  bracing: p2s.isBracing,
                },
                players: syncPlayers,
                p1H: p1s.isHanging,
                p2H: p2s.isHanging,
                p1Pull: p1s.isPulling,
                p2Pull: p2s.isPulling,
                hangingSlot: this.physics.activeHangingSlot,
                rProg: this.physics.rescueProgress,
                pivot: this.physics.dynamicPivotPos,
                pivotTension: this.physics.pivotDragTension,
                cargo: {
                  x: this.physics.cargo.pos.x,
                  y: this.physics.cargo.pos.y,
                  z: this.physics.cargo.pos.z,
                  pitch: this.physics.cargo.tiltPitch,
                  roll: this.physics.cargo.tiltRoll,
                  yaw: this.physics.cargo.twistYaw,
                  integrity: this.physics.cargo.integrity,
                  crackStage: this.physics.cargo.crackStage,
                  stress: this.physics.cargo.stressRatio,
                  springX: this.physics.cargo.springOffsetX ?? 0,
                  springY: this.physics.cargo.springOffsetY ?? 0,
                  springZ: this.physics.cargo.springOffsetZ ?? 0,
                  springPitch: this.physics.cargo.springPitch ?? 0,
                  springRoll: this.physics.cargo.springRoll ?? 0,
                  wobblePitch: this.physics.cargo.wobblePitch ?? 0,
                  wobbleRoll: this.physics.cargo.wobbleRoll ?? 0,
                  wobbleIntensity: this.physics.wobbleIntensity,
                },
                weatherEvent: this.currentActiveEvent,
                outcome: this.physics.outcome === 'paused' ? 'playing' : this.physics.outcome,
              });
            }
          } else {
            this.physics.stepMulti(inputsBySlot, dt);
            if (this.latestRemoteSim) {
              const s = this.latestRemoteSim;
              const alpha = Math.min(1, dt * 16);
              if (s.players && s.players.length > 0) {
                for (const sp of s.players) {
                  const targetPl = this.physics.getPlayer(sp.slot);
                  if (!targetPl) continue;
                  targetPl.pos.x = THREE.MathUtils.lerp(targetPl.pos.x, sp.x, alpha);
                  targetPl.pos.y = THREE.MathUtils.lerp(targetPl.pos.y, sp.y, alpha);
                  targetPl.pos.z = THREE.MathUtils.lerp(targetPl.pos.z, sp.z, alpha);
                  targetPl.vel.x = sp.vx;
                  targetPl.vel.y = sp.vy;
                  targetPl.vel.z = sp.vz;
                  targetPl.yaw = sp.yaw;
                  targetPl.grounded = sp.grounded;
                  targetPl.isBracing = sp.bracing;
                  targetPl.isHanging = sp.hanging;
                  targetPl.isPulling = sp.pulling;
                  targetPl.isResisting = Boolean(sp.resisting);
                  if (sp.expr) targetPl.expression = sp.expr;
                }
              } else {
                this.physics.p1.pos.x = THREE.MathUtils.lerp(this.physics.p1.pos.x, s.p1.x, alpha);
                this.physics.p1.pos.y = THREE.MathUtils.lerp(this.physics.p1.pos.y, s.p1.y, alpha);
                this.physics.p1.pos.z = THREE.MathUtils.lerp(this.physics.p1.pos.z, s.p1.z, alpha);
                this.physics.p2.pos.x = THREE.MathUtils.lerp(this.physics.p2.pos.x, s.p2.x, alpha);
                this.physics.p2.pos.y = THREE.MathUtils.lerp(this.physics.p2.pos.y, s.p2.y, alpha);
                this.physics.p2.pos.z = THREE.MathUtils.lerp(this.physics.p2.pos.z, s.p2.z, alpha);
                this.physics.p1.isHanging = Boolean(s.p1H);
                this.physics.p2.isHanging = Boolean(s.p2H);
                this.physics.p1.isPulling = Boolean(s.p1Pull);
                this.physics.p2.isPulling = Boolean(s.p2Pull);
              }
              if (s.hangingSlot !== undefined) this.physics.activeHangingSlot = s.hangingSlot;
              if (typeof s.rProg === 'number') this.physics.rescueProgress = s.rProg;
              if (s.pivot !== undefined) this.physics.dynamicPivotPos = s.pivot ? { ...s.pivot } : null;
              if (typeof s.pivotTension === 'number') this.physics.pivotDragTension = s.pivotTension;
              this.physics.cargo.pos.x = THREE.MathUtils.lerp(this.physics.cargo.pos.x, s.cargo.x, alpha);
              this.physics.cargo.pos.y = THREE.MathUtils.lerp(this.physics.cargo.pos.y, s.cargo.y, alpha);
              this.physics.cargo.pos.z = THREE.MathUtils.lerp(this.physics.cargo.pos.z, s.cargo.z, alpha);
              this.physics.cargo.integrity = s.cargo.integrity;
              this.physics.cargo.crackStage = s.cargo.crackStage;
              this.physics.cargo.stressRatio = s.cargo.stress;
              if (typeof s.cargo.springX === 'number') this.physics.cargo.springOffsetX = s.cargo.springX;
              if (typeof s.cargo.springY === 'number') this.physics.cargo.springOffsetY = s.cargo.springY;
              if (typeof s.cargo.springZ === 'number') this.physics.cargo.springOffsetZ = s.cargo.springZ;
              if (typeof s.cargo.springPitch === 'number') this.physics.cargo.springPitch = s.cargo.springPitch;
              if (typeof s.cargo.springRoll === 'number') this.physics.cargo.springRoll = s.cargo.springRoll;
              if (typeof s.cargo.wobblePitch === 'number') this.physics.cargo.wobblePitch = s.cargo.wobblePitch;
              if (typeof s.cargo.wobbleRoll === 'number') this.physics.cargo.wobbleRoll = s.cargo.wobbleRoll;
              if (typeof s.cargo.wobbleIntensity === 'number') {
                this.physics.cargo.wobbleIntensity = s.cargo.wobbleIntensity;
                this.physics.wobbleIntensity = s.cargo.wobbleIntensity;
              }
              this.physics.stepVisualVerletRopes(dt);
              if (s.outcome !== 'playing' && this.physics.outcome === 'playing') {
                this.physics.outcome = s.outcome;
                soundEngine.stopAmbient();
                this.callbacks.onOutcome(s.outcome);
              }
            }
            this.routeWorld.updateDynamicWorld(
              this.physics.elapsedSec,
              dt,
              this.quality.getParticleRatio(),
              weatherState.fallSpeed,
              this.physics.cargo.pos,
              weatherCtx,
            );
          }
        } else {
          const p2In = this.samplePracticePartnerInput(localInput);
          this.physics.step(localInput, p2In, dt);
          this.routeWorld.updateDynamicWorld(
            this.physics.elapsedSec,
            dt,
            this.quality.getParticleRatio(),
            weatherState.fallSpeed,
            this.physics.cargo.pos,
            weatherCtx,
          );
        }

        this.updateDynamicPivotSystem(dt);

        // Sync 3D visual rigs for all 2-4 players + spring secondary cargo motion
        const { players, cargo } = this.physics;
        if (this.physics.outcome === 'victory') {
          const gp = this.routeWorld.goalPos;
          const gy = this.routeWorld.goalYaw;
          const rx = Math.cos(gy);
          const rz = -Math.sin(gy);
          const faceYaw = gy;
          const nPlayers = players.length;

          players.forEach((pl, idx) => {
            const rig = this.playerRigs.get(pl.slot);
            if (!rig) return;
            const spread = (idx - (nPlayers - 1) / 2) * 1.45;
            rig.root.position.set(gp.x + rx * spread, gp.y, gp.z + rz * spread);
            rig.root.rotation.y = faceYaw;
            rig.setAssistAnimState('none');
            rig.setExpression('celebrate');
            if (!rig.victoryEmote) {
              rig.triggerVictoryEmote(idx % 2 === 0 ? 'wave_cheer' : 'spin_joy');
            }
            rig.animate(dt, 0, true, false, elapsed + idx * 0.25);
          });

          this.cargoRig.root.position.set(
            gp.x - Math.sin(gy) * 1.6,
            gp.y + 0.85 + Math.sin(elapsed * 3) * 0.08,
            gp.z - Math.cos(gy) * 1.6,
          );
          this.cargoRig.meshGroup.rotation.set(0, gy, 0);
          this.cargoRig.indicatorRing.visible = false;
          this.cargoRig.setStressVisual(0, cargo.integrity, elapsed);
          this.cargoRig.updateMultiTether([], this.cargoRig.root.position, false, false);
          this.cargoRig.updateTaliGlow([], this.cargoRig.root.position, false, 0, 0, elapsed, dt, this.renderer.getPixelRatio());
          this.cargoRig.updateParticles(dt, this.cargoRig.root.position, 100, 0, 0, false);

          const orbitYaw = gy + Math.sin(elapsed * 0.45) * 0.52;
          _camTarget.set(gp.x, gp.y + 0.95, gp.z);
          _camDesired.set(
            gp.x + Math.sin(orbitYaw) * 5.6,
            gp.y + 2.7,
            gp.z + Math.cos(orbitYaw) * 5.6,
          );
          this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesired.x, 5, dt);
          this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesired.y, 5, dt);
          this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesired.z, 5, dt);
          this.camera.lookAt(_camTarget);
          this.updateDamageFeedback(dt, elapsed, 100, false);
        } else {
          let sumSpeed = 0;
          let anyBracing = false;
          let anyHanging = false;

          // Detect falling / dangling teammate crisis for synchronized 'tangan terulur' ('panic-reach') reaction
          const crisisTarget =
            players.find((pl) => pl.isHanging) ||
            players.find((pl) => !pl.grounded && pl.vel.y < -3.0 && pl.pos.y < cargo.pos.y - 0.5) ||
            null;
          const inCrisis = Boolean(crisisTarget);
          if (inCrisis && !this.wasPartnerCrisis) {
            this.syncedPanicStartSec = this.physics.elapsedSec;
          }
          this.wasPartnerCrisis = inCrisis;
          const panicSyncPhase = inCrisis ? this.physics.elapsedSec - this.syncedPanicStartSec : 0;

          const weightProfile = this.physics.getCargoWeightProfile();
          players.forEach((pl, idx) => {
            const rig = this.playerRigs.get(pl.slot);
            if (!rig) return;
            const pSpeed = Math.hypot(pl.vel.x, pl.vel.z);
            sumSpeed += pSpeed;
            if (pl.isBracing) anyBracing = true;
            if (pl.isHanging) anyHanging = true;

            const isReachingOut = Boolean(
              crisisTarget &&
              crisisTarget.slot !== pl.slot &&
              !pl.isHanging &&
              !pl.isResisting &&
              !pl.isBracing,
            );

            let visualYaw = pl.yaw;
            if (isReachingOut && crisisTarget) {
              const targetYaw = Math.atan2(
                crisisTarget.pos.x - pl.pos.x,
                crisisTarget.pos.z - pl.pos.z,
              );
              let yDiff = targetYaw - rig.root.rotation.y;
              while (yDiff > Math.PI) yDiff -= Math.PI * 2;
              while (yDiff < -Math.PI) yDiff += Math.PI * 2;
              visualYaw = rig.root.rotation.y + yDiff * Math.min(1, dt * 14);
            }

            rig.root.position.set(pl.pos.x, pl.pos.y, pl.pos.z);
            rig.root.rotation.y = visualYaw;
            rig.setAssistAnimState(
              pl.isHanging
                ? 'panic-struggle'
                : pl.isResisting
                  ? 'bracing-resistance'
                  : isReachingOut
                    ? 'panic-reach'
                    : pl.isPulling
                      ? 'bracing-heave'
                      : 'none',
            );
            rig.setExpression(
              pl.isHanging || isReachingOut
                ? 'panic'
                : pl.isResisting || pl.isPulling
                  ? 'focus'
                  : pl.expression,
            );
            rig.animate(
              dt,
              pSpeed,
              pl.grounded,
              pl.isBracing,
              this.physics!.elapsedSec + idx * 0.35,
              {
                hanging: pl.isHanging,
                pulling: pl.isPulling,
                resisting: Boolean(pl.isResisting),
                reachingOut: isReachingOut,
                syncPhase: panicSyncPhase,
                pivotTension: this.physics!.pivotDragTension,
                cargoWeight: weightProfile.weightFactor,
                isFragile: weightProfile.isFragile,
                surfaceKind: this.physics!.activeSurfaceKind,
                biomeId: weatherState.biome.id,
              },
            );
          });

          const springX = cargo.springOffsetX ?? 0;
          const springY = cargo.springOffsetY ?? 0;
          const springZ = cargo.springOffsetZ ?? 0;
          const springPitch = cargo.springPitch ?? 0;
          const springRoll = cargo.springRoll ?? 0;
          this.cargoRig.root.position.set(cargo.pos.x + springX, cargo.pos.y + springY, cargo.pos.z + springZ);
          this.cargoRig.meshGroup.rotation.set(
            cargo.tiltPitch + springPitch,
            cargo.twistYaw,
            cargo.tiltRoll + springRoll,
          );
          this.cargoRig.updateSecondaryMotion(
            springPitch,
            springRoll,
            cargo.stressRatio,
            anyBracing,
            this.physics.elapsedSec,
          );
          this.cargoRig.setCrackStage(cargo.crackStage);
          this.cargoRig.setStressVisual(cargo.stressRatio, cargo.integrity, this.physics.elapsedSec);
          this.updateBiomeCargoInteraction(
            dt,
            weatherState.biome.id,
            weatherState.status.stage,
            weatherState.eventIntensity,
          );
          this.cargoRig.updateIndicator(cargo.stressRatio, anyBracing, this.physics.elapsedSec);

          const carrierPositions = players.map((pl) => ({ slot: pl.slot, pos: pl.pos }));
          const isRopeCargo = this.physics.cargoProfile.id === 'rope';
          this.cargoRig.updateMultiTether(
            carrierPositions,
            this.cargoRig.root.position,
            anyHanging && isRopeCargo,
            isRopeCargo,
            isRopeCargo ? this.physics.getVerletRopes() : undefined,
          );
          this.cargoRig.updateTaliGlow(
            carrierPositions,
            this.cargoRig.root.position,
            inRange && !anyHanging && !inCrisis && this.physics.outcome === 'playing',
            beat.pulse,
            beat.beatPhase,
            this.physics.elapsedSec,
            dt,
            this.renderer.getPixelRatio(),
          );

          const cargoSpeed = sumSpeed / Math.max(1, players.length);
          this.cargoRig.updateParticles(
            dt,
            this.cargoRig.root.position,
            cargo.integrity,
            cargo.stressRatio,
            cargoSpeed,
            anyBracing,
            this.physics.activeSurfaceKind,
            weatherState.biome.id,
          );
          this.cargoTrail?.update(
            dt,
            cargo.pos,
            this.physics.getCargoGroundSurface(),
            cargo.twistYaw,
            cargoSpeed,
            weightProfile.weightFactor,
            cargo.wobbleIntensity ?? this.physics.wobbleIntensity,
            weatherState.biome.id,
          );
        }

        // Per-peer Spatial WebRTC Proximity Voice Audio update (supports 2-4 players!)
        if (this.mode === 'coop') {
          const mePlayer = this.physics.getPlayer(this.mySlot) ?? this.physics.p1;
          const camYaw = this.smoothPathYaw + this.camYawOffset;
          const cosC = Math.cos(camYaw);
          const sinC = Math.sin(camYaw);
          for (const rosterMember of this.activeRoster) {
            if (rosterMember.slot === this.mySlot) continue;
            const peerSim = this.physics.getPlayer(rosterMember.slot);
            if (!peerSim) continue;
            const dxV = peerSim.pos.x - mePlayer.pos.x;
            const dyV = peerSim.pos.y - mePlayer.pos.y;
            const dzV = peerSim.pos.z - mePlayer.pos.z;
            const distV = Math.hypot(dxV, dyV, dzV);
            const panX = dxV * cosC - dzV * sinC;
            voiceProximityEngine.updatePeerSpatial(rosterMember.playerId, distV, 11.5, panX);
          }
        } else {
          voiceProximityEngine.updateSpatialProximity(2.0, 11.5, 0);
        }

        // Keep tight shadow frustum centered on cargo and track real-time day-night sun direction
        this.keyLight.target.position.set(cargo.pos.x, cargo.pos.y, cargo.pos.z);
        this.keyLight.position.set(
          cargo.pos.x + weatherState.sunDir.x * 16,
          cargo.pos.y + Math.max(11, Math.abs(weatherState.sunDir.y) * 20),
          cargo.pos.z + weatherState.sunDir.z * 16,
        );

        // Record Ghost Run frame at ~4Hz
        const p1 = this.physics.p1;
        const p2 = this.physics.p2;
        if (
          this.physics.outcome === 'playing' &&
          this.physics.elapsedSec - this.lastGhostSampleTime >= 0.25 &&
          this.recordedGhostFrames.length < 4200
        ) {
          this.lastGhostSampleTime = this.physics.elapsedSec;
          this.recordedGhostFrames.push({
            t: Math.round(this.physics.elapsedSec * 100) / 100,
            p1x: Math.round(p1.pos.x * 100) / 100,
            p1y: Math.round(p1.pos.y * 100) / 100,
            p1z: Math.round(p1.pos.z * 100) / 100,
            p2x: Math.round(p2.pos.x * 100) / 100,
            p2y: Math.round(p2.pos.y * 100) / 100,
            p2z: Math.round(p2.pos.z * 100) / 100,
            cx: Math.round(cargo.pos.x * 100) / 100,
            cy: Math.round(cargo.pos.y * 100) / 100,
            cz: Math.round(cargo.pos.z * 100) / 100,
            cpitch: Math.round(cargo.tiltPitch * 1000) / 1000,
            cyaw: Math.round(cargo.twistYaw * 1000) / 1000,
            croll: Math.round(cargo.tiltRoll * 1000) / 1000,
          });
        }

        // Interpolate Ghost Run
        if (this.ghostRun && this.ghostP1Rig && this.ghostP2Rig && this.ghostCargoRig) {
          const frames = this.ghostRun.frames;
          const tNow = this.physics.elapsedSec;
          let gIdx = 0;
          while (gIdx < frames.length - 2 && frames[gIdx + 1].t < tNow) {
            gIdx++;
          }
          const a = frames[gIdx];
          const b = frames[Math.min(frames.length - 1, gIdx + 1)];
          const spanT = Math.max(0.001, b.t - a.t);
          const alpha = b === a ? 1 : THREE.MathUtils.clamp((tNow - a.t) / spanT, 0, 1);

          const gx1 = THREE.MathUtils.lerp(a.p1x, b.p1x, alpha);
          const gy1 = THREE.MathUtils.lerp(a.p1y, b.p1y, alpha);
          const gz1 = THREE.MathUtils.lerp(a.p1z, b.p1z, alpha);
          const gx2 = THREE.MathUtils.lerp(a.p2x, b.p2x, alpha);
          const gy2 = THREE.MathUtils.lerp(a.p2y, b.p2y, alpha);
          const gz2 = THREE.MathUtils.lerp(a.p2z, b.p2z, alpha);
          const gcx = THREE.MathUtils.lerp(a.cx, b.cx, alpha);
          const gcy = THREE.MathUtils.lerp(a.cy, b.cy, alpha);
          const gcz = THREE.MathUtils.lerp(a.cz, b.cz, alpha);

          this.ghostP1Rig.root.position.set(gx1, gy1, gz1);
          this.ghostP1Rig.root.rotation.y = this.smoothPathYaw + Math.PI;
          this.ghostP1Rig.animate(dt, 2.0, true, false, tNow);

          this.ghostP2Rig.root.position.set(gx2, gy2, gz2);
          this.ghostP2Rig.root.rotation.y = this.smoothPathYaw + Math.PI;
          this.ghostP2Rig.animate(dt, 2.0, true, false, tNow + 0.35);

          this.ghostCargoRig.root.position.set(gcx, gcy, gcz);
          this.ghostCargoRig.meshGroup.rotation.set(
            THREE.MathUtils.lerp(a.cpitch, b.cpitch, alpha),
            THREE.MathUtils.lerp(a.cyaw, b.cyaw, alpha),
            THREE.MathUtils.lerp(a.croll, b.croll, alpha),
          );

          _ghostVec.x = gcx;
          _ghostVec.y = gcy;
          _ghostVec.z = gcz;
          this.ghostProgressPct = this.routeWorld.computePathProgress(_ghostVec).progressPct;
        }

        // Squad Centroid Auto-Zoom + Cinematic High-Tension Framing
        if (this.physics.outcome !== 'victory') {
          const highTension = cargo.integrity < 30 || cargo.stressRatio > 0.72 || cargo.crackStage >= 2;
          this.cinematicActive = this.cinematicMode && highTension;
          this.cinematicBlend = THREE.MathUtils.damp(this.cinematicBlend, this.cinematicActive ? 1 : 0, 3.2, dt);

          const baseCamYaw = this.smoothPathYaw + this.camYawOffset;
          const cinematicPan = Math.sin(this.physics.elapsedSec * 0.72) * 0.48 + 0.58;
          const effectiveCamYaw = baseCamYaw + cinematicPan * this.cinematicBlend;

          let minPx = Infinity, maxPx = -Infinity, minPz = Infinity, maxPz = -Infinity;
          let sumPx = 0, sumPz = 0;
          for (const pl of players) {
            minPx = Math.min(minPx, pl.pos.x);
            maxPx = Math.max(maxPx, pl.pos.x);
            minPz = Math.min(minPz, pl.pos.z);
            maxPz = Math.max(maxPz, pl.pos.z);
            sumPx += pl.pos.x;
            sumPz += pl.pos.z;
          }
          const span = Math.hypot(maxPx - minPx, maxPz - minPz);
          const normalZoom = (7.4 + Math.max(0, span - 2.0) * 1.1) * this.camZoomOffset;
          const cinematicZoom = 4.9 + span * 0.72;
          const activeZoom = THREE.MathUtils.lerp(normalZoom, cinematicZoom, this.cinematicBlend);
          const activePitch = THREE.MathUtils.lerp(this.camPitchOffset, 0.23, this.cinematicBlend);

          const leadX = -Math.sin(this.smoothPathYaw) * THREE.MathUtils.lerp(0.8, 0.1, this.cinematicBlend);
          const leadZ = -Math.cos(this.smoothPathYaw) * THREE.MathUtils.lerp(0.8, 0.1, this.cinematicBlend);
          const midFocusX = (sumPx + cargo.pos.x) / (players.length + 1);
          const midFocusZ = (sumPz + cargo.pos.z) / (players.length + 1);
          let targetX = THREE.MathUtils.lerp(cargo.pos.x + leadX, midFocusX, this.cinematicBlend);
          let targetY = THREE.MathUtils.lerp(cargo.pos.y + 0.4, cargo.pos.y + 0.12, this.cinematicBlend);
          let targetZ = THREE.MathUtils.lerp(cargo.pos.z + leadZ, midFocusZ, this.cinematicBlend);
          if (this.physics.dynamicPivotPos) {
            const pv = this.physics.dynamicPivotPos;
            targetX = THREE.MathUtils.lerp(targetX, pv.x, 0.34);
            targetY = THREE.MathUtils.lerp(targetY, pv.y + 0.25, 0.28);
            targetZ = THREE.MathUtils.lerp(targetZ, pv.z, 0.34);
          }
          _camTarget.set(targetX, targetY, targetZ);

          const horizDist = Math.cos(activePitch) * activeZoom;
          const vertDist = Math.sin(activePitch) * activeZoom + THREE.MathUtils.lerp(1.6, 0.95, this.cinematicBlend);
          _camDesired.set(
            _camTarget.x + Math.sin(effectiveCamYaw) * horizDist,
            _camTarget.y + vertDist,
            _camTarget.z + Math.cos(effectiveCamYaw) * horizDist,
          );

          _camBasePos.x = THREE.MathUtils.damp(_camBasePos.x, _camDesired.x, 7.5, dt);
          _camBasePos.y = THREE.MathUtils.damp(_camBasePos.y, _camDesired.y, 7.5, dt);
          _camBasePos.z = THREE.MathUtils.damp(_camBasePos.z, _camDesired.z, 7.5, dt);

          this.cameraShake.update(dt, {
            stressRatio: cargo.stressRatio,
            integrity: cargo.integrity,
            surfaceKind: this.physics.activeSurfaceKind,
            playerSpeed: this.physics.localPlayerSpeed,
            grounded: this.physics.localPlayerGrounded,
            landingImpact: this.physics.lastLandingImpact,
            slipImpulse: this.physics.slipImpulse,
            isHanging: players.some((pl) => pl.isHanging),
          });

          this.camera.position.set(
            _camBasePos.x + this.cameraShake.offsetX,
            _camBasePos.y + this.cameraShake.offsetY,
            _camBasePos.z,
          );
          this.camera.lookAt(_camTarget);
          this.camera.rotateZ(this.cameraShake.offsetRoll);
          if (this.skyDomeMesh.visible) this.skyDomeMesh.position.copy(this.camera.position);
          this.updateDamageFeedback(dt, elapsed, cargo.integrity, this.physics.outcome === 'playing');
        }

        this.runSceneCullingAndLOD(curTier, false);

        if (nowMs - this.lastOcclusionCheck > 80) {
          this.lastOcclusionCheck = nowMs;
          this.updateOcclusionFade();
        }

        if (nowMs - this.lastHudPush > 66) {
          this.lastHudPush = nowMs;
          this.pushTelemetryNow();
        }
      }
    }

    this.updateDevOverlay(nowMs);

    if (this.composer && !this.quality.isSoftwareGl && this.quality.shouldUseComposer()) {
      if (this.animeBloomPass) {
        this.animeBloomPass.enabled = this.quality.shouldUseBloom();
      }
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.quality.isSoftwareGl) {
      afterDraw(this.renderer, this.loop, (id) => {
        this.frameId = id;
      });
    }
  };

  private onResize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  public dispose() {
    this.destroyed = true;
    soundEngine.stopAmbient();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.keyDownHandler);
    window.removeEventListener('keyup', this.keyUpHandler);
    window.removeEventListener('blur', this.blurHandler);
    window.removeEventListener('resize', this.resizeHandler);
    this.renderer.domElement.removeEventListener('wheel', this.wheelHandler);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler);
    this.clearActiveWorld();
    this.devDebugGroup.traverse((obj) => {
      if ((obj as THREE.Line).isLine || (obj as THREE.LineSegments).isLineSegments) {
        const l = obj as THREE.Line;
        l.geometry?.dispose();
        const mat = l.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      }
    });
    if (this.devHudEl && this.devHudEl.parentElement === this.container) {
      this.container.removeChild(this.devHudEl);
    }
    this.devHudEl = null;
    if (this.damageVignetteEl && this.damageVignetteEl.parentElement === this.container) {
      this.container.removeChild(this.damageVignetteEl);
    }
    this.damageVignetteEl = null;
    this.skyDomeMesh?.geometry?.dispose();
    this.skyboxManager?.dispose();
    this.depthTex1?.dispose();
    this.depthTex2?.dispose();
    this.outlineCelPass?.dispose();
    this.animeBloomPass?.dispose();
    this.damageFeedbackPass?.dispose();
    this.composer?.dispose();
    this.composer = null;
    this.outlineCelPass = null;
    this.animeBloomPass = null;
    this.damageFeedbackPass = null;
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
