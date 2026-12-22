/* Juegos de oído de la Escuela, récords y su evolución.
 *  - ¿Quién va delante?: dos bombos desfasados; ¿el agudo (deck 2) va delante o detrás? El desfase se ajusta a tu nivel.
 *  - ¿Más rápido o más lento?: el deck 2 va a otro tempo; ¿más rápido o más lento? La diferencia se ajusta a tu nivel.
 *  - Atrapa el 1: frases de 8 compases; pulsa en el 1 de cada frase nueva (el primero lo marca un platillo).
 * Los sonidos salen al master (como el sampler). Los récords y el historial se guardan en el dispositivo. */
(function (root) {
  'use strict';
  var A = null, D = {}, snd = null, out = null, run = null;
  var CHART_COLOR = '#8fb8ff';   // azul claro: se lee bien sobre la superficie oscura con cualquier color de acento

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
    var sr = ctx.sampleRate;
    function mk(len, f) { var b = ctx.createBuffer(1, Math.floor(len * sr), sr), d = b.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = f(i / sr); return b; }
    snd.bass = mk(0.2, function (t) { return Math.sin(2 * Math.PI * 55 * t) * Math.min(1, t / 0.005) * Math.exp(-t * 10) * 0.9; });
    snd.stab = mk(0.3, function (t) {
      var x = 0; [220, 277.2, 329.6, 440].forEach(function (f) { var p = f * t; x += 2 * (p - Math.floor(p)) - 1; });
      return Math.tanh(x * 0.5) * Math.exp(-t * 9) * 0.5;
    });
    out = ctx.createGain(); out.gain.value = 0.8;
    out.connect(A.audio.mixer.samplerInput());
    return true;
  }
  var srcs = [];
  function play(buf, when, gain, rate, dest) {
    var ctx = A.audio.ctx, s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf; if (rate) s.playbackRate.value = rate;
    g.gain.value = gain;
    s.connect(g); g.connect(dest || out);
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
    D.gOpts = m.appendChild(el('div', 'g-opts'));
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
  // Pantalla de inicio de cada juego: explicación, opciones y EMPEZAR (con cuenta atrás 3, 2, 1).
  var tok = 0;
  function intro(title, info, opts, go) {
    if (!ensureSound()) { A.flash('Toca la pantalla para activar el audio y vuelve a intentarlo'); return; }
    stopAll(); if (run && run.timer) clearTimeout(run.timer); run = null; tok++;
    D.ov.hidden = false; D.gEnd.textContent = ''; D.gFeed.textContent = ''; D.gFeed.className = 'g-feed';
    D.gTitle.textContent = title; D.gInfo.textContent = info; D.gRound.textContent = ''; D.gScore.textContent = '';
    D.gOpts.textContent = '';
    if (opts) opts(D.gOpts);
    buttons([['EMPEZAR', function () { stopAll(); D.gOpts.textContent = ''; countdown(go); }]]);
  }
  function countdown(go) {
    var t = ++tok, n = 3;
    D.gBtns.textContent = '';
    D.gFeed.className = 'g-feed big'; D.gFeed.textContent = '3';
    var iv = setInterval(function () {
      if (t !== tok) { clearInterval(iv); return; }
      n--;
      if (n > 0) { D.gFeed.textContent = String(n); return; }
      clearInterval(iv);
      D.gFeed.textContent = '¡YA!';
      setTimeout(function () { if (t !== tok) return; D.gFeed.textContent = ''; D.gFeed.className = 'g-feed'; go(); }, 400);
    }, 700);
  }
  function quit() { tok++; stopAll(); if (run && run.timer) clearTimeout(run.timer); run = null; D.ov.hidden = true; renderRecords(); }

  // Selector de nivel (se recuerda)
  function levelPicker(box, levels, key, def) {
    var cur = loadOpt(key, def), row = box.appendChild(el('div', 'g-lv'));
    row.appendChild(el('span', '', 'Nivel:'));
    Object.keys(levels).forEach(function (k) {
      var b = row.appendChild(el('button', 'rec-tab' + (k === cur ? ' on' : ''), levels[k].label));
      b.addEventListener('click', function () { saveOpt(key, k); [].forEach.call(row.querySelectorAll('button'), function (x) { x.classList.remove('on'); }); b.classList.add('on'); });
    });
  }
  function loadOpt(k, d) { try { return localStorage.getItem('mesadj.' + k) || d; } catch (e) { return d; } }
  function saveOpt(k, v) { try { localStorage.setItem('mesadj.' + k, v); } catch (e) { /* nada */ } }
  function feed(text, good) { D.gFeed.textContent = text; D.gFeed.className = 'g-feed ' + (good ? 'good' : 'bad'); }
  function finishGame(lines) {
    stopAll();
    D.gBtns.textContent = '';
    D.gEnd.textContent = '';
    lines.forEach(function (l) { D.gEnd.appendChild(el('div', l[1] ? 'g-rec' : '', l[0])); });
    var again = D.gEnd.appendChild(el('button', 'lm-btn acc', 'Otra vez'));
    var g = run.game; run = null;
    again.addEventListener('click', function () { GAMES.filter(function (x) { return x.id === g; })[0].start(); });
  }

  // ---------- juego 1: ¿quién va delante? ----------
  // Por debajo de ~20 ms casi nadie distingue QUÉ golpe va primero: los mínimos se quedan ahí (antes bajaban a 2-4 ms y era adivinar).
  var LV_A = { easy: { label: 'Fácil', start: 0.12, min: 0.025 }, normal: { label: 'Normal', start: 0.08, min: 0.02 }, hard: { label: 'Difícil', start: 0.05, min: 0.015 } };
  function gameAhead() {
    intro('¿Quién va delante?', 'Suenan dos bombos casi a la vez: el grave es el deck 1 y el agudo el deck 2. ¿El agudo va DELANTE (suena justo antes del grave) o DETRÁS (justo después)? Con dos aciertos seguidos el desfase se hace más pequeño; con un fallo, más grande. Así el juego busca TU límite (lo normal es acertar unas 7 de cada 10). En la mesa real no hace falta saber cuál va delante: empujas un poco con el jog y, si empeora, al otro lado. Aquí entrenas el oído, no tu nota.',
      function (box) {
        levelPicker(box, LV_A, 'earAlvl', 'easy');
        var ex = box.appendChild(el('button', 'lm-btn', '▶ Escuchar ejemplo'));
        ex.addEventListener('click', exampleAhead);
      },
      function () {
        var lv = LV_A[loadOpt('earAlvl', 'easy')] || LV_A.easy;
        run = { game: 'ahead', round: 0, rounds: 14, off: lv.start, min: lv.min, pts: 0, best: null, streak: 0, up: 0, rev: [], dir: 0, hist: [] };
        nextAhead();
      });
  }
  // Ejemplo exagerado: 8 pulsos con el agudo DELANTE y 8 con el agudo DETRÁS, con el texto de lo que suena.
  function exampleAhead() {
    stopAll();
    var t0 = A.audio.ctx.currentTime + 0.2, off = 0.14, t = tok;
    for (var k = 0; k < 16; k++) {
      var tt = t0 + k * BEAT;
      play(snd.kick, tt, 0.75);
      play(snd.kick, tt + (k < 8 ? -off : off), 0.5, DECK2_RATE);
    }
    D.gFeed.className = 'g-feed good'; D.gFeed.textContent = 'Ejemplo 1: el agudo va DELANTE (tak-pum, tak-pum)';
    setTimeout(function () { if (t === tok) D.gFeed.textContent = 'Ejemplo 2: el agudo va DETRÁS (pum-tak, pum-tak)'; }, (0.2 + 8 * BEAT) * 1000);
    setTimeout(function () { if (t === tok) { D.gFeed.textContent = 'Cuando quieras, EMPEZAR'; D.gFeed.className = 'g-feed'; } }, (0.2 + 16 * BEAT) * 1000);
  }
  function nextAhead() {
    var r = run;
    if (r.round >= r.rounds) {
      // umbral estimado: media de los desfases donde cambiaste de racha (acierto↔fallo); si no hubo, media de los últimos 4
      var pool = r.rev.length >= 2 ? r.rev.slice(-4) : r.hist.slice(-4);
      var thr = pool.length ? pool.reduce(function (a, b) { return a + b; }, 0) / pool.length : null;
      var rec = thr != null && log('earA', thr * 1000, true);
      var lvName = (LV_A[loadOpt('earAlvl', 'easy')] || LV_A.easy).label;
      log('earApts', r.pts, false);
      finishGame([['Puntos: ' + r.pts], [thr != null ? 'Tu umbral estimado: ~' + Math.round(thr * 1000) + ' ms (por encima de eso distingues cuál va delante)' : 'Repite con calma'],
        [rec ? '¡Nuevo récord!' : '', true], ['Nivel: ' + lvName + '. Para mezclar no necesitas bajar de ~30 ms: por debajo, en la mesa se oye como un solo bombo "gordo".' + (thr != null && thr * 1000 < 40 && lvName === 'Fácil' ? ' ¡Prueba el nivel Normal!' : '')]]);
      return;
    }
    r.round++; r.ahead = Math.random() < 0.5; r.answered = false;
    if (r.round === 1) r.off = Math.max(r.off, 0.1);   // calentamiento: la primera ronda siempre bien clara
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
      r.hist.push(r.off);
      r.up++;
      var harder = r.up >= 2;                                   // dos aciertos seguidos: más difícil
      feed('¡Bien! Iba ' + (r.ahead ? 'delante' : 'detrás') + ' ' + ms + ' ms · +' + p + (harder ? ' · ahora más fino' : ''), true);
      if (harder) { if (r.dir > 0) r.rev.push(r.off); r.dir = -1; r.up = 0; r.off = Math.max(r.min, r.off * 0.8); }
    } else {
      r.streak = 0; r.up = 0;
      r.hist.push(r.off);
      if (r.dir < 0) r.rev.push(r.off);
      r.dir = 1;
      feed('No: iba ' + (r.ahead ? 'DELANTE' : 'DETRÁS') + ' (' + ms + ' ms). Te lo pongo un poco más claro.', false);
      r.off = Math.min(0.15, r.off * 1.25);
    }
    stopAll();
    r.timer = setTimeout(function () { if (run === r) nextAhead(); }, 1300);
  }

  // ---------- juego 2: ¿más rápido o más lento? ----------
  function gameTempo() {
    intro('¿Más rápido o más lento?', 'Los dos bombos empiezan juntos, pero el agudo (deck 2) va a otro tempo y se va separando poco a poco. ¿Va más RÁPIDO (cada vez llega antes) o más LENTO (cada vez llega después)? La diferencia se irá reduciendo.', null, function () {
      run = { game: 'tempo', round: 0, rounds: 10, d: 0.03, pts: 0, best: null, streak: 0 };
      nextTempo();
    });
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
    intro('Atrapa el 1', 'Frases de 8 compases (8 × 4 pulsos). El platillo marca el primer 1; después cuenta tú (1-2-3-4, 2-2-3-4…) y pulsa ¡EL 1! justo cuando empiece cada frase nueva: en cada una cambia algo (entran palmas, se van los charles…). Sin contador: solo oído.', null, startOne);
  }
  function startOne() {
    var r = run = { game: 'one', pts: 0, streak: 0, hits: [], phrases: 6, claimed: {} };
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
    if (!r || r.game !== 'one') return;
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

  // ---------- juego: ¿cuadrados o no? ----------
  function gameSync() {
    intro('¿Cuadrados o no?', 'El primer paso para cuadrar a oído: suenan dos bombos (grave y agudo). A veces caen exactamente a la vez (CUADRADOS: suena un solo golpe) y a veces uno va un poco movido (DESCUADRADOS: suena doble, "pa-pam"). ¿Cuál es? Con dos aciertos seguidos el desfase se hace más pequeño. Ojo: contestar siempre DESCUADRADOS no sirve, las rondas cuadradas también cuentan.', null, function () {
      run = { game: 'sync', round: 0, rounds: 14, off: 0.05, pts: 0, best: null, streak: 0, up: 0, fa: 0, nSync: 0, hist: [] };
      nextSync();
    });
  }
  function nextSync() {
    var r = run;
    if (r.round >= r.rounds) {
      // Solo cuenta si no contestas "descuadrados" a todo: las rondas cuadradas sirven de control.
      var faRate = r.nSync ? r.fa / r.nSync : 0, pool = r.hist.slice(-4);
      var thr = pool.length ? pool.reduce(function (a, b) { return a + b; }, 0) / pool.length : null;
      var valid = thr != null && faRate <= 0.34;
      var rec = valid && log('earC', thr * 1000, true);
      finishGame([['Puntos: ' + r.pts], [valid ? 'Notas descuadres de ~' + Math.round(thr * 1000) + ' ms' : (thr != null ? 'Dijiste "descuadrados" en ' + r.fa + ' de ' + r.nSync + ' rondas que estaban cuadradas: así no se puede medir tu oído. Contesta solo lo que oigas.' : 'Repite con calma')],
        [rec ? '¡Nuevo récord!' : '', true], ['Cuando lo tengas fácil, pasa a "¿Quién va delante?": además de notar el descuadre, sabrás hacia dónde corregir.']]);
      return;
    }
    r.round++; r.sync = Math.random() < 0.5; r.sign = Math.random() < 0.5 ? -1 : 1; r.answered = false;
    D.gRound.textContent = 'Ronda ' + r.round + '/' + r.rounds + ' · desfase en juego ' + Math.round(r.off * 1000) + ' ms';
    D.gScore.textContent = r.pts + ' puntos';
    stopAll();
    var t0 = A.audio.ctx.currentTime + 0.25, d = r.sync ? 0 : r.sign * r.off;
    for (var k = 0; k < 40; k++) {
      var t = t0 + k * BEAT;
      play(snd.kick, t, 0.75);
      play(snd.kick, t + d, 0.5, DECK2_RATE);
      play(snd.hat, t + BEAT / 2, 0.22);
    }
    buttons([['CUADRADOS', function () { answerSync(true); }], ['DESCUADRADOS', function () { answerSync(false); }]]);
  }
  function answerSync(sync) {
    var r = run;
    if (!r || r.answered) return;
    r.answered = true;
    var ok = sync === r.sync, ms = Math.round(r.off * 1000);
    if (r.sync) r.nSync++; else r.hist.push(r.off);
    if (ok) {
      r.streak++;
      var p = Math.round((r.sync ? 20 : 10 + 400 / ms) * (1 + 0.25 * (r.streak - 1)));
      r.pts += p;
      if (!r.sync) { if (r.best == null || r.off < r.best) r.best = r.off; if (++r.up >= 2) { r.up = 0; r.off = Math.max(0.006, r.off * 0.8); } }
      feed('¡Bien! ' + (r.sync ? 'Estaban cuadrados' : 'Estaban descuadrados ' + ms + ' ms') + ' · +' + p, true);
    } else {
      r.streak = 0; r.up = 0;
      if (r.sync) r.fa++;                                       // falsa alarma: también lo pone más fácil
      feed('No: ' + (r.sync ? 'estaban CUADRADOS (un solo golpe)' : 'estaban DESCUADRADOS ' + ms + ' ms (suena doble)') + '.', false);
      r.off = Math.min(0.1, r.off * 1.25);
    }
    stopAll();
    r.timer = setTimeout(function () { if (run === r) nextSync(); }, 1300);
  }

  // ---------- juego: ¿qué banda falta? ----------
  function gameBand() {
    intro('¿Qué banda falta?', 'Oído para la EQ. Suena un ritmo completo 4 compases y luego, otros 4 compases, con una banda quitada: GRAVES (bombo y bajo), MEDIOS (palmas y acorde) o AGUDOS (charles y ride). ¿Cuál falta? Si aciertas, cada vez se quita menos.', null, function () {
      run = { game: 'band', round: 0, rounds: 8, cut: 30, pts: 0, best: null, streak: 0 };
      var ctx = A.audio.ctx;
      run.bus = ctx.createGain();
      run.f = { low: ctx.createBiquadFilter(), mid: ctx.createBiquadFilter(), hi: ctx.createBiquadFilter() };
      run.f.low.type = 'lowshelf'; run.f.low.frequency.value = 250;
      run.f.mid.type = 'peaking'; run.f.mid.frequency.value = 1000; run.f.mid.Q.value = 0.7;
      run.f.hi.type = 'highshelf'; run.f.hi.frequency.value = 3000;
      run.bus.connect(run.f.low); run.f.low.connect(run.f.mid); run.f.mid.connect(run.f.hi); run.f.hi.connect(out);
      nextBand();
    });
  }
  var BANDS = [['low', 'GRAVES'], ['mid', 'MEDIOS'], ['hi', 'AGUDOS']];
  function nextBand() {
    var r = run;
    if (r.round >= r.rounds) {
      var rec = r.best != null && log('earD', r.best, true);
      try { r.bus.disconnect(); r.f.hi.disconnect(); } catch (e) { /* nada */ }
      finishGame([['Puntos: ' + r.pts], [r.best != null ? 'Distingues bandas quitadas solo ' + Math.round(r.best) + ' dB' : 'Sin aciertos esta vez: repite con calma'],
        [rec ? '¡Nuevo récord!' : '', true], ['Con la EQ de la mesa, quitar unos 6–10 dB ya cambia mucho el sonido: no hace falta llevar siempre el knob al mínimo.']]);
      return;
    }
    r.round++; r.band = BANDS[Math.floor(Math.random() * 3)]; r.answered = false;
    D.gRound.textContent = 'Ronda ' + r.round + '/' + r.rounds + ' · se quitan ' + Math.round(r.cut) + ' dB';
    D.gScore.textContent = r.pts + ' puntos';
    playBand();
    buttons([['GRAVES', function () { answerBand('low'); }], ['MEDIOS', function () { answerBand('mid'); }], ['AGUDOS', function () { answerBand('hi'); }], ['↻ Otra vez', function () { playBand(); }]]);
  }
  function playBand() {
    var r = run, ctx = A.audio.ctx, t0 = ctx.currentTime + 0.25, tB = t0 + 16 * BEAT, bus = r.bus;
    stopAll();
    ['low', 'mid', 'hi'].forEach(function (b) {
      var g = r.f[b].gain; g.cancelScheduledValues(0); g.setValueAtTime(0, ctx.currentTime);
      if (b === r.band[0]) g.setValueAtTime(-r.cut, tB);
    });
    for (var k = 0; k < 32; k++) {
      var t = t0 + k * BEAT;
      play(snd.kick, t, 0.7, 0, bus);
      play(snd.bass, t + BEAT / 2, 0.6, 0, bus);
      for (var q = 0; q < 4; q++) play(snd.hat, t + q * BEAT / 4, q % 2 ? 0.16 : 0.1, 0, bus);
      if (k % 2 === 1) play(snd.clap, t, 0.35, 0, bus);
      if (k % 4 === 2) play(snd.stab, t + BEAT / 2, 0.45, 0, bus);
      play(snd.ride, t + BEAT / 2, 0.12, 0, bus);
    }
    D.gFeed.className = 'g-feed'; D.gFeed.textContent = 'Primero completo…';
    var tk = tok;
    setTimeout(function () { if (tk === tok && run === r && !r.answered) D.gFeed.textContent = '…y ahora con una banda quitada. ¿Cuál falta?'; }, (0.25 + 16 * BEAT) * 1000);
  }
  function answerBand(b) {
    var r = run;
    if (!r || r.answered) return;
    r.answered = true;
    var ok = b === r.band[0], db = Math.round(r.cut);
    if (ok) {
      r.streak++;
      var p = Math.round((10 + 300 / db) * (1 + 0.25 * (r.streak - 1)));
      r.pts += p;
      if (r.best == null || r.cut < r.best) r.best = r.cut;
      feed('¡Bien! Faltaban los ' + r.band[1] + ' (−' + db + ' dB) · +' + p, true);
      r.cut = Math.max(3, r.cut * 0.72);
    } else {
      r.streak = 0;
      feed('No: faltaban los ' + r.band[1] + ' (−' + db + ' dB).', false);
      r.cut = Math.min(30, r.cut * 1.35);
    }
    stopAll();
    r.timer = setTimeout(function () { if (run === r) nextBand(); }, 1500);
  }

  var GAMES = [
    { id: 'sync', title: '¿Cuadrados o no?', desc: 'El más fácil: ¿los dos bombos caen juntos o suenan doble? Empieza por aquí.', start: gameSync },
    { id: 'ahead', title: '¿Quién va delante?', desc: 'Oído para el desfase y hacia dónde corregir. Con niveles y un ejemplo para escuchar.', start: gameAhead },
    { id: 'tempo', title: '¿Más rápido o más lento?', desc: 'Oído para el tempo: ¿el deck 2 se adelanta o se queda atrás?', start: gameTempo },
    { id: 'band', title: '¿Qué banda falta?', desc: 'Oído para la EQ: graves, medios o agudos quitados.', start: gameBand },
    { id: 'one', title: 'Atrapa el 1', desc: 'Cuenta frases de 8 compases y pulsa en el 1 de cada una, de oído.', start: gameOne }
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
    { k: 'earC', name: 'Cuadrados o no', unit: 'ms', lower: true, f: function (v) { return Math.round(v) + ' ms'; } },
    { k: 'earA', name: 'Delante/detrás', unit: 'ms', lower: true, f: function (v) { return Math.round(v) + ' ms'; } },
    { k: 'earB', name: 'Tempo', unit: '%', lower: true, f: function (v) { return v.toFixed(2) + ' %'; } },
    { k: 'earD', name: 'Banda que falta', unit: 'dB', lower: true, f: function (v) { return Math.round(v) + ' dB'; } },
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
