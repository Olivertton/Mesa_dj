/* Lee título, artista y género de las etiquetas de un mp3 (ID3v2.3/2.4 y, si no hay, ID3v1). Sin dependencias. */
(function (root) {
  'use strict';

  function syncsafe(b, o) { return (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3]; }
  function be32(b, o) { return ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]; }

  function dec(label, bytes) {
    try { return new TextDecoder(label).decode(bytes); } catch (e) { return ''; }
  }
  function clean(s) { return s.replace(/\u0000+$/g, '').split('\u0000')[0].trim(); }

  // Texto de un frame: el primer byte dice la codificación.
  function text(d) {
    if (!d.length) return '';
    var enc = d[0], body = d.subarray(1);
    if (enc === 0) return clean(dec('iso-8859-1', body));
    if (enc === 1) {                                   // UTF-16 con BOM
      if (body[0] === 0xfe && body[1] === 0xff) return clean(dec('utf-16be', body.subarray(2)));
      return clean(dec('utf-16le', body[0] === 0xff ? body.subarray(2) : body));
    }
    if (enc === 2) return clean(dec('utf-16be', body));
    return clean(dec('utf-8', body));
  }

  // "(17)" o "(17)Rock" → texto legible; los números solos no dicen nada útil aquí
  function genre(g) { return g.replace(/^\(\d+\)/, '').trim(); }

  function parse(ab) {
    var b = new Uint8Array(ab), out = {};
    try {
      if (b.length > 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33 && b[3] >= 3) {
        var ver = b[3], end = 10 + syncsafe(b, 6), p = 10;
        if (b[5] & 0x40) p += ver === 4 ? syncsafe(b, 10) : be32(b, 10) + 4;   // cabecera extendida
        while (p + 10 <= end && p + 10 <= b.length) {
          var id = String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);
          if (!/^[A-Z0-9]{4}$/.test(id)) break;
          var size = ver === 4 ? syncsafe(b, p + 4) : be32(b, p + 4);
          if (size <= 0 || p + 10 + size > b.length) break;
          var d = b.subarray(p + 10, p + 10 + size);
          if (id === 'TIT2') out.title = text(d);
          else if (id === 'TPE1') out.artist = text(d);
          else if (id === 'TCON') out.genre = genre(text(d));
          p += 10 + size;
        }
      }
      if (!out.title && b.length > 128) {               // ID3v1 al final del archivo
        var t = b.length - 128;
        if (b[t] === 0x54 && b[t + 1] === 0x41 && b[t + 2] === 0x47) {
          out.title = clean(dec('iso-8859-1', b.subarray(t + 3, t + 33)));
          out.artist = out.artist || clean(dec('iso-8859-1', b.subarray(t + 33, t + 63)));
        }
      }
    } catch (e) { /* etiquetas rotas: se usa el nombre del archivo */ }
    return out;
  }

  var api = { parse: parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Id3 = api;
})(typeof window !== 'undefined' ? window : globalThis);
