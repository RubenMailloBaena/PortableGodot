// La barra que hay bajo el juego: pausa, paso, cámara lenta, colisiones y ajustar los @export. El árbol, en vista_arbol.js.
// Quien lo hace es datos/ajustes.gd, dentro del juego.
import { agrupar, guardarAjustes } from "./ajustes.js";
import { crearCampo, opciones, unidadDe } from "./campos.js";
import { icono } from "./clases.js";
import { nombresDeCapas } from "./configuracion.js";
import { abrirHoja, botonIcono, elemento } from "./hojas.js";
import { etiquetar, PISTA } from "./propiedades.js";
import { leerValor, escribirValor, sonIguales, T } from "./valores.js";
import { crearArbol } from "./vista_arbol.js";

const LENTO = [[1, "Lento"], [0.5, "A la mitad"], [0.25, "A un cuarto"]];
const CADA = 500; // Milisegundos entre lecturas de lo que se ve. Más, si leer cuesta: que el juego no lo note.
const GRADOS = 180 / Math.PI;
const MARGEN = 22; // Puntos. Un dedo no acierta en algo más pequeño.

/** De dónde a dónde va el deslizador de un número: { minimo, maximo, paso }. Sin @export_range, hasta el doble de lo que vale. */
function recorrido(p, valor) {
  const partes = p.texto.split(",");
  if (p.pista === PISTA.RANGO) {
    const [minimo, maximo, paso] = partes.slice(0, 3).map(Number);
    if (maximo > minimo) return { minimo, maximo, paso: p.tipo === T.INT ? Math.max(1, Math.round(paso) || 1) : paso > 0 ? paso : (maximo - minimo) / 200 };
  }
  const lejos = Math.abs(valor) * 2 || (p.tipo === T.INT ? 10 : 1);
  return { minimo: valor < 0 ? -lejos : 0, maximo: lejos, paso: p.tipo === T.INT ? 1 : 10 ** Math.floor(Math.log10(lejos / 100)) };
}

/** Un número con su deslizador, que al llegar al final se alarga. Mismo trato que los de campos.js. */
function conDeslizador(p, alCambiar) {
  const casilla = crearCampo(p, (texto) => { mostrar(texto, true); alCambiar(texto); });
  const factor = p.texto.includes("radians_as_degrees") ? GRADOS : 1;
  const barra = elemento("input", { type: "range", className: "deslizador" });
  barra.setAttribute("aria-label", `Deslizador de ${p.etiqueta}`);
  const medir = (valor) => {
    const { minimo, maximo, paso } = recorrido(p, valor);
    Object.assign(barra, { min: minimo, max: maximo, step: paso });
  };
  let medida = false;
  function mostrar(texto, escrito = false) {
    casilla.mostrar(texto);
    const valor = (leerValor(p.tipo, texto) ?? 0) * factor;
    if (!medida || (escrito && (valor > Number(barra.max) || valor < Number(barra.min)))) medir(valor);
    medida = true;
    barra.value = valor;
  }
  barra.oninput = () => {
    const texto = escribirValor(p.tipo, Number(barra.value) / factor);
    casilla.mostrar(texto);
    alCambiar(texto);
  };
  barra.onchange = () => {
    if (p.pista !== PISTA.RANGO && [barra.max, barra.min].includes(barra.value) && Number(barra.value)) medir(Number(barra.value));
  };
  return { elemento: casilla.elemento, barra, mostrar };
}

/** Un valor como se lee en una lista. */
function enCorto({ tipo, pista, texto: opcionesDe }, texto) {
  const v = leerValor(tipo, texto);
  if (tipo === T.COLOR && v) return elemento("span", { className: "tono", title: texto, style: `background: rgb(${v.slice(0, 3).map((n) => n * 255)} / ${v[3]})` });
  if (pista === PISTA.OPCIONES && tipo === T.INT) return opciones(opcionesDe).find(([, n]) => n === v)?.[0] ?? texto;
  if (typeof v === "number") return String(Number(v.toFixed(4)));
  if (typeof v === "boolean") return v ? "sí" : "no";
  return typeof v === "string" ? `«${v}»` : texto;
}

/**
 * @param {{ barra: HTMLElement, zona: HTMLElement, tocador: HTMLElement }} lugares la barra, donde se ajusta y lo que tapa el juego para elegir un nodo
 * @param {Record<string, string>} archivos
 * @param {{ alAjustar: (si: boolean) => void, alPausar: () => void }} avisar se abre o se cierra el panel de ajustar; se va a pausar
 */
export function crearAjustes({ barra, zona, tocador }, archivos, { alAjustar, alPausar }) {
  let juego = null; // { ventana } del que está en marcha.
  let estado = {};
  let cambios = new Map(); // "escena|ruta|propiedad" → la propiedad, con { de, antes, ahora }
  let grupos = [];
  let filas = []; // [{ p, mostrar, volver }] del nodo que se ve.
  let elegido = 0;
  let reloj;

  /** Llama a una función de datos/ajustes.gd. */
  function pedir(funcion, ...datos) {
    const w = juego?.ventana;
    if (!w?.[funcion]) return null;
    w.respuesta = "null";
    try {
      w[funcion](...datos);
    } catch { // El juego se ha cerrado solo, con quit() o por un fallo.
      return null;
    }
    return JSON.parse(w.respuesta);
  }

  // ---------- Barra ----------

  const boton = (texto, nombreIcono, accion) => {
    const nombre = document.createTextNode(texto);
    const b = elemento("button", { onclick: () => { accion(); marcar(); } }, icono(nombreIcono), nombre);
    b.nombre = nombre;
    return b;
  };
  const pausar = () => { if (!estado.pausa) alPausar(); estado.pausa = true; };
  const bPausa = boton("Pausa", "Pause", () => { if (estado.pausa) estado.pausa = false; else pausar(); pedir("pausar", estado.pausa); });
  const bPaso = boton("Paso", "NextFrame", () => { pausar(); pedir("avanzar"); });
  const bLento = boton("Lento", "Timer", () => { estado.lento = (estado.lento + 1) % LENTO.length; pedir("velocidad", LENTO[estado.lento][0]); });
  const bColisiones = boton("Colisiones", "CollisionShape2D", () => { estado.colisiones = !estado.colisiones; pedir("colisiones", estado.colisiones); });
  const bAjustar = boton("Ajustar", "HSlider", () => { estado.ajustar = !estado.ajustar; if (estado.ajustar) ensenar(); });
  const botones = [bPausa, bPaso, bLento, bColisiones, bAjustar];
  barra.replaceChildren(...botones);
  barra.addEventListener("mousedown", (e) => e.preventDefault()); // El foco se queda en el juego: si lo pierde, Godot suelta las acciones.

  function marcar() {
    bPausa.setAttribute("aria-pressed", Boolean(estado.pausa));
    bPausa.nombre.data = estado.pausa ? "Seguir" : "Pausa";
    bPausa.firstChild.replaceWith(icono(estado.pausa ? "Play" : "Pause"));
    bLento.setAttribute("aria-pressed", estado.lento > 0);
    bLento.nombre.data = ["Lento", "Mitad", "Cuarto"][estado.lento];
    bLento.setAttribute("aria-label", LENTO[estado.lento][1]);
    bColisiones.setAttribute("aria-pressed", Boolean(estado.colisiones));
    bAjustar.setAttribute("aria-pressed", Boolean(estado.ajustar));
    zona.hidden = !estado.ajustar;
    if (!estado.pausa || !estado.ajustar || !enArbol) estado.eligiendo = false; // En marcha, los toques son del juego.
    if (tocador.hidden === Boolean(estado.eligiendo)) {
      tocador.hidden = !estado.eligiendo;
      aviso.textContent = "Toca algo del juego";
      ultimoToque = null;
    }
    arbol.marcarTocar(Boolean(estado.eligiendo));
    senalar();
    alAjustar(Boolean(estado.ajustar));
    clearTimeout(reloj);
    if (estado.ajustar) reloj = setTimeout(repasar, CADA);
  }

  function repasar() {
    const antes = performance.now();
    if (!tocando) (enArbol ? arbol : { refrescar }).refrescar();
    reloj = setTimeout(repasar, Math.max(CADA, (performance.now() - antes) * 20));
  }

  // ---------- Ajustar ----------

  let enArbol = false; // Qué pestaña se ve. Vale para el siguiente Play.
  const pestana = (texto, esArbol) => elemento("button", { textContent: texto, onclick: () => { enArbol = esArbol; ensenar(); marcar(); } });
  const pestanas = [pestana("Mis variables", false), pestana("Árbol", true)];
  const mias = elemento("div", { className: "apartado" });
  const suArbol = elemento("div", { className: "apartado" });
  zona.append(elemento("div", { className: "modos" }, ...pestanas), mias, suArbol);
  const arbol = crearArbol(suArbol, archivos, pedir, {
    alVer: () => senalar(),
    alTocar() {
      estado.eligiendo = !estado.eligiendo;
      if (estado.eligiendo && !estado.pausa) {
        pausar();
        pedir("pausar", true);
      }
      marcar();
    },
  });

  // ---------- Elegir un nodo en el juego ----------

  const aviso = tocador.querySelector("p");
  let ultimoToque = null;
  /** Píxeles del canvas del juego por cada punto. */
  function densidad() {
    const canvas = juego?.ventana?.document.getElementById("canvas");
    return canvas?.clientWidth ? canvas.width / canvas.clientWidth : 1;
  }
  /** El recuadro del nodo que se ve en Árbol. Lo dibuja el propio juego. */
  function senalar() { pedir("senalar", (estado.ajustar && enArbol && arbol.visto) || "", densidad()); }

  tocador.addEventListener("mousedown", (e) => e.preventDefault()); // Como en la barra.
  tocador.addEventListener("click", (e) => {
    const { left, top } = tocador.getBoundingClientRect();
    const [x, y, por] = [e.clientX - left, e.clientY - top, densidad()];
    const ids = pedir("tocar", x * por, y * por, MARGEN * por) ?? [];
    // Al volver a tocar en el mismo sitio, el siguiente.
    const repetido = ultimoToque && Math.hypot(x - ultimoToque.x, y - ultimoToque.y) < MARGEN;
    ultimoToque = { x, y };
    const i = repetido ? (ids.indexOf(arbol.visto) + 1) % ids.length : 0;
    if (ids.length) arbol.abrir(ids[i]);
    aviso.textContent = !ids.length ? "Ahí no hay nada" : ids.length > 1 ? `${i + 1} de ${ids.length}. Toca otra vez para el siguiente` : "Solo hay este";
  });

  function ensenar() {
    pestanas.forEach((b, i) => b.setAttribute("aria-pressed", enArbol === Boolean(i)));
    mias.hidden = enArbol;
    suArbol.hidden = !enArbol;
    if (enArbol) arbol.refrescar();
    else pintar();
  }

  const cual = elemento("select", { onchange: () => { elegido = cual.selectedIndex; pintarNodo(); } });
  cual.setAttribute("aria-label", "Nodo que se ajusta");
  const lista = elemento("div", { className: "propiedades" });
  mias.append(elemento("div", { className: "fila" }, cual, botonIcono("ReloadSmall", "Buscar nodos nuevos", () => pintar())), lista);

  const nombreDe = (g) => (g.cuantos > 1 ? `${g.nombre} (${g.cuantos})` : g.nombre);

  /** Mira qué nodos hay en el juego y enseña el que estaba elegido. */
  function pintar() {
    const { clave, nombre } = grupos[elegido] ?? {};
    grupos = agrupar(archivos, pedir("nodos") ?? []);
    elegido = Math.max(0, grupos.findIndex((g) => g.clave === clave), grupos.findIndex((g) => g.nombre === nombre));
    cual.parentElement.hidden = !grupos.length;
    cual.replaceChildren(...grupos.map((g, i) => new Option(nombreDe(g), i, false, i === elegido)));
    pintarNodo();
  }

  function pintarNodo() {
    const grupo = grupos[elegido];
    filas = [];
    if (!grupo) {
      lista.replaceChildren(elemento("p", { textContent: "Aquí salen las variables con @export de los nodos del juego, y ahora no hay ninguna. Por ejemplo: @export var velocidad = 300.0. Las demás se ven en Árbol." }));
      return;
    }
    lista.replaceChildren(...grupo.propiedades.map((p) => crearFila(grupo, { ...p, etiqueta: etiquetar(p.nombre), nombres: PISTA.CAPAS.includes(p.pista) ? nombresDeCapas(archivos, p.pista) : null })));
    if (!grupo.propiedades[0].sitio) lista.append(elemento("p", { textContent: "Este nodo lo ha creado el código, no una escena: lo que cambies no se podrá guardar." }));
    lista.scrollTop = 0;
    refrescar();
  }

  function crearFila(grupo, p) {
    const { clave } = p;
    let valor;
    const poner = (texto) => {
      const antes = cambios.get(clave)?.antes ?? p.antes ?? valor;
      if (!cambios.has(clave)) { // Puede haber nodos nuevos desde que se pintó. A partir de aquí, los apunta ajustes.gd.
        const ahora = agrupar(archivos, pedir("nodos") ?? []).flatMap((g) => g.propiedades);
        p.ids = ahora.find((otra) => otra.clave === clave)?.ids ?? p.ids;
      }
      cambios.set(clave, { ...p, de: grupo.nombre, antes, ahora: texto });
      valor = texto;
      pedir("cambiar", JSON.stringify(p.ids), p.nombre, texto, p.sitio?.escena ?? "", p.sitio?.ruta ?? "", antes);
      volver.hidden = sonIguales(p.tipo, texto, antes);
    };
    const esNumero = [T.INT, T.FLOAT].includes(p.tipo) && [0, PISTA.RANGO].includes(p.pista);
    const campo = (esNumero ? conDeslizador : crearCampo)(p, poner);
    const volver = botonIcono("ReloadSmall", `Volver al valor que tenía ${p.etiqueta}`, () => {
      const { antes } = cambios.get(clave);
      poner(antes);
      campo.mostrar(antes);
    }, "restaurar");
    volver.hidden = !cambios.has(clave) || sonIguales(p.tipo, cambios.get(clave).ahora, cambios.get(clave).antes);
    const nombre = elemento("span", { className: "etiqueta", textContent: p.etiqueta });
    if (unidadDe(p)) nombre.append(elemento("small", { textContent: ` ${unidadDe(p)}` }));
    const f = elemento("div", { className: "propiedad" }, nombre, volver, campo.elemento, ...(campo.barra ? [campo.barra] : []));
    f.classList.toggle("ancha", Boolean(campo.ancho));
    filas.push({ p, f, mostrar: (texto) => { valor = texto; campo.mostrar(texto); } });
    return f;
  }

  /** El juego también puede cambiar sus variables. No se toca lo que se tiene entre manos. */
  let tocando = false;
  zona.addEventListener("pointerdown", () => { tocando = true; });
  for (const fin of ["pointerup", "pointercancel"]) addEventListener(fin, () => setTimeout(() => { tocando = false; })); // Después del clic.
  function refrescar() {
    const grupo = grupos[elegido];
    if (!grupo) return;
    const id = grupo.propiedades[0].ids.at(-1);
    const valores = pedir("valores", id);
    if (!valores) { // Ya no está: puede haber otro igual.
      if (agrupar(archivos, pedir("nodos") ?? []).some((g) => g.clave === grupo.clave)) pintar();
      return;
    }
    for (const { p, f, mostrar } of filas) if (valores[p.nombre] !== undefined && !f.contains(document.activeElement)) mostrar(valores[p.nombre]);
  }

  return {
    /** Con cada Play. Los botones no sirven hasta `listo`. */
    abrir(elJuego) {
      juego = elJuego;
      estado = { lento: 0 };
      cambios = new Map();
      grupos = [];
      elegido = 0;
      arbol.empezar();
      barra.hidden = false;
      for (const b of botones) b.disabled = true;
      marcar();
    },
    listo() { for (const b of botones) b.disabled = false; },
    dejarDeAjustar() { estado.ajustar = false; marcar(); },
    /** Pulsa o suelta una acción del juego. Devuelve si ha llegado. */
    pulsar(...datos) {
      try {
        juego.ventana.pulsar(...datos);
        return true;
      } catch { // Se ha cerrado, o aún no está listo.
        return false;
      }
    },
    /** Al parar. Devuelve lo que se ha cambiado y se puede guardar. */
    cerrar() {
      juego = null;
      estado = { lento: 0 };
      marcar();
      barra.hidden = true;
      return [...cambios.values()].filter((c) => c.sitio && !sonIguales(c.tipo, c.ahora, c.antes));
    },
  };
}

/** Pregunta si se guardan los valores nuevos. */
export function preguntarAjustes(doc, archivos, cambios) {
  const cerrar = abrirHoja("¿Guardar los valores nuevos?", [
    elemento("div", { className: "lista valores" }, ...cambios.map((c) => elemento("div", {},
      elemento("span", {}, `${c.de}: ${c.etiqueta}`, elemento("small", { textContent: `En ${c.sitio.escena.replace("res://", "")}` })),
      elemento("strong", {}, enCorto(c, c.antes), " → ", enCorto(c, c.ahora))))),
    elemento("button", { className: "principal", textContent: "Guardar", onclick: () => { cerrar(); guardarAjustes(doc, archivos, cambios); } }),
    elemento("button", { textContent: "Dejarlo como estaba", onclick: () => cerrar() }),
  ]);
}
