// El árbol del juego en marcha: qué nodos hay, qué valen sus variables y propiedades, y cambiarlas. Es la pestaña Árbol de Ajustar
// (js/vista_ajustes.js), como el árbol «Remoto» de Godot. Lo que se cambia aquí se pierde al parar.
// Quien responde es datos/ajustes.gd, dentro del juego.
import { crearCampo, unidadDe } from "./campos.js";
import { icono } from "./clases.js";
import { nombresDeCapas } from "./configuracion.js";
import { botonIcono, elemento } from "./hojas.js";
import { etiquetar, PISTA, seccionesDe } from "./propiedades.js";
import { T } from "./valores.js";

const MAXIMO = 400; // Filas. Con más, se busca o se pliega.
const sinTildes = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Las que solo sirven al jugar. No están en datos/propiedades.json. */
const EN_MARCHA = { velocity: "Velocity", global_position: "Global Position", time_left: "Time Left" };
const SOLO_LEER = ["time_left"];
const DEL_EDITOR = ["layout_mode", "anchors_preset"]; // Jugando no valen nada.
const DE_ENTRADA = ["Su script", "En marcha", "Node2D", "Node3D"]; // Los apartados que salen abiertos, además del de su propia clase.

/**
 * @param {HTMLElement} zona
 * @param {Record<string, string>} archivos
 * @param {(funcion: string, ...datos: any[]) => any} pedir llama a datos/ajustes.gd
 * @param {{ alVer: () => void, alTocar: () => void }} avisar se ve otro nodo, o ninguno; se quiere elegir uno tocando el juego
 */
export function crearArbol(zona, archivos, pedir, { alVer, alTocar }) {
  let nodos = []; // Lo último que ha dicho `arbol`, ya con nombres.
  let leido = ""; // Lo mismo, para no dibujar si no ha cambiado.
  let elegido = null; // id
  let ficha = null; // Lo que ha dicho `ficha` del nodo que se ve, o null si se ve el árbol.
  let apartados = []; // [{ detalles, filas: Map(nombre → { f, mostrar }) }]
  let altura = 0; // Por dónde iba el árbol.
  let porOtroLado = false; // El nodo que se ve no se ha elegido en el árbol: al volver, hay que buscarlo en él.
  const plegados = new Map(); // id → si está plegado. Las copias de escenas, de entrada, sí.
  const abiertos = new Map(); // título → si está abierto

  // ---------- El árbol ----------

  const buscador = elemento("input", { type: "search", placeholder: "Nombre o tipo de nodo", autocomplete: "off", spellcheck: false, enterKeyHint: "search" });
  buscador.setAttribute("autocapitalize", "off");
  buscador.setAttribute("autocorrect", "off");
  buscador.setAttribute("aria-label", "Buscar un nodo del juego");
  buscador.oninput = () => { lista.scrollTop = 0; pintar(); };
  buscador.onkeydown = (e) => { if (e.key === "Enter") buscador.blur(); };
  const lista = elemento("div", { className: "arbol-vivo" });
  const deNodo = elemento("div", { className: "propiedades de-nodo", hidden: true });
  const cabecera = elemento("div", { className: "cabecera", hidden: true });
  const nombreDeTocar = "Elegir un nodo tocando el juego";
  const tocar = elemento("button", { className: "elegir-tocando", onclick: () => alTocar() }, icono("ToolSelect"), "Tocar");
  tocar.setAttribute("aria-label", nombreDeTocar);
  const tocarOtro = botonIcono("ToolSelect", nombreDeTocar, () => alTocar(), "elegir-tocando");
  const arriba = elemento("div", { className: "fila" }, buscador, tocar);
  zona.append(arriba, cabecera, lista, deNodo);

  const estaPlegado = (n) => n.hijos > 0 && (plegados.get(n.id) ?? (n.copia && n.nivel > 0));
  const filas = new Map(); // id → su fila, para no volver a crearla: puede haber un dedo encima.

  function leerArbol() {
    const lo = pedir("arbol");
    if (!lo) return false;
    const texto = JSON.stringify(lo);
    if (texto === leido) return false;
    leido = texto;
    const padres = [];
    let oculto = [];
    nodos = lo.map(([id, nombre, clase, propia, nivel, hijos, copia, visible]) => {
      const n = { id, nombre, clase, propia, nivel, hijos, copia, padre: padres[nivel - 1] ?? null };
      padres[nivel] = n;
      oculto = oculto.slice(0, nivel);
      oculto[nivel] = Boolean(oculto[nivel - 1]) || visible === false;
      n.oculto = oculto[nivel];
      return n;
    });
    return true;
  }

  const lugarDe = (n) => (n.padre ? [...(n.padre.padre ? [n.padre.padre.nombre] : []), n.padre.nombre].join(" / ") : "");

  function filaDe(n, buscando) {
    // Si nada de lo que se ve ha cambiado, vale la de antes.
    const plegado = estaPlegado(n);
    const como = [n.nombre, n.clase, n.propia, buscando ? lugarDe(n) : n.nivel, Boolean(n.hijos), plegado, buscando].join("\n");
    let f = filas.get(n.id);
    if (f?.como !== como) {
      const texto = elemento("span", {}, n.nombre);
      const detalle = [n.propia, buscando && n.padre && `En ${lugarDe(n)}`].filter(Boolean).join(". ");
      if (detalle) texto.append(elemento("small", { textContent: detalle }));
      f = elemento("div", { className: "nodo" });
      f.como = como;
      f.style.setProperty("--nivel", buscando ? 0 : Math.min(n.nivel, 8));
      if (n.hijos && !buscando) {
        const flecha = elemento("button", { className: "plegar", onclick: () => { plegados.set(n.id, !plegado); pintar(); } }, icono(plegado ? "GuiTreeArrowRight" : "GuiTreeArrowDown"));
        flecha.setAttribute("aria-label", `${plegado ? "Desplegar" : "Plegar"} ${n.nombre}`);
        flecha.setAttribute("aria-expanded", String(!plegado));
        f.append(flecha);
      }
      f.append(elemento("button", { className: "nombre", onclick: () => abrir(n.id, true) }, icono(n.clase), texto));
      filas.set(n.id, f);
    }
    f.classList.toggle("oculto", n.oculto);
    f.classList.toggle("elegido", n.id === elegido);
    return f;
  }

  function pintar() {
    const palabras = sinTildes(buscador.value).split(/\s+/).filter(Boolean);
    let ver;
    if (palabras.length) {
      ver = nodos.filter((n) => palabras.every((p) => sinTildes(`${n.nombre} ${n.clase} ${n.propia}`).includes(p)));
    } else {
      let tapa = Infinity; // Nivel del nodo plegado en el que se está.
      ver = nodos.filter((n) => {
        if (n.nivel > tapa) return false;
        tapa = estaPlegado(n) ? n.nivel : Infinity;
        return true;
      });
    }
    const nuevas = ver.slice(0, MAXIMO).map((n) => filaDe(n, palabras.length > 0));
    const sigue = new Set(nodos.map((n) => n.id));
    for (const id of filas.keys()) if (!sigue.has(id)) filas.delete(id);
    if (ver.length > MAXIMO) nuevas.push(elemento("p", { textContent: `Y ${ver.length - MAXIMO} más. Busca por nombre o pliega algún nodo.` }));
    if (!ver.length) nuevas.push(elemento("p", { textContent: palabras.length ? "Ningún nodo del juego coincide." : "El juego no tiene ningún nodo." }));
    // Solo se mueve lo que ha cambiado: puede estar deslizándose con el dedo.
    const siguen = new Set(nuevas);
    for (const f of [...lista.children]) if (!siguen.has(f)) f.remove();
    nuevas.forEach((f, i) => { if (lista.children[i] !== f) lista.insertBefore(f, lista.children[i] ?? null); });
  }

  // ---------- Un nodo ----------

  /** El árbol o un nodo. Con un nodo, las pestañas de Ajustar se esconden (css/app.css): hace falta el sitio. */
  function ver(unNodo) {
    arriba.hidden = lista.hidden = unNodo;
    cabecera.hidden = deNodo.hidden = !unNodo;
    alVer();
  }

  /** Enseña un nodo. Si ya no está, lo dice. */
  function abrir(id, enElArbol = false) {
    if (!ficha) altura = lista.scrollTop;
    const suya = pedir("ficha", id);
    if (!suya) {
      if (leerArbol()) pintar();
      return;
    }
    ficha = suya;
    elegido = id;
    porOtroLado = !enElArbol;
    const seVen = new Set(suya.propiedades);
    const secciones = [
      // Con el nombre tal como está escrito en el script.
      { titulo: "Su script", dibujo: "Script", props: suya.variables.map((p) => ({ ...p, etiqueta: p.nombre })) },
      { titulo: "En marcha", dibujo: "Play", props: Object.keys(EN_MARCHA).filter((n) => seVen.has(n)).map((nombre) => ({ nombre, pista: 0, texto: "", etiqueta: EN_MARCHA[nombre] })) },
      ...seccionesDe(suya.clase).filter((s) => s.titulo !== "Theme Overrides").map((s) => ({
        titulo: s.titulo, dibujo: s.icono, props: s.props.filter((p) => seVen.has(p.nombre) && !DEL_EDITOR.includes(p.nombre)) })),
    ].filter((s) => s.props.length);
    apartados = secciones.map((s) => crearApartado(s, suya));
    const donde = suya.ruta.split("/").slice(0, -1).slice(-3).join(" / ");
    cabecera.replaceChildren(
      botonIcono("Back", "Volver al árbol", volver),
      elemento("div", { className: "nombre" }, icono(suya.clase), elemento("span", {}, suya.nombre, elemento("small", { textContent: donde ? `En ${donde}` : suya.clase }))), tocarOtro);
    deNodo.replaceChildren(...apartados.map((a) => a.detalles),
      elemento("p", { textContent: "Lo que cambies aquí vale para este nodo y hasta que pares el juego." }));
    deNodo.classList.remove("se-fue");
    ver(true);
    deNodo.scrollTop = 0;
    leerValores();
  }

  function volver() {
    ficha = null;
    apartados = [];
    ver(false);
    leerArbol();
    if (porOtroLado) {
      buscador.value = "";
      for (let n = nodos.find((n) => n.id === elegido)?.padre; n; n = n.padre) plegados.set(n.id, false);
    }
    pintar();
    lista.scrollTop = altura;
    const suya = filas.get(elegido);
    if (porOtroLado && suya?.isConnected) lista.scrollTop += suya.getBoundingClientRect().top - lista.getBoundingClientRect().top - lista.clientHeight / 2;
  }

  function crearApartado({ titulo, dibujo, props }, { clase }) {
    const detalles = elemento("details", { open: abiertos.get(titulo) ?? (titulo === clase || DE_ENTRADA.includes(titulo)) },
      elemento("summary", {}, icono(dibujo), titulo));
    const suyas = new Map();
    let grupo = null;
    for (const p of props) {
      if (p.grupo && p.grupo !== grupo) detalles.append(elemento("p", { className: "grupo", textContent: p.grupo }));
      grupo = p.grupo;
      const f = crearFila({ ...p, nombres: PISTA.CAPAS.includes(p.pista) ? nombresDeCapas(archivos, p.pista) : null });
      suyas.set(p.nombre, f);
      detalles.append(f.f);
    }
    detalles.ontoggle = () => {
      abiertos.set(titulo, detalles.open);
      if (detalles.open && ficha) leerValores();
    };
    return { detalles, filas: suyas };
  }

  /** La fila de una propiedad. Qué campo lleva depende de lo que valga ahora: una variable sin tipo puede cambiar de uno a otro. */
  function crearFila(p) {
    const f = elemento("div", { className: "propiedad" });
    const nombre = elemento("span", { className: "etiqueta", textContent: p.etiqueta });
    if (unidadDe({ ...p, tipo: p.tipo ?? 0 })) nombre.append(elemento("small", { textContent: ` ${unidadDe({ ...p, tipo: p.tipo ?? 0 })}` }));
    f.append(nombre);
    let clase = null; // Del campo que hay puesto.
    let campo = null;
    let ultimo = "";
    const fijo = (texto) => elemento("span", { className: "fijo", textContent: texto });
    function mostrar(v) {
      const editable = v.texto !== undefined && !SOLO_LEER.includes(p.nombre);
      const nuevo = editable ? (campo && clase === v.tipo ? campo : crearCampo({ ...p, tipo: v.tipo }, (texto) => { pedir("asignar", elegido, p.nombre, texto); leerValores(); })) : null;
      if (nuevo) {
        if (nuevo !== campo) {
          campo = nuevo;
          clase = v.tipo;
          f.className = `propiedad${campo.ancho ? " ancha" : ""}`;
          f.replaceChildren(nombre, ...[campo.extra, campo.elemento].filter(Boolean));
        }
        campo.mostrar(v.texto);
        return;
      }
      const texto = JSON.stringify(v);
      if (!campo && texto === ultimo) return; // Se puede estar a punto de tocar.
      ultimo = texto;
      campo = null;
      f.className = "propiedad sin-campo";
      f.replaceChildren(nombre, ...queVale(v));
      f.classList.toggle("ancha", Boolean(v.elementos?.length));
    }
    /** Lo que solo se puede mirar. */
    function queVale(v) {
      if (v.borrado) return [elemento("span", { className: "fijo error", textContent: "Un nodo u objeto ya borrado" })];
      if (v.nodo) return [elemento("button", { className: "a-nodo", onclick: () => abrir(v.nodo) }, icono(v.clase), v.nombre)];
      if (v.nodo === "") return [fijo(`${v.nombre}, que está fuera del árbol`)];
      if (v.clase) return [fijo([v.clase, v.ruta.replace(/^res:\/\//, "").replace(/^.*::.*$/, "")].filter(Boolean).join(": "))];
      if (v.elementos) {
        const cuantos = fijo(!v.cuantos ? "Vacío" : v.cuantos === 1 ? "1 elemento" : `${v.cuantos} elementos`);
        if (!v.cuantos) return [cuantos];
        const mas = v.cuantos - v.elementos.length;
        return [cuantos, elemento("ol", { start: 0, className: v.tipo === T.DICCIONARIO ? "claves" : "" }, ...v.elementos.map((e) => elemento("li", { textContent: e })),
          ...(mas > 0 ? [elemento("li", { className: "mas", textContent: `Y ${mas} más` })] : []))];
      }
      if (v.tipo === T.FLOAT) return [fijo(String(Number(Number(v.texto).toFixed(2))))];
      return [fijo(v.fijo ?? v.texto)];
    }
    return { f, mostrar };
  }

  /** Solo los de los apartados abiertos. No se toca el campo en el que se está escribiendo. */
  function leerValores() {
    const seVen = apartados.filter((a) => a.detalles.open);
    const valores = pedir("leer", elegido, JSON.stringify(seVen.flatMap((a) => [...a.filas.keys()])));
    if (!valores) {
      if (!deNodo.classList.contains("se-fue")) {
        deNodo.classList.add("se-fue");
        deNodo.prepend(elemento("p", { className: "error", textContent: "Este nodo ya no está en el juego. Esto es lo último que valía." }));
      }
      return;
    }
    for (const { filas: suyas } of seVen) {
      for (const [nombre, { f, mostrar }] of suyas) if (valores[nombre] && !f.contains(document.activeElement)) mostrar(valores[nombre]);
    }
  }

  return {
    abrir,
    /** El id del nodo que se ve, o null si se ve el árbol. */
    get visto() { return ficha && elegido; },
    /** Si se está eligiendo un nodo en el juego. */
    marcarTocar(si) { for (const b of [tocar, tocarOtro]) b.setAttribute("aria-pressed", String(si)); },
    /** Lo llama Ajustar cada poco, mientras se ve y no hay un dedo encima. */
    refrescar() {
      if (ficha) leerValores();
      else if (leerArbol()) pintar();
    },
    /** Con cada Play. */
    empezar() {
      leido = "";
      nodos = [];
      elegido = ficha = null;
      apartados = [];
      altura = 0;
      plegados.clear();
      filas.clear();
      buscador.value = "";
      lista.replaceChildren();
      ver(false);
    },
  };
}
