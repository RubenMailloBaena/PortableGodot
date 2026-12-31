// Pestaña Inspector: las propiedades, las señales y los grupos del nodo elegido.
import { enSegundos } from "./animador.js";
import { accionesDe, DE_GODOT } from "./acciones.js";
import * as ambiente from "./ambiente.js";
import { ponerCasillas } from "./casillas.js";
import { crearCampo, unidadDe } from "./campos.js";
import { hereda, icono } from "./clases.js";
import { nombresDeCapas } from "./configuracion.js";
import { nombresDeBuses, PRINCIPAL } from "./buses.js";
import * as control from "./control.js";
import * as espacio from "./espacio.js";
import * as estilos from "./estilos.js";
import { seccionesDeTema, valorDelTema } from "./temas.js";
import { seccionesDeGuion } from "./exportadas.js";
import { padreDe } from "./escena.js";
import { conLoSuyo } from "./por_dentro.js";
import { animacionesDe, buscarDesde } from "./animaciones.js";
import { fuentesEn } from "./fuentes.js";
import { leerAnimaciones } from "./fotogramas.js";
import { abrirHoja, botonIcono, conEtiqueta, elemento, fila, soltarAlTocar } from "./hojas.js";
import { rangoDe } from "./curvas.js";
import * as navegacion from "./navegacion.js";
import * as particulas from "./particulas.js";
import { vale } from "./shader.js";
import { etiquetar, heredado, ordenar as ordenarDeGodot, PISTA, recursosPara, seccionesDe } from "./propiedades.js";
import { ordenarDentro } from "./propios.js";
import { llevaPuntos } from "./puntos.js";
import { leerValor, sonIguales, T } from "./valores.js";
import { tipoDe } from "./recursos.js";
import { muestra } from "./vista_archivos.js";
import { filaDeShader, llevaShader, tipoPara, uniformesDelMaterial } from "./vista_shader.js";
import { botonesDe, crearDibujo, editar, esDibujo } from "./vista_curvas.js";
import { crearFilasDeGuion } from "./vista_exportadas.js";
import { crearGrupos } from "./vista_grupos.js";
import { abrirPropiedad } from "./vista_propiedad.js";
import { crearSenales } from "./vista_senales.js";

const ORIGEN = "inspector";

/**
 * @param {HTMLElement} contenedor
 * @param {ReturnType<import("./documento.js").crearDocumento>} doc
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {(clase: string, titulo: string, alElegir: (ruta: string) => void) => void} elegirArchivo
 * @param {Parameters<typeof crearSenales>[2]} guiones `propios()`, las hojas de los recursos propios, y `temas()`, las de los temas
 * @param {(nodo: object) => void} abrirFotogramas
 * @param {ReturnType<import("./animador.js").crearAnimador>} animador
 * @param {(jugador: object) => void} verAnimaciones
 * @param {boolean} [soloPropiedades] sin cabecera ni apartados, para enseñarlo dentro de otra pestaña
 */
export function crearVistaInspector(contenedor, doc, archivos, elegirArchivo, guiones, abrirFotogramas, animador, verAnimaciones, soloPropiedades = false) {
  // Grupos desplegados. Se recuerdan al cambiar de nodo.
  const abiertos = new Set(["Node2D/Transform", "Node3D/Transform", "BaseMaterial3D/Albedo", "Control/Layout", "Control/Layout / Transform",
    "GPUParticles2D/Process Material", "GPUParticles3D/Process Material", "Environment/Background", "Environment/Sky", "Environment/Fog", "ProceduralSkyMaterial/Sky"]);
  if (soloPropiedades) abiertos.add("Theme Overrides/Styles"); // En Vista, el sitio donde se cambia el aspecto.
  let solo = ""; // Lo único que se enseña: "aspecto", el de un nodo de interfaz, o "shader", los materiales con uno, y desplegados.
  let varios = null; // Los nodos marcados, si se están cambiando varios a la vez.
  let soloCambiado = false;
  const datosDe = new WeakMap(); // Fila → { objeto, p, acceso, cambiada() }
  let filas = []; // Para refrescar los valores sin volver a dibujar (y sin cerrar el teclado).

  const cabecera = elemento("div", { className: "cabecera" });
  const apartados = { Propiedades: pintarPropiedades, Señales: crearSenales(doc, archivos, guiones), Grupos: crearGrupos(doc, archivos, guiones.cambiar) };
  let modo = "Propiedades";
  const modos = elemento("div", { className: "modos" }, ...Object.keys(apartados).map((textContent) =>
    elemento("button", { textContent, onclick: () => { modo = textContent; filtro.value = ""; pintar(); } })));
  const filtro = elemento("input", { type: "search", autocomplete: "off", spellcheck: false });
  filtro.setAttribute("autocapitalize", "off");
  filtro.setAttribute("autocorrect", "off");
  const bCambiado = elemento("button", { textContent: "Cambiado", onclick: () => { soloCambiado = !soloCambiado; filtrar(); } });
  bCambiado.setAttribute("aria-label", "Ver solo lo cambiado");
  const barra = elemento("div", { className: "filtro" }, filtro, bCambiado);
  const nada = elemento("p", { className: "explicacion" });
  const lista = elemento("div", { className: "propiedades" });
  contenedor.replaceChildren(...(soloPropiedades ? [] : [cabecera, modos]), barra, lista);

  soltarAlTocar(contenedor);

  const nombreNodo = elemento("div", { className: "nombre" });
  const deshacer = botonIcono("UndoRedo", "Deshacer", doc.deshacer);
  const rehacer = botonIcono("UndoRedo", "Rehacer", doc.rehacer, "rehacer");
  cabecera.append(nombreNodo, deshacer, rehacer);

  // ---------- Claves de animación ----------

  /** Recurso dentro de un nodo (una malla, su material) → { nodo, camino } para nombrarlo en una animación. Lo que está en una
   *  lista no se puede nombrar: { sinClave }. */
  const dentroDe = new WeakMap();
  const SIN_CLAVE = /^(anchors_preset|layout_mode)$/; // Solo existen en el editor.

  /** Botón que pone una clave de una propiedad, si hay una animación abierta. */
  function botonClave(objeto, p, leer) {
    if (!animador.jugador || varios || SIN_CLAVE.test(p.nombre) || p.todas || dentroDe.get(objeto)?.sinClave) return null;
    const { nodo, camino } = dentroDe.get(objeto) ?? { nodo: doc.elegido, camino: "" };
    const propiedad = camino + p.nombre;
    const boton = botonIcono("Key", `Poner clave de ${p.etiqueta}`, () => {
      const { valor } = animador.mirar(nodo, propiedad);
      let nuevo = typeof valor === "string" && leerValor(p.tipo, valor) !== undefined ? valor : leer();
      const campo = crearCampo(p, (texto) => { nuevo = texto; });
      const contenido = elemento("div", { className: "desplazable" },
        conEtiqueta(campo, unidadDe(p) ? `${p.etiqueta} (${unidadDe(p)})` : p.etiqueta, nuevo),
        elemento("p", { textContent: "Cambia la animación, no la escena." }),
        elemento("button", { className: "principal", textContent: "Poner clave", onclick: () => {
          cerrar();
          animador.poner(nodo, [{ propiedad, tipo: p.tipo, valor: nuevo, inicial: leer() }]);
          pintar();
        } }));
      const cerrar = abrirHoja(`${animador.nombre}, ${enSegundos(animador.tiempo)}`, [contenido]);
      soltarAlTocar(contenido.closest("dialog"));
    }, "clave");
    boton.setAttribute("aria-pressed", animador.mirar(nodo, propiedad).exacta);
    return boton;
  }

  // ---------- Una propiedad ----------

  const ordenar = (objeto) => (objeto.tipo === "Resource" && !objeto.hijos ? ordenarDentro(archivos, objeto) : ordenarDeGodot(objeto));

  const enVista = (objeto, p) => llevaPuntos(objeto) && /^(points|polygon)$/.test(p.nombre);

  /** `acceso` = { leer(), poner(texto), quitar(), cambiada() } sobre un valor de `objeto`. */
  function crearFila(objeto, p, acceso) {
    if (alApuntar) return alApuntar({ objeto, p, acceso });
    const original = p;
    if (p.pista === PISTA.ACCION) { // Se elige de la lista, aunque la que tenga ya no exista.
      const nombres = new Set(["", ...accionesDe(archivos), ...DE_GODOT, leerValor(p.tipo, acceso.leer()) ?? ""]);
      p = { ...p, pista: PISTA.OPCIONES, texto: [...nombres].join(",") };
    }
    if (p.pista === PISTA.BUS) { // El que ya no existe suena por el principal.
      const nombres = new Set([...(p.nombre === "sidechain" ? [""] : []), ...nombresDeBuses(archivos), leerValor(p.tipo, acceso.leer()) ?? PRINCIPAL]);
      p = { ...p, pista: PISTA.OPCIONES, texto: [...nombres].join(",") };
    }
    if (PISTA.CAPAS.includes(p.pista)) p = { ...p, nombres: nombresDeCapas(archivos, p.pista) };
    const guardar = (texto, suyo) => {
      acceso.poner(texto, suyo);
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
      const clave = leerValor(p.tipo, acceso.leer()) === undefined ? null : botonClave(objeto, p, acceso.leer);
      f.append(...[clave, campo.extra].filter(Boolean), restaurar, campo.elemento);
    } else {
      f.classList.add("sin-campo");
      f.append(elemento("small", { textContent: enVista(objeto, p) ? "Se cambian en Vista, con Puntos" : "Todavía no se edita aquí" }));
    }
    const refrescar = () => {
      campo?.mostrar(acceso.leer(), acceso.todos?.());
      restaurar.hidden = !acceso.cambiada();
    };
    refrescar();
    filas.push(refrescar);
    apuntar(f, { objeto, p: original, cambiada: acceso.cambiada, acceso: { leer: acceso.leer, poner(texto) { guardar(texto); pintar(); } } });
    return f;
  }

  /** Lo que hay que saber de una fila al tocar su nombre o al ver solo lo cambiado. */
  function apuntar(f, datos) {
    datosDe.set(f, datos);
    const nombre = f.querySelector(":scope > .etiqueta");
    if (!nombre || (f.classList.contains("sin-campo") && !datos.p.nombre)) return;
    nombre.classList.add("tocable");
    nombre.setAttribute("role", "button");
  }

  /** Lo mismo, de una fila que no es de crearFila: un archivo, un recurso, una lista. */
  function apuntarOtra(f, objeto, p) {
    if (!f || datosDe.has(f)) return f;
    const suelto = objeto.tipo === ""; // Un elemento de una lista: cuenta con ella.
    apuntar(f, { objeto, p, cambiada: suelto ? null : () => p.nombre in objeto.props, acceso: {
      leer: () => objeto.props[p.nombre] ?? objeto.base?.[p.nombre] ?? p.defecto,
      poner(valor) {
        for (const o of objeto === varios?.[0] ? varios : [objeto]) {
          if (p.texto === "TileSet" && valor.ruta) ponerCasillas(o, valor.ruta);
          else o.props[p.nombre] = structuredClone(valor);
          ordenar(o);
        }
        doc.cambio();
      },
    } });
    return f;
  }

  lista.addEventListener("click", (e) => {
    const nombre = e.target.closest(".etiqueta.tocable");
    const datos = datosDe.get(nombre?.parentElement);
    if (!datos) return;
    document.activeElement?.blur(); // Guarda lo que se estaba escribiendo.
    abrirPropiedad(archivos, doc.ruta, datos.objeto, datos.p, datos.acceso);
  });

  /** Acceso a una propiedad normal: si queda igual que por defecto, no se guarda. */
  const accesoNormal = (objeto, p) => {
    const defecto = objeto.base?.[p.nombre] ?? p.defecto ?? delTema(objeto, p) ?? heredado(objeto, p.nombre);
    return {
      leer: () => objeto.props[p.nombre] ?? defecto,
      poner(texto) {
        if (!p.siempre && sonIguales(p.tipo, texto, defecto)) delete objeto.props[p.nombre];
        else objeto.props[p.nombre] = texto;
      },
      quitar: () => { delete objeto.props[p.nombre]; },
      cambiada: () => p.nombre in objeto.props,
    };
  };

  /** Una imagen, un sonido o unas casillas del proyecto. */
  function filaArchivo(objeto, p, objetos = [objeto]) {
    const propia = objetos.some((o) => o.props[p.nombre]?.ruta);
    const rutas = new Set(objetos.map((o) => o.props[p.nombre]?.ruta ?? o.base?.[p.nombre]?.ruta));
    const [ruta] = rutas;
    const quitar = botonIcono(objeto.base?.[p.nombre] ? "ReloadSmall" : "Remove", `Quitar ${p.etiqueta}`, () => {
      for (const o of objetos) delete o.props[p.nombre];
      doc.cambio();
    }, "restaurar");
    quitar.hidden = !propia;
    const nombre = elemento("span", { className: "etiqueta", textContent: p.etiqueta });
    if (p.nota) nombre.append(elemento("small", { textContent: ` ${p.nota}` }));
    const f = elemento("div", { className: "propiedad ancha" }, nombre, quitar,
      elemento("button", {
        className: "archivo",
        onclick: () => elegirArchivo(p.texto.match(/^\w+/)[0], p.etiqueta, (elegida) => {
          for (const o of objetos) {
            if (p.texto === "TileSet") ponerCasillas(o, elegida);
            else o.props[p.nombre] = { tipo: tipoDe(elegida), ruta: elegida };
            ordenar(o);
          }
          doc.cambio();
        }),
      }, ...(rutas.size > 1 ? ["Varios: tocar para poner el mismo"] : ruta ? [muestra(archivos, ruta), elemento("span", { textContent: ruta })] : ["Vacío: tocar para elegir"])));
    f.dataset.busqueda = `${p.nombre} ${p.etiqueta}`.toLowerCase();
    return f;
  }

  // ---------- Estilos y fuentes ----------

  /** Un solo valor para los cuatro lados o las cuatro esquinas. Si no son iguales, el campo sale vacío. */
  function accesoATodas(objeto, p) {
    const accesos = p.todas.map((nombre) => accesoNormal(objeto, { ...p, nombre }));
    return {
      leer: () => { const valores = accesos.map((a) => a.leer()); return valores.every((v) => sonIguales(p.tipo, v, valores[0])) ? valores[0] : ""; },
      poner: (texto) => { for (const a of accesos) a.poner(texto); },
      quitar: () => { for (const a of accesos) a.quitar(); },
      cambiada: () => accesos.some((a) => a.cambiada()),
    };
  }

  /** Lo que vale para un nodo por los temas que le llegan. */
  const delTema = (objeto, p) => (p.nombre.startsWith("theme_override_") ? valorDelTema(archivos, doc.raiz, objeto, p.nombre) : undefined);

  /** El tema de un nodo: al tocarlo se rellena y, si no tiene, se elige. */
  function filaDeTema(objeto, p) {
    const actual = objeto.props[p.nombre];
    const valor = actual ?? objeto.base?.[p.nombre];
    const quitar = botonIcono(objeto.base?.[p.nombre] ? "ReloadSmall" : "Remove", `Quitar ${p.etiqueta}`, () => { delete objeto.props[p.nombre]; doc.cambio(); }, "restaurar");
    quitar.hidden = !actual;
    const f = elemento("div", { className: "propiedad ancha" }, elemento("span", { className: "etiqueta", textContent: p.etiqueta }), quitar);
    f.dataset.busqueda = `${p.nombre} ${p.etiqueta}`.toLowerCase();
    if (valor?.props) f.append(elemento("small", { textContent: "Está dentro de la escena: se conserva, pero no se edita aquí" }));
    else {
      const temas = guiones.temas();
      if (valor?.ruta in archivos) f.append(botonIcono("Edit", `Editar ${valor.ruta}`, () => temas.ver(valor.ruta, () => doc.refrescar()), "restaurar"));
      f.append(elemento("button", { className: "archivo", onclick: () => temas.elegir(p.etiqueta, (nuevo) => {
        objeto.props[p.nombre] = nuevo;
        ordenar(objeto);
        doc.cambio();
      }) }, ...(valor ? [icono("Theme"), elemento("span", { textContent: valor.ruta })] : ["Vacío: tocar para elegir"])));
    }
    return f;
  }

  /** Un estilo, una fuente o unos ajustes de texto: se elige lo que es y se rellena ahí mismo. */
  function filaDeAspecto(objeto, p) {
    const actual = objeto.props[p.nombre];
    const original = objeto.base?.[p.nombre];
    const quitar = botonIcono(original ? "ReloadSmall" : "Remove", `Quitar ${p.etiqueta}`, () => {
      delete objeto.props[p.nombre];
      doc.cambio();
    }, "restaurar");
    quitar.hidden = !actual;
    const f = elemento("div", { className: "propiedad ancha" }, elemento("span", { className: "etiqueta", textContent: p.etiqueta }), quitar);
    f.dataset.busqueda = `${p.nombre} ${p.etiqueta}`.toLowerCase();
    if (actual?.props) {
      const caja = crearCaja(objeto, p, actual, icono(actual.tipo), actual.tipo);
      if (actual.tipo === "StyleBoxFlat") {
        const pequeno = elemento("i", { className: "estilo" });
        const refrescar = () => Object.assign(pequeno.style, estilos.enCss(actual));
        refrescar();
        filas.push(refrescar);
        caja.firstChild.append(pequeno);
      }
      ponerFilas(caja, estilos.seccionDe(actual.tipo), (q) => crearPropiedad(actual, q));
      f.append(caja);
      return f;
    }
    const valor = actual ?? original;
    f.append(elemento("button", { className: "archivo", onclick: () => elegirAspecto(objeto, p) },
      ...(valor ? [icono(valor.tipo), elemento("span", { textContent: valor.ruta ?? "El de la escena original" })]
        : delTema(objeto, p) ? [icono("Theme"), elemento("span", { textContent: "El del tema" })] : ["Vacío: tocar para elegir"])));
    return f;
  }

  function elegirAspecto(objeto, p) {
    const actual = objeto.props[p.nombre];
    const poner = (valor) => {
      objeto.props[p.nombre] = valor;
      ordenar(objeto);
      doc.cambio();
    };
    const deArchivo = (ruta) => poner({ tipo: tipoDe(ruta), ruta });
    const opciones = [];
    if (estilos.admiteArchivo(p.texto)) {
      opciones.push(...fuentesEn(archivos).map((ruta) => fila("FontFile", ruta, () => { cerrar(); deArchivo(ruta); })),
        fila("Add", "Añadir una fuente", () => { cerrar(); elegirArchivo("Font", p.etiqueta, deArchivo); }, "Un archivo .ttf, .otf o .woff2"));
    }
    if (p.nombre !== "base_font") { // Una fuente con cambios, hecha sobre otra igual, solo complicaría.
      opciones.push(...estilos.creables(p.texto).map(([tipo, para]) => fila(tipo, tipo, () => {
        cerrar();
        poner({ tipo, props: tipo === "FontVariation" && actual ? { base_font: actual } : {} });
      }, para)));
    }
    opciones.push(...estilos.otrosDe(objeto, p).map(([nombre, recurso]) =>
      fila("Duplicate", `Igual que ${etiquetar(nombre.replace(/^.*\//, ""))}`, () => { cerrar(); poner(structuredClone(recurso)); }, "Una copia, para cambiar solo algo")));
    const cerrar = abrirHoja(p.etiqueta, [elemento("div", { className: "lista" }, ...opciones)]);
  }

  /** Recurso dentro del nodo, como la forma de una colisión. */
  function filaRecurso(objeto, p) {
    if (p.texto === "Theme") return filaDeTema(objeto, p);
    if (estilos.esDeAspecto(p.texto)) return filaDeAspecto(objeto, p);
    if (/^(Texture2D|AudioStream|TileSet)\b/.test(p.texto) && !(objeto.props[p.nombre] ?? objeto.base?.[p.nombre])?.props) return filaArchivo(objeto, p);
    if (esDibujo(p.texto)) return filaDibujo(objeto, p);
    const actual = objeto.props[p.nombre];
    const creables = recursosPara(p.texto);
    const f = elemento("div", { className: "propiedad ancha" }, elemento("span", { className: "etiqueta", textContent: p.etiqueta }));
    f.dataset.busqueda = `${p.nombre} ${p.etiqueta}`.toLowerCase();
    if (typeof actual === "object" && actual.tipo === "ShaderMaterial") tiposDeShader.set(actual, objeto.tipo === "ShaderMaterial" ? tiposDeShader.get(objeto) : tipoPara(objeto, p.nombre));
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
      const de = dentroDe.get(objeto) ?? { nodo: objeto, camino: "" };
      dentroDe.set(actual, { ...de, camino: `${de.camino}${p.nombre}:` });
      for (const seccion of seccionesDelRecurso(actual)) ponerFilas(dentro, seccion, (q) => crearPropiedad(actual, q));
      f.append(quitar, dentro);
    } else if (typeof objeto.base?.[p.nombre] === "object") {
      f.append(elemento("small", { textContent: objeto.dentro ? `Viene de ${objeto.dentro}` : `Se cambia en ${objeto.instancia}` }));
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
              objeto.props[p.nombre] = particulas.crearRecurso(tipo, objeto);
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

  const tiposDeShader = new WeakMap(); // Material → de qué tipo tiene que ser su shader.

  /** En un material con shader, sus uniform van detrás del propio shader. */
  function seccionesDelRecurso(recurso) {
    const secciones = seccionesDe(recurso.tipo);
    if (recurso.tipo !== "ShaderMaterial") return secciones;
    return [secciones[0], { titulo: recurso.props.shader?.ruta ?? "", props: uniformesDelMaterial(archivos, recurso) }, ...secciones.slice(1)];
  }

  function filaDeMaterial(material, p) {
    const tipo = tiposDeShader.get(material);
    if (p.nombre === "shader") return filaDeShader(doc, archivos, material, tipo, guiones.abrirArchivo);
    if (/^(render_priority|next_pass)$/.test(p.nombre) && tipo !== "spatial") return null; // Solo existen en 3D.
    if (p.tipo === T.OBJECT) return filaRecurso(material, p);
    const acceso = accesoNormal(material, p);
    if (!p.nombre.startsWith("shader_parameter/")) return crearFila(material, p, acceso);
    return crearFila(material, p, { ...acceso, leer: () => (vale(p, material.props[p.nombre]) ? material.props[p.nombre] : p.defecto) });
  }

  /** Una curva o un degradado: su dibujo, que al tocarlo se edita. */
  function filaDibujo(objeto, p) {
    const actual = objeto.props[p.nombre];
    const rango = rangoDe(objeto.tipo, p.nombre);
    const f = elemento("div", { className: "propiedad ancha" }, elemento("span", { className: "etiqueta", textContent: p.etiqueta }));
    f.dataset.busqueda = `${p.nombre} ${p.etiqueta}`.toLowerCase();
    const cambio = () => doc.cambio();
    const crear = (tipo) => {
      objeto.props[p.nombre] = crearDibujo(tipo, rango);
      ordenar(objeto);
      doc.cambio();
      editar(objeto.props[p.nombre], p.etiqueta, rango, cambio);
    };
    if (typeof actual === "object") {
      f.append(botonIcono("Remove", `Quitar ${p.etiqueta}`, () => {
        delete objeto.props[p.nombre];
        doc.cambio();
      }, "restaurar"), elemento("div", { className: "dibujos" }, ...botonesDe(actual, p.etiqueta, rango, cambio)));
    } else if (typeof objeto.base?.[p.nombre] === "object") {
      f.append(elemento("small", { textContent: `Se cambia en ${objeto.instancia}` }));
    } else {
      const tipos = p.texto.split(",");
      f.append(elemento("button", { textContent: "Vacío: tocar para crear", onclick: () => {
        if (tipos.length === 1) return crear(tipos[0]);
        const cerrar = abrirHoja(p.etiqueta, [elemento("div", { className: "lista" }, ...tipos.map((tipo) =>
          fila(tipo, tipo, () => { cerrar(); crear(tipo); }, tipo === "CurveXYZTexture" ? "Una curva para cada eje" : "Una sola curva")))]);
      } }));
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

  /** El hueso que sigue un BoneAttachment3D: se elige entre los de su esqueleto, si es el de un modelo. */
  function filaDeHueso(nodo, p) {
    const externo = nodo.props.use_external_skeleton === "true" && leerValor(T.NODE_PATH, nodo.props.external_skeleton);
    const huesos = (externo ? buscarDesde(doc.raiz, nodo, externo)?.nodo : padreDe(doc.raiz, nodo))?.huesos;
    const acceso = accesoNormal(nodo, p);
    if (!huesos) return crearFila(nodo, p, acceso);
    if (p.nombre === "bone_idx") return null; // Lo sabe Godot por el nombre.
    const nombres = new Set(["", ...huesos.map(([nombre]) => nombre), leerValor(p.tipo, acceso.leer()) ?? ""]);
    const cambiar = (hacer) => (texto) => { hacer(texto); delete nodo.props.bone_idx; }; // El del PC mandaría sobre el nombre.
    return crearFila(nodo, { ...p, pista: PISTA.OPCIONES, texto: [...nombres].join(",") }, { ...acceso, poner: cambiar(acceso.poner), quitar: cambiar(acceso.quitar) });
  }

  /** En un Environment y en las partículas solo se ve lo que sirve de algo con lo que hay elegido, como en Godot. */
  function filaSiSirve(objeto, p, reglas) {
    if (!reglas.sirve(objeto, p.nombre)) return null;
    if (p.tipo === T.OBJECT) return filaRecurso(objeto, p);
    const acceso = accesoNormal(objeto, p);
    if (!reglas.MANDAN.test(p.nombre)) return crearFila(objeto, p, acceso);
    return crearFila(objeto, { ...p, texto: p.texto.replace(",Camera Feed", "") }, { ...acceso,
      poner: (texto) => { acceso.poner(texto); setTimeout(pintar); },
      quitar: () => { acceso.quitar(); setTimeout(pintar); } });
  }

  const vistos = new WeakSet(); // Los recursos plegables ya dibujados: uno recién creado sale abierto.

  /** Un recurso que está dentro de un nodo o de otro recurso, y se pliega. Las filas se añaden después. */
  function crearCaja(objeto, p, recurso, ...titulo) {
    const { sinClave, nodo, camino } = dentroDe.get(objeto) ?? { nodo: objeto, camino: "" };
    dentroDe.set(recurso, { sinClave, nodo, camino: `${camino}${p.nombre}:` });
    const clave = `dentro/${nodo.nombre}/${camino}${p.nombre}`;
    const caja = elemento("details", { className: "recurso" }, elemento("summary", {}, ...titulo));
    recordar(caja, clave);
    if (!vistos.has(recurso) && !Object.keys(recurso.props).some((n) => !/^(script|base_font)$/.test(n))) abiertos.add(clave);
    vistos.add(recurso);
    caja.open = abiertos.has(clave);
    return caja;
  }

  /** Un recurso propio sin archivo. Se pliega, porque una lista puede tener muchos. */
  function crearRecurso(objeto, p, recurso) {
    const guion = recurso.props.script.ruta;
    const caja = crearCaja(objeto, p, recurso, icono("ResourcePreloader"), guiones.propios().nombreDelTipo(guion));
    const { clave } = caja.dataset;
    const secciones = seccionesDeGuion(archivos, guion);
    for (const seccion of secciones) ponerFilas(caja, { ...seccion, titulo: `${clave}/${seccion.titulo}` }, (q) => crearPropiedad(recurso, q));
    if (!secciones.length) caja.append(elemento("p", { textContent: guion in archivos ? "Su script no tiene ninguna variable con @export." : `Falta ${guion}, el script que dice qué datos tiene.` }));
    return caja;
  }

  const deGuion = crearFilasDeGuion(doc, archivos, { crearPropiedad: (objeto, p) => crearPropiedad(objeto, p), elegirArchivo,
    alCrearLista(lista, objeto, p) {
      const { nodo, camino } = dentroDe.get(objeto) ?? { nodo: objeto, camino: "" };
      dentroDe.set(lista, { sinClave: true, nodo, camino: `${camino}${p.nombre}/` });
    },
    crearRecurso, propios: guiones.propios });

  const crearPropiedad = (objeto, p) => apuntarOtra(filaDe(objeto, p), objeto, p);
  const filaDe = (objeto, p) => deGuion(objeto, p) ?? (solo === "shader" && objeto.tipo !== "ShaderMaterial" && !llevaShader(objeto.props[p.nombre]) ? null
    : objeto.tipo === "ShaderMaterial" ? filaDeMaterial(objeto, p)
    : objeto.tipo === "Environment" ? filaSiSirve(objeto, p, ambiente)
    : navegacion.esDeNavegacion(objeto.tipo) ? filaSiSirve(objeto, p, navegacion)
    : particulas.esDeParticulas(objeto.tipo) ? filaSiSirve(objeto, p, particulas)
    : p.tipo === T.OBJECT ? filaRecurso(objeto, p)
    : p.todas ? crearFila(objeto, p, accesoATodas(objeto, p))
    : objeto.tipo === "BoneAttachment3D" && /^bone_/.test(p.nombre) ? filaDeHueso(objeto, p)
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

  // ---------- Varios nodos a la vez ----------

  const deQue = (nodo) => (hereda(nodo.tipo, "Control") ? filaDeControl : hereda(nodo.tipo, "Node3D") ? filaDe3D : crearPropiedad);

  let alApuntar = null; // Mientras tiene algo, crearFila no dibuja: solo dice qué fila haría.
  function queFila(nodo, p) {
    let hecha = null;
    alApuntar = (fila) => { hecha = fila; return null; };
    try { deQue(nodo)(nodo, p); } finally { alApuntar = null; }
    return hecha;
  }

  const esArchivo = (p) => p.tipo === T.OBJECT && /^(Texture2D|AudioStream)\b/.test(p.texto);
  /** Los recursos, las listas y los nodos se cambian de uno en uno. */
  const valeParaVarios = (p) => !p.lista && !p.diccionario && !p.nodo && !p.datos && !p.escena && !p.archivos && !p.aviso && (p.tipo !== T.OBJECT || esArchivo(p));
  const mismo = (a, b) => a && b && a.tipo === b.tipo && a.pista === b.pista && a.texto === b.texto;

  /** Una sola fila para la misma propiedad de todos. Si no coinciden, el campo sale vacío. */
  function filaDeVarios(p) {
    if (esArchivo(p)) return varios.some((n) => (n.props[p.nombre] ?? n.base?.[p.nombre])?.props) ? null : apuntarOtra(filaArchivo(varios[0], p, varios), varios[0], p);
    const suyas = varios.map((n) => queFila(n, p));
    if (!suyas.every((s) => mismo(s?.p, suyas[0]?.p))) return null; // En alguno no se puede cambiar.
    const accesos = suyas.map((s) => s.acceso);
    const todos = () => accesos.map((a) => a.leer());
    return crearFila(varios[0], suyas[0].p, {
      todos,
      leer() { const [uno, ...mas] = todos(); return mas.every((v) => sonIguales(p.tipo, v, uno)) ? uno : ""; },
      poner(texto, suyo) {
        accesos.forEach((a, i) => { a.poner(suyo ? suyo(a.leer()) : texto); ordenar(varios[i]); });
      },
      quitar() { for (const a of accesos) a.quitar(); },
      cambiada: () => accesos.some((a) => a.cambiada()),
    });
  }

  /** Las propiedades que tienen todos los marcados. */
  function pintarVarios() {
    const [suyas, ...otras] = varios.map((n) => [...deSuGuion(n), ...conLoSuyo(n, seccionesDe(n.tipo))]);
    const porNombre = otras.map((secciones) => new Map(secciones.flatMap((s) => s.props).map((p) => [p.nombre, p])));
    return [elemento("p", { className: "explicacion", textContent: "Lo que cambies aquí cambia en todos. Los recursos, las listas y los nodos, de uno en uno." }),
      ...suyas.map((s) => ({ ...s, props: s.props.filter((p) => valeParaVarios(p) && porNombre.every((m) => mismo(m.get(p.nombre), p))) }))
        .filter((s) => s.props.length).map((s) => pintarSeccion(s, filaDeVarios)).filter((s) => s.children.length > 1)];
  }

  // ---------- Dibujo ----------

  const pintarSeccion = (seccion, crear) =>
    ponerFilas(elemento("section", {}, elemento("h3", {}, icono(seccion.icono), seccion.titulo)), seccion, crear);

  /** Que siga abierto, o cerrado, al volver a dibujar. */
  function recordar(detalles, clave) {
    detalles.ontoggle = () => {
      if (filtro.value || solo === "shader" || soloCambiado) return; // Al filtrar se abren solos.
      if (detalles.open) abiertos.add(clave);
      else abiertos.delete(clave);
    };
    detalles.dataset.clave = clave;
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
        const detalles = elemento("details", { open: solo === "shader" || abiertos.has(clave) }, elemento("summary", { textContent: p.grupo }));
        recordar(detalles, clave);
        grupos.set(p.grupo, detalles);
        seccion.append(detalles);
      }
      grupos.get(p.grupo).append(f);
    }
    return seccion;
  }

  /** Lo de dentro de una lista cuenta con ella. */
  function cambiada(f) {
    const datos = datosDe.get(f);
    if (datos?.cambiada) return datos.cambiada();
    const fuera = f.parentElement.closest(".propiedad");
    return fuera ? cambiada(fuera) : true;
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
    const filtrado = soloCambiado && !solo && lista.dataset.modo === "Propiedades";
    bCambiado.setAttribute("aria-pressed", soloCambiado);
    if (filtrado) {
      const quedan = new Set();
      for (const f of todas) if (cambiada(f)) for (let m = f; m; m = m.parentElement.closest(".propiedad")) quedan.add(m);
      for (const f of visibles) if (!quedan.has(f)) visibles.delete(f);
    }
    nada.hidden = !filtrado || visibles.size > 0;
    nada.textContent = busqueda ? "Nada de lo cambiado coincide." : "Aquí no has cambiado nada todavía.";
    for (const f of todas) f.hidden = !visibles.has(f);
    for (const d of lista.querySelectorAll("details")) {
      d.hidden = !d.matches(".recurso") && !d.querySelector(".propiedad:not([hidden])");
      d.open = filtrado ? !d.hidden : busqueda ? [...d.querySelectorAll(".propiedad")].some((f) => halladas.has(f)) : solo === "shader" || abiertos.has(d.dataset.clave);
    }
    for (const s of lista.querySelectorAll("section")) {
      s.hidden = !s.querySelector(":scope > .propiedad:not([hidden]), :scope > details:not([hidden])");
    }
  }
  filtro.oninput = filtrar;

  let pintado = null;
  const tiposVistos = new Set(); // En un tema, lo más usado de cada tipo sale abierto la primera vez.

  function pintar() {
    if (contenedor.hidden) return;
    const nodo = doc.elegido;
    varios = !soloPropiedades && doc.marcados.length > 1 ? doc.marcados : null;
    if (varios) modo = "Propiedades";
    modos.hidden = Boolean(varios);
    bCambiado.hidden = modo !== "Propiedades";
    lista.dataset.modo = modo;
    const ahora = modo + doc.ruta + nodo.nombre + nodo.tipo + varios?.length;
    const altura = pintado === ahora ? lista.scrollTop : 0;
    pintado = ahora;
    filas = [];
    nombreNodo.replaceChildren(icono(nodo.tipo), varios
      ? elemento("span", {}, `${varios.length} nodos`, elemento("small", { textContent: varios.map((n) => n.nombre).join(", ") }))
      : elemento("span", {}, nodo.nombre, elemento("small", { textContent: nodo.instancia ?? nodo.tipo })));
    for (const b of modos.children) b.setAttribute("aria-pressed", b.textContent === modo);
    filtro.placeholder = `Filtrar ${modo.toLowerCase()}`;
    filtro.setAttribute("aria-label", filtro.placeholder);
    lista.replaceChildren(...(varios ? pintarVarios() : apartados[modo](nodo)), nada);
    filtrar();
    lista.scrollTop = altura;
    pintarHistorial();
  }

  function deSuGuion(nodo) {
    const guion = nodo.script ?? nodo.guion;
    return guion ? seccionesDeGuion(archivos, guion) : [];
  }

  function pintarPropiedades(nodo) {
    let secciones = nodo.tipo === "Theme" ? seccionesDeTema(nodo) : conLoSuyo(nodo, seccionesDe(nodo.tipo));
    if (nodo.tipo === "Theme") {
      for (const { titulo } of secciones.filter((s) => !tiposVistos.has(s.titulo))) {
        tiposVistos.add(titulo);
        abiertos.add(`${titulo}/Styles`);
      }
    }
    if (solo === "aspecto") secciones = secciones.map((s) => ({ ...s, props: s.props.filter(estilos.esAspectoDe) })).filter((s) => s.props.length);
    if (!solo) secciones.unshift(...deSuGuion(nodo));
    const dibujadas = secciones.map((s) => pintarSeccion(s, (p) => deQue(nodo)(nodo, p)));
    if (nodo.tipo === "AnimationPlayer" && !nodo.instancia && !nodo.dentro) {
      const boton = elemento("button", { className: "archivo", onclick: () => verAnimaciones(nodo) }, icono("Animation"),
        elemento("span", { textContent: animacionesDe(nodo).map((a) => a.nombre).join(", ") || "Vacío: tocar para crear" }));
      const f = elemento("div", { className: "propiedad ancha" }, elemento("span", { className: "etiqueta", textContent: "Animaciones" }), boton);
      f.dataset.busqueda = "animaciones animations";
      dibujadas.unshift(elemento("section", {}, f));
    }
    if (animador.jugador) {
      dibujadas.unshift(elemento("p", { className: "animando" }, icono("Key"),
        `Toca la llave de una propiedad para poner una clave en «${animador.nombre}», ${enSegundos(animador.tiempo)}.`));
    }
    return dibujadas;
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

  animador.alCambiar(pintar);

  return {
    pintar,
    /** Enseña solo el aspecto del nodo ("aspecto"), sus materiales con shader ("shader") o todo (""). */
    ver(que) {
      solo = que;
      barra.hidden = Boolean(que);
      if (que) filtro.value = "";
      pintar();
    },
  };
}
