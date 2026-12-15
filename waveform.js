/* Forma de onda: cálculo de picos por bandas (graves, medios, agudos) y dibujo
 * (vista general + vista con scroll con rejilla de pulsos, compases, bucle, hot cues y cue). */
(function (root) {
  'use strict';

  var PEAKS_PER_SEC = 200;
  var VIEW_SECONDS = 4.5;         // segundos reales visibles en la vista con scroll (unos 11 pulsos a 150 BPM)
  // colores de las bandas (como la onda de 3 bandas de los programas de DJ): graves, medios, agudos
  var C_LOW = '#2f6bff', C_MID = '#ff9d1a', C_HIGH = '#f4f4f4';

  /* Un pico cada 1/200 s: total y por bandas. Las bandas se separan con filtros sencillos sobre la mezcla mono:
   * graves < ~200 Hz, agudos > ~2,5 kHz, medios en medio. */
  function computePeaks(buffer) {
    var sr = buffer.sampleRate, len = buffer.length;
    var spp = Math.max(1, Math.floor(sr / PEAKS_PER_SEC));
    var n = Math.ceil(len / spp);
    var peaks = new Float32Array(n), low = new Float32Array(n), mid = new Float32Array(n), high = new Float32Array(n);
    var c0 = buffer.getChannelData(0), c1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : c0;
    var aL = 1 - Math.exp(-2 * Math.PI * 200 / sr), aH = 1 - Math.exp(-2 * Math.PI * 2500 / sr);
    var l1 = 0, l2 = 0, h1 = 0;
    for (var p = 0; p < n; p++) {
      var s = p * spp, e = Math.min(len, s + spp), mp = 0, ml = 0, mm = 0, mh = 0;
      for (var i = s; i < e; i++) {
        var x = (c0[i] + c1[i]) * 0.5;
        l1 += aL * (x - l1); l2 += aL * (l1 - l2);   // paso-bajo de 2 polos: graves
        h1 += aH * (x - h1);                         // paso-bajo a 2,5 kHz: lo que queda por encima son agudos
        var a = x < 0 ? -x : x, lo = l2 < 0 ? -l2 : l2, md = h1 - l2, hi = x - h1;
        if (md < 0) md = -md; if (hi < 0) hi = -hi;
        if (a > mp) mp = a; if (lo > ml) ml = lo; if (md > mm) mm = md; if (hi > mh) mh = hi;
      }
      peaks[p] = mp; low[p] = ml; mid[p] = mm; high[p] = mh;
    }
    return { peaks: peaks, perSec: sr / spp, bands: { low: low, mid: mid, high: high } };
  }

  // Longitud del bucle en pulsos: 4, 2, 1, 1/2, 1/4…
  function beatsLabel(b) {
    if (!b) return '';
    if (b >= 1) return String(Math.round(b * 10) / 10);
    return '1/' + Math.round(1 / b);
  }

  // El tamaño del lienzo se lee solo al cambiar de tamaño la ventana: leerlo cada fotograma obliga al navegador
  // a recalcular la maquetación entera (es lo que más frenaba en tablet).
  var sizeGen = 0;
  if (typeof window !== 'undefined') window.addEventListener('resize', function () { sizeGen++; });
  function fit(canvas) {
    var dpr = window.devicePixelRatio || 1;
    if (canvas._sg !== sizeGen || !canvas._cw) { canvas._sg = sizeGen; canvas._cw = canvas.clientWidth; canvas._ch = canvas.clientHeight; }
    var w = Math.max(1, Math.round(canvas._cw * dpr));
    var h = Math.max(1, Math.round(canvas._ch * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return { w: w, h: h, dpr: dpr };
  }

  /* Referencia de cada banda para la pista (percentil 99,5): así la onda se ve igual de clara con un tema muy
   * masterizado (fuerte) que con uno suave. Se calcula una vez por pista y se guarda. */
  function pct(arr, q) {
    var n = arr.length, step = Math.max(1, Math.floor(n / 20000)), tmp = [];
    for (var i = 0; i < n; i += step) tmp.push(arr[i]);
    tmp.sort(function (a, b) { return a - b; });
    return tmp.length ? Math.max(1e-4, tmp[Math.min(tmp.length - 1, Math.floor(tmp.length * q))]) : 1;
  }
  function norms(deck) {
    var c = deck._wnorm;
    if (c && c.peaks === deck.peaks && c.bands === deck.bands) return c;
    var B = deck.bands;
    c = { peaks: deck.peaks, bands: B, p: pct(deck.peaks, 0.995) };
    if (B) { c.l = pct(B.low, 0.995); c.m = pct(B.mid, 0.995); c.h = pct(B.high, 0.995); }
    deck._wnorm = c;
    return c;
  }
  // Curva de contraste: los golpes (bombo) destacan sobre el relleno (rumble, ruido).
  function shape(v, k) { return v <= 0 ? 0 : Math.pow(Math.min(1, v), k || 1.6); }

  /* Dibuja la onda entre t0 y t0 + w·perPx. Con bandas, como la onda de 3 bandas de los programas de DJ:
   * graves (azul) es la forma más grande, por fuera; medios (naranja) dentro y agudos (blanco) en el centro.
   * Cada banda se escala con su propia referencia: así se ve dónde está el bombo aunque el tema esté muy alto.
   * Cada capa es un único trazado (pocas llamadas de dibujo: va fluido en tablet). */
  var scratch = null;
  // avg: en la vista general, media de cada tramo (se ve la forma del tema: break, subidas) en vez del máximo
  function bars(ctx, deck, color, t0, perPx, w, h, scale, avg) {
    var per = deck.peaksPerSec, pk = deck.peaks, B = deck.bands, dur = deck.duration, N = norms(deck);
    if (!scratch || scratch.length < w * 3) scratch = new Float32Array(w * 3);
    var S = scratch;
    for (var x = 0; x < w; x++) {
      var t = t0 + x * perPx;
      if (t < 0 || t > dur) { S[x] = S[w + x] = S[2 * w + x] = 0; continue; }
      var a = Math.floor(t * per), b = Math.max(a + 1, Math.floor((t + perPx) * per)), m = 0, ml = 0, mm = 0, mh = 0, n = 0;
      for (var i = a; i < b && i < pk.length; i++, n++) {
        if (avg) { m += pk[i]; if (B) { ml += B.low[i]; mm += B.mid[i]; mh += B.high[i]; } continue; }
        if (B) { if (B.low[i] > ml) ml = B.low[i]; if (B.mid[i] > mm) mm = B.mid[i]; if (B.high[i] > mh) mh = B.high[i]; }
        else if (pk[i] > m) m = pk[i];
      }
      if (avg && n) { var f = 1.6 / n; m *= f; ml *= f; mm *= f; mh *= f; }   // la media es más baja que el pico: se compensa
      if (B) {
        S[x] = Math.max(0.03, shape(ml / N.l, 2.2));  // graves: hasta toda la altura; más contraste para que el bombo destaque
        S[w + x] = shape(mm / N.m) * 0.72;            // medios: más bajos, dentro
        S[2 * w + x] = shape(mh / N.h) * 0.45;        // agudos: el núcleo
      } else S[x] = shape(m / N.p);
    }
    var layers = B ? [[0, C_LOW], [1, C_MID], [2, C_HIGH]] : [[0, color]];
    for (var L = 0; L < layers.length; L++) {
      var off = layers[L][0] * w;
      ctx.beginPath();
      for (var xx = 0; xx < w; xx++) {
        var v = S[off + xx];
        if (v <= 0) continue;
        var bh = Math.max(1, v * h * scale);
        ctx.rect(xx, (h - bh) / 2, 1, bh);
      }
      ctx.fillStyle = layers[L][1];
      ctx.fill();
    }
  }


  /* La onda de desplazamiento se dibuja UNA vez en trozos (tiles) a escala fija y cada fotograma solo se copian
   * los 1-2 trozos visibles. Antes se recalculaba y pintaba columna a columna dos veces por fotograma, y en tablet
   * eso frenaba la pantalla y robaba tiempo al audio. */
  var TILE = 1024;
  function tileSet(deck, color, w, h) {
    var c = deck._tiles, pps = w / VIEW_SECONDS;
    if (c && c.peaks === deck.peaks && c.bands === deck.bands && c.w === w && c.h === h) return c;
    c = deck._tiles = { peaks: deck.peaks, bands: deck.bands, w: w, h: h, pps: pps, map: {}, order: [] };
    return c;
  }
  function tile(c, deck, color, i) {
    var t = c.map[i];
    if (t) return t;
    t = document.createElement('canvas'); t.width = TILE; t.height = c.h;
    bars(t.getContext('2d'), deck, color, i * TILE / c.pps, 1 / c.pps, TILE, c.h, 0.92);
    c.map[i] = t; c.order.push(i);
    if (c.order.length > 6) delete c.map[c.order.shift()];   // solo se guardan los trozos cercanos
    return t;
  }
  function drawTiles(ctx, deck, color, t0, span, w, h) {
    var c = tileSet(deck, color, w, h), k = w / (span * c.pps);   // k: escala por el tempo
    var x0 = t0 * c.pps, first = Math.floor(x0 / TILE), last = Math.floor((x0 + span * c.pps) / TILE);
    for (var i = Math.max(0, first); i <= last; i++) {
      if (i * TILE / c.pps > deck.duration) break;
      ctx.drawImage(tile(c, deck, color, i), (i * TILE - x0) * k, 0, TILE * k + 0.5, h);
    }
    if (last + 1 <= deck.duration * c.pps / TILE) tile(c, deck, color, last + 1);   // prepara el siguiente con tiempo
  }

  // La vista general se dibuja una vez en un lienzo aparte y luego solo se copia (más las marcas).
  function overviewCache(canvas, deck, color, w, h) {
    var c = canvas._wf;
    if (c && c.peaks === deck.peaks && c.bands === deck.bands && c.w === w && c.h === h && c.v === 3) return c.img;
    var img = document.createElement('canvas');
    img.width = w; img.height = h;
    bars(img.getContext('2d'), deck, color, 0, deck.duration / w, w, h, 0.95, true);
    canvas._wf = { peaks: deck.peaks, bands: deck.bands, w: w, h: h, img: img, v: 3 };
    return img;
  }

  function drawOverview(canvas, deck, color) {
    var z = fit(canvas), ctx = canvas.getContext('2d'), w = z.w, h = z.h;
    var dur = deck.duration, played = deck.buffer ? Math.floor(deck.position() / dur * w) : -1;
    // solo se repinta si algo visible ha cambiado (el cabezal avanza ~1 píxel cada medio segundo)
    var sig = [w, h, deck.peaks && deck.peaks.length, played, deck.loopStart, deck.loopEnd, deck.loopActive, deck.hotcues.join(), deck.downbeat,
      (deck.memories || []).length, deck.cuePoint].join('|');
    if (canvas._sig === sig) return;
    canvas._sig = sig;
    ctx.clearRect(0, 0, w, h);
    if (!deck.buffer || !deck.peaks) return;
    ctx.drawImage(overviewCache(canvas, deck, color, w, h), 0, 0);
    ctx.fillStyle = 'rgba(12,13,17,0.6)';               // lo ya reproducido, atenuado
    ctx.fillRect(0, 0, played, h);
    // bucle
    if (deck.loopStart !== null && deck.loopEnd !== null) {
      var l0 = Math.floor(deck.loopStart / dur * w), l1 = Math.floor(deck.loopEnd / dur * w);
      ctx.fillStyle = deck.loopActive ? 'rgba(60,220,120,0.45)' : 'rgba(255,255,255,0.18)';
      ctx.fillRect(l0, 0, Math.max(2, l1 - l0), h);
    }
    // hot cues
    for (var hk = 0; hk < 8; hk++) {
      if (deck.hotcues[hk] === null) continue;
      ctx.fillStyle = root.Deck.HOT_COLORS[hk];
      ctx.fillRect(Math.floor(deck.hotcues[hk] / dur * w), 0, Math.max(2, z.dpr * 1.5), h);
    }
    // el "1" de la frase
    if (deck.downbeat != null) {
      ctx.fillStyle = '#ff3b3b';
      ctx.fillRect(Math.floor(deck.downbeat / dur * w), 0, Math.max(2, z.dpr * 1.5), Math.round(h * 0.3));
    }
    // memorias
    ctx.fillStyle = '#ff3b3b';
    (deck.memories || []).forEach(function (m) { ctx.fillRect(Math.floor(m.s / dur * w) - z.dpr, 0, Math.max(2, z.dpr * 2), Math.round(h * 0.35)); });
    // punto cue
    ctx.fillStyle = '#ffb020';
    ctx.fillRect(Math.floor(deck.cuePoint / dur * w), 0, Math.max(1, z.dpr), h);
    // cabezal
    ctx.fillStyle = '#fff';
    ctx.fillRect(played, 0, Math.max(2, z.dpr * 1.5), h);
  }

  function drawScroll(canvas, deck, color) {
    var z = fit(canvas), ctx = canvas.getContext('2d'), w = z.w, h = z.h;
    ctx.clearRect(0, 0, w, h);
    if (!deck.buffer || !deck.peaks) return;
    var pos = deck.position();
    var span = VIEW_SECONDS * (1 + deck.tempo); // segundos de pista visibles (escala con el tempo, no con el empujón del jog)
    var t0 = pos - span / 2, perPx = span / w;

    drawTiles(ctx, deck, color, t0, span, w, h);

    // bucle: zona sombreada (verde si está activo) y su longitud en pulsos
    if (deck.loopStart !== null) {
      var lx = (deck.loopStart - t0) / perPx, rx = deck.loopEnd !== null ? (deck.loopEnd - t0) / perPx : lx;
      ctx.fillStyle = deck.loopActive ? 'rgba(60,220,120,0.25)' : 'rgba(255,255,255,0.10)';
      if (rx > lx) ctx.fillRect(Math.max(0, lx), 0, Math.min(w, rx) - Math.max(0, lx), h);
      ctx.fillStyle = deck.loopActive ? '#3cdc78' : '#aaa';
      ctx.fillRect(Math.round(lx), 0, Math.max(1, z.dpr), h);
      if (deck.loopEnd !== null) ctx.fillRect(Math.round(rx), 0, Math.max(1, z.dpr), h);
      if (deck.loopActive) {
        ctx.font = '600 ' + Math.round(11 * z.dpr) + 'px system-ui, sans-serif';
        ctx.fillText('LOOP ' + beatsLabel(deck.loopBeats()), Math.round(6 * z.dpr), Math.round(14 * z.dpr));
      }
    }

    // rejilla: pulsos finos; con el "1" marcado, el primer pulso de cada compás más marcado
    if (deck.bpm) {
      var period = 60 / deck.bpm, db = deck.downbeat;
      var k0 = Math.ceil((t0 - deck.firstBeat) / period);
      for (var k = k0; ; k++) {
        var bt = deck.firstBeat + k * period;
        if (bt > t0 + span) break;
        if (bt < 0) continue;
        var bx = Math.round((bt - t0) / perPx), barStart = false, phrase = false;
        if (db != null) {
          var kk = Math.round((bt - db) / period);
          barStart = ((kk % 4) + 4) % 4 === 0; phrase = kk > 0 && kk % 64 === 0;   // frase = 16 compases
        }
        if (phrase) { ctx.fillStyle = 'rgba(255,59,59,0.85)'; ctx.fillRect(bx, 0, Math.max(2, z.dpr * 2), h); continue; }
        ctx.fillStyle = barStart ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.4)';
        ctx.fillRect(bx, 0, Math.max(1, z.dpr * (barStart ? 2 : 1)), barStart ? h : Math.round(h * 0.18));
        if (barStart) ctx.fillRect(bx, h - Math.round(h * 0.18), Math.max(1, z.dpr), Math.round(h * 0.18));
      }
    }
    // el "1" de la frase
    if (deck.downbeat != null) {
      var dx = Math.round((deck.downbeat - t0) / perPx);
      if (dx >= -20 && dx <= w) {
        ctx.fillStyle = '#ff3b3b';
        ctx.fillRect(dx, 0, Math.max(2, z.dpr * 2), h);
        ctx.font = '800 ' + Math.round(11 * z.dpr) + 'px system-ui, sans-serif';
        ctx.fillText('1', dx + Math.round(4 * z.dpr), h - Math.round(4 * z.dpr));
      }
    }

    // hot cues: línea de color con su número
    ctx.font = '700 ' + Math.round(10 * z.dpr) + 'px system-ui, sans-serif';
    for (var hk = 0; hk < 8; hk++) {
      var ht = deck.hotcues[hk];
      if (ht === null) continue;
      var hx = Math.round((ht - t0) / perPx);
      if (hx < -20 || hx > w + 20) continue;
      ctx.fillStyle = root.Deck.HOT_COLORS[hk];
      ctx.fillRect(hx, 0, Math.max(2, z.dpr * 2), h);
      ctx.fillRect(hx, 0, Math.round(14 * z.dpr), Math.round(13 * z.dpr));
      ctx.fillStyle = '#111';
      ctx.fillText(String(hk + 1), hx + Math.round(3 * z.dpr), Math.round(10.5 * z.dpr));
    }
    // memorias: triángulo rojo arriba (con bucle, también abajo en su salida)
    ctx.fillStyle = '#ff3b3b';
    (deck.memories || []).forEach(function (m) {
      var mx = Math.round((m.s - t0) / perPx), s = Math.round(7 * z.dpr);
      if (mx > -s && mx < w + s) { ctx.beginPath(); ctx.moveTo(mx - s, 0); ctx.lineTo(mx + s, 0); ctx.lineTo(mx, s * 1.3); ctx.fill(); }
      if (m.e) { var ex = Math.round((m.e - t0) / perPx); if (ex > -s && ex < w + s) { ctx.beginPath(); ctx.moveTo(ex - s, h); ctx.lineTo(ex + s, h); ctx.lineTo(ex, h - s * 1.3); ctx.fill(); } }
    });
    // punto cue
    var cx = (deck.cuePoint - t0) / perPx;
    if (cx >= 0 && cx <= w) {
      ctx.fillStyle = '#ffb020';
      ctx.fillRect(Math.round(cx), 0, Math.max(2, z.dpr * 2), h);
    }
    // cabezal central
    ctx.fillStyle = '#ff3b3b';
    ctx.fillRect(Math.round(w / 2) - 1, 0, Math.max(2, z.dpr * 2), h);
  }

  var api = { computePeaks: computePeaks, drawOverview: drawOverview, drawScroll: drawScroll };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Waveform = api;
})(typeof window !== 'undefined' ? window : globalThis);
