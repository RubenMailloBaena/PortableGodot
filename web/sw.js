// Service worker: descarga todo en la primera visita y después sirve siempre
// desde la caché, haya o no conexión.
//
// La versión de CACHE_APP la pone GitHub Actions con el commit (y servidor.py, en local,
// con la fecha de los archivos). Al cambiar, el navegador instala la versión
// nueva, que entra en uso cuando se cierra y se vuelve a abrir la app.

// El prefijo importa: en GitHub Pages todos tus repositorios comparten cachés.
const PREFIJO = "phonegodot-";
const CACHE_APP = PREFIJO + "app-__VERSION__";
// El motor va aparte para no volver a bajar 32 MB con cada cambio de la app.
const CACHE_MOTOR = PREFIJO + "motor-4.8-stable";

const APP = [
  "index.html",
  "juego.html",
  "manifest.webmanifest",
  "css/app.css",
  "datos/ajustes.gd",
  "datos/autocompletado.json",
  "datos/clases.json",
  "datos/guia.txt",
  "datos/iconos.json",
  "datos/propiedades.json",
  "datos/senales.json",
  "datos/shaders.json",
  "datos/colisiones.gd",
  "datos/conversor.gd",
  "datos/explicaciones.json",
  "datos/revisor.gd",
  "datos/visor.gd",
  "datos/visor_2d.gd",
  "datos/visor_3d.gd",
  "js/acciones.js",
  "js/ajustes.js",
  "js/almacen.js",
  "js/ambiente.js",
  "js/animaciones.js",
  "js/animador.js",
  "js/app.js",
  "js/archivos.js",
  "js/autoload.js",
  "js/buscador.js",
  "js/bytes.js",
  "js/buses.js",
  "js/campos.js",
  "js/carteles.js",
  "js/clases.js",
  "js/carpetas.js",
  "js/casillas.js",
  "js/colisiones.js",
  "js/colocador.js",
  "js/colocar.js",
  "js/completar.js",
  "js/completar_shader.js",
  "js/configuracion.js",
  "js/control.js",
  "js/controles.js",
  "js/curvas.js",
  "js/distribucion.js",
  "js/documento.js",
  "js/editor.js",
  "js/ejecutor.js",
  "js/escena.js",
  "js/espacio.js",
  "js/exportadas.js",
  "js/explicaciones.js",
  "js/formato.js",
  "js/fotogramas.js",
  "js/gdscript.js",
  "js/github.js",
  "js/grupos.js",
  "js/hojas.js",
  "js/json.js",
  "js/imagenes.js",
  "js/llamadas.js",
  "js/mando.js",
  "js/memoria.js",
  "js/mensajes.js",
  "js/modelos.js",
  "js/modo_ia.js",
  "js/numeros.js",
  "js/panel.js",
  "js/partidas.js",
  "js/navegacion.js",
  "js/particulas.js",
  "js/pck.js",
  "js/plantillas.js",
  "js/por_dentro.js",
  "js/propiedades.js",
  "js/proyecto.js",
  "js/proyectos.js",
  "js/propios.js",
  "js/puntos.js",
  "js/prueba3d.js",
  "js/recursos.js",
  "js/temas.js",
  "js/renombrar.js",
  "js/revisor.js",
  "js/senales.js",
  "js/shader.js",
  "js/sitio.js",
  "js/sonidos.js",
  "js/fuentes.js",
  "js/estilos.js",
  "js/tscn.js",
  "js/valores.js",
  "js/varios.js",
  "js/vista.js",
  "js/vista_2d.js",
  "js/vista_3d.js",
  "js/vista_ajustes.js",
  "js/vista_animacion.js",
  "js/vista_acciones.js",
  "js/vista_archivos.js",
  "js/vista_arbol.js",
  "js/vista_autoload.js",
  "js/vista_buses.js",
  "js/vista_buscar.js",
  "js/vista_casillas.js",
  "js/vista_puntos.js",
  "js/vista_recursos.js",
  "js/vista_renombrar.js",
  "js/vista_configuracion.js",
  "js/vista_copia.js",
  "js/vista_curvas.js",
  "js/vista_escena.js",
  "js/vista_explorador.js",
  "js/vista_exportadas.js",
  "js/vista_fotogramas.js",
  "js/vista_grupos.js",
  "js/vista_guia.js",
  "js/vista_guiones.js",
  "js/vista_mando.js",
  "js/vista_inspector.js",
  "js/vista_json.js",
  "js/vista_partidas.js",
  "js/vista_propiedad.js",
  "js/vista_proyectos.js",
  "js/vista_senales.js",
  "js/vista_shader.js",
  "js/vista_sucesos.js",
  "js/vista_temas.js",
  "iconos/180.png",
  "iconos/192.png",
  "iconos/godot.svg",
];
const MOTOR = [
  "motor/godot.js",
  "motor/godot.wasm",
  "motor/godot.audio.worklet.js",
  "motor/godot.audio.position.worklet.js",
];

self.addEventListener("install", (e) => e.waitUntil((async () => {
  const app = await caches.open(CACHE_APP);
  // "reload" evita mezclar archivos nuevos con otros antiguos de la caché HTTP.
  await app.addAll(APP.map((ruta) => new Request(ruta, { cache: "reload" })));
  const motor = await caches.open(CACHE_MOTOR);
  for (const ruta of MOTOR) {
    if (!await motor.match(ruta)) await motor.add(new Request(ruta, { cache: "reload" }));
  }
})()));

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const nombre of await caches.keys()) {
    if (nombre.startsWith(PREFIJO) && nombre !== CACHE_APP && nombre !== CACHE_MOTOR) {
      await caches.delete(nombre);
    }
  }
  await self.clients.claim();
})()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || !url.href.startsWith(self.registration.scope)) return;
  const limpia = url.origin + url.pathname; // Sin parámetros.
  const ruta = limpia === self.registration.scope ? "index.html" : limpia;
  e.respondWith((async () => {
    for (const nombre of [CACHE_APP, CACHE_MOTOR]) {
      const guardada = await (await caches.open(nombre)).match(ruta);
      if (guardada) return guardada;
    }
    return fetch(e.request);
  })());
});
