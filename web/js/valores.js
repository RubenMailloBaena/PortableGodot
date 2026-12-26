// Conversión entre valores y el texto con que Godot los escribe en un .tscn.
import { comillas, sinComillas } from "./tscn.js";

// Números de tipo de Variant (los mismos que usa el motor).
export const T = {
  BOOL: 1, INT: 2, FLOAT: 3, STRING: 4, VECTOR2: 5, VECTOR2I: 6, RECT2: 7, RECT2I: 8, VECTOR3: 9,
  VECTOR3I: 10, VECTOR4: 12, VECTOR4I: 13, COLOR: 20, STRING_NAME: 21, NODE_PATH: 22, OBJECT: 24,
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
