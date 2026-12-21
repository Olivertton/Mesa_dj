/* Motor de audio de un deck: reproducción, pausa, cue, tempo y búsqueda.
 * Sin dependencias del DOM. Funciona en el navegador (window.Deck) y en Node (pruebas con un ctx falso).
 */
(function (root) {
  'use strict';

  var TEMPO_RANGE = 0.10; // el fader de tempo llega a ±10 % (como en Pioneer)

  function Deck(id) {
    this.id = id;
    this.ctx = null;
    this.input = null;        // salida del deck; en etapas siguientes irá a canal/EQ/crossfader
    this.buffer = null;
    this.src = null;
    this.playing = false;
    this.pos = 0;             // posición (s) cuando está en pausa
    this.anchorT = 0;         // ctx.currentTime en el último ancla
    this.anchorPos = 0;       // posición (s) en ese instante
    this.tempo = 0;           // fracción: 0.03 = +3 %
    this.cuePoint = 0;
    this.cuePreview = false;  // CUE mantenido: suena mientras se pulsa
    this.name = '';
    this.bpm = 0;             // BPM de la pista a velocidad 1.0 (0 = desconocido)
    this.firstBeat = 0;
    this.peaks = null;
    this.peaksPerSec = 0;
    this.bend = 0;            // empujón temporal del jog (fracción: 0.05 = +5 %)
    this.tempoRange = TEMPO_RANGE; // el fader de tempo llega a ±este valor (SHIFT + SYNC lo cambia)
    this.syncTo = null;       // deck maestro al que sigue este deck (SYNC activado)
    this.loopStart = null;    // bucle: entrada y salida (s de pista)
    this.loopEnd = null;
    this.loopActive = false;
    this._grainT = -1;
    this.hotcues = [null, null, null, null, null, null, null, null]; // 8 hot cues (s de pista)
    this.memories = [];       // puntos de memoria: { s, e } (e = fin de bucle, o null si es un cue)
    this.downbeat = null;     // el "1" de la frase (s de pista), marcado por el usuario
    this.libId = null;        // id en la biblioteca (null = cargada desde un archivo suelto)
    this.bands = null;        // onda por bandas (graves, medios, agudos)
    this._roll = null;        // roll activo (PAD FX): posición y momento en que empezó
    this._returnPos = 0;      // adónde vuelve la pista al soltar CUE o un hot cue en vista previa
  }

  Deck.TEMPO_RANGE = TEMPO_RANGE;
  Deck.RANGES = [0.06, 0.10, 0.16]; // como la FLX4 con rekordbox (sin WIDE) // rangos del fader de tempo
  Deck.HOT_COLORS = ['#ff4b4b', '#ff9a1f', '#ffd23d', '#35d07f', '#2fd0d0', '#3da9ff', '#a06bff', '#ff4fa3'];

  Deck.prototype.init = function (ctx, destination) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.input.connect(destination);
  };

  Object.defineProperty(Deck.prototype, 'rate', {
    get: function () { return (1 + this.tempo) * (1 + this.bend); }
  });

  Object.defineProperty(Deck.prototype, 'duration', {
    get: function () { return this.buffer ? this.buffer.duration : 0; }
  });

  Deck.prototype.position = function () {
    if (!this.buffer) return 0;
    if (this.scr) {
      var sp = this.scr.pos + this.scr.rate * (this.ctx.currentTime - this.scr.t);
      return Math.max(0, Math.min(this.buffer.duration, sp));
    }
    if (!this.playing) return this.pos;
    if (this.ctx.currentTime < this.anchorT) return this.anchorPos;   // arranque retrasado (SYNC al inicio de la pista)
    var p = this.anchorPos + (this.ctx.currentTime - this.anchorT) * this.rate;
    // con un bucle activo la reproducción da vueltas entre la entrada y la salida
    if (this.loopActive && p >= this.loopEnd) p = this.loopStart + (p - this.loopStart) % (this.loopEnd - this.loopStart);
    return Math.min(p, this.buffer.duration);
  };

  // Posición para DIBUJAR. El reloj del audio avanza a saltos (de 10 a 40 ms según el aparato) y va por delante de lo
  // que oyes; Deck.visualT (hora del audio que se está oyendo; la calcula main.js en cada fotograma) corrige las dos cosas.
  Deck.visualT = null;
  Deck.prototype.viewPosition = function () {
    var p = this.position();
    if (!this.playing || this.scr || Deck.visualT === null) return p;
    var v = p + (Deck.visualT - this.ctx.currentTime) * this.rate;
    if (this.loopActive && this.loopEnd) {
      var len = this.loopEnd - this.loopStart;
      if (p >= this.loopStart && v < this.loopStart && this.ctx.currentTime - this.anchorT > len) v += len;
      if (v >= this.loopEnd) v -= len;
    } else if (v < this.anchorPos && this.ctx.currentTime - this.anchorT < 0.4) v = Math.min(p, this.anchorPos);   // recién arrancada: espera quieta a que se oiga
    return Math.max(0, Math.min(this.buffer.duration, v));
  };

  // Referencia del contador de compases: el "1" marcado o, si no hay, el primer pulso de la rejilla (como djay).
  Deck.prototype.barRef = function () { return this.downbeat != null ? this.downbeat : this.firstBeat; };

  Deck.prototype.currentBpm = function () {
    return this.bpm ? this.bpm * (1 + this.tempo) : 0; // el empujón del jog no cuenta: es temporal
  };

  Deck.prototype._stopSource = function () {
    var s = this.src;
    if (!s) return;
    this.src = null;
    s.onended = null;
    try { s.stop(); } catch (e) { /* ya parado */ }
    try { s.disconnect(); } catch (e) { /* ya desconectado */ }
  };

  Deck.prototype._startSource = function (pos, delay) {
    var self = this;
    this._stopSource();
    if (!this.buffer || pos >= this.buffer.duration) {
      this.playing = false;
      this.pos = this.buffer ? this.buffer.duration : 0;
      return;
    }
    // con bucle activo, un arranque pasado de la salida se coloca dentro del bucle
    if (this.loopActive && pos >= this.loopEnd) pos = this.loopStart + (pos - this.loopStart) % (this.loopEnd - this.loopStart);
    var s = this.ctx.createBufferSource();
    s.buffer = this.buffer;
    s.playbackRate.value = this.rate;
    if (this.loopActive) { s.loop = true; s.loopStart = this.loopStart; s.loopEnd = this.loopEnd; }
    s.connect(this.input);
    s.onended = function () {
      if (self.src !== s) return; // fue parada a mano
      self.src = null;
      self.playing = false;
      self.cuePreview = false;
      self.pos = self.buffer.duration;
    };
    delay = delay > 0 ? delay : 0;
    s.start(this.ctx.currentTime + delay, pos);
    this.src = s;
    this.anchorT = this.ctx.currentTime + delay;
    this.anchorPos = pos;
    this.playing = true;
  };

  Deck.prototype.setTrack = function (name, buffer, peaks, peaksPerSec, analysis) {
    if (this.scr) { this._scrStop(); this.scr = null; }
    this._stopSource();
    this.playing = false;
    this.cuePreview = false;
    this.name = name;
    this.buffer = buffer;
    this.peaks = peaks;
    this.peaksPerSec = peaksPerSec;
    this.bpm = analysis ? analysis.bpm : 0;
    this.firstBeat = analysis ? analysis.firstBeat : 0;
    this.cuePoint = this.firstBeat;
    this.pos = this.firstBeat;
    this.bend = 0;
    this.syncTo = null;
    this.loopStart = this.loopEnd = null;
    this.loopActive = false;
    this.hotcues = [null, null, null, null, null, null, null, null];
    this._roll = null;
    this.memories = [];
    this.downbeat = null;
    this.libId = null;
    this.bands = null;
  };

  Deck.prototype.play = function () {
    if (!this.buffer || this.playing) return;
    var p = this.pos >= this.buffer.duration - 0.05 ? 0 : this.pos, dl = this._delay || 0;
    this._delay = 0;
    this._startSource(p, dl);
  };

  Deck.prototype.pause = function () {
    if (!this.buffer || !this.playing) return;
    var p = this.position();
    this._stopSource();
    this.playing = false;
    this.pos = p;
  };

  // Botón PLAY/PAUSE. Si se pulsa con CUE mantenido, la reproducción continúa al soltar CUE.
  Deck.prototype.playButton = function () {
    if (!this.buffer) return;
    if (this.scr) { this.scr.was = !this.scr.was; return; }  // durante el scratch, PLAY decide si sigue sonando al soltar
    if (this.cuePreview) { this.cuePreview = false; return; }
    if (this.playing) this.pause(); else this.play();
  };

  Deck.prototype.seek = function (sec) {
    if (!this.buffer || this.scr) return;
    sec = Math.max(0, Math.min(this.buffer.duration, sec));
    // saltar fuera del bucle lo cancela (como en un CDJ)
    if (this.loopActive && (sec < this.loopStart || sec >= this.loopEnd)) this.loopActive = false;
    if (this.playing) this._startSource(sec);
    else this.pos = sec;
  };

  Deck.prototype.setTempo = function (t) {
    t = Math.max(-this.tempoRange, Math.min(this.tempoRange, t));
    if (this.playing && this.ctx.currentTime >= this.anchorT) {   // durante un arranque retrasado no hay que re-anclar
      this.anchorPos = this.position();
      this.anchorT = this.ctx.currentTime;
    }
    this.tempo = t;
    if (this.src) this.src.playbackRate.value = this.rate;
  };

  // Cambia la interpretación del BPM (½ o ×2) sin tocar el audio.
  Deck.prototype.scaleBpm = function (factor) {
    if (this.bpm) this.bpm *= factor;
  };

  /* Comportamiento CUE (estilo Pioneer):
   *  - sonando: vuelve al punto cue y se pausa.
   *  - en pausa y fuera del cue: fija el punto cue aquí.
   *  - en pausa sobre el cue: suena mientras se mantiene pulsado; al soltar vuelve al cue. */
  Deck.prototype.cueDown = function () {
    if (!this.buffer) return;
    if (this.playing) {
      this._stopSource();
      this.playing = false;
      this.pos = this.cuePoint;
    } else if (Math.abs(this.pos - this.cuePoint) < 0.02) {
      this.cuePreview = true;
      this._returnPos = this.cuePoint;
      this._startSource(this.cuePoint);
    } else {
      this.cuePoint = this.pos;
    }
  };

  Deck.prototype.cueUp = function () {
    if (!this.cuePreview) return;
    this.cuePreview = false;
    this._stopSource();
    this.playing = false;
    this.pos = this._returnPos;
  };

  /* ---------- etapa 4: jog, SYNC y bucles ---------- */

  // Rango del fader de tempo (±6, ±10, ±16 %).
  Deck.prototype.setRange = function (r) {
    this.tempoRange = r;
    this.setTempo(this.tempo); // recorta el tempo si ya no cabe
  };

  // Empujón temporal del jog: acelera o frena un poco mientras se mueve.
  Deck.prototype.setBend = function (b) {
    b = Math.max(-0.25, Math.min(0.25, b));
    if (b === this.bend) return;
    if (this.playing && this.ctx.currentTime >= this.anchorT) { this.anchorPos = this.position(); this.anchorT = this.ctx.currentTime; }
    this.bend = b;
    if (this.src) this.src.playbackRate.value = this.rate;
  };

  // Con el deck en pausa, mover el jog desplaza la posición y deja oír un fragmento corto.
  Deck.prototype.scrub = function (dsec) {
    if (!this.buffer || this.playing) return;
    this.pos = Math.max(0, Math.min(this.buffer.duration, this.pos + dsec));
    var now = this.ctx.currentTime;
    if (now - this._grainT >= 0.06) { this._grainT = now; this._grain(this.pos, 0.09); }
  };

  Deck.prototype._grain = function (pos, len) {
    if (pos >= this.buffer.duration - len) return;
    var ctx = this.ctx, t = ctx.currentTime, s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = this.buffer;
    s.connect(g); g.connect(this.input);
    g.gain.setValueAtTime(0, t);                       // entrada y salida suaves: sin chasquidos
    g.gain.linearRampToValueAtTime(1, t + 0.004);
    g.gain.setValueAtTime(1, t + len - 0.008);
    g.gain.linearRampToValueAtTime(0, t + len);
    s.onended = function () { try { s.disconnect(); g.disconnect(); } catch (e) { /* nada */ } };
    s.start(t, pos, len);
  };

  // Pulso de la rejilla más cercano a t (si no hay BPM, devuelve t).
  Deck.prototype.beatSnap = function (t) {
    if (!this.bpm) return t;
    var p = 60 / this.bpm;
    return Math.max(0, this.firstBeat + Math.round((t - this.firstBeat) / p) * p);
  };

  // Posición dentro del pulso (0 a 1), o null si no hay BPM.
  Deck.prototype.beatPhase = function () {
    if (!this.buffer || !this.bpm) return null;
    var x = (this.position() - this.firstBeat) / (60 / this.bpm);
    return x - Math.floor(x);
  };

  // Tempo (fracción) que iguala el BPM de este deck al de `master`, eligiendo la octava más cercana (62 ↔ 124).
  Deck.prototype.syncTempoFor = function (master) {
    var target = master.currentBpm();
    if (!this.bpm || !target) return null;
    var me = this.bpm, best = target;
    [target / 2, target * 2].forEach(function (c) {
      if (Math.abs(Math.log(c / me)) < Math.abs(Math.log(best / me))) best = c;
    });
    return best / me - 1;
  };

  // Desplaza este deck (hasta medio pulso) para que sus pulsos coincidan con los de `master`.
  Deck.prototype.alignTo = function (master) {
    var a = this.beatPhase(), b = master.beatPhase();
    if (a === null || b === null) return false;
    var d = b - a;
    d -= Math.round(d);                    // el camino más corto, entre –½ y +½ pulso
    var target = this.position() + d * (60 / this.bpm);
    // en pausa y sin sitio para retroceder (p. ej. en el 1 al principio de la pista): se arranca un poco más tarde
    if (target < 0 && !this.playing) { this._delay = -target / this.rate; target = 0; }
    this.seek(target);
    return true;
  };

  /* Bucles (como en un CDJ): IN fija la entrada, OUT fija la salida y arranca el bucle; con el bucle
   * activo OUT lo suelta (EXIT) y, ya suelto, OUT lo retoma (RELOOP). 4 BEAT crea un bucle de 4 pulsos.
   * Entrada y salida se ajustan al pulso más cercano de la rejilla. */
  Deck.prototype._applyLoop = function (p) {
    if (this.playing) this._startSource(p == null ? this.position() : p); // position() ya cae dentro del bucle
  };

  Deck.prototype.loopInPress = function () {
    if (!this.buffer) return;
    this.loopStart = this.beatSnap(this.position());
    if (!this.loopActive) this.loopEnd = null;   // bucle nuevo: se olvida la salida del anterior
    if (this.loopEnd !== null && this.loopEnd <= this.loopStart + 0.02) { this.loopEnd = null; this.exitLoop(); }
    else if (this.loopActive) this._applyLoop();
  };

  Deck.prototype.loopOutPress = function () {
    if (!this.buffer) return;
    if (this.loopActive) { this.exitLoop(); return; }
    if (this.loopStart === null) return;
    if (this.loopEnd === null) {
      var out = this.beatSnap(this.position());
      if (out <= this.loopStart + 0.05) return;        // la salida tiene que quedar después de la entrada
      this.loopEnd = out;
      this.loopActive = true;
      this._applyLoop();
    } else {                                           // RELOOP: vuelve al principio del bucle
      this.loopActive = true;
      if (this.playing) this._startSource(this.loopStart); else this.pos = this.loopStart;
    }
  };

  Deck.prototype.loop4Press = function () {
    if (!this.buffer) return;
    if (this.loopActive) { this.exitLoop(); return; }
    var start = this.beatSnap(this.position()), len = 4 * 60 / (this.bpm || 120);
    if (start + len > this.buffer.duration) return;
    this.loopStart = start; this.loopEnd = start + len;
    this.loopActive = true;
    this._applyLoop();
  };

  Deck.prototype.loopScale = function (f) {            // ½ o 2× del bucle activo
    if (!this.loopActive) return;
    var len = (this.loopEnd - this.loopStart) * f;
    if (len < 0.02 || this.loopStart + len > this.buffer.duration) return;
    var p = this.playing ? this.position() : null;     // la posición se mide antes de cambiar el bucle
    this.loopEnd = this.loopStart + len;
    this._applyLoop(p);
  };

  Deck.prototype.exitLoop = function () {
    if (!this.loopActive) return;
    var p = this.position();                           // todavía con el bucle activo: ya viene "envuelta"
    this.loopActive = false;
    if (this.playing) {
      this.anchorPos = p; this.anchorT = this.ctx.currentTime;
      if (this.src) this.src.loop = false;             // la fuente sigue sonando y sale del bucle
    }
  };

  Deck.prototype.loopBeats = function () {
    return this.loopEnd !== null && this.bpm ? (this.loopEnd - this.loopStart) / (60 / this.bpm) : 0;
  };

  /* ---------- etapa 5: hot cues, beat jump y beat loop ---------- */

  /* Hot cue i (0 a 7): si está vacío, lo fija en la posición actual (ajustado al pulso si suena y hay rejilla)
   * y devuelve 'set'. Si ya existe, salta a él y devuelve 'jump': sonando, la pista sigue desde ahí; en pausa,
   * suena mientras se mantiene pulsado y al soltar (hotCueUp) vuelve al hot cue, como un CDJ. */
  Deck.prototype.hotCuePress = function (i) {
    if (!this.buffer) return null;
    if (this.hotcues[i] === null) {
      var p = this.position();
      if (this.playing && this.bpm) p = Math.min(this.beatSnap(p), this.buffer.duration - 0.01);
      this.hotcues[i] = p;
      return 'set';
    }
    var t = this.hotcues[i];
    if (this.playing) { this.seek(t); }
    else {
      this.pos = t;
      this.cuePreview = true;
      this._returnPos = t;
      this._startSource(t);
    }
    return 'jump';
  };

  Deck.prototype.hotCueUp = function () { this.cueUp(); };

  Deck.prototype.hotCueDelete = function (i) { this.hotcues[i] = null; };

  /* Salta `beats` pulsos (negativo = atrás). Con un bucle activo, el bucle se desplaza con la pista. */
  Deck.prototype.beatJump = function (beats) {
    if (!this.buffer) return;
    var dist = beats * 60 / (this.bpm || 120), dur = this.buffer.duration;
    var from = this.position();
    var to = Math.max(0, Math.min(dur - 0.01, from + dist));
    if (this.loopActive) {
      var d = to - from;
      if (this.loopStart + d < 0 || this.loopEnd + d > dur) return;     // el bucle se saldría de la pista
      this.loopStart += d; this.loopEnd += d;
    }
    if (this.playing) this._startSource(to); else this.pos = to;
  };

  /* Bucle de `beats` pulsos (puede ser 1/4, 1/2…). Pulsar el mismo tamaño con el bucle activo lo suelta;
   * pulsar otro tamaño con el bucle activo lo cambia manteniendo la entrada. */
  Deck.prototype.beatLoop = function (beats) {
    if (!this.buffer) return;
    var len = beats * 60 / (this.bpm || 120), dur = this.buffer.duration;
    if (this.loopActive) {
      if (Math.abs((this.loopEnd - this.loopStart) - len) < 0.001) { this.exitLoop(); return; }
      if (this.loopStart + len > dur) return;
      var p = this.playing ? this.position() : null;
      this.loopEnd = this.loopStart + len;
      this._applyLoop(p);
      return;
    }
    var start = this.beatSnap(this.position());
    if (start + len > dur) return;
    this.loopStart = start; this.loopEnd = start + len;
    this.loopActive = true;
    this._applyLoop();
  };

  /* ---------- etapa 6: roll (PAD FX) ----------
   * Mientras se mantiene el pad, repite un trozo de `beats` pulsos ajustado a la rejilla; al soltar, la pista
   * continúa donde estaría si no hubiera habido roll (slip), así no se pierde el compás. */
  Deck.prototype.rollStart = function (beats) {
    if (!this.buffer || !this.playing || this._roll) return false;
    var p = this.position(), len = beats * 60 / (this.bpm || 120), fb = this.bpm ? this.firstBeat : 0;
    var start = Math.max(0, fb + Math.floor((p - fb) / len) * len);
    if (start + len > this.buffer.duration) return false;
    this._roll = { pos: p, t: this.ctx.currentTime, ls: this.loopStart, le: this.loopEnd, la: this.loopActive };
    this.loopStart = start; this.loopEnd = start + len; this.loopActive = true;
    this._startSource(p);
    return true;
  };

  Deck.prototype.rollEnd = function () {
    var r = this._roll;
    if (!r) return;
    this._roll = null;
    var slip = r.pos + (this.ctx.currentTime - r.t) * this.rate;
    this.loopStart = r.ls; this.loopEnd = r.le; this.loopActive = r.la;
    if (this.playing) this._startSource(Math.min(slip, this.buffer.duration));
    else this.pos = Math.min(slip, this.buffer.duration);
  };

  // Marca el "1" de la frase en el pulso más cercano a la posición actual.
  Deck.prototype.markDownbeat = function () {
    if (!this.buffer) return null;
    var p = this.position();
    this.downbeat = this.bpm ? this.beatSnap(p) : p;
    return this.downbeat;
  };

  /* ---------- etapa 8: scratch ----------
   * Al tocar el plato, la pista se para y sigue al dedo: la posición objetivo se mueve con el giro
   * (200° = 1 s, como un vinilo a 33⅓ rpm) y la velocidad de reproducción persigue ese objetivo, hacia
   * delante o hacia atrás. Hacia atrás se reproduce un trozo invertido de 4 s alrededor de la posición
   * (se rehace si hace falta): no hace falta duplicar la pista entera en memoria. */
  var SCR_LAG = 0.04, SCR_MAX = 6, SCR_CHUNK = 4;

  Deck.prototype.scratchStart = function () {
    if (!this.buffer || this.scr) return false;
    if (this._roll) this.rollEnd();
    var was = this.playing, p = this.position();
    this._stopSource();
    this.playing = false; this.cuePreview = false; this.pos = p;
    this.scr = { was: was, pos: p, target: p, rate: 0, t: this.ctx.currentTime, src: null, g: null, dir: 0, c0: 0 };
    return true;
  };

  Deck.prototype.scratchBy = function (dsec) {
    var s = this.scr;
    if (!s) return;
    s.target = Math.max(0, Math.min(this.buffer.duration, s.target + dsec));
    this.scratchTick();
  };

  Deck.prototype.scratchTick = function () {
    var s = this.scr;
    if (!s) return;
    var now = this.ctx.currentTime, dur = this.buffer.duration;
    s.pos = Math.max(0, Math.min(dur, s.pos + s.rate * (now - s.t)));
    s.t = now;
    var r = Math.max(-SCR_MAX, Math.min(SCR_MAX, (s.target - s.pos) / SCR_LAG));
    if (Math.abs(r) < 0.02 || (r < 0 && s.pos <= 0) || (r > 0 && s.pos >= dur)) r = 0;
    var dir = r > 0 ? 1 : (r < 0 ? -1 : 0);
    if (dir !== 0 && (dir !== s.dir || !s.src || (dir < 0 && s.pos <= s.c0 + 0.05 && s.c0 > 0))) this._scrSource(dir);
    s.rate = r;
    if (s.src) s.src.playbackRate.setTargetAtTime(Math.abs(r), now, 0.004);
    this.pos = s.pos;
  };

  Deck.prototype._scrSource = function (dir) {
    var s = this.scr, ctx = this.ctx, now = ctx.currentTime, off = s.pos, buf = this.buffer;
    this._scrStop();
    if (dir < 0) {                                     // trozo invertido que termina en la posición actual
      var sr = buf.sampleRate, c0 = Math.max(0, s.pos - SCR_CHUNK), a = Math.floor(c0 * sr), b = Math.floor(s.pos * sr);
      var n = Math.max(1, b - a), rev = ctx.createBuffer(buf.numberOfChannels, n, sr);
      for (var c = 0; c < buf.numberOfChannels; c++) {
        var src = buf.getChannelData(c), dst = rev.getChannelData(c);
        for (var i = 0; i < n; i++) dst[i] = src[b - 1 - i];
      }
      s.c0 = c0; buf = rev; off = 0;
    }
    var node = ctx.createBufferSource(), g = ctx.createGain();
    node.buffer = buf;
    node.playbackRate.value = 0;
    node.connect(g); g.connect(this.input);
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(1, now + 0.004);  // sin chasquidos al cambiar de sentido
    node.start(now, off);
    s.src = node; s.g = g; s.dir = dir;
  };

  Deck.prototype._scrStop = function () {
    var s = this.scr;
    if (!s || !s.src) return;
    var node = s.src, g = s.g, now = this.ctx.currentTime;
    s.src = null; s.g = null; s.dir = 0;
    g.gain.cancelScheduledValues(now); g.gain.setValueAtTime(g.gain.value, now); g.gain.linearRampToValueAtTime(0, now + 0.005);
    try { node.stop(now + 0.008); } catch (e) { /* nada */ }
    node.onended = function () { try { node.disconnect(); g.disconnect(); } catch (e) { /* nada */ } };
  };

  // Al soltar el plato: si la pista sonaba, sigue desde donde quedó; si no, se queda ahí en pausa.
  Deck.prototype.scratchEnd = function () {
    var s = this.scr;
    if (!s) return;
    this.scratchTick();
    this._scrStop();
    this.scr = null;
    this.pos = s.pos;
    if (s.was) this._startSource(s.pos);
  };

  /* ---------- etapa 10: puntos de memoria y ajuste del bucle ----------
   * MEMORY (SHIFT + ►) guarda el bucle activo o, si no hay, el punto cue (sonando: el pulso actual).
   * CUE/LOOP CALL ◄ ► salta a la memoria anterior o siguiente (pone ahí el cue y, si es un bucle, lo deja preparado).
   * DEL (SHIFT + ◄) borra la memoria en la que estás. */
  Deck.prototype.memorySave = function () {
    if (!this.buffer) return null;
    var m = this.loopActive && this.loopEnd !== null ? { s: this.loopStart, e: this.loopEnd }
      : { s: this.playing ? this.beatSnap(this.position()) : this.cuePoint, e: null };
    for (var i = 0; i < this.memories.length; i++) if (Math.abs(this.memories[i].s - m.s) < 0.02 && !this.memories[i].e === !m.e) return null;
    this.memories.push(m);
    this.memories.sort(function (a, b) { return a.s - b.s; });
    return m;
  };

  Deck.prototype.memoryCall = function (dir) {
    if (!this.buffer || !this.memories.length) return null;
    var p = this.playing ? this.position() : this.pos, m = null, ms = this.memories;
    if (dir > 0) { for (var i = 0; i < ms.length; i++) if (ms[i].s > p + 0.05) { m = ms[i]; break; } }
    else { for (var j = ms.length - 1; j >= 0; j--) if (ms[j].s < p - 0.05) { m = ms[j]; break; } }
    if (!m) return null;
    this.cuePoint = m.s;
    if (m.e) { this.loopActive = false; this.loopStart = m.s; this.loopEnd = m.e; }   // OUT (RELOOP) lo arranca
    if (this.playing) this.seek(m.s); else this.pos = m.s;
    return m;
  };

  Deck.prototype.memoryDelete = function () {
    var p = this.playing ? this.position() : this.pos, best = -1, bd = 0.15;
    for (var i = 0; i < this.memories.length; i++) {
      var d = Math.abs(this.memories[i].s - p);
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) return null;
    return this.memories.splice(best, 1)[0];
  };

  // IN ADJ / OUT ADJ: mueve la entrada o la salida del bucle (en segundos) sin cortar el sonido.
  Deck.prototype.loopAdjust = function (which, ds) {
    if (!this.buffer || this.loopStart === null) return;
    var dur = this.buffer.duration, p = this.position();
    if (which === 'in') this.loopStart = Math.max(0, Math.min(this.loopEnd !== null ? this.loopEnd - 0.02 : dur, this.loopStart + ds));
    else if (this.loopEnd !== null) this.loopEnd = Math.max(this.loopStart + 0.02, Math.min(dur, this.loopEnd + ds));
    if (this.loopActive && this.playing) {
      if (p >= this.loopEnd || p < this.loopStart) { this._startSource(this.loopStart); return; }
      if (this.src) { this.src.loopStart = this.loopStart; this.src.loopEnd = this.loopEnd; }
      this.anchorPos = p; this.anchorT = this.ctx.currentTime;
    }
  };

  var api = Deck;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Deck = api;
})(typeof window !== 'undefined' ? window : globalThis);
