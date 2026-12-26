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

/** Comprueba el acceso. Devuelve { repo, clave, rama, privado }. */
export async function conectar(repo, clave) {
  const { full_name, default_branch, private: privado } = await pedir({ repo, clave }, "");
  const cuenta = { repo: full_name, clave, rama: default_branch, privado };
  await mirar(cuenta); // Avisa ya si está vacío.
  return cuenta;
}

/** Qué hay ahora en GitHub: { commit, arbol, archivos: {ruta: identificador} } del proyecto. */
export async function mirar(cuenta) {
  const rama = await pedir(cuenta, `/git/ref/heads/${cuenta.rama}`);
  const commit = rama.object.sha;
  const { tree: { sha: arbol } } = await pedir(cuenta, `/git/commits/${commit}`);
  const { tree, truncated } = await pedir(cuenta, `/git/trees/${arbol}?recursive=1`);
  if (truncated) throw new ErrorDeCopia("El repositorio tiene demasiados archivos.");
  const archivos = Object.fromEntries(tree
    .filter((a) => a.type === "blob" && esDelProyecto(a.path)).map((a) => [a.path, a.sha]));
  return { commit, arbol, archivos };
}

/**
 * Sube el proyecto en un solo commit. Devuelve false si ya estaba igual.
 * @param {Record<string, string>} conocidos identificadores de la última vez que el móvil
 *   y GitHub coincidieron. Si allí ha cambiado algo desde entonces, lanza Conflicto.
 */
export async function subir(cuenta, archivos, conocidos, sustituir = false) {
  const alli = await mirar(cuenta);
  const aqui = await identificarTodos(archivos);
  if (sonIguales(alli.archivos, aqui)) return false;
  if (!sustituir && !sonIguales(alli.archivos, conocidos)) throw new Conflicto();
  const comun = { mode: "100644", type: "blob" };
  const cambios = Object.keys(alli.archivos).filter((r) => !(r in aqui)).map((path) => ({ path, ...comun, sha: null })); // Borrados.
  for (const path of Object.keys(aqui).filter((r) => aqui[r] !== alli.archivos[r])) {
    const contenido = archivos[path];
    // Un texto puede ir dentro del árbol; una imagen o un sonido hay que subirlo antes, por separado.
    cambios.push({ path, ...comun, ...(typeof contenido === "string" ? { content: contenido }
      : { sha: (await pedir(cuenta, "/git/blobs", { content: enBase64(contenido), encoding: "base64" })).sha }) });
  }
  const arbol = await pedir(cuenta, "/git/trees", { base_tree: alli.arbol, tree: cambios });
  const commit = await pedir(cuenta, "/git/commits", { message: "Copia desde PhoneGodot", tree: arbol.sha, parents: [alli.commit] });
  await pedir(cuenta, `/git/refs/heads/${cuenta.rama}`, { sha: commit.sha, force: false }, "PATCH");
  return true;
}

/** Descarga el proyecto: { archivos: {ruta: texto o bytes}, conocidos }. */
export async function bajar(cuenta) {
  const { archivos: conocidos } = await mirar(cuenta);
  const archivos = Object.fromEntries(await Promise.all(Object.entries(conocidos).map(async ([ruta, sha]) => {
    const { content } = await pedir(cuenta, `/git/blobs/${sha}`);
    const bytes = Uint8Array.from(atob(content.replace(/\s/g, "")), (c) => c.charCodeAt(0));
    return [ruta, esBinario(ruta) ? bytes : new TextDecoder().decode(bytes)];
  })));
  return { archivos, conocidos };
}
