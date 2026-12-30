// La hoja "Partida guardada": lo que el juego ha escrito en user://, para verlo y borrarlo.
import { abrirHoja, confirmar, elemento, fila } from "./hojas.js";
import { borrarPartida, leerPartida } from "./partidas.js";

const MAXIMO = 20000; // Letras que se enseñan.
const enBytes = (n) => (n < 1024 ? `${n} bytes` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toLocaleString("es", { maximumFractionDigits: 1 })} MB`);

/** El texto de un archivo, o null si no es texto (por ejemplo, de `store_var`). */
function textoDe(bytes) {
  try {
    const texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return /[\0-\x08\x0e-\x1f]/.test(texto) ? null : texto;
  } catch {
    return null;
  }
}

/** Un JSON escrito de una vez va en una sola línea: se enseña ordenado. */
function ordenado(texto) {
  try { return JSON.stringify(JSON.parse(texto), null, 2); } catch { return texto; }
}

/** @param {{ id: string, nombre: string }} proyecto */
export async function abrirPartida({ id, nombre }) {
  const contenido = elemento("div", { className: "desplazable configuracion" });
  const falla = (e) => contenido.replaceChildren(elemento("p", { className: "error", textContent: `No se ha podido leer. ${e?.message ?? e}` }));

  async function pintar() {
    const archivos = (await leerPartida(id)).sort((a, b) => b.fecha - a.fecha);
    if (!archivos.length) {
      contenido.replaceChildren(
        elemento("p", {}, "Este juego todavía no ha guardado nada. Lo que un script escribe en ", elemento("code", { textContent: "user://" }), " sale aquí al parar."),
        elemento("p", {}, "Cómo se hace está en ⋮, Guía de la app, «Guardar la partida»."));
      return;
    }
    contenido.replaceChildren(
      elemento("p", { textContent: "Se conserva al cerrar la app y al cambiar el nombre del proyecto. No va en la copia de GitHub." }),
      elemento("div", { className: "lista" }, ...archivos.map((f) => fila("FileAccess", `user://${f.ruta}`, () => ver(f),
        `${enBytes(f.bytes.length)}, ${f.fecha.toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })}`))),
      elemento("button", { textContent: "Borrar todo y empezar de cero", className: "parar", onclick: async () => {
        if (await confirmar("Borrar la partida", [`Se borrará todo lo que ha guardado ${nombre}. El proyecto no cambia.`, "No se puede deshacer."], "Borrar")) borrarPartida(id).then(pintar).catch(falla);
      } }));
  }

  function ver({ ruta, bytes }) {
    const texto = textoDe(bytes);
    const legible = texto === null ? null : ordenado(texto);
    const cerrar = abrirHoja(ruta, [
      legible === null ? elemento("p", { textContent: `Son datos de Godot (${enBytes(bytes.length)}), y no se pueden leer como texto.` })
        : elemento("pre", { className: "guardado", textContent: legible.length > MAXIMO ? `${legible.slice(0, MAXIMO)}\n…` : legible || "(vacío)" }),
      elemento("div", { className: "lista" }, fila("Remove", "Borrar este archivo", async () => {
        if (!await confirmar(`Borrar ${ruta}`, ["No se puede deshacer."], "Borrar")) return;
        cerrar();
        borrarPartida(id, ruta).then(pintar).catch(falla);
      }))]);
  }

  await pintar().catch(falla);
  abrirHoja("Partida guardada", [contenido]);
}
