/* El Profe: clases en las que la mesa toca sola, luego tocáis juntos y luego tocas tú.
 *
 * Cada transición está escrita como una PARTITURA: una lista de acciones colocadas en compases respecto a un punto del
 * deck 1 (el "ancla"). La misma partitura sirve para todo:
 *   - Escucha: dos fragmentos (mal / bien) y una mini prueba de oído.
 *   - Míralo:  la app mueve los controles y lo cuenta en voz alta.
 *   - Juntos:  tú mueves; cada control te avisa con cuenta atrás y la música te ESPERA si te pierdes.
 *   - Solo:    sin ayudas. Se graba el audio y se compara tu mezcla con la partitura.
 * También lleva la portada de la Escuela: la sesión de hoy y el camino completo. */
(function (root) {
  'use strict';
  var A = null, D = {}, X = null, C = null;     // X: partitura en marcha · C: clase abierta { cls, mine }
  var alive = 0;                                // sube al cerrar una clase: invalida lo que quedara pendiente

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function R() { return A.refs; }
  function ls(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

  // ---------- controles: leerlos, moverlos y encontrarlos en pantalla ----------
  var NAMES = { chan: 'Fader ', low: 'LOW ', mid: 'MID ', hi: 'HI ', cfx: 'CFX ' };
  function split(c) { var m = /^([a-zA-Z]+)(\d?)$/.exec(c); return [m[1], m[2] === '' ? null : +m[2]]; }
  function get(c) {
    var p = split(c), m = A.mixState;
    if (p[0] === 'chan') return m.chan[p[1]];
    if (p[0] === 'cfx') return m.cfx[p[1]];
    if (p[0] === 'xf') return m.xf;
    if (p[0] === 'fx') return A.fxState.on ? 1 : 0;
    if (p[0] === 'play') return A.decks[p[1]].playing ? 1 : 0;
    return m.eq[p[1]][p[0]];
  }
  function set(c, v) {
    var p = split(c), r = R();
    if (p[0] === 'chan') { r.ctrl.chan[p[1]].set(v); r.onChannel(p[1], v); }
    else if (p[0] === 'cfx') r.onCfx(p[1], v);
    else if (p[0] === 'xf') { r.ctrl.xf.set(v); r.onCrossfader(v); }
    else if (p[0] === 'fx') A.fxState.on = !!v;
    else r.onEq(p[1], p[0], v);
  }
  function folded() { return R().decks[0].root.classList.contains('folded'); }
  function elOf(c) {
    var p = split(c), r = R(), i = p[1];
    if (p[0] === 'play') return r.decks[i].play.btn;
    if (p[0] === 'fx') return r.fxOn.btn;
    if (p[0] === 'chan') return r.chanFaders[i];
    if (p[0] === 'xf') return r.xfader;
    if (p[0] === 'nudgeL') return folded() ? r.decks[i].nudgeDown : r.decks[i].jog;
    if (p[0] === 'nudgeR') return folded() ? r.decks[i].nudgeUp : r.decks[i].jog;
    if (p[0] === 'nudge') return folded() ? r.decks[i].nudgeDown.parentNode : r.decks[i].jog;
    if (folded() && r.decks[i].dmix[p[0]]) return r.decks[i].dmix[p[0]].el;
    return r.ctrl[p[0]][i].el;
  }
  // volumen con el que se oye un canal en la sala (fader × crossfader)
  function eff(i) {
    var m = A.mixState, g = i === 0 ? (m.xf <= 0 ? 1 : 1 - m.xf) : (m.xf >= 0 ? 1 : 1 + m.xf);
    return m.chan[i] * g;
  }

  // ---------- voz ----------
  var voiceOn = true, voice = null;
  try { voiceOn = localStorage.getItem('mesadj.voice') !== '0'; } catch (e) { /* nada */ }
  function findVoice() {
    if (!root.speechSynthesis) return;
    var v = root.speechSynthesis.getVoices().filter(function (x) { return /^es/i.test(x.lang); });
    voice = v.filter(function (x) { return /es[-_]ES/i.test(x.lang); })[0] || v[0] || null;
  }
  if (root.speechSynthesis) { findVoice(); try { root.speechSynthesis.addEventListener('voiceschanged', findVoice); } catch (e) { /* nada */ } }
  var duckT = 0, clip = null, clips = {}, talkEnd = 0;
  function duck(on) {                             // la música se aparta mientras habla: queda de fondo, sin pararse
    var mx = A.audio.mixer; clearTimeout(duckT);
    if (mx) mx.outSum.gain.setTargetAtTime(on ? 0.16 : 1, A.audio.ctx.currentTime, on ? 0.06 : 0.25);
  }
  function hush() {
    talkEnd = 0; speakId++;
    if (clip) { try { clip.onended = null; clip.stop(); } catch (e) { /* nada */ } clip = null; }
    if (root.speechSynthesis) root.speechSynthesis.cancel();
    duck(false);
  }
  function talking() { return performance.now() < talkEnd; }
  // Cada frase del profe está grabada en voz/<código>.mp3 (herramientas/voz.py). El código sale del propio texto.
  function code(t) { var h = 2166136261; for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return ('0000000' + (h >>> 0).toString(16)).slice(-8); }
  var speakId = 0;
  function speak(t) {
    if (!voiceOn) return;
    hush();
    var id = ++speakId, k = code(t), ctx = A.audio.ctx, len = (root.VOZ || {})[k];
    if (!len || !ctx) return speakDevice(t);
    talkEnd = performance.now() + len * 1000 + 150;
    (clips[k] || (clips[k] = fetch('voz/' + k + '.mp3').then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(function (z) { return ctx.decodeAudioData(z); }))).then(function (buf) {
      if (id !== speakId) return;
      var n = clip = ctx.createBufferSource(); n.buffer = buf;
      n.connect(A.audio.mixer ? A.audio.mixer.softClip : ctx.destination);   // después del limitador: la música no la aplasta
      n.onended = function () { if (clip === n) { clip = null; talkEnd = 0; duck(false); } };
      talkEnd = performance.now() + buf.duration * 1000 + 100;
      duck(true); n.start();
    }).catch(function () { delete clips[k]; if (id === speakId) speakDevice(t); });
  }
  // De reserva: la voz que traiga el aparato
  function speakDevice(t) {
    talkEnd = 0;
    if (!voice || !root.speechSynthesis) return;
    var u = new SpeechSynthesisUtterance(t);
    u.voice = voice; u.lang = voice.lang; u.rate = 1.08;
    u.onend = u.onerror = function () { duck(false); talkEnd = 0; };
    talkEnd = performance.now() + 1500 + t.length * 90;
    duck(true); root.speechSynthesis.speak(u);
    duckT = setTimeout(function () { duck(false); }, 1500 + t.length * 90);   // por si el navegador no avisa del final
  }
  function say(t, quiet) { D.text.textContent = t; if (!quiet) speak(t); }

  // ---------- las clases ----------
  // at: compás respecto al ancla · dur: compases que dura el movimiento (0 = de golpe)
  var CLASSES = {
    mesa: { title: 'La mesa en 5 minutos', kind: 'eco', desc: 'Yo toco un control, oyes qué hace y lo repites tú. Al acabar habrás hecho tu primer cambio entre dos temas.' },
    break: {
      title: 'Entrar por el break', desc: 'Tu primera mezcla. El bombo del tema que suena se va y en ese hueco metes el nuevo.',
      why: 'En el break desaparece el bombo del tema que suena. Si metes ahí el tema nuevo, no hay dos bombos que cuadrar ni dos bajos que se peleen. Por eso es la primera mezcla que se aprende.',
      anchor: 64, mineAnchor: function (d) { return d.hotcues[3]; }, from: -8, to: 20, solo: -12,
      ev: [{ c: 'play1', at: 0, n: 'PLAY del deck 2' }, { c: 'chan0', to: 0, at: 8, dur: 6, n: 'Fader 1 abajo, poco a poco' }],
      say: [[-8, 'Suena el deck uno. En ocho compases llega su break. Mira las ondas: lo que viene por la derecha es lo que va a sonar.'],
        [-3, 'Tengo el deck dos parado en su primer bombo, con el fader arriba. Dedo en PLAY.'],
        [0.4, '¡Ahora! El bombo del uno se va y entra el del dos, justo en el uno de la frase.'],
        [7, 'Con calma, bajo el fader del deck uno. Tengo hasta que vuelva su bombo.'],
        [15, 'Fuera. Ya solo suena el tema nuevo.']],
      ab: { bad: { label: 'Antes de tiempo', note: 'Dos bombos y dos bajos a la vez: suena a barro.', from: -6, to: 1, ev: [{ c: 'play1', at: -4 }] },
        good: { label: 'En el break', note: 'Uno sale y el otro entra. Limpio.', from: -4, to: 4, ev: [{ c: 'play1', at: 0 }] } }
    },
    drop: {
      title: 'Cambio directo al drop', desc: 'Dos manos a la vez: cortas un tema y el otro entra ya en su parte más fuerte.', need5: true,
      why: 'Aquí no hay mezcla larga: es un corte. Todo depende del momento. En el 1 de la frase suena a decisión; medio compás tarde suena a error.',
      anchor: 64, mineAnchor: function (d) { return d.hotcues[3]; }, from: -8, to: 8, solo: -12, cue2: 4,
      ev: [{ c: 'play1', at: 0, n: 'PLAY del deck 2' }, { c: 'chan0', to: 0, at: 0, n: 'Fader 1 abajo de golpe' }],
      say: [[-8, 'El deck dos está parado en su pad cinco, donde vuelve el bombo con todo.'],
        [-4, 'Una mano en el fader uno, la otra en PLAY. Cuento: quedan cuatro compases.'],
        [0.4, '¡Corte! Las dos manos a la vez, en el uno. Sin huecos.']],
      ab: { bad: { label: 'Medio compás tarde', note: 'Se queda un hueco y la pista se para.', from: -4, to: 4, ev: [{ c: 'chan0', to: 0, at: 0 }, { c: 'play1', at: 0.5 }] },
        good: { label: 'En el 1', note: 'El golpe cae donde el cuerpo lo espera.', from: -4, to: 4, ev: [{ c: 'chan0', to: 0, at: 0 }, { c: 'play1', at: 0 }] } }
    },
    eco: {
      title: 'Salida con eco', desc: 'Como el corte, pero dejando una cola: el tema viejo se deshace mientras entra el nuevo.', need5: true, echo: true,
      why: 'El eco repite el último golpe y lo va apagando. Tapa el corte y te da un margen de medio segundo que se agradece mucho cuando estás empezando.',
      anchor: 48, mineAnchor: function (d) { return d.hotcues[3] - 16 * 240 / d.bpm; }, from: -8, to: 8, solo: -12, cue2: 4,
      ev: [{ c: 'fx', to: 1, at: -1, n: 'Enciende el eco (ON/OFF)' }, { c: 'play1', at: 0, n: 'PLAY del deck 2' }, { c: 'chan0', to: 0, at: 0, n: 'Fader 1 abajo de golpe' },
        { c: 'fx', to: 0, at: 3, n: 'Apaga el eco' }],
      say: [[-8, 'He dejado el Beat FX en ECHO, solo para el canal uno, con un pulso de tiempo.'],
        [-4, 'En el último compás de la frase enciendo el eco. Escucha cómo se repite el bombo.'],
        [0.4, 'Corto el uno, entra el dos, y la cola del eco se queda flotando.'],
        [3.4, 'Eco apagado, para que no me sorprenda en la siguiente.']],
      ab: { bad: { label: 'Sin eco', note: 'El corte se oye seco, de golpe.', from: -4, to: 4, ev: [{ c: 'chan0', to: 0, at: 0 }, { c: 'play1', at: 0 }] },
        good: { label: 'Con eco', note: 'El tema viejo se despide.', from: -4, to: 4, ev: [{ c: 'fx', to: 1, at: -1 }, { c: 'chan0', to: 0, at: 0 }, { c: 'play1', at: 0 }, { c: 'fx', to: 0, at: 3 }] } }
    },
    cuadre: {
      title: 'Cuadrar los bombos', desc: 'Cómo suena un galope, y cómo lo quito empujando o frenando un poco.', then: 'nudge',
      why: 'Dos bombos juntos tienen que sonar como uno solo. Si se separan unas centésimas se oye doble, como un galope. En la mesa real pasa siempre, y se corrige con toques cortos.',
      anchor: 32, mineAnchor: function (d) { return Math.max(d.downbeat, d.hotcues[3] - 32 * 240 / d.bpm); }, from: -2, to: 24, solo: -2,
      ev: [{ c: 'play1', at: 0, n: 'PLAY del deck 2' }, { c: 'shift1', to: 0.17, at: 4 }, { c: 'nudge1', to: -0.17, at: 9, n: 'Frenar deck 2' },
        { c: 'shift1', to: -0.17, at: 14 }, { c: 'nudge1', to: 0.17, at: 19, n: 'Empujar deck 2' }],
      say: [[-2, 'Ahora los dos bombos caen juntos. Suena a uno solo.'], [4.3, 'Lo he descuadrado. ¿Oyes el galope? Pa-pam, pa-pam. El deck dos va por delante.'],
        [8.5, 'Va por delante, así que lo freno un momento, y suelto.'], [11, 'Un solo golpe otra vez. Mira cómo coinciden las ondas.'],
        [14.3, 'Ahora va por detrás. El galope suena parecido, y es normal que dudes.'], [18.3, 'Lo empujo. Si hubiera ido a peor, probaría hacia el otro lado. Ese es todo el truco.'], [22.4, 'Cuadrado.']],
      ab: { bad: { label: 'Descuadrados', note: 'Galope: cada golpe suena doble.', from: 4, to: 10, off: 0.17, ev: [{ c: 'play1', at: 0 }] },
        good: { label: 'Cuadrados', note: 'Dos temas, un solo bombo.', from: 4, to: 10, ev: [{ c: 'play1', at: 0 }] } }
    },
    graves: {
      title: 'El cruce de graves', desc: 'La mezcla larga del techno. Los dos temas suenan juntos medio minuto y sigue sonando limpio.',
      why: 'El bombo y el bajo ocupan casi todo el sitio. Pueden sonar dos temas a la vez, pero solo uno puede tener los graves. En el 1 de la frase le pasas el peso de uno a otro.',
      anchor: 32, mineAnchor: function (d) { return Math.max(d.downbeat + 4 * 240 / d.bpm, d.hotcues[3] - 32 * 240 / d.bpm); }, from: -7, to: 30, solo: -12,
      prep: { chan1: 0, low1: 0 },
      ev: [{ c: 'play1', at: 0, n: 'PLAY del deck 2' }, { c: 'chan1', to: 1, at: 0, dur: 8, n: 'Fader 2 arriba, poco a poco' },
        { c: 'low0', to: 0, at: 16, n: 'LOW 1 al mínimo' }, { c: 'low1', to: 0.5, at: 16, n: 'LOW 2 al centro' }, { c: 'chan0', to: 0, at: 24, dur: 4, n: 'Fader 1 abajo' }],
      say: [[-7, 'Dos bajos a la vez se pelean. Por eso el deck dos va a entrar sin graves: su LOW al mínimo y su fader abajo.'],
        [0.4, 'PLAY en el uno, y subo su fader poco a poco, en ocho compases. Llegan sus platos, pero no su bajo.'],
        [9, 'Suenan los dos y sigue limpio, porque solo hay un bajo. Espero al uno de la siguiente frase.'],
        [16.3, '¡Cambio! LOW uno abajo y LOW dos al centro, a la vez. El peso ha pasado al tema nuevo.'],
        [23, 'Ahora saco el deck uno. Como ya no tiene graves, casi no se nota.']],
      ab: { bad: { label: 'Los dos con graves', note: 'Los bajos se pelean y el golpe pierde fuerza.', from: 15, to: 21, prep: { chan1: 1, low1: 0.5 }, ev: [{ c: 'play1', at: 0 }] },
        good: { label: 'Con cruce', note: 'Un solo bajo en cada momento.', from: 15, to: 21, prep: { chan1: 1, low1: 0 }, ev: [{ c: 'play1', at: 0 }, { c: 'low0', to: 0, at: 16 }, { c: 'low1', to: 0.5, at: 16 }] } }
    }
  };
  Object.keys(CLASSES).forEach(function (k) { CLASSES[k].id = k; });

  // ---------- progreso ----------
  function prog(id) { return (ls('mesadj.class', {}))[id] || {}; }
  function mark(id, k, v) { var p = ls('mesadj.class', {}); p[id] = p[id] || {}; p[id][k] = v; p[id].last = Date.now(); lsSet('mesadj.class', p); }

  // ---------- pistas ----------
  function ready(d) { return d.buffer && d.bpm; }
  function mineMissing(cls) {                     // qué falta para dar la clase con las pistas que hay cargadas
    var a = A.decks[0], b = A.decks[1], m = [];
    if (!ready(a) || !ready(b)) return ['cargar un tema tuyo en cada deck'];
    if (a.downbeat == null) m.push('marcar el 1 del deck 1');
    if (b.downbeat == null) m.push('marcar el 1 del deck 2');
    if (a.hotcues[3] === null) m.push('el pad 4 del deck 1 donde empieza su break');
    if (cls.need5 && b.hotcues[4] === null) m.push('el pad 5 del deck 2 donde vuelve su bombo');
    if (Math.abs(a.bpm / b.bpm - 1) > b.tempoRange) m.push('dos temas de tempo más parecido');
    return m;
  }
  function loadPair(cb) {
    var my = alive, ids = ls('mesadj.pair', null);
    function fail(t) { if (my === alive) modal('No he podido preparar las pistas', [el('p', '', t)], [['Volver', close]]); }
    function put(i2) {
      var dk = A.decks;
      if (dk[0].libId === i2[0] && dk[1].libId === i2[1]) return cb();
      A.loadFromLibrary(0, i2[0]); A.loadFromLibrary(1, i2[1]);
      var t0 = Date.now(), iv = setInterval(function () {
        if (my !== alive) return clearInterval(iv);
        if (dk[0].libId === i2[0] && dk[1].libId === i2[1]) { clearInterval(iv); cb(); }
        else if (Date.now() - t0 > 40000) { clearInterval(iv); fail('La tablet ha tardado demasiado en cargar. Prueba otra vez.'); }
      }, 100);
    }
    function make() {
      root.School.makePair(152, function (t) { if (D.wait) D.wait.textContent = t; }, function (n) { lsSet('mesadj.pair', n); if (my === alive) put(n); },
        function () { fail('No queda espacio para guardarlas. Libera audio en la BIBLIOTECA y vuelve.'); });
    }
    if (!ids) return make();
    Promise.all(ids.map(function (i) { return root.Library.get(i); })).then(function (m) {
      if (my !== alive) return;
      if (m[0] && m[1] && m[0].hasAudio !== false && m[1].hasAudio !== false && m[0].av === 'gen' && m[1].av === 'gen') put(ids); else make();
    }).catch(make);
  }

  // ---------- la partitura en marcha ----------
  function start(mode, score, onEnd) {
    stopRun();
    A.resetTable();
    var cls = C.cls, a = A.decks[0], b = A.decks[1], bar = 240 / a.bpm;
    var anchor = C.mine ? cls.mineAnchor(a) : a.downbeat + cls.anchor * bar;
    var c2 = cls.cue2 != null ? (C.mine ? b.hotcues[cls.cue2] : b.downbeat + 80 * 240 / b.bpm) : b.downbeat;
    var from = Math.max(score.from, -(anchor / bar) + 0.05);
    X = { mode: mode, cls: cls, bar: bar, a: anchor, c2: c2, from: from, to: score.to, off: score.off || 0, onEnd: onEnd, rec: [], b: from, t: performance.now(), said: -1, paused: false, wait: null,
      say: score.say || [], ev: score.ev.map(function (e) { return { c: e.c, to: e.to, at: e.at, dur: e.dur || 0, n: e.n, done: false, v0: null }; }) };
    // demostración y juntos se oyen siempre por la sala; en solitario manda la SALIDA que tengas puesta
    if (A.audio.mixer) A.audio.mixer.setOutMode(mode === 'solo' ? A.mixState.hp.mode : 0);
    if (cls.echo) { A.fxState.type = 0; A.fxState.ch = 0; A.fxState.beat = 4; A.fxState.depth = 0.6; A.fxState.auto = true; }
    var solo = mode === 'solo';
    if (!solo) {
      var pr = score.prep || {}; Object.keys(pr).forEach(function (k) { set(k, pr[k]); });
      b.setTempo(a.bpm / b.bpm - 1); R().decks[1].tempo.set(b.tempo);
    }
    a.pos = a.cuePoint = anchor + from * bar;
    b.pos = b.cuePoint = c2;
    D.shield.hidden = solo || mode === 'junto';
    if (solo) { X.wait1 = true; return; }
    var p = X.ev.filter(function (e) { return e.c === 'play1'; })[0];
    a.play();
    if (p && p.at < from) { p.done = true; b.pos = d2Pos(); b.play(); }   // fragmento que empieza con los dos sonando
  }
  function d2Pos() {                               // dónde debe ir el deck 2 ahora mismo para estar clavado
    var a = A.decks[0], b = A.decks[1], p = X.ev.filter(function (e) { return e.c === 'play1'; })[0];
    return X.c2 + (a.position() - X.a - p.at * X.bar) * a.bpm / b.bpm + X.off * 60 / b.bpm;
  }
  function stopRun() {
    if (!X) return;
    stopRec(null);
    A.decks[1].setBend(0);
    X = null; badges([]); hush();
    if (A.audio.mixer) A.audio.mixer.setOutMode(A.mixState.hp.mode);
  }
  function endRun() { var f = X.onEnd, r = X; X.finished = true; stopRec(function () { if (X !== r) return; stopRun(); A.pauseAll(); f(r); }); }

  function pause(on) {
    if (!X || X.paused === on) return;
    X.paused = on;
    if (on) { X.was = [A.decks[0].playing, A.decks[1].playing]; A.pauseAll(); hush(); }
    else X.was.forEach(function (w, i) { if (w) A.decks[i].play(); });
    D.pause.textContent = on ? '▶' : '❚❚';
  }

  function tick() {
    if (E) ecoTick();
    if (!X || X.finished) return;
    var a = A.decks[0], b = A.decks[1], now = performance.now(), dt = (now - X.t) / 1000; X.t = now;
    if (X.wait1) { if (!a.playing) { drawBeat(null); return; } X.wait1 = false; startRec(); say('Tuyo. Yo solo miro.', true); }
    if (X.paused) return;
    X.b = a.playing ? (a.position() - X.a) / X.bar : X.mode === 'solo' ? X.b + dt / X.bar : X.b;
    drawBeat(X.b);
    X.say.forEach(function (s, i) { if (i > X.said && X.b >= s[0]) { X.said = i; say(s[1]); } });
    if (X.mode === 'demo' || X.mode === 'clip') demoTick(a, b);
    else if (X.mode === 'junto') juntoTick(a, b);
    else soloTick(a, b, dt);
    if (X && !X.finished && X.b >= X.to) endRun();
  }

  function demoTick(a, b) {
    X.ev.forEach(function (e) {
      if (e.done) return;
      if (e.c === 'play1') {
        var left = (X.a + e.at * X.bar - a.position()) / a.rate;
        if (left < 0.15) { b.pos = X.c2 + X.off * 60 / b.bpm + Math.max(0, -left) * a.bpm / b.bpm; b._delay = Math.max(0, left); b.play(); e.done = true; e.flash = X.b; }
        return;
      }
      if (X.b < e.at) return;
      if (e.c === 'shift1') { b.seek(d2Pos() + e.to * 60 / b.bpm); X.off += e.to; e.done = true; return; }
      if (e.c === 'nudge1') {                      // empujón de verdad (4 %), y al final queda clavado
        var need = Math.abs(e.to) * 60 / b.bpm / 0.04 / X.bar;
        if (X.b < e.at + need) { b.setBend(e.to > 0 ? 0.04 : -0.04); return; }
        b.setBend(0); X.off += e.to; b.seek(d2Pos()); e.done = true; return;
      }
      if (e.v0 === null) e.v0 = get(e.c);
      var k = e.dur ? clamp((X.b - e.at) / e.dur, 0, 1) : 1;
      set(e.c, e.v0 + (e.to - e.v0) * k);
      if (k >= 1) { e.done = true; e.flash = X.b; }
    });
    if (X.mode === 'clip') return;
    badges(X.ev.filter(function (e) { return e.n && X.b >= e.at - 1 && (!e.done || X.b < (e.flash || 0) + 1.2); }).map(function (e) {
      var c = e.c === 'nudge1' ? (e.to > 0 ? 'nudgeR1' : 'nudgeL1') : e.c;
      return { c: c, t: e.n, now: X.b >= e.at };
    }));
  }

  // ¿Está hecha la acción? (con el crossfader también vale para sacar un canal)
  function isDone(e) {
    if (e.c === 'play1') return A.decks[1].playing;
    if (e.c === 'chan0' && e.to === 0) return eff(0) < 0.1;
    return Math.abs(get(e.c) - e.to) < (e.c === 'fx' ? 0.5 : 0.12);
  }
  function juntoTick(a, b) {
    var next = null;
    X.ev.forEach(function (e) {
      if (e.done) return;
      if (isDone(e)) {
        if (e.c === 'play1') {
          var off = (X.b - e.at) * 4;              // pulsos
          if (off < -2) { b.pause(); b.pos = X.c2; say('Un pelín pronto. Lo dejo otra vez en su sitio: espera al 1.', true); return; }
          b.seek(d2Pos());                         // aquí se practica el movimiento: el cuadre lo pongo yo
        } else if (X.b < e.at - 1.5) return;       // todavía no toca (por ejemplo, el control ya estaba ahí)
        e.done = true; UI.haptic();
        if (X.wait === e) X.wait = null;
        var left = X.ev.filter(function (q) { return !q.done; })[0];
        say(left ? '✓ Bien. Siguiente: ' + left.n + '.' : '✓ Hecho. Escucha cómo queda.', true);
      } else if (!next) next = e;
      if (!e.done && !X.wait && X.b > e.at + e.dur + (e.dur ? 2 : 1)) { X.wait = e; A.pauseAll(); say('Te espero. Falta: ' + e.n + '.'); }
    });
    if (!X.wait && X.held) { X.held = false; a.play(); if (X.ev.some(function (e) { return e.c === 'play1' && e.done; })) { b.pause(); b.pos = d2Pos(); b.play(); } }
    if (X.wait) X.held = true;
    badges(X.ev.filter(function (e) { return !e.done && (X.wait === e || (!X.wait && X.b > e.at - 4)); }).map(function (e) {
      var l = (e.at - X.b) * 4, t = X.wait === e ? 'te espero' : l > 4 ? 'en ' + Math.ceil(l / 4) + ' compases' : l > 0.15 ? String(Math.ceil(l)) : '¡YA!';
      var ghost = e.dur ? (e.v0 === null ? (e.v0 = get(e.c)) : e.v0) + (e.to - e.v0) * clamp((X.b - e.at) / e.dur, 0, 1) : e.to;
      return { c: e.c, t: e.n, n: t, now: l <= 0.15, ghost: ghost };
    }));
  }

  function soloTick(a, b, dt) {
    var last = X.rec[X.rec.length - 1];
    if (b.playing && X.p2 == null) X.p2 = X.b;
    if (!last || X.b - last.b >= 0.04 || X.b < last.b) {
      var pa = a.beatPhase(), pb = b.beatPhase(), dr = null;
      if (a.playing && b.playing && pa !== null && pb !== null) { dr = pb - pa; dr -= Math.round(dr); }
      X.rec.push({ b: X.b, chan0: eff(0), chan1: eff(1), low0: get('low0'), low1: get('low1'), fx: get('fx'), p0: a.playing, p1: b.playing, dr: dr });
    }
    var s = X.sums || (X.sums = { gap: 0, clash: 0, only2: 0 });
    var h0 = a.playing && eff(0) > 0.3, h1 = b.playing && eff(1) > 0.3;
    if (!h0 && !h1) s.gap += dt;
    // dos graves a la vez solo molesta si los dos temas tienen bombo: en el break del deck 1 no cuenta
    if (h0 && h1 && get('low0') > 0.4 && get('low1') > 0.4 && !(X.cls.id === 'break' && X.b > -0.3 && X.b < 16)) s.clash += dt;
    s.only2 = h1 && !h0 ? s.only2 + dt : 0;
    var lastEv = X.ev[X.ev.length - 1];
    if (s.only2 > 4 * X.bar && X.b > lastEv.at + (lastEv.dur || 0)) { X.to = X.b; return; }
    if (X.b >= X.to && !X.more) { X.more = true; X.to += 12; }        // si vas tarde, tienes margen
    if (!a.playing && !b.playing) { s.still = (s.still || 0) + dt; if (s.still > 6) X.to = X.b; } else s.still = 0;
  }

  // ---------- grabación de tu mezcla (lo que sale a la sala) ----------
  function startRec() {
    X.url = null;
    try {
      var ctx = A.audio.ctx, dst = ctx.createMediaStreamDestination(), g = ctx.createGain();
      g.gain.value = 0.6; A.audio.mixer.master.connect(g); g.connect(dst);
      var mr = new MediaRecorder(dst.stream), parts = [];
      mr.ondataavailable = function (e) { if (e.data.size) parts.push(e.data); };
      X.mr = { mr: mr, g: g, parts: parts }; mr.start();
    } catch (e) { X.mr = null; }                   // sin grabadora: el resto del análisis funciona igual
  }
  function stopRec(cb) {
    var m = X && X.mr, x = X;
    if (!m) { if (cb) cb(); return; }
    X.mr = null;
    function out() { try { A.audio.mixer.master.disconnect(m.g); } catch (e) { /* nada */ } }
    if (!cb) { try { m.mr.stop(); } catch (e) { /* nada */ } out(); return; }
    m.mr.onstop = function () { out(); x.mime = m.mr.mimeType; if (m.parts.length) x.url = URL.createObjectURL(new Blob(m.parts, { type: m.mr.mimeType })); cb(); };
    try { m.mr.stop(); } catch (e) { out(); cb(); }
  }

  // ---------- análisis ----------
  // Cuándo entró el control en su zona final por última vez, y cuándo salió de la inicial. null = no se hizo.
  function when(x, e) {
    if (e.c === 'play1') return x.p2 == null ? null : { t: x.p2, s: x.p2 };
    var rec = x.rec, tol = e.c === 'fx' ? 0.5 : 0.15, i = rec.length - 1, end = null;
    if (e.c === 'fx') {                            // encender y apagar: el primer cambio hacia ese valor, cerca de su momento
      for (var k = 1; k < rec.length; k++) if (rec[k].fx === e.to && rec[k - 1].fx !== e.to) return { t: rec[k].b, s: rec[k].b };
      return null;
    }
    while (i >= 0 && Math.abs(rec[i][e.c] - e.to) < tol) i--;
    if (i < 0) return { never: true };              // estuvo ahí desde el principio: no se movió
    if (i === rec.length - 1) return null;
    end = rec[i + 1].b;
    var ref = e.to > 0.45 ? 0 : (e.c.indexOf('low') === 0 ? 0.5 : 1);
    while (i > 0 && Math.abs(rec[i][e.c] - ref) > tol) i--;
    return { t: end, s: rec[i].b };
  }
  function beatsTxt(x) {                           // x en compases
    var p = Math.abs(x) * 4;
    if (p <= 0.5) return 'clavado';
    var q = p >= 6 ? (p / 4).toFixed(0) + ' compases' : (p < 1.5 ? '1 pulso' : Math.round(p) + ' pulsos');
    return q + (x < 0 ? ' antes' : ' tarde');
  }
  function analyse(x) {
    var c = A.audio.ctx, lat = ((c.outputLatency || c.baseLatency || 0)) / x.bar, rows = [], tips = [];
    x.ev.forEach(function (e) {
      var w = when(x, e); e.w = w;
      if (!w || w.never) { rows.push([false, e.n, w ? 'sin preparar' : 'no lo hiciste']); tips.push([e.c.indexOf('low') === 0 ? 6 : 8, 'Te faltó un movimiento: ' + e.n + '. Vuelve a «Juntos» una vez y fíjate en cuándo te avisa.']); return; }
      var d = w.t - e.at - (Math.abs(w.t - e.at) < 1 ? lat : 0), good, txt;
      if (e.dur) {
        var len = w.t - w.s;
        good = w.s > e.at - 5 && w.t < e.at + e.dur + 5 && len > e.dur * 0.4;
        txt = len < e.dur * 0.4 ? (len < 0.5 ? 'de golpe' : 'en ' + len.toFixed(0) + ' compases, muy rápido') : 'en ' + len.toFixed(0) + ' compases' + (good ? '' : ', ' + beatsTxt(w.t - e.at - e.dur));
        if (!good) tips.push([3, len < e.dur * 0.4 ? 'Ve más despacio con el ' + e.n.split(',')[0].toLowerCase() + ': reparte el recorrido en unos ' + e.dur + ' compases.' : 'El movimiento «' + e.n.split(',')[0] + '» no cayó en su sitio. Cuenta los compases en la onda central.']);
      } else {
        var tol = e.c === 'play1' ? 0.125 : e.c === 'fx' ? 0.75 : x.cls.id === 'drop' || x.cls.id === 'eco' ? 0.3 : 0.5;
        good = Math.abs(d) <= tol; txt = beatsTxt(d);
        if (!good) tips.push(e.c === 'play1' ? [9, 'Entraste ' + txt + '. Es lo que más se nota: cuenta en voz alta los cuatro últimos pulsos (1, 2, 3, 4) y pulsa en el 1 siguiente.'] : [5, '«' + e.n + '» llegó ' + txt + '. Ten la mano puesta en el control un compás antes.']);
      }
      rows.push([good, e.n, txt]);
    });
    var s = x.sums || { gap: 0, clash: 0 };
    if (s.gap > 0.35) { rows.push([false, 'Sin silencios', s.gap.toFixed(1) + ' s sin música']); tips.push([10, 'Hubo ' + s.gap.toFixed(1) + ' segundos de silencio. No bajes un tema hasta que oigas el otro.']); } else rows.push([true, 'Sin silencios', 'ninguno']);
    if (s.clash > 1.5) { rows.push([false, 'Un solo bajo a la vez', 'chocaron ' + s.clash.toFixed(0) + ' s']); tips.push([7, 'Sonaron dos bajos juntos ' + s.clash.toFixed(0) + ' segundos. Antes de lanzar el deck 2, comprueba que su LOW está al mínimo.']); } else rows.push([true, 'Un solo bajo a la vez', 'limpio']);
    var dr = x.rec.filter(function (r) { return r.dr !== null && r.chan0 > 0.3 && r.chan1 > 0.3; }).map(function (r) { return r.dr * x.bar / 4 * 1000; });
    if (dr.length > 12) {
      var ms = dr.reduce(function (p, q) { return p + Math.abs(q); }, 0) / dr.length, ok = ms < 25;
      rows.push([ok, 'Bombos cuadrados', 'desfase medio de ' + ms.toFixed(0) + ' ms']);
      if (!ok) tips.push([7.5, 'Los bombos sonaban a galope. Pulsa SYNC en el deck 2 antes de lanzarlo o corrige con Frenar y Empujar.']);
    }
    tips.sort(function (p, q) { return q[0] - p[0]; });
    var g = rows.filter(function (r) { return r[0]; }).length;
    return { rows: rows, tip: tips[0] ? tips[0][1] : null, stars: x.p2 == null ? 0 : g === rows.length ? 3 : g / rows.length >= 0.6 ? 2 : 1 };
  }

  // Dibujo: la partitura del profe (línea gris) y lo que hiciste (color del deck)
  function chart(cv, x) {
    var dpr = root.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight, g = cv.getContext('2d');
    cv.width = w * dpr; cv.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var names = { chan0: 'Volumen 1', chan1: 'Volumen 2', low0: 'LOW 1', low1: 'LOW 2', fx: 'Eco' };
    var lanes = ['chan0', 'chan1'].concat(['low0', 'low1', 'fx'].filter(function (c) { return x.ev.some(function (e) { return e.c === c; }); }));
    var b0 = -8, b1 = Math.max(x.cls.to, x.rec.length ? x.rec[x.rec.length - 1].b : 0), L = 78, T = 16, lh = (h - T) / lanes.length;
    if (x.from > b0) b0 = x.from;
    function px(b) { return L + (b - b0) / (b1 - b0) * (w - L - 8); }
    g.font = '11px system-ui, sans-serif'; g.textBaseline = 'middle';
    for (var b = Math.ceil(b0 / 4) * 4; b <= b1; b += 4) {
      g.fillStyle = b % 16 === 0 ? '#ffffff33' : '#ffffff12'; g.fillRect(px(b), T, 1, h - T);
      g.fillStyle = '#8b92a3'; g.textAlign = 'center'; if (b % 8 === 0) g.fillText(b === 0 ? 'el 1' : (b > 0 ? '+' : '') + b, clamp(px(b), L + 10, w - 16), 7);
    }
    lanes.forEach(function (c, i) {
      var y0 = T + i * lh + 7, hh = lh - 14, top = c.indexOf('low') === 0 ? 0.5 : 1, pr = x.cls.prep || {};
      function py(v) { return y0 + hh - clamp(v / top, 0, 1.05) * hh; }
      g.textAlign = 'left'; g.fillStyle = '#c9ced9'; g.fillText(names[c], 2, y0 + hh / 2);
      g.fillStyle = '#ffffff08'; g.fillRect(L, y0, w - L - 8, hh);
      var play = c === 'chan1' ? x.ev.filter(function (e) { return e.c === 'play1'; })[0].at : -99;
      // el profe
      g.beginPath(); g.setLineDash([5, 4]); g.lineWidth = 2; g.strokeStyle = '#aab0bd';
      var v = pr[c] != null ? pr[c] : c === 'fx' ? 0 : top;
      for (var k = 0; k <= 200; k++) {
        var bb = b0 + (b1 - b0) * k / 200, tv = v;
        x.ev.forEach(function (e) { if (e.c === c && bb >= e.at) tv = e.dur ? tv + (e.to - tv) * clamp((bb - e.at) / e.dur, 0, 1) : e.to; });
        if (bb < play) tv = 0;
        g[k ? 'lineTo' : 'moveTo'](px(bb), py(tv));
      }
      g.stroke(); g.setLineDash([]);
      // tú
      g.beginPath(); g.lineWidth = 3; g.strokeStyle = c === 'fx' ? '#fff' : /0$/.test(c) ? '#3da9ff' : '#ff4fa3';
      var on = false;
      x.rec.forEach(function (r) { if (r.b < b0) return; var q = c === 'chan0' ? (r.p0 ? r.chan0 : 0) : c === 'chan1' ? (r.p1 ? r.chan1 : 0) : r[c]; g[on ? 'lineTo' : 'moveTo'](px(r.b), py(q)); on = true; });
      g.stroke();
    });
  }

  function result(x) {
    var cls = C.cls, r = analyse(x), old = prog(C.mine ? cls.id + '+mine' : cls.id).stars || 0;
    if (r.stars) mark(cls.id, 'stars', Math.max(old, r.stars));
    var parts = [], tip = el('div', 'pf-tip');
    tip.appendChild(el('b', '', r.tip ? 'Si solo corriges una cosa, esta:' : 'No te corrijo nada.'));
    tip.appendChild(el('p', '', r.tip || 'La has clavado. Prueba ahora con dos temas tuyos, o con la salida en SPLIT.'));
    parts.push(tip);
    var leg = el('div', 'pf-leg'); leg.innerHTML = '<span class="lp">- - profe</span><span class="l1">━ tú, deck 1</span><span class="l2">━ tú, deck 2</span><em>en compases</em>';
    parts.push(leg);
    var cv = el('canvas', 'pf-chart'); parts.push(cv);
    var res = el('div', 'sum-res pf-rows');
    r.rows.forEach(function (w) {
      var l = res.appendChild(el('div', 'sc-res ' + (w[0] ? 'good' : 'bad')));
      l.appendChild(el('span', 'sc-mark', w[0] ? '✓' : '✗')); l.appendChild(el('span', 'sc-lab', w[1])); l.appendChild(el('span', 'sc-val', w[2]));
    });
    parts.push(res);
    if (x.url) {
      var au = el('div', 'pf-audio'); au.appendChild(el('span', '', 'Escúchate:'));
      var pl = au.appendChild(el('audio')); pl.controls = true; pl.src = x.url;
      var dl = au.appendChild(el('a', 'lm-btn', 'Guardar')); dl.href = x.url; dl.download = 'mezcla-' + cls.id + (/mp4/.test(x.mime) ? '.m4a' : '.webm');
      parts.push(au);
    }
    modal(cls.title, parts, [['Otra vez', function () { phase('solo'); }, r.stars < 3], ['Juntos otra vez', function () { phase('junto'); }],
      ['Seguir el camino', home, r.stars === 3]], r.stars);
    chart(cv, x);
    return r;
  }

  // ---------- fases de una clase ----------
  var PH = [['escucha', '1 Escucha'], ['demo', '2 Míralo'], ['junto', '3 Juntos'], ['solo', '4 Tú solo']];
  function open(id, mine) {
    if (root.School.active()) root.School.stopLesson();
    if (root.MixGames && root.MixGames.active()) root.MixGames.stop();
    close(true);
    root.School.hide();
    var cls = CLASSES[id];
    C = { cls: cls, mine: !!mine };
    D.box.hidden = false;
    if (mine) { var miss = mineMissing(cls); if (miss.length) return needMine(cls, miss); return cls.kind === 'eco' ? eco() : phase('escucha'); }
    var w = D.wait = el('p', '', 'Preparando las pistas de la clase…');
    modal(cls.title, [w, el('p', 'pf-dim', 'La primera vez tardo un poco: las genero en la propia tablet. Luego ya se quedan guardadas.')], []);
    loadPair(function () { D.wait = null; if (cls.kind === 'eco') eco(); else phase('escucha'); });
  }
  function needMine(cls, miss) {
    var ul = el('ul', 'sum-list'); miss.forEach(function (m) { ul.appendChild(el('li', '', m)); });
    modal('Casi: con tu música falta esto', [el('p', '', 'Para dar «' + cls.title + '» con los temas que tienes cargados necesito saber dónde están sus partes. Falta:'), ul,
      el('p', 'pf-dim', 'La lección «Prepara tu propia pista» te enseña a marcarlas. Solo hay que hacerlo una vez por tema.')],
      [['Aprender a prepararla', function () { close(); root.School._start('ownprep'); }, true], ['Usar las pistas de la Escuela', function () { open(cls.id); }], ['Cerrar', close]]);
    D.tabs.textContent = '';
  }
  function phase(p) {
    var cls = C.cls; stopRun(); A.pauseAll();
    D.now = p;
    D.title.textContent = cls.title + ' · ' + PH.filter(function (q) { return q[0] === p; })[0][1];
    D.pause.hidden = p === 'solo'; D.pause.textContent = '❚❚'; D.hint.hidden = p !== 'solo';
    if (p === 'escucha') return listen();
    closeModal();
    if (p === 'demo') { start('demo', cls, function () { mark(cls.id, 'demo', 1); afterDemo(); }); return; }
    if (p === 'junto') {
      say('Ahora mueves tú. Cada control te avisa cuando le toca, y si te pierdes la música te espera.');
      start('junto', { from: cls.from, to: cls.to, prep: cls.prep, ev: cls.ev }, function () { mark(cls.id, 'junto', 1); afterJunto(); });
      return;
    }
    start('solo', { from: cls.solo, to: cls.to + 4, ev: cls.ev }, result);
    say('Tú solo. El mezclador está al centro: prepara el deck 2 (tempo' + (cls.prep ? ', LOW y fader' : '') + ') y pulsa PLAY en el deck 1 cuando quieras.');
    badges([{ c: 'play0', t: 'PLAY cuando quieras' }]);
  }
  function afterDemo() {
    var cls = C.cls;
    if (cls.then) return modal('Ahora, tú', [el('p', '', 'Yo te lo descuadro y tú lo arreglas. Empieza con toques cortos: si empeora, ve hacia el otro lado.')],
      [['Practicarlo', function () { mark(cls.id, 'stars', 1); var t = cls.then; close(); root.School._start(t); }, true], ['Verlo otra vez', function () { phase('demo'); }]]);
    modal('¿Lo has visto?', [el('p', '', 'En realidad solo he hecho esto:'), steps(cls)], [['Ahora juntos', function () { phase('junto'); }, true], ['Verlo otra vez', function () { phase('demo'); }]]);
  }
  function afterJunto() {
    modal('Eso ha sido una mezcla', [el('p', '', 'La has hecho tú. Repítela hasta que no necesites los avisos, y luego hazla sola: la grabo y la comparamos con la mía.')],
      [['Hacerla solo', function () { phase('solo'); }, true], ['Juntos otra vez', function () { phase('junto'); }]]);
  }
  function steps(cls) {
    var ol = el('ol', 'sum-list');
    cls.ev.forEach(function (e) {
      if (!e.n) return;
      ol.appendChild(el('li', '', e.n + ' — ' + (e.at === 0 ? 'en el 1 de la frase' : e.at < 0 ? Math.abs(e.at) + ' compás antes' : e.at + ' compases después') + (e.dur ? ', durante ' + e.dur : '')));
    });
    return ol;
  }

  // Escucha: mal / bien y mini prueba de oído
  function listen() {
    var cls = C.cls, ab = cls.ab, heard = {}, my = alive;
    var why = el('p', '', cls.why), row = el('div', 'pf-ab'), q = el('div', 'pf-q'), btn = {};
    function clip(k, end) {
      Object.keys(btn).forEach(function (z) { btn[z].classList.toggle('on', z === k); });
      start('clip', { from: ab[k].from, to: ab[k].to, prep: ab[k].prep, off: ab[k].off, ev: ab[k].ev }, function () { if (my !== alive) return; if (btn[k]) btn[k].classList.remove('on'); if (end) end(); });
    }
    ['bad', 'good'].forEach(function (k) {
      var b = btn[k] = row.appendChild(el('button', 'pf-clip ' + k));
      b.appendChild(el('b', '', '▶ ' + ab[k].label)); b.appendChild(el('span', '', ab[k].note));
      b.addEventListener('click', function () { clip(k, function () { heard[k] = 1; if (heard.bad && heard.good && !q.firstChild) quiz(); }); });
    });
    function quiz() {
      var k = Math.random() < 0.5 ? 'bad' : 'good';
      q.textContent = ''; q.appendChild(el('p', '', 'Prueba de oído: pongo una de las dos sin decirte cuál.'));
      var r = q.appendChild(el('div', 'pf-qr')), go = r.appendChild(el('button', 'lm-btn acc', '▶ Escuchar'));
      go.addEventListener('click', function () {
        Object.keys(btn).forEach(function (z) { btn[z].disabled = true; });
        start('clip', { from: ab[k].from, to: ab[k].to, prep: ab[k].prep, off: ab[k].off, ev: ab[k].ev }, function () { });
        r.textContent = '';
        ['bad', 'good'].forEach(function (z) {
          var b = r.appendChild(el('button', 'lm-btn', ab[z].label));
          b.addEventListener('click', function () {
            stopRun(); A.pauseAll(); Object.keys(btn).forEach(function (y) { btn[y].disabled = false; });
            q.textContent = ''; q.appendChild(el('p', z === k ? 'pf-ok' : 'pf-no', z === k ? 'Sí. Ya lo distingues, y eso es media mezcla.' : 'Era «' + ab[k].label + '». Escucha las dos otra vez, fijándote solo en el bombo.'));
            if (z !== k) { heard = {}; var a2 = q.appendChild(el('button', 'lm-btn', 'Otra prueba')); a2.addEventListener('click', quiz); }
          });
        });
      });
    }
    modal(cls.title, [why, el('p', 'pf-dim', 'Escucha las dos:'), row, q], [['Ver cómo se hace', function () { phase('demo'); }, true], ['Salir', close]]);
    speak(cls.why);
  }

  // ---------- clase 0: yo toco, tú repites ----------
  var E = null;
  function eco() {
    var a = A.decks[0], b = A.decks[1], my = alive;
    A.resetTable(); closeModal();
    if (A.audio.mixer) A.audio.mixer.setOutMode(0);
    D.now = 'eco'; D.title.textContent = C.cls.title; D.hint.hidden = true; D.pause.hidden = true;
    var bar = 240 / a.bpm;
    a.pos = a.cuePoint = a.downbeat + 32 * bar; b.pos = b.cuePoint = b.downbeat + 32 * 240 / b.bpm;
    b.setTempo(a.bpm / b.bpm - 1); R().decks[1].tempo.set(b.tempo);
    function back(c, lo, hi) { var was = false; return function () { var v = get(c); if (Math.abs(v - lo) < 0.14) was = true; return was && Math.abs(v - hi) < 0.12; }; }
    var S = [
      { say: 'Hola. Esto son dos reproductores, uno a cada lado, y un mezclador en medio. Pon en marcha el deck uno: pulsa PLAY.', c: 'play0', ok: function () { return a.playing; } },
      { say: 'Este fader decide cuánto se oye el deck uno en la sala. Mira: lo bajo, y lo subo.', act: [[3.5, 'chan0', 0, 1.2], [6, 'chan0', 1, 1.2]], ask: 'Hazlo tú: fader 1 abajo del todo y arriba otra vez.', c: 'chan0', ok: back('chan0', 0, 1) },
      { say: 'LOW son los graves: el bombo y el bajo. Si los quito, el tema se queda sin cuerpo.', act: [[2.5, 'low0', 0, 0.5], [6, 'low0', 0.5, 0.3]], ask: 'Tú: LOW 1 al mínimo, escucha, y vuelve al centro.', c: 'low0', ok: back('low0', 0, 0.5) },
      { say: 'HI son los agudos: platos y brillo. Sin ellos suena a fiesta detrás de una pared.', act: [[2.5, 'hi0', 0, 0.5], [6, 'hi0', 0.5, 0.3]], ask: 'Tú: HI 1 al mínimo y vuelve al centro.', c: 'hi0', ok: back('hi0', 0, 0.5) },
      { say: 'Mira las ondas de arriba. La raya roja es «ahora». Cada raya fina es un golpe, y el número grande, un compás: cuatro golpes.', ask: 'Pulsa AQUÍ cada vez que un número cruce la raya roja. Tres veces.', tap: 3 },
      { say: 'Ahora entra el deck dos, ya cuadrado, pero sin graves. Suenan dos temas y no se molestan.', act: [[0.1, 'low1', 0, 0], [0.1, 'chan1', 0, 0], [1.2, 'sync', 1, 0], [1.5, 'chan1', 1, 3]], ask: 'Prueba el fader 2: abajo, para notar qué añade, y arriba.', c: 'chan1', ok: back('chan1', 0, 1) },
      { say: 'Y ahora lo importante: le paso el peso de un tema al otro. Quito el LOW del uno y pongo el del dos.', act: [[5, 'low0', 0, 0.2], [5, 'low1', 0.5, 0.2], [10, 'low0', 0.5, 0.2], [10, 'low1', 0, 0.2]], ask: 'Tu turno: LOW 1 al mínimo y LOW 2 al centro, a la vez.', c: ['low0', 'low1'], ok: function () { return get('low0') < 0.12 && Math.abs(get('low1') - 0.5) < 0.12; } },
      { say: 'Queda sacar el tema viejo. Baja el fader uno, despacio, sin prisa.', c: 'chan0', ok: function () { return get('chan0') < 0.08; } }
    ];
    E = { S: S, i: -1 };
    function next() {
      if (my !== alive || !E) return;
      E.i++; E.taps = []; E.ask = false;
      var s = S[E.i];
      if (!s) {
        E = null; badges([]); mark('mesa', 'stars', 3);
        say('Acabas de pasar de un tema a otro sin que se pare la música. Eso es mezclar.');
        setTimeout(function () {
          if (my !== alive) return; A.pauseAll();
          modal('Acabas de mezclar', [el('p', '', 'Has pasado de un tema a otro sin parar la música: entrar sin graves, cambiar el peso y sacar el viejo.'),
            el('p', '', 'Lo que falta es saber cuándo hacerlo. Eso es lo siguiente.')], [['Mi primera mezcla', function () { open('break'); }, true], ['Ver el camino', home]]);
        }, 5500);
        return;
      }
      E.t0 = performance.now(); E.act = (s.act || []).map(function (z) { return { at: z[0], c: z[1], to: z[2], dur: z[3], v0: null }; });
      D.shield.hidden = !s.act; say(s.say); badges(s.act ? [] : showFor(s));
      E.wait = s.act ? Math.max.apply(null, s.act.map(function (z) { return z[0] + z[3]; })) + 0.8 : s.tap ? 6 : 0;
      if (!s.act && !s.tap) E.ask = true;
    }
    E.next = next; E.showFor = showFor;
    function showFor(s) { return [].concat(s.c || []).map(function (c) { return { c: c, t: 'Te toca', now: true }; }); }
    next();
  }
  function ecoTick() {
    var s = E.S[E.i], t = (performance.now() - E.t0) / 1000, a = A.decks[0], b = A.decks[1];
    if (!s || E.pend) return;
    drawBeat(a.playing ? (a.position() - a.downbeat) / (240 / a.bpm) : null);
    if (a.playing && a.duration - a.position() < 24 * 240 / a.bpm) { a.beatJump(-128); if (b.playing) b.beatJump(-128); }   // que nunca se acabe mientras practicas
    var show = [];
    E.act.forEach(function (z) {
      if (t < z.at) return;
      if (t < z.at + z.dur + 0.5 && z.c !== 'sync') show.push({ c: z.c, t: 'mira', now: true });
      if (z.fin) return;
      if (z.c === 'sync') { b.pause(); b.pos = b.downbeat + (a.position() - a.downbeat) * a.bpm / b.bpm; b.play(); z.fin = true; return; }
      if (z.v0 === null) z.v0 = get(z.c);
      var k = z.dur ? clamp((t - z.at) / z.dur, 0, 1) : 1;
      set(z.c, z.v0 + (z.to - z.v0) * k); if (k >= 1) z.fin = true;
    });
    if (!E.ask) {
      if (E.wait) badges(show);
      if (t < E.wait || talking()) return;       // no se pisa a sí mismo
      E.ask = true; D.shield.hidden = true; say(s.ask); badges(E.showFor(s));
      if (s.tap) { D.tap.hidden = false; D.tap.textContent = '¡AQUÍ!'; }
    }
    if (s.tap ? E.taps.length >= s.tap : s.ok()) {
      E.pend = true; badges([]); UI.haptic(); D.tap.hidden = true;
      var msg = '✓ Eso es.', cur = E;
      if (s.tap) { var m = E.taps.reduce(function (p, q) { return p + q; }, 0) / s.tap; msg = m <= 0.4 ? '✓ Clavados.' : m <= 1 ? '✓ Cerca. Con la práctica lo sentirás sin mirar.' : '✓ Vale. Lo entrenaremos con calma en «Cuenta las frases».'; }
      D.text.textContent = msg;
      setTimeout(function () { if (E === cur) { E.pend = false; E.next(); } }, 1200);
    }
  }
  function ecoTap() {
    var a = A.decks[0], c = A.audio.ctx;
    if (!E || !E.ask) return;
    var x = (a.position() - (c.outputLatency || 0) - a.downbeat) / (60 / a.bpm) / 4; x -= Math.round(x);
    E.taps.push(Math.abs(x) * 4); D.tap.textContent = E.taps.length + '/3'; UI.haptic();
  }

  // ---------- avisos sobre los controles ----------
  var pool = [];
  function badges(list) {
    list.forEach(function (o, i) {
      var b = pool[i];
      if (!b) {
        b = pool[i] = { r: document.body.appendChild(el('div', 'pf-ring')), l: document.body.appendChild(el('div', 'pf-badge')), g: document.body.appendChild(el('div', 'pf-ghost')) };
        b.big = b.l.appendChild(el('b')); b.sm = b.l.appendChild(el('span'));
      }
      var e = elOf(o.c), q = e.getBoundingClientRect();
      b.r.style.cssText = 'left:' + (q.left - 4) + 'px;top:' + (q.top - 4) + 'px;width:' + (q.width + 8) + 'px;height:' + (q.height + 8) + 'px';
      b.r.classList.toggle('now', !!o.now); b.l.classList.toggle('now', !!o.now); b.r.classList.add('on'); b.l.classList.add('on');
      if (b.big.textContent !== (o.n || '')) b.big.textContent = o.n || '';
      if (b.sm.textContent !== o.t) b.sm.textContent = o.t;
      var bw = b.l.offsetWidth, bh = b.l.offsetHeight, top = q.top - bh - 8;
      if (top < 4 || (D.box && top < D.box.getBoundingClientRect().bottom && Math.abs(q.left + q.width / 2 - innerWidth / 2) < innerWidth * 0.17)) top = q.bottom + 8;
      for (var k = 0; k < i; k++) if (Math.abs(pool[k].y - top) < bh && Math.abs(pool[k].x - (q.left + q.width / 2)) < (pool[k].w + bw) / 2) top = pool[k].y + bh + 4;
      b.x = clamp(q.left + q.width / 2, bw / 2 + 4, innerWidth - bw / 2 - 4); b.y = Math.min(top, innerHeight - bh - 4); b.w = bw;
      b.l.style.left = b.x + 'px'; b.l.style.top = b.y + 'px';
      // marca de por dónde va el profe en los faders verticales
      var tr = o.ghost != null && e.querySelector && e.classList.contains('v') ? e.querySelector('.ftrack') : null;
      b.g.classList.toggle('on', !!tr);
      if (tr) { var u = tr.getBoundingClientRect(); b.g.style.cssText = 'left:' + (u.left - 6) + 'px;width:' + (u.width + 12) + 'px;top:' + (u.top + u.height * (1 - o.ghost) - 2) + 'px'; }
    });
    for (var j = list.length; j < pool.length; j++) { pool[j].r.classList.remove('on'); pool[j].l.classList.remove('on'); pool[j].g.classList.remove('on'); pool[j].y = -999; }
  }
  var beatShown = null;
  function drawBeat(b) {
    var k = b === null ? -1 : ((Math.floor(b * 4 + 1e-3) % 4) + 4) % 4;
    if (k === beatShown) return; beatShown = k;
    for (var i = 0; i < 4; i++) D.dots.children[i].className = i === k ? (k === 0 ? 'uno' : 'on') : '';
  }

  // ---------- ventana ----------
  function modal(title, parts, btns, stars) {
    hush(); badges([]);
    D.mTitle.textContent = title; D.mStars.textContent = ''; D.mStars.hidden = stars == null;
    if (stars != null) for (var i = 0; i < 3; i++) { var s = D.mStars.appendChild(el('span', i < stars ? 'on' : '', '★')); s.style.animationDelay = 0.2 + i * 0.2 + 's'; }
    D.tabs.textContent = ''; var cls = C && C.cls;
    if (cls && cls.kind !== 'eco' && !D.wait) PH.forEach(function (p, i) {
      if (cls.then && i > 1) return;
      var t = D.tabs.appendChild(el('button', 'pf-tab' + (p[0] === D.now ? ' on' : ''), p[1]));
      t.addEventListener('click', function () { phase(p[0]); });
    });
    if (cls && cls.kind !== 'eco' && !D.wait && !cls.then) {
      var m = D.tabs.appendChild(el('button', 'pf-tab mine' + (C.mine ? ' on' : ''), C.mine ? '♫ Con tu música' : '♫ Con mi música'));
      m.addEventListener('click', function () { open(cls.id, !C.mine); });
    }
    D.mBody.textContent = ''; parts.forEach(function (p) { D.mBody.appendChild(p); });
    D.mBtns.textContent = '';
    btns.forEach(function (b) { var x = D.mBtns.appendChild(el('button', 'lm-btn' + (b[2] ? ' acc' : ''), b[0])); x.addEventListener('click', function () { b[1](); }); });
    D.modal.hidden = false; D.modal.classList.remove('show'); void D.modal.offsetWidth; D.modal.classList.add('show'); D.mBody.scrollTop = 0;
  }
  function closeModal() { D.modal.hidden = true; D.mBody.textContent = ''; }
  function close(keep) {
    alive++; E = null; D.wait = null;
    if (!C) return;
    stopRun(); hush(); badges([]); closeModal();
    if (A.audio.mixer) A.audio.mixer.setOutMode(A.mixState.hp.mode);
    A.pauseAll(); C = null;
    D.box.hidden = D.shield.hidden = D.tap.hidden = true;
    if (keep !== true) A.resetTable();
  }
  function home() { close(); root.School.open(); }

  function placeBox() {
    var t = document.querySelector('.mixer').getBoundingClientRect();
    D.box.style.left = t.left + 3 + 'px'; D.box.style.top = t.top + 3 + 'px'; D.box.style.width = t.width - 6 + 'px';
  }
  function build() {
    D.shield = document.body.appendChild(el('div', 'pf-shield')); D.shield.hidden = true;
    D.shield.addEventListener('pointerdown', function (e) { e.preventDefault(); if (!E) A.flash('Ahora toco yo. Pulsa ❚❚ para pararme.'); });
    var x = D.box = document.body.appendChild(el('div', 'pf-box')); x.hidden = true;
    var h = x.appendChild(el('div', 'pf-head'));
    D.dots = h.appendChild(el('span', 'pf-dots')); for (var i = 0; i < 4; i++) D.dots.appendChild(el('i'));
    D.title = h.appendChild(el('span', 'pf-title'));
    D.hint = h.appendChild(el('button', '', 'Chuleta'));
    D.hint.addEventListener('click', function () { D.text.textContent = C.cls.ev.map(function (e) { return e.n + (e.at === 0 ? ' en el 1' : e.at < 0 ? ' 1 compás antes' : ' a los ' + e.at); }).join(' · ') + '.'; });
    D.pause = h.appendChild(el('button', '', '❚❚')); D.pause.addEventListener('click', function () { if (X && !X.wait) pause(!X.paused); });
    D.voice = h.appendChild(el('button', '', '')); D.voice.setAttribute('aria-label', 'Voz del profe');
    function vl() { D.voice.textContent = voiceOn ? '🔊' : '🔇'; } vl();
    D.voice.addEventListener('click', function () { voiceOn = !voiceOn; try { localStorage.setItem('mesadj.voice', voiceOn ? '1' : '0'); } catch (e) { /* nada */ } vl(); if (!voiceOn) hush(); });
    var q = h.appendChild(el('button', '', 'Salir')); q.addEventListener('click', home);
    var r = x.appendChild(el('div', 'pf-line')); D.text = r.appendChild(el('div', 'pf-text'));
    D.tap = r.appendChild(el('button', 'pf-tap')); D.tap.hidden = true; D.tap.addEventListener('pointerdown', function (e) { e.preventDefault(); ecoTap(); });
    var m = D.modal = document.body.appendChild(el('div', 'summary pf-modal')); m.hidden = true;
    var c = m.appendChild(el('div', 'sum-card'));
    var mh = c.appendChild(el('div', 'pf-mh')); D.mTitle = mh.appendChild(el('h2')); D.mStars = mh.appendChild(el('div', 'sum-stars'));
    D.tabs = c.appendChild(el('div', 'pf-tabs')); D.mBody = c.appendChild(el('div', 'sum-body')); D.mBtns = c.appendChild(el('div', 'sum-btns'));
    addEventListener('resize', placeBox); placeBox();
    document.addEventListener('visibilitychange', function () { if (document.hidden && X && X.mode !== 'solo' && !X.wait) pause(true); });
  }

  // ---------- portada: sesión de hoy y camino ----------
  var STAGES = [
    ['Conoce la mesa', 'Qué hace cada control y cómo suena.', ['c:mesa', 'l:deck', 'l:eq', 'l:phones']],
    ['Oye el techno', 'Contar compases y saber qué viene.', ['l:phrase', 'l:structure', 'g:band']],
    ['Tus primeras mezclas', 'Tres formas de cambiar de tema sin cuadrar a mano.', ['c:break', 'c:drop', 'c:eco']],
    ['Cuadra a oído', 'Lo que más cuesta y lo que más vale en la mesa real.', ['g:sync', 'c:cuadre', 'l:nudge', 'l:tempo', 'g:ahead', 'l:entry']],
    ['Mezcla larga', 'Dos temas juntos, un solo bajo.', ['c:graves', 'l:blend', 'l:filterout', 'l:loopext']],
    ['Con tu música', 'Prepara tus temas y encadena un set.', ['l:ownprep', 'm:graves', 'm:drop', 's:set']]
  ];
  var GK = { sync: 'earC', ahead: 'earA', tempo: 'earB', band: 'earD', one: 'one' };
  function item(k) {
    var t = k.slice(0, 1), id = k.slice(2), o = { k: k, kind: '', title: id, stars: 0, last: 0, done: false };
    function hist(m) { var h = (ls('mesadj.records', {}).hist || []).filter(function (z) { return z.k === m; }); return h.length ? h[h.length - 1].t : 0; }
    if (t === 'c' || t === 'm') {
      var p = prog(t === 'm' ? id + '+mine' : id), c = CLASSES[id];
      o.kind = t === 'm' ? 'Clase con tus temas' : 'Clase'; o.title = c.title; o.stars = p.stars || 0; o.last = p.last || 0; o.done = !!p.stars; o.min = id === 'mesa' ? 5 : 6;
      o.go = function () { open(id, t === 'm'); };
    } else if (t === 'l') {
      var L = root.School._lessons.filter(function (z) { return z.id === id; })[0], q = ls('mesadj.school', {})[id];
      o.kind = 'Lección'; o.title = L.title; o.done = !!q; o.last = q ? q.last || q.t : 0; o.stars = root.School.starsOf(q); o.min = 4;
      o.go = function () { close(); if (!root.School.needsTracks(id)) return root.School._start(id); alive++; C = { cls: { title: L.title, kind: 'eco' } }; root.School.hide(); D.wait = el('p', '', 'Preparando las pistas…'); modal(L.title, [D.wait], []); loadPair(function () { close(); root.School._start(id); }); };
    } else if (t === 'g') {
      var G = root.Games._games.filter(function (z) { return z.id === id; })[0];
      o.kind = 'Juego de oído'; o.title = G.title; o.last = hist(GK[id]); o.done = !!o.last; o.min = 2; o.go = function () { close(); root.School.hide(); G.start(); };
    } else { o.kind = 'Juego de mezcla'; o.title = 'Modo set'; o.last = hist('set'); o.done = !!o.last; o.min = 10; o.go = function () { close(); root.School.hide(); root.MixGames._start('set'); }; }
    return o;
  }
  function today() { var d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
  function day0() { var d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
  // Sesión de hoy: oído (2 min) + lo siguiente del camino + un repaso de lo más flojo u olvidado
  function plan() {
    var p = ls('mesadj.plan', null);
    if (p && p.day === today()) return p.items;
    var all = [].concat.apply([], STAGES.map(function (s) { return s[2]; })), its = all.map(item);
    var news = its.filter(function (i) { return !i.done; }), old = its.filter(function (i) { return i.done && i.k[0] !== 'g' && i.k !== 'c:mesa'; });
    old.sort(function (x, y) { return x.stars - y.stars || x.last - y.last; });
    var ears = news.length > 14 ? ['g:band', 'g:one', 'g:sync'] : ['g:sync', 'g:ahead', 'g:one', 'g:tempo', 'g:band'], ear = ears[today() % ears.length], out = [];
    if (item('c:mesa').done) out.push(ear);
    news.filter(function (i) { return i.k !== ear; }).slice(0, old.length ? 1 : 2).forEach(function (i) { out.push(i.k); });
    if (old[0]) out.push(old[0].k);
    lsSet('mesadj.plan', { day: today(), items: out });
    return out;
  }
  function card(o, n, cur) {
    var fresh = o.last >= day0(), c = el('button', 'pf-item' + (cur ? ' cur' : '') + (n != null ? (fresh ? ' ok' : '') : (o.done ? ' ok' : '')));
    c.appendChild(el('i', '', (n != null ? fresh : o.done) ? '✓' : n != null ? String(n) : ''));
    var t = c.appendChild(el('div')); t.appendChild(el('b', '', o.title));
    t.appendChild(el('span', '', o.kind + ' · ' + o.min + ' min' + (o.stars && o.kind !== 'Juego de oído' ? ' · ' + '★★★'.slice(0, o.stars) + '☆☆☆'.slice(o.stars) : '')));
    c.addEventListener('click', o.go);
    return c;
  }
  function render(box) {
    box.textContent = '';
    var its = plan().map(item), left = its.filter(function (i) { return i.last < day0(); }), l = box.appendChild(el('div', 'pf-today'));
    l.appendChild(el('h3', '', left.length ? 'Tu sesión de hoy' : 'Hecho por hoy'));
    l.appendChild(el('p', '', left.length ? 'Unos ' + left.reduce(function (s, i) { return s + i.min; }, 0) + ' minutos. Mejor un rato cada día que dos horas el domingo.' : 'El oído aprende mientras descansas. Si te has quedado con ganas, sigue por el camino.'));
    its.forEach(function (o, i) { l.appendChild(card(o, i + 1, o === left[0])); });
    if (left[0]) { var b = l.appendChild(el('button', 'pf-go', left.length === its.length ? 'Empezar' : 'Continuar')); b.addEventListener('click', left[0].go); }
    var r = box.appendChild(el('div', 'pf-path')), found = false;
    STAGES.forEach(function (s, n) {
      var os = s[2].map(item), dn = os.filter(function (o) { return o.done; }).length, cur = !found && dn < os.length; if (cur) found = true;
      var st = r.appendChild(el('section', 'pf-stage' + (dn === os.length ? ' ok' : cur ? ' cur' : '')));
      var h = st.appendChild(el('div', 'pf-sh')); h.appendChild(el('b', '', (n + 1) + '. ' + s[0])); h.appendChild(el('span', '', s[1])); h.appendChild(el('em', '', dn + '/' + os.length));
      var g = st.appendChild(el('div', 'pf-grid')); os.forEach(function (o) { g.appendChild(card(o, null, cur && o === os.filter(function (z) { return !z.done; })[0])); });
    });
  }

  root.Profe = {
    init: function (api) { A = api; build(); },
    tick: tick, open: open, close: function () { close(true); }, active: function () { return !!C; }, render: render,
    _state: function () { return { X: X, E: E, C: C, now: D.now }; }, _phase: phase, _classes: CLASSES, _analyse: analyse, _plan: plan, _result: result, _set: set, _code: code, _talking: talking
  };
  // el progreso con tu música se apunta aparte
  var mark0 = mark; mark = function (id, k, v) { mark0(C && C.mine ? id + '+mine' : id, k, v); };
})(window);
