/* Generador de pistas de práctica de hard techno (150–155 BPM), calculado muestra a muestra (sin Web Audio):
 * mismo resultado en el navegador y en Node, y rápido (unos 30 millones de operaciones por pista).
 * Estructura pensada para mezclar, en frases de 16 compases (128 compases en total):
 *   0–16 intro (bombo y charles) · 16–32 entra el rumble · 32–64 principal · 64–80 break (sin bombo)
 *   80–112 vuelve con stabs · 112–128 outro (bombo y charles) */
(function (root) {
  'use strict';

  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function drive(x, k) { return Math.tanh(x * k) / Math.tanh(k); }

  // Bombo duro: seno con caída de tono muy rápida, saturado, con un clic de ataque.
  function makeKick(sr, R) {
    var len = Math.floor(0.38 * sr), b = new Float32Array(len), ph = 0;
    var top = 170 + R() * 60, bottom = 44 + R() * 8, k = 3 + R() * 3;
    for (var i = 0; i < len; i++) {
      var t = i / sr, f = bottom + top * Math.exp(-t * 32);
      ph += 2 * Math.PI * f / sr;
      var x = Math.sin(ph) * Math.exp(-t * 6.5);
      if (t < 0.003) x += (R() * 2 - 1) * 0.5 * (1 - t / 0.003);
      b[i] = drive(x, k) * 0.95;
    }
    return b;
  }

  // Nota de rumble (bajo saturado y apagado) para las semicorcheas entre bombos.
  function makeRumble(sr, f, len) {
    var n = Math.floor(len * sr), b = new Float32Array(n), ph = 0, lp = 0, a = 1 - Math.exp(-2 * Math.PI * 220 / sr);
    for (var i = 0; i < n; i++) {
      var t = i / sr;
      ph += 2 * Math.PI * f / sr;
      var x = (Math.sin(ph) + 0.4 * Math.sin(2 * ph)) * Math.min(1, t / 0.004) * Math.exp(-t * 9);
      x = drive(x, 3.5);
      lp += a * (x - lp);
      b[i] = lp * Math.min(1, (n - i) / (0.004 * sr));
    }
    return b;
  }

  // Ruido con paso-alto (charles, ride) o banda (palmas).
  function makeNoise(sr, R, len, decay, hpHz, lpHz) {
    var n = Math.floor(len * sr), b = new Float32Array(n), hp = 0, prev = 0, lp = 0;
    var ah = Math.exp(-2 * Math.PI * hpHz / sr), al = 1 - Math.exp(-2 * Math.PI * (lpHz || 18000) / sr);
    for (var i = 0; i < n; i++) {
      var x = R() * 2 - 1;
      hp = ah * (hp + x - prev); prev = x;
      lp += al * (hp - lp);
      b[i] = lp * Math.exp(-i / sr * decay);
    }
    return b;
  }

  function makeClap(sr, R) {
    var n = Math.floor(0.28 * sr), b = new Float32Array(n), base = makeNoise(sr, R, 0.28, 0, 900, 4000);
    for (var i = 0; i < n; i++) {
      var t = i / sr, env = Math.exp(-t * 16);
      [0, 0.011, 0.022].forEach(function (o) { if (t >= o && t < o + 0.01) env += Math.exp(-(t - o) * 300); });
      b[i] = base[i] * env * 1.4;
    }
    return b;
  }

  // Ride metálico: varias parciales agudas inarmónicas mezcladas con ruido.
  function makeRide(sr, R) {
    var n = Math.floor(0.3 * sr), b = new Float32Array(n), fs = [3150, 4270, 5110, 6380, 7520], noise = makeNoise(sr, R, 0.3, 0, 6000);
    for (var i = 0; i < n; i++) {
      var t = i / sr, x = 0;
      for (var k = 0; k < fs.length; k++) x += Math.sign(Math.sin(2 * Math.PI * fs[k] * t));
      b[i] = (x * 0.08 + noise[i] * 0.6) * Math.exp(-t * 11);
    }
    return b;
  }

  // Stab: acorde de sierras desafinadas, saturado y filtrado.
  function makeStab(sr, f) {
    var n = Math.floor(0.2 * sr), b = new Float32Array(n), ratios = [1, 1.5, 2], dets = [-0.007, 0, 0.007], lp = 0;
    for (var i = 0; i < n; i++) {
      var t = i / sr, x = 0;
      for (var r = 0; r < 3; r++) for (var d = 0; d < 3; d++) { var p = f * ratios[r] * (1 + dets[d]) * t; x += 2 * (p - Math.floor(p)) - 1; }
      x = drive(x / 6, 2.5) * Math.exp(-t * 13);
      var a = 1 - Math.exp(-2 * Math.PI * (900 + 5000 * Math.exp(-t * 20)) / sr);
      lp += a * (x - lp);
      b[i] = lp;
    }
    return b;
  }

  function generate(o) {
    o = o || {};
    var sr = o.sr || 44100, bpm = o.bpm || 152, R = rng(o.seed || 1), beat = 60 / bpm, BARS = 128;
    var N = Math.ceil((BARS * 4 * beat + 1.5) * sr), out = new Float32Array(N);
    function add(buf, t, g) {
      var s0 = Math.round(t * sr);
      for (var i = 0, n = Math.min(buf.length, N - s0); i < n; i++) out[s0 + i] += buf[i] * g;
    }

    var root = [46.25, 48.99, 51.91, 55][Math.floor(R() * 4)];   // fa#, sol, sol#, la (graves)
    var move = [[0, 0, 0, 0], [0, 0, -2, 0], [0, 0, 3, -2], [0, 2, 0, -2]][Math.floor(R() * 4)];  // semitonos cada compás (ciclo de 4)
    var rumLen = beat / 4 * 0.92, rumbles = {};
    function rumble(semi) { return rumbles[semi] || (rumbles[semi] = makeRumble(sr, root * Math.pow(2, semi / 12), rumLen)); }
    var kick = makeKick(sr, R), chat = makeNoise(sr, R, 0.05, 90, 7000), ohat = makeNoise(sr, R, 0.14, 28, 6000);
    var clap = makeClap(sr, R), ride = makeRide(sr, R), stab = makeStab(sr, root * 8);
    var stabPat = [];
    for (var s = 0; s < 32; s++) stabPat.push(s % 4 !== 0 && R() < 0.32);
    var rumPat = [[1, 2, 3], [1, 2, 3], [2, 3], [1, 3]][Math.floor(R() * 4)];

    for (var bar = 0; bar < BARS; bar++) {
      var brk = bar >= 64 && bar < 80;
      var f = {
        kick: !brk,
        chat: true,
        ohat: bar >= 8 && !brk,
        rum: (bar >= 16 && bar < 64) || (bar >= 80 && bar < 120),
        clap: (bar >= 24 && bar < 64) || (bar >= 80 && bar < 112),
        ride: (bar >= 32 && bar < 64) || (bar >= 88 && bar < 112),
        stab: bar >= 80 && bar < 112
      };
      for (var b = 0; b < 4; b++) {
        var t = (bar * 4 + b) * beat;
        if (f.kick) add(kick, t, 1);
        if (f.rum) rumPat.forEach(function (k) { add(rumble(move[bar % 4]), t + k * beat / 4, 0.55); });
        if (f.ohat) add(ohat, t + beat / 2, 0.3);
        if (f.chat) for (var q = 0; q < 4; q++) add(chat, t + q * beat / 4, q % 2 ? 0.14 : 0.08);
        if (f.clap && (b === 1 || b === 3)) add(clap, t, 0.5);
        if (f.ride) add(ride, t + beat / 2, 0.16);
        if (f.stab) for (var q2 = 0; q2 < 4; q2++) if (stabPat[(bar % 2) * 16 + b * 4 + q2]) add(stab, t + q2 * beat / 4, 0.32);
      }
    }

    // Break: acorde sostenido que se abre, subida de ruido y redoble que se acelera en los 4 últimos compases.
    var b0 = 64 * 4 * beat, b1 = 80 * 4 * beat, i0 = Math.floor(b0 * sr), i1 = Math.floor(b1 * sr), lp = 0, nlp = 0;
    for (var i = i0; i < i1 && i < N; i++) {
      var tt = i / sr - b0, x = (i - i0) / (i1 - i0), pad = 0;
      [1, 1.5, 2, 2.996].forEach(function (r) { var p = root * 4 * r * tt; pad += 2 * (p - Math.floor(p)) - 1; });
      var a = 1 - Math.exp(-2 * Math.PI * (200 + 2400 * x * x) / sr);
      lp += a * (pad / 4 - lp);
      var env = Math.min(1, tt / 2) * (x > 0.97 ? (1 - x) / 0.03 : 1);
      var noise = R() * 2 - 1, an = 1 - Math.exp(-2 * Math.PI * (300 + 9000 * x * x * x) / sr);
      nlp += an * (noise - nlp);
      out[i] += lp * 0.35 * env + nlp * 0.25 * x * x;
    }
    var snare = makeNoise(sr, R, 0.12, 30, 1200, 6000);
    for (var k = 0; k < 4; k++) {
      var per = beat / [1, 2, 4, 8][k], start = (76 + k) * 4 * beat;
      for (var tt2 = 0; tt2 < 4 * beat - 1e-6; tt2 += per) add(snare, start + tt2, 0.18 + 0.12 * (k + tt2 / (4 * beat)) / 4);
    }

    // Master: saturación suave y normalización.
    var peak = 0;
    for (var j = 0; j < N; j++) { out[j] = Math.tanh(out[j] * 1.1); var v = out[j] < 0 ? -out[j] : out[j]; if (v > peak) peak = v; }
    var g = peak > 0 ? 0.6 / peak : 1;   // pico a unos –4 dB: con TRIM al centro el vúmetro llega al naranja, no al rojo
    for (var j2 = 0; j2 < N; j2++) out[j2] *= g;

    var beatSec = beat;
    return {
      data: out, sampleRate: sr, bpm: bpm, firstBeat: 0, downbeat: 0, bars: BARS,
      // hot cues útiles para practicar (en segundos): intro, rumble, principal, break, vuelta, outro
      cues: [0, 16, 32, 64, 80, 112].map(function (bb) { return bb * 4 * beatSec; })
    };
  }

  // WAV de 16 bits mono, para guardarlo en la biblioteca como cualquier pista.
  function toWav(data, sr) {
    var n = data.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    function str(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    for (var i = 0; i < n; i++) { var x = Math.max(-1, Math.min(1, data[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return buf;
  }

  // Sonidos sueltos para los juegos de la Escuela
  function drums(sr, seed) {
    var R = rng(seed || 3);
    return { kick: makeKick(sr, R), hat: makeNoise(sr, R, 0.05, 90, 7000), ohat: makeNoise(sr, R, 0.14, 28, 6000),
             clap: makeClap(sr, R), ride: makeRide(sr, R), crash: makeNoise(sr, R, 1.6, 2.4, 2500) };
  }

  var NAMES = ['Hierro', 'Martillo', 'Fábrica', 'Turbina', 'Pistón', 'Voltio', 'Hormigón', 'Granito', 'Taladro', 'Acero', 'Remache', 'Caldera'];
  var api = { generate: generate, toWav: toWav, drums: drums, NAMES: NAMES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Gen = api;
})(typeof window !== 'undefined' ? window : globalThis);
