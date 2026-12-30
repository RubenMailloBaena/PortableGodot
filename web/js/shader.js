// Lo que hay que saber del lenguaje de shaders de Godot: colorearlo, escribirlo y leer sus uniform.
// Los nombres salen del código de Godot (datos/shaders.json, con herramientas/generar_shaders.py).
import { leerDatos } from "./clases.js";
import { separar } from "./gdscript.js";
import { etiquetar, PISTA } from "./propiedades.js";
import { escribirValor, leerValor, T } from "./valores.js";

export const S = await leerDatos("datos/shaders.json");
Object.setPrototypeOf(S.funciones, null); // "constructor" no es una función de Godot.

export const esShader = (ruta) => ruta.endsWith(".gdshader");
export const shadersDe = (archivos) => Object.keys(archivos).filter(esShader).sort();

/** Un shader sin comentarios, con cada cosa en su mismo sitio. Los textos entre comillas se quedan. */
export const limpiar = (codigo) =>
  codigo.replace(/"[^"\n]*"|\/\/.*|\/\*[^]*?(?:\*\/|$)/g, (t) => (t[0] === '"' ? t : t.replace(/[^\n]/g, " ")));

/** "canvas_item", "spatial"... */
export const tipoDe = (codigo) => limpiar(codigo).match(/\bshader_type\s+(\w+)/)?.[1] ?? "";

// ---------- Escribir ----------

/** ¿Lo que hay justo después de este trozo de línea está dentro de un texto o de un comentario? */
export const dentroDeTexto = (trozo) => /["]|\/\/|\/\*/.test(trozo.replace(/"[^"]*"|\/\*.*?\*\//g, ""));

export const sangriaDe = (codigo) => codigo.match(/\{[^\S\n]*(?:\/\/.*)?\n(?:[^\S\n]*(?:\/\/.*)?\n)*([ \t]+)\S/)?.[1] ?? "    ";

/** Las funciones que ocupan varias líneas, como en js/gdscript.js. La llave que la cierra se sigue viendo. */
function bloques(codigo) {
  const limpio = limpiar(codigo);
  const lineaEn = (i) => limpio.slice(0, i).split("\n").length - 1;
  const lista = [];
  let fondo = 0;
  let abierta = -1;
  for (let i = 0; i < limpio.length; i++) {
    if (limpio[i] === "{" && fondo++ === 0) abierta = i;
    if (limpio[i] !== "}" || fondo === 0 || --fondo) continue;
    const [desde, hasta] = [lineaEn(abierta), lineaEn(i) - 1];
    const cabecera = limpio.slice(0, abierta).trimEnd();
    if (hasta > desde && cabecera.endsWith(")")) lista.push({ linea: lineaEn(cabecera.length), desde, hasta });
  }
  return lista;
}

const VACIOS = {
  canvas_item: ["vertex", "Se llama por cada vértice del dibujo.", "fragment", "Se llama por cada píxel del dibujo."],
  spatial: ["vertex", "Se llama por cada vértice de la malla.", "fragment", "Se llama por cada píxel de la malla."],
  particles: ["start", "Se llama al nacer cada partícula.", "process", "Se llama en cada fotograma, por cada partícula."],
  sky: ["sky", "Se llama por cada píxel del cielo."],
  fog: ["fog", "Se llama por cada trozo de niebla."],
};

/** Un shader nuevo, vacío como el de Godot. */
export function plantilla(tipo) {
  const partes = VACIOS[tipo];
  const funciones = partes.flatMap((nombre, i) => (i % 2 ? [] : [`\nvoid ${nombre}() {\n    // ${partes[i + 1]}\n}\n`]));
  return `shader_type ${tipo};\n${funciones.join("")}`;
}

// ---------- Colores ----------

const [TIPOS, CONTROL, PALABRAS, PISTAS] = [S.tipos, S.control, S.palabras, S.pistas].map((lista) => new Set(lista));
const VARIABLES = new Set(Object.values(S.modos).flatMap((m) => [m.comunes, ...Object.values(m.partes)].flatMap(Object.keys)));
const PROPIAS = new Set(Object.values(S.modos).flatMap((m) => Object.keys(m.funciones)));

const TROZOS = new RegExp(["(?<comentario>//.*|/\\*)", '(?<texto>"[^"]*"?)', "(?<orden>#\\s*\\w+)",
  "(?<numero>0[xX][\\da-fA-F]+u?|(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?[fu]?)", "(?<nombre>[\\p{L}_][\\p{L}\\p{N}_]*)",
  "(?<espacio>\\s+)", "(?<signo>[^])"].join("|"), "uy");

const escapar = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const pintar = (clase, texto) => (clase ? `<span class="${clase}">${escapar(texto)}</span>` : escapar(texto));

/** Colorea un shader. Devuelve el HTML de cada línea. */
export function colorear(lineas) {
  let comentado = false; // Dentro de un comentario de varias líneas.
  return lineas.map((linea) => {
    let html = "";
    let previo = "";
    for (let i = 0; i < linea.length;) {
      if (comentado) {
        const fin = linea.indexOf("*/", i);
        comentado = fin < 0;
        const hasta = comentado ? linea.length : fin + 2;
        html += pintar("g-comentario", linea.slice(i, hasta));
        i = hasta;
        continue;
      }
      TROZOS.lastIndex = i;
      const { 0: trozo, groups: g } = TROZOS.exec(linea);
      if (trozo === "/*") {
        html += pintar("g-comentario", trozo);
        comentado = true;
      } else {
        const clase = g.comentario ? "g-comentario" : g.texto ? "g-texto" : g.orden ? "g-control" : g.numero ? "g-numero" : g.signo ? "g-signo"
          : g.nombre ? claseDe(trozo, previo, linea.slice(i + trozo.length)) : "";
        html += pintar(clase, trozo);
      }
      if (!g.espacio) previo = trozo;
      i += trozo.length;
    }
    return html;
  });
}

function claseDe(nombre, previo, resto) {
  if (previo === ".") return "g-miembro";
  if (CONTROL.has(nombre)) return "g-control";
  if (TIPOS.has(nombre)) return "g-basico";
  if (PALABRAS.has(nombre)) return "g-palabra";
  if (PISTAS.has(nombre)) return "g-anotacion";
  if (VARIABLES.has(nombre)) return "g-propio";
  if (!/^\s*\(/.test(resto)) return "";
  if (TIPOS.has(previo)) return "g-definicion";
  return S.funciones[nombre] || PROPIAS.has(nombre) ? "g-global" : "g-funcion";
}

/** Cómo se escribe este lenguaje, para js/editor.js. */
export const SHADER = { colorear, dentroDeTexto, limpiar, sangriaDe, bloques, comentario: /\/\//, marca: "//",
  comunes: (nombre) => [TIPOS, CONTROL, PALABRAS, PISTAS].some((lista) => lista.has(nombre)),
  simbolos: ["()", ";", "=", ".", ",", "*", "+", "-", "/", "{}", "_", "<", ">", "[]", ":", "//", "+=", "*=", "==", "!", "&&", "||", "?", "#", '""'] };

// ---------- Uniform ----------

/** Pone el texto de los .gdshaderinc que nombra. */
const conIncluidos = (codigo, archivos, nivel = 0) => (nivel > 8 ? codigo
  : codigo.replace(/^[ \t]*#include\s+"res:\/\/([^"]+)"/gm, (linea, ruta) => (typeof archivos[ruta] === "string" ? conIncluidos(archivos[ruta], archivos, nivel + 1) : "")));

const UNIFORM = new RegExp(['\\b(global\\s+|instance\\s+)?uniform\\s+(?:(?:lowp|mediump|highp)\\s+)?(\\w+)(\\s*\\[[^\\]]*\\])?\\s+(\\w+)(\\s*\\[[^\\]]*\\])?',
  '\\s*(?::((?:"[^"]*"|[^;="])*))?(?:=([^;]*))?;', "|\\bgroup_uniforms\\b\\s*([\\w.]*)\\s*;"].join(""), "g");

/** Tipo del shader → el del Inspector, y cuántos números lleva. */
const EN_EL_INSPECTOR = { bool: [T.BOOL, 1], int: [T.INT, 1], uint: [T.INT, 1], float: [T.FLOAT, 1],
  ivec2: [T.VECTOR2I, 2], uvec2: [T.VECTOR2I, 2], ivec3: [T.VECTOR3I, 3], uvec3: [T.VECTOR3I, 3], ivec4: [T.VECTOR4I, 4], uvec4: [T.VECTOR4I, 4],
  vec2: [T.VECTOR2, 2], vec3: [T.VECTOR3, 3], vec4: [T.VECTOR4, 4], bvec2: [T.INT, 2], bvec3: [T.INT, 3], bvec4: [T.INT, 4] };

/** Los números de un valor escrito en el shader: "vec3(1.0, 0.5, 0.0)" → [1, 0.5, 0]. undefined si hay que calcularlo. */
function numerosDe(texto) {
  const t = texto.trim();
  if (t === "true" || t === "false") return [Number(t === "true")];
  if (/^[+-]?\s*(\d+\.?\d*|\.\d+)(e[+-]?\d+)?[fu]?$/i.test(t)) return [Number(t.replace(/\s|[fu]$/gi, ""))];
  const [, tipo, dentro] = t.match(/^(\w+)\s*\(([^]*)\)$/) ?? [];
  if (!EN_EL_INSPECTOR[tipo]) return undefined;
  const numeros = separar(dentro).map(numerosDe);
  if (numeros.includes(undefined)) return undefined;
  const lista = numeros.flat();
  const cuantos = EN_EL_INSPECTOR[tipo][1];
  return lista.length === 1 ? Array(cuantos).fill(lista[0]) : lista.length === cuantos ? lista : undefined;
}

/** Los uniform que se cambian en el material, descritos como cualquier propiedad (ver js/propiedades.js). */
export function uniformesDe(codigo, archivos = {}) {
  const lista = [];
  let grupo = null;
  for (const [entero, ambito, tipo, serie, nombre, serie2, pistas = "", inicial, delGrupo] of limpiar(conIncluidos(codigo, archivos)).matchAll(UNIFORM)) {
    if (/^group_uniforms/.test(entero)) {
      grupo = delGrupo ? delGrupo.split(".").map(etiquetar).join(" / ") : null;
      continue;
    }
    // Los de cada nodo y los de todo el proyecto no están en el material, y estas texturas las pone Godot.
    if (ambito || /\b(no_editor|hint_(screen|depth|normal_roughness)_texture|hint_blit_\w+)\b/.test(pistas)) continue;
    const p = { nombre: `shader_parameter/${nombre}`, etiqueta: etiquetar(nombre), tipo: 0, pista: 0, texto: "", grupo };
    lista.push(p);
    if (serie || serie2) continue; // Varios en uno: se conservan, pero no se editan.
    if (/^[iu]?sampler2D$/.test(tipo)) {
      Object.assign(p, { tipo: T.OBJECT, pista: PISTA.RECURSO, texto: "Texture2D" });
      continue;
    }
    if (!EN_EL_INSPECTOR[tipo]) continue;
    const [suyo, cuantos] = EN_EL_INSPECTOR[tipo];
    const esColor = /^vec[34]$/.test(tipo) && /\bsource_color\b/.test(pistas);
    const esVarias = tipo.startsWith("bvec");
    p.tipo = esColor ? T.COLOR : suyo;
    if (esColor && cuantos === 3) p.pista = PISTA.SIN_ALFA;
    if (esVarias) Object.assign(p, { pista: PISTA.CASILLAS, texto: "x,y,z,w".slice(0, cuantos * 2 - 1) });
    const [, rango] = pistas.match(/\bhint_range\s*\(([^)]*)\)/) ?? [];
    const [, nombres] = pistas.match(/\bhint_enum\s*\(((?:"[^"]*"|[^)"])*)\)/) ?? [];
    if (nombres) Object.assign(p, { pista: PISTA.OPCIONES, texto: nombres.match(/"[^"]*"/g)?.map((n) => n.slice(1, -1)).join(",") ?? "" });
    else if (rango) {
      const numeros = rango.split(",").map((n) => numerosDe(n)?.[0]);
      if (numeros.length > 1 && !numeros.includes(undefined)) {
        Object.assign(p, { pista: PISTA.RANGO, deslizar: true, texto: [...numeros.slice(0, 2), numeros[2] ?? (tipo === "float" ? 0.001 : 1)].join(",") });
      }
    } else if (tipo.startsWith("u")) Object.assign(p, { pista: PISTA.RANGO, texto: "0,4294967295" });
    const numeros = inicial === undefined ? Array(cuantos).fill(0) : numerosDe(inicial);
    if (!numeros) {
      p.nota = `Por defecto: ${inicial.trim()}`;
      continue;
    }
    if (esColor && (cuantos === 3 || inicial === undefined)) numeros[3] = 1;
    p.defecto = p.tipo === T.BOOL ? String(Boolean(numeros[0])) : esVarias ? String(numeros.reduce((n, b, i) => n + (b ? 2 ** i : 0), 0))
      : escribirValor(p.tipo, numeros.length > 1 ? numeros : numeros[0]);
  }
  return lista;
}

/** ¿Vale para este uniform lo que hay guardado? Si ha cambiado de tipo, Godot usa el valor del shader. */
export const vale = (p, valor) => typeof valor === "string" && leerValor(p.tipo, valor) !== undefined;
