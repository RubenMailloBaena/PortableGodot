// Copia del proyecto en un repositorio de GitHub, con su API. No sabe nada de la interfaz.
//
// Se escribe con la API de Git (árbol, commit y rama), para que cada copia sea un solo
// commit. Los archivos del repositorio que no son del proyecto no se tocan.
import { esDelProyecto } from "./archivos.js";
import { esBinario } from "./recursos.js";

const API = "https://api.github.com";

/** Error con un texto que se puede enseñar tal cual. */
export class ErrorDeCopia extends Error {}
/** En GitHub hay cambios que el móvil no tiene. */
export class Conflicto extends Error {}

/** Enlace que abre en GitHub el formulario de la clave con lo necesario ya puesto. */
export const ENLACE_CLAVE = "https://github.com/settings/personal-access-tokens/new?" + new URLSearchParams({
  name: "PhoneGodot", description: "Copia de mi juego desde el iPhone", contents: "write", expires_in: "90",
});

/** Acepta "usuario/repositorio" o la dirección completa. */
export const leerRepositorio = (texto) =>
  texto.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1] ?? null;

async function pedir({ repo, clave }, ruta, cuerpo, metodo = cuerpo ? "POST" : "GET") {
  let r;
  try {
    r = await fetch(`${API}/repos/${repo}${ruta}`, {
      method: metodo,
      cache: "no-store",
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(clave && { Authorization: `Bearer ${clave}` }),
      },
      body: cuerpo && JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorDeCopia("No hay conexión con GitHub.");
  }
  if (r.ok) return r.json();
  const { message = "" } = await r.json().catch(() => ({}));
  if (r.status === 401) throw new ErrorDeCopia("GitHub no acepta la clave: está mal copiada, ha caducado o se ha anulado.");
  if (r.status === 409 && /empty/i.test(message)) throw new ErrorDeCopia("El repositorio está vacío. Créale en GitHub un archivo README y vuelve a probar.");
  if (r.status === 422 && /fast.forward/i.test(message)) throw new Conflicto();
  if ((r.status === 403 || r.status === 429) && /rate limit/i.test(message)) throw new ErrorDeCopia("Demasiadas peticiones a GitHub. Prueba dentro de un rato.");
  if (r.status === 403) throw new ErrorDeCopia("La clave no tiene permiso para guardar: necesita «Contents: Read and write» en este repositorio.");
  if (r.status === 404) throw new ErrorDeCopia("No se encuentra el repositorio, o la clave no tiene acceso a él.");
  throw new ErrorDeCopia(`GitHub ha respondido con un error ${r.status}. ${message}`);
}

const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

const enBase64 = (bytes) => {
  let texto = "";
  for (let i = 0; i < bytes.length; i += 32768) texto += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(texto);
};

/** El identificador que Git da a un archivo con ese contenido. */
async function identificar(contenido) {
  const datos = typeof contenido === "string" ? new TextEncoder().encode(contenido) : contenido;
  const cabecera = new TextEncoder().encode(`blob ${datos.length}\0`);
  return hex(await crypto.subtle.digest("SHA-1", await new Blob([cabecera, datos]).arrayBuffer()));
}

/** { ruta: identificador } de unos archivos. */
export async function identificarTodos(archivos) {
  return Object.fromEntries(await Promise.all(Object.entries(archivos).map(async ([r, t]) => [r, await identificar(t)])));
}

export const sonIguales = (a, b) => {
  const claves = Object.keys(a);
  return claves.length === Object.keys(b).length && claves.every((c) => a[c] === b[c]);
};

// ---------- Carpetas ----------
// Cada proyecto va en una carpeta del repositorio, con su project.godot. La carpeta "" es la raíz: ahí se guardaba el
// único que había antes, o puede haber uno hecho en el PC.

/** Lo que hay en el repositorio: { commit, arbol, hojas: [{ path, sha }] }. */
async function mirar(cuenta) {
  const rama = await pedir(cuenta, `/git/ref/heads/${cuenta.rama}`);
  const commit = rama.object.sha;
  const { tree: { sha: arbol } } = await pedir(cuenta, `/git/commits/${commit}`);
  const { tree, truncated } = await pedir(cuenta, `/git/trees/${arbol}?recursive=1`);
  if (truncated) throw new ErrorDeCopia("El repositorio tiene demasiados archivos.");
  return { commit, arbol, hojas: tree.filter((a) => a.type === "blob") };
}

const estaEn = (ruta, carpeta) => !carpeta || ruta.startsWith(`${carpeta}/`);
const enCarpeta = (carpeta, ruta) => (carpeta ? `${carpeta}/${ruta}` : ruta);

const carpetasDe = (hojas) => hojas.map((a) => a.path.match(/^(?:(.+)\/)?project\.godot$/)).filter(Boolean)
  .map(([, carpeta = ""]) => carpeta).filter((c) => !c.split("/").some((p) => p.startsWith("."))).sort();

/** Los archivos de un proyecto, { ruta: identificador }, sin los de otros que estén en carpetas suyas. */
function archivosDe(hojas, carpeta) {
  const otras = carpetasDe(hojas).filter((c) => c !== carpeta && estaEn(c, carpeta));
  return Object.fromEntries(hojas.filter(({ path }) => estaEn(path, carpeta) && !otras.some((c) => estaEn(path, c)))
    .map(({ path, sha }) => [carpeta ? path.slice(carpeta.length + 1) : path, sha]).filter(([ruta]) => esDelProyecto(ruta)));
}

/** Los proyectos que hay en GitHub: [{ carpeta, archivos: { ruta: identificador }, uids }]. `uids` son los `.gd.uid`, que hace el
 *  editor y no son del proyecto. */
export async function listar(cuenta) {
  const { hojas } = await mirar(cuenta);
  return carpetasDe(hojas).map((carpeta) => {
    const archivos = archivosDe(hojas, carpeta);
    const uids = Object.fromEntries(hojas.map(({ path, sha }) => [carpeta ? path.slice(carpeta.length + 1) : path, sha, path])
      .filter(([ruta, , path]) => estaEn(path, carpeta) && ruta.endsWith(".gd.uid") && ruta.slice(0, -4) in archivos).map(([ruta, sha]) => [ruta, sha]));
    return { carpeta, archivos, uids };
  });
}

/** Una carpeta para un proyecto que aún no tiene: la de su nombre si está libre, o si lo que hay ya es él mismo. */
export async function elegirCarpeta(cuenta, nombre, archivos) {
  const { hojas } = await mirar(cuenta);
  const base = nombre.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "juego";
  const aqui = await identificarTodos(archivos);
  for (let n = 1; ; n++) {
    const carpeta = n === 1 ? base : `${base}-${n}`;
    const libre = !hojas.some(({ path }) => `${path}/`.toLowerCase().startsWith(`${carpeta}/`)); // En Windows, «Salto» y «salto» son la misma.
    if (libre || (carpetasDe(hojas).includes(carpeta) && sonIguales(archivosDe(hojas, carpeta), aqui))) return carpeta;
  }
}

// ---------- Copia ----------

/** Comprueba el acceso. Devuelve { repo, clave, rama, privado }. */
export async function conectar(repo, clave) {
  const { full_name, default_branch, private: privado } = await pedir({ repo, clave }, "");
  const cuenta = { repo: full_name, clave, rama: default_branch, privado };
  await mirar(cuenta); // Avisa ya si está vacío.
  return cuenta;
}

/**
 * Sube un proyecto a su carpeta en un solo commit. Devuelve false si ya estaba igual.
 * @param {Record<string, string>} conocidos identificadores de la última vez que el móvil
 *   y GitHub coincidieron. Si allí ha cambiado algo desde entonces, lanza Conflicto.
 */
export async function subir(cuenta, carpeta, archivos, conocidos, sustituir = false) {
  const { commit: ultimo, arbol: base, hojas } = await mirar(cuenta);
  const alli = archivosDe(hojas, carpeta);
  const aqui = await identificarTodos(archivos);
  if (sonIguales(alli, aqui)) return false;
  if (!sustituir && !sonIguales(alli, conocidos)) throw new Conflicto();
  const comun = { mode: "100644", type: "blob" };
  const cambios = Object.keys(alli).filter((r) => !(r in aqui)).map((ruta) => ({ path: enCarpeta(carpeta, ruta), ...comun, sha: null })); // Borrados.
  for (const ruta of Object.keys(aqui).filter((r) => aqui[r] !== alli[r])) {
    const contenido = archivos[ruta];
    // Un texto puede ir dentro del árbol; lo demás hay que subirlo antes, por separado.
    cambios.push({ path: enCarpeta(carpeta, ruta), ...comun, ...(typeof contenido === "string" ? { content: contenido }
      : { sha: (await pedir(cuenta, "/git/blobs", { content: enBase64(contenido), encoding: "base64" })).sha }) });
  }
  const arbol = await pedir(cuenta, "/git/trees", { base_tree: base, tree: cambios });
  const message = `Copia desde PhoneGodot${carpeta && `: ${carpeta}`}`;
  const commit = await pedir(cuenta, "/git/commits", { message, tree: arbol.sha, parents: [ultimo] });
  await pedir(cuenta, `/git/refs/heads/${cuenta.rama}`, { sha: commit.sha, force: false }, "PATCH");
  return true;
}

/** Descarga los archivos de `listar`: { ruta: texto o bytes }. */
export const bajar = async (cuenta, archivos) =>
  Object.fromEntries(await Promise.all(Object.entries(archivos).map(async ([ruta, sha]) => {
    const { content } = await pedir(cuenta, `/git/blobs/${sha}`);
    const bytes = Uint8Array.from(atob(content.replace(/\s/g, "")), (c) => c.charCodeAt(0));
    return [ruta, esBinario(ruta) ? bytes : new TextDecoder().decode(bytes)];
  })));
