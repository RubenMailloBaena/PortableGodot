// Apartado Señales del Inspector: las del nodo elegido, con quién están conectadas y cómo conectarlas.
import { icono } from "./clases.js";
import { contiene, recorrer } from "./escena.js";
import { abrirHoja, botonIcono, elemento, fila } from "./hojas.js";
import { anadirFuncion, esNombre, funcionesDe, guionDe, nombrePropuesto, senalesDe } from "./senales.js";

const cuantos = (n) => (n === 1 ? "1 dato" : `${n} datos`);

/**
 * @param {ReturnType<import("./documento.js").crearDocumento>} doc
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {{ abrir(ruta: string, funcion: string): void, escribir(ruta: string, texto: string): void }} guiones
 * @returns {(nodo: object) => HTMLElement[]} dibuja las secciones de un nodo
 */
export function crearSenales(doc, archivos, guiones) {
  // ---------- Conectar ----------

  function elegirReceptor(emisor, senal) {
    const titulo = `Conectar ${senal.nombre}`;
    const receptores = [...recorrer(doc.raiz)].filter(({ nodo }) => guionDe(nodo));
    if (!receptores.length) {
      abrirHoja(titulo, [elemento("p", {
        textContent: "Hace falta un nodo con script que la reciba. En Escena, elige uno y pulsa Script.",
      })]);
      return;
    }
    const cerrar = abrirHoja(titulo, [
      elemento("p", { textContent: "¿Qué nodo la recibe? Salen los que tienen script." }),
      elemento("div", { className: "lista" }, ...receptores.map(({ nodo, nivel }) => {
        const f = fila(nodo.tipo, nodo.nombre, () => { cerrar(); elegirFuncion(emisor, senal, nodo); });
        f.lastChild.append(elemento("small", { textContent: nodo === emisor ? `${guionDe(nodo)}, el mismo que la envía` : guionDe(nodo) }));
        f.style.paddingLeft = `${12 + nivel * 20}px`;
        return f;
      })),
    ]);
  }

  function elegirFuncion(emisor, senal, receptor) {
    const ruta = guionDe(receptor);
    const funciones = funcionesDe(archivos, ruta);
    const envia = senal.datos.length;
    const sirve = (f) => f.minimo <= envia && envia <= f.maximo;

    const conectar = (metodo) => {
      const existe = funciones.find((f) => f.nombre === metodo);
      if (!esNombre(metodo)) return fallo("Usa solo letras, números y _, sin empezar por un número.");
      if (existe && !sirve(existe)) {
        return fallo(`${metodo} ya existe y no encaja: la señal envía ${cuantos(envia)}. Pon otro nombre o cambia la función.`);
      }
      cerrar();
      if (!existe) guiones.escribir(ruta, anadirFuncion(archivos[ruta], metodo, senal.datos));
      emisor.conexiones ??= [];
      // Godot no admite dos iguales. Si ya estaba, es que le faltaba la función.
      if (!emisor.conexiones.some((c) => c.senal === senal.nombre && c.hacia === receptor && c.metodo === metodo)) {
        emisor.conexiones.push({ senal: senal.nombre, hacia: receptor, metodo, otros: {} });
      }
      doc.cambio();
      guiones.abrir(existe?.ruta ?? ruta, metodo);
    };

    const campo = elemento("input", {
      value: nombrePropuesto(emisor, receptor, senal.nombre), autocomplete: "off", spellcheck: false, enterKeyHint: "done",
    });
    campo.setAttribute("autocapitalize", "off");
    campo.setAttribute("autocorrect", "off");
    campo.setAttribute("aria-label", "Nombre de la función");
    const error = elemento("p", { className: "error", hidden: true });
    const fallo = (texto) => { error.textContent = texto; error.hidden = false; };
    const formulario = elemento("form", {
      onsubmit: (e) => { e.preventDefault(); conectar(campo.value.trim()); },
    }, campo, elemento("button", { textContent: "Conectar", className: "principal" }));

    const contenido = [elemento("p", { textContent: `Función de ${ruta}. Si no existe, se crea.` }), formulario, error];
    // Las que empiezan por _ las llama Godot (_ready, _process), salvo las de otras señales.
    const utiles = funciones.filter((f) => sirve(f) && (!f.nombre.startsWith("_") || f.nombre.startsWith("_on_")));
    if (utiles.length) {
      contenido.push(elemento("div", { className: "lista" }, elemento("h3", { textContent: "O usar una que ya existe" }),
        ...utiles.map((f) => fila("Slot", f.nombre, () => conectar(f.nombre)))));
    }
    const cerrar = abrirHoja(`${senal.nombre} → ${receptor.nombre}`, contenido);
  }

  // ---------- Dibujo ----------

  function filaConexion(nodo, conexion) {
    const { hacia, metodo, otros } = conexion;
    const ruta = guionDe(hacia);
    const funcion = ruta && funcionesDe(archivos, ruta).find((f) => f.nombre === metodo);
    // Godot no avisa: la señal se envía y no pasa nada.
    const problema = !ruta ? `${hacia.nombre} no tiene script` : funcion ? null : `No está en ${ruta}`;
    const texto = elemento("span", {}, `${hacia.nombre} → ${metodo}`);
    if (Object.keys(otros).length) texto.append(elemento("small", { textContent: "Con opciones avanzadas" }));
    if (problema) texto.append(elemento("small", { textContent: problema }));
    const abrir = elemento("button", { onclick: () => guiones.abrir(funcion?.ruta ?? ruta, metodo), disabled: !ruta }, icono("Slot"), texto);
    return elemento("div", { className: problema ? "conectada rota" : "conectada" }, abrir,
      botonIcono("Remove", `Desconectar ${metodo}`, () => {
        nodo.conexiones.splice(nodo.conexiones.indexOf(conexion), 1);
        doc.cambio();
      }));
  }

  return (nodo) => {
    const secciones = senalesDe(nodo, archivos);
    const conexiones = (nodo.conexiones ?? []).filter((c) => contiene(doc.raiz, c.hacia));
    // Las que ya no existen: su script ha cambiado.
    const conocidas = new Set(secciones.flatMap((s) => s.senales.map((x) => x.nombre)));
    const perdidas = [...new Set(conexiones.map((c) => c.senal))].filter((s) => !conocidas.has(s));
    if (perdidas.length) {
      secciones.unshift({ titulo: "Ya no existen", icono: "MemberSignal", senales: perdidas.map((nombre) => ({ nombre, falta: true })) });
    }
    return secciones.map(({ titulo, icono: nombreIcono, senales }) => elemento("section", {},
      elemento("h3", {}, icono(nombreIcono), titulo),
      ...senales.map((senal) => {
        const texto = elemento("span", {}, senal.nombre);
        if (senal.datos?.length) texto.append(elemento("small", { textContent: senal.datos.join(", ") }));
        const boton = elemento("button", { onclick: () => elegirReceptor(nodo, senal), disabled: Boolean(senal.falta) }, icono("MemberSignal"), texto);
        const suyas = conexiones.filter((c) => c.senal === senal.nombre);
        const f = elemento("div", { className: "propiedad senal" }, boton, ...suyas.map((c) => filaConexion(nodo, c)));
        f.dataset.busqueda = [senal.nombre, ...suyas.map((c) => `${c.hacia.nombre} ${c.metodo}`)].join(" ").toLowerCase();
        return f;
      })));
  };
}
