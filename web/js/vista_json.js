// La hoja "Datos .json": la lista y crear uno. Se escriben en la pestaña Script.
import { abrirHoja, elemento, fila } from "./hojas.js";
import { jsonDe, PLANTILLA, revisarJson } from "./json.js";
import { pedirRuta } from "./vista_escena.js";

/** @param {{ guardar(): void, abrir(ruta: string): void }} app */
export function abrirJson(archivos, { guardar, abrir }) {
  const cerrar = abrirHoja("Datos .json", [
    elemento("p", {}, "Listas de datos en un archivo de texto: objetos, diálogos, niveles. En un script: ",
      elemento("code", { textContent: `JSON.parse_string(FileAccess.get_file_as_string("res://${jsonDe(archivos)[0] ?? "datos.json"}"))` })),
    elemento("div", { className: "lista" },
      fila("Add", "Crear uno", async () => {
        const ruta = await pedirRuta(archivos, "Nombre del archivo", "datos", "Crear", ".json");
        if (!ruta) return;
        archivos[ruta] = PLANTILLA;
        guardar();
        cerrar();
        abrir(ruta);
      }),
      ...jsonDe(archivos).map((ruta) => fila("FileList", ruta, () => { cerrar(); abrir(ruta); },
        revisarJson(archivos[ruta]).some((e) => !e.aviso) ? "Tiene un error" : "")))]);
}
