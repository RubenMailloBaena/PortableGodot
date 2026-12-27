// Las hojas de los temas: la lista del menú, crear uno, rellenarlo y elegirlo para un nodo.
import { hereda, icono } from "./clases.js";
import { crearDocumento } from "./documento.js";
import { abrirHoja, botonIcono, elemento, fila, soltarAlTocar } from "./hojas.js";
import { CON_TEMA } from "./propiedades.js";
import { delProyecto, formato, HABITUALES, llevarA, ponerDelProyecto, propiosDe, quitarPropios, TEMA_VACIO, temasDe, temasQueLlegan, tiposDe } from "./temas.js";
import { leerTres } from "./tscn.js";
import { muestra } from "./vista_archivos.js";
import { pedirRuta } from "./vista_escena.js";

/**
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {ReturnType<typeof crearDocumento>} escena la abierta
 * @param {{ guardar(): void, acciones: ReturnType<import("./vista_archivos.js").crearVistaArchivos>["acciones"],
 *   crearInspector(contenedor: HTMLElement, doc: ReturnType<typeof crearDocumento>): { pintar(): void } }} app
 */
export function crearVistaTemas(archivos, escena, { guardar, acciones, crearInspector }) {
  /** Guarda un cambio de un tema. Los nodos de la escena pueden verse de otra manera. */
  const guardarYVer = () => { guardar(); escena.refrescar(); };

  function detalleDe(ruta) {
    let tipos;
    try { tipos = tiposDe(leerTres(archivos[ruta]).props).join(", ") || "Todavía no cambia nada"; } catch { tipos = "La app no sabe leerlo"; }
    return ruta === delProyecto(archivos) ? `En todo el proyecto. ${tipos}` : tipos;
  }
  const filaDeTema = (ruta, accion) => elemento("button", { onclick: accion }, muestra(archivos, ruta),
    elemento("span", {}, ruta, elemento("small", { textContent: detalleDe(ruta) })));

  async function crear(alCrear) {
    const ruta = await pedirRuta(archivos, "Nombre del tema", "tema", "Crear", ".tres");
    if (!ruta) return;
    archivos[ruta] = TEMA_VACIO;
    guardar();
    alCrear(ruta);
  }

  // ---------- Rellenar uno ----------

  /** @param {(tipo: string) => void} alElegir */
  function elegirTipo(tema, alElegir) {
    const faltan = (tipos) => tipos.filter((t) => !tiposDe(tema.props).includes(t) && !tema.ver.tipos.has(t));
    const opcion = (tipo) => fila(tipo, tipo, () => { cerrar(); alElegir(tipo); }, new Map(HABITUALES).get(tipo));
    const primeros = HABITUALES.map(([tipo]) => tipo);
    const cerrar = abrirHoja("¿Qué nodos cambia?", [elemento("div", { className: "lista" }, ...faltan(primeros).map(opcion),
      elemento("h3", { textContent: "Los demás" }), ...faltan(CON_TEMA.filter((t) => !primeros.includes(t))).map(opcion))]);
  }

  function ver(ruta, alCambiar = () => {}) {
    let doc;
    try {
      doc = crearDocumento(archivos, ruta, guardarYVer, formato({ tipos: new Set() }));
    } catch (e) {
      const cerrar = abrirHoja(ruta, [elemento("p", { textContent: `La app no sabe leerlo: ${e.message}. Se conserva como está.` }),
        ...acciones(ruta, () => cerrar(), alCambiar)]);
      return;
    }
    const general = elemento("input", { type: "checkbox", checked: ruta === delProyecto(archivos), onchange: () => {
      ponerDelProyecto(archivos, general.checked ? ruta : null);
      guardarYVer();
    } });
    const caja = elemento("div", { className: "datos temas" });
    const deshacer = botonIcono("UndoRedo", "Deshacer", doc.deshacer);
    const rehacer = botonIcono("UndoRedo", "Rehacer", doc.rehacer, "rehacer");
    const pintarBotones = () => {
      deshacer.disabled = !doc.puedeDeshacer;
      rehacer.disabled = !doc.puedeRehacer;
      const nodo = escena.elegido;
      traer.hidden = !hereda(nodo.tipo, "Control") || !propiosDe(nodo).length;
      traer.querySelector("span").firstChild.data = `Traer el aspecto de ${nodo.nombre}`;
    };
    const otro = fila("Add", "Añadir un tipo de nodo", () => elegirTipo(doc.raiz, (tipo) => { doc.raiz.ver.tipos.add(tipo); doc.elegir(doc.raiz); }), "Lo que pongas valdrá para todos los de ese tipo");
    const traer = fila("Duplicate", " ", () => pasar(doc), "Lo que has cambiado en ese nodo");
    crearInspector(caja, doc).pintar();
    doc.alCambiar(pintarBotones);
    pintarBotones();
    const cerrar = abrirHoja(ruta, [
      elemento("div", { className: "cabecera" }, elemento("div", { className: "nombre" }, icono("Theme"), elemento("span", { textContent: "Theme" })), deshacer, rehacer),
      elemento("label", { className: "casilla" }, general, "Usar en todo el proyecto"),
      caja, ...acciones(ruta, () => cerrar(), () => { escena.refrescar(); alCambiar(); }, [otro, traer])], alCambiar);
    const hoja = caja.closest("dialog");
    hoja.classList.add("con-datos");
    soltarAlTocar(hoja);
  }

  /** Pasa al tema lo que tiene el nodo elegido. Si el tema le llega, se lo quita al nodo, para que lo siga. */
  function pasar(doc) {
    const nodo = escena.elegido;
    llevarA(doc.raiz, nodo);
    doc.cambio();
    if (temasQueLlegan(archivos, escena.raiz, nodo)[0]?.ruta !== doc.ruta) return;
    quitarPropios(nodo);
    escena.cambio();
  }

  function abrir() {
    const lista = elemento("div", { className: "lista" });
    const nada = elemento("p", { textContent: "Un tema da el mismo aspecto a muchos nodos a la vez: todos los botones, todos los textos…" });
    const pintar = () => {
      const rutas = temasDe(archivos);
      nada.hidden = rutas.length > 0;
      lista.replaceChildren(...rutas.map((ruta) => filaDeTema(ruta, () => ver(ruta, pintar))));
    };
    abrirHoja("Temas", [elemento("button", { textContent: "Crear tema", className: "principal",
      onclick: () => crear((ruta) => { pintar(); ver(ruta, pintar); }) }), nada, lista]);
    pintar();
  }

  /** Para la propiedad `theme` de un nodo. */
  function elegir(titulo, alElegir) {
    const poner = (ruta) => { cerrar(); alElegir({ tipo: "Theme", ruta }); };
    const cerrar = abrirHoja(titulo, [elemento("div", { className: "lista" }, ...temasDe(archivos).map((ruta) => filaDeTema(ruta, () => poner(ruta))),
      fila("Add", "Crear un tema", () => crear((ruta) => { poner(ruta); ver(ruta); })))]);
  }

  return {
    abrir, ver, elegir, pasar,
    /** Un tema abierto dentro de Vista: enseña solo lo de un tipo de nodo, `ver.solo`. Si no se sabe leer, null. */
    abrirEn(ruta, contenedor) {
      const ver = { tipos: new Set() };
      try {
        const doc = crearDocumento(archivos, ruta, guardar, formato(ver));
        return { doc, ver, inspector: crearInspector(contenedor, doc) };
      } catch { return null; }
    },
  };
}
