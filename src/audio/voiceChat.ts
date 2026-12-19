export interface VoiceTelemetrySnapshot {
  enabled: boolean;
  micMuted: boolean;
  localSpeaking: boolean;
  partnerSpeaking: boolean;
  proximityClarityPct: number;
  error: string | null;
}

interface RemotePeerAudio {
  stream: MediaStream;
  pumpAudioEl: HTMLAudioElement;
  source: MediaStreamAudioSourceNode | null;
  filter: BiquadFilterNode | null;
  panner: StereoPannerNode | null;
  gain: GainNode | null;
  analyser: AnalyserNode | null;
  speakingOverride: boolean;
  clarityPct: number;
}

export class VoiceProximityEngine {
  private ctx: AudioContext | null = null;
  private localStream: MediaStream | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;

  private remotePeers = new Map<string, RemotePeerAudio>();
  private freqBuf = new Uint8Array(32);
  private micMuted = false;
  private proximityClarityPct = 100;
  private errorMsg: string | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        this.ctx = new Ctx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public async enableMic(): Promise<MediaStream | null> {
    if (this.localStream) {
      this.errorMsg = null;
      return this.localStream;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.errorMsg = 'Browser tidak mendukung akses mikrofon WebRTC.';
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      this.localStream = stream;
      this.errorMsg = null;
      this.micMuted = false;

      const ctx = this.ensureContext();
      if (ctx) {
        this.localSource = ctx.createMediaStreamSource(stream);
        this.localAnalyser = ctx.createAnalyser();
        this.localAnalyser.fftSize = 64;
        this.localSource.connect(this.localAnalyser);
      }
      return stream;
    } catch (err) {
      this.errorMsg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Izin mikrofon ditolak oleh browser.'
          : 'Mikrofon tidak tersedia pada perangkat ini.';
      return null;
    }
  }

  public disableMic() {
    if (this.localSource) {
      this.localSource.disconnect();
      this.localSource = null;
    }
    this.localAnalyser = null;
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.micMuted = false;
  }

  public setMuted(muted: boolean) {
    this.micMuted = muted;
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = !muted;
      });
    }
  }

  public isEnabled(): boolean {
    return Boolean(this.localStream);
  }

  public isMuted(): boolean {
    return this.micMuted;
  }

  public setRemoteSpeakingHint(speaking: boolean, peerId = 'default') {
    const entry = this.remotePeers.get(peerId);
    if (entry) {
      entry.speakingOverride = speaking;
      return;
    }
    for (const peer of this.remotePeers.values()) {
      peer.speakingOverride = speaking;
    }
  }

  public attachRemoteStream(stream: MediaStream, peerId = 'default') {
    const existing = this.remotePeers.get(peerId);
    if (existing && existing.stream === stream) return;
    this.detachRemoteStream(peerId);

    // Hidden muted <audio> ensures Chromium decodes incoming WebRTC RTP stream into Web Audio
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', 'true');
    audioEl.muted = true;
    audioEl.srcObject = stream;
    audioEl.play().catch(() => {});

    const ctx = this.ensureContext();
    let src: MediaStreamAudioSourceNode | null = null;
    let filter: BiquadFilterNode | null = null;
    let panner: StereoPannerNode | null = null;
    let gain: GainNode | null = null;
    let analyser: AnalyserNode | null = null;

    if (ctx) {
      src = ctx.createMediaStreamSource(stream);
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 14000;
      filter.Q.value = 0.7;

      panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      gain = ctx.createGain();
      gain.gain.value = 0.95;

      analyser = ctx.createAnalyser();
      analyser.fftSize = 64;

      src.connect(analyser);
      src.connect(filter);
      if (panner) {
        filter.connect(panner).connect(gain).connect(ctx.destination);
      } else {
        filter.connect(gain).connect(ctx.destination);
      }
    }

    this.remotePeers.set(peerId, {
      stream,
      pumpAudioEl: audioEl,
      source: src,
      filter,
      panner,
      gain,
      analyser,
      speakingOverride: false,
      clarityPct: 100,
    });
  }

  public detachRemoteStream(peerId?: string) {
    if (peerId) {
      const entry = this.remotePeers.get(peerId);
      if (!entry) return;
      entry.source?.disconnect();
      entry.filter?.disconnect();
      entry.panner?.disconnect();
      entry.gain?.disconnect();
      entry.pumpAudioEl.srcObject = null;
      this.remotePeers.delete(peerId);
      return;
    }
    for (const id of Array.from(this.remotePeers.keys())) {
      this.detachRemoteStream(id);
    }
  }

  public updatePeerSpatial(peerId: string, distanceMeters: number, maxDist = 11.5, panOffsetX = 0) {
    const entry = this.remotePeers.get(peerId);
    const minRef = 2.6;
    const norm = Math.max(0, Math.min(1, (distanceMeters - minRef) / Math.max(1, maxDist - minRef)));
    const clarity = Math.pow(1 - norm, 1.35);
    const clarityPct = Math.round(14 + clarity * 86);
    if (entry) {
      entry.clarityPct = clarityPct;
      const ctx = this.ctx;
      if (ctx && entry.gain && entry.filter) {
        const t = ctx.currentTime;
        const targetGain = 0.14 + clarity * 0.96;
        const targetCutoff = 1350 + clarity * 12650;
        const targetPan = Math.max(-0.85, Math.min(0.85, panOffsetX / 5.5));
        entry.gain.gain.setTargetAtTime(targetGain, t, 0.08);
        entry.filter.frequency.setTargetAtTime(targetCutoff, t, 0.08);
        if (entry.panner) {
          entry.panner.pan.setTargetAtTime(targetPan, t, 0.08);
        }
      }
    }
    // Overall clarity reflects closest active partner
    let best = clarityPct;
    for (const peer of this.remotePeers.values()) {
      if (peer.clarityPct > best) best = peer.clarityPct;
    }
    this.proximityClarityPct = best;
  }

  public updateSpatialProximity(distanceMeters: number, maxDist = 11.5, panOffsetX = 0) {
    if (this.remotePeers.size === 0) {
      const minRef = 2.6;
      const norm = Math.max(0, Math.min(1, (distanceMeters - minRef) / Math.max(1, maxDist - minRef)));
      const clarity = Math.pow(1 - norm, 1.35);
      this.proximityClarityPct = Math.round(14 + clarity * 86);
      return;
    }
    for (const id of this.remotePeers.keys()) {
      this.updatePeerSpatial(id, distanceMeters, maxDist, panOffsetX);
    }
  }

  private readSpeakingLevel(analyser: AnalyserNode | null): boolean {
    if (!analyser) return false;
    analyser.getByteFrequencyData(this.freqBuf);
    let sum = 0;
    for (let i = 0; i < this.freqBuf.length; i++) {
      sum += this.freqBuf[i];
    }
    return sum / this.freqBuf.length > 18;
  }

  public getSnapshot(): VoiceTelemetrySnapshot {
    const localSpeaking = !this.micMuted && this.readSpeakingLevel(this.localAnalyser);
    let partnerSpeaking = false;
    for (const peer of this.remotePeers.values()) {
      if (this.readSpeakingLevel(peer.analyser) || peer.speakingOverride) {
        partnerSpeaking = true;
        break;
      }
    }
    return {
      enabled: Boolean(this.localStream),
      micMuted: this.micMuted,
      localSpeaking,
      partnerSpeaking,
      proximityClarityPct: this.proximityClarityPct,
      error: this.errorMsg,
    };
  }

  public dispose() {
    this.disableMic();
    this.detachRemoteStream();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const voiceProximityEngine = new VoiceProximityEngine();
