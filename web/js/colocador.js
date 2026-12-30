// Colocar las piezas del mando en su sitio de verdad: se arrastran, y la que se toca cambia de tamaño. Lo del móvil derecho y lo del girado
// va aparte. Mientras tanto, donde está el juego sale el panel con los botones.
import { aGuardar, cabe, meter, tamanos } from "./distribucion.js";
import { elemento } from "./hojas.js";

const PASO = 6; // Lo que crece o encoge con cada toque.

/**
 * @param {HTMLElement} lugar el del mando
 * @param {HTMLElement} panel
 * @param {ReturnType<import("./mando.js").crearMando>} mando
 * @param {{ guardar: (postura: "derecho" | "girado", sitios: object | null) => void, alTerminar: () => void }} app `null` es volver a lo normal
 */
export function crearColocador(lugar, panel, mando, app) {
  let abierto = false;
  let elegida = "cruceta";
  let arrastre = null; // { id, dx, dy, bueno, ahora }

  const nombre = elemento("strong");
  const nota = elemento("p");
  const cambiar = (signo, etiqueta) => {
    const b = elemento("button", { textContent: signo > 0 ? "+" : "−", className: "cuadrado", onclick: () => crecer(signo * PASO) });
    b.setAttribute("aria-label", etiqueta);
    return b;
  };
  panel.append(
    elemento("p", { textContent: "Arrastra cada pieza a su sitio. Toca una para cambiarle el tamaño." }),
    elemento("div", { className: "fila" }, cambiar(-1, "Más pequeño"), nombre, cambiar(1, "Más grande")),
    nota,
    elemento("div", { className: "fila" },
      elemento("button", { textContent: "Volver a lo normal", onclick: () => { app.guardar(postura(), null); ver(); } }),
      elemento("button", { textContent: "Hecho", className: "principal", onclick: () => cerrar() })));

  const postura = () => (mando.medir().girado ? "girado" : "derecho");
  const otras = () => Object.entries(mando.sitios).filter(([clave]) => clave !== elegida).map(([, p]) => p);

  function ver(aviso) {
    if (!(elegida in mando.sitios)) elegida = "cruceta";
    for (const [clave, pieza] of Object.entries(mando.piezas)) {
      pieza.classList.toggle("elegida", abierto && clave === elegida);
      pieza.classList.remove("choca");
    }
    nombre.textContent = elegida === "cruceta" ? "Cruceta" : `Botón ${elegida.toUpperCase()}`;
    nota.textContent = aviso ?? (postura() === "girado" ? "Esto es con el móvil girado. Derecho, se coloca aparte."
      : "Esto es con el móvil derecho. Gíralo para colocar el mando cuando juegas en horizontal.");
  }

  /** Se guardan todas, aunque solo cambie una: si no, al añadir un botón se moverían las demás. */
  function guardar(p) {
    const hueco = mando.medir();
    app.guardar(postura(), Object.fromEntries(Object.entries({ ...mando.sitios, [elegida]: p }).map(([clave, q]) => [clave, aGuardar(q, hueco)])));
    ver();
  }

  function crecer(cuanto) {
    const [menor, mayor] = tamanos(elegida, mando.medir());
    const actual = mando.sitios[elegida];
    const p = meter({ ...actual, t: Math.min(Math.max(actual.t + cuanto, menor), mayor) }, mando.medir());
    if (p.t === actual.t) return ver(cuanto > 0 ? "No puede ser más grande." : "No puede ser más pequeño.");
    if (!cabe(p, otras())) return ver("Más grande tocaría a otra pieza. Sepáralas primero.");
    guardar(p);
  }

  const punto = (e) => {
    const caja = lugar.getBoundingClientRect();
    return { x: e.clientX - caja.left, y: e.clientY - caja.top };
  };
  lugar.addEventListener("pointerdown", (e) => {
    const clave = abierto && !arrastre && Object.keys(mando.sitios).find((c) => mando.piezas[c].contains(e.target));
    if (!clave) return;
    elegida = clave;
    const p = mando.sitios[clave];
    const { x, y } = punto(e);
    arrastre = { id: e.pointerId, dx: p.x - x, dy: p.y - y, bueno: null };
    ver();
    try { e.target.setPointerCapture(e.pointerId); } catch { /* Ya se ha levantado. */ }
  });
  lugar.addEventListener("pointermove", (e) => {
    if (arrastre?.id !== e.pointerId) return;
    const { x, y } = punto(e);
    const p = meter({ x: x + arrastre.dx, y: y + arrastre.dy, t: mando.sitios[elegida].t }, mando.medir());
    const vale = cabe(p, otras());
    if (vale) arrastre.bueno = p;
    mando.dibujar(elegida, p);
    mando.piezas[elegida].classList.toggle("choca", !vale);
  });
  for (const fin of ["pointerup", "pointercancel"]) {
    lugar.addEventListener(fin, (e) => {
      if (arrastre?.id !== e.pointerId) return;
      const { bueno } = arrastre; // Encima de otra no se queda: vuelve al último sitio que valía.
      arrastre = null;
      if (bueno) guardar(bueno);
      else { mando.dibujar(elegida, mando.sitios[elegida]); ver(); }
    });
  }
  addEventListener("resize", () => { // Al girar el móvil.
    arrastre = null;
    if (abierto) requestAnimationFrame(() => ver());
  });

  function abrir(si) {
    abierto = si;
    arrastre = null;
    panel.hidden = !si;
    lugar.classList.toggle("colocando", si);
    ver();
  }
  function cerrar() {
    abrir(false);
    app.alTerminar();
  }
  return { abrir: () => abrir(true), cerrar };
}
