export class AmbientSoundtrackEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeOscillators: OscillatorNode[] = [];
  private chordTimer: number | null = null;
  private isPlaying = false;
  private volume = 0.45;
  private isMuted = false;
  private chordIndex = 0;

  // Warm contemplative progressions (Hz): Cmaj7, Fmaj7, Am7, G6
  private readonly chords: number[][] = [
    [130.81, 196.0, 246.94, 329.63], // Cmaj7
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [110.0, 164.81, 220.0, 261.63],  // Am7
    [196.0, 246.94, 293.66, 329.63], // G6
  ];

  private ensureContext(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public start(): void {
    if (this.isPlaying) return;
    this.ensureContext();
    if (!this.ctx || !this.masterGain) return;

    this.isPlaying = true;
    const now = this.ctx.currentTime;
    const target = this.isMuted ? 0 : this.volume * 0.14;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
    this.masterGain.gain.linearRampToValueAtTime(target, now + 1.2);

    this.triggerChord();
    this.chordTimer = window.setInterval(() => {
      if (this.isPlaying) {
        this.chordIndex = (this.chordIndex + 1) % this.chords.length;
        this.triggerChord();
      }
    }, 6500);
  }

  private triggerChord(): void {
    if (!this.ctx || !this.masterGain) return;
    this.clearOscillators();

    const now = this.ctx.currentTime;
    const notes = this.chords[this.chordIndex];

    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const noteGain = this.ctx.createGain();

      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(idx === 0 ? 420 : 780, now);

      noteGain.gain.setValueAtTime(0.0001, now);
      noteGain.gain.linearRampToValueAtTime(idx === 0 ? 0.4 : 0.18, now + 1.8);
      noteGain.gain.exponentialRampToValueAtTime(0.04, now + 6.3);

      osc.connect(filter);
      filter.connect(noteGain);
      noteGain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + 6.4);
      this.activeOscillators.push(osc);
    });
  }

  private clearOscillators(): void {
    this.activeOscillators.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Ignore already-stopped oscillators
      }
    });
    this.activeOscillators = [];
  }

  public pause(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this.chordTimer !== null) {
      clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.4);
    }
    window.setTimeout(() => {
      if (!this.isPlaying) {
        this.clearOscillators();
      }
    }, 450);
  }

  public setVolume(vol: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.isMuted = muted;
    if (this.ctx && this.masterGain && this.isPlaying) {
      const now = this.ctx.currentTime;
      const target = this.isMuted ? 0 : this.volume * 0.14;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(target, now + 0.15);
    }
  }

  public destroy(): void {
    this.pause();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
