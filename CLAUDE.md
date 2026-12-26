# PhoneGodot

PWA estática para GitHub Pages que ejecuta el motor web oficial de Godot 4.8 con
un script editado en un iPhone 15 (Safari, instalada en la pantalla de inicio).
El usuario no tiene Mac y a veces solo tiene el móvil.

## Alcance
Esta fase es SOLO una prueba técnica: editor de texto, Play/Stop, panel de errores
y `print()`, guardado en IndexedDB y test de memoria. A largo plazo será un editor
con árbol de nodos, inspector, etc.: NO lo construyas ni añadas funciones no pedidas.
Si algo no es viable, dilo en vez de simularlo.

## Cómo funciona
- `web/` es lo que se publica. HTML, CSS y JavaScript sin dependencias ni compilación.
- `js/app.js` coordina la interfaz. `js/proyecto.js` define `project.godot`, la escena
  y el script; `js/pck.js` los empaqueta en un `.pck` (formato 4, sin cifrar).
- `js/ejecutor.js` crea un iframe con `juego.html` por cada Play y lo destruye en Stop,
  para liberar memoria. Se comunican con `postMessage`.
- `js/memoria.js`: cada textura espera a que su número esté guardado en IndexedDB.
- `sw.js`: todo se sirve desde la caché. La versión nueva entra al cerrar y abrir la app.
- `web/motor/` no está en el repositorio: lo obtiene `herramientas/preparar_motor.py`
  (plantilla oficial `web_nothreads_debug`, con SHA-512 fijado). No modificar el motor.

## Reglas
- Todas las rutas son relativas: la app vive en una subcarpeta de `github.io`.
- Al añadir, quitar o renombrar archivos en `web/`, actualiza las listas de `web/sw.js`.
- Cachés y base de datos llevan el prefijo `phonegodot`: el origen se comparte con los
  demás repositorios del usuario.
- Sin hilos ni SharedArrayBuffer: GitHub Pages no permite COOP/COEP.
- Los campos de texto, a 16 px como mínimo (si no, Safari amplía la página), y respeta
  las zonas seguras del iPhone.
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
