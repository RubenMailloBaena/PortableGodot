// Hojas (diálogos) pensadas para el dedo.
import { icono } from "./clases.js";

export function elemento(etiqueta, propiedades = {}, ...hijos) {
  const e = Object.assign(document.createElement(etiqueta), propiedades);
  e.append(...hijos);
  return e;
}

/** Abre una hoja y devuelve la función que la cierra. */
export function abrirHoja(titulo, contenido, alCerrar) {
  const hoja = elemento("dialog");
  // El foco va al título: así el teclado no aparece hasta que se toca un campo.
  const encabezado = elemento("h2", { textContent: titulo, tabIndex: -1, autofocus: true });
  const cerrar = () => hoja.close();
  hoja.append(
    elemento("div", { className: "titulo" }, encabezado,
      elemento("button", { textContent: "Cerrar", onclick: cerrar })),
    ...contenido);
  hoja.setAttribute("aria-label", titulo);
  hoja.onclick = (e) => { // Tocar fuera, es decir, por debajo de la hoja.
    if (e.target === hoja && e.clientY > hoja.getBoundingClientRect().bottom) cerrar();
  };
  hoja.onclose = () => { hoja.remove(); alCerrar?.(); };
  document.body.append(hoja);
  hoja.showModal();
  return cerrar;
}

/** Cierra todas las hojas, de la de encima a la de debajo. */
export function cerrarHojas() {
  for (const hoja of [...document.querySelectorAll("dialog")].reverse()) hoja.close();
}

/** Tocar un botón no siempre quita el foco al campo que se está editando (en iOS, casi
 *  nunca): se suelta antes, para que guarde su valor y no se pierda. */
export function soltarAlTocar(contenedor) {
  contenedor.addEventListener("click", (e) => {
    const campo = document.activeElement;
    if (!contenedor.contains(campo) || campo.contains(e.target) || e.target.closest(".calculo")) return;
    const esSuSigno = e.target.closest(".numero")?.contains(campo);
    if (!esSuSigno && e.target.closest("button, select, summary, input, canvas")) campo.blur();
  }, true);
}

/** Un campo de js/campos.js con su etiqueta, como en el Inspector. */
export function conEtiqueta(campo, etiqueta, valor) {
  campo.mostrar(valor);
  return elemento("div", { className: `propiedad${campo.ancho ? " ancha" : ""}` },
    elemento("span", { className: "etiqueta", textContent: etiqueta }), campo.elemento);
}

/** Fila de una lista: icono, texto, acción y, si hace falta, una explicación debajo. */
export const fila = (nombreIcono, texto, accion, detalle) =>
  elemento("button", { onclick: accion }, icono(nombreIcono),
    elemento("span", {}, texto, ...(detalle ? [elemento("small", { textContent: detalle })] : [])));

/** Pide un texto. Devuelve null si se cierra sin aceptar.
 *  @param {(texto: string) => string | null} [revisar] dice por qué no vale, y entonces se sigue pidiendo
 *  @param {HTMLElement[]} [debajo] lo que va debajo del campo */
export function pedirTexto(titulo, valor, boton, revisar, debajo = []) {
  return new Promise((resolver) => {
    let resultado = null;
    const campo = elemento("input", { value: valor, autocomplete: "off", spellcheck: false, enterKeyHint: "done" });
    campo.setAttribute("autocapitalize", "off");
    campo.setAttribute("autocorrect", "off");
    campo.setAttribute("aria-label", titulo);
    const formulario = elemento("form", {}, campo, elemento("button", { textContent: boton, className: "principal" }));
    const error = elemento("p", { className: "error", hidden: true });
    const cerrar = abrirHoja(titulo, [formulario, error, ...debajo], () => resolver(resultado));
    formulario.onsubmit = (e) => {
      e.preventDefault();
      error.textContent = revisar?.(campo.value) ?? "";
      error.hidden = !error.textContent;
      if (error.textContent) return;
      resultado = campo.value;
      cerrar();
    };
    campo.focus();
    campo.select();
  });
}

/** Pregunta antes de hacer algo que no se puede deshacer. */
export function confirmar(titulo, frases, boton) {
  return new Promise((resolver) => {
    let resultado = false;
    const cerrar = abrirHoja(titulo, [
      ...frases.map((textContent) => elemento("p", { textContent })),
      elemento("button", { textContent: boton, className: "parar", onclick: () => { resultado = true; cerrar(); } }),
    ], () => resolver(resultado));
  });
}

/** Botón cuadrado con un icono; el texto es para el lector de pantalla. */
export function botonIcono(nombre, texto, accion, clase = "") {
  const b = elemento("button", { onclick: accion, className: `cuadrado ${clase}` }, icono(nombre));
  b.setAttribute("aria-label", texto);
  return b;
}
