import type { FloorDef } from '../data/floors';

export type Sound =
  | 'swing' | 'hit' | 'crit' | 'shoot' | 'fire' | 'frost' | 'storm' | 'holy' | 'hurt' | 'coin' | 'loot' | 'rare' | 'level' | 'break'
  | 'explode' | 'dodge' | 'potion' | 'click' | 'deny' | 'death' | 'roar' | 'portal' | 'chest' | 'equip' | 'slam' | 'summon';

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** All sound is synthesised at runtime with Web Audio, so there are no audio files to license. */
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private echo!: DelayNode;
  private noise!: AudioBuffer;
  private nextBeat = 0;
  private beat = 0;
  private tune: FloorDef['music'] | null = null;
  private heat = 0;
  private last = new Map<Sound, number>();
  sfxVolume = 0.7;
  musicVolume = 0.5;

  /** Browsers only allow audio after a user gesture, so this is called from the first click. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.music = ctx.createGain();
    this.sfx.connect(this.master);
    this.music.connect(this.master);
    this.echo = ctx.createDelay(1);
    this.echo.delayTime.value = 0.38;
    const fb = ctx.createGain(), wet = ctx.createGain(), lp = ctx.createBiquadFilter();
    fb.gain.value = 0.45; wet.gain.value = 0.35; lp.type = 'lowpass'; lp.frequency.value = 1800;
    this.echo.connect(lp).connect(fb).connect(this.echo);
    lp.connect(wet).connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.sfx.gain.value = this.sfxVolume;
    this.music.gain.value = this.musicVolume * 0.6;
  }

  private tone(type: OscillatorType, from: number, to: number, dur: number, vol: number, delay = 0, out: AudioNode = this.sfx, attack = 0.005) {
    const c = this.ctx!, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  }

  private hiss(type: BiquadFilterType, from: number, to: number, dur: number, vol: number, q = 1, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    s.loop = true;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfx);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }

  play(name: Sound) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - (this.last.get(name) ?? -1) < 0.04) return;
    this.last.set(name, now);
    const v = 0.92 + Math.random() * 0.16;
    switch (name) {
      case 'swing': this.hiss('bandpass', 700 * v, 2600 * v, 0.16, 0.35, 1.4); break;
      case 'hit': this.hiss('lowpass', 2600, 300, 0.12, 0.6); this.tone('triangle', 190 * v, 60, 0.13, 0.5); break;
      case 'crit': this.hiss('lowpass', 5200, 400, 0.2, 0.8); this.tone('square', 260 * v, 50, 0.2, 0.32); this.tone('triangle', 1250 * v, 620, 0.16, 0.22); break;
      case 'shoot': this.hiss('highpass', 1800, 5200, 0.09, 0.3); this.tone('triangle', 520 * v, 130, 0.1, 0.35); break;
      case 'fire': this.hiss('bandpass', 420, 1500, 0.32, 0.5, 0.8); this.tone('sawtooth', 170 * v, 80, 0.22, 0.13); break;
      case 'frost': [1760, 2349, 2960].forEach((f, i) => this.tone('sine', f * v, f * 0.9, 0.5, 0.13, i * 0.04, this.echo)); this.hiss('highpass', 3000, 8000, 0.4, 0.28); break;
      case 'storm': this.hiss('highpass', 5200, 900, 0.22, 0.5); this.tone('sawtooth', 1400 * v, 90, 0.17, 0.2); break;
      case 'holy': [523, 659, 784, 1046].forEach((f, i) => this.tone('sine', f, f, 1.1, 0.17, i * 0.05, this.echo)); this.hiss('lowpass', 900, 200, 0.6, 0.4); break;
      case 'hurt': this.tone('sawtooth', 210 * v, 85, 0.2, 0.32); this.hiss('lowpass', 900, 200, 0.16, 0.5); break;
      case 'coin': this.tone('square', 1318 * v, 1318, 0.05, 0.07); this.tone('square', 1975 * v, 1975, 0.14, 0.07, 0.05); break;
      case 'loot': this.tone('triangle', 660, 660, 0.12, 0.22); this.tone('triangle', 990, 990, 0.22, 0.22, 0.08); break;
      case 'rare': [523, 784, 1046, 1568].forEach((f, i) => this.tone('triangle', f, f, 0.55, 0.22, i * 0.08, this.echo)); break;
      case 'level': [392, 523, 659, 784, 1046].forEach((f, i) => this.tone('sawtooth', f, f, 0.6, 0.12, i * 0.09, this.echo)); break;
      case 'break': this.hiss('bandpass', 1900 * v, 500, 0.2, 0.7, 0.9); this.tone('triangle', 150 * v, 70, 0.12, 0.3); break;
      case 'explode': this.hiss('lowpass', 1600, 70, 0.7, 1); this.tone('sine', 120, 32, 0.6, 0.8); break;
      case 'slam': this.hiss('lowpass', 850, 70, 0.42, 0.85); this.tone('sine', 100 * v, 34, 0.42, 0.85); break;
      case 'dodge': this.hiss('bandpass', 1600, 420, 0.22, 0.32, 0.9); break;
      case 'potion': [330, 440, 587].forEach((f, i) => this.tone('sine', f, f * 1.25, 0.18, 0.25, i * 0.07)); break;
      case 'click': this.tone('triangle', 740, 520, 0.05, 0.18); break;
      case 'deny': this.tone('square', 160, 120, 0.13, 0.13); break;
      case 'death': this.tone('triangle', 330 * v, 60, 0.42, 0.24); this.hiss('bandpass', 1300, 280, 0.35, 0.35); break;
      case 'roar': this.tone('sawtooth', 92, 42, 1.3, 0.5, 0, this.sfx, 0.12); this.tone('sawtooth', 97, 38, 1.4, 0.4, 0.03, this.echo, 0.14); this.hiss('lowpass', 700, 130, 1.2, 0.6); break;
      case 'portal': [220, 277, 330, 440].forEach((f, i) => this.tone('sine', f, f * 2, 1.6, 0.16, i * 0.1, this.echo, 0.3)); break;
      case 'chest': this.hiss('bandpass', 320, 900, 0.3, 0.4, 3); this.tone('triangle', 392, 784, 0.4, 0.22, 0.12, this.echo); break;
      case 'equip': this.hiss('highpass', 2500, 5200, 0.07, 0.3); this.tone('triangle', 880 * v, 440, 0.1, 0.18); break;
      case 'summon': this.tone('sawtooth', 70, 210, 0.8, 0.22, 0, this.echo, 0.2); break;
    }
  }

  setMusic(m: FloorDef['music'] | null) { this.tune = m; this.beat = 0; }
  /** 0 is exploration, 1 is a boss fight. Drums and bass follow it. */
  setHeat(v: number) { this.heat += (v - this.heat) * 0.03; }

  update() {
    const c = this.ctx;
    if (!c || !this.tune || c.state !== 'running') return;
    if (this.nextBeat < c.currentTime) this.nextBeat = c.currentTime + 0.05;
    while (this.nextBeat < c.currentTime + 0.18) {
      this.step(this.nextBeat - c.currentTime, this.beat++);
      this.nextBeat += 60 / (84 + this.heat * 38) / 2;
    }
  }

  private step(at: number, n: number) {
    const { root, scale } = this.tune!;
    const note = (deg: number) => root + scale[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7);
    const bar = Math.floor(n / 8), chord = [0, 5, 3, 4][bar % 4], i = n % 8;
    if (i === 0) for (const d of [0, 2, 4]) for (const detune of [0.997, 1.003]) this.tone('sawtooth', midi(note(chord + d)) * detune, midi(note(chord + d)) * detune, 3.4, 0.035, at, this.music, 0.9);
    const melody = Math.sin(n * 12.9898 + bar * 4.1) * 43758.5453;
    const roll = melody - Math.floor(melody);
    if (roll < 0.34) this.tone('triangle', midi(note(chord + [0, 2, 4, 7, 9][Math.floor(roll * 14.6)]) + 12), midi(note(chord + [0, 2, 4, 7, 9][Math.floor(roll * 14.6)]) + 12), 0.9, 0.09, at, this.echo, 0.01);
    if (this.heat > 0.25) {
      const g = Math.min(1, this.heat);
      if (i % 4 === 0 || (this.heat > 0.7 && i === 3)) this.tone('sine', 105, 38, 0.24, 0.55 * g, at, this.music);
      if (i % 2 === 0) this.tone('sawtooth', midi(note(chord) - 12), midi(note(chord) - 12), 0.2, 0.13 * g, at, this.music);
      if (i === 4) this.tone('triangle', 210, 90, 0.14, 0.32 * g, at, this.music);
    }
  }
}
