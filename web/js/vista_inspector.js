// Pestaña Inspector: las propiedades y las señales del nodo elegido.
import { crearCampo, unidadDe } from "./campos.js";
import { hereda, icono } from "./clases.js";
import * as control from "./control.js";
import * as espacio from "./espacio.js";
import { padreDe } from "./escena.js";
import { leerAnimaciones } from "./fotogramas.js";
import { abrirHoja, botonIcono, elemento, fila, soltarAlTocar } from "./hojas.js";
import { exportadas, heredado, ordenar, recursosPara, seccionesDe } from "./propiedades.js";
import { leerValor, sonIguales, T } from "./valores.js";
import { tipoDe } from "./recursos.js";
import { muestra } from "./vista_archivos.js";
import { crearSenales } from "./vista_senales.js";

const ORIGEN = "inspector";

/**
 * @param {HTMLElement} contenedor
 * @param {ReturnType<import("./documento.js").crearDocumento>} doc
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {(clase: string, titulo: string, alElegir: (ruta: string) => void) => void} elegirArchivo
 * @param {Parameters<typeof crearSenales>[2]} guiones
 * @param {(nodo: object) => void} abrirFotogramas
 */
export function crearVistaInspector(contenedor, doc, archivos, elegirArchivo, guiones, abrirFotogramas) {
  // Grupos desplegados. Se recuerdan al cambiar de nodo.
  const abiertos = new Set(["Node2D/Transform", "Node3D/Transform", "BaseMaterial3D/Albedo", "Control/Layout", "Control/Layout / Transform"]);
  let filas = []; // Para refrescar los valores sin volver a dibujar (y sin cerrar el teclado).

  const cabecera = elemento("div", { className: "cabecera" });
  const senales = crearSenales(doc, archivos, guiones);
  let modo = "Propiedades";
  const modos = elemento("div", { className: "modos" }, ...["Propiedades", "Señales"].map((textContent) =>
    elemento("button", { textContent, onclick: () => { modo = textContent; filtro.value = ""; pintar(); } })));
  const filtro = elemento("input", { type: "search", autocomplete: "off", spellcheck: false });
  filtro.setAttribute("autocapitalize", "off");
  filtro.setAttribute("autocorrect", "off");
  const lista = elemento("div", { className: "propiedades" });
  contenedor.replaceChildren(cabecera, modos, filtro, lista);

  soltarAlTocar(contenedor);

  const nombreNodo = elemento("div", { className: "nombre" });
  const deshacer = botonIcono("UndoRedo", "Deshacer", doc.deshacer);
  const rehacer = botonIcono("UndoRedo", "Rehacer", doc.rehacer, "rehacer");
  cabecera.append(nombreNodo, deshacer, rehacer);

  // ---------- Una propiedad ----------

  /** `acceso` = { leer(), poner(texto), quitar(), cambiada() } sobre un valor de `objeto`. */
  function crearFila(objeto, p, acceso) {
    const guardar = (texto) => {
      acceso.poner(texto);
      ordenar(objeto);
      doc.cambio(ORIGEN);
    };
    const campo = crearCampo(p, guardar);
    const unidad = unidadDe(p);
    const nombre = elemento("span", { className: "etiqueta", textContent: p.etiqueta });
    if (unidad) nombre.append(elemento("small", { textContent: ` ${unidad}` }));
    if (p.nota) nombre.append(elemento("small", { textContent: ` ${p.nota}` }));
    const restaurar = botonIcono("ReloadSmall", `Restaurar ${p.etiqueta}`, () => {
      acceso.quitar();
      doc.cambio(ORIGEN);
    }, "restaurar");
    const f = elemento("div", { className: "propiedad" }, nombre);
    f.dataset.busqueda = `${p.nombre} ${p.etiqueta}`.toLowerCase();
    if (campo) {
      f.classList.toggle("ancha", Boolean(campo.ancho));
      f.append(restaurar, campo.elemento);
    } else {
      f.classList.add("sin-campo");
      f.append(elemento("small", { textContent: "Todavía no se edita aquí" }));
    }
    const refrescar = () => {
      campo?.mostrar(acceso.leer());
      restaurar.hidden = !acceso.cambiada();
    };
    refrescar();
    filas.push(refrescar);
    return f;
  }

  /** Acceso a una propiedad normal: si queda igual que por defecto, no se guarda. */
  const accesoNormal = (objeto, p) => {
    const defecto = objeto.base?.[p.nombre] ?? p.defecto ?? heredado(objeto, p.nombre);
    return {
      leer: () => objeto.props[p.nombre] ?? defecto,
      poner(texto) {
        if (sonIguales(p.tipo, texto, defecto)) delete objeto.props[p.nombre];
        else objeto.props[p.nombre] = texto;
      },
      quitar: () => { delete objeto.props[p.nombre]; },
      cambiada: () => p.nombre in objeto.props,
    };
  };

  /** Una imagen o un sonido del proyecto. */
  function filaArchivo(objeto, p) {
    const propia = objeto.props[p.nombre]?.ruta;
    const ruta = propia ?? objeto.base?.[p.nombre]?.ruta;
    const quitar = botonIcono(objeto.base?.[p.nombre] ? "ReloadSmall" : "Remove", `Quitar ${p.etiqueta}`, () => {
      delete objeto.props[p.nombre];
      doc.cambio();
    }, "restaurar");
    quitar.hidden = !propia;
    const nombre = elemento("span", { className: "etiqueta", textContent: p.etiqueta });
    if (p.nota) nombre.append(elemento("small", { textContent: ` ${p.nota}` }));
    const f = elemento("div", { className: "propiedad ancha" }, nombre, quitar,
      elemento("button", {
        className: "archivo",
        onclick: () => elegirArchivo(p.texto.match(/^\w+/)[0], p.etiqueta, (elegida) => {
          objeto.props[p.nombre] = { tipo: tipoDe(elegida), ruta: elegida };
          ordenar(objeto);
          doc.cambio();
        }),
      }, ...(ruta ? [muestra(archivos, ruta), elemento("span", { textContent: ruta })] : ["Vacío: tocar para elegir"])));
    f.dataset.busqueda = `${p.nombre} ${p.etiqueta}`.toLowerCase();
    return f;
  }

  /** Recurso dentro del nodo, como la forma de una colisión. */
  function filaRecurso(objeto, p) {
    if (/^(Texture2D|AudioStream)\b/.test(p.texto) && !(objeto.props[p.nombre] ?? objeto.base?.[p.nombre])?.props) return filaArchivo(objeto, p);
    const actual = objeto.props[p.nombre];
    const creables = recursosPara(p.texto);
    const f = elemento("div", { className: "propiedad ancha" }, elemento("span", { className: "etiqueta", textContent: p.etiqueta }));
    f.dataset.busqueda = `${p.nombre} ${p.etiqueta}`.toLowerCase();
    if (typeof actual === "object" && actual.tipo === "SpriteFrames") {
      const quitar = botonIcono("Remove", `Quitar ${p.etiqueta}`, () => {
        delete objeto.props[p.nombre];
        doc.cambio();
      }, "restaurar");
      const nombres = leerAnimaciones(actual).map((a) => a.nombre);
      f.append(quitar, elemento("button", { className: "archivo", onclick: () => abrirFotogramas(objeto) },
        icono("SpriteFrames"), elemento("span", { textContent: nombres.join(", ") || "Sin animaciones" })));
    } else if (typeof actual === "object") {
      const quitar = botonIcono("Remove", `Quitar ${p.etiqueta}`, () => {
        delete objeto.props[p.nombre];
        doc.cambio();
      }, "restaurar");
      const dentro = elemento("div", { className: "recurso" },
        elemento("p", {}, icono(actual.tipo), actual.tipo));
      for (const seccion of seccionesDe(actual.tipo)) ponerFilas(dentro, seccion, (q) => crearPropiedad(actual, q));
      f.append(quitar, dentro);
    } else if (typeof objeto.base?.[p.nombre] === "object") {
      f.append(elemento("small", { textContent: `Se cambia en ${objeto.instancia}` }));
    } else if (p.texto === "SpriteFrames") {
      f.append(elemento("button", {
        textContent: "Vacío: tocar para crear",
        onclick: () => {
          objeto.props[p.nombre] = { tipo: "SpriteFrames", props: {} };
          ordenar(objeto);
          doc.cambio();
          abrirFotogramas(objeto);
        },
      }));
    } else if (creables.length) {
      f.append(elemento("button", {
        textContent: "Vacío: tocar para crear",
        onclick: () => {
          const cerrar = abrirHoja(p.etiqueta, [elemento("div", { className: "lista" }, ...creables.map((tipo) =>
            fila(tipo, tipo, () => {
              cerrar();
              objeto.props[p.nombre] = { tipo, props: {} };
              ordenar(objeto);
              doc.cambio();
            })))]);
        },
      }));
    } else {
      f.classList.add("sin-campo");
      f.classList.remove("ancha");
      f.append(elemento("small", { textContent: "Todavía no se edita aquí" }));
    }
    return f;
  }

  /** La animación que se ve en un AnimatedSprite: se elige entre las que tiene. */
  function filaAnimacion(nodo, p) {
    const acceso = accesoNormal(nodo, p);
    const recurso = nodo.props.sprite_frames ?? nodo.base?.sprite_frames;
    const nombres = recurso ? leerAnimaciones(recurso).map((a) => a.nombre) : [];
    const actual = leerValor(p.tipo, acceso.leer());
    if (!nombres.includes(actual)) nombres.push(actual);
    return crearFila(nodo, { ...p, texto: nombres.join(",") }, acceso);
  }

  const crearPropiedad = (objeto, p) => (p.tipo === T.OBJECT ? filaRecurso(objeto, p)
    : p.nombre === "animation" && /^AnimatedSprite/.test(objeto.tipo) ? filaAnimacion(objeto, p)
      : crearFila(objeto, p, accesoNormal(objeto, p)));

  /** Position, Size y las anclas de un Control no son propiedades corrientes. */
  function filaDeControl(nodo, p) {
    const padre = padreDe(doc.raiz, nodo);
    if (padre && hereda(padre.tipo, "Container")) {
      // Lo coloca su contenedor: lo que se cambiara aquí no tendría efecto.
      if (/^(anchor|offset_(left|top|right|bottom)|grow_|layout_mode|size$|position$)/.test(p.nombre)) return null;
    }
    if (p.nombre === "layout_mode") return null; // Lo escribe el ajuste de anclas.
    if (p.nombre === "anchors_preset") {
      return crearFila(nodo, p, {
        leer: () => control.ajusteActual(nodo),
        // Cambia qué filas hay, así que se vuelve a dibujar todo.
        poner: (texto) => { control.aplicarAjuste(nodo, texto, Boolean(padre && hereda(padre.tipo, "Control"))); setTimeout(pintar); },
        quitar: () => {
          if (nodo.instancia) control.comoLaOriginal(nodo, true);
          else control.aplicarAjuste(nodo, "0", false);
          setTimeout(pintar);
        },
        cambiada: () => (nodo.instancia ? control.difiereDeLaOriginal(nodo, true) : control.ajusteActual(nodo) !== "0"),
      });
    }
    if (p.nombre === "size" || p.nombre === "position") {
      if (p.nombre === "size" ? !control.tieneTamano(nodo) : !control.tienePosicion(nodo)) return null;
      return crearFila(nodo, p, {
        leer: () => control.leerRect(nodo, p.nombre),
        poner: (texto) => control.escribirRect(nodo, p.nombre, texto.match(/-?[\d.]+(?:e-?\d+)?/g).slice(-2).map(Number)),
        quitar: () => (nodo.instancia ? control.comoLaOriginal(nodo, false) : control.escribirRect(nodo, p.nombre, [0, 0])),
        cambiada: () => (nodo.instancia ? control.difiereDeLaOriginal(nodo, false) : control.leerRect(nodo, p.nombre) !== "Vector2(0, 0)"),
      });
    }
    if (p.nombre.startsWith("anchor_")) {
      // Al mover un ancla pueden aparecer o desaparecer Position y Size.
      const acceso = accesoNormal(nodo, p);
      return crearFila(nodo, p, { ...acceso,
        poner: (texto) => { acceso.poner(texto); setTimeout(pintar); },
        quitar: () => { acceso.quitar(); setTimeout(pintar); } });
    }
    return crearPropiedad(nodo, p);
  }

  /** Position, Rotation y Scale de un nodo 3D se guardan juntas. */
  function filaDe3D(nodo, p) {
    if (!espacio.esDeEspacio(p.nombre)) return crearPropiedad(nodo, p);
    if (!espacio.seEntiende(nodo, p.nombre)) return null;
    return crearFila(nodo, p, {
      leer: () => espacio.leerParte(nodo, p.nombre),
      poner: (texto) => espacio.escribirParte(nodo, p.nombre, texto),
      quitar: () => espacio.quitarParte(nodo, p.nombre),
      cambiada: () => espacio.difiere(nodo, p.nombre),
    });
  }

  // ---------- Dibujo ----------

  function pintarSeccion(nodo, seccion) {
    const crear = hereda(nodo.tipo, "Control") ? filaDeControl : hereda(nodo.tipo, "Node3D") ? filaDe3D : crearPropiedad;
    return ponerFilas(elemento("section", {}, elemento("h3", {}, icono(seccion.icono), seccion.titulo)),
      seccion, (p) => crear(nodo, p));
  }

  /** Añade las filas de una sección, dentro de sus grupos plegables. */
  function ponerFilas(seccion, { titulo, props }, crear) {
    const grupos = new Map();
    for (const p of props) {
      const f = crear(p);
      if (!f) continue;
      if (!p.grupo) {
        seccion.append(f);
        continue;
      }
      if (!grupos.has(p.grupo)) {
        const clave = `${titulo}/${p.grupo}`;
        const detalles = elemento("details", { open: abiertos.has(clave) }, elemento("summary", { textContent: p.grupo }));
        detalles.ontoggle = () => {
          if (filtro.value) return; // Al filtrar se abren solos.
          if (detalles.open) abiertos.add(clave);
          else abiertos.delete(clave);
        };
        detalles.dataset.clave = clave;
        grupos.set(p.grupo, detalles);
        seccion.append(detalles);
      }
      grupos.get(p.grupo).append(f);
    }
    return seccion;
  }

  function filtrar() {
    const busqueda = filtro.value.trim().toLowerCase();
    const todas = [...lista.querySelectorAll(".propiedad")];
    // Las propiedades de un recurso (una malla, su material) están dentro de la del recurso.
    const halladas = new Set(todas.filter((f) => f.dataset.busqueda.includes(busqueda)));
    const visibles = new Set();
    for (const f of halladas) {
      for (const dentro of f.querySelectorAll(".propiedad")) visibles.add(dentro);
      for (let m = f; m; m = m.parentElement.closest(".propiedad")) visibles.add(m);
    }
    for (const f of todas) f.hidden = !visibles.has(f);
    for (const d of lista.querySelectorAll("details")) {
      d.hidden = !d.querySelector(".propiedad:not([hidden])");
      d.open = busqueda ? [...d.querySelectorAll(".propiedad")].some((f) => halladas.has(f)) : abiertos.has(d.dataset.clave);
    }
    for (const s of lista.querySelectorAll("section")) {
      s.hidden = !s.querySelector(":scope > .propiedad:not([hidden]), :scope > details:not([hidden])");
    }
  }
  filtro.oninput = filtrar;

  let pintado = null;

  function pintar() {
    if (contenedor.hidden) return;
    const nodo = doc.elegido;
    const ahora = modo + doc.ruta + nodo.nombre + nodo.tipo;
    const altura = pintado === ahora ? lista.scrollTop : 0;
    pintado = ahora;
    filas = [];
    nombreNodo.replaceChildren(icono(nodo.tipo),
      elemento("span", {}, nodo.nombre, elemento("small", { textContent: nodo.instancia ?? nodo.tipo })));
    for (const b of modos.children) b.setAttribute("aria-pressed", b.textContent === modo);
    filtro.placeholder = `Filtrar ${modo.toLowerCase()}`;
    filtro.setAttribute("aria-label", filtro.placeholder);
    lista.replaceChildren(...(modo === "Señales" ? senales(nodo) : pintarPropiedades(nodo)));
    filtrar();
    lista.scrollTop = altura;
    pintarHistorial();
  }

  function pintarPropiedades(nodo) {
    const secciones = seccionesDe(nodo.tipo);
    const guion = nodo.script ?? nodo.guion;
    if (guion) {
      const props = exportadas(archivos[guion] ?? "");
      if (props.length) secciones.unshift({ titulo: guion, icono: "Script", props });
    }
    return secciones.map((s) => pintarSeccion(nodo, s));
  }

  function pintarHistorial() {
    deshacer.disabled = !doc.puedeDeshacer;
    rehacer.disabled = !doc.puedeRehacer;
  }

  doc.alCambiar((origen) => {
    if (origen !== ORIGEN) return pintar();
    for (const refrescar of filas) refrescar();
    pintarHistorial();
  });

  return { pintar };
}
