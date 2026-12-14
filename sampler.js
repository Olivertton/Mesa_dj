/* Sampler: 8 huecos compartidos por los dos decks. Cada hueco guarda un audio corto cargado por el usuario
 * y se dispara de golpe (one-shot). Sin dependencias del DOM. Sale al master, no pasa por los canales. */
(function (root) {
  'use strict';

  function Sampler(ctx, destination, n) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0.8;
    this.out.connect(destination);
    this.slots = [];
    for (var i = 0; i < (n || 8); i++) this.slots.push({ name: '', buffer: null, src: null, startT: 0 });
  }

  Sampler.prototype.load = function (i, name, buffer) {
    this.stop(i);
    this.slots[i].name = name;
    this.slots[i].buffer = buffer;
  };

  Sampler.prototype.isLoaded = function (i) { return !!this.slots[i].buffer; };

  Sampler.prototype.isPlaying = function (i) {
    var s = this.slots[i];
    return !!(s.src && this.ctx.currentTime - s.startT < s.buffer.duration);
  };

  // Dispara el hueco i desde el principio; si ya sonaba, lo reinicia.
  Sampler.prototype.play = function (i) {
    var s = this.slots[i], self = this;
    if (!s.buffer) return false;
    this.stop(i);
    var src = this.ctx.createBufferSource();
    src.buffer = s.buffer;
    src.connect(this.out);
    src.onended = function () { if (s.src === src) { s.src = null; try { src.disconnect(); } catch (e) { /* nada */ } } };
    src.start(0);
    s.src = src; s.startT = this.ctx.currentTime;
    return true;
  };

  Sampler.prototype.stop = function (i) {
    var s = this.slots[i];
    if (!s.src) return;
    var src = s.src;
    s.src = null;
    src.onended = null;
    try { src.stop(); } catch (e) { /* ya parado */ }
    try { src.disconnect(); } catch (e) { /* ya desconectado */ }
  };

  Sampler.prototype.clear = function (i) {
    this.stop(i);
    this.slots[i].name = '';
    this.slots[i].buffer = null;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Sampler;
  else root.Sampler = Sampler;
})(typeof window !== 'undefined' ? window : globalThis);
