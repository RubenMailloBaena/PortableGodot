// El autocompletado de los shaders. Hace lo mismo que js/completar.js con los scripts, y tampoco sabe nada de la interfaz.
import { elegir } from "./completar.js";
import { separar } from "./gdscript.js";
import { dentroDeTexto, limpiar, S, tipoDe } from "./shader.js";

const NOMBRE = "[\\p{L}_][\\p{L}\\p{N}_]*";
const TIPO = `(?:${S.tipos.join("|")})`;
const REFERENCIA = "tutorials/shaders/shader_reference/";
const PAGINAS = { canvas_item: "canvas_item_shader", spatial: "spatial_shader", particles: "particle_shader", sky: "sky_shader", fog: "fog_shader" };
const CONSTRUIR = { 2: "x, y", 3: "x, y, z", 4: "x, y, z, w" };
const HABITUALES = new Set(("COLOR UV TIME TEXTURE VERTEX ALBEDO ALPHA EMISSION NORMAL ROUGHNESS METALLIC SCREEN_UV TEXTURE_PIXEL_SIZE VELOCITY PI " +
  "float vec2 vec3 vec4 int bool sampler2D uniform void if else for return texture mix sin cos step smoothstep length distance clamp fract floor abs max min " +
  "mod pow dot normalize source_color hint_range x y z r g b a xy rgb unshaded blend_add vertex fragment").split(" "));

const cosa = (nombre, clase, tipo = "", nivel = 0, extra = {}) => ({ nombre, clase, tipo, nivel, ...extra });
const variables = (tabla = {}, clase = "propiedad", nivel = 1) => Object.entries(tabla).map(([n, t]) => cosa(n, clase, t, nivel));

/** Lo que se puede poner detrás del punto de un vector. */
function partesDe(tipo) {
  const n = Number(tipo.match(/^[iub]?vec([234])$/)?.[1] ?? 4); // Si no se sabe, todas.
  const suyo = (cuantas) => (cuantas === 1 ? { i: "int", u: "uint", b: "bool" }[tipo[0]] ?? "float" : tipo.replace(/\d$/, cuantas));
  return ["x", "y", "z", "w", "r", "g", "b", "a", "xy", "xz", "yx", "zw", "xyz", "rg", "rgb"]
    .filter((p) => [...p].every((c) => "xyzw".indexOf(c) < n && "rgba".indexOf(c) < n)).map((p, i) => cosa(p, "propiedad", suyo(p.length), i / 4));
}

/** Dónde está el cursor: en qué función y qué hay escrito a su alrededor. */
function mirar(texto, cursor) {
  const limpio = limpiar(texto);
  const antes = limpiar(texto.slice(0, cursor));
  let fondo = 0;
  let corte = 0; // Donde empieza lo último que hay fuera de las funciones.
  let abierta = -1;
  for (let i = 0; i < antes.length; i++) {
    if (antes[i] === "{" && fondo++ === 0) abierta = i;
    if (antes[i] === "}" && fondo > 0 && --fondo === 0) corte = i + 1;
  }
  const dentro = fondo > 0;
  const [, funcion, datos = ""] = dentro ? antes.slice(corte, abierta).match(new RegExp(`(${NOMBRE})\\s*\\(([^()]*)\\)\\s*$`, "u")) ?? [] : [];
  const declaradas = (trozo, clase, nivel) => [...trozo.matchAll(new RegExp(`\\b(${TIPO})\\s*(?:\\[[^\\]]*\\])?\\s+(${NOMBRE})(?=\\s*(?:[=;,)\\[:]|$))`, "gu"))]
    .map(([, tipo, nombre]) => cosa(nombre, clase, tipo, nivel));
  const locales = dentro ? [...declaradas(datos, "local", 0), ...declaradas(antes.slice(abierta), "local", 0)] : [];
  // Lo de fuera de las funciones, sin su interior.
  let nivel = 0;
  const fuera = [...limpio].filter((c) => {
    if (c === "{") nivel++;
    const si = !nivel;
    if (c === "}") nivel = Math.max(0, nivel - 1);
    return si;
  }).join("");
  const suyas = [...fuera.matchAll(new RegExp(`\\b(${TIPO})\\s+(${NOMBRE})\\s*\\(([^()]*)\\)`, "gu"))]
    .map(([, tipo, nombre, d]) => cosa(nombre, "funcion", tipo, 0, { datos: separar(d).join(", ") }));
  const globales = declaradas(fuera.replace(/\([^()]*\)/g, ""), "propiedad", 0).filter((g) => !suyas.some((f) => f.nombre === g.nombre));
  return { dentro, funcion, locales, suyas, globales, modo: S.modos[tipoDe(texto)] };
}

/** Las variables de Godot que hay en esa parte del shader. En una función propia, solo las comunes. */
const deGodot = ({ modo, funcion }) => [...variables(modo?.partes[funcion], "propiedad", 0.5), ...variables(modo?.comunes, "constante", 1)];

const funcionesDe = ({ modo, funcion }) => [
  ...Object.entries(S.funciones).map(([n, formas]) => cosa(n, "funcion", formas[0][1], 2, { datos: formas[0][0] })),
  ...(modo?.partes[funcion] ? Object.entries(modo.funciones).map(([n, [datos, tipo]]) => cosa(n, "funcion", tipo, 1, { datos })) : [])];

/** De qué tipo es una expresión, o "". Solo mira lo último: `COLOR`, `mix(...)`, `COLOR.rgb`. */
function tipoFinal(texto, ambito) {
  const t = texto.trimEnd();
  if (t.endsWith(")")) {
    let fondo = 0;
    let i = t.length - 1;
    do { if (t[i] === ")") fondo++; else if (t[i] === "(") fondo--; i--; } while (fondo && i >= 0);
    const nombre = t.slice(0, i + 1).match(/[\p{L}\p{N}_]*$/u)[0];
    if (S.tipos.includes(nombre)) return nombre;
    const tipo = [...ambito.suyas, ...funcionesDe(ambito)].find((f) => f.nombre === nombre)?.tipo ?? "";
    // Devuelve lo mismo que se le da: se mira su primer dato.
    return tipo === "vec_type" ? tipoFinal(separar(t.slice(i + 2, -1))[0] ?? "", ambito) : tipo;
  }
  const [, miembro] = t.match(/\.([xyzwrgba]+)$/) ?? [];
  if (miembro) return miembro.length > 1 ? `vec${miembro.length}` : "float";
  const nombre = t.match(/[\p{L}\p{N}_]*$/u)[0];
  return [...ambito.locales, ...ambito.globales, ...deGodot(ambito)].findLast((v) => v.nombre === nombre)?.tipo ?? "";
}

/** @returns lo mismo que `crearAyudante`, de js/completar.js */
export function crearAyudanteDeShader(ruta = "") {
  /** Dónde empieza cada cosa que se crea en el shader: [{ nombre, i, fondo, funcion }]. `fondo`: dentro de cuántas llaves. */
  function declaradas(texto) {
    const limpio = limpiar(texto).replace(/"[^"\n]*"/g, (t) => " ".repeat(t.length));
    const lista = [...limpio.matchAll(new RegExp(`(?:\\b(?:${TIPO}|struct)\\s*(?:\\[[^\\]]*\\])?\\s+|#define\\s+)(${NOMBRE})(\\s*\\()?`, "gu"))]
      .map((m) => ({ nombre: m[1], i: m.index + m[0].length - m[1].length - (m[2]?.length ?? 0), funcion: Boolean(m[2]) && m[0][0] !== "#" }));
    let fondo = 0;
    let parentesis = 0;
    let n = 0;
    for (let i = 0; i < limpio.length && n < lista.length; i++) {
      if (limpio[i] === "{") fondo++;
      if (limpio[i] === "}") fondo--;
      if (limpio[i] === "(") parentesis++;
      if (limpio[i] === ")") parentesis--;
      if (i === lista[n].i) Object.assign(lista[n++], { fondo, dato: parentesis > 0 });
    }
    return lista;
  }
  const lugar = (texto, { nombre, i }) => {
    const antes = texto.slice(0, i).split("\n");
    return { ruta, nombre, linea: antes.length - 1, columna: antes.at(-1).length, largo: nombre.length };
  };

  /** Dónde se crea lo que hay en el cursor. */
  function hallar(texto, cursor) {
    const linea = texto.slice(texto.slice(0, cursor).lastIndexOf("\n") + 1, cursor);
    const inicio = cursor - texto.slice(0, cursor).match(/[\p{L}\p{N}_]*$/u)[0].length;
    const nombre = texto.slice(inicio).match(new RegExp(`^${NOMBRE}`, "u"))?.[0];
    if (!nombre || dentroDeTexto(linea) || texto[inicio - 1] === ".") return null;
    const lista = declaradas(texto);
    const esta = lista.findLastIndex((d) => d.funcion && !d.fondo && d.i <= inicio); // La función en la que está el cursor.
    const hallada = lista.slice(esta + 1).findLast((d) => d.nombre === nombre && (d.fondo || d.dato) && d.i <= inicio)
      ?? lista.find((d) => d.nombre === nombre && !d.fondo && !d.dato);
    return hallada && { ...hallada, aqui: hallada.i === inicio };
  }

  return {
    hereda: () => false,
    indice: (texto) => declaradas(texto).filter((d) => d.funcion && !d.fondo).map((d) => lugar(texto, d)),

    definicion(texto, cursor) {
      const hallada = hallar(texto, cursor);
      return hallada && !hallada.aqui ? lugar(texto, hallada) : null;
    },

    /** Como el de js/completar.js. `clase` es "uniform" o "local". */
    simbolo(texto, cursor) {
      const hallada = hallar(texto, cursor);
      if (!hallada) return { ajeno: true };
      const uniforme = !hallada.fondo && /\buniform\b[^;{}]*$/.test(limpiar(texto).slice(0, hallada.i));
      return { clase: uniforme ? "uniform" : "local", ...lugar(texto, hallada),
        deGodot: hallada.funcion && !hallada.fondo && Object.values(S.modos).some((m) => hallada.nombre in m.partes) };
    },
    ocupado: (texto, _, nombre) => declaradas(texto).some((d) => d.nombre === nombre),

    sugerir(texto, cursor, sangria = "    ") {
      const linea = texto.slice(texto.lastIndexOf("\n", cursor - 1) + 1, cursor);
      if (dentroDeTexto(linea) || /\/\*(?:(?!\*\/)[^])*$/.test(texto.slice(0, cursor))) return null;
      const siguiente = texto[cursor] ?? "";
      const listo = (prefijo, lista) => ({ desde: cursor - prefijo.length, lista: elegir(prefijo, lista, { siguiente, habituales: HABITUALES }) });
      const palabras = (lista, clase = "palabra") => lista.map((n, i) => cosa(n, clase, "", i / 10));
      const escrito = linea.match(/[\p{L}\p{N}_]*$/u)[0];
      const previo = linea.slice(0, linea.length - escrito.length);
      const ambito = mirar(texto, cursor);
      if (/^\s*shader_type\s+$/.test(previo)) return listo(escrito, palabras(Object.keys(S.modos)));
      const [, cual] = previo.match(/^\s*(render|stencil)_mode\s[\w\s,]*$/) ?? [];
      if (cual) return listo(escrito, palabras((ambito.modo?.[cual] ?? []).filter((m) => !new RegExp(`\\b${m}\\b`).test(previo))));
      if (/^\s*(?:instance\s+)?uniform\b[^:=]*:[^=]*$/.test(previo)) {
        const conTextura = /\w*sampler/.test(previo);
        const suyas = S.pistas.filter((p) => p === "source_color" || p.startsWith("no_") || conTextura === !/^(hint_(range|enum)|instance_index)$/.test(p));
        return listo(escrito, suyas.map((n, i) => (/^hint_(range|enum)$/.test(n) ? cosa(n, "palabra", "", i / 10, { insertar: `${n}()`, inicio: n.length + 1 }) : cosa(n, "palabra", "", i / 10))));
      }
      if (previo.endsWith(".")) return /[\d.]\.$/.test(previo) && !/[\p{L}_]\d*\.$/u.test(previo) ? null : listo(escrito, partesDe(tipoFinal(previo.slice(0, -1), ambito)));
      if (!escrito || /^\d/.test(escrito)) return null;
      if (!ambito.dentro && /^\s*void\s+$/.test(previo)) {
        return listo(escrito, Object.keys(ambito.modo?.partes ?? {}).filter((n) => !ambito.suyas.some((f) => f.nombre === n)).map((n) =>
          cosa(n, "funcion", "", 0, siguiente === "(" ? {} : { insertar: `${n}() {\n${sangria}\n}`, inicio: n.length + 5 + sangria.length })));
      }
      if (new RegExp(`\\b${TIPO}\\s*(?:\\[[^\\]]*\\])?\\s+$`).test(previo)) return null; // Se está poniendo un nombre nuevo.
      const tipos = S.tipos.map((n, i) => cosa(n, "tipo", "", 1 + i / 20));
      if (!ambito.dentro) return listo(escrito, [...palabras(S.palabras), ...tipos, ...(/=/.test(previo) ? ambito.globales : [])]);
      return listo(escrito, [...ambito.locales, ...ambito.globales, ...ambito.suyas.filter((f) => !ambito.modo?.partes[f.nombre]), ...deGodot(ambito),
        ...funcionesDe(ambito), ...tipos, ...palabras([...S.control, "true", "false", "const"])]);
    },

    documentacion(texto, cursor) {
      const fin = cursor + texto.slice(cursor).match(/^[\p{L}\p{N}_]*/u)[0].length;
      const nombre = texto.slice(0, fin).match(/[\p{L}\p{N}_]*$/u)[0];
      if (S.funciones[nombre]) return { titulo: nombre, pagina: `${REFERENCIA}shader_functions.html#shader-func-${nombre.toLowerCase()}` };
      if ([...S.tipos, ...S.palabras, ...S.pistas, ...S.control].includes(nombre)) return { titulo: "El lenguaje de shaders", pagina: `${REFERENCIA}shading_language.html` };
      const tipo = tipoDe(texto);
      return PAGINAS[tipo] ? { titulo: `Shaders ${tipo}`, pagina: `${REFERENCIA}${PAGINAS[tipo]}.html` }
        : { titulo: "Shaders", pagina: "tutorials/shaders/introduction_to_shaders.html" };
    },

    firma(texto, cursor) {
      const antes = limpiar(texto.slice(0, cursor));
      let fondo = 0;
      let indice = 0;
      let i = antes.length - 1;
      for (; i >= 0 && !/[;{}]/.test(antes[i]); i--) {
        if (/[)\]]/.test(antes[i])) fondo++;
        else if (/[([]/.test(antes[i])) { if (!fondo) break; fondo--; }
        else if (antes[i] === "," && !fondo) indice++;
      }
      if (antes[i] !== "(") return null;
      const nombre = antes.slice(0, i).match(/[\p{L}\p{N}_]*$/u)[0];
      if (!nombre || new RegExp(`\\b${TIPO}\\s+$`).test(antes.slice(0, i - nombre.length))) return null; // Es donde se crea.
      const ambito = mirar(texto, cursor);
      const [, , n] = nombre.match(/^([iub]?vec)([234])$/) ?? [];
      if (n) return { nombre, datos: separar(CONSTRUIR[n]), indice, tipo: "" };
      const formas = S.funciones[nombre] ?? [...ambito.suyas, ...funcionesDe(ambito)].filter((f) => f.nombre === nombre).map((f) => [f.datos, f.tipo]);
      const [datos, tipo] = formas.find(([d]) => separar(d).length > indice) ?? formas.at(-1) ?? [];
      return datos ? { nombre, datos: separar(datos), indice, tipo } : null;
    },
  };
}
