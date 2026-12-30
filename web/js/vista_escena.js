// Pestaña Escena: árbol de nodos y sus acciones.
import * as proyecto from "./archivos.js";
import { conRutas } from "./animaciones.js";
import { ambienteDe, crearCielo } from "./ambiente.js";
import { CREABLES, HABITUALES, hereda, icono } from "./clases.js";
import { colisionesPara, ponerColision } from "./colisiones.js";
import { escenasYModelos, figuras3D } from "./colocar.js";
import { aplicarAjuste } from "./control.js";
import { ponerBoton, ponerJoystick } from "./controles.js";
import * as escena from "./escena.js";
import { abrirHoja, botonIcono, confirmar, elemento, fila, pedirTexto } from "./hojas.js";
import { convertirModelos, esModelo } from "./modelos.js";
import * as porDentro from "./por_dentro.js";
import { ordenar } from "./propiedades.js";
import { plantillaScript } from "./proyecto.js";
import { comillas, escribirTscn } from "./tscn.js";
import { elegirAccion } from "./vista_acciones.js";

const COLISIONES = {
  igual: "Con su misma forma",
  exacta: "Exacta, para suelos y escenarios que no se mueven",
  simplificada: "Simplificada, para lo que se mueve o tiene muchos triángulos",
};

/** Puntos de una circunferencia, empezando por arriba. `radio` depende del número de punto. */
const vuelta = (cuantos, radio) => Array.from({ length: cuantos }, (_, i) => {
  const angulo = (i / cuantos) * 2 * Math.PI - Math.PI / 2;
  return [radio(i) * Math.cos(angulo), radio(i) * Math.sin(angulo)];
});
// Godot no trae figuras 2D: son nodos Polygon2D con sus puntos, de unos 100 píxeles y centrados.
const FIGURAS_2D = [
  ["Cuadrado", [[-50, -50], [50, -50], [50, 50], [-50, 50]]],
  ["Círculo", vuelta(48, () => 50)],
  ["Triángulo", [[0, -50], [50, 50], [-50, 50]]],
  ["Cápsula", vuelta(48, () => 30).map(([x, y], i) => [x, y + (i <= 12 || i >= 36 ? -20 : 20)])],
  ["Hexágono", vuelta(6, () => 50)],
  ["Estrella", vuelta(10, (i) => (i % 2 ? 22 : 50))],
];
const sinTildes = (t) => t.normalize("NFD").replace(/\p{M}/gu, "");

/**
 * @param {ReturnType<import("./documento.js").crearDocumento>} doc
 * @param {{
 *   barra: HTMLElement, arbol: HTMLElement, acciones: HTMLElement,
 *   archivos: Record<string, string>,
 *   guardar: () => void,
 *   abrirScript: (ruta: string) => void,
 *   verModelo: (ruta: string) => void,
 *   verInspector: () => void,
 *   plegados: { leer: () => Record<string, string[][]>, guardar: () => void },
 * }} opciones
 */
export function crearVistaEscena(doc, { barra, arbol, acciones, archivos, guardar, abrirScript, verModelo, verInspector, plegados }) {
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
      accion("Duplicate", "Duplicar", duplicarEscena), borrado,
      fila("Tools", "Marcar varios nodos", () => { cerrar(); marcar(true); }, "Para cambiarlos a la vez. También, dejando el dedo en uno"))]);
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
    const guiones = proyecto.renombrarArchivo(archivos, antes, ruta);
    guardar();
    const guardados = plegados.leer();
    if (antes in guardados) {
      guardados[ruta] = guardados[antes];
      delete guardados[antes];
      plegados.guardar();
    }
    doc.reabrir(ruta);
    avisarDeNombre(guiones);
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

  /** Hoja para elegir un tipo de nodo.
   *  @param {{titulo: string, alFinal?: boolean, opciones: [string, string, () => void][]}[]} extras
   *    otras secciones; cada opción es icono, texto y acción */
  function elegirNodo(titulo, alElegir, extras = []) {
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
      const propias = (alFinal) => extras.filter((e) => Boolean(e.alFinal) === alFinal).flatMap((e) =>
        seccion(e.titulo, e.opciones.filter(([, texto]) => texto.toLowerCase().includes(busqueda))
          .map(([nombreIcono, texto, accion]) => fila(nombreIcono, texto, () => { cerrar(); accion(); }))));
      const hallados = CREABLES.filter(({ clase }) => clase.toLowerCase().includes(busqueda));
      const grupo = (g) => seccion(g, hallados.filter((c) => c.grupo === g).map((c) => opcion(c.clase)));
      lista.replaceChildren(...propias(false),
        ...(busqueda ? [] : seccion("Habituales", HABITUALES.map(opcion))),
        ...["2D", "Interfaz", "Otros"].flatMap(grupo), ...propias(true), ...grupo("3D"));
      if (!lista.children.length) lista.append(elemento("h3", { textContent: "Ningún nodo coincide." }));
      lista.scrollTop = 0;
    };
    buscador.oninput = mostrar;
    mostrar();
    const cerrar = abrirHoja(titulo, [buscador, lista]);
  }

  function anadir() {
    const padre = doc.elegido;
    const puesto = (nodo) => {
      for (const { nodo: n } of escena.recorrer(nodo)) ordenar(n);
      doc.elegir(nodo);
      doc.cambio();
    };
    const poner = (nodo) => {
      escena.anadir(padre, nodo);
      doc.elegir(nodo);
      doc.cambio();
    };
    const en3D = hereda(padre.tipo, "Node3D");
    const ambiente = ambienteDe(doc.raiz);
    const colisionar = async (clase) => {
      let seguir = true;
      const cerrar = clase === "igual" ? () => {} : abrirHoja("Calculando la colisión…", [elemento("p", { textContent: "Godot está midiendo la forma. Son unos segundos." })], () => { seguir = false; });
      const { raiz, ruta } = doc;
      try {
        const nodo = await ponerColision(archivos, raiz, padre, clase, () => seguir && doc.raiz === raiz && doc.ruta === ruta);
        cerrar();
        if (nodo) puesto(nodo);
      } catch (e) {
        cerrar();
        abrirHoja("No se ha podido hacer la colisión", [elemento("p", { textContent: e.message })]);
      }
    };
    const nuevos = (lista) => lista.map(({ icono: nombreIcono, texto, crear }) => [nombreIcono, texto, () => poner(crear())]);
    elegirNodo(`Añadir a ${padre.nombre}`, (clase) => {
      const nodo = escena.crearNodo(clase);
      if (hereda(clase, "Control") && !hereda(padre.tipo, "Container")) darTamano(nodo);
      poner(nodo);
    }, [
      { titulo: `Colisión para ${padre.nombre}`, opciones: colisionesPara(doc.raiz, padre).map((c) => ["CollisionShape3D", COLISIONES[c], () => colisionar(c)]) },
      { titulo: "Esqueleto", opciones: padre.huesos ? [["BoneAttachment3D", "En un hueso…", () => elegirHueso(padre, poner)]] : [] },
      { titulo: "Tus escenas y modelos", opciones: nuevos(escenasYModelos(archivos, doc.ruta)) },
      { titulo: "Controles en pantalla", opciones: [
        ["VirtualJoystick", "Joystick", () => puesto(ponerJoystick(doc.raiz, padre))],
        ["TouchScreenButton", "Botón", () => elegirAccion(archivos, guardar, (accion) => puesto(ponerBoton(doc.raiz, padre, accion)))],
      ] },
      // Las que pegan con lo que se está montando, arriba; las otras, abajo.
      { titulo: "Figuras 2D", alFinal: en3D, opciones: FIGURAS_2D.map(([nombre, puntos]) =>
        ["Polygon2D", nombre, () => {
          const nodo = escena.crearNodo("Polygon2D", sinTildes(nombre));
          nodo.props.polygon = `PackedVector2Array(${puntos.flat().map((v) => Number(v.toFixed(2)) || 0).join(", ")})`;
          poner(nodo);
        }]) },
      { titulo: "Figuras 3D", alFinal: !en3D, opciones: nuevos(figuras3D()) },
      { titulo: "Ambiente 3D", alFinal: !en3D, opciones: [ambiente
        ? ["WorldEnvironment", `Cielo: ya está en ${ambiente.nombre}`, () => { doc.elegir(ambiente); doc.cambio(); }]
        : ["WorldEnvironment", "Cielo (WorldEnvironment)", () => poner(crearCielo())]] },
    ]);
  }

  /** Un nodo que sigue a un hueso. Lo que se le meta dentro, un arma por ejemplo, se mueve con él. */
  function elegirHueso(esqueleto, poner) {
    const nivel = (i) => (i < 0 ? -1 : nivel(esqueleto.huesos[i][1]) + 1);
    const lista = elemento("div", { className: "lista" });
    // Como en el árbol, cada hueso debajo del suyo.
    const visitar = (padre) => esqueleto.huesos.forEach(([nombre, suyo], i) => {
      if (suyo !== padre) return;
      const boton = fila("BoneAttachment3D", nombre, () => {
        cerrar();
        const nodo = escena.crearNodo("BoneAttachment3D", escena.limpiarNombre(nombre) || "Hueso");
        nodo.props.bone_name = `&${comillas(nombre)}`;
        poner(nodo);
      });
      boton.style.paddingLeft = `${12 + Math.min(nivel(i), 8) * 14}px`;
      lista.append(boton);
      visitar(i);
    });
    visitar(-1);
    const cerrar = abrirHoja("¿En qué hueso?", [lista]);
  }

  /** Enseña u oculta los nodos que lleva dentro un modelo. */
  async function porDentroDe(nodo) {
    const { raiz } = doc;
    if (nodo.abierto) {
      const cambios = porDentro.cambiosDe(raiz, nodo);
      if (cambios.length && !await confirmar(`Cerrar ${nodo.nombre}`, [`Volverá a ser como en ${nodo.instancia}. Se perderá lo que has cambiado o añadido dentro: ${cambios.join(", ")}.`], "Cerrar y perderlo")) return;
      if (doc.raiz !== raiz) return;
      porDentro.cerrar(raiz, nodo);
      if (!escena.contiene(raiz, doc.elegido)) doc.elegir(nodo);
    } else {
      let seguir = true;
      const cerrar = abrirHoja(`Abriendo ${nodo.instancia}…`, [elemento("p", { textContent: "Godot está mirando qué lleva dentro. Son unos segundos." })], () => { seguir = false; });
      const [{ error, datos }] = await convertirModelos([archivos[nodo.instancia]]);
      if (!seguir || doc.raiz !== raiz) return;
      cerrar();
      if (error) return abrirHoja("No se puede abrir", [elemento("p", { textContent: `${nodo.instancia}: ${error}.` })]);
      porDentro.abrir(raiz, nodo, datos.arbol);
      cerrados.delete(nodo);
    }
    doc.cambio();
  }

  async function renombrar() {
    const nodo = doc.elegido;
    const nombre = escena.limpiarNombre(await pedirTexto("Renombrar nodo", nodo.nombre, "Aceptar") ?? "");
    if (!nombre) return;
    conRutas(doc.raiz, () => { nodo.nombre = escena.nombreLibre(escena.padreDe(doc.raiz, nodo), nombre, nodo); });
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
      const hijos = actualPadre.hijos.filter((h) => !h.dentro);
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
        conRutas(doc.raiz, () => {
          escena.quitar(doc.raiz, nodo);
          escena.anadir(destino, nodo);
        });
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
    let padre;
    conRutas(doc.raiz, () => { padre = escena.quitar(doc.raiz, doc.elegido); });
    doc.elegir(padre);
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

  // ---------- Varios a la vez ----------

  let marcando = false; // Tocar un nodo lo marca o lo desmarca, en vez de elegirlo.

  function marcar(si) {
    marcando = si;
    if (si) pintar(false);
    else doc.elegir(doc.elegido);
  }

  /** Dejar el dedo quieto en un nodo empieza a marcar, por él. */
  function alMantener(boton, nodo) {
    let espera, x, y;
    const olvidar = () => clearTimeout(espera);
    boton.addEventListener("pointerdown", (e) => {
      if (marcando || e.button) return;
      [x, y] = [e.clientX, e.clientY];
      espera = setTimeout(() => { marcando = true; doc.elegir(nodo); }, 500);
    });
    boton.addEventListener("pointermove", (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) olvidar(); });
    for (const fin of ["pointerup", "pointercancel", "pointerleave"]) boton.addEventListener(fin, olvidar);
  }

  // ---------- Plegar ----------
  // No cambia la escena: es solo cómo se ve aquí. Se guarda aparte, de cada escena, con las rutas de los nodos.

  const cerrados = new WeakSet(); // Los nodos plegados. Así lo siguen estando al renombrarlos o moverlos.
  let vista = null; // La raíz que se dibujó la última vez: al deshacer o cambiar de escena, los nodos son otros.

  function plegar(nodo) {
    if (marcando && escena.contiene(nodo, doc.elegido) && nodo !== doc.elegido) return; // Elegir otro quitaría las marcas.
    if (!cerrados.delete(nodo)) cerrados.add(nodo);
    // Lo elegido siempre está a la vista: como en Godot, pasa a ser el que se pliega.
    if (cerrados.has(nodo) && nodo !== doc.elegido && escena.contiene(nodo, doc.elegido)) doc.elegir(nodo);
    else pintar(false);
  }

  /** Pone al día qué está plegado, y lo guarda si ha cambiado. */
  function repasarPlegados() {
    const { raiz, ruta, elegido } = doc;
    const guardados = plegados.leer();
    if (raiz !== vista) {
      for (const r of guardados[ruta] ?? []) {
        const nodo = escena.buscarRuta(raiz, r);
        if (nodo) cerrados.add(nodo);
      }
      vista = raiz;
    }
    for (let n = escena.padreDe(raiz, elegido); n; n = escena.padreDe(raiz, n)) cerrados.delete(n);
    const ahora = [...escena.recorrer(raiz)].filter(({ nodo }) => nodo.hijos.length && cerrados.has(nodo)).map(({ nodo }) => escena.rutaDe(raiz, nodo));
    if (JSON.stringify(ahora) === JSON.stringify(guardados[ruta] ?? [])) return;
    guardados[ruta] = ahora;
    for (const r of Object.keys(guardados)) if (!(r in archivos) || !guardados[r].length) delete guardados[r];
    plegados.guardar();
  }

  function* aLaVista(nodo, nivel = 0) {
    yield { nodo, nivel };
    if (!cerrados.has(nodo)) for (const hijo of nodo.hijos) yield* aLaVista(hijo, nivel + 1);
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
  const bRenombrar = boton("Renombrar", "Rename", renombrar);
  const noEnRaiz = [boton("Mover", "Reparent", mover), boton("Duplicar", "Duplicate", duplicar), boton("Borrar", "Remove", borrar)];
  const bDeshacer = boton("Deshacer", "UndoRedo", doc.deshacer);
  const bRehacer = boton("Rehacer", "UndoRedo", doc.rehacer, "rehacer");
  const cuantos = elemento("p");
  const bEditar = elemento("button", { className: "principal", textContent: "Cambiarlos en el Inspector", onclick: verInspector });
  acciones.append(elemento("div", { className: "de-varios" }, cuantos, bEditar, elemento("button", { textContent: "Listo", onclick: () => marcar(false) })));

  function pintar(irAlElegido = true) {
    pintarEscenas();
    if (doc.raiz !== vista && doc.marcados.length === 1) marcando = false; // Es otra escena.
    repasarPlegados();
    const marcados = doc.marcados;
    acciones.classList.toggle("marcando", marcando);
    cuantos.textContent = marcados.length === 1 ? "Toca los nodos que quieras cambiar a la vez." : `${marcados.length} nodos marcados`;
    bEditar.disabled = marcados.length < 2;
    const { scrollTop } = arbol;
    arbol.replaceChildren(...[...aLaVista(doc.raiz)].map(({ nodo, nivel }) => {
      const nombre = elemento("button", {
        className: "nombre",
        onclick: () => (marcando ? doc.marcar(nodo) : doc.elegir(nodo)),
      }, icono(nodo.tipo), elemento("span", { textContent: nodo.nombre }));
      const elegido = marcados.includes(nodo);
      nombre.setAttribute("aria-pressed", elegido);
      alMantener(nombre, nodo);
      const linea = elemento("div", { className: `nodo${elegido ? " elegido" : ""}${marcando && elegido ? " marcado" : ""}${nodo.dentro ? " dentro" : ""}` }, nombre);
      linea.style.setProperty("--nivel", nivel);
      if (nodo.hijos.length) {
        const cerrado = cerrados.has(nodo);
        const flecha = botonIcono(cerrado ? "GuiTreeArrowRight" : "GuiTreeArrowDown", `${cerrado ? "Desplegar" : "Plegar"} ${nodo.nombre}`, () => plegar(nodo), "plegar");
        flecha.setAttribute("aria-expanded", !cerrado);
        linea.prepend(flecha);
      }
      const abrir = (nombreIcono, ruta, accion) => linea.append(
        botonIcono(nombreIcono, `Abrir ${ruta}`, () => accion(ruta), "abrir"));
      if (nodo.instancia && esModelo(nodo.instancia) && nodo !== doc.raiz) {
        const dentro = botonIcono("Edit", `${nodo.abierto ? "Cerrar" : "Abrir"} ${nodo.nombre} por dentro`, () => porDentroDe(nodo), "abrir por-dentro");
        dentro.setAttribute("aria-pressed", Boolean(nodo.abierto));
        linea.append(dentro);
      }
      if (nodo.instancia) abrir("PackedScene", nodo.instancia, esModelo(nodo.instancia) ? verModelo : doc.abrir);
      if (nodo.script ?? nodo.guion) abrir("Script", nodo.script ?? nodo.guion, abrirScript);
      return linea;
    }));
    arbol.scrollTop = scrollTop;
    if (irAlElegido) arbol.querySelector(".elegido").scrollIntoView({ block: "nearest" });
    for (const b of noEnRaiz) b.disabled = doc.elegido === doc.raiz || porDentro.esFijo(doc.elegido);
    bRenombrar.disabled = porDentro.esFijo(doc.elegido);
    bDeshacer.disabled = !doc.puedeDeshacer;
    bRehacer.disabled = !doc.puedeRehacer;
  }

  doc.alCambiar(() => pintar());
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

/** Tras renombrar un archivo: qué scripts se han tocado. */
export function avisarDeNombre(guiones) {
  if (guiones.length) abrirHoja("Nombre cambiado", [elemento("p", { textContent: `También se ha cambiado su ruta en: ${guiones.join(", ")}.` })]);
}

/** Lo que hay que saber antes de borrar un archivo. */
export function avisosDeBorrado(archivos, ruta) {
  const { escenas, casillas, recursos, guiones, globales } = proyecto.usosDe(archivos, ruta);
  const usan = [...escenas, ...casillas, ...recursos];
  return [
    usan.length && `Está en uso y se quitará de: ${usan.join(", ")}.`,
    ruta.endsWith(".gd") && recursos.length && `Es el tipo de ${recursos.join(", ")}: sus datos no se podrán usar.`,
    globales.length && `Es el Autoload ${globales.join(", ")}: se quitará, y fallarán los scripts que lo usen.`,
    guiones.length && `Estos scripts lo nombran y pueden fallar: ${guiones.join(", ")}.`,
    "No se puede deshacer.",
  ].filter(Boolean);
}
