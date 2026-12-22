/* Construye la pantalla (formas de onda) y el panel con la distribución del Pioneer DDJ-FLX4.
 * Los controles con { pending: true } están dibujados pero se activan en etapas posteriores. */
(function (root) {
  'use strict';
  var UI = root.UI, el = UI.el;
  // Textos de los valores que aparecen al mover knobs y faders
  function dbTxt(db) { return (db > 0.05 ? '+' : db < -0.05 ? '−' : '') + Math.abs(db).toFixed(1) + ' dB'; }
  function pct(v) { return Math.round(v * 100) + ' %'; }
  var C = root.Mixer.curves, F = {
    trim: function (v) { var g = C.trimGain(v); return 'TRIM ' + (g === 0 ? '−∞' : dbTxt(20 * Math.log(g) / Math.LN10)); },
    eq: function (b) { return function (v) { return b + ' ' + dbTxt(C.eqDb(v)); }; },
    cfx: function (x) { return Math.abs(x) < 0.005 ? 'CFX centro' : 'CFX ' + (x < 0 ? 'paso-bajo ' : 'paso-alto ') + pct(Math.abs(x)); },
    chan: function (n) { return function (v) { return 'Canal ' + n + ' · ' + pct(v); }; },
    xf: function (x) { return Math.abs(x) < 0.005 ? 'Crossfader al centro' : (x < 0 ? '◄ hacia el deck 1 · ' : '► hacia el deck 2 · ') + pct(Math.abs(x)); },
    tempo: function (v) { return 'Tempo ' + (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(2) + ' %'; },
    hpmix: function (v) { var m = C.hpMix(v); return 'CUE ' + pct(m.cue) + ' · MST ' + pct(m.mst); },
    pctOf: function (label) { return function (v) { return label + ' ' + pct(v); }; }
  };

  function screenDeck(n) {
    var s = el('section', 'dscreen d' + n);
    s.innerHTML =
      '<div class="dhead">' +
        '<span class="dnum">' + n + '</span>' +
        '<span class="dtitle">Sin pista · pulsa LOAD</span>' +
        '<span class="dbpm" data-help="screen"><b class="bpmv">--.-</b><small>BPM</small></span>' +
        '<span class="dtempo">+0.0%</span>' +
        '<span class="dtime">0:00.0</span>' +
        '<span class="dremain">-0:00</span>' +
        '<span class="dphrase"></span>' +
        '<button type="button" class="one" title="Marcar aquí el 1 de la frase">1</button>' +
        '<button type="button" class="half" title="Dividir BPM entre 2">½</button>' +
        '<button type="button" class="dbl" title="Multiplicar BPM por 2">×2</button>' +
      '</div>' +
      '<canvas class="ov"></canvas>' +
      '<canvas class="wf" hidden></canvas>';
    return s;
  }

  function buildDeck(n, refs) {
    var d = { n: n };
    var root = el('section', 'deck d' + n);

    // fila superior
    var top = el('div', 'd-top');
    d.bIn = UI.button({ label: 'IN', sub: 'IN ADJ', cls: 'round' });
    d.bOut = UI.button({ label: 'OUT', sub: 'OUT ADJ', cls: 'round' });
    d.bLoop4 = UI.button({ label: '4 BEAT', sub: 'ACTIVE', cls: 'round' });
    top.appendChild(d.bIn.el); top.appendChild(d.bOut.el); top.appendChild(d.bLoop4.el);
    var call = el('div', 'callgrp');
    d.bHalf = UI.button({ label: '◄', sub: '1/2X · DEL', cls: 'small', help: 'callL' });
    d.bDouble = UI.button({ label: '►', sub: '2X · MEMORY', cls: 'small', help: 'callR' });
    call.appendChild(d.bHalf.el);
    call.appendChild(el('span', 'calltxt', 'CUE/LOOP CALL'));
    call.appendChild(d.bDouble.el);
    top.appendChild(call);
    d.sync = UI.button({ label: 'SYNC', sub: 'TEMPO RANGE', cls: 'round sync' });
    top.appendChild(d.sync.el);
    root.appendChild(top);

    // jog
    var jw = el('div', 'jogwrap');
    var jog = el('div', 'jog');
    jog.setAttribute('data-help', 'jog');
    var ring = el('div', 'jring'), plat = el('div', 'jplat'), mark = el('i', 'jmark');
    plat.appendChild(mark);
    plat.appendChild(el('span', 'jlogo', 'DDJ-FLX4'));
    jog.appendChild(ring); jog.appendChild(plat);
    jw.appendChild(jog);
    // disco plegado (como djay): en su sitio, EQ y filtro del canal en grande y botones para frenar / empujar
    d.foldBtn = el('button', 'jfold', '▾ Plegar disco'); d.foldBtn.type = 'button';
    jw.appendChild(d.foldBtn);
    var dm = el('div', 'dmix');
    var dmHead = dm.appendChild(el('div', 'dm-head'));
    dmHead.appendChild(el('span', 'dm-title', 'EQ · FILTRO · CANAL ' + n));
    d.unfoldBtn = dmHead.appendChild(el('button', 'jfold open', '◉ Disco')); d.unfoldBtn.type = 'button';
    var dmF = dm.appendChild(el('div', 'dm-faders'));
    d.dmix = {};
    [['LOW', 'low'], ['MID', 'mid'], ['HI', 'hi']].forEach(function (b) {
      var f = UI.fader({ orient: 'v', min: 0, max: 1, def: 0.5, value: 0.5, cls: 'dmf', fmt: F.eq(b[0]),
        onChange: function (v) { if (refs.onEq) refs.onEq(n - 1, b[1], v); } });
      var col = dmF.appendChild(el('div', 'dm-col'));
      col.appendChild(f.el); col.appendChild(el('span', 'dm-lbl', b[0]));
      d.dmix[b[1]] = f;
    });
    var fc = UI.fader({ orient: 'v', min: -1, max: 1, def: 0, value: 0, cls: 'dmf cfxf', fmt: F.cfx,
      onChange: function (v) { if (refs.onCfx) refs.onCfx(n - 1, v); } });
    var fcol = dmF.appendChild(el('div', 'dm-col'));
    fcol.appendChild(fc.el); fcol.appendChild(el('span', 'dm-lbl', 'FILTRO'));
    d.dmix.cfx = fc;
    var nr = dm.appendChild(el('div', 'dm-nudge'));
    d.nudgeDown = nr.appendChild(el('button', '', '◄ Frenar')); d.nudgeDown.type = 'button';
    nr.appendChild(el('span', 'dm-lbl', 'mantén pulsado'));
    d.nudgeUp = nr.appendChild(el('button', '', 'Empujar ►')); d.nudgeUp.type = 'button';
    jw.appendChild(dm);
    root.appendChild(jw);
    d.jog = jog; d.jplat = plat; d.root = root;

    // fila inferior
    var bot = el('div', 'd-bottom');
    var tr = el('div', 'transport');
    d.shift = UI.button({ label: 'SHIFT', cls: 'shift' });
    tr.appendChild(d.shift.el);
    d.cue = UI.button({ label: 'CUE', cls: 'big cue' });
    d.play = UI.button({ label: '▶ ❚❚', sub: 'PLAY / PAUSE', cls: 'big play' });
    tr.appendChild(d.cue.el);
    tr.appendChild(d.play.el);
    bot.appendChild(tr);

    var padsArea = el('div', 'padsarea');
    var modes = el('div', 'modes');
    d.modeBtns = [];
    // KEYBOARD y KEY SHIFT (con SHIFT) no existen aquí: no hay key lock
    [['HOT CUE', 'KEYBOARD', false], ['PAD FX1', 'PAD FX2', false], ['BEAT JUMP', 'BEAT LOOP', false], ['SAMPLER', 'KEY SHIFT', false]].forEach(function (m, i) {
      var b = UI.button({ label: m[0], sub: m[1], cls: 'mode' + (i === 0 ? ' sel' : ''), pending: m[2] });
      d.modeBtns.push(b);
      modes.appendChild(b.el);
    });
    padsArea.appendChild(modes);
    var pads = el('div', 'pads');
    pads.setAttribute('data-help', 'pads');
    d.pads = [];
    for (var i = 0; i < 8; i++) {
      var pad = el('div', 'pad p' + i), pl = el('span', 'pl');
      pad.appendChild(pl);
      pad.setAttribute('data-pad', String(i));
      d.pads.push({ el: pad, label: pl });
      pads.appendChild(pad);
    }
    padsArea.appendChild(pads);
    bot.appendChild(padsArea);

    var tempoCol = el('div', 'tempocol');
    d.tempo = UI.fader({
      orient: 'v', min: -tempoRange(), max: tempoRange(), def: 0, topIsMin: true, snap: 0.0005, cls: 'tempo', help: 'tempo', fmt: F.tempo,
      onChange: function (v) { if (refs.onTempo) refs.onTempo(n - 1, v); }
    });
    tempoCol.appendChild(el('span', 'tmark', '–'));
    tempoCol.appendChild(d.tempo.el);
    tempoCol.appendChild(el('span', 'tmark', '+'));
    d.tempoLbl = el('span', 'sub', 'TEMPO ±' + Math.round(tempoRange() * 100) + '%');
    tempoCol.appendChild(d.tempoLbl);
    bot.appendChild(tempoCol);
    root.appendChild(bot);

    d.el = root;
    d.load = null; // se crea en el mezclador
    refs.decks.push(d);
    return d;
  }

  function tempoRange() { return root.Deck.TEMPO_RANGE; }

  function channelStrip(n, refs) {
    var c = el('div', 'chan c' + n);
    var knobs = el('div', 'cknobs');
    var tk = UI.knob({
      label: 'TRIM', min: 0, max: 1, def: 0.5, snap: 0.03, fmt: F.trim,
      onChange: function (v) { if (refs.onTrim) refs.onTrim(n - 1, v); }
    });
    refs.ctrl.trim[n - 1] = tk;
    knobs.appendChild(tk.el);
    refs.eqKnobs[n - 1] = {};
    [['HI', 'hi'], ['MID', 'mid'], ['LOW', 'low']].forEach(function (b) {
      var k = UI.knob({
        label: b[0], min: 0, max: 1, def: 0.5, snap: 0.03, fmt: F.eq(b[0]),
        onChange: function (v) { if (refs.onEq) refs.onEq(n - 1, b[1], v); }
      });
      refs.eqKnobs[n - 1][b[1]] = k.el;
      refs.ctrl[b[1]][n - 1] = k;
      knobs.appendChild(k.el);
    });
    var ck = UI.knob({
      label: 'CFX', sub: 'LOW · HI', min: -1, max: 1, def: 0, snap: 0.03, fmt: F.cfx,
      onChange: function (v) { if (refs.onCfx) refs.onCfx(n - 1, v); }
    });
    refs.ctrl.cfx[n - 1] = ck;
    knobs.appendChild(ck.el);
    c.appendChild(knobs);
    var low = el('div', 'clow');
    var cueB = UI.button({ label: 'CUE', cls: 'hpcue', help: 'chCue' });
    refs.cueBtns[n - 1] = cueB;
    low.appendChild(cueB.el);
    low.appendChild(el('span', 'cnum', String(n)));
    var cf = UI.fader({
      orient: 'v', min: 0, max: 1, def: 1, value: 1, cls: 'chfader', help: 'chfader', fmt: F.chan(n),
      onChange: function (v) { if (refs.onChannel) refs.onChannel(n - 1, v); }
    });
    refs.chanFaders[n - 1] = cf.el;
    refs.ctrl.chan[n - 1] = cf;
    low.appendChild(cf.el);
    c.appendChild(low);
    return c;
  }

  function buildMixer(refs) {
    var m = el('section', 'mixer');

    // fila superior: LOAD 1 · selector · LOAD 2
    var top = el('div', 'm-top');
    refs.load1 = UI.button({ label: 'LOAD', sub: '', cls: 'load' });
    refs.load2 = UI.button({ label: 'LOAD', sub: '', cls: 'load' });
    top.appendChild(refs.load1.el);
    // BROWSE: encoder sin fin (gira para recorrer la biblioteca, pulsa para abrirla o cerrarla)
    var bw = el('div', 'ctl knob browse'), bd = el('div', 'kdial'), bi = el('i', 'kind');
    bd.appendChild(bi); bw.appendChild(bd); bw.appendChild(el('span', 'sub', 'BROWSE'));
    refs.browseDial = bd; refs.browseInd = bi;
    bw.setAttribute('data-help', 'browse');
    top.appendChild(bw);
    top.appendChild(refs.load2.el);
    m.appendChild(top);

    var main = el('div', 'm-main');

    // columna izquierda: micro, smart cfx, auriculares
    var left = el('div', 'mcol mleft');
    left.appendChild(UI.knob({ label: 'MIC LEVEL', min: 0, max: 1, def: 0.5, cls: 'na', pending: true }).el);
    refs.smartCfx = UI.button({ label: 'SMART CFX', sub: 'FX SELECT', cls: 'round smart' });
    left.appendChild(refs.smartCfx.el);
    left.appendChild(UI.knob({
      label: '🎧 MIX', sub: 'CUE · MST', min: 0, max: 1, def: 0.5, snap: 0.03, fmt: F.hpmix,
      onChange: function (v) { if (refs.onHpMix) refs.onHpMix(v); }
    }).el);
    left.appendChild(UI.knob({
      label: '🎧 LEVEL', min: 0, max: 1, def: 0.5, fmt: F.pctOf('Auriculares'),
      onChange: function (v) { if (refs.onHpLevel) refs.onHpLevel(v); }
    }).el);
    refs.smartFader = UI.button({ label: 'SMART FADER', cls: 'round smart' });
    left.appendChild(refs.smartFader.el);
    main.appendChild(left);

    main.appendChild(channelStrip(1, refs));

    var vu = el('div', 'vu');
    refs.vu = []; // refs.vu[canal] = LEDs de arriba (rojo) a abajo
    for (var s = 0; s < 2; s++) {
      var col = el('div', 'vucol'), leds = [];
      for (var i = 0; i < 6; i++) { var led = el('i', 'led'); leds.push(led); col.appendChild(led); }
      refs.vu.push(leds);
      vu.appendChild(col);
    }
    main.appendChild(vu);

    main.appendChild(channelStrip(2, refs));

    // columna derecha: master y Beat FX
    var right = el('div', 'mcol mright');
    right.appendChild(UI.knob({
      label: 'MASTER LEVEL', min: 0, max: 1, def: 0.8, fmt: F.pctOf('Master'),
      onChange: function (v) { if (refs.onMaster) refs.onMaster(v); }
    }).el);
    refs.mcueBtn = UI.button({ label: 'CUE', cls: 'hpcue', help: 'mCue' });
    right.appendChild(refs.mcueBtn.el);
    right.appendChild(el('div', 'fxtitle', 'BEAT FX'));
    var sw = el('div', 'fxswitch');
    sw.setAttribute('data-help', 'fxCh');
    refs.fxCh = [];
    ['1', '2', '1&2'].forEach(function (t, k) {
      var sp = el('span', k === 2 ? 'on' : '', t);
      sp.addEventListener('pointerdown', function (e) { e.preventDefault(); if (refs.onFxCh) refs.onFxCh(k); });
      refs.fxCh.push(sp);
      sw.appendChild(sp);
    });
    right.appendChild(sw);
    var sel = el('div', 'fxrow');
    refs.fxDown = UI.button({ label: '▼', cls: 'small', help: 'fxSel' });
    refs.fxUp = UI.button({ label: '▲', cls: 'small', help: 'fxSel' });
    sel.appendChild(refs.fxDown.el); sel.appendChild(refs.fxUp.el);
    right.appendChild(sel);
    var beat = el('div', 'fxrow');
    refs.fxBeatL = UI.button({ label: '◄', sub: 'AUTO', cls: 'small', help: 'fxBeatL' });
    refs.fxBeatR = UI.button({ label: '►', sub: 'TAP', cls: 'small', help: 'fxBeatR' });
    beat.appendChild(refs.fxBeatL.el); beat.appendChild(refs.fxBeatR.el);
    right.appendChild(beat);
    right.appendChild(UI.knob({
      label: 'LEVEL/DEPTH', min: 0, max: 1, def: 0.5, fmt: F.pctOf('Efecto'),
      onChange: function (v) { if (refs.onFxDepth) refs.onFxDepth(v); }
    }).el);
    refs.fxOn = UI.button({ label: 'ON/OFF', sub: 'RELEASE FX', cls: 'round' });
    right.appendChild(refs.fxOn.el);
    main.appendChild(right);

    m.appendChild(main);

    // crossfader
    var xf = el('div', 'm-xf');
    var xff = UI.fader({
      orient: 'h', min: -1, max: 1, def: 0, cls: 'crossfader', snap: 0.02, help: 'crossfader', fmt: F.xf,
      onChange: function (v) { if (refs.onCrossfader) refs.onCrossfader(v); }
    });
    refs.xfader = xff.el;
    refs.ctrl.xf = xff;
    xf.appendChild(xff.el);
    m.appendChild(xf);

    return m;
  }

  function build(screenRoot, panelRoot) {
    var refs = { decks: [], cueBtns: [], eqKnobs: [], chanFaders: [], ctrl: { trim: [], hi: [], mid: [], low: [], cfx: [], chan: [], xf: null } };
    screenRoot.appendChild(screenDeck(1));
    var mid = el('div', 'smid');
    mid.innerHTML = '<div class="dualwrap"><canvas class="dual" data-help="dual"></canvas></div>';
    var srow = el('div', 'srow');
    srow.innerHTML = '<span class="mtop"><span class="brand" aria-label="logo"><svg xmlns="http://www.w3.org/2000/svg" viewBox="104 60 304 396"><circle cx="256" cy="210" r="120" fill="none" stroke="currentColor" stroke-width="44"/><circle cx="256" cy="210" r="30" fill="currentColor"/><rect x="241" y="72" width="30" height="76" rx="15" fill="#ffffff" stroke="#0b0c10" stroke-width="10" paint-order="stroke"/><rect x="124" y="398" width="264" height="22" rx="11" fill="#5a5e6b"/><rect x="292" y="372" width="54" height="74" rx="14" fill="#ffffff" stroke="#0b0c10" stroke-width="10" paint-order="stroke"/></svg></span><span class="status">audio sin iniciar</span></span>';
    refs.outBtn = UI.button({ label: 'SALIDA: SALA', cls: 'outmode', sub: 'toca para cambiar', help: 'out' });
    refs.menuBtn = UI.button({ label: '☰ MENÚ', cls: 'outmode', sub: 'biblioteca · escuela · ayuda', help: 'menu' });
    refs.classBtn = UI.button({ label: '▶ APRENDER', cls: 'outmode learn', help: 'learn' });
    srow.appendChild(refs.classBtn.el); srow.appendChild(refs.outBtn.el); srow.appendChild(refs.menuBtn.el);
    srow.appendChild(el('span', 'fxinfo', 'BEAT FX · ECHO · 1'));
    mid.appendChild(srow);
    // menú: se abre sobre la pantalla central
    var menu = refs.menu = el('div', 'menu'); menu.hidden = true;
    refs.libBtn = UI.button({ label: 'BIBLIOTECA', cls: 'menuitem', sub: 'importar y ordenar' });
    refs.schoolBtn = UI.button({ label: 'ESCUELA', cls: 'menuitem', sub: 'pistas y lecciones' });
    refs.xyBtn = UI.button({ label: 'PAD XY', cls: 'menuitem', sub: 'extra · no FLX4' });
    refs.helpBtn = UI.button({ label: '? AYUDA', cls: 'menuitem', sub: 'toca un control' });
    refs.vibBtn = UI.button({ label: 'VIBRACIÓN', cls: 'menuitem', sub: 'al pulsar' });
    refs.splitBtn = UI.button({ label: 'SPLIT', cls: 'menuitem', sub: 'qué oreja es la preescucha' });
    refs.menuClose = UI.button({ label: '✕', cls: 'menuitem close' });
    refs.colorBtn = UI.button({ label: 'COLOR', cls: 'menuitem', sub: 'botones y avisos' });
    [refs.libBtn, refs.schoolBtn, refs.xyBtn, refs.helpBtn, refs.vibBtn, refs.colorBtn, refs.splitBtn, refs.menuClose].forEach(function (b) { menu.appendChild(b.el); });
    mid.appendChild(menu);
    // pad XY de efectos (como el de algunos programas de DJ; la FLX4 no lo tiene)
    var xy = el('div', 'xypad'); xy.hidden = true;
    var xh = el('div', 'xy-head');
    refs.xyTitle = xh.appendChild(el('span', '', ''));
    refs.xyClose = xh.appendChild(el('button', '', 'Cerrar'));
    xy.appendChild(xh);
    refs.xyArea = xy.appendChild(el('div', 'xy-area'));
    refs.xyDot = refs.xyArea.appendChild(el('i', 'xy-dot')); refs.xyDot.hidden = true;
    screenRoot.appendChild(xy);
    refs.xyPad = xy;
    screenRoot.appendChild(mid);
    screenRoot.appendChild(screenDeck(2));

    var d1 = buildDeck(1, refs);
    var mixer = buildMixer(refs);
    var d2 = buildDeck(2, refs);
    panelRoot.appendChild(d1.el);
    panelRoot.appendChild(mixer);
    panelRoot.appendChild(d2.el);
    d1.load = refs.load1; d2.load = refs.load2;
    refs.status = mid.querySelector('.status');
    refs.smid = mid;
    refs.fxInfo = mid.querySelector('.fxinfo');
    refs.dual = mid.querySelector('.dual');
    return refs;
  }

  root.Panel = { build: build };
})(window);
