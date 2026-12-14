/* Biblioteca local (IndexedDB): las pistas importadas se guardan dentro de la app, en el dispositivo.
 * Tres almacenes con la misma clave (id): meta (datos y ajustes), audio (el archivo) y wave (la onda ya calculada). */
(function (root) {
  'use strict';
  var NAME = 'mesa-dj-lib', db = null;

  function req(r) {
    return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; });
  }
  function done(t) {
    return new Promise(function (res, rej) { t.oncomplete = function () { res(); }; t.onerror = t.onabort = function () { rej(t.error); }; });
  }
  function open() {
    if (db) return Promise.resolve(db);
    return new Promise(function (res, rej) {
      var r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = function () {
        var d = r.result;
        d.createObjectStore('meta', { keyPath: 'id', autoIncrement: true });
        d.createObjectStore('audio');
        d.createObjectStore('wave');
      };
      r.onsuccess = function () { db = r.result; res(db); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function getFrom(store, id) {
    return open().then(function () { return req(db.transaction([store], 'readonly').objectStore(store).get(id)); });
  }

  var Library = {
    all: function () { return open().then(function () { return req(db.transaction(['meta'], 'readonly').objectStore('meta').getAll()); }); },
    get: function (id) { return getFrom('meta', id); },
    audio: function (id) { return getFrom('audio', id); },
    wave: function (id) { return getFrom('wave', id); },

    add: function (meta, blob, wave) {
      return open().then(function () {
        var t = db.transaction(['meta', 'audio', 'wave'], 'readwrite'), r = t.objectStore('meta').add(meta);
        r.onsuccess = function () {
          meta.id = r.result;
          t.objectStore('audio').put(blob, meta.id);
          t.objectStore('wave').put(wave, meta.id);
        };
        return done(t).then(function () { return meta.id; });
      });
    },

    update: function (id, patch) {
      return open().then(function () {
        var t = db.transaction(['meta'], 'readwrite'), s = t.objectStore('meta'), r = s.get(id);
        r.onsuccess = function () {
          if (!r.result) return;
          var m = r.result;
          for (var k in patch) m[k] = patch[k];
          s.put(m);
        };
        return done(t);
      });
    },

    remove: function (id) {
      return open().then(function () {
        var t = db.transaction(['meta', 'audio', 'wave'], 'readwrite');
        t.objectStore('meta').delete(id); t.objectStore('audio').delete(id); t.objectStore('wave').delete(id);
        return done(t);
      });
    },

    // Pista solo con datos (sin audio): la deja una restauración o "quitar audio".
    addMeta: function (meta) {
      return open().then(function () { return req(db.transaction(['meta'], 'readwrite').objectStore('meta').add(meta)); })
        .then(function (id) { meta.id = id; return id; });
    },

    // Vuelve a guardar el audio (y su onda) de una pista que estaba sin audio.
    putAudio: function (id, blob, wave, patch) {
      return open().then(function () {
        var t = db.transaction(['meta', 'audio', 'wave'], 'readwrite'), s = t.objectStore('meta');
        t.objectStore('audio').put(blob, id);
        t.objectStore('wave').put(wave, id);
        var r = s.get(id);
        r.onsuccess = function () {
          if (!r.result) return;
          var m = r.result; m.hasAudio = true;
          for (var k in (patch || {})) m[k] = patch[k];
          s.put(m);
        };
        return done(t);
      });
    },

    // Borra el audio y la onda pero conserva los datos (etiquetas, BPM, el "1", hot cues).
    dropAudio: function (id) {
      return open().then(function () {
        var t = db.transaction(['meta', 'audio', 'wave'], 'readwrite'), s = t.objectStore('meta');
        t.objectStore('audio').delete(id); t.objectStore('wave').delete(id);
        var r = s.get(id);
        r.onsuccess = function () { if (r.result) { r.result.hasAudio = false; s.put(r.result); } };
        return done(t);
      });
    },

    // Pide al navegador que no borre la biblioteca si falta espacio (con la app instalada suele concederlo).
    persist: function () {
      if (navigator.storage && navigator.storage.persist) return navigator.storage.persist().catch(function () { return false; });
      return Promise.resolve(false);
    },
    usage: function () {
      if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate().catch(function () { return null; });
      return Promise.resolve(null);
    }
  };

  root.Library = Library;
})(window);
