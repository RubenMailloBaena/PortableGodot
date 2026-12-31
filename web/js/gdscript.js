// Lo que hay que saber de GDScript para colorearlo y ayudar a escribirlo.

/** Un script sin comentarios y con los textos vacíos, para buscar en él sin confundirse. */
export const limpiar = (codigo) => codigo.replace(/("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|#.*$/gm, (_, texto) => (texto ? '""' : ""));

/** Las funciones que ocupan varias líneas: [{ linea, desde, hasta }]. Su cabecera va de `linea` a `desde`, y su interior acaba en `hasta`. */
export function bloques(codigo) {
  const crudas = codigo.split("\n");
  const lineas = limpiar(codigo).split("\n");
  const sangria = (l) => l.match(/^\s*/)[0].length;
  return lineas.flatMap((texto, linea) => {
    if (!/^\s*(?:@\w+(?:\([^)]*\))?\s+)*(?:static\s+)?func\s/.test(texto)) return [];
    let desde = linea;
    for (let abiertos = 0; desde < lineas.length; desde++) {
      for (const c of lineas[desde]) abiertos += c === "(" ? 1 : c === ")" ? -1 : 0;
      if (abiertos <= 0) break;
    }
    if (!/:\s*$/.test(lineas[desde] ?? "")) return [];
    let hasta = desde;
    for (let i = desde + 1; i < lineas.length && !(lineas[i].trim() && sangria(lineas[i]) <= sangria(texto)); i++) {
      if (crudas[i].trim() && sangria(crudas[i]) > sangria(texto)) hasta = i;
    }
    return hasta > desde ? [{ linea, desde, hasta }] : [];
  });
}

/** Con qué se sangra un script: espacios o un tabulador. */
export const sangriaDe = (codigo) =>
  codigo.match(/:[^\S\n]*(?:#.*)?\n(?:[^\S\n]*(?:#.*)?\n)*([ \t]+)\S/)?.[1] ?? "    ";

/** ¿Lo que hay justo después de este trozo de línea está dentro de un texto o de un comentario? */
export const dentroDeTexto = (trozo) => /["'#]/.test(trozo.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, ""));

/** Separa por comas, sin contar las que estén dentro de (), [] o {}. */
export function separar(texto) {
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

// ---------- Lo que se enseña en Vista (js/carteles.js) ----------

export const MARCA = "#vista";
/** Dónde está la marca en un comentario, o -1. */
export const marcaEn = (comentario) => comentario.search(/#vista(?![\p{L}\p{N}_])/u);
/** ¿Hay en esta línea una variable con @export? La anotación puede estar en la de antes. */
export const llevaExport = (linea, anterior = "") => /^\s*(@export.*\s)?var\s/.test(linea) && (/^\s*@export/.test(linea) || /^\s*@export(?!.*\bvar\s)/.test(anterior));

// ---------- Colores ----------

const conjunto = (texto) => new Set(texto.split(" "));
export const CONTROL = conjunto("break continue elif else for if match pass return when while");
export const PALABRAS = conjunto("and as assert await breakpoint class class_name const enum extends false func in INF is NAN not null or PI " +
  "preload self signal static super TAU true var void");
const BASICOS = conjunto("bool int float AABB Array Basis Callable Color Dictionary NodePath PackedByteArray PackedColorArray " +
  "PackedFloat32Array PackedFloat64Array PackedInt32Array PackedInt64Array PackedStringArray PackedVector2Array PackedVector3Array " +
  "PackedVector4Array Plane Projection Quaternion RID Rect2 Rect2i Signal String StringName Transform2D Transform3D Variant " +
  "Vector2 Vector2i Vector3 Vector3i Vector4 Vector4i");
const GLOBALES = conjunto("abs absf absi acos acosh angle_difference asin asinh atan atan2 atanh bezier_derivative " +
  "bezier_interpolate bytes_to_var bytes_to_var_with_objects ceil ceilf ceili char clamp clampf clampi convert cos cosh " +
  "cubic_interpolate cubic_interpolate_angle cubic_interpolate_angle_in_time cubic_interpolate_in_time db_to_linear deg_to_rad " +
  "dict_to_inst ease error_string exp floor floorf floori fmod fposmod get_stack hash inst_to_dict instance_from_id inverse_lerp " +
  "is_equal_approx is_finite is_inf is_instance_id_valid is_instance_of is_instance_valid is_nan is_same is_zero_approx len lerp " +
  "lerp_angle lerpf linear_to_db load log max maxf maxi min minf mini move_toward nearest_po2 ord pingpong posmod pow print " +
  "print_debug print_rich print_stack print_verbose printerr printraw prints printt push_error push_warning rad_to_deg " +
  "rand_from_seed randf randf_range randfn randi randi_range randomize range remap rid_allocate_id rid_from_int64 rotate_toward " +
  "round roundf roundi seed sign signf signi sin sinh smoothstep snapped snappedf snappedi sqrt step_decimals str str_to_var tan " +
  "tanh type_convert type_exists type_string typeof var_to_bytes var_to_bytes_with_objects var_to_str weakref wrap wrapf wrapi");

const TROZOS = new RegExp([
  "(?<comentario>#.*)",
  "(?<texto>[&^r]?(?:\"\"\"|'''|\"|'))",
  "(?<anotacion>@[\\p{L}_][\\p{L}\\p{N}_]*)",
  "(?<nodo>\\$(?:\"[^\"]*\"?|%?[\\p{L}_][\\p{L}\\p{N}_]*(?:/%?[\\p{L}_][\\p{L}\\p{N}_]*)*/?)?|%[\\p{L}_][\\p{L}\\p{N}_]*)",
  "(?<numero>0[xX][\\da-fA-F_]+|0[bB][01_]+|(?:\\d[\\d_]*(?:\\.[\\d_]*)?|\\.\\d[\\d_]*)(?:[eE][+-]?\\d+)?)",
  "(?<nombre>[\\p{L}_][\\p{L}\\p{N}_]*)",
  "(?<espacio>\\s+)",
  "(?<signo>[^])",
].join("|"), "uy");

const escapar = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const pintar = (clase, texto) => (clase ? `<span class="${clase}">${escapar(texto)}</span>` : escapar(texto));

/** Dónde acaba un texto que empieza antes de `desde`, o -1 si sigue en la línea siguiente. */
function finDeTexto(linea, desde, comillas) {
  for (let i = desde; i < linea.length; i++) {
    if (linea[i] === "\\") i++;
    else if (linea.startsWith(comillas, i)) return i + comillas.length;
  }
  return -1;
}

/**
 * Colorea un script. Devuelve el HTML de cada línea.
 * @param {string[]} lineas
 * @param {Set<string>} propias clases del proyecto (class_name)
 */
export function colorear(lineas, propias = new Set()) {
  const internas = new Set(lineas.map((l) => l.match(/^\s*(?:class|enum|class_name)\s+([\p{L}_][\p{L}\p{N}_]*)/u)?.[1]));
  let abierto = ""; // Las tres comillas de un texto que ocupa varias líneas.
  return lineas.map((linea, numero) => {
    let html = "";
    let i = 0;
    if (abierto) {
      const fin = finDeTexto(linea, 0, abierto);
      if (fin < 0) return pintar("g-texto", linea);
      html = pintar("g-texto", linea.slice(0, fin));
      i = fin;
      abierto = "";
    }
    let previo = ""; // El trozo anterior, sin contar espacios.
    while (i < linea.length) {
      TROZOS.lastIndex = i;
      const { 0: trozo, groups: g } = TROZOS.exec(linea);
      let clase = "";
      let largo = trozo.length;
      if (g.comentario) clase = trozo.startsWith("##") ? "g-doc" : "g-comentario";
      else if (g.texto) {
        const comillas = trozo.replace(/^[&^r]/, "");
        const fin = finDeTexto(linea, i + trozo.length, comillas);
        if (fin < 0 && comillas.length === 3) abierto = comillas;
        largo = (fin < 0 ? linea.length : fin) - i;
        clase = { "&": "g-nombre-texto", "^": "g-ruta" }[trozo[0]] ?? "g-texto";
      } else if (g.anotacion) clase = "g-anotacion";
      else if (g.nodo) {
        // "a % b" es el resto de una división; "%Nodo", un nodo con nombre único.
        if (trozo[0] === "%" && /[\p{L}\p{N}_)\]"'}]$/u.test(previo) && !PALABRAS.has(previo) && !CONTROL.has(previo)) {
          largo = 1;
          clase = "g-signo";
        } else clase = "g-nodo";
      } else if (g.numero) clase = "g-numero";
      else if (g.nombre) clase = claseDeNombre(trozo, previo, linea.slice(i + largo), propias, internas);
      else if (g.signo) clase = "g-signo";
      const pieza = linea.slice(i, i + largo);
      const marca = g.comentario && llevaExport(linea, lineas[numero - 1]) ? marcaEn(pieza) : -1; // Enseña la variable en Vista: no es un comentario más.
      html += marca < 0 ? pintar(clase, pieza) : pintar(clase, pieza.slice(0, marca)) + pintar("g-vista", MARCA) + pintar(clase, pieza.slice(marca + MARCA.length));
      if (!g.espacio) previo = pieza;
      i += largo;
    }
    return html;
  });
}

function claseDeNombre(nombre, previo, resto, propias, internas) {
  const llamada = /^\s*\(/.test(resto);
  if (previo === ".") return llamada ? "g-funcion" : "g-miembro";
  if (previo === "func") return "g-definicion";
  if (CONTROL.has(nombre)) return "g-control";
  if (PALABRAS.has(nombre)) return "g-palabra";
  if (BASICOS.has(nombre)) return "g-basico";
  if (propias.has(nombre) || internas.has(nombre)) return "g-propio";
  if (llamada && GLOBALES.has(nombre)) return "g-global";
  // Las clases de Godot se escriben así: Node2D, Input. Las constantes, todo en mayúsculas.
  if (/^[A-Z]/.test(nombre) && /[a-z]/.test(nombre) || /^(OS|JSON|IP|AABB)$/.test(nombre)) return "g-clase";
  return llamada ? "g-funcion" : "";
}

/** Cómo se escribe este lenguaje, para js/editor.js. */
export const GDSCRIPT = { colorear, dentroDeTexto, limpiar, sangriaDe, bloques, comentario: /#/, marca: "#",
  comunes: (nombre) => CONTROL.has(nombre) || PALABRAS.has(nombre) || /^(bool|int|float)$/.test(nombre),
  simbolos: ["()", ":", "=", ".", '""', "_", ",", "$", "[]", "{}", "#", "+", "-", "*", "/", "<", ">", "!", "%", "@", "->", ":=", "==", "+="] };
