export type SfxName =
  | 'buy'
  | 'sell'
  | 'paper'
  | 'travel_start'
  | 'travel_arrive'
  | 'sms'
  | 'new_year'
  | 'event'
  | 'upgrade'
  | 'error'
  | 'chronicle'
  | 'click';

const MUTE_STORAGE_KEY = 'mtr_audio_muted_v1';

type AudioCtxCtor = typeof AudioContext;

function readInitialMuted(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function persistMuted(muted: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function getAudioContextCtor(): AudioCtxCtor | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as unknown as {
    AudioContext?: AudioCtxCtor;
    webkitAudioContext?: AudioCtxCtor;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

class ProceduralSoundEngine {
  private muted: boolean = readInitialMuted();
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    persistMuted(this.muted);
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.unlock();
    }
    return this.muted;
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Ignore autoplay restriction errors until next user gesture
      });
    }
  }

  play(name: SfxName): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Ignore if not yet unlocked
      });
    }

    try {
      const now = ctx.currentTime + 0.005;
      switch (name) {
        case 'click':
          this.playTone(ctx, now, 620, 420, 0.04, 'triangle', 0.04);
          break;
        case 'paper':
          this.playPaperNoise(ctx, now);
          break;
        case 'buy':
          this.playTone(ctx, now, 523.25, 523.25, 0.055, 'triangle', 0.06);
          this.playTone(ctx, now + 0.055, 659.25, 659.25, 0.07, 'sine', 0.065);
          break;
        case 'sell':
          this.playTone(ctx, now, 659.25, 659.25, 0.055, 'triangle', 0.065);
          this.playTone(ctx, now + 0.06, 880, 880, 0.095, 'sine', 0.075);
          break;
        case 'travel_start':
          this.playTone(ctx, now, 392, 392, 0.12, 'sine', 0.06);
          this.playTone(ctx, now + 0.09, 587.33, 587.33, 0.2, 'sine', 0.065);
          break;
        case 'travel_arrive':
          this.playTone(ctx, now, 523.25, 523.25, 0.09, 'sine', 0.055);
          this.playTone(ctx, now + 0.08, 392, 392, 0.09, 'sine', 0.05);
          this.playTone(ctx, now + 0.16, 523.25, 523.25, 0.24, 'triangle', 0.07);
          break;
        case 'sms':
          this.playTone(ctx, now, 1760, 1760, 0.05, 'square', 0.04);
          this.playTone(ctx, now + 0.085, 1760, 1760, 0.055, 'square', 0.045);
          break;
        case 'new_year': {
          const notes = [523.25, 587.33, 659.25, 783.99];
          notes.forEach((freq, idx) => {
            const t = now + idx * 0.09;
            this.playTone(ctx, t, freq, freq, idx === notes.length - 1 ? 0.28 : 0.11, 'triangle', 0.07);
          });
          break;
        }
        case 'event':
          this.playTone(ctx, now, 250, 145, 0.055, 'triangle', 0.085);
          this.playTone(ctx, now + 0.095, 220, 130, 0.065, 'triangle', 0.08);
          break;
        case 'upgrade': {
          const triad = [440, 554.37, 659.25, 880];
          triad.forEach((freq, idx) => {
            this.playTone(ctx, now + idx * 0.065, freq, freq, 0.14, 'triangle', 0.065);
          });
          break;
        }
        case 'chronicle': {
          const chord = [261.63, 329.63, 392.0, 523.25];
          chord.forEach((freq) => {
            this.playPadTone(ctx, now, freq, 0.65, 0.042);
          });
          break;
        }
        case 'error':
          this.playTone(ctx, now, 160, 102, 0.12, 'sine', 0.085);
          break;
      }
    } catch {
      // Never propagate audio errors to gameplay
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(
    ctx: AudioContext,
    startTime: number,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType,
    peakGain: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.012, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.015);
  }

  private playPadTone(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    durationSec: number,
    peakGain: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.055);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  }

  private playPaperNoise(ctx: AudioContext, startTime: number): void {
    if (!this.noiseBuffer || this.noiseBuffer.sampleRate !== ctx.sampleRate) {
      const length = Math.max(1, Math.floor(ctx.sampleRate * 0.1));
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1650, startTime);
    filter.Q.setValueAtTime(1.1, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(0.055, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.09);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + 0.1);
  }
}

export const soundEngine: {
  isMuted(): boolean;
  setMuted(muted: boolean): void;
  toggleMute(): boolean;
  unlock(): void;
  play(name: SfxName): void;
} = new ProceduralSoundEngine();
