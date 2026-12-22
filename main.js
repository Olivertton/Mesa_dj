/* Une el panel con los decks: carga de archivos, controles activos y bucle de dibujo. */
(function () {
  'use strict';

  var refs = Panel.build(document.getElementById('screen'), document.getElementById('panel'));
  var decks = [new Deck(1), new Deck(2)];
  var colors = ['#3da9ff', '#ff4fa3'];
  var audio = { ctx: null, mixer: null, sampler: null };
  // Posición actual de los controles del mezclador (se aplica en cuanto arranca el audio).
  var mixState = {
    trim: [0.5, 0.5], chan: [1, 1], xf: 0, master: 0.8,
    eq: [{ low: 0.5, mid: 0.5, hi: 0.5 }, { low: 0.5, mid: 0.5, hi: 0.5 }], cfx: [0, 0],
    hp: { mode: 0, mix: 0.5, level: 0.5, masterCue: false, cue: [false, false] } // mode: 0 MASTER, 1 AURIC., 2 SPLIT
  };
  var fileInput = document.getElementById('file');
  var targetDeck = null, targetSample = null, targetRelink = null;

  // ---- audio -------------------------------------------------------------
  function ensureAudio() {
    if (!audio.ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audio.ctx = new AC({ latencyHint: 'balanced' });
      audio.mixer = new Mixer(audio.ctx);
      audio.mixer.apply(mixState);
      if (mixState.smartCfx) audio.mixer.setSmartCfx(mixState.smartCfx);
      if (mixState.hp.swap) audio.mixer.setSplitSwap(true);
      audio.sampler = new Sampler(audio.ctx, audio.mixer.samplerInput(), 8);
      decks.forEach(function (d, i) { d.init(audio.ctx, audio.mixer.input(i)); });
    }
    requestWake();
    if (audio.ctx.state !== 'running') audio.ctx.resume();
    return audio.ctx;
  }
  // El navegador solo permite audio tras un gesto del usuario: se activa en el primer toque.
  document.addEventListener('pointerdown', ensureAudio, true);

  // ---- pantalla de cada deck --------------------------------------------
  var screens = [].map.call(document.querySelectorAll('.dscreen'), function (s, i) {
    return {
      title: s.querySelector('.dtitle'), bpm: s.querySelector('.bpmv'),
      tempo: s.querySelector('.dtempo'), time: s.querySelector('.dtime'),
      remain: s.querySelector('.dremain'), phrase: s.querySelector('.dphrase'),
      ov: s.querySelector('.ov'), wf: s.querySelector('.wf'),
      half: s.querySelector('.half'), dbl: s.querySelector('.dbl'), one: s.querySelector('.one'),
      last: {}
    };
  });

  function setText(node, key, obj, text) {
    if (obj.last[key] !== text) { obj.last[key] = text; node.textContent = text; }
  }
  function fmt(t) {
    if (!isFinite(t) || t < 0) t = 0;
    var m = Math.floor(t / 60), s = t - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }
  /* Contador de frases: compás dentro de la frase de 16 compases y pulso dentro del compás, contando desde el "1"
   * marcado (si no hay, desde el primer pulso de la rejilla, con "?"). Ej.: "F2 · 13/16 · ●●●○ · faltan 4" */
  var PHRASE_BARS = 16;
  function phraseText(d, pos) {
    if (!d.buffer || !d.bpm) return '';
    var ref = d.barRef(), period = 60 / d.bpm, known = d.downbeat != null;
    var beats = Math.floor((pos - ref) / period + 1e-6);
    if (beats < 0 && ref - pos < period * 0.5) beats = 0;   // a unos milisegundos del primer pulso (p. ej. en el segundo 0): ya cuenta como el 1
    if (beats < 0) return 'antes del 1 · compás ' + (Math.floor(beats / 4));
    var bar = Math.floor(beats / 4), inBar = beats % 4, inPhrase = bar % PHRASE_BARS;
    var dots = '';
    for (var k = 0; k < 4; k++) dots += k <= inBar ? '●' : '○';
    return 'F' + (Math.floor(bar / PHRASE_BARS) + 1) + (known ? '' : '?') + ' · ' + (inPhrase + 1) + '/' + PHRASE_BARS +
      ' · ' + dots + ' · faltan ' + (PHRASE_BARS - inPhrase);
  }

  function fmtShort(t) {
    t = Math.max(0, Math.round(t));
    var m = Math.floor(t / 60), s = t % 60;
    return '-' + m + ':' + (s < 10 ? '0' : '') + s;
  }

  // ---- carga de pistas ---------------------------------------------------
  // Decodifica un audio y calcula onda (por bandas) y BPM. Lo usan LOAD y la importación a la biblioteca.
  function decodeAnalyze(ab) {
    var ctx = ensureAudio();
    if (!ctx) return Promise.reject(new Error('sin Web Audio'));
    return ctx.decodeAudioData(ab).then(function (buf) {
      return new Promise(function (resolve) {
        setTimeout(function () {
          var wf = Waveform.computePeaks(buf), channels = [];
          for (var c = 0; c < Math.min(2, buf.numberOfChannels); c++) channels.push(buf.getChannelData(c));
          var analysis = null;
          try { analysis = Analyze.analyzeBpm(channels, buf.sampleRate); } catch (e) { analysis = null; }
          resolve({ buffer: buf, wf: wf, analysis: analysis });
        }, 20);
      });
    });
  }

  function loadFile(deck, scr, file) {
    var ctx = ensureAudio();
    if (!ctx) { scr.title.textContent = 'Este navegador no soporta Web Audio'; return; }
    var name = file.name.replace(/\.[^.]+$/, '');
    scr.title.textContent = 'Cargando… ' + name;
    file.arrayBuffer()
      .then(function (ab) { return decodeAnalyze(ab); })
      .then(function (r) {
        deck.setTrack(name, r.buffer, r.wf.peaks, r.wf.perSec, r.analysis);
        deck.bands = r.wf.bands;
        deck.setTempo(deck.tempo);
        scr.title.textContent = name;
      })
      .catch(function () {
        scr.title.textContent = 'No se pudo leer ese archivo (¿es un audio?)';
      });
  }

  // Carga un audio corto en un hueco del sampler.
  function loadSample(slot, file) {
    var ctx = ensureAudio();
    if (!ctx) return;
    var name = file.name.replace(/\.[^.]+$/, '');
    file.arrayBuffer()
      .then(function (ab) { return ctx.decodeAudioData(ab); })
      .then(function (buf) { audio.sampler.load(slot, name, buf); flash('Sampler ' + (slot + 1) + ': ' + name); })
      .catch(function () { flash('No se pudo leer ese archivo como audio'); });
  }

  fileInput.addEventListener('change', function () {
    var f = fileInput.files && fileInput.files[0];
    var d = targetDeck, sl = targetSample, rl = targetRelink;
    fileInput.value = '';
    targetSample = null; targetRelink = null;
    if (!f) return;
    if (rl) { relink(rl, f); return; }
    if (sl !== null) loadSample(sl, f);
    else if (d !== null) loadFile(decks[d], screens[d], f);
  });

  [0, 1].forEach(function (i) {
    // LOAD
    refs.decks[i].load.btn.addEventListener('click', function () {
      if (LibUI.isBrowsing()) {                         // con la biblioteca abierta, LOAD carga la pista elegida
        var id = LibUI.selectedId();
        if (id !== null) { loadFromLibrary(i, id); LibUI.toggleBrowser(false); }
        return;
      }
      targetDeck = i; targetSample = null;
      fileInput.click();
    });
    // arrastrar y soltar un audio sobre la pantalla del deck (útil en ordenador)
    var box = screens[i].ov.parentNode;
    box.addEventListener('dragover', function (e) { e.preventDefault(); });
    box.addEventListener('drop', function (e) {
      e.preventDefault();
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) loadFile(decks[i], screens[i], f);
    });

    // PLAY / CUE
    var deck = decks[i], ui = refs.decks[i];
    ui.play.btn.addEventListener('pointerdown', function () {
      // con SYNC activo y el otro deck sonando, arranca alineado con sus pulsos
      if (!deck.playing && deck.syncTo && deck.syncTo.playing) deck.alignTo(deck.syncTo);
      else if (!deck.playing && mixState.smartFader && decks[1 - i].playing) deck.alignTo(decks[1 - i]);
      deck.playButton();
    });
    ui.cue.btn.addEventListener('pointerdown', function () { deck.cueDown(); });
    ui.cue.btn.addEventListener('pointerup', function () { deck.cueUp(); });
    ui.cue.btn.addEventListener('pointercancel', function () { deck.cueUp(); });

    // ½ / ×2
    screens[i].half.addEventListener('click', function () { deck.scaleBpm(0.5); });
    screens[i].one.addEventListener('click', function () {
      var db = deck.markDownbeat();
      if (db !== null) flash('Deck ' + (i + 1) + ': el 1 de la frase queda en ' + fmt(db));
    });
    screens[i].dbl.addEventListener('click', function () { deck.scaleBpm(2); });

    // seek en la vista general
    var ov = screens[i].ov, dragging = false, moved = false, lastSeek = 0;
    function seekFrom(e) {
      var r = ov.getBoundingClientRect();
      deck.seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * deck.duration);
    }
    ov.addEventListener('pointerdown', function (e) {
      if (!deck.buffer) return;
      ov.setPointerCapture(e.pointerId);
      dragging = true; moved = false;
      seekFrom(e);
    });
    ov.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      moved = true;
      if (!deck.playing && Date.now() - lastSeek > 30) { lastSeek = Date.now(); seekFrom(e); }
    });
    function endSeek(e) {
      if (dragging && moved && deck.playing) seekFrom(e);
      dragging = false;
    }
    ov.addEventListener('pointerup', endSeek);
    ov.addEventListener('pointercancel', function () { dragging = false; });
  });

  // fader de tempo → deck
  refs.onTempo = function (i, v) { decks[i].syncTo = null; decks[i].setTempo(v); }; // mover el fader a mano apaga SYNC

  // ---- etapa 4: SHIFT, SYNC, jog y bucles ----------------------------------
  var shift = [false, false], jogMoveT = [0, 0], flashUntil = 0, adj = [null, null];

  // Mensaje breve en la pantalla central (se sustituye al cabo de unos segundos).
  var flashT = 0;
  function flash(msg) {
    refs.status.textContent = msg; flashUntil = performance.now() + 3500;
    refs.status.classList.add('flash'); clearTimeout(flashT);
    flashT = setTimeout(function () { refs.status.classList.remove('flash'); lastStatus = 0; }, 3500);
  }

  function rangeLabel(i) {
    refs.decks[i].tempoLbl.textContent = 'TEMPO ±' + Math.round(decks[i].tempoRange * 100) + '%';
  }

  // Cambia el rango del fader de tempo; el fader conserva su posición física, así que el tempo cambia.
  function setRange(i, r) {
    var d = decks[i], ui = refs.decks[i];
    d.tempoRange = r;
    ui.tempo.setRange(-r, r);
    d.setTempo(ui.tempo.get());
    rangeLabel(i);
  }

  // Pone un tempo concreto (lo usa SYNC) y mueve el fader; amplía el rango si hace falta.
  function setTempoValue(i, t) {
    var d = decks[i], ui = refs.decks[i];
    if (Math.abs(t) > d.tempoRange) {
      var fit = Deck.RANGES.filter(function (r) { return r >= Math.abs(t); })[0];
      if (!fit) return false;
      d.tempoRange = fit; ui.tempo.setRange(-fit, fit); rangeLabel(i);
    }
    d.setTempo(t);
    ui.tempo.set(d.tempo);
    return true;
  }

  function syncPress(i) {
    var d = decks[i], other = decks[1 - i];
    if (shift[i]) {                                  // SHIFT + SYNC: cambia el rango del fader de tempo
      setRange(i, Deck.RANGES[(Deck.RANGES.indexOf(d.tempoRange) + 1) % Deck.RANGES.length]);
      var need = d.syncTo ? d.syncTempoFor(d.syncTo) : null;
      if (need !== null && Math.abs(need) > d.tempoRange) d.syncTo = null; // ya no cabe: SYNC se apaga
      flash('Rango de tempo del deck ' + (i + 1) + ': ±' + Math.round(d.tempoRange * 100) + ' %');
      return;
    }
    if (d.syncTo) { d.syncTo = null; return; }       // segunda pulsación: SYNC apagado
    var t = d.buffer && other.buffer ? d.syncTempoFor(other) : null;
    if (t === null) { flash('SYNC: carga una pista (con BPM) en cada deck'); return; }
    if (!setTempoValue(i, t)) { flash('SYNC: los BPM están demasiado lejos (máx. ±16 %)'); return; }
    if (other.syncTo === d) other.syncTo = null;     // dos decks no pueden seguirse a la vez
    d.syncTo = other;
    if (d.playing && other.playing) d.alignTo(other); // además del BPM, alinea los pulsos
  }

  // Con SYNC activo, el deck sigue al maestro aunque este cambie de tempo.
  function followSync(i) {
    var d = decks[i];
    if (!d.syncTo) return;
    var t = d.syncTempoFor(d.syncTo);
    if (t !== null && Math.abs(t - d.tempo) > 0.0002 && !setTempoValue(i, t)) d.syncTo = null;
  }

  // ---- disco plegado (como djay): se recuerda entre sesiones; por defecto, plegado ----
  var nudgeHeld = [0, 0];
  function isFolded() { try { return localStorage.getItem('mesadj.fold') !== '0'; } catch (e) { return true; } }
  function setFold(on, temp) {
    refs.decks.forEach(function (u) { u.root.classList.toggle('folded', !!on); });
    if (!temp) { try { localStorage.setItem('mesadj.fold', on ? '1' : '0'); } catch (e) { /* nada */ } }
  }
  setFold(isFolded(), true);
  refs.decks.forEach(function (u, i) {
    u.foldBtn.addEventListener('click', function () { setFold(true); });
    u.unfoldBtn.addEventListener('click', function () { setFold(false); });
    [[u.nudgeDown, -1], [u.nudgeUp, 1]].forEach(function (p) {
      function up() { nudgeHeld[i] = 0; p[0].classList.remove('on'); }
      p[0].addEventListener('pointerdown', function (e) { e.preventDefault(); nudgeHeld[i] = p[1]; p[0].classList.add('on'); UI.haptic && UI.haptic(); });
      p[0].addEventListener('pointerup', up); p[0].addEventListener('pointercancel', up); p[0].addEventListener('pointerleave', up);
    });
  });

  function setupDeck(i) {
    var d = decks[i], ui = refs.decks[i];
    ui.shift.btn.addEventListener('pointerdown', function () { shift[i] = true; ui.shift.setOn(true); });
    function shiftUp() { shift[i] = false; ui.shift.setOn(false); }
    ui.shift.btn.addEventListener('pointerup', shiftUp);
    ui.shift.btn.addEventListener('pointercancel', shiftUp);

    ui.sync.btn.addEventListener('pointerdown', function () { syncPress(i); });
    // IN / OUT; con SHIFT: IN ADJ / OUT ADJ (el jog mueve ese punto; se termina pulsando IN u OUT otra vez)
    function adjPress(which) {
      if (adj[i]) { adj[i] = null; flash('Ajuste del bucle terminado'); return true; }
      if (!shift[i]) return false;
      if (d.loopStart === null || (which === 'out' && d.loopEnd === null)) { flash('Primero crea un bucle (IN y OUT, o 4 BEAT)'); return true; }
      adj[i] = which;
      flash((which === 'in' ? 'IN ADJ' : 'OUT ADJ') + ': gira el jog para mover ' + (which === 'in' ? 'la entrada' : 'la salida') + '; pulsa ' + (which === 'in' ? 'IN' : 'OUT') + ' para terminar');
      return true;
    }
    ui.bIn.btn.addEventListener('pointerdown', function () { if (!adjPress('in')) d.loopInPress(); });
    ui.bOut.btn.addEventListener('pointerdown', function () { if (!adjPress('out')) d.loopOutPress(); });
    ui.bLoop4.btn.addEventListener('pointerdown', function () { d.loop4Press(); });
    // CUE/LOOP CALL: con bucle activo, ½ y 2×; si no, memorias. SHIFT: DEL / MEMORY
    ui.bHalf.btn.addEventListener('pointerdown', function () {
      if (shift[i]) { var r = d.memoryDelete(); flash(r ? 'Memoria borrada' : 'No hay ninguna memoria aquí'); return; }
      if (d.loopActive) { d.loopScale(0.5); return; }
      if (!d.memoryCall(-1)) flash(d.memories.length ? 'No hay memorias antes' : 'Sin memorias: guarda una con SHIFT + ► (MEMORY)');
    });
    ui.bDouble.btn.addEventListener('pointerdown', function () {
      if (shift[i]) { var m = d.memorySave(); flash(m ? 'Memoria guardada' + (m.e ? ' (bucle)' : '') + ' · ' + d.memories.length + ' en total' : 'Ya hay una memoria ahí'); return; }
      if (d.loopActive) { d.loopScale(2); return; }
      if (!d.memoryCall(1)) flash(d.memories.length ? 'No hay memorias después' : 'Sin memorias: guarda una con SHIFT + ► (MEMORY)');
    });

    /* Jog: el plato (parte de arriba) hace scratch, sonando o en pausa; el anillo exterior hace pitch bend sonando
     * y búsqueda en pausa. Con SHIFT, todo el jog hace búsqueda rápida. */
    var jog = ui.jog, ptr = null, lastAng = 0, lastT = 0, omega = 0, scratching = false;
    function ang(e) {
      var r = jog.getBoundingClientRect();
      return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
    }
    jog.addEventListener('pointerdown', function (e) {
      if (ptr !== null || !d.buffer) return;
      e.preventDefault();
      try { jog.setPointerCapture(e.pointerId); } catch (x) { /* nada */ }
      ptr = e.pointerId; lastAng = ang(e); lastT = performance.now(); omega = 0;
      // el plato gira: su caja en pantalla cambia con el giro, así que se usa su tamaño sin rotar
      var jr = jog.getBoundingClientRect(), platR = ui.jplat.offsetWidth / 2 * (jr.width / jog.offsetWidth);
      var dist = Math.hypot(e.clientX - (jr.left + jr.width / 2), e.clientY - (jr.top + jr.height / 2));
      scratching = !shift[i] && !adj[i] && dist <= platR && d.scratchStart();
      jog.classList.toggle('touch', scratching);
    });
    jog.addEventListener('pointermove', function (e) {
      if (e.pointerId !== ptr) return;
      var a = ang(e), t = performance.now(), da = a - lastAng;
      if (da > 180) da -= 360; else if (da < -180) da += 360;
      var dt = Math.max(1, t - lastT) / 1000;
      lastAng = a; lastT = t; jogMoveT[i] = t;
      if (adj[i]) { d.loopAdjust(adj[i], da / 2000); return; }   // ajuste fino del bucle: media vuelta = 0,09 s
      if (scratching) { d.scratchBy(da / 200); return; }   // 200° = 1 s de pista
      if (d.playing) {
        omega = 0.5 * omega + 0.5 * (da / dt);                 // °/s; positivo = sentido horario
        d.setBend(Math.max(-0.2, Math.min(0.2, omega / 3000)));
      } else {
        d.scrub(da / 200 * (shift[i] ? 10 : 1));               // 200°/s = 1 s de pista (el plato gira a 33⅓ rpm); SHIFT = búsqueda rápida
      }
    });
    function jogEnd(e) {
      if (e.pointerId !== ptr) return;
      ptr = null;
      if (scratching) { scratching = false; d.scratchEnd(); jog.classList.remove('touch'); }
    }
    jog.addEventListener('pointerup', jogEnd);
    jog.addEventListener('pointercancel', jogEnd);
  }
  [0, 1].forEach(setupDeck);

  // ---- arrastrar las ondas grandes: la pista va con el dedo, como al mover el vinilo (arriba deck 1, abajo deck 2) ----
  (function () {
    var cv = refs.dual, held = {};
    cv.addEventListener('pointerdown', function (e) {
      var q = cv.getBoundingClientRect(), i = e.clientY < q.top + q.height / 2 ? 0 : 1, d = decks[i];
      if (!d.buffer || d.scr) return;
      e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch (x) { /* nada */ }
      if (!d.scratchStart()) return;
      held[e.pointerId] = { d: d, x: e.clientX, k: Waveform.DUAL_VIEW * (1 + d.tempo) / q.width };
    });
    cv.addEventListener('pointermove', function (e) {
      var h = held[e.pointerId]; if (!h) return;
      h.d.scratchBy((h.x - e.clientX) * h.k); h.x = e.clientX;    // hacia la izquierda, avanza; hacia la derecha, retrocede
    });
    function up(e) {
      var h = held[e.pointerId]; if (!h) return;
      delete held[e.pointerId];
      var d = h.d, s = d.scr;
      if (!s) return;
      s.pos = s.target; s.rate = 0; s.t = audio.ctx.currentTime;  // se queda exactamente donde la has soltado
      d.scratchEnd();
      if (d.syncTo && d.playing && d.syncTo.playing) d.alignTo(d.syncTo);   // con SYNC, vuelve a caer en el golpe
    }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  })();

  // ---- etapa 5: pads, auriculares y sampler -------------------------------
  var BEAT_JUMPS = [-1, 1, -4, 4, -8, 8, -16, 16];                   // pulsos (negativo = atrás)
  var BEAT_LOOPS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];                 // pulsos
  var PAD_MODES = ['hotcue', 'fx', 'beatjump', 'sampler'];          // el modo BEAT LOOP es BEAT JUMP con SHIFT
  var padMode = ['hotcue', 'hotcue'], padShown = [[], []];
  var OUT_MODES = ['SALA', 'AURIC.', 'SPLIT'];
  var OUT_HINT = ['solo la sala (master)', 'mezcla preescucha ↔ sala con MIX', ''];
  function splitHint() { return mixState.hp.swap ? 'oreja izq. = SALA · der. = PREESCUCHA (CUE)' : 'oreja izq. = PREESCUCHA (CUE) · der. = SALA'; }

  function beatLabel(b) {
    var a = Math.abs(b);
    return a < 1 ? '1/' + Math.round(1 / a) : String(a);
  }

  function setPadMode(i, mode) {
    padMode[i] = mode;
    var ui = refs.decks[i];
    ui.modeBtns.forEach(function (b, k) {
      var on = (mode === 'hotcue' && k === 0) || ((mode === 'fx1' || mode === 'fx2') && k === 1) ||
               ((mode === 'beatjump' || mode === 'beatloop') && k === 2) || (mode === 'sampler' && k === 3);
      b.el.classList.toggle('sel', on);
      var sub = b.el.querySelector('.sub');
      if (sub) sub.classList.toggle('on', on && (mode === 'beatloop' || mode === 'fx2'));
    });
    padShown[i] = [];
    var lbl = { hotcue: 'HOT CUE', fx1: 'PAD FX1', fx2: 'PAD FX2', beatjump: 'BEAT JUMP', beatloop: 'BEAT LOOP', sampler: 'SAMPLER' }[mode];
    flash('Deck ' + (i + 1) + ': ' + lbl);
  }

  function padDown(i, k) {
    var d = decks[i], m = padMode[i];
    if (m === 'hotcue') {
      if (!d.buffer) return;
      if (shift[i]) d.hotCueDelete(k); else d.hotCuePress(k);
    } else if (m === 'beatjump') d.beatJump(BEAT_JUMPS[k]);
    else if (m === 'beatloop') d.beatLoop(BEAT_LOOPS[k]);
    else if (m === 'fx1' || m === 'fx2') padFxDown(i, k);
    else if (m === 'sampler') {
      var sp = audio.sampler;
      if (shift[i]) {                                   // SHIFT: parar si suena; si no, descargar el hueco
        if (sp && sp.isPlaying(k)) sp.stop(k); else if (sp && sp.isLoaded(k)) { sp.clear(k); flash('Sampler ' + (k + 1) + ' vacío'); }
      } else if (sp && sp.isLoaded(k)) sp.play(k);
      else { targetSample = k; targetDeck = null; fileInput.click(); }  // hueco vacío: elegir el audio
    }
  }
  function padUp(i, k) {
    if (padMode[i] === 'hotcue') decks[i].hotCueUp();
    else if (padFxPad[i] === k) padFxUp(i);
  }

  function setupPads(i) {
    var ui = refs.decks[i];
    [0, 1, 2, 3].forEach(function (k) {
      ui.modeBtns[k].btn.addEventListener('pointerdown', function () {
        if (k === 0) { if (shift[i]) flash('KEYBOARD / KEY SHIFT: no disponible (sin key lock)'); else setPadMode(i, 'hotcue'); }
        else if (k === 1) setPadMode(i, shift[i] ? 'fx2' : 'fx1');
        else if (k === 2) setPadMode(i, shift[i] ? 'beatloop' : 'beatjump');
        else if (k === 3) { if (shift[i]) flash('KEYBOARD / KEY SHIFT: no disponible (sin key lock)'); else setPadMode(i, 'sampler'); }
      });
    });
    ui.pads.forEach(function (p, k) {
      p.el.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        try { p.el.setPointerCapture(e.pointerId); } catch (x) { /* nada */ }
        p.el.classList.add('down');
        UI.haptic();
        padDown(i, k);
      });
      function up() { if (p.el.classList.contains('down')) { p.el.classList.remove('down'); padUp(i, k); } }
      p.el.addEventListener('pointerup', up);
      p.el.addEventListener('pointercancel', up);
      p.el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    });
  }
  [0, 1].forEach(setupPads);

  // Aspecto de cada pad según el modo (solo se toca el DOM si cambia algo).
  function updatePads(i) {
    var d = decks[i], ui = refs.decks[i], m = padMode[i], sp = audio.sampler;
    for (var k = 0; k < 8; k++) {
      var cls = 'pad p' + k, label = '', color = Deck.HOT_COLORS[k];
      if (m === 'hotcue') {
        var hc = d.hotcues[k];
        label = String(k + 1);
        if (hc !== null) cls += (d.playing && Math.abs(d.position() - hc) < 0.12) ? ' lit' : ' set';
      } else if (m === 'fx1' || m === 'fx2') {
        var pf = PAD_FX[m][k]; color = FX_COLORS[pf[0]];
        label = (pf[0] === 'FILTER' ? 'FILT' : pf[0]) + ' ' + BeatFx.beatLabel(pf[1]);
        cls += padFxPad[i] === k ? ' lit' : ' set';
      } else if (m === 'beatjump') {
        var j = BEAT_JUMPS[k]; label = (j < 0 ? '◄ ' : '► ') + beatLabel(j); cls += ' set'; color = '#3da9ff';
      } else if (m === 'beatloop') {
        var bl = BEAT_LOOPS[k]; label = beatLabel(bl); color = '#35d07f';
        cls += (d.loopActive && Math.abs(d.loopBeats() - bl) < 0.001) ? ' lit' : ' set';
      } else {
        var loaded = sp && sp.isLoaded(k); color = '#ff9a1f';
        label = loaded ? sp.slots[k].name.slice(0, 7) : '＋';
        if (loaded) cls += sp.isPlaying(k) ? ' lit' : ' set';
      }
      var key = cls + '|' + label + '|' + color;
      if (padShown[i][k] === key) continue;
      if (label.indexOf(' ') > 0 && (m === 'fx1' || m === 'fx2')) label = label.replace(' ', '\n');
      padShown[i][k] = key;
      var p = ui.pads[k];
      p.el.className = cls + (p.el.classList.contains('down') ? ' down' : '');
      p.el.style.setProperty('--c', color);
      p.label.textContent = label;
    }
  }

  // Auriculares: botones CUE por canal y del master, MIX, LEVEL y selector de salida.
  function cueHint() {
    if (mixState.hp.mode === 0) flash('Para oír CUE cambia SALIDA a AURIC. o SPLIT');
  }
  refs.cueBtns.forEach(function (b, i) {
    b.btn.addEventListener('pointerdown', function () {
      mixState.hp.cue[i] = !mixState.hp.cue[i];
      b.setOn(mixState.hp.cue[i]);
      if (audio.mixer) audio.mixer.setCue(i, mixState.hp.cue[i]);
      if (mixState.hp.cue[i]) cueHint();
    });
  });
  refs.mcueBtn.btn.addEventListener('pointerdown', function () {
    mixState.hp.masterCue = !mixState.hp.masterCue;
    refs.mcueBtn.setOn(mixState.hp.masterCue);
    if (audio.mixer) audio.mixer.setMasterCue(mixState.hp.masterCue);
    if (mixState.hp.masterCue) cueHint();
  });
  refs.onHpMix = function (v) { mixState.hp.mix = v; if (audio.mixer) audio.mixer.setHpMix(v); };
  refs.onHpLevel = function (v) { mixState.hp.level = v; if (audio.mixer) audio.mixer.setHpLevel(v); };
  refs.outBtn.btn.addEventListener('pointerdown', function () {
    var m = (mixState.hp.mode + 1) % 3;
    mixState.hp.mode = m;
    if (audio.mixer) audio.mixer.setOutMode(m);
    refs.outBtn.btn.textContent = 'SALIDA: ' + OUT_MODES[m];
    flash('Salida ' + OUT_MODES[m] + ': ' + (m === 2 ? splitHint() : OUT_HINT[m]));
  });

  // ---- etapa 6: Beat FX y PAD FX -----------------------------------------
  var FX_COLORS = { ROLL: '#3da9ff', ECHO: '#ff9a1f', REVERB: '#2fd0d0', FLANGER: '#ffd23d', FILTER: '#a06bff', TRANS: '#ff4fa3' };
  // [efecto, pulsos] de cada pad (fila de arriba: pads 1-4; fila de abajo: pads 5-8)
  var PAD_FX = {
    fx1: [['ROLL', 0.25], ['ROLL', 0.5], ['ROLL', 1], ['ROLL', 2], ['ECHO', 0.5], ['ECHO', 1], ['TRANS', 0.25], ['FILTER', 1]],
    fx2: [['ROLL', 0.0625], ['ROLL', 0.125], ['ROLL', 4], ['ROLL', 8], ['ECHO', 0.75], ['REVERB', 1], ['FLANGER', 2], ['FILTER', 4]]
  };
  var fxState = { type: 0, beat: 4, depth: 0.5, on: false, ch: 2, auto: true, tap: 0 };
  var padFxPad = [null, null], taps = [];

  function anyShift() { return shift[0] || shift[1]; }

  // BPM que usa el Beat FX: AUTO = el del deck del canal elegido (o el que suene); TAP = el marcado a mano.
  function fxBpm() {
    if (!fxState.auto && fxState.tap) return fxState.tap;
    var a = decks[fxState.ch === 1 ? 1 : 0], b = decks[fxState.ch === 1 ? 0 : 1];
    if (a.playing && a.bpm) return a.currentBpm();
    if (b.playing && b.bpm) return b.currentBpm();
    return a.currentBpm() || b.currentBpm() || 120;
  }

  function applyBeatFx() {
    if (!audio.mixer || !audio.mixer.fxUnit(0)) return;
    var bpm = Math.round(fxBpm() * 10) / 10;
    for (var i = 0; i < 2; i++) {
      if (padFxPad[i] !== null) continue;              // mientras un PAD FX está pulsado, manda él
      audio.mixer.fxUnit(i).set({
        type: BeatFx.TYPES[fxState.type], beats: BeatFx.BEATS[fxState.beat], bpm: bpm,
        depth: fxState.depth, on: fxState.on && (fxState.ch === i || fxState.ch === 2)
      });
    }
  }

  var fxShown = '';
  function updateFxInfo() {
    var t = 'BEAT FX ' + BeatFx.TYPES[fxState.type] + ' · ' + BeatFx.beatLabel(BeatFx.BEATS[fxState.beat]) +
            ' · ' + (fxState.auto ? 'AUTO ' : 'TAP ') + fxBpm().toFixed(1) + (fxState.on ? ' · ON' : '');
    if (t === fxShown) return;
    fxShown = t;
    refs.fxInfo.textContent = t;
    refs.fxInfo.classList.toggle('off', !fxState.on);
    refs.fxOn.setOn(fxState.on);
  }

  function padFxDown(i, k) {
    var pf = PAD_FX[padMode[i]][k], d = decks[i];
    if (padFxPad[i] !== null) return;                  // un efecto de pad a la vez por deck
    if (pf[0] === 'ROLL') { if (!d.rollStart(pf[1])) return; }
    else {
      if (!audio.mixer || !audio.mixer.fxUnit(i)) return;
      audio.mixer.fxUnit(i).set({ type: pf[0], beats: pf[1], bpm: d.currentBpm() || 120, depth: 0.75, on: true });
    }
    padFxPad[i] = k;
  }
  function padFxUp(i) {
    var pf = PAD_FX[padMode[i]] ? PAD_FX[padMode[i]][padFxPad[i]] : null;
    if (pf && pf[0] === 'ROLL') decks[i].rollEnd();
    else if (audio.mixer && audio.mixer.fxUnit(i)) audio.mixer.fxUnit(i).set({ on: false }); // la cola del eco sigue sonando
    padFxPad[i] = null;
    applyBeatFx();
  }

  function press(b, fn) { b.btn.addEventListener('pointerdown', fn); }
  press(refs.fxUp, function () { fxState.type = (fxState.type + 1) % BeatFx.TYPES.length; });
  press(refs.fxDown, function () { fxState.type = (fxState.type + BeatFx.TYPES.length - 1) % BeatFx.TYPES.length; });
  press(refs.fxBeatL, function () {
    if (anyShift()) { fxState.auto = true; flash('Beat FX: BPM automático'); }
    else fxState.beat = Math.max(0, fxState.beat - 1);
  });
  press(refs.fxBeatR, function () {
    if (!anyShift()) { fxState.beat = Math.min(BeatFx.BEATS.length - 1, fxState.beat + 1); return; }
    var now = performance.now();                       // SHIFT + ►: TAP (marca el tempo con toques)
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now);
    if (taps.length > 5) taps.shift();
    if (taps.length >= 2) {
      fxState.tap = Math.round(60000 * (taps.length - 1) / (taps[taps.length - 1] - taps[0]) * 10) / 10;
      fxState.auto = false;
    }
  });
  press(refs.fxOn, function () {
    if (anyShift()) {                                  // SHIFT + ON/OFF: RELEASE FX (apaga y corta la cola)
      fxState.on = false;
      if (audio.mixer && audio.mixer.fxUnit(0)) { audio.mixer.fxUnit(0).release(); audio.mixer.fxUnit(1).release(); }
    } else fxState.on = !fxState.on;
  });
  refs.onFxDepth = function (v) { fxState.depth = v; };
  refs.onFxCh = function (k) {
    fxState.ch = k;
    refs.fxCh.forEach(function (sp, j) { sp.classList.toggle('on', j === k); });
  };

  // ---- pantalla encendida mientras se usa ----------------------------------
  var wake = null;
  function requestWake() {
    if (wake || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (w) {
      wake = w; w.addEventListener('release', function () { wake = null; });
    }).catch(function () { /* sin permiso: no pasa nada */ });
  }
  document.addEventListener('visibilitychange', function () { if (audio.ctx) requestWake(); });

  // ---- app instalable y sin conexión ---------------------------------------
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(function () { /* sin service worker: funciona igual con conexión */ });
  }

  // ---- etapa 7: biblioteca ------------------------------------------------
  var lastSaved = ['', ''], lastSaveT = 0;
  function deckSig(d) { return JSON.stringify([d.bpm, d.firstBeat, d.downbeat, d.hotcues, d.memories]); }

  // Lo que cambies en una pista de la biblioteca (BPM, el "1", hot cues) se guarda solo.
  function saveDecks() {
    decks.forEach(function (d, i) {
      if (d.libId === null) return;
      var s = deckSig(d);
      if (s === lastSaved[i]) return;
      lastSaved[i] = s;
      Library.update(d.libId, { bpm: d.bpm, firstBeat: d.firstBeat, downbeat: d.downbeat, hotcues: d.hotcues.slice(), memories: d.memories.slice() })
        .catch(function () { /* la pista se borró: nada que guardar */ });
    });
  }

  // Recalcula BPM y rejilla de una pista guardada con un análisis antiguo. Conserva su octava (½ / ×2) si ya la habías corregido;
  // el "1", los hot cues y las memorias no se tocan.
  function reanalyze(id, buf, meta) {
    var patch = { av: Analyze.VERSION }, a = null, channels = [];
    for (var c = 0; c < Math.min(2, buf.numberOfChannels); c++) channels.push(buf.getChannelData(c));
    try { a = Analyze.analyzeBpm(channels, buf.sampleRate); } catch (e) { a = null; }
    if (a) {
      var nb = a.bpm;
      if (meta.bpm) {
        [0.5, 2].forEach(function (f) { if (Math.abs(Math.log(a.bpm * f / meta.bpm)) < Math.abs(Math.log(nb / meta.bpm))) nb = a.bpm * f; });
      }
      patch.bpm = nb; patch.firstBeat = a.firstBeat;
      if (meta.downbeat != null) {                                  // el "1" se recoloca en el pulso más cercano de la rejilla nueva
        var per = 60 / nb;
        patch.downbeat = Math.max(0, a.firstBeat + Math.round((meta.downbeat - a.firstBeat) / per) * per);
      }
      if (meta.bpm && Math.abs(nb - meta.bpm) > 0.05) flash('BPM recalculado con más precisión: ' + meta.bpm.toFixed(2) + ' → ' + nb.toFixed(2));
    }
    Library.update(id, patch);
    var m = {}; for (var k in meta) m[k] = meta[k];
    for (k in patch) m[k] = patch[k];
    return m;
  }

  function loadFromLibrary(i, id) {
    var deck = decks[i], scr = screens[i], ctx = ensureAudio();
    if (!ctx) return;
    scr.title.textContent = 'Cargando…';
    Promise.all([Library.get(id), Library.audio(id), Library.wave(id)]).then(function (r) {
      var meta = r[0], blob = r[1], wave = r[2];
      if (meta && !blob) {                              // pista sin audio (modo caché): se pide el archivo y se vuelve a guardar
        scr.title.textContent = 'Elige el archivo de: ' + meta.title;
        targetRelink = { i: i, id: id, meta: meta }; targetSample = null; targetDeck = null;
        fileInput.click();
        return;
      }
      if (!meta || !blob) throw new Error('no está');
      Library.update(id, { lastUsed: Date.now() });
      return blob.arrayBuffer().then(function (ab) { return ctx.decodeAudioData(ab); }).then(function (buf) {
        if (!wave) wave = Waveform.computePeaks(buf);
        if (meta.av !== Analyze.VERSION && meta.av !== 'gen') meta = reanalyze(id, buf, meta);   // algoritmo de BPM más preciso: se recalcula una vez
        deck.setTrack(meta.title, buf, wave.peaks, wave.perSec, meta.bpm ? { bpm: meta.bpm, firstBeat: meta.firstBeat } : null);
        deck.bands = wave.bands || null;
        deck.libId = id;
        deck.downbeat = meta.downbeat;
        if (meta.hotcues) deck.hotcues = meta.hotcues.slice();
        if (meta.memories) deck.memories = meta.memories.slice();
        if (meta.downbeat != null) deck.cuePoint = deck.pos = meta.downbeat;   // el cue empieza en el "1"
        deck.setTempo(deck.tempo);
        lastSaved[i] = deckSig(deck);
        scr.title.textContent = (meta.artist ? meta.artist + ' — ' : '') + meta.title;
      });
    }).catch(function () { scr.title.textContent = 'No se pudo cargar de la biblioteca'; });
  }

  // Vuelve a poner el audio a una pista que solo tenía datos y la carga en el deck.
  function relink(rl, file) {
    var scr = screens[rl.i];
    if (file.name !== rl.meta.fileName) flash('Ojo: el archivo no se llama igual que el original (' + rl.meta.fileName + ')');
    scr.title.textContent = 'Guardando… ' + rl.meta.title;
    file.arrayBuffer().then(decodeAnalyze).then(function (r) {
      return Library.putAudio(rl.id, file, { peaks: r.wf.peaks, perSec: r.wf.perSec, bands: r.wf.bands },
        rl.meta.bpm ? null : { bpm: r.analysis ? r.analysis.bpm : 0, firstBeat: r.analysis ? r.analysis.firstBeat : 0 });
    }).then(function () { LibUI.refresh(); loadFromLibrary(rl.i, rl.id); })
      .catch(function () { scr.title.textContent = 'No se pudo leer ese archivo'; });
  }

  LibUI.init(document.getElementById('screen'), {
    decodeAnalyze: decodeAnalyze,
    loadToDeck: loadFromLibrary,
    flash: function (m) { flash(m); },
    onMetaChange: function (id, patch) {
      decks.forEach(function (d, i) {
        if (d.libId !== id) return;
        if (patch.bpm) d.bpm = patch.bpm;
        if (patch.title !== undefined || patch.artist !== undefined) {
          LibUI.refresh().then(function () {
            Library.get(id).then(function (m) { if (m) screens[i].title.textContent = (m.artist ? m.artist + ' — ' : '') + m.title; });
          });
        }
        lastSaved[i] = deckSig(d);
      });
    },
    onRemoved: function (id) { decks.forEach(function (d) { if (d.libId === id) d.libId = null; }); }
  });

  refs.libBtn.btn.addEventListener('click', function () { refs.menu.hidden = true; LibUI.openManager(); });
  // tocar el título de un deck abre la biblioteca para cargar ahí (como djay)
  screens.forEach(function (s, i) {
    s.title.addEventListener('click', function () { ensureAudio(); refs.xyPad.hidden = true; LibUI.openManager(i); });
  });

  // ---- etapa 10: menú, ayuda, vibración, SMART CFX y SMART FADER ----------
  refs.menuBtn.btn.addEventListener('click', function () { refs.menu.hidden = !refs.menu.hidden; vibLabel(); });
  refs.menuClose.btn.addEventListener('click', function () { refs.menu.hidden = true; });
  function vibLabel() {
    refs.vibBtn.btn.textContent = 'VIBRACIÓN: ' + (UI.vibrate() ? 'SÍ' : 'NO');
    refs.splitBtn.btn.textContent = 'SPLIT: CUE ' + (mixState.hp.swap ? 'DER.' : 'IZQ.');
  }
  try { mixState.hp.swap = localStorage.getItem('mesadj.splitswap') === '1'; } catch (e) { /* nada */ }
  refs.splitBtn.btn.addEventListener('click', function () {
    mixState.hp.swap = !mixState.hp.swap;
    try { localStorage.setItem('mesadj.splitswap', mixState.hp.swap ? '1' : '0'); } catch (e) { /* nada */ }
    if (audio.mixer) audio.mixer.setSplitSwap(mixState.hp.swap);
    vibLabel();
    flash('SPLIT: ' + splitHint());
  });
  // color de los botones encendidos y los avisos
  var ACCENTS = [['LIMA', '#c6f432'], ['HIELO', '#e8eefc'], ['TURQUESA', '#2fe6c8'], ['VIOLETA', '#b69cff']], accent = 0;
  try { accent = Math.max(0, ACCENTS.map(function (a) { return a[0]; }).indexOf(localStorage.getItem('mesadj.accent'))); } catch (e) { /* nada */ }
  function applyAccent() {
    document.documentElement.style.setProperty('--accent', ACCENTS[accent][1]);
    refs.colorBtn.btn.textContent = 'COLOR: ' + ACCENTS[accent][0];
  }
  applyAccent();
  refs.colorBtn.btn.addEventListener('click', function () {
    accent = (accent + 1) % ACCENTS.length; applyAccent();
    try { localStorage.setItem('mesadj.accent', ACCENTS[accent][0]); } catch (e) { /* nada */ }
  });
  refs.vibBtn.btn.addEventListener('click', function () { UI.setVibrate(!UI.vibrate()); vibLabel(); UI.haptic(); });

  // Modo ayuda: mientras está activo, tocar un control explica qué hace (y no lo acciona).
  var helpBar = document.createElement('div'), helpOn = false, helpSel = null;
  helpBar.className = 'helpbar'; helpBar.hidden = true;
  helpBar.innerHTML = '<span></span><button type="button">Salir de la ayuda</button>';
  document.body.appendChild(helpBar);
  function setHelp(on) {
    helpOn = on; helpBar.hidden = !on; document.body.classList.toggle('helpmode', on);
    if (helpSel) helpSel.classList.remove('help-sel');
    helpSel = null;
    helpBar.firstChild.innerHTML = '<b>AYUDA</b> · toca cualquier control para ver qué hace.';
  }
  refs.helpBtn.btn.addEventListener('click', function () { refs.menu.hidden = true; setHelp(true); });
  helpBar.lastChild.addEventListener('click', function () { setHelp(false); });
  document.addEventListener('pointerdown', function (e) {
    if (!helpOn || helpBar.contains(e.target)) return;
    var t = e.target.closest && e.target.closest('[data-help]');
    e.preventDefault(); e.stopPropagation();
    if (!t) return;
    if (helpSel) helpSel.classList.remove('help-sel');
    helpSel = t; t.classList.add('help-sel');
    var span = helpBar.firstChild;
    span.textContent = '';
    var b = document.createElement('b'); b.textContent = 'AYUDA · '; span.appendChild(b);
    span.appendChild(document.createTextNode(window.HELP[t.getAttribute('data-help')] || ''));
  }, true);
  document.addEventListener('click', function (e) {
    if (helpOn && !helpBar.contains(e.target)) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // SMART CFX: toque = encender/apagar; SHIFT + toque = elegir efecto (SPACE, DUB ECHO, NOISE)
  var SMART_NAMES = ['', 'SPACE', 'DUB ECHO', 'NOISE'], smartLast = 1;
  mixState.smartCfx = 0; mixState.smartFader = false;
  refs.smartCfx.btn.addEventListener('pointerdown', function () {
    if (shift[0] || shift[1]) { smartLast = smartLast % 3 + 1; mixState.smartCfx = smartLast; }
    else mixState.smartCfx = mixState.smartCfx ? 0 : smartLast;
    refs.smartCfx.setOn(!!mixState.smartCfx);
    if (audio.mixer) audio.mixer.setSmartCfx(mixState.smartCfx);
    flash(mixState.smartCfx ? 'SMART CFX: ' + SMART_NAMES[mixState.smartCfx] + ' (gira CFX; SHIFT + SMART CFX cambia el efecto)' : 'SMART CFX apagado: CFX vuelve a ser solo filtro');
  });

  // SMART FADER: el crossfader lleva el tempo de un BPM al otro y cruza los graves él solo.
  refs.smartFader.btn.addEventListener('pointerdown', function () {
    mixState.smartFader = !mixState.smartFader;
    refs.smartFader.setOn(mixState.smartFader);
    if (mixState.smartFader) {
      decks.forEach(function (d) { d.syncTo = null; });
      flash('SMART FADER: el crossfader ajusta tempo y graves. Es una ayuda: practica también sin él');
    } else {
      flash('SMART FADER apagado');
      if (audio.mixer) { audio.mixer.setSmartLow(0, 0); audio.mixer.setSmartLow(1, 0); }
    }
  });
  function smartFaderTick() {
    if (!mixState.smartFader || !audio.mixer) return;
    var x = mixState.xf, s = Math.max(0, Math.min(1, (x + 0.1) / 0.2));   // cruce de graves en el centro (±10 %)
    audio.mixer.setSmartLow(0, -26 * s);
    audio.mixer.setSmartLow(1, -26 * (1 - s));
    var a = decks[0], b = decks[1];
    if (!(a.playing && b.playing && a.bpm && b.bpm)) return;
    var t = (x + 1) / 2, target = a.bpm * (1 - t) + b.bpm * t;            // de BPM del deck 1 (izquierda) al del deck 2 (derecha)
    [a, b].forEach(function (d, i) {
      var want = target / d.bpm - 1;
      if (Math.abs(want - d.tempo) > 0.0003) setTempoValue(i, want);
    });
  }

  // ---- etapa 9: Escuela -----------------------------------------------------
  /* Prepara la mesa para una lección o un juego: decks parados en su "1" (o en su cue), sin bucles, sin SYNC,
   * tempo a 0, y el mezclador al centro (TRIM, EQ y CFX al centro, faders arriba, crossfader al centro, CUE y efectos
   * apagados). Se respetan el volumen master y la SALIDA / auriculares que hayas elegido. */
  function resetTable() {
    decks.forEach(function (d, i) {
      if (d.scr) d.scratchEnd();
      if (d._roll) d.rollEnd();
      d.pause();
      if (d.loopActive) d.exitLoop();
      d.syncTo = null; adj[i] = null;
      d.setTempo(0); refs.decks[i].tempo.set(0);
      if (d.buffer) { var p = d.downbeat != null ? d.downbeat : d.cuePoint; d.cuePoint = p; d.pos = p; }
    });
    var C = refs.ctrl;
    for (var i = 0; i < 2; i++) {
      mixState.trim[i] = 0.5; C.trim[i].set(0.5);
      ['hi', 'mid', 'low'].forEach(function (b) { mixState.eq[i][b] = 0.5; C[b][i].set(0.5); });
      mixState.cfx[i] = 0; C.cfx[i].set(0);
      mixState.chan[i] = 1; C.chan[i].set(1);
      mixState.hp.cue[i] = false; refs.cueBtns[i].setOn(false);
    }
    mixState.xf = 0; C.xf.set(0);
    fxState.on = false;
    mixState.smartCfx = 0; refs.smartCfx.setOn(false);
    mixState.smartFader = false; refs.smartFader.setOn(false);
    if (audio.mixer) { audio.mixer.apply(mixState); audio.mixer.setSmartCfx(0); audio.mixer.setSmartLow(0, 0); audio.mixer.setSmartLow(1, 0); }
  }
  function pauseAll() { decks.forEach(function (d) { if (d.scr) d.scratchEnd(); d.pause(); }); }

  var schoolApi = { decks: decks, mixState: mixState, fxState: fxState, refs: refs, flash: function (m) { flash(m); },
                resetTable: resetTable, pauseAll: pauseAll, setFold: setFold, isFolded: function () { return refs.decks[0].root.classList.contains('folded'); },
                loadFromLibrary: loadFromLibrary, audio: audio, vu: function (i) { return vuShown[i]; } };
  Profe.init(schoolApi);
  School.init(schoolApi, document.getElementById('screen'), refs.smid);
  refs.schoolBtn.btn.addEventListener('click', function () { refs.menu.hidden = true; ensureAudio(); School.open(); });
  refs.classBtn.btn.addEventListener('click', function () { refs.menu.hidden = true; ensureAudio(); School.open(); });

  // ---- etapa 8: pad XY (extra, no existe en la FLX4) ----------------------
  // Mientras el dedo está en el pad, el Beat FX suena: horizontal = tiempo (pulsos), vertical = cantidad.
  // Al soltar, todo vuelve a como estaba en los controles de Beat FX.
  (function () {
    var area = refs.xyArea, dot = refs.xyDot, ptr = null, prev = null, B = BeatFx.BEATS;
    B.forEach(function (b, k) {
      var l = area.appendChild(document.createElement('span'));
      l.className = 'xl'; l.textContent = BeatFx.beatLabel(b); l.style.left = (k + 0.5) / B.length * 100 + '%';
    });
    [['100%', '4%'], ['50%', '48%'], ['0%', '88%']].forEach(function (y) {
      var l = area.appendChild(document.createElement('span'));
      l.className = 'yl'; l.textContent = y[0]; l.style.top = y[1];
    });
    function title() {
      refs.xyTitle.textContent = 'PAD XY · ' + BeatFx.TYPES[fxState.type] + ' (cámbialo con ▼▲) · ← → tiempo, ↑ cantidad · extra: la FLX4 no lo tiene';
    }
    function setFrom(e) {
      var r = area.getBoundingClientRect();
      var x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
      fxState.beat = Math.min(B.length - 1, Math.floor(x * B.length));
      fxState.depth = 1 - y;
      dot.style.left = x * 100 + '%'; dot.style.top = y * 100 + '%';
    }
    area.addEventListener('pointerdown', function (e) {
      if (ptr !== null) return;
      e.preventDefault();
      try { area.setPointerCapture(e.pointerId); } catch (x) { /* nada */ }
      ptr = e.pointerId;
      prev = { beat: fxState.beat, depth: fxState.depth, on: fxState.on };
      setFrom(e); fxState.on = true; dot.hidden = false;
    });
    area.addEventListener('pointermove', function (e) { if (e.pointerId === ptr) setFrom(e); });
    function up(e) {
      if (e.pointerId !== ptr) return;
      ptr = null; dot.hidden = true;
      fxState.beat = prev.beat; fxState.depth = prev.depth; fxState.on = prev.on;
    }
    area.addEventListener('pointerup', up);
    area.addEventListener('pointercancel', up);
    refs.xyBtn.btn.addEventListener('click', function () {
      refs.menu.hidden = true;
      refs.xyPad.hidden = !refs.xyPad.hidden;
      if (!refs.xyPad.hidden) { LibUI.toggleBrowser(false); title(); }
    });
    refs.xyClose.addEventListener('click', function () { refs.xyPad.hidden = true; });
    [refs.fxUp, refs.fxDown].forEach(function (b) { b.btn.addEventListener('pointerdown', function () { setTimeout(title, 0); }); });
  })();

  // BROWSE: arrastrar arriba/abajo = girar (un paso cada 16 px); tocar sin mover = abrir/cerrar la lista
  (function () {
    var dial = refs.browseDial, ptr = null, y0 = 0, acc = 0, moved = false, ang = 0;
    dial.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      try { dial.setPointerCapture(e.pointerId); } catch (x) { /* nada */ }
      ptr = e.pointerId; y0 = e.clientY; acc = 0; moved = false;
    });
    dial.addEventListener('pointermove', function (e) {
      if (e.pointerId !== ptr) return;
      acc += e.clientY - y0; y0 = e.clientY;
      while (Math.abs(acc) >= 16) {
        var n = acc > 0 ? 1 : -1;                          // hacia abajo = siguiente pista
        acc -= n * 16; moved = true;
        if (!LibUI.isBrowsing()) LibUI.toggleBrowser(true);
        LibUI.step(n);
        ang += n * 18; refs.browseInd.style.transform = 'rotate(' + ang + 'deg)';
      }
    });
    function up(e) {
      if (e.pointerId !== ptr) return;
      ptr = null;
      if (!moved) LibUI.toggleBrowser();
    }
    dial.addEventListener('pointerup', up);
    dial.addEventListener('pointercancel', function () { ptr = null; });
  })();

  // mezclador: guardan la posición del control y, si el audio ya está en marcha, la aplican
  refs.onTrim = function (i, v) { mixState.trim[i] = v; if (audio.mixer) audio.mixer.setTrim(i, v); };
  refs.onEq = function (i, band, v) { mixState.eq[i][band] = v; refs.ctrl[band][i].set(v); if (audio.mixer) audio.mixer.setEq(i, band, v); };
  refs.onCfx = function (i, x) { mixState.cfx[i] = x; refs.ctrl.cfx[i].set(x); if (audio.mixer) audio.mixer.setCfx(i, x); };
  refs.onChannel = function (i, v) { mixState.chan[i] = v; if (audio.mixer) audio.mixer.setChannel(i, v); };
  refs.onCrossfader = function (x) { mixState.xf = x; if (audio.mixer) audio.mixer.setCrossfader(x); };
  refs.onMaster = function (v) { mixState.master = v; if (audio.mixer) audio.mixer.setMaster(v); };

  // asa para depurar desde la consola del navegador
  window.MesaDJ = { setFold: setFold, audio: audio, decks: decks, mixState: mixState, padMode: padMode, fxState: fxState, loadFromLibrary: loadFromLibrary };

  // ---- bucle de dibujo ---------------------------------------------------
  var jogAngle = [null, null], ringPct = [null, null], lastStatus = 0;
  var vuLevel = [0, 0], vuShown = [-1, -1];

  function lamp(b, on) { if (b._on !== on) { b._on = on; b.setOn(on); } }   // solo se toca la página si la luz cambia

  // Vúmetro del canal i: sube al instante y baja despacio; solo se mide si el deck suena.
  function updateVu(i) {
    var pk = audio.mixer && decks[i].playing ? audio.mixer.peak(i) : 0;
    vuLevel[i] = Math.max(pk, vuLevel[i] * 0.78);
    var n = Mixer.curves.ledCount(vuLevel[i]);
    if (n === vuShown[i]) return;
    vuShown[i] = n;
    refs.vu[i].forEach(function (led, k) { led.classList.toggle('on', 5 - k < n); }); // los LEDs van de arriba a abajo
  }

  // Reloj para dibujar: sigue al del audio sin sus saltos y descuenta lo que tarda en llegar a tus oídos.
  var vOff = null, vLat = 0;
  function visualClock(now) {
    var c = audio.ctx;
    if (!c || c.state !== 'running') { vOff = null; Deck.visualT = null; return; }
    var t = c.currentTime, n = now / 1000, e = vOff === null ? 1 : t - (n + vOff);
    if (Math.abs(e) > 0.12) vOff = t - n; else vOff += e * 0.04;
    var l = Math.max(0, Math.min(0.3, c.outputLatency || c.baseLatency || 0));
    vLat = vLat ? vLat + (l - vLat) * 0.02 : l;
    Deck.visualT = n + vOff - vLat;
  }

  // Si el aparato no llega, las ondas bajan de resolución solas (se nota poco y descarga mucho).
  var lastF = 0, slow = 0, level = 0;
  function watchSpeed(now) {
    var dt = now - lastF; lastF = now;
    if (dt > 250 || document.hidden || !(decks[0].playing || decks[1].playing)) return;
    slow = slow * 0.99 + (dt > 22 ? 0.01 : 0);
    if (slow > 0.4 && level < 2) { level++; slow = 0; Waveform.setQuality(level === 1 ? 1.5 : 1); }
  }

  var lastUi = 0;
  function frame(now) {
    visualClock(now); watchSpeed(now);
    var ui30 = now - lastUi > 30, cover = document.querySelector('.libmgr:not([hidden])');   // textos, pads y luces: 30 veces por segundo bastan
    if (ui30) lastUi = now;
    for (var i = 0; i < 2; i++) {
      var d = decks[i], s = screens[i], ui = refs.decks[i], fold = ui.root.classList.contains('folded');
      var pos = d.position(), dur = d.duration;
      if (nudgeHeld[i]) { jogMoveT[i] = now; d.setBend(0.04 * nudgeHeld[i]); }   // botones Frenar / Empujar: como girar el anillo del jog
      followSync(i);
      if (d.scr) d.scratchTick();
      // el empujón del jog se apaga solo en cuanto el dedo deja de moverse
      if (d.bend !== 0 && now - jogMoveT[i] > 70) { var bb = d.bend * 0.6; d.setBend(Math.abs(bb) < 0.002 ? 0 : bb); }
      if (!fold && !cover) {                                                     // jog: gira a 33⅓ rpm y el anillo muestra el progreso
        var ang = Math.round(((d.buffer ? d.viewPosition() : 0) * 200 % 360) * 2) / 2;
        if (ang !== jogAngle[i]) { jogAngle[i] = ang; ui.jplat.style.transform = 'rotate(' + ang + 'deg)'; }
        var pct = dur ? Math.round(pos / dur * 1000) / 10 : 0;
        if (pct !== ringPct[i]) { ringPct[i] = pct; ui.jog.style.setProperty('--p', pct + '%'); }
      }
      if (!ui30) continue;

      var bpm = d.currentBpm();
      setText(s.bpm, 'bpm', s, bpm ? bpm.toFixed(1) : '--.-');
      setText(s.tempo, 'tempo', s, (d.tempo >= 0 ? '+' : '–') + Math.abs(d.tempo * 100).toFixed(1) + '%');
      setText(s.time, 'time', s, fmt(pos));
      setText(s.remain, 'remain', s, d.buffer ? fmtShort((dur - pos) / d.rate) : '-0:00');
      setText(s.phrase, 'phrase', s, phraseText(d, pos));
      if (d.buffer && !cover) {
        Waveform.drawOverview(s.ov, d, colors[i]);
        if (!s.wf.hidden) Waveform.drawScroll(s.wf, d, colors[i]);
      }
      updateVu(i);
      updatePads(i);
      var dmx = ui.dmix;                                                       // los faders del disco plegado siguen a los knobs del mezclador
      if (dmx && fold) {
        ['low', 'mid', 'hi'].forEach(function (b) { if (Math.abs(dmx[b].get() - mixState.eq[i][b]) > 1e-4) dmx[b].set(mixState.eq[i][b]); });
        if (Math.abs(dmx.cfx.get() - mixState.cfx[i]) > 1e-4) dmx.cfx.set(mixState.cfx[i]);
      }
      lamp(ui.sync, !!d.syncTo);
      lamp(ui.bIn, d.loopActive); lamp(ui.bOut, d.loopActive); lamp(ui.bLoop4, d.loopActive);
      ui.bIn.btn.classList.toggle('blink', adj[i] === 'in'); ui.bOut.btn.classList.toggle('blink', adj[i] === 'out');
      lamp(ui.play, !!(d.playing || (d.scr && d.scr.was)));
      lamp(ui.cue, !!(d.cuePreview || (d.buffer && !d.playing && Math.abs(d.pos - d.cuePoint) < 0.02)));
    }
    if (!refs.smid.classList.contains('coaching') && (decks[0].buffer || decks[1].buffer) && !cover) Waveform.drawDual(refs.dual, decks, colors);
    applyBeatFx();
    updateFxInfo();
    if (now - lastSaveT > 1500) { lastSaveT = now; saveDecks(); }
    School.tick();
    try { Profe.tick(); } catch (e) { console.error(e); Profe.close(); flash('La clase ha fallado y la he cerrado. La mesa sigue funcionando.'); }
    smartFaderTick();
    if (now - lastStatus > 1000 && now > flashUntil) {
      lastStatus = now;
      var c = audio.ctx;
      if (!c) refs.status.textContent = 'Toca LOAD para empezar';
      else {
        var lat = ((c.baseLatency || 0) + (c.outputLatency || 0)) * 1000;
        refs.status.textContent = Math.round(c.sampleRate / 100) / 10 + ' kHz · latencia ' +
          (lat ? '~' + Math.round(lat) + ' ms' : 'n/d') + (c.state !== 'running' ? ' · toca para activar' : '');
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
