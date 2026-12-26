// Los archivos del proyecto que no son texto: imágenes y sonidos.
import { esImagen, texturasDe } from "./imagenes.js";
import { claseDeSonido, sonidosDe } from "./sonidos.js";

/** Clase de Godot con la que una escena nombra ese archivo, o undefined si no se admite. */
export const tipoDe = (ruta) => (esImagen(ruta) ? "Texture2D" : claseDeSonido(ruta));

export const esBinario = (ruta) => Boolean(tipoDe(ruta));

/** Lo que va en el .pck en lugar de las imágenes y los sonidos.
 *  @param {(texto: string) => void} alFallar recibe un aviso por cada problema
 *  @param {boolean} mudos para la vista 2D, que no necesita los sonidos */
export const importar = async (archivos, alFallar, mudos = false) =>
  ({ ...await texturasDe(archivos, alFallar), ...sonidosDe(archivos, alFallar, mudos) });
