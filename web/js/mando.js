// El mando que hay debajo del juego: una cruceta y dos botones que pulsan acciones. Aquí, los dedos; lo demás, en vista_mando.js.
//
// `dedos` dice qué botón tiene debajo cada dedo, y todo sale de ahí (`repasar`): lo que se ve hundido es siempre lo que el juego
// tiene pulsado. No se usan teclas, porque las acciones que se crean en la app no tienen ninguna.
import { elemento } from "./hojas.js";

/** Los botones: clave → cómo se llama. */
export const BOTONES = { arriba: "Arriba", izquierda: "Izquierda", derecha: "Derecha", abajo: "Abajo", a: "A", b: "B" };
const HACIA = { arriba: [0, -1], izquierda: [-1, 0], derecha: [1, 0], abajo: [0, 1] };
const CENTRO = 0.1; // Parte del ancho de la cruceta que no es ninguna dirección.
const AGUANTE = 1.25; // Cuánto hay que pasarse de la diagonal para cambiar de dirección: si no, bailaría entre las dos.

/** Hacia dónde cae un punto de la cruceta, o null si está en el centro. */
function direccionEn(caja, e, actual) {
  const x = e.clientX - (caja.left + caja.width / 2);
  const y = e.clientY - (caja.top + caja.height / 2);
  if (Math.hypot(x, y) < caja.width * CENTRO) return null;
  if (actual) {
    const [a, b] = HACIA[actual];
    if ((x * a + y * b) * AGUANTE >= Math.abs(x * b + y * a)) return actual;
  }
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? "izquierda" : "derecha";
  return y < 0 ? "arriba" : "abajo";
}

/**
 * @param {HTMLElement} lugar
 * @param {{ accionDe: (boton: string) => string, pulsar: (accion: string, si: boolean) => boolean, alLevantar: () => void }} juego
 *   `pulsar` dice si ha llegado; `alLevantar`, que se ha levantado un dedo
 */
export function crearMando(lugar, { accionDe, pulsar, alLevantar }) {
  const dedos = new Map(); // pointerId → botón, o null en el centro de la cruceta
  const pulsados = new Map(); // botón → la acción que pulsó
  let encendido = false;

  const boton = (clave) => {
    const b = elemento("div", { className: `boton-mando ${clave}` }, elemento("span", { textContent: HACIA[clave] ? "" : BOTONES[clave] }));
    b.setAttribute("role", "button");
    b.setAttribute("aria-label", BOTONES[clave]);
    return b;
  };
  const botones = Object.fromEntries(Object.keys(BOTONES).map((clave) => [clave, boton(clave)]));
  const cruceta = elemento("div", { className: "cruceta" }, ...Object.keys(HACIA).map((clave) => botones[clave]));
  const letras = elemento("div", { className: "letras" }, botones.b, botones.a);
  lugar.append(cruceta, letras);

  function repasar() {
    const debajo = new Set(dedos.values());
    for (const [clave, accion] of [...pulsados]) {
      if (debajo.has(clave)) continue;
      pulsados.delete(clave);
      botones[clave].classList.remove("pulsado");
      if (![...pulsados.values()].includes(accion)) pulsar(accion, false); // Dos botones pueden pulsar la misma.
    }
    for (const clave of debajo) {
      if (!clave || pulsados.has(clave)) continue;
      const accion = accionDe(clave);
      if (![...pulsados.values()].includes(accion) && !pulsar(accion, true)) continue;
      pulsados.set(clave, accion);
      botones[clave].classList.add("pulsado");
    }
  }

  function soltar() {
    dedos.clear();
    repasar();
  }

  const debajoDe = (e, actual) => {
    if (cruceta.contains(e.target)) return direccionEn(cruceta.getBoundingClientRect(), e, actual);
    return ["a", "b"].find((clave) => botones[clave].contains(e.target));
  };
  lugar.addEventListener("pointerdown", (e) => {
    const donde = debajoDe(e);
    if (!encendido || donde === undefined || e.button) return;
    dedos.set(e.pointerId, donde);
    repasar();
    try { e.target.setPointerCapture(e.pointerId); } catch { /* Ya se ha levantado. */ }
  });
  lugar.addEventListener("pointermove", (e) => {
    if (!dedos.has(e.pointerId) || !cruceta.contains(e.target)) return;
    const [antes, ahora] = [dedos.get(e.pointerId), debajoDe(e, dedos.get(e.pointerId))];
    if (antes === ahora) return;
    dedos.set(e.pointerId, ahora);
    repasar();
  });
  for (const fin of ["pointerup", "pointercancel", "lostpointercapture"]) {
    lugar.addEventListener(fin, (e) => {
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

  return {
    soltar,
    /** Solo sirve con el juego en marcha. */
    encender(si) {
      if (!si) soltar();
      encendido = si;
      lugar.classList.toggle("apagado", !si);
    },
  };
}
