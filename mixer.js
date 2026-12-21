/* Mezclador: trim → fader de canal → crossfader → master → limitador → salida.
 * Las curvas son funciones puras (se prueban en Node); la clase Mixer solo conecta nodos de Web Audio.
 * Dentro de cada canal: trim → EQ de 3 bandas → CFX (filtro) → fader de canal.
 */
(function (root) {
  'use strict';

  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

  // Trim: la posición central es 0 dB; hacia la izquierda baja hasta –∞ y hacia la derecha sube hasta +9 dB.
  function trimGain(v) {
    v = clamp(v, 0, 1);
    if (v < 0.01) return 0;
    var db = v >= 0.5 ? (v - 0.5) * 2 * 9 : (v - 0.5) * 2 * 40;
    return Math.pow(10, db / 20);
  }

  // Fader de canal: arriba = 1 (0 dB). Curva cuadrática: la mitad del recorrido son unos –12 dB.
  function channelGain(v) {
    v = clamp(v, 0, 1);
    return v * v;
  }

  // EQ (HI / MID / LOW): el centro es 0 dB; a la izquierda baja hasta –26 dB y a la derecha sube hasta +6 dB,
  // igual que los rótulos del panel.
  function eqDb(v) {
    v = clamp(v, 0, 1);
    return v >= 0.5 ? (v - 0.5) * 2 * 6 : (v - 0.5) * 2 * 26;
  }

  // CFX (x de –1 a +1): a la izquierda, un filtro paso-bajo que se cierra (20 kHz → 200 Hz);
  // a la derecha, un paso-alto que se cierra (20 Hz → 8 kHz); en el centro no filtra nada.
  function cfxFreqs(x) {
    x = clamp(x, -1, 1);
    return {
      lp: x < 0 ? 20000 * Math.pow(0.01, -x) : 20000,
      hp: x > 0 ? 20 * Math.pow(400, x) : 10
    };
  }

  // Crossfader (x de –1 = deck 1 a +1 = deck 2): el centro deja pasar los dos decks al máximo.
  function crossfaderGains(x) {
    x = clamp(x, -1, 1);
    var g1 = x <= 0 ? 1 : (x > 0.999 ? 0 : Math.cos(x * Math.PI / 2));
    var g2 = x >= 0 ? 1 : (x < -0.999 ? 0 : Math.cos(-x * Math.PI / 2));
    return [g1, g2];
  }

  // Master: con el knob en 0.8 (valor por defecto) la ganancia es 0.9, como antes.
  function masterGain(v) {
    v = clamp(v, 0, 1);
    return 0.9 * Math.pow(v / 0.8, 2);
  }

  // Auriculares. MIX (0 = solo CUE, 1 = solo MASTER, centro = los dos al máximo). LEVEL: volumen de salida.
  function hpMix(m) {
    m = clamp(m, 0, 1);
    return { cue: Math.min(1, 2 * (1 - m)), mst: Math.min(1, 2 * m) };
  }
  function hpLevel(v) {
    v = clamp(v, 0, 1);
    return 2.5 * v * v; // con LEVEL en el centro, unos –4 dB; al máximo, +8 dB (el limitador final protege)
  }

  /* Ganancias del enrutado de salida según el modo:
   *  0 MASTER: se oye solo el master (como antes; CUE y MIX no se oyen)
   *  1 AURIC.: lo que sonaría en los auriculares de la mesa: mezcla CUE ↔ MASTER (MIX) × LEVEL
   *  2 SPLIT : cable divisor: oreja izquierda = CUE, oreja derecha = MASTER (ambos en mono) × LEVEL
   * masterCue: el botón CUE del master fuerza que el master suene al máximo en los auriculares. */
  function outGains(mode, mix, level, masterCue) {
    var lv = hpLevel(level), mx = hpMix(mix);
    if (mode === 1) return { mst: lv * (masterCue ? 1 : mx.mst), cue: lv * mx.cue, splitCue: 0, splitMst: 0 };
    if (mode === 2) return { mst: 0, cue: 0, splitCue: lv, splitMst: lv };
    return { mst: 1, cue: 0, splitCue: 0, splitMst: 0 };
  }

  // Pico (0..1) → número de LEDs encendidos (0..6) del vúmetro.
  var LED_DB = [-42, -30, -20, -12, -6, -1.5];
  function ledCount(peak) {
    if (!(peak > 0)) return 0;
    var db = 20 * Math.log(peak) / Math.LN10, n = 0;
    for (var i = 0; i < LED_DB.length; i++) if (db >= LED_DB[i]) n = i + 1;
    return n;
  }

  function Mixer(ctx) {
    var self = this;
    this.ctx = ctx;
    this.master = ctx.createGain();
    // limitador: evita que la suma de dos decks distorsione de golpe (y protege los oídos)
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -6;   // con -2 dB y dos temas masterizados fuertes se colaban picos y la salida recortaba
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.001;
    this.limiter.release.value = 0.08;
    // salida: master y bus de CUE llegan a outSum por distintos caminos según el modo (ver outGains) → limitador → altavoz
    this.outSum = ctx.createGain();
    this.mstOut = ctx.createGain();
    this.cueBus = ctx.createGain();
    this.cueOut = ctx.createGain(); this.cueOut.gain.value = 0;
    this.splitCue = ctx.createGain(); this.splitCue.gain.value = 0;
    this.splitMst = ctx.createGain(); this.splitMst.gain.value = 0;
    this.merger = ctx.createChannelMerger(2);
    this.master.connect(this.mstOut); this.mstOut.connect(this.outSum);
    this.cueBus.connect(this.cueOut); this.cueOut.connect(this.outSum);
    this.cueBus.connect(this.splitCue); this.splitCue.connect(this.merger, 0, 0);   // izquierda = CUE
    this.master.connect(this.splitMst); this.splitMst.connect(this.merger, 0, 1);   // derecha = MASTER
    this.merger.connect(this.outSum);
    // red de seguridad tras el limitador: recorte suave (tanh), así nunca llega al altavoz una distorsión dura
    this.softClip = ctx.createWaveShaper();
    var curve = new Float32Array(2049);   // lineal hasta 0,8; por encima se curva suavemente hacia 1
    for (var ci = 0; ci < curve.length; ci++) {
      var u = ci / 1024 - 1, a = Math.abs(u);
      curve[ci] = a <= 0.8 ? u : (u < 0 ? -1 : 1) * (0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2));
    }
    this.softClip.curve = curve;
    this.softClip.oversample = 'none';   // solo actúa en picos sueltos: el sobremuestreo gastaba una cuarta parte del audio para nada
    this.outSum.connect(this.limiter);
    this.limiter.connect(this.softClip);
    this.softClip.connect(ctx.destination);
    this.hp = { mode: 0, mix: 0.5, level: 0.5, masterCue: false, cue: [false, false] };
    this.eqv = [{ low: 0.5, mid: 0.5, hi: 0.5 }, { low: 0.5, mid: 0.5, hi: 0.5 }];
    this.smartLow = [0, 0];      // recorte extra de graves del SMART FADER (dB)
    this.smartCfx = 0;           // 0 = CFX normal (solo filtro); 1 SPACE, 2 DUB ECHO, 3 NOISE
    this.cfxv = [0, 0];
    this._noise = null;

    this.ch = [0, 1].map(function () {
      var c = {
        trim: ctx.createGain(), fader: ctx.createGain(), xf: ctx.createGain(), cueSend: ctx.createGain(),
        meter: ctx.createAnalyser(),
        low: ctx.createBiquadFilter(), mid: ctx.createBiquadFilter(), hi: ctx.createBiquadFilter(),
        lp: ctx.createBiquadFilter(), hp: ctx.createBiquadFilter()
      };
      c.meter.fftSize = 1024;
      c.buf = new Float32Array(c.meter.fftSize);
      c.low.type = 'lowshelf';  c.low.frequency.value = 250;
      c.mid.type = 'peaking';   c.mid.frequency.value = 900; c.mid.Q.value = 0.5;
      c.hi.type = 'highshelf';  c.hi.frequency.value = 2500;
      c.lp.type = 'lowpass';    c.lp.frequency.value = 20000; c.lp.Q.value = 3;  // Q en dB: algo de resonancia, como un filtro de DJ
      c.hp.type = 'highpass';   c.hp.frequency.value = 10;    c.hp.Q.value = 3;
      // trim → EQ (graves, medios, agudos) → CFX (paso-bajo, paso-alto) → fader de canal
      c.trim.connect(c.low); c.low.connect(c.mid); c.mid.connect(c.hi);
      c.hi.connect(c.lp); c.lp.connect(c.hp); c.hp.connect(c.fader);
      // SMART CFX: envío desde el filtro a un efecto que vuelve antes del fader
      c.sSpace = ctx.createGain(); c.sSpace.gain.value = 0;
      c.sEcho = ctx.createGain(); c.sEcho.gain.value = 0;
      c.sNoise = ctx.createGain(); c.sNoise.gain.value = 0;
      c.conv = ctx.createConvolver();
      if (root.BeatFx) c.conv.buffer = root.BeatFx.impulse(ctx, 2.2);
      c.sSpace.connect(c.conv);
      c.dly = ctx.createDelay(2); c.dly.delayTime.value = 0.33;
      c.dfb = ctx.createGain(); c.dfb.gain.value = 0.55;
      c.dlp = ctx.createBiquadFilter(); c.dlp.type = 'lowpass'; c.dlp.frequency.value = 1800;
      c.sEcho.connect(c.dly); c.dly.connect(c.dlp); c.dlp.connect(c.dfb); c.dfb.connect(c.dly);
      c.nbp = ctx.createBiquadFilter(); c.nbp.type = 'bandpass'; c.nbp.Q.value = 1.2;
      c.sNoise.connect(c.nbp); c.nbp.connect(c.fader);
      // Beat FX: después del fader de canal y antes del crossfader
      if (root.BeatFx) { c.fx = new root.BeatFx(ctx); c.fx.connect(c.fader, c.xf); }
      else c.fader.connect(c.xf);
      c.cueSend.gain.value = 0;
      c.hp.connect(c.cueSend);        // CUE del canal: después de EQ y CFX, antes del fader (como en la mesa)
      c.cueSend.connect(self.cueBus);
      c.fader.connect(c.meter);       // el vúmetro mide después del trim y del fader, antes del crossfader
      c.xf.connect(self.master);
      return c;
    });
  }

  // Suaviza los cambios para que no haya chasquidos al mover un control.
  Mixer.prototype._set = function (param, v) {
    param.setTargetAtTime(v, this.ctx.currentTime, 0.01);
  };
  Mixer.prototype.input = function (i) { return this.ch[i].trim; };
  Mixer.prototype.setTrim = function (i, v) { this._set(this.ch[i].trim.gain, trimGain(v)); };
  Mixer.prototype.setChannel = function (i, v) { this._set(this.ch[i].fader.gain, channelGain(v)); };
  Mixer.prototype.setEq = function (i, band, v) { // band: 'low' | 'mid' | 'hi'
    this.eqv[i][band] = v;
    this._set(this.ch[i][band].gain, eqDb(v) + (band === 'low' ? this.smartLow[i] : 0));
  };
  Mixer.prototype.setSmartLow = function (i, db) {
    if (Math.abs(db - this.smartLow[i]) < 0.05) return;
    this.smartLow[i] = db;
    this.setEq(i, 'low', this.eqv[i].low);
  };

  // Ruido blanco en bucle (fuente compartida) para SMART CFX NOISE; solo se crea cuando hace falta.
  Mixer.prototype._noiseSrc = function () {
    if (this._noise) return;
    var ctx = this.ctx, n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    var s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.start();
    this.ch.forEach(function (c) { s.connect(c.sNoise); });
    this._noise = s;
  };
  Mixer.prototype._smart = function (i) {
    var c = this.ch[i], x = this.cfxv[i], a = Math.abs(x), m = this.smartCfx;
    this._set(c.sSpace.gain, m === 1 ? 1.3 * a : 0);
    this._set(c.sEcho.gain, m === 2 ? 0.9 * a : 0);
    this._set(c.sNoise.gain, m === 3 ? 0.22 * a : 0);
    if (m === 3) { this._noiseSrc(); this._set(c.nbp.frequency, x < 0 ? 1200 * Math.pow(0.15, a) : 1500 * Math.pow(8, a)); }
  };
  // Los efectos de SMART CFX solo están enchufados mientras se usan (y un rato más, para que acabe su cola).
  Mixer.prototype._smartWire = function (mode) {
    var self = this, W = this._sw || (this._sw = { 1: { t: 0 }, 2: { t: 0 } });
    [1, 2].forEach(function (k) {
      var w = W[k];
      function each(fn) { self.ch.forEach(function (c) { var send = k === 1 ? c.sSpace : c.sEcho, ret = k === 1 ? c.conv : c.dlp; fn(c, send, ret); }); }
      if (mode === k) {
        clearTimeout(w.t); w.t = 0;
        if (!w.on) { w.on = true; each(function (c, send, ret) { c.hp.connect(send); ret.connect(c.fader); }); }
      } else if (w.on && !w.t) {
        w.t = setTimeout(function () { w.t = 0; w.on = false; each(function (c, send, ret) { try { c.hp.disconnect(send); ret.disconnect(c.fader); } catch (e) { /* nada */ } }); }, 6000);
      }
    });
  };
  Mixer.prototype.setSmartCfx = function (mode) { this.smartCfx = mode; this._smartWire(mode); this._smart(0); this._smart(1); };
  Mixer.prototype.setCfx = function (i, x) {
    var f = cfxFreqs(x), c = this.ch[i];
    this.cfxv[i] = x;
    if (this.smartCfx) this._smart(i);
    this._set(c.lp.frequency, f.lp);
    this._set(c.hp.frequency, f.hp);
  };
  Mixer.prototype.setCrossfader = function (x) {
    var g = crossfaderGains(x);
    this._set(this.ch[0].xf.gain, g[0]);
    this._set(this.ch[1].xf.gain, g[1]);
  };
  Mixer.prototype.setMaster = function (v) { this._set(this.master.gain, masterGain(v)); };

  // Entrada del sampler: va al master, sin pasar por canales ni crossfader.
  Mixer.prototype.fxUnit = function (i) { return this.ch[i].fx; };
  Mixer.prototype.samplerInput = function () { return this.master; };

  Mixer.prototype._updateOut = function () {
    var h = this.hp, g = outGains(h.mode, h.mix, h.level, h.masterCue);
    this._set(this.mstOut.gain, g.mst); this._set(this.cueOut.gain, g.cue);
    this._set(this.splitCue.gain, g.splitCue); this._set(this.splitMst.gain, g.splitMst);
  };
  Mixer.prototype.setCue = function (i, on) { this.hp.cue[i] = !!on; this._set(this.ch[i].cueSend.gain, on ? 1 : 0); };
  Mixer.prototype.setMasterCue = function (on) { this.hp.masterCue = !!on; this._updateOut(); };
  Mixer.prototype.setHpMix = function (v) { this.hp.mix = v; this._updateOut(); };
  Mixer.prototype.setHpLevel = function (v) { this.hp.level = v; this._updateOut(); };
  Mixer.prototype.setOutMode = function (m) { this.hp.mode = m; this._updateOut(); };
  // SPLIT invertido: preescucha a la derecha y sala a la izquierda
  Mixer.prototype.setSplitSwap = function (on) {
    this.hp.swap = !!on;
    try { this.splitCue.disconnect(); this.splitMst.disconnect(); } catch (e) { /* nada */ }
    this.splitCue.connect(this.merger, 0, on ? 1 : 0);
    this.splitMst.connect(this.merger, 0, on ? 0 : 1);
  };

  // state: { trim: [v, v], chan: [v, v], eq: [{low, mid, hi}, {…}], cfx: [x, x], xf: x, master: v }
  Mixer.prototype.apply = function (s) {
    for (var i = 0; i < 2; i++) {
      this.setTrim(i, s.trim[i]); this.setChannel(i, s.chan[i]);
      this.setEq(i, 'low', s.eq[i].low); this.setEq(i, 'mid', s.eq[i].mid); this.setEq(i, 'hi', s.eq[i].hi);
      this.setCfx(i, s.cfx[i]);
    }
    this.setCrossfader(s.xf);
    this.setMaster(s.master);
    if (s.hp) {
      this.setCue(0, s.hp.cue[0]); this.setCue(1, s.hp.cue[1]);
      this.hp.mode = s.hp.mode; this.hp.mix = s.hp.mix; this.hp.level = s.hp.level; this.hp.masterCue = s.hp.masterCue;
      this._updateOut();
    }
  };

  // Pico reciente (0..1) del canal i.
  Mixer.prototype.peak = function (i) {
    var c = this.ch[i], b = c.buf, m = 0;
    c.meter.getFloatTimeDomainData(b);
    for (var k = 0; k < b.length; k++) { var a = b[k] < 0 ? -b[k] : b[k]; if (a > m) m = a; }
    return m;
  };

  Mixer.curves = { eqDb: eqDb, cfxFreqs: cfxFreqs, trimGain: trimGain, channelGain: channelGain, crossfaderGains: crossfaderGains, masterGain: masterGain, ledCount: ledCount, hpMix: hpMix, hpLevel: hpLevel, outGains: outGains };
  if (typeof module !== 'undefined' && module.exports) module.exports = Mixer;
  else root.Mixer = Mixer;
})(typeof window !== 'undefined' ? window : globalThis);
