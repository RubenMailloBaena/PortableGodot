// Pestaña Escena: árbol de nodos y sus acciones.
import { CREABLES, HABITUALES, hereda, icono } from "./clases.js";
import * as escena from "./escena.js";
import { abrirHoja, elemento, fila, pedirTexto } from "./hojas.js";
import { plantillaScript } from "./proyecto.js";

/**
 * @param {ReturnType<import("./documento.js").crearDocumento>} doc
 * @param {{
 *   arbol: HTMLElement, acciones: HTMLElement,
 *   scripts: () => string[],
 *   crearScript: (ruta: string, texto: string) => void,
 *   abrirScript: (ruta: string) => void,
 * }} opciones
 */
export function crearVistaEscena(doc, { arbol, acciones, scripts, crearScript, abrirScript }) {
  // ---------- Acciones ----------

  function anadir() {
    const padre = doc.elegido;
    const lista = elemento("div", { className: "lista" });
    const buscador = elemento("input", { type: "search", placeholder: "Buscar entre todos los nodos", autocomplete: "off", spellcheck: false });
    buscador.setAttribute("autocapitalize", "off");
    buscador.setAttribute("autocorrect", "off");
    buscador.setAttribute("aria-label", "Buscar nodo");
    const opcion = (clase) => fila(clase, clase, () => {
      cerrar();
      const nodo = escena.crearNodo(clase);
      if (hereda(clase, "Control") && !hereda(padre.tipo, "Container")) {
        // Como el editor de Godot: 40 × 40, para que un ColorRect nuevo se vea.
        Object.assign(nodo.props, { offset_right: "40.0", offset_bottom: "40.0" });
      }
      escena.anadir(padre, nodo);
      doc.elegir(nodo);
      doc.cambio();
    });
    const seccion = (titulo, clases) =>
      clases.length ? [elemento("h3", { textContent: titulo }), ...clases.map(opcion)] : [];
    const mostrar = () => {
      const busqueda = buscador.value.trim().toLowerCase();
      const hallados = CREABLES.filter(({ clase }) => clase.toLowerCase().includes(busqueda));
      const grupos = ["2D", "Interfaz", "Otros", "3D"].flatMap((g) =>
        seccion(g, hallados.filter((c) => c.grupo === g).map((c) => c.clase)));
      lista.replaceChildren(...(busqueda ? [] : seccion("Habituales", HABITUALES)), ...grupos);
      if (!hallados.length) lista.append(elemento("h3", { textContent: "Ningún nodo coincide." }));
      lista.scrollTop = 0;
    };
    buscador.oninput = mostrar;
    mostrar();
    const cerrar = abrirHoja(`Añadir a ${padre.nombre}`, [buscador, lista]);
  }

  async function renombrar() {
    const nodo = doc.elegido;
    const nombre = escena.limpiarNombre(await pedirTexto("Renombrar nodo", nodo.nombre, "Aceptar") ?? "");
    if (!nombre) return;
    nodo.nombre = escena.nombreLibre(escena.padreDe(doc.raiz, nodo), nombre, nodo);
    doc.cambio();
  }

  function mover() {
    const nodo = doc.elegido;
    const actualPadre = escena.padreDe(doc.raiz, nodo);
    // La hoja tapa parte del árbol: la posición se dice con palabras.
    const posicion = elemento("p");
    const desplazar = (paso) => () => {
      escena.desplazar(doc.raiz, nodo, paso);
      doc.cambio();
      actualizar();
    };
    const subir = fila("MoveUp", "Subir", desplazar(-1));
    const bajar = fila("MoveDown", "Bajar", desplazar(1));
    const actualizar = () => {
      const { hijos } = actualPadre;
      const i = hijos.indexOf(nodo);
      posicion.textContent = `Posición ${i + 1} de ${hijos.length} dentro de ${actualPadre.nombre}`;
      subir.disabled = i === 0;
      bajar.disabled = i === hijos.length - 1;
    };
    actualizar();
    const destinos = [...escena.recorrer(doc.raiz)]
      .filter(({ nodo: n }) => n !== actualPadre && !escena.contiene(nodo, n));
    const lista = elemento("div", { className: "lista" }, subir, bajar);
    if (destinos.length) lista.append(elemento("h3", { textContent: "Meter dentro de" }));
    for (const { nodo: destino, nivel } of destinos) {
      const boton = fila(destino.tipo, destino.nombre, () => {
        cerrar();
        escena.quitar(doc.raiz, nodo);
        escena.anadir(destino, nodo);
        doc.cambio();
      });
      boton.style.paddingLeft = `${12 + nivel * 20}px`;
      lista.append(boton);
    }
    const cerrar = abrirHoja(`Mover ${nodo.nombre}`, [posicion, lista]);
  }

  function duplicar() {
    doc.elegir(escena.duplicar(doc.raiz, doc.elegido));
    doc.cambio();
  }

  function borrar() {
    doc.elegir(escena.quitar(doc.raiz, doc.elegido));
    doc.cambio();
  }

  function script() {
    const nodo = doc.elegido;
    const asignar = (ruta) => {
      cerrar();
      nodo.script = ruta;
      doc.cambio();
    };
    const lista = elemento("div", { className: "lista" });
    if (nodo.script) {
      lista.append(
        fila("Script", `Abrir ${nodo.script}`, () => { cerrar(); abrirScript(nodo.script); }),
        fila("ScriptRemove", "Quitar del nodo (el archivo se conserva)", () => asignar(null)));
    }
    lista.append(fila("ScriptCreate", "Crear un script nuevo", async () => {
      cerrar();
      const propuesto = escena.nombreDeScript(nodo.nombre) + ".gd";
      const escrito = await pedirTexto("Nombre del script", propuesto, "Crear");
      if (escrito === null) return;
      const base = escena.nombreDeScript(escrito.replace(/\.gd$/i, ""));
      let ruta = `${base}.gd`;
      for (let n = 2; scripts().includes(ruta); n++) ruta = `${base}_${n}.gd`;
      crearScript(ruta, plantillaScript(nodo.tipo));
      nodo.script = ruta;
      doc.cambio();
      abrirScript(ruta);
    }));
    const otros = scripts().filter((s) => s !== nodo.script);
    if (otros.length) lista.append(elemento("h3", { textContent: "Usar uno que ya existe" }));
    lista.append(...otros.map((s) => fila("Script", s, () => asignar(s))));
    const cerrar = abrirHoja(`Script de ${nodo.nombre}`, [lista]);
  }

  // ---------- Dibujo ----------

  const boton = (texto, nombreIcono, accion, clase = "") => {
    const b = elemento("button", { onclick: accion, className: clase }, icono(nombreIcono), texto);
    acciones.append(b);
    return b;
  };
  acciones.replaceChildren();
  boton("Añadir", "Add", anadir);
  boton("Script", "Script", script);
  boton("Renombrar", "Rename", renombrar);
  const noEnRaiz = [boton("Mover", "Reparent", mover), boton("Duplicar", "Duplicate", duplicar), boton("Borrar", "Remove", borrar)];
  const bDeshacer = boton("Deshacer", "UndoRedo", doc.deshacer);
  const bRehacer = boton("Rehacer", "UndoRedo", doc.rehacer, "rehacer");

  function pintar() {
    arbol.replaceChildren(...[...escena.recorrer(doc.raiz)].map(({ nodo, nivel }) => {
      const nombre = elemento("button", {
        className: "nombre",
        onclick: () => doc.elegir(nodo),
      }, icono(nodo.tipo), elemento("span", { textContent: nodo.nombre }));
      nombre.setAttribute("aria-pressed", nodo === doc.elegido);
      const linea = elemento("div", { className: nodo === doc.elegido ? "nodo elegido" : "nodo" }, nombre);
      linea.style.setProperty("--nivel", nivel);
      if (nodo.script) {
        const abrir = elemento("button", { className: "abrir-script", onclick: () => abrirScript(nodo.script) }, icono("Script"));
        abrir.setAttribute("aria-label", `Abrir ${nodo.script}`);
        linea.append(abrir);
      }
      return linea;
    }));
    arbol.querySelector(".elegido").scrollIntoView({ block: "nearest" });
    for (const b of noEnRaiz) b.disabled = doc.elegido === doc.raiz;
    bDeshacer.disabled = !doc.puedeDeshacer;
    bRehacer.disabled = !doc.puedeRehacer;
  }

  doc.alCambiar(pintar);
  pintar();
}
