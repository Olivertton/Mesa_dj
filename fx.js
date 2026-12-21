/* Beat FX: una unidad de efectos por canal (después del fader de canal, antes del crossfader).
 * Efectos: ECHO, REVERB, FLANGER, FILTER y TRANS, con el tiempo en pulsos a partir del BPM.
 * ECHO, REVERB y FLANGER se suman a la señal (al apagarlos, la cola sigue sonando);
 * FILTER y TRANS sustituyen la señal mientras están encendidos. */
(function (root) {
  'use strict';

  var TYPES = ['ECHO', 'REVERB', 'FLANGER', 'FILTER', 'TRANS'];
  var INSERT = { FILTER: true, TRANS: true };
  var BEATS = [0.125, 0.25, 0.5, 0.75, 1, 2, 4, 8];

  function beatLabel(b) {
    if (b >= 1) return String(b);
    if (Math.abs(b - 0.75) < 1e-9) return '3/4';
    return '1/' + Math.round(1 / b);
  }

  // Respuesta al impulso sintética para la reverb (ruido que se apaga): sin archivos externos.
  function impulse(ctx, sec) {
    var n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = b.getChannelData(c);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    }
    return b;
  }

  function lfo(ctx, type) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.connect(g); o.start();
    return { osc: o, amt: g };
  }

  function BeatFx(ctx) {
    this.ctx = ctx;
    this.input = ctx.createGain(); this.input.gain.value = 0; // envío al efecto (0 = apagado)
    this.dry = ctx.createGain();                              // señal original
    this.output = ctx.createGain();                           // salida del efecto
    this.s = { type: 'ECHO', beats: 1, bpm: 120, depth: 0.5, on: false };
    var b = this.b = {};
    this.live = {}; this.idle = {};   // efectos enchufados a la salida / temporizadores para desenchufarlos

    var e = b.ECHO = { in: ctx.createGain(), delay: ctx.createDelay(8), fb: ctx.createGain(), wet: ctx.createGain() };
    e.in.connect(e.delay); e.delay.connect(e.fb); e.fb.connect(e.delay); e.delay.connect(e.wet);

    var r = b.REVERB = { in: ctx.createGain(), conv: ctx.createConvolver(), wet: ctx.createGain() };
    r.conv.buffer = impulse(ctx, 2.8);
    r.in.connect(r.conv); r.conv.connect(r.wet);

    var f = b.FLANGER = { in: ctx.createGain(), delay: ctx.createDelay(0.05), fb: ctx.createGain(), wet: ctx.createGain(), l: lfo(ctx, 'triangle') };
    f.delay.delayTime.value = 0.004; f.l.amt.gain.value = 0.0025;
    f.l.amt.connect(f.delay.delayTime);
    f.in.connect(f.delay); f.delay.connect(f.fb); f.fb.connect(f.delay); f.delay.connect(f.wet);

    var fl = b.FILTER = { in: ctx.createGain(), bq: ctx.createBiquadFilter(), wet: ctx.createGain(), l: lfo(ctx, 'triangle') };
    fl.bq.type = 'lowpass'; fl.bq.frequency.value = 2600; fl.bq.Q.value = 8;
    fl.l.amt.connect(fl.bq.frequency);
    fl.in.connect(fl.bq); fl.bq.connect(fl.wet);

    // TRANS: el oscilador cuadrado de Web Audio tiene rizado (no corta del todo); se usa un seno muy amplificado
    // y recortado, que da una onda cuadrada limpia con flancos de ~2 ms (sin chasquidos)
    var t = b.TRANS = { in: ctx.createGain(), gate: ctx.createGain(), wet: ctx.createGain(), l: lfo(ctx, 'sine'),
                        boost: ctx.createGain(), clip: ctx.createWaveShaper() };
    t.boost.gain.value = 40;
    t.clip.curve = new Float32Array([-1, 1]);
    t.l.osc.disconnect(); t.l.osc.connect(t.boost); t.boost.connect(t.clip); t.clip.connect(t.l.amt);
    t.l.amt.connect(t.gate.gain);
    t.in.connect(t.gate); t.gate.connect(t.wet);

    this.cur = null;
    this._route();
    this._update();
  }

  BeatFx.TYPES = TYPES;
  BeatFx.BEATS = BEATS;
  BeatFx.beatLabel = beatLabel;
  BeatFx.impulse = impulse;

  // Coloca la unidad entre `from` (fader de canal) y `to` (crossfader).
  BeatFx.prototype.connect = function (from, to) {
    from.connect(this.dry); this.dry.connect(to);
    from.connect(this.input); this.output.connect(to);
  };

  BeatFx.prototype._route = function () {
    if (this.cur === this.s.type) return;
    try { this.input.disconnect(); } catch (x) { /* nada */ }
    this.input.connect(this.b[this.s.type].in);  // el efecto anterior deja sonar su cola
    this.cur = this.s.type;
  };

  // Un efecto apagado no debe gastar: se enchufa al encenderlo y se desenchufa cuando su cola ya no se oye.
  BeatFx.prototype._power = function () {
    var self = this, s = this.s;
    TYPES.forEach(function (t) {
      var on = s.on && s.type === t;
      if (on) {
        clearTimeout(self.idle[t]); self.idle[t] = 0;
        if (!self.live[t]) { self.b[t].wet.connect(self.output); self.live[t] = true; }
      } else if (self.live[t] && !self.idle[t]) {
        self.idle[t] = setTimeout(function () {
          self.idle[t] = 0; self.live[t] = false;
          try { self.b[t].wet.disconnect(self.output); } catch (x) { /* nada */ }
        }, t === 'ECHO' ? Math.min(30000, 4000 + self.time() * 12000) : t === 'REVERB' ? 5000 : 1000);
      }
    });
  };

  BeatFx.prototype._p = function (p, v) { p.setTargetAtTime(v, this.ctx.currentTime, 0.015); };

  // o: { type, beats, bpm, depth, on } (solo lo que cambie)
  BeatFx.prototype.set = function (o) {
    var s = this.s, changed = false;
    for (var k in o) if (o[k] !== undefined && s[k] !== o[k]) { s[k] = o[k]; changed = true; }
    if (!changed) return;
    this._route();
    this._update();
  };

  BeatFx.prototype.time = function () {
    var bpm = this.s.bpm > 0 ? this.s.bpm : 120;
    return Math.min(8, this.s.beats * 60 / bpm);
  };

  BeatFx.prototype._update = function () {
    var s = this.s, b = this.b, d = s.depth, time = this.time(), ins = !!INSERT[s.type], self = this;
    function P(p, v) { self._p(p, v); }
    this._power();
    P(this.input.gain, s.on ? 1 : 0);
    P(this.dry.gain, s.on && ins ? 0 : 1);
    P(b.ECHO.delay.delayTime, time); P(b.ECHO.fb.gain, 0.2 + 0.55 * d); P(b.ECHO.wet.gain, d);
    P(b.REVERB.wet.gain, 1.4 * d);
    b.FLANGER.l.osc.frequency.value = 1 / Math.max(0.05, time);
    P(b.FLANGER.fb.gain, 0.3 + 0.5 * d); P(b.FLANGER.wet.gain, 0.4 + 0.6 * d);
    b.FILTER.l.osc.frequency.value = 1 / Math.max(0.05, time);
    P(b.FILTER.l.amt.gain, 300 + 2100 * d); P(b.FILTER.wet.gain, 1);
    b.TRANS.l.osc.frequency.value = 1 / Math.max(0.02, time);  // un corte por cada `beats` pulsos
    P(b.TRANS.gate.gain, 1 - 0.5 * d); P(b.TRANS.l.amt.gain, 0.5 * d); P(b.TRANS.wet.gain, 1);
  };

  // RELEASE FX: apaga el efecto y corta también la cola.
  BeatFx.prototype.release = function () {
    this.s.on = false;
    this._update();
    var c = this.ctx.currentTime, o = this.output.gain, fb = this.b.ECHO.fb.gain;
    o.cancelScheduledValues(c); o.setTargetAtTime(0, c, 0.02); o.setTargetAtTime(1, c + 1, 0.02);
    fb.setValueAtTime(0, c + 0.001); fb.setTargetAtTime(0.2 + 0.55 * this.s.depth, c + 1, 0.02);
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = BeatFx;
  else root.BeatFx = BeatFx;
})(typeof window !== 'undefined' ? window : globalThis);
