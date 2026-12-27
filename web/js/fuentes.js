// Fuentes del proyecto: añadirlas y prepararlas como lo hace el editor de Godot al importar.
//
// En el proyecto está el archivo tal cual. En el .pck, en su lugar, va un FontFile con sus bytes.
import { conLimite, escribirRecurso, extension } from "./bytes.js";

export const esFuente = (ruta) => /\.(ttf|otf|woff2?)$/i.test(ruta);
export const fuentesEn = (archivos) => Object.keys(archivos).filter(esFuente).sort();

/** La extensión que le toca según lo que lleva dentro, o null si no es una fuente. */
function formatoDe(bytes) {
  const marca = String.fromCharCode(...bytes.subarray(0, 4));
  return { "\0\x01\0\0": ".ttf", true: ".ttf", OTTO: ".otf", wOFF: ".woff", wOF2: ".woff2" }[marca] ?? null;
}

const LIMITE = 10; // Segundos.

/** Deja una fuente lista para escribir con ella en la página. Hay que quitarla después, con `quitar`. */
export async function abrirFuente(bytes) {
  const letra = new FontFace(`phonegodot-${crypto.randomUUID()}`, bytes);
  await conLimite(letra.load(), LIMITE);
  document.fonts.add(letra);
  return { familia: letra.family, quitar: () => document.fonts.delete(letra) };
}

/** Los signos que no tiene una fuente ya abierta. En el juego saldrían como un cuadro: en la web, Godot no puede usar las del móvil.
 *  El navegador los dibuja con la siguiente de la lista: si el ancho depende de cuál sea, es que falta. */
export function faltanEn(familia, signos) {
  const lienzo = document.createElement("canvas").getContext("2d");
  const ancho = (signo, otra) => { lienzo.font = `100px "${familia}", ${otra}`; return lienzo.measureText(signo).width; };
  return [...signos].filter((signo) => ancho(signo, "monospace") !== ancho(signo, "serif"));
}

/** Comprueba un archivo elegido en el móvil. @returns {Promise<{ extension: string, bytes: Uint8Array }>} */
export async function leerFuente(archivo) {
  if (/\.zip$/i.test(archivo.name)) throw new Error("es un .zip: tócalo antes en la app Archivos para sacar las fuentes");
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const formato = formatoDe(bytes);
  if (!formato) throw new Error("no es una fuente .ttf, .otf o .woff2");
  try {
    (await abrirFuente(bytes)).quitar();
  } catch {
    throw new Error("no se puede leer");
  }
  return { extension: formato, bytes };
}

/** Lo que va en el .pck en lugar de las fuentes. */
export function fuentesPara(archivos) {
  const salida = {};
  for (const [i, ruta] of fuentesEn(archivos).entries()) {
    const destino = `.godot/imported/f${i}.res`;
    salida[destino] = escribirRecurso("FontFile", { data: archivos[ruta] });
    salida[`${ruta}.import`] = `[remap]\n\nimporter="font_data_dynamic"\ntype="FontFile"\npath="res://${destino}"\n`;
  }
  return salida;
}
