# Mesa DJ · etapa 10

Simulador de mesa DJ para tablet, con la distribución de un controlador de 2 decks de iniciación. Pensado para practicar con tus propios mp3 antes de comprar el físico. Proyecto personal, sin afiliación con ninguna marca.

## Publicarlo en GitHub Pages
1. Sube todos los archivos de esta carpeta a la raíz de un repositorio.
2. En el repositorio: **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)`**.
3. Abre la dirección que te da GitHub en el navegador de la tablet, en horizontal. "Añadir a pantalla de inicio" la deja como una app.

También funciona abriendo `index.html` directamente desde el almacenamiento del dispositivo (no usa módulos ni red).

## ▶ APRENDER: el profe
- **Mi camino**: una sesión corta para cada día (oído, lo siguiente y un repaso) y 6 etapas, de conocer la mesa a pinchar con tu música.
- **Clases en 4 fases** (`profe.js`): **Escucha** (cómo suena mal y cómo suena bien, con prueba de oído) → **Míralo** (la mesa mezcla sola y lo cuenta en voz alta) → **Juntos** (cada control avisa con cuenta atrás y la música espera si te pierdes) → **Tú solo** (sin ayudas; se graba, se dibuja junto a la del profe y se da UNA corrección, la más importante).
- Clases: La mesa en 5 minutos, Entrar por el break, Cambio directo al drop, Salida con eco, Cuadrar los bombos y El cruce de graves.
- **♫ Con mi música**: las mismas clases con los dos temas cargados. Necesita el 1 en los dos decks y el break del deck 1 en el pad 4 (y el drop del deck 2 en el pad 5 para el corte y el eco).
- Cada transición es una "partitura" (acciones por compases); añadir una clase es añadir una entrada en `CLASSES`.
- La voz del profe está grabada en `voz/` (Piper, voz es_ES *davefx*, licencia CC0). Si cambias un texto de `profe.js`, vuelve a lanzar `herramientas/voz.py`. Si falta una frase, usa la voz del dispositivo; y siempre quedan los subtítulos.

## Cómo se usa
- **¿Dudas con un control?** MENÚ → **? AYUDA** y toca cualquier control: te dice qué hace (sin accionarlo). "Salir de la ayuda" para volver.
- **MENÚ** (pantalla central): BIBLIOTECA, ESCUELA, PAD XY, AYUDA y VIBRACIÓN (sí/no, se recuerda). SALIDA se queda siempre a la vista.
- Al mover un knob o un fader aparece su valor un momento (p. ej. "LOW −12.0 dB", "Tempo +2.40 %").
- **LOAD** (centro, uno por deck): elige un archivo de audio de la tablet. No se sube a ningún sitio.
- **PLAY/PAUSE** y **CUE** (estilo Pioneer):
  - Sonando, CUE vuelve al punto cue y pausa.
  - En pausa y fuera del cue, CUE fija ahí el punto cue.
  - En pausa sobre el cue, mantener CUE suena mientras lo pulsas; al soltar vuelve. Si pulsas PLAY sin soltar CUE, sigue sonando.
- **Fader de tempo** (±10 % por defecto; **SHIFT + SYNC** cambia el rango: ±6, ±10, ±16 %): como en la mesa real, **arriba es más lento (–)** y **abajo más rápido (+)**. Doble toque = vuelve a 0.
- **Pantalla**: BPM de la pista, tempo, tiempo y tiempo restante. Arriba la vista general (toca o arrastra para saltar), debajo la onda con scroll con la rejilla de pulsos (líneas blancas), el punto cue (naranja) y el cabezal (rojo).
- **½ / ×2**: corrige el BPM si el detector se queda con la mitad o el doble (pasa con tempos muy rápidos, p. ej. 170 se detecta como 85).
- **Mezclador** (etapa 2):
  - **TRIM**: el centro es 0 dB; a la izquierda baja hasta silencio y a la derecha sube hasta +9 dB. Doble toque = centro.
  - **EQ (HI / MID / LOW)**: el centro es 0 dB; a la izquierda baja hasta –26 dB y a la derecha sube hasta +6 dB, como los rótulos del panel. Los cortes son de unos 250 Hz (graves) y 2,5 kHz (agudos), con los medios en medio. Con LOW al mínimo y HI/MID al centro practicas el *bass swap*.
  - **SMART CFX**: encendido, el knob CFX añade un efecto a su filtro: SPACE (reverb), DUB ECHO o NOISE (ruido). SHIFT + SMART CFX elige cuál.
  - **SMART FADER**: el crossfader lleva el tempo de un deck al otro y cruza los graves en el centro, él solo. Es una ayuda para empezar (en la mesa real es una función de rekordbox): practica también sin él.
  - **CFX**: filtro por canal. A la izquierda cierra un paso-bajo (suena "apagado", hasta ~200 Hz); a la derecha cierra un paso-alto (se quedan solo los agudos, hasta ~8 kHz); en el centro no hace nada.
  - Los knobs de TRIM, EQ y CFX tienen un **tope magnético en el centro** para encontrarlo al tacto, y el doble toque los devuelve ahí.
  - **Fader de canal**: arriba es el máximo. A mitad de recorrido son unos –12 dB.
  - **Crossfader**: izquierda = deck 1, derecha = deck 2. En el centro suenan los dos al máximo. Doble toque = centro.
  - **MASTER LEVEL**: volumen general. Hay un limitador para que la suma de dos decks no distorsione de golpe.
  - **Vúmetros**: miden cada canal después del trim y del fader, antes del crossfader (como en la mesa). Verde, naranja y rojo (cerca de saturar).
- **SYNC**: iguala el BPM de este deck al del otro (eligiendo la octava más cercana: 62 ↔ 124) y, si los dos suenan, alinea también los pulsos. Queda activado (LED encendido) y el deck sigue al maestro si este cambia de tempo. Se apaga al pulsarlo otra vez o al mover a mano el fader de tempo. Si hace falta, amplía el rango del fader hasta ±16 %.
- **SHIFT** (mantenlo pulsado con un dedo mientras usas otro control con otro dedo).
- **Jog** (como la FLX4 con el modo vinilo del programa):
  - **Plato (la parte de arriba, el círculo interior)**: *scratch*. Al tocarlo la pista se para y sigue a tu dedo, hacia delante o **hacia atrás** (media vuelta = 0,9 s). Al soltar, si sonaba sigue sonando; si estaba en pausa, se queda ahí (útil para buscar el punto exacto y pulsar CUE). Pulsar PLAY mientras lo tocas decide si al soltar sonará o no.
  - **Anillo exterior**: sonando, empuja o frena (*pitch bend*) para corregir el cuadre; en pausa, busca con fragmentos cortos.
  - Con **SHIFT**, todo el jog hace búsqueda rápida (10 veces más).
- **Bucles** (se ajustan al pulso más cercano de la rejilla):
  - **IN** fija la entrada y **OUT** la salida y arranca el bucle.
  - **4 BEAT** crea al instante un bucle de 4 pulsos desde donde estés.
  - **◄ (½)** y **► (2×)** acortan y alargan el bucle activo.
  - Con el bucle activo, **OUT** o **4 BEAT** lo sueltan (EXIT) y **OUT** otra vez lo retoma (RELOOP). Saltar fuera del bucle con la vista general también lo cancela.
  - **IN ADJ / OUT ADJ** (SHIFT + IN / SHIFT + OUT): el botón parpadea y el jog mueve la entrada o la salida del bucle con precisión; pulsa IN u OUT otra vez para terminar.
- **Puntos de memoria** (CUE/LOOP CALL): **SHIFT + ► (MEMORY)** guarda el bucle activo o el punto cue; sin bucle activo, **◄ / ►** saltan a la memoria anterior o siguiente (un bucle queda preparado: OUT lo arranca); **SHIFT + ◄ (DEL)** borra la memoria en la que estás. Se ven como triángulos rojos en la onda y se guardan en la biblioteca.
  - En la onda se ve sombreado en verde con su longitud en pulsos ("LOOP 4").
- **Pads** (8 por deck; los botones de modo están encima, y con **SHIFT** se elige el modo secundario):
  - **HOT CUE**: toca un pad vacío para fijar un hot cue en la posición actual (si suena, se ajusta al pulso). Con la pista sonando, tocarlo salta ahí. En pausa, mantenerlo pulsado suena desde ahí y al soltar vuelve (como CUE). **SHIFT + pad** lo borra. Cada hot cue sale con su color y su número en las ondas.
  - **BEAT JUMP**: ◄1 ►1 ◄4 ►4 ◄8 ►8 ◄16 ►16 pulsos. Si hay un bucle activo, el bucle viaja con la pista.
  - **BEAT LOOP** (SHIFT + BEAT JUMP): bucles de 1/4, 1/2, 1, 2, 4, 8, 16 y 32 pulsos. Otro tamaño con el bucle activo lo cambia manteniendo la entrada; el mismo pad otra vez lo suelta. El pad del bucle activo se enciende.
  - **SAMPLER**: 8 huecos compartidos por los dos decks. Toca un pad vacío (＋) y elige un audio corto; tócalo otra vez para dispararlo (one-shot; si ya suena, reinicia). **SHIFT + pad**: para el sample y, si no suena, lo descarga. Va directo al master. Los samples viven solo en memoria: al recargar la página hay que volver a cargarlos.
  - **PAD FX1** y **PAD FX2** (SHIFT + PAD FX1): efectos momentáneos sobre el canal de ese deck; suenan mientras mantienes el pad.
    - FX1: ROLL 1/4 · 1/2 · 1 · 2 (arriba) · ECHO 1/2 · ECHO 1 · TRANS 1/4 · FILTER 1 (abajo).
    - FX2: ROLL 1/16 · 1/8 · 4 · 8 (arriba) · ECHO 3/4 · REVERB · FLANGER 2 · FILTER 4 (abajo).
    - El **ROLL** repite un trozo ajustado a la rejilla y al soltar la pista sigue donde estaría (*slip*): no pierdes el compás. El eco deja sonar su cola al soltar.
  - **KEYBOARD y KEY SHIFT** no existen aquí porque no hay *key lock*.
- **Auriculares** (la tablet tiene una sola salida de audio, así que se simula así; botón **SALIDA** en la pantalla central, pulsa para cambiar):
  - **MASTER** (por defecto): solo se oye el master, como hasta ahora. CUE y MIX no se oyen.
  - **AURIC.**: se oye lo que sonaría en los auriculares de la mesa: **MIX** reparte entre CUE (izquierda) y MASTER (derecha), con el centro al máximo en los dos, y **LEVEL** sube el volumen.
  - **SPLIT**: truco de "cable divisor": oreja izquierda = la preescucha (lo que mandas con CUE), oreja derecha = la sala (el master), los dos en mono. Ojo: no es "deck 1 izquierda, deck 2 derecha": cualquier deck suena en la oreja de la sala si su fader está subido y en la de preescucha si su CUE está encendido. Se puede invertir en MENÚ → SPLIT. Es lo mejor para practicar a oído la mezcla con una sola salida, porque oyes la pista que preparas en una oreja y lo que sale a la sala en la otra.
  - **CUE** de cada canal: manda ese canal a los auriculares, después de EQ y CFX y antes del fader (puedes oírlo con el fader abajo). El **CUE del master** fuerza que el master suene en los auriculares aunque MIX esté hacia CUE.
- **Biblioteca** (botón **BIBLIOTECA** en la pantalla central):
  - **+ Importar**: elige uno o varios audios. Se guarda una copia dentro de la app (ocupa espacio en la tablet; los originales puedes conservarlos o no). Se leen título, artista y género del mp3 y se analiza el BPM una sola vez. Importar dos veces el mismo archivo no lo duplica.
  - Buscar (título, artista, género o etiqueta), filtrar por género y por BPM mínimo/máximo, ordenar por recientes, BPM, título, artista o valoración.
  - Toca una pista para editar título, artista, género, **etiquetas** (p. ej. "warm-up, peak, oscuro"), **valoración** (estrellas) y corregir el BPM (½ / ×2). Desde ahí también se carga en un deck o se borra (doble toque).
  - Se guardan solos, por pista: BPM, el **"1"** de la frase y los **hot cues**. Al volver a cargarla, el cue queda en el "1".
  - El filtro que dejes puesto es la "lista" que verás al pinchar.
  - **Exportar datos**: descarga un archivo pequeño (`.json`) con tus datos de todas las pistas: etiquetas, estrellas, BPM, el "1" y hot cues. **No lleva música.** Guárdalo en Drive o donde quieras.
  - **Restaurar**: carga ese archivo. Las pistas que ya estén se actualizan; las que falten aparecen "sin audio" (en cursiva, con ○). Al importar de nuevo el mp3 o al cargarlas en un deck (te pide el archivo), se reconocen y recuperan todo.
  - **Modo caché**: *Quitar audio (dejar datos)* en una pista, o *Liberar audio* para todas las que estés viendo con el filtro. Se borra la copia de la música pero se conserva tu trabajo; cuando la vuelvas a cargar te pedirá el archivo y la guardará otra vez.
- **BROWSE + LOAD** (como en la mesa): toca BROWSE para abrir la lista sobre las ondas; arrastra el selector arriba o abajo para recorrerla (girarlo); **LOAD** del deck carga la elegida. Con la lista cerrada, LOAD abre el selector de archivos como antes (esas pistas sueltas no se guardan en la biblioteca).
- **Botón 1** (pantalla de cada deck, en rojo): marca el "1" de la frase en el pulso más cercano. En la onda sale una línea roja con un "1" y, a partir de ahí, el primer pulso de cada compás se ve más marcado.
- **Contador de frases** (pantalla de cada deck, en naranja): `F2 · 13/16 · ●●●○ · faltan 4` = frase 2, compás 13 de 16, tercer pulso del compás, faltan 4 compases para la siguiente frase. Cuenta desde el "1" marcado; sin marcar, cuenta desde el primer pulso de la rejilla y sale con "?" (puede no coincidir con la frase real). En la onda, cada inicio de frase (cada 16 compases) es una línea roja.
- **Onda por colores**: como la onda de 3 bandas de los programas de DJ: graves en azul (la forma de fuera), medios en naranja y agudos en blanco (el centro). Cada banda se ajusta al volumen de la pista, así que los bombos se ven aunque el tema esté masterizado muy fuerte. La vista general muestra la forma del tema (breaks, subidas); la de abajo enseña unos 4,5 s.
- **BEAT FX** (columna derecha del mezclador):
  - **1 / 2 / 1&2**: a qué canal se aplica. El efecto va después del fader de canal y antes del crossfader, como en la mesa (no se oye por el CUE).
  - **▼ ▲**: elige el efecto: ECHO, REVERB, FLANGER, FILTER (barrido de filtro) y TRANS (cortes rítmicos).
  - **◄ ►**: el tiempo del efecto en pulsos (1/8 a 8). **SHIFT + ◄** = AUTO (usa el BPM de la pista); **SHIFT + ►** = TAP (marca el tempo con toques).
  - **LEVEL/DEPTH**: cantidad de efecto. **ON/OFF**: lo enciende y lo apaga (el eco y la reverb dejan sonar la cola). **SHIFT + ON/OFF** = RELEASE FX: lo apaga cortando también la cola.
  - La pantalla central muestra el efecto, el tiempo, el BPM y si está encendido.
- **ESCUELA** (botón en la pantalla central):
  - **Pistas de práctica de hard techno** (150–155 BPM): "Generar 2 pistas" crea dos pistas nuevas (cada vez distintas) de 128 compases en frases de 16: intro con bombo, entra el rumble, cuerpo, break sin bombo con subida y redoble, vuelta con stabs y outro con bombo para mezclar. El deck 2 sale 1–3 BPM distinto para practicar el cuadre. Se guardan en la biblioteca (género "Hard techno", etiqueta "escuela") con el BPM exacto, el "1" y hot cues: 1 intro · 2 rumble · 3 cuerpo · 4 break · 5 vuelta · 6 outro. "Cargarlas en los decks" las pone listas.
  - **Al empezar una lección o un juego** la mesa se prepara sola (pistas paradas en su 1, mezclador al centro); la primera vez sale una **explicación** (luego, con el botón **?**), y nada arranca hasta que pulsas **EMPEZAR** (cuenta atrás 3, 2, 1). La caja de la lección deja a la vista SALIDA y MENÚ.
  - **Lecciones guiadas, por niveles** (la pantalla central te dice qué hacer, el control que toca parpadea en naranja y el paso avanza solo cuando lo has hecho; funcionan con tus pistas o con las generadas; "Saltar paso" y "Salir" arriba):
    - **Nivel 1 · Fundamentos**: *El deck por dentro* (PLAY, CUE, preescucha, hot cues) · *Los auriculares* (sala y preescucha, CUE de canal, SALIDA en SPLIT y AURIC.) · *Cuenta las frases* (pulso, compás y frase; pulsa ¡AHORA! en el 1 de cada frase, la última vez sin ver el contador) · *Lee la estructura del tema* (intro, break y vuelta en la onda; márcalos con hot cues) · *Ganancia, EQ y filtro* (TRIM con el vúmetro, LOW, HI y CFX).
    - **Nivel 2 · Cuadrar a oído**: *Iguala el tempo a oído* (sin SYNC: fader de tempo y jog) · *Corrige con el jog* (la app descuadra las pistas y tú las devuelves; ves el desfase en ms en directo) · *Entra en el 1 sin SYNC* (todo junto, 8 compases cuadrado).
    - **Nivel 3 · Transiciones**: *Mezcla larga* · *Cruce de graves* · *Salida con eco*.
    - **Nivel 4 · Recursos creativos**: *Alarga con un bucle* (bucle de 8 pulsos en el outro para darte tiempo) · *Cambio directo al drop* (el tema nuevo entra en su drop justo en el 1) · *Salida con filtro* (barrido de CFX paso-alto).
    - Al terminar, la lección lo celebra un momento y abre un **resumen**: lo que has practicado, tu resultado (con el objetivo de cada medida), qué te falta para más estrellas y para qué te sirve en una sesión real. Desde ahí: siguiente lección, repetir, volver a las lecciones o seguir tocando.
    - Tu mejor resultado de cada lección se guarda en la tablet y vale **1 a 3 estrellas**: ★★★ todo en verde, ★★ al menos el 60 % en verde, ★ completada. Las estrellas suben tu **rango**: Aprendiz → Warm-up → Residente → Peak time → Headliner.
  - **Juegos de oído** (partidas de 1–2 minutos; la dificultad se ajusta a cómo lo hagas y las rachas de aciertos suman más):
    - *¿Cuadrados o no?*: el más fácil; ¿los dos bombos caen juntos o suenan doble?
    - *¿Quién va delante?*: dos bombos desfasados (el agudo es el deck 2); ¿va delante o detrás? Con niveles (fácil, normal, difícil) y un ejemplo para escuchar antes.
    - *¿Más rápido o más lento?*: el deck 2 va a otro tempo; ¿más rápido o más lento? La diferencia baja hasta décimas de BPM.
    - *¿Qué banda falta?*: oído para la EQ; suena el ritmo completo y luego sin graves, medios o agudos: ¿cuál falta?
    - *Atrapa el 1*: frases de 8 compases; pulsa ¡EL 1! en el inicio de cada frase nueva, de oído.
  - **Juegos de mezcla** (con el panel, como en una sesión; necesitas una pista en cada deck):
    - *¡El público pide!*: pon a sonar el deck 1 y van saliendo órdenes con cuenta atrás en pulsos (quita los graves, eco en el compás 16, cierra el filtro, bucle de 4, corte de fader, salta a un hot cue…), casi siempre en dos partes (hazlo… y deshazlo). Cuanto más cerca del ¡YA!, más puntos; las rachas multiplican.
    - *Modo set*: 4 transiciones seguidas sin que se vacíe la pista. La barra sube mientras suena bien y con cada transición limpia (entrada en el 1, graves sin chocar, mezcla de 8 compases o más); baja con silencios, galope (bombos descuadrados), dos graves a la vez, saturación mantenida o mucho rato con el mismo tema. Las siguientes pistas las cargas tú con BROWSE + LOAD.
  - **Tus récords**: tu mejor marca en cada juego, en el cuadre de bombos de las lecciones y en la entrada en el 1, con una gráfica de las últimas partidas para ver si mejoras (toca un punto para ver su valor).
  - **Resultado** al terminar (según la lección): frases contadas, si usaste SYNC, cuánto tardaste en cuadrar con el jog, si entraste en el 1 de la frase, el cuadre de los bombos en ms, el tiempo con los dos graves a la vez, si cruzaste los graves en el 1, cuántos compases duró la subida y la mezcla, y si encendiste el eco en el último compás. Con un consejo en lo que salió en rojo.
- **PAD XY** (botón en la pantalla central; **extra, la FLX4 no lo tiene**: es del estilo de algunos programas como djay): mientras tienes el dedo en el pad suena el Beat FX elegido con ▼▲; hacia la derecha más pulsos de tiempo, hacia arriba más cantidad. Al soltar, todo vuelve a como estaba en los controles de Beat FX.
- **App instalable**: desde GitHub Pages, en Chrome (Android) usa "Instalar aplicación" o "Añadir a pantalla de inicio". Se abre a pantalla completa y en horizontal, y funciona sin conexión una vez abierta una vez. Al publicar una versión nueva, se descarga sola en segundo plano y se ve al abrirla la siguiente vez. Mientras la usas, la pantalla no se apaga.
- El anillo del jog muestra el progreso de la pista y el plato gira a 33⅓ rpm.

El único control **atenuado** es MIC LEVEL (micrófono): está dibujado para que el panel se parezca a la mesa, pero aquí no hace nada.

## Hoja de ruta
1. **Hecho:** panel completo, cargar, play, cue, tempo, BPM, waveform y rejilla de pulsos.
2. **Hecho:** deck 2, crossfader, faders de canal, trim, vúmetros, master level.
3. **Hecho:** EQ de 3 bandas y CFX.
4. **Hecho:** jogs (pitch bend y búsqueda), SYNC (+ SHIFT para el rango de tempo) y bucles.
5. **Hecho:** pads (hot cues, beat jump, beat loop, sampler) y escucha por auriculares (CUE, MIX, LEVEL, salida SPLIT).
6. **Hecho:** Beat FX, PAD FX (con roll y *slip*) y app instalable que funciona sin conexión.
7. **Hecho:** biblioteca local (importar, etiquetas, filtros, BPM, el "1" y hot cues guardados), BROWSE + LOAD y onda por colores.
8. **Hecho:** scratch real en el plato (también hacia atrás), pitch bend en el anillo, contador de frases, copia de seguridad de los datos, modo caché y pad XY (extra).
9. **Hecho:** Escuela: pistas de práctica de hard techno generadas por la app y lecciones guiadas con puntuación.
10. **Hecho:** SMART CFX, SMART FADER, IN/OUT ADJ y puntos de memoria; modo ayuda, valores al mover, vibración, menú, colores de deck y botones más cómodos.
11. **Hecho:** Escuela por niveles: 11 lecciones de fundamentos a recursos creativos, con medidas en directo y progreso guardado.
12. **Hecho:** juegos de oído, estrellas y rangos, récords con gráfica de evolución.
13. **Hecho:** juegos de mezcla: ¡El público pide! y modo set.

## Estructura (cada archivo toca una sola cosa)
| Archivo | Qué hace |
|---|---|
| `analyze.js` | Detección de BPM y de la rejilla de pulsos |
| `engine.js` | Motor de audio de un deck: play, pausa, cue, tempo, seek, jog, SYNC, bucles, hot cues y beat jump |
| `mixer.js` | Mezclador: trim, EQ, CFX, fader de canal, crossfader, master, enrutado de auriculares, limitador y vúmetro |
| `sampler.js` | Sampler de 8 huecos |
| `id3.js` | Lee título, artista y género de los mp3 |
| `library.js` | Biblioteca guardada en el dispositivo (IndexedDB) |
| `libui.js` | Gestor de la biblioteca y lista de BROWSE |
| `gen.js` | Generador de pistas de práctica de hard techno |
| `games.js` | Juegos de oído, récords y gráfica de evolución |
| `mixgames.js` | Juegos de mezcla: ¡El público pide! y modo set |
| `school.js` | Escuela: lecciones guiadas y puntuación |
| `fx.js` | Beat FX: echo, reverb, flanger, filter y trans |
| `sw.js`, `manifest.json`, `icon-*.png` | App instalable y sin conexión |
| `waveform.js` | Cálculo y dibujo de las ondas |
| `help.js` | Textos del modo ayuda |
| `controls.js` | Botón, knob y fader táctiles (multitáctil) |
| `panel.js` | Maqueta del panel y la pantalla |
| `main.js` | Une todo: carga de archivos y bucle de dibujo |
| `style.css` | Aspecto |

## Límites conocidos
- Sin *key lock*: al cambiar el tempo cambia también el tono, como en un vinilo.
- La detección de BPM es una estimación; en pistas con ritmo poco marcado puede fallar. Usa ½ / ×2.
- El audio por Bluetooth añade retardo: usa auriculares con cable.
- Una tablet saca el audio por un solo dispositivo: los auriculares de la mesa real son una salida aparte, aquí se simulan con los modos AURIC. y SPLIT.
- Los efectos con oscilación (FLANGER, FILTER, TRANS) siguen el tempo pero no arrancan alineados con el compás; el eco sí cae a pulso.
- La instalación y el modo sin conexión necesitan abrirla desde GitHub Pages (https), no desde el archivo local.
- Los hot cues, memorias y el "1" solo se guardan en pistas de la biblioteca; las cargadas sueltas con LOAD los pierden al cambiar de pista.
- La biblioteca vive en este navegador y en este dispositivo: si borras los datos del sitio o desinstalas la app, se borra la música guardada. Exporta los datos de vez en cuando para no perder tu trabajo.
- Las pistas generadas salen a unos –4 dB de pico (vúmetro en naranja con el TRIM al centro). Son sintetizadas por la app: contundentes y con frases claras para practicar, pero no suenan a un tema producido en estudio.
- El scratch reproduce hacia atrás de verdad, pero la respuesta depende de la pantalla táctil y de la latencia de audio de la tablet: no es igual que un plato físico.
- **Análisis de BPM v2** (corrige que los pulsos se fueran separando con SYNC): tras el primer ajuste, el periodo se afina midiendo la coherencia del ataque con una "peineta" de pulsos sobre toda la pista (precisión ~0,01 %; antes se podía errar ~1 % en pistas reales). El pulso se coloca en el "clic" del bombo, no en el bajo a contratiempo. Las pistas de la biblioteca guardadas con el análisis antiguo se recalculan solas la primera vez que se cargan (se respeta ½ / ×2, el "1", hot cues y memorias).
- **Análisis v3**: resultado idéntico a 44,1 y 48 kHz (en tablets Android solía salir la mitad, p. ej. 75 en vez de 151); rango 110-180 BPM; el bombo se distingue del bajo a contratiempo por su energía. Al recalcular, el "1" se recoloca en la rejilla nueva.
- **Rendimiento**: la onda con scroll se dibuja una vez en trozos y luego solo se copia; la vista general solo se repinta si cambia. Unas 4 veces menos trabajo por fotograma.
- **Salida**: limitador a −6 dB más recorte suave final (antes se colaban picos con dos temas fuertes). Audio en modo de latencia "balanced" (menos cortes en tablet).
- **Vista central** (como rekordbox/djay): las dos ondas una encima de otra con el mismo cabezal, número de compás en cada compás y medidor de fase de 4 casillas por deck. En cada deck queda la vista general (más grande) y la info; el contador de frase va más grande.
- **Juegos de oído recalibrados**: ¿Quién va delante? sube la dificultad tras 2 aciertos y la baja tras 1 fallo, no baja de 15-25 ms y mide tu umbral (media), no el mejor acierto suelto; ¿Cuadrados o no? penaliza contestar siempre "descuadrados".
- **Estrellas honestas**: solo cuentan las medidas reales; las lecciones sin medidas o con pasos saltados dan ★; la entrada en el 1 pide menos de ½ pulso.
- **Logo** nuevo (jog + crossfader) en el icono y en la pantalla central.
- **Vocabulario como en la mesa**: "CUE del deck" (punto de salida) y "🎧 CUE del canal" (auriculares) se distinguen en todas las ayudas y lecciones; la SALIDA se llama SALA / AURIC. / SPLIT.
- **Más fiel a la FLX4**: rango de tempo ±6 / ±10 / ±16 % (±10 por defecto), sin zona muerta en el centro del fader; para soltar un bucle en las lecciones se usa 4 BEAT (EXIT).
- **PAD XY grande**: ocupa la pantalla central y los knobs del mezclador; faders, CUE de canal y crossfader siguen libres.
- **Lecciones nuevas** (16 en total): *Prepara tu propia pista* (nivel 1, con un tema tuyo: BPM, el 1, rejilla y hot cues) y *Entra por el break* (primera transición del nivel 3). *Cambio directo al drop* pasa al nivel 3. *Ganancia, EQ y filtro* empieza con el TRIM demasiado alto y mide cuánto tardas en corregirlo.
- **Disco plegado** (por defecto, como djay): en su sitio, LOW/MID/HI y FILTRO del canal en faders grandes (son los mismos knobs del mezclador) y botones **Frenar / Empujar** (mantener pulsado = como girar el anillo del jog). **◉ Disco** lo despliega y la app lo recuerda. En la Escuela se usa siempre la FLX4 completa, con disco.
- **Cargar tocando el título del deck**: abre la biblioteca y la pista que toques va a ese deck.
- **Rejilla como djay**: una línea en cada pulso, número grande en cada compás, y antes del inicio del tema la zona apagada con el compás −1.
- **MENÚ** en una ventana propia (ya no se sale nada).
- **Arrastrar las ondas grandes** (arriba deck 1, abajo deck 2): a la izquierda adelanta, a la derecha retrocede, y se oye como al mover el vinilo. Con SYNC, al soltar vuelve a caer en el golpe. Los hot cues se ven venir en esas ondas.
- **Fluidez**: las ondas usan un reloj suavizado (el del audio avanza a saltos) y descuentan la latencia de salida, así que lo que cruza la raya roja es lo que oyes. Los efectos apagados se desenchufan del motor de audio. Textos, pads y luces van a 30 por segundo. Si el aparato no llega, las ondas bajan de resolución solas.
- **Ondas de muchos tonos**: el color dice qué suena (violeta y azul = graves, cian y verde = ataque y medios, amarillo = agudos) y se calibra con cada pista; la altura dice cuánto.
- **MENÚ → COLOR**: lima, hielo, turquesa o violeta para los botones y avisos.
- SYNC alinea los pulsos con la rejilla que detecta la app: si en alguna pista esa rejilla queda desplazada unos milisegundos, los pulsos no coincidirán del todo. Si te pasa, corrígelo a oído con el jog.
- Cambiar el tamaño de un bucle o activarlo reinicia la fuente de audio y puede dejar un chasquido muy leve en ese instante.
- El jog en pausa deja oír fragmentos cortos, no es un scratch real.
- Para depurar, en la consola del navegador existe `MesaDJ` con el estado del audio y de los decks.
