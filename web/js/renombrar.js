// Cambiar el nombre de una función, una variable, una señal, una clase… en todo el proyecto: en los scripts y en lo que guardan de ella
// las escenas y los recursos (conexiones, valores y animaciones). Qué es cada nombre lo dice js/completar.js. No sabe nada de la interfaz.
import { cambiarPistas, escribirLlamada, leerLlamada } from "./animaciones.js";
import { abrirEscena, escenasDe, guionesDe, recursosDe } from "./archivos.js";
import { crearAyudante, existeEnGodot } from "./completar.js";
import { crearAyudanteDeShader } from "./completar_shader.js";
import { recorrer } from "./escena.js";
import { esNombre, guionDe, herencia } from "./senales.js";
import { esShader, SHADER } from "./shader.js";
import { escribirTres, escribirTscn, leerTres } from "./tscn.js";

const ayudanteDe = (archivos, ruta) => (esShader(ruta) ? crearAyudanteDeShader(ruta) : crearAyudante(archivos, ruta));
const claveDe = (s) => `${s.ruta}:${s.linea}:${s.columna}`;
const esMiembro = (s) => ["funcion", "senal", "propiedad", "constante"].includes(s.clase);
const parametro = (nombre) => `shader_parameter/${nombre}`;

/** Qué hay en el cursor: { simbolo } o, si no se le puede cambiar el nombre, { motivo }. */
export function simboloEn(archivos, ruta, cursor) {
  const texto = archivos[ruta];
  const inicio = cursor - texto.slice(0, cursor).match(/[\p{L}\p{N}_]*$/u)[0].length;
  const simbolo = ayudanteDe(archivos, ruta).simbolo(texto, inicio);
  if (simbolo?.linea !== undefined && simbolo.deGodot) return { motivo: `${simbolo.nombre} es el nombre con el que lo llama Godot: con otro, no funcionaría.` };
  if (simbolo?.linea !== undefined) return { simbolo };
  if (simbolo?.ajeno === "autoload") return { motivo: "Es un Autoload: su nombre se pone en ⋮, Autoload." };
  return { motivo: "Pon el cursor en el nombre de algo tuyo: una función, una variable, una señal, una clase…" };
}

/** Antes de unas comillas: ahí dentro va el nombre de una función, una señal o una propiedad. */
const PIDE_NOMBRE = new RegExp("\\b(?:call|callv|call_deferred|callv_deferred|has_method|emit_signal|connect|disconnect|is_connected|has_signal|set|get|set_deferred|set_indexed|"
  + "get_indexed|Callable|Signal|rpc|rpc_id|call_group|call_group_flags|set_group|set_group_flags|tween_property)\\((?:[^()]|\\([^()]*\\))*[&^]?$");
const PIDE_PARAMETRO = /\b[sg]et_(?:instance_)?shader_parameter\([&^]?$/;
const TEXTOS = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g;

/** Dónde se usa en el código: [{ ruta, i, linea, columna, largo, texto, seguro, marcado }]. Los que no son seguros los decide el usuario. */
export function usosEnCodigo(archivos, simbolo) {
  const { nombre, clase } = simbolo;
  const clave = claveDe(simbolo);
  const enTextos = clase === "uniform" || esMiembro(simbolo);
  const solo = clase === "local" || clase === "interior" && esShader(simbolo.ruta);
  const rutas = solo ? [simbolo.ruta] : [...(esShader(simbolo.ruta) ? [simbolo.ruta] : []), ...guionesDe(archivos)];
  const patron = new RegExp(`(?<![\\p{L}\\p{N}_])${nombre}(?![\\p{L}\\p{N}_])`, "gu");
  let hayOtro = false; // Otra cosa del proyecto con el mismo nombre: entonces, lo dudoso puede ser de cualquiera.
  const usos = rutas.filter((r) => archivos[r].includes(nombre)).flatMap((ruta) => {
    const codigo = archivos[ruta];
    const ayudante = ayudanteDe(archivos, ruta);
    const visible = esShader(ruta) ? SHADER.limpiar(codigo) : codigo; // Los comentarios de un shader pueden ocupar varias líneas.
    return [...visible.matchAll(patron)].flatMap(({ index: i }) => {
      const inicio = codigo.lastIndexOf("\n", i - 1) + 1;
      const texto = codigo.slice(inicio).split("\n", 1)[0];
      const uso = { ruta, i, linea: codigo.slice(0, inicio).split("\n").length - 1, columna: i - inicio, largo: nombre.length, texto };
      const antes = texto.slice(0, uso.columna);
      const fuera = antes.replace(TEXTOS, "");
      if (!esShader(ruta) && /["'#]/.test(fuera)) {
        if (!enTextos || /^[^"']*#/.test(fuera) || !/["']$/.test(antes) || !/^["':]/.test(texto.slice(uso.columna + nombre.length))) return [];
        return [{ ...uso, seguro: false, marcado: (clase === "uniform" ? PIDE_PARAMETRO : PIDE_NOMBRE).test(antes.slice(0, -1)) }];
      }
      if (clase === "uniform" && !esShader(ruta)) return [];
      const suyo = ayudante.simbolo(codigo, i);
      if (suyo?.linea !== undefined) {
        if (claveDe(suyo) === clave) return [{ ...uso, seguro: true, marcado: true }];
        if (clase === "local" || !["local", "clase"].includes(suyo.clase)) hayOtro = true;
        return [];
      }
      return !suyo?.duda || clase === "clase" || clase === "local" && antes.endsWith(".") ? [] : [{ ...uso, seguro: false, marcado: suyo.probable }];
    });
  });
  return usos.map((u) => (u.seguro || !hayOtro ? u : { ...u, marcado: false }));
}

function cambiarClave(objeto, antes, ahora) {
  if (!(antes in objeto.props)) return 0;
  objeto.props = Object.fromEntries(Object.entries(objeto.props).map(([c, v]) => [c === antes ? ahora : c, v]));
  return 1;
}

/** Los recursos que hay dentro de un valor, y dentro de ellos. */
function* recursosEn(valor) {
  if (Array.isArray(valor)) for (const v of valor) yield* recursosEn(v);
  else if (valor?.props) {
    yield valor;
    for (const v of Object.values(valor.props)) yield* recursosEn(v);
  }
}

/** Cómo quedan las escenas y los recursos que guardan algo suyo: [{ ruta, texto, conexiones, valores, animaciones }]. No los cambia. */
export function usosEnDatos(archivos, simbolo, nuevo) {
  const { clase, nombre, ruta } = simbolo;
  if (clase === "clase") {
    return recursosDe(archivos).flatMap((r) => {
      const texto = archivos[r].replace(new RegExp(`^(\\[gd_resource [^\\]\\n]*script_class=)"${nombre}"`), (_, antes) => `${antes}"${nuevo}"`);
      return texto === archivos[r] ? [] : [{ ruta: r, texto, conexiones: 0, valores: 1, animaciones: 0 }];
    });
  }
  const conValor = clase === "propiedad";
  if (!conValor && !["funcion", "senal", "uniform"].includes(clase)) return [];
  const familia = new Map(); // Script → ¿lo tiene?
  const loTiene = (guion) => {
    if (guion && !familia.has(guion)) familia.set(guion, [...herencia(archivos, guion)].includes(ruta));
    return Boolean(guion) && familia.get(guion);
  };
  const enRecurso = (r) => (conValor && loTiene(r.props.script?.ruta) ? cambiarClave(r, nombre, nuevo)
    : clase === "uniform" && r.props.shader?.ruta === ruta ? cambiarClave(r, parametro(nombre), parametro(nuevo)) : 0);
  const dentro = (props) => Object.values(props).flatMap((v) => [...recursosEn(v)]).reduce((n, r) => n + enRecurso(r), 0);

  const lista = [];
  for (const r of escenasDe(archivos)) {
    let raiz;
    try { raiz = abrirEscena(archivos, r); } catch { continue; } // Le falta algo: Godot tampoco la abre.
    const cuenta = { conexiones: 0, valores: 0, animaciones: 0 };
    cuenta.animaciones = cambiarPistas(raiz, (pista, nodo) => {
      const partes = pista.ruta.split(":");
      if (clase === "funcion" && pista.tipo === "method" && loTiene(guionDe(nodo))) {
        const suyas = pista.claves.filter((c) => leerLlamada(c.valor).metodo === nombre);
        for (const c of suyas) c.valor = escribirLlamada({ ...leerLlamada(c.valor), metodo: nuevo });
        return suyas.length > 0;
      }
      const n = conValor && partes[1] === nombre && loTiene(guionDe(nodo)) ? 1
        : clase === "uniform" && partes.at(-1) === parametro(nombre) && nodo.props[partes[1]]?.props?.shader?.ruta === ruta ? partes.length - 1 : 0;
      if (!n) return false;
      partes[n] = clase === "uniform" ? parametro(nuevo) : nuevo;
      pista.ruta = partes.join(":");
      return true;
    });
    for (const { nodo } of recorrer(raiz)) {
      const suyo = loTiene(guionDe(nodo));
      cuenta.valores += dentro(nodo.props);
      if (conValor && suyo) {
        cuenta.valores += cambiarClave(nodo, nombre, nuevo);
        if (nodo.otros?.node_paths) nodo.otros.node_paths = nodo.otros.node_paths.replace(`"${nombre}"`, () => `"${nuevo}"`);
      }
      for (const c of nodo.conexiones ?? []) {
        if (clase === "senal" ? suyo && c.senal === nombre : clase === "funcion" && c.metodo === nombre && loTiene(guionDe(c.hacia))) {
          c[clase === "senal" ? "senal" : "metodo"] = nuevo;
          cuenta.conexiones++;
        }
      }
    }
    if (cuenta.conexiones + cuenta.valores + cuenta.animaciones) lista.push({ ruta: r, texto: escribirTscn(raiz), ...cuenta });
  }
  for (const r of recursosDe(archivos)) {
    let recurso;
    try { recurso = leerTres(archivos[r]); } catch { continue; }
    const valores = enRecurso(recurso) + dentro(recurso.props);
    if (valores) lista.push({ ruta: r, texto: escribirTres(recurso), conexiones: 0, valores, animaciones: 0 });
  }
  return lista;
}

/** Por qué no vale un nombre, o null. */
export function revisarNombre(archivos, simbolo, usos, nuevo) {
  if (!esNombre(nuevo)) return "Usa solo letras, números y _, sin empezar por un número.";
  if (nuevo === simbolo.nombre) return "Es el mismo nombre.";
  if (esShader(simbolo.ruta) ? SHADER.comunes(nuevo) : existeEnGodot(nuevo)) return "Godot ya usa ese nombre.";
  if (esMiembro(simbolo) || simbolo.clase === "tipo") {
    const otro = guionesDe(archivos).find((r) => [...herencia(archivos, r)].includes(simbolo.ruta) && crearAyudante(archivos, r).tieneMiembro(nuevo));
    if (otro) return `Ya hay algo que se llama así en ${otro}, o en lo que hereda.`;
  }
  // Donde se usa sin un punto delante, puede haber ya otra cosa con ese nombre.
  const choca = usos.find((u) => u.seguro && !/\.$/.test(u.texto.slice(0, u.columna)) && ayudanteDe(archivos, u.ruta).ocupado(archivos[u.ruta], u.i, nuevo));
  return choca ? `Ya hay algo que se llama así en ${choca.ruta}, línea ${choca.linea + 1}.` : null;
}

/** Los archivos que cambian, ya cambiados: ruta → texto. */
export function renombrar(archivos, simbolo, usos, nuevo) {
  return conUsos(archivos, usosEnDatos(archivos, simbolo, nuevo), usos, nuevo);
}

/** Junta los datos ya cambiados con los usos marcados del código. */
export function conUsos(archivos, datos, usos, nuevo) {
  const cambios = Object.fromEntries(datos.map((d) => [d.ruta, d.texto]));
  for (const [ruta, suyos] of Map.groupBy(usos.filter((u) => u.marcado), (u) => u.ruta)) {
    cambios[ruta] = suyos.reduceRight((texto, { i, largo }) => texto.slice(0, i) + nuevo + texto.slice(i + largo), archivos[ruta]);
  }
  return cambios;
}
