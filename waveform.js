/* Forma de onda: cálculo de picos por bandas (graves, medios, agudos) y dibujo
 * (vista general + vista con scroll con rejilla de pulsos, compases, bucle, hot cues y cue). */
(function (root) {
  'use strict';

  var PEAKS_PER_SEC = 200;
  var VIEW_SECONDS = 4.5;         // segundos reales visibles en la vista con scroll (unos 11 pulsos a 150 BPM)
  /* Color por CONTENIDO (como djay): cada columna toma un tono según su mezcla de graves, medios y agudos.
   * Graves puros = azul violeta; al entrar medios pasa por cian y verde; con muchos agudos, amarillo y blanco cálido.
   * PAL son 32 tonos: la forma (altura) dice cuánto suena y el color, qué suena. */
  var STOPS = [[92, 70, 255], [38, 120, 255], [0, 196, 255], [0, 226, 168], [176, 236, 60], [255, 214, 64]], TONES = 32;
  function ramp(k) {
    var z = Math.min(0.9999, Math.max(0, k)) * (STOPS.length - 1), i = Math.floor(z), f = z - i;
    return STOPS[i].map(function (v, c) { return Math.round(v + (STOPS[i + 1][c] - v) * f); });
  }
  function pal(mul) { var p = []; for (var i = 0; i < TONES; i++) p.push('rgb(' + ramp(i / (TONES - 1)).map(function (v) { return Math.round(v * mul); }).join(',') + ')'); return p; }
  var PAL_OUT = pal(0.62), PAL_IN = pal(1);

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
  var quality = 3;      // tope de píxeles por punto; baja solo si el aparato no llega
  function fit(canvas) {
    var dpr = Math.min(quality, window.devicePixelRatio || 1);
    if (!canvas._ro) {                       // el tamaño lo avisa el navegador (ResizeObserver): no se lee en cada fotograma
      canvas._cw = canvas.clientWidth; canvas._ch = canvas.clientHeight;
      if (typeof ResizeObserver !== 'undefined') {
        canvas._ro = new ResizeObserver(function (es) { var r = es[es.length - 1].contentRect; canvas._cw = r.width; canvas._ch = r.height; });
        canvas._ro.observe(canvas);
      } else canvas._ro = true;
    }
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
  // Dónde está el peso del sonido: 0 = todo graves, 1 = todo agudos (null = silencio)
  function tone(lo, md, hg) { var s = lo * 1.25 + md + hg; return s > 0.03 ? (md * 0.5 + hg) / s : null; }
  function norms(deck) {
    var c = deck._wnorm;
    if (c && c.peaks === deck.peaks && c.bands === deck.bands) return c;
    var B = deck.bands;
    c = { peaks: deck.peaks, bands: B, p: pct(deck.peaks, 0.995) };
    if (B) { c.l = pct(B.low, 0.995); c.m = pct(B.mid, 0.995); c.h = pct(B.high, 0.995); }
    if (B) {                                        // margen de tonos de ESTA pista: así cada tema usa toda la paleta
      var hs = [], st = Math.max(2, Math.floor(B.low.length / 6000));
      for (var i = 0; i < B.low.length - 2; i += st) {
        var z = tone(shape(Math.max(B.low[i], B.low[i + 1]) / c.l, 2.2), shape(Math.max(B.mid[i], B.mid[i + 1]) / c.m), shape(Math.max(B.high[i], B.high[i + 1]) / c.h));
        if (z !== null) hs.push(z);
      }
      hs.sort(function (a, b) { return a - b; });
      c.t0 = hs.length ? hs[Math.floor(hs.length * 0.06)] : 0; c.t1 = hs.length ? Math.max(c.t0 + 0.15, hs[Math.floor(hs.length * 0.94)]) : 1;
    }
    deck._wnorm = c;
    return c;
  }
  // Curva de contraste: los golpes (bombo) destacan sobre el relleno (rumble, ruido).
  function shape(v, k) { return v <= 0 ? 0 : Math.pow(Math.min(1, v), k || 1.6); }

  /* Dibuja la onda entre t0 y t0 + w·perPx. Con bandas: por fuera los graves (la forma del bombo), dentro
   * los medios más vivos y, en el centro, los agudos en claro. El tono de cada columna sale de la mezcla de las tres.
   * Cada banda se escala con su propia referencia: así se ve dónde está el bombo aunque el tema esté muy alto.
   * Cada capa es un único trazado (pocas llamadas de dibujo: va fluido en tablet). */
  var scratch = null, hue = null;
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
    if (!B) {
      ctx.beginPath();
      for (var xx = 0; xx < w; xx++) if (S[xx] > 0) { var h0 = Math.max(1, S[xx] * h * scale); ctx.rect(xx, (h - h0) / 2, 1, h0); }
      ctx.fillStyle = color; ctx.fill(); return;
    }
    // tono de cada columna (0 = graves, 1 = agudos), suavizado con las vecinas para que no parpadee
    if (!hue || hue.length < w) hue = new Float32Array(w);
    var prev = -1;
    for (x = 0; x < w; x++) {
      var c = tone(S[x], S[w + x] / 0.72, S[2 * w + x] / 0.45);
      c = c === null ? Math.max(0, prev) : Math.min(1, Math.max(0, (c - N.t0) / (N.t1 - N.t0)));
      prev = prev < 0 ? c : prev + (c - prev) * 0.45; hue[x] = prev;
    }
    // se agrupan las columnas del mismo tono: pocas llamadas de dibujo
    var by = [];
    for (x = 0; x < w; x++) { var q = Math.round(hue[x] * (TONES - 1)); (by[q] || (by[q] = [])).push(x); }
    function layer(off, colors, k) {
      by.forEach(function (list, q) {
        ctx.beginPath();
        for (var j = 0; j < list.length; j++) { var v = S[off + list[j]] * k; if (v > 0) { var bh = Math.max(1, v * h * scale); ctx.rect(list[j], (h - bh) / 2, 1, bh); } }
        ctx.fillStyle = typeof colors === 'string' ? colors : colors[q]; ctx.fill();
      });
    }
    layer(0, PAL_OUT, 1); layer(0, PAL_IN, 0.62); layer(w, PAL_IN, 1); layer(2 * w, 'rgba(255,255,255,0.5)', 0.7);
  }

  /* La onda de desplazamiento se dibuja UNA vez en trozos (tiles) a escala fija y cada fotograma solo se copian
   * los 1-2 trozos visibles. Antes se recalculaba y pintaba columna a columna dos veces por fotograma, y en tablet
   * eso frenaba la pantalla y robaba tiempo al audio. */
  var TILE = 512;
  function tileSet(deck, color, w, h, view) {
    view = view || VIEW_SECONDS;
    var all = deck._tiles;
    if (!all || all.peaks !== deck.peaks || all.bands !== deck.bands) all = deck._tiles = { peaks: deck.peaks, bands: deck.bands, by: {} };
    var key = w + 'x' + h + '@' + view, c = all.by[key];   // una caché por tamaño de lienzo (el deck y la vista central)
    if (!c) c = all.by[key] = { w: w, h: h, pps: w / view, map: {}, order: [] };
    return c;
  }
  function tile(c, deck, color, i) {
    var t = c.map[i];
    if (t) return t;
    t = document.createElement('canvas'); t.width = TILE; t.height = c.h;
    bars(t.getContext('2d'), deck, color, i * TILE / c.pps, 1 / c.pps, TILE, c.h, 0.92);
    c.map[i] = t; c.order.push(i);
    if (c.order.length > 10) delete c.map[c.order.shift()];   // solo se guardan los trozos cercanos
    return t;
  }
  function drawTiles(ctx, deck, color, t0, span, w, h, view) {
    if (w < 1 || h < 1) return;
    var c = tileSet(deck, color, w, h, view), k = w / (span * c.pps);   // k: escala por el tempo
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

    // rejilla con número de compás
    gridWithBars(ctx, deck, t0, perPx, w, 0, h, z.dpr, false);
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


  // Número de compás (1 = el compás del "1"; sin "1" marcado, se cuenta desde el primer pulso).
  function barInfo(deck, bt) {
    var period = 60 / deck.bpm, ref = deck.barRef();
    var kk = Math.round((bt - ref) / period), bar = Math.floor(kk / 4) + 1;
    if (bar <= 0) bar -= 1;   // como djay: antes del 1 va el −1 (no hay compás 0)
    return { kk: kk, bar: bar, start: ((kk % 4) + 4) % 4 === 0, phrase: kk % 64 === 0 };
  }

  // Rejilla con números de compás grandes (estilo rekordbox / djay) dentro de una franja [y, y+h].
  function gridWithBars(ctx, deck, t0, perPx, w, y, h, dpr, big) {
    if (!deck.bpm) return;
    var period = 60 / deck.bpm, span = w * perPx, k0 = Math.ceil((t0 - deck.firstBeat) / period);
    // antes del inicio y después del final de la pista: zona apagada (como djay)
    var x0 = Math.round((0 - t0) / perPx), x1 = Math.round((deck.duration - t0) / perPx);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    if (x0 > 0) ctx.fillRect(0, y, Math.min(w, x0), h);
    if (x1 < w) ctx.fillRect(Math.max(0, x1), y, w - Math.max(0, x1), h);
    ctx.font = '700 ' + Math.round((big ? 12 : 9) * dpr) + 'px system-ui, sans-serif';
    for (var k = k0; ; k++) {
      var bt = deck.firstBeat + k * period;
      if (bt > t0 + span) break;
      var bx = Math.round((bt - t0) / perPx), b = barInfo(deck, bt);
      if (b.phrase && deck.downbeat != null) { ctx.fillStyle = 'rgba(255,59,59,0.9)'; ctx.fillRect(bx, y, Math.max(2, dpr * 2), h); }
      else if (b.start) { ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(bx, y, Math.max(1, dpr * 1.5), h); }
      else { ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(bx, y, Math.max(1, dpr), h); }   // una línea en cada pulso: se cuenta 1-2-3-4
      if (b.start) {
        var lbl = String(b.bar), tw = ctx.measureText(lbl).width + 6 * dpr, th = Math.round((big ? 15 : 11) * dpr);
        ctx.fillStyle = 'rgba(12,13,17,0.75)'; ctx.fillRect(bx + dpr, y, tw, th);
        ctx.fillStyle = b.bar < 0 ? '#7d8390' : deck.downbeat != null ? '#fff' : '#c4c8d0';
        ctx.fillText(lbl, bx + 4 * dpr, y + th - 3 * dpr);
      }
    }
  }

  /* Vista central: las dos ondas, una encima de otra, con el mismo cabezal y un medidor de fase (como rekordbox):
   * se ve de un vistazo si los bombos caen juntos y en qué compás va cada tema. */
  var DUAL_VIEW = 6;
  function drawDual(canvas, decks, colors) {
    var z = fit(canvas), ctx = canvas.getContext('2d'), w = z.w, h = z.h, dpr = z.dpr;
    // nada ha cambiado (los dos parados): no se dibuja
    var sig = w + '|' + h + decks.map(function (d) { return '|' + (d.buffer ? d.viewPosition().toFixed(4) : '') + ',' + d.tempo + ',' + d.bpm + ',' + d.firstBeat + ',' + d.downbeat + ',' + d.hotcues + ',' + d.libId + ',' + d.name; }).join('');
    if (canvas._sig === sig) return;
    canvas._sig = sig;
    ctx.clearRect(0, 0, w, h);
    var mh = Math.round(h * 0.14), wh = Math.floor((h - mh) / 2), ys = [0, wh + mh];
    if (wh < 4 || w < 8) return;   // lienzo oculto o sin tamaño todavía
    for (var i = 0; i < 2; i++) {
      var d = decks[i], y = ys[i];
      ctx.fillStyle = '#0c0d11'; ctx.fillRect(0, y, w, wh);
      if (!d.buffer || !d.peaks) {
        ctx.fillStyle = '#555b66'; ctx.font = '600 ' + Math.round(10 * dpr) + 'px system-ui, sans-serif';
        ctx.fillText('Deck ' + (i + 1) + ' vacío', 8 * dpr, y + wh / 2 + 4 * dpr);
        continue;
      }
      var span = DUAL_VIEW * (1 + d.tempo), t0 = d.viewPosition() - span / 2, perPx = span / w;
      ctx.save(); ctx.translate(0, y);
      drawTiles(ctx, d, colors[i], t0, span, w, wh, DUAL_VIEW);
      ctx.restore();
      gridWithBars(ctx, d, t0, perPx, w, y, wh, dpr, true);
      if (d.hotcues) for (var hk = 0; hk < 8; hk++) {   // hot cues: se ven venir
        if (d.hotcues[hk] === null) continue;
        var hx = Math.round((d.hotcues[hk] - t0) / perPx); if (hx < 0 || hx > w) continue;
        ctx.fillStyle = root.Deck.HOT_COLORS[hk]; ctx.fillRect(hx, y, Math.round(2 * dpr), wh); ctx.fillRect(hx, y + wh - Math.round(13 * dpr), Math.round(13 * dpr), Math.round(13 * dpr));
        ctx.fillStyle = '#000'; ctx.font = '800 ' + Math.round(10 * dpr) + 'px system-ui, sans-serif'; ctx.fillText(String(hk + 1), hx + 4 * dpr, y + wh - 3 * dpr);
      }
      ctx.fillStyle = colors[i]; ctx.globalAlpha = 0.09; ctx.fillRect(0, y, w, wh); ctx.globalAlpha = 1;   // fondo teñido del color del deck
      ctx.fillRect(0, y, Math.round(4 * dpr), wh);
      var rr = Math.round(9 * dpr), cx0 = Math.round(14 * dpr), cy0 = y + wh - rr - Math.round(3 * dpr);   // número del deck
      ctx.beginPath(); ctx.arc(cx0, cy0, rr, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = '#000'; ctx.font = '800 ' + Math.round(11 * dpr) + 'px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), cx0, cy0 + Math.round(4 * dpr)); ctx.textAlign = 'start';
    }
    // medidor de fase: 4 casillas por deck (pulso dentro del compás)
    var cw = Math.round(w * 0.11), gap = Math.round(3 * dpr), total = cw * 4 + gap * 3, x0 = Math.round((w - total) / 2), rh = Math.floor((mh - gap * 3) / 2);
    for (i = 0; i < 2; i++) {
      var dk = decks[i], beat = -1;
      if (dk.buffer && dk.bpm) { beat = ((Math.floor((dk.viewPosition() - dk.barRef()) / (60 / dk.bpm) + 0.02) % 4) + 4) % 4; }
      for (var c = 0; c < 4; c++) {
        ctx.fillStyle = c === beat ? colors[i] : '#2a2d36';
        ctx.fillRect(x0 + c * (cw + gap), wh + gap + i * (rh + gap), cw, rh);
      }
    }
    ctx.fillStyle = '#ff3b3b';
    ctx.fillRect(Math.round(w / 2) - dpr, 0, Math.max(2, dpr * 2), wh); ctx.fillRect(Math.round(w / 2) - dpr, ys[1], Math.max(2, dpr * 2), wh);
  }

  var api = { computePeaks: computePeaks, drawOverview: drawOverview, drawScroll: drawScroll, drawDual: drawDual, DUAL_VIEW: DUAL_VIEW,
    setQuality: function (q) { quality = q; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Waveform = api;
})(typeof window !== 'undefined' ? window : globalThis);
