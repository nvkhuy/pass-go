/**
 * Procedural Web Audio synthesizer for Pass Go sound effects.
 * Zero external audio assets needed; unlocks cleanly on first user gesture.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        this.ctx = new Ctx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainVal = 0.12,
    delay = 0,
    endFreq?: number,
  ) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  diceRoll() {
    for (let i = 0; i < 4; i++) {
      this.tone(180 + i * 45, 0.05, 'triangle', 0.09, i * 0.055, 90);
    }
  }

  hop() {
    this.tone(360, 0.08, 'sine', 0.08, 0, 580);
  }

  buy() {
    this.tone(523.25, 0.12, 'triangle', 0.12, 0);
    this.tone(659.25, 0.15, 'triangle', 0.12, 0.09);
    this.tone(783.99, 0.22, 'triangle', 0.12, 0.18);
  }

  coin() {
    this.tone(987.77, 0.09, 'sine', 0.1, 0);
    this.tone(1318.51, 0.18, 'sine', 0.1, 0.07);
  }

  pay() {
    this.tone(330, 0.12, 'sawtooth', 0.07, 0, 220);
  }

  card() {
    this.tone(420, 0.09, 'sine', 0.07, 0, 680);
  }

  build() {
    this.tone(220, 0.1, 'square', 0.08, 0, 140);
    this.tone(440, 0.14, 'triangle', 0.1, 0.08, 520);
  }

  jail() {
    this.tone(190, 0.18, 'sawtooth', 0.1, 0, 110);
    this.tone(140, 0.22, 'sawtooth', 0.09, 0.16, 95);
  }

  auctionBell() {
    this.tone(880, 0.2, 'sine', 0.1, 0, 860);
  }

  victory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => this.tone(n, 0.26, 'triangle', 0.14, idx * 0.11));
  }
}

export const sfx = new SoundEngine();

export function vibrate(pattern: number | number[]) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // ignore unsupported
    }
  }
}
