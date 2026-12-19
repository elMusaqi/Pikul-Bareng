import type { CargoType, PingType, RouteThemeId, WeatherStage } from '../types/game';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastStepTime = 0;

  // Procedural weather & 3D spatial biome ambient nodes
  private noiseBuffer: AudioBuffer | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientAccentTimer = 0;
  private spatialBirdTimer = 1.1;
  private spatialChimeTimer = 2.0;
  private spatialWindTimer = 2.6;
  private spatialLeafTimer = 1.6;
  private lastRopeStrainTime = 0;
  private lastCoopChimeTime = 0;
  private listenerConfigured = false;
  private ambientPhase = 0;
  private cargoStressTimer = 0.25;
  private cargoStressStep = 0;

  // Procedural 116-BPM background music rhythm state for synchronized Tali Glow
  private readonly bgmBpm = 116;
  private readonly bgmBeatSec = 60 / 116;
  private bgmActive = false;
  private bgmOriginTime = 0;
  private bgmNextStepTime = 0;
  private bgmStepIdx = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.listenerConfigured) {
      this.configureListener(this.ctx);
    }
    return this.ctx;
  }

  private configureListener(ctx: AudioContext) {
    this.listenerConfigured = true;
    const l = ctx.listener;
    if (!l) return;
    const t = ctx.currentTime;
    if (l.positionX) {
      l.positionX.setValueAtTime(0, t);
      l.positionY.setValueAtTime(1.5, t);
      l.positionZ.setValueAtTime(0, t);
    } else if (typeof l.setPosition === 'function') {
      l.setPosition(0, 1.5, 0);
    }
    if (l.forwardX) {
      l.forwardX.setValueAtTime(0, t);
      l.forwardY.setValueAtTime(0, t);
      l.forwardZ.setValueAtTime(-1, t);
      l.upX.setValueAtTime(0, t);
      l.upY.setValueAtTime(1, t);
      l.upZ.setValueAtTime(0, t);
    } else if (typeof l.setOrientation === 'function') {
      l.setOrientation(0, 0, -1, 0, 1, 0);
    }
  }

  public unlock() {
    this.ensureContext();
  }

  public isRunning(): boolean {
    return !this.muted && Boolean(this.ctx && this.ctx.state === 'running');
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm pink-ish noise
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.08) * 1.6));
    }
    this.noiseBuffer = buf;
    return buf;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopAmbient();
    } else {
      this.ensureContext();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public stopAmbient() {
    this.stopBackgroundMusic();
    this.stopCargoStressAudio();
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
    }
  }

  public stopCargoStressAudio() {
    this.cargoStressTimer = 0.25;
  }

  public stopBackgroundMusic() {
    this.bgmActive = false;
  }

  public getMusicBeatPulse(fallbackElapsedSec = 0): { pulse: number; beatPhase: number; bpm: number } {
    let elapsedBeats: number;
    if (!this.muted && this.ctx && this.ctx.state === 'running' && this.bgmActive) {
      elapsedBeats = Math.max(0, (this.ctx.currentTime - this.bgmOriginTime) / this.bgmBeatSec);
    } else {
      elapsedBeats = Math.max(0, fallbackElapsedSec / this.bgmBeatSec);
    }
    const beatPhase = elapsedBeats - Math.floor(elapsedBeats);
    // Sharp musical attack on the downbeat followed by warm exponential tail
    const attack = Math.min(1, beatPhase / 0.08);
    const decay = Math.pow(Math.max(0, 1 - beatPhase * 0.92), 2.1);
    const pulse = 0.14 + 0.86 * attack * decay;
    return { pulse, beatPhase, bpm: this.bgmBpm };
  }

  public updateBackgroundMusic(biomeId: RouteThemeId, inIdealRange: boolean) {
    if (this.muted) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    if (!this.bgmActive) {
      this.bgmActive = true;
      this.bgmOriginTime = now + 0.04;
      this.bgmNextStepTime = this.bgmOriginTime;
      this.bgmStepIdx = 0;
    }

    // Half-beat (eighth-note) scheduling lookahead
    const stepSec = this.bgmBeatSec * 0.5;
    if (this.bgmNextStepTime < now - 0.25) {
      const stepsAhead = Math.ceil((now + 0.04 - this.bgmOriginTime) / stepSec);
      this.bgmStepIdx = Math.max(0, stepsAhead);
      this.bgmNextStepTime = this.bgmOriginTime + this.bgmStepIdx * stepSec;
    }

    const scales: Record<RouteThemeId, number[]> = {
      autumn: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25], // warm C major pentatonic
      summer: [293.66, 329.63, 369.99, 440.0, 493.88, 587.33], // bright D major pentatonic
      rain: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0], // cozy A minor pentatonic
      snow: [329.63, 392.0, 440.0, 493.88, 587.33, 659.25], // crisp alpine E minor/celesta
      floating_ruins: [261.63, 329.63, 392.0, 493.88, 523.25, 659.25], // dreamy Cmaj7
      rune_bridge: [246.94, 293.66, 369.99, 440.0, 493.88, 587.33], // heroic Bm7
      magic_forest: [261.63, 293.66, 349.23, 392.0, 440.0, 523.25], // lush F-lift pentatonic
    };
    const scale = scales[biomeId] || scales.autumn;
    const melodyPattern = [0, 2, 4, 3, 2, 5, 4, 1, 0, 3, 4, 2, 5, 4, 3, 1];
    const bassPattern = [0, 0, 2, 1];

    while (this.bgmNextStepTime < now + 0.16) {
      const step = this.bgmStepIdx;
      const t = this.bgmNextStepTime;
      const isDownbeat = step % 2 === 0;
      const beatInBar = Math.floor(step / 2) % 4;

      // Soft pulsing bass anchor on beats 0 & 2
      if (isDownbeat && (beatInBar === 0 || beatInBar === 2)) {
        const barIdx = Math.floor(step / 8) % bassPattern.length;
        const bassFreq = scale[bassPattern[barIdx]] * 0.5;
        const bOsc = ctx.createOscillator();
        const bGain = ctx.createGain();
        bOsc.type = 'triangle';
        bOsc.frequency.setValueAtTime(bassFreq, t);
        bGain.gain.setValueAtTime(0.0005, t);
        bGain.gain.linearRampToValueAtTime(inIdealRange ? 0.032 : 0.022, t + 0.015);
        bGain.gain.exponentialRampToValueAtTime(0.0004, t + 0.36);
        bOsc.connect(bGain).connect(ctx.destination);
        bOsc.start(t);
        bOsc.stop(t + 0.38);
      }

      // Light off-beat pulse tick for unmistakable rhythm feel
      if (isDownbeat || inIdealRange) {
        const tickOsc = ctx.createOscillator();
        const tickGain = ctx.createGain();
        tickOsc.type = isDownbeat ? 'sine' : 'triangle';
        tickOsc.frequency.setValueAtTime(isDownbeat ? 120 : 880, t);
        if (isDownbeat) tickOsc.frequency.exponentialRampToValueAtTime(58, t + 0.06);
        tickGain.gain.setValueAtTime(0.0005, t);
        tickGain.gain.linearRampToValueAtTime(isDownbeat ? 0.026 : 0.007, t + 0.008);
        tickGain.gain.exponentialRampToValueAtTime(0.0004, t + (isDownbeat ? 0.08 : 0.04));
        tickOsc.connect(tickGain).connect(ctx.destination);
        tickOsc.start(t);
        tickOsc.stop(t + 0.09);
      }

      // Cheerful marimba/kalimba melody pluck
      if (isDownbeat || step % 4 === 3 || (inIdealRange && step % 2 === 1)) {
        const noteFreq = scale[melodyPattern[step % melodyPattern.length]] * (biomeId === 'snow' ? 1.5 : 1.0);
        const mOsc = ctx.createOscillator();
        const mGain = ctx.createGain();
        mOsc.type = biomeId === 'snow' || biomeId === 'floating_ruins' ? 'sine' : 'triangle';
        mOsc.frequency.setValueAtTime(noteFreq, t);
        const peakVol = inIdealRange ? 0.026 : 0.017;
        mGain.gain.setValueAtTime(0.0005, t);
        mGain.gain.linearRampToValueAtTime(peakVol, t + 0.01);
        mGain.gain.exponentialRampToValueAtTime(0.0004, t + 0.24);
        mOsc.connect(mGain).connect(ctx.destination);
        mOsc.start(t);
        mOsc.stop(t + 0.26);
      }

      // Harmonic shimmer bell on bar downbeats when squad is in ideal co-op distance
      if (inIdealRange && step % 4 === 0) {
        const harmFreq = scale[(melodyPattern[step % melodyPattern.length] + 2) % scale.length] * 2;
        const hOsc = ctx.createOscillator();
        const hGain = ctx.createGain();
        hOsc.type = 'sine';
        hOsc.frequency.setValueAtTime(harmFreq, t);
        hGain.gain.setValueAtTime(0.0004, t);
        hGain.gain.linearRampToValueAtTime(0.014, t + 0.012);
        hGain.gain.exponentialRampToValueAtTime(0.0004, t + 0.28);
        hOsc.connect(hGain).connect(ctx.destination);
        hOsc.start(t);
        hOsc.stop(t + 0.3);
      }

      this.bgmStepIdx++;
      this.bgmNextStepTime = this.bgmOriginTime + this.bgmStepIdx * stepSec;
    }
  }

  public updateWeatherAmbient(stage: WeatherStage, dt: number, eventBoost = 0) {
    if (this.muted) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    if (!this.ambientSource || !this.ambientFilter || !this.ambientGain) {
      const buf = this.ensureNoiseBuffer(ctx);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 600;
      filter.Q.value = 1.0;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start();

      this.ambientSource = src;
      this.ambientFilter = filter;
      this.ambientGain = gain;
    }

    this.ambientPhase += dt;
    this.ambientAccentTimer -= dt;
    const t = ctx.currentTime;
    const boostMult = 1 + Math.max(0, eventBoost) * 0.9;

    if (stage === 'sunny') {
      this.ambientFilter.type = 'lowpass';
      this.ambientFilter.frequency.setTargetAtTime(460 + eventBoost * 320, t, 0.25);
      this.ambientGain.gain.setTargetAtTime(0.014 * boostMult, t, 0.25);
    } else if (stage === 'windy') {
      this.ambientFilter.type = 'bandpass';
      const sweep = 420 + Math.sin(this.ambientPhase * (1.4 + eventBoost * 1.1)) * (240 + eventBoost * 160);
      this.ambientFilter.frequency.setTargetAtTime(sweep, t, 0.15);
      this.ambientFilter.Q.setTargetAtTime(1.8, t, 0.2);
      this.ambientGain.gain.setTargetAtTime(0.045 * boostMult, t, 0.25);
    } else if (stage === 'rainy') {
      this.ambientFilter.type = 'bandpass';
      this.ambientFilter.frequency.setTargetAtTime(1850, t, 0.2);
      this.ambientFilter.Q.setTargetAtTime(0.65, t, 0.2);
      this.ambientGain.gain.setTargetAtTime(0.05 * boostMult, t, 0.25);

      // Spatialized rain pitter-patter droplets around the cliff path
      if (this.ambientAccentTimer <= 0) {
        this.ambientAccentTimer = (0.1 + Math.random() * 0.15) / (1 + eventBoost * 0.7);
        const drop = ctx.createOscillator();
        const dg = ctx.createGain();
        drop.type = 'sine';
        const f = 920 + Math.random() * 1450;
        drop.frequency.setValueAtTime(f, t);
        drop.frequency.exponentialRampToValueAtTime(f * 1.38, t + 0.035);
        dg.gain.setValueAtTime(0.015 * boostMult, t);
        dg.gain.exponentialRampToValueAtTime(0.0005, t + 0.04);
        drop.connect(dg);
        this.connectSpatial3D(
          ctx,
          dg,
          (Math.random() - 0.5) * 14,
          1.2 + Math.random() * 3.0,
          (Math.random() - 0.5) * 10,
        );
        drop.start(t);
        drop.stop(t + 0.045);
      }
    } else if (stage === 'snowy') {
      this.ambientFilter.type = 'bandpass';
      const sweep = 680 + Math.sin(this.ambientPhase * (0.9 + eventBoost)) * 220;
      this.ambientFilter.frequency.setTargetAtTime(sweep, t, 0.2);
      this.ambientFilter.Q.setTargetAtTime(1.4, t, 0.2);
      this.ambientGain.gain.setTargetAtTime(0.038 * boostMult, t, 0.25);
    } else {
      // storm
      this.ambientFilter.type = 'lowpass';
      const gust = 950 + Math.sin(this.ambientPhase * (2.1 + eventBoost)) * 420;
      this.ambientFilter.frequency.setTargetAtTime(gust, t, 0.15);
      this.ambientGain.gain.setTargetAtTime(0.075 * boostMult, t, 0.25);

      if (this.ambientAccentTimer <= 0) {
        this.ambientAccentTimer = Math.max(1.8, (4.2 + Math.random() * 3.5) / (1 + eventBoost));
        const rumble = ctx.createOscillator();
        const rg = ctx.createGain();
        rumble.type = 'triangle';
        rumble.frequency.setValueAtTime(72, t);
        rumble.frequency.exponentialRampToValueAtTime(34, t + 0.8);
        rg.gain.setValueAtTime(0.068 * boostMult, t);
        rg.gain.exponentialRampToValueAtTime(0.0005, t + 0.85);
        rumble.connect(rg);
        this.connectSpatial3D(
          ctx,
          rg,
          (Math.random() - 0.5) * 20,
          4.0 + Math.random() * 6.0,
          -8 - Math.random() * 10,
        );
        rumble.start(t);
        rumble.stop(t + 0.9);
      }
    }
  }

  private connectSpatial3D(
    ctx: AudioContext,
    sourceNode: AudioNode,
    x: number,
    y: number,
    z: number,
    sweepToX?: number,
    sweepDurationSec = 1.2,
  ) {
    if (typeof ctx.createPanner === 'function') {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 3.2;
      panner.maxDistance = 42;
      panner.rolloffFactor = 1.15;
      const t = ctx.currentTime;
      if (panner.positionX) {
        panner.positionX.setValueAtTime(x, t);
        panner.positionY.setValueAtTime(y, t);
        panner.positionZ.setValueAtTime(z, t);
        if (sweepToX !== undefined) {
          panner.positionX.linearRampToValueAtTime(sweepToX, t + sweepDurationSec);
        }
      } else if (typeof panner.setPosition === 'function') {
        panner.setPosition(x, y, z);
      }
      sourceNode.connect(panner).connect(ctx.destination);
      return;
    }

    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.92, Math.min(0.92, x / 10));
      sourceNode.connect(panner).connect(ctx.destination);
    } else {
      sourceNode.connect(ctx.destination);
    }
  }

  public updateSpatialAmbient(
    biomeId: RouteThemeId,
    stage: WeatherStage,
    dt: number,
    eventBoost = 0,
  ) {
    this.updateWeatherAmbient(stage, dt, eventBoost);
    if (this.muted) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (!this.listenerConfigured) this.configureListener(ctx);

    const t = ctx.currentTime;
    this.spatialBirdTimer -= dt;
    this.spatialChimeTimer -= dt;
    this.spatialWindTimer -= dt;
    this.spatialLeafTimer -= dt;

    // 1. 3D Canopy Bird Chirps (elevated in upper trees y = +2.6..+6.5, wide stereo/depth spread)
    const birdBiome =
      biomeId === 'summer' || biomeId === 'autumn' || biomeId === 'magic_forest';
    if (stage !== 'storm' && this.spatialBirdTimer <= 0) {
      this.spatialBirdTimer = birdBiome
        ? 1.7 + Math.random() * 2.3
        : 4.0 + Math.random() * 4.2;
      const bx = (Math.random() * 2 - 1) * 11;
      const by = 2.6 + Math.random() * 3.8;
      const bz = -2 - Math.random() * 11;
      const baseFreq =
        biomeId === 'summer'
          ? 2050 + Math.random() * 1150
          : biomeId === 'autumn'
            ? 1720 + Math.random() * 980
            : biomeId === 'magic_forest'
              ? 2200 + Math.random() * 1250
              : 1480 + Math.random() * 720;
      const chirps = Math.random() > 0.35 ? 3 : 2;
      for (let i = 0; i < chirps; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startAt = t + i * (0.085 + Math.random() * 0.045);
        const noteMul = i === 1 ? 1.12 : i === 2 ? 0.96 : 1.0;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq * noteMul, startAt);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * noteMul * (1.26 + Math.random() * 0.18), startAt + 0.042);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * noteMul * 0.9, startAt + 0.082);
        gain.gain.setValueAtTime(0.0004, startAt);
        gain.gain.linearRampToValueAtTime(birdBiome ? 0.036 : 0.022, startAt + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0004, startAt + 0.092);
        osc.connect(gain);
        this.connectSpatial3D(ctx, gain, bx, by, bz);
        osc.start(startAt);
        osc.stop(startAt + 0.098);
      }
    }

    // 2. Deep Chasm / Jurang Abyssal Wind Drafts (sweeping below cliffs y = -5.5..-1.8 across X)
    if (this.spatialWindTimer <= 0) {
      this.spatialWindTimer = Math.max(1.6, (3.0 + Math.random() * 2.6) / (1 + eventBoost * 0.65));
      const dir = Math.random() > 0.5 ? 1 : -1;
      const wxStart = dir * -11;
      const wxEnd = dir * 11;
      const wy = -2.2 - Math.random() * 3.4;
      const wz = -3 - Math.random() * 10;

      const buf = this.ensureNoiseBuffer(ctx);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = biomeId === 'floating_ruins' || biomeId === 'snow' ? 3.8 : 2.9;
      const fStart =
        biomeId === 'snow' || biomeId === 'floating_ruins'
          ? 560
          : biomeId === 'rune_bridge'
            ? 440
            : 340;
      filter.frequency.setValueAtTime(fStart, t);
      filter.frequency.exponentialRampToValueAtTime(fStart * 1.9, t + 0.58);
      filter.frequency.exponentialRampToValueAtTime(fStart * 0.78, t + 1.32);

      const gain = ctx.createGain();
      const peak = (0.042 + eventBoost * 0.032) * (stage === 'windy' || stage === 'storm' ? 1.4 : 0.92);
      gain.gain.setValueAtTime(0.0005, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.46);
      gain.gain.exponentialRampToValueAtTime(0.0005, t + 1.36);

      src.connect(filter).connect(gain);
      this.connectSpatial3D(ctx, gain, wxStart, wy, wz, wxEnd, 1.35);
      src.start(t);
      src.stop(t + 1.42);
    }

    // 3. Seasonal Foliage Rustle / Frost Shimmer (3D left & right cliff edges)
    const leafBiome =
      biomeId === 'autumn' || biomeId === 'summer' || biomeId === 'magic_forest' || biomeId === 'rain';
    if (leafBiome && this.spatialLeafTimer <= 0) {
      this.spatialLeafTimer = 2.4 + Math.random() * 2.8;
      const lx = (Math.random() > 0.5 ? 1 : -1) * (4.5 + Math.random() * 6.5);
      const ly = 0.8 + Math.random() * 2.5;
      const lz = -1.5 - Math.random() * 8.0;
      const buf = this.ensureNoiseBuffer(ctx);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(biomeId === 'autumn' ? 2400 : 1950, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0004, t);
      gain.gain.linearRampToValueAtTime(0.02 + eventBoost * 0.015, t + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0004, t + 0.58);
      src.connect(hp).connect(gain);
      this.connectSpatial3D(ctx, gain, lx, ly, lz);
      src.start(t);
      src.stop(t + 0.62);
    }

    // 4. Fantasy & Alpine Crystal Chimes orbiting in 3D space
    const fantasyBiome =
      biomeId === 'floating_ruins' ||
      biomeId === 'rune_bridge' ||
      biomeId === 'magic_forest' ||
      biomeId === 'snow';
    if (fantasyBiome && this.spatialChimeTimer <= 0) {
      this.spatialChimeTimer = 2.3 + Math.random() * 2.9;
      const cx = (Math.random() * 2 - 1) * 10;
      const cy = 1.5 + Math.random() * 4.5;
      const cz = -2 - Math.random() * 10;
      const scale =
        biomeId === 'snow'
          ? [1046.5, 1318.51, 1567.98, 2093.0]
          : [783.99, 987.77, 1174.66, 1318.51, 1567.98];
      const f = scale[Math.floor(Math.random() * scale.length)];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = biomeId === 'snow' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.0005, t);
      gain.gain.linearRampToValueAtTime(0.028, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0004, t + 0.78);
      osc.connect(gain);
      this.connectSpatial3D(ctx, gain, cx, cy, cz);
      osc.start(t);
      osc.stop(t + 0.82);
    }
  }

  public playRopeStrain() {
    const nowMs = performance.now();
    if (nowMs - this.lastRopeStrainTime < 460) return;
    this.lastRopeStrainTime = nowMs;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.linearRampToValueAtTime(185, t + 0.09);
    osc.frequency.linearRampToValueAtTime(125, t + 0.18);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.045, t + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.19);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  public playStep(heavy = false) {
    const nowMs = performance.now();
    if (nowMs - this.lastStepTime < 210) return;
    this.lastStepTime = nowMs;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 110 : 165, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.06);
    gain.gain.setValueAtTime(heavy ? 0.08 : 0.045, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  public playJump(syncBonus = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(syncBonus ? 340 : 250, t);
    osc.frequency.exponentialRampToValueAtTime(syncBonus ? 660 : 510, t + 0.14);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  public playBrace() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.12);
    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  public playImpact(severity: number, isGlass: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    if (isGlass) {
      // High crystalline crack chime
      const freqs = [1480, 2120, 2940];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f + severity * 180, t + idx * 0.015);
        osc.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.18);
        gain.gain.setValueAtTime(0.06 * Math.min(1, severity), t + idx * 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t + idx * 0.015);
        osc.stop(t + 0.21);
      });
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(135, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.16);
      gain.gain.setValueAtTime(0.12 * Math.min(1, severity), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.19);
    }
  }

  public playPing(type: PingType) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const map: Record<PingType, [number, number]> = {
      ready_jump: [523.25, 783.99],
      hold_steady: [440, 349.23],
      turn_left: [587.33, 493.88],
      turn_right: [493.88, 659.25],
    };
    const [f1, f2] = map[type];
    [f1, f2].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.08);
      gain.gain.setValueAtTime(0.11, t + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.08);
      osc.stop(t + i * 0.08 + 0.13);
    });
  }

  public playVictory() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.1);
      gain.gain.setValueAtTime(0.12, t + i * 0.1);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.1 + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.1);
      osc.stop(t + i * 0.1 + 0.36);
    });
  }

  public playHighFive() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Crisp slap transient + bright joyful chime
    const notes = [587.33, 880, 1174.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.035);
      gain.gain.setValueAtTime(0.11, t + i * 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.035 + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.035);
      osc.stop(t + i * 0.035 + 0.19);
    });
  }

  public playProximityEmote(rewarded: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = rewarded ? [523.25, 659.25, 783.99, 1046.5] : [493.88, 659.25];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.05);
      gain.gain.setValueAtTime(rewarded ? 0.1 : 0.075, t + i * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.05 + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.05);
      osc.stop(t + i * 0.05 + 0.23);
    });
  }

  public playCoopChime(panX = 0, distNorm = 0.5) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = performance.now();
    if (now - this.lastCoopChimeTime < 3200) return;
    this.lastCoopChimeTime = now;

    const t = ctx.currentTime;
    const spatialX = Math.max(-7.5, Math.min(7.5, panX * 2.4));
    const spatialZ = -2.2 - Math.max(0, Math.min(1, distNorm)) * 2.0;
    const notes = [659.25, 987.77, 1318.51];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startAt = t + i * 0.045;
      osc.type = i === 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, startAt);
      gain.gain.setValueAtTime(0.0005, startAt);
      gain.gain.linearRampToValueAtTime(0.048 - i * 0.008, startAt + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0004, startAt + 0.34);
      osc.connect(gain);
      this.connectSpatial3D(ctx, gain, spatialX, 1.45, spatialZ);
      osc.start(startAt);
      osc.stop(startAt + 0.36);
    });
  }

  public playWeatherWarning() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [330, 440, 330];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.11);
      gain.gain.setValueAtTime(0.08, t + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.11 + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.11);
      osc.stop(t + i * 0.11 + 0.15);
    });
  }

  public playCheckpoint() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.065);
      gain.gain.setValueAtTime(0.09, t + i * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.065 + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.065);
      osc.stop(t + i * 0.065 + 0.26);
    });
  }

  public playOrbCollect() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [659.25, 987.77];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.045);
      gain.gain.setValueAtTime(0.08, t + i * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.045 + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.045);
      osc.stop(t + i * 0.045 + 0.15);
    });
  }

  public playLevelUp() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.06);
      gain.gain.setValueAtTime(0.095, t + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.06);
      osc.stop(t + i * 0.06 + 0.3);
    });
  }

  public updateCargoStressAudio(
    integrity: number,
    stressRatio: number,
    wobbleIntensity: number,
    cargoType: CargoType,
    dt: number,
    panX = 0,
  ) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const wear = clamp((88 - integrity) / 88, 0, 1);
    const critWear = clamp((45 - integrity) / 45, 0, 1);
    const stressDrive = clamp((stressRatio - 0.36) / 0.64, 0, 1);
    const wobbleDrive = clamp(wobbleIntensity * 0.92, 0, 1);
    const urgency = clamp(
      Math.max(wear, wear * 0.65 + stressDrive * 0.36 + wobbleDrive * 0.28 + critWear * 0.24),
      0,
      1,
    );

    if (urgency < 0.04) {
      this.cargoStressTimer = Math.min(this.cargoStressTimer, 0.28);
      return;
    }

    this.cargoStressTimer -= dt;
    if (this.cargoStressTimer > 0) return;

    const interval = Math.max(0.24, 2.05 - urgency * 1.68) * (0.86 + Math.random() * 0.28);
    this.cargoStressTimer = interval;
    this.cargoStressStep = (this.cargoStressStep + 1) % 7;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const sx = clamp(panX * 2.2, -5.0, 5.0);
    const sy = 1.05;
    const sz = -1.85;

    if (cargoType === 'glass' || cargoType === 'crystal') {
      // Delicate high crystalline tension ping & fine hairline stress creak
      const osc = ctx.createOscillator();
      const hp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const baseF = (cargoType === 'crystal' ? 1420 : 1240) + urgency * 860 + this.cargoStressStep * 52;
      osc.type = this.cargoStressStep % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseF, t);
      osc.frequency.exponentialRampToValueAtTime(baseF * (0.9 + Math.random() * 0.18), t + 0.09);

      hp.type = 'highpass';
      hp.frequency.setValueAtTime(780, t);
      hp.Q.value = 3.6;

      const peak = 0.009 + urgency * 0.029;
      gain.gain.setValueAtTime(0.0004, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0003, t + 0.11 + urgency * 0.07);

      osc.connect(hp).connect(gain);
      this.connectSpatial3D(ctx, gain, sx, sy, sz);
      osc.start(t);
      osc.stop(t + 0.2);
      return;
    }

    if (cargoType === 'rope') {
      // Taut braided fiber stretch creak
      const osc = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const startF = 210 + urgency * 145 + (this.cargoStressStep % 3) * 18;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(startF, t);
      osc.frequency.exponentialRampToValueAtTime(startF * 0.78, t + 0.16);

      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(620 + urgency * 320, t);
      bp.Q.value = 4.6;

      const peak = 0.011 + urgency * 0.031;
      gain.gain.setValueAtTime(0.0004, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.022);
      gain.gain.exponentialRampToValueAtTime(0.0003, t + 0.17);

      osc.connect(bp).connect(gain);
      this.connectSpatial3D(ctx, gain, sx, sy, sz);
      osc.start(t);
      osc.stop(t + 0.19);
      return;
    }

    // Timber, furniture & barrel: warm resonant wood/joint creak with dual detuned oscillators
    const dur = 0.15 + urgency * 0.12;
    const baseF = 84 + urgency * 76 + (this.cargoStressStep % 4) * 9;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const bp = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    oscA.type = 'sawtooth';
    oscB.type = 'triangle';
    oscA.frequency.setValueAtTime(baseF, t);
    oscA.frequency.exponentialRampToValueAtTime(baseF * 0.82, t + dur);
    oscB.frequency.setValueAtTime(baseF * 1.49, t);
    oscB.frequency.exponentialRampToValueAtTime(baseF * 1.24, t + dur);

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(380 + urgency * 380, t);
    bp.frequency.exponentialRampToValueAtTime(260 + urgency * 220, t + dur);
    bp.Q.value = 3.0;

    const peak = 0.014 + urgency * 0.038;
    gain.gain.setValueAtTime(0.0004, t);
    gain.gain.linearRampToValueAtTime(peak, t + 0.026);
    gain.gain.exponentialRampToValueAtTime(0.0004, t + dur);

    oscA.connect(bp);
    oscB.connect(bp);
    bp.connect(gain);
    this.connectSpatial3D(ctx, gain, sx, sy, sz);
    oscA.start(t);
    oscB.start(t);
    oscA.stop(t + dur + 0.02);
    oscB.stop(t + dur + 0.02);
  }

  public playFail() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [392, 329.63, 261.63];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t + i * 0.12);
      gain.gain.setValueAtTime(0.09, t + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 0.26);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.12);
      osc.stop(t + i * 0.12 + 0.28);
    });
  }
}

export const soundEngine = new SoundEngine();
