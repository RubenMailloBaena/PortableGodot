// Pestaña 2D: la escena dibujada por el propio motor, sin ejecutar los scripts.
// El motor corre en un iframe con datos/visor.gd; los gestos se atienden aquí.
import { abrirEscena, dependencias, pantallaDe } from "./archivos.js";
import { hereda, icono } from "./clases.js";
import * as control from "./control.js";
import { ejecutar } from "./ejecutor.js";
import { buscarRuta, padreDe, rutaDe } from "./escena.js";
import { botonIcono, elemento } from "./hojas.js";
import { heredado, ordenar } from "./propiedades.js";
import { empaquetarVisor } from "./proyecto.js";
import { escribirTscn } from "./tscn.js";
import { escribirValor, leerValor, sonIguales, T } from "./valores.js";

const ORIGEN = "2d";
const UMBRAL = 8; // Puntos que tiene que moverse el dedo para que no sea un toque.
const MARGEN_TOQUE = 22; // Un dedo no acierta en algo más pequeño.
const CUADRICULA = 16; // Píxeles del juego.
const [ZOOM_MINIMO, ZOOM_MAXIMO] = [0.05, 20];

const sinScripts = (nodo) => ({ ...nodo, script: null, hijos: nodo.hijos.map(sinScripts) });

const CARPETA = "/tmp/escena/"; // Dentro del visor: "res://" no se puede escribir.

/** @param {ReturnType<import("./documento.js").crearDocumento>} doc */
export function crearVista2D(contenedor, doc, archivos) {
  let motor = null; // El iframe, mientras la pestaña está a la vista.
  let lista = false; // Ya se le pueden pedir cosas al visor.
  let cargada = null; // Lo que está dibujando: la escena y las que lleva dentro.
  let herramienta = "mover"; // "mover" (con los tiradores de tamaño), "rotar" o "escalar".
  let cuadricula = false;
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
  const barra = elemento("div", { className: "herramientas" });
  contenedor.replaceChildren(
    elemento("div", { className: "cabecera" }, cabecera, centrar, deshacer, rehacer), lienzo, barra);

  const boton = (texto, nombreIcono, activo, accion) => {
    const b = elemento("button", {}, icono(nombreIcono), texto);
    b.onclick = () => { accion(); marcarBarra(); actualizar(); };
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

  /** Llama a una función pública de visor.gd y devuelve su respuesta. */
  function pedir(funcion, ...datos) {
    motor.ventana.respuesta = "null"; // Algunas no responden nada.
    motor.ventana[funcion](...datos);
    return JSON.parse(motor.ventana.respuesta);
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
    motor = ejecutar(lienzo, empaquetarVisor(guion, pantallaDe(archivos), archivos, () => {}), (tipo, dato) => {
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
    motor = cargada = null;
    lista = false;
    dedos.clear();
    gesto = null;
  }

  // ---------- Escena ----------

  function actualizar(origen) {
    if (contenedor.hidden) return;
    pintarCabecera();
    if (!lista) return;
    const texto = JSON.stringify(Object.fromEntries([...dependencias(archivos, doc.ruta, doc.raiz)].map((r) =>
      [CARPETA + r, escribirTscn(sinScripts(r === doc.ruta ? doc.raiz : abrirEscena(archivos, r)), CARPETA)])));
    // Lo que se arrastra aquí ya está movido en el visor.
    if (texto !== cargada && origen !== ORIGEN) {
      mostrarAviso(...(pedir("cargar", texto, CARPETA + doc.ruta) ? [] : ["Godot no ha podido cargar la escena."]));
    }
    cargada = texto;
    pedir("elegir", ruta(doc.elegido), porQueNo(doc.elegido) ? "" : herramienta, cuadricula ? CUADRICULA : 0);
  }
  doc.alCambiar(actualizar);

  const ruta = (nodo) => rutaDe(doc.raiz, nodo).join("/") || ".";

  /** Por qué no se puede usar la herramienta actual con un nodo, o null si se puede. */
  function porQueNo(nodo) {
    if (nodo === doc.raiz) return "Toca un nodo para elegirlo";
    if (!hereda(nodo.tipo, "CanvasItem")) return "No tiene posición";
    if (hereda(nodo.tipo, "Control") && hereda(padreDe(doc.raiz, nodo).tipo, "Container")) return "Lo coloca su contenedor";
    if (herramienta === "escalar") {
      // Son los dos casos en los que Godot avisa de que la escala da problemas.
      if (hereda(nodo.tipo, "CollisionShape2D")) return "Usa los tiradores de Mover";
      if (hereda(nodo.tipo, "RigidBody2D")) return "La física no permite escalarlo";
    }
    return null;
  }

  function pintarCabecera() {
    const nodo = doc.elegido;
    nombre.replaceChildren(nodo.nombre, detalle);
    cabecera.replaceChildren(icono(nodo.tipo), nombre);
    detalle.textContent = porQueNo(nodo) ?? describir(nodo);
    deshacer.disabled = !doc.puedeDeshacer;
    rehacer.disabled = !doc.puedeRehacer;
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
    const z = Math.min((ancho - 24) / pantalla.ancho, (alto - 24) / pantalla.alto);
    encuadre = { z, x: (ancho - pantalla.ancho * z) / 2, y: (alto - pantalla.alto * z) / 2 };
  }

  function encuadrar() {
    if (!lista) return;
    const d = motor.ventana.devicePixelRatio;
    pedir("encuadrar", encuadre.z * d, encuadre.x * d, encuadre.y * d, d);
  }

  // ---------- Gestos ----------

  const dedos = new Map(); // Dedo → { x, y } dentro del lienzo.
  let gesto = null; // { tipo: "toque" | "arrastre" | "desplazar" | "pinza" | "nada", ... }

  const lugar = (e) => {
    const { left, top } = gestos.getBoundingClientRect();
    return { x: e.clientX - left, y: e.clientY - top };
  };

  /** Centro y separación de los dos primeros dedos. */
  function medirPinza() {
    const [a, b] = [...dedos.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, separacion: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  }

  /** Un punto del lienzo, en píxeles del canvas. */
  const enPixeles = ({ x, y }) => [x, y].map((n) => n * motor.ventana.devicePixelRatio);

  function arrastrar(aqui) {
    gesto.cambios = pedir("arrastrar", ...enPixeles(aqui));
    detalle.textContent = gesto.cambios.texto;
  }

  /** Deja el nodo donde estaba. */
  function cancelar() {
    if (gesto?.tipo !== "arrastre") return;
    pedir("cancelar");
    pintarCabecera();
  }

  /** Pasa a la escena lo que el visor ya ha cambiado. */
  function soltar() {
    const { nodo, cambios } = gesto;
    guardarEn(nodo, cambios.nodo);
    if (nodo.props.shape) guardarEn(nodo.props.shape, cambios.forma);
    doc.cambio(ORIGEN);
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

  function tocar(aqui) {
    const rutas = pedir("tocar", ...enPixeles(aqui), MARGEN_TOQUE * motor.ventana.devicePixelRatio);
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
      const desde = lugar(e);
      gesto = { tipo: "toque", desde, tirador: pedir("tirador", ...enPixeles(desde), MARGEN_TOQUE * motor.ventana.devicePixelRatio) };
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
      if (porQueNo(nodo)) {
        gesto = { tipo: "desplazar", ...aqui };
      } else {
        pedir("empezar", gesto.tirador ?? herramienta, ...enPixeles(aqui));
        gesto = { tipo: "arrastre", nodo };
      }
    }
    if (gesto.tipo === "arrastre") {
      arrastrar(aqui);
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
    else if (gesto.tipo === "arrastre" && gesto.cambios) soltar();
    else if (gesto.tipo === "toque") tocar(gesto.desde);
    // Hasta que no se levanten todos los dedos no empieza otro gesto.
    gesto = dedos.size ? { tipo: "nada" } : null;
  }
  gestos.addEventListener("pointerup", levantar);
  gestos.addEventListener("pointercancel", levantar);

  return { abrir, cerrar };
}
