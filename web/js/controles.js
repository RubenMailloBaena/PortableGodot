// Los controles que se tocan en la pantalla del juego: un joystick y botones. Son nodos de Godot, sin scripts.
import { anadir, crearNodo, limpiarNombre, recorrer } from "./escena.js";

const LADO = 160; // De un botón, en píxeles del juego.
const HUECO = 30;

/** Anclado a una esquina de abajo: la pantalla del juego no tiene siempre la misma forma. */
function enEsquina(nodo, derecha, x, y, lado) {
  Object.assign(nodo.props, {
    anchors_preset: derecha ? "3" : "2", anchor_top: "1.0", anchor_bottom: "1.0", ...(derecha ? { anchor_left: "1.0", anchor_right: "1.0" } : {}),
    offset_left: `${derecha ? -x - lado : x}.0`, offset_top: `${-y - lado}.0`, offset_right: `${derecha ? -x : x + lado}.0`, offset_bottom: `${-y}.0`,
    ...(derecha ? { grow_horizontal: "0" } : {}), grow_vertical: "0",
  });
  return nodo;
}

/** Un círculo blanco y transparente, hecho con un degradado para no necesitar una imagen. */
const circulo = () => ({ tipo: "GradientTexture2D", props: {
  gradient: { tipo: "Gradient", props: { offsets: "PackedFloat32Array(0.95, 1)", colors: "PackedColorArray(1, 1, 1, 0.35, 1, 1, 1, 0)" } },
  width: String(LADO), height: String(LADO), fill: "1", fill_from: "Vector2(0.5, 0.5)", fill_to: "Vector2(1, 0.5)",
} });

/** Dónde van: en una capa aparte, para que no los mueva la cámara y estén siempre delante. */
function capaDe(raiz, elegido) {
  if (elegido.tipo === "CanvasLayer" && !elegido.instancia) return elegido;
  const ya = raiz.hijos.find((h) => h.tipo === "CanvasLayer" && h.nombre === "Controles" && !h.instancia);
  if (ya) return ya;
  const capa = crearNodo("CanvasLayer", "Controles");
  anadir(raiz, capa);
  return capa;
}
const cuantos = (capa, tipo) => [...recorrer(capa)].filter(({ nodo }) => nodo.tipo === tipo).length;

/** El primero, a la izquierda; el segundo, por ejemplo para mirar, a la derecha. Pulsa ui_left, ui_right, ui_up y ui_down. */
export function ponerJoystick(raiz, elegido) {
  const capa = capaDe(raiz, elegido);
  const nodo = enEsquina(crearNodo("VirtualJoystick", "Joystick"), cuantos(capa, "VirtualJoystick") % 2 === 1, 40, 60, 300);
  Object.assign(nodo.props, { joystick_size: "200.0", tip_size: "90.0" });
  anadir(capa, nodo);
  return nodo;
}

/** Un botón redondo que pulsa una acción mientras se toca. TouchScreenButton no se puede anclar ni lleva texto: eso lo pone un
 *  Label que lo contiene. Un Button no sirve: solo hace caso al primer dedo, que ya está en el joystick. */
export function ponerBoton(raiz, elegido, accion) {
  const capa = capaDe(raiz, elegido);
  const n = cuantos(capa, "TouchScreenButton");
  const nodo = enEsquina(crearNodo("Label", limpiarNombre(accion) || "Boton"), true,
    60 + (n % 2) * (LADO + HUECO), 130 + Math.floor(n / 2) * (LADO + HUECO), LADO);
  Object.assign(nodo.props, { "theme_override_font_sizes/font_size": "28", text: JSON.stringify(accion), horizontal_alignment: "1", vertical_alignment: "1" });
  const toque = crearNodo("TouchScreenButton", "Toque");
  Object.assign(toque.props, { show_behind_parent: "true", texture_normal: circulo(), action: JSON.stringify(accion) });
  nodo.hijos.push(toque);
  anadir(capa, nodo);
  return nodo;
}
