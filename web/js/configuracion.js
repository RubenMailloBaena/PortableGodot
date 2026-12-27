// Los ajustes del proyecto que se cambian desde la app: pantalla, gravedad y nombres de las capas. Son líneas de project.godot,
// como en Proyecto > Ajustes del proyecto, y solo se toca la que cambia. No sabe nada de la interfaz.
import { comillas, sinComillas } from "./tscn.js";

const PROYECTO = "project.godot";
const enPatron = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const seccionDe = (nombre) => new RegExp(`^\\[${nombre}\\][^\\S\\n]*$(?:\\n(?!\\[\\w+\\]).*)*`, "m");
const lineaDe = (clave) => new RegExp(`^${enPatron(clave)}=(.*)$`, "m");

/** El valor, como está escrito, o undefined si vale lo normal de Godot. */
export const leerAjuste = (proyecto, seccion, clave) => proyecto.match(seccionDe(seccion))?.[0].match(lineaDe(clave))?.[1];

/** @param {string | null} valor con `null`, vuelve a lo normal de Godot */
export function conAjuste(proyecto, seccion, clave, valor) {
  const { 0: antes, index: desde } = proyecto.match(seccionDe(seccion)) ?? {};
  if (antes === undefined) return valor === null ? proyecto : `${proyecto.trimEnd()}\n\n[${seccion}]\n\n${clave}=${valor}\n`;
  const esta = lineaDe(clave).test(antes);
  if (!esta && valor === null) return proyecto;
  const hueco = antes.match(/\s*$/)[0]; // Lo que la separa de la siguiente.
  let ahora = antes.trimEnd();
  if (valor === null) ahora = ahora.split("\n").filter((l) => !lineaDe(clave).test(l)).join("\n").trimEnd();
  else if (esta) ahora = ahora.replace(lineaDe(clave), () => `${clave}=${valor}`);
  else ahora += `${ahora.includes("\n") ? "" : "\n"}\n${clave}=${valor}`;
  const [previo, resto] = [proyecto.slice(0, desde), proyecto.slice(desde + antes.length)];
  if (ahora === `[${seccion}]`) return resto.trim() ? previo + resto.trimStart() : `${previo.trimEnd()}\n`; // Se ha quedado vacía.
  return previo + ahora + hueco + resto;
}

// ---------- Pantalla ----------

const TAMANO = { ancho: ["window/size/viewport_width", 1152], alto: ["window/size/viewport_height", 648] };

/** Tamaño de la pantalla del juego. Si no está escrito, es el que usa Godot. */
export const pantallaDe = (archivos) => Object.fromEntries(Object.entries(TAMANO).map(([lado, [clave, defecto]]) =>
  [lado, Number(leerAjuste(archivos[PROYECTO], "display", clave)) || defecto]));

export function ponerPantalla(archivos, tamano) {
  for (const [lado, [clave]] of Object.entries(TAMANO)) archivos[PROYECTO] = conAjuste(archivos[PROYECTO], "display", clave, String(tamano[lado]));
}

/** Cómo se adapta el juego a la pantalla: { mode, aspect }, con los nombres de Godot. */
export const adaptacionDe = (archivos) => Object.fromEntries([["mode", "disabled"], ["aspect", "keep"]].map(([clave, defecto]) =>
  [clave, sinComillas(leerAjuste(archivos[PROYECTO], "display", `window/stretch/${clave}`) ?? `"${defecto}"`)]));

export function ponerAdaptacion(archivos, clave, valor) {
  archivos[PROYECTO] = conAjuste(archivos[PROYECTO], "display", `window/stretch/${clave}`, comillas(valor));
}

// ---------- Gravedad ----------

export const GRAVEDAD = { "2D": 980, "3D": 9.8 };
const claveDeGravedad = (dimension) => `${dimension.toLowerCase()}/default_gravity`;
export const gravedadDe = (archivos, dimension) => Number(leerAjuste(archivos[PROYECTO], "physics", claveDeGravedad(dimension)) ?? GRAVEDAD[dimension]);
export function ponerGravedad(archivos, dimension, valor) {
  const texto = Number.isInteger(valor) ? `${valor}.0` : String(valor);
  archivos[PROYECTO] = conAjuste(archivos[PROYECTO], "physics", claveDeGravedad(dimension), valor === GRAVEDAD[dimension] ? null : texto);
}

// ---------- Nombres de las capas ----------

// Tipo de pista (PropertyHint) de una propiedad → qué capas son.
const CAPAS = { 7: "2d_render", 8: "2d_physics", 9: "2d_navigation", 10: "3d_render", 11: "3d_physics", 12: "3d_navigation", 37: "avoidance" };
export const FISICA = { "2D": 8, "3D": 11 };

/** Número de capa → nombre, de las que tienen. */
export function nombresDeCapas(archivos, pista) {
  const seccion = archivos[PROYECTO].match(seccionDe("layer_names"))?.[0] ?? "";
  return new Map([...seccion.matchAll(new RegExp(`^${CAPAS[pista]}/layer_(\\d+)=(".+")$`, "gm"))]
    .map(([, n, nombre]) => [Number(n), sinComillas(nombre)]).filter(([, nombre]) => nombre).sort(([a], [b]) => a - b));
}

export function nombrarCapa(archivos, pista, n, nombre) {
  archivos[PROYECTO] = conAjuste(archivos[PROYECTO], "layer_names", `${CAPAS[pista]}/layer_${n}`, nombre ? comillas(nombre) : null);
}
