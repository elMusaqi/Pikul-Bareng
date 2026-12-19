import * as THREE from 'three';
import type { QualityTier } from '../types/game';

export function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export function afterDraw(
  renderer: THREE.WebGLRenderer,
  cb: () => void,
  setTimerId: (id: number) => void,
) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (!gl || typeof gl.fenceSync !== 'function') {
    setTimerId(window.setTimeout(cb, 80));
    return;
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      setTimerId(window.setTimeout(poll, 5));
    } else {
      if (sync) gl.deleteSync(sync);
      setTimerId(window.setTimeout(cb, 80));
    }
  };
  setTimerId(window.setTimeout(poll, 5));
}

export class QualityManager {
  public readonly isSoftwareGl: boolean;
  private tierPreference: QualityTier = 'high';
  private activeQuality: 'low' | 'medium' | 'high' = 'high';
  private frameTimes: number[] = [];
  private frameSum = 0;
  private fps = 60;
  private lastScaleCheck = 0;

  constructor() {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.tierPreference = 'high';
    this.activeQuality = 'high';
  }

  public setTierPreference(tier: QualityTier, renderer: THREE.WebGLRenderer) {
    this.tierPreference = tier;
    if (tier !== 'auto') {
      this.activeQuality = tier;
      this.applyToRenderer(renderer);
    }
  }

  public getTierPreference(): QualityTier {
    return this.tierPreference;
  }

  public getActiveQuality(): 'low' | 'medium' | 'high' {
    return this.activeQuality;
  }

  public getFps(): number {
    return this.fps;
  }

  public getParticleRatio(): number {
    if (this.activeQuality === 'low') return 0.35;
    if (this.activeQuality === 'medium') return 0.68;
    return 1.0;
  }

  public applyToRenderer(renderer: THREE.WebGLRenderer) {
    if (this.isSoftwareGl) {
      renderer.setPixelRatio(1);
      renderer.shadowMap.enabled = false;
      return;
    }

    const dpr = window.devicePixelRatio || 1;
    if (this.activeQuality === 'low') {
      renderer.setPixelRatio(Math.min(dpr, 0.85));
      renderer.shadowMap.enabled = false;
    } else if (this.activeQuality === 'medium') {
      renderer.setPixelRatio(Math.min(dpr, 1.0));
      renderer.shadowMap.enabled = true;
    } else {
      // Cap DPR at 1.25 on high so retina mobile/laptop screens avoid massive pixel fill-rate lag
      renderer.setPixelRatio(Math.min(dpr, 1.25));
      renderer.shadowMap.enabled = true;
    }
  }

  public shouldUseComposer(): boolean {
    return !this.isSoftwareGl && this.activeQuality !== 'low';
  }

  public shouldUseBloom(): boolean {
    return !this.isSoftwareGl && this.activeQuality === 'high';
  }

  public recordFrame(dt: number, nowMs: number, renderer: THREE.WebGLRenderer): boolean {
    if (dt <= 0) return false;
    this.frameTimes.push(dt);
    this.frameSum += dt;
    if (this.frameTimes.length > 30) {
      this.frameSum -= this.frameTimes.shift()!;
    }
    const avgDt = this.frameSum / this.frameTimes.length;
    this.fps = Math.min(144, Math.round(1 / Math.max(0.006, avgDt)));

    if (this.isSoftwareGl) return false;
    if (nowMs - this.lastScaleCheck < 2200 || this.frameTimes.length < 24) return false;
    this.lastScaleCheck = nowMs;

    // In 'auto' mode adapt aggressively; even if user left 'high' selected, protect against severe lag (<38 FPS)
    const downThreshold = this.tierPreference === 'auto' ? 48 : 38;
    if (this.fps < downThreshold && this.activeQuality !== 'low') {
      this.activeQuality = this.activeQuality === 'high' ? 'medium' : 'low';
      this.applyToRenderer(renderer);
      return true;
    } else if (this.tierPreference === 'auto' && this.fps > 58 && this.activeQuality === 'low') {
      this.activeQuality = 'medium';
      this.applyToRenderer(renderer);
      return true;
    }
    return false;
  }
}
