// La vista 2D de la pestaña Vista: herramientas y encuadre. Con datos/visor_2d.gd.
import { pantallaDe } from "./archivos.js";
import { hereda, icono } from "./clases.js";
import * as control from "./control.js";
import { padreDe } from "./escena.js";
import { elemento } from "./hojas.js";
import { heredado, ordenar } from "./propiedades.js";
import { escribirValor, leerValor, sonIguales, T } from "./valores.js";

const CUADRICULA = 16; // Píxeles del juego.
const SELECTOR = 56; // Puntos que ocupa arriba el botón 2D/3D.
const [ZOOM_MINIMO, ZOOM_MAXIMO] = [0.05, 20];

/** @param vista lo común con la vista 3D (ver vista.js) */
export function crearVista2D(vista) {
  const { doc, archivos, lienzo, pedir } = vista;
  let herramienta = "mover"; // "mover" (con los tiradores de tamaño), "rotar" o "escalar".
  let cuadricula = false;
  let encuadre = null; // { z, x, y } en puntos. Se conserva al cambiar de pestaña.

  const barra = elemento("div", { className: "herramientas" });
  const boton = (texto, nombreIcono, activo, accion) => {
    const b = elemento("button", {}, icono(nombreIcono), texto);
    b.onclick = () => { accion(); marcarBarra(); vista.actualizar(); };
    barra.append(b);
    return () => b.setAttribute("aria-pressed", activo());
  };
  const usar = (nombreH) => [() => herramienta === nombreH, () => { herramienta = nombreH; }];
  const marcas = [
    boton("Mover", "ToolMove", ...usar("mover")),
    boton("Rotar", "ToolRotate", ...usar("rotar")),
    boton("Escalar", "ToolScale", ...usar("escalar")),
    boton("Cuadrícula", "SnapGrid", () => cuadricula, () => { cuadricula = !cuadricula; }),
  ];
  const marcarBarra = () => { for (const marcar of marcas) marcar(); };
  marcarBarra();

  /** Por qué no se puede usar la herramienta actual con un nodo, o null si se puede. */
  function porQueNo(nodo) {
    if (nodo === doc.raiz) return "Es la raíz";
    if (hereda(nodo.tipo, "Node3D")) return "Se ve en 3D";
    if (!hereda(nodo.tipo, "CanvasItem")) return "No tiene posición";
    if (hereda(nodo.tipo, "Control") && hereda(padreDe(doc.raiz, nodo).tipo, "Container")) return "Lo coloca su contenedor";
    if (herramienta === "escalar") {
      // Son los dos casos en los que Godot avisa de que la escala da problemas.
      if (hereda(nodo.tipo, "CollisionShape2D")) return "Usa los tiradores de Mover";
      if (hereda(nodo.tipo, "RigidBody2D")) return "La física no permite escalarlo";
    }
    return null;
  }

  /** Lo que cambia la herramienta actual, según lo que hay guardado. */
  function describir(nodo) {
    const leer = (clave, tipo) => leerValor(tipo, nodo.props[clave] ?? heredado(nodo, clave));
    if (herramienta === "rotar") return `${redondo(leer("rotation", T.FLOAT) * 180 / Math.PI)}°`;
    if (herramienta === "escalar") return `Escala ${leer("scale", T.VECTOR2).map(redondo).join(", ")}`;
    const esControl = hereda(nodo.tipo, "Control");
    if (esControl && !control.tienePosicion(nodo)) return "Anclado";
    const [x, y] = esControl
      ? [leer("offset_left", T.FLOAT), leer("offset_top", T.FLOAT)] : leer("position", T.VECTOR2);
    return `x ${redondo(x)}, y ${redondo(y)}`;
  }

  const redondo = (n) => Number(n.toFixed(2));

  // ---------- Encuadre ----------

  function encajar() {
    const { clientWidth: ancho, clientHeight: alto } = lienzo;
    const pantalla = pantallaDe(archivos);
    const libre = alto - SELECTOR;
    const z = Math.min((ancho - 24) / pantalla.ancho, (libre - 12) / pantalla.alto);
    encuadre = { z, x: (ancho - pantalla.ancho * z) / 2, y: SELECTOR + (libre - 12 - pantalla.alto * z) / 2 };
  }

  function encuadrar() {
    const d = vista.densidad;
    pedir("encuadrar", encuadre.z * d, encuadre.x * d, encuadre.y * d, d);
  }

  function desplazar(dx, dy) {
    encuadre.x += dx;
    encuadre.y += dy;
    encuadrar();
  }

  function pinza(antes, ahora) {
    const z = Math.min(ZOOM_MAXIMO, Math.max(ZOOM_MINIMO, encuadre.z * ahora.separacion / antes.separacion));
    // El punto de la escena que estaba entre los dedos sigue entre los dedos.
    encuadre.x = ahora.x - (antes.x - encuadre.x) * z / encuadre.z;
    encuadre.y = ahora.y - (antes.y - encuadre.y) * z / encuadre.z;
    encuadre.z = z;
    encuadrar();
  }

  // ---------- Arrastres ----------

  function guardar(nodo, cambios) {
    guardarEn(nodo, cambios.nodo);
    if (nodo.props.shape) guardarEn(nodo.props.shape, cambios.forma);
  }

  function guardarEn(objeto, valores) {
    for (const [clave, texto] of Object.entries(valores)) {
      const tipo = texto.startsWith("Vector2") ? T.VECTOR2 : T.FLOAT;
      const valor = escribirValor(tipo, leerValor(tipo, texto)); // Sin decimales de más.
      if (sonIguales(tipo, valor, heredado(objeto, clave))) delete objeto.props[clave];
      else objeto.props[clave] = valor;
    }
    ordenar(objeto);
  }

  return {
    barra, porQueNo, describir, guardar, desplazar, pinza,
    alAbrir() {
      if (!encuadre) encajar();
      encuadrar();
    },
    centrar() { encajar(); encuadrar(); },
    elegir: (ruta) => pedir("elegir", ruta, porQueNo(doc.elegido) ? "" : herramienta, cuadricula ? CUADRICULA : 0),
    tirador: ([x, y], margen) => pedir("tirador", x, y, margen),
    queArrastra: (tirador) => (porQueNo(doc.elegido) ? null : tirador ?? herramienta),
  };
}
