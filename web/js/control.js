// Posición, tamaño y anclas de los nodos de interfaz (Control).
//
// Godot no guarda la posición ni el tamaño de un Control, sino la distancia de cada
// borde a su ancla (offset_*). Aquí se traduce de unos a otros.
import { escribirFloat, escribirValor, T } from "./valores.js";

const LADOS = ["left", "top", "right", "bottom"];
const numero = (nodo, clave) => Number(nodo.props[clave] ?? 0);
const poner = (nodo, clave, valor) => {
  if (Math.abs(valor) < 1e-6) delete nodo.props[clave];
  else nodo.props[clave] = escribirFloat(valor);
};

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

/** Propiedades de un Control desplazado, con su esquina en un píxel entero. */
export function desplazado(nodo, dx, dy) {
  const antes = margenes(nodo);
  const paso = [Math.round(antes[0] + dx) - antes[0], Math.round(antes[1] + dy) - antes[1]];
  return Object.fromEntries(LADOS.map((l, n) => [`offset_${l}`, escribirFloat(antes[n] + paso[n % 2])]));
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
    if (crecer === 1) delete nodo.props[clave];
    else nodo.props[clave] = String(crecer);
  }
  if (Number(ajuste) === 0) {
    delete nodo.props.anchors_preset;
    delete nodo.props.layout_mode;
  } else {
    nodo.props.layout_mode = padreEsControl ? "1" : "3";
    nodo.props.anchors_preset = String(ajuste);
  }
}
