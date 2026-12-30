export type SurfaceType = 'wood' | 'tile' | 'stone';

export const SOUND_FILES = {
  ambience: '/sounds/ambience.mp3',
  step_wood: '/sounds/step_wood.mp3',
  step_tile: '/sounds/step_tile.mp3',
  step_stone: '/sounds/step_stone.mp3',
  jump: '/sounds/jump.mp3',
  land: '/sounds/land.mp3',
  door_open: '/sounds/door_open.mp3',
  door_close: '/sounds/door_close.mp3',
  wardrobe_open: '/sounds/wardrobe_open.mp3',
  wardrobe_close: '/sounds/wardrobe_close.mp3',
  flashlight_on: '/sounds/flashlight_on.mp3',
  flashlight_off: '/sounds/flashlight_off.mp3',
  drop: '/sounds/drop.mp3',
  shatter: '/sounds/shatter.mp3',
  heartbeat: '/sounds/heartbeat.mp3',
} as const;

// Measured onset offsets (seconds) for individual boot steps inside the
// 21.5s walking recording `public/sounds/step_wood.mp3`.
const WOOD_STEP_OFFSETS = [
  0.24, 1.0, 1.84, 2.56, 3.28, 4.04, 4.72, 5.44, 6.88, 7.6, 8.32, 10.56, 11.28, 13.4, 14.12,
] as const;

export type SoundKey = keyof typeof SOUND_FILES;

/**
 * 3D positional Web Audio engine for Mody zone.
 * - Loads natural audio samples from `public/sounds/*.mp3` on first gesture.
 * - Guards against SPA HTML fallbacks (`text/html`) when files are missing.
 * - Automatically falls back to synthesized procedural audio for any missing file.
 * - Positions world sounds with HRTF PannerNode relative to the player camera.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private reverbZone: 'room' | 'corridor' | 'outdoor' = 'room';
  private noiseBuffer: AudioBuffer | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private ambienceUsesSample = false;

  private heartbeatGain: GainNode | null = null;
  private heartbeatSource: AudioBufferSourceNode | null = null;
  private heartbeatWanted = false;
  private heartbeatIntensity = 0.55;
  private lastWoodStepIdx = -1;

  private buffers = new Map<SoundKey, AudioBuffer>();
  private missing = new Set<SoundKey>();
  private loadStarted = false;
  private loadPromise: Promise<void> | null = null;

  private muted = false;
  private unlocked = false;
  private volume = 0.85;

  private listenerX = 0;
  private listenerY = 1.62;
  private listenerZ = 9.6;
  private listenerYaw = 0;

  isMuted(): boolean {
    return this.muted;
  }

  isReady(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  getMissingSounds(): SoundKey[] {
    return (Object.keys(SOUND_FILES) as SoundKey[]).filter((k) => this.missing.has(k));
  }

  getLoadedSounds(): SoundKey[] {
    return Array.from(this.buffers.keys());
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const master = this.ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(this.ctx.destination);
      this.masterGain = master;

      // Playback-only reverb send bus (stronger in corridors, never touches mic metering)
      const dry = this.ctx.createGain();
      dry.gain.value = 1.0;
      dry.connect(master);
      this.dryGain = dry;

      const convolver = this.ctx.createConvolver();
      convolver.buffer = this.createImpulseResponse(this.ctx, 1.9, 2.8);
      this.convolver = convolver;

      const wet = this.ctx.createGain();
      wet.gain.value = 0.22;
      convolver.connect(wet);
      wet.connect(master);
      this.wetGain = wet;

      // Pre-generate 1.5s white noise buffer reused for procedural fallbacks
      const len = Math.floor(this.ctx.sampleRate * 1.5);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;

      this.startProceduralAmbience();
    }
    return this.ctx;
  }

  private createImpulseResponse(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return impulse;
  }

  setReverbZone(zone: 'room' | 'corridor' | 'outdoor'): void {
    if (this.reverbZone === zone) return;
    this.reverbZone = zone;
    if (!this.ctx || !this.wetGain) return;
    const wetTarget = zone === 'corridor' ? 0.56 : zone === 'outdoor' ? 0.1 : 0.22;
    this.wetGain.gain.setTargetAtTime(wetTarget, this.ctx.currentTime, 0.25);
  }

  getReverbZone(): 'room' | 'corridor' | 'outdoor' {
    return this.reverbZone;
  }

  private startProceduralAmbience(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.ambienceSource) return;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const lowpass = this.ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 110;
    lowpass.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.055;

    src.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    this.ambienceGain = gain;
    this.ambienceSource = src;
    this.ambienceUsesSample = false;
  }

  private switchToSampleAmbience(buffer: AudioBuffer): void {
    if (!this.ctx || !this.masterGain || this.ambienceUsesSample) return;
    const now = this.ctx.currentTime;

    // Fade out procedural hum cleanly
    if (this.ambienceGain && this.ambienceSource) {
      const oldGain = this.ambienceGain;
      const oldSrc = this.ambienceSource;
      oldGain.gain.cancelScheduledValues(now);
      oldGain.gain.setTargetAtTime(0, now, 0.25);
      window.setTimeout(() => {
        try {
          oldSrc.stop();
          oldSrc.disconnect();
          oldGain.disconnect();
        } catch {
          // ignore
        }
      }, 1200);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.8);

    src.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);

    this.ambienceSource = src;
    this.ambienceGain = gain;
    this.ambienceUsesSample = true;
  }

  private async loadSample(ctx: AudioContext, key: SoundKey, url: string): Promise<void> {
    try {
      const res = await fetch(url, { cache: 'force-cache' });
      if (!res.ok) {
        this.missing.add(key);
        return;
      }
      // Guard against SPA fallback returning index.html with HTTP 200
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('application/json')) {
        this.missing.add(key);
        return;
      }
      const arr = await res.arrayBuffer();
      if (arr.byteLength < 64) {
        this.missing.add(key);
        return;
      }
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      this.buffers.set(key, decoded);
      this.missing.delete(key);
      if (key === 'ambience') {
        this.switchToSampleAmbience(decoded);
      } else if (key === 'heartbeat' && this.heartbeatWanted) {
        this.applyHeartbeatState();
      }
    } catch {
      this.missing.add(key);
    }
  }

  private preloadSamples(ctx: AudioContext): Promise<void> {
    if (this.loadStarted && this.loadPromise) return this.loadPromise;
    this.loadStarted = true;
    const entries = Object.entries(SOUND_FILES) as Array<[SoundKey, string]>;
    this.loadPromise = Promise.all(
      entries.map(([key, url]) => this.loadSample(ctx, key, url)),
    ).then(() => {});
    return this.loadPromise;
  }

  private playBuffer(
    key: SoundKey,
    dest: { input: AudioNode; cleanup: () => void },
    volume: number,
    playbackRate = 1,
    cleanupPaddingMs = 120,
  ): boolean {
    const ctx = this.ctx;
    const buffer = this.buffers.get(key);
    if (!ctx || !buffer || ctx.state !== 'running') return false;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = Math.max(0.5, Math.min(2.0, playbackRate));

    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1.5, volume));

    src.connect(gain);
    gain.connect(dest.input);
    src.start(ctx.currentTime);

    const durMs = (buffer.duration / src.playbackRate.value) * 1000 + cleanupPaddingMs;
    src.onended = () => {
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
    window.setTimeout(dest.cleanup, Math.min(8000, Math.max(200, durMs)));
    return true;
  }

  private playBufferSlice(
    key: SoundKey,
    dest: { input: AudioNode; cleanup: () => void },
    volume: number,
    playbackRate: number,
    offsetSec: number,
    durationSec: number,
  ): boolean {
    const ctx = this.ctx;
    const buffer = this.buffers.get(key);
    if (!ctx || !buffer || ctx.state !== 'running') return false;

    const safeOffset = Math.max(0, Math.min(buffer.duration - 0.1, offsetSec));
    const safeDur = Math.max(0.12, Math.min(buffer.duration - safeOffset, durationSec));
    const now = ctx.currentTime;
    const playDur = safeDur / Math.max(0.5, Math.min(2.0, playbackRate));

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = Math.max(0.5, Math.min(2.0, playbackRate));

    const gain = ctx.createGain();
    const peak = Math.max(0, Math.min(1.5, volume));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.015);
    gain.gain.setValueAtTime(peak, now + Math.max(0.02, playDur - 0.06));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + playDur);

    src.connect(gain);
    gain.connect(dest.input);
    src.start(now, safeOffset, safeDur);

    src.onended = () => {
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
    window.setTimeout(dest.cleanup, Math.max(220, playDur * 1000 + 100));
    return true;
  }

  private applyHeartbeatState(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const buffer = this.buffers.get('heartbeat');

    if (this.heartbeatWanted && buffer) {
      if (!this.heartbeatSource || !this.heartbeatGain) {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        src.connect(gain);
        gain.connect(this.masterGain);
        src.start(now);

        this.heartbeatSource = src;
        this.heartbeatGain = gain;
      }
      const target = Math.max(0.05, Math.min(0.85, this.heartbeatIntensity));
      this.heartbeatGain.gain.cancelScheduledValues(now);
      this.heartbeatGain.gain.setTargetAtTime(target, now, 0.35);
    } else if (this.heartbeatGain && this.heartbeatSource) {
      const oldGain = this.heartbeatGain;
      const oldSrc = this.heartbeatSource;
      this.heartbeatGain = null;
      this.heartbeatSource = null;
      oldGain.gain.cancelScheduledValues(now);
      oldGain.gain.setTargetAtTime(0, now, 0.25);
      window.setTimeout(() => {
        try {
          oldSrc.stop();
          oldSrc.disconnect();
          oldGain.disconnect();
        } catch {
          // ignore
        }
      }, 1200);
    }
  }

  setHeartbeat(active: boolean, intensity = 0.55): void {
    this.heartbeatWanted = active;
    this.heartbeatIntensity = intensity;
    this.applyHeartbeatState();
  }

  async unlock(): Promise<boolean> {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return false;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (!this.unlocked) {
        // Silent 1-sample buffer unlock for strict mobile browsers (iOS Safari)
        const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
        this.unlocked = true;
      }
      // Load real audio files from public/sounds/ in background without blocking interaction
      void this.preloadSamples(ctx);
      return ctx.state === 'running';
    } catch {
      return false;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  updateListener(x: number, y: number, z: number, yaw: number, pitch = 0): void {
    this.listenerX = x;
    this.listenerY = y;
    this.listenerZ = z;
    this.listenerYaw = yaw;

    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const listener = ctx.listener;
    const fx = -Math.sin(yaw) * Math.cos(pitch);
    const fy = Math.sin(pitch);
    const fz = -Math.cos(yaw) * Math.cos(pitch);
    const now = ctx.currentTime;

    if (listener.positionX) {
      listener.positionX.setTargetAtTime(x, now, 0.02);
      listener.positionY.setTargetAtTime(y, now, 0.02);
      listener.positionZ.setTargetAtTime(z, now, 0.02);
      listener.forwardX.setTargetAtTime(fx, now, 0.02);
      listener.forwardY.setTargetAtTime(fy, now, 0.02);
      listener.forwardZ.setTargetAtTime(fz, now, 0.02);
      listener.upX.setTargetAtTime(0, now, 0.02);
      listener.upY.setTargetAtTime(1, now, 0.02);
      listener.upZ.setTargetAtTime(0, now, 0.02);
    } else if (
      typeof (listener as AudioListener & { setPosition?: (...args: number[]) => void }).setPosition ===
      'function'
    ) {
      (listener as AudioListener & { setPosition: (x: number, y: number, z: number) => void }).setPosition(x, y, z);
      (listener as AudioListener & { setOrientation: (...args: number[]) => void }).setOrientation(
        fx,
        fy,
        fz,
        0,
        1,
        0,
      );
    }
  }

  private createDestination(
    spatial: boolean,
    x: number,
    y: number,
    z: number,
    refDistance = 1.6,
    maxDistance = 26,
  ): { input: AudioNode; cleanup: () => void } | null {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running') return null;

    if (!spatial) {
      return { input: this.masterGain, cleanup: () => {} };
    }

    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDistance;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = 1.3;
    panner.coneInnerAngle = 360;

    if (panner.positionX) {
      panner.positionX.value = x;
      panner.positionY.value = y;
      panner.positionZ.value = z;
    } else {
      (panner as PannerNode & { setPosition: (x: number, y: number, z: number) => void }).setPosition(x, y, z);
    }
    const vertDiff = Math.abs(y - this.listenerY);
    const floorGainVal = vertDiff >= 5.6 ? 0.14 : vertDiff >= 2.2 ? 0.42 : 1.0;
    const destNode = this.dryGain ?? this.masterGain;
    let outNode: AudioNode = panner;
    let floorGain: GainNode | null = null;
    if (floorGainVal < 1.0) {
      floorGain = ctx.createGain();
      floorGain.gain.value = floorGainVal;
      panner.connect(floorGain);
      outNode = floorGain;
    }

    outNode.connect(destNode);
    if (this.convolver) {
      outNode.connect(this.convolver);
    }

    return {
      input: panner,
      cleanup: () => {
        try {
          panner.disconnect();
          floorGain?.disconnect();
        } catch {
          // ignore
        }
      },
    };
  }

  playFootstep(
    x: number,
    y: number,
    z: number,
    surface: SurfaceType,
    sprint: boolean,
    isLocal: boolean,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || ctx.state !== 'running' || this.muted) return;

    const dest = this.createDestination(!isLocal, x, y, z, 1.5, 18);
    if (!dest) return;

    const key: SoundKey =
      surface === 'tile' ? 'step_tile' : surface === 'stone' ? 'step_stone' : 'step_wood';
    const sampleRate = sprint ? 1.06 + Math.random() * 0.1 : 0.9 + Math.random() * 0.14;
    const sampleVol = (sprint ? 0.85 : 0.48) * (isLocal ? 0.78 : 1.0);
    const woodBuf = this.buffers.get('step_wood');
    if (key === 'step_wood' && woodBuf && woodBuf.duration > 2.5) {
      let idx = Math.floor(Math.random() * WOOD_STEP_OFFSETS.length);
      if (idx === this.lastWoodStepIdx) {
        idx = (idx + 1) % WOOD_STEP_OFFSETS.length;
      }
      this.lastWoodStepIdx = idx;
      if (this.playBufferSlice(key, dest, sampleVol, sampleRate, WOOD_STEP_OFFSETS[idx], 0.44)) {
        return;
      }
    } else if (this.playBuffer(key, dest, sampleVol, sampleRate)) {
      return;
    }

    const now = ctx.currentTime;
    const vol = (sprint ? 0.34 : 0.16) * (isLocal ? 0.85 : 1.0);
    const jitter = 0.88 + Math.random() * 0.24;

    // Procedural fallback: 1. Impact thud
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = surface === 'wood' ? 105 : surface === 'tile' ? 195 : 145;
    osc.frequency.setValueAtTime(baseFreq * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.085);

    oscGain.gain.setValueAtTime(vol * (surface === 'wood' ? 0.95 : 0.55), now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(oscGain);
    oscGain.connect(dest.input);
    osc.start(now);
    osc.stop(now + 0.12);

    // 2. Shoe scrape / grit noise burst
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value =
      (surface === 'tile' ? 2100 : surface === 'stone' ? 1150 : 620) * jitter;
    filter.Q.value = surface === 'tile' ? 2.4 : 1.2;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(vol * 0.5, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + (sprint ? 0.095 : 0.075));

    nSrc.connect(filter);
    filter.connect(nGain);
    nGain.connect(dest.input);
    nSrc.start(now, Math.random() * 0.8, 0.12);

    window.setTimeout(dest.cleanup, 220);
  }

  playJump(): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || ctx.state !== 'running' || this.muted) return;
    const dest = this.createDestination(false, 0, 0, 0);
    if (!dest) return;
    if (this.playBuffer('jump', dest, 0.55, 0.95 + Math.random() * 0.1)) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.12);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g);
    g.connect(dest.input);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playLand(intensity = 0.7): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || ctx.state !== 'running' || this.muted) return;
    const dest = this.createDestination(false, 0, 0, 0);
    if (!dest) return;
    const vSample = Math.min(0.95, 0.4 + intensity * 0.5);
    if (this.playBuffer('land', dest, vSample, 0.92 + Math.random() * 0.14)) return;

    const now = ctx.currentTime;
    const v = Math.min(0.45, 0.18 + intensity * 0.25);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.16);
    g.gain.setValueAtTime(v, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(dest.input);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playFlashlightClick(on: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || ctx.state !== 'running' || this.muted) return;
    const dest = this.createDestination(false, 0, 0, 0);
    if (!dest) return;
    if (this.playBuffer(on ? 'flashlight_on' : 'flashlight_off', dest, 0.65, 1)) return;

    const now = ctx.currentTime;
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = on ? 2800 : 1900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    nSrc.connect(filter);
    filter.connect(g);
    g.connect(dest.input);
    nSrc.start(now, 0.2, 0.04);
  }

  playGateCreak(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || ctx.state !== 'running' || this.muted) return;

    const dest = this.createDestination(true, x, y, z, 2.5, 42);
    if (!dest) return;
    const now = ctx.currentTime;

    // Metallic latch clunk
    const latch = ctx.createBufferSource();
    latch.buffer = this.noiseBuffer;
    const lFilter = ctx.createBiquadFilter();
    lFilter.type = 'bandpass';
    lFilter.frequency.value = 1150;
    lFilter.Q.value = 5.5;
    const lGain = ctx.createGain();
    lGain.gain.setValueAtTime(0.42, now);
    lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    latch.connect(lFilter);
    lFilter.connect(lGain);
    lGain.connect(dest.input);
    latch.start(now, 0.08, 0.15);

    // Long rusty iron hinge creak
    const creakA = ctx.createOscillator();
    creakA.type = 'sawtooth';
    const bpA = ctx.createBiquadFilter();
    bpA.type = 'bandpass';
    bpA.frequency.setValueAtTime(680, now + 0.1);
    bpA.frequency.exponentialRampToValueAtTime(340, now + 0.68);
    bpA.frequency.exponentialRampToValueAtTime(790, now + 1.25);
    bpA.frequency.exponentialRampToValueAtTime(420, now + 1.8);
    bpA.Q.value = 11;

    const gA = ctx.createGain();
    gA.gain.setValueAtTime(0.001, now + 0.08);
    gA.gain.linearRampToValueAtTime(0.22, now + 0.32);
    gA.gain.linearRampToValueAtTime(0.09, now + 0.72);
    gA.gain.linearRampToValueAtTime(0.2, now + 1.18);
    gA.gain.exponentialRampToValueAtTime(0.001, now + 1.95);

    creakA.frequency.setValueAtTime(92, now + 0.08);
    creakA.frequency.linearRampToValueAtTime(64, now + 0.68);
    creakA.frequency.linearRampToValueAtTime(108, now + 1.25);
    creakA.frequency.linearRampToValueAtTime(76, now + 1.9);

    creakA.connect(bpA);
    bpA.connect(gA);
    gA.connect(dest.input);
    creakA.start(now + 0.08);
    creakA.stop(now + 2.0);
  }

  playDoor(x: number, y: number, z: number, opening: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || ctx.state !== 'running' || this.muted) return;

    const dest = this.createDestination(true, x, y, z, 2.2, 28);
    if (!dest) return;
    if (
      this.playBuffer(
        opening ? 'door_open' : 'door_close',
        dest,
        0.95,
        0.95 + Math.random() * 0.1,
      )
    ) {
      return;
    }

    const now = ctx.currentTime;
    if (opening) {
      const latch = ctx.createBufferSource();
      latch.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.value = 1850;
      lp.Q.value = 4;
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(0.28, now);
      lg.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      latch.connect(lp);
      lp.connect(lg);
      lg.connect(dest.input);
      latch.start(now, 0.1, 0.06);

      const creak = ctx.createOscillator();
      creak.type = 'sawtooth';
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520, now + 0.05);
      bp.frequency.exponentialRampToValueAtTime(290, now + 0.35);
      bp.frequency.exponentialRampToValueAtTime(640, now + 0.62);
      bp.Q.value = 7.5;

      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.001, now + 0.04);
      cg.gain.linearRampToValueAtTime(0.14, now + 0.16);
      cg.gain.linearRampToValueAtTime(0.04, now + 0.34);
      cg.gain.linearRampToValueAtTime(0.12, now + 0.5);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.72);

      creak.frequency.setValueAtTime(118, now + 0.04);
      creak.frequency.linearRampToValueAtTime(84, now + 0.36);
      creak.frequency.linearRampToValueAtTime(132, now + 0.68);

      creak.connect(bp);
      bp.connect(cg);
      cg.connect(dest.input);
      creak.start(now + 0.04);
      creak.stop(now + 0.75);
    } else {
      const slam = ctx.createOscillator();
      slam.type = 'triangle';
      slam.frequency.setValueAtTime(125, now + 0.18);
      slam.frequency.exponentialRampToValueAtTime(34, now + 0.38);

      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.001, now + 0.17);
      sg.gain.linearRampToValueAtTime(0.55, now + 0.19);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      slam.connect(sg);
      sg.connect(dest.input);
      slam.start(now + 0.17);
      slam.stop(now + 0.44);

      const nSrc = ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 540;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, now + 0.17);
      ng.gain.linearRampToValueAtTime(0.32, now + 0.19);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      nSrc.connect(filt);
      filt.connect(ng);
      ng.connect(dest.input);
      nSrc.start(now + 0.17, 0.3, 0.22);

      const whine = ctx.createOscillator();
      whine.type = 'sawtooth';
      const wbp = ctx.createBiquadFilter();
      wbp.type = 'bandpass';
      wbp.frequency.value = 460;
      wbp.Q.value = 6;
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.001, now);
      wg.gain.linearRampToValueAtTime(0.09, now + 0.06);
      wg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      whine.frequency.setValueAtTime(140, now);
      whine.frequency.linearRampToValueAtTime(92, now + 0.18);
      whine.connect(wbp);
      wbp.connect(wg);
      wg.connect(dest.input);
      whine.start(now);
      whine.stop(now + 0.2);
    }

    window.setTimeout(dest.cleanup, 950);
  }

  playWardrobe(x: number, y: number, z: number, entering: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || ctx.state !== 'running' || this.muted) return;

    const dest = this.createDestination(true, x, y, z, 1.8, 22);
    if (!dest) return;
    if (
      this.playBuffer(
        entering ? 'wardrobe_open' : 'wardrobe_close',
        dest,
        0.9,
        0.94 + Math.random() * 0.12,
      )
    ) {
      return;
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(entering ? 160 : 190, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.18);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(dest.input);
    osc.start(now);
    osc.stop(now + 0.24);

    const nSrc = ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = entering ? 720 : 960;
    bp.Q.value = 1.8;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.16, now + 0.04);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    nSrc.connect(bp);
    bp.connect(ng);
    ng.connect(dest.input);
    nSrc.start(now + 0.04, Math.random() * 0.5, 0.24);

    window.setTimeout(dest.cleanup, 400);
  }

  playDrop(x: number, y: number, z: number, material: 'glass' | 'ceramic' | 'wood' = 'ceramic'): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || ctx.state !== 'running' || this.muted) return;
    const dest = this.createDestination(true, x, y, z, 1.8, 24);
    if (!dest) return;
    const rate = material === 'wood' ? 0.85 : material === 'glass' ? 1.12 : 1.0;
    if (this.playBuffer('drop', dest, 0.88, rate * (0.95 + Math.random() * 0.1))) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const f = material === 'wood' ? 140 : material === 'ceramic' ? 360 : 480;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.35, now + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g);
    g.connect(dest.input);
    osc.start(now);
    osc.stop(now + 0.14);

    window.setTimeout(dest.cleanup, 260);
  }

  playShatter(x: number, y: number, z: number, material: 'glass' | 'ceramic' = 'glass'): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || ctx.state !== 'running' || this.muted) return;
    const dest = this.createDestination(true, x, y, z, 2.0, 28);
    if (!dest) return;
    const rate = material === 'glass' ? 1.05 : 0.88;
    if (this.playBuffer('shatter', dest, 0.95, rate * (0.94 + Math.random() * 0.12))) return;

    const now = ctx.currentTime;
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = material === 'glass' ? 2600 : 1700;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.45, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    nSrc.connect(hp);
    hp.connect(ng);
    ng.connect(dest.input);
    nSrc.start(now, Math.random() * 0.3, 0.28);

    const shardCount = material === 'glass' ? 7 : 5;
    for (let i = 0; i < shardCount; i++) {
      const delay = 0.015 + i * 0.042 + Math.random() * 0.03;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const base = material === 'glass' ? 2400 : 1300;
      osc.frequency.setValueAtTime(base + Math.random() * 2600, now + delay);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.09 / (1 + i * 0.25), now + delay);
      sg.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.09 + Math.random() * 0.08);
      osc.connect(sg);
      sg.connect(dest.input);
      osc.start(now + delay);
      osc.stop(now + delay + 0.2);
    }

    window.setTimeout(dest.cleanup, 750);
  }

  /**
   * Plays a quick 3D spatial demo right around the player so they can verify audio works.
   */
  async playTestSequence(): Promise<boolean> {
    const ok = await this.unlock();
    if (!ok) return false;
    if (this.muted) this.setMuted(false);

    const lx = this.listenerX;
    const ly = this.listenerY;
    const lz = this.listenerZ;
    const fx = -Math.sin(this.listenerYaw);
    const fz = -Math.cos(this.listenerYaw);
    const rx = Math.cos(this.listenerYaw);
    const rz = -Math.sin(this.listenerYaw);

    this.playFootstep(lx - rx * 1.4 + fx * 1.5, 0.1, lz - rz * 1.4 + fz * 1.5, 'wood', false, false);
    window.setTimeout(() => {
      this.playFootstep(lx + rx * 1.2 + fx * 1.2, 0.1, lz + rz * 1.2 + fz * 1.2, 'wood', true, false);
    }, 240);
    window.setTimeout(() => {
      this.playDoor(lx + fx * 2.2, ly, lz + fz * 2.2, true);
    }, 520);
    window.setTimeout(() => {
      this.playShatter(lx + rx * 1.8 + fx * 1.6, 0.6, lz + rz * 1.8 + fz * 1.6, 'glass');
    }, 1150);

    return true;
  }

  playBananaSlip(x: number, y: number, z: number, isLocal = true): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted) return;
    const dest = this.createDestination(!isLocal, x, y, z, 1.8, 22);
    if (!dest) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(1400, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.34);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(dest.input);
    osc.start(now);
    osc.stop(now + 0.4);
    window.setTimeout(dest.cleanup, 520);
  }

  playAlarmRing(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted) return;
    const dest = this.createDestination(true, x, y, z, 2.5, 32);
    if (!dest) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 6; i++) {
      const t = now + i * 0.18;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i % 2 === 0 ? 1180 : 1480, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g);
      g.connect(dest.input);
      osc.start(t);
      osc.stop(t + 0.15);
    }
    window.setTimeout(dest.cleanup, 1300);
  }

  playPanClang(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted) return;
    const dest = this.createDestination(true, x, y, z, 2.0, 26);
    if (!dest) return;
    const now = ctx.currentTime;
    const freqs = [340, 725, 1140, 1890];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.92, now + 0.55);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.22 / (f / 340), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      osc.connect(g);
      g.connect(dest.input);
      osc.start(now);
      osc.stop(now + 0.62);
    }
    window.setTimeout(dest.cleanup, 800);
  }

  playWaterSpray(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || ctx.state !== 'running' || this.muted) return;
    const dest = this.createDestination(true, x, y, z, 1.8, 22);
    if (!dest) return;
    const now = ctx.currentTime;
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1900, now);
    bp.frequency.linearRampToValueAtTime(3200, now + 0.35);
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    nSrc.connect(bp);
    bp.connect(g);
    g.connect(dest.input);
    nSrc.start(now, 0, 0.52);
    window.setTimeout(dest.cleanup, 650);
  }

  playMirrorSting(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    // Non-bloody eerie harmonic sting for mirror scare
    const freqs = [196, 207.65, 587.33];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + 0.85);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, now);
      lp.frequency.exponentialRampToValueAtTime(320, now + 0.85);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.12, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.92);
    }
  }

  playPuzzleSolve(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((f, i) => {
      const t = now + i * 0.11;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  playPuzzleWrong(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.linearRampToValueAtTime(118, now + 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playKeyPickup(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const notes = [1046.5, 1318.5];
    notes.forEach((f, i) => {
      const t = now + i * 0.08;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  }

  playGeneratorStart(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted) return;
    const dest = this.createDestination(true, x, y, z, 2.5, 30);
    if (!dest) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(48, now);
    osc.frequency.exponentialRampToValueAtTime(132, now + 0.65);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    osc.connect(lp);
    lp.connect(g);
    g.connect(dest.input);
    osc.start(now);
    osc.stop(now + 1.15);
    window.setTimeout(dest.cleanup, 1300);
  }

  playEmotePop(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playPianoNote(noteIdx: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0];
    const freq = scale[Math.abs(noteIdx) % scale.length];
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.7);
  }

  playBlackout(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.65);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  /** Eerie non-bloody dissonant scream + low thump when الزحّاف catches a player */
  playCrawlerScream(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(520, now);
    oscA.frequency.exponentialRampToValueAtTime(140, now + 0.95);

    const oscB = ctx.createOscillator();
    oscB.type = 'square';
    oscB.frequency.setValueAtTime(735, now);
    oscB.frequency.exponentialRampToValueAtTime(210, now + 0.95);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.95);
    filter.Q.value = 2.4;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.42, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.05);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);

    // Sub-bass impact
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.55);
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.45, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    sub.connect(subG);
    subG.connect(this.masterGain);

    oscA.start(now);
    oscB.start(now);
    sub.start(now);
    oscA.stop(now + 1.08);
    oscB.stop(now + 1.08);
    sub.stop(now + 0.65);
  }

  /** Twitchy bone-snap / low intake sound when الزحّاف hears a loud noise and pauses */
  playCrawlerAlert(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const dest = this.createDestination(true, x, y, z, 2.5, 22);
    if (!dest) return;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.35);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    osc.connect(filter);
    filter.connect(g);
    g.connect(dest.input);
    osc.start(now);
    osc.stop(now + 0.45);
    window.setTimeout(dest.cleanup, 650);
  }

  /** Soft creepy spatial knuckle/limb crawl tap */
  playCrawlerStep(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const dest = this.createDestination(true, x, y, z, 1.5, 16);
    if (!dest) return;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110 + Math.random() * 45, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.065);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(g);
    g.connect(dest.input);
    osc.start(now);
    osc.stop(now + 0.085);
    window.setTimeout(dest.cleanup, 260);
  }

  /** Heavy wood slam when the small cemetery house door locks behind players */
  playDoorSlam(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const dest = this.createDestination(true, x, y, z, 3.0, 28);
    if (!dest) return;

    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.34);
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.65, now + 0.01);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(subG);
    subG.connect(dest.input);

    if (!this.noiseBuffer) {
      sub.start(now);
      sub.stop(now + 0.5);
      window.setTimeout(dest.cleanup, 700);
      return;
    }
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(920, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.25);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.42, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    n.connect(filter);
    filter.connect(ng);
    ng.connect(dest.input);

    sub.start(now);
    n.start(now);
    sub.stop(now + 0.5);
    n.stop(now + 0.28);
    window.setTimeout(dest.cleanup, 700);
  }

  /** Three eerie muffled knocks coming from the ceiling above the cemetery house */
  playCeilingKnock(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const dest = this.createDestination(true, x, y, z, 2.5, 22);
    if (!dest) return;

    [0, 0.24, 0.49].forEach((offset, i) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(118 - i * 8, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.11);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.38, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g);
      g.connect(dest.input);
      osc.start(t);
      osc.stop(t + 0.16);
    });
    window.setTimeout(dest.cleanup, 900);
  }

  /** Metallic haunting brass bell chime for أبو جرس */
  playBellChime(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const dest = this.createDestination(true, x, y, z, 3.5, 34);
    if (!dest) return;

    const freqs = [440, 880, 1188, 1760];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.18 / (idx + 1), now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 1.8 - idx * 0.2);
      osc.connect(g);
      g.connect(dest.input);
      osc.start(now);
      osc.stop(now + 1.9);
    });
    window.setTimeout(dest.cleanup, 2100);
  }

  /** Low wolf growl / distant howl when wolves spawn or prowl */
  playWolfGrowl(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const dest = this.createDestination(true, x, y, z, 3.0, 32);
    if (!dest) return;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.linearRampToValueAtTime(118, now + 0.35);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.95);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 320;
    filter.Q.value = 2.0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    osc.connect(filter);
    filter.connect(g);
    g.connect(dest.input);
    osc.start(now);
    osc.stop(now + 1.05);
    window.setTimeout(dest.cleanup, 1250);
  }

  /** Crisp match strike / lantern flame puff */
  playMatchLight(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const dest = this.createDestination(true, x, y, z, 1.8, 16);
    if (!dest) return;

    if (!this.noiseBuffer) {
      window.setTimeout(dest.cleanup, 100);
      return;
    }
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.28);
    filter.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    n.connect(filter);
    filter.connect(g);
    g.connect(dest.input);
    n.start(now);
    n.stop(now + 0.32);
    window.setTimeout(dest.cleanup, 520);
  }

  /** Mechanical latch click + resonant unlock chime for the safe & doors */
  playSafeUnlock(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const dest = this.createDestination(true, x, y, z, 2.0, 18);
    if (!dest) return;

    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const t = now + i * 0.09;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(g);
      g.connect(dest.input);
      osc.start(t);
      osc.stop(t + 0.4);
    });
    window.setTimeout(dest.cleanup, 700);
  }

  /** Hollow warning breath + low pulse before 'الواقف وراك' attacks */
  playBehindYouWarning(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const dest = this.createDestination(true, x, y, z, 2.2, 24);
    if (!dest) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(62, now);
    osc.frequency.exponentialRampToValueAtTime(124, now + 0.55);
    osc.frequency.exponentialRampToValueAtTime(48, now + 1.15);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.36, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    osc.connect(g);
    g.connect(dest.input);
    osc.start(now);
    osc.stop(now + 1.25);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420, now);
      bp.frequency.linearRampToValueAtTime(980, now + 0.7);
      bp.Q.value = 3.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.18, now + 0.35);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(dest.input);
      n.start(now);
      n.stop(now + 1.1);
    }

    window.setTimeout(dest.cleanup, 1400);
  }

  /** Metallic brass keychain jingle + hollow lock thud for 'البوّاب' */
  playDoorkeeperWarning(
    x: number,
    y: number,
    z: number,
    action: 'spot' | 'door' | 'wardrobe' | 'warn' = 'spot',
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const dest = this.createDestination(true, x, y, z, 2.4, 28);
    if (!dest) return;

    // 1. Staggered metallic key ring jingle (high inharmonic brass tones)
    const freqs =
      action === 'door' || action === 'wardrobe'
        ? [2680, 3420, 4180, 2940, 3810]
        : [2480, 3360, 4050, 2860, 4520, 3190];
    const spacing = action === 'door' || action === 'wardrobe' ? 0.055 : 0.042;
    freqs.forEach((f, i) => {
      const t = now + i * spacing;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.94, t + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.095, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      osc.connect(g);
      g.connect(dest.input);
      osc.start(t);
      osc.stop(t + 0.21);
    });

    // 2. Hollow low lock turn / wood knock accent
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    const thudT = action === 'door' || action === 'wardrobe' ? now + 0.22 : now + 0.06;
    thud.frequency.setValueAtTime(action === 'wardrobe' ? 148 : 112, thudT);
    thud.frequency.exponentialRampToValueAtTime(48, thudT + 0.22);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.001, thudT);
    tg.gain.linearRampToValueAtTime(action === 'spot' ? 0.28 : 0.22, thudT + 0.015);
    tg.gain.exponentialRampToValueAtTime(0.001, thudT + 0.26);
    thud.connect(tg);
    tg.connect(dest.input);
    thud.start(thudT);
    thud.stop(thudT + 0.28);

    window.setTimeout(dest.cleanup, 780);
  }

  /** Slow deliberate boot step + faint key clink as 'البوّاب' walks */
  playDoorkeeperStep(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const dest = this.createDestination(true, x, y, z, 1.8, 19);
    if (!dest) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(dest.input);
    osc.start(now);
    osc.stop(now + 0.12);

    // Subtle key ring clink on every stride
    const clink = ctx.createOscillator();
    clink.type = 'triangle';
    clink.frequency.setValueAtTime(3250 + Math.random() * 550, now + 0.02);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.001, now + 0.02);
    cg.gain.linearRampToValueAtTime(0.032, now + 0.028);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    clink.connect(cg);
    cg.connect(dest.input);
    clink.start(now + 0.02);
    clink.stop(now + 0.11);

    window.setTimeout(dest.cleanup, 360);
  }

  /** Soft inhale crackle + calm exhale puff for the lit cigarette */
  playCigarettePuff(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const dest = this.createDestination(false, 0, 0, 0, 1, 10);
    if (!dest) return;

    // Gentle inhale hiss
    const inhale = ctx.createBufferSource();
    inhale.buffer = this.noiseBuffer;
    const inFilter = ctx.createBiquadFilter();
    inFilter.type = 'bandpass';
    inFilter.frequency.setValueAtTime(1650, now);
    inFilter.Q.value = 1.4;
    const inGain = ctx.createGain();
    inGain.gain.setValueAtTime(0.001, now);
    inGain.gain.linearRampToValueAtTime(0.11, now + 0.09);
    inGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    inhale.connect(inFilter);
    inFilter.connect(inGain);
    inGain.connect(dest.input);
    inhale.start(now);
    inhale.stop(now + 0.36);

    // Slow calm exhale whoosh
    const exhale = ctx.createBufferSource();
    exhale.buffer = this.noiseBuffer;
    const exFilter = ctx.createBiquadFilter();
    exFilter.type = 'lowpass';
    exFilter.frequency.setValueAtTime(820, now + 0.36);
    exFilter.frequency.exponentialRampToValueAtTime(280, now + 1.05);
    const exGain = ctx.createGain();
    exGain.gain.setValueAtTime(0.001, now + 0.34);
    exGain.gain.linearRampToValueAtTime(0.14, now + 0.48);
    exGain.gain.exponentialRampToValueAtTime(0.001, now + 1.12);
    exhale.connect(exFilter);
    exFilter.connect(exGain);
    exGain.connect(dest.input);
    exhale.start(now + 0.34);
    exhale.stop(now + 1.15);

    window.setTimeout(dest.cleanup, 1300);
  }
}

export const soundEngine = new SoundEngine();
