// Pestaña 2D: la escena dibujada por el propio motor, sin ejecutar los scripts.
// El motor corre en un iframe con datos/visor.gd; los gestos se atienden aquí.
import { hereda, icono } from "./clases.js";
import * as control from "./control.js";
import { ejecutar } from "./ejecutor.js";
import { buscarRuta, padreDe, rutaDe } from "./escena.js";
import { botonIcono, elemento } from "./hojas.js";
import { ordenar } from "./propiedades.js";
import { empaquetarVisor, PANTALLA } from "./proyecto.js";
import { escribirTscn } from "./tscn.js";
import { escribirValor, leerValor, T } from "./valores.js";

const ORIGEN = "2d";
const UMBRAL = 8; // Puntos que tiene que moverse el dedo para que no sea un toque.
const MARGEN_TOQUE = 22; // Un dedo no acierta en algo más pequeño.
const [ZOOM_MINIMO, ZOOM_MAXIMO] = [0.05, 20];

const sinScripts = (nodo) => ({ ...nodo, script: null, hijos: nodo.hijos.map(sinScripts) });

/** @param {ReturnType<import("./documento.js").crearDocumento>} doc */
export function crearVista2D(contenedor, doc) {
  let motor = null; // El iframe, mientras la pestaña está a la vista.
  let lista = false; // Ya se le pueden pedir cosas al visor.
  let cargada = null; // Texto de la escena que está dibujando.
  let ejes = null; // Ejes del padre del nodo elegido, o null si no se puede mover.
  let encuadre = null; // { z, x, y } en puntos. Se conserva al cambiar de pestaña.

  const nombre = elemento("span");
  const detalle = elemento("small");
  const cabecera = elemento("div", { className: "nombre" });
  const deshacer = botonIcono("UndoRedo", "Deshacer", doc.deshacer);
  const rehacer = botonIcono("UndoRedo", "Rehacer", doc.rehacer, "rehacer");
  const centrar = botonIcono("CenterView", "Ver la pantalla entera", () => { encajar(); encuadrar(); });
  const aviso = elemento("p", { className: "aviso" });
  aviso.setAttribute("role", "status");
  const gestos = elemento("div", { className: "gestos" });
  const lienzo = elemento("div", { className: "lienzo" }, gestos, aviso);
  contenedor.replaceChildren(
    elemento("div", { className: "cabecera" }, cabecera, centrar, deshacer, rehacer), lienzo);

  /** Llama a una función pública de visor.gd y devuelve su respuesta. */
  function pedir(funcion, ...datos) {
    motor.ventana[funcion](...datos);
    return JSON.parse(motor.ventana.respuesta ?? "null");
  }

  const mostrarAviso = (...contenido) => {
    aviso.replaceChildren(...contenido);
    aviso.hidden = !contenido.length;
  };

  // ---------- Abrir y cerrar ----------

  let turno = 0; // Para no abrir si se ha cambiado de pestaña mientras se descargaba.

  async function abrir() {
    if (motor) return;
    const mio = ++turno;
    pintarCabecera();
    mostrarAviso("Abriendo la vista…");
    const guion = await (await fetch("datos/visor.gd")).text();
    if (mio !== turno) return;
    let fallo = "";
    motor = ejecutar(lienzo, empaquetarVisor(guion), (tipo, dato) => {
      if (tipo === "visor") {
        lista = true;
        if (!encuadre) encajar();
        encuadrar();
        mostrarAviso();
        actualizar();
      } else if (tipo === "agotado") {
        cerrar();
        mostrarAviso("El navegador ha cerrado la vista, quizá por falta de memoria.",
          elemento("button", { textContent: "Abrir otra vez", onclick: abrir }));
      } else if (tipo === "error" && !lista && !fallo && /^\[|ERROR/.test(dato)) {
        fallo = dato; // Solo el primero: los demás suelen ser consecuencia suya.
        mostrarAviso(`No se ha podido abrir la vista. ${fallo}`);
      }
    });
  }

  function cerrar() {
    turno++;
    motor?.cerrar();
    motor = cargada = ejes = null;
    lista = false;
    dedos.clear();
    gesto = null;
  }

  // ---------- Escena ----------

  function actualizar(origen) {
    if (contenedor.hidden) return;
    pintarCabecera();
    if (!lista) return;
    const texto = escribirTscn(sinScripts(doc.raiz));
    // Lo que se arrastra aquí ya está movido en el visor.
    if (texto !== cargada && origen !== ORIGEN) {
      mostrarAviso(...(pedir("cargar", texto) ? [] : ["Godot no ha podido cargar la escena."]));
    }
    cargada = texto;
    ejes = pedir("elegir", ruta(doc.elegido));
    pintarCabecera();
  }
  doc.alCambiar(actualizar);

  const ruta = (nodo) => rutaDe(doc.raiz, nodo).join("/") || ".";

  function porQueNoSeMueve(nodo) {
    if (nodo === doc.raiz) return "Toca un nodo para elegirlo";
    if (!hereda(nodo.tipo, "CanvasItem")) return "No tiene posición";
    if (hereda(nodo.tipo, "Control") && hereda(padreDe(doc.raiz, nodo).tipo, "Container")) return "Lo coloca su contenedor";
    return null;
  }

  function pintarCabecera(valores) {
    const nodo = doc.elegido;
    nombre.replaceChildren(nodo.nombre, detalle);
    cabecera.replaceChildren(icono(nodo.tipo), nombre);
    detalle.textContent = porQueNoSeMueve(nodo) ?? describir(nodo, valores ?? nodo.props);
    deshacer.disabled = !doc.puedeDeshacer;
    rehacer.disabled = !doc.puedeRehacer;
  }

  function describir(nodo, props) {
    if (hereda(nodo.tipo, "Control") && !control.tienePosicion(nodo)) return "Anclado";
    const [x, y] = hereda(nodo.tipo, "Control")
      ? [Number(props.offset_left ?? 0), Number(props.offset_top ?? 0)] : posicion(props);
    return `x ${x}, y ${y}`;
  }

  const posicion = (props) => leerValor(T.VECTOR2, props.position) ?? [0, 0];

  /** Propiedades de un nodo desplazado, redondeadas a píxeles enteros del juego. */
  function desplazado(nodo, dx, dy) {
    if (hereda(nodo.tipo, "Control")) return control.desplazado(nodo, dx, dy);
    const [x, y] = posicion(nodo.props);
    return { position: escribirValor(T.VECTOR2, [Math.round(x + dx), Math.round(y + dy)]) };
  }

  // ---------- Encuadre ----------

  function encajar() {
    const { clientWidth: ancho, clientHeight: alto } = lienzo;
    const z = Math.min((ancho - 24) / PANTALLA.ancho, (alto - 24) / PANTALLA.alto);
    encuadre = { z, x: (ancho - PANTALLA.ancho * z) / 2, y: (alto - PANTALLA.alto * z) / 2 };
  }

  function encuadrar() {
    if (!lista) return;
    const d = motor.ventana.devicePixelRatio;
    pedir("encuadrar", encuadre.z * d, encuadre.x * d, encuadre.y * d, d);
  }

  // ---------- Gestos ----------

  const dedos = new Map(); // Dedo → { x, y } dentro del lienzo.
  let gesto = null; // { tipo: "toque" | "mover" | "desplazar" | "pinza" | "nada", ... }

  const lugar = (e) => {
    const { left, top } = gestos.getBoundingClientRect();
    return { x: e.clientX - left, y: e.clientY - top };
  };

  /** Centro y separación de los dos primeros dedos. */
  function medirPinza() {
    const [a, b] = [...dedos.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, separacion: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  }

  function mover({ x, y }) {
    const { nodo, desde } = gesto;
    const [px, py] = [(x - desde.x) / encuadre.z, (y - desde.y) / encuadre.z];
    // De la escena a las coordenadas del padre, que puede estar girado o ampliado.
    const [a, b, c, d] = gesto.ejes;
    const det = a * d - b * c;
    gesto.valores = desplazado(nodo, (px * d - py * c) / det, (py * a - px * b) / det);
    pedir("poner", ruta(nodo), JSON.stringify(gesto.valores));
    pintarCabecera(gesto.valores);
  }

  /** Lo que cambia al mover un nodo, tal como está guardado. */
  const guardados = (nodo) => Object.fromEntries(Object.keys(desplazado(nodo, 0, 0)).map((clave) =>
    [clave, nodo.props[clave] ?? (clave === "position" ? "Vector2(0, 0)" : "0.0")]));

  /** Deja el nodo donde estaba. */
  function cancelar() {
    if (gesto?.tipo !== "mover") return;
    pedir("poner", ruta(gesto.nodo), JSON.stringify(gesto.antes));
    pintarCabecera();
  }

  function soltar() {
    const { nodo, valores } = gesto;
    for (const [clave, valor] of Object.entries(valores)) {
      if (/^(0\.0|Vector2\(0, 0\))$/.test(valor)) delete nodo.props[clave]; // Es el valor por defecto.
      else nodo.props[clave] = valor;
    }
    ordenar(nodo);
    doc.cambio(ORIGEN);
  }

  function tocar({ x, y }) {
    const d = motor.ventana.devicePixelRatio;
    const rutas = pedir("tocar", x * d, y * d, MARGEN_TOQUE * d);
    // Si el elegido ya estaba ahí, le toca al que tiene debajo.
    const siguiente = rutas[(rutas.indexOf(ruta(doc.elegido)) + 1) % rutas.length];
    doc.elegir(siguiente ? buscarRuta(doc.raiz, siguiente.split("/")) ?? doc.raiz : doc.raiz);
  }

  gestos.addEventListener("pointerdown", (e) => {
    if (!lista) return;
    e.preventDefault();
    try { gestos.setPointerCapture(e.pointerId); } catch { /* el dedo ya no está */ }
    dedos.set(e.pointerId, lugar(e));
    if (dedos.size === 1) {
      gesto = { tipo: "toque", desde: lugar(e) };
    } else if (dedos.size === 2) {
      cancelar(); // El segundo dedo convierte el arrastre en una pinza.
      gesto = { tipo: "pinza", ...medirPinza() };
    }
  });

  gestos.addEventListener("pointermove", (e) => {
    if (!dedos.has(e.pointerId) || !gesto) return;
    const aqui = lugar(e);
    dedos.set(e.pointerId, aqui);
    if (gesto.tipo === "toque" && Math.hypot(aqui.x - gesto.desde.x, aqui.y - gesto.desde.y) > UMBRAL) {
      const nodo = doc.elegido;
      // Se cuenta desde aquí, para que no dé un salto del tamaño del umbral.
      gesto = ejes && !porQueNoSeMueve(nodo)
        ? { tipo: "mover", nodo, ejes, desde: aqui, antes: guardados(nodo) }
        : { tipo: "desplazar", ...aqui };
    }
    if (gesto.tipo === "mover") {
      mover(aqui);
    } else if (gesto.tipo === "desplazar") {
      encuadre.x += aqui.x - gesto.x;
      encuadre.y += aqui.y - gesto.y;
      Object.assign(gesto, aqui);
      encuadrar();
    } else if (gesto.tipo === "pinza") {
      const ahora = medirPinza();
      const z = Math.min(ZOOM_MAXIMO, Math.max(ZOOM_MINIMO, encuadre.z * ahora.separacion / gesto.separacion));
      // El punto de la escena que estaba entre los dedos sigue entre los dedos.
      encuadre.x = ahora.x - (gesto.x - encuadre.x) * z / encuadre.z;
      encuadre.y = ahora.y - (gesto.y - encuadre.y) * z / encuadre.z;
      encuadre.z = z;
      Object.assign(gesto, ahora);
      encuadrar();
    }
  });

  function levantar(e) {
    if (!dedos.delete(e.pointerId) || !gesto) return;
    if (e.type === "pointercancel") cancelar();
    else if (gesto.tipo === "mover" && gesto.valores) soltar();
    else if (gesto.tipo === "toque") tocar(gesto.desde);
    // Hasta que no se levanten todos los dedos no empieza otro gesto.
    gesto = dedos.size ? { tipo: "nada" } : null;
  }
  gestos.addEventListener("pointerup", levantar);
  gestos.addEventListener("pointercancel", levantar);

  return { abrir, cerrar };
}
