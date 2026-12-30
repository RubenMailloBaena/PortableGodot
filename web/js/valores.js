// Conversión entre valores y el texto con que Godot los escribe en un .tscn.
import { comillas, saltar, sinComillas } from "./tscn.js";

// Números de tipo de Variant (los mismos que usa el motor).
export const T = {
  BOOL: 1, INT: 2, FLOAT: 3, STRING: 4, VECTOR2: 5, VECTOR2I: 6, RECT2: 7, RECT2I: 8, VECTOR3: 9,
  VECTOR3I: 10, VECTOR4: 12, VECTOR4I: 13, COLOR: 20, STRING_NAME: 21, NODE_PATH: 22, OBJECT: 24, DICCIONARIO: 27, LISTA: 28,
};

/** Tipos hechos de varios números: constructor y nombre de cada parte. */
export const COMPUESTOS = {
  [T.VECTOR2]: ["Vector2", ["x", "y"]],
  [T.VECTOR2I]: ["Vector2i", ["x", "y"], true],
  [T.RECT2]: ["Rect2", ["x", "y", "w", "h"]],
  [T.RECT2I]: ["Rect2i", ["x", "y", "w", "h"], true],
  [T.VECTOR3]: ["Vector3", ["x", "y", "z"]],
  [T.VECTOR3I]: ["Vector3i", ["x", "y", "z"], true],
  [T.VECTOR4]: ["Vector4", ["x", "y", "z", "w"]],
  [T.VECTOR4I]: ["Vector4i", ["x", "y", "z", "w"], true],
  [T.COLOR]: ["Color", ["r", "g", "b", "a"]],
};

/** Las constantes de los vectores que se usan como dirección o como valor de partida. En 2D, la Y crece hacia abajo. */
const EN_2D = { ZERO: [0, 0], ONE: [1, 1], LEFT: [-1, 0], RIGHT: [1, 0], UP: [0, -1], DOWN: [0, 1] };
const EN_3D = { ZERO: [0, 0, 0], ONE: [1, 1, 1], LEFT: [-1, 0, 0], RIGHT: [1, 0, 0], UP: [0, 1, 0], DOWN: [0, -1, 0], FORWARD: [0, 0, -1], BACK: [0, 0, 1] };
export const CONSTANTES = { [T.VECTOR2]: EN_2D, [T.VECTOR2I]: EN_2D, [T.VECTOR3]: EN_3D, [T.VECTOR3I]: EN_3D };

/** Tipo de un valor ya escrito, o undefined si no es de los que se editan. */
export function tipoDeTexto(texto) {
  if (typeof texto !== "string") return undefined;
  if (/^(true|false)$/.test(texto)) return T.BOOL;
  if (/^-?\d+$/.test(texto)) return T.INT;
  if (/^-?[\d.]+(e[-+]?\d+)?$/.test(texto)) return T.FLOAT;
  if (texto.startsWith('"')) return T.STRING;
  if (texto.startsWith('&"')) return T.STRING_NAME;
  const nombre = texto.match(/^(\w+)\(/)?.[1];
  if (nombre === "NodePath") return T.NODE_PATH;
  return Object.keys(COMPUESTOS).map(Number).find((t) => COMPUESTOS[t][0] === nombre);
}

// ---------- Listas y diccionarios ----------

/** Un valor con recursos dentro (una lista de trozos, ver js/tscn.js) → un solo texto, con una marca en el
 *  sitio de cada recurso, para poder partirlo. */
export function conMarcas(valor) {
  const recursos = [];
  const texto = [valor].flat().map((t) => (typeof t === "string" ? t : `\u0001${recursos.push(t) - 1}\u0001`)).join("");
  return { texto, recursos };
}

/** Lo contrario. Si solo queda un recurso, es él. */
export function sinMarcas(texto, recursos) {
  const trozos = texto.split(/\u0001(\d+)\u0001/).map((t, i) => (i % 2 ? recursos[t] : t));
  return trozos.length === 1 ? texto : trozos.length === 3 && !trozos[0] && !trozos[2] ? trozos[1] : trozos;
}

/** "[a, b(1, 2)]" → ["a", "b(1, 2)"]. También con {} y con Nombre(...). */
export function partir(texto) {
  const dentro = texto.slice(texto.search(/[[{(]/) + 1, -1);
  const partes = [];
  for (let i = 0; i < dentro.length;) {
    const hasta = saltar(dentro, i, (c) => c === ",");
    partes.push(dentro.slice(i, hasta).trim());
    i = hasta + 1;
  }
  return partes.filter(Boolean);
}

/** '{"a": 1, &"b": 2}' → { a: "1", b: "2" } */
export const partirDiccionario = (texto) => Object.fromEntries(partir(texto).map((par) => {
  const corte = saltar(par, 0, (c) => c === ":");
  return [sinComillas(par.slice(0, corte).trim().replace(/^&/, "")), par.slice(corte + 1).trim()];
}));

/** Un diccionario, que puede llevar recursos → sus parejas [clave, valor], o undefined si no lo es. */
export function leerPares(valor) {
  const { texto, recursos } = conMarcas(valor);
  const dentro = texto.match(/^(?:Dictionary\[[^\]]*\]\()?(\{[\s\S]*\})\)?$/)?.[1];
  const pares = dentro && partir(dentro).map((par) => {
    const corte = saltar(par, 0, (c) => c === ":");
    return [par.slice(0, corte), par.slice(corte + 1)].map((t) => sinMarcas(t.trim(), recursos));
  });
  return pares?.every(([, v]) => v !== "") ? pares : undefined;
}

/** Lo contrario, con los mismos saltos de línea que Godot. `tipos` son los dos que van entre corchetes, si los lleva. */
export function escribirPares(pares, tipos) {
  const dentro = pares.flatMap(([clave, valor], i) => [i ? ",\n" : "\n", clave, ": ", valor].flat()).concat(pares.length ? "\n" : []);
  const { texto, recursos } = conMarcas(tipos ? ["Dictionary[", tipos[0], ", ", tipos[1], "]({", ...dentro, "})"] : ["{", ...dentro, "}"]);
  return sinMarcas(texto, recursos);
}

/** Un diccionario sin las parejas cuya clave cumpla eso. */
export function sinPares(valor, sobra) {
  const { texto, recursos } = conMarcas(valor);
  const tipos = texto.match(/^Dictionary(\[[^\]]*\])/)?.[1];
  return escribirPares(leerPares(valor).filter(([clave]) => !sobra(clave)), tipos && partir(tipos).map((t) => sinMarcas(t, recursos)));
}

const redondear = (n) => Number(n.toFixed(6));

export const escribirFloat = (n) => {
  const r = redondear(n);
  return Number.isInteger(r) ? `${r}.0` : String(r);
};

/** Texto → valor de JavaScript. Devuelve undefined si no es un valor literal. */
export function leerValor(tipo, texto) {
  if (texto === undefined || texto === null) return undefined;
  if (COMPUESTOS[tipo]) {
    const [nombre, partes] = COMPUESTOS[tipo];
    const dentro = texto.match(new RegExp(`^${nombre}\\((.*)\\)$`, "s"))?.[1];
    const numeros = dentro?.split(",").map((n) => (n.trim() === "" ? NaN : Number(n))) ?? [];
    if (tipo === T.COLOR && numeros.length === 3) numeros.push(1);
    return numeros.length === partes.length && !numeros.some(Number.isNaN) ? numeros : undefined;
  }
  switch (tipo) {
    case T.BOOL: return texto === "true" ? true : texto === "false" ? false : undefined;
    case T.INT:
    case T.FLOAT: return texto.trim() === "" || Number.isNaN(Number(texto)) ? undefined : Number(texto);
    case T.STRING:
    case T.STRING_NAME: return /^&?".*"$/s.test(texto) ? sinComillas(texto.replace(/^&/, "")) : undefined;
    case T.NODE_PATH: return /^NodePath\(".*"\)$/s.test(texto) ? sinComillas(texto.slice(9, -1)) : undefined;
    default: return undefined;
  }
}

/** Valor de JavaScript → texto. */
export function escribirValor(tipo, valor) {
  if (COMPUESTOS[tipo]) {
    const [nombre, , enteros] = COMPUESTOS[tipo];
    return `${nombre}(${valor.map((n) => (enteros ? Math.round(n) : redondear(n))).join(", ")})`;
  }
  switch (tipo) {
    case T.BOOL: return String(valor);
    case T.INT: return String(Math.round(valor));
    case T.FLOAT: return escribirFloat(valor);
    case T.STRING: return comillas(valor);
    case T.STRING_NAME: return "&" + comillas(valor);
    case T.NODE_PATH: return `NodePath(${comillas(valor)})`;
  }
  throw new Error(`Tipo de valor no admitido: ${tipo}`);
}

/** ¿Significan lo mismo dos textos? ("1" y "1.0" en un float, por ejemplo). */
export function sonIguales(tipo, a, b) {
  if (a === b) return true;
  const [x, y] = [leerValor(tipo, a), leerValor(tipo, b)];
  return x !== undefined && y !== undefined && JSON.stringify(x) === JSON.stringify(y);
}
