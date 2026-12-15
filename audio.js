// NIGHTSHIFT · Original score and vehicle sounds, synthesized locally with Web Audio.
(() => {
  const clamp = n => Math.min(1, Math.max(0, Number(n) || 0));
  const hz = note => 440 * 2 ** ((note - 69) / 12);
  const stepTime = 60 / 116 / 4; // Sixteenth note

  // Bass note followed by the upper chord voicing.
  const changes = [
    [38, 57, 61, 64, 66], [35, 54, 57, 61, 62],
    [30, 52, 56, 57, 61], [40, 56, 59, 61, 64],
    [38, 54, 57, 61, 64], [35, 57, 61, 62, 66],
    [33, 52, 56, 59, 61], [37, 53, 56, 59, 61]
  ];
  const melody = [
    [[0, 73, 5], [6, 76, 2], [9, 78, 5], [15, 76, 1]],
    [[0, 73, 3], [4, 71, 6], [12, 69, 2]],
    [[2, 68, 2], [5, 69, 2], [8, 73, 6]],
    [[0, 71, 7], [10, 68, 2], [13, 71, 2]],
    [[0, 73, 5], [6, 76, 2], [9, 78, 4], [14, 81, 2]],
    [[0, 80, 2], [3, 78, 6], [10, 76, 2], [13, 73, 2]],
    [[0, 71, 3], [4, 73, 3], [8, 76, 6]],
    [[0, 73, 7], [10, 68, 2], [13, 65, 2]]
  ];

  class RaceAudio {
    constructor() {
      this.enabled = this.music = true;
      this.phase = 'menu';
      this.step = this.next = 0;
      this.last = {};
    }

    unlock() {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      if (!this.ctx) {
        this.ctx = new Context();
        this.init();
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    }

    init() {
      const c = this.ctx;
      const compressor = c.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 8;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.16;
      compressor.connect(c.destination);
      this.master = this.gain(compressor, 0);
      this.score = this.gain(this.master, 0);
      this.car = this.gain(this.master, 0);
      const hiss = this.hiss = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const samples = hiss.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
      const wave = partials => c.createPeriodicWave(new Float32Array(partials.length), new Float32Array(partials));
      this.bass = wave([0, 1, .48, .27, .22, .1, .08]);
      this.keys = wave([0, 1, .21, .25, .05, .09, .03, .04]);
      const exhaust = wave([0, .25, .31, 1, .26, .12, .45, .14, .085, .15, .07, .08, .12]);
      this.motor = this.loop(exhaust);
      this.body = this.loop(this.bass);
      this.air = this.loop(null, 'lowpass', .5);
      this.grit = this.loop(null, 'bandpass', 1.6);
      this.tires = this.loop(null, 'bandpass', 9);
      this.turbo = this.loop(null, 'bandpass', .85);

      // A dotted eighth echo gives the keys space without long sample tails.
      this.keysBus = this.gain(this.score, 1);
      const delay = c.createDelay();
      delay.delayTime.value = 3 * stepTime;
      this.keysBus.connect(delay);
      const echo = this.filter('lowpass', 2250, .5, this.score);
      delay.connect(this.gain(echo, .29));
      echo.connect(delay);

      document.addEventListener('visibilitychange', () => this.mix());
      this.mix();
      this.schedule();
      setInterval(() => this.schedule(), 40);
    }

    gain(out, value) {
      const g = this.ctx.createGain();
      g.gain.value = value;
      g.connect(out);
      return g;
    }

    filter(type, frequency, q, out) {
      const f = this.ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = q;
      f.connect(out);
      return f;
    }

    source(wave) {
      if (!wave) {
        const n = this.ctx.createBufferSource();
        n.buffer = this.hiss;
        n.loop = true;
        return n;
      }
      const osc = this.ctx.createOscillator();
      if (typeof wave === 'string') osc.type = wave;
      else osc.setPeriodicWave(wave);
      return osc;
    }

    // Long-lived sources make revs and road noise continuous between frames.
    loop(wave, type, q) {
      const src = this.source(wave);
      const amp = this.gain(this.car, 0);
      const output = wave ? amp : this.filter(type, 100, q, amp);
      src.connect(output);
      if (wave) src.start();
      else src.start(0, Math.random() * 2);
      const freq = wave ? src.frequency : output.frequency;
      return (pitch, volume, now) => {
        freq.setTargetAtTime(pitch, now, .034);
        amp.gain.setTargetAtTime(volume, now, .045);
      };
    }

    setEnabled(value) { this.enabled = !!value; this.mix(); }
    setMusic(value) { this.music = !!value; this.mix(); }

    mix() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const live = this.enabled && !document.hidden;
      const driving = this.phase === 'race' || this.phase === 'countdown';
      this.master.gain.setTargetAtTime(live ? .78 : 0, t, .014);
      this.score.gain.setTargetAtTime(this.music && this.phase !== 'paused' ? .67 : 0, t, .06);
      this.car.gain.setTargetAtTime(driving ? 1 : 0, t, .035);
    }

    update({ phase, speed, rpm, throttle, drift, boost }) {
      if (phase !== this.phase) {
        this.phase = phase;
        this.mix();
      }
      if (!this.ctx || !this.enabled || (phase !== 'race' && phase !== 'countdown')) return;
      const t = this.ctx.currentTime;
      const v = clamp(speed / 320), r = clamp(rpm), gas = clamp(throttle);
      const skid = clamp(drift) * clamp(speed / 75), nitro = clamp(boost);
      const rev = 22 + 91 * r + .75 * Math.sin(29 * t) + .45 * Math.sin(51 * t);
      this.motor(rev, .048 + .063 * gas + .046 * r, t);
      this.body(rev * 1.496, .05 + .048 * gas + .024 * r, t);
      this.grit(105 + 370 * r, .10 + .16 * gas, t);
      this.air(250 + 1250 * v, .25 * v * v, t);
      this.tires(1250 + 235 * Math.sin(22 * t) + 340 * r, .21 * skid, t);
      this.turbo(650 + 1750 * v, .16 * nitro, t);
    }

    // One-shot oscillator or filtered noise. Every source expires on the audio clock.
    note(bus, t, wave, freq, vol, duration, end = freq, attack = .004, pan = 0, slide = duration * .7) {
      const src = this.source(wave);
      let out = bus;
      if (pan && this.ctx.createStereoPanner) {
        out = this.ctx.createStereoPanner();
        out.pan.value = pan;
        out.connect(bus);
      }
      const gain = this.gain(out, 0);
      const voice = wave ? gain : this.filter('bandpass', freq, .8, gain);
      const pitch = wave ? src.frequency : voice.frequency;
      pitch.setValueAtTime(freq, t);
      if (end !== freq) pitch.exponentialRampToValueAtTime(end, t + slide);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(vol, t + attack);
      gain.gain.exponentialRampToValueAtTime(.0001, t + duration);
      src.connect(voice);
      if (wave) src.start(t);
      else src.start(t, Math.random() * 2);
      src.stop(t + duration + .01);
    }

    schedule() {
      if (this.ctx.state !== 'running' || !this.music || !this.enabled ||
          document.hidden || this.phase === 'paused') return;
      const now = this.ctx.currentTime;
      if (this.next < now) this.next = now + .015;
      while (this.next < now + .14) {
        this.beat(this.next, this.step++);
        this.next += stepTime;
      }
    }

    beat(t, step) {
      const bar = Math.floor(step / 16) % 32;
      const k = step % 16, chord = changes[bar % 8], bus = this.score;
      const quiet = bar >= 16 && bar < 20;
      const racing = this.phase === 'race';
      if (k === 0) {
        for (let i = 1; i <= 4; i++) {
          const f = hz(chord[i]);
          this.note(bus, t, this.keys, f, .047, 3.8, f * 1.002, .15, (i % 2 ? .7 : -.7));
          this.note(bus, t, 'triangle', f * .996, .026, 3, f, .09, (i % 2 ? -.6 : .6));
        }
      }
      if (k % 4 === 2 || (k % 4 === 0 && !quiet)) {
        const f = hz(chord[0] + ([6, 14].includes(k) && !quiet ? 12 : 0));
        this.note(bus, t, this.bass, f, .165, .43, f, .013);
      }
      if (!quiet && k % 4 === 0) {
        this.note(bus, t, 'sine', 139, racing ? .35 : .26, .47, 44, .004, 0, .061);
        this.note(bus, t, null, 3100, .07, .036, 800);
      }
      if (k % 8 === 4) {
        this.note(bus, t, 'triangle', 198, .12, .17, 136);
        this.note(bus, t, null, 2600, .19, .29, 1250);
        this.note(bus, t + .016, null, 5100, .10, .17, 2800);
      }
      if (!quiet && (k % 2 === 0 || (bar % 4 === 3 && k > 12))) {
        this.note(bus, t, null, 9500, k % 4 === 2 ? .064 : .036, k === 14 ? .21 : .078);
      }
      if ((k % 2 === 1 && (racing || bar >= 8)) || k % 4 === 2) {
        const f = hz(chord[[1, 2, 4, 3, 2, 4, 3, 2][Math.floor(k / 2)]] + 12);
        this.note(this.keysBus, t, this.keys, f, .034, .35, f, .008, k % 4 === 1 ? .52 : -.52);
      }
      if ((bar >= 8 && bar < 16) || bar >= 24) {
        for (const [start, pitch, length] of melody[bar % 8]) {
          if (k !== start) continue;
          const f = hz(pitch);
          this.note(this.keysBus, t, this.keys, f, .079, length * stepTime + .48, f, .045);
          this.note(this.keysBus, t, 'triangle', f * 1.006, .04, length * stepTime + .35, f, .042);
        }
      }
    }

    play(name) {
      if (!this.ctx || !this.enabled || document.hidden) return;
      const t = this.ctx.currentTime;
      if (t - this.last[name] < (name === 'crash' ? .22 : .055)) return;
      this.last[name] = t;
      const hit = (wave, freq, vol, duration, end, offset = 0, attack = .004, pan) =>
        this.note(this.master, t + offset, wave, freq, vol, duration, end, attack, pan);
      switch (name) {
        case 'hover': hit('sine', 880, .052, .075, 1050); break;
        case 'click':
          hit('triangle', 580, .115, .11, 415);
          hit('sine', 830, .08, .16, 1108, .04);
          break;
        case 'tick': hit('triangle', 554, .22, .32); break;
        case 'go':
          hit('triangle', 1108, .24, .72);
          hit('sine', 1661, .1, .52);
          break;
        case 'pass':
          hit(null, 650, .21, .55, 140, 0, .095, -.5);
          hit(null, 570, .17, .45, 110, .08, .065, .6);
          break;
        case 'crash':
          hit(this.bass, 127, .4, .55, 31);
          hit(null, 3000, .37, .41, 580);
          hit(null, 1150, .24, .54, 230, .07);
          break;
        case 'boost':
          hit(null, 390, .34, .95, 2900, 0, .115);
          hit('sine', 90, .23, .64, 34);
          hit('triangle', 280, .066, .76, 1160, 0, .09);
          break;
        case 'finish':
          [66, 69, 73, 76, 81].forEach((n, i) =>
            hit(this.keys, hz(n), .135, 1.3, hz(n), i * .091, .018));
          break;
      }
    }
  }
  window.RaceAudio = RaceAudio;
})();
