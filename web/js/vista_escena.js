// Pestaña Escena: árbol de nodos y sus acciones.
import * as proyecto from "./archivos.js";
import { CREABLES, HABITUALES, hereda, icono } from "./clases.js";
import { aplicarAjuste } from "./control.js";
import * as escena from "./escena.js";
import { abrirHoja, botonIcono, confirmar, elemento, fila, pedirTexto } from "./hojas.js";
import { esModelo, modelosEn } from "./modelos.js";
import { ordenar } from "./propiedades.js";
import { plantillaScript } from "./proyecto.js";
import { escribirTscn } from "./tscn.js";

/**
 * @param {ReturnType<import("./documento.js").crearDocumento>} doc
 * @param {{
 *   barra: HTMLElement, arbol: HTMLElement, acciones: HTMLElement,
 *   archivos: Record<string, string>,
 *   guardar: () => void,
 *   abrirScript: (ruta: string) => void,
 *   verModelo: (ruta: string) => void,
 * }} opciones
 */
export function crearVistaEscena(doc, { barra, arbol, acciones, archivos, guardar, abrirScript, verModelo }) {
  // ---------- Escenas del proyecto ----------

  const selector = elemento("select", { onchange: () => doc.abrir(selector.value) });
  selector.setAttribute("aria-label", "Escena abierta");
  barra.replaceChildren(selector, botonIcono("GuiTabMenuHl", "Acciones de la escena", menuDeEscena));

  function menuDeEscena() {
    const esPrincipal = proyecto.principalDe(archivos) === doc.ruta;
    const accion = (nombreIcono, texto, hacer) => fila(nombreIcono, texto, () => { cerrar(); hacer(); });
    const principal = accion("Play", esPrincipal ? "Es la que arranca con Play" : "Arrancar con esta al pulsar Play", () => {
      proyecto.ponerPrincipal(archivos, doc.ruta);
      guardar();
      pintar();
    });
    const borrado = accion("Remove", esPrincipal ? "Borrar (antes, elige otra para Play)" : "Borrar", borrarEscena);
    principal.disabled = borrado.disabled = esPrincipal;
    const cerrar = abrirHoja(doc.ruta, [elemento("div", { className: "lista" },
      accion("Add", "Escena nueva", nuevaEscena), principal,
      accion("Rename", "Renombrar", renombrarEscena),
      accion("Duplicate", "Duplicar", duplicarEscena), borrado)]);
  }

  async function nuevaEscena() {
    const ruta = await pedirRuta(archivos, "Nombre de la escena", "enemigo", "Siguiente", ".tscn");
    if (!ruta) return;
    elegirNodo(`Nodo raíz de ${ruta}`, (clase) => {
      const raiz = escena.crearNodo(clase, escena.nombreDeNodo(ruta.replace(".tscn", "")));
      if (clase === "Control") aplicarAjuste(raiz, "15", false); // Ocupa la pantalla, como en Godot.
      else if (hereda(clase, "Control")) darTamano(raiz);
      ordenar(raiz);
      archivos[ruta] = escribirTscn(raiz);
      guardar();
      doc.abrir(ruta);
    });
  }

  function duplicarEscena() {
    const ruta = proyecto.rutaLibre(archivos, doc.ruta.replace(/(_\d+)?\.tscn$/, ""), ".tscn");
    archivos[ruta] = archivos[doc.ruta].replace(/^(\[gd_scene[^\]]*?) uid="[^"]*"/, "$1"); // Es de la original.
    guardar();
    doc.abrir(ruta);
  }

  async function renombrarEscena() {
    const antes = doc.ruta;
    const ruta = await pedirRuta(archivos, "Renombrar escena", antes.replace(".tscn", ""), "Aceptar", ".tscn", antes);
    if (!ruta) return;
    const { guiones } = proyecto.usosDe(archivos, antes);
    proyecto.renombrarArchivo(archivos, antes, ruta);
    guardar();
    doc.reabrir(ruta);
    avisarDeNombre(guiones, antes, ruta);
  }

  async function borrarEscena() {
    const ruta = doc.ruta;
    if (!await confirmar(`Borrar ${ruta}`, avisosDeBorrado(archivos, ruta), "Borrar")) return;
    proyecto.borrarArchivo(archivos, ruta);
    guardar();
    doc.reabrir(proyecto.principalDe(archivos));
  }

  function pintarEscenas() {
    const principal = proyecto.principalDe(archivos);
    selector.replaceChildren(...proyecto.escenasDe(archivos).map((r) =>
      new Option(r === principal ? `${r} (Play)` : r, r, false, r === doc.ruta)));
  }

  // ---------- Acciones ----------

  /** Como el editor de Godot: 40 × 40, para que un ColorRect nuevo se vea. */
  const darTamano = (nodo) => Object.assign(nodo.props, { offset_right: "40.0", offset_bottom: "40.0" });

  /** Hoja para elegir un tipo de nodo o, si se pasan, una de las escenas o los modelos. */
  function elegirNodo(titulo, alElegir, escenas = [], alElegirEscena) {
    const lista = elemento("div", { className: "lista" });
    const buscador = elemento("input", { type: "search", placeholder: "Buscar entre todos los nodos", autocomplete: "off", spellcheck: false });
    buscador.setAttribute("autocapitalize", "off");
    buscador.setAttribute("autocorrect", "off");
    buscador.setAttribute("aria-label", "Buscar nodo");
    const opcion = (clase) => fila(clase, clase, () => { cerrar(); alElegir(clase); });
    const seccion = (nombre, filas) =>
      filas.length ? [elemento("h3", { textContent: nombre }), ...filas] : [];
    const mostrar = () => {
      const busqueda = buscador.value.trim().toLowerCase();
      const propias = escenas.filter((r) => r.toLowerCase().includes(busqueda))
        .map((r) => fila(esModelo(r) ? "MeshInstance3D" : "PackedScene", r, () => { cerrar(); alElegirEscena(r); }));
      const hallados = CREABLES.filter(({ clase }) => clase.toLowerCase().includes(busqueda));
      const grupos = ["2D", "Interfaz", "Otros", "3D"].flatMap((g) =>
        seccion(g, hallados.filter((c) => c.grupo === g).map((c) => opcion(c.clase))));
      lista.replaceChildren(...seccion("Tus escenas y modelos", propias),
        ...(busqueda ? [] : seccion("Habituales", HABITUALES.map(opcion))), ...grupos);
      if (!lista.children.length) lista.append(elemento("h3", { textContent: "Ningún nodo coincide." }));
      lista.scrollTop = 0;
    };
    buscador.oninput = mostrar;
    mostrar();
    const cerrar = abrirHoja(titulo, [buscador, lista]);
  }

  function anadir() {
    const padre = doc.elegido;
    const poner = (nodo) => {
      escena.anadir(padre, nodo);
      doc.elegir(nodo);
      doc.cambio();
    };
    // Una escena no puede contener otra en la que ya está ella.
    const escenas = proyecto.escenasDe(archivos).filter((r) => !proyecto.dependencias(archivos, r).has(doc.ruta));
    elegirNodo(`Añadir a ${padre.nombre}`, (clase) => {
      const nodo = escena.crearNodo(clase);
      if (hereda(clase, "Control") && !hereda(padre.tipo, "Container")) darTamano(nodo);
      poner(nodo);
    }, [...escenas, ...modelosEn(archivos)], (instancia) => {
      const { nombre, tipo, base, guion } = proyecto.original(archivos, instancia);
      poner({ ...escena.crearNodo(tipo, nombre), instancia, base, guion });
    });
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
    const cerrar = abrirHoja(`Script de ${nodo.nombre}`, [lista]);
    const abrir = (ruta) => fila("Script", `Abrir ${ruta}`, () => { cerrar(); abrirScript(ruta); });
    if (nodo.instancia && !esModelo(nodo.instancia)) {
      // Una copia usa el script de su escena, que se cambia allí.
      if (nodo.guion) lista.append(abrir(nodo.guion));
      lista.append(fila("PackedScene", `Cambiarlo en ${nodo.instancia}`, () => { cerrar(); doc.abrir(nodo.instancia); }));
      return;
    }
    if (nodo.script) {
      lista.append(abrir(nodo.script),
        fila("ScriptRemove", "Quitar del nodo (el archivo se conserva)", () => asignar(null)));
    }
    lista.append(fila("ScriptCreate", "Crear un script nuevo", async () => {
      cerrar();
      const ruta = await pedirRuta(archivos, "Nombre del script", escena.nombreDeScript(nodo.nombre) + ".gd", "Crear", ".gd");
      if (!ruta) return;
      archivos[ruta] = plantillaScript(nodo.tipo);
      nodo.script = ruta;
      doc.cambio();
      abrirScript(ruta);
    }));
    const otros = proyecto.guionesDe(archivos).filter((s) => s !== nodo.script);
    if (otros.length) lista.append(elemento("h3", { textContent: "Usar uno que ya existe" }));
    lista.append(...otros.map((s) => fila("Script", s, () => asignar(s))));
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
    pintarEscenas();
    arbol.replaceChildren(...[...escena.recorrer(doc.raiz)].map(({ nodo, nivel }) => {
      const nombre = elemento("button", {
        className: "nombre",
        onclick: () => doc.elegir(nodo),
      }, icono(nodo.tipo), elemento("span", { textContent: nodo.nombre }));
      nombre.setAttribute("aria-pressed", nodo === doc.elegido);
      const linea = elemento("div", { className: nodo === doc.elegido ? "nodo elegido" : "nodo" }, nombre);
      linea.style.setProperty("--nivel", nivel);
      const abrir = (nombreIcono, ruta, accion) => linea.append(
        botonIcono(nombreIcono, `Abrir ${ruta}`, () => accion(ruta), "abrir"));
      if (nodo.instancia) abrir("PackedScene", nodo.instancia, esModelo(nodo.instancia) ? verModelo : doc.abrir);
      if (nodo.script ?? nodo.guion) abrir("Script", nodo.script ?? nodo.guion, abrirScript);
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

/** Pide un nombre de archivo y devuelve una ruta libre, o null si no cambia. */
export async function pedirRuta(archivos, titulo, valor, boton, extension, actual) {
  const escrito = await pedirTexto(titulo, valor, boton);
  if (escrito === null) return null;
  const base = escrito.endsWith(extension) ? escrito.slice(0, -extension.length) : escrito;
  const nombre = escena.nombreDeScript(base);
  return nombre + extension === actual ? null : proyecto.rutaLibre(archivos, nombre, extension);
}

/** Tras renombrar un archivo: las rutas escritas en scripts no se corrigen solas. */
export function avisarDeNombre(guiones, antes, ahora) {
  if (!guiones.length) return;
  abrirHoja("Revisa tus scripts", [elemento("p", {
    textContent: `Todavía nombran a ${antes}: ${guiones.join(", ")}. Cambia ahí la ruta por "res://${ahora}".`,
  })]);
}

/** Lo que hay que saber antes de borrar un archivo. */
export function avisosDeBorrado(archivos, ruta) {
  const { escenas, guiones } = proyecto.usosDe(archivos, ruta);
  return [
    escenas.length && `Está en uso y se quitará de: ${escenas.join(", ")}.`,
    guiones.length && `Estos scripts lo nombran y pueden fallar: ${guiones.join(", ")}.`,
    "No se puede deshacer.",
  ].filter(Boolean);
}
