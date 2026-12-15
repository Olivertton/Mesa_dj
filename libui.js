/* Interfaz de la biblioteca:
 *  - Gestor (pantalla completa): importar, buscar, filtrar por género y BPM, ordenar, editar datos, etiquetas y valoración.
 *  - Navegador (sobre las ondas): la lista filtrada; el selector BROWSE recorre la lista y LOAD carga en el deck.
 * El filtro elegido en el gestor es el que se ve en el navegador (como elegir una lista en el programa de DJ). */
(function (root) {
  'use strict';
  var L = root.Library;
  var S = { tracks: [], view: [], selId: null, editId: null, q: '', genre: '', sort: 'added', bmin: '', bmax: '', browsing: false };
  var opts = null, D = {};

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function stars(n) { n = n || 0; return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n); }
  function bpmTxt(b) { return b ? b.toFixed(1) : '--'; }
  function byId(id) { for (var i = 0; i < S.tracks.length; i++) if (S.tracks[i].id === id) return S.tracks[i]; return null; }

  function applyFilter() {
    var q = S.q.trim().toLowerCase(), mn = parseFloat(S.bmin), mx = parseFloat(S.bmax);
    S.view = S.tracks.filter(function (t) {
      if (S.genre && (t.genre || '') !== S.genre) return false;
      if (!isNaN(mn) && !(t.bpm >= mn)) return false;
      if (!isNaN(mx) && !(t.bpm <= mx)) return false;
      if (q) {
        var hay = [t.title, t.artist, t.genre, (t.tags || []).join(' ')].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var k = S.sort;
    S.view.sort(function (a, b) {
      if (k === 'bpm') return (a.bpm || 0) - (b.bpm || 0);
      if (k === 'title') return (a.title || '').localeCompare(b.title || '');
      if (k === 'artist') return (a.artist || '').localeCompare(b.artist || '');
      if (k === 'rating') return (b.rating || 0) - (a.rating || 0);
      return (b.added || 0) - (a.added || 0);
    });
    if (!S.view.some(function (t) { return t.id === S.selId; })) S.selId = S.view.length ? S.view[0].id : null;
  }

  function refresh() {
    L.usage().then(function (u) { S.usage = u && u.usage ? ' · ' + (u.usage / 1073741824).toFixed(2) + ' GB usados' : ''; });
    return L.all().then(function (ts) {
      S.tracks = ts;
      fillGenres();
      applyFilter();
      render();
    }).catch(function () { opts.flash('No se pudo abrir la biblioteca en este navegador'); });
  }

  // ---------- gestor ----------
  function buildManager() {
    var m = D.mgr = el('div', 'libmgr');
    m.hidden = true;
    var head = el('div', 'lm-head');
    head.appendChild(el('b', '', 'Biblioteca'));
    D.pick = head.appendChild(el('span', 'lm-pick')); D.pick.hidden = true;
    D.count = head.appendChild(el('span', 'lm-count'));
    D.prog = head.appendChild(el('span', 'lm-prog'));
    var imp = head.appendChild(el('button', 'lm-btn acc', '+ Importar'));
    var exp = head.appendChild(el('button', 'lm-btn', 'Exportar datos'));
    var rst = head.appendChild(el('button', 'lm-btn', 'Restaurar'));
    D.free = head.appendChild(el('button', 'lm-btn', 'Liberar audio'));
    var close = head.appendChild(el('button', 'lm-btn', 'Cerrar'));
    m.appendChild(head);

    var bar = el('div', 'lm-bar');
    D.q = bar.appendChild(el('input', 'lm-in grow'));
    D.q.type = 'search'; D.q.placeholder = 'Buscar título, artista, género o etiqueta…';
    D.genre = bar.appendChild(el('select', 'lm-in'));
    D.bmin = bar.appendChild(el('input', 'lm-in num')); D.bmin.type = 'number'; D.bmin.placeholder = 'BPM mín';
    D.bmax = bar.appendChild(el('input', 'lm-in num')); D.bmax.type = 'number'; D.bmax.placeholder = 'BPM máx';
    D.sort = bar.appendChild(el('select', 'lm-in'));
    [['added', 'Recientes'], ['bpm', 'BPM'], ['title', 'Título'], ['artist', 'Artista'], ['rating', 'Valoración']].forEach(function (o) {
      var op = el('option', '', o[1]); op.value = o[0]; D.sort.appendChild(op);
    });
    m.appendChild(bar);

    var body = el('div', 'lm-body');
    D.list = body.appendChild(el('div', 'lm-list'));
    D.edit = body.appendChild(el('div', 'lm-edit'));
    m.appendChild(body);

    D.file = el('input'); D.file.type = 'file'; D.file.multiple = true; D.file.hidden = true;
    D.file.accept = 'audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac';
    m.appendChild(D.file);
    document.body.appendChild(m);

    imp.addEventListener('click', function () { D.file.click(); });
    D.json = el('input'); D.json.type = 'file'; D.json.hidden = true; D.json.accept = '.json,application/json';
    m.appendChild(D.json);
    exp.addEventListener('click', exportLib);
    rst.addEventListener('click', function () { D.json.click(); });
    D.json.addEventListener('change', function () {
      var f = D.json.files && D.json.files[0];
      D.json.value = '';
      if (f) restoreLib(f);
    });
    armable(D.free, function () { return 'Liberar audio de ' + withAudio(S.view).length + '? Toca otra vez'; }, function () {
      var ids = withAudio(S.view).map(function (t) { return t.id; });
      ids.reduce(function (p, id) { return p.then(function () { return L.dropAudio(id); }); }, Promise.resolve())
        .then(function () { opts.flash('Audio liberado de ' + ids.length + ' pistas (los datos se quedan)'); return refresh(); });
    });
    close.addEventListener('click', function () { m.hidden = true; S.pickFor = null; });
    D.file.addEventListener('change', function () {
      var fs = [].slice.call(D.file.files || []);
      D.file.value = '';
      if (fs.length) importFiles(fs);
    });
    D.q.addEventListener('input', function () { S.q = D.q.value; applyFilter(); render(); });
    D.genre.addEventListener('change', function () { S.genre = D.genre.value; applyFilter(); render(); });
    D.sort.addEventListener('change', function () { S.sort = D.sort.value; applyFilter(); render(); });
    D.bmin.addEventListener('input', function () { S.bmin = D.bmin.value; applyFilter(); render(); });
    D.bmax.addEventListener('input', function () { S.bmax = D.bmax.value; applyFilter(); render(); });
  }

  function hasAudio(t) { return t.hasAudio !== false; }
  function withAudio(list) { return list.filter(hasAudio); }

  // Botón de doble toque: el primero pregunta, el segundo (en 3 s) ejecuta.
  function armable(btn, ask, action) {
    var armed = false, label = btn.textContent;
    btn.addEventListener('click', function () {
      if (!armed) {
        armed = true; btn.textContent = ask();
        setTimeout(function () { armed = false; btn.textContent = label; }, 3000);
        return;
      }
      armed = false; btn.textContent = label;
      action();
    });
  }

  // ---------- copia de seguridad (solo datos, sin música) ----------
  var KEYS = ['fileName', 'size', 'title', 'artist', 'genre', 'tags', 'rating', 'bpm', 'firstBeat', 'downbeat', 'hotcues', 'memories', 'duration', 'added'];
  function exportLib() {
    var data = { app: 'mesa-dj', version: 1, exported: new Date().toISOString(), tracks: S.tracks.map(function (t) {
      var o = {}; KEYS.forEach(function (k) { o[k] = t[k]; }); return o;
    }) };
    var blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    var a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'mesa-dj-biblioteca-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    opts.flash('Copia exportada: ' + S.tracks.length + ' pistas (solo datos, sin música)');
  }

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function str(v) { return typeof v === 'string' ? v.slice(0, 300) : ''; }
  // Solo se aceptan los campos conocidos y con el tipo esperado.
  function sanitize(t) {
    var hc = Array.isArray(t.hotcues) ? t.hotcues.slice(0, 8).map(num) : [];
    while (hc.length < 8) hc.push(null);
    return {
      fileName: str(t.fileName), size: num(t.size) || 0, title: str(t.title) || str(t.fileName), artist: str(t.artist), genre: str(t.genre),
      tags: Array.isArray(t.tags) ? t.tags.filter(function (x) { return typeof x === 'string'; }).slice(0, 30) : [],
      rating: Math.max(0, Math.min(5, num(t.rating) || 0)), bpm: num(t.bpm) || 0, firstBeat: num(t.firstBeat) || 0,
      downbeat: num(t.downbeat), hotcues: hc,
      memories: Array.isArray(t.memories) ? t.memories.slice(0, 64).filter(function (m) { return m && num(m.s) !== null; }).map(function (m) { return { s: m.s, e: num(m.e) }; }) : [],
      duration: num(t.duration) || 0, added: num(t.added) || Date.now()
    };
  }

  function restoreLib(file) {
    file.text().then(function (txt) {
      var data = JSON.parse(txt);
      if (!data || data.app !== 'mesa-dj' || !Array.isArray(data.tracks)) throw new Error('formato');
      var upd = 0, ghosts = 0;
      return data.tracks.reduce(function (p, raw) {
        return p.then(function () {
          var t = sanitize(raw || {});
          if (!t.fileName) return;
          var ex = S.tracks.filter(function (x) { return x.fileName === t.fileName && x.size === t.size; })[0];
          if (ex) {
            var patch = {}; KEYS.forEach(function (k) { if (k !== 'fileName' && k !== 'size') patch[k] = t[k]; });
            upd++;
            return L.update(ex.id, patch);
          }
          t.hasAudio = false; ghosts++;
          return L.addMeta(t).then(function () { S.tracks.push(t); });
        });
      }, Promise.resolve()).then(function () {
        opts.flash('Restauradas: ' + upd + ' actualizadas' + (ghosts ? ' · ' + ghosts + ' sin audio (impórtalas o cárgalas para enlazarlas)' : ''));
        return refresh();
      });
    }).catch(function () { opts.flash('Ese archivo no es una copia de Mesa DJ'); });
  }

  function genres() {
    var g = {};
    S.tracks.forEach(function (t) { if (t.genre) g[t.genre] = 1; });
    return Object.keys(g).sort();
  }
  function fillGenres() {
    var cur = S.genre, list = genres();
    D.genre.textContent = '';
    var all = el('option', '', 'Todos los géneros'); all.value = ''; D.genre.appendChild(all);
    list.forEach(function (g) { var o = el('option', '', g); o.value = g; D.genre.appendChild(o); });
    if (cur && list.indexOf(cur) < 0) S.genre = '';
    D.genre.value = S.genre;
    if (!D.dl) { D.dl = el('datalist'); D.dl.id = 'lib-genres'; document.body.appendChild(D.dl); }
    D.dl.textContent = '';
    list.forEach(function (g) { var o = el('option'); o.value = g; D.dl.appendChild(o); });
  }

  function row(t, cls) {
    var r = el('div', cls);
    if (!hasAudio(t)) r.className += ' noaudio';
    r.appendChild(el('span', 'c-t', (hasAudio(t) ? '' : '○ ') + (t.title || '(sin título)')));
    r.appendChild(el('span', 'c-a', t.artist || ''));
    r.appendChild(el('span', 'c-g', t.genre || ''));
    r.appendChild(el('span', 'c-b', bpmTxt(t.bpm)));
    r.appendChild(el('span', 'c-r', stars(t.rating)));
    r.appendChild(el('span', 'c-tg', (t.tags || []).join(', ')));
    return r;
  }

  function renderManager() {
    if (D.mgr.hidden) return;
    var na = S.tracks.length - withAudio(S.tracks).length;
    D.count.textContent = S.view.length + ' de ' + S.tracks.length + ' pistas' + (na ? ' (' + na + ' sin audio)' : '') + (S.usage || '');
    D.list.textContent = '';
    if (!S.tracks.length) {
      D.list.appendChild(el('div', 'lm-empty', 'Aún no hay pistas. Pulsa "+ Importar" y elige tus mp3: se guarda una copia dentro de la app.'));
    }
    S.view.forEach(function (t) {
      var r = row(t, 'lm-row' + (t.id === S.editId ? ' sel' : ''));
      r.addEventListener('click', function () {
        if (S.pickFor != null) { var i = S.pickFor; S.pickFor = null; D.mgr.hidden = true; opts.loadToDeck(i, t.id); return; }   // modo "elegir para el deck N"
        S.editId = t.id; S.selId = t.id; render();
      });
      D.list.appendChild(r);
    });
    renderEditor();
  }

  function field(label, value, onChange, list) {
    var w = el('label', 'lm-f');
    w.appendChild(el('span', '', label));
    var i = el('input', 'lm-in');
    i.value = value || '';
    if (list) i.setAttribute('list', list);
    i.addEventListener('change', function () { onChange(i.value.trim()); });
    w.appendChild(i);
    return w;
  }

  function renderEditor() {
    var e = D.edit, t = byId(S.editId);
    e.textContent = '';
    if (!t) { e.appendChild(el('div', 'lm-empty', 'Toca una pista para editarla.')); return; }
    e.appendChild(field('Título', t.title, function (v) { update(t.id, { title: v || t.fileName }); }));
    e.appendChild(field('Artista', t.artist, function (v) { update(t.id, { artist: v }); }));
    e.appendChild(field('Género', t.genre, function (v) { update(t.id, { genre: v }); }, 'lib-genres'));
    e.appendChild(field('Etiquetas (separadas por comas)', (t.tags || []).join(', '), function (v) {
      update(t.id, { tags: v.split(',').map(function (s) { return s.trim(); }).filter(Boolean) });
    }));
    var rt = el('div', 'lm-f');
    rt.appendChild(el('span', '', 'Valoración'));
    var st = el('div', 'lm-stars');
    for (var k = 1; k <= 5; k++) (function (k) {
      var s = el('span', k <= (t.rating || 0) ? 'on' : '', '★');
      s.addEventListener('click', function () { update(t.id, { rating: t.rating === k ? 0 : k }); });
      st.appendChild(s);
    })(k);
    rt.appendChild(st);
    e.appendChild(rt);

    var bp = el('div', 'lm-f');
    bp.appendChild(el('span', '', 'BPM'));
    var bl = el('div', 'lm-line');
    bl.appendChild(el('b', '', bpmTxt(t.bpm)));
    [['½', 0.5], ['×2', 2]].forEach(function (o) {
      var b = el('button', 'lm-btn sm', o[0]);
      b.addEventListener('click', function () { if (t.bpm) update(t.id, { bpm: t.bpm * o[1] }); });
      bl.appendChild(b);
    });
    var info = [];
    info.push(t.downbeat != null ? '"1" marcado' : '"1" sin marcar');
    var nh = (t.hotcues || []).filter(function (h) { return h !== null; }).length;
    info.push(nh + ' hot cue' + (nh === 1 ? '' : 's'));
    bl.appendChild(el('small', '', info.join(' · ')));
    bp.appendChild(bl);
    e.appendChild(bp);

    var act = el('div', 'lm-line acts');
    [0, 1].forEach(function (i) {
      var b = el('button', 'lm-btn acc', 'Al deck ' + (i + 1));
      b.addEventListener('click', function () { D.mgr.hidden = true; opts.loadToDeck(i, t.id); });
      act.appendChild(b);
    });
    var del = el('button', 'lm-btn danger', 'Borrar');
    var armed = false;
    del.addEventListener('click', function () {
      if (!armed) {
        armed = true; del.textContent = '¿Borrar? Toca otra vez';
        setTimeout(function () { armed = false; del.textContent = 'Borrar'; }, 3000);
        return;
      }
      L.remove(t.id).then(function () { S.editId = null; opts.onRemoved(t.id); return refresh(); });
    });
    act.appendChild(del);
    if (hasAudio(t)) {
      var drop = el('button', 'lm-btn', 'Quitar audio (dejar datos)');
      armable(drop, function () { return '¿Quitar audio? Toca otra vez'; }, function () {
        L.dropAudio(t.id).then(function () { opts.flash('Audio quitado: los datos se quedan'); return refresh(); });
      });
      act.appendChild(drop);
    }
    e.appendChild(act);
    e.appendChild(el('small', 'lm-file', t.fileName + ' · ' + (t.size / 1048576).toFixed(1) + ' MB' +
      (hasAudio(t) ? '' : ' · SIN AUDIO: al cargarla te pedirá el archivo (o impórtalo de nuevo)')));
  }

  function update(id, patch) {
    var t = byId(id);
    if (t) for (var k in patch) t[k] = patch[k];
    if (opts.onMetaChange) opts.onMetaChange(id, patch);
    L.update(id, patch).then(function () { fillGenres(); applyFilter(); render(); });
  }

  // ---------- importar ----------
  function importFiles(files) {
    var i = 0, added = 0, skipped = 0, failed = 0;
    L.persist();
    function next() {
      if (i >= files.length) {
        D.prog.textContent = '';
        opts.flash('Biblioteca: ' + added + ' importadas' + (skipped ? ' · ' + skipped + ' ya estaban' : '') + (failed ? ' · ' + failed + ' con error' : ''));
        return refresh();
      }
      var f = files[i++];
      D.prog.textContent = 'Importando ' + i + '/' + files.length + ': ' + f.name;
      var ex = S.tracks.filter(function (t) { return t.fileName === f.name && t.size === f.size; })[0];
      if (ex && hasAudio(ex)) { skipped++; return next(); }
      if (ex) {                                     // pista con datos pero sin audio: se le vuelve a poner
        return f.arrayBuffer().then(function (ab) { return opts.decodeAnalyze(ab); }).then(function (r) {
          return L.putAudio(ex.id, f, { peaks: r.wf.peaks, perSec: r.wf.perSec, bands: r.wf.bands },
            ex.bpm ? null : { bpm: r.analysis ? r.analysis.bpm : 0, firstBeat: r.analysis ? r.analysis.firstBeat : 0 });
        }).then(function () { added++; ex.hasAudio = true; }).catch(function () { failed++; }).then(next);
      }
      return f.arrayBuffer().then(function (ab) {
        var tags = root.Id3 ? root.Id3.parse(ab) : {};
        return opts.decodeAnalyze(ab).then(function (r) {
          var base = f.name.replace(/\.[^.]+$/, '');
          var meta = {
            title: tags.title || base, artist: tags.artist || '', genre: tags.genre || '', tags: [], rating: 0,
            bpm: r.analysis ? r.analysis.bpm : 0, firstBeat: r.analysis ? r.analysis.firstBeat : 0, av: root.Analyze ? root.Analyze.VERSION : 0,
            downbeat: null, hotcues: [null, null, null, null, null, null, null, null],
            duration: r.buffer.duration, added: Date.now(), fileName: f.name, size: f.size
          };
          return L.add(meta, f, { peaks: r.wf.peaks, perSec: r.wf.perSec, bands: r.wf.bands }).then(function () {
            added++; S.tracks.push(meta);
          });
        });
      }).catch(function () { failed++; }).then(next);
    }
    next();
  }

  // ---------- navegador (sobre las ondas) ----------
  function buildBrowser(screenRoot) {
    var b = D.br = el('div', 'browser');
    b.hidden = true;
    D.brHead = b.appendChild(el('div', 'br-head'));
    D.brList = b.appendChild(el('div', 'br-list'));
    screenRoot.appendChild(b);
  }

  function renderBrowser() {
    if (D.br.hidden) return;
    var f = [];
    if (S.genre) f.push(S.genre);
    if (S.q) f.push('"' + S.q + '"');
    if (S.bmin || S.bmax) f.push((S.bmin || '…') + '–' + (S.bmax || '…') + ' BPM');
    D.brHead.textContent = 'BIBLIOTECA · ' + S.view.length + ' pistas' + (f.length ? ' · ' + f.join(' · ') : '') +
      '  —  gira BROWSE para elegir, LOAD para cargar, pulsa BROWSE para cerrar';
    D.brList.textContent = '';
    if (!S.view.length) {
      D.brList.appendChild(el('div', 'lm-empty', S.tracks.length ? 'Ninguna pista con este filtro (cámbialo en BIBLIOTECA).' : 'Biblioteca vacía: pulsa BIBLIOTECA e importa tus mp3.'));
      return;
    }
    var selEl = null;
    S.view.forEach(function (t) {
      var r = row(t, 'br-row' + (t.id === S.selId ? ' sel' : ''));
      r.addEventListener('click', function () { S.selId = t.id; renderBrowser(); });
      if (t.id === S.selId) selEl = r;
      D.brList.appendChild(r);
    });
    if (selEl) selEl.scrollIntoView({ block: 'nearest' });
  }

  function render() { renderManager(); renderBrowser(); }

  root.LibUI = {
    init: function (screenRoot, o) { opts = o; buildManager(); buildBrowser(screenRoot); refresh(); },
    openManager: function (pickFor) {
      S.pickFor = pickFor == null ? null : pickFor;
      D.pick.hidden = S.pickFor == null; D.pick.textContent = S.pickFor == null ? '' : 'Toca una pista para cargarla en el DECK ' + (S.pickFor + 1);
      D.mgr.hidden = false; refresh();
    },
    isBrowsing: function () { return !D.br.hidden; },
    toggleBrowser: function (on) {
      D.br.hidden = on === undefined ? !D.br.hidden : !on;
      if (!D.br.hidden) refresh();
    },
    step: function (n) {
      if (!S.view.length) return;
      var i = 0;
      for (var k = 0; k < S.view.length; k++) if (S.view[k].id === S.selId) i = k;
      S.selId = S.view[Math.max(0, Math.min(S.view.length - 1, i + n))].id;
      renderBrowser();
    },
    selectedId: function () { return S.view.length ? S.selId : null; },
    refresh: refresh,
    _state: S
  };
})(window);
