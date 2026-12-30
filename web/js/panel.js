// Panel de print() y errores. Agrupa las líneas por fotograma y conserva solo
// las últimas: un print() dentro de _process no debe agotar la memoria.

const MAXIMO = 400;
const ERRORES = 100; // De esas, las que se guardan para errores: un print en cada fotograma los echaría en segundos.

const LUGAR = /\bres:\/\/([^\s:()]+\.gd(?:shader)?):(\d+)/;

/** @param {(ruta: string, linea: number) => void} alTocar se ha tocado un error que dice dónde está; la línea, desde 0
 *  @param {(ruta: string) => boolean} esDelProyecto */
export function crearPanel(elemento, alTocar, esDelProyecto) {
  let pendientes = [];
  let suError = []; // Las líneas del último error, mientras no se sepa dónde está: Godot lo dice después.
  let programado = false;

  function volcar() {
    programado = false;
    const abajo = elemento.scrollHeight - elemento.scrollTop - elemento.clientHeight < 40;
    const nuevas = pendientes.slice(-MAXIMO).map((p) => {
      p.linea = document.createElement("div");
      p.linea.className = p.clase;
      p.linea.textContent = p.texto;
      if (p.lugar) enlazar(p);
      return p.linea;
    });
    pendientes = [];
    elemento.append(...nuevas);
    const errores = elemento.getElementsByClassName("error");
    for (let sobran = elemento.childElementCount - MAXIMO; sobran > 0; sobran--) {
      (errores.length > ERRORES ? elemento.firstElementChild : elemento.querySelector(":scope > :not(.error)")).remove();
    }
    if (abajo) elemento.scrollTop = elemento.scrollHeight;
  }

  function enlazar({ linea, lugar }) {
    linea.classList.add("con-lugar");
    linea.setAttribute("role", "link");
    linea.onclick = () => {
      if (getSelection().isCollapsed) alTocar(...lugar); // Si no, se está copiando.
    };
  }

  /** Dónde está el error, si lo dice esta línea. Vale también para las suyas que han salido antes. */
  function buscarLugar(p) {
    const [, ruta, linea] = p.texto.match(LUGAR) ?? [];
    if (ruta && esDelProyecto(ruta)) {
      p.lugar = [ruta, linea - 1];
      for (const previa of suError) {
        previa.lugar = p.lugar;
        if (previa.linea) enlazar(previa);
      }
      suError = [];
    } else if (/^\S/.test(p.texto)) suError = [p];
    else if (suError.length) suError.push(p);
  }

  return {
    escribir(texto, clase = "salida") {
      const p = { texto, clase };
      if (clase === "error") buscarLugar(p);
      pendientes.push(p);
      if (pendientes.length > MAXIMO * 2) pendientes = pendientes.slice(-MAXIMO);
      if (!programado) {
        programado = true;
        setTimeout(volcar, 50);
      }
    },
    /** Los errores que hay a la vista, sin repetir. */
    get errores() {
      return [...new Set([...elemento.querySelectorAll(".error")].map((linea) => linea.textContent))];
    },
    limpiar() {
      pendientes = [];
      suError = [];
      elemento.replaceChildren();
    },
  };
}
