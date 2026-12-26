// Operaciones sobre los archivos del proyecto (ruta → texto) y las relaciones entre ellos.
import { recorrer, quitar } from "./escena.js";
import { escribirTscn, leerTscn } from "./tscn.js";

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
  if (!archivos[ruta]) throw new Error(`Falta la escena ${ruta}`);
  if (vistas.includes(ruta)) throw new Error(`La escena ${ruta} se contiene a sí misma`);
  const raiz = abrirEscena(archivos, ruta, undefined, vistas);
  return {
    nombre: raiz.nombre,
    tipo: raiz.tipo,
    base: { ...raiz.base, ...raiz.props },
    guion: raiz.script ?? raiz.guion ?? null,
  };
}

/** Rutas de las escenas que usa una escena, directa o indirectamente, con ella misma. */
export function dependencias(archivos, ruta, raiz = abrirEscena(archivos, ruta), halladas = new Set()) {
  halladas.add(ruta);
  for (const { nodo } of recorrer(raiz)) {
    if (nodo.instancia && !halladas.has(nodo.instancia)) {
      dependencias(archivos, nodo.instancia, undefined, halladas);
    }
  }
  return halladas;
}

/** Quién usa un archivo: escenas que lo tienen dentro y scripts que lo nombran. */
export function usosDe(archivos, ruta) {
  const clase = ruta.endsWith(".gd") && archivos[ruta].match(/^class_name\s+(\w+)/m)?.[1];
  const nombra = (texto) => texto.includes(`"res://${ruta}"`) || (clase && new RegExp(`\\b${clase}\\b`).test(texto));
  return {
    escenas: escenasDe(archivos).filter((r) => r !== ruta && archivos[r].includes(` path="res://${ruta}"`)),
    guiones: guionesDe(archivos).filter((r) => r !== ruta && nombra(archivos[r])),
  };
}

/** Borra un archivo y lo quita de las escenas que lo usan. */
export function borrarArchivo(archivos, ruta) {
  const { escenas } = usosDe(archivos, ruta);
  const abiertas = escenas.map((r) => [r, abrirEscena(archivos, r)]); // Antes de que falte.
  for (const [r, raiz] of abiertas) {
    for (const { nodo } of [...recorrer(raiz)]) {
      if (nodo.script === ruta) nodo.script = null;
      if (nodo.instancia === ruta && nodo !== raiz) quitar(raiz, nodo);
    }
    archivos[r] = escribirTscn(raiz);
  }
  delete archivos[ruta];
}

/** Cambia el nombre de una escena y lo corrige en las demás. */
export function renombrarEscena(archivos, ruta, nueva) {
  for (const r of usosDe(archivos, ruta).escenas) {
    archivos[r] = archivos[r].replaceAll(` path="res://${ruta}"`, () => ` path="res://${nueva}"`);
  }
  if (principalDe(archivos) === ruta) ponerPrincipal(archivos, nueva);
  archivos[nueva] = archivos[ruta];
  delete archivos[ruta];
}
