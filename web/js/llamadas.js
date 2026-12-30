// Las funciones que puede llamar una animación: cuáles tiene un nodo, qué datos piden y si una llamada encaja con la suya.
// No sabe nada de la interfaz.
import { funcionesDeGodot } from "./completar.js";
import { describirDato, sinNotas } from "./exportadas.js";
import { funcionesDe, guionDe } from "./senales.js";
import { saltar } from "./tscn.js";
import { leerValor, partir, T } from "./valores.js";

const cuantos = (n) => (n === 0 ? "ningún dato" : n === 1 ? "1 dato" : `${n} datos`);

/** Los tipos que no se rellenan aquí: nodos, recursos, listas y diccionarios. */
export const SIN_CAMPO = [T.OBJECT, T.LISTA, T.DICCIONARIO];

/** Lo que pide una función, tal como está escrito en su script. */
function escritos(codigo, nombre) {
  const texto = sinNotas(codigo);
  const m = texto.match(new RegExp(`^(?:@\\w+(?:\\([^)\\n]*\\))?\\s+)*(?:static\\s+)?func\\s+${nombre}\\s*\\(`, "mu"));
  const desde = m ? m.index + m[0].length : 0;
  return m ? partir(`(${texto.slice(desde, saltar(texto, desde, (c) => c === ")"))})`) : [];
}

/** Una función de un nodo, de su script o de Godot: { nombre, ruta: script o null, datos: [descrito, o null], minimo, maximo }.
 *  null si no la tiene, y undefined si no se puede saber: lo de Godot aún no se ha cargado (`cargarDatos`). */
export function funcionDe(archivos, nodo, nombre) {
  const propia = guionDe(nodo) && funcionesDe(archivos, guionDe(nodo)).find((f) => f.nombre === nombre);
  const deGodot = !propia && funcionesDeGodot(nodo.tipo);
  if (!propia && !deGodot) return undefined;
  const suya = propia || deGodot.find((f) => f.nombre === nombre);
  if (!suya) return null;
  const todos = propia ? escritos(archivos[propia.ruta], nombre) : partir(`(${suya.datos})`);
  const fijos = todos.filter((d) => !d.startsWith("..."));
  const ruta = propia ? propia.ruta : null;
  return { nombre, ruta, datos: fijos.map((d) => describirDato(archivos, ruta, d)),
    minimo: fijos.filter((d) => !d.includes("=")).length, maximo: fijos.length < todos.length ? Infinity : fijos.length };
}

/** ¿Vale este valor para lo que se pide? */
export const vale = (p, valor) => !p?.tipo || SIN_CAMPO.includes(p.tipo) || leerValor(p.tipo, typeof valor === "string" ? valor : null) !== undefined;

/** Un valor con el que empezar. */
const inicial = (p) => p?.defecto ?? "null";

/** Los datos de una llamada, ajustados a lo que pide la función: se conservan los que valen. */
export const ajustados = (funcion, datos = []) => funcion.datos.slice(0, Math.max(funcion.minimo, Math.min(datos.length, funcion.datos.length)))
  .map((p, i) => (datos[i] !== undefined && vale(p, datos[i]) ? datos[i] : inicial(p)));

/** Pone uno de los datos. Godot los da por orden: los de antes que falten se rellenan con lo que valen si no se dicen. */
export const conDato = (funcion, datos, i, valor) =>
  Array.from({ length: Math.max(datos.length, i + 1) }, (_, n) => (n === i ? valor : datos[n] ?? inicial(funcion.datos[n])));

/** Por qué no funcionará una llamada, o null. */
export function problemaDeLlamada(archivos, nodo, { metodo, datos }) {
  const funcion = funcionDe(archivos, nodo, metodo);
  if (funcion === undefined) return null;
  if (!funcion) return guionDe(nodo) ? `${metodo} no está en ${guionDe(nodo)}` : `${nodo.nombre} no tiene script, y ${metodo} no es de Godot`;
  const { minimo, maximo } = funcion;
  if (datos.length < minimo || datos.length > maximo) {
    return `${metodo} pide ${cuantos(datos.length < minimo ? minimo : maximo)} y aquí se le ${datos.length === 1 ? "da" : "dan"} ${datos.length || "0"}`;
  }
  const malo = funcion.datos.findIndex((p, i) => i < datos.length && !vale(p, datos[i]));
  return malo < 0 ? null : `«${funcion.datos[malo].nombre}» ya no es de ese tipo`;
}

const TEXTO = String.raw`"(?:[^"\\]|\\.)*"`;
/** Un valor escrito a mano, para lo que no tiene tipo (3, "hola", Vector2.RIGHT), como lo guarda Godot. undefined si no se entiende. */
export function leerEscrito(archivos, ruta, escrito) {
  const texto = escrito.trim().replace(/[“”]/g, '"'); // Las comillas del teclado del iPhone.
  if (texto === "null") return texto;
  if (texto.includes('"') && !new RegExp(`^(?:[&^]?${TEXTO}|NodePath\\(${TEXTO}\\))$`, "s").test(texto)) return undefined;
  return describirDato(archivos, ruta, `x = ${texto}`)?.defecto;
}
