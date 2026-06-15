/**
 * Tiny synthesized sound engine built on the Web Audio API — no asset files.
 * Recreates the arcade Asteroids palette: a two-note background "heartbeat"
 * that speeds up as a wave is cleared, fire/thrust/explosion effects, and the
 * saucer's warble.
 *
 * Browsers (and iOS WKWebView especially) suspend audio until a user gesture,
 * so {@link SoundEngine.resume} must be called from a touch/click handler.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private thrustOsc: OscillatorNode | null = null;
  private thrustGain: GainNode | null = null;
  private saucerOsc: OscillatorNode | null = null;
  private saucerGain: GainNode | null = null;
  enabled = true;

  /** Lazily create the context on first user gesture. */
  resume(): void {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  private blip(
    freq: number,
    duration: number,
    type: OscillatorType,
    gain: number,
    freqEnd?: number,
  ): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.now();
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t + duration);
    }
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + duration);
  }

  fire(): void {
    this.blip(880, 0.12, 'square', 0.18, 220);
  }

  /** Background heartbeat tone — alternate the two pitches for the beat. */
  beat(high: boolean): void {
    this.blip(high ? 90 : 70, 0.14, 'sine', 0.4);
  }

  explosion(size: number): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    // Burst of filtered noise for the rocky crunch.
    const t = this.now();
    const dur = 0.25 + size * 0.12;
    const bufferSize = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 400 + size * 300;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    noise.connect(filter).connect(g).connect(this.master);
    noise.start(t);
    noise.stop(t + dur);
  }

  extraLife(): void {
    this.blip(660, 0.1, 'triangle', 0.25);
    this.blip(990, 0.15, 'triangle', 0.25);
  }

  setThrust(on: boolean): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    if (on && !this.thrustOsc) {
      this.thrustOsc = this.ctx.createOscillator();
      this.thrustGain = this.ctx.createGain();
      this.thrustOsc.type = 'sawtooth';
      this.thrustOsc.frequency.value = 60;
      this.thrustGain.gain.value = 0.12;
      this.thrustOsc.connect(this.thrustGain).connect(this.master);
      this.thrustOsc.start();
    } else if (!on && this.thrustOsc) {
      try {
        this.thrustOsc.stop();
      } catch {
        /* already stopped */
      }
      this.thrustOsc.disconnect();
      this.thrustOsc = null;
      this.thrustGain = null;
    }
  }

  setSaucer(on: boolean, big: boolean): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    if (on && !this.saucerOsc) {
      this.saucerOsc = this.ctx.createOscillator();
      this.saucerGain = this.ctx.createGain();
      this.saucerOsc.type = 'square';
      this.saucerOsc.frequency.value = big ? 120 : 200;
      this.saucerGain.gain.value = 0.08;
      this.saucerOsc.connect(this.saucerGain).connect(this.master);
      this.saucerOsc.start();
    } else if (!on && this.saucerOsc) {
      try {
        this.saucerOsc.stop();
      } catch {
        /* already stopped */
      }
      this.saucerOsc.disconnect();
      this.saucerOsc = null;
      this.saucerGain = null;
    }
  }

  /** Warble the saucer tone each frame while it's alive. */
  warbleSaucer(t: number): void {
    if (this.saucerOsc) {
      this.saucerOsc.frequency.value =
        160 + Math.sin(t * 8) * 40;
    }
  }
}
