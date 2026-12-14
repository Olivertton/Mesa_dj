/* Une el panel con los decks: carga de archivos, controles activos y bucle de dibujo. */
(function () {
  'use strict';

  var refs = Panel.build(document.getElementById('screen'), document.getElementById('panel'));
  var decks = [new Deck(1), new Deck(2)];
  var colors = ['#3da9ff', '#ff4fa3'];
  var audio = { ctx: null, mixer: null };
  // Posición actual de los controles del mezclador (se aplica en cuanto arranca el audio).
  var mixState = {
    trim: [0.5, 0.5], chan: [1, 1], xf: 0, master: 0.8,
    eq: [{ low: 0.5, mid: 0.5, hi: 0.5 }, { low: 0.5, mid: 0.5, hi: 0.5 }], cfx: [0, 0]
  };
  var fileInput = document.getElementById('file');
  var targetDeck = null;

  // ---- audio -------------------------------------------------------------
  function ensureAudio() {
    if (!audio.ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audio.ctx = new AC({ latencyHint: 'interactive' });
      audio.mixer = new Mixer(audio.ctx);
      audio.mixer.apply(mixState);
      decks.forEach(function (d, i) { d.init(audio.ctx, audio.mixer.input(i)); });
    }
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
      remain: s.querySelector('.dremain'),
      ov: s.querySelector('.ov'), wf: s.querySelector('.wf'),
      half: s.querySelector('.half'), dbl: s.querySelector('.dbl'),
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
  function fmtShort(t) {
    t = Math.max(0, Math.round(t));
    var m = Math.floor(t / 60), s = t % 60;
    return '-' + m + ':' + (s < 10 ? '0' : '') + s;
  }

  // ---- carga de pistas ---------------------------------------------------
  function loadFile(deck, scr, file) {
    var ctx = ensureAudio();
    if (!ctx) { scr.title.textContent = 'Este navegador no soporta Web Audio'; return; }
    var name = file.name.replace(/\.[^.]+$/, '');
    scr.title.textContent = 'Cargando… ' + name;
    file.arrayBuffer()
      .then(function (ab) { return ctx.decodeAudioData(ab); })
      .then(function (buf) {
        scr.title.textContent = 'Analizando… ' + name;
        return new Promise(function (resolve) {
          setTimeout(function () {
            var wf = Waveform.computePeaks(buf);
            var channels = [];
            for (var c = 0; c < Math.min(2, buf.numberOfChannels); c++) channels.push(buf.getChannelData(c));
            var analysis = null;
            try { analysis = Analyze.analyzeBpm(channels, buf.sampleRate); } catch (e) { analysis = null; }
            deck.setTrack(name, buf, wf.peaks, wf.perSec, analysis);
            deck.setTempo(deck.tempo);
            scr.title.textContent = name;
            resolve();
          }, 30);
        });
      })
      .catch(function () {
        scr.title.textContent = 'No se pudo leer ese archivo (¿es un audio?)';
      });
  }

  fileInput.addEventListener('change', function () {
    var f = fileInput.files && fileInput.files[0];
    var d = targetDeck;
    fileInput.value = '';
    if (f && d !== null) loadFile(decks[d], screens[d], f);
  });

  [0, 1].forEach(function (i) {
    // LOAD
    refs.decks[i].load.btn.addEventListener('click', function () {
      targetDeck = i;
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
      deck.playButton();
    });
    ui.cue.btn.addEventListener('pointerdown', function () { deck.cueDown(); });
    ui.cue.btn.addEventListener('pointerup', function () { deck.cueUp(); });
    ui.cue.btn.addEventListener('pointercancel', function () { deck.cueUp(); });

    // ½ / ×2
    screens[i].half.addEventListener('click', function () { deck.scaleBpm(0.5); });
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
  var shift = [false, false], jogMoveT = [0, 0], flashUntil = 0;

  // Mensaje breve en la pantalla central (se sustituye al cabo de unos segundos).
  function flash(msg) { refs.status.textContent = msg; flashUntil = performance.now() + 3500; }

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

  function setupDeck(i) {
    var d = decks[i], ui = refs.decks[i];
    ui.shift.btn.addEventListener('pointerdown', function () { shift[i] = true; ui.shift.setOn(true); });
    function shiftUp() { shift[i] = false; ui.shift.setOn(false); }
    ui.shift.btn.addEventListener('pointerup', shiftUp);
    ui.shift.btn.addEventListener('pointercancel', shiftUp);

    ui.sync.btn.addEventListener('pointerdown', function () { syncPress(i); });
    ui.bIn.btn.addEventListener('pointerdown', function () { d.loopInPress(); });
    ui.bOut.btn.addEventListener('pointerdown', function () { d.loopOutPress(); });
    ui.bLoop4.btn.addEventListener('pointerdown', function () { d.loop4Press(); });
    ui.bHalf.btn.addEventListener('pointerdown', function () { d.loopScale(0.5); });
    ui.bDouble.btn.addEventListener('pointerdown', function () { d.loopScale(2); });

    // Jog: sonando, girarlo empuja (pitch bend: más rápido en sentido horario); en pausa, busca y deja oír un fragmento.
    var jog = ui.jog, ptr = null, lastAng = 0, lastT = 0, omega = 0;
    function ang(e) {
      var r = jog.getBoundingClientRect();
      return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
    }
    jog.addEventListener('pointerdown', function (e) {
      if (ptr !== null || !d.buffer) return;
      e.preventDefault();
      try { jog.setPointerCapture(e.pointerId); } catch (x) { /* nada */ }
      ptr = e.pointerId; lastAng = ang(e); lastT = performance.now(); omega = 0;
    });
    jog.addEventListener('pointermove', function (e) {
      if (e.pointerId !== ptr) return;
      var a = ang(e), t = performance.now(), da = a - lastAng;
      if (da > 180) da -= 360; else if (da < -180) da += 360;
      var dt = Math.max(1, t - lastT) / 1000;
      lastAng = a; lastT = t; jogMoveT[i] = t;
      if (d.playing) {
        omega = 0.5 * omega + 0.5 * (da / dt);                 // °/s; positivo = sentido horario
        d.setBend(Math.max(-0.2, Math.min(0.2, omega / 3000)));
      } else {
        d.scrub(da / 200 * (shift[i] ? 10 : 1));               // 200°/s = 1 s de pista (el plato gira a 33⅓ rpm); SHIFT = búsqueda rápida
      }
    });
    function jogEnd(e) { if (e.pointerId === ptr) ptr = null; }
    jog.addEventListener('pointerup', jogEnd);
    jog.addEventListener('pointercancel', jogEnd);
  }
  [0, 1].forEach(setupDeck);

  // mezclador: guardan la posición del control y, si el audio ya está en marcha, la aplican
  refs.onTrim = function (i, v) { mixState.trim[i] = v; if (audio.mixer) audio.mixer.setTrim(i, v); };
  refs.onEq = function (i, band, v) { mixState.eq[i][band] = v; if (audio.mixer) audio.mixer.setEq(i, band, v); };
  refs.onCfx = function (i, x) { mixState.cfx[i] = x; if (audio.mixer) audio.mixer.setCfx(i, x); };
  refs.onChannel = function (i, v) { mixState.chan[i] = v; if (audio.mixer) audio.mixer.setChannel(i, v); };
  refs.onCrossfader = function (x) { mixState.xf = x; if (audio.mixer) audio.mixer.setCrossfader(x); };
  refs.onMaster = function (v) { mixState.master = v; if (audio.mixer) audio.mixer.setMaster(v); };

  // asa para depurar desde la consola del navegador
  window.MesaDJ = { audio: audio, decks: decks, mixState: mixState };

  // ---- bucle de dibujo ---------------------------------------------------
  var jogAngle = [null, null], ringPct = [null, null], lastStatus = 0;
  var vuLevel = [0, 0], vuShown = [-1, -1];

  // Vúmetro del canal i: sube al instante y baja despacio; solo se mide si el deck suena.
  function updateVu(i) {
    var pk = audio.mixer && decks[i].playing ? audio.mixer.peak(i) : 0;
    vuLevel[i] = Math.max(pk, vuLevel[i] * 0.88);
    var n = Mixer.curves.ledCount(vuLevel[i]);
    if (n === vuShown[i]) return;
    vuShown[i] = n;
    refs.vu[i].forEach(function (led, k) { led.classList.toggle('on', 5 - k < n); }); // los LEDs van de arriba a abajo
  }

  function frame(now) {
    for (var i = 0; i < 2; i++) {
      var d = decks[i], s = screens[i], ui = refs.decks[i];
      var pos = d.position(), dur = d.duration;

      var bpm = d.currentBpm();
      setText(s.bpm, 'bpm', s, bpm ? bpm.toFixed(1) : '--.-');
      setText(s.tempo, 'tempo', s, (d.tempo >= 0 ? '+' : '–') + Math.abs(d.tempo * 100).toFixed(1) + '%');
      setText(s.time, 'time', s, fmt(pos));
      setText(s.remain, 'remain', s, d.buffer ? fmtShort((dur - pos) / d.rate) : '-0:00');

      if (d.buffer) {
        Waveform.drawOverview(s.ov, d, colors[i]);
        Waveform.drawScroll(s.wf, d, colors[i]);
      }

      updateVu(i);
      followSync(i);
      // el empujón del jog se apaga solo en cuanto el dedo deja de moverse
      if (d.bend !== 0 && now - jogMoveT[i] > 70) { var bb = d.bend * 0.6; d.setBend(Math.abs(bb) < 0.002 ? 0 : bb); }
      ui.sync.setOn(!!d.syncTo);
      ui.bIn.setOn(d.loopActive); ui.bOut.setOn(d.loopActive); ui.bLoop4.setOn(d.loopActive);
      ui.play.setOn(d.playing);
      ui.cue.setOn(d.cuePreview || (d.buffer && !d.playing && Math.abs(d.pos - d.cuePoint) < 0.02));

      // jog: gira a 33⅓ rpm y el anillo muestra el progreso de la pista
      var ang = Math.round(((pos * 200) % 360) * 2) / 2;
      if (ang !== jogAngle[i]) { jogAngle[i] = ang; ui.jplat.style.transform = 'rotate(' + ang + 'deg)'; }
      var pct = dur ? Math.round(pos / dur * 1000) / 10 : 0;
      if (pct !== ringPct[i]) { ringPct[i] = pct; ui.jog.style.setProperty('--p', pct + '%'); }
    }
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
