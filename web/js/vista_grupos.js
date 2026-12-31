// Apartado Grupos del Inspector: a cuáles pertenece el nodo elegido.
import { icono } from "./clases.js";
import { gruposEn, heredados, ponerGrupo, propios } from "./grupos.js";
import { botonIcono, elemento, pedirTexto } from "./hojas.js";
import { abrirRenombrarGrupo } from "./vista_renombrar.js";

/**
 * @param {ReturnType<import("./documento.js").crearDocumento>} doc
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {(cambios: Record<string, string>) => void} cambiar pone unos archivos ya cambiados
 * @returns {(nodo: object) => HTMLElement[]} dibuja los de un nodo
 */
export function crearGrupos(doc, archivos, cambiar) {
  const poner = (nodo, grupo, si) => { ponerGrupo(nodo, grupo, si); doc.cambio(); };

  return (nodo) => {
    const suyos = propios(nodo);
    const deOrigen = heredados(nodo);
    const crear = elemento("button", { className: "archivo", onclick: async () => {
      const nombre = (await pedirTexto("Grupo nuevo", "", "Crear"))?.trim();
      if (nombre && !deOrigen.includes(nombre) && !suyos.includes(nombre)) poner(nodo, nombre, true);
    } }, icono("Add"), elemento("span", { textContent: "Grupo nuevo" }));
    const filas = [...gruposEn(archivos)].map(([grupo, rutas]) => {
      const fijo = deOrigen.includes(grupo);
      const casilla = elemento("input", { type: "checkbox", checked: fijo || suyos.includes(grupo), disabled: fijo });
      casilla.onchange = () => poner(nodo, grupo, casilla.checked);
      const detalle = fijo ? `Viene de ${nodo.instancia}: quítalo allí` : rutas.join(", ");
      const f = elemento("label", { className: "propiedad" },
        elemento("span", { className: "etiqueta" }, grupo, elemento("small", { textContent: detalle })),
        botonIcono("Rename", `Cambiar el nombre de ${grupo}`, () => abrirRenombrarGrupo(archivos, grupo, cambiar), "restaurar"), casilla);
      f.dataset.busqueda = grupo.toLowerCase();
      return f;
    });
    const nuevo = elemento("div", { className: "propiedad ancha" }, crear);
    nuevo.dataset.busqueda = "grupo nuevo";
    return [elemento("p", { className: "explicacion" }, "Para encontrar nodos desde un script: ",
      elemento("code", { textContent: `get_tree().get_nodes_in_group("${suyos[0] ?? deOrigen[0] ?? "enemigos"}")` })),
    elemento("section", {}, elemento("h3", {}, icono("Groups"), "Grupos del proyecto"), nuevo, ...filas)];
  };
}
