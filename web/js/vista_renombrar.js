// La hoja para cambiar un nombre en todo el proyecto (js/renombrar.js): antes de hacerlo, enseña dónde.
import { grupoEnDatos, revisarGrupo, usosDeGrupo } from "./grupos.js";
import { conUsos, renombrar, revisarNombre, simboloEn, usosEnCodigo, usosEnDatos } from "./renombrar.js";
import { abrirHoja, elemento } from "./hojas.js";
import { verHallado } from "./vista_buscar.js";

const cuantos = (n, uno, varios) => (n ? [`${n} ${n === 1 ? uno : varios}`] : []);

/** @param {(cambios: Record<string, string>, nuevo: string) => void} alCambiar */
export function abrirRenombrar(archivos, ruta, cursor, alCambiar) {
  const { simbolo, motivo } = simboloEn(archivos, ruta, cursor);
  if (!simbolo) {
    abrirHoja("Renombrar", [elemento("p", { textContent: motivo })]);
    return;
  }
  const usos = usosEnCodigo(archivos, simbolo);
  hojaDeUsos(simbolo.nombre, usos, usosEnDatos(archivos, simbolo, simbolo.nombre + "_"), (nuevo) => revisarNombre(archivos, simbolo, usos, nuevo),
    (nuevo) => alCambiar(renombrar(archivos, simbolo, usos, nuevo), nuevo));
}

/** Lo mismo, con un grupo. */
export function abrirRenombrarGrupo(archivos, nombre, alCambiar) {
  const usos = usosDeGrupo(archivos, nombre);
  hojaDeUsos(nombre, usos, grupoEnDatos(archivos, nombre, nombre + "_"), (nuevo) => revisarGrupo(archivos, nombre, nuevo),
    (nuevo) => alCambiar(conUsos(archivos, grupoEnDatos(archivos, nombre, nuevo), usos, nuevo), nuevo));
}

/** @param {(nuevo: string) => string | null} revisar por qué no vale un nombre */
function hojaDeUsos(nombre, usos, datos, revisar, cambiar) {
  const seguros = usos.filter((u) => u.seguro);
  const dudosos = usos.filter((u) => !u.seguro);

  const campo = elemento("input", { value: nombre, autocomplete: "off", spellcheck: false, enterKeyHint: "done" });
  campo.setAttribute("autocapitalize", "off");
  campo.setAttribute("autocorrect", "off");
  campo.setAttribute("aria-label", "Nombre nuevo");
  const formulario = elemento("form", {}, campo, elemento("button", { textContent: "Cambiar", className: "principal" }));
  const error = elemento("p", { className: "error", hidden: true });
  const resumen = elemento("p", { className: "resumen" });

  function contar() {
    const codigo = usos.filter((u) => u.marcado);
    const guiones = new Set(codigo.map((u) => u.ruta)).size;
    const donde = [...cuantos(guiones, "archivo", "archivos"), ...cuantos(datos.length, "escena o recurso", "escenas y recursos")];
    resumen.textContent = `Cambia en ${codigo.length} ${codigo.length === 1 ? "sitio" : "sitios"} del código. En total, ${donde.join(" y ")}.`;
  }
  const porArchivo = (lista, crear) => [...Map.groupBy(lista, (u) => u.ruta)].flatMap(([r, suyos]) => [elemento("h3", { textContent: r }), ...suyos.map(crear)]);
  const dudoso = (u) => {
    const b = elemento("button", { onclick: () => {
      u.marcado = !u.marcado;
      b.setAttribute("aria-pressed", u.marcado);
      contar();
    } }, ...verHallado(u));
    b.setAttribute("aria-pressed", u.marcado);
    return b;
  };

  const cerrar = abrirHoja(`Cambiar el nombre de ${nombre}`, [formulario, error, resumen, elemento("div", { className: "lista hallados usos" },
    ...(dudosos.length ? [elemento("p", { textContent: "No está claro si estos son lo mismo. Toca para marcarlos o quitarlos:" }), ...porArchivo(dudosos, dudoso),
      elemento("p", { textContent: "Seguros:" })] : []),
    ...porArchivo(seguros, (u) => elemento("div", {}, ...verHallado(u))),
    ...datos.flatMap((d) => [elemento("h3", { textContent: d.ruta }), elemento("div", {}, [...cuantos(d.nodos, "nodo", "nodos"), ...cuantos(d.conexiones, "conexión", "conexiones"),
      ...cuantos(d.valores, "valor", "valores"), ...cuantos(d.animaciones, "pista de animación", "pistas de animación")].join(", ") || "En los grupos globales")]))]);
  contar();
  formulario.onsubmit = (e) => {
    e.preventDefault();
    const nuevo = campo.value.trim();
    error.textContent = revisar(nuevo) ?? "";
    error.hidden = !error.textContent;
    if (error.textContent) return;
    cerrar();
    cambiar(nuevo);
  };
  campo.focus();
  campo.select();
}
