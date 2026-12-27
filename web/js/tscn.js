// Lectura y escritura de escenas en el formato de texto de Godot (.tscn).
//
// Escena en memoria: el nodo raíz. Cada nodo es
//   { nombre, tipo, script, props, hijos }
// donde script es una ruta ("principal.gd") o null, y props guarda el texto de cada
// valor tal como lo escribe Godot ("Vector2(1, 2)"), sin interpretarlo. La excepción son
// los recursos propios de la escena (una forma de colisión), que son { tipo, props }.
//
// Una imagen o un sonido del proyecto es { tipo, ruta }; por ejemplo, tipo "Texture2D".
// Las animaciones llevan recursos en medio del texto: su valor es una lista de trozos, unos de texto y otros
// recursos (ver js/fotogramas.js y js/animaciones.js).
//
// Un nodo que es una copia de otra escena, o de un modelo .glb, lleva además { instancia, base, guion }: la ruta
// de esa escena y las propiedades y el script que toma de ella. Su tipo también sale de allí.
//
// Si un modelo está abierto por dentro (ver js/por_dentro.js), lleva `abierto`, y sus hijos con `dentro` son los del modelo.
//
// Un recurso que está en su propio archivo de texto (.tres), como unas casillas, también es { tipo, ruta }. Se lee y se
// escribe aparte, con leerTres y escribirTres. Los de un tipo del usuario son { tipo: "Resource", ruta } (ver js/propios.js), y su
// script, { tipo: "Script", ruta }. Un shader (.gdshader) es { tipo: "Shader", ruta }, y una escena guardada en una variable
// @export, { tipo: "PackedScene", ruta }.
//
// Las señales conectadas de un nodo van en `conexiones`: { senal, hacia: nodo, metodo, otros }. Apuntan al
// nodo y no a su ruta, así que lo siguen si cambia de nombre o de sitio. Si se quita, no se escriben.
//
// Lo que la app no usa pero Godot escribe se conserva: los demás atributos de cada nodo, como
// sus grupos, en `otros`, y el uid de la escena en la raíz. Lo que no se sabría conservar es
// un error: mejor no abrir una escena que estropearla.

import { nombreLibre } from "./escena.js";
import { esBinario, tipoDe } from "./recursos.js";

export const comillas = (t) => `"${t.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
export const sinComillas = (t) => t.slice(1, -1).replace(/\\(.)/gs, "$1");

/** Avanza desde i hasta el primer carácter que cumpla `fin`, sin contar los que
 *  estén dentro de textos entre comillas o de (), [] y {}. */
export function saltar(texto, i, fin) {
  let nivel = 0;
  for (; i < texto.length; i++) {
    const c = texto[i];
    if (nivel === 0 && fin(c)) break;
    if (c === '"') {
      for (i++; i < texto.length && texto[i] !== '"'; i++) if (texto[i] === "\\") i++;
    } else if ("([{".includes(c)) nivel++;
    else if (")]}".includes(c)) nivel--;
  }
  return i;
}

const esEspacio = (c) => /\s/.test(c);

/** ¿Hay un recurso en este valor, sin contar lo que esté entre comillas? */
const nombraRecurso = (valor) => /\b(Ext|Sub)Resource\(/.test(valor.replace(/"(?:[^"\\]|\\.)*"/gs, '""'));

/** ¿Es una lista o un diccionario? Pueden llevar recursos dentro. */
const esLista = (valor) => /^([[{]|(Array|Dictionary)\[)/.test(valor);

/** Divide el archivo en secciones: [tipo clave=valor ...] y sus propiedades. */
function secciones(texto) {
  const lista = [];
  let i = 0;
  while (true) {
    while (i < texto.length && esEspacio(texto[i])) i++;
    if (i >= texto.length) return lista;
    if (texto[i] === ";") {
      i = saltar(texto, i, (c) => c === "\n");
    } else if (texto[i] === "[") {
      const cierre = saltar(texto, i + 1, (c) => c === "]");
      const dentro = texto.slice(i + 1, cierre);
      let j = saltar(dentro, 0, esEspacio);
      const seccion = { tipo: dentro.slice(0, j), atributos: {}, props: {} };
      while (j < dentro.length) {
        while (j < dentro.length && esEspacio(dentro[j])) j++;
        const igual = dentro.indexOf("=", j);
        if (igual < 0) break;
        let desde = igual + 1;
        while (esEspacio(dentro[desde] ?? "")) desde++; // Godot escribe "binds= [1]".
        const hasta = saltar(dentro, desde, esEspacio);
        seccion.atributos[dentro.slice(j, igual)] = dentro.slice(desde, hasta);
        j = hasta;
      }
      lista.push(seccion);
      i = cierre + 1;
    } else {
      const igual = texto.indexOf("=", i);
      if (igual < 0 || !lista.length) throw new Error("Escena .tscn no válida");
      const hasta = saltar(texto, igual + 1, (c) => c === "\n");
      lista.at(-1).props[texto.slice(i, igual).trim()] = texto.slice(igual + 1, hasta).trim();
      i = hasta;
    }
  }
}

/** Los recursos en archivos de texto que puede usar una escena. */
const EN_TRES = ["TileSet", "Resource", "Theme", "LabelSettings", "FontVariation", "StyleBox", "StyleBoxFlat", "StyleBoxTexture", "StyleBoxEmpty", "StyleBoxLine"];

/** Los recursos de un archivo, según se van leyendo: los de fuera y los propios. */
function crearLector() {
  const recursos = {}; // id → ruta sin "res://"
  const tipos = {}; // id → tipo que dice el archivo
  const propios = {}; // id → { tipo, props }
  // Godot escribe cada recurso antes de usarlo, así que ya está leído.
  const recurso = (texto) => {
    const [, clase, id] = texto.match(/^(Ext|Sub)Resource\("(.+)"\)$/) ?? [];
    if (clase === "Sub") return propios[id];
    const archivo = recursos[id];
    if (archivo?.endsWith(".tres") && EN_TRES.includes(tipos[id])) return { tipo: tipos[id], ruta: archivo };
    if (archivo?.endsWith(".gdshader")) return { tipo: "Shader", ruta: archivo };
    if (archivo?.endsWith(".tscn")) return { tipo: "PackedScene", ruta: archivo };
    if (archivo?.endsWith(".gd")) return { tipo: "Script", ruta: archivo };
    return archivo && esBinario(archivo) ? { tipo: tipoDe(archivo), ruta: archivo } : undefined;
  };
  const enlazar = (props) => {
    for (const [clave, valor] of Object.entries(props)) {
      const directo = recurso(valor);
      const trozos = esLista(valor) ? valor.split(/(\b(?:Ext|Sub)Resource\("[^"\\]+"\))/) : [valor];
      const enlazados = trozos.map((t, i) => (i % 2 ? recurso(t) : t)); // Los impares son los recursos.
      if (directo) props[clave] = directo;
      else if (enlazados.some((t) => t === undefined || (typeof t === "string" && nombraRecurso(t)))) {
        throw new Error(`usa un recurso que aún no se admite (${clave})`);
      } else if (enlazados.length > 1) props[clave] = enlazados;
    }
    return props;
  };
  /** Anota la sección si es un recurso. Devuelve si lo era. */
  const anotar = ({ tipo, atributos, props }) => {
    if (tipo === "ext_resource") {
      const id = sinComillas(atributos.id);
      recursos[id] = sinComillas(atributos.path).replace("res://", "");
      tipos[id] = sinComillas(atributos.type);
    } else if (tipo === "sub_resource") {
      const clase = sinComillas(atributos.type);
      propios[sinComillas(atributos.id)] = { tipo: clase, props: enlazar(props) };
    } else return false;
    return true;
  };
  return { recursos, enlazar, anotar };
}

/** Pone entre los hijos de una copia de un modelo los que lleva dentro.
 *  @param {object[] | undefined} arbol lo que dice el conversor. Sin él, solo se sabrá lo que nombre la escena */
export function abrirModelo(nodo, arbol = []) {
  const deDentro = ({ hijos, ...resto }) => ({ ...resto, script: null, props: {}, dentro: nodo.instancia, hijos: hijos.map(deDentro) });
  const suyos = nodo.hijos;
  nodo.abierto = true;
  nodo.hijos = arbol.map(deDentro);
  for (const hijo of suyos) {
    hijo.nombre = nombreLibre(nodo, hijo.nombre);
    nodo.hijos.push(hijo);
  }
}

/** @param {(ruta: string) => {tipo: string, base: object, guion: string | null, grupos: string[], arbol?: object[]}} original
 *    lo que una copia toma de su escena (ver js/archivos.js) */
export function leerTscn(texto, original) {
  const { recursos, enlazar, anotar } = crearLector();
  let raiz = null;
  const arboles = new Map(); // Copia de un modelo → lo que lleva dentro.
  const hijoDe = (n, nombre) => {
    const buscado = () => n.hijos.find((h) => h.nombre === nombre);
    if (buscado()) return buscado();
    if (n.instancia && !n.abierto) {
      if (!arboles.has(n)) throw new Error(`usa algo de dentro de ${n.nombre}, que es otra escena, y eso aún no se admite`);
      abrirModelo(n, arboles.get(n));
    }
    // No está en el modelo, porque ha cambiado o no se ha podido leer: se conserva.
    if (!buscado() && (n.abierto || n.dentro)) n.hijos.push({ nombre, tipo: "Node", script: null, props: {}, hijos: [], base: {}, dentro: n.dentro ?? n.instancia, falta: true });
    return buscado();
  };
  const buscar = (ruta) => (ruta === "." ? raiz : ruta.split("/").reduce((n, nombre) => n && hijoDe(n, nombre), raiz));
  let uid;
  const todas = secciones(texto);
  const abiertas = new Set(todas.filter((s) => s.tipo === "editable").map((s) => sinComillas(s.atributos.path)));
  for (const seccion of todas) {
    const { tipo, atributos, props } = seccion;
    if (tipo === "editable" || anotar(seccion)) continue;
    if (tipo === "gd_scene") {
      uid = atributos.uid;
    } else if (tipo === "node") {
      const { script, ...resto } = props;
      const externo = (valor) => recursos[valor?.match(/^ExtResource\("(.+)"\)$/)?.[1]];
      const instancia = externo(atributos.instance);
      const nombre = sinComillas(atributos.name);
      if (script && !externo(script)) throw new Error(`el script del nodo ${nombre} no está en un archivo aparte, y eso aún no se admite`);
      const { name, type, parent, instance, parent_id_path, ...otros } = atributos; // Los números de `parent_id_path` cambiarían al moverlo.
      const enPadre = parent && sinComillas(parent);
      if (!instancia && !type) { // Cambia algo de dentro de una copia.
        const nodo = parent && buscar(enPadre === "." ? nombre : `${enPadre}/${nombre}`);
        if (!nodo?.dentro) throw new Error(`el nodo ${nombre} cambia algo de dentro de otra escena, y eso aún no se admite`);
        const { index, unique_id, ...suyos } = otros; // Son los del modelo.
        Object.assign(nodo, { script: externo(script) ?? null, props: enlazar(resto) }, Object.keys(suyos).length && { otros: suyos });
        continue;
      }
      const nodo = {
        nombre,
        tipo: instancia ? null : sinComillas(atributos.type),
        script: externo(script) ?? null,
        props: enlazar(resto),
        hijos: [],
      };
      if (Object.keys(otros).length) nodo.otros = otros;
      if (instancia) {
        const { tipo, base, guion, grupos, arbol } = original(instancia);
        Object.assign(nodo, { tipo, instancia, base, guion, grupos });
        const abierta = !parent || abiertas.has(enPadre === "." ? nombre : `${enPadre}/${nombre}`); // Una escena hecha a partir de otra lo está siempre.
        if (esBinario(instancia)) { // Un modelo.
          arboles.set(nodo, arbol);
          if (abierta) abrirModelo(nodo, arbol);
        } else if (abierta && parent) throw new Error(`abre por dentro ${nombre}, que es otra escena, y eso aún no se admite`);
      }
      if (!parent) {
        raiz = nodo;
        if (uid) raiz.uid = uid;
      } else {
        const padre = buscar(enPadre);
        if (!padre) throw new Error(`Escena .tscn no válida: falta el nodo ${enPadre}`);
        padre.hijos.push(nodo);
      }
    } else if (tipo === "connection") {
      const { signal, from, to, method, ...otros } = atributos;
      const senal = sinComillas(signal);
      if (/\b(Ext|Sub)Resource\(/.test(Object.values(otros).join())) {
        throw new Error(`la conexión de ${senal} lleva un recurso, y eso aún no se admite`);
      }
      const [desde, hacia] = [from, to].map((r) => buscar(sinComillas(r)));
      // Si falta alguno de los dos nodos, Godot tampoco la hace.
      if (!desde || !hacia) continue;
      desde.conexiones ??= [];
      desde.conexiones.push({ senal, hacia, metodo: sinComillas(method), otros });
    } else {
      throw new Error(`tiene una sección que aún no se admite (${tipo})`);
    }
  }
  if (!raiz) throw new Error("La escena no tiene ningún nodo");
  return raiz;
}

/** Lee un recurso de un archivo .tres: { tipo, props, uid, clase }. `clase` es el class_name de su script, si lo tiene. */
export function leerTres(texto) {
  const { enlazar, anotar } = crearLector();
  const recurso = { props: {} };
  for (const seccion of secciones(texto)) {
    if (anotar(seccion)) continue;
    if (seccion.tipo === "gd_resource") {
      const { type, script_class: clase, uid } = seccion.atributos;
      Object.assign(recurso, { tipo: sinComillas(type), uid }, clase && { clase: sinComillas(clase) });
    } else if (seccion.tipo === "resource") recurso.props = enlazar(seccion.props);
    else throw new Error(`tiene una sección que aún no se admite (${seccion.tipo})`);
  }
  if (!recurso.tipo) throw new Error("Recurso .tres no válido");
  return recurso;
}

/** Los recursos que hacen falta para escribir un archivo, según se van usando. */
function crearEscritor(carpeta) {
  const externos = []; // Líneas [ext_resource], sin su id.
  const externo = (tipo, ruta, donde = carpeta) => {
    const linea = `[ext_resource type="${tipo}" path=${comillas(donde + ruta)}`;
    if (!externos.includes(linea)) externos.push(linea);
    return `ExtResource("${externos.indexOf(linea) + 1}")`;
  };
  const propios = new Map(); // recurso → id
  let subrecursos = "";
  const escribirValor = (valor) => (typeof valor !== "object" ? valor
    : Array.isArray(valor) ? valor.map(escribirValor).join("")
      : valor.ruta ? externo(valor.tipo, valor.ruta, esBinario(valor.ruta) ? "res://" : carpeta) // Lo que no es texto no cambia de carpeta.
        : `SubResource("${idDe(valor)}")`);
  const escribirProps = (props) => Object.entries(props).map(([clave, valor]) => `${clave} = ${escribirValor(valor)}\n`).join("");
  const idDe = (recurso) => {
    if (!propios.has(recurso)) {
      const dentro = escribirProps(recurso.props); // Antes, los recursos que usa este.
      const id = `${recurso.tipo}_${propios.size + 1}`;
      propios.set(recurso, id);
      subrecursos += `\n[sub_resource type=${comillas(recurso.tipo)} id="${id}"]\n${dentro}`;
    }
    return propios.get(recurso);
  };
  /** Lo que va al principio del archivo. */
  const cabecera = () => {
    const recursos = externos.map((linea, i) => `${linea} id="${i + 1}"]\n`).join("");
    return `${recursos && "\n" + recursos}${subrecursos}`;
  };
  return { externo, escribirProps, cabecera };
}

/** Las propiedades de un nodo que guardan otros nodos (ver `anotarNodo`, en js/exportadas.js), sin las que ya no tienen valor. */
function conNodos(valor, props) {
  const nombres = [...valor.matchAll(/"(?:[^"\\]|\\.)*"/g)].map(([n]) => n).filter((n) => sinComillas(n) in props);
  return nombres.length ? ` node_paths=PackedStringArray(${nombres.join(", ")})` : "";
}

const conUid = (uid) => (uid ? ` uid=${uid}` : "");

export function escribirTres({ tipo, props, uid, clase }) {
  const { escribirProps, cabecera } = crearEscritor("res://");
  const propias = escribirProps(props);
  return `[gd_resource type=${comillas(tipo)}${clase ? ` script_class=${comillas(clase)}` : ""} format=3${conUid(uid)}]\n${cabecera()}\n[resource]\n${propias}`;
}

/** @param {string} carpeta dónde están las demás escenas, los scripts, los shaders y los .tres */
export function escribirTscn(raiz, carpeta = "res://") {
  const { externo, escribirProps, cabecera } = crearEscritor(carpeta);
  let nodos = "";
  const rutas = new Map(); // nodo → ruta
  let abiertos = "";
  const visitar = (nodo, padre) => {
    const ruta = padre === null ? "." : padre === "." ? nodo.nombre : `${padre}/${nodo.nombre}`;
    rutas.set(nodo, ruta);
    if (!nodo.dentro || nodo.script || Object.keys(nodo.props).length || Object.keys(nodo.otros ?? {}).length) escribirNodo(nodo, padre);
    if (nodo.abierto && nodo !== raiz) abiertos += `[editable path=${comillas(ruta)}]\n`;
    for (const hijo of nodo.hijos) visitar(hijo, ruta);
  };
  const escribirNodo = (nodo, padre) => {
    nodos += `\n[node name=${comillas(nodo.nombre)}`;
    if (!nodo.instancia && !nodo.dentro) nodos += ` type=${comillas(nodo.tipo)}`;
    if (padre !== null) nodos += ` parent=${comillas(padre)}`;
    if (nodo.instancia) nodos += ` instance=${externo("PackedScene", nodo.instancia, esBinario(nodo.instancia) ? "res://" : carpeta)}`;
    for (const [clave, valor] of Object.entries(nodo.otros ?? {})) nodos += clave === "node_paths" ? conNodos(valor, nodo.props) : ` ${clave}=${valor}`;
    nodos += "]\n";
    if (nodo.script) nodos += `script = ${externo("Script", nodo.script)}\n`;
    nodos += escribirProps(nodo.props);
  };
  visitar(raiz, null);
  let conexiones = "";
  for (const [nodo, ruta] of rutas) {
    for (const { senal, hacia, metodo, otros } of nodo.conexiones ?? []) {
      if (!rutas.has(hacia)) continue;
      conexiones += `[connection signal=${comillas(senal)} from=${comillas(ruta)} to=${comillas(rutas.get(hacia))} method=${comillas(metodo)}`
        + Object.entries(otros).map(([clave, valor]) => ` ${clave}=${valor}`).join("") + "]\n";
    }
  }
  return `[gd_scene format=3${conUid(raiz.uid)}]\n${cabecera()}${nodos}${conexiones && "\n" + conexiones}${abiertos && "\n" + abiertos}`;
}
