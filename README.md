# Mesa DJ · etapa 4

Simulador de mesa DJ para tablet, con la distribución de un controlador de 2 decks de iniciación. Pensado para practicar con tus propios mp3 antes de comprar el físico. Proyecto personal, sin afiliación con ninguna marca.

## Publicarlo en GitHub Pages
1. Sube todos los archivos de esta carpeta a la raíz de un repositorio.
2. En el repositorio: **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)`**.
3. Abre la dirección que te da GitHub en el navegador de la tablet, en horizontal. "Añadir a pantalla de inicio" la deja como una app.

También funciona abriendo `index.html` directamente desde el almacenamiento del dispositivo (no usa módulos ni red).

## Cómo se usa
- **LOAD** (centro, uno por deck): elige un archivo de audio de la tablet. No se sube a ningún sitio.
- **PLAY/PAUSE** y **CUE** (estilo Pioneer):
  - Sonando, CUE vuelve al punto cue y pausa.
  - En pausa y fuera del cue, CUE fija ahí el punto cue.
  - En pausa sobre el cue, mantener CUE suena mientras lo pulsas; al soltar vuelve. Si pulsas PLAY sin soltar CUE, sigue sonando.
- **Fader de tempo** (±8 % por defecto; **SHIFT + SYNC** cambia el rango: ±6, ±8, ±10, ±16 %): como en la mesa real, **arriba es más lento (–)** y **abajo más rápido (+)**. Doble toque = vuelve a 0.
- **Pantalla**: BPM de la pista, tempo, tiempo y tiempo restante. Arriba la vista general (toca o arrastra para saltar), debajo la onda con scroll con la rejilla de pulsos (líneas blancas), el punto cue (naranja) y el cabezal (rojo).
- **½ / ×2**: corrige el BPM si el detector se queda con la mitad o el doble (pasa con tempos muy rápidos, p. ej. 170 se detecta como 85).
- **Mezclador** (etapa 2):
  - **TRIM**: el centro es 0 dB; a la izquierda baja hasta silencio y a la derecha sube hasta +9 dB. Doble toque = centro.
  - **EQ (HI / MID / LOW)**: el centro es 0 dB; a la izquierda baja hasta –26 dB y a la derecha sube hasta +6 dB, como los rótulos del panel. Los cortes son de unos 250 Hz (graves) y 2,5 kHz (agudos), con los medios en medio. Con LOW al mínimo y HI/MID al centro practicas el *bass swap*.
  - **CFX**: filtro por canal. A la izquierda cierra un paso-bajo (suena "apagado", hasta ~200 Hz); a la derecha cierra un paso-alto (se quedan solo los agudos, hasta ~8 kHz); en el centro no hace nada.
  - Los knobs de TRIM, EQ y CFX tienen un **tope magnético en el centro** para encontrarlo al tacto, y el doble toque los devuelve ahí.
  - **Fader de canal**: arriba es el máximo. A mitad de recorrido son unos –12 dB.
  - **Crossfader**: izquierda = deck 1, derecha = deck 2. En el centro suenan los dos al máximo. Doble toque = centro.
  - **MASTER LEVEL**: volumen general. Hay un limitador para que la suma de dos decks no distorsione de golpe.
  - **Vúmetros**: miden cada canal después del trim y del fader, antes del crossfader (como en la mesa). Verde, naranja y rojo (cerca de saturar).
- **SYNC**: iguala el BPM de este deck al del otro (eligiendo la octava más cercana: 62 ↔ 124) y, si los dos suenan, alinea también los pulsos. Queda activado (LED encendido) y el deck sigue al maestro si este cambia de tempo. Se apaga al pulsarlo otra vez o al mover a mano el fader de tempo. Si hace falta, amplía el rango del fader hasta ±16 %.
- **SHIFT** (mantenlo pulsado con un dedo mientras usas otro control con otro dedo).
- **Jog**:
  - Sonando, gíralo con un dedo: en sentido horario empuja hacia delante y en sentido antihorario frena (*pitch bend*). Al soltar vuelve a la velocidad normal.
  - En pausa, gíralo para buscar: oyes fragmentos cortos y la posición se mueve (media vuelta = 0,9 s). Con **SHIFT** la búsqueda es 10 veces más rápida. Después pulsa CUE para fijar ahí el punto cue.
- **Bucles** (se ajustan al pulso más cercano de la rejilla):
  - **IN** fija la entrada y **OUT** la salida y arranca el bucle.
  - **4 BEAT** crea al instante un bucle de 4 pulsos desde donde estés.
  - **◄ (½)** y **► (2×)** acortan y alargan el bucle activo.
  - Con el bucle activo, **OUT** o **4 BEAT** lo sueltan (EXIT) y **OUT** otra vez lo retoma (RELOOP). Saltar fuera del bucle con la vista general también lo cancela.
  - En la onda se ve sombreado en verde con su longitud en pulsos ("LOOP 4").
- El anillo del jog muestra el progreso de la pista y el plato gira a 33⅓ rpm.

Los controles **atenuados** están dibujados pero se activan en etapas posteriores.

## Hoja de ruta
1. **Hecho:** panel completo, cargar, play, cue, tempo, BPM, waveform y rejilla de pulsos.
2. **Hecho:** deck 2, crossfader, faders de canal, trim, vúmetros, master level.
3. **Hecho:** EQ de 3 bandas y CFX.
4. **Hecho:** jogs (pitch bend y búsqueda), SYNC (+ SHIFT para el rango de tempo) y bucles.
5. Pads (hot cues, beat jump, loops, sampler) y mezcla de auriculares.
6. Beat FX y modo app instalable (funciona sin conexión).

## Estructura (cada archivo toca una sola cosa)
| Archivo | Qué hace |
|---|---|
| `analyze.js` | Detección de BPM y de la rejilla de pulsos |
| `engine.js` | Motor de audio de un deck: play, pausa, cue, tempo, seek |
| `mixer.js` | Mezclador: trim, fader de canal, crossfader, master, limitador y vúmetro |
| `waveform.js` | Cálculo y dibujo de las ondas |
| `controls.js` | Botón, knob y fader táctiles (multitáctil) |
| `panel.js` | Maqueta del panel y la pantalla |
| `main.js` | Une todo: carga de archivos y bucle de dibujo |
| `style.css` | Aspecto |

## Límites conocidos
- Sin *key lock*: al cambiar el tempo cambia también el tono, como en un vinilo.
- La detección de BPM es una estimación; en pistas con ritmo poco marcado puede fallar. Usa ½ / ×2.
- El audio por Bluetooth añade retardo: usa auriculares con cable.
- Aún no hay escucha por auriculares: el botón CUE de cada canal y la mezcla CUE/MST se activan en la etapa 5.
- SYNC alinea los pulsos con la rejilla que detecta la app: si en alguna pista esa rejilla queda desplazada unos milisegundos, los pulsos no coincidirán del todo. Si te pasa, corrígelo a oído con el jog.
- Cambiar el tamaño de un bucle o activarlo reinicia la fuente de audio y puede dejar un chasquido muy leve en ese instante.
- El jog en pausa deja oír fragmentos cortos, no es un scratch real.
- Para depurar, en la consola del navegador existe `MesaDJ` con el estado del audio y de los decks.
