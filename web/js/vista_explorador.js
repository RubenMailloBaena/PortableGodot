// El explorador: todos los archivos del proyecto, por carpetas, como el panel Sistema de Archivos de Godot. Desde aquí se abren y se mueven.
import { principalDe } from "./archivos.js";
import { archivoDe as archivoDeBuses } from "./buses.js";
import { alLlevar, alLlevarCarpeta, carpetaDe, carpetasDe, estaEn, limpiarCarpeta, nombreEn, ocupadas, unir } from "./carpetas.js";
import { icono } from "./clases.js";
import { abrirHoja, botonIcono, elemento, fila, pedirTexto } from "./hojas.js";
import { esJson } from "./json.js";
import { esShader } from "./shader.js";
import { muestra } from "./vista_archivos.js";

const RECIENTES = 5;
const sinTildes = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const esCodigo = (ruta) => ruta.endsWith(".gd") || esShader(ruta) || esJson(ruta);
const seVe = (ruta) => ruta !== "project.godot" && !ruta.endsWith(".import");

/**
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {{ estado: () => { carpetas: string[], plegadas: string[], recientes: string[] }, guardar: () => void, abierto: (soloCodigo: boolean) => string | null,
 *   abrir: (ruta: string, alCambiar: () => void) => boolean, mover: (nuevas: Map<string, string>, carpetas?: [string, string]) => void }} app
 *   `estado` es lo que se recuerda del proyecto: las carpetas vacías, las plegadas y las últimas escenas. `abrir` dice si hay que cerrar el explorador.
 */
export function crearExplorador(archivos, { estado, guardar, abierto, abrir, mover }) {
  /** Un archivo del que Godot espera que esté donde está. */
  const esFijo = (ruta) => ruta === "default_bus_layout.tres" && ruta === archivoDeBuses(archivos);

  const dibujo = (ruta) => (ruta.endsWith(".tscn") ? icono("PackedScene") : ruta.endsWith(".gd") ? icono("Script")
    : /\.gdshader(inc)?$/.test(ruta) ? icono("Shader") : esJson(ruta) ? icono("FileList") : ruta === archivoDeBuses(archivos) ? icono("AudioBusLayout") : muestra(archivos, ruta));

  // ---------- Carpetas ----------

  /** Mueve, si se puede. */
  function llevar(nuevas, carpetas) {
    const repetidos = ocupadas(archivos, nuevas);
    if (repetidos.length) {
      abrirHoja("No se ha movido nada", [elemento("p", { textContent: `Allí ya hay otro archivo con el mismo nombre: ${repetidos.join(", ")}. Cambia antes el nombre de uno de los dos.` })]);
      return false;
    }
    mover(nuevas, carpetas);
    return true;
  }

  /** Pide el nombre de una carpeta. Puede llevar otras delante: "enemigos/voladores". */
  async function pedirCarpeta(titulo, valor, boton, dentro = "", actual) {
    const escrita = await pedirTexto(titulo, valor, boton, (texto) => {
      const carpeta = limpiarCarpeta(archivos, unir(dentro, texto));
      return carpeta === dentro ? "Escribe un nombre, con letras o números." : carpeta !== actual && carpetasDe(archivos).includes(carpeta) ? `Ya hay una carpeta ${carpeta}.` : null;
    });
    return escrita === null ? null : limpiarCarpeta(archivos, unir(dentro, escrita));
  }

  async function crearCarpeta(dentro = "") {
    const carpeta = await pedirCarpeta(dentro ? `Carpeta nueva en ${dentro}` : "Nombre de la carpeta", dentro ? "" : "enemigos", "Crear", dentro);
    if (carpeta === null) return null;
    estado().carpetas.push(carpeta);
    guardar();
    return carpeta;
  }

  /** Pregunta a qué carpeta. @param {string} [salvo] ni ella ni las que lleva dentro */
  function elegirCarpeta(titulo, actual, salvo, alElegir) {
    const opcion = (carpeta) => {
      const f = fila("Folder", carpeta || "Carpeta principal", () => { cerrar(); alElegir(carpeta); }, carpeta === actual ? "Ya está aquí" : "");
      f.disabled = carpeta === actual;
      return f;
    };
    const cerrar = abrirHoja(titulo, [elemento("div", { className: "lista" },
      fila("Add", "Carpeta nueva", async () => {
        cerrar();
        const carpeta = await crearCarpeta();
        if (carpeta !== null) alElegir(carpeta);
      }),
      ...["", ...carpetasDe(archivos)].filter((c) => salvo === undefined || !estaEn(c, salvo)).map(opcion))]);
  }

  // ---------- La hoja ----------

  /** @param {boolean} soloCodigo solo lo que se abre en la pestaña Script */
  return function abrirExplorador(soloCodigo = false) {
    const valen = () => Object.keys(archivos).filter((r) => seVe(r) && (!soloCodigo || esCodigo(r)));
    let marcados = null; // Rutas, mientras se marcan varios.
    const buscador = elemento("input", { type: "search", placeholder: soloCodigo ? "Buscar un script" : "Buscar un archivo", autocomplete: "off", spellcheck: false, oninput: () => pintar() });
    buscador.setAttribute("autocapitalize", "off");
    buscador.setAttribute("autocorrect", "off");
    buscador.setAttribute("aria-label", buscador.placeholder);
    const lista = elemento("div", { className: "lista archivos" });
    const pie = elemento("div", { className: "fila pie-de-archivos" });

    const tocar = (ruta) => {
      if (!marcados) return abrir(ruta, pintar) && cerrar();
      if (marcados.has(ruta)) marcados.delete(ruta);
      else marcados.add(ruta);
      pintar();
    };

    /** Dejar el dedo quieto en un archivo empieza a marcar, por él. */
    function alMantener(boton, ruta) {
      let espera, x, y, hecho = false;
      const olvidar = () => clearTimeout(espera);
      boton.addEventListener("pointerdown", (e) => {
        hecho = false;
        if (marcados || e.button) return;
        [x, y] = [e.clientX, e.clientY];
        espera = setTimeout(() => { hecho = true; marcados = new Set([ruta]); pintar(); }, 500);
      });
      boton.addEventListener("pointermove", (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) olvidar(); });
      for (const fin of ["pointerup", "pointercancel", "pointerleave"]) boton.addEventListener(fin, olvidar);
      boton.addEventListener("click", () => { if (!hecho) tocar(ruta); }); // Al levantar el dedo que acaba de marcarlo, no se desmarca.
    }

    function filaDeArchivo(ruta, nivel, detalle) {
      const partes = [ruta === principalDe(archivos) && "Arranca con Play", detalle].filter(Boolean);
      const b = elemento("button", {}, dibujo(ruta), elemento("span", {}, nombreEn(ruta), ...(partes.length ? [elemento("small", { textContent: partes.join(". ") })] : [])));
      b.style.setProperty("--nivel", nivel);
      if (ruta === abierto(soloCodigo)) b.setAttribute("aria-current", "true");
      if (marcados) {
        b.setAttribute("aria-pressed", marcados.has(ruta));
        b.disabled = esFijo(ruta);
      }
      if (esFijo(ruta)) b.addEventListener("click", () => tocar(ruta));
      else alMantener(b, ruta);
      return b;
    }

    function filaDeCarpeta(carpeta, nivel, cuantos) {
      const plegada = estado().plegadas.includes(carpeta);
      const b = elemento("button", { onclick: () => {
        const { plegadas } = estado();
        if (plegada) plegadas.splice(plegadas.indexOf(carpeta), 1);
        else plegadas.push(carpeta);
        guardar();
        pintar();
      } }, icono(plegada ? "GuiTreeArrowRight" : "GuiTreeArrowDown"), icono("Folder"),
      elemento("span", {}, nombreEn(carpeta), elemento("small", { textContent: cuantos === 1 ? "1 archivo" : cuantos ? `${cuantos} archivos` : "Vacía" })));
      b.setAttribute("aria-expanded", !plegada);
      const f = elemento("div", { className: "carpeta" }, b, ...(marcados ? [] : [botonIcono("GuiTabMenuHl", `Acciones de ${carpeta}`, () => accionesDe(carpeta))]));
      f.style.setProperty("--nivel", nivel);
      return f;
    }

    function accionesDe(carpeta) {
      const dentro = Object.keys(archivos).some((r) => estaEn(r, carpeta));
      const accion = (dibujoSuyo, texto, hacer, detalle) => fila(dibujoSuyo, texto, async () => { cerrarSuya(); await hacer(); pintar(); }, detalle);
      const ponerRuta = (nueva) => nueva !== carpeta && llevar(alLlevarCarpeta(archivos, carpeta, nueva), [carpeta, nueva]);
      const quitar = accion("Remove", "Quitar", () => {
        const suyo = estado();
        suyo.carpetas = suyo.carpetas.filter((c) => !estaEn(c, carpeta));
        guardar();
      }, dentro ? "Antes, saca o borra lo que lleva dentro" : "");
      quitar.disabled = dentro;
      const cerrarSuya = abrirHoja(carpeta, [elemento("div", { className: "lista" },
        accion("Add", "Carpeta nueva aquí dentro", () => crearCarpeta(carpeta)),
        accion("Rename", "Renombrar", async () => {
          const nueva = await pedirCarpeta("Renombrar carpeta", nombreEn(carpeta), "Aceptar", carpetaDe(carpeta), carpeta);
          if (nueva !== null) ponerRuta(nueva);
        }),
        fila("Reparent", "Mover a otra carpeta", () => {
          cerrarSuya();
          elegirCarpeta(`Mover ${nombreEn(carpeta)} a…`, carpetaDe(carpeta), carpeta, (destino) => {
            const nueva = unir(destino, nombreEn(carpeta));
            if (carpetasDe(archivos).includes(nueva)) abrirHoja("No se ha movido nada", [elemento("p", { textContent: `Ya hay una carpeta ${nueva}.` })]);
            else ponerRuta(nueva);
            pintar();
          });
        }),
        quitar)]);
    }

    /** Lo que hay en una carpeta: primero sus carpetas y luego sus archivos, como en Godot. */
    function ramas(carpeta, nivel, rutas, carpetas) {
      return [
        ...carpetas.filter((c) => carpetaDe(c) === carpeta).flatMap((c) => {
          const suyas = rutas.filter((r) => estaEn(r, c));
          if (soloCodigo && !suyas.length) return [];
          return [filaDeCarpeta(c, nivel, suyas.length), ...(estado().plegadas.includes(c) ? [] : ramas(c, nivel + 1, rutas, carpetas))];
        }),
        ...rutas.filter((r) => carpetaDe(r) === carpeta).map((r) => filaDeArchivo(r, nivel)),
      ];
    }

    function pintar() {
      const { scrollTop } = lista;
      const rutas = valen().sort((a, b) => nombreEn(a).localeCompare(nombreEn(b), "es", { numeric: true }));
      if (marcados) marcados = new Set([...marcados].filter((r) => r in archivos));
      const palabras = sinTildes(buscador.value).split(/\s+/).filter(Boolean);
      if (palabras.length) {
        const halladas = rutas.filter((r) => palabras.every((p) => sinTildes(r).includes(p)));
        lista.replaceChildren(...halladas.map((r) => filaDeArchivo(r, 0, carpetaDe(r) && `En ${carpetaDe(r)}`)),
          ...(halladas.length ? [] : [elemento("p", { textContent: "No hay ninguno con ese nombre." })]));
      } else {
        const recientes = soloCodigo || marcados ? [] : estado().recientes.filter((r) => r in archivos && r !== abierto(false)).slice(0, RECIENTES);
        lista.replaceChildren(
          ...(recientes.length ? [elemento("h3", { textContent: "Últimas escenas" }), ...recientes.map((r) => filaDeArchivo(r, 0, carpetaDe(r) && `En ${carpetaDe(r)}`)), elemento("h3", { textContent: "Todo" })] : []),
          ...ramas("", 0, rutas, carpetasDe(archivos)));
      }
      lista.scrollTop = scrollTop;
      if (marcados) {
        const elegidos = [...marcados];
        const mueve = elemento("button", { className: "principal", textContent: elegidos.length ? `Mover ${elegidos.length}` : "Toca los archivos", disabled: !elegidos.length, onclick: () => {
          const suyas = new Set(elegidos.map(carpetaDe));
          elegirCarpeta(elegidos.length === 1 ? `Mover ${nombreEn(elegidos[0])} a…` : `Mover ${elegidos.length} archivos a…`, suyas.size === 1 ? [...suyas][0] : null, undefined, (destino) => {
            if (llevar(alLlevar(elegidos, destino))) marcados = null;
            pintar();
          });
        } });
        pie.replaceChildren(mueve, elemento("button", { textContent: "Listo", onclick: () => { marcados = null; pintar(); } }));
      } else {
        const boton = (dibujoSuyo, texto, onclick) => elemento("button", { onclick }, icono(dibujoSuyo), texto);
        pie.replaceChildren(boton("Folder", "Carpeta nueva", async () => { if (await crearCarpeta() !== null) pintar(); }),
          boton("ListSelect", "Marcar", () => { marcados = new Set(); pintar(); }));
      }
    }

    const cerrar = abrirHoja(soloCodigo ? "Scripts" : "Archivos", [buscador, lista, pie]);
    pintar();
    lista.querySelector("[aria-current]")?.scrollIntoView({ block: "center" });
  };
}
