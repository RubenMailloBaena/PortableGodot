// Operaciones sobre los archivos del proyecto (ruta → texto, o bytes en imágenes y sonidos) y las relaciones entre ellos.
import { conRutas as conNodos } from "./animaciones.js";
import { conRutaNueva, conRutas, leerAutoload } from "./autoload.js";
import { casillasDe, quitarFuentes } from "./casillas.js";
import { conAjuste, leerAjuste } from "./configuracion.js";
import { limpiarNombre, recorrer, quitar } from "./escena.js";
import { quitarImagen } from "./fotogramas.js";
import { gruposDe } from "./grupos.js";
import { arbolDe, esModelo } from "./modelos.js";
import { esBinario } from "./recursos.js";
import { esAjusteDeSonido } from "./sonidos.js";
import { escribirTres, escribirTscn, leerTres, leerTscn } from "./tscn.js";
import { leerPares, sinPares } from "./valores.js";

const PROYECTO = "project.godot";
const rutas = (archivos, extension) => Object.keys(archivos).filter((r) => r.endsWith(extension)).sort();
export const escenasDe = (archivos) => rutas(archivos, ".tscn");
export const guionesDe = (archivos) => rutas(archivos, ".gd");
/** Los recursos propios (ver js/propios.js). */
export const recursosDe = (archivos) => rutas(archivos, ".tres").filter((r) => archivos[r].startsWith('[gd_resource type="Resource"'));

/** Los temas (ver js/temas.js), y los estilos y ajustes de texto que solo se pueden guardar en un archivo desde el PC. */
export const temasDe = (archivos) => rutas(archivos, ".tres").filter((r) => archivos[r].startsWith('[gd_resource type="Theme"'));
const aspectosDe = (archivos) => rutas(archivos, ".tres").filter((r) => /^\[gd_resource type="(Theme|StyleBox\w+|LabelSettings|FontVariation)"/.test(archivos[r]));
const EN_TODO = ["gui", "theme/custom"]; // El tema del proyecto, en project.godot.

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
  if (esModelo(ruta)) return { nombre: limpiarNombre(ruta.replace(/^.*\/|\.\w+$/g, "")), tipo: "Node3D", base: {}, guion: null, grupos: [], arbol: arbolDe(archivos[ruta]) };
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

/** Escenas y recursos propios que Godot carga al cargar uno, con él mismo: los que lleva dentro y los que guarda en sus variables. */
export function cargadasCon(archivos, ruta, halladas = new Set()) {
  halladas.add(ruta);
  for (const [, otra] of archivos[ruta].matchAll(/^\[ext_resource .*? path="res:\/\/([^"]+\.(?:tscn|tres))"/gm)) {
    if (otra in archivos && !halladas.has(otra)) cargadasCon(archivos, otra, halladas);
  }
  return halladas;
}

/** Las escenas y los recursos que se cargan el uno al otro, por parejas. Godot no sabe hacerlo: una variable queda vacía o el juego no arranca. */
export function cruzadas(archivos) {
  const cargan = new Map([...escenasDe(archivos), ...recursosDe(archivos)].map((r) => [r, cargadasCon(archivos, r)]));
  const deSiMisma = [...cargan.keys()].filter((r) => archivos[r].includes(` path="res://${r}"`)).map((r) => [r, r]);
  return [...deSiMisma, ...[...cargan].flatMap(([a, suyas]) => [...suyas].filter((b) => a < b && cargan.get(b)?.has(a)).map((b) => [a, b]))];
}

/** Quién usa un archivo: escenas, casillas y recursos que lo tienen dentro, scripts que lo nombran y los nombres que tiene como Autoload. */
export function usosDe(archivos, ruta) {
  const clase = ruta.endsWith(".gd") && archivos[ruta].match(/^class_name\s+(\w+)/m)?.[1];
  const nombra = (texto) => texto.includes(`"res://${ruta}"`) || (clase && new RegExp(`\\b${clase}\\b`).test(texto));
  const lleva = (r) => r !== ruta && archivos[r].includes(`"res://${ruta}"`); // O en un texto, si es de @export_file.
  return {
    escenas: escenasDe(archivos).filter(lleva),
    casillas: casillasDe(archivos).filter(lleva),
    recursos: [...recursosDe(archivos), ...aspectosDe(archivos)].filter(lleva),
    guiones: guionesDe(archivos).filter((r) => r !== ruta && nombra(archivos[r])),
    globales: leerAutoload(archivos[PROYECTO]).filter((a) => a.ruta === ruta).map((a) => a.nombre),
  };
}

/** Quita una imagen, un sonido o un shader de un nodo o recurso, y de los recursos que lleva dentro. */
function quitarRecurso(objeto, ruta) {
  if (objeto.tipo === "SpriteFrames") return quitarImagen(objeto, ruta);
  if (objeto.tipo === "TileSet") quitarFuentes(objeto, ruta);
  const deEseTipo = (v) => v.tipo === "Resource" && v.props?.script?.ruta === ruta; // Uno propio, sin archivo.
  for (const [clave, escrito] of Object.entries(objeto.props)) {
    // En un diccionario, sin su clave no queda nada que guardar: se va la pareja entera.
    const valor = Array.isArray(escrito) && leerPares(escrito)?.some(([c]) => c.ruta === ruta) ? sinPares(escrito, (c) => c.ruta === ruta) : escrito;
    if (valor !== escrito) objeto.props[clave] = valor;
    if (deEseTipo(valor)) delete objeto.props[clave];
    else if (Array.isArray(valor) && valor.some((t) => t.tipo === "Script" && t.ruta === ruta)) delete objeto.props[clave]; // Una lista de ese tipo.
    else if (Array.isArray(valor)) { // Una animación que cambia la imagen: esa clave se queda sin ella.
      objeto.props[clave] = valor.map((t) => (t.ruta === ruta || deEseTipo(t) ? "null" : t));
      for (const t of valor) if (t.props) quitarRecurso(t, ruta);
    } else if (typeof valor === "string") {
      if (valor === `"res://${ruta}"`) delete objeto.props[clave];
      else objeto.props[clave] = valor.replaceAll(`"res://${ruta}"`, '""');
    } else if (valor.ruta === ruta) delete objeto.props[clave];
    else if (valor.props) quitarRecurso(valor, ruta);
  }
}

/** Borra un archivo y lo quita de las escenas, las casillas y los recursos que lo usan. */
export function borrarArchivo(archivos, ruta) {
  const { escenas, casillas, recursos } = usosDe(archivos, ruta);
  for (const r of [...casillas, ...recursos]) {
    let recurso;
    try { recurso = leerTres(archivos[r]); } catch { continue; } // Uno del PC que la app no sabe leer.
    quitarRecurso(recurso, ruta);
    if (!recurso.props.script) delete recurso.clase;
    archivos[r] = escribirTres(recurso);
  }
  const abiertas = escenas.map((r) => [r, abrirEscena(archivos, r)]); // Antes de que falte.
  for (const [r, raiz] of abiertas) {
    conNodos(raiz, () => {
      for (const { nodo } of [...recorrer(raiz)]) {
        if (nodo.script === ruta) nodo.script = null;
        quitarRecurso(nodo, ruta);
        if (nodo.instancia === ruta && nodo !== raiz) quitar(raiz, nodo);
      }
    });
    archivos[r] = escribirTscn(raiz);
  }
  archivos[PROYECTO] = conRutaNueva(archivos[PROYECTO], ruta, null);
  if (leerAjuste(archivos[PROYECTO], ...EN_TODO) === `"res://${ruta}"`) archivos[PROYECTO] = conAjuste(archivos[PROYECTO], ...EN_TODO, null);
  delete archivos[ruta];
  delete archivos[`${ruta}.import`];
}

/** Cambia el nombre de un archivo y lo corrige en las escenas, las casillas, los recursos y los scripts que lo nombran. Devuelve estos últimos. */
export function renombrarArchivo(archivos, ruta, nueva) {
  const { escenas, casillas, recursos } = usosDe(archivos, ruta);
  for (const r of [...escenas, ...casillas, ...recursos]) {
    // El uid que escribe el editor es del archivo de antes: en el PC tendrá otro.
    if (ruta.endsWith(".gd")) archivos[r] = archivos[r].replace(/^\[ext_resource .*$/gm, (l) => (l.includes(` path="res://${ruta}"`) ? l.replace(/ uid="[^"]*"/, "") : l));
    archivos[r] = archivos[r].replaceAll(`"res://${ruta}"`, () => `"res://${nueva}"`);
  }
  const guiones = [];
  for (const r of guionesDe(archivos)) {
    const texto = ["'", '"'].reduce((t, c) => t.replaceAll(`${c}res://${ruta}${c}`, () => `${c}res://${nueva}${c}`), archivos[r]);
    if (texto === archivos[r]) continue;
    archivos[r] = texto;
    guiones.push(r === ruta ? nueva : r);
  }
  if (principalDe(archivos) === ruta) ponerPrincipal(archivos, nueva);
  archivos[PROYECTO] = conRutaNueva(archivos[PROYECTO], ruta, nueva);
  if (leerAjuste(archivos[PROYECTO], ...EN_TODO) === `"res://${ruta}"`) archivos[PROYECTO] = conAjuste(archivos[PROYECTO], ...EN_TODO, `"res://${nueva}"`);
  archivos[nueva] = archivos[ruta];
  delete archivos[ruta];
  const ajustes = archivos[`${ruta}.import`];
  if (ajustes) { // Se conservan las opciones; las rutas las vuelve a escribir el editor.
    archivos[`${nueva}.import`] = ajustes.replace(/^path=.*\n/m, "").replace(/^\[deps\][^]*?(?=^\[)/m, "");
    delete archivos[`${ruta}.import`];
  }
  return guiones;
}

// ---------- Proyectos que vienen de fuera ----------

/** Archivos que la app entiende. Los demás se quedan en GitHub. */
export const esDelProyecto = (ruta) =>
  ruta === "project.godot" || ((/\.(tscn|gd|tres|gdshader|gdshaderinc|json)$/.test(ruta) || esBinario(ruta) || esAjusteDeSonido(ruta)) && !ruta.split("/").some((p) => p.startsWith(".")));

/** ¿Hacen falta los `.gd.uid` para saber qué scripts son sus Autoload? */
export const nombraPorUid = (proyecto) => leerAutoload(proyecto).some((a) => a.ruta.startsWith("uid:"));

/** Adapta un proyecto guardado con el editor de Godot y comprueba que se puede abrir. Puede llevar los `.gd.uid`, que no se quedan.
 *  Devuelve { proyecto, problemas: frases }. */
export function prepararRecuperado(archivos) {
  const proyecto = Object.fromEntries(Object.entries(archivos).map(([r, t]) =>
    [r, typeof t === "string" ? t.replaceAll("\r\n", "\n") : t]));
  const problemas = [];
  // El editor nombra la escena principal, los Autoload y el tema por su uid.
  const porUid = new Map([...escenasDe(proyecto), ...temasDe(proyecto)].map((r) => [proyecto[r].match(/^\[gd_\w+[^\]]*? uid="([^"]*)"/)?.[1], r]));
  for (const r of rutas(proyecto, ".gd.uid")) {
    porUid.set(proyecto[r].trim(), r.slice(0, -4));
    delete proyecto[r];
  }
  const uid = proyecto[PROYECTO].match(/^run\/main_scene="(uid:.*)"$/m)?.[1];
  if (porUid.has(uid)) proyecto[PROYECTO] = proyecto[PROYECTO].replace(`"${uid}"`, () => `"res://${porUid.get(uid)}"`);
  const tema = leerAjuste(proyecto[PROYECTO], ...EN_TODO)?.slice(1, -1);
  if (porUid.has(tema)) proyecto[PROYECTO] = conAjuste(proyecto[PROYECTO], ...EN_TODO, `"res://${porUid.get(tema)}"`);
  proyecto[PROYECTO] = conRutas(proyecto[PROYECTO], (u) => porUid.get(u));
  if (!proyecto[principalDe(proyecto)]) problemas.push("El proyecto no tiene escena principal.");
  for (const r of [...escenasDe(proyecto), ...casillasDe(proyecto), ...recursosDe(proyecto), ...aspectosDe(proyecto)]) {
    try {
      if (r.endsWith(".tscn")) abrirEscena(proyecto, r); // Unas casillas o un recurso que no se sepan leer se conservan igual.
      const faltan = [...proyecto[r].matchAll(/^\[ext_resource .*? path="res:\/\/([^"]+)"/gm)].filter(([, usado]) => !(usado in proyecto));
      if (faltan.length) problemas.push(`${r}: usa ${faltan.map(([, usado]) => usado).join(", ")}, que no está o no se admite.`);
    } catch (e) {
      problemas.push(`${r}: ${e.message}.`);
    }
  }
  return { proyecto, problemas };
}
