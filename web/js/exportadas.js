// Las variables @export de los scripts, leídas de su texto y descritas como las propiedades de js/propiedades.js.
//
// Además de lo que tiene cualquier propiedad, una variable puede llevar:
//   escena    guarda una escena o un modelo: { tipo: "PackedScene", ruta }
//   datos     guarda un recurso propio, { tipo: "Resource", ruta }: el script de su tipo, o true si vale cualquiera (ver js/propios.js)
//   nodo      guarda la ruta de un nodo que sea de alguna de estas clases o scripts: [{ clase } | { guion }]
//   referencia  es el propio nodo y no su ruta: Godot lo anota en `node_paths` (ver `anotarNodo`)
//   archivos  guarda en un texto la ruta de un archivo que acabe en una de estas extensiones
//   lista     guarda varios: { elemento, ... } (ver `leerLista`)
//   diccionario  guarda parejas: { clave, valor, tipos } (ver `leerPares`, en js/valores.js)
//   aviso     por qué no se puede editar aquí
import { hereda } from "./clases.js";
import { etiquetar, PISTA, recursosPara } from "./propiedades.js";
import { herencia } from "./senales.js";
import { comillas, saltar, sinComillas } from "./tscn.js";
import { conMarcas, COMPUESTOS, CONSTANTES, escribirPares, escribirValor, leerPares, leerValor, partir, sinMarcas, sonIguales, T } from "./valores.js";

const TIPOS = { bool: T.BOOL, int: T.INT, float: T.FLOAT, String: T.STRING, StringName: T.STRING_NAME, NodePath: T.NODE_PATH,
  ...Object.fromEntries(Object.entries(COMPUESTOS).map(([tipo, [nombre]]) => [nombre, Number(tipo)])) };
const NOMBRE_DE = Object.fromEntries(Object.entries(TIPOS).map(([nombre, tipo]) => [tipo, nombre]));

/** Lo que vale una variable que no dice nada. */
const VACIOS = { [T.BOOL]: "false", [T.INT]: "0", [T.FLOAT]: "0.0", [T.STRING]: '""', [T.STRING_NAME]: '&""', [T.NODE_PATH]: 'NodePath("")',
  ...Object.fromEntries(Object.entries(COMPUESTOS).map(([tipo, [nombre, partes]]) =>
    [tipo, `${nombre}(${partes.map((_, i) => (nombre === "Color" && i === 3 ? 1 : 0)).join(", ")})`])) };

/** Las listas compactas de Godot: de qué son, y cuántos números lleva cada elemento. */
const COMPACTAS = { PackedStringArray: ["String"], PackedInt32Array: ["int", 1], PackedInt64Array: ["int", 1], PackedFloat32Array: ["float", 1],
  PackedFloat64Array: ["float", 1], PackedVector2Array: ["Vector2", 2], PackedVector3Array: ["Vector3", 3], PackedVector4Array: ["Vector4", 4],
  PackedColorArray: ["Color", 4] };

const NOMBRE = "[\\p{L}_][\\p{L}\\p{N}_]*";
/** Un script sin comentarios y con todos los textos entre comillas dobles. */
export const sinNotas = (codigo) => codigo.replace(/("(?:[^"\\\n]|\\.)*")|'((?:[^'\\\n]|\\.)*)'|#.*$/gm, (_, dobles, simples) =>
  dobles ?? (simples === undefined ? "" : `"${simples.replace(/\\'/g, "'").replace(/(?<!\\)"/g, '\\"')}"`));

// ---------- Tipos del proyecto ----------

export const nombreDeClase = (codigo) => codigo.match(/^(?:@abstract\s+)?class_name\s+([\p{L}\p{N}_]+)/mu)?.[1];

export const guionDeClase = (archivos, clase) => Object.keys(archivos).find((r) => r.endsWith(".gd") && nombreDeClase(archivos[r]) === clase);

/** La clase de Godot de la que acaba heredando un script. */
export function claseBase(archivos, ruta) {
  const ultimo = [...herencia(archivos, ruta)].at(-1);
  return archivos[ultimo]?.match(/^(?:class_name\s+\S+\s+)?extends\s+(\w+)/m)?.[1] ?? "RefCounted";
}

/** Un número escrito en un enum: "3", "0x10", "1 << 2" o el nombre de un valor anterior. */
function numeroDe(texto, anteriores) {
  if (/^-?(\d[\d_]*|0x[\da-f]+)$/i.test(texto)) return Number(texto.replaceAll("_", ""));
  const [, a, b] = texto.match(/^(\d+)\s*<<\s*(\d+)$/) ?? [];
  return a ? a << b : anteriores.get(texto);
}

/** Los valores de un enum de un script o de los que hereda: nombre → número, o undefined si no se entiende. */
function valoresDe(archivos, ruta, nombre) {
  for (const r of herencia(archivos, ruta)) {
    const dentro = sinNotas(archivos[r]).match(new RegExp(`^enum\\s+${nombre}\\s*\\{([^}]*)\\}`, "mu"))?.[1];
    if (dentro === undefined) continue;
    const valores = new Map();
    let siguiente = 0;
    for (const parte of dentro.split(",").map((p) => p.trim()).filter(Boolean)) {
      const [clave, escrito] = parte.split("=").map((p) => p.trim());
      const n = escrito === undefined ? siguiente : numeroDe(escrito, valores);
      if (n === undefined) return undefined;
      valores.set(clave, n);
      siguiente = n + 1;
    }
    return valores;
  }
  return undefined;
}

/** "Estado", o "Enemigo.Estado" si es de otro script, → sus valores. */
function enumDe(archivos, ruta, texto) {
  const [, clase, nombre] = texto.match(new RegExp(`^(?:(${NOMBRE})\\.)?(${NOMBRE})$`, "u")) ?? [];
  return nombre && valoresDe(archivos, clase ? guionDeClase(archivos, clase) : ruta, nombre);
}

const enumerado = (valores) => ({ tipo: T.INT, pista: PISTA.OPCIONES, valores,
  texto: [...valores].map(([nombre, n]) => `${etiquetar(nombre.toLowerCase())}:${n}`).join(",") });

const NO_SE_EDITA = "Todavía no se edita aquí";

/** Lo que Godot escribe entre corchetes por el tipo de un elemento: uno del usuario es su script. Los nodos no lo llevan. */
const entreCorchetes = (p, escrito) => (p.referencia ? null : p.datos?.length ? { tipo: "Script", ruta: p.datos } : NOMBRE_DE[p.tipo] ?? escrito);

/** Los tipos que puede tener la clave de un diccionario: los que se escriben, los enum y los recursos propios. */
const esClave = (p) => p.datos || (p.tipo !== T.NODE_PATH && NOMBRE_DE[p.tipo]);

/** Describe un tipo escrito en un script, o null si no se conoce. */
function tipoEscrito(archivos, ruta, texto) {
  if (TIPOS[texto]) return { tipo: TIPOS[texto], pista: 0, texto: "" };
  const lista = COMPACTAS[texto];
  if (lista) return { tipo: T.LISTA, pista: 0, texto, lista: { compacta: texto, cuantos: lista[1], elemento: tipoEscrito(archivos, ruta, lista[0]) } };
  const de = texto.match(/^Array\s*\[\s*(.+?)\s*\]$/)?.[1];
  if (de) {
    const elemento = tipoEscrito(archivos, ruta, de);
    if (!elemento || elemento.aviso) return { tipo: T.LISTA, pista: 0, texto, aviso: NO_SE_EDITA };
    return { tipo: T.LISTA, pista: 0, texto, lista: { elemento, de: entreCorchetes(elemento, de) } };
  }
  if (texto === "Array") return { tipo: T.LISTA, pista: 0, texto, aviso: "Di de qué es para verla aquí: Array[int]" };
  const deQue = texto.match(/^Dictionary\s*(\[[\s\S]+\])$/)?.[1];
  if (deQue) {
    const escritos = partir(deQue);
    const [clave, suyo] = escritos.map((t) => tipoEscrito(archivos, ruta, t));
    if (!clave || !suyo || suyo.aviso) return { tipo: T.DICCIONARIO, pista: 0, texto, aviso: NO_SE_EDITA };
    if (!esClave(clave)) return { tipo: T.DICCIONARIO, pista: 0, texto, aviso: `Aquí, la clave no puede ser ${escritos[0]}` };
    const tipos = [entreCorchetes(clave, escritos[0]), entreCorchetes(suyo, escritos[1])];
    return { tipo: T.DICCIONARIO, pista: 0, texto, diccionario: { clave, valor: suyo, tipos: tipos.includes(null) ? null : tipos } };
  }
  if (texto === "Dictionary") return { tipo: T.DICCIONARIO, pista: 0, texto, aviso: "Di de qué es para verlo aquí: Dictionary[String, int]" };
  const objeto = { tipo: T.OBJECT, pista: PISTA.RECURSO, texto };
  if (texto === "PackedScene") return { ...objeto, escena: true };
  if (hereda(texto, "Node")) return { ...objeto, referencia: true, nodo: [{ clase: texto }] };
  if (/^(Texture2D|AudioStream|Curve|Gradient|FontFile)$/.test(texto)) return objeto;
  // Los otros de la lista solo se saben elegir en su propiedad de Godot.
  if (!/^(SpriteFrames|TileSet|Resource)$/.test(texto) && recursosPara(texto).length) return objeto;
  if (texto === "Resource") return { ...objeto, datos: true };
  const guion = guionDeClase(archivos, texto);
  const base = guion && claseBase(archivos, guion);
  if (base === "Resource") return { ...objeto, datos: guion };
  if (guion && hereda(base, "Node")) return { ...objeto, referencia: true, nodo: [{ guion }] };
  const valores = enumDe(archivos, ruta, texto);
  return valores ? enumerado(valores) : null;
}

// ---------- Valores escritos en el script ----------

/** El valor inicial tal como lo escribiría Godot en una escena, o undefined si no se sabe calcular (`= Color.RED`). */
function valorInicial(archivos, ruta, p, texto) {
  if (p.lista) {
    const dentro = texto.replace(/^Packed\w+Array\s*\(\s*(\[[\s\S]*\])\s*\)$/, "$1");
    if (!/^\[[\s\S]*\]$/.test(dentro)) return undefined;
    const elementos = partir(dentro).map((e) => valorInicial(archivos, ruta, p.lista.elemento, e));
    return elementos.includes(undefined) ? undefined : escribirLista(elementos, p.lista);
  }
  if (p.diccionario) {
    const { clave, valor } = p.diccionario;
    const pares = leerPares(texto)?.map(([c, v]) => [valorInicial(archivos, ruta, clave, c), valorInicial(archivos, ruta, valor, v)]);
    return !pares || pares.flat().includes(undefined) ? undefined : escribirPares(pares, p.diccionario.tipos);
  }
  if (p.valores) {
    const corte = texto.lastIndexOf(".");
    const n = corte > 0 && enumDe(archivos, ruta, texto.slice(0, corte))?.get(texto.slice(corte + 1));
    if (n !== undefined && n !== false) return String(n);
  }
  if (p.tipo === T.OBJECT) return undefined;
  const [, tipo, nombre] = texto.match(/^(Vector\di?)\.([A-Z]+)$/) ?? []; // Vector2.RIGHT
  if (tipo && TIPOS[tipo] === p.tipo && CONSTANTES[p.tipo]?.[nombre]) return escribirValor(p.tipo, CONSTANTES[p.tipo][nombre]);
  let igual = texto;
  if (p.tipo === T.STRING_NAME && igual.startsWith('"')) igual = `&${igual}`;
  if (p.tipo === T.NODE_PATH) igual = igual.replace(/^\^?(".*")$/, "NodePath($1)");
  return leerValor(p.tipo, igual) === undefined ? undefined : igual;
}

/** De qué tipo es un valor, si el script no lo dice: `var vida := 3`. */
function tipoDeValor(archivos, ruta, texto) {
  const de = (nombre) => tipoEscrito(archivos, ruta, nombre);
  if (/^(true|false)$/.test(texto)) return de("bool");
  if (/^-?\d[\d_]*$/.test(texto)) return de("int");
  if (/^-?\d*\.\d*(e[-+]?\d+)?$/.test(texto)) return de("float");
  if (/^"/.test(texto)) return de("String");
  if (/^&"/.test(texto)) return de("StringName");
  if (/^\^"/.test(texto)) return de("NodePath");
  if (/^preload\(\s*".*\.(tscn|glb)"\s*\)$/.test(texto)) return de("PackedScene");
  if (/^\{/.test(texto)) return de("Dictionary");
  const hecho = texto.match(/^(\w+)[(.]/)?.[1];
  if (TIPOS[hecho] || COMPACTAS[hecho]) return de(hecho);
  const corte = texto.lastIndexOf(".");
  const valores = corte > 0 && enumDe(archivos, ruta, texto.slice(0, corte));
  return valores ? enumerado(valores) : null;
}

/** Lo que pide una función, escrito como en ella ("fuerza: int = 3"), descrito igual que una variable. `opcional`: tiene ya un valor. */
export function describirDato(archivos, ruta, texto) {
  const [, nombre, tipo = "", valor = ""] = texto.match(new RegExp(`^(${NOMBRE})\\s*(?::\\s*([^=]*?))?\\s*(?:=\\s*(.*))?$`, "su")) ?? [];
  return nombre ? { ...describir(archivos, ruta, { nombre, tipo, valor }), opcional: Boolean(valor) } : null;
}

// ---------- Anotaciones ----------

const textosDe = (datos) => partir(`(${datos})`).map((d) => (d.startsWith('"') ? sinComillas(d) : d));
const CAPAS = { flags_2d_render: 7, flags_2d_physics: 8, flags_2d_navigation: 9, flags_3d_render: 10, flags_3d_physics: 11, flags_3d_navigation: 12, flags_avoidance: 37 };

/** El tipo que se entiende si no está escrito. */
const TIPO_DE_VARIANTE = { range: "float", enum: "int", flags: "int", multiline: "String", placeholder: "String", file: "String", file_path: "String", dir: "String",
  color_no_alpha: "Color", node_path: "NodePath", ...Object.fromEntries(Object.keys(CAPAS).map((c) => [c, "int"])) };

/** Lo que añade a un tipo la variante de su @export: @export_range(0, 10), @export_enum("Uno", "Dos")… */
function conVariante(archivos, variante, datos, p) {
  if (p.lista) return { ...p, lista: { ...p.lista, elemento: conVariante(archivos, variante, datos, p.lista.elemento) } };
  if (CAPAS[variante]) return { ...p, pista: CAPAS[variante] };
  switch (variante) {
    case "range": return { ...p, pista: PISTA.RANGO, texto: datos.replace(/["\s]/g, "") };
    case "enum": return { ...p, pista: PISTA.OPCIONES, texto: textosDe(datos).join(",") };
    case "flags": return { ...p, pista: PISTA.CASILLAS, texto: textosDe(datos).join(",") };
    case "multiline": return { ...p, pista: PISTA.VARIAS_LINEAS };
    case "color_no_alpha": return { ...p, pista: PISTA.SIN_ALFA };
    case "file": case "file_path": return { ...p, archivos: textosDe(datos).flatMap((f) => f.split(",")).map((f) => f.trim().replace(/^\*/, "")) };
    case "node_path": {
      const clases = textosDe(datos).map((clase) => {
        const guion = guionDeClase(archivos, clase);
        return guion ? { guion } : { clase };
      });
      return { ...p, nodo: clases.length ? clases : p.nodo };
    }
    default: return p;
  }
}

/** Las anotaciones y las variables de un script, por orden:
 *  { anotaciones: [{ nombre, datos }], variable: { nombre, tipo, valor } | null } */
function* declaraciones(codigo) {
  const texto = sinNotas(codigo);
  const leer = (patron, i) => { patron.lastIndex = i; return patron.exec(texto); };
  let i = 0;
  for (const { index } of texto.matchAll(/^@/gm)) {
    if (index < i) continue; // Ya se ha leído con la anterior.
    i = index;
    const anotaciones = [];
    for (let m; (m = leer(/@(\w+)[^\S\n]*(\()?/y, i));) {
      i += m[0].length;
      let datos = "";
      if (m[2]) {
        const cierre = saltar(texto, i, (c) => c === ")");
        datos = texto.slice(i, cierre);
        i = cierre + 1;
      }
      anotaciones.push({ nombre: m[1], datos });
      i += leer(/\s*/y, i)[0].length;
    }
    const m = leer(new RegExp(`(?:static\\s+)?var\\s+(${NOMBRE})[^\\S\\n]*`, "uy"), i);
    if (!m) {
      yield { anotaciones, variable: null };
      continue;
    }
    i += m[0].length;
    const variable = { nombre: m[1], tipo: "", valor: "" };
    if (texto[i] === ":" && texto[i + 1] !== "=") {
      const fin = saltar(texto, i + 1, (c) => "=:\n".includes(c));
      variable.tipo = texto.slice(i + 1, fin).trim();
      i = fin;
    }
    const igual = leer(/:?=/y, i);
    if (igual) {
      const fin = saltar(texto, i + igual[0].length, (c) => ":\n".includes(c)); // "= 5: set = cambiar"
      variable.valor = texto.slice(i + igual[0].length, fin).trim();
      i = fin;
    }
    yield { anotaciones, variable };
  }
}

/** Describe una variable: { nombre, etiqueta, tipo, pista, texto, grupo, defecto, nota, … } */
function describir(archivos, ruta, { nombre, tipo, valor }, variante, datos) {
  let p = tipo ? tipoEscrito(archivos, ruta, tipo)
    : valor ? tipoDeValor(archivos, ruta, valor)
      : TIPO_DE_VARIANTE[variante] ? tipoEscrito(archivos, ruta, TIPO_DE_VARIANTE[variante]) : null;
  if (!p) {
    return { nombre, tipo: 0, pista: 0, texto: "", nota: null,
      aviso: tipo ? NO_SE_EDITA : `Escribe su tipo para verla aquí: var ${nombre}: int` };
  }
  if (variante) p = conVariante(archivos, variante, datos, p);
  if (p.tipo === T.NODE_PATH) p.nodo ??= [{ clase: "Node" }];
  if (p.lista?.elemento.tipo === T.NODE_PATH) p.lista.elemento.nodo ??= [{ clase: "Node" }];
  if (p.diccionario?.valor.tipo === T.NODE_PATH) p.diccionario.valor.nodo ??= [{ clase: "Node" }];
  const defecto = valor ? valorInicial(archivos, ruta, p, valor) : p.lista || p.diccionario ? vacioDe(p) : VACIOS[p.tipo];
  // Un valor como Color.RED o 2 * 3 no se puede mostrar en el campo: se enseña tal cual.
  const nota = valor && valor !== "null" && defecto === undefined && !(p.aviso && p.tipo === T.DICCIONARIO) ? `Por defecto: ${valor}` : null;
  return { nombre, ...p, defecto, nota };
}

/** El comentario ## que explica una variable, como los lee Godot: encima de ella, o detrás en su línea. */
export function comentarioDe(codigo, nombre) {
  const lineas = codigo.split("\n");
  const donde = lineas.findIndex((l) => new RegExp(`^(@.*\\s)?(static\\s+)?var\\s+${nombre}(?![\\p{L}\\p{N}_])`, "u").test(l));
  if (donde < 0) return "";
  let i = donde - 1;
  while (/^@(?!.*\bvar\s)/.test(lineas[i] ?? "")) i--; // Una anotación en su propia línea.
  const encima = [];
  for (; lineas[i]?.startsWith("##"); i--) encima.unshift(lineas[i].slice(2).trim());
  return encima.join("\n") || (lineas[donde].match(/\s##\s*([^"']*)$/)?.[1].replace(/#vista(?![\p{L}\p{N}_])/u, "").trim() ?? "");
}

/** Las variables @export de un script y de los que hereda, como las secciones de `seccionesDe` (js/propiedades.js). */
export function seccionesDeGuion(archivos, ruta) {
  const secciones = [];
  for (const r of herencia(archivos, ruta)) {
    let seccion = { titulo: r, icono: "Script", props: [] };
    secciones.push(seccion);
    let grupo = null, subgrupo = null; // { titulo, prefijo }
    for (const { anotaciones, variable } of declaraciones(archivos[r])) {
      let exportada = null;
      for (const { nombre, datos } of anotaciones) {
        const [, variante] = nombre.match(/^export(?:_(\w+))?$/) ?? [null, null];
        if (!nombre.startsWith("export")) continue;
        if (/^(group|subgroup|category)$/.test(variante)) {
          const [titulo = "", prefijo = ""] = textosDe(datos);
          const marca = titulo ? { titulo, prefijo } : null;
          if (variante === "subgroup") subgrupo = marca;
          else [grupo, subgrupo] = [variante === "group" ? marca : null, null];
          if (variante === "category") secciones.push(seccion = { titulo, icono: "Script", props: [] });
        } else if (!/^(storage|tool_button)$/.test(variante)) exportada = { variante, datos };
      }
      if (!variable || !exportada) continue;
      const { nombre } = variable;
      // Un grupo con prefijo termina en la primera variable que no lo lleva.
      if (subgrupo && !nombre.startsWith(subgrupo.prefijo)) subgrupo = null;
      if (grupo && !subgrupo && !nombre.startsWith(grupo.prefijo)) grupo = null;
      const prefijo = subgrupo?.prefijo || grupo?.prefijo || "";
      seccion.props.push({
        ...describir(archivos, r, variable, exportada.variante, exportada.datos),
        escritaEn: r,
        etiqueta: etiquetar(nombre.slice(prefijo.length) || nombre),
        grupo: [grupo?.titulo, subgrupo?.titulo].filter(Boolean).join(" / ") || null,
      });
    }
  }
  return secciones.filter((s) => s.props.length);
}

export const exportadas = (archivos, ruta) => seccionesDeGuion(archivos, ruta).flatMap((s) => s.props);

// ---------- Listas ----------

/** El valor de una lista → sus elementos, cada uno como el valor de una propiedad, o undefined si no se entiende. */
export function leerLista(valor, { compacta, cuantos, elemento }) {
  const { texto, recursos } = conMarcas(valor);
  if (compacta && !texto.startsWith(`${compacta}(`)) return undefined;
  if (compacta) {
    const partes = partir(texto);
    if (!cuantos) return partes;
    if (partes.length % cuantos) return undefined; // Los números pueden ir juntos en un texto, y así no se editan.
    if (cuantos === 1) return partes.every((n) => leerValor(elemento.tipo, n) !== undefined) ? partes : undefined;
    return Array.from({ length: partes.length / cuantos }, (_, i) =>
      `${NOMBRE_DE[elemento.tipo]}(${partes.slice(i * cuantos, (i + 1) * cuantos).join(", ")})`);
  }
  const dentro = texto.match(/^(?:Array\[[^\]]*\]\()?(\[[\s\S]*\])\)?$/)?.[1];
  return dentro && partir(dentro).map((e) => sinMarcas(e, recursos));
}

/** Lo contrario. `de` es lo que Godot escribe entre corchetes: los nodos no lo llevan, y un tipo del usuario es su script. */
export function escribirLista(elementos, { compacta, cuantos, de }) {
  if (compacta) return `${compacta}(${elementos.map((e) => (cuantos > 1 ? partir(e).join(", ") : e)).join(", ")})`;
  const dentro = elementos.flatMap((e, i) => [i ? ", " : "", e].flat());
  const { texto, recursos } = conMarcas(de ? ["Array[", de, "]([", ...dentro, "])"] : ["[", ...dentro, "]"]);
  return sinMarcas(texto, recursos);
}

/** Lo que vale un elemento recién añadido. */
export const vacioDe = (elemento) => (elemento.lista ? escribirLista([], elemento.lista) : elemento.diccionario ? escribirPares([], elemento.diccionario.tipos)
  : VACIOS[elemento.tipo] ?? (elemento.referencia ? 'NodePath("")' : "null"));

/** ¿Son la misma clave de un diccionario? Un recurso, si es el mismo archivo. */
export const mismaClave = (p, a, b) => (p.datos ? Boolean(a.ruta) && a.ruta === b.ruta : sonIguales(p.tipo, a, b));

// ---------- Nodos ----------

/** Godot tiene que saber qué rutas de un nodo son en realidad otros nodos: lo dice su atributo `node_paths`.
 *  Al escribir la escena se quitan las que ya no tienen valor. */
export function anotarNodo(nodo, nombre) {
  const nombres = new Set(partir(nodo.otros?.node_paths ?? "()").map(sinComillas)).add(nombre);
  nodo.otros = { ...nodo.otros, node_paths: `PackedStringArray(${[...nombres].map(comillas).join(", ")})` };
}

/** ¿Es un nodo de lo que pide una variable? */
export const esDe = (archivos, nodo, pedidos) => pedidos.some(({ clase, guion }) => (guion
  ? [...herencia(archivos, nodo.script ?? nodo.guion)].includes(guion) : hereda(nodo.tipo, clase)));
