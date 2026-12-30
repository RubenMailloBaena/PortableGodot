// La hoja del Modo IA de Google: prepara la pregunta con lo que se quiera enseñar del proyecto, la copia y abre la página.
// No se puede enviar sola: Google no ofrece ninguna forma de hacerlo desde una web sin clave.
import { escenasDe, guionesDe } from "./archivos.js";
import { abrirHoja, elemento } from "./hojas.js";
import { esJson, jsonDe } from "./json.js";
import { esShader, shadersDe } from "./shader.js";

const PAGINA = "https://www.google.com/ai";
const CABEN = 30000; // Letras que admite su cuadro. Al pegar más, corta el final sin avisar.

let pregunta = ""; // Sigue ahí si se vuelve a abrir la hoja.
let marcadas = { guion: true, escena: false, errores: true, resto: false };

/** Copia un texto dentro del propio toque, antes de cambiar de página. `navigator.clipboard` tarda, y podría no llegar. */
async function copiar(texto, hoja) {
  const campo = elemento("textarea", { value: texto, readOnly: true, className: "oculto" });
  hoja.append(campo);
  campo.focus({ preventScroll: true });
  campo.setSelectionRange(0, texto.length);
  const hecho = document.execCommand("copy");
  campo.remove();
  if (!hecho) await navigator.clipboard.writeText(texto);
}

/** @param {{ archivos: Object<string, string|Uint8Array>, guion: string|null, escena: string, errores: string[] }} proyecto */
export function abrirModoIA({ archivos, guion, escena, errores }) {
  const otros = [...guionesDe(archivos), ...shadersDe(archivos), ...jsonDe(archivos), ...escenasDe(archivos)].filter((r) => r !== guion && r !== escena);
  // Sin los puntos de las colisiones ni las casillas de un nivel: son miles de números y no le dicen nada.
  const bloque = (titulo, texto, lenguaje = "") => `${titulo}:\n\`\`\`${lenguaje}\n${texto.trimEnd().replace(/(Packed(?:Vector3|Byte)Array)\([^)]{500,}\)/g, "$1(…)")}\n\`\`\``;
  const archivo = (ruta) => (ruta.endsWith(".gd") ? bloque(`Script ${ruta}`, archivos[ruta], "gdscript")
    : esShader(ruta) ? bloque(`Shader ${ruta}`, archivos[ruta], "glsl") : esJson(ruta) ? bloque(`Datos ${ruta}`, archivos[ruta], "json") : bloque(`Escena ${ruta}`, archivos[ruta]));
  // Lo que se puede enseñar: [clave, etiqueta, texto]
  const partes = [
    guion && ["guion", `${esShader(guion) ? "Shader" : esJson(guion) ? "Datos" : "Script"} ${guion}`, archivo(guion)],
    ["escena", `Escena ${escena}`, archivo(escena)],
    errores.length && ["errores", `Errores (${errores.length})`, bloque("Errores", errores.join("\n"))],
    otros.length && ["resto", `Los demás scripts y escenas (${otros.length})`, otros.map(archivo).join("\n\n")],
  ].filter(Boolean);

  const redactar = () => [pregunta.trim(), "Es un proyecto de Godot 4.8 con GDScript.", ...partes.filter(([clave]) => marcadas[clave]).map(([, , texto]) => texto)]
    .filter(Boolean).join("\n\n");
  const cuenta = elemento("p");
  const contar = () => {
    const n = redactar().length;
    cuenta.className = n > CABEN ? "error" : "";
    cuenta.textContent = n > CABEN ? `Son ${n.toLocaleString("es")} letras y en Google caben ${CABEN.toLocaleString("es")}: cortará el final. Quita algo.`
      : "Allí, mantén el dedo en el cuadro y toca Pegar. Google recibe lo que pegues.";
  };

  const campo = elemento("textarea", { value: pregunta, rows: 4, placeholder: "¿Qué quieres preguntar?", oninput: () => { pregunta = campo.value; contar(); } });
  campo.setAttribute("aria-label", "Pregunta");
  const boton = (textContent, className, abrir) => elemento("button", { textContent, className, onclick: async (e) => {
    const copiado = copiar(redactar(), hoja);
    if (abrir) window.open(PAGINA, "_blank", "noopener"); // Sin esperar: Safari solo lo deja dentro del toque.
    try {
      await copiado;
      e.target.textContent = "Copiado";
      setTimeout(() => { e.target.textContent = textContent; }, 1500);
    } catch {
      cuenta.className = "error";
      cuenta.textContent = "Safari no ha dejado copiar. Vuelve a tocar el botón.";
    }
  } });
  const hoja = elemento("div", { className: "desplazable" }, campo,
    ...partes.map(([clave, etiqueta]) => elemento("label", { className: "casilla" },
      elemento("input", { type: "checkbox", checked: marcadas[clave], onchange: (e) => { marcadas[clave] = e.target.checked; contar(); } }), etiqueta)),
    boton("Copiar y abrir Modo IA", "principal", true), boton("Solo copiar", "", false), cuenta);
  contar();
  abrirHoja("Modo IA de Google", [hoja]);
}
