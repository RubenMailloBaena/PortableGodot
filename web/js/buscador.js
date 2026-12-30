// La barra de buscar y reemplazar del editor. Solo trata el script abierto: en todos a la vez busca js/vista_buscar.js.
import { botonIcono, elemento } from "./hojas.js";

function campo(nombre, tipo = "text") {
  const c = elemento("input", { type: tipo, placeholder: nombre, autocomplete: "off", spellcheck: false, enterKeyHint: tipo === "search" ? "search" : "done" });
  for (const atributo of ["autocapitalize", "autocorrect"]) c.setAttribute(atributo, "off");
  c.setAttribute("aria-label", nombre);
  return c;
}

/**
 * @param {{ texto: () => string, cambiar: (texto: string, cursor: number) => void, enderezar: (t: string) => string,
 *   marcar: (hallados: { i: number, largo: number }[], actual: number) => void,
 *   alCerrar: (hallado: { i: number, largo: number } | undefined, conTeclado: boolean) => void }} editor
 *   Mientras se escribe aquí no se toca la selección del editor: en iOS le daría el foco.
 */
export function crearBuscador({ texto, cambiar, enderezar, marcar, alCerrar }) {
  let hallados = [];
  let actual = -1;
  let desde = 0; // Dónde estaba el cursor al abrir: se empieza por lo que haya más abajo.

  const que = campo("Buscar", "search");
  const por = campo("Cambiar por");
  const cuenta = elemento("small");
  cuenta.setAttribute("role", "status");
  const bMayusculas = elemento("button", { textContent: "Aa", onclick: () => {
    bMayusculas.setAttribute("aria-pressed", bMayusculas.getAttribute("aria-pressed") !== "true");
    buscar();
  } });
  bMayusculas.setAttribute("aria-label", "Distinguir mayúsculas");
  bMayusculas.setAttribute("aria-pressed", "false");
  const bUno = elemento("button", { textContent: "Cambiar", onclick: () => cambiarUno() });
  const bTodos = elemento("button", { textContent: "Todos", onclick: () => cambiarTodos() });
  const flechas = [botonIcono("MoveUp", "El anterior", () => ir(actual - 1)), botonIcono("MoveDown", "El siguiente", () => ir(actual + 1))];
  const barra = elemento("div", { className: "buscador", hidden: true },
    elemento("div", {}, que, cuenta, ...flechas, botonIcono("Close", "Cerrar", () => cerrar())),
    elemento("div", {}, por, bMayusculas, bUno, bTodos));
  // Los botones no quitan el foco al campo, y así no se cierra el teclado.
  barra.addEventListener("mousedown", (e) => { if (e.target.closest("button")) e.preventDefault(); });

  function hallar() {
    const buscado = enderezar(que.value);
    if (!buscado) return [];
    const patron = new RegExp(buscado.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), bMayusculas.getAttribute("aria-pressed") === "true" ? "gu" : "giu");
    return [...texto().matchAll(patron)].map((m) => ({ i: m.index, largo: m[0].length }));
  }

  function pintar(aviso) {
    cuenta.textContent = aviso ?? (!que.value ? "" : hallados.length ? `${actual + 1} de ${hallados.length}` : "0");
    for (const b of [...flechas, bUno, bTodos]) b.disabled = !hallados.length;
    marcar(hallados, actual);
  }

  function ir(n) {
    if (!hallados.length) return;
    actual = (n + hallados.length) % hallados.length;
    desde = hallados[actual].i;
    pintar();
  }

  function buscar(aviso) {
    hallados = hallar();
    actual = hallados.length ? Math.max(0, hallados.findIndex((h) => h.i >= desde)) : -1;
    pintar(aviso);
  }

  function cambiarUno() {
    const { i, largo } = hallados[actual] ?? {};
    if (i === undefined) return;
    const nuevo = enderezar(por.value);
    desde = i + nuevo.length;
    cambiar(texto().slice(0, i) + nuevo + texto().slice(i + largo), desde);
    buscar();
  }

  function cambiarTodos() {
    if (!hallados.length) return;
    const [antes, nuevo, n] = [texto(), enderezar(por.value), hallados.length];
    let hecho = "";
    let fin = 0;
    for (const { i, largo } of hallados) {
      hecho += antes.slice(fin, i) + nuevo;
      fin = i + largo;
    }
    desde = 0;
    cambiar(hecho + antes.slice(fin), hecho.length);
    buscar(n === 1 ? "1 cambiado" : `${n} cambiados`);
  }

  function cerrar(avisar = true) {
    if (barra.hidden) return;
    const conTeclado = barra.contains(document.activeElement);
    const hallado = hallados[actual];
    barra.hidden = true;
    hallados = [];
    marcar([], -1);
    if (avisar) alCerrar(hallado, conTeclado);
  }

  que.oninput = () => buscar();
  que.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); ir(actual + (e.shiftKey ? -1 : 1)); } };
  por.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); cambiarUno(); } };
  barra.onkeydown = (e) => { if (e.key === "Escape") { e.preventDefault(); cerrar(); } };

  return {
    elemento: barra,
    get abierto() { return !barra.hidden; },
    /** @param {string} elegido lo que haya seleccionado en el editor, para buscarlo */
    abrir(elegido, cursor) {
      if (elegido && !elegido.includes("\n")) que.value = elegido;
      desde = cursor;
      barra.hidden = false;
      que.focus({ preventScroll: true });
      que.select();
      buscar();
    },
    cerrar,
    /** El texto ha cambiado desde fuera. */
    repasar() { if (!barra.hidden) buscar(); },
  };
}
