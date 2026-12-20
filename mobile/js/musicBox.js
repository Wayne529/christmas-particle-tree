const NOTE_FREQ = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00,
};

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
    if (this.playing) this.stop();
    else this.start();
    return this.playing;
  }

  start() {
    if (this.playing) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') this.ctx.resume();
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
    if (!document.hidden) {
      const [note, beats] = MELODY[this.step % MELODY.length];
      this.step++;
      if (note && NOTE_FREQ[note]) {
        this.pluck(NOTE_FREQ[note] * 2);
      }
      this.timer = setTimeout(() => this.playNext(), beats * 460);
    } else {
      this.timer = setTimeout(() => this.playNext(), 600);
    }
  }

  pluck(freq) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const over = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const overGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    over.type = 'triangle';
    over.frequency.setValueAtTime(freq * 2.0, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.095, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.5);

    overGain.gain.setValueAtTime(0.001, now);
    overGain.gain.exponentialRampToValueAtTime(0.02, now + 0.01);
    overGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.6);

    osc.connect(gain);
    over.connect(overGain);
    overGain.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    over.start(now);
    osc.stop(now + 1.6);
    over.stop(now + 0.65);
  }
}
