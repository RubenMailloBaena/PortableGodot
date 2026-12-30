// Los proyectos que hay en la app: la lista, cuál está abierto, y crear, duplicar, renombrar y borrar.
// Solo está en memoria el abierto. Cómo se guardan, en almacen.js; la hoja, en vista_proyectos.js.
import * as almacen from "./almacen.js";
import { abrirEscena, principalDe } from "./archivos.js";
import { prepararArboles } from "./modelos.js";
import { olvidarPartida } from "./partidas.js";
import { actualizarProyecto, archivosIniciales, conNombre, nombreDe } from "./proyecto.js";

const PROJECT = "project.godot";

/** Lee el proyecto que estaba abierto. Devuelve lo que necesita `crearProyectos`.
 *  @param {() => Promise<object>} iniciales los archivos del primero, si todavía no hay ninguno */
export async function leerAbierto(iniciales) {
  const indice = await almacen.leer("proyectos");
  // Si faltara el que estaba abierto, vale otro: siempre hay que poder entrar en la app.
  const orden = indice ? [indice.actual, ...indice.lista.map((p) => p.id)] : [""];
  let leido;
  for (const id of orden) {
    leido = await almacen.leerProyecto(id);
    if (leido.archivos) break;
  }
  const archivos = actualizarProyecto(leido.archivos ?? await iniciales());
  await prepararArboles(archivos);
  almacen.ponerAbierto(leido);
  const nombre = nombreDe(archivos[PROJECT]); // Manda este: la app pudo cerrarse justo al cambiarlo.
  const lista = indice?.lista.map((p) => (p.id === leido.id ? { ...p, nombre } : p)) ?? [{ id: leido.id, nombre, usado: Date.now() }];
  return { archivos, indice: { actual: leido.id, lista } };
}

/**
 * @param {Record<string, string | Uint8Array>} archivos los del proyecto abierto; el objeto no cambia nunca, solo lo que lleva
 * @param {{ actual: string, lista: { id: string, nombre: string, usado: number }[] }} indice
 * @param {{ acabarDeGuardar: () => Promise<void>, guardar: () => Promise<void>, sustituir: (nuevos: object) => Promise<void>, sinVista: (hacer: () => Promise<void>) => Promise<void>, alCambiar: () => void }} app
 */
export function crearProyectos(archivos, indice, app) {
  const buscar = (id) => indice.lista.find((p) => p.id === id);
  const con = (id, cambios) => ({ ...indice, lista: indice.lista.map((p) => (p.id === id ? { ...p, ...cambios } : p)) });
  const poner = (nuevo) => { indice = nuevo; app.alCambiar(); };

  function nombreLibre(nombre, salvo) {
    const base = nombre.trim().replace(/\s+/g, " ").slice(0, 60) || "Juego";
    const usados = indice.lista.filter((p) => p.id !== salvo).map((p) => p.nombre.toLowerCase());
    let libre = base;
    for (let n = 2; usados.includes(libre.toLowerCase()); n++) libre = `${base.replace(/ \d+$/, "")} ${n}`;
    return libre;
  }

  /** Lo que hay guardado de un proyecto, o lo que hay ahora si es el abierto. */
  async function leer(id) {
    if (id === indice.actual) return { ...archivos };
    const leido = (await almacen.leerProyecto(id)).archivos;
    if (!leido) throw new Error("No se encuentran sus archivos.");
    return leido;
  }

  async function abrir(id) {
    if (id === indice.actual) return;
    const leido = await almacen.leerProyecto(id);
    if (!leido.archivos) throw new Error("No se encuentran sus archivos.");
    const nuevos = actualizarProyecto(leido.archivos);
    await prepararArboles(nuevos, app.sinVista);
    abrirEscena(nuevos, principalDe(nuevos)); // Si no se puede leer, falla aquí y sigue abierto el de antes.
    await app.acabarDeGuardar();
    // Desde aquí, de una vez: ningún cambio del proyecto de antes puede acabar guardado en este.
    almacen.ponerAbierto(leido);
    poner({ ...con(id, { usado: Date.now() }), actual: id });
    await Promise.all([app.sustituir(nuevos), almacen.guardar("proyectos", indice)]);
  }

  async function crear(nombre, contenido) {
    const libre = nombreLibre(nombre);
    const id = Date.now().toString(36);
    const nuevos = { ...contenido, [PROJECT]: conNombre(contenido[PROJECT], libre) };
    const nuevo = { ...indice, lista: [...indice.lista, { id, nombre: libre, usado: Date.now() }] };
    await almacen.escribirProyecto(id, nuevos, nuevo);
    poner(nuevo);
    await abrir(id);
    return id;
  }

  return {
    /** Antes de abrir escenas que no son del proyecto abierto. */
    prepararArboles: (nuevos) => prepararArboles(nuevos, app.sinVista),
    get actual() { return buscar(indice.actual); },
    /** El último usado, primero. */
    get lista() { return [...indice.lista].sort((a, b) => (b.id === indice.actual) - (a.id === indice.actual) || b.usado - a.usado); },
    leer, abrir, crear,
    /** @param {"Node2D" | "Node3D"} tipo de su primera escena, que solo tiene la raíz */
    crearVacio: (nombre, tipo) => crear(nombre, archivosIniciales(null, tipo)),
    duplicar: async (id, nombre) => crear(nombre, await leer(id)),
    nombreLibre,
    async renombrar(id, nombre) {
      const libre = nombreLibre(nombre, id);
      const nuevo = con(id, { nombre: libre });
      if (id === indice.actual) {
        archivos[PROJECT] = conNombre(archivos[PROJECT], libre);
        await Promise.all([app.guardar(), almacen.guardar("proyectos", nuevo)]);
      } else {
        const suyos = await leer(id);
        await almacen.escribirProyecto(id, { ...suyos, [PROJECT]: conNombre(suyos[PROJECT], libre) }, nuevo);
      }
      poner(nuevo);
    },
    /** Cambia todo lo que lleva un proyecto por otra cosa, y lo abre. */
    async sustituir(id, nuevos) {
      const nuevo = con(id, { nombre: nombreLibre(nombreDe(nuevos[PROJECT]), id) });
      if (id === indice.actual) {
        poner(nuevo);
        await Promise.all([app.sustituir(nuevos), almacen.guardar("proyectos", nuevo)]);
      } else {
        await almacen.escribirProyecto(id, nuevos, nuevo);
        poner(nuevo);
        await abrir(id);
      }
    },
    /** El último no se puede borrar: siempre hay uno abierto. */
    async borrar(id) {
      if (indice.lista.length < 2) return;
      if (id === indice.actual) await abrir(this.lista[1].id);
      const nuevo = { ...indice, lista: indice.lista.filter((p) => p.id !== id) };
      await almacen.borrarProyecto(id, nuevo);
      poner(nuevo);
      await olvidarPartida(id).catch(() => {}); // Si no se pudiera, solo ocuparía sitio.
    },
  };
}
