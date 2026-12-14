/* Juegos de mezcla (se juegan con el panel, como una sesión):
 *  - ¡El público pide!: aparecen órdenes ("quita los graves en el 1", "eco en el compás 16", "bucle de 4"…) con una
 *    cuenta atrás en pulsos; puntúa lo cerca que lo haces del momento pedido. Las rachas multiplican.
 *  - Modo set: mezcla pistas seguidas manteniendo la pista de baile llena. Sube con transiciones limpias,
 *    baja con silencios, galope (bombos descuadrados), graves que chocan y saturación. */
(function (root) {
  'use strict';
  var A = null, D = {}, G = null;   // G: partida en curso

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function R() { return A.refs; }
  function d0() { return A.decks[0]; }
  function ref(d) { return d.downbeat != null ? d.downbeat : d.firstBeat; }
  function beatsOf(d) { return d.buffer && d.bpm ? (d.position() - ref(d)) / (60 / d.bpm) : null; }
  function offPhrase(d) { var b = beatsOf(d); if (b === null) return null; var m = ((b % 64) + 64) % 64; return m > 32 ? m - 64 : m; }
  function audible(i) {
    var m = A.mixState, g = i === 0 ? (m.xf <= 0 ? 1 : 1 - m.xf) : (m.xf >= 0 ? 1 : 1 + m.xf);
    return A.decks[i].playing && m.chan[i] > 0.3 && g > 0.3;
  }
  function driftMs() {
    var a = A.decks[0], b = A.decks[1], pa = a.beatPhase(), pb = b.beatPhase();
    if (pa === null || pb === null) return null;
    var d = pb - pa; d -= Math.round(d);
    return Math.abs(d) * 60 / a.currentBpm() * 1000;
  }
  function cfxKnob(i) { return document.querySelectorAll('.chan.c' + (i + 1) + ' .knob')[4]; }

  var hlEls = [];
  function highlight(list) {
    hlEls.forEach(function (e) { e.classList.remove('coach-hl'); });
    hlEls = (list || []).filter(Boolean);
    hlEls.forEach(function (e) { e.classList.add('coach-hl'); });
  }

  // ---------- caja de juego sobre la pantalla central ----------
  function buildHud(smid) {
    var h = D.hud = el('div', 'hud'); h.hidden = true;
    var top = h.appendChild(el('div', 'hud-top'));
    D.hTitle = top.appendChild(el('span', 'hud-title'));
    D.hScore = top.appendChild(el('span', 'hud-score'));
    var q = top.appendChild(el('button', '', 'Salir'));
    q.addEventListener('click', function () { end(true); });
    D.hMain = h.appendChild(el('div', 'hud-main'));
    D.hGo = h.appendChild(el('button', 'hud-go', 'EMPEZAR')); D.hGo.hidden = true;
    D.hGo.addEventListener('click', function () { if (G && !G.ready) countdown(); });
    D.hCount = h.appendChild(el('div', 'hud-count'));
    D.hBar = h.appendChild(el('div', 'hud-bar')); D.hFill = D.hBar.appendChild(el('i', ''));
    D.hFeed = h.appendChild(el('div', 'hud-feed'));
    smid.appendChild(h);
    D.smid = smid;
  }
  function setText(node, t) { if (node.textContent !== t) node.textContent = t; }

  // ---------- 1. ¡El público pide! ----------
  function lowOf(i) { return A.mixState.eq[i].low; }
  var ORDERS = [
    { id: 'low', valid: function () { return lowOf(0) > 0.4; }, text: 'Quita los GRAVES del deck 1 (LOW al mínimo)', at: 'bar',
      check: function () { return lowOf(0) < 0.15; }, hl: function () { return [R().eqKnobs[0].low]; },
      next: { text: '…y devuélvelos (LOW al centro)', after: 8, check: function () { return lowOf(0) > 0.4; }, hl: function () { return [R().eqKnobs[0].low]; } } },
    { id: 'echo', valid: function () { return !A.fxState.on; }, text: 'ECO: enciende el Beat FX (ON/OFF)', at: 'bar16',
      check: function () { return A.fxState.on; }, hl: function () { return [R().fxOn.btn]; },
      next: { text: '…y apágalo en el 1 de la frase', after: 4, check: function () { return !A.fxState.on; }, hl: function () { return [R().fxOn.btn]; } } },
    { id: 'filter', valid: function () { return Math.abs(A.mixState.cfx[0]) < 0.1; }, text: 'Cierra el FILTRO: CFX del deck 1 a la izquierda', at: 'bar',
      check: function () { return A.mixState.cfx[0] < -0.5; }, hl: function () { return [cfxKnob(0)]; },
      next: { text: '…y ábrelo (CFX al centro) 4 compases después', after: 16, check: function () { return Math.abs(A.mixState.cfx[0]) < 0.15; }, hl: function () { return [cfxKnob(0)]; } } },
    { id: 'loop', valid: function () { return !d0().loopActive; }, text: 'BUCLE de 4 pulsos (4 BEAT)', at: 'bar',
      check: function () { return d0().loopActive; }, hl: function () { return [R().decks[0].bLoop4.btn]; },
      next: { text: '…y suéltalo (OUT) 2 compases después', after: 8, check: function () { return !d0().loopActive; }, hl: function () { return [R().decks[0].bOut.btn]; } } },
    { id: 'cut', valid: function () { return A.mixState.chan[0] > 0.8; }, text: 'CORTE: baja de golpe el fader 1', at: 'bar',
      check: function () { return A.mixState.chan[0] < 0.15; }, hl: function () { return [R().chanFaders[0]]; },
      next: { text: '…y súbelo en el 1 del siguiente compás', after: 4, check: function () { return A.mixState.chan[0] > 0.8; }, hl: function () { return [R().chanFaders[0]]; } } },
    { id: 'hot', valid: function () { return hotTarget() !== null; }, text: '', at: 'bar',
      setup: function (o) { o.k = hotTarget(); o.text = 'SALTA al HOT CUE ' + (o.k + 1) + ' (modo HOT CUE, pad ' + (o.k + 1) + ')'; },
      check: function (o) { return G.jumpTo !== null && Math.abs(G.jumpTo - d0().hotcues[o.k]) < 0.35; },
      hl: function (o) { return [R().decks[0].pads[o.k].el]; } }
  ];
  // Un hot cue del deck 1 lejos de la posición actual (para que el salto se note)
  function hotTarget() {
    var d = d0(), p = d.position(), c = [];
    d.hotcues.forEach(function (h, k) { if (h !== null && Math.abs(h - p) > 8 && h < d.duration - 30) c.push(k); });
    return c.length ? c[Math.floor(Math.random() * c.length)] : null;
  }

  function startCrowd() {
    begin('crowd', '¡EL PÚBLICO PIDE!', 'Con el deck 1 sonando irán saliendo órdenes (quita los graves, eco, filtro, bucle, corte, hot cue…) con una cuenta atrás en pulsos. Haz cada una justo en el ¡YA!: cuanto más exacto, más puntos. Pulsa EMPEZAR cuando estés listo.', function () {
      G.score = 0; G.combo = 0; G.results = []; G.total = 10; G.order = null; G.lastId = null;
      G.waitPlay = true;
      D.hMain.textContent = 'Pon a sonar el deck 1 (PLAY, fader arriba). Las órdenes salen enseguida.';
      highlight([R().decks[0].play.btn, R().chanFaders[0]]);
    });
  }

  // Siguiente orden: si hay una encadenada pendiente, va esa; si no, una nueva al azar de las posibles ahora.
  function nextOrder(follow, prevTarget) {
    var o, c = G.clock;
    if (follow) {
      o = { text: follow.text, check: follow.check, hl: follow.hl, target: prevTarget + follow.after };
      while (o.target < c + 2) o.target += 4;
    } else {
      var ok = ORDERS.filter(function (x) { return x.valid() && x.id !== G.lastId; });
      if (!ok.length) ok = ORDERS.filter(function (x) { return x.valid(); });
      if (!ok.length) { D.hMain.textContent = 'Deja los controles en su sitio (EQ y CFX al centro, fader 1 arriba, sin bucle ni eco)'; G.order = null; return; }
      var t = ok[Math.floor(Math.random() * ok.length)];
      o = { def: t, text: t.text, check: t.check, hl: t.hl, next: t.next };
      if (t.setup) t.setup(o);
      G.lastId = t.id;
      if (t.at === 'bar16') { o.target = Math.floor(c / 64) * 64 + 60; while (o.target < c + 6) o.target += 64; }
      else o.target = Math.ceil((c + 6) / 4) * 4;
    }
    G.order = o;
    D.hMain.textContent = o.text;
    highlight(o.hl ? o.hl(o) : []);
  }

  function judge(off) {
    var a = Math.abs(off), pts, msg;
    if (a <= 0.25) { pts = 100; msg = '¡Perfecto!'; } else if (a <= 0.5) { pts = 60; msg = '¡Bien!'; }
    else if (a <= 1) { pts = 30; msg = 'Justo'; } else { pts = 0; msg = off < 0 ? '¡Demasiado pronto!' : 'Tarde'; }
    G.combo = pts >= 60 ? G.combo + 1 : 0;
    var tot = Math.round(pts * (1 + 0.5 * Math.max(0, G.combo - 1)));
    G.score += tot; G.results.push(off);
    D.hFeed.textContent = msg + (pts ? ' +' + tot : '') + (G.combo > 1 ? ' · combo ×' + G.combo : '') + (a > 0.06 && a <= 4 ? ' (' + a.toFixed(2) + ' pulsos ' + (off < 0 ? 'antes' : 'tarde') + ')' : '');
    D.hFeed.className = 'hud-feed ' + (pts >= 60 ? 'good' : 'bad');
  }

  function tickCrowd(dt) {
    var d = d0();
    if (G.waitPlay) {
      if (d.playing && d.bpm && A.mixState.chan[0] > 0.5) {
        G.waitPlay = false; G.clock = beatsOf(d); G.prevPos = d.position();
        D.hMain.textContent = 'Prepárate…';
        highlight([]);
        G.nextAt = G.clock + 4;
      }
      return;
    }
    if (!d.playing) { setText(D.hCount, 'PAUSA'); return; }
    G.clock += dt * d.currentBpm() / 60;
    // salto de posición (hot cue): distinto de lo que tocaba avanzar
    var p = d.position(), expect = G.prevPos + dt * d.rate;
    G.jumpTo = (Math.abs(p - expect) > 0.3 && !d.loopActive) ? p : null;
    G.prevPos = p;
    setText(D.hScore, G.score + ' pts · ' + G.results.length + '/' + G.total);
    var o = G.order;
    if (!o) {
      if (G.clock >= G.nextAt) nextOrder(null);
      setText(D.hCount, '');
      return;
    }
    var left = o.target - G.clock;
    var cnt = left > 4 ? 'en ' + Math.ceil(left / 4) + ' compases' : left > 0 ? String(Math.ceil(left)) : '¡YA!';
    setText(D.hCount, cnt);
    D.hCount.className = 'hud-count' + (left <= 0 ? ' go' : left <= 4 ? ' soon' : '');
    D.hFill.style.width = Math.max(0, Math.min(100, 100 - left / 8 * 100)) + '%';
    var done = o.check(o);
    if (done || G.clock > o.target + 2) {
      if (done) judge(G.clock - o.target);
      else { G.combo = 0; G.results.push(null); D.hFeed.textContent = '¡Se te pasó!'; D.hFeed.className = 'hud-feed bad'; }
      if (G.results.length >= G.total) { endCrowd(); return; }
      if (o.next) nextOrder(o.next, o.target);
      else { G.order = null; G.nextAt = G.clock + 4; D.hMain.textContent = 'Muy bien… espera la siguiente'; highlight([]); }
    }
  }

  function endCrowd() {
    var hits = G.results.filter(function (x) { return x !== null; });
    var perf = hits.filter(function (x) { return Math.abs(x) <= 0.25; }).length;
    var rec = root.Games && root.Games.log('crowd', G.score, false);
    var lines = ['Puntos: ' + G.score, 'Perfectos: ' + perf + ' de ' + G.total + ' · fallos: ' + (G.total - hits.length)];
    if (rec) lines.push('¡Nuevo récord!');
    lines.push(hits.length && hits.reduce(function (a, b) { return a + b; }, 0) / hits.length > 0.3 ? 'Sueles ir tarde: anticípate un poco, el movimiento tiene que acabar EN el 1.' : 'Cuenta los pulsos del compás anterior: 1, 2, 3, 4… ¡YA!');
    end(false, lines);
  }

  // ---------- 2. Modo set ----------
  function startSet() {
    begin('set', 'MODO SET', 'Una sesión de verdad: haz 4 transiciones seguidas sin que se vacíe la pista. La barra sube mientras suena bien y con cada transición limpia, y baja con silencios, galope, dos graves a la vez o saturación. Carga las siguientes pistas con BROWSE + LOAD. Pulsa EMPEZAR cuando estés listo.', function () {
      G.energy = 70; G.trans = 0; G.goal = 4; G.time = 0; G.main = null; G.phase = 'wait'; G.log = [];
      G.pts = 0; G.silence = 0; G.alone = 0; G.faultMsg = ''; G.clash = 0;
      D.hMain.textContent = 'Pon a sonar un deck para abrir la pista.';
      highlight([R().decks[0].play.btn]);
    });
  }

  function crowdWord(e) { return e >= 80 ? '🔥 ¡PISTA A TOPE!' : e >= 55 ? 'Pista animada' : e >= 30 ? 'La gente se enfría…' : '⚠ ¡Se está vaciando!'; }

  function tickSet(dt) {
    var a0 = audible(0), a1 = audible(1);
    if (G.phase === 'wait') {
      if (a0 || a1) { G.main = a0 ? 0 : 1; G.phase = 'play'; highlight([]); D.hMain.textContent = '¡Abres la pista con el deck ' + (G.main + 1) + '! Prepara la siguiente en el otro deck.'; }
      return;
    }
    G.time += dt;
    var m = G.main, o = 1 - m, aM = m === 0 ? a0 : a1, aO = m === 0 ? a1 : a0, de = 0, fault = '';
    var both = aM && aO;
    if (!aM && !aO) { G.silence += dt; if (G.silence > 0.8) { de -= 15; fault = '¡SILENCIO! La gente se va'; } }
    else G.silence = 0;
    var vu = Math.max(A.vu(0), A.vu(1));
    G.red = vu >= 6 ? (G.red || 0) + dt : Math.max(0, (G.red || 0) - dt * 0.5);   // solo cuenta si el rojo se mantiene
    if (G.red > 1.5) { de -= 2; fault = fault || 'Satura (rojo): baja TRIM o el fader'; }
    if (both) {
      var dm = driftMs();
      if (dm !== null && dm > 25) { de -= 5; fault = fault || 'Galope: los bombos no van juntos'; }
      var e = A.mixState.eq;
      if (e[0].low > 0.4 && e[1].low > 0.4 && A.mixState.chan[0] > 0.5 && A.mixState.chan[1] > 0.5) { de -= 3; G.clash += dt; fault = fault || 'Dos graves a la vez: emborrona'; }
      if (!fault) de += 1.5;
      if (!G.mixStart) G.mixStart = G.time;
    } else if (aM || aO) {
      if (!fault) de += 0.5;
      G.alone += dt;
      if (G.alone > 150) { de -= 1; fault = fault || 'Mucho rato con el mismo tema: ¡mezcla!'; }
    }
    // entrada del deck que llega: se mide al empezar a sonar
    if (A.decks[o].playing && !G.entryMeasured) { G.entryMeasured = true; G.entry = offPhrase(A.decks[m]); G.clash = 0; }
    if (!A.decks[o].playing) G.entryMeasured = false;
    // transición completa: el que llegaba suena solo 2 s
    if (aO && !aM) { G.soloO = (G.soloO || 0) + dt; } else G.soloO = 0;
    if (G.soloO > 2) {
      var bonus = 0, notes = [];
      if (G.entry != null && Math.abs(G.entry) <= 1) { bonus += 10; notes.push('entrada en el 1'); }
      if (G.clash < 1) { bonus += 6; notes.push('graves limpios'); }
      var bars = G.mixStart ? (G.time - G.mixStart) / (240 / A.decks[o].currentBpm()) : 0;
      if (bars >= 8) { bonus += 4; notes.push(Math.round(bars) + ' compases de mezcla'); }
      G.energy = Math.min(100, G.energy + bonus);
      G.trans++; G.pts += 100 + bonus * 10;
      G.log.push(notes.length ? notes.join(', ') : 'transición justita');
      D.hFeed.textContent = '¡Transición ' + G.trans + '! ' + (notes.length ? '+' + bonus + ' (' + notes.join(', ') + ')' : 'Sin bonus: entra en el 1 y cruza los graves');
      D.hFeed.className = 'hud-feed ' + (notes.length ? 'good' : 'bad');
      G.main = o; G.soloO = 0; G.alone = 0; G.mixStart = 0; G.entry = null; G.entryMeasured = true;
      if (G.trans >= G.goal) { endSet(true); return; }
      D.hMain.textContent = 'Ahora suena el deck ' + (o + 1) + '. Carga la siguiente en el deck ' + (m + 1) + ' (BROWSE + LOAD).';
    }
    G.energy = Math.max(0, Math.min(100, G.energy + de * dt));
    G.pts += dt * (G.energy / 50);
    if (fault && G.faultMsg !== fault) { D.hFeed.textContent = fault; D.hFeed.className = 'hud-feed bad'; }
    G.faultMsg = fault;
    D.hFill.style.width = G.energy + '%';
    D.hBar.className = 'hud-bar energy ' + (G.energy >= 55 ? 'hi' : G.energy >= 30 ? 'mid' : 'lo');
    setText(D.hCount, crowdWord(G.energy));
    D.hCount.className = 'hud-count small';
    setText(D.hScore, Math.round(G.pts) + ' pts · ' + G.trans + '/' + G.goal + ' · ' + Math.floor(G.time / 60) + ':' + ('0' + Math.floor(G.time % 60)).slice(-2));
    if (G.energy <= 0) endSet(false);
  }

  function endSet(won) {
    var pts = Math.round(G.pts), rec = root.Games && root.Games.log('set', pts, false);
    var lines = [won ? '¡Set completado! La pista no se vació.' : 'Se vació la pista…', 'Puntos: ' + pts + ' · transiciones: ' + G.trans + ' · tiempo: ' + Math.floor(G.time / 60) + ':' + ('0' + Math.floor(G.time % 60)).slice(-2)];
    G.log.forEach(function (l, i) { lines.push('Transición ' + (i + 1) + ': ' + l); });
    if (rec) lines.push('¡Nuevo récord!');
    if (!won) lines.push('Lo que más vacía la pista es el silencio: ten siempre la siguiente preparada antes de que acabe el tema.');
    end(false, lines);
  }

  // ---------- comunes ----------
  function countdown() {
    var g = G, n = 3;
    D.hGo.hidden = true;
    D.hCount.className = 'hud-count'; D.hCount.textContent = '3';
    var iv = setInterval(function () {
      if (G !== g) { clearInterval(iv); return; }
      n--;
      if (n > 0) { D.hCount.textContent = String(n); return; }
      clearInterval(iv);
      D.hCount.textContent = '¡YA!';
      setTimeout(function () {
        if (G !== g) return;
        D.hCount.textContent = '';
        G.ready = true; G.last = A.audio.ctx ? A.audio.ctx.currentTime : 0;
        G.go();
      }, 400);
    }, 700);
  }

  function begin(kind, title, info, go) {
    if (!A.decks[0].buffer || !A.decks[1].buffer) {
      var msg = ['Carga antes una pista en cada deck: arriba, "Generar 2 pistas" y luego "Cargarlas en los decks" (o tus pistas con BROWSE + LOAD).'];
      if (root.School) root.School.showText('Juegos de mezcla', msg); else A.flash(msg[0]);
      return false;
    }
    if (root.School && root.School.active()) root.School.stopLesson();
    var sc = document.querySelector('.libmgr.school'); if (sc) sc.hidden = true;
    if (A.resetTable) A.resetTable();
    G = { kind: kind, last: A.audio.ctx ? A.audio.ctx.currentTime : 0, clock: 0, ready: false, go: go };
    D.hud.hidden = false; D.hTitle.textContent = title; D.hFeed.textContent = ''; D.hCount.textContent = ''; D.hScore.textContent = '';
    D.hFill.style.width = '0%'; D.hBar.className = 'hud-bar';
    D.hMain.textContent = info; D.hGo.hidden = false;
    if (D.smid) D.smid.classList.add('coaching');
    highlight([]);
    return true;
  }

  function end(quit, lines) {
    highlight([]);
    D.hud.hidden = true; D.hGo.hidden = true;
    if (D.smid) D.smid.classList.remove('coaching');
    var kind = G && G.kind;
    G = null;
    if (quit || !lines) return;
    if (!root.School) return;
    var crowd = kind === 'crowd';
    root.School.showText(crowd ? '¡El público pide! · fin' : 'Modo set · fin', lines, {
      did: crowd ? ['Reaccionar a tiempo con EQ, filtro, eco, bucles, fader y hot cues', 'Hacer cada movimiento EN el 1, contando el compás anterior']
                 : ['Encadenar transiciones seguidas, como en una sesión', 'Cargar y preparar la siguiente pista mientras suena la otra', 'Evitar silencios, galope, choques de graves y saturación'],
      why: crowd ? 'En una sesión casi todo pasa en el 1 de un compás o de una frase: un corte, un eco o un filtro a destiempo se nota mucho. Este juego entrena la anticipación y que tus manos encuentren cada control sin pensar, igual que en la FLX4.'
                 : 'Así es pinchar de verdad: mientras un tema suena ya estás preparando el siguiente. Lo que vacía la pista aquí (silencios, bombos descuadrados, bajos que chocan) es justo lo que nota el público en una sala.',
      again: function () { startByKind(kind); }
    });
  }

  function startByKind(k) { if (k === 'crowd') startCrowd(); else startSet(); }

  function tick() {
    if (!G || !G.ready || !A.audio.ctx) return;
    var ct = A.audio.ctx.currentTime, dt = Math.max(0, Math.min(0.25, ct - G.last));
    G.last = ct;
    if (G.kind === 'crowd') tickCrowd(dt); else tickSet(dt);
  }

  function buildCard(container) {
    var c = el('div', 'sc-card');
    c.appendChild(el('h3', '', 'Juegos de mezcla'));
    c.appendChild(el('p', '', 'Con el panel, como en una sesión. Necesitas una pista en cada deck (y para el set, más en la biblioteca: genera varias).'));
    [['¡El público pide!', 'Órdenes con cuenta atrás: graves fuera, eco en el compás 16, bucle, corte, hot cue… Puntúa lo exacto que lo haces en el ¡YA!', startCrowd],
     ['Modo set', 'Mezcla 4 transiciones seguidas sin que se vacíe la pista. Sube con entradas en el 1 y graves limpios; baja con silencios, galope y saturación.', startSet]
    ].forEach(function (g) {
      var it = c.appendChild(el('div', 'sc-lesson'));
      var tx = it.appendChild(el('div', ''));
      tx.appendChild(el('b', '', g[0]));
      tx.appendChild(el('p', '', g[1]));
      var b = it.appendChild(el('button', 'lm-btn acc', 'Jugar'));
      b.addEventListener('click', g[2]);
    });
    container.insertBefore(c, container.children[2] || null);
  }

  root.MixGames = {
    init: function (api, container, smid) { A = api; buildHud(smid); buildCard(container); },
    tick: tick,
    active: function () { return !!G; },
    stop: function () { end(true); },
    _state: function () { return G; },
    _start: function (k) { if (k === 'crowd') startCrowd(); else startSet(); }
  };
})(window);
