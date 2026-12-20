/**
 * Ultra-soft, warm winter lullaby synthesizer ("Silent Night" / 平安夜)
 * Uses pure warm sine waves, a gentle low-pass filter (1100Hz), soft attack,
 * and delicate low harmony pads so it feels calm, soothing, and never piercing.
 */
const NOTE_FREQ = {
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46,
};

// "Silent Night" (平安夜) — [melodyNote, beats, optionalWarmBassNote]
const LULLABY = [
  ['G4', 1.5, 'C3'], ['A4', 0.5, null], ['G4', 1.0, null],
  ['E4', 3.0, 'G3'],
  ['G4', 1.5, 'C3'], ['A4', 0.5, null], ['G4', 1.0, null],
  ['E4', 3.0, 'G3'],

  ['D5', 2.0, 'G3'], ['D5', 1.0, null],
  ['B4', 3.0, 'D3'],
  ['C5', 2.0, 'C3'], ['C5', 1.0, null],
  ['G4', 3.0, 'E3'],

  ['A4', 2.0, 'F3'], ['A4', 1.0, null],
  ['C5', 1.5, 'A3'], ['B4', 0.5, null], ['A4', 1.0, null],
  ['G4', 1.5, 'C3'], ['A4', 0.5, null], ['G4', 1.0, null],
  ['E4', 3.0, 'G3'],

  ['A4', 2.0, 'F3'], ['A4', 1.0, null],
  ['C5', 1.5, 'A3'], ['B4', 0.5, null], ['A4', 1.0, null],
  ['G4', 1.5, 'C3'], ['A4', 0.5, null], ['G4', 1.0, null],
  ['E4', 3.0, 'G3'],

  ['D5', 2.0, 'G3'], ['D5', 1.0, null],
  ['F5', 1.5, 'B3'], ['D5', 0.5, null], ['B4', 1.0, null],
  ['C5', 3.0, 'C3'],
  ['E5', 3.0, 'G3'],

  ['C5', 1.5, 'C3'], ['G4', 0.5, null], ['E4', 1.0, null],
  ['G4', 1.5, 'G3'], ['F4', 0.5, null], ['D4', 1.0, null],
  ['C4', 4.0, 'C3'],
  [null, 1.5, null],
];

export class MusicBox {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.filter = null;
    this.playing = false;
    this.timer = null;
    this.step = 0;
  }

  toggle() {
    if (this.playing) this.stop();
    else this.start();
    return this.playing;
  }

  initAudio() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      // Warm low-pass filter removes any harsh high frequencies
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 1050;
      this.filter.Q.value = 0.5;

      this.master = this.ctx.createGain();
      this.master.gain.value = 0.65;

      this.filter.connect(this.master);
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return true;
  }

  start() {
    if (this.playing) return;
    if (!this.initAudio()) return;
    this.playing = true;
    this.playNext();
  }

  stop() {
    this.playing = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  playNext() {
    if (!this.playing) return;
    if (document.hidden) {
      this.timer = setTimeout(() => this.playNext(), 600);
      return;
    }

    const [note, beats, bass] = LULLABY[this.step % LULLABY.length];
    this.step++;

    const beatSec = 0.64; // Slow, peaceful winter night tempo
    const durSec = beats * beatSec;

    if (note && NOTE_FREQ[note]) {
      this.playSoftTone(NOTE_FREQ[note], durSec + 1.4, 0.055);
    }
    if (bass && NOTE_FREQ[bass]) {
      this.playSoftTone(NOTE_FREQ[bass], durSec + 2.2, 0.032);
    }

    this.timer = setTimeout(() => this.playNext(), durSec * 1000);
  }

  playSoftTone(freq, duration, peakGain) {
    if (!this.ctx || !this.filter) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    // Velvety soft fade-in (0.09s) and long dreamy fade-out (zero harsh percussive click)
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.0004, now + duration);

    osc.connect(gain);
    gain.connect(this.filter);

    osc.start(now);
    osc.stop(now + duration + 0.05);
  }
}
