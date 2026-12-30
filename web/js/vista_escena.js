// Pestaña Escena: árbol de nodos y sus acciones.
import * as proyecto from "./archivos.js";
import { conRutas } from "./animaciones.js";
import { ambienteDe, crearCielo } from "./ambiente.js";
import { carpetaDe, carpetasDe, limpiarCarpeta, nombreEn, unir } from "./carpetas.js";
import { CREABLES, HABITUALES, hereda, icono } from "./clases.js";
import { colisionesPara, ponerColision } from "./colisiones.js";
import { escenasYModelos, figuras3D } from "./colocar.js";
import { aplicarAjuste } from "./control.js";
import { ponerBoton, ponerJoystick } from "./controles.js";
import * as escena from "./escena.js";
import { abrirHoja, botonIcono, confirmar, elemento, fila, pedirTexto } from "./hojas.js";
import { convertirModelos, esModelo } from "./modelos.js";
import * as porDentro from "./por_dentro.js";
import { heredado, ordenar } from "./propiedades.js";
import { plantillaScript } from "./proyecto.js";
import { comillas, escribirTscn } from "./tscn.js";
import { elegirAccion } from "./vista_acciones.js";
import * as varios from "./varios.js";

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
 *   verArchivos: () => void,
 *   cambiarRutas: (nuevas: Map<string, string>) => void,
 * }} opciones
 */
export function crearVistaEscena(doc, { barra, arbol, acciones, archivos, guardar, abrirScript, verModelo, verInspector, plegados, verArchivos, cambiarRutas }) {
  // ---------- Escenas del proyecto ----------

  const selector = elemento("button", { className: "elegir-archivo", onclick: () => verArchivos() });
  barra.replaceChildren(selector, botonIcono("Search", "Buscar un nodo", () => buscar()), botonIcono("GuiTabMenuHl", "Acciones de la escena", menuDeEscena));

  /** Lo nuevo se propone en la carpeta de la escena abierta, como en Godot. */
  const alLado = (nombre) => unir(carpetaDe(doc.ruta), nombre);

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
      accion("Add", "Escena nueva", nuevaEscena), conElNodo(accion), principal,
      accion("Rename", "Renombrar", renombrarEscena),
      accion("Duplicate", "Duplicar", duplicarEscena), borrado,
      fila("Tools", "Marcar varios nodos", () => { cerrar(); doc.marcando = true; }, "Para moverlos, copiarlos, borrarlos o cambiarlos a la vez. También, dejando el dedo en uno"))]);
  }

  /** La fila que hace una escena con el nodo elegido, para repetirlo. */
  function conElNodo(accion) {
    const nodo = doc.elegido;
    const motivo = varios.porQueNoEscena(doc.raiz, nodo);
    const f = accion("PackedScene", motivo ? "Guardar un nodo como escena" : `Guardar ${nodo.nombre} como escena`, () => guardarNodo(nodo));
    f.lastChild.append(elemento("small", { textContent: motivo ?? "Con lo que lleva dentro. En su sitio queda una copia" }));
    f.disabled = Boolean(motivo);
    return f;
  }

  async function guardarNodo(nodo) {
    const { raiz } = doc;
    const ruta = await pedirRuta(archivos, `Guardar ${nodo.nombre} como escena`, alLado(escena.nombreDeScript(nodo.nombre, "escena")), "Guardar", ".tscn");
    if (!ruta || doc.raiz !== raiz) return;
    const { copia, avisos } = varios.guardarComoEscena(archivos, raiz, nodo, ruta);
    doc.elegir(copia);
    doc.cambio();
    abrirHoja(`${ruta} ya está`, [
      elemento("p", { textContent: `${copia.nombre} es ahora una copia de ${ruta}. Lo que cambies en esa escena cambiará en todas sus copias. Para poner más: Añadir, Tus escenas.` }),
      ...avisos.map((textContent) => elemento("p", { className: "error", textContent }))]);
  }

  async function nuevaEscena() {
    const ruta = await pedirRuta(archivos, "Nombre de la escena", alLado("enemigo"), "Siguiente", ".tscn");
    if (!ruta) return;
    elegirNodo(`Nodo raíz de ${ruta}`, (clase) => {
      const raiz = escena.crearNodo(clase, escena.nombreDeNodo(nombreEn(ruta).replace(".tscn", "")));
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
    if (ruta) cambiarRutas(new Map([[antes, ruta]]));
  }

  async function borrarEscena() {
    const ruta = doc.ruta;
    if (!await confirmar(`Borrar ${ruta}`, avisosDeBorrado(archivos, ruta), "Borrar")) return;
    proyecto.borrarArchivo(archivos, ruta);
    guardar();
    doc.reabrir(proyecto.principalDe(archivos));
  }

  function pintarEscenas() {
    ponerArchivo(selector, "PackedScene", doc.ruta, doc.ruta === proyecto.principalDe(archivos) ? "Arranca con Play" : "");
    selector.setAttribute("aria-label", `Escena ${doc.ruta}. Abrir otra`);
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

  /** Los marcados que se pueden mover, duplicar o borrar, o el elegido. */
  const movibles = () => varios.sueltos(doc.raiz, doc.marcados);

  function mover() {
    const nodos = movibles();
    const [nodo] = nodos;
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
    if (nodos.length === 1) actualizar();
    else posicion.textContent = nodos.map((n) => n.nombre).join(", ");
    const destinos = [...escena.recorrer(doc.raiz)].filter(({ nodo: n }) =>
      !nodos.every((m) => escena.padreDe(doc.raiz, m) === n) && !nodos.some((m) => escena.contiene(m, n)));
    const lista = elemento("div", { className: "lista" }, ...(nodos.length === 1 ? [subir, bajar] : []));
    if (destinos.length) lista.append(elemento("h3", { textContent: "Meter dentro de" }));
    for (const { nodo: destino, nivel } of destinos) {
      const boton = fila(destino.tipo, destino.nombre, () => {
        cerrar();
        varios.meter(doc.raiz, nodos, destino);
        doc.cambio();
      });
      boton.style.paddingLeft = `${12 + nivel * 20}px`;
      lista.append(boton);
    }
    const cerrar = abrirHoja(`Mover ${nodos.length === 1 ? nodo.nombre : `${nodos.length} nodos`}`, [posicion, lista]);
  }

  function duplicar() {
    doc.elegirVarios(varios.duplicarVarios(doc.raiz, movibles()));
    doc.cambio();
  }

  function borrar() {
    doc.elegir(varios.borrarVarios(doc.raiz, movibles()));
    doc.marcando = false;
    doc.cambio();
  }

  const copiables = () => varios.copiables(doc.raiz, doc.marcados);

  function copiar() {
    varios.copiar(doc.ruta, doc.raiz, copiables());
    doc.marcando = false; // Lo siguiente es elegir dónde pegarlo.
  }

  function cortar() {
    varios.copiar(doc.ruta, doc.raiz, movibles());
    borrar();
  }

  function pegar() {
    let pegado;
    try {
      pegado = varios.pegar(archivos, doc.ruta, doc.raiz, doc.elegido);
    } catch (e) {
      return abrirHoja("No se puede pegar aquí", [elemento("p", { textContent: e.message })]);
    }
    const { nodos, perdidas } = pegado;
    doc.elegirVarios(nodos);
    if (nodos.length > 1) doc.marcando = true;
    doc.cambio();
    if (perdidas.length) {
      abrirHoja("Pegado, pero falta algo", [elemento("p", {
        textContent: `En esta escena no está todo a lo que apuntaban. Mira sus variables, sus señales y sus animaciones: ${perdidas.join(", ")}.`,
      })]);
    }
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
      const ruta = await pedirRuta(archivos, "Nombre del script", alLado(escena.nombreDeScript(nodo.nombre) + ".gd"), "Crear", ".gd");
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

  /** Dejar el dedo quieto en un nodo empieza a marcar, por él. */
  function alMantener(boton, nodo) {
    let espera, x, y;
    const olvidar = () => clearTimeout(espera);
    boton.addEventListener("pointerdown", (e) => {
      if (doc.marcando || e.button) return;
      [x, y] = [e.clientX, e.clientY];
      espera = setTimeout(() => { doc.marcando = true; doc.elegir(nodo); }, 500);
    });
    boton.addEventListener("pointermove", (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) olvidar(); });
    for (const fin of ["pointerup", "pointercancel", "pointerleave"]) boton.addEventListener(fin, olvidar);
  }

  // ---------- Ojo y candado ----------

  let quieta = false; // Para que la lista no se mueva: lo que se toca puede no ser el elegido.
  function sinMoverLaLista(cambiar) {
    cambiar();
    quieta = true;
    doc.cambio();
    quieta = false;
  }
  const ponerVisibles = (nodos, si) => sinMoverLaLista(() => {
    for (const n of nodos) {
      delete n.props.visible;
      if (seVe(n) !== si) n.props.visible = String(si);
      ordenar(n);
    }
  });
  const ponerCandado = (nodos, si) => sinMoverLaLista(() => escena.ponerCandado(nodos, si));

  const conOjo = () => doc.marcados.filter(tieneOjo);
  const conPosibleCandado = () => doc.marcados.filter((n) => n !== doc.raiz);

  // ---------- Buscar ----------

  const buscado = elemento("input", { type: "search", placeholder: "Buscar un nodo, por nombre o tipo", autocomplete: "off", spellcheck: false, enterKeyHint: "done",
    oninput: () => { pintar(false); arbol.scrollTop = 0; }, onkeydown: (e) => { if (e.key === "Enter") buscado.blur(); } });
  buscado.setAttribute("autocapitalize", "off");
  buscado.setAttribute("autocorrect", "off");
  buscado.setAttribute("aria-label", buscado.placeholder);
  const buscador = elemento("div", { className: "fila", hidden: true }, buscado, botonIcono("Close", "Dejar de buscar", () => { dejarDeBuscar(); pintar(); }));
  arbol.before(buscador);
  let ultimo = null; // El que estaba elegido al dibujar la última vez.

  function buscar() {
    if (!buscador.hidden) { dejarDeBuscar(); return pintar(); }
    buscador.hidden = false;
    buscado.focus();
  }

  function dejarDeBuscar() {
    buscador.hidden = true;
    buscado.value = "";
  }

  // ---------- Plegar ----------
  // No cambia la escena: es solo cómo se ve aquí. Se guarda aparte, de cada escena, con las rutas de los nodos.

  const cerrados = new WeakSet(); // Los nodos plegados. Así lo siguen estando al renombrarlos o moverlos.
  let vista = null; // La raíz que se dibujó la última vez: al deshacer o cambiar de escena, los nodos son otros.

  function plegar(nodo) {
    if (doc.marcando && escena.contiene(nodo, doc.elegido) && nodo !== doc.elegido) return; // Elegir otro quitaría las marcas.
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

  /** Las filas del árbol. `oculto`: no se ve, porque lo esconde su ojo o el de uno que lo contiene. */
  function* aLaVista(nodo, todos, nivel = 0, dentroDeOculto = false) {
    const oculto = tieneOjo(nodo) && (dentroDeOculto || !seVe(nodo));
    yield { nodo, nivel, oculto };
    if (todos || !cerrados.has(nodo)) for (const hijo of nodo.hijos) yield* aLaVista(hijo, todos, nivel + 1, oculto);
  }

  /** Los que tienen todas las palabras, en su nombre o en su tipo. */
  function hallados(palabras) {
    return [...aLaVista(doc.raiz, true)].filter(({ nodo }) => {
      const suyo = sinTildes(`${nodo.nombre} ${nodo.tipo}`).toLowerCase();
      return palabras.every((p) => suyo.includes(p));
    });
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
  const bCopiar = boton("Copiar", "ActionCopy", copiar);
  const bPegar = boton("Pegar", "ActionPaste", pegar);
  const bDeshacer = boton("Deshacer", "UndoRedo", doc.deshacer);
  const bRehacer = boton("Rehacer", "UndoRedo", doc.rehacer, "rehacer");
  // Con varios marcados.
  const cuantos = elemento("p");
  const deVarios = [["Mover", "Reparent", mover], ["Duplicar", "Duplicate", duplicar], ["Copiar", "ActionCopy", copiar],
    ["Cortar", "ActionCut", cortar], ["Borrar", "Remove", borrar], ["Agrupar", "Group", () => agrupar(doc)],
    ["Ocultar", "GuiVisibilityHidden", () => ponerVisibles(conOjo(), !conOjo().some(seVe))],
    ["Bloquear", "Lock", () => ponerCandado(conPosibleCandado(), !conPosibleCandado().every(escena.conCandado))],
  ].map(([texto, nombreIcono, onclick]) => elemento("button", { onclick }, icono(nombreIcono), texto));
  const [bOcultar, bBloquear] = deVarios.slice(-2);
  const cambiarBoton = (b, nombreIcono, texto) => b.replaceChildren(icono(nombreIcono), texto);
  const bEditar = elemento("button", { className: "principal", textContent: "Cambiarlos en el Inspector", onclick: verInspector });
  acciones.append(elemento("div", { className: "de-varios" }, cuantos, ...deVarios, bEditar,
    elemento("button", { className: "listo", textContent: "Listo", onclick: () => { doc.marcando = false; } })));

  function pintar(irAlElegido = true) {
    pintarEscenas();
    repasarPlegados();
    const { marcados, marcando } = doc;
    acciones.classList.toggle("marcando", marcando);
    cuantos.textContent = marcados.length === 1 ? "Toca los demás nodos que quieras." : `${marcados.length} nodos marcados`;
    bEditar.disabled = marcados.length < 2;
    // Si pasa a estar elegido otro, porque es nuevo o porque se ha abierto otra escena, se enseña en su sitio.
    if (doc.elegido !== ultimo && !marcando) dejarDeBuscar();
    ultimo = doc.elegido;
    const palabras = sinTildes(buscado.value).toLowerCase().split(/\s+/).filter(Boolean);
    const buscando = palabras.length > 0;
    const { scrollTop } = arbol;
    const filas = (buscando ? hallados(palabras) : [...aLaVista(doc.raiz)]).map(({ nodo, nivel, oculto }) => {
      const nombre = elemento("button", {
        className: "nombre",
        onclick: () => {
          if (marcando) return doc.marcar(nodo);
          dejarDeBuscar();
          doc.elegir(nodo);
        },
      }, icono(nodo.tipo), elemento("span", {}, nodo.nombre));
      if (buscando && nodo !== doc.raiz) {
        const lugar = [doc.raiz.nombre, ...escena.rutaDe(doc.raiz, nodo).slice(0, -1)].slice(-3).join(" / ");
        nombre.lastChild.append(elemento("small", { textContent: `En ${lugar}` }));
      }
      const elegido = marcados.includes(nodo);
      nombre.setAttribute("aria-pressed", elegido);
      alMantener(nombre, nodo);
      const linea = elemento("div", { className: `nodo${elegido ? " elegido" : ""}${marcando && elegido ? " marcado" : ""}${nodo.dentro ? " dentro" : ""}${oculto ? " oculto" : ""}` }, nombre);
      linea.style.setProperty("--nivel", buscando ? 0 : nivel);
      if (nodo.hijos.length && !buscando) {
        const cerrado = cerrados.has(nodo);
        const flecha = botonIcono(cerrado ? "GuiTreeArrowRight" : "GuiTreeArrowDown", `${cerrado ? "Desplegar" : "Plegar"} ${nodo.nombre}`, () => plegar(nodo), "plegar");
        flecha.setAttribute("aria-expanded", !cerrado);
        linea.prepend(flecha);
      }
      const abrir = (nombreIcono, ruta, accion) => linea.append(
        botonIcono(nombreIcono, `Abrir ${ruta}`, () => accion(ruta), "abrir"));
      if (escena.conCandado(nodo) && nodo !== doc.raiz) linea.append(botonIcono("Lock", `Quitar el candado de ${nodo.nombre}`, () => ponerCandado([nodo], false), "abrir"));
      if (nodo.instancia && esModelo(nodo.instancia) && nodo !== doc.raiz) {
        const dentro = botonIcono("Edit", `${nodo.abierto ? "Cerrar" : "Abrir"} ${nodo.nombre} por dentro`, () => porDentroDe(nodo), "abrir por-dentro");
        dentro.setAttribute("aria-pressed", Boolean(nodo.abierto));
        linea.append(dentro);
      }
      if (nodo.instancia) abrir("PackedScene", nodo.instancia, esModelo(nodo.instancia) ? verModelo : doc.abrir);
      if (nodo.script ?? nodo.guion) abrir("Script", nodo.script ?? nodo.guion, abrirScript);
      if (tieneOjo(nodo)) {
        const ve = seVe(nodo);
        linea.append(botonIcono(ve ? "GuiVisibilityVisible" : "GuiVisibilityHidden", `${ve ? "Ocultar" : "Mostrar"} ${nodo.nombre}`, () => ponerVisibles([nodo], !ve), "abrir ojo"));
      }
      return linea;
    });
    arbol.replaceChildren(...filas);
    if (!filas.length) arbol.append(elemento("p", { textContent: "Ningún nodo se llama así ni es de ese tipo." }));
    arbol.scrollTop = scrollTop;
    if (irAlElegido) arbol.querySelector(".elegido")?.scrollIntoView({ block: "nearest" });
    const [seMueven, seCopian] = [movibles().length > 0, copiables().length > 0];
    for (const b of [...noEnRaiz, ...deVarios]) b.disabled = !seMueven;
    bCopiar.disabled = deVarios[2].disabled = !seCopian;
    if (marcando) {
      const algunoSeVe = conOjo().some(seVe);
      cambiarBoton(bOcultar, algunoSeVe || !conOjo().length ? "GuiVisibilityHidden" : "GuiVisibilityVisible", algunoSeVe || !conOjo().length ? "Ocultar" : "Mostrar");
      bOcultar.disabled = !conOjo().length;
      const suyos = conPosibleCandado();
      const todosConCandado = suyos.length > 0 && suyos.every(escena.conCandado);
      cambiarBoton(bBloquear, todosConCandado ? "Unlock" : "Lock", todosConCandado ? "Desbloquear" : "Bloquear");
      bBloquear.disabled = !suyos.length;
    }
    bPegar.disabled = !varios.hayCopiado();
    bRenombrar.disabled = porDentro.esFijo(doc.elegido);
    bDeshacer.disabled = !doc.puedeDeshacer;
    bRehacer.disabled = !doc.puedeRehacer;
  }

  doc.alCambiar(() => pintar(!quieta));
  pintar();
}

/** Los que se pueden esconder. */
export const tieneOjo = ({ tipo }) => ["CanvasItem", "Node3D", "CanvasLayer", "Window"].some((c) => hereda(tipo, c));
const seVe = (nodo) => (nodo.props.visible ?? heredado(nodo, "visible")) !== "false";

/** Pide un nombre y mete los nodos marcados, o el elegido, en uno nuevo. */
export async function agrupar(doc) {
  const { raiz } = doc;
  const nodos = varios.sueltos(raiz, doc.marcados);
  const titulo = nodos.length === 1 ? `Meter ${nodos[0].nombre} en un nodo nuevo` : `Meter ${nodos.length} nodos en uno nuevo`;
  const nombre = escena.limpiarNombre(await pedirTexto(titulo, "Grupo", "Agrupar") ?? "");
  if (!nombre || doc.raiz !== raiz) return;
  const grupo = varios.agrupar(raiz, nodos, nombre);
  doc.marcando = false;
  doc.elegir(grupo);
  doc.cambio();
}

/** Pide el nombre de un archivo y, si hay carpetas, en cuál va. Devuelve una ruta sin usar, o null si se cierra o es la que ya tenía.
 *  @param {string} valor el que se propone; puede llevar su carpeta delante
 *  @param {string} [actual] su ruta, si solo se le cambia el nombre */
export async function pedirRuta(archivos, titulo, valor, boton, extension, actual) {
  const carpetas = carpetasDe(archivos);
  const donde = elemento("select", {}, ...["", ...carpetas].map((c) => new Option(c || "Carpeta principal", c, false, c === carpetaDe(valor))));
  donde.setAttribute("aria-label", "Carpeta");
  const escrito = await pedirTexto(titulo, nombreEn(valor), boton, undefined,
    carpetas.length ? [elemento("label", { className: "en-carpeta" }, icono("Folder"), donde)] : []);
  if (escrito === null) return null;
  const entera = unir(donde.value, escrito.endsWith(extension) ? escrito.slice(0, -extension.length) : escrito);
  const nombre = nombreEn(entera);
  // Uno del PC puede llevar mayúsculas: si solo se le cambia la carpeta, su nombre se queda como está.
  const ruta = unir(limpiarCarpeta(archivos, carpetaDe(entera)), nombre + extension === nombreEn(actual ?? "") ? nombre : escena.nombreDeScript(nombre));
  return ruta + extension === actual ? null : proyecto.rutaLibre(archivos, ruta, extension);
}

/** Pone en un botón el archivo que está abierto: su nombre, y en pequeño su carpeta o lo que se diga. */
export function ponerArchivo(boton, dibujo, ruta, detalle = "") {
  const debajo = [carpetaDe(ruta), detalle].filter(Boolean).join(" · ");
  boton.replaceChildren(icono(dibujo), elemento("span", {}, nombreEn(ruta), ...(debajo ? [elemento("small", { textContent: debajo })] : [])), icono("GuiTreeArrowDown"));
}

/** Tras mover o renombrar archivos: qué se ha corregido en lo que ha escrito el usuario, y qué tiene que mirar él. */
export function avisarDeRutas(titulo, { guiones, dudosos }) {
  if (!guiones.length && !dudosos.length) return;
  abrirHoja(titulo, [
    ...(guiones.length ? [elemento("p", { textContent: `También se ha corregido la ruta en: ${guiones.slice(0, 8).join(", ")}${guiones.length > 8 ? ` y ${guiones.length - 8} más` : ""}.` })] : []),
    ...(dudosos.length ? [elemento("p", { className: "error", textContent: `Revisa estas líneas: forman la ruta por trozos, y eso no se puede corregir solo. ${
      dudosos.map(({ ruta, linea }) => `${ruta}, línea ${linea + 1}`).join("; ")}.` })] : [])]);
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
