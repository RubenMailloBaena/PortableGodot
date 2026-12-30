// Funciones y sonidos en la línea de tiempo: elegirlos, sus hojas y lo que tienen mal. La línea está en js/vista_animacion.js.
import { destinoDe, escribirClip, escribirLlamada, leerClip, leerLlamada } from "./animaciones.js";
import { crearCampo } from "./campos.js";
import { cargarDatos, funcionesDeGodot } from "./completar.js";
import { anadir, crearNodo, recorrer } from "./escena.js";
import { abrirHoja, conEtiqueta, elemento, fila } from "./hojas.js";
import { ajustados, conDato, funcionDe, leerEscrito, problemaDeLlamada, SIN_CAMPO, vale } from "./llamadas.js";
import { PISTA } from "./propiedades.js";
import { tipoDe } from "./recursos.js";
import { anadirFuncion, esNombre, funcionesDe, guionDe } from "./senales.js";
import { escribirValor, T } from "./valores.js";

const HABITUALES = "play stop pause restart start show hide queue_free".split(" "); // De Godot, antes de escribir nada.
const MAXIMO = 30;
const suena = (nodo) => nodo.tipo.startsWith("AudioStreamPlayer");

/**
 * @param {ReturnType<import("./documento.js").crearDocumento>} doc
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {ReturnType<import("./animador.js").crearAnimador>} animador
 * @param {ReturnType<import("./vista_archivos.js").crearVistaArchivos>} recursos
 * @param {{ abrir(ruta: string, funcion: string): void, escribir(ruta: string, texto: string): void }} guiones
 */
export function crearSucesos(doc, archivos, animador, recursos, guiones) {
  /** El nodo de una pista, o null si no se encuentra o está dentro de una copia. */
  const nodoDe = (pista) => {
    const destino = destinoDe(doc.raiz, animador.jugador, pista.ruta);
    return destino && !destino.resto ? destino.nodo : null;
  };

  function elegirNodo(titulo, frase, nodos, alElegir) {
    const cerrar = abrirHoja(titulo, [elemento("p", { textContent: frase }),
      elemento("div", { className: "lista" }, ...nodos.map(({ nodo, nivel }) => {
        const f = fila(nodo.tipo, nodo.nombre, () => { cerrar(); alElegir(nodo); }, guionDe(nodo));
        f.style.paddingLeft = `${12 + nivel * 20}px`;
        return f;
      }))]);
  }

  // ---------- Funciones ----------

  /** Elige una función de un nodo; si no existe, la crea en su script. alElegir(función, ¿es nueva?) */
  function elegirFuncion(nodo, boton, alElegir) {
    const guion = guionDe(nodo);
    const ruta = archivos[guion] === undefined ? null : guion;
    const usar = (nombre) => {
      if (!esNombre(nombre)) return fallo("Usa solo letras, números y _, sin empezar por un número.");
      const existe = funcionDe(archivos, nodo, nombre);
      if (!existe && !ruta) return fallo(`${nodo.nombre} no tiene script, y ${nombre} no es de Godot. Para darle uno, elígelo en Escena y pulsa Script.`);
      cerrar();
      if (!existe) guiones.escribir(ruta, anadirFuncion(archivos[ruta], nombre, []));
      alElegir(existe ?? funcionDe(archivos, nodo, nombre), !existe);
    };

    const campo = elemento("input", { placeholder: "Nombre", autocomplete: "off", spellcheck: false, enterKeyHint: "done", oninput: () => pintar() });
    campo.setAttribute("autocapitalize", "off");
    campo.setAttribute("autocorrect", "off");
    campo.setAttribute("aria-label", "Nombre de la función");
    const error = elemento("p", { className: "error", hidden: true });
    const fallo = (texto) => { error.textContent = texto; error.hidden = false; };
    const formulario = elemento("form", { onsubmit: (e) => { e.preventDefault(); usar(campo.value.trim()); } },
      campo, elemento("button", { textContent: boton, className: "principal" }));

    const propias = ruta ? funcionesDe(archivos, ruta).filter((f) => !f.nombre.startsWith("_") || f.nombre.startsWith("_on_")) : [];
    // Las que solo dan un valor no hacen nada aquí.
    const deGodot = funcionesDeGodot(nodo.tipo).filter((f) => !/^(get|is|has|can)_/.test(f.nombre));
    const lista = elemento("div", { className: "lista" });
    function pintar() {
      error.hidden = true;
      const busca = campo.value.trim().toLowerCase();
      const apartado = (titulo, funciones) => (funciones.length ? [elemento("h3", { textContent: titulo }),
        ...funciones.slice(0, MAXIMO).map((f) => fila("MemberMethod", f.nombre, () => usar(f.nombre), f.datos))] : []);
      const conNombre = (f) => f.nombre.toLowerCase().includes(busca);
      lista.replaceChildren(...apartado(ruta ? `De ${ruta}` : "", propias.filter(conNombre)),
        ...apartado("De Godot", busca ? deGodot.filter(conNombre).sort((a, b) => b.nombre.startsWith(busca) - a.nombre.startsWith(busca) || a.nombre.length - b.nombre.length)
          : HABITUALES.flatMap((n) => deGodot.filter((f) => f.nombre === n))));
      lista.hidden = !lista.children.length;
    }
    pintar();
    const cerrar = abrirHoja(`Función de ${nodo.nombre}`, [elemento("p", { textContent: ruta
      ? `Escribe su nombre o elige una. Si no existe, se crea en ${ruta}.` : "No tiene script: solo puedes usar las de Godot. Escribe para buscar más." }),
    formulario, error, lista]);
  }

  /** Pone una función en el momento actual. alPoner(pista, ¿hay que enseñar su hoja?) */
  async function nuevaFuncion(alPoner) {
    await cargarDatos();
    elegirNodo("Llamar a una función", "¿De qué nodo?", [...recorrer(doc.raiz)].filter(({ nodo }) => !nodo.falta), (nodo) =>
      elegirFuncion(nodo, "Añadir", (funcion, esNueva) => {
        const pista = animador.ponerSuceso("method", nodo, escribirLlamada({ metodo: funcion.nombre, datos: ajustados(funcion) }));
        if (pista !== undefined) alPoner(pista, esNueva || funcion.datos.length > 0);
      }));
  }

  const parrafo = (textContent, className = "") => elemento("p", { textContent, className });

  /** Campo para lo que no tiene tipo: se escribe el valor. */
  function campoEscrito(p, ruta, alCambiar) {
    const error = elemento("small", { className: "error", hidden: true, textContent: 'Escribe un número, true, "un texto" o algo como Vector2(1, 2).' });
    const campo = elemento("input", { autocomplete: "off", spellcheck: false, enterKeyHint: "done", onchange: () => {
      const valor = leerEscrito(archivos, ruta, campo.value);
      error.hidden = valor !== undefined;
      if (valor === undefined) return;
      campo.value = valor;
      alCambiar(valor);
    } });
    campo.onkeydown = (e) => { if (e.key === "Enter") campo.blur(); };
    campo.setAttribute("autocapitalize", "off");
    campo.setAttribute("autocorrect", "off");
    campo.setAttribute("aria-label", p.nombre);
    return { elemento: elemento("div", { className: "escrito" }, campo, error), ancho: true, mostrar(valor) { campo.value = valor; } };
  }

  /** Un campo por cada dato que pide la función. */
  function filasDeDatos(funcion, llamada, poner) {
    const filas = [];
    for (const [i, p] of funcion.datos.entries()) {
      if (!p) continue;
      const dado = llamada.datos[i];
      if (SIN_CAMPO.includes(p.tipo)) {
        filas.push(parrafo(`${p.nombre}: ${dado === undefined || dado === "null" ? "aquí no se puede rellenar, y llega vacío" : "se conserva, pero no se edita aquí"}.`));
        continue;
      }
      const cambiar = (valor) => poner(conDato(funcion, llamada.datos, i, valor));
      const campo = (p.tipo && crearCampo({ ...p, etiqueta: p.nombre }, cambiar)) || campoEscrito(p, funcion.ruta, cambiar);
      const valor = dado !== undefined && vale(p, dado) ? dado : p.defecto;
      filas.push(conEtiqueta(campo, p.nombre, typeof valor === "string" ? valor : p.tipo ? undefined : "null"));
      if (dado === undefined && p.nota) {
        // No se sabe cuánto vale (= Color.RED): si se diera uno de los siguientes, este cambiaría.
        filas.push(parrafo(`${p.nota}. Para dar los siguientes, pon antes este.`));
        break;
      }
    }
    return filas;
  }

  function filasDeLlamada(pista, valor, { cambiar, cerrar, rehacer }) {
    const llamada = leerLlamada(valor);
    const nodo = nodoDe(pista);
    if (!nodo) return [parrafo(`Llama a ${llamada.metodo}. Desde esta escena no se ve su nodo, y por eso no se puede cambiar.`)];
    const funcion = funcionDe(archivos, nodo, llamada.metodo);
    const problema = problemaDeLlamada(archivos, nodo, llamada);
    const guardar = (nueva) => {
      Object.assign(llamada, nueva);
      cambiar(escribirLlamada(llamada));
    };
    const filas = problema ? [parrafo(`${problema}.`, "error")] : [];
    const botones = [fila("MemberMethod", llamada.metodo, () => elegirFuncion(nodo, "Usar", (otra) => {
      guardar({ metodo: otra.nombre, datos: ajustados(otra, otra.nombre === llamada.metodo ? llamada.datos : []) });
      rehacer();
    }), "Cambiar la función")];
    if (funcion?.ruta) botones.push(fila("Script", "Ver en el script", () => { cerrar(); guiones.abrir(funcion.ruta, funcion.nombre); }, funcion.ruta));
    if (!funcion && archivos[guionDe(nodo)] !== undefined) {
      botones.push(fila("Add", `Crear ${llamada.metodo}`, () => {
        guiones.escribir(guionDe(nodo), anadirFuncion(archivos[guionDe(nodo)], llamada.metodo, llamada.datos.map((_, i) => `dato${i + 1}`)));
        rehacer();
      }, `En ${guionDe(nodo)}`));
    }
    if (funcion && problema) {
      botones.push(fila("Edit", "Ajustar a lo que pide ahora", () => { guardar({ datos: ajustados(funcion, llamada.datos) }); rehacer(); }));
    }
    filas.push(elemento("div", { className: "lista" }, ...botones));
    if (funcion && !problema) filas.push(...filasDeDatos(funcion, llamada, (datos) => guardar({ datos })));
    return filas;
  }

  // ---------- Sonidos ----------

  /** Pone un sonido en el momento actual. */
  function nuevoSonido(alPoner) {
    const poner = (nodo) => recursos.elegir("AudioStream", "¿Qué sonido?", (ruta) => {
      if (!nodo) {
        nodo = crearNodo("AudioStreamPlayer");
        anadir(doc.raiz, nodo); // Se guarda con la clave: un solo paso al deshacer.
      }
      const pista = animador.ponerSuceso("audio", nodo, escribirClip({ sonido: { tipo: tipoDe(ruta), ruta }, inicio: 0, fin: 0 }));
      if (pista !== undefined) alPoner(pista, false);
    });
    const nodos = [...recorrer(doc.raiz)].filter(({ nodo }) => suena(nodo) && !nodo.falta);
    if (nodos.length > 1) elegirNodo("Hacer sonar", "¿En qué nodo suena?", nodos.map(({ nodo }) => ({ nodo, nivel: 0 })), poner);
    else if (nodos.length) poner(nodos[0].nodo);
    else {
      const cerrar = abrirHoja("Hacer sonar", [parrafo("Hace falta un nodo por el que suene, y en esta escena no hay ninguno."),
        elemento("div", { className: "lista" }, fila("AudioStreamPlayer", "Añadir un AudioStreamPlayer", () => { cerrar(); poner(null); }, "Suena igual en todas partes"))]);
    }
  }

  function filasDeClip(pista, valor, { cambiar, rehacer }) {
    const clip = leerClip(valor);
    const nodo = nodoDe(pista);
    const problema = problemaDe(pista, valor);
    const guardar = (nuevo) => {
      Object.assign(clip, nuevo);
      cambiar(escribirClip(clip));
    };
    const segundos = (etiqueta, clave) => conEtiqueta(crearCampo({ etiqueta, tipo: T.FLOAT, pista: PISTA.RANGO, texto: "0,3600,0.01" },
      (texto) => guardar({ [clave]: Number(texto) })), etiqueta, escribirValor(T.FLOAT, clip[clave]));
    const filas = problema ? [parrafo(`${problema}.`, "error")] : [];
    filas.push(elemento("div", { className: "lista" }, fila("AudioStreamPlayer", nombreDelSonido(clip), () =>
      recursos.elegir("AudioStream", "¿Qué sonido?", (ruta) => { guardar({ sonido: { tipo: tipoDe(ruta), ruta } }); rehacer(); }), "Cambiar el sonido")),
    segundos("Quitar del principio (s)", "inicio"), segundos("Quitar del final (s)", "fin"));
    if (nodo && nodo.props.playback_type !== "1") {
      filas.push(parrafo(`Para que los recortes y el volumen de ${nodo.nombre} se noten al jugar en la web, pon Stream en su Playback Type, en el Inspector. Si no, el sonido va entero, aunque pares la animación.`));
    }
    return filas;
  }

  const nombreDelSonido = ({ sonido }) => sonido?.ruta?.split("/").at(-1) ?? sonido?.tipo ?? "Sin sonido";

  // ---------- Para la línea de tiempo ----------

  /** Por qué no funcionará una clave, o null. */
  function problemaDe(pista, valor) {
    const nodo = nodoDe(pista);
    if (pista.tipo === "method") return nodo && problemaDeLlamada(archivos, nodo, leerLlamada(valor));
    return nodo && !suena(nodo) ? `${nodo.nombre} no es un nodo de sonido` : leerClip(valor).sonido ? null : "Falta el sonido";
  }

  return {
    nuevaFuncion, nuevoSonido, problemaDe, cargarDatos,
    listo: () => Boolean(funcionesDeGodot("Node")),
    nombreDe: (pista, valor) => (pista.tipo === "method" ? leerLlamada(valor).metodo : nombreDelSonido(leerClip(valor)).replace(/\.\w+$/, "")),
    /** Lo que se puede cambiar en la hoja de una clave. */
    filasDe: (pista, valor, ayudas) => (pista.tipo === "method" ? filasDeLlamada : filasDeClip)(pista, valor, ayudas),
  };
}
