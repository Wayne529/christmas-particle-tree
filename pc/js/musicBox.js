/**
 * Lightweight Web Audio API Music Box synthesizer
 * Plays a gentle, dreamy holiday chime melody without external audio files.
 */
const NOTE_FREQ = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00,
};

// "We Wish You a Merry Christmas" music box phrase (note, beats)
const MELODY = [
  ['D4', 1], ['G4', 1], ['G4', 0.5], ['A4', 0.5], ['G4', 0.5], ['F4', 0.5],
  ['E4', 1], ['E4', 1], ['E4', 1],
  ['A4', 1], ['A4', 0.5], ['B4', 0.5], ['A4', 0.5], ['G4', 0.5],
  ['F4', 1], ['D4', 1], ['D4', 1],
  ['B4', 1], ['B4', 0.5], ['C5', 0.5], ['B4', 0.5], ['A4', 0.5],
  ['G4', 1], ['E4', 1], ['D4', 0.5], ['D4', 0.5],
  ['E4', 1], ['A4', 1], ['F4', 1],
  ['G4', 2.5], [null, 0.5],
];

export class MusicBox {
  constructor() {
    this.ctx = null;
    this.playing = false;
    this.timer = null;
    this.step = 0;
  }

  toggle() {
    if (this.playing) {
      this.stop();
    } else {
      this.start();
    }
    return this.playing;
  }

  start() {
    if (this.playing) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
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
    const [note, beats] = MELODY[this.step % MELODY.length];
    this.step++;

    if (note && NOTE_FREQ[note]) {
      this.pluck(NOTE_FREQ[note] * 2); // Music box octave
    }

    const beatMs = 460;
    this.timer = setTimeout(() => this.playNext(), beats * beatMs);
  }

  pluck(freq) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const overtoneGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.0, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.6);

    overtoneGain.gain.setValueAtTime(0.001, now);
    overtoneGain.gain.exponentialRampToValueAtTime(0.025, now + 0.01);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.65);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 1.7);
    overtone.stop(now + 0.7);
  }
}
