// La vista 2D de la pestaña Vista: encuadre y arrastres. Con datos/visor_2d.gd.
import { pantallaDe } from "./configuracion.js";
import { hereda } from "./clases.js";
import * as control from "./control.js";
import { bloqueadoPor, padreDe } from "./escena.js";
import { heredado, ordenar } from "./propiedades.js";
import { escribirValor, leerValor, sonIguales, T } from "./valores.js";

const SELECTOR = 56; // Puntos que ocupa arriba el botón 2D/3D.
const [ZOOM_MINIMO, ZOOM_MAXIMO] = [0.05, 20];

/** @param vista lo común con la vista 3D (ver vista.js) */
export function crearVista2D(vista) {
  const { doc, archivos, lienzo, pedir } = vista;
  let encuadre = null; // { z, x, y } en puntos. Se conserva al cambiar de pestaña.
  let encajado = false; // Se ve la pantalla entera: nadie ha movido la vista.

  /** Por qué no se puede usar la herramienta actual con un nodo, o null si se puede. */
  function porQueNo(nodo) {
    const candado = bloqueadoPor(doc.raiz, nodo);
    if (candado) return candado === nodo ? "Está bloqueado" : `Bloqueado con ${candado.nombre}`;
    if (vista.varios && vista.herramienta !== "mover") return "De uno en uno";
    if (nodo === doc.raiz) return "Es la raíz";
    if (hereda(nodo.tipo, "Node3D")) return "Se ve en 3D";
    if (!hereda(nodo.tipo, "CanvasItem")) return "No tiene posición";
    if (hereda(nodo.tipo, "Control") && hereda(padreDe(doc.raiz, nodo).tipo, "Container")) return "Lo coloca su contenedor";
    if (vista.herramienta === "escalar") {
      // Son los dos casos en los que Godot avisa de que la escala da problemas.
      if (hereda(nodo.tipo, "CollisionShape2D")) return "Usa los tiradores de Mover";
      if (hereda(nodo.tipo, "RigidBody2D")) return "La física no permite escalarlo";
    }
    return null;
  }

  /** Lo que cambia la herramienta actual, según lo que hay guardado. */
  function describir(nodo) {
    const leer = (clave, tipo) => leerValor(tipo, nodo.props[clave] ?? heredado(nodo, clave));
    if (vista.herramienta === "rotar") return `${redondo(leer("rotation", T.FLOAT) * 180 / Math.PI)}°`;
    if (vista.herramienta === "escalar") return `Escala ${leer("scale", T.VECTOR2).map(redondo).join(", ")}`;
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
    encajado = true;
    encuadre = { z, x: (ancho - pantalla.ancho * z) / 2, y: SELECTOR + (libre - 12 - pantalla.alto * z) / 2 };
  }

  function encuadrar() {
    const d = vista.densidad;
    pedir("encuadrar", encuadre.z * d, encuadre.x * d, encuadre.y * d, d);
  }

  function desplazar(dx, dy) {
    encajado = false;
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
    encajado = false;
    encuadrar();
  }

  /** Amplía la vista y, si nadie la ha movido, la centra en ese punto. */
  function acercar(factor, punto) {
    const centro = { x: lienzo.clientWidth / 2, y: lienzo.clientHeight / 2 };
    const desde = encajado && punto ? { x: punto[0], y: punto[1] } : centro;
    pinza({ ...desde, separacion: 1 }, { ...centro, separacion: factor });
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
    porQueNo, describir, guardar, desplazar, pinza, acercar,
    alAbrir() {
      if (!encuadre) encajar();
      encuadrar();
    },
    olvidar() { encuadre = null; },
    centrar() { encajar(); encuadrar(); },
    alCambiarDeTamano() {
      if (encajado || !encuadre) encajar();
      encuadrar();
    },
    elegir: (nodo, otros) => pedir("elegir", vista.ruta(nodo), porQueNo(nodo) ? "" : vista.herramienta, vista.cuadricula, JSON.stringify(otros.map(vista.ruta))),
    tirador: ([x, y], margen) => pedir("tirador", x, y, margen),
    queArrastra: (tirador, nodo) => (porQueNo(nodo) ? null : tirador ?? vista.herramienta),
  };
}
