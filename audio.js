/* Synthesized ASMR sound engine (Web Audio API). No audio files needed. */
(function (global) {
  'use strict';

  var AC = global.AudioContext || global.webkitAudioContext;

  // Continuous texture per tool: filter type/frequency/Q and max gain.
  var PROFILES = {
    loop:     { type: 'bandpass', freq: 4200, q: 1.3, gain: 0.5 },
    scraper:  { type: 'bandpass', freq: 2400, q: 0.9, gain: 0.55 },
    fingers:  { type: 'lowpass',  freq: 420,  q: 0.7, gain: 0.35 },
    tweezers: { type: 'bandpass', freq: 5200, q: 2.5, gain: 0.18 },
    suction:  { type: 'lowpass',  freq: 1300, q: 0.9, gain: 0.38 },
    strip:    { type: 'bandpass', freq: 1700, q: 0.6, gain: 0.4 },
    serum:    { type: 'bandpass', freq: 1300, q: 2.2, gain: 0.4 },
    cold:     { type: 'highpass', freq: 4800, q: 0.7, gain: 0.22 }
  };

  var Sound = {
    ctx: null,
    master: null,
    noise: null,
    filter: null,
    gain: null,
    enabled: true,

    init: function () {
      if (this.ctx || !AC) return;
      try {
        var c = new AC();
        this.ctx = c;
        this.master = c.createGain();
        this.master.gain.value = this.enabled ? 0.8 : 0;
        this.master.connect(c.destination);

        // 2 seconds of white noise
        var len = c.sampleRate * 2;
        var buf = c.createBuffer(1, len, c.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.noise = buf;

        // always-running noise source, shaped by filter + gain
        var src = c.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        this.filter = c.createBiquadFilter();
        this.filter.type = 'bandpass';
        this.filter.frequency.value = 2000;
        this.gain = c.createGain();
        this.gain.gain.value = 0;
        src.connect(this.filter);
        this.filter.connect(this.gain);
        this.gain.connect(this.master);
        src.start();
      } catch (e) {
        this.ctx = null;
      }
    },

    resume: function () {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },

    setEnabled: function (on) {
      this.enabled = on;
      if (this.master) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.03);
    },

    // level 0..1 – call every frame
    texture: function (tool, level) {
      if (!this.ctx) return;
      var t = this.ctx.currentTime;
      var p = PROFILES[tool];
      if (!p || level <= 0.001) {
        this.gain.gain.setTargetAtTime(0, t, 0.05);
        return;
      }
      this.filter.type = p.type;
      this.filter.Q.setTargetAtTime(p.q, t, 0.05);
      this.filter.frequency.setTargetAtTime(p.freq * (0.8 + 0.5 * level), t, 0.05);
      var flicker = 0.7 + 0.3 * Math.random();
      this.gain.gain.setTargetAtTime(p.gain * level * flicker, t, 0.04);
    },

    _burst: function (type, freq, q, dur, vol, sweepTo) {
      var c = this.ctx;
      if (!c || !this.enabled) return;
      var t = c.currentTime;
      var src = c.createBufferSource();
      src.buffer = this.noise;
      var f = c.createBiquadFilter();
      f.type = type;
      f.frequency.setValueAtTime(freq, t);
      f.Q.value = q;
      if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
      var g = c.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t, Math.random() * 1.5);
      src.stop(t + dur + 0.05);
    },

    _tone: function (f0, f1, dur, vol, wave, delay) {
      var c = this.ctx;
      if (!c || !this.enabled) return;
      var t = c.currentTime + (delay || 0);
      var o = c.createOscillator();
      o.type = wave || 'sine';
      o.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      var g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t);
      o.stop(t + dur + 0.05);
    },

    // a blackhead leaves the pore
    pop: function () {
      this._tone(300 + Math.random() * 90, 85, 0.11, 0.55, 'sine');
      this._burst('bandpass', 2200, 1, 0.06, 0.45);
      this._burst('lowpass', 650, 1, 0.14, 0.3);
    },

    squish: function () {
      this._burst('lowpass', 900, 1.2, 0.2, 0.35, 250);
    },

    // pore strip peeled off
    rip: function () {
      this._burst('bandpass', 3200, 0.8, 0.38, 0.6, 700);
      this._burst('highpass', 5000, 0.7, 0.2, 0.25);
    },

    // serum fills a pore
    gloop: function () {
      this._tone(240, 520, 0.09, 0.28, 'sine');
      this._burst('bandpass', 1200, 3, 0.1, 0.2, 2200);
    },

    // pore closes
    click: function () {
      this._tone(1400, 900, 0.05, 0.25, 'triangle');
      this._burst('highpass', 6000, 0.7, 0.04, 0.25);
    },

    whoosh: function () {
      this._burst('bandpass', 400, 0.8, 0.5, 0.35, 3000);
    },

    chime: function () {
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) this._tone(notes[i], notes[i], 0.9, 0.18, 'sine', i * 0.11);
    }
  };

  global.Sound = Sound;
})(window);
