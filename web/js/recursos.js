// Los archivos del proyecto que no son texto: imágenes, sonidos y modelos.
import { esImagen, texturasDe } from "./imagenes.js";
import { escenasDeModelos, esModelo } from "./modelos.js";
import { claseDeSonido, sonidosDe } from "./sonidos.js";

/** Clase de Godot con la que una escena nombra ese archivo, o undefined si no se admite. */
export const tipoDe = (ruta) => (esImagen(ruta) ? "Texture2D" : esModelo(ruta) ? "PackedScene" : claseDeSonido(ruta));

export const esBinario = (ruta) => Boolean(tipoDe(ruta));

/** Lo que va en el .pck en lugar de esos archivos.
 *  @param {(texto: string) => void} alFallar recibe un aviso por cada problema
 *  @param {boolean} solo2D para la vista 2D, que no necesita sonidos ni modelos */
export const importar = async (archivos, alFallar, solo2D = false) =>
  ({
  ...await texturasDe(archivos, alFallar),
  ...sonidosDe(archivos, alFallar, solo2D),
  ...await escenasDeModelos(archivos, alFallar, solo2D),
});
