// Señales: cuáles tiene un nodo y qué funciones de los scripts pueden recibirlas. No sabe nada de la interfaz.
import { guionesDe } from "./archivos.js";
import { hereda, leerDatos } from "./clases.js";
import { nombreDeScript } from "./escena.js";

const SENALES = await leerDatos("datos/senales.json"); // Las del motor.
const clases = await leerDatos("datos/clases.json");

const BASICOS = new Set(["bool", "int", "float", "String", "StringName", "NodePath", "Vector2", "Vector2i", "Vector3",
  "Vector3i", "Vector4", "Vector4i", "Rect2", "Rect2i", "Transform2D", "Transform3D", "Basis", "Quaternion", "Plane", "AABB",
  "Color", "RID", "Callable", "Signal", "Array", "Dictionary", "Variant", "Object"]);

export const guionDe = (nodo) => nodo.script ?? nodo.guion ?? null;

/** Sin comentarios ni textos, que podrían parecer código. Las líneas siguen siendo las mismas. */
const limpiar = (codigo) => codigo.replace(/("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|#.*$/gm, (_, texto) => (texto ? '""' : ""));

/** Separa por comas, sin contar las que estén dentro de (), [] o {}. */
function separar(texto) {
  const partes = [""];
  let nivel = 0;
  for (const c of texto) {
    if ("([{".includes(c)) nivel++;
    if (")]}".includes(c)) nivel--;
    if (c === "," && nivel === 0) partes.push("");
    else partes[partes.length - 1] += c;
  }
  return partes.map((p) => p.trim().replace(/\s+/g, " ")).filter(Boolean);
}

/** Lo que hay entre el paréntesis que se abre en `i` y el que lo cierra. */
function entreParentesis(texto, i) {
  let nivel = 0;
  for (let j = i; j < texto.length; j++) {
    if (texto[j] === "(") nivel++;
    if (texto[j] === ")" && --nivel === 0) return texto.slice(i + 1, j);
  }
  return "";
}

/** Un script y los scripts de los que hereda. */
function* herencia(archivos, ruta) {
  const vistos = new Set();
  while (ruta && archivos[ruta] !== undefined && !vistos.has(ruta)) {
    vistos.add(ruta);
    yield ruta;
    const [, archivo, clase] = archivos[ruta].match(/^(?:class_name\s+\w+\s+)?extends\s+(?:"res:\/\/(.+?)"|(\w+))/m) ?? [];
    ruta = archivo ?? guionesDe(archivos).find((r) => clase && claseDe(archivos[r]) === clase);
  }
}
const claseDe = (codigo) => codigo.match(/^class_name\s+(\w+)/m)?.[1];

/** Los tipos que solo existen dentro del script que declara la señal no sirven en otro. */
function quitarTiposPropios(dato, archivos) {
  const [nombre, tipo] = dato.split(/\s*:\s*/);
  const base = tipo?.match(/^\w+$|^(?:Array|Dictionary)\b/)?.[0];
  const vale = base && (BASICOS.has(base) || hereda(base, "Node") || guionesDe(archivos).some((r) => claseDe(archivos[r]) === base));
  return vale ? `${nombre}: ${/\[/.test(tipo) ? base : tipo}` : nombre;
}

/** Las de un nodo, de su script a la clase más general:
 *  [{ titulo, icono, senales: [{ nombre, datos: ["body: Node2D"] }] }] */
export function senalesDe(nodo, archivos) {
  const secciones = [];
  for (const ruta of herencia(archivos, guionDe(nodo))) {
    const codigo = limpiar(archivos[ruta]);
    const senales = [...codigo.matchAll(/^signal\s+([\p{L}_][\p{L}\p{N}_]*)[^\S\n]*(\()?/gmu)].map((m) => ({
      nombre: m[1],
      datos: m[2] ? separar(entreParentesis(codigo, m.index + m[0].length - 1)).map((d) => quitarTiposPropios(d, archivos)) : [],
    }));
    if (senales.length) secciones.push({ titulo: ruta, icono: "Script", senales });
  }
  for (let c = nodo.tipo; c; c = clases[c]?.[0]) {
    if (!SENALES[c]) continue;
    secciones.push({ titulo: c, icono: c,
      senales: Object.entries(SENALES[c]).map(([nombre, datos]) => ({ nombre, datos: separar(datos) })) });
  }
  return secciones;
}

const FUNCION = /^(?:@\w+(?:\([^)\n]*\))?\s+)*(?:static\s+)?func\s+([\p{L}_][\p{L}\p{N}_]*)\s*\(/gmu;

/** Funciones de un script y de los que hereda: [{ nombre, ruta, minimo, maximo }], con cuántos datos aceptan. */
export function funcionesDe(archivos, ruta) {
  const halladas = new Map();
  for (const r of herencia(archivos, ruta)) {
    const codigo = limpiar(archivos[r]);
    for (const m of codigo.matchAll(FUNCION)) {
      if (halladas.has(m[1])) continue; // La que vale es la del script que hereda.
      const datos = separar(entreParentesis(codigo, m.index + m[0].length - 1));
      const varios = datos.some((d) => d.startsWith("..."));
      halladas.set(m[1], {
        nombre: m[1], ruta: r,
        minimo: datos.filter((d) => !d.includes("=") && !d.startsWith("...")).length,
        maximo: varios ? Infinity : datos.length,
      });
    }
  }
  return [...halladas.values()];
}

/** Línea en la que empieza una función, desde 0. */
export function lineaDe(codigo, funcion) {
  const limpio = limpiar(codigo);
  const m = [...limpio.matchAll(FUNCION)].find((f) => f[1] === funcion);
  return m ? limpio.slice(0, m.index).split("\n").length - 1 : 0;
}

/** El nombre que propone Godot. */
export const nombrePropuesto = (emisor, receptor, senal) =>
  (emisor === receptor ? `_on_${senal}` : `_on_${nombreDeScript(emisor.nombre, "nodo")}_${senal}`);

export const esNombre = (texto) => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(texto);

/** Añade al final de un script una función vacía, sangrada como el resto. */
export function anadirFuncion(codigo, nombre, datos) {
  const sangria = codigo.match(/:[^\S\n]*(?:#.*)?\n(?:[^\S\n]*(?:#.*)?\n)*([ \t]+)\S/)?.[1] ?? "    ";
  return `${codigo.trimEnd()}\n\n\nfunc ${nombre}(${datos.join(", ")}) -> void:\n${sangria}pass # Escribe aquí lo que tiene que pasar.\n`;
}
