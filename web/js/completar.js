// El autocompletado: qué se puede escribir donde está el cursor. No sabe nada de la interfaz.
//
// Los tipos son textos: "=enum:A,B", una enumeración con sus valores; "Node2D" es un nodo de esa clase; "=Node2D", la propia clase (para sus constantes y new());
// "res:enemigo.gd", algo que lleva ese script; "escena:bala.tscn", esa escena cargada; y "", no se sabe.
import { accionesDe, DE_GODOT } from "./acciones.js";
import { abrirEscena, escenasDe, guionesDe } from "./archivos.js";
import { animacionesDe, rutaEntre } from "./animaciones.js";
import { leerAutoload } from "./autoload.js";
import { leerDatos } from "./clases.js";
import { recorrer } from "./escena.js";
import { leerAnimaciones } from "./fotogramas.js";
import { gruposEn } from "./grupos.js";
import { CONTROL, dentroDeTexto, limpiar, llevaExport, MARCA, PALABRAS, separar } from "./gdscript.js";
import { tipoDeRecurso } from "./propios.js";
import { tipoDe as tipoDeArchivo } from "./recursos.js";
import { guionDe } from "./senales.js";

const NOMBRE = "[\\p{L}_][\\p{L}\\p{N}_]*";
const MAXIMO = 40; // Sugerencias.

let G = null; // Lo que sabe de Godot: datos/autocompletado.json (herramientas/generar_autocompletado.py).
export const cargarDatos = async () => {
  if (G) return;
  const datos = await leerDatos("datos/autocompletado.json");
  for (const tabla of [datos.clases, datos.basicos]) Object.setPrototypeOf(tabla, null); // "constructor" no es una clase de Godot.
  G = datos;
};

const FUNCIONES_PROPIAS = ["range(n: int)Array[int]", "preload(ruta: String)Resource", "load(ruta: String)Resource", "len(var: Variant)int",
  "is_instance_of(value: Variant, type: Variant)bool", "char(code: int)String", "ord(char: String)int", "print_debug(...)", "print_stack()"];
const ANOTACIONES = ["export", "onready", "export_range()", "export_enum()", "export_file()", "export_multiline", "export_group()",
  "export_subgroup()", "export_category()", "export_color_no_alpha", "export_node_path()", "export_flags()", "export_dir",
  "export_placeholder()", "export_storage", "export_tool_button()", "tool", "icon()", "static_unload", "abstract", "rpc()", "warning_ignore()"];
// Lo que más se usa en un juego sale antes.
const HABITUALES = new Set(("position global_position rotation rotation_degrees scale velocity visible modulate text texture name delta " +
  "move_and_slide queue_free add_child get_node get_tree get_parent get_children create_tween create_timer tween_property timeout " +
  "is_on_floor is_action_pressed is_action_just_pressed get_axis get_vector get_viewport_rect get_global_mouse_position emit connect " +
  "instantiate play stop start append size normalized length distance_to direction_to lerp move_toward clamp randf_range randi_range " +
  "print return pass func extends var const signal await self true false null while match elif else Input Vector2 Vector3 Color Node2D Node3D " +
  "CharacterBody2D Area2D Sprite2D Label Timer PackedScene InputEvent float int bool String Array Dictionary add_to_group is_in_group ZERO ONE " +
  "RED GREEN BLUE WHITE BLACK YELLOW ORANGE UP DOWN LEFT RIGHT FORWARD body_entered area_entered pressed input_event " +
  "change_scene_to_file reload_current_scene quit x y z").split(" "));

// ---------- Lo que tiene cada tipo ----------

const FIRMA = /^([^(]+)\((.*)\)([^)]*)$/;
function funcion(texto, nivel, extra) {
  const [, nombre, datos, tipo] = texto.match(FIRMA);
  return { nombre, clase: "funcion", datos, tipo, nivel, ...extra };
}
const propiedad = (texto, nivel) => {
  const i = texto.indexOf(":");
  return { nombre: texto.slice(0, i), clase: "propiedad", tipo: texto.slice(i + 1), nivel };
};
const constante = (nombre, nivel, tipo = "int") => ({ nombre, clase: "constante", tipo, nivel });

const hechas = new Map(); // Las del motor no cambian.
function delMotor(clase, propia) {
  const clave = (propia ? "=" : "") + clase;
  if (hechas.has(clave)) return hechas.get(clave);
  const lista = [];
  const basico = G.basicos[clase];
  if (basico) {
    lista.push(...(basico.m ?? []).map((m) => propiedad(m, 0)), ...(basico.f ?? []).map((f) => funcion(f, 0)));
    const suyas = [...(basico.c ?? []).map((c) => ({ ...propiedad(c, 0), clase: "constante" })),
      ...(basico.e ?? []).map((f) => funcion(f, 0))];
    hechas.set(clave, propia ? suyas : lista);
    return hechas.get(clave);
  }
  let nivel = 0;
  for (let c = clase; G.clases[c]; c = G.clases[c].p, nivel++) {
    const d = G.clases[c];
    const deClase = [...(d.c ?? []).map((n) => constante(n, nivel)), ...(d.n ?? []).map((n) => ({ nombre: n, clase: "tipo", tipo: "", nivel })),
      ...(d.e ?? []).map((f) => funcion(f, nivel))];
    if (!propia) {
      lista.push(...(d.m ?? []).map((m) => propiedad(m, nivel)), ...(d.f ?? []).map((f) => funcion(f, nivel)),
        ...(d.s ?? []).map((s) => ({ ...funcion(s, nivel), clase: "senal", tipo: "Signal" })));
    }
    lista.push(...deClase);
  }
  if (propia && G.clases[clase]?.i) lista.unshift({ nombre: "new", clase: "funcion", datos: "", tipo: clase, nivel: 0 });
  hechas.set(clave, lista);
  return lista;
}

/** Las funciones de Godot que tiene una clase: [{ nombre, datos: "de: int, a: int = 1" }], o null si aún no se han cargado (`cargarDatos`). */
export const funcionesDeGodot = (clase) => G && delMotor(clase).filter((m) => m.clase === "funcion" && !m.nombre.startsWith("_"));

const VARIABLE = new RegExp(`^(?:@\\w+(?:\\([^)]*\\))?\\s+)*(static\\s+)?(var|const)\\s+(${NOMBRE})\\s*(.*)$`, "u");
const CABECERA = new RegExp(`^(?:@\\w+(?:\\([^)]*\\))?\\s+)*(static\\s+)?func\\s+(${NOMBRE})\\s*\\((.*)\\)\\s*(?:->\\s*([\\w.\\[\\], ]+?))?\\s*:`, "u");

/** Lo que hay tras el nombre de una variable: su tipo o, si no lo dice, el valor del que se deduce. */
function declaracion(resto) {
  const dicho = resto.match(/^:\s*([\p{L}_][\p{L}\p{N}_.]*(?:\[[^\]]*\])?)/u);
  if (dicho) return { tipo: dicho[1] };
  return { valor: resto.match(/^:?=\s*(.+?)\s*:?$/)?.[1] ?? "" };
}
const datoDe = (texto) => {
  const [, nombre, resto] = texto.trim().match(new RegExp(`^(${NOMBRE})\\s*(.*)$`, "u")) ?? [];
  return nombre && { nombre, clase: "local", nivel: 0, ...declaracion(resto) };
};

const leidos = new Map(); // Ruta → { texto, guion }
/** Qué declara un script: { base, nombre, miembros }. Cada miembro lleva la línea en la que está. */
function leerGuion(archivos, ruta) {
  const texto = archivos[ruta];
  if (leidos.get(ruta)?.texto === texto) return leidos.get(ruta).guion;
  const guion = { base: "RefCounted", nombre: null, miembros: [] };
  const originales = texto.split("\n");
  const lineas = limpiar(texto).split("\n");
  for (const [i, linea] of lineas.entries()) {
    if (!linea || /^\s/.test(linea)) continue;
    let m;
    if ((m = linea.match(VARIABLE))) {
      const [, , , , resto] = originales[i].match(VARIABLE) ?? m;
      guion.miembros.push({ linea: i, nombre: m[3], clase: m[2] === "const" ? "constante" : "propiedad", nivel: 0, estatico: Boolean(m[1]) || m[2] === "const",
        ...declaracion(resto.replace(/\s+#[^"']*$/, "")) });
    } else if ((m = linea.match(CABECERA))) {
      guion.miembros.push({ linea: i, nombre: m[2], clase: "funcion", datos: originales[i].match(CABECERA)?.[3] ?? m[3], tipo: m[4]?.replace("void", "") ?? "", nivel: 0, estatico: Boolean(m[1]) });
    } else if ((m = linea.match(new RegExp(`^signal\\s+(${NOMBRE})\\s*(?:\\((.*)\\))?`, "u")))) {
      guion.miembros.push({ linea: i, nombre: m[1], clase: "senal", datos: m[2] ?? "", tipo: "Signal", nivel: 0 });
    } else if ((m = linea.match(new RegExp(`^enum\\s*(${NOMBRE})?\\s*\\{?`, "u")))) {
      const dentro = lineas.slice(i).join(" ").match(/\{([^}]*)\}?/)?.[1] ?? "";
      const valores = dentro.split(",").map((v) => v.trim().split(/[\s=]/)[0]).filter(Boolean);
      if (m[1]) guion.miembros.push({ linea: i, nombre: m[1], clase: "tipo", tipo: "", nivel: 0, estatico: true, valores });
      else guion.miembros.push(...valores.map((v) => ({ ...constante(v, 0), linea: i, suelto: true, estatico: true })));
    } else if ((m = linea.match(new RegExp(`^class\\s+(${NOMBRE})`, "u")))) {
      guion.miembros.push({ linea: i, nombre: m[1], clase: "tipo", tipo: "", nivel: 0, estatico: true });
    }
    guion.nombre = linea.match(/^class_name\s+([\p{L}\p{N}_]+)/u)?.[1] ?? guion.nombre;
    guion.base = originales[i].match(/^(?:class_name\s+\S+\s+)?extends\s+(?:"res:\/\/([^"]+)"|([\p{L}\p{N}_]+))/u)?.slice(1).find(Boolean) ?? guion.base;
  }
  leidos.set(ruta, { texto, guion });
  return guion;
}

const escenas = new Map(); // Ruta → { texto, raiz }
function leerEscena(archivos, ruta) {
  if (escenas.get(ruta)?.texto !== archivos[ruta]) {
    let raiz = null;
    try { raiz = abrirEscena(archivos, ruta); } catch { /* a esa escena le falta algo: no sugiere nada */ }
    escenas.set(ruta, { texto: archivos[ruta], raiz });
  }
  return escenas.get(ruta).raiz;
}

// ---------- Dónde está escrito cada nombre ----------

const DECLARA = "\\b(?:var|const|func|signal|enum|class|class_name|for)\\s+";
const EN_DATOS = "\\bfunc\\b.*?[(,]\\s*";

/** Busca un nombre desde una línea: { linea, columna, largo }. @param {string} tras lo que tiene que llevar delante */
function localizar(codigo, desde, nombre, tras = "") {
  const patron = new RegExp(`${tras}(?<![\\p{L}\\p{N}_])${nombre}(?![\\p{L}\\p{N}_])`, "u");
  const lineas = codigo.split("\n");
  for (let linea = desde; linea < lineas.length; linea++) {
    const m = lineas[linea].match(patron);
    const columna = m && m.index + m[0].length - nombre.length;
    if (m && !dentroDeTexto(lineas[linea].slice(0, columna))) return { linea, columna, largo: nombre.length };
  }
  return null;
}

/** Las funciones de un script, en su orden: [{ nombre, linea, columna, largo }]. Las de una clase interior llevan su nombre delante. */
export function indiceDe(codigo) {
  const limpias = limpiar(codigo).split("\n");
  const lista = [];
  const clases = []; // Las que contienen a la línea: [sangría, nombre].
  for (const [linea, texto] of limpias.entries()) {
    if (!texto.trim()) continue;
    const sangria = texto.match(/^\s*/)[0].length;
    while (clases.length && clases.at(-1)[0] >= sangria) clases.pop();
    const clase = texto.match(new RegExp(`^\\s*class\\s+(${NOMBRE})`, "u"))?.[1];
    if (clase) clases.push([sangria, clase]);
    const nombre = texto.match(new RegExp(`^\\s*(?:@\\w+(?:\\([^)]*\\))?\\s+)*(?:static\\s+)?func\\s+(${NOMBRE})`, "u"))?.[1];
    if (nombre) lista.push({ nombre: [...clases.map((c) => c[1]), nombre].join("."), ...localizar(codigo, linea, nombre, DECLARA) });
  }
  return lista;
}

// ---------- Documentación ----------

const ancla = (...partes) => partes.join("-").toLowerCase().replace(/[^a-z0-9]+/g, "-");
/** La página de una clase, o de algo suyo: { titulo, pagina }. */
const paginaDe = (clase, nombre = "", tipo = "") => ({
  titulo: nombre ? `${clase.replace(/^@.*/, "")}.${nombre}`.replace(/^\./, "") : clase,
  pagina: `classes/class_${clase.toLowerCase()}.html${tipo ? `#${ancla("class", clase.replace("@", ""), tipo, nombre.replace(/^_/, ""))}` : ""}`,
});
export const paginaDeClase = (clase) => paginaDe(clase);

/** ¿Es ya el nombre de una clase, un tipo o una constante de Godot? Hay que haber llamado a `cargarDatos`. */
export const existeEnGodot = (nombre) => Boolean(G.clases[nombre] || G.basicos[nombre]) || G.unicos.includes(nombre) || G.constantes.includes(nombre)
  || CONTROL.has(nombre) || PALABRAS.has(nombre) || /^(bool|int|float)$/.test(nombre);

/** Dónde está explicado un miembro: en la clase o en una de las que hereda. */
function paginaDeMiembro(clase, nombre) {
  const esta = (lista, fin) => lista?.some((x) => x === nombre || x.startsWith(nombre + fin));
  for (let c = clase; c; c = G.clases[c]?.p) {
    const d = G.clases[c] ?? G.basicos[c] ?? {};
    const tipo = esta(d.f, "(") || esta(d.e, "(") ? "method" : esta(d.v, "(") ? "private-method" : esta(d.m, ":") ? "property"
      : esta(d.s, "(") ? "signal" : esta(d.c, ":") ? "constant" : "";
    if (tipo) return paginaDe(c, nombre, tipo);
    if (d.n?.includes(nombre)) return paginaDe(c);
  }
  return null;
}
const DEL_LENGUAJE = { if: "if-else-elif", elif: "if-else-elif", else: "if-else-elif", for: "for", while: "while", match: "match", func: "functions",
  return: "functions", var: "variables", const: "constants", enum: "enums", signal: "signals", await: "awaiting-signals-or-coroutines", class: "inner-classes",
  class_name: "classes", extends: "inheritance", super: "inheritance", self: "self", static: "static-functions", as: "casting", assert: "assert-keyword" };

/**
 * Prepara el autocompletado de un script.
 * @param {Object<string, string|Uint8Array>} archivos
 * @param {string} ruta
 */
export function crearAyudante(archivos, ruta) {
  const guiones = guionesDe(archivos);
  const conNombre = new Map(guiones.map((r) => [leerGuion(archivos, r).nombre, r]).filter(([n]) => n));
  const globales = new Map(leerAutoload(archivos["project.godot"]).filter((a) => a.global).map((a) => [a.nombre, a.ruta]));

  /** El tipo de un nombre escrito en el código. */
  const tipoEscrito = (t) => (conNombre.has(t) ? `res:${conNombre.get(t)}` : t ?? "");
  const tipoDeNodo = (nodo) => (guionDe(nodo) in archivos ? `res:${guionDe(nodo)}` : nodo.tipo);

  /** Los nodos que ve un script, desde el nodo que lo lleva: [{ ruta, nodo, unico }]. */
  const vistos = new Map();
  function nodosDe(guion) {
    if (vistos.has(guion)) return vistos.get(guion);
    const lista = new Map();
    for (const r of escenasDe(archivos)) {
      const raiz = leerEscena(archivos, r);
      if (!raiz) continue;
      const nodos = [...recorrer(raiz)].map((n) => n.nodo);
      for (const yo of nodos.filter((n) => n.script === guion)) {
        for (const nodo of nodos) {
          if (nodo === yo) continue;
          const camino = rutaEntre(raiz, yo, nodo);
          if (!lista.has(camino)) lista.set(camino, { ruta: camino, nodo, unico: nodo.props.unique_name_in_owner === "true" });
        }
      }
    }
    // Primero los hijos; al final, los que están por encima.
    const orden = [...lista.values()].sort((a, b) => a.ruta.startsWith("..") - b.ruta.startsWith(".."));
    vistos.set(guion, orden);
    return orden;
  }

  // ---------- Miembros ----------

  function miembrosDe(tipo) {
    if (!tipo) return [];
    const propia = tipo.startsWith("=");
    const sin = tipoEscrito(propia ? tipo.slice(1) : tipo);
    if (sin.startsWith("escena:")) return delMotor("PackedScene");
    if (!sin.startsWith("res:")) return delMotor(sin.replace(/\[.*/, ""), propia);
    const lista = [];
    let crear = null;
    const pasados = new Set();
    let r = sin.slice(4);
    let nivel = 0;
    for (; r in archivos && !pasados.has(r); nivel++) {
      pasados.add(r);
      const { miembros, base } = leerGuion(archivos, r);
      crear ??= miembros.find((m) => m.nombre === "_init");
      for (const m of miembros) if (!propia || m.estatico) lista.push({ ...m, nivel, de: r });
      r = conNombre.get(base) ?? base;
    }
    if (propia) lista.unshift({ nombre: "new", clase: "funcion", datos: crear?.datos ?? "", tipo: sin, nivel: 0 });
    return [...lista, ...delMotor(r, propia).filter((m) => !propia || m.nombre !== "new").map((m) => ({ ...m, nivel: m.nivel + nivel }))];
  }

  /** La clase de Godot de la que sale un script. */
  function claseBase(guion = ruta) {
    let r = guion;
    for (let n = 0; r in archivos && n < 20; n++) {
      const { base } = leerGuion(archivos, r);
      r = conNombre.get(base) ?? base;
    }
    return r;
  }

  // ---------- De qué tipo es una expresión ----------

  let profundidad = 0;
  /** @param {{ guion: string, locales: object[] }} ambito */
  function tipoDe(miembro, ambito) {
    if (!miembro) return "";
    if (miembro.valores) return `=enum:${miembro.valores}`;
    if (miembro.tipo !== undefined) return miembro.clase === "tipo" ? "" : tipoEscrito(miembro.tipo);
    return inferir(miembro.valor, miembro.de ? { guion: miembro.de, locales: [] } : ambito);
  }

  function inferir(expresion, ambito) {
    if (!expresion || profundidad > 8) return "";
    profundidad++;
    try {
      const s = expresion.trim().replace(/^(await\s+|[-+~]\s*)+/, "");
      if (/^(not\b|!)/.test(s)) return "bool";
      const { tipo, fin } = cadena(s, ambito);
      const resto = s.slice(fin).trim();
      if (!resto) return tipo;
      const como = resto.match(/^as\s+([\p{L}\p{N}_.]+)/u);
      if (como) return tipoEscrito(como[1]);
      if (/^if\b/.test(resto)) return tipo;
      if (/==|!=|[<>]|&&|\|\||\b(in|is|and|or)\b/.test(sinInterior(resto))) return "bool";
      if (tipo !== "int" && tipo !== "float") return tipo;
      const otro = inferir(resto.replace(/^[-+*/%&|^]+/, ""), ambito); // 2 * vector es un vector.
      return otro && otro !== "int" ? otro : tipo;
    } finally {
      profundidad--;
    }
  }

  const deLista = (tipo) => tipo.match(/^Array\[(.+)\]$/)?.[1] ?? G.basicos[tipo]?.x ?? "";

  /** Lee desde el principio algo como `$Nodo.funcion(1).propiedad`: { tipo, fin, miembro }. */
  function cadena(s, ambito) {
    let i = 0;
    let tipo = "";
    let miembro = null;
    const casa = (patron) => { const m = s.slice(i).match(patron); if (m) i += m[0].length; return m; };
    const grupo = () => { const desde = i; i = cierreDe(s, i); return s.slice(desde + 1, i - 1); };
    let m;
    if ((m = casa(/^\$(?:"([^"]*)"|([\p{L}\p{N}_/%]+))/u))) tipo = porRuta(m[1] ?? m[2], ambito);
    else if ((m = casa(new RegExp(`^%(${NOMBRE})`, "u")))) tipo = porRuta(`%${m[1]}`, ambito);
    else if ((m = casa(/^([&^r]?)(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/))) tipo = { "&": "StringName", "^": "NodePath" }[m[1]] ?? "String";
    else if ((m = casa(/^(?:0[xb][\da-f_]+|[\d_]*\.?\d[\d_]*\.?(?:e[-+]?\d+)?)/i))) tipo = /^0x/i.test(m[0]) || !/[.e]/i.test(m[0]) ? "int" : "float";
    else if (s[i] === "[") { grupo(); tipo = "Array"; }
    else if (s[i] === "{") { grupo(); tipo = "Dictionary"; }
    else if (s[i] === "(") tipo = inferir(grupo(), ambito);
    else if ((m = casa(new RegExp(`^${NOMBRE}`, "u")))) {
      const nombre = m[0];
      if (s[i] === "(") {
        const datos = grupo();
        ({ tipo, miembro } = llamada(nombre, datos, ambito));
      } else ({ tipo, miembro } = variable(nombre, ambito));
    } else return { tipo: "", fin: 0, miembro: null };
    for (;;) {
      if (s[i] === "[") {
        grupo();
        [tipo, miembro] = [tipoEscrito(deLista(tipo)), null];
      } else if ((m = casa(new RegExp(`^\\.(${NOMBRE})`, "u")))) {
        const [antes, nombre] = [tipo, m[1]];
        miembro = miembrosDe(antes).find((x) => x.nombre === nombre) ?? null;
        tipo = tipoDe(miembro, ambito);
        if (s[i] === "(") {
          const datos = grupo();
          if (antes.startsWith("escena:") && nombre === "instantiate") {
            const raiz = leerEscena(archivos, antes.slice(7));
            tipo = raiz ? tipoDeNodo(raiz) : "Node";
          } else if (/^get_node/.test(nombre)) tipo = porRuta(datos.match(/^["'](.*)["']$/)?.[1], ambito) || tipo;
          else if (/^(front|back|pick_random|pop_front|pop_back|pop_at|get|min|max)$/.test(nombre) && deLista(antes)) tipo = tipoEscrito(deLista(antes));
          else if (/^(duplicate|filter|slice)$/.test(nombre)) tipo = antes;
        } else if (miembro?.clase === "funcion") tipo = "Callable";
      } else return { tipo, fin: i, miembro };
    }
  }

  function porRuta(camino, { guion }) {
    if (!camino) return "";
    const n = nodosDe(guion).find((x) => (camino[0] === "%" ? x.unico && x.nodo.nombre === camino.slice(1) : x.ruta === camino));
    return n ? tipoDeNodo(n.nodo) : "Node";
  }

  function tipoDeTres(ruta) {
    const tipo = archivos[ruta]?.match(/^\[gd_resource type="(\w+)"/)?.[1] ?? "Resource";
    const guion = tipo === "Resource" && ruta in archivos && tipoDeRecurso(archivos, ruta);
    return guion in archivos ? `res:${guion}` : tipo;
  }

  function llamada(nombre, datos, ambito) {
    const texto = datos.match(/^["']res:\/\/(.*)["']$/)?.[1];
    if (/^(pre)?load$/.test(nombre)) {
      const tipo = !texto ? "Resource" : /\.tscn$/.test(texto) ? `escena:${texto}` : /\.gd$/.test(texto) ? `=res:${texto}`
        : /\.tres$/.test(texto) ? tipoDeTres(texto) : tipoDeArchivo(texto) ?? "Resource";
      return { tipo, miembro: null };
    }
    if (/^get_node/.test(nombre) && /^["']/.test(datos)) return { tipo: porRuta(datos.slice(1, -1), ambito), miembro: null };
    if (G.basicos[nombre]) return { tipo: nombre, miembro: null };
    const miembro = buscarFuncion(nombre, ambito);
    return { tipo: tipoDe(miembro, ambito), miembro };
  }
  const buscarFuncion = (nombre, { guion }) => miembrosDe(`res:${guion}`).find((m) => m.nombre === nombre && m.clase === "funcion")
    ?? [...G.funciones, ...FUNCIONES_PROPIAS].map((f) => f.startsWith(`${nombre}(`) && funcion(f, 0)).find(Boolean) ?? null;

  function variable(nombre, ambito) {
    if (nombre === "true" || nombre === "false") return { tipo: "bool", miembro: null };
    if (nombre === "self") return { tipo: `res:${ambito.guion}`, miembro: null };
    if (nombre === "super") return { tipo: tipoEscrito(leerGuion(archivos, ambito.guion).base), miembro: null };
    if (/^(PI|TAU|INF|NAN)$/.test(nombre)) return { tipo: "float", miembro: null };
    const local = ambito.locales.find((l) => l.nombre === nombre);
    // Una variable puede usar otra con su mismo nombre: solo valen las de más arriba.
    if (local) return { tipo: tipoDe(local, { ...ambito, locales: ambito.locales.slice(ambito.locales.indexOf(local) + 1) }), miembro: null };
    const miembro = miembrosDe(`res:${ambito.guion}`).find((m) => m.nombre === nombre);
    if (miembro) return { tipo: miembro.clase === "funcion" ? "Callable" : tipoDe(miembro, ambito), miembro };
    if (globales.has(nombre)) {
      const r = globales.get(nombre);
      const raiz = r.endsWith(".tscn") && r in archivos && leerEscena(archivos, r);
      return { tipo: raiz ? tipoDeNodo(raiz) : `res:${r}`, miembro: null };
    }
    if (G.unicos.includes(nombre)) return { tipo: nombre, miembro: null };
    if (G.clases[nombre] || G.basicos[nombre] || conNombre.has(nombre)) return { tipo: `=${nombre}`, miembro: null };
    return { tipo: "", miembro: null };
  }

  /** Las variables que existen en una línea: las más cercanas, primero. */
  function localesEn(lineas, n) {
    const locales = [];
    const sangria = (l) => l.match(/^\s*/)[0].length;
    let limite = sangria(lineas[n]) || Infinity;
    if (limite === Infinity) return locales;
    for (let i = n - 1; i >= 0; i--) {
      const linea = lineas[i];
      if (!linea.trim() || /^\s*#/.test(linea)) continue;
      const suya = sangria(linea);
      if (suya > limite) continue;
      const abre = suya < limite; // Esta línea contiene a las de dentro.
      limite = suya;
      const t = linea.trim().replace(/\s+#[^"']*$/, "");
      let m;
      if ((m = t.match(VARIABLE)) && suya) locales.push({ linea: i, nombre: m[3], clase: "local", nivel: 0, ...declaracion(m[4]) });
      if (abre && (m = t.match(new RegExp(`^for\\s+(${NOMBRE})\\s*(?::\\s*([\\w.]+)\\s*)?\\s+in\\s+(.+):`, "u")))) {
        locales.push({ linea: i, nombre: m[1], clase: "local", nivel: 0, ...(m[2] ? { tipo: m[2] } : { recorre: m[3] }) });
      }
      // Dentro de "if cuerpo is Enemigo:", es un Enemigo.
      if (abre && (m = t.match(new RegExp(`^(?:el)?if\\s.*?\\b(${NOMBRE})\\s+is\\s+(${NOMBRE})`, "u")))) locales.push({ nombre: m[1], clase: "local", nivel: 0, tipo: m[2] });
      if (abre && (m = t.match(new RegExp(`\\bfunc\\b\\s*(?:${NOMBRE})?\\s*\\((.*)\\)[^()]*:$`, "u")))) locales.push(...separar(m[1]).map(datoDe).filter(Boolean).map((d) => ({ ...d, linea: i, dato: true })));
      if (!suya) break;
    }
    return locales;
  }

  function ambitoEn(texto, cursor) {
    const antes = texto.slice(0, cursor).split("\n");
    const ambito = { guion: ruta, locales: [] };
    const crudas = localesEn(antes, antes.length - 1);
    // De más arriba a más abajo: cada una se puede apoyar en las anteriores.
    for (const l of crudas.reverse()) {
      if (l.recorre !== undefined) {
        const tipo = inferir(l.recorre, ambito);
        l.tipo = tipo === "int" ? "int" : tipoEscrito(deLista(tipo));
      }
      ambito.locales = [l, ...ambito.locales];
    }
    return ambito;
  }

  // ---------- Sugerencias ----------

  const palabra = (nombre) => ({ nombre, clase: "palabra", nivel: 2, tipo: "" });
  const comoTipo = (nombre, nivel) => ({ nombre, clase: "tipo", tipo: "", nivel });
  const tipos = () => [...["bool", "int", "float"].map((n) => comoTipo(n, 0)), ...[...conNombre.keys()].map((n) => comoTipo(n, 0)),
    ...Object.keys(G.basicos).map((n) => comoTipo(n, 2)), ...Object.keys(G.clases).map((n) => comoTipo(n, 5))];

  function delAmbito(ambito) {
    const lista = [...ambito.locales, ...miembrosDe(`res:${ruta}`), ...[...CONTROL, ...PALABRAS].map(palabra), ...tipos(),
      ...[...globales.keys()].map((n) => comoTipo(n, 0)), ...[...G.funciones, ...FUNCIONES_PROPIAS].map((f) => funcion(f, 2)),
      ...G.constantes.map((c) => constante(c, 8))];
    const puestos = new Set();
    return lista.filter((m) => !puestos.has(m.nombre) && puestos.add(m.nombre));
  }

  /** Si no se sabe el tipo, lo de los más corrientes. */
  const deCualquiera = () => {
    const puestos = new Set();
    return ["CharacterBody2D", "AnimatedSprite2D", "Label", "Timer", "Node3D", "String", "Array", "Dictionary", "Vector2"].flatMap((t) => delMotor(t))
      .filter((m) => !puestos.has(m.nombre) && puestos.add(m.nombre)).map((m) => ({ ...m, nivel: 3 }));
  };

  const nodos = (entre) => nodosDe(ruta).flatMap(({ ruta: camino, nodo, unico }) => {
    const simple = /^[\p{L}_][\p{L}\p{N}_/]*$/u.test(camino);
    const lista = [];
    if (entre || simple) lista.push({ nombre: camino, clase: "nodo", tipo: nodo.tipo, nivel: 0 });
    else lista.push({ nombre: camino, clase: "nodo", tipo: nodo.tipo, nivel: 1, insertar: `"${camino}"` });
    if (unico) lista.push({ nombre: `%${nodo.nombre}`, clase: "nodo", tipo: nodo.tipo, nivel: 0 });
    return lista;
  });
  const enTexto = (nombres) => nombres.map((nombre) => ({ nombre, clase: "texto", tipo: "", nivel: 0 }));

  function animacionesEn(antes, ambito) {
    const receptor = expresionFinal(antes);
    const camino = receptor.match(/^\$"?([^"]+)"?$/)?.[1] ?? receptor.match(/^%.+/)?.[0]
      ?? miembrosDe(`res:${ruta}`).find((m) => m.nombre === receptor)?.valor?.match(/^\$"?([^"]+)"?$/)?.[1];
    const nodo = nodosDe(ambito.guion).find((n) => n.ruta === camino || camino === `%${n.nodo.nombre}`)?.nodo;
    if (nodo?.tipo === "AnimationPlayer") return animacionesDe(nodo).map((a) => a.nombre);
    const fotogramas = nodo?.props.sprite_frames;
    return fotogramas?.props ? leerAnimaciones(fotogramas).map((a) => a.nombre) : [];
  }

  /** Lo que se puede escribir dentro de unas comillas: { prefijo, lista }, o null. */
  function dentroDeComillas(linea, ambito) {
    let m;
    if ((m = linea.match(/(?:\$|\b(?:get_node|get_node_or_null|has_node)\()"([^"]*)$/))) return { prefijo: m[1], lista: nodos(true) };
    if ((m = linea.match(/\b(?:preload|load|change_scene_to_file)\("([^"]*)$/))) {
      const rutas = Object.keys(archivos).filter((r) => /\.(tscn|gd|tres)$/.test(r) || tipoDeArchivo(r));
      return { prefijo: m[1], lista: enTexto(rutas.map((r) => `res://${r}`)) };
    }
    if ((m = linea.match(/\b(?:is_action\w*|get_action_\w+|action_\w+|get_axis|get_vector)\((?:[^()]*,\s*)?&?"([^"]*)$/))) {
      return { prefijo: m[1], lista: enTexto([...new Set([...accionesDe(archivos), ...DE_GODOT])]) };
    }
    if ((m = linea.match(GRUPO))) return { prefijo: m[1], lista: enTexto([...gruposEn(archivos).keys()]) };
    if ((m = linea.match(/^(.*)\.play(?:_backwards)?\(&?"([^"]*)$/))) return { prefijo: m[2], lista: enTexto(animacionesEn(m[1], ambito)) };
    return null;
  }

  /** Funciones que llama Godot, para escribirlas enteras tras "func". */
  function virtuales(sangria) {
    const puestas = new Set(leerGuion(archivos, ruta).miembros.map((m) => m.nombre));
    const lista = [];
    let nivel = 0;
    for (let c = claseBase(); G.clases[c]; c = G.clases[c].p, nivel++) {
      for (const f of G.clases[c].v ?? []) {
        const v = funcion(f, nivel);
        if (puestas.has(v.nombre) || !/^_(ready|process|physics_process|input|unhandled_input|draw|enter_tree|exit_tree|gui_input|integrate_forces|unhandled_key_input|input_event|mouse_enter|mouse_exit|pressed|toggled|get_minimum_size)$/.test(v.nombre)) continue;
        puestas.add(v.nombre);
        const cabecera = `${v.nombre}(${v.datos}) -> ${v.tipo || "void"}:\n${sangria}`;
        lista.push({ ...v, insertar: `${cabecera}pass`, inicio: cabecera.length, fin: cabecera.length + 4 });
      }
    }
    if (!puestas.has("_init")) lista.push({ nombre: "_init", clase: "funcion", datos: "", tipo: "", nivel: 9, insertar: `_init() -> void:\n${sangria}pass`, inicio: `_init() -> void:\n${sangria}`.length, fin: `_init() -> void:\n${sangria}pass`.length });
    return lista;
  }

  // ---------- Qué es cada nombre ----------

  /** El nombre que hay en una posición, lo que lleva delante en su línea y qué línea es. */
  function nombreEn(texto, cursor) {
    const inicio = texto.slice(0, cursor).lastIndexOf("\n") + 1;
    const hasta = texto.slice(inicio, cursor + texto.slice(cursor).match(/^[\p{L}\p{N}_]*/u)[0].length);
    const nombre = hasta.match(new RegExp(`${NOMBRE}$`, "u"))?.[0] ?? "";
    return { nombre, antes: hasta.slice(0, hasta.length - nombre.length), linea: texto.slice(0, inicio).split("\n").length - 1 };
  }

  const esVirtual = (clase, nombre) => {
    if (/^_(static_)?init$/.test(nombre)) return true;
    for (let c = clase; G.clases[c]; c = G.clases[c].p) if (G.clases[c].v?.some((f) => f.startsWith(`${nombre}(`))) return true;
    return false;
  };

  /** Algo que declara un script o uno de los que hereda. Undefined si no lo tiene ninguno. */
  function miembroDe(guion, nombre) {
    const suyos = miembrosDe(`res:${guion}`).filter((m) => m.nombre === nombre);
    const m = suyos.findLast((s) => s.de); // El de más arriba: los demás son el mismo, escrito otra vez.
    if (!m) return suyos.length ? { ajeno: true } : undefined;
    return { clase: m.clase, nombre, ruta: m.de, deGodot: suyos.some((s) => !s.de) || esVirtual(claseBase(guion), nombre),
      ...localizar(archivos[m.de], m.linea, nombre, m.suelto ? "" : DECLARA) };
  }
  const valorDe = (enumeracion, guion, nombre) => ({ clase: "valor", nombre, ruta: guion, ...localizar(archivos[guion], enumeracion.linea, nombre) });
  const claseDelProyecto = (nombre) => {
    const r = conNombre.get(nombre);
    return { clase: "clase", nombre, ruta: r, ...localizar(archivos[r], 0, nombre, "\\bclass_name\\s+") };
  };

  /** Algo que se crea dentro de una función, o de una clase interior. */
  function suelto(linea, nombre, tras) {
    const lineas = archivos[ruta].split("\n");
    const sangria = (l) => l.match(/^\s*/)[0].length;
    const fuera = lineas.slice(0, linea).findLast((l) => l.trim() && !/^\s*#/.test(l) && sangria(l) < sangria(lineas[linea]));
    return { clase: /^\s*class\s/.test(fuera ?? "") && tras === DECLARA ? "interior" : "local", nombre, ruta, ...localizar(archivos[ruta], linea, nombre, tras) };
  }

  /** ¿Va aquí el nombre de un dato, en la cabecera de una función? */
  function enParametros(antes) {
    const t = tapar(antes);
    const abre = [...t.matchAll(new RegExp(`\\bfunc\\b\\s*(?:${NOMBRE})?\\s*\\(`, "gu"))].at(-1);
    return Boolean(abre) && cierreDe(t, abre.index + abre[0].length - 1) === t.length && !t.endsWith(")") && /^$|,$|\.\.\.$/.test(sinInterior(t.slice(abre.index + abre[0].length)).trim());
  }

  /** Si lo que hay en una posición está entre llaves, lo que hay antes de la que se abre. Si no, null. */
  function llaveDe(texto, cursor) {
    const t = texto.slice(0, cursor).replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|#.*$/gm, (c) => " ".repeat(c.length));
    let fondo = 0;
    for (let i = t.length - 1; i >= 0; i--) {
      if (")]}".includes(t[i])) fondo++;
      else if ("([{".includes(t[i]) && fondo-- === 0) return t[i] === "{" ? t.slice(0, i) : null;
    }
    return null;
  }

  /** Qué significa un nombre escrito solo, sin un punto delante. */
  function plano(nombre, texto, cursor) {
    const { antes, linea } = nombreEn(texto, cursor);
    // Una función escrita en la misma línea: `lista.filter(func(e): return e.vivo)`.
    for (const m of tapar(antes).matchAll(/\bfunc\b\s*(?:[\p{L}_][\p{L}\p{N}_]*)?\s*\(/gu)) {
      const abre = m.index + m[0].length - 1;
      const cierra = cierreDe(antes, abre);
      if (cierra < antes.length && separar(antes.slice(abre + 1, cierra - 1)).some((d) => datoDe(d)?.nombre === nombre)) return suelto(linea, nombre, EN_DATOS);
    }
    if (/^\s|\bfunc\b/.test(antes) && new RegExp(`\\b(?:for|var)\\s+${nombre}\\b.*:`, "u").test(antes)) return suelto(linea, nombre, DECLARA); // `for i in 3: print(i)`
    const local = ambitoEn(texto, cursor).locales.find((l) => l.nombre === nombre && l.linea !== undefined);
    if (local) return suelto(local.linea, nombre, local.dato ? EN_DATOS : DECLARA);
    const mio = miembroDe(ruta, nombre);
    if (mio) return mio;
    if (conNombre.has(nombre)) return claseDelProyecto(nombre);
    if (globales.has(nombre)) return { ajeno: "autoload" };
    if (existeEnGodot(nombre) || [...G.funciones, ...FUNCIONES_PROPIAS].some((f) => f.startsWith(`${nombre}(`))) return { ajeno: true };
    return { duda: true, probable: true };
  }

  return {
    claseBase,
    hereda(clase) {
      for (let c = claseBase(); G.clases[c]; c = G.clases[c].p) if (c === clase) return true;
      return false;
    },

    /** Lo que se puede poner en el cursor: { desde, lista: [{ nombre, clase, tipo, insertar, inicio, fin }] }. */
    sugerir(texto, cursor, sangria = "    ") {
      const linea = texto.slice(texto.lastIndexOf("\n", cursor - 1) + 1, cursor);
      const siguiente = texto[cursor] ?? "";
      const ambito = ambitoEn(texto, cursor);
      const listo = (prefijo, lista, opciones = {}) => ({ desde: cursor - prefijo.length, lista: elegir(prefijo, lista, { siguiente, ...opciones }) });
      let m;
      if (dentroDeTexto(linea)) {
        const dentro = dentroDeComillas(linea, ambito);
        if (dentro) return listo(dentro.prefijo, dentro.lista);
        const nota = linea.match(/#\w*$/)?.[0]; // Justo detrás de una variable: puede ser para enseñarla en Vista.
        const anterior = texto.slice(0, cursor - linea.length).split("\n").at(-2);
        return nota && !dentroDeTexto(linea.slice(0, -nota.length)) && llevaExport(linea, anterior)
          ? listo(nota, [{ nombre: MARCA, clase: "palabra", tipo: "", nivel: 0 }]) : null;
      }
      if ((m = linea.match(/\$([\p{L}\p{N}_/%]*)$/u))) return listo(m[1], nodos(false));
      if ((m = linea.match(/(?:^|[^\p{L}\p{N}_)\]"'\s]\s*|\b(?:in|and|or|not|return|if|await)\s+)%([\p{L}\p{N}_]*)$/u))) {
        return listo(`%${m[1]}`, nodos(false).filter((n) => n.nombre[0] === "%"));
      }
      if ((m = linea.match(/@(\w*)$/))) {
        return listo(m[1], ANOTACIONES.map((a, i) => ({ nombre: a.replace("()", ""), clase: "palabra", tipo: "", nivel: i / 3,
          insertar: a, inicio: a.length - (a.endsWith(")") ? 1 : 0) })));
      }
      if ((m = linea.match(/^\s*(?:static\s+)?func\s+([\p{L}\p{N}_]*)$/u))) return listo(m[1], virtuales(sangria));
      if (/\b(var|const|signal|enum|class|class_name|for)\s+[\p{L}\p{N}_]*$/u.test(linea)) return null; // Se está poniendo un nombre nuevo.
      if ((m = linea.match(/(?:\b(?:var|const)\s+[\p{L}\p{N}_]+\s*:|\bfunc\b[^()]*\((?:[^()]*,)?\s*[\p{L}\p{N}_]+\s*:|->|\b(?:as|is|is not|extends)\b|\b(?:Array|Dictionary)\[(?:\w+,)?)\s*([\p{L}\p{N}_]*)$/u))) {
        return listo(m[1], [...tipos(), ...(/->\s*\w*$/.test(linea) ? [{ ...comoTipo("void", 0) }] : [])]);
      }
      if (/\bfunc\b[^()]*\([^()]*$/.test(linea) && !/=[^,]*$/.test(linea)) return null; // El nombre de un dato.
      if ((m = linea.match(/^(.*)\.([\p{L}\p{N}_]*)$/u))) {
        const receptor = expresionFinal(m[1]);
        if (!receptor || /^[\d_]+$/.test(receptor)) return null;
        const { tipo } = cadena(receptor, ambito);
        const enumeracion = tipo.startsWith("=enum:");
        const lista = enumeracion ? tipo.slice(6).split(",").map((v) => constante(v, 0)) : miembrosDe(tipo);
        const visibles = lista.filter((x) => x.nombre[0] !== "_" || m[2][0] === "_");
        if (visibles.length) return listo(m[2], visibles, { sinLlamar: ESPERA_FUNCION.test(m[1]) });
        return m[2] && !enumeracion ? listo(m[2], deCualquiera()) : null;
      }
      const prefijo = linea.match(/[\p{L}_][\p{L}\p{N}_]*$/u)?.[0];
      if (!prefijo || /\d$/.test(linea.slice(0, -prefijo.length))) return null;
      return listo(prefijo, delAmbito(ambito), { sinLlamar: ESPERA_FUNCION.test(linea) });
    },

    /** La página de la documentación sobre lo que hay en el cursor o, si no hay nada, sobre la clase del script. */
    documentacion(texto, cursor) {
      const delScript = paginaDe(G.clases[claseBase()] ? claseBase() : "Node");
      const fin = cursor + texto.slice(cursor).match(/^[\p{L}\p{N}_]*/u)[0].length;
      const linea = texto.slice(texto.lastIndexOf("\n", cursor - 1) + 1, fin);
      const nombre = linea.match(new RegExp(`${NOMBRE}$`, "u"))?.[0];
      const antes = linea.slice(0, linea.length - (nombre?.length ?? 0));
      if (!nombre || dentroDeTexto(antes)) return delScript;
      if (antes.endsWith("@")) return paginaDe("@GDScript", nombre, "annotation");
      const ambito = ambitoEn(texto, cursor);
      /** La clase de Godot que hay detrás de un tipo. */
      const claseDe = (tipo) => {
        const t = tipoEscrito(tipo.replace(/^=(?!enum)/, ""));
        const clase = t.startsWith("escena:") ? "PackedScene" : t.startsWith("res:") ? claseBase(t.slice(4)) : t.replace(/\[.*/, "");
        return G.clases[clase] || G.basicos[clase] ? clase : "";
      };
      if (antes.endsWith(".")) {
        const clase = claseDe(cadena(expresionFinal(antes.slice(0, -1)), ambito).tipo);
        const propio = clase && claseDe(cadena(expresionFinal(linea), ambito).tipo);
        return clase ? paginaDeMiembro(clase, nombre) ?? paginaDe(propio || clase) : delScript;
      }
      if (/[$%/"]$/.test(antes)) return paginaDe(claseDe(cadena(expresionFinal(linea), ambito).tipo) || "Node");
      const suyo = [...ambito.locales, ...leerGuion(archivos, ruta).miembros].find((m) => m.nombre === nombre && nombre[0] !== "_");
      if (suyo?.clase === "funcion") return delScript;
      const global = !suyo && (paginaDeMiembro(claseBase(), nombre)
        ?? (G.clases[nombre] || G.basicos[nombre] ? paginaDe(nombre) : null)
        ?? (G.funciones.some((f) => f.startsWith(`${nombre}(`)) ? paginaDe("@GlobalScope", nombre, "method") : null)
        ?? (FUNCIONES_PROPIAS.some((f) => f.startsWith(`${nombre}(`)) ? paginaDe("@GDScript", nombre, "method") : null)
        ?? (G.constantes.includes(nombre) ? paginaDe("@GlobalScope", nombre, "constant") : null)
        ?? (Object.hasOwn(DEL_LENGUAJE, nombre) ? { titulo: nombre, pagina: `tutorials/scripting/gdscript/gdscript_basics.html#${DEL_LENGUAJE[nombre]}` } : null));
      const clase = claseDe(variable(nombre, ambito).tipo); // Algo mío: la clase de lo que contiene.
      return global || (clase ? paginaDe(clase) : delScript);
    },

    /** Dónde está escrito lo que hay en el cursor: { ruta, nombre, linea (desde 0), columna, largo }. Es null si no es del proyecto o si ya se está ahí. */
    definicion(texto, cursor) {
      const inicioLinea = texto.slice(0, cursor).lastIndexOf("\n") + 1;
      const entera = texto.slice(inicioLinea).split("\n", 1)[0];
      const fin = cursor + texto.slice(cursor).match(/^[\p{L}\p{N}_]*/u)[0].length;
      const linea = texto.slice(inicioLinea, fin);
      const sitio = (r, desde, nombre, tras) => {
        const s = typeof archivos[r] === "string" && localizar(archivos[r], desde, nombre, tras);
        if (!s) return null;
        const aqui = r === ruta && s.linea === texto.slice(0, fin).split("\n").length - 1 && s.columna === linea.length - nombre.length;
        return aqui ? null : { ruta: r, nombre, ...s };
      };
      const principio = (r) => ({ ruta: r, nombre: r, linea: 0, columna: 0, largo: archivos[r].split("\n", 1)[0].length });
      const delGuion = (r) => { // El script, por su class_name si lo tiene.
        const { nombre } = leerGuion(archivos, r);
        return nombre ? sitio(r, 0, nombre, DECLARA) : r === ruta ? null : principio(r);
      };
      for (const m of entera.matchAll(/["']res:\/\/([^"']+\.(?:gd|gdshader))["']/g)) { // En la ruta de otro script.
        const c = cursor - inicioLinea;
        if (c >= m.index && c <= m.index + m[0].length && m[1] in archivos && m[1] !== ruta) return principio(m[1]);
      }
      const nombre = linea.match(new RegExp(`${NOMBRE}$`, "u"))?.[0];
      const antes = linea.slice(0, linea.length - (nombre?.length ?? 0));
      if (!nombre || dentroDeTexto(antes) || /[@$%/]$/.test(antes)) return null;
      const deMiembro = (m) => (m?.de && m.linea !== undefined ? sitio(m.de, m.linea, nombre, m.suelto ? "" : DECLARA) : null);
      const ambito = ambitoEn(texto, cursor);
      if (antes.endsWith(".")) {
        const receptor = cadena(expresionFinal(antes.slice(0, -1)), ambito);
        const lista = receptor.miembro;
        if (receptor.tipo.startsWith("=enum:")) return lista?.valores?.includes(nombre) && lista.de ? sitio(lista.de, lista.linea, nombre) : null;
        if (nombre === "new" && receptor.tipo) {
          const r = tipoEscrito(receptor.tipo.replace(/^=/, "")).replace(/^res:/, "");
          if (!(r in archivos)) return null;
          const crear = leerGuion(archivos, r).miembros.find((m) => m.nombre === "_init");
          return crear ? sitio(r, crear.linea, "_init", DECLARA) : delGuion(r);
        }
        return deMiembro(miembrosDe(receptor.tipo).find((m) => m.nombre === nombre));
      }
      const local = ambito.locales.find((l) => l.nombre === nombre && l.linea !== undefined);
      if (local && !/\b(func|signal)\s+$/.test(antes)) return sitio(ruta, local.linea, nombre, local.dato ? EN_DATOS : DECLARA);
      const suyo = deMiembro(miembrosDe(`res:${ruta}`).find((m) => m.nombre === nombre));
      if (suyo) return suyo;
      if (conNombre.has(nombre)) return delGuion(conNombre.get(nombre));
      const global = globales.has(nombre) && variable(nombre, ambito).tipo;
      return global?.startsWith?.("res:") && global.slice(4) in archivos ? delGuion(global.slice(4)) : null;
    },

    indice: indiceDe,

    /** Qué es lo que hay en una posición, para cambiarle el nombre. Si es del proyecto, dónde se crea: { clase, nombre, ruta, linea, columna, largo }; si lo
     *  heredan otros scripts, en el de más arriba. `clase` es la del miembro, o "clase", "valor" (de un enum), "local" o "interior" (de una clase
     *  interior). Con `deGodot`, Godot lo llama por ese nombre. Si es de otro, { ajeno }. Si no se sabe, { duda, probable }. */
    simbolo(texto, cursor) {
      const { nombre, antes, linea } = nombreEn(texto, cursor);
      if (!nombre || dentroDeTexto(antes) || /@$|\$[\p{L}\p{N}_/%]*$/u.test(antes)) return { ajeno: true };
      if (/(?:^|[^\p{L}\p{N}_)\]}"'\s])\s*%$|\b(?:return|and|or|not|in|if|await)\s*%$/u.test(antes)) return { ajeno: true }; // Un nodo con nombre único.
      const creado = antes.match(new RegExp(`${DECLARA}$`))?.[0].trim();
      if (creado === "class_name") return claseDelProyecto(nombre);
      if (creado) return /^\s/.test(antes) ? suelto(linea, nombre, DECLARA) : miembroDe(ruta, nombre) ?? { ajeno: true };
      if (enParametros(antes)) return suelto(linea, nombre, EN_DATOS);
      const llave = llaveDe(texto, cursor);
      const [, esEnum, delEnum] = llave?.match(new RegExp(`\\b(enum)\\s*(${NOMBRE})?\\s*$`, "u")) ?? [];
      if (esEnum) return delEnum ? valorDe(leerGuion(archivos, ruta).miembros.find((m) => m.nombre === delEnum), ruta, nombre) : miembroDe(ruta, nombre);
      if (llave !== null && /^[\p{L}\p{N}_]*\s*=(?!=)/u.test(texto.slice(cursor))) return { ajeno: true }; // La clave de un diccionario.
      if (!antes.endsWith(".")) return plano(nombre, texto, cursor);
      const { tipo, miembro } = cadena(expresionFinal(antes.slice(0, -1)), ambitoEn(texto, cursor));
      if (tipo.startsWith("=enum:")) return miembro?.valores?.includes(nombre) && miembro.de ? valorDe(miembro, miembro.de, nombre) : { ajeno: true };
      const suyos = miembrosDe(tipo).filter((m) => m.nombre === nombre);
      const mio = suyos.findLast((m) => m.de);
      if (mio) return miembroDe(mio.de, nombre);
      if (suyos.length || (G.basicos[tipo.replace(/^=|\[.*/g, "")] && !tipo.startsWith("Dictionary"))) return { ajeno: true };
      return { duda: true, probable: !tipo.startsWith("Dictionary") }; // Un nodo cualquiera puede llevar cualquier script.
    },

    /** ¿Significa ya algo este nombre en una posición? Entonces no se le puede poner a otra cosa que se use ahí. */
    ocupado: (texto, cursor, nombre) => !plano(nombre, texto, cursor).duda,
    tieneMiembro: (nombre) => miembrosDe(`res:${ruta}`).some((m) => m.nombre === nombre) || esVirtual(claseBase(), nombre),

    /** La función que se está llamando en el cursor: { nombre, datos: ["a: int"], indice, tipo }, o null. */
    firma(texto, cursor) {
      const antes = texto.slice(0, cursor).split("\n").slice(-6).join("\n");
      const tapado = tapar(antes);
      let fondo = 0;
      let indice = 0;
      let i = tapado.length - 1;
      for (; i >= 0; i--) {
        const c = tapado[i];
        if (")]}".includes(c)) fondo++;
        else if ("([{".includes(c)) { if (!fondo) break; fondo--; }
        else if (c === "," && !fondo) indice++;
      }
      if (tapado[i] !== "(") return null;
      const linea = antes.slice(antes.lastIndexOf("\n", i) + 1, i);
      const llamado = expresionFinal(linea);
      const nombre = llamado.match(new RegExp(`${NOMBRE}$`, "u"))?.[0];
      if (!nombre || /\bfunc\s*[\p{L}\p{N}_]*$/u.test(linea)) return null;
      const ambito = ambitoEn(texto, cursor);
      const receptor = llamado.slice(0, -nombre.length - 1);
      const hallar = () => {
        if (!receptor && G.basicos[nombre]) {
          const maneras = (G.basicos[nombre].k ?? []).map(separar);
          return { datos: (maneras.find((k) => k.length > indice) ?? maneras.at(-1) ?? []).join(", "), tipo: "" };
        }
        if (!receptor) return buscarFuncion(nombre, ambito);
        const previo = cadena(receptor, ambito);
        if (nombre === "emit" && previo.miembro?.clase === "senal") return { datos: previo.miembro.datos, tipo: "" };
        return miembrosDe(previo.tipo).find((m) => m.nombre === nombre && m.clase === "funcion");
      };
      const hallada = hallar();
      if (!hallada?.datos) return null;
      return { nombre, datos: separar(hallada.datos), indice, tipo: hallada.tipo };
    },
  };
}

/** Aquí va el nombre de un grupo. */
const GRUPO = /\b(?:(?:is_in|add_to|remove_from|has|get_nodes_in|get_first_node_in|get_node_count_in|call|notify|set)_group\(|(?:call|notify|set)_group_flags\([^,()]*,\s*)&?"([^"]*)$/;

/** Aquí va el nombre de una función, sin llamarla. */
const ESPERA_FUNCION = /\b(connect|disconnect|is_connected|call_deferred|tween_callback|tween_method|sort_custom|filter|map)\((?:[\p{L}\p{N}_.]*)$/u;

// ---------- Texto ----------

/** El mismo texto con las comillas y lo de dentro tapado, para no confundir sus paréntesis. */
const tapar = (s) => s.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, (t) => `"${"x".repeat(t.length - 2)}"`);

/** Dónde acaba el paréntesis que se abre en `i`. */
function cierreDe(s, i) {
  const t = tapar(s);
  let fondo = 0;
  for (let j = i; j < t.length; j++) {
    if ("([{".includes(t[j])) fondo++;
    else if (")]}".includes(t[j]) && --fondo === 0) return j + 1;
  }
  return s.length;
}

/** Sin lo que hay entre paréntesis ni entre comillas. */
function sinInterior(s) {
  let fondo = 0;
  return [...tapar(s)].filter((c) => {
    if ("([{".includes(c)) fondo++;
    const fuera = !fondo;
    if (")]}".includes(c)) fondo--;
    return fuera;
  }).join("");
}

/** La expresión en la que acaba un trozo de línea: en `x = $A.b(1, 2)`, `$A.b(1, 2)`. */
function expresionFinal(s) {
  const t = tapar(s);
  let i = s.length;
  for (;;) {
    while (i > 0 && ")]}".includes(t[i - 1])) {
      let fondo = 0;
      do {
        i--;
        if (")]}".includes(t[i])) fondo++;
        else if ("([{".includes(t[i])) fondo--;
      } while (fondo && i > 0);
    }
    const nodo = t.slice(0, i).match(/(?:\$[\p{L}\p{N}_/%]+|(?:^|[^\p{L}\p{N}_)\]\s]\s*|\s)(%[\p{L}_][\p{L}\p{N}_]*))$/u);
    if (nodo) return s.slice(i - (nodo[1] ?? nodo[0]).length);
    const texto = t.slice(0, i).match(/[$&^r]?"x*"$/);
    if (texto) return s.slice(i - texto[0].length);
    i -= t.slice(0, i).match(/[\p{L}\p{N}_]*$/u)[0].length;
    if (t[i - 1] !== ".") return s.slice(i);
    i--;
  }
}

/** Cuánto se parece un nombre a lo escrito: 0, nada. */
function parecido(nombre, prefijo) {
  if (!prefijo) return 1;
  if (nombre.startsWith(prefijo)) return 5;
  const [n, p] = [nombre.toLowerCase(), prefijo.toLowerCase()];
  if (n.startsWith(p)) return 3.6;
  if (p.length < 2) return 0;
  if (n.includes(`_${p}`) || n.includes(`/${p}`)) return 3;
  if (n.includes(p)) return 2;
  if (p.length > 5 || n !== nombre) return 0;
  let i = 0; // Las letras, en orden y con otras en medio: "mvsl" es move_and_slide.
  for (const c of n) if (c === p[i]) i++;
  return i === p.length && n[0] === p[0] ? 1 : 0;
}

/** Las que se parecen a lo escrito, de la mejor a la peor, con lo que se escribe al tocarlas. */
export function elegir(prefijo, lista, { siguiente, sinLlamar, habituales = HABITUALES }) {
  return lista
    .map((m) => ({ m, puntos: parecido(m.nombre, prefijo) * 100 }))
    .filter(({ m, puntos }) => puntos && (puntos > 300 || !(m.nivel >= 8)) && (m.nombre !== prefijo || m.clase === "funcion" && siguiente !== "("))
    .map(({ m, puntos }) => ({ m, puntos: puntos + (habituales.has(m.nombre) ? 45 : 0) + (m.nombre === prefijo ? 90 : 0) - Math.min(m.nivel ?? 0, 10) * 4
      + (m.clase === "local" ? 60 : 0) + (m.de ? 30 : 0) }))
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, MAXIMO)
    .map(({ m }) => {
      if (m.insertar) return { ...m, inicio: m.inicio ?? m.insertar.length, fin: m.fin ?? m.inicio ?? m.insertar.length };
      const llamar = m.clase === "funcion" && siguiente !== "(" && !sinLlamar;
      const insertar = m.nombre + (llamar ? "()" : "");
      const inicio = insertar.length - (llamar && m.datos ? 1 : 0);
      return { ...m, insertar, inicio, fin: inicio };
    });
}
