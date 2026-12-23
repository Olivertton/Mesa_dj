# Mesa DJ

Simulador de mesa DJ (distribución del Pioneer DDJ-FLX4) para tablet, en horizontal. PWA en GitHub Pages: JavaScript sin módulos, sin compilación ni dependencias. El detalle de uso está en `README.md` (largo: busca la sección, no lo leas entero).

## Criterios
- Practicar como en una mesa real. Lo que la FLX4 no tiene se marca como extra.
- Pantalla limpia, como djay; el disco va plegado por defecto.
- Enseñar a usar y a mezclar es prioritario. Estilo de referencia: hard techno, 150-155 BPM.

## Dónde está cada cosa
| Tema | Archivo |
|---|---|
| Un deck: play, cue, tempo, jog, scratch, SYNC, bucles, hot cues | `engine.js` |
| Trim, EQ, CFX, faders, crossfader, auriculares, limitador | `mixer.js` |
| Beat FX | `fx.js` |
| Sampler | `sampler.js` |
| BPM y rejilla | `analyze.js` |
| Ondas | `waveform.js` |
| Maqueta del panel | `panel.js` |
| Knobs, faders y botones táctiles | `controls.js` |
| Unión de panel y audio, bucle de dibujo | `main.js` |
| Biblioteca (datos / interfaz), etiquetas mp3 | `library.js`, `libui.js`, `id3.js` |
| Clases del profe | `profe.js` |
| Lecciones guiadas | `school.js` |
| Juegos de oído / de mezcla | `games.js`, `mixgames.js` |
| Pistas generadas | `gen.js` |
| Textos de ayuda | `help.js` |
| Estilos | `style.css` |

## Al cambiar código
- Sube `CACHE` en `sw.js`; si añades un archivo, ponlo en `FILES` y en `index.html` (el orden de los scripts importa).
- Si cambias textos de `profe.js`, regenera la voz con `herramientas/voz.py` (escribe `voz/` y `voz.js`; no se editan a mano).
