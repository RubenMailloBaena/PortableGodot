# PhoneGodot

PWA estática para GitHub Pages que ejecuta el motor web oficial de Godot 4.8 con
un script editado en un iPhone 15 (Safari, instalada en la pantalla de inicio).
El usuario no tiene Mac y a veces solo tiene el móvil.

## Alcance
Objetivo: un editor táctil lo más parecido posible a Godot para juegos pequeños, 2D y 3D.
Se construye por fases y el usuario da el visto bueno a cada una: no te adelantes ni
añadas funciones no pedidas. Si algo no es viable, dilo en vez de simularlo.

1. Prueba técnica: hecha. En el iPhone aguantó 20 Play seguidos y 260-325 texturas de
   1024×1024 (1040-1300 MB) antes de cerrarse. Presupuesto prudente: 300-400 MB por juego.
2. Árbol de nodos, varios scripts e inspector de propiedades: hecho.
3. Vista 2D táctil (elegir, mover, rotar, escalar, tiradores de tamaño, cuadrícula): hecha.
4. Varias escenas y copias de unas dentro de otras: hecho. Copia en GitHub con una clave de acceso
   limitada a un repositorio (la API admite CORS; iniciar sesión con OAuth, no): hecha.
5. Imágenes, sonidos (MP3 y WAV) y modelos `.glb`: hecha. En el
   iPhone el 3D aguanta unos 300 objetos a la vista con sombras, u 800 sin ellas, a 60 fps.
   Vista 3D táctil (ver, elegir, mover, rotar, escalar, cuadrícula): hecha.
6. Señales: hecho. Animaciones fotograma a fotograma (`AnimatedSprite2D`): hecho. `AnimationPlayer`,
   con una línea de tiempo en Vista: hecho.
7. Programar cómodo desde el móvil, porque el uso principal serán prototipos para practicar mecánicas. Editor con colores,
   teclas de símbolos, zoom con los dedos y errores en rojo: hecho. Autocompletado y botón de funciones enteras: hecho.
   Ir a la definición y volver, errores de Salida que llevan a su línea, lista de funciones y pestañas: hecho.
   Renombrar en todas partes, botones de línea, buscar y reemplazar en el archivo, avisos en amarillo y plegar funciones: hecho.
   Ordenar el script entero de un toque: hecho.
   Documentación de Godot y Modo IA de Google, en ⋮: hecho.
   Inspector: arrastrar números, cuentas, explicaciones, ver solo lo cambiado, copiar y pegar, `.RIGHT` y varios nodos a la vez: hecho.
8. 3D. El usuario quiere programarlo todo: nada de scripts, mecánicas ni jugadores ya montados. Joystick, botones en pantalla y
   acciones: hecho. Colisiones automáticas para modelos y figuras 3D: hecho. Guía de la app, en ⋮: hecho. Montar niveles más
   rápido (colocar donde se toca, apoyar en el suelo, paso de la cuadrícula): hecho. Cielo, luz ambiental y niebla: hecho.
9. Tilemaps. Crear casillas con una imagen, pintar niveles en la vista 2D, colisiones por casilla, y girar o voltear al pintar: hecho. Fuera: terrenos, casillas animadas, isométricas y hexagonales (se conservan, pero no se editan).
10. Practicar mecánicas más rápido. Varios proyectos: hecho. Durante el juego, pausa, paso a paso, cámara lenta, ver colisiones y
    ajustar los `@export`: hecho. Mando táctil debajo del juego, con hasta seis botones, joystick y colocación
    a gusto, y mensajes en pantalla: hecho.
11. Organizar proyectos. Grupos, Autoload y buscar en todos los scripts: hecho. Ajustes del proyecto (pantalla, gravedad y nombres
    de las capas de física) y jugar en horizontal: hecho. iOS no deja que una web fije la orientación.
12. Efectos. Partículas, con su material, curvas y degradados, y verlas en marcha en Vista: hecho. Shaders (archivos `.gdshader` en la
    pestaña Script, errores en rojo y sus `uniform` en el Inspector y en Vista): hecho. Fuera: el editor visual de shaders.
13. Editar más cosas. Todos los `@export` en el Inspector (escenas, nodos, enum propios, listas, diccionarios con tipo, grupos): hecho. Puntos de caminos, líneas y
    polígonos en Vista, y navegación: hecho. Recursos propios (`extends Resource`): crearlos, rellenarlos y elegirlos, también dentro de
    un nodo o de otro recurso, hecho.
14. Aspecto de la interfaz. Estilos (`StyleBox`), fuentes y `LabelSettings` en cada nodo, también desde Vista: hecho. Temas (`Theme`), de un nodo o de todo el proyecto: hecho.
15. Abrir un `.glb` por dentro, para colgar algo de un hueso o cambiar sus nodos: hecho. Fuera: abrir por dentro una copia de otra escena.
16. Tres entregas. Editar escenas más rápido (varios nodos a la vez en Escena y en Vista, copiar y pegar entre escenas, guardar un nodo como escena,
    cambiar de padre sin moverse de sitio): hecho. Pistas de `AnimationPlayer` que llaman a funciones y que suenan: hecho. Buses de audio con efectos,
    partidas guardadas y archivos `.json`: hecho. Fuera: girar o escalar varios a la vez, y los `.csv`.
17. Tener muchas cosas ordenadas. Explorador de archivos, con carpetas, buscador y últimas escenas: hecho. Dentro de una escena (buscar un nodo, ojo, candado y
    agrupar): hecho.
18. Ver el juego por dentro mientras corre. El árbol en marcha, con las variables y propiedades de cada nodo, y elegir uno tocándolo en el
    juego, con su recuadro: hecho. Fuera: añadir, borrar o mover nodos en marcha, y las variables locales.
19. Ver en Vista las variables marcadas con `#vista`, con flechas para los vectores: hecho.

## Cómo funciona
- `web/` es lo que se publica. HTML, CSS y JavaScript sin dependencias ni compilación.
- El proyecto son archivos de Godot de verdad (`project.godot`, `.tscn`, `.gd` y `.gdshader`), guardados
  en IndexedDB como un objeto ruta → texto (imágenes, sonidos, modelos y fuentes, aparte). En el PC deben poder abrirse con Godot.
- Proyectos: `js/proyectos.js` lleva la lista y cambia de uno a otro; `js/vista_proyectos.js` es la hoja. El primero conserva las claves de
  IndexedDB de cuando solo había uno (id vacío); las de los demás empiezan por `proyecto:id:`. Al cambiar, primero se acaba de guardar y luego
  se cambia de una vez, sin `await` en medio: si no, un cambio podría acabar en el proyecto que no es. Los modelos convertidos se comparten.
  El nombre es el `config/name` de `project.godot`.
- `js/app.js` coordina la interfaz. `js/documento.js` es la escena abierta (árbol, nodo
  elegido e historial), que comparten las pestañas Escena (`js/vista_escena.js`, sobre las
  operaciones de `js/escena.js`) e Inspector. `js/hojas.js`, los diálogos.
- Plegar nodos en Escena (`repasarPlegados`, en `js/vista_escena.js`): no toca la escena. Se guarda aparte, en la clave `plegados`, por proyecto y escena. El nodo
  elegido siempre está a la vista: elegir uno escondido despliega lo que lo contiene. La flecha pliega; abrir un modelo por dentro es el lápiz.
- Buscar un nodo (`hallados`, en `js/vista_escena.js`): si pasa a estar elegido otro, la búsqueda se cierra y se enseña en su sitio.
- El ojo es la propiedad `visible`, y el candado, el del editor (`metadata/_edit_lock_`, en `js/escena.js`). Aquí el candado vale también para lo que hay dentro
  (`bloqueadoPor`, y `bloqueado` en `datos/visor.gd`); en Godot, solo para ese nodo. El de la raíz solo cuenta para ella.
- Agrupar (`agrupar`, en `js/varios.js`): el grupo es Node2D o Node3D, en el centro de los suyos; con algún Control, un Control que mide lo que su padre y deja pasar los
  toques, o un contenedor si ya estaban en uno. Un Control con las anclas en otro lado solo se mueve bien si no cambia de padre: sin motor no se sabe cuánto miden.
- `js/archivos.js`: escena principal, usos y borrar. Un nodo que es copia de otra
  escena lleva `{ instancia, base, guion }`; lo que no guarda sale de `base` (`heredado`).
- Mover y renombrar archivos: `moverArchivos` (`js/carpetas.js`) cambia varias rutas a la vez y las corrige en todo lo que las nombra; en `dudosos` devuelve las
  líneas que forman una ruta por trozos. Todo pasa por `mover` (`js/app.js`), que además lleva las pestañas, los plegados, el cursor y las últimas escenas. Las carpetas
  solo existen por sus archivos: de las vacías se acuerda la clave `explorador`, por proyecto. `default_bus_layout.tres` no se mueve: Godot lo busca ahí.
- Explorador: `js/vista_explorador.js`. Lo abren el nombre de la escena y el del script (este, solo con lo que se edita en esa pestaña). Un archivo se abre con
  `abrirArchivo` (`js/app.js`). Los nombres nuevos se piden con `pedirRuta` (`js/vista_escena.js`), que pregunta la carpeta si hay alguna.
- Copia en GitHub: `js/github.js` habla con la API (un commit por copia; no toca los archivos
  que no son del proyecto) y `js/vista_copia.js` es la hoja. Hay un repositorio para todos
  y una carpeta por proyecto; en la raíz puede haber uno (el de antes, o hecho en el PC). `conocidos`, de cada proyecto, son los identificadores
  de la última vez que móvil y GitHub coincidieron: si allí hay otros, es un conflicto. La
  clave está sin cifrar en IndexedDB: nunca en Salida, en el proyecto ni en los commits.
- Un proyecto recuperado puede venir del editor: `prepararRecuperado` lo adapta, y lo que no
  se sepa conservar se rechaza sin cambiar nada (`leerTscn` lanza un error).
- Imágenes y sonidos: en `archivos` son bytes, no texto, y cada uno tiene su entrada en IndexedDB
  (`js/almacen.js`). `js/imagenes.js` y `js/sonidos.js` hacen en cada Play lo que haría el
  importador de Godot (`js/recursos.js` los reúne). En una escena son `{ tipo, ruta }`. Las hojas, en
  `js/vista_archivos.js`.
- Modelos: `js/modelos.js` abre un momento otro motor con `datos/conversor.gd`, que convierte el
  `.glb` en una escena, y guarda el resultado en IndexedDB por su SHA-1 (`modelo:…`, fuera del
  proyecto). En una escena, un modelo es un nodo con `instancia`, de tipo Node3D. Sale igual que
  en el editor, salvo los sufijos de nodos (`-col`, `-noimp`…) y los niveles de detalle, que no se hacen.
- Modelos por dentro: `js/por_dentro.js`. Son los «hijos editables» de Godot (`[editable path=…]`). El conversor dice qué nodos lleva (`arbol`), y con el modelo abierto
  están entre los hijos de la copia, con `dentro` y `base`; solo se escribe lo que se les cambia. Las escenas se leen de una vez, sin esperar, así que
  `prepararArboles` tiene que ir antes de abrir las de un proyecto. Un nodo que ya no está en el modelo se conserva (`falta`). `parent_id_path` y `bone_idx` no se
  guardan: mandarían sobre los nombres. Si cambia lo que da el conversor, sube el número de `PREFIJO` (`js/modelos.js`).
- Figuras básicas (`js/vista_escena.js`): las 2D son `Polygon2D` con sus puntos, porque Godot no trae
  figuras 2D; las 3D, `MeshInstance3D` con una malla de Godot, y su color está en el material de la malla.
- Controles en pantalla: `js/controles.js` pone un `VirtualJoystick` o un botón en una capa `Controles`, anclados a una esquina porque la
  pantalla del juego cambia de forma. El botón es un `TouchScreenButton` dentro de un Label: un `Button` solo hace caso al primer dedo.
  Las acciones que pulsan están en `[input]`, en `project.godot` (`js/acciones.js`; sus hojas, en `js/vista_acciones.js`).
- Colisiones automáticas (en Añadir, con una figura 3D o un modelo elegido): `js/colisiones.js`. Las figuras básicas usan la forma igual de
  Godot; las demás se calculan en un motor aparte (`datos/colisiones.gd`). La exacta va escrita en la escena, con un máximo de triángulos.
  `conMotorAparte` (`js/modelos.js`) no debe llamarse con una conversión de modelos dentro: se esperarían la una a la otra.
- Guía de la app (⋮): el texto está en `datos/guia.txt` y `js/vista_guia.js` lo dibuja. Al añadir o cambiar una función, actualiza la guía;
  su código tiene que aceptarlo Godot.
- Node3D: Godot guarda posición, giro y escala juntos en `transform`; `js/espacio.js` los traduce.
- Los `.import` de las imágenes, las fuentes y los modelos no son del proyecto: en el PC los crea el editor. Los de los sonidos
  sí, porque guardan el bucle; en el `.pck` va otro en su lugar.
- Nada que haga esperar a Play puede quedarse sin límite de tiempo (`conLimite`): en Safari,
  `img.decode()` o `CompressionStream` dejaron la app cargando para siempre.
- Sonido en iOS: el juego no suena hasta que se toca su iframe (el toque en Play no vale), y con el
  iPhone en silencio hace falta `navigator.audioSession.type = "playback"` (`js/app.js`).
- Un cambio de archivos que afecte a escenas pasa por `cambiarArchivos` (`js/app.js`).
- Inspector: `js/vista_inspector.js` dibuja, `js/propiedades.js` dice qué propiedades hay, `js/campos.js` crea el campo de cada tipo, `js/valores.js` convierte
  valores y texto, y `js/control.js` traduce posición y anclas de los Control a `offset_*`.
- Números del Inspector: `js/numeros.js` hace las cuentas (`calcular`, sin `eval`), el arrastre a los lados y la franja de signos, porque el teclado de números
  del iPhone no los tiene. Lo arrastrado se guarda al soltar: un solo paso al deshacer. `CONSTANTES` (`js/valores.js`) son `.ZERO`, `.RIGHT`…
- Tocar el nombre de una propiedad abre `js/vista_propiedad.js`: explicación, copiar y pegar (`paraPegar` decide si lo copiado vale). Las explicaciones salen del
  editor, ya en español, con `herramientas/generar_explicaciones.py`; las de un `@export`, de su comentario `##` (`comentarioDe`, en `js/exportadas.js`).
- `datosDe` (`js/vista_inspector.js`) guarda de cada fila su propiedad, cómo se lee y se pone, y si está cambiada (el botón Cambiado).
- Varios nodos a la vez: `marcados` y `marcando`, en `js/documento.js`; se marcan en Escena o en Vista. `js/varios.js` los mueve, duplica, borra, copia y pega, y hace
  una escena con uno. Copiar guarda el texto de la escena entera, para saber al pegar a qué apuntaba cada cosa (`equivale`, en `conRutas`); se olvida al cambiar de
  proyecto. En Vista, el visor mueve al elegido y los demás (`otros`) hacen el mismo camino; con una animación, unos puntos o unas casillas a medias, solo el elegido.
- Cambiar de padre sin moverse de sitio: `conSuSitio` (`js/sitio.js`) hace las cuentas en JavaScript, sin motor. De un Control solo conserva la posición, como Godot; lo
  que está en un `Container`, o lo coloca otro nodo al jugar (`PathFollow2D`, un hueso), conserva sus números.
- En el Inspector, `filaDeVarios` pide a cada nodo la fila que haría, sin dibujarla (`queFila`), y junta sus
  accesos en uno. Los campos avisan con `alCambiar(texto, suyo)`: `suyo` cambia solo la parte tocada, para que cada nodo conserve, por ejemplo, su `y`. Solo valores,
  imágenes y sonidos. El Inspector que sale en Vista y en las hojas sigue siendo de un nodo.
- Variables `@export`: `js/exportadas.js` las lee del texto del script y de los que hereda, y las describe como propiedades; `js/vista_exportadas.js` son
  las filas de escenas, nodos, archivos, listas y diccionarios. Un nodo se guarda como `NodePath` y su nombre va en `node_paths` (`otros`). `conRutas`
  (`js/animaciones.js`) corrige todos los `NodePath` al renombrar, mover o borrar nodos. Dos escenas que se cargan la una a la otra fallan
  en Godot, y a veces ni arranca: `cargadasCon` y `cruzadas` (`js/archivos.js`) lo impiden al elegir y lo avisan al jugar.
- Diccionarios: `leerPares` y `escribirPares` (`js/valores.js`) los parten en parejas, y `filaDePareja` (`js/vista_exportadas.js`) las dibuja. Solo se editan los que dicen
  de qué son. Con nodos se escriben sin tipo, como hace Godot: con él, los pierde. Al borrar un recurso que es una clave, se va la pareja (`quitarRecurso`).
- Recursos propios: archivos `.tres` de un tipo del usuario, que es un script con `class_name` y `extends Resource`. `js/propios.js` los lee, los escribe y dice
  de qué tipo es cada uno; `js/vista_recursos.js` son sus hojas. Uno abierto tiene la forma de un nodo sin hijos, con su propio `crearDocumento`: así lo dibuja
  el mismo Inspector y tiene deshacer. En una escena es `{ tipo: "Resource", ruta }`, y en una lista, `Array[…]` lleva dentro el script de su tipo. Dos que se
  cargan el uno al otro fallan en Godot: `cargadasCon` y `cruzadas` también los cuentan. Uno sin archivo es `{ tipo: "Resource", props }`, con su script en
  `props.script`, y se rellena ahí mismo (`crearRecurso`, en `js/vista_inspector.js`). En una copia de escena, el de la original se enseña, pero no se edita.
- Editor de scripts: `js/editor.js` pone un `textarea` con las letras transparentes encima del mismo texto en colores
  (`js/gdscript.js`), para conservar el cursor y la lupa de iOS. Las dos capas tienen que medir lo mismo: misma letra, renglón
  en píxeles enteros y mismo margen (iOS 26 ya no añade 3 px a los campos, como hacía antes). Se desplaza la caja que las contiene, no el `textarea`.
  Tocar un número elige su línea, y la papelera de las teclas la quita (`quitarLineas`). Deshacer es propio. La letra puede bajar de 16 px porque el `viewport` lleva `maximum-scale=1`.
- Ordenar el script (la escoba, en la pestaña Script y junto a las teclas): `js/formato.js`, sin motor. Solo toca los huecos: al acabar compara lo escrito trozo a trozo y, si algo
  cambia, no hace nada. Lo que no tenía sangría lo mete en su bloque y lo devuelve en `dudas`. Solo GDScript. Al cambiarlo, compáralo con los scripts de prueba de Godot
  (`modules/gdscript/tests/scripts`): tienen que hacer lo mismo antes y después.
- Moverse por el código: `definicion` e `indice` (`js/completar.js` y `js/completar_shader.js`) dicen dónde está escrito cada nombre, leyendo solo el texto. `saltar`
  (`js/app.js`) va y apunta desde dónde, para volver. `js/vista_guiones.js` son las pestañas, la vuelta y la hoja de funciones; las pestañas se guardan en la
  clave `abiertos`. De cada script abierto, `js/editor.js` recuerda el cursor, el desplazamiento y lo que se puede deshacer (`dejados`).
- Plegar funciones: solo cambia lo que se ve. Lo escondido se sustituye en el `textarea` por una letra de uso privado (la «ficha», U+E000 a U+F7FF) al final de
  la cabecera, y `pliegues` guarda qué hay detrás de cada una. Fuera de `js/editor.js` todo va con el texto entero (`desplegado`) y sus líneas: `lineaEntera` y
  `lineaVista` pasan de unas a otras. Las fichas no se guardan nunca. Qué se puede plegar lo dice `bloques`, de cada lenguaje.
- Buscar y reemplazar en el archivo: `js/buscador.js`. Mientras el foco está en su barra no se toca la selección del editor: en iOS, eso le quitaría el foco.
- Renombrar: `simbolo` (`js/completar.js` y `js/completar_shader.js`) dice qué es lo que hay en el cursor; `js/renombrar.js` busca sus usos en el código, las escenas y
  los `.tres`, y `js/vista_renombrar.js` los enseña antes de cambiar nada. Un uso del que no se sabe el tipo es dudoso, y decide el usuario. Si solo cambia el
  script abierto, se deshace como cualquier cambio. Los archivos se renombran aparte, con `mover`.
- Errores que se tocan: `js/panel.js` busca `res://archivo.gd:línea`. Godot lo dice después del mensaje, así que también se enlazan las líneas de antes.
- Autocompletado: `js/completar.js` deduce de qué tipo es lo que hay antes del cursor y dice qué se puede poner (y qué datos
  pide la función que se está llamando), leyendo solo el texto de los scripts y las escenas, sin motor. Si no sabe el tipo, sugiere
  lo más corriente. Lo dibuja `js/editor.js` en una franja fija sobre las teclas, que comparte con el error. El botón ƒ cambia
  esa franja por las dos filas de botones de `js/plantillas.js` (lo básico y lo ya programado; lo más usado, primero, y un color por
  tipo); al cambiar una plantilla, comprueba que Godot la acepta.
- Documentación (⋮): `documentacion`, en `js/completar.js`, da la página en español y el punto exacto de lo que hay en el cursor.
- Modo IA (⋮): `js/modo_ia.js` redacta la pregunta con el script, la escena o los errores y la copia para pegarla en `google.com/ai`,
  porque Google no deja enviarla desde fuera. Su cuadro admite 30 000 letras.
- Errores en rojo: `js/revisor.js` abre un motor sin pantalla mientras se ve la pestaña Script, y `datos/revisor.gd` le pide a Godot
  que analice el script o el shader abierto, sin ejecutar el juego. Los textos del proyecto se le escriben en cada revisión; si cambian los
  `class_name`, los recursos o `project.godot`, hay que abrir otro, porque solo los lee al arrancar. Los avisos (en amarillo) salen de una segunda pasada, sin
  errores de por medio, que los convierte un momento en errores: Godot solo los da a un depurador.
- Señales: `js/vista_senales.js` es el apartado del Inspector y `js/senales.js` lee de los scripts las
  señales y las funciones. Una conexión está en el nodo que la envía y apunta al nodo que la recibe, no a su
  ruta (`conexiones`, en `js/tscn.js`). Godot no avisa si falta la función; la app sí.
- Grupos: `js/grupos.js` y `js/vista_grupos.js`. Los propios de un nodo están en `otros.groups`; los que toma de su escena original, en `grupos`.
  Cambiarle el nombre a uno (`usosDeGrupo` y `grupoEnDatos`) usa la misma hoja que renombrar en el código.
- Autoload: `js/autoload.js` es lo único que lee y cambia la sección `[autoload]`, sin tocar lo demás; las hojas, en `js/vista_autoload.js`. El editor
  los guarda por su uid, y el de un script está en su `.gd.uid`: al recuperar de GitHub se bajan para cambiarlos por rutas, y no se guardan.
- Ajustes del proyecto: `js/configuracion.js` cambia una línea de `project.godot` sin tocar las demás, y la borra si vuelve a lo normal de Godot (el
  tamaño y la adaptación siempre se escriben); `js/vista_configuracion.js` es la hoja. Los nombres de las capas los enseña `campoBits` (`js/campos.js`).
- Jugar en horizontal: es solo CSS (`orientation: landscape`, en `css/app.css`), y solo mientras se juega con la barra de botones a la vista. Lo demás de
  la app está pensado para vertical.
- Buscar en todos los scripts: `js/vista_buscar.js`. Solo busca: el usuario sabe que no reemplaza.
- Sprite Frames: `js/fotogramas.js` lee y escribe las animaciones de un `SpriteFrames`, y `js/vista_fotogramas.js` son sus
  hojas. Es el único recurso que lleva otros dentro de una lista: su valor se guarda como una lista de trozos, unos de
  texto y otros recursos (`enlazar`, en `js/tscn.js`). Un fotograma de una hoja de sprites es un `AtlasTexture`.
- Partículas: `js/particulas.js` dice qué propiedades se enseñan de sus nodos y del `ParticleProcessMaterial`, con las reglas del editor y sin lo que el
  renderizador web no tiene. En Vista, `emitir` (`datos/visor.gd`) las pone en marcha y, debajo, sale un segundo Inspector solo con las propiedades.
- Aspecto de la interfaz: `js/estilos.js` dice qué se enseña de un `StyleBox`, un `LabelSettings` y una `FontVariation`, y en qué orden (`todas` es un solo valor
  para los cuatro lados), y `filaDeAspecto` (`js/vista_inspector.js`) los dibuja. En Vista, el botón Aspecto enseña debajo solo esas propiedades (`ver`).
- Temas: `js/temas.js` los lee, los escribe y dice qué le llega a un nodo (`valorDelTema`), buscando como Godot; `js/vista_temas.js` son sus hojas. Son `.tres` con
  propiedades como `Button/styles/normal`; abierto tiene la forma de un nodo, como un recurso propio. El del proyecto es `theme/custom`, en `project.godot`, y el
  visor lo pone en cada carga (`cargar`, en `datos/visor.gd`). En Vista, Aspecto cambia el nodo o su tema, y cada uno tiene su deshacer (`enCurso`).
- Fuentes: `js/fuentes.js`. Son binarios, como las imágenes; en el `.pck` va un `FontFile` con sus bytes. En la web Godot no puede usar las del móvil: un signo
  que falte sale como un cuadro, y por eso la app lo avisa (`faltanEn`).
- Curvas y degradados: `js/curvas.js` los lee, los escribe y calcula su valor igual que Godot; `js/vista_curvas.js` son sus hojas y sus miniaturas.
  `CurveTexture` y `GradientTexture1D` no se enseñan: se edita directamente lo que envuelven.
- Shaders: `js/shader.js` es el lenguaje (colores, plantillas y `uniformesDe`, que lee los `uniform` del texto y los describe como propiedades), y
  `js/completar_shader.js`, su autocompletado. `js/editor.js` recibe el lenguaje al abrir (`GDSCRIPT` o `SHADER`). En una escena, un shader es
  `{ tipo: "Shader", ruta }`, y sus valores, `shader_parameter/…`, van detrás: si no, Godot los descarta. `js/vista_shader.js` es su fila del Inspector.
  Los `.gdshaderinc` y los shaders guardados dentro de la escena se conservan, pero no se editan. En Vista, cada texto de shader va siempre a la misma
  ruta del visor, para que Godot no lo compile otra vez en cada carga.
- `AnimationPlayer`: `js/animaciones.js` lee y escribe las animaciones, y corrige sus rutas al renombrar, mover o borrar nodos
  (`conRutas`), como el editor. `js/animador.js` es la animación abierta y su momento, que comparten la línea de tiempo
  (`js/vista_animacion.js`) y las llaves del Inspector. Con una abierta, un arrastre en Vista pone claves y no
  toca la escena; el visor recuerda la postura normal (`reposo`) para devolverla al cerrar. Las pistas de
  Bézier y las que ponen en marcha otras animaciones se conservan, pero no se editan.
- Funciones y sonidos en una animación: `js/vista_sucesos.js` (elegirlos y sus hojas) y `js/llamadas.js` (qué pide cada función y si una llamada encaja). Son pistas
  `method` y `audio`: la ruta es solo la del nodo, y el valor de una clave se lee con `leerLlamada` y `leerClip` (`js/animaciones.js`). Dos en el mismo momento van en dos
  pistas. El visor no llama ni suena: solo avanza con `update_only`. En la web, por defecto (Sample), Godot ignora en estas pistas el volumen, los recortes y el parar.
- Buses de audio: `js/buses.js` lee y escribe `default_bus_layout.tres`, y `js/vista_buses.js` son sus hojas; un efecto abierto tiene la forma de un nodo y lo dibuja el
  Inspector. El envío de un bus se escribe siempre (`&"Master"`): vacío, Godot en la web lo conecta consigo mismo y no suena. Por defecto (Sample) los efectos no se oyen; «Que se
  oigan en el móvil» pone `general/default_playback_type.web=0`. El volumen y el silencio van en los dos casos.
- Partidas guardadas: `js/partidas.js`. Lo que el juego escribe en `user://` lo guarda Godot en otra base de IndexedDB, `/userfs`. Solo en el `.pck` de Play, `conCarpeta` le da
  una carpeta con el id del proyecto, porque la de Godot lleva su nombre; `traerLoDeAntes` copia una vez lo que hubiera en la antigua. Esa base solo la crea Godot.
- Archivos `.json`: `js/json.js` es el lenguaje para `js/editor.js` (`DATOS`) y busca sus errores en JavaScript, con las reglas de Godot (`revisarJson`): con uno abierto no hay motor.
- Pestaña Vista: `js/vista.js` abre un segundo motor en un iframe, que dibuja la escena sin scripts ni
  física, y atiende los gestos. Lo propio de cada vista está en `js/vista_2d.js` y `js/vista_3d.js`, con
  `datos/visor_2d.gd` y `datos/visor_3d.gd`, que heredan de `datos/visor.gd`. El visor calcula y aplica cada
  arrastre; al soltar, JavaScript guarda el resultado. Se llaman por funciones en `window`. Solo existe
  mientras se ve la pestaña: nunca dos motores a la vez (memoria).
- Carteles de Vista: `js/carteles.js` dice el nombre y los valores de los `@export` que llevan `#vista` detrás (y de los `Marker2D` y `Marker3D`, sin nada), también dentro
  de las copias. Para Godot es un comentario: una anotación propia, como `@vista`, daría error. Los dibuja el visor (`rotular` y `dibujar_carteles`), los vectores como flechas
  de largo fijo. `marcaEn` y `llevaExport` (`js/gdscript.js`) deciden cuándo vale; los usan también los colores y el autocompletado.
- Vista 3D: la cámara la lleva JavaScript; el visor traza un rayo contra los triángulos para saber qué se
  toca. Las mallas con huesos se hornean en su postura: sus vértices no están donde dice la malla.
  Se mueve y se gira según los ejes de la escena, y se escala según los del nodo.
- Colocar y Apoyar (vista 3D): `js/colocar.js` dice qué se puede poner (también a Añadir) y `js/vista.js` lo hace. El nodo se carga en el visor, que
  lo mide y lo pega a la superficie tocada, y se guarda ya en su sitio: un solo paso al deshacer. Las formas de colisión no cuentan como superficie.
- Ambiente: `js/ambiente.js` crea el `WorldEnvironment` con cielo y dice qué propiedades de un `Environment` se enseñan, con las mismas reglas
  que el editor y sin lo que el renderizador web no tiene. `PhysicalSkyMaterial` sale casi negro en ese renderizador también en el PC: no es un fallo.
- Puntos (`Path2D`, `Path3D`, `Line2D`, `Polygon2D`, `CollisionPolygon2D` y el contorno de `NavigationRegion2D`): `js/puntos.js` los lee, los escribe y
  los cambia; `js/vista_puntos.js` es el modo de Vista, con su panel y su barra. El visor (`editar`, `tocar_punto` y `llevar`) los dibuja y dice qué hay
  bajo el dedo. En 3D, las flechas mueven `ficha`, un nodo que está en el punto elegido (`asido`, en `datos/visor_3d.gd`). `Curve2D` no tiene `closed`: se
  cierra repitiendo el primer punto, y la app los trata como uno. Un `Polygon2D` con `uv` o huesos, hechos en el PC, solo deja mover los suyos.
- Navegación: `js/navegacion.js`. Calcular lo hace el visor (`calcular`), solo al tocar el botón y con lo que hay dentro de la región, y se guarda en la escena
  como en el editor. En 3D hay un máximo de celdas (`MAXIMO_CELDAS`), por la memoria y el tiempo.
- Tilemaps: las casillas son un `TileSet` en su archivo `.tres` (`leerTres` y `escribirTres`, en `js/tscn.js`); de los demás `.tres`, la app solo
  conserva el texto. `js/casillas.js` las lee y las crea, y `js/vista_casillas.js` son la hoja para cortar la imagen y el panel para pintar.
  Pinta el visor (`datos/visor_2d.gd`) y, al levantar el dedo, devuelve `tile_map_data` entero, en base64. Antes hay que llamar a
  `update_internals()`: si no, lo recién borrado sale como casillas vacías.
  Las formas de colisión van en la capa 0 de física, que tiene que ir antes que las fuentes en el archivo: si no, Godot las descarta.
- Las propiedades se guardan en el orden de Godot (`ordenar`): al cargar, el orden importa.
- `js/tscn.js` lee y escribe escenas. Guarda el valor de cada propiedad como texto, sin
  interpretarlo; los recursos propios (formas de colisión) son `{ tipo, props }`. Deshacer funciona guardando el texto de la escena entera.
- `js/proyecto.js` añade `project.godot` y la caché de `class_name`; `js/pck.js` empaqueta
  todo en un `.pck` (formato 4, sin cifrar).
- `datos/clases.json`, `propiedades.json` y `senales.json` salen del motor: `herramientas/generar_clases.html`
  (con el servidor en marcha, abrir `/__clases.html`). No se editan a mano.
  `shaders.json` sale del código de Godot con `herramientas/generar_shaders.py`.
  `explicaciones.json` sale del editor con `herramientas/generar_explicaciones.py`.
  `autocompletado.json` sale del editor (`--dump-extension-api`) con `herramientas/generar_autocompletado.py`, e
  `iconos.json`, del repositorio de Godot con `herramientas/generar_iconos.py`.
- `js/ejecutor.js` crea un iframe con `juego.html` por cada Play y lo destruye en Stop,
  para liberar memoria. Se comunican con `postMessage`.
- Mientras se juega: `empaquetar` añade `datos/ajustes.gd` como último Autoload, solo al `.pck` de Play (ni al proyecto ni a los tests). La barra y el
  panel están en `js/vista_ajustes.js`. `js/ajustes.js` decide dónde está escrito cada valor: en la escena de fuera, si la copia tiene el suyo, o en
  la original, y entonces cambian todas las copias. `ajustes.gd` recuerda lo puesto para los nodos que salgan después.
- Árbol del juego: `js/vista_arbol.js`, la pestaña Árbol de Ajustar, con `arbol`, `ficha`, `leer` y `asignar` (`datos/ajustes.gd`). Solo lee con el panel a la vista, y de
  un nodo, solo los apartados abiertos; `repasar` (`js/vista_ajustes.js`) espera más si leer cuesta. Lo cambiado no se guarda, como en Godot. Un objeto nunca se
  pasa con `var_to_str`, que escribe el nodo entero: lo describe `contar`.
- Elegir tocando el juego: `#tocador` tapa el juego y se queda los toques, siempre en pausa (`js/vista_ajustes.js`). `tocar` (`datos/ajustes.gd`) da todo lo que hay ahí, por
  orden, y `candidatos`, si se quiere la parte o su cuerpo. El recuadro lo dibuja el juego en cada fotograma (`senalar` y `dibujar`), en un `CanvasLayer` que no se crea
  hasta que hace falta. `a_raiz` pasa de un `SubViewport` a la pantalla. No usa física: vale para lo que no tiene colisión.
- Debajo del juego: `js/vista_mando.js` lleva las pestañas Controles y Salida, que miden lo mismo para que el juego no cambie de tamaño, y la hoja para elegir
  las acciones (clave `mandos`, por proyecto). `js/mando.js` son los dedos: lo que se ve pulsado y lo que recibe el juego salen de la misma lista (`repasar`), y
  todo lo que lo interrumpa pasa por `soltar`. Llega al juego con `pulsar` (`datos/ajustes.gd`), un `InputEventAction` por `parse_input_event`: las acciones de
  la app no tienen teclas. El joystick va por `action_press`, porque ese evento no lleva la fuerza. Tocarlo no puede quitarle el foco al iframe: Godot soltaría
  las acciones. `js/distribucion.js` calcula dónde va cada pieza, sola o colocada a mano, y aparte con el móvil derecho y girado; `js/colocador.js` es el modo
  para colocarlas. Girado, `#mando` ocupa también el sitio del juego, que se toca a través, y las columnas de los lados miden lo que ocupen las piezas.
- Mensajes en pantalla: `js/mensajes.js`. HTML sobre el iframe, sin toques, y se dibuja como mucho 10 veces por segundo. Lo que escribe el motor antes de `empieza`
  (`_init` de `ajustes.gd`) no sale. En Salida, los errores aguantan aunque un `print` en cada fotograma llene el máximo de líneas.
- `js/memoria.js`: cada textura espera a que su número esté guardado en IndexedDB.
- `js/prueba3d.js`: Test 3D (fps con objetos, sombras, media resolución y física). Sirvió para
  decidir si el 3D merecía una fase.
- `sw.js`: todo se sirve desde la caché. La versión nueva entra al cerrar y abrir la app.
- `web/motor/` no está en el repositorio: lo obtiene `herramientas/preparar_motor.py`
  (plantilla oficial `web_nothreads_debug`, con SHA-512 fijado). No modificar el motor.

## Reglas
- Todas las rutas son relativas: la app vive en una subcarpeta de `github.io`.
- Al añadir, quitar o renombrar archivos en `web/`, actualiza las listas de `web/sw.js`.
- Cachés y base de datos llevan el prefijo `phonegodot`: el origen se comparte con los
  demás repositorios del usuario.
- Sin hilos ni SharedArrayBuffer: GitHub Pages no permite COOP/COEP.
- Los campos de texto, a 16 px como mínimo (si no, Safari amplía la página; el del editor es la excepción), y respeta
  las zonas seguras del iPhone.
- Con la app instalada, iOS no dibuja en los últimos ~59 px de la pantalla: usa `height: 100%`,
  nunca `100vh`, o se cortan las pestañas (ver `medirFranja` en `js/app.js`).
- Dentro de una hoja (`dialog`, que mide lo que su contenido), nada que tenga que verse lleva `flex: 1` en vertical: en Safari vale 0 de alto
  y sale vacío; en Chrome se ve bien. Ha pasado dos veces. Usa `flex: 0 1 auto` con `min-height: 0`.
- El ejemplo se sangra con espacios: el teclado del iPhone no tiene tabulador.
- Comentarios, textos y mensajes de commit en castellano.
- El repositorio es público: ni datos personales ni el correo real en los commits.

## Comprobar y publicar
- `python herramientas/comprobar.py` antes de cada commit (también lo hace Actions).
- `python herramientas/servidor.py 8060` sirve la app; antes hace falta el motor.
- Un push a `main` publica (`.github/workflows/publicar.yml`).
- En una sesión en la nube, trabaja en una rama y deja la PR lista para que el usuario
  la fusione desde el móvil. Explica qué cambia y cómo probarlo en el iPhone, y di
  claramente qué no se ha podido probar: Safari de iOS nunca se prueba aquí.
