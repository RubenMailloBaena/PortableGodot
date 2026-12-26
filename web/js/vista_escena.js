// Pestaña Escena: árbol de nodos y sus acciones.
import { CREABLES, HABITUALES, icono } from "./clases.js";
import * as escena from "./escena.js";
import { abrirHoja, elemento, fila, pedirTexto } from "./hojas.js";
import { plantillaScript } from "./proyecto.js";
import { escribirTscn, leerTscn } from "./tscn.js";

const MAX_HISTORIAL = 50;

/**
 * @param {{
 *   arbol: HTMLElement, acciones: HTMLElement, texto: string,
 *   scripts: () => string[],
 *   alCambiar: (tscn: string) => void,
 *   crearScript: (ruta: string, texto: string) => void,
 *   abrirScript: (ruta: string) => void,
 * }} opciones
 */
export function crearVistaEscena({ arbol, acciones, texto, scripts, alCambiar, crearScript, abrirScript }) {
  let raiz = leerTscn(texto);
  let elegido = raiz;
  let actual = texto; // La escena tal como está guardada.
  const pasado = [];
  const futuro = [];

  // ---------- Cambios, deshacer y rehacer ----------

  function cambio() {
    const nuevo = escribirTscn(raiz);
    if (nuevo !== actual) {
      pasado.push(actual);
      if (pasado.length > MAX_HISTORIAL) pasado.shift();
      futuro.length = 0;
      actual = nuevo;
      alCambiar(actual);
    }
    pintar();
  }

  function viajar(desde, hacia) {
    if (!desde.length) return;
    hacia.push(actual);
    actual = desde.pop();
    const ruta = escena.rutaDe(raiz, elegido);
    raiz = leerTscn(actual);
    elegido = escena.buscarRuta(raiz, ruta) ?? raiz;
    alCambiar(actual);
    pintar();
  }

  // ---------- Acciones ----------

  function anadir() {
    const padre = elegido;
    const lista = elemento("div", { className: "lista" });
    const buscador = elemento("input", { type: "search", placeholder: "Buscar entre todos los nodos", autocomplete: "off", spellcheck: false });
    buscador.setAttribute("autocapitalize", "off");
    buscador.setAttribute("autocorrect", "off");
    buscador.setAttribute("aria-label", "Buscar nodo");
    const opcion = (clase) => fila(clase, clase, () => {
      cerrar();
      elegido = escena.crearNodo(clase);
      escena.anadir(padre, elegido);
      cambio();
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
    const nodo = elegido;
    const nombre = escena.limpiarNombre(await pedirTexto("Renombrar nodo", nodo.nombre, "Aceptar") ?? "");
    if (!nombre) return;
    nodo.nombre = escena.nombreLibre(escena.padreDe(raiz, nodo), nombre, nodo);
    cambio();
  }

  function mover() {
    const nodo = elegido;
    const actualPadre = escena.padreDe(raiz, nodo);
    // La hoja tapa parte del árbol: la posición se dice con palabras.
    const posicion = elemento("p");
    const desplazar = (paso) => () => {
      escena.desplazar(raiz, nodo, paso);
      cambio();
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
    const destinos = [...escena.recorrer(raiz)]
      .filter(({ nodo: n }) => n !== actualPadre && !escena.contiene(nodo, n));
    const lista = elemento("div", { className: "lista" }, subir, bajar);
    if (destinos.length) lista.append(elemento("h3", { textContent: "Meter dentro de" }));
    for (const { nodo: destino, nivel } of destinos) {
      const boton = fila(destino.tipo, destino.nombre, () => {
        cerrar();
        escena.quitar(raiz, nodo);
        escena.anadir(destino, nodo);
        cambio();
      });
      boton.style.paddingLeft = `${12 + nivel * 20}px`;
      lista.append(boton);
    }
    const cerrar = abrirHoja(`Mover ${nodo.nombre}`, [posicion, lista]);
  }

  function duplicar() {
    elegido = escena.duplicar(raiz, elegido);
    cambio();
  }

  function borrar() {
    elegido = escena.quitar(raiz, elegido);
    cambio();
  }

  function script() {
    const nodo = elegido;
    const asignar = (ruta) => {
      cerrar();
      nodo.script = ruta;
      cambio();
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
      cambio();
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
  const bDeshacer = boton("Deshacer", "UndoRedo", () => viajar(pasado, futuro));
  const bRehacer = boton("Rehacer", "UndoRedo", () => viajar(futuro, pasado), "rehacer");

  function pintar() {
    arbol.replaceChildren(...[...escena.recorrer(raiz)].map(({ nodo, nivel }) => {
      const nombre = elemento("button", {
        className: "nombre",
        onclick: () => { elegido = nodo; pintar(); },
      }, icono(nodo.tipo), elemento("span", { textContent: nodo.nombre }));
      nombre.setAttribute("aria-pressed", nodo === elegido);
      const linea = elemento("div", { className: nodo === elegido ? "nodo elegido" : "nodo" }, nombre);
      linea.style.setProperty("--nivel", nivel);
      if (nodo.script) {
        const abrir = elemento("button", { className: "abrir-script", onclick: () => abrirScript(nodo.script) }, icono("Script"));
        abrir.setAttribute("aria-label", `Abrir ${nodo.script}`);
        linea.append(abrir);
      }
      return linea;
    }));
    arbol.querySelector(".elegido").scrollIntoView({ block: "nearest" });
    for (const b of noEnRaiz) b.disabled = elegido === raiz;
    bDeshacer.disabled = !pasado.length;
    bRehacer.disabled = !futuro.length;
  }

  pintar();
}
