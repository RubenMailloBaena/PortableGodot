// Las hojas de las acciones del juego: la lista del menú, y elegir una para un botón.
import { accionesDe, anadirAccion, borrarAccion, DE_GODOT, limpiarAccion, usosDeAccion } from "./acciones.js";
import { abrirHoja, confirmar, elemento, fila, pedirTexto } from "./hojas.js";

/** Pide el nombre de una acción nueva y la añade. Devuelve null si se cierra sin ponerla. */
async function crear(archivos, guardar) {
  const nombre = limpiarAccion(await pedirTexto("Acción nueva", "", "Crear") ?? "");
  if (!nombre) return null;
  anadirAccion(archivos, nombre);
  guardar();
  return nombre;
}

/** La lista del proyecto. Tocar una la borra. */
export function abrirAcciones(archivos, guardar) {
  const lista = elemento("div", { className: "lista" });
  const otraVez = () => { cerrar(); abrirAcciones(archivos, guardar); };
  lista.append(
    fila("Add", "Acción nueva", async () => { cerrar(); await crear(archivos, guardar); abrirAcciones(archivos, guardar); }),
    ...accionesDe(archivos).map((nombre) => {
      const usos = usosDeAccion(archivos, nombre);
      return fila("InputEventAction", nombre, async () => {
        const frases = usos.length ? [`La usan ${usos.join(", ")}: dejará de funcionar ahí.`] : ["No la usa nada."];
        if (!await confirmar(`Borrar la acción ${nombre}`, frases, "Borrar")) return;
        borrarAccion(archivos, nombre);
        guardar();
        otraVez();
      }, usos.length ? `En ${usos.join(", ")}` : "Sin usar");
    }));
  const cerrar = abrirHoja("Acciones", [
    elemento("p", { textContent: 'Las pulsan los botones de la pantalla. En un script: Input.is_action_pressed("saltar").' }), lista]);
}

/** Pregunta qué acción pulsa un botón. */
export function elegirAccion(archivos, guardar, alElegir) {
  const opcion = (nombre) => fila("InputEventAction", nombre, () => { cerrar(); alElegir(nombre); });
  const cerrar = abrirHoja("¿Qué acción pulsa?", [elemento("div", { className: "lista" },
    fila("Add", "Acción nueva", async () => {
      cerrar();
      const nombre = await crear(archivos, guardar);
      if (nombre) alElegir(nombre);
    }),
    ...accionesDe(archivos).map(opcion),
    elemento("h3", { textContent: "De Godot" }), ...DE_GODOT.map(opcion))]);
}
