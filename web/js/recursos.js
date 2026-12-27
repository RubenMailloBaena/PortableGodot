// Los archivos del proyecto que no son texto: imágenes, sonidos, modelos y fuentes.
import { esFuente, fuentesPara } from "./fuentes.js";
import { esImagen, texturasDe } from "./imagenes.js";
import { escenasDeModelos, esModelo } from "./modelos.js";
import { claseDeSonido, sonidosDe } from "./sonidos.js";

/** Clase de Godot con la que una escena nombra ese archivo, o undefined si no se admite. */
export const tipoDe = (ruta) => (esImagen(ruta) ? "Texture2D" : esModelo(ruta) ? "PackedScene" : esFuente(ruta) ? "FontFile" : claseDeSonido(ruta));

export const esBinario = (ruta) => Boolean(tipoDe(ruta));

/** Lo que va en el .pck en lugar de esos archivos.
 *  @param {(texto: string) => void} alFallar recibe un aviso por cada problema
 *  @param {"juego" | "2D" | "3D"} para las vistas no necesitan sonidos, ni la 2D los modelos */
export const importar = async (archivos, alFallar, para = "juego") => ({
  ...await texturasDe(archivos, alFallar),
  ...fuentesPara(archivos),
  ...sonidosDe(archivos, alFallar, para !== "juego"),
  ...await escenasDeModelos(archivos, alFallar, para === "2D"),
});
