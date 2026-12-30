// Qué dice Godot de cada propiedad (datos/explicaciones.json) y, de una variable, el comentario ## de su script.
import { leerDatos } from "./clases.js";
import { comentarioDe } from "./exportadas.js";
import { antepasados, claseDelTema } from "./propiedades.js";

let datos; // Pesa: no se lee hasta que hace falta.

const EN_LA_WEB = { colors: "color", constants: "constant", fonts: "font", font_sizes: "font-size", styles: "style" };
const pagina = (clase, clave, nombre) => `classes/class_${clase.toLowerCase()}.html#class-${clase.toLowerCase()}-${clave}-${nombre.replace(/[_/]/g, "-").toLowerCase()}`;

/** @returns {Promise<{ texto: string, pagina?: string }>} lo que va entre `acentos` es código */
export async function explicar(archivos, objeto, p) {
  if (p.escritaEn) {
    return { texto: comentarioDe(archivos[p.escritaEn] ?? "", p.nombre)
      || `Es una variable de ${p.escritaEn}. Si encima escribes un comentario que empiece por \`##\`, saldrá aquí.` };
  }
  if (p.nombre.startsWith("shader_parameter/")) return { texto: "Es un `uniform` del shader." };
  const [, grupo, dato] = p.nombre.match(/^theme_override_(\w+)\/(.+)$/) ?? [];
  if (grupo) {
    const clase = claseDelTema(objeto.tipo, grupo, dato);
    return { texto: "Es parte del aspecto. Mientras no lo cambies, vale lo que diga el tema.", pagina: clase && pagina(clase, `theme-${EN_LA_WEB[grupo]}`, dato) };
  }
  datos ??= leerDatos("datos/explicaciones.json").catch(() => { datos = undefined; return {}; });
  const todas = await datos;
  const nombre = p.todas?.[0] ?? p.nombre;
  const clase = [...antepasados(objeto.tipo)].find((c) => todas[c]?.[nombre]);
  return clase ? { texto: todas[clase][nombre], pagina: pagina(clase, "property", nombre) } : { texto: "Godot no la explica." };
}
