// Posición, rotación y escala de los nodos 3D (Node3D).
//
// Godot las guarda juntas en `transform`: una matriz de 3 × 3, por filas, y la posición.
// Aquí se traduce de unas a otra como en core/math/basis.cpp, con los giros en el orden YXZ.
import { escribirValor, leerValor, T } from "./valores.js";

const IDENTIDAD = "Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0)";
const YXZ = "2";
const guardado = (nodo) => nodo.props.transform ?? nodo.base?.transform ?? IDENTIDAD;

/** Tres giros distintos pueden dar la misma matriz: mientras no cambie, se recuerda lo escrito. */
const recordados = new WeakMap(); // nodo → { texto, partes }

function separar(texto) {
  const n = texto.match(/^Transform3D\((.*)\)$/)?.[1].split(",").map(Number);
  if (n?.length !== 12 || n.some(Number.isNaN)) return null;
  const f = [n.slice(0, 3), n.slice(3, 6), n.slice(6, 9)];
  const determinante = f[0][0] * (f[1][1] * f[2][2] - f[1][2] * f[2][1])
    - f[0][1] * (f[1][0] * f[2][2] - f[1][2] * f[2][0]) + f[0][2] * (f[1][0] * f[2][1] - f[1][1] * f[2][0]);
  const signo = determinante < 0 ? -1 : 1;
  const scale = [0, 1, 2].map((c) => signo * Math.hypot(f[0][c], f[1][c], f[2][c]));
  let rotation = [0, 0, 0];
  if (scale.every(Boolean)) {
    const r = f.map((fila) => fila.map((v, c) => v / scale[c]));
    const seno = -r[1][2];
    rotation = Math.abs(seno) < 1 - 1e-6 ? [Math.asin(seno), Math.atan2(r[0][2], r[2][2]), Math.atan2(r[1][0], r[1][1])]
      : [Math.sign(seno) * Math.PI / 2, Math.sign(seno) * Math.atan2(r[0][1], r[0][0]), 0];
  }
  return { position: n.slice(9), rotation, scale };
}

function juntar({ position, rotation, scale }) {
  const [cx, cy, cz] = rotation.map(Math.cos);
  const [sx, sy, sz] = rotation.map(Math.sin);
  const filas = [
    [cy * cz + sy * sx * sz, cz * sy * sx - cy * sz, cx * sy],
    [cx * sz, cx * cz, -sx],
    [cy * sx * sz - cz * sy, cy * cz * sx + sy * sz, cy * cx],
  ];
  const numeros = [...filas.flatMap((fila) => fila.map((v, c) => v * scale[c])), ...position];
  return `Transform3D(${numeros.map((v) => (Math.abs(v) < 1e-9 ? 0 : Number(v.toPrecision(8)))).join(", ")})`;
}

function partesDe(nodo) {
  const texto = guardado(nodo);
  const recordado = recordados.get(nodo);
  return recordado?.texto === texto ? recordado.partes : separar(texto);
}

/** La matriz entera, como la usa js/sitio.js: { m: filas, p: posición }. null si no se entiende. */
export function matrizDe(nodo) {
  if (!separar(guardado(nodo))) return null;
  const n = guardado(nodo).slice(12, -1).split(",").map(Number);
  return { m: [n.slice(0, 3), n.slice(3, 6), n.slice(6, 9)], p: n.slice(9) };
}

export function ponerMatriz(nodo, { m, p }) {
  const numeros = [...m.flat().map((v) => Number(v.toFixed(7))), ...p.map((v) => Number(v.toFixed(5)))];
  const texto = `Transform3D(${numeros.map((v) => v || 0).join(", ")})`;
  if (texto === (nodo.base?.transform ?? IDENTIDAD)) delete nodo.props.transform;
  else nodo.props.transform = texto;
}

const deLaOriginal = (nodo) => separar(nodo.base?.transform ?? IDENTIDAD);

export const esDeEspacio = (nombre) => ["position", "rotation", "scale"].includes(nombre);

/** ¿Se puede editar aquí? No, si los giros van en otro orden o la matriz no se entiende. */
export const seEntiende = (nodo, nombre) =>
  Boolean(partesDe(nodo)) && (nombre !== "rotation" || (nodo.props.rotation_order ?? nodo.base?.rotation_order ?? YXZ) === YXZ);

export const leerParte = (nodo, nombre) => escribirValor(T.VECTOR3, partesDe(nodo)[nombre]);

function escribirPartes(nodo, partes) {
  const texto = juntar(partes);
  if (texto === juntar(deLaOriginal(nodo))) delete nodo.props.transform;
  else nodo.props.transform = texto;
  recordados.set(nodo, { texto: guardado(nodo), partes });
}

export const escribirParte = (nodo, nombre, texto) =>
  escribirPartes(nodo, { ...partesDe(nodo), [nombre]: leerValor(T.VECTOR3, texto) });

export const quitarParte = (nodo, nombre) =>
  escribirPartes(nodo, { ...partesDe(nodo), [nombre]: deLaOriginal(nodo)[nombre] });

export const difiere = (nodo, nombre) =>
  leerParte(nodo, nombre) !== escribirValor(T.VECTOR3, deLaOriginal(nodo)[nombre]);
