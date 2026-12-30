# PhoneGodot

Editor táctil para hacer juegos 2D y 3D pequeños con Godot 4.8 desde el iPhone, en
construcción. De momento tiene varias escenas, árbol de nodos, imágenes, animaciones (fotograma a fotograma y con línea de tiempo), partículas con curvas y degradados, estilos, fuentes y temas para la interfaz, shaders, sonidos, modelos 3D (también por dentro, para colgar algo de un hueso), colisiones automáticas, niveles 2D con casillas (tilemaps), cielo y niebla, caminos y polígonos dibujados con el dedo, navegación, joystick y botones en pantalla, guía de uso, vista 2D y 3D, inspector (también con tus variables `@export`: escenas, nodos, listas, recursos propios…), editor de scripts con colores, autocompletado, errores señalados y búsqueda, grupos, Autoload, ajustes del proyecto, juego en horizontal, Play, pausa y ajuste de valores con el juego en marcha, salida de
errores, varios proyectos y copia en GitHub.
Es una PWA estática, sin backend. Proyecto personal, sin relación oficial con Godot Engine.

## Publicarla (una sola vez)

1. En GitHub, crea un repositorio **público y vacío** (sin README ni licencia).
2. En el repositorio: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Sube la rama `main`. La pestaña **Actions** muestra el progreso. La primera vez
   tarda más, porque descarga 1,35 GB de plantillas oficiales; después no.
4. La dirección será `https://USUARIO.github.io/REPOSITORIO/`.

Si subiste el código antes del paso 2, la publicación habrá fallado: entra en
**Actions → Publicar en GitHub Pages → Run workflow**.

## Instalarla en el iPhone

1. Abre la dirección en **Safari**.
2. **Compartir → Añadir a pantalla de inicio**. Si aparece «Abrir como app web», déjalo activado.
3. Abre la app **desde su icono, con conexión**, y espera a leer abajo «Lista para
   usar sin conexión». Hace falta porque la app instalada no comparte datos con Safari.

## Pruebas en el iPhone

| | Qué hacer | Correcto si |
|---|---|---|
| 1 | Cambia `velocidad = 300.0` por `1200.0` y pulsa Play | El cuadrado va 4 veces más rápido |
| 2 | Repite 20 veces: cambia la velocidad, Play, Stop | La app no se cierra ni se recarga |
| 3 | Borra un paréntesis y pulsa Play | El panel muestra el error en rojo con su línea |
| 4 | Cierra la app del todo y ábrela | El script sigue como lo dejaste |
| 5 | Modo avión con el wifi apagado; cierra la app, ábrela y pulsa Play | Funciona |
| 6 | Pulsa «Test de memoria» y espera | Si la página se cierra, al abrirla indica cuántas texturas llevaba |

Haz la prueba 6 la última. Apunta el número y si hubo cierre o el mensaje
«sin memoria gráfica».

## Actualizarla desde el móvil, sin PC

Se usa una sesión de Claude Code en la nube, que trabaja sobre este repositorio.

Preparación, mejor desde el PC y una sola vez:

1. Entra en [claude.ai/code](https://claude.ai/code) y conecta tu cuenta de GitHub.
2. Instala la [app de Claude en GitHub](https://github.com/apps/claude/installations/new)
   y dale acceso **solo a este repositorio**.

Cada vez que quieras un cambio, desde el iPhone:

1. En la app de Claude, entra en **Code**, elige este repositorio y pide el cambio.
2. Cuando termine, pulsa **Create PR** en la tarjeta de cambios.
3. En GitHub (app o web), revisa la PR y pulsa **Merge**. Al llegar a `main` se publica sola.
4. Abre PhoneGodot. Cuando avise de que hay una versión nueva, ciérrala del todo y ábrela.

Para deshacer un cambio: en la PR ya fusionada, pulsa **Revert** y fusiona la PR que se crea.

## Desarrollo en el PC

Necesita Python 3.11 o posterior.

```powershell
python herramientas/preparar_motor.py
python herramientas/servidor.py 8060
```

## Licencias

- Godot Engine y los iconos de su editor: licencia MIT, en `web/licencias/`.
- Explicaciones de las propiedades (`web/datos/explicaciones.json`): de la documentación de Godot, © Juan Linietsky, Ariel Manzur y colaboradores de Godot, CC BY 3.0.
- Logo de Godot: © 2017 Andrea Calabró, CC BY 4.0, en `web/licencias/`.
