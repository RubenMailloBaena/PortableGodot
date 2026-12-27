// Las hojas de los recursos propios: la lista del menú, crear uno, rellenarlo y elegirlo para una variable.
import { cargadasCon, recursosDe } from "./archivos.js";
import { cargarDatos, existeEnGodot } from "./completar.js";
import { crearDocumento } from "./documento.js";
import { nombreDeScript } from "./escena.js";
import { exportadas, guionDeClase, nombreDeClase } from "./exportadas.js";
import { abrirHoja, botonIcono, cerrarHojas, elemento, fila, pedirTexto, soltarAlTocar } from "./hojas.js";
import { copiaDe, crearDentro, crearRecurso, FORMATO, plantillaDeTipo, recursosDelTipo, tipoDeRecurso, tiposDeRecurso } from "./propios.js";
import { muestra } from "./vista_archivos.js";
import { pedirRuta } from "./vista_escena.js";

/**
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {{ guardar(): void, abrirScript(ruta: string): void,
 *   acciones: ReturnType<import("./vista_archivos.js").crearVistaArchivos>["acciones"],
 *   crearInspector(contenedor: HTMLElement, doc: ReturnType<typeof crearDocumento>): { pintar(): void } }} app
 */
export function crearVistaRecursos(archivos, { guardar, abrirScript, acciones, crearInspector }) {
  const nombreDelTipo = (guion) => (archivos[guion] && nombreDeClase(archivos[guion])) || guion;

  const verScript = (guion) => { cerrarHojas(); abrirScript(guion); };

  function filaDeRecurso(ruta, accion, detalle) {
    const guion = tipoDeRecurso(archivos, ruta);
    return elemento("button", { onclick: accion }, muestra(archivos, ruta), elemento("span", {}, ruta,
      elemento("small", { textContent: detalle || (guion ? nombreDelTipo(guion) : "Sin tipo") })));
  }

  // ---------- Crear ----------

  async function crearTipo() {
    await cargarDatos();
    const clase = await pedirTexto("Nombre del tipo", "Arma", "Crear", (nombre) =>
      (!/^[\p{L}_][\p{L}\p{N}_]*$/u.test(nombre) ? "Usa solo letras, números y _, sin empezar por un número."
        : guionDeClase(archivos, nombre) ? `${guionDeClase(archivos, nombre)} ya usa ese nombre en class_name.`
          : existeEnGodot(nombre) ? `${nombre} ya es algo de Godot. Pon otro nombre.` : null));
    if (!clase) return;
    const ruta = await pedirRuta(archivos, "Nombre del script", nombreDeScript(clase), "Crear", ".gd");
    if (!ruta) return;
    archivos[ruta] = plantillaDeTipo(clase);
    guardar();
    verScript(ruta);
  }

  async function crearDe(guion, alCrear) {
    const ruta = await pedirRuta(archivos, `Nombre del recurso (${nombreDelTipo(guion)})`, nombreDeScript(nombreDelTipo(guion)), "Crear", ".tres");
    if (!ruta) return;
    archivos[ruta] = crearRecurso(archivos, guion);
    guardar();
    alCrear(ruta);
  }

  /** Pregunta el tipo, si hay varios. */
  function elegirTipo(pedido, alElegir) {
    const tipos = tiposDeRecurso(archivos, pedido);
    if (pedido !== true && tipos.length === 1) return alElegir(tipos[0]);
    const cerrar = abrirHoja("¿De qué tipo?", [elemento("div", { className: "lista" },
      ...tipos.map((guion) => fila("Script", nombreDelTipo(guion), () => { cerrar(); alElegir(guion); }, guion)),
      ...(pedido === true ? [fila("ScriptCreate", "Tipo nuevo", () => { cerrar(); crearTipo(); }, "Un script en el que dices qué datos tiene")] : []))]);
  }

  // ---------- Ver ----------

  /** La hoja para rellenar uno. */
  function ver(ruta, alCambiar = () => {}) {
    let doc;
    try {
      doc = crearDocumento(archivos, ruta, guardar, FORMATO);
    } catch (e) {
      const cerrar = abrirHoja(ruta, [elemento("p", { textContent: `La app no sabe leerlo: ${e.message}. Se conserva como está.` }),
        ...acciones(ruta, () => cerrar(), alCambiar)]);
      return;
    }
    const guion = doc.raiz.script;
    const caja = elemento("div", { className: "datos" });
    const deshacer = botonIcono("UndoRedo", "Deshacer", doc.deshacer);
    const rehacer = botonIcono("UndoRedo", "Rehacer", doc.rehacer, "rehacer");
    const tipo = elemento("div", { className: "nombre" }, muestra(archivos, ruta), elemento("span", { textContent: guion ? nombreDelTipo(guion) : "Sin tipo" }));
    const pintarBotones = () => {
      deshacer.disabled = !doc.puedeDeshacer;
      rehacer.disabled = !doc.puedeRehacer;
      tipo.firstChild.replaceWith(muestra(archivos, ruta));
    };
    const extras = [
      ...(guion in archivos ? [fila("Script", `Abrir ${guion}`, () => verScript(guion), "Dónde se dice qué datos tiene")] : []),
      fila("Duplicate", "Duplicar", async () => {
        const nueva = await pedirRuta(archivos, "Nombre de la copia", ruta.replace(/(_\d+)?\.tres$/, ""), "Duplicar", ".tres");
        if (!nueva) return;
        archivos[nueva] = copiaDe(archivos, ruta);
        guardar();
        cerrar();
        ver(nueva, alCambiar);
      }),
    ];
    if (!(guion in archivos)) caja.append(elemento("p", { textContent: guion ? `Falta ${guion}, el script que dice qué datos tiene.` : "No tiene un script que diga qué datos tiene." }));
    else if (!exportadas(archivos, guion).length) caja.append(elemento("p", { textContent: "Su script todavía no tiene ninguna variable con @export." }));
    else {
      const inspector = crearInspector(caja, doc);
      inspector.pintar();
    }
    doc.alCambiar(pintarBotones);
    pintarBotones();
    const cerrar = abrirHoja(ruta, [elemento("div", { className: "cabecera" }, tipo, deshacer, rehacer), caja,
      ...acciones(ruta, () => cerrar(), alCambiar, extras)], alCambiar);
    const hoja = caja.closest("dialog");
    hoja.classList.add("con-datos");
    soltarAlTocar(hoja);
  }

  function abrir() {
    const lista = elemento("div", { className: "lista" });
    const nada = elemento("p");
    const pintar = () => {
      const rutas = recursosDe(archivos);
      nada.textContent = rutas.length ? "" : tiposDeRecurso(archivos).length ? "Este proyecto todavía no tiene recursos."
        : "Un recurso guarda datos: un arma con su daño, un enemigo con su vida. Primero se crea su tipo, y después, todos los que quieras.";
      lista.replaceChildren(...rutas.map((ruta) => filaDeRecurso(ruta, () => ver(ruta, pintar))));
    };
    abrirHoja("Recursos", [elemento("button", { textContent: "Crear recurso", className: "principal",
      onclick: () => elegirTipo(true, (guion) => crearDe(guion, (ruta) => { pintar(); ver(ruta, pintar); })) }), nada, lista]);
    pintar();
  }

  // ---------- Elegir ----------

  /** Para una variable de ese tipo (ver `datos`, en js/exportadas.js).
   *  @param {string} desde la escena o el recurso que lo va a guardar
   *  @param {string[]} [usados] para la clave de un diccionario: los que ya están. Tiene que ser un archivo */
  function elegir(titulo, pedido, desde, alElegir, usados) {
    const poner = (valor) => { cerrar(); alElegir(valor); };
    const deArchivo = (ruta) => ({ tipo: "Resource", ruta });
    const filas = recursosDelTipo(archivos, pedido).map((ruta) => {
      const vuelve = cargadasCon(archivos, ruta).has(desde);
      const f = filaDeRecurso(ruta, () => poner(deArchivo(ruta)), vuelve ? (ruta === desde ? "Es este mismo" : `Ya carga ${desde}`)
        : usados?.includes(ruta) && "Ya está puesto");
      f.disabled = vuelve || Boolean(usados?.includes(ruta));
      return f;
    });
    const cerrar = abrirHoja(titulo, [elemento("div", { className: "lista" }, ...filas,
      fila("Save", "Crear un archivo", () => elegirTipo(pedido, (guion) => crearDe(guion, (ruta) => { poner(deArchivo(ruta)); ver(ruta, () => alElegir(null)); })),
        "Para usarlo en varios sitios"),
      ...(usados ? [] : [fila("Add", "Crear aquí dentro", () => elegirTipo(pedido, (guion) => poner(crearDentro(guion))), "Sin archivo, solo para esta variable")])),
    ...(recursosDelTipo(archivos, pedido).some((ruta) => cargadasCon(archivos, ruta).has(desde)) ? [elemento("p", {
      textContent: 'Dos recursos no se pueden guardar el uno al otro: Godot no puede cargarlos. Para eso, usa @export_file("*.tres") y load().',
    })] : [])]);
  }

  return { abrir, ver, elegir, nombreDelTipo };
}
