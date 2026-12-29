/**
 * Measures microphone RMS volume level strictly on the client
 * to detect whether the player is speaking. No audio is recorded,
 * transmitted, or transcribed.
 */
export class MicLevelMonitor {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private samples: Uint8Array<ArrayBuffer> | null = null;
  private rafId = 0;
  private lastEmitAt = 0;
  private active = false;

  private onVoiceDetected: (level: number) => void;
  private onMeterUpdate?: (level: number) => void;

  constructor(
    onVoiceDetected: (level: number) => void,
    onMeterUpdate?: (level: number) => void,
  ) {
    this.onVoiceDetected = onVoiceDetected;
    this.onMeterUpdate = onMeterUpdate;
  }

  async start(): Promise<{ ok: boolean; error?: string }> {
    if (this.active) return { ok: true };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, error: 'المتصفح لا يدعم الوصول للمايك.' };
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

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.5;
      source.connect(analyser);

      this.stream = stream;
      this.ctx = ctx;
      this.analyser = analyser;
      this.samples = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.active = true;

      const THRESHOLD = 0.055; // Quiet room ambient stays below this
      const EMIT_COOLDOWN_MS = 280;
      let lastMeterPush = 0;

      const poll = () => {
        if (!this.active || !this.analyser || !this.samples) return;
        this.analyser.getByteTimeDomainData(this.samples);

        let sumSq = 0;
        for (let i = 0; i < this.samples.length; i++) {
          const norm = (this.samples[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / this.samples.length);
        const level = Math.min(1, rms * 3.8);

        const now = performance.now();
        if (now - lastMeterPush >= 90) {
          lastMeterPush = now;
          this.onMeterUpdate?.(level);
        }

        if (level >= THRESHOLD && now - this.lastEmitAt >= EMIT_COOLDOWN_MS) {
          this.lastEmitAt = now;
          this.onVoiceDetected(level);
        }

        this.rafId = requestAnimationFrame(poll);
      };

      this.rafId = requestAnimationFrame(poll);
      return { ok: true };
    } catch {
      return { ok: false, error: 'لم يتم السماح بالمايك. فعّله من إعدادات المتصفح.' };
    }
  }

  stop(): void {
    this.active = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.analyser = null;
    this.samples = null;
    this.onMeterUpdate?.(0);
  }
}
