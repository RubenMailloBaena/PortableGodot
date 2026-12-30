// Lo que el juego guarda en user://. Lo escribe Godot en su propia base de IndexedDB, "/userfs", una entrada por archivo. Por defecto va
// en una carpeta con el nombre del proyecto y se perdería al cambiarlo: por eso, solo en Play, cada proyecto usa una con su identificador.
import { conAjuste } from "./configuracion.js";
import { comillas } from "./tscn.js";

const BASE = "/userfs";
const ALMACEN = "FILE_DATA";
const TODAS = "PhoneGodot";
const nombreDeCarpeta = (id) => `${TODAS}/${id || "primero"}`;
const carpetaDe = (id) => `${BASE}/${nombreDeCarpeta(id)}`;
/** La que usaba antes la app, y Godot si no se le dice otra. */
const deAntes = (nombre) => `${BASE}/godot/app_userdata/${nombre.trim().replace(/[:*?"<>|/\\]/g, "-").replace(/\.+$/, "")}`;
const DEL_MOTOR = /^(shader_cache|logs|vulkan|\.recovery_mode_lock)(\/|$)/; // No son del juego.

/** Lo que cambia en project.godot, solo en el .pck. */
export const conCarpeta = (proyecto, id) => conAjuste(conAjuste(proyecto, "application", "config/use_custom_user_dir", "true"),
  "application", "config/custom_user_dir_name", comillas(nombreDeCarpeta(id)));

const esperar = (p) => new Promise((resolver, rechazar) => { p.onsuccess = () => resolver(p.result); p.onerror = () => rechazar(p.error); });

/** Hace algo con la base de Godot. Si aún no existe, no la crea: devuelve undefined. */
async function conBase(modo, accion) {
  const base = await new Promise((resolver, rechazar) => {
    const p = indexedDB.open(BASE);
    p.onupgradeneeded = () => p.transaction.abort(); // La tiene que crear Godot, a su manera.
    p.onsuccess = () => resolver(p.result);
    p.onerror = (e) => { e.preventDefault(); if (p.error?.name === "AbortError") resolver(null); else rechazar(p.error); };
    p.onblocked = () => rechazar(new Error("La base está ocupada."));
  });
  if (!base) return undefined;
  try {
    if (!base.objectStoreNames.contains(ALMACEN)) return undefined;
    const t = base.transaction(ALMACEN, modo);
    const acabada = new Promise((resolver, rechazar) => { t.oncomplete = resolver; t.onerror = t.onabort = () => rechazar(t.error); });
    const [resultado] = await Promise.all([accion(t.objectStore(ALMACEN)), acabada]);
    return resultado;
  } finally {
    base.close();
  }
}

const dentroDe = (carpeta) => IDBKeyRange.bound(`${carpeta}/`, `${carpeta}/\uffff`);

/** Antes del primer Play con su propia carpeta, trae lo que el proyecto ya tuviera guardado con su nombre. */
export const traerLoDeAntes = (id, nombre) => conBase("readwrite", async (a) => {
  const [suya, antes] = [carpetaDe(id), deAntes(nombre)];
  if (await esperar(a.getKey(suya)) || !await esperar(a.getKey(antes))) return; // Ya se hizo, o no hay nada.
  const [claves, valores] = await Promise.all([esperar(a.getAllKeys(dentroDe(antes))), esperar(a.getAll(dentroDe(antes)))]);
  const carpeta = await esperar(a.get(antes));
  a.put(carpeta, `${BASE}/${TODAS}`);
  a.put(carpeta, suya);
  claves.forEach((clave, i) => a.put(valores[i], suya + clave.slice(antes.length)));
});

/** Los archivos que ha guardado el juego: [{ ruta (sin user://), bytes, fecha }]. */
export const leerPartida = async (id) => await conBase("readonly", async (a) => {
  const carpeta = carpetaDe(id);
  const [claves, valores] = await Promise.all([esperar(a.getAllKeys(dentroDe(carpeta))), esperar(a.getAll(dentroDe(carpeta)))]);
  return claves.map((clave, i) => ({ ruta: clave.slice(carpeta.length + 1), bytes: valores[i].contents, fecha: valores[i].timestamp }))
    .filter((f) => f.bytes && !DEL_MOTOR.test(f.ruta));
}) ?? [];

/** Borra un archivo o, sin decir cuál, todos. La carpeta se queda: así no vuelve lo de antes. */
export const borrarPartida = (id, ruta) => conBase("readwrite", (a) =>
  esperar(a.delete(ruta === undefined ? dentroDe(carpetaDe(id)) : `${carpetaDe(id)}/${ruta}`)));

/** Al borrar el proyecto. */
export const olvidarPartida = (id) => conBase("readwrite", (a) => {
  a.delete(dentroDe(carpetaDe(id)));
  return esperar(a.delete(carpetaDe(id)));
});
