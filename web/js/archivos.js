// Operaciones sobre los archivos del proyecto (ruta → texto, o bytes en imágenes y sonidos) y las relaciones entre ellos.
import { conRutaNueva, conRutas, leerAutoload } from "./autoload.js";
import { casillasDe, quitarFuentes } from "./casillas.js";
import { limpiarNombre, recorrer, quitar } from "./escena.js";
import { quitarImagen } from "./fotogramas.js";
import { gruposDe } from "./grupos.js";
import { esModelo } from "./modelos.js";
import { esBinario } from "./recursos.js";
import { esAjusteDeSonido } from "./sonidos.js";
import { escribirTres, escribirTscn, leerTres, leerTscn } from "./tscn.js";

const PROYECTO = "project.godot";
const rutas = (archivos, extension) => Object.keys(archivos).filter((r) => r.endsWith(extension)).sort();
export const escenasDe = (archivos) => rutas(archivos, ".tscn");
export const guionesDe = (archivos) => rutas(archivos, ".gd");

/** Ruta sin usar: "enemigo.tscn", "enemigo_2.tscn"... */
export function rutaLibre(archivos, base, extension) {
  let ruta = base + extension;
  for (let n = 2; ruta in archivos; n++) ruta = `${base}_${n}${extension}`;
  return ruta;
}

// ---------- Escena principal ----------

const PRINCIPAL = /^run\/main_scene="res:\/\/(.*)"$/m;
export const principalDe = (archivos) => archivos[PROYECTO].match(PRINCIPAL)?.[1];
export function ponerPrincipal(archivos, ruta) {
  archivos[PROYECTO] = archivos[PROYECTO].replace(PRINCIPAL, () => `run/main_scene="res://${ruta}"`);
}

// ---------- Escenas dentro de escenas ----------

/** Lee una escena. A cada copia de otra escena le pone lo que toma de la original. */
export const abrirEscena = (archivos, ruta, texto = archivos[ruta], vistas = []) =>
  leerTscn(texto, (otra) => original(archivos, otra, [...vistas, ruta]));

/** Lo que una copia toma de la raíz de su escena original. */
export function original(archivos, ruta, vistas = []) {
  if (!archivos[ruta]) throw new Error(`Falta ${ruta}`);
  if (vistas.includes(ruta)) throw new Error(`La escena ${ruta} se contiene a sí misma`);
  // Un modelo es una escena que hace Godot al importarlo: un Node3D con el nombre del archivo.
  if (esModelo(ruta)) return { nombre: limpiarNombre(ruta.replace(/^.*\/|\.\w+$/g, "")), tipo: "Node3D", base: {}, guion: null, grupos: [] };
  const raiz = abrirEscena(archivos, ruta, undefined, vistas);
  return {
    nombre: raiz.nombre,
    tipo: raiz.tipo,
    base: { ...raiz.base, ...raiz.props },
    guion: raiz.script ?? raiz.guion ?? null,
    grupos: gruposDe(raiz),
  };
}

/** Rutas de las escenas que usa una escena, directa o indirectamente, con ella misma. */
export function dependencias(archivos, ruta, raiz = abrirEscena(archivos, ruta), halladas = new Set()) {
  halladas.add(ruta);
  for (const { nodo } of recorrer(raiz)) {
    if (nodo.instancia && !esModelo(nodo.instancia) && !halladas.has(nodo.instancia)) {
      dependencias(archivos, nodo.instancia, undefined, halladas);
    }
  }
  return halladas;
}

/** Quién usa un archivo: escenas y casillas que lo tienen dentro, scripts que lo nombran y los nombres que tiene como Autoload. */
export function usosDe(archivos, ruta) {
  const clase = ruta.endsWith(".gd") && archivos[ruta].match(/^class_name\s+(\w+)/m)?.[1];
  const nombra = (texto) => texto.includes(`"res://${ruta}"`) || (clase && new RegExp(`\\b${clase}\\b`).test(texto));
  const lleva = (r) => r !== ruta && archivos[r].includes(` path="res://${ruta}"`);
  return {
    escenas: escenasDe(archivos).filter(lleva),
    casillas: casillasDe(archivos).filter(lleva),
    guiones: guionesDe(archivos).filter((r) => r !== ruta && nombra(archivos[r])),
    globales: leerAutoload(archivos[PROYECTO]).filter((a) => a.ruta === ruta).map((a) => a.nombre),
  };
}

/** Quita una imagen o un sonido de un nodo o recurso, y de los recursos que lleva dentro. */
function quitarRecurso(objeto, ruta) {
  if (objeto.tipo === "SpriteFrames") return quitarImagen(objeto, ruta);
  if (objeto.tipo === "TileSet" && objeto.props) return quitarFuentes(objeto, ruta);
  for (const [clave, valor] of Object.entries(objeto.props)) {
    if (Array.isArray(valor)) { // Una animación que cambia la imagen: esa clave se queda sin ella.
      objeto.props[clave] = valor.map((t) => (t.ruta === ruta ? "null" : t));
      for (const t of valor) if (t.props) quitarRecurso(t, ruta);
    } else if (valor.ruta === ruta) delete objeto.props[clave];
    else if (valor.props) quitarRecurso(valor, ruta);
  }
}

/** Borra un archivo y lo quita de las escenas y las casillas que lo usan. */
export function borrarArchivo(archivos, ruta) {
  const { escenas, casillas } = usosDe(archivos, ruta);
  for (const r of casillas) {
    const recurso = leerTres(archivos[r]);
    quitarFuentes(recurso, ruta);
    archivos[r] = escribirTres(recurso);
  }
  const abiertas = escenas.map((r) => [r, abrirEscena(archivos, r)]); // Antes de que falte.
  for (const [r, raiz] of abiertas) {
    for (const { nodo } of [...recorrer(raiz)]) {
      if (nodo.script === ruta) nodo.script = null;
      quitarRecurso(nodo, ruta);
      if (nodo.instancia === ruta && nodo !== raiz) quitar(raiz, nodo);
    }
    archivos[r] = escribirTscn(raiz);
  }
  archivos[PROYECTO] = conRutaNueva(archivos[PROYECTO], ruta, null);
  delete archivos[ruta];
  delete archivos[`${ruta}.import`];
}

/** Cambia el nombre de un archivo que no es un script y lo corrige en las escenas y las casillas que lo usan. */
export function renombrarArchivo(archivos, ruta, nueva) {
  const { escenas, casillas } = usosDe(archivos, ruta);
  for (const r of [...escenas, ...casillas]) {
    archivos[r] = archivos[r].replaceAll(` path="res://${ruta}"`, () => ` path="res://${nueva}"`);
  }
  if (principalDe(archivos) === ruta) ponerPrincipal(archivos, nueva);
  archivos[PROYECTO] = conRutaNueva(archivos[PROYECTO], ruta, nueva);
  archivos[nueva] = archivos[ruta];
  delete archivos[ruta];
  const ajustes = archivos[`${ruta}.import`];
  if (ajustes) { // Se conservan las opciones; las rutas las vuelve a escribir el editor.
    archivos[`${nueva}.import`] = ajustes.replace(/^path=.*\n/m, "").replace(/^\[deps\][^]*?(?=^\[)/m, "");
    delete archivos[`${ruta}.import`];
  }
}

// ---------- Proyectos que vienen de fuera ----------

/** Archivos que la app entiende. Los demás se quedan en GitHub. */
export const esDelProyecto = (ruta) =>
  ruta === "project.godot" || ((/\.(tscn|gd|tres)$/.test(ruta) || esBinario(ruta) || esAjusteDeSonido(ruta)) && !ruta.split("/").some((p) => p.startsWith(".")));

/** ¿Hacen falta los `.gd.uid` para saber qué scripts son sus Autoload? */
export const nombraPorUid = (proyecto) => leerAutoload(proyecto).some((a) => a.ruta.startsWith("uid:"));

/** Adapta un proyecto guardado con el editor de Godot y comprueba que se puede abrir. Puede llevar los `.gd.uid`, que no se quedan.
 *  Devuelve { proyecto, problemas: frases }. */
export function prepararRecuperado(archivos) {
  const proyecto = Object.fromEntries(Object.entries(archivos).map(([r, t]) =>
    [r, typeof t === "string" ? t.replaceAll("\r\n", "\n") : t]));
  const problemas = [];
  // El editor nombra la escena principal y los Autoload por su uid.
  const porUid = new Map(escenasDe(proyecto).map((r) => [proyecto[r].match(/^\[gd_scene[^\]]*? uid="([^"]*)"/)?.[1], r]));
  for (const r of rutas(proyecto, ".gd.uid")) {
    porUid.set(proyecto[r].trim(), r.slice(0, -4));
    delete proyecto[r];
  }
  const uid = proyecto[PROYECTO].match(/^run\/main_scene="(uid:.*)"$/m)?.[1];
  if (porUid.has(uid)) proyecto[PROYECTO] = proyecto[PROYECTO].replace(`"${uid}"`, () => `"res://${porUid.get(uid)}"`);
  proyecto[PROYECTO] = conRutas(proyecto[PROYECTO], (u) => porUid.get(u));
  if (!proyecto[principalDe(proyecto)]) problemas.push("El proyecto no tiene escena principal.");
  for (const r of [...escenasDe(proyecto), ...casillasDe(proyecto)]) {
    try {
      if (r.endsWith(".tscn")) abrirEscena(proyecto, r); // Unas casillas que no se sepan leer se conservan igual.
      const faltan = [...proyecto[r].matchAll(/^\[ext_resource .*? path="res:\/\/([^"]+)"/gm)].filter(([, usado]) => !(usado in proyecto));
      if (faltan.length) problemas.push(`${r}: usa ${faltan.map(([, usado]) => usado).join(", ")}, que no está o no se admite.`);
    } catch (e) {
      problemas.push(`${r}: ${e.message}.`);
    }
  }
  return { proyecto, problemas };
}

/** Tamaño de la pantalla del juego. Si no está escrito, es el que usa Godot. */
export function pantallaDe(archivos) {
  const leer = (nombre, defecto) =>
    Number(archivos[PROYECTO].match(new RegExp(`^window/size/viewport_${nombre}=(\\d+)$`, "m"))?.[1] ?? defecto);
  return { ancho: leer("width", 1152), alto: leer("height", 648) };
}
