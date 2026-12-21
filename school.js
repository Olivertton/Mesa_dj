/* Escuela: pistas de práctica generadas y lecciones guiadas de transiciones.
 * Cada lección es una lista de pasos; cada paso resalta el control que toca y comprueba en cada fotograma
 * si ya está hecho (posición de faders, EQ, tempo, frase…). Al final se puntúa la mezcla. */
(function (root) {
  'use strict';
  var A = null, D = {}, cur = null; // A: acceso a la app (decks, estados, refs…); cur: lección en curso

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---------- medidas ----------
  function period(d) { return 60 / d.bpm; }
  // Pulsos (con decimales) desde el "1" de la frase (o desde el primer pulso si no hay "1").
  function beatsOf(d) {
    if (!d.buffer || !d.bpm) return null;
    return (d.position() - d.barRef()) / period(d);
  }
  // Distancia (en pulsos) al inicio de frase (16 compases = 64 pulsos) más cercano del deck d.
  function offPhrase(d) {
    var b = beatsOf(d);
    if (b === null) return null;
    var m = ((b % 64) + 64) % 64;
    return m > 32 ? m - 64 : m;            // negativo = antes del 1, positivo = después
  }
  // Igual que offPhrase, pero con lo que el oído está oyendo ahora (descuenta el retardo de salida de la tablet)
  function offPhraseHeard(d) {
    var c = A.audio && A.audio.ctx, lat = c ? (c.outputLatency || c.baseLatency || 0) : 0;
    var b = beatsOf(d);
    if (b === null) return null;
    b -= lat * d.rate / period(d);
    var m = ((b % 64) + 64) % 64;
    return m > 32 ? m - 64 : m;
  }
  function inPhraseBar(d) { var b = beatsOf(d); return b === null ? null : Math.floor(((b % 64) + 64) % 64 / 4); } // 0..15
  // Diferencia de fase entre los pulsos de los dos decks, en ms (el camino más corto).
  function driftMs() {
    var a = A.decks[0], b = A.decks[1];
    var pa = a.beatPhase(), pb = b.beatPhase();
    if (pa === null || pb === null) return null;
    var d = pb - pa; d -= Math.round(d);
    return Math.abs(d) * 60 / a.currentBpm() * 1000;
  }
  function audible(i) {
    var m = A.mixState, g = i === 0 ? (m.xf <= 0 ? 1 : 1 - m.xf) : (m.xf >= 0 ? 1 : 1 + m.xf);
    return A.decks[i].playing && m.chan[i] > 0.3 && g > 0.3;
  }
  function bpmMatch() {
    var a = A.decks[0].currentBpm(), b = A.decks[1].currentBpm();
    return a && b && Math.abs(a - b) < 0.15;
  }

  // ---------- pasos comunes ----------
  function R() { return A.refs; }
  var P = {
    load: { t: 'Carga una pista en cada deck. Para practicar: MENÚ → ESCUELA → "Generar 2 pistas" → "Cargarlas en los decks".',
      ok: function () { return A.decks[0].buffer && A.decks[1].buffer && A.decks[0].bpm && A.decks[1].bpm; },
      hl: function () { return [R().menuBtn.btn]; } },
    one: { t: 'Marca el "1" de la frase en los dos decks (botón rojo 1 de cada pantalla). Las pistas generadas ya lo traen.',
      ok: function () { return A.decks[0].downbeat != null && A.decks[1].downbeat != null; },
      hl: function () { return [].slice.call(document.querySelectorAll('.dscreen .one')); } },
    out: { t: function () { return 'Pon la SALIDA (arriba, junto a MENÚ) en SPLIT: lo que preparas con CUE se oye por la oreja ' + ear('cue').toLowerCase() + ' y la sala por la ' + ear('mst').toLowerCase() + '. (O AURIC.)'; },
      ok: function () { return A.mixState.hp.mode >= 1; }, hl: function () { return [R().outBtn.btn]; } },
    play1: { t: 'Deck 1: fader 1 arriba, crossfader al centro y PLAY.',
      ok: function () { var m = A.mixState; return A.decks[0].playing && m.chan[0] > 0.85 && Math.abs(m.xf) < 0.25; },
      hl: function () { return [R().chanFaders[0], R().decks[0].play.btn, R().xfader]; } },
    prep2low: { t: 'Deck 2: fader 2 abajo, LOW del deck 2 al mínimo y CUE del canal 2 encendido (lo oirás por los auriculares).',
      ok: function () { var m = A.mixState; return m.chan[1] < 0.1 && m.eq[1].low < 0.12 && m.hp.cue[1]; },
      hl: function () { return [R().chanFaders[1], R().eqKnobs[1].low, R().cueBtns[1].btn]; } },
    prep2full: { t: 'Deck 2: fader 2 arriba y EQ del deck 2 al centro: entrará de golpe en el 1. Enciende el CUE del canal 2 para preescucharlo.',
      ok: function () { var m = A.mixState; return m.chan[1] > 0.85 && m.eq[1].low > 0.4 && m.hp.cue[1] && !A.decks[1].playing; },
      hl: function () { return [R().chanFaders[1], R().eqKnobs[1].low, R().cueBtns[1].btn]; } },
    tempo: { t: 'Iguala el tempo del deck 2 con el del deck 1: pulsa SYNC del deck 2 (o mueve su fader de tempo hasta que el BPM coincida).',
      ok: bpmMatch, hl: function () { return [R().decks[1].sync.btn, R().decks[1].tempo.el]; } },
    cue2: { t: 'Deja el deck 2 parado en su 1: pulsa CUE del deck 2 (en las pistas de la biblioteca el cue ya está en el 1).',
      ok: function () { var d = A.decks[1]; return !d.playing && d.downbeat != null && Math.abs(d.pos - d.downbeat) < 0.06; },
      hl: function () { return [R().decks[1].cue.btn]; } }
  };
  var START2 = { t: 'Mira el contador naranja del deck 1. Cuando llegue al final de la frase (16/16 · ●●●●), pulsa PLAY del deck 2 justo en el 1.',
    ok: function () { return A.decks[1].playing; },
    hl: function () { return [R().decks[1].play.btn]; },
    done: function (s) { s.entry = offPhrase(A.decks[0]); s.t2 = performance.now(); s.mixing = true; } };

  // Oreja de la preescucha (cue) o de la sala (mst) en SPLIT, según el ajuste del menú
  function ear(which) { var sw = A.mixState.hp.swap; return (which === 'cue') !== !!sw ? 'IZQUIERDA' : 'DERECHA'; }
  // ¿Es una pista generada por la Escuela? (sus hot cues 4 y 5 están en los compases 64 y 80)
  function isGen(d) { return d.bpm && d.hotcues[3] !== null && Math.abs(d.hotcues[3] - 256 * 60 / d.bpm) < 0.05 && d.hotcues[4] !== null; }

  // Pasos más usados en los niveles nuevos
  function noSync() { A.decks[1].syncTo = null; }
  // condición que tiene que mantenerse `secs` segundos seguidos
  function sustain(s, key, cond, secs) {
    var now = performance.now();
    if (!cond) { s[key] = 0; return false; }
    if (!s[key]) s[key] = now;
    return now - s[key] >= secs * 1000;
  }
  function bars(sec, d) { return sec / (240 / (d || A.decks[0]).currentBpm()); }
  var Q = {
    load1: { t: 'Carga una pista en el deck 1 (MENÚ → BIBLIOTECA, o MENÚ → ESCUELA → "Generar 2 pistas").',
      ok: function () { return A.decks[0].buffer && A.decks[0].bpm; }, hl: function () { return [R().menuBtn.btn, document.querySelector('.dscreen.d1 .dtitle')]; } },
    one1: { t: 'Marca el "1" de la frase del deck 1 (botón rojo 1 de su pantalla). En las pistas generadas ya viene marcado.',
      ok: function () { return A.decks[0].downbeat != null; }, hl: function () { return [document.querySelector('.dscreen.d1 .one')]; } },
    play1only: { t: 'Pulsa PLAY en el deck 1 (fader 1 arriba).',
      ok: function () { return A.decks[0].playing && A.mixState.chan[0] > 0.5; }, hl: function () { return [R().decks[0].play.btn, R().chanFaders[0]]; } },
    tempoEar: { t: 'Iguala el tempo SIN SYNC: mueve el fader de tempo del deck 2 hasta que su BPM sea el del deck 1 (arriba = más lento). Ve despacio al final.',
      setup: noSync, ok: function () { return bpmMatch() && !A.decks[1].syncTo; },
      hl: function () { return [R().decks[1].tempo.el]; },
      live: function () { var a = A.decks[0].currentBpm(), b = A.decks[1].currentBpm(); return a && b ? 'Deck 1 ' + a.toFixed(2) + ' · deck 2 ' + b.toFixed(2) + ' BPM' : ''; } },
    watchSync: function (s) { if (A.decks[1].syncTo) s.usedSync = true; }
  };
  function liveDrift() { var d = driftMs(); return d === null ? '' : 'Desfase de los bombos: ' + d.toFixed(0) + ' ms' + (d < 12 ? ' ✓' : ''); }

  // ---------- lecciones, por niveles ----------
  var LEVELS = ['Nivel 1 · Fundamentos', 'Nivel 2 · Cuadrar a oído', 'Nivel 3 · Transiciones', 'Nivel 4 · Recursos creativos'];
  var LESSONS = [
    // ----- nivel 1 -----
    { id: 'deck', level: 0, title: 'El deck por dentro', desc: 'PLAY, el CUE del deck (el punto de salida) y los hot cues: lo que harás mil veces por sesión.',
      steps: [Q.load1, Q.play1only,
        { t: 'Pausa con PLAY y fija un punto cue: con la pista parada en otro sitio, pulsa CUE (el botón se ilumina).',
          setup: function (s) { s.cue0 = A.decks[0].cuePoint; },
          ok: function (s) { var d = A.decks[0]; return !d.playing && Math.abs(d.cuePoint - s.cue0) > 0.05 && Math.abs(d.pos - d.cuePoint) < 0.02; },
          hl: function () { return [R().decks[0].play.btn, R().decks[0].cue.btn]; } },
        { t: 'Mantén pulsado CUE: suena mientras lo mantienes y al soltar vuelve al punto. Hazlo una vez.',
          ok: function (s) { var d = A.decks[0]; if (d.cuePreview) s.prev = true; return s.prev && !d.cuePreview && !d.playing; },
          hl: function () { return [R().decks[0].cue.btn]; } },
        { t: 'Hot cue: en modo HOT CUE, toca un pad vacío (apagado) para guardar ahí un punto.',
          setup: function (s) { s.hc0 = A.decks[0].hotcues.map(function (h) { return h; }); },
          ok: function (s) { var hc = A.decks[0].hotcues; for (var k = 0; k < 8; k++) if (s.hc0[k] === null && hc[k] !== null) { s.hcNew = k; return true; } return false; },
          hl: function () { return [R().decks[0].modeBtns[0].btn, R().decks[0].pads[0].el.parentNode]; } },
        { t: 'Dale PLAY, deja que avance unos segundos y toca ese pad: la pista salta a tu hot cue sin pararse.',
          setup: function (s) { s.t0 = performance.now(); },
          ok: function (s) { var d = A.decks[0], h = d.hotcues[s.hcNew]; return d.playing && h !== null && performance.now() - s.t0 > 3000 && d.position() - h >= 0 && d.position() - h < 0.4; },
          hl: function (s) { return [R().decks[0].play.btn]; } }
      ] },
    { id: 'phones', level: 0, title: 'Los auriculares (preescucha)', desc: 'Oír la siguiente pista sin que la oiga la sala: el CUE de cada canal y la SALIDA en una tablet con una sola salida de audio.',
      steps: [P.load,
        { t: 'Pulsa PLAY en el deck 1 con su fader arriba: es lo que suena "en la sala".',
          ok: function () { return A.decks[0].playing && A.mixState.chan[0] > 0.5; }, hl: function () { return [R().decks[0].play.btn, R().chanFaders[0]]; } },
        { t: 'Cambia la SALIDA (arriba, junto a MENÚ) hasta que ponga SPLIT.',
          ok: function () { return A.mixState.hp.mode === 2; }, hl: function () { return [R().outBtn.btn]; } },
        { t: function () { return 'En SPLIT, tu oreja ' + ear('mst') + ' es la SALA: ahí oyes el deck 1. Ahora pon a sonar el deck 2 con su fader ABAJO: la sala no lo oye.'; },
          ok: function () { return A.decks[1].playing && A.mixState.chan[1] < 0.1; }, hl: function () { return [R().chanFaders[1], R().decks[1].play.btn]; } },
        { t: function () { return 'Enciende el CUE del canal 2: el deck 2 aparece en tu oreja ' + ear('cue') + ' (preescucha), aunque esté a la derecha del panel. La sala sigue sin oírlo.'; },
          ok: function () { return A.mixState.hp.cue[1]; }, hl: function () { return [R().cueBtns[1].btn]; } },
        { t: function () { return 'Sube el fader 2: ahora el deck 2 suena también en la sala (oreja ' + ear('mst') + '). Luego bájalo otra vez.'; },
          ok: function (s) { if (A.mixState.chan[1] > 0.8) s.up = true; return s.up && A.mixState.chan[1] < 0.1; }, hl: function () { return [R().chanFaders[1]]; } },
        { t: 'Apaga el CUE del canal 2 y enciende el del canal 1: ahora preescuchas el deck 1.',
          ok: function () { return !A.mixState.hp.cue[1] && A.mixState.hp.cue[0]; }, hl: function () { return [R().cueBtns[0].btn, R().cueBtns[1].btn]; } },
        { t: 'Prueba el otro modo: cambia la SALIDA a AURIC. y gira 🎧 MIX del todo a la izquierda (solo preescucha) y luego del todo a la derecha (solo la sala).',
          ok: function (s) { var h = A.mixState.hp; if (h.mode === 1 && h.mix < 0.15) s.mixL = true; return h.mode === 1 && s.mixL && h.mix > 0.85; },
          hl: function () { return [R().outBtn.btn, document.querySelectorAll('.mleft .knob')[1]]; } },
        { t: 'Para terminar: deja la SALIDA en SPLIT y apaga los CUE. Así practicarás las mezclas.',
          ok: function () { var h = A.mixState.hp; return h.mode === 2 && !h.cue[0] && !h.cue[1]; }, hl: function () { return [R().outBtn.btn, R().cueBtns[0].btn]; } }
      ] },
    { id: 'phrase', level: 0, title: 'Cuenta las frases', desc: 'En techno todo pasa cada 16 compases. Aprende a sentir el 1 de la frase: pulsa ¡AHORA! justo cuando empiece.',
      steps: [Q.load1, Q.one1, Q.play1only,
        { t: 'Cuenta con el contador (F · compás/16 · ●○○○) y escucha: cada frase suele cambiar algo. Pulsa ¡AHORA! justo en el 1 de la próxima frase.',
          tap: '¡AHORA!', live: function () { var b = inPhraseBar(A.decks[0]); return b === null ? '' : 'Compás ' + (b + 1) + ' de 16'; },
          onTap: function (s) { (s.taps = s.taps || []).push(offPhraseHeard(A.decks[0])); return s.taps.length >= 1; } },
        { t: 'Otra vez, en el 1 de la siguiente frase. Intenta mirar menos el contador y escuchar más.', tap: '¡AHORA!',
          live: function () { var b = inPhraseBar(A.decks[0]); return b === null ? '' : 'Compás ' + (b + 1) + ' de 16'; },
          onTap: function (s) { s.taps.push(offPhraseHeard(A.decks[0])); return true; } },
        { t: 'Y la última, esta vez sin mirar el contador (tapado): solo escuchando.', tap: '¡AHORA!',
          setup: function () { var p = document.querySelector('.dscreen.d1 .dphrase'); if (p) p.style.visibility = 'hidden'; },
          onTap: function (s) { s.taps.push(offPhraseHeard(A.decks[0])); var p = document.querySelector('.dscreen.d1 .dphrase'); if (p) p.style.visibility = ''; return true; } }
      ] },
    { id: 'structure', level: 0, title: 'Lee la estructura del tema', desc: 'Intro, cuerpo, break y vuelta: encuéntralos en la onda y márcalos con hot cues, como harías preparando un set.',
      steps: [
        { t: 'Carga en el deck 1 una pista generada por la Escuela (traen la estructura marcada para poder corregirte): MENÚ → ESCUELA → "Generar 2 pistas" → "Cargarlas en los decks".',
          ok: function () { var d = A.decks[0]; return d.buffer && d.bpm && isGen(d); }, hl: function () { return [R().menuBtn.btn]; } },
        { t: 'Mira la vista general (la onda pequeña de arriba del deck 1): la zona ESTRECHA a mitad del tema es el BREAK, sin bombo. Toca en ella para saltar ahí, dale PLAY y escúchala unos segundos.',
          setup: function (s) { var d = A.decks[0]; if (!s.truth) { s.truth = [d.hotcues[3], d.hotcues[4]]; d.hotcues[3] = null; d.hotcues[4] = null; } },
          ok: function (s) { var d = A.decks[0], p = d.position(); return sustain(s, 'inBrk', d.playing && p > s.truth[0] && p < s.truth[1], 3); },
          hl: function () { return [document.querySelector('.dscreen.d1 .ov'), R().decks[0].play.btn]; } },
        { t: 'Encuentra el 1 exacto donde EMPIEZA el break (justo cuando desaparece el bombo) y guarda ahí el HOT CUE 4 (modo HOT CUE, pad 4). Truco: para la pista cerca y afina con el jog.',
          ok: function () { return A.decks[0].hotcues[3] !== null; }, hl: function () { return [R().decks[0].pads[3].el, R().decks[0].jog]; },
          done: function (s) { var d = A.decks[0]; s.e1 = (d.hotcues[3] - s.truth[0]) / (60 / d.bpm); } },
        { t: 'Ahora busca dónde VUELVE el bombo después del break (la vuelta o drop) y guarda ahí el HOT CUE 5.',
          ok: function () { return A.decks[0].hotcues[4] !== null; }, hl: function () { return [R().decks[0].pads[4].el, document.querySelector('.dscreen.d1 .ov')]; },
          done: function (s) { var d = A.decks[0]; s.e2 = (d.hotcues[4] - s.truth[1]) / (60 / d.bpm); } }
      ],
      // los hot cues correctos se recolocan al terminar (o al salir) para que la pista siga bien marcada
      cleanup: function (s) { var d = A.decks[0]; if (s.truth) { d.hotcues[3] = s.truth[0]; d.hotcues[4] = s.truth[1]; } } },
    { id: 'ownprep', level: 0, title: 'Prepara tu propia pista', desc: 'Con un tema TUYO: comprobar el BPM, marcar el 1 y poner hot cues en la intro, el break y la vuelta. Lo que harás con cada tema antes de pincharlo.',
      steps: [
        { t: 'Carga en el deck 1 un tema TUYO (no de la Escuela): MENÚ → BIBLIOTECA → Importar, y luego "Al deck 1".',
          ok: function () { var d = A.decks[0]; return d.buffer && d.bpm && d.libId != null && !isGen(d); },
          hl: function () { return [R().menuBtn.btn]; } },
        { t: 'Mira el BPM: el hard techno anda por 140-160. Si ves la mitad (~75) o el doble (~300), corrígelo con ½ o ×2.',
          ok: function () { var b = A.decks[0].bpm; return b >= 130 && b <= 175; },
          hl: function () { return [document.querySelector('.dscreen.d1 .half'), document.querySelector('.dscreen.d1 .dbl')]; } },
        { t: 'Busca el PRIMER BOMBO de la intro (no el primer sonido: a veces hay un ruido antes). Dale PLAY, páralo cerca, afina con el jog y pulsa el botón rojo 1.',
          setup: function (s) { s.db0 = A.decks[0].downbeat; },
          ok: function (s) { var d = A.decks[0]; return d.downbeat != null && d.downbeat !== s.db0; },
          hl: function () { return [document.querySelector('.dscreen.d1 .one'), R().decks[0].jog]; } },
        { t: 'Comprueba la rejilla: dale PLAY y mira la vista central. Las rayas de compás tienen que caer en los bombos, y el contador debe pasar a 1/16 cuando la música cambia. Si es así, pulsa "Se ve bien".',
          tap: 'Se ve bien', onTap: function () { return true; },
          hl: function () { return [R().dual]; } },
        { t: 'Guarda 3 hot cues (modo HOT CUE): pad 1 en tu "1" de la intro, pad 4 donde empieza el break y pad 5 donde vuelve el bombo.',
          ok: function () { var h = A.decks[0].hotcues; return h[0] !== null && h[3] !== null && h[4] !== null; },
          hl: function () { return [R().decks[0].pads[0].el, R().decks[0].pads[3].el, R().decks[0].pads[4].el]; } }
      ] },
    { id: 'eq', level: 0, title: 'Ganancia, EQ y filtro', desc: 'Ajusta el volumen de entrada con TRIM y escucha qué quita cada banda de la EQ y el filtro CFX.',
      steps: [Q.load1, Q.play1only,
        { t: 'El TRIM del canal 1 viene demasiado alto (el vúmetro toca el rojo). Bájalo hasta que los golpes lleguen al naranja sin tocar el rojo (mantenlo así 3 segundos).',
          setup: function (s) { A.mixState.trim[0] = 0.9; R().ctrl.trim[0].set(0.9); if (A.audio.mixer) A.audio.mixer.apply(A.mixState); s.trimT0 = performance.now(); },
          done: function (s) { s.trimSec = (performance.now() - s.trimT0) / 1000 - 3; },
          ok: function (s) {                     // los golpes llegan al naranja y nada toca el rojo durante 3 s
            var v = A.vu(0), now = performance.now();
            if (!s.redT) s.redT = now;
            if (v >= 6) s.redT = now;
            if (v >= 4) s.hiT = now;
            return now - s.redT > 3000 && s.hiT && now - s.hiT < 700;
          },
          hl: function () { return [document.querySelectorAll('.chan.c1 .knob')[0]]; },
          live: function () { var v = A.vu(0); return 'Vúmetro: ' + ['vacío', 'bajo', 'bajo', 'medio', 'bien', 'bien (naranja)', '¡ROJO! baja el TRIM'][Math.max(0, v)]; } },
        { t: 'Baja LOW del canal 1 al mínimo: el bombo y el bajo casi desaparecen (queda el "clic" del bombo: la EQ quita unos 26 dB, no todo). Así se prepara el deck que entra.',
          ok: function () { return A.mixState.eq[0].low < 0.08; }, hl: function () { return [R().eqKnobs[0].low]; } },
        { t: 'Devuelve LOW al centro (doble toque en el knob lo centra).',
          ok: function () { return Math.abs(A.mixState.eq[0].low - 0.5) < 0.02; }, hl: function () { return [R().eqKnobs[0].low]; } },
        { t: 'Ahora quita los agudos: HI al mínimo. Suena apagado, como detrás de una pared.',
          ok: function () { return A.mixState.eq[0].hi < 0.08; }, hl: function () { return [R().eqKnobs[0].hi]; } },
        { t: 'HI al centro otra vez.', ok: function () { return Math.abs(A.mixState.eq[0].hi - 0.5) < 0.02; }, hl: function () { return [R().eqKnobs[0].hi]; } },
        { t: 'Gira CFX del canal 1 casi del todo a la izquierda (filtro paso-bajo) y escucha cómo se cierra.',
          ok: function () { return A.mixState.cfx[0] < -0.7; }, hl: function () { return [document.querySelectorAll('.chan.c1 .knob')[4]]; } },
        { t: 'Ahora casi del todo a la derecha (paso-alto): solo quedan los agudos. Útil para sacar un tema.',
          ok: function () { return A.mixState.cfx[0] > 0.7; }, hl: function () { return [document.querySelectorAll('.chan.c1 .knob')[4]]; } },
        { t: 'Y CFX al centro (doble toque).', ok: function () { return Math.abs(A.mixState.cfx[0]) < 0.03; }, hl: function () { return [document.querySelectorAll('.chan.c1 .knob')[4]]; } }
      ] },

    // ----- nivel 2 -----
    { id: 'tempo', level: 1, title: 'Iguala el tempo a oído', desc: 'Sin SYNC: el fader de tempo y el jog. Es la habilidad básica que te hará falta con la mesa real (y la que más se entrena).',
      watch: Q.watchSync,
      steps: [P.load, P.out, P.play1,
        { t: 'Deck 2: fader 2 abajo, CUE del canal 2 encendido y PLAY. Lo oirás solo por los auriculares.',
          ok: function () { var m = A.mixState; return m.chan[1] < 0.1 && m.hp.cue[1] && A.decks[1].playing; },
          hl: function () { return [R().chanFaders[1], R().cueBtns[1].btn, R().decks[1].play.btn]; } },
        Q.tempoEar,
        { t: 'Los BPM coinciden, pero los bombos no caen juntos: empuja o frena el deck 2 con el ANILLO exterior del jog hasta que suenen como uno solo (mantenlo 4 segundos).',
          setup: function (s) { s.tFix = performance.now(); },
          ok: function (s) { var d = driftMs(); return sustain(s, 'alignT', d !== null && d < 12, 4); },
          hl: function () { return [R().decks[1].jog]; }, live: liveDrift,
          done: function (s) { s.fixSec = (performance.now() - s.tFix) / 1000 - 4; s.finalDrift = driftMs(); } }
      ] },
    { id: 'nudge', level: 1, title: 'Corrige con el jog', desc: 'Dos pistas sonando juntas se descuadran (y en la mesa real, sin SYNC, pasa todo el rato). La app las desfasa y tú las devuelves a su sitio.',
      steps: [P.load, P.out, P.play1,
        { t: 'Pon a sonar el deck 2 cuadrado con el 1 (SYNC está permitido aquí) y sube su fader.',
          ok: function () { return A.decks[1].playing && A.mixState.chan[1] > 0.6 && bpmMatch() && driftMs() !== null && driftMs() < 15; },
          hl: function () { return [R().decks[1].sync.btn, R().decks[1].play.btn, R().chanFaders[1]]; } },
        { t: '¡Se han descuadrado! (galope). El deck 2 va por DELANTE: frénalo con el anillo del jog (gíralo en contra de las agujas del reloj) hasta cuadrarlo.',
          setup: function (s) { var d = A.decks[1]; d.syncTo = null; d.seek(d.position() + 0.22 * 60 / d.bpm); s.tA = performance.now(); },
          ok: function (s) { var d = driftMs(); return sustain(s, 'n1', d !== null && d < 12, 3); },
          hl: function () { return [R().decks[1].jog]; }, live: liveDrift,
          done: function (s) { (s.fix = s.fix || []).push((performance.now() - s.tA) / 1000 - 3); } },
        { t: 'Ahora va por DETRÁS: empújalo (a favor de las agujas del reloj) hasta cuadrarlo.',
          setup: function (s) { var d = A.decks[1]; d.seek(d.position() - 0.18 * 60 / d.bpm); s.tA = performance.now(); },
          ok: function (s) { var d = driftMs(); return sustain(s, 'n2', d !== null && d < 12, 3); },
          hl: function () { return [R().decks[1].jog]; }, live: liveDrift,
          done: function (s) { s.fix.push((performance.now() - s.tA) / 1000 - 3); } },
        { t: 'Última: un poco de tempo de más. Corrige el fader de tempo del deck 2 Y el jog, hasta que aguante cuadrado 6 segundos.',
          setup: function (s) { var d = A.decks[1]; d.setTempo(d.tempo + 0.004); s.tA = performance.now(); },
          ok: function (s) { var d = driftMs(); return sustain(s, 'n3', d !== null && d < 12 && bpmMatch(), 6); },
          hl: function () { return [R().decks[1].tempo.el, R().decks[1].jog]; },
          live: function () { return liveDrift() + ' · ' + Q.tempoEar.live(); },
          done: function (s) { s.fix.push((performance.now() - s.tA) / 1000 - 6); } }
      ] },
    { id: 'entry', level: 1, title: 'Entra en el 1 sin SYNC', desc: 'Todo junto: tempo a oído, preescucha, entrada en el 1 de la frase y mantenerlo cuadrado 8 compases con el jog.',
      watch: Q.watchSync,
      steps: [P.load, P.one, P.out, P.play1, P.prep2low, Q.tempoEar, P.cue2, START2,
        { t: 'Sube el fader del deck 2 y mantén los bombos cuadrados 8 compases, corrigiendo con el anillo del jog si se separan.',
          setup: function (s) { s.t8 = performance.now(); },
          ok: function (s) { return A.mixState.chan[1] > 0.6 && bars((performance.now() - s.t8) / 1000) >= 8; },
          hl: function () { return [R().chanFaders[1], R().decks[1].jog]; }, live: liveDrift }
      ] },

    // ----- nivel 3 -----
    null, null, null, null,   // (se rellenan abajo con las transiciones)

    // ----- nivel 4 -----
    { id: 'loopext', level: 3, title: 'Alarga con un bucle', desc: 'El tema que suena se acaba y aún no has entrado: un bucle de 8 pulsos te da tiempo, y lo sueltas al cruzar.',
      steps: [P.load, P.one, P.out,
        { t: 'Lleva el deck 1 a su outro (en las pistas generadas, hot cue 6) y dale PLAY con el fader 1 arriba.',
          ok: function () { var d = A.decks[0]; return d.playing && A.mixState.chan[0] > 0.6 && d.duration - d.position() < 16 * 240 / d.currentBpm(); },
          hl: function () { return [R().decks[0].pads[5].el, R().decks[0].play.btn]; } },
        { t: 'Antes de que se acabe, en el 1 de un compás, haz un bucle de 8 pulsos (SHIFT + BEAT JUMP = BEAT LOOP, pad "8"; o 4 BEAT y ►).',
          ok: function () { var d = A.decks[0]; return d.loopActive && Math.abs(d.loopBeats() - 8) < 0.01; },
          hl: function () { return [R().decks[0].modeBtns[2].btn, R().decks[0].bLoop4.btn]; },
          done: function (s) { var d = A.decks[0], b = (d.loopStart - (d.downbeat != null ? d.downbeat : d.firstBeat)) / (60 / d.bpm); s.loopBar = ((b % 4) + 4) % 4; } },
        P.prep2low, P.tempo, P.cue2,
        { t: 'Con el bucle sonando, lanza el deck 2 en el 1 de su frase (cuando el bucle vuelva a empezar).',
          ok: function () { return A.decks[1].playing; }, hl: function () { return [R().decks[1].play.btn]; },
          done: function (s) { s.t2 = performance.now(); s.mixing = true; } },
        { t: 'Sube el fader del deck 2 y cruza los graves (LOW 1 abajo, LOW 2 al centro).',
          ok: function () { var m = A.mixState; return m.chan[1] > 0.85 && m.eq[0].low < 0.12 && m.eq[1].low > 0.4; },
          hl: function () { return [R().chanFaders[1], R().eqKnobs[0].low, R().eqKnobs[1].low]; } },
        { t: 'Suelta el bucle del deck 1 con 4 BEAT (en la FLX4 ese botón es 4 BEAT/EXIT) y baja su fader.',
          ok: function () { return !A.decks[0].loopActive && (A.mixState.chan[0] < 0.08 || !A.decks[0].playing); },
          hl: function () { return [R().decks[0].bLoop4.btn, R().chanFaders[0]]; } }
      ] },
    { id: 'dropswap', level: 2, title: 'Cambio directo al drop', desc: 'Muy de hard techno: el tema nuevo entra de golpe ya en su parte fuerte, justo en el 1 de la frase, y el viejo se corta.',
      watch: function (s) {
        if (s.entry == null && A.decks[1].playing) { s.entry = offPhrase(A.decks[0]); s.t2 = performance.now(); }
        if (s.cut == null && s.entry != null && A.mixState.chan[0] < 0.1) s.cut = offPhrase(A.decks[0]);
      },
      steps: [P.load, P.one, P.out, P.play1, P.tempo,
        { t: 'Deck 2: toca su pad 5 (modo HOT CUE) para dejarlo parado en la vuelta/drop. Con tus pistas, antes pon tú un hot cue en el drop.',
          ok: function () { var d = A.decks[1], h = d.hotcues[4]; return !d.playing && h !== null && Math.abs(d.pos - h) < 0.05; },
          hl: function () { return [R().decks[1].modeBtns[0].btn, R().decks[1].pads[4].el]; } },
        { t: 'Fader 2 arriba y LOW del deck 2 al centro: va a entrar a tope. (Si quieres, enciende su CUE para oír que está en su sitio.)',
          ok: function () { var m = A.mixState; return m.chan[1] > 0.85 && m.eq[1].low > 0.4 && !A.decks[1].playing; },
          hl: function () { return [R().chanFaders[1], R().eqKnobs[1].low]; } },
        { t: 'Mira el contador del deck 1. En el 1 de la próxima frase, a la vez: baja de golpe el fader 1 y pulsa PLAY del deck 2.',
          ok: function () { return A.decks[1].playing && A.mixState.chan[0] < 0.1; },
          hl: function () { return [R().chanFaders[0], R().decks[1].play.btn]; } }
      ] },
    { id: 'filterout', level: 3, title: 'Salida con filtro', desc: 'Sacas el tema viejo cerrando su filtro paso-alto poco a poco mientras el nuevo ya manda.',
      steps: [P.load, P.one, P.out, P.play1, P.prep2low, P.tempo, P.cue2, START2,
        { t: 'Sube el fader del deck 2 y cruza los graves en el 1 (LOW 1 abajo, LOW 2 al centro).',
          ok: function () { var m = A.mixState; return m.chan[1] > 0.85 && m.eq[0].low < 0.12 && m.eq[1].low > 0.4; },
          hl: function () { return [R().chanFaders[1], R().eqKnobs[0].low, R().eqKnobs[1].low]; } },
        { t: 'Gira poco a poco el CFX del deck 1 hacia la derecha (paso-alto), a lo largo de unos 8 compases, hasta casi el final.',
          ok: function (s) { var x = A.mixState.cfx[0]; if (x > 0.1 && !s.sw0) s.sw0 = performance.now(); return x > 0.8; },
          hl: function () { return [document.querySelectorAll('.chan.c1 .knob')[4]]; },
          done: function (s) { s.sweepBars = s.sw0 ? bars((performance.now() - s.sw0) / 1000) : 0; } },
        { t: 'Baja el fader del deck 1 y devuelve su CFX al centro (doble toque).',
          ok: function () { return A.mixState.chan[0] < 0.08 && Math.abs(A.mixState.cfx[0]) < 0.05; },
          hl: function () { return [R().chanFaders[0], document.querySelectorAll('.chan.c1 .knob')[4]]; } }
      ] }
  ];

  var TRANSITIONS = [
    { id: 'breakin', title: 'Entra por el break', desc: 'La transición más fácil: el tema que suena entra en su break (sin bombo) y en ese hueco lanzas el nuevo. No hay bombos que choquen.',
      steps: [P.load, P.one, P.out, P.tempo,
        { t: 'Deck 1: lo he colocado 8 compases antes de su break. Fader 1 arriba y PLAY.',
          setup: function (s) {
            var d = A.decks[0], hb = d.hotcues[3];
            s.brk = hb; s.ret = d.hotcues[4];
            if (hb !== null && !d.playing) { var p = Math.max(0, hb - 32 * 60 / d.bpm); d.seek(p); d.cuePoint = p; }
          },
          ok: function () { return A.decks[0].playing && A.mixState.chan[0] > 0.85; },
          hl: function () { return [R().decks[0].play.btn, R().chanFaders[0]]; } },
        P.cue2,
        { t: 'Deck 2 listo para entrar entero: fader 2 arriba y su LOW al centro (en el break del deck 1 no hay bombo con el que chocar).',
          ok: function () { var m = A.mixState; return m.chan[1] > 0.85 && m.eq[1].low > 0.4 && !A.decks[1].playing; },
          hl: function () { return [R().chanFaders[1], R().eqKnobs[1].low]; } },
        { t: 'Escucha el deck 1: cuando DESAPAREZCA su bombo (empieza el break, el contador pasa a 1/16), pulsa PLAY del deck 2.',
          ok: function () { return A.decks[1].playing; }, hl: function () { return [R().decks[1].play.btn]; },
          done: function (s) { var d = A.decks[0]; s.entry = offPhrase(d); if (s.brk != null) s.brkIn = (d.position() - s.brk) / (60 / d.bpm); } },
        { t: 'Ahora manda el deck 2. Baja el fader 1 durante el break, antes de que vuelva el bombo del deck 1 (mejor en el 1 de una frase).',
          ok: function () { return A.mixState.chan[0] < 0.08 || !A.decks[0].playing; }, hl: function () { return [R().chanFaders[0]]; },
          done: function (s) { var d = A.decks[0]; s.outOk = s.ret == null || d.position() < s.ret + 0.3; } }
      ] },
    { id: 'blend', title: 'Mezcla larga', desc: 'La transición básica del techno: entras con los graves quitados, subes el fader durante unos compases y cruzas los graves en un 1 de frase.',
      steps: [P.load, P.one, P.out, P.play1, P.prep2low, P.tempo, P.cue2, START2,
        { t: 'Sube el fader del deck 2 poco a poco, en unos 8 compases. Escucha que los bombos vayan juntos (si se separan, corrige con el anillo del jog).',
          ok: function () { return A.mixState.chan[1] > 0.85; }, hl: function () { return [R().chanFaders[1]]; },
          done: function (s) { s.riseBars = (performance.now() - s.t2) / 1000 / (240 / A.decks[0].currentBpm()); } },
        { t: 'En el próximo 1 de frase, cruza los graves: LOW del deck 1 al mínimo y LOW del deck 2 al centro.',
          ok: function () { var e = A.mixState.eq; return e[0].low < 0.12 && e[1].low > 0.4; },
          hl: function () { return [R().eqKnobs[0].low, R().eqKnobs[1].low]; },
          done: function (s) { s.swap = offPhrase(A.decks[0]); } },
        { t: 'Para terminar, baja el fader del deck 1 (o lleva el crossfader al deck 2) hasta que solo suene el deck 2.',
          ok: function () { var m = A.mixState; return m.chan[0] < 0.08 || m.xf > 0.95 || !A.decks[0].playing; },
          hl: function () { return [R().chanFaders[0]]; },
          done: function (s) { s.mixBars = (performance.now() - s.t2) / 1000 / (240 / A.decks[1].currentBpm()); } }
      ] },
    { id: 'swap', title: 'Cruce de graves', desc: 'El tema que entra suena entero salvo el bajo; en el 1 de la siguiente frase cambias los graves de golpe, en un solo pulso.',
      steps: [P.load, P.one, P.out, P.play1, P.prep2low, P.tempo, P.cue2, START2,
        { t: 'Sube del todo el fader del deck 2 (con su LOW abajo los graves no chocan; si oyes un "clic" doble, es que no están bien cuadrados).',
          ok: function () { return A.mixState.chan[1] > 0.85; }, hl: function () { return [R().chanFaders[1]]; } },
        { t: 'Espera al siguiente 1 de frase y cruza los graves de golpe: LOW del deck 1 abajo y LOW del deck 2 al centro, a la vez.',
          ok: function () { var e = A.mixState.eq; return e[0].low < 0.12 && e[1].low > 0.4; },
          hl: function () { return [R().eqKnobs[0].low, R().eqKnobs[1].low]; },
          done: function (s) { s.swap = offPhrase(A.decks[0]); } },
        { t: 'Saca el deck 1: baja su fader en el siguiente compás o frase.',
          ok: function () { var m = A.mixState; return m.chan[0] < 0.08 || m.xf > 0.95 || !A.decks[0].playing; },
          hl: function () { return [R().chanFaders[0]]; },
          done: function (s) { s.mixBars = (performance.now() - s.t2) / 1000 / (240 / A.decks[1].currentBpm()); } }
      ] },
    { id: 'echo', title: 'Salida con eco', desc: 'El deck 1 se va con un eco y el deck 2 entra de golpe en el 1: una transición rápida y con impacto.',
      steps: [P.load, P.one, P.out, P.play1, P.tempo, P.prep2full, P.cue2,
        { t: 'Prepara el eco: en BEAT FX elige ECHO (▼▲), el canal 1 y un tiempo de 1/2 o 1 pulso (◄ ►). Aún sin encenderlo.',
          ok: function () { var f = A.fxState; return f.type === 0 && f.ch === 0 && f.beat >= 2 && f.beat <= 4 && !f.on; },
          hl: function () { return [R().fxUp.btn, R().fxDown.btn, R().fxCh[0], R().fxBeatL.btn, R().fxBeatR.btn]; } },
        { t: 'En el último compás de la frase del deck 1 (16/16), enciende el eco (ON/OFF).',
          ok: function () { return A.fxState.on; }, hl: function () { return [R().fxOn.btn]; },
          done: function (s) { s.echoBar = inPhraseBar(A.decks[0]); } },
        { t: 'En el 1: baja de golpe el fader del deck 1 y pulsa PLAY del deck 2, a la vez.',
          ok: function () { return A.decks[1].playing && A.mixState.chan[0] < 0.1; },
          hl: function () { return [R().chanFaders[0], R().decks[1].play.btn]; },
          done: function (s) { s.entry = s.entry != null ? s.entry : offPhrase(A.decks[0]); s.t2 = s.t2 || performance.now(); } },
        { t: 'Deja que se apague la cola del eco y apágalo (ON/OFF).',
          ok: function () { return !A.fxState.on; }, hl: function () { return [R().fxOn.btn]; } }
      ],
      // en esta lección, el momento de entrada se mide al pulsar PLAY (aunque el fader se baje un instante después)
      watch: function (s) { if (s.entry == null && A.decks[1].playing) { s.entry = offPhrase(A.decks[0]); s.t2 = performance.now(); s.mixing = true; } } }
  ];
  var holes = []; LESSONS.forEach(function (L, i) { if (L === null) holes.push(i); });
  TRANSITIONS.forEach(function (L, k) { L.level = 2; LESSONS[holes[k]] = L; });

  // ---------- progreso (se guarda en el dispositivo) ----------
  function loadProg() { try { return JSON.parse(localStorage.getItem('mesadj.school') || '{}') || {}; } catch (e) { return {}; } }
  function saveProg(id, good, total) {
    var p = loadProg(), old = p[id];
    if (old) old.last = Date.now();
    if (!old || good / Math.max(1, total) >= old.good / Math.max(1, old.total)) p[id] = { good: good, total: total, t: Date.now(), last: Date.now() };
    try { localStorage.setItem('mesadj.school', JSON.stringify(p)); } catch (e) { /* sin almacenamiento */ }
  }

  // ---------- desarrollo de la lección ----------
  function introSeen(id) { try { return !!(JSON.parse(localStorage.getItem('mesadj.intros') || '{}') || {})[id]; } catch (e) { return false; } }
  function markIntro(id) {
    try { var o = JSON.parse(localStorage.getItem('mesadj.intros') || '{}') || {}; o[id] = 1; localStorage.setItem('mesadj.intros', JSON.stringify(o)); } catch (e) { /* nada */ }
  }
  function introSections(L) {
    var box = el('div', '');
    (INTRO[L.id] || [L.desc]).forEach(function (p) { box.appendChild(el('p', 'sum-p', p)); });
    var secs = [section('Antes de empezar', box)], info = INFO[L.id];
    if (info && info.did.length) { var ul = el('ul', 'sum-list'); info.did.forEach(function (d) { ul.appendChild(el('li', '', d)); }); secs.push(section('Lo que vas a practicar', ul)); }
    return secs;
  }

  // Empezar una lección: la mesa se prepara, la primera vez sale la explicación, y los pasos no arrancan
  // hasta que pulsas EMPEZAR (con cuenta atrás 3, 2, 1).
  function start(lesson, forceIntro) {
    if (D.sum) closeSummary();
    if (root.Profe) root.Profe.close();
    if (root.MixGames && root.MixGames.active()) root.MixGames.stop();
    if (cur) stop();
    A.resetTable();
    if (A.setFold) { foldBefore = A.isFolded(); A.setFold(false, true); }   // en la Escuela, la FLX4 completa (con disco)
    cur = { L: lesson, i: 0, s: { drift: [], clash: 0, overlap: 0 }, last: performance.now(), doneT: 0, shown: -1, ready: false };
    D.mgr.hidden = true;
    D.coach.hidden = false;
    // la caja va bajo la pantalla para no tapar las ondas; en la de EQ se necesita el TRIM, que está justo ahí
    var fl = lesson.id !== 'eq';
    D.coach.classList.toggle('float', fl);
    if (fl) {
      var q = document.querySelector('.mixer').getBoundingClientRect();
      D.coach.style.left = q.left + 3 + 'px'; D.coach.style.top = q.top + 3 + 'px'; D.coach.style.width = q.width - 6 + 'px';
    } else { D.coach.style.cssText = ''; if (D.smid) D.smid.classList.add('coaching'); }
    readyScreen();
    if (forceIntro || !introSeen(lesson.id)) {
      markIntro(lesson.id);
      openSummary(lesson.title, null, '', introSections(lesson), [['Empezar', countdown, true], ['Volver', function () { stop(); root.School.open(); }]]);
    }
  }
  function readyScreen() {
    D.cTitle.textContent = 'ESCUELA · ' + cur.L.title;
    D.cText.className = 'coach-text';
    D.cText.textContent = 'La mesa está preparada: pistas paradas y mezclador al centro. Pulsa EMPEZAR cuando estés listo.';
    D.cLive.textContent = '';
    D.cTap.textContent = 'EMPEZAR'; D.cTap.hidden = false;
    highlight([]);
  }
  function countdown() {
    if (!cur || cur.ready || cur.counting) return;
    cur.counting = true;
    D.cTap.hidden = true;
    var n = 3, c = cur;
    D.cText.className = 'coach-text count';
    D.cText.textContent = '3';
    var iv = setInterval(function () {
      if (cur !== c) { clearInterval(iv); return; }
      n--;
      if (n > 0) { D.cText.textContent = String(n); return; }
      clearInterval(iv);
      D.cText.textContent = '¡YA!';
      setTimeout(function () {
        if (cur !== c) return;
        D.cText.className = 'coach-text';
        cur.ready = true; cur.last = performance.now();
        show();
      }, 450);
    }, 700);
  }
  var foldBefore = null;
  function stop() {
    if (cur && cur.L.cleanup) cur.L.cleanup(cur.s);
    if (foldBefore != null && A.setFold) { A.setFold(foldBefore, true); foldBefore = null; }
    cur = null; D.coach.hidden = true; highlight([]);
    if (D.smid) D.smid.classList.remove('coaching');
    D.cText.className = 'coach-text';
    var p = document.querySelector('.dscreen.d1 .dphrase'); if (p) p.style.visibility = '';
  }

  var hlEls = [];
  function highlight(list) {
    hlEls.forEach(function (e) { e.classList.remove('coach-hl'); });
    hlEls = (list || []).filter(Boolean);
    hlEls.forEach(function (e) { e.classList.add('coach-hl'); });
  }

  function show() {
    var st = cur.L.steps[cur.i];
    if (cur.shown !== cur.i) { cur.shown = cur.i; if (st.setup) st.setup(cur.s); }
    D.cTitle.textContent = 'ESCUELA · ' + cur.L.title + ' · paso ' + (cur.i + 1) + '/' + cur.L.steps.length;
    D.cText.textContent = typeof st.t === 'function' ? st.t() : st.t;
    D.cTap.hidden = !st.tap;
    D.cTap.textContent = st.tap || '';
    D.cLive.textContent = '';
    highlight(st.hl ? st.hl(cur.s) : []);
  }

  function advance() {
    var st = cur.L.steps[cur.i];
    if (st.done) st.done(cur.s);
    cur.i++;
    if (cur.i >= cur.L.steps.length) { finish(); return; }
    D.cText.textContent = '✓ ' + D.cText.textContent;
    D.cTap.hidden = true;
    cur.doneT = performance.now() + 600;
    setTimeout(function () { if (cur) show(); }, 600);
  }

  function tick() {
    if (root.MixGames) root.MixGames.tick();
    if (!cur || cur.finished || !cur.ready) return;
    var now = performance.now(), dt = Math.min(0.2, (now - cur.last) / 1000), s = cur.s;
    cur.last = now;
    if (cur.L.watch) cur.L.watch(s);
    // medidas mientras suenan los dos decks
    if (s.mixing && audible(0) && audible(1)) {
      s.overlap += dt;
      var dm = driftMs(); if (dm !== null) s.drift.push(dm);
      var e = A.mixState.eq;
      if (e[0].low > 0.4 && e[1].low > 0.4) s.clash += dt;
    }
    if (now < cur.doneT) return;               // pequeña pausa con el ✓ antes del siguiente paso
    var st = cur.L.steps[cur.i];
    if (st.live) { var lv = st.live(s); if (D.cLive.textContent !== lv) D.cLive.textContent = lv; }
    if (st.ok && st.ok(s)) advance();
  }


  // ---------- explicación antes de cada lección (la primera vez, y luego con el botón ?) ----------
  var INTRO = {
    breakin: ['En el break de un tema el bombo desaparece. Ese hueco es el mejor sitio para meter el tema nuevo: su bombo llena el silencio y no hay dos bombos que cuadrar.',
      'Tienes 16 compases (el break de las pistas de la Escuela) para bajar el tema viejo antes de que vuelva su bombo. Es la primera transición que conviene dominar.'],
    ownprep: ['Con tus temas la app no sabe dónde está el 1 de la frase: lo pones tú. Es lo mismo que harás en rekordbox con cada tema antes de una sesión.',
      'El 1 es el primer bombo de la intro. Si el BPM sale a la mitad o al doble (pasa con tempos rápidos), corrígelo con ½ / ×2. Luego marca con hot cues dónde entrar, el break y la vuelta.'],
    deck: ['Un deck es un reproductor: cada lado de la mesa tiene uno. Con PLAY/PAUSE arrancas y paras la pista.',
      'El botón CUE marca el punto de salida: la pista se queda preparada ahí. Con la pista parada, mantener CUE la hace sonar mientras lo pulsas, para comprobar que el punto es el bueno, y al soltar vuelve a ese punto. Ojo: este es el CUE del DECK; el 🎧 CUE de cada canal, en el mezclador, es otra cosa (auriculares) y lo verás en la lección siguiente.',
      'Los HOT CUES son marcadores de colores en los pads: guardas puntos importantes (el inicio, el break, el drop) y saltas a ellos al instante.'],
    phones: ['Primero, dos botones que se llaman igual y no tienen nada que ver: el CUE del DECK (junto a PLAY) marca el punto donde arranca la pista; el 🎧 CUE del CANAL (en el mezclador, encima de cada fader) manda ese canal a tus auriculares. En esta lección hablamos del segundo.',
      'En una sesión hay dos "lugares" de sonido: la SALA (el master, lo que oye la gente) y tus AURICULARES, donde preparas la siguiente pista sin que nadie la oiga. Eso es preescuchar, y se hace con el botón CUE de cada canal.',
      'La mesa real tiene una salida para los altavoces y otra para los auriculares. La tablet solo tiene una, así que la app lo simula con la SALIDA: en SPLIT una oreja es la preescucha y la otra la sala (puedes invertirlo en el MENÚ); en AURIC. mezclas las dos con el knob MIX.',
      'Ojo: no es "deck 1 a la izquierda y deck 2 a la derecha". Cualquier deck puede sonar en cualquier oreja: depende de si su CUE está encendido (preescucha) y de si su fader está subido (sala).'],
    phrase: ['El techno se construye en bloques que se repiten, y contarlos es la base de mezclar:',
      'PULSO (beat): cada golpe de bombo. COMPÁS: 4 pulsos (se cuenta 1, 2, 3, 4). FRASE: un grupo de compases; en techno suele ser de 8, 16 o 32 según el tema; aquí empezamos contando 16. El "1" de la frase es su primer pulso.',
      'Al empezar una frase suele cambiar algo: entra el bajo, se van los charles, llega el break… Por eso los cambios de una mezcla (entrar, cruzar graves, cortar) suenan naturales en el 1 de una frase y suenan a error a mitad.',
      'El contador naranja de cada deck te ayuda: "F2 · 5/16 · ●●○○ · faltan 12" significa frase 2, compás 5 de 16, segundo pulso del compás, y faltan 12 compases para la siguiente frase. El botón rojo 1 marca dónde empieza la primera frase.'],
    structure: ['Un tema de techno tiene partes, y cada una dura frases enteras: INTRO (casi solo bombo, para mezclar), CUERPO (entra el bajo, todo suena), BREAK (sin bombo: crea tensión), VUELTA o DROP (vuelve todo con fuerza) y OUTRO (otra vez casi solo bombo, para salir).',
      'En la vista general (la onda pequeña de arriba) se ven a simple vista: donde la onda se estrecha está el break, y donde vuelve a ensancharse, la vuelta.',
      'Saber dónde está cada parte te dice cuándo entrar con el tema siguiente (en su intro), cuándo salir (en el outro del que suena) y dónde poner hot cues para saltar.'],
    eq: ['TRIM es el volumen de entrada de cada canal: sirve para que todos los temas suenen igual de fuerte. Se ajusta mirando el vúmetro: verde y naranja bien, rojo es que satura.',
      'La EQ divide el sonido en tres bandas: LOW (graves: bombo y bajo), MID (medios: voces, sintes, palmas) y HI (agudos: charles y platillos). Girar a la izquierda quita esa banda.',
      'El filtro CFX quita sonido de forma más dramática: a la izquierda deja solo lo grave (suena apagado) y a la derecha solo lo agudo (suena fino).'],
    tempo: ['BPM son los pulsos por minuto. Si dos temas van a distinto BPM, sus bombos se separan poco a poco aunque arranquen juntos: suena a "galope" (pa-pam, pa-pam).',
      'El fader de tempo cambia la velocidad del deck (arriba más lento, abajo más rápido). El jog corrige el momento: su anillo exterior empuja (sentido horario) o frena (antihorario) mientras lo giras.',
      'Primero iguala el BPM con el fader; luego, si los bombos no caen juntos, corrígelo con el jog. Sin SYNC: así se entrena el oído.'],
    nudge: ['Aunque dos temas tengan el mismo BPM, nunca son perfectos: se van descuadrando poco a poco y hay que corregirlos durante la mezcla.',
      'Si el deck 2 va por DELANTE (su bombo suena antes), frénalo girando el anillo del jog hacia la izquierda. Si va por DETRÁS, empújalo hacia la derecha. Empujones cortos: si el galope empeora, era hacia el otro lado.',
      'Aquí verás el desfase en milisegundos mientras corriges: por debajo de 12 ms suena como un solo bombo.'],
    entry: ['Es la primera mitad de cualquier transición, todo junto: el deck 2 preparado en su 1 con los graves quitados, el tempo igualado a oído, lanzarlo justo en el 1 de la frase del deck 1 y mantenerlo cuadrado.',
      'Lanzar en el 1: mira el contador del deck 1 y cuenta los últimos compases (13, 14, 15, 16…) para pulsar PLAY justo cuando empieza la frase.'],
    blend: ['La mezcla larga es la transición básica del techno: los dos temas suenan juntos varios compases y el cambio casi no se nota.',
      'Pasos: entras con el tema nuevo con los graves quitados (LOW al mínimo) y el fader abajo; lo subes poco a poco; en el 1 de una frase cruzas los graves (LOW del viejo abajo, LOW del nuevo arriba); y sacas el viejo.',
      'Evita que los dos LOW sigan arriba más de uno o dos compases: dos bombos y dos bajos juntos emborronan la mezcla.'],
    swap: ['Igual que la mezcla larga, pero el cruce de graves se hace de golpe, en un solo movimiento y justo en el 1 de una frase: el bajo del tema nuevo entra con fuerza.',
      'Con dos dedos: uno en el LOW del deck 1 y otro en el del deck 2, y los mueves a la vez.'],
    echo: ['Una transición rápida: el tema que sale se va con un eco y el nuevo entra de golpe en el 1.',
      'El eco se prepara antes (ECHO, canal del que sale, 1/2 o 1 pulso) y se enciende en el último compás de la frase: su cola rellena el hueco mientras cortas el fader y lanzas el otro deck.'],
    loopext: ['Un bucle repite un trozo de la pista. Si el tema que suena se acaba y aún no estás listo, un bucle de 8 pulsos en su outro te da todo el tiempo que necesites.',
      'Lánzalo siempre en el 1 de un compás para que no se note el corte, y suéltalo (OUT) cuando hayas cruzado al tema nuevo.'],
    dropswap: ['Muy de hard techno: en vez de mezclar despacio, el tema nuevo entra directamente en su parte más fuerte (el drop) justo cuando empieza una frase, y el viejo se corta en ese mismo instante.',
      'La clave es prepararlo: el deck 2 parado en su hot cue del drop, con el tempo igualado y el fader ya arriba. Luego, en el 1: fader 1 abajo y PLAY del deck 2, las dos manos a la vez.'],
    filterout: ['En vez de bajar el fader de golpe, sacas el tema viejo cerrando poco a poco su filtro paso-alto (CFX a la derecha): pierde graves y cuerpo hasta quedar solo un susurro agudo.',
      'Hazlo lento, unos 8 compases: así suena a efecto buscado. Al final baja el fader y deja el CFX al centro para la próxima vez.']
  };

  // ---------- qué has practicado y para qué te sirve (se muestra al terminar cada lección) ----------
  var INFO = {
    breakin: { did: ['Esperar el break del tema que suena', 'Lanzar el nuevo justo cuando desaparece el bombo', 'Sacar el viejo antes de que vuelva'],
      why: 'Es la transición más segura en hard techno: no hay bombos que choquen y el cambio suena natural. En la FLX4 es igual: hot cue en el break, PLAY en el 1 y fuera el fader.' },
    ownprep: { did: ['Comprobar y corregir el BPM', 'Marcar el 1 en el primer bombo', 'Revisar la rejilla', 'Hot cues de intro, break y vuelta'],
      why: 'Una pista bien preparada es media mezcla: SYNC, el contador de frases y los hot cues dependen de que el BPM y el 1 estén bien. rekordbox guarda esto mismo con cada tema.' },
    deck: { did: ['Arrancar y parar con PLAY', 'Fijar un punto CUE con la pista parada', 'Preescuchar manteniendo CUE', 'Guardar un hot cue y saltar a él sonando'],
      why: 'Es lo que harás antes de cada mezcla: dejar la siguiente pista parada en el punto exacto (el 1 de su frase) para lanzarla a tiempo. Los hot cues te llevan al instante al drop o al break. En la FLX4 están en los mismos botones y pads (modo HOT CUE), y rekordbox los guarda con cada pista.' },
    phrase: { did: ['Seguir el contador de frases (16 compases de 4 pulsos)', 'Anticipar el 1 de cada frase', 'Encontrarlo solo de oído, sin mirar'],
      why: 'Las transiciones suenan bien cuando empiezan y acaban en el 1 de una frase: ahí es donde la música cambia (entra el bajo, llega el break…). En una sesión no siempre mirarás la pantalla, así que contar de oído es la base de todo lo demás.' },
    phones: { did: ['Distinguir la sala (master) de la preescucha', 'Usar el CUE de cada canal', 'Usar la SALIDA en SPLIT y en AURIC. con el MIX'],
      why: 'Sin preescucha no puedes preparar la siguiente pista sin que la oiga la gente. En la FLX4 conectarás tus Sony M4 a su salida de auriculares y usarás los mismos botones CUE y los knobs MIX y LEVEL; aquí la SALIDA simula esa segunda salida.' },
    structure: { did: ['Reconocer las partes de un tema en la vista general', 'Encontrar el inicio del break y la vuelta', 'Marcarlos con hot cues'],
      why: 'Preparar un set es justo esto: escuchar tus temas, marcar con hot cues la intro, el break y el drop, y saber dónde entrar y salir. rekordbox guarda esos hot cues y la FLX4 los dispara con los pads.' },
    dropswap: { did: ['Dejar el tema nuevo preparado en su drop', 'Cortar uno y lanzar el otro a la vez, en el 1'],
      why: 'Es una de las transiciones con más impacto en hard techno: la energía no baja nunca. Funciona si el tempo está igualado y lo haces exactamente en el 1 de la frase.' },
    eq: { did: ['Ajustar la ganancia con TRIM mirando el vúmetro', 'Quitar y devolver graves y agudos con la EQ', 'Abrir y cerrar el filtro CFX hacia los dos lados'],
      why: 'Igualar el volumen con TRIM evita saltos al cambiar de tema y que la mesa sature. La EQ, sobre todo LOW, es tu herramienta principal en techno: dos bajos a la vez emborronan la mezcla. El filtro sirve para entrar o sacar un tema con más gracia. En la FLX4 están en el mismo sitio de cada canal.' },
    tempo: { did: ['Preescuchar el deck 2 por los auriculares', 'Igualar el BPM con el fader de tempo, sin SYNC', 'Cuadrar los bombos con el anillo del jog'],
      why: 'Es la habilidad que distingue a quien mezcla de verdad. La FLX4 tiene SYNC, pero si la rejilla de una pista falla, o pinchas en otra mesa, cuadrar a oído te salva la mezcla. Recuerda: el fader de tempo corrige la velocidad; el jog, el momento.' },
    nudge: { did: ['Reconocer el descuadre ("galope")', 'Saber si el deck va delante (frenar) o detrás (empujar)', 'Corregir con empujones cortos y ajustar el tempo'],
      why: 'Aunque iguales el BPM, dos pistas se acaban separando un poco. Corregirlo con el jog sin que se note es lo que harás todo el rato durante una mezcla larga.' },
    entry: { did: ['Preparar el deck 2 en su 1 con los graves quitados', 'Igualar el tempo a oído', 'Lanzarlo en el 1 de la frase', 'Mantenerlo cuadrado 8 compases'],
      why: 'Es exactamente el arranque de cada transición en una sesión real. Si esto te sale solo, todas las transiciones del nivel 3 se vuelven fáciles.' },
    blend: { did: ['Entrar con los graves quitados', 'Subir el fader poco a poco', 'Cruzar los graves en el 1 de una frase', 'Sacar el tema que se va'],
      why: 'La transición más usada en techno: dos temas sonando juntos varios compases sin que se note el cambio. Con la FLX4 harás los mismos movimientos: LOW, fader de canal y el contador de frases en la pantalla de rekordbox.' },
    swap: { did: ['Entrar con todo menos el bajo', 'Cambiar los graves de golpe en el 1', 'Sacar el tema viejo a tiempo'],
      why: 'Un cruce de graves de golpe en el 1 da impacto: el bajo nuevo llega justo cuando la frase cambia. Es rápido y muy de hard techno, ideal cuando los temas tienen mucha energía.' },
    echo: { did: ['Preparar el eco a 1/2 o 1 pulso en el canal que sale', 'Encenderlo en el último compás', 'Cortar el tema y lanzar el nuevo en el 1'],
      why: 'Una salida rápida para cambiar de energía o de estilo, o cuando dos temas no casan bien juntos. En la FLX4 el Beat FX funciona igual: elige ECHO, el canal y el tiempo, y ON/OFF.' },
    loopext: { did: ['Hacer un bucle de 8 pulsos en el 1 de un compás', 'Mezclar mientras el bucle suena', 'Soltar el bucle al terminar'],
      why: 'Cuando el tema se acaba y aún no tienes lista la siguiente (o quieres más tiempo para mezclar), un bucle te lo da sin que se note. Lánzalo siempre en el 1 de un compás.' },
    filterout: { did: ['Entrar y cruzar los graves en el 1', 'Cerrar poco a poco el filtro paso-alto del tema que sale', 'Bajar su fader y dejar el filtro al centro'],
      why: 'Un barrido lento de filtro saca un tema de forma suave y musical, y crea tensión. Es el knob CFX (FILTER) de cada canal de la FLX4.' }
  };

  // ---------- resumen al terminar (lecciones y juegos de mezcla) ----------
  function buildSummary() {
    var o = D.sum = el('div', 'summary'); o.hidden = true;
    var c = D.sumCard = o.appendChild(el('div', 'sum-card'));
    D.sumTitle = c.appendChild(el('h2', ''));
    D.sumStars = c.appendChild(el('div', 'sum-stars'));
    D.sumRank = c.appendChild(el('div', 'sum-rank'));
    D.sumBody = c.appendChild(el('div', 'sum-body'));
    D.sumBtns = c.appendChild(el('div', 'sum-btns'));
    document.body.appendChild(o);
  }
  function section(title, node) { var s = el('div', 'sum-sec'); s.appendChild(el('h4', '', title)); s.appendChild(node); return s; }
  function openSummary(title, starsN, rankLine, sections, buttons) {
    D.sumTitle.textContent = title;
    D.sumStars.textContent = '';
    if (starsN != null) for (var i = 0; i < 3; i++) {
      var st = D.sumStars.appendChild(el('span', i < starsN ? 'on' : '', '★'));
      st.style.animationDelay = (0.25 + i * 0.25) + 's';
    }
    D.sumStars.hidden = starsN == null;
    D.sumRank.textContent = rankLine || ''; D.sumRank.hidden = !rankLine;
    D.sumBody.textContent = '';
    sections.forEach(function (s) { D.sumBody.appendChild(s); });
    D.sumBtns.textContent = '';
    buttons.forEach(function (b) {
      var x = D.sumBtns.appendChild(el('button', 'lm-btn' + (b[2] ? ' acc' : ''), b[0]));
      x.addEventListener('click', function () { closeSummary(); b[1](); });
    });
    D.sum.hidden = false;
    D.sum.classList.remove('show'); void D.sum.offsetWidth; D.sum.classList.add('show');   // animación de entrada
    D.sumBody.scrollTop = 0;
  }
  function closeSummary() { D.sum.classList.remove('show'); D.sum.hidden = true; }

  function rankOf(tot) { var r = RANKS[0]; RANKS.forEach(function (x) { if (tot >= x[0]) r = x; }); return r; }
  function totalStars(prog) { var t = 0; LESSONS.forEach(function (L) { t += stars(prog[L.id]); }); return t; }

  function lessonSummary(L, rows, before, after, totBefore, totAfter) {
    var info = INFO[L.id] || { did: [], why: '' }, secs = [];
    var did = el('ul', 'sum-list');
    info.did.forEach(function (d) { did.appendChild(el('li', '', d)); });
    secs.push(section('Lo que has practicado', did));
    var res = el('div', 'sum-res');
    rows.forEach(function (r) {
      var line = res.appendChild(el('div', 'sc-res ' + (r[0] ? 'good' : 'bad')));
      line.appendChild(el('span', 'sc-mark', r[0] ? '✓' : '✗'));
      line.appendChild(el('span', 'sc-lab', r[1]));
      line.appendChild(el('span', 'sc-val', r[2]));
      if (!r[0] && r[3]) line.appendChild(el('small', '', (r[4] ? 'Objetivo: ' + r[4] + '. ' : '') + r[3]));
    });
    secs.push(section('Tu resultado', res));
    if (info.why) secs.push(section('Para qué te sirve', el('p', '', info.why)));
    var gained = totAfter - totBefore, rb = rankOf(totBefore), ra = rankOf(totAfter);
    var rankLine = (gained > 0 ? '+' + gained + ' ★ · ' : '') + 'Rango: ' + (ra !== rb ? rb[1] + ' → ' + ra[1] + ' ¡subes!' : ra[1]) + ' · ' + totAfter + '/' + LESSONS.length * 3 + ' ★';
    var idx = LESSONS.indexOf(L), next = LESSONS[idx + 1], btns = [];
    // cómo se ganan las estrellas y qué falta para la siguiente
    var sc = rows.filter(function (r) { return !r[5]; }), bad = rows.filter(function (r) { return !r[0]; }), howTo = el('div', 'sum-how');
    howTo.appendChild(el('p', '', '★★★ = todas las medidas en verde · ★★ = al menos el 60 % · ★ = completada (o con pasos saltados). Se guarda tu mejor resultado.'));
    if (bad.length) {
      var need = Math.max(0, Math.ceil(sc.length * 0.6) - (sc.length - sc.filter(function (r) { return !r[0]; }).length));
      howTo.appendChild(el('p', 'sum-need', after < 2 && need > 0 ? 'Para ★★ te falta poner en verde ' + need + ' más; para ★★★, todo:' : 'Para ★★★ te falta poner en verde:'));
      var ul = howTo.appendChild(el('ul', 'sum-list'));
      bad.forEach(function (r) { ul.appendChild(el('li', '', r[1] + (r[4] ? ': objetivo ' + r[4] : '') + ' (tú: ' + r[2] + ')')); });
    } else howTo.appendChild(el('p', 'sum-need good', '¡Todo en verde! Tienes las 3 estrellas.'));
    secs.splice(2, 0, section('Estrellas', howTo));
    btns.push(['Repetir', function () { start(L); }]);
    if (next) btns.push(['Siguiente: ' + next.title, function () { start(next); }]);
    btns.push(['Mi camino', function () { A.pauseAll(); root.School.open(); }, true]);
    btns.push(['Seguir tocando', function () { }]);
    openSummary('¡' + L.title + ' completada!', after, rankLine, secs, btns);
  }

  function finish() {
    var s = cur.s, L = cur.L, rows = [];
    function r(okv, label, val, tip, goal, info) { rows.push([okv, label, val, tip, goal || '', !!info]); }
    function beatsTxt(x) { var a = Math.abs(x); return a < 0.25 ? 'en el 1' : a.toFixed(1) + ' pulsos ' + (x < 0 ? 'antes' : 'tarde'); }
    if (s.taps && s.taps.length) s.taps.forEach(function (t, k) {
      r(Math.abs(t) <= 0.5, 'Frase ' + (k + 1) + (k === s.taps.length - 1 && k === 2 ? ' (sin contador)' : ''), beatsTxt(t),
        'Cuenta 1-2-3-4 en cada compás y fíjate en los cambios: casi siempre algo entra o sale en el 1.', 'a menos de ½ pulso del 1');
    });
    if (s.usedSync !== undefined || L.id === 'tempo' || L.id === 'entry') r(!s.usedSync, 'Sin SYNC', s.usedSync ? 'usaste SYNC' : 'a oído', 'Aquí se trata de entrenar el oído: hazlo con el fader de tempo y el jog.', 'sin pulsar SYNC');
    if (s.fixSec != null) r(s.fixSec < 20, 'Cuadrar con el jog', s.fixSec.toFixed(0) + ' s', 'Empujones cortos: si el desfase crece, empujaste hacia el lado contrario.', 'menos de 20 s');
    if (s.fix && s.fix.length) r(Math.max.apply(null, s.fix) < 15, 'Correcciones', s.fix.map(function (x) { return Math.max(0, x).toFixed(0) + ' s'; }).join(' · '), 'Escucha el "galope": cuanto más rápido es, más separados están.', 'cada corrección en menos de 15 s');
    if (s.entry != null) r(Math.abs(s.entry) <= 0.5, 'Entrada en el 1 de la frase', beatsTxt(s.entry), 'Cuenta los 4 últimos compases del contador (13, 14, 15, 16) y suelta en el 1. Anticípate un pelín: el dedo tarda.', 'a menos de ½ pulso del 1');
    if (s.drift.length) {
      var avg = s.drift.reduce(function (a, b) { return a + b; }, 0) / s.drift.length, mx = Math.max.apply(null, s.drift);
      r(avg < 15, 'Cuadre de bombos', 'media ' + avg.toFixed(0) + ' ms · máx ' + mx.toFixed(0) + ' ms',
        'Si suena a "galope", los bombos se separan: SYNC, o corrige empujando o frenando con el anillo del jog.', 'media por debajo de 15 ms');
    }
    if (s.mixing && L.id !== 'echo' && L.id !== 'dropswap') r(s.clash < 1, 'Dos graves a la vez', s.clash.toFixed(1) + ' s', 'Con los dos LOW arriba los bajos chocan y emborronan: cruza en un solo movimiento.', 'menos de 1 s');
    if (s.swap != null) r(Math.abs(s.swap) <= (L.id === 'swap' ? 1 : 2), 'Cruce de graves en el 1', beatsTxt(s.swap), 'El cambio suena natural justo al empezar una frase.', L.id === 'swap' ? 'a menos de 1 pulso del 1' : 'a menos de 2 pulsos del 1');
    if (s.riseBars != null) r(s.riseBars >= 4, 'Subida del fader', s.riseBars.toFixed(1) + ' compases', 'En una mezcla larga sube despacio: 4–16 compases.', '4 compases o más');
    if (s.echoBar != null) r(s.echoBar === 15, 'Eco en el último compás', 'compás ' + (s.echoBar + 1) + '/16', 'Enciéndelo en el compás 16 para que la cola llene el hueco hasta el 1.', 'en el compás 16 de 16');
    if (s.e1 != null) r(Math.abs(s.e1) <= 2, 'Inicio del break (hot cue 4)', Math.abs(s.e1) < 0.5 ? 'clavado' : Math.abs(s.e1).toFixed(1) + ' pulsos ' + (s.e1 < 0 ? 'antes' : 'después'), 'El break empieza justo en el 1 donde desaparece el bombo; en la onda, donde se estrecha.', 'a menos de 2 pulsos');
    if (s.e2 != null) r(Math.abs(s.e2) <= 2, 'Vuelta del bombo (hot cue 5)', Math.abs(s.e2) < 0.5 ? 'clavado' : Math.abs(s.e2).toFixed(1) + ' pulsos ' + (s.e2 < 0 ? 'antes' : 'después'), 'La vuelta es el 1 donde reaparece el bombo; antes suele haber un redoble que sube.', 'a menos de 2 pulsos');
    if (s.cut != null) r(Math.abs(s.cut) <= 1, 'Corte del deck 1 en el 1', beatsTxt(s.cut), 'Baja el fader justo cuando pulsas PLAY: las dos manos a la vez, en el 1.', 'a menos de 1 pulso del 1');
    if (s.loopBar != null) r(Math.min(s.loopBar, 4 - s.loopBar) < 0.25, 'Bucle en el 1 del compás', Math.min(s.loopBar, 4 - s.loopBar) < 0.25 ? 'sí' : 'desplazado ' + s.loopBar.toFixed(1) + ' pulsos', 'Lanza el bucle en el primer pulso del compás para que no se note el corte.', 'en el 1 del compás');
    if (s.sweepBars != null) r(s.sweepBars >= 4, 'Barrido del filtro', s.sweepBars.toFixed(1) + ' compases', 'Un barrido lento (8 compases o más) suena intencionado; rápido parece un error.', '4 compases o más');
    if (s.trimSec != null) r(s.trimSec < 15, 'TRIM bien puesto', s.trimSec.toFixed(0) + ' s', 'Mira el vúmetro mientras giras: los golpes en naranja, nunca en rojo.', 'en menos de 15 s');
    if (s.brkIn != null) r(Math.abs(s.brkIn) <= 1, 'Entrada al empezar el break', beatsTxt(s.brkIn), 'Lanza el deck 2 justo cuando desaparece el bombo del deck 1 (contador en 1/16).', 'a menos de 1 pulso');
    if (s.outOk != null) r(s.outOk, 'Deck 1 fuera antes de que vuelva su bombo', s.outOk ? 'sí' : 'no: volvió su bombo', 'Baja el fader 1 durante el break: cuando vuelva su bombo ya no debe sonar.', 'antes de la vuelta');
    if (s.mixBars != null) r(true, 'Duración de la mezcla', s.mixBars.toFixed(1) + ' compases', '', '', true);   // solo informativa
    // Las estrellas salen de las medidas reales. Sin medidas, o si saltaste pasos, la lección cuenta como ★ (completada).
    var scored = rows.filter(function (x) { return !x[5]; }), skipped = s.skipped || 0;
    var good = scored.filter(function (x) { return x[0]; }).length, total = scored.length;
    if (!total) r(true, 'Lección completada', 'todos los pasos', '', '', true);
    if (skipped) r(false, 'Pasos saltados', String(skipped), 'Si saltas pasos, esta vez cuenta como ★. Repite sin saltar para optar a más.', 'ninguno', true);
    if (!total || skipped) { good = 0; total = Math.max(1, total); }
    var progB = loadProg(), starsB = stars(progB[L.id]), totB = totalStars(progB);
    saveProg(L.id, good, total);
    var progA = loadProg(), starsA = stars({ good: good, total: total }), totA = totalStars(progA);
    if (root.Games) {
      if (s.drift.length > 20) root.Games.log('drift', s.drift.reduce(function (a, b) { return a + b; }, 0) / s.drift.length, true);
      if (s.entry != null) root.Games.log('entry', Math.abs(s.entry), true);
    }
    // cierre suave: la caja de la lección celebra un momento y luego se abre el resumen
    highlight([]);
    D.cTitle.textContent = 'ESCUELA · ' + L.title;
    D.cText.textContent = '¡Lección completada! ' + '★★★'.slice(0, starsA) + '☆☆☆'.slice(0, 3 - starsA);
    D.cLive.textContent = ''; D.cTap.hidden = true;
    D.coach.classList.add('done');
    cur.finished = true;
    renderLessons();
    setTimeout(function () {
      stop();
      D.coach.classList.remove('done');
      lessonSummary(L, rows, starsB, starsA, totB, totA);
    }, 1600);
  }

  // ---------- ventana de la Escuela ----------
  function build(screenRoot, smid) {
    D.smid = smid;
    var m = D.mgr = el('div', 'libmgr school');
    m.hidden = true;
    var head = el('div', 'lm-head');
    head.appendChild(el('b', '', 'Escuela'));
    var tabs = head.appendChild(el('div', 'pf-tabs')), tHoy = tabs.appendChild(el('button', 'pf-tab', 'Mi camino')), tAll = tabs.appendChild(el('button', 'pf-tab', 'Todo'));
    D.view = function (all) {
      D.home.hidden = !!all; D.all.hidden = !all; tHoy.classList.toggle('on', !all); tAll.classList.toggle('on', !!all);
      if (!all && root.Profe) root.Profe.render(D.home);
    };
    tHoy.addEventListener('click', function () { D.view(false); }); tAll.addEventListener('click', function () { D.view(true); });
    D.gprog = head.appendChild(el('span', 'lm-prog'));
    var close = head.appendChild(el('button', 'lm-btn', 'Cerrar'));
    close.addEventListener('click', function () { m.hidden = true; });
    m.appendChild(head);
    D.home = m.appendChild(el('div', 'pf-home'));
    var body = D.all = el('div', 'sc-body');

    var gen = el('div', 'sc-card');
    gen.appendChild(el('h3', '', 'Pistas de práctica (hard techno)'));
    gen.appendChild(el('p', '', 'La app genera dos pistas nuevas de 128 compases, en frases de 16: intro con bombo, entra el rumble, cuerpo, break sin bombo con subida, vuelta y outro con bombo para mezclar. Se guardan en la biblioteca con el BPM, el "1" y hot cues ya puestos (1 intro · 2 rumble · 3 cuerpo · 4 break · 5 vuelta · 6 outro). Cada vez salen distintas.'));
    var row = el('div', 'lm-line');
    row.appendChild(el('span', '', 'BPM del deck 1:'));
    D.bpmSel = row.appendChild(el('select', 'lm-in'));
    [150, 151, 152, 153, 154, 155].forEach(function (b) { var o = el('option', '', String(b)); o.value = b; D.bpmSel.appendChild(o); });
    D.bpmSel.value = '152';
    row.appendChild(el('small', '', 'el deck 2 sale 1–3 BPM distinto, para practicar el cuadre'));
    gen.appendChild(row);
    var row2 = el('div', 'lm-line');
    var gbtn = row2.appendChild(el('button', 'lm-btn acc', 'Generar 2 pistas'));
    D.loadBoth = row2.appendChild(el('button', 'lm-btn', 'Cargarlas en los decks'));
    D.loadBoth.disabled = true;
    gen.appendChild(row2);
    var leftCol = body.appendChild(el('div', 'sc-col'));
    leftCol.appendChild(gen);
    gbtn.addEventListener('click', function () { generatePair(gbtn); });
    D.loadBoth.addEventListener('click', function () {
      if (!D.lastIds) return;
      A.loadFromLibrary(0, D.lastIds[0]); A.loadFromLibrary(1, D.lastIds[1]);
      m.hidden = true;
    });

    var les = el('div', 'sc-card');
    les.appendChild(el('h3', '', 'Lecciones'));
    D.rank = les.appendChild(el('div', 'sc-rank'));
    les.appendChild(el('p', 'sc-starrule', '★★★ todas las medidas en verde · ★★ al menos el 60 % · ★ completada (saltar pasos cuenta como ★). Al terminar verás qué te falta.'));
    les.appendChild(el('p', '', 'Por niveles, de lo básico a lo creativo. Cada lección te guía paso a paso: el control que toca parpadea en naranja y el paso avanza solo cuando lo has hecho. Funcionan con tus pistas o con las generadas. Tu mejor resultado se guarda.'));
    D.lessonList = les.appendChild(el('div', 'sc-list'));
    renderLessons();
    D.results = el('div', 'sc-results'); D.results.hidden = true;
    les.appendChild(D.results);
    body.appendChild(les);
    m.appendChild(body);
    document.body.appendChild(m);
    if (root.Games) root.Games.init(A, leftCol);
    if (root.MixGames) root.MixGames.init(A, leftCol, smid);
    buildSummary();

    // caja del entrenador, sobre la pantalla central
    var c = D.coach = el('div', 'coach'); c.hidden = true;
    var ch = el('div', 'coach-head');
    D.cTitle = ch.appendChild(el('span', ''));
    var why = ch.appendChild(el('button', '', '?'));
    why.title = 'Ver la explicación';
    why.addEventListener('click', function () { if (cur) openSummary(cur.L.title, null, '', introSections(cur.L), [['Seguir con la lección', function () { }, true]]); });
    var skip = ch.appendChild(el('button', '', 'Saltar paso'));
    var quit = ch.appendChild(el('button', '', 'Salir'));
    c.appendChild(ch);
    D.cText = c.appendChild(el('div', 'coach-text'));
    var cr = c.appendChild(el('div', 'coach-row'));
    D.cLive = cr.appendChild(el('span', 'coach-live'));
    D.cTap = cr.appendChild(el('button', 'coach-tap'));
    D.cTap.hidden = true;
    D.cTap.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (!cur) return;
      if (!cur.ready) { countdown(); return; }
      if (performance.now() < cur.doneT) return;
      var st = cur.L.steps[cur.i];
      if (st.onTap && st.onTap(cur.s)) advance();
    });
    smid.appendChild(c);
    skip.addEventListener('click', function () {
      if (!cur || !cur.ready) return;
      cur.s.skipped = (cur.s.skipped || 0) + 1;
      cur.i++;
      if (cur.i >= cur.L.steps.length) finish(); else show();
      if (cur) cur.doneT = 0;
    });
    quit.addEventListener('click', stop);
  }

  function stars(p) { return !p ? 0 : p.good === p.total ? 3 : p.good / Math.max(1, p.total) >= 0.6 ? 2 : 1; }
  var RANKS = [[0, 'Aprendiz'], [6, 'Warm-up'], [14, 'Residente'], [22, 'Peak time'], [30, 'Headliner']];
  function renderLessons() {
    var box = D.lessonList, prog = loadProg();
    box.textContent = '';
    var tot = 0, max = LESSONS.length * 3;
    LESSONS.forEach(function (L) { tot += stars(prog[L.id]); });
    var ri = 0;
    for (var q = 0; q < RANKS.length; q++) if (tot >= RANKS[q][0]) ri = q;
    var next = RANKS[ri + 1];
    D.rank.textContent = '';
    D.rank.appendChild(el('b', '', 'Rango: ' + RANKS[ri][1]));
    D.rank.appendChild(el('span', '', ' · ' + tot + '/' + max + ' ★' + (next ? ' · faltan ' + (next[0] - tot) + ' ★ para ' + next[1] : ' · ¡rango máximo!')));
    var bar = D.rank.appendChild(el('div', 'sc-bar')), fill = bar.appendChild(el('i', ''));
    fill.style.width = (next ? (tot - RANKS[ri][0]) / (next[0] - RANKS[ri][0]) * 100 : 100) + '%';
    LEVELS.forEach(function (name, lv) {
      var ls = LESSONS.filter(function (L) { return L.level === lv; });
      var doneN = ls.reduce(function (n, L) { return n + stars(prog[L.id]); }, 0);
      var h = box.appendChild(el('div', 'sc-level'));
      h.appendChild(el('b', '', name));
      h.appendChild(el('span', '', doneN + '/' + ls.length * 3 + ' ★'));
      ls.forEach(function (L) {
        var it = el('div', 'sc-lesson'), p = prog[L.id];
        var tx = el('div', '');
        var tl = tx.appendChild(el('b', '', L.title));
        if (p) tl.appendChild(el('span', 'sc-score ' + (p.good === p.total ? 'good' : 'mid'), ' ' + '★★★'.slice(0, stars(p)) + '☆☆☆'.slice(0, 3 - stars(p))));
        tx.appendChild(el('p', '', L.desc));
        it.appendChild(tx);
        var ex = it.appendChild(el('button', 'lm-btn sm', '?'));
        ex.title = 'Explicación';
        ex.addEventListener('click', function () {
          openSummary(L.title, null, '', introSections(L), [['Empezar', function () { markIntro(L.id); start(L); countdown(); }, true], ['Cerrar', function () { root.School.open(); }]]);
        });
        var go = it.appendChild(el('button', 'lm-btn acc', p ? 'Repetir' : 'Empezar'));
        go.addEventListener('click', function () { start(L); });
        box.appendChild(it);
      });
    });
  }

  function showResults(L, rows) {
    var b = D.results;
    b.textContent = '';
    b.hidden = false;
    b.appendChild(el('h3', '', 'Resultado · ' + L.title));
    rows.forEach(function (r) {
      var line = el('div', 'sc-res ' + (r[0] ? 'good' : 'bad'));
      line.appendChild(el('span', 'sc-mark', r[0] ? '✓' : '✗'));
      line.appendChild(el('span', 'sc-lab', r[1]));
      line.appendChild(el('span', 'sc-val', r[2]));
      if (!r[0] && r[3]) line.appendChild(el('small', '', r[3]));
      b.appendChild(line);
    });
    if (!rows.length) b.appendChild(el('p', '', 'Saltaste los pasos medidos: no hay datos que puntuar.'));
    D.mgr.hidden = false;
    b.scrollIntoView({ block: 'nearest' });
  }

  // ---------- generar pistas ----------
  function pick(arr, n) { return arr[Math.floor(Math.random() * n) % arr.length]; }
  function generatePair(btn) {
    btn.disabled = true; D.loadBoth.disabled = true;
    makePair(parseInt(D.bpmSel.value, 10), function (t) { D.gprog.textContent = t; }, function (ids) {
      btn.disabled = false; D.gprog.textContent = '';
      D.lastIds = ids; D.loadBoth.disabled = false;
      A.flash('Escuela: 2 pistas nuevas en la biblioteca');
    }, function () { btn.disabled = false; D.gprog.textContent = 'No se pudo guardar en la biblioteca'; });
  }
  // Genera dos pistas y las guarda en la biblioteca: onDone([id1, id2])
  function makePair(bpm1, onProg, onDone, onFail) {
    var bpm2 = bpm1 + (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 3));
    bpm2 = Math.max(148, Math.min(157, bpm2));
    var specs = [bpm1, bpm2], ids = [], k = 0;
    function one() {
      if (k >= 2) {
        if (root.LibUI) root.LibUI.refresh();
        onDone(ids);
        return;
      }
      var bpm = specs[k], seed = Math.floor(Math.random() * 1e9) + 1;
      var name = pick(root.Gen.NAMES, Math.floor(Math.random() * 1000)) + ' ' + bpm;
      onProg('Generando ' + (k + 1) + '/2: ' + name + '…');
      setTimeout(function () {               // deja que la pantalla se actualice antes del cálculo
        var g = root.Gen.generate({ bpm: bpm, seed: seed, sr: 44100 });
        var fake = { sampleRate: g.sampleRate, length: g.data.length, numberOfChannels: 1, getChannelData: function () { return g.data; } };
        var wf = root.Waveform.computePeaks(fake);
        var blob = new Blob([root.Gen.toWav(g.data, g.sampleRate)], { type: 'audio/wav' });
        var hc = g.cues.concat([null, null]);
        var meta = {
          title: name, artist: 'Escuela', genre: 'Hard techno', tags: ['escuela'], rating: 0,
          bpm: g.bpm, firstBeat: 0, downbeat: 0, hotcues: hc, duration: g.data.length / g.sampleRate, av: 'gen',   // rejilla exacta: no se recalcula
          added: Date.now() + k, fileName: 'escuela-' + seed + '.wav', size: blob.size, hasAudio: true
        };
        root.Library.add(meta, blob, { peaks: wf.peaks, perSec: wf.perSec, bands: wf.bands }).then(function (id) {
          ids.push(id); k++; one();
        }).catch(onFail);
      }, 30);
    }
    root.Library.persist();
    one();
  }

  root.School = {
    init: function (api, screenRoot, smid) { A = api; build(screenRoot, smid); },
    open: function (all) { D.mgr.hidden = false; D.view(all === true); if (root.Games) root.Games.refresh(); },
    hide: function () { D.mgr.hidden = true; },
    makePair: makePair, starsOf: stars,
    needsTracks: function (id) { return id !== 'ownprep'; },
    tick: tick,
    active: function () { return !!cur; },
    stopLesson: function () { stop(); },
    // muestra un resultado de texto (lo usan los juegos de mezcla) en la zona de resultados
    showText: function (title, lines, o) {
      o = o || {};
      var res = el('div', 'sum-res');
      lines.forEach(function (l) { res.appendChild(el('div', /récord/.test(l) ? 'sc-res good' : 'sc-res', l)); });
      var secs = [section(o.resTitle || 'Resultado', res)];
      if (o.did) { var ul = el('ul', 'sum-list'); o.did.forEach(function (d) { ul.appendChild(el('li', '', d)); }); secs.unshift(section('Lo que has practicado', ul)); }
      if (o.why) secs.push(section('Para qué te sirve', el('p', '', o.why)));
      var btns = [];
      if (o.again) btns.push(['Otra vez', o.again, true]);
      btns.push(['Escuela', function () { root.School.open(); }, !o.again]);
      btns.push(['Seguir tocando', function () { }]);
      openSummary(title, null, '', secs, btns);
      if (root.Games) root.Games.refresh();
    },
    _lessons: LESSONS, _levels: LEVELS,
    _start: function (id) { LESSONS.forEach(function (L) { if (L.id === id) start(L); }); },
    // para las pruebas automáticas: empieza sin explicación ni cuenta atrás
    _startNow: function (id) { LESSONS.forEach(function (L) { if (L.id === id) { markIntro(id); start(L); cur.ready = true; cur.last = performance.now(); show(); } }); },
    _state: function () { return cur; }
  };
})(window);
