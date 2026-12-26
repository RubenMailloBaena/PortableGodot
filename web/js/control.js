// Posición, tamaño y anclas de los nodos de interfaz (Control).
//
// Godot no guarda la posición ni el tamaño de un Control, sino la distancia de cada
// borde a su ancla (offset_*). Aquí se traduce de unos a otros.
import { escribirFloat, escribirValor, T } from "./valores.js";

const LADOS = ["left", "top", "right", "bottom"];
const numero = (nodo, clave) => Number(nodo.props[clave] ?? nodo.base?.[clave] ?? 0);
/** Guarda un valor, salvo que sea el que el nodo ya tendría sin guardarlo. */
const fijar = (nodo, clave, texto, vacio) => {
  if (Number(texto) === Number(nodo.base?.[clave] ?? vacio)) delete nodo.props[clave];
  else nodo.props[clave] = texto;
};
const poner = (nodo, clave, valor) => fijar(nodo, clave, escribirFloat(valor), 0);

export const anclas = (nodo) => LADOS.map((l) => numero(nodo, `anchor_${l}`));
const margenes = (nodo) => LADOS.map((l) => numero(nodo, `offset_${l}`));

/** Solo tiene sentido hablar de posición con las anclas arriba a la izquierda. */
export const tienePosicion = (nodo) => anclas(nodo).every((a) => a === 0);
/** Si las anclas opuestas no coinciden, el tamaño depende del padre. */
export const tieneTamano = (nodo) => {
  const [i, a, d, b] = anclas(nodo);
  return i === d && a === b;
};

export function leerRect(nodo, cual) {
  const [i, a, d, b] = margenes(nodo);
  return escribirValor(T.VECTOR2, cual === "position" ? [i, a] : [d - i, b - a]);
}

export function escribirRect(nodo, cual, [x, y]) {
  const [i, a, d, b] = margenes(nodo);
  if (cual === "position") {
    poner(nodo, "offset_left", x);
    poner(nodo, "offset_top", y);
    poner(nodo, "offset_right", x + d - i);
    poner(nodo, "offset_bottom", y + b - a);
  } else {
    poner(nodo, "offset_right", i + x);
    poner(nodo, "offset_bottom", a + y);
  }
}

// Anclas [izquierda, arriba, derecha, abajo] de cada ajuste de Godot.
const AJUSTES = {
  0: [0, 0, 0, 0], 1: [1, 0, 1, 0], 2: [0, 1, 0, 1], 3: [1, 1, 1, 1],
  4: [0, .5, 0, .5], 5: [.5, 0, .5, 0], 6: [1, .5, 1, .5], 7: [.5, 1, .5, 1], 8: [.5, .5, .5, .5],
  9: [0, 0, 0, 1], 10: [0, 0, 1, 0], 11: [1, 0, 1, 1], 12: [0, 1, 1, 1],
  13: [.5, 0, .5, 1], 14: [0, .5, 1, .5], 15: [0, 0, 1, 1],
};

export const ajusteActual = (nodo) =>
  Object.keys(AJUSTES).find((k) => AJUSTES[k].every((v, i) => v === anclas(nodo)[i])) ?? "-1";

/** Aplica un ajuste conservando el tamaño en los ejes que no se estiran. */
export function aplicarAjuste(nodo, ajuste, padreEsControl) {
  const nuevas = AJUSTES[ajuste];
  if (!nuevas) return;
  const [i, a, d, b] = margenes(nodo);
  // Un eje que estaba estirado no tiene tamaño propio: se le da el de un Control nuevo.
  const [ai, aa, ad, ab] = anclas(nodo);
  const tamano = [ai === ad ? d - i : 40, aa === ab ? b - a : 40];
  LADOS.forEach((l, n) => poner(nodo, `anchor_${l}`, nuevas[n]));
  for (const eje of [0, 1]) {
    const [inicio, fin] = [nuevas[eje], nuevas[eje + 2]];
    const desde = inicio !== fin ? 0 : -inicio * tamano[eje];
    poner(nodo, `offset_${LADOS[eje]}`, desde);
    poner(nodo, `offset_${LADOS[eje + 2]}`, inicio !== fin ? 0 : desde + tamano[eje]);
    // Hacia dónde crece si su contenido no cabe: 0 atrás, 1 adelante, 2 ambos.
    const crecer = inicio !== fin || inicio === .5 ? 2 : inicio === 1 ? 0 : 1;
    const clave = eje ? "grow_vertical" : "grow_horizontal";
    fijar(nodo, clave, String(crecer), 1);
  }
  fijar(nodo, "anchors_preset", String(ajuste), 0);
  if (Number(ajuste) === 0 && !nodo.base) delete nodo.props.layout_mode;
  else nodo.props.layout_mode = padreEsControl ? "1" : "3";
}

/** Devuelve una copia de otra escena a la posición y el tamaño de la original. */
export function comoLaOriginal(nodo, conAnclas) {
  const claves = conAnclas ? /^(offset_(left|top|right|bottom)|anchor|grow_|layout_mode)/ : /^offset_(left|top|right|bottom)/;
  for (const clave of Object.keys(nodo.props)) if (claves.test(clave)) delete nodo.props[clave];
}
export const difiereDeLaOriginal = (nodo, conAnclas) =>
  Object.keys(nodo.props).some((c) => (conAnclas ? /^anchor/ : /^offset_(left|top|right|bottom)/).test(c));
