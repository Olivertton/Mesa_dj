/* Juegos de oído de la Escuela, récords y su evolución.
 *  - ¿Quién va delante?: dos bombos desfasados; ¿el agudo (deck 2) va delante o detrás? El desfase se ajusta a tu nivel.
 *  - ¿Más rápido o más lento?: el deck 2 va a otro tempo; ¿más rápido o más lento? La diferencia se ajusta a tu nivel.
 *  - Atrapa el 1: frases de 8 compases; pulsa en el 1 de cada frase nueva (el primero lo marca un platillo).
 * Los sonidos salen al master (como el sampler). Los récords y el historial se guardan en el dispositivo. */
(function (root) {
  'use strict';
  var A = null, D = {}, snd = null, out = null, run = null;
  var CHART_COLOR = '#e8760c';   // naranja validado para la superficie oscura

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---------- récords e historial ----------
  var KEY = 'mesadj.records';
  function loadRec() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
  function saveRec(r) { try { localStorage.setItem(KEY, JSON.stringify(r)); } catch (e) { /* sin almacenamiento */ } }
  // k: clave de la medida; v: valor; lower: true si menos es mejor
  function log(k, v, lower) {
    if (v == null || !isFinite(v)) return;
    var r = loadRec();
    r.hist = r.hist || [];
    r.hist.push({ t: Date.now(), k: k, v: Math.round(v * 1000) / 1000 });
    if (r.hist.length > 400) r.hist = r.hist.slice(-400);
    r.best = r.best || {};
    var b = r.best[k];
    var better = b == null || (lower ? v < b : v > b);
    if (better) r.best[k] = v;
    saveRec(r);
    return better;
  }

  // ---------- sonido ----------
  function ensureSound() {
    var ctx = A.audio.ctx;
    if (!ctx || !A.audio.mixer) return false;
    if (snd) return true;
    var d = root.Gen.drums(ctx.sampleRate, 5);
    snd = {};
    Object.keys(d).forEach(function (k) {
      var b = ctx.createBuffer(1, d[k].length, ctx.sampleRate);
      b.getChannelData(0).set(d[k]);
      snd[k] = b;
    });
    out = ctx.createGain(); out.gain.value = 0.8;
    out.connect(A.audio.mixer.samplerInput());
    return true;
  }
  var srcs = [];
  function play(buf, when, gain, rate) {
    var ctx = A.audio.ctx, s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf; if (rate) s.playbackRate.value = rate;
    g.gain.value = gain;
    s.connect(g); g.connect(out);
    s.start(Math.max(ctx.currentTime, when));
    srcs.push(s);
    s.onended = function () { var i = srcs.indexOf(s); if (i >= 0) srcs.splice(i, 1); try { g.disconnect(); } catch (e) { /* nada */ } };
  }
  function stopAll() { srcs.splice(0).forEach(function (s) { try { s.stop(); } catch (e) { /* nada */ } }); }
  // Tiempo de audio que el oído percibe ahora mismo (descuenta la latencia de salida)
  function heardNow() { var c = A.audio.ctx; return c.currentTime - (c.outputLatency || c.baseLatency || 0); }

  var BPM = 150, BEAT = 60 / BPM, DECK2_RATE = 1.7;   // el deck 2 suena más agudo para distinguirlo

  // ---------- pantalla del juego ----------
  function buildOverlay() {
    var m = D.ov = el('div', 'libmgr game'); m.hidden = true;
    var h = el('div', 'lm-head');
    D.gTitle = h.appendChild(el('b', ''));
    D.gRound = h.appendChild(el('span', 'lm-count'));
    D.gScore = h.appendChild(el('span', 'lm-prog'));
    var q = h.appendChild(el('button', 'lm-btn', 'Salir'));
    q.addEventListener('click', quit);
    m.appendChild(h);
    D.gInfo = m.appendChild(el('p', 'g-info'));
    D.gFeed = m.appendChild(el('div', 'g-feed'));
    D.gBtns = m.appendChild(el('div', 'g-btns'));
    D.gEnd = m.appendChild(el('div', 'g-end'));
    document.body.appendChild(m);
  }
  function buttons(list) {
    D.gBtns.textContent = '';
    list.forEach(function (b) {
      var x = D.gBtns.appendChild(el('button', 'g-btn', b[0]));
      x.addEventListener('pointerdown', function (e) { e.preventDefault(); if (root.UI) root.UI.haptic(); b[1](); });
    });
  }
  function open(title, info) {
    if (!ensureSound()) { A.flash('Toca la pantalla para activar el audio y vuelve a intentarlo'); return false; }
    D.ov.hidden = false; D.gEnd.textContent = ''; D.gFeed.textContent = ''; D.gFeed.className = 'g-feed';
    D.gTitle.textContent = title; D.gInfo.textContent = info;
    return true;
  }
  function quit() { stopAll(); if (run && run.timer) clearTimeout(run.timer); run = null; D.ov.hidden = true; renderRecords(); }
  function feed(text, good) { D.gFeed.textContent = text; D.gFeed.className = 'g-feed ' + (good ? 'good' : 'bad'); }
  function finishGame(lines) {
    stopAll();
    D.gBtns.textContent = '';
    D.gEnd.textContent = '';
    lines.forEach(function (l) { D.gEnd.appendChild(el('div', l[1] ? 'g-rec' : '', l[0])); });
    var again = D.gEnd.appendChild(el('button', 'lm-btn acc', 'Otra vez'));
    var g = run.game; run = null;
    again.addEventListener('click', function () { GAMES[g].start(); });
  }

  // ---------- juego 1: ¿quién va delante? ----------
  function gameAhead() {
    if (!open('¿Quién va delante?', 'Suenan dos bombos casi a la vez: el grave es el deck 1 y el agudo el deck 2. ¿El agudo va DELANTE (llega antes) o DETRÁS? Cuanto más aciertes, más pequeño será el desfase.')) return;
    run = { game: 0, round: 0, rounds: 10, off: 0.06, pts: 0, best: null, streak: 0 };
    nextAhead();
  }
  function nextAhead() {
    var r = run;
    if (r.round >= r.rounds) {
      var rec = r.best != null && log('earA', r.best * 1000, true);
      log('earApts', r.pts, false);
      finishGame([['Puntos: ' + r.pts], [r.best != null ? 'Tu oído distingue desfases de ' + Math.round(r.best * 1000) + ' ms' : 'Sin aciertos esta vez: repite con calma'],
        [rec ? '¡Nuevo récord!' : '', true], ['En una mezcla real, por debajo de ~10 ms ya suena como un solo bombo.']]);
      return;
    }
    r.round++; r.ahead = Math.random() < 0.5; r.answered = false;
    D.gRound.textContent = 'Ronda ' + r.round + '/' + r.rounds + ' · desfase ' + Math.round(r.off * 1000) + ' ms';
    D.gScore.textContent = r.pts + ' puntos';
    stopAll();
    var t0 = A.audio.ctx.currentTime + 0.25;
    for (var k = 0; k < 48; k++) {
      var t = t0 + k * BEAT;
      play(snd.kick, t, 0.75);
      play(snd.kick, t + (r.ahead ? -r.off : r.off), 0.5, DECK2_RATE);
      play(snd.hat, t + BEAT / 2, 0.25);
    }
    buttons([['◄ DELANTE', function () { answerAhead(true); }], ['DETRÁS ►', function () { answerAhead(false); }]]);
  }
  function answerAhead(ahead) {
    var r = run;
    if (!r || r.answered) return;
    r.answered = true;
    var ok = ahead === r.ahead, ms = Math.round(r.off * 1000);
    if (ok) {
      r.streak++;
      var p = Math.round((10 + 600 / ms) * (1 + 0.25 * (r.streak - 1)));
      r.pts += p;
      if (r.best == null || r.off < r.best) r.best = r.off;
      feed('¡Bien! Iba ' + (r.ahead ? 'delante' : 'detrás') + ' ' + ms + ' ms · +' + p + (r.streak > 1 ? ' (racha ×' + r.streak + ')' : ''), true);
      r.off = Math.max(0.004, r.off * 0.7);
    } else {
      r.streak = 0;
      feed('No: iba ' + (r.ahead ? 'DELANTE' : 'DETRÁS') + ' (' + ms + ' ms). Bajamos la dificultad.', false);
      r.off = Math.min(0.12, r.off * 1.5);
    }
    stopAll();
    r.timer = setTimeout(function () { if (run === r) nextAhead(); }, 1300);
  }

  // ---------- juego 2: ¿más rápido o más lento? ----------
  function gameTempo() {
    if (!open('¿Más rápido o más lento?', 'Los dos bombos empiezan juntos, pero el agudo (deck 2) va a otro tempo y se va separando. ¿Va más RÁPIDO (se adelanta) o más LENTO (se queda atrás)? La diferencia se irá reduciendo.')) return;
    run = { game: 1, round: 0, rounds: 10, d: 0.03, pts: 0, best: null, streak: 0 };
    nextTempo();
  }
  function nextTempo() {
    var r = run;
    if (r.round >= r.rounds) {
      var rec = r.best != null && log('earB', r.best * 100, true);
      log('earBpts', r.pts, false);
      finishGame([['Puntos: ' + r.pts], [r.best != null ? 'Detectas diferencias de tempo del ' + (r.best * 100).toFixed(2) + ' % (' + (r.best * BPM).toFixed(2) + ' BPM a ' + BPM + ')' : 'Sin aciertos esta vez: repite con calma'],
        [rec ? '¡Nuevo récord!' : '', true], ['Con la mesa real, notar diferencias de 0,1–0,2 BPM es lo que te deja cuadrar sin SYNC.']]);
      return;
    }
    r.round++; r.fast = Math.random() < 0.5; r.answered = false;
    D.gRound.textContent = 'Ronda ' + r.round + '/' + r.rounds + ' · diferencia ' + (r.d * BPM).toFixed(2) + ' BPM';
    D.gScore.textContent = r.pts + ' puntos';
    stopAll();
    var t0 = A.audio.ctx.currentTime + 0.25, b2 = BEAT / (1 + (r.fast ? r.d : -r.d));
    for (var k = 0; k < 48; k++) {
      play(snd.kick, t0 + k * BEAT, 0.75);
      play(snd.hat, t0 + k * BEAT + BEAT / 2, 0.25);
      play(snd.kick, t0 + k * b2, 0.5, DECK2_RATE);
    }
    buttons([['MÁS LENTO', function () { answerTempo(false); }], ['MÁS RÁPIDO', function () { answerTempo(true); }]]);
  }
  function answerTempo(fast) {
    var r = run;
    if (!r || r.answered) return;
    r.answered = true;
    var ok = fast === r.fast, bpm = (r.d * BPM).toFixed(2);
    if (ok) {
      r.streak++;
      var p = Math.round((10 + 6 / (r.d * 100)) * (1 + 0.25 * (r.streak - 1)));
      r.pts += p;
      if (r.best == null || r.d < r.best) r.best = r.d;
      feed('¡Bien! Iba más ' + (r.fast ? 'rápido' : 'lento') + ' (' + bpm + ' BPM) · +' + p + (r.streak > 1 ? ' (racha ×' + r.streak + ')' : ''), true);
      r.d = Math.max(0.001, r.d * 0.7);
    } else {
      r.streak = 0;
      feed('No: iba más ' + (r.fast ? 'RÁPIDO' : 'LENTO') + ' (' + bpm + ' BPM). Bajamos la dificultad.', false);
      r.d = Math.min(0.06, r.d * 1.5);
    }
    stopAll();
    r.timer = setTimeout(function () { if (run === r) nextTempo(); }, 1300);
  }

  // ---------- juego 3: atrapa el 1 ----------
  var PHRASE = 32;            // pulsos por frase (8 compases)
  function gameOne() {
    if (!open('Atrapa el 1', 'Frases de 8 compases. El platillo marca el primer 1; luego cuenta tú y pulsa ¡EL 1! justo cuando empiece cada frase nueva (algo cambia en cada una). Sin contador: solo oído.')) return;
    var r = run = { game: 2, pts: 0, streak: 0, hits: [], phrases: 6, claimed: {} };
    stopAll();
    var t0 = A.audio.ctx.currentTime + 0.4;
    r.t0 = t0;
    // capas por frase: cada frase nueva cambia algo, como en un tema real
    var L = [
      { kick: 1, hat: 1 }, { kick: 1, hat: 1, clap: 1 }, { kick: 1, ohat: 1, clap: 1, ride: 1 },
      { hat: 1, clap: 1 }, { kick: 1, hat: 1, ohat: 1, clap: 1, ride: 1 }, { kick: 1, ride: 1 }
    ];
    for (var p = 0; p < r.phrases; p++) {
      for (var k = 0; k < PHRASE; k++) {
        var t = t0 + (p * PHRASE + k) * BEAT, l = L[p];
        if (l.kick) play(snd.kick, t, 0.75);
        if (l.hat) play(snd.hat, t + BEAT / 2, 0.22);
        if (l.ohat) play(snd.ohat, t + BEAT / 2, 0.22);
        if (l.clap && k % 2 === 1) play(snd.clap, t, 0.4);
        if (l.ride) play(snd.ride, t + BEAT / 2, 0.14);
      }
    }
    play(snd.crash, t0, 0.5);
    D.gRound.textContent = '5 frases que atrapar';
    D.gScore.textContent = '0 puntos';
    buttons([['¡EL 1!', tapOne]]);
    r.timer = setTimeout(function () { if (run === r) endOne(); }, (r.phrases * PHRASE * BEAT + 1.2) * 1000);
  }
  function tapOne() {
    var r = run;
    if (!r || r.game !== 2) return;
    var t = heardNow(), x = (t - r.t0) / BEAT / PHRASE, p = Math.round(x);
    var off = (x - p) * PHRASE;                                  // en pulsos
    if (p < 1 || p >= r.phrases || Math.abs(off) > 2 || r.claimed[p]) { feed('Fuera de tiempo: espera al 1 de la siguiente frase', false); r.streak = 0; return; }
    r.claimed[p] = true;
    var a = Math.abs(off), pts, msg;
    if (a <= 0.125) { pts = 100; msg = '¡Perfecto!'; } else if (a <= 0.25) { pts = 60; msg = '¡Bien!'; } else if (a <= 0.5) { pts = 30; msg = 'Cerca'; } else { pts = 0; msg = 'Fallo'; }
    r.streak = pts >= 60 ? r.streak + 1 : 0;
    var tot = Math.round(pts * (1 + 0.5 * Math.max(0, r.streak - 1)));
    r.pts += tot; r.hits.push(off);
    feed(msg + ' · ' + (a < 0.06 ? 'clavado' : a.toFixed(2) + ' pulsos ' + (off < 0 ? 'antes' : 'tarde')) + ' · +' + tot + (r.streak > 1 ? ' (racha ×' + r.streak + ')' : ''), pts >= 60);
    D.gScore.textContent = r.pts + ' puntos';
    D.gRound.textContent = (r.phrases - 1 - Object.keys(r.claimed).length) + ' frases por atrapar';
  }
  function endOne() {
    var r = run, n = r.hits.length;
    var avg = n ? r.hits.reduce(function (s, x) { return s + Math.abs(x); }, 0) / n : null;
    var rec = log('one', r.pts, false);
    if (avg != null) log('oneAvg', avg, true);
    finishGame([['Puntos: ' + r.pts + ' · ' + n + '/5 frases'], [avg != null ? 'Precisión media: ' + avg.toFixed(2) + ' pulsos' : 'No atrapaste ninguna: cuenta 1-2-3-4 por compás y 8 compases'],
      [rec ? '¡Nuevo récord!' : '', true], ['Si siempre llegas tarde, puede ser el retardo del audio (sobre todo con Bluetooth): usa auriculares con cable.']]);
  }

  var GAMES = [
    { title: '¿Quién va delante?', desc: 'Oído para el desfase entre bombos. La base para cuadrar sin SYNC.', start: gameAhead },
    { title: '¿Más rápido o más lento?', desc: 'Oído para el tempo: ¿el deck 2 se adelanta o se queda atrás?', start: gameTempo },
    { title: 'Atrapa el 1', desc: 'Cuenta frases de 8 compases y pulsa en el 1 de cada una, de oído.', start: gameOne }
  ];

  // ---------- tarjetas en la ventana de la Escuela ----------
  function buildCards(container) {
    var g = container.appendChild(el('div', 'sc-card'));
    g.appendChild(el('h3', '', 'Juegos de oído'));
    g.appendChild(el('p', '', 'Partidas de 1–2 minutos. La dificultad se ajusta a cómo lo hagas; las rachas de aciertos suman más.'));
    GAMES.forEach(function (G) {
      var it = g.appendChild(el('div', 'sc-lesson'));
      var tx = it.appendChild(el('div', ''));
      tx.appendChild(el('b', '', G.title));
      tx.appendChild(el('p', '', G.desc));
      var b = it.appendChild(el('button', 'lm-btn acc', 'Jugar'));
      b.addEventListener('click', function () { G.start(); });
    });
    var r = D.recCard = container.appendChild(el('div', 'sc-card'));
    r.appendChild(el('h3', '', 'Tus récords'));
    D.recList = r.appendChild(el('div', 'rec-list'));
    D.tabs = r.appendChild(el('div', 'rec-tabs'));
    D.chart = r.appendChild(el('canvas', 'rec-chart'));
    D.chartNote = r.appendChild(el('small', 'rec-note'));
    D.chart.addEventListener('pointerdown', chartTip);
    D.chart.addEventListener('pointermove', chartTip);
  }

  var METRICS = [
    { k: 'earA', name: 'Delante/detrás', unit: 'ms', lower: true, f: function (v) { return Math.round(v) + ' ms'; } },
    { k: 'earB', name: 'Tempo', unit: '%', lower: true, f: function (v) { return v.toFixed(2) + ' %'; } },
    { k: 'one', name: 'Atrapa el 1', unit: 'puntos', lower: false, f: function (v) { return Math.round(v) + ' pts'; } },
    { k: 'crowd', name: '¡El público pide!', unit: 'puntos', lower: false, f: function (v) { return Math.round(v) + ' pts'; } },
    { k: 'set', name: 'Modo set', unit: 'puntos', lower: false, f: function (v) { return Math.round(v) + ' pts'; } },
    { k: 'drift', name: 'Cuadre en mezclas', unit: 'ms', lower: true, f: function (v) { return Math.round(v) + ' ms'; } },
    { k: 'entry', name: 'Entrada en el 1', unit: 'pulsos', lower: true, f: function (v) { return v.toFixed(2) + ' pulsos'; } }
  ];
  var tab = 0, pts = [];

  function renderRecords() {
    if (!D.recList) return;
    var rec = loadRec(), best = rec.best || {}, hist = rec.hist || [];
    D.recList.textContent = '';
    METRICS.forEach(function (m) {
      var row = D.recList.appendChild(el('div', 'rec-row'));
      row.appendChild(el('span', '', m.name));
      row.appendChild(el('b', '', best[m.k] != null ? m.f(best[m.k]) : '—'));
    });
    D.tabs.textContent = '';
    METRICS.forEach(function (m, i) {
      var b = D.tabs.appendChild(el('button', 'rec-tab' + (i === tab ? ' on' : ''), m.name));
      b.addEventListener('click', function () { tab = i; renderRecords(); });
    });
    drawChart(hist.filter(function (h) { return h.k === METRICS[tab].k; }).slice(-20));
  }

  // Línea de las últimas 20 partidas de la medida elegida (una sola serie: sin leyenda).
  function drawChart(data) {
    var c = D.chart, dpr = window.devicePixelRatio || 1, m = METRICS[tab];
    var w = Math.max(1, c.clientWidth), h = Math.max(1, c.clientHeight);
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    var g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    pts = [];
    var css = getComputedStyle(document.documentElement);
    var dim = css.getPropertyValue('--dim').trim() || '#7b8294', line = css.getPropertyValue('--line').trim() || '#2c303a';
    var surf = css.getPropertyValue('--plate').trim() || '#14161b', txt = css.getPropertyValue('--txt').trim() || '#c9ced9';
    g.font = '11px system-ui, sans-serif';
    if (data.length < 2) {
      g.fillStyle = dim; g.textAlign = 'center';
      g.fillText(data.length ? 'Juega otra vez para ver tu evolución' : 'Aún no hay partidas de esta medida', w / 2, h / 2);
      D.chartNote.textContent = '';
      return;
    }
    var vs = data.map(function (d) { return d.v; }), lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
    if (hi - lo < 1e-9) { hi += 1; lo = Math.max(0, lo - 1); }
    var padL = 44, padR = 12, padT = 10, padB = 18, pw = w - padL - padR, ph = h - padT - padB;
    function X(i) { return padL + (data.length === 1 ? pw / 2 : i / (data.length - 1) * pw); }
    function Y(v) { return padT + (1 - (v - lo) / (hi - lo)) * ph; }
    // rejilla recesiva y eje
    g.strokeStyle = line; g.lineWidth = 1; g.fillStyle = dim; g.textAlign = 'right'; g.textBaseline = 'middle';
    [lo, (lo + hi) / 2, hi].forEach(function (v) {
      var y = Math.round(Y(v)) + 0.5;
      g.beginPath(); g.moveTo(padL, y); g.lineTo(w - padR, y); g.stroke();
      g.fillText(m.f(v), padL - 6, y);
    });
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText('← antes', padL, h - 4);
    g.textAlign = 'right'; g.fillText('ahora →', w - padR, h - 4);
    // línea de 2 px
    g.strokeStyle = CHART_COLOR; g.lineWidth = 2; g.lineJoin = 'round';
    g.beginPath();
    data.forEach(function (d, i) { var x = X(i), y = Y(d.v); if (i) g.lineTo(x, y); else g.moveTo(x, y); pts.push({ x: x, y: y, d: d }); });
    g.stroke();
    // puntos de 8 px con anillo del color de la superficie
    pts.forEach(function (p) {
      g.beginPath(); g.arc(p.x, p.y, 4, 0, Math.PI * 2);
      g.fillStyle = CHART_COLOR; g.fill(); g.lineWidth = 2; g.strokeStyle = surf; g.stroke();
    });
    // etiqueta solo en el último valor
    var last = pts[pts.length - 1];
    g.fillStyle = txt; g.textAlign = 'right'; g.font = '600 11px system-ui, sans-serif';
    g.fillText(m.f(last.d.v), last.x - 6, last.y - 8 < 10 ? last.y + 16 : last.y - 8);
    var first = vs[0], now = vs[vs.length - 1], better = m.lower ? now < first : now > first;
    D.chartNote.textContent = 'Últimas ' + data.length + ' partidas · ' + (m.lower ? 'más bajo es mejor' : 'más alto es mejor') +
      ' · ' + (now === first ? 'igual que al principio' : better ? 'mejor que al principio' : 'peor que al principio') + '. Toca un punto para ver su valor.';
  }

  function chartTip(e) {
    if (!pts.length) return;
    var r = D.chart.getBoundingClientRect(), x = e.clientX - r.left, best = null, bd = 1e9;
    pts.forEach(function (p) { var d = Math.abs(p.x - x); if (d < bd) { bd = d; best = p; } });
    if (!best || bd > 30) return;
    var dt = new Date(best.d.t);
    if (root.UI) root.UI.showTip(D.chart, METRICS[tab].f(best.d.v) + ' · ' + dt.getDate() + '/' + (dt.getMonth() + 1) + ' ' + dt.getHours() + ':' + ('0' + dt.getMinutes()).slice(-2));
  }

  root.Games = {
    init: function (api, container) { A = api; buildOverlay(); buildCards(container); renderRecords(); },
    log: log,
    refresh: renderRecords,
    _games: GAMES,
    _state: function () { return run; }
  };
})(window);
