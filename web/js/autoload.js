// Los Autoload: scripts y escenas que están siempre cargados. Van en [autoload], en project.godot, en el orden en que se cargan, como
// en Proyecto > Ajustes del proyecto > Globales. Aquí solo se tocan sus líneas. No sabe nada de la interfaz.
const SECCION = /^\[autoload\][^\S\n]*$(?:\n(?!\[).*)*/m;
const LINEA = /^("?)([\p{L}_][\p{L}\p{N}_]*)\1="(\*?)([^"\n]*)"$/u;

/** De una línea: { nombre, ruta, global }. Sin `global` (el * de Godot), un script no puede usarlo por su nombre. */
function leerLinea(linea) {
  const m = linea.match(LINEA);
  return m && { nombre: m[2], ruta: m[4].replace(/^res:\/\//, ""), global: Boolean(m[3]) };
}

/** @param {string} proyecto el texto de project.godot */
export const leerAutoload = (proyecto) => (proyecto.match(SECCION)?.[0] ?? "").split("\n").map(leerLinea).filter(Boolean);

/** Cambia las líneas de los Autoload por las que devuelva `cambiar`, y no toca lo demás. */
function conLineas(proyecto, cambiar) {
  const { 0: seccion, index: desde } = proyecto.match(SECCION) ?? { 0: "", index: proyecto.length };
  const lineas = seccion.split("\n").slice(1).filter((l) => l.trim());
  const nuevas = [...lineas.filter((l) => !leerLinea(l)), ...cambiar(lineas.filter(leerLinea))];
  if (nuevas.join("\n") === lineas.join("\n")) return proyecto;
  return [proyecto.slice(0, desde).trimEnd(), nuevas.length && `[autoload]\n\n${nuevas.join("\n")}`, proyecto.slice(desde + seccion.length).trim()]
    .filter(Boolean).join("\n\n") + "\n";
}

export const conAutoload = (proyecto, nombre, ruta) =>
  conLineas(proyecto, (lineas) => [...lineas, `${/^\w+$/.test(nombre) ? nombre : `"${nombre}"`}="*res://${ruta}"`]);

export const sinAutoload = (proyecto, nombre) => conLineas(proyecto, (lineas) => lineas.filter((l) => leerLinea(l).nombre !== nombre));

/** Lo carga antes (-1) o después (1) que el de al lado. */
export const moverAutoload = (proyecto, nombre, cuanto) => conLineas(proyecto, (lineas) => {
  const i = lineas.findIndex((l) => leerLinea(l).nombre === nombre);
  const [linea] = lineas.splice(i, 1);
  lineas.splice(i + cuanto, 0, linea);
  return lineas;
});

/** Cambia la ruta de los que cargan un archivo. Con `null`, los quita. */
export const conRutaNueva = (proyecto, ruta, nueva) => conLineas(proyecto, (lineas) => lineas.flatMap((l) => {
  if (leerLinea(l).ruta !== ruta) return [l];
  return nueva === null ? [] : [l.replace(/"(\*?)[^"]*"$/, (_, global) => `"${global}res://${nueva}"`)];
}));

/** El editor los nombra por su uid, y aquí se usan rutas. Uno que no se conozca se deja como está.
 *  @param {(uid: string) => string | undefined} rutaDe */
export const conRutas = (proyecto, rutaDe) => (/="\*?uid:/.test(proyecto) ? conLineas(proyecto, (lineas) => lineas.map((l) =>
  l.replace(/"(\*?)(uid:[^"]*)"$/, (todo, global, uid) => (rutaDe(uid) ? `"${global}res://${rutaDe(uid)}"` : todo)))) : proyecto);

/** "puntos_totales.gd" → "PuntosTotales". */
export const nombrePropuesto = (ruta) => ruta.replace(/^.*\/|\.\w+$/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  .map((p) => p[0].toUpperCase() + p.slice(1)).join("").replace(/^(?=\d)/, "_") || "Global";
