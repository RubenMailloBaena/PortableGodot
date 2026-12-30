// Lo que se puede hacer en una casilla con un número, además de escribirlo: cuentas y arrastrar.
import { elemento } from "./hojas.js";

const SIGNOS = ["+", "−", "×", "÷", "(", ")"];

/** "64*3", "(10 + 2) / 4", "1,5 × 2" → su resultado, o NaN si no se entiende. */
export function calcular(texto) {
  const piezas = texto.replaceAll(",", ".").replaceAll("×", "*").replaceAll("÷", "/").replaceAll("−", "-").match(/\d+\.(?!\d)|\d*\.?\d+(?:e[-+]?\d+)?|[^\s]/gi) ?? [];
  let i = 0;
  const suma = () => {
    let n = producto();
    while (/^[+-]$/.test(piezas[i])) n = piezas[i++] === "+" ? n + producto() : n - producto();
    return n;
  };
  const producto = () => {
    let n = uno();
    while (/^[*/%]$/.test(piezas[i])) {
      const signo = piezas[i++];
      const otro = uno();
      n = signo === "*" ? n * otro : signo === "/" ? n / otro : n % otro;
    }
    return n;
  };
  const uno = () => {
    const pieza = piezas[i++];
    if (pieza === "-") return -uno();
    if (pieza === "+") return uno();
    if (pieza !== "(") return pieza === undefined ? NaN : Number(pieza);
    const n = suma();
    return piezas[i++] === ")" ? n : NaN;
  };
  const n = suma();
  return i === piezas.length && Number.isFinite(n) ? n : NaN;
}

/** Cuánto cambia el número con cada paso del dedo: más cuanto más grande es, o según lo que puede valer. */
function pasoDe(valor, { minimo, maximo, entero, unidad, grados, salto }) {
  const ancho = maximo - minimo;
  const base = ancho > 0 && ancho <= 10000 ? ancho : Math.abs(valor);
  const quiere = Math.max(base, 1) / 100;
  const decena = 10 ** Math.floor(Math.log10(quiere));
  const paso = Math.max(decena * (quiere / decena >= 5 ? 5 : quiere / decena >= 2 ? 2 : 1), salto); // 1, 2, 5, 10, 20…
  return grados ? 1 : entero || unidad === "px" ? Math.max(1, Math.round(paso)) : paso;
}

/** Arrastrar a los lados sobre la casilla cambia el número. Hasta que se suelta, solo se ve en ella: así es un solo cambio.
 *  @param {{ leer(): number | undefined, enseñar(n: number): void, poner(n: number): void }} acceso */
export function arrastrable(campo, limites, { leer, enseñar, poner }) {
  let dedo = null; // { id, x, y, inicial, paso, largo, nuevo }
  campo.addEventListener("pointerdown", (e) => {
    const inicial = leer();
    if (e.button || inicial === undefined || document.activeElement === campo) return; // Escribiendo, el dedo mueve el cursor.
    const paso = pasoDe(inicial, limites);
    dedo = { id: e.pointerId, x: e.clientX, y: e.clientY, inicial, paso, largo: limites.entero && Math.abs(inicial) < 20 ? 8 : 2, nuevo: undefined };
  });
  campo.addEventListener("dragstart", (e) => e.preventDefault()); // Con un ratón, se llevaría el texto.
  campo.addEventListener("pointermove", (e) => {
    if (dedo?.id !== e.pointerId) return;
    if (dedo.nuevo === undefined) {
      const [x, y] = [Math.abs(e.clientX - dedo.x), Math.abs(e.clientY - dedo.y)];
      if (y > 8 && y >= x) dedo = null; // Está desplazando la lista.
      if (!dedo || x < 8) return;
      dedo.x = e.clientX;
      campo.blur();
      campo.classList.add("arrastrando");
      try { campo.setPointerCapture(e.pointerId); } catch { /* Ya se ha levantado. */ }
    }
    const pasos = Math.trunc((e.clientX - dedo.x) / dedo.largo);
    dedo.nuevo = Math.min(limites.maximo, Math.max(limites.minimo, Number((dedo.inicial + pasos * dedo.paso).toFixed(4))));
    enseñar(dedo.nuevo);
  });
  for (const fin of ["pointerup", "pointercancel"]) {
    campo.addEventListener(fin, (e) => {
      if (dedo?.id !== e.pointerId) return;
      const { nuevo, inicial } = dedo;
      dedo = null;
      if (nuevo === undefined) return;
      campo.classList.remove("arrastrando");
      if (fin === "pointerup") poner(nuevo);
      else enseñar(inicial);
    });
  }
}

/** Los signos que no tiene el teclado de números del iPhone, y el resultado. Salen encima del teclado mientras se escribe. */
let franja = null;
export function ponerSignos(campo) {
  quitarSignos();
  const resultado = elemento("output");
  const calculado = () => {
    const n = calcular(campo.value);
    resultado.textContent = /^\s*[-−]?[\d.,]*\s*$/.test(campo.value) ? "" : Number.isNaN(n) ? "= …" : `= ${Number(n.toFixed(4))}`;
  };
  franja = elemento("div", { className: "calculo" }, ...SIGNOS.map((signo) => {
    const b = elemento("button", { type: "button", textContent: signo, onclick: () => {
      const { value, selectionStart: desde, selectionEnd: hasta } = campo;
      // Al entrar está todo elegido: un signo sigue la cuenta, no borra lo que había.
      const todo = value && desde === 0 && hasta === value.length && signo !== "(";
      campo.setRangeText(signo, todo ? hasta : desde, hasta, "end");
      calculado();
    } });
    b.tabIndex = -1;
    return b;
  }), resultado);
  for (const tipo of ["pointerdown", "mousedown"]) franja.addEventListener(tipo, (e) => e.preventDefault()); // Que no se cierre el teclado.
  campo.addEventListener("input", calculado);
  franja.alQuitar = () => campo.removeEventListener("input", calculado);
  (campo.closest("dialog") ?? document.body).append(franja);
  campo.scrollIntoView({ block: "nearest" });
}
export function quitarSignos() {
  franja?.alQuitar();
  franja?.remove();
  franja = null;
}
