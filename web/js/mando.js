// El mando que hay debajo del juego: una cruceta, o un joystick, y hasta seis botones que pulsan acciones. Aquí, dibujarlo y los dedos; lo
// demás, en vista_mando.js.
//
// `dedos` dice qué pulsa cada dedo, y todo sale de ahí (`repasar`): lo que se ve hundido es siempre lo que el juego tiene pulsado. No se usan
// teclas, porque las acciones que se crean en la app no tienen ninguna.
import { lados, LETRAS, repartir } from "./distribucion.js";
import { elemento } from "./hojas.js";

export const DIRECCIONES = { arriba: "Arriba", izquierda: "Izquierda", derecha: "Derecha", abajo: "Abajo" };
/** Las formas de la cruceta. */
export const FORMAS = { cuatro: "Cuatro direcciones", diagonales: "Con diagonales", joystick: "Joystick" };
const VUELTA = [["derecha"], ["derecha", "abajo"], ["abajo"], ["abajo", "izquierda"], ["izquierda"], ["izquierda", "arriba"], ["arriba"], ["arriba", "derecha"]];
const CENTRO = 0.1; // Parte del ancho de la cruceta que no es ninguna dirección.
const AGUANTE = 6; // Grados que hay que pasarse para cambiar de dirección: si no, bailaría entre las dos.
const RECORRIDO = 0.32; // Cuánto se separa la palanca del centro, en partes del ancho.
const MINIMO = 0.15; // Lo que se inclina menos no cuenta: así se puede andar recto.
const CERCA = 10; // Píxeles que se perdonan alrededor de un botón.
/** Con el móvil girado. Igual que en app.css. */
export const GIRADO = matchMedia("(orientation: landscape) and (max-height: 500px)");

/**
 * @param {HTMLElement} lugar
 * @param {{ accionDe: (boton: string) => string, pulsar: (accion: string, si: boolean, fuerza?: number) => boolean, alLevantar: () => void }} juego
 *   `pulsar` dice si ha llegado, y lleva `fuerza` solo con el joystick; `alLevantar`, que se ha levantado un dedo
 */
export function crearMando(lugar, { accionDe, pulsar, alLevantar }) {
  const dedos = new Map(); // pointerId → { pieza, fuerzas: { botón: de 0 a 1 }, rumbo }
  const enviadas = new Map(); // acción → { fuerza, suave } que tiene el juego
  let encendido = false;
  let forma = "cuatro";
  let letras = [];
  let guardados = {}; // postura → lo colocado a mano
  let sitios = {}; // pieza → { x, y, t }

  const boton = (clave, dentro, nombre) => {
    const b = elemento("div", { className: `boton-mando ${clave}` }, dentro);
    b.setAttribute("role", "button");
    b.setAttribute("aria-label", nombre);
    return b;
  };
  const flechas = Object.keys(DIRECCIONES).map((clave) => boton(clave, elemento("span"), DIRECCIONES[clave]));
  const palanca = elemento("div", { className: "boton-mando palanca" });
  const piezas = { // Lo que se coloca.
    cruceta: elemento("div", { className: "pieza cruceta" }, ...flechas, palanca),
    ...Object.fromEntries(LETRAS.map((clave) => [clave, boton(`pieza ${clave}`, clave.toUpperCase(), clave.toUpperCase())])),
  };
  const botones = { ...Object.fromEntries(Object.keys(DIRECCIONES).map((clave, i) => [clave, flechas[i]])), ...piezas };
  delete botones.cruceta;
  lugar.append(...Object.values(piezas));

  // ---------- Pulsar ----------

  function repasar() {
    const pulsados = new Map(); // botón → fuerza
    for (const { fuerzas } of dedos.values()) for (const [clave, f] of Object.entries(fuerzas)) pulsados.set(clave, Math.max(f, pulsados.get(clave) ?? 0));
    const acciones = new Map(); // Dos botones pueden pulsar la misma: manda el que más.
    for (const [clave, fuerza] of pulsados) {
      const [accion, suave] = [accionDe(clave), forma === "joystick" && clave in DIRECCIONES];
      const otra = acciones.get(accion);
      if (!otra || (otra.suave && (!suave || fuerza > otra.fuerza))) acciones.set(accion, { fuerza, suave });
    }
    const soltarla = (accion) => {
      if (enviadas.get(accion).suave) pulsar(accion, false, 0);
      else pulsar(accion, false);
      enviadas.delete(accion);
    };
    for (const accion of [...enviadas.keys()]) if (!acciones.has(accion)) soltarla(accion);
    for (const [accion, nueva] of acciones) {
      const antes = enviadas.get(accion);
      if (antes?.suave === nueva.suave && antes.fuerza === nueva.fuerza) continue;
      if (antes && antes.suave !== nueva.suave) soltarla(accion);
      if (nueva.suave ? pulsar(accion, true, nueva.fuerza) : pulsar(accion, true)) enviadas.set(accion, nueva);
      else enviadas.delete(accion);
    }
    for (const [clave, b] of Object.entries(botones)) b.classList.toggle("pulsado", pulsados.has(clave) && enviadas.has(accionDe(clave)));
    palanca.classList.toggle("pulsado", Object.keys(DIRECCIONES).some((clave) => botones[clave].classList.contains("pulsado")));
  }

  const centrar = () => { palanca.style.translate = ""; };
  function soltar() {
    dedos.clear();
    centrar();
    repasar();
  }

  /** Lo que pulsa un dedo en un punto de la cruceta. `rumbo` es el que llevaba. */
  function enCruceta(e, rumbo) {
    const caja = piezas.cruceta.getBoundingClientRect();
    const [x, y] = [e.clientX - (caja.left + caja.width / 2), e.clientY - (caja.top + caja.height / 2)];
    const largo = Math.hypot(x, y);
    if (forma === "joystick") {
      const [tope, minimo] = [caja.width * RECORRIDO, caja.width * CENTRO * 0.5];
      const quita = largo > tope ? tope / largo : 1;
      palanca.style.translate = `${x * quita}px ${y * quita}px`;
      const fuerza = Math.min(1, Math.max(0, (largo - minimo) / (tope - minimo)));
      const eje = (n) => { const f = Math.round((n / (largo || 1)) * fuerza * 100) / 100; return Math.abs(f) < MINIMO ? 0 : f; };
      const [h, v] = [eje(x), eje(y)];
      return { fuerzas: { ...(h ? { [h < 0 ? "izquierda" : "derecha"]: Math.abs(h) } : {}), ...(v ? { [v < 0 ? "arriba" : "abajo"]: Math.abs(v) } : {}) } };
    }
    if (largo < caja.width * CENTRO) return { fuerzas: {} };
    const paso = forma === "diagonales" ? 45 : 90;
    const grados = (Math.atan2(y, x) * 180) / Math.PI;
    const desvio = rumbo === undefined ? 360 : Math.abs(((grados - rumbo + 540) % 360) - 180);
    if (desvio > paso / 2 + AGUANTE) rumbo = (Math.round(grados / paso) * paso + 360) % 360;
    return { rumbo, fuerzas: Object.fromEntries(VUELTA[rumbo / 45].map((clave) => [clave, 1])) };
  }

  /** La pieza que hay debajo de un dedo, o casi: los botones pequeños no se ven con el dedo encima. */
  function piezaEn(e) {
    if (piezas.cruceta.contains(e.target)) return "cruceta";
    const caja = lugar.getBoundingClientRect();
    const [x, y] = [e.clientX - caja.left, e.clientY - caja.top];
    const lejos = (clave) => Math.hypot(sitios[clave].x - x, sitios[clave].y - y) - sitios[clave].t / 2;
    const cercana = [...letras].sort((a, b) => lejos(a) - lejos(b))[0];
    return cercana && lejos(cercana) < CERCA ? cercana : undefined;
  }

  lugar.addEventListener("pointerdown", (e) => {
    const pieza = encendido && !e.button ? piezaEn(e) : undefined;
    if (!pieza) return;
    dedos.set(e.pointerId, { pieza, ...(pieza === "cruceta" ? enCruceta(e) : { fuerzas: { [pieza]: 1 } }) });
    repasar();
    try { e.target.setPointerCapture(e.pointerId); } catch { /* Ya se ha levantado. */ }
  });
  lugar.addEventListener("pointermove", (e) => {
    const dedo = dedos.get(e.pointerId);
    if (dedo?.pieza !== "cruceta") return;
    Object.assign(dedo, { rumbo: undefined }, enCruceta(e, dedo.rumbo));
    repasar();
  });
  for (const fin of ["pointerup", "pointercancel", "lostpointercapture"]) {
    lugar.addEventListener(fin, (e) => {
      if (dedos.get(e.pointerId)?.pieza === "cruceta") centrar();
      if (dedos.delete(e.pointerId)) repasar();
      if (fin === "pointerup") alLevantar();
    });
  }
  // Por si se perdiera algún final: sin dedos en la pantalla no puede quedar nada pulsado.
  for (const fin of ["touchend", "touchcancel"]) lugar.addEventListener(fin, (e) => { if (!e.touches.length) soltar(); });
  // Que tocarlo no le quite el foco al juego (Godot soltaría las acciones), ni elija texto, ni amplíe la página.
  for (const tipo of ["touchstart", "mousedown", "contextmenu"]) lugar.addEventListener(tipo, (e) => e.preventDefault(), { passive: false });

  document.addEventListener("visibilitychange", () => { if (document.hidden) soltar(); });
  addEventListener("pagehide", soltar);
  // Al tocar el juego, el foco pasa a su iframe y la app sigue delante: entonces no se suelta.
  addEventListener("blur", () => setTimeout(() => { if (!document.hasFocus()) soltar(); }));

  // ---------- Dibujar ----------

  function medir() {
    return { ancho: lugar.clientWidth, alto: lugar.clientHeight, girado: GIRADO.matches };
  }
  function dibujar(clave, { x, y, t }) {
    Object.assign(piezas[clave].style, { left: `${x - t / 2}px`, top: `${y - t / 2}px`, width: `${t}px`, height: `${t}px`, fontSize: `${t * 0.34}px` });
  }
  function colocar() {
    const hueco = medir();
    if (!hueco.ancho || !hueco.alto) return; // Escondido.
    sitios = repartir(hueco, letras, guardados[hueco.girado ? "girado" : "derecho"]);
    for (const [clave, p] of Object.entries(sitios)) dibujar(clave, p);
    const [izquierda, derecha] = hueco.girado ? lados(sitios, hueco) : [0, 0];
    document.body.style.setProperty("--mando-izquierda", `${izquierda}px`);
    document.body.style.setProperty("--mando-derecha", `${derecha}px`);
  }
  new ResizeObserver(() => { soltar(); colocar(); }).observe(lugar);

  return {
    soltar, piezas, medir, dibujar,
    get sitios() { return sitios; },
    /** Qué lleva y dónde. Hay que llamarlo cada vez que se enseña. */
    vestir(nuevo) {
      soltar();
      ({ forma, letras, guardados } = nuevo);
      piezas.cruceta.classList.toggle("joystick", forma === "joystick");
      for (const clave of LETRAS) piezas[clave].hidden = !letras.includes(clave);
      colocar();
    },
    /** Solo sirve con el juego en marcha. */
    encender(si) {
      if (!si) soltar();
      encendido = si;
      lugar.classList.toggle("apagado", !si);
    },
  };
}
