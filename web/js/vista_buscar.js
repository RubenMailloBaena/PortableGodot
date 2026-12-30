// Hoja Buscar: un texto en todos los scripts, shaders y .json del proyecto.
import { guionesDe } from "./archivos.js";
import { abrirHoja, elemento } from "./hojas.js";
import { jsonDe } from "./json.js";
import { shadersDe } from "./shader.js";

const MAXIMO = 200; // Líneas que se enseñan.
const ANTES = 24; // Letras que se ven por delante de lo hallado.

let ultimo = ""; // Lo último que se buscó, para seguir con el resultado siguiente.

/** Las líneas que lo contienen, sin distinguir mayúsculas: [{ ruta, linea (desde 0), columna, texto }]. */
export function buscar(archivos, que) {
  const patron = new RegExp(que.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "iu");
  return [...guionesDe(archivos), ...shadersDe(archivos), ...jsonDe(archivos)].flatMap((ruta) => archivos[ruta].split("\n").flatMap((texto, linea) => {
    const m = patron.exec(texto);
    return m ? [{ ruta, linea, columna: m.index, largo: m[0].length, texto }] : [];
  }));
}

/** Cómo se ve uno: su número de línea y su texto, con lo hallado señalado. */
export function verHallado(h) {
  const primera = h.texto.search(/\S/);
  const desde = Math.max(primera, h.columna > ANTES * 1.5 ? h.columna - ANTES : 0);
  const fin = h.columna + h.largo;
  return [elemento("small", { textContent: h.linea + 1 }),
    elemento("code", {}, (desde > primera ? "…" : "") + h.texto.slice(Math.min(desde, h.columna), h.columna),
      elemento("mark", { textContent: h.texto.slice(h.columna, fin) }), h.texto.slice(fin, fin + 120))];
}

/** @param {(hallado: ReturnType<typeof buscar>[0]) => void} alElegir */
export function abrirBuscar(archivos, alElegir) {
  const campo = elemento("input", { type: "search", value: ultimo, placeholder: "Nombre, función o texto", autocomplete: "off", spellcheck: false, enterKeyHint: "search" });
  campo.setAttribute("autocapitalize", "off");
  campo.setAttribute("autocorrect", "off");
  campo.setAttribute("aria-label", "Texto que se busca");
  const resumen = elemento("p", { className: "resumen" });
  resumen.setAttribute("role", "status");
  const lista = elemento("div", { className: "lista hallados" });

  const crearFila = (h) => elemento("button", { onclick: () => { cerrar(); alElegir(h); } }, ...verHallado(h));

  function pintar() {
    ultimo = campo.value;
    const hallados = ultimo.trim() ? buscar(archivos, ultimo) : [];
    const vistos = hallados.slice(0, MAXIMO);
    lista.replaceChildren(...[...Map.groupBy(vistos, (h) => h.ruta)].flatMap(([ruta, suyos]) => [elemento("h3", { textContent: ruta }), ...suyos.map(crearFila)]));
    lista.scrollTop = 0;
    const n = hallados.length;
    resumen.textContent = !ultimo.trim() ? "" : !n ? "No está en ningún script ni shader."
      : n > MAXIMO ? `Está en ${n} líneas. Se ven las ${MAXIMO} primeras.` : n === 1 ? "Está en 1 línea." : `Está en ${n} líneas.`;
  }
  campo.oninput = pintar;
  campo.onkeydown = (e) => { if (e.key === "Enter") campo.blur(); }; // Deja ver los resultados sin el teclado.
  const cerrar = abrirHoja("Buscar en los scripts", [campo, resumen, lista]);
  pintar();
  if (!ultimo) campo.focus();
}
