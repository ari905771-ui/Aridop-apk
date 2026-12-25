class StudioAudio {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Ignore browser autoplay restrictions until user gesture
      });
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume = 0.08,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playPlace() {
    this.tone(320, 460, 0.08, 'triangle', 0.06);
  }

  playJump() {
    this.tone(220, 520, 0.14, 'sine', 0.07);
  }

  playCoin() {
    this.tone(660, 990, 0.1, 'triangle', 0.09);
    this.tone(990, 1320, 0.14, 'sine', 0.07, 0.06);
  }

  playBoost() {
    this.tone(280, 880, 0.22, 'sawtooth', 0.05);
  }

  playHit() {
    this.tone(180, 75, 0.18, 'square', 0.07);
  }

  playWin() {
    this.tone(523, 523, 0.12, 'triangle', 0.08, 0);
    this.tone(659, 659, 0.12, 'triangle', 0.08, 0.1);
    this.tone(784, 1046, 0.28, 'triangle', 0.09, 0.2);
  }

  playLose() {
    this.tone(320, 220, 0.18, 'sawtooth', 0.06, 0);
    this.tone(220, 110, 0.28, 'sawtooth', 0.06, 0.16);
  }
}

export const studioAudio = new StudioAudio();
