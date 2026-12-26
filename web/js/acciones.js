// Las acciones del juego ("saltar"), que un botón de la pantalla pulsa y un script lee con Input.
// Están en [input], en project.godot, como en Proyecto > Ajustes del proyecto > Mapa de entrada.
const PROYECTO = "project.godot";
const SECCION = /^\[input\]\n(?:(?!\[\w+\]$)[^]*?)(?=^\[\w+\]$|(?![^]))/m;

/** Las que Godot trae puestas y tienen sentido en un juego. */
export const DE_GODOT = ["ui_left", "ui_right", "ui_up", "ui_down", "ui_accept", "ui_cancel", "ui_select"];

/** Las del proyecto. */
export const accionesDe = (archivos) =>
  [...(archivos[PROYECTO].match(SECCION)?.[0] ?? "").matchAll(/^"?([^\s"=]+)"?=\{$/gm)].map((m) => m[1]);

/** Quita lo que Godot no admite en el nombre de una acción, y los espacios, que estorban al escribirlo. */
export const limpiarAccion = (nombre) => nombre.trim().replace(/[/:="\\[\]{}]/g, "").replace(/\s+/g, "_");

/** Añade una acción. Sin teclas: en el móvil la pulsa un botón, y en el PC se le ponen con el editor. */
export function anadirAccion(archivos, nombre) {
  if (accionesDe(archivos).includes(nombre)) return;
  const clave = /^\w+$/.test(nombre) ? nombre : `"${nombre}"`;
  const nueva = `${clave}={\n"deadzone": 0.2,\n"events": []\n}\n`;
  const texto = archivos[PROYECTO];
  archivos[PROYECTO] = SECCION.test(texto) ? texto.replace(SECCION, (s) => `${s.trimEnd()}\n${s.trimEnd() === "[input]" ? "\n" : ""}${nueva}\n`)
    : `${texto.trimEnd()}\n\n[input]\n\n${nueva}`;
}

export function borrarAccion(archivos, nombre) {
  archivos[PROYECTO] = archivos[PROYECTO].replace(SECCION, (s) => {
    const lineas = s.split("\n");
    const desde = lineas.findIndex((l) => l === `${nombre}={` || l === `"${nombre}"={`);
    if (desde >= 0) lineas.splice(desde, lineas.indexOf("}", desde) - desde + 1);
    return lineas.join("\n");
  });
}

/** Los scripts y las escenas que la nombran. */
export const usosDeAccion = (archivos, nombre) =>
  Object.keys(archivos).filter((r) => /\.(gd|tscn)$/.test(r) && archivos[r].includes(`"${nombre}"`));
