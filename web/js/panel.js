// Panel de print() y errores. Agrupa las líneas por fotograma y conserva solo
// las últimas: un print() dentro de _process no debe agotar la memoria.

const MAXIMO = 400;

export function crearPanel(elemento) {
  let pendientes = [];
  let programado = false;

  function volcar() {
    programado = false;
    const abajo = elemento.scrollHeight - elemento.scrollTop - elemento.clientHeight < 40;
    const nuevas = pendientes.slice(-MAXIMO).map(({ texto, clase }) => {
      const linea = document.createElement("div");
      linea.className = clase;
      linea.textContent = texto;
      return linea;
    });
    pendientes = [];
    elemento.append(...nuevas);
    while (elemento.childElementCount > MAXIMO) elemento.firstElementChild.remove();
    if (abajo) elemento.scrollTop = elemento.scrollHeight;
  }

  return {
    escribir(texto, clase = "salida") {
      pendientes.push({ texto, clase });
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
      elemento.replaceChildren();
    },
  };
}
