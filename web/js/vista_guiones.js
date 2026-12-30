// Lo que hay sobre el editor de la pestaña Script: las pestañas de los últimos archivos, el botón de volver y la lista de funciones.
import { botonIcono, abrirHoja, elemento, fila } from "./hojas.js";
import { icono } from "./clases.js";
import { esJson } from "./json.js";
import { esShader } from "./shader.js";

const MAXIMO = 6; // Pestañas.
const SALTOS = 50; // Sitios a los que se puede volver.

/**
 * @param {HTMLElement} barra
 * @param {{ archivos: () => Record<string, string>, leer: () => Record<string, number>, guardar: () => void,
 *   abrir: (ruta: string) => void, volver: (sitio: { ruta: string, cursor: number, x: number, y: number }) => void, alCambiarVuelta: (hay: boolean) => void }} app
 *   `leer` da las pestañas del proyecto: ruta → cuándo se vio por última vez. Van en el orden en que se abrieron.
 */
export function crearPestanas(barra, { archivos, leer, guardar, abrir, volver, alCambiarVuelta }) {
  let actual = null;
  let saltos = [];
  const bVolver = botonIcono("Back", "Volver a donde estabas", () => deshacerSalto(), "volver");
  const lista = elemento("div", { className: "pestanas" });
  barra.replaceChildren(bVolver, lista);

  const nombreDe = (ruta, todas) => {
    const corto = ruta.split("/").at(-1);
    return todas.some((r) => r !== ruta && r.split("/").at(-1) === corto) ? ruta : corto.replace(/\.gd$/, "");
  };

  function pintar() {
    const rutas = Object.keys(leer());
    bVolver.hidden = !saltos.length;
    lista.hidden = rutas.length < 2;
    barra.hidden = bVolver.hidden && lista.hidden;
    const { scrollLeft } = lista;
    lista.replaceChildren(...rutas.map((ruta) => {
      const b = elemento("button", { onclick: () => abrir(ruta) }, ...(esShader(ruta) ? [icono("Shader")] : esJson(ruta) ? [icono("FileList")] : []), nombreDe(ruta, rutas).replace(/\.(gdshader|json)$/, ""));
      if (ruta === actual) b.setAttribute("aria-current", "true");
      return b;
    }));
    lista.scrollLeft = scrollLeft;
    lista.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    alCambiarVuelta(!bVolver.hidden);
  }

  function deshacerSalto() {
    const sitio = saltos.pop();
    if (sitio) volver(sitio);
    pintar();
  }

  /** Quita lo que ya no existe. */
  function limpiar() {
    const rutas = leer();
    for (const ruta of Object.keys(rutas)) if (!(ruta in archivos())) delete rutas[ruta];
    saltos = saltos.filter((s) => s.ruta in archivos());
  }

  return {
    pintar,
    volver: deshacerSalto,
    /** Se está viendo este, o ninguno. */
    usar(ruta) {
      limpiar();
      actual = ruta;
      const rutas = leer();
      if (ruta) rutas[ruta] = Date.now();
      const viejas = Object.keys(rutas).sort((a, b) => rutas[b] - rutas[a]).slice(MAXIMO);
      for (const r of viejas) if (r !== ruta) delete rutas[r];
      guardar();
      pintar();
    },
    /** El último que se vio, si sigue existiendo. */
    get ultimo() {
      limpiar();
      const rutas = leer();
      return Object.keys(rutas).sort((a, b) => rutas[b] - rutas[a])[0] ?? null;
    },
    /** Antes de saltar a otro sitio. */
    apuntar(sitio) {
      saltos.push(sitio);
      if (saltos.length > SALTOS) saltos.shift();
      pintar();
    },
    olvidar() { saltos = []; },
    /** Han cambiado de ruta (Map de la de antes a la nueva): sus pestañas siguen en su sitio. */
    renombrar(nuevas) {
      const rutas = leer();
      const antes = Object.entries(rutas);
      for (const [r] of antes) delete rutas[r];
      for (const [r, cuando] of antes) rutas[nuevas.get(r) ?? r] = cuando;
      saltos = saltos.map((s) => ({ ...s, ruta: nuevas.get(s.ruta) ?? s.ruta }));
    },
  };
}

/** Hoja con las funciones de un script. @param {{ nombre: string, linea: number }[]} funciones @param {number} cursor la línea en la que se está
 *  @param {{ plegadas: boolean, plegar: () => void }} pliegues si hay alguna plegada, y lo que las pliega o despliega todas */
export function abrirFunciones(ruta, funciones, cursor, alElegir, { plegadas, plegar }) {
  const actual = funciones.findLast((f) => f.linea <= cursor);
  const cerrar = abrirHoja(`Funciones de ${ruta}`, [funciones.length
    ? elemento("div", { className: "lista funciones" }, fila("FoldableContainer", plegadas ? "Desplegar todas" : "Plegar todas", () => { cerrar(); plegar(); }), ...funciones.map((f) => {
      const b = fila("MemberMethod", f.nombre, () => { cerrar(); alElegir(f); });
      b.append(elemento("small", { textContent: `línea ${f.linea + 1}` }));
      if (f === actual) b.setAttribute("aria-current", "true");
      return b;
    }))
    : elemento("p", { textContent: "Todavía no tiene ninguna función." })]);
}
