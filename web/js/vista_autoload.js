// Las hojas de los Autoload: la lista del menú, añadir uno y lo que se puede hacer con cada uno.
import { escenasDe, guionesDe, principalDe, usosDe } from "./archivos.js";
import { conAutoload, leerAutoload, moverAutoload, nombrePropuesto, sinAutoload } from "./autoload.js";
import { cargarDatos, crearAyudante, existeEnGodot } from "./completar.js";
import { nombreDeScript } from "./escena.js";
import { abrirHoja, elemento, fila, pedirTexto } from "./hojas.js";
import { plantillaScript } from "./proyecto.js";
import { pedirRuta } from "./vista_escena.js";

const PROYECTO = "project.godot";
const iconoDe = (ruta) => (ruta.endsWith(".gd") ? "Script" : "PackedScene");

/**
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {{ guardar(): void, abrirScript(ruta: string): void, abrirEscena(ruta: string): void }} app
 */
export async function abrirAutoload(archivos, app) {
  await cargarDatos();
  const lista = () => leerAutoload(archivos[PROYECTO]);
  const cambiar = (texto) => { archivos[PROYECTO] = texto; app.guardar(); };
  const nombran = (nombre) => guionesDe(archivos).filter((r) => new RegExp(`(?<![\\p{L}\\p{N}_.])${nombre}(?![\\p{L}\\p{N}_])`, "u").test(archivos[r]));

  /** Las mismas reglas que el editor. */
  function fallo(nombre) {
    if (!/^[\p{L}_][\p{L}\p{N}_]*$/u.test(nombre)) return "Usa solo letras, números y _, sin empezar por un número.";
    if (lista().some((a) => a.nombre === nombre)) return "Ya hay un Autoload con ese nombre.";
    if (existeEnGodot(nombre)) return `${nombre} ya es algo de Godot. Pon otro nombre.`;
    const guion = guionesDe(archivos).find((r) => archivos[r].match(/^class_name\s+([\p{L}\p{N}_]+)/mu)?.[1] === nombre);
    return guion ? `${guion} ya usa ese nombre en class_name. Pon otro.` : null;
  }

  /** Pregunta el nombre y lo añade. Devuelve si se ha hecho. */
  async function poner(ruta) {
    const propuesto = nombrePropuesto(ruta);
    const nombre = (await pedirTexto("¿Con qué nombre lo usarás?", fallo(propuesto) ? `${propuesto}Global` : propuesto, "Añadir", (t) => fallo(t.trim())))?.trim();
    if (nombre) cambiar(conAutoload(archivos[PROYECTO], nombre, ruta));
    return Boolean(nombre);
  }

  function anadir() {
    const puestos = new Set(lista().map((a) => a.ruta));
    const opcion = (ruta) => {
      const vale = !ruta.endsWith(".gd") || crearAyudante(archivos, ruta).hereda("Node");
      const { escenas } = usosDe(archivos, ruta);
      const f = fila(iconoDe(ruta), ruta, async () => { cerrar(); await poner(ruta); ver(); },
        !vale ? "No sirve: tiene que extender Node" : escenas.length ? `También está en ${escenas.join(", ")}: habría dos` : "");
      f.disabled = !vale;
      return f;
    };
    const libres = (rutas) => rutas.filter((r) => !puestos.has(r)).map(opcion);
    const escenas = libres(escenasDe(archivos).filter((r) => r !== principalDe(archivos)));
    const cerrar = abrirHoja("Añadir un Autoload", [elemento("div", { className: "lista" },
      fila("ScriptCreate", "Crear un script nuevo", async () => {
        cerrar();
        const ruta = await pedirRuta(archivos, "Nombre del script", "global.gd", "Crear", ".gd");
        if (!ruta) return ver();
        archivos[ruta] = plantillaScript("Node");
        if (await poner(ruta)) return app.abrirScript(ruta);
        delete archivos[ruta];
        ver();
      }),
      ...libres(guionesDe(archivos)),
      ...(escenas.length ? [elemento("h3", { textContent: "Escenas" }), ...escenas] : []))]);
  }

  function verUno({ nombre, ruta }, i, total) {
    const hacer = (texto) => { cerrar(); cambiar(texto); ver(); };
    const quienes = nombran(nombre);
    const mover = (iconoMover, texto, cuanto, se) => {
      const f = fila(iconoMover, texto, () => hacer(moverAutoload(archivos[PROYECTO], nombre, cuanto)));
      f.disabled = !se;
      return f;
    };
    const cerrar = abrirHoja(nombre, [elemento("div", { className: "lista" },
      ...(ruta in archivos ? [fila(iconoDe(ruta), `Abrir ${ruta}`, () => { cerrar(); (ruta.endsWith(".gd") ? app.abrirScript : app.abrirEscena)(ruta); })] : []),
      mover("MoveUp", "Cargar antes", -1, i > 0), mover("MoveDown", "Cargar después", 1, i < total - 1),
      fila("Remove", "Quitar", () => hacer(sinAutoload(archivos[PROYECTO], nombre)),
        quienes.length ? `Lo usan ${quienes.join(", ")}: dejarán de funcionar` : "El archivo no se borra"))], );
  }

  function ver() {
    const todos = lista();
    const cerrar = abrirHoja("Autoload", [
      elemento("p", {}, "Están siempre cargados, también al cambiar de escena. Desde cualquier script: ",
        elemento("code", { textContent: `${todos.find((a) => a.global)?.nombre ?? "Puntos"}.total += 1` })),
      elemento("div", { className: "lista" }, fila("Add", "Añadir", () => { cerrar(); anadir(); }),
        ...todos.map((a, i) => fila(iconoDe(a.ruta), a.nombre, () => { cerrar(); verUno(a, i, todos.length); },
          !(a.ruta in archivos) ? `Falta ${a.ruta}: el juego dará un error` : a.global ? a.ruta : `${a.ruta}, sin nombre global`)))]);
  }
  ver();
}
