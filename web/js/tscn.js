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
// Las señales conectadas de un nodo van en `conexiones`: { senal, hacia: nodo, metodo, otros }. Apuntan al
// nodo y no a su ruta, así que lo siguen si cambia de nombre o de sitio. Si se quita, no se escriben.
//
// Lo que la app no usa pero Godot escribe se conserva: los demás atributos de cada nodo, como
// sus grupos, en `otros`, y el uid de la escena en la raíz. Lo que no se sabría conservar es
// un error: mejor no abrir una escena que estropearla.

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

/** Lo que puede llevar recursos dentro de una lista o un diccionario. */
const CON_LISTAS = ["SpriteFrames", "AnimationPlayer", "AnimationLibrary", "Animation"];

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

/** @param {(ruta: string) => {tipo: string, base: object, guion: string | null}} original
 *    lo que una copia toma de su escena (ver js/archivos.js) */
export function leerTscn(texto, original) {
  const recursos = {}; // id → ruta sin "res://"
  const propios = {}; // id → { tipo, props }
  // Godot escribe cada recurso antes de usarlo, así que ya está leído.
  const recurso = (texto) => {
    const [, clase, id] = texto.match(/^(Ext|Sub)Resource\("(.+)"\)$/) ?? [];
    if (clase === "Sub") return propios[id];
    const archivo = recursos[id];
    return archivo && esBinario(archivo) ? { tipo: tipoDe(archivo), ruta: archivo } : undefined;
  };
  const enlazar = (props, tipo) => {
    for (const [clave, valor] of Object.entries(props)) {
      const directo = recurso(valor);
      const trozos = CON_LISTAS.includes(tipo) ? valor.split(/(\b(?:Ext|Sub)Resource\("[^"\\]+"\))/) : [valor];
      const enlazados = trozos.map((t, i) => (i % 2 ? recurso(t) : t)); // Los impares son los recursos.
      if (directo) props[clave] = directo;
      else if (enlazados.some((t) => t === undefined || (typeof t === "string" && nombraRecurso(t)))) {
        throw new Error(`usa un recurso que aún no se admite (${clave})`);
      } else if (enlazados.length > 1) props[clave] = enlazados;
    }
    return props;
  };
  let raiz = null;
  const buscar = (ruta) => (ruta === "." ? raiz : ruta.split("/").reduce((n, nombre) => {
    const hijo = n?.hijos.find((h) => h.nombre === nombre);
    if (!hijo && n?.instancia) throw new Error(`usa algo de dentro de ${n.nombre}, que es otra escena, y eso aún no se admite`);
    return hijo;
  }, raiz));
  let uid;
  for (const { tipo, atributos, props } of secciones(texto)) {
    if (tipo === "gd_scene") {
      uid = atributos.uid;
    } else if (tipo === "ext_resource") {
      recursos[sinComillas(atributos.id)] = sinComillas(atributos.path).replace("res://", "");
    } else if (tipo === "sub_resource") {
      const clase = sinComillas(atributos.type);
      propios[sinComillas(atributos.id)] = { tipo: clase, props: enlazar(props, clase) };
    } else if (tipo === "node") {
      const { script, ...resto } = props;
      const externo = (valor) => recursos[valor?.match(/^ExtResource\("(.+)"\)$/)?.[1]];
      const instancia = externo(atributos.instance);
      const nombre = sinComillas(atributos.name);
      if (script && !externo(script)) throw new Error(`el script del nodo ${nombre} no está en un archivo aparte, y eso aún no se admite`);
      if (!instancia && !atributos.type) {
        throw new Error(`el nodo ${nombre} cambia algo de dentro de otra escena, y eso aún no se admite`);
      }
      const nodo = {
        nombre,
        tipo: instancia ? null : sinComillas(atributos.type),
        script: externo(script) ?? null,
        props: enlazar(resto, atributos.type && sinComillas(atributos.type)),
        hijos: [],
      };
      const { name, type, parent, instance, ...otros } = atributos;
      if (Object.keys(otros).length) nodo.otros = otros;
      if (instancia) {
        const { tipo, base, guion } = original(instancia);
        Object.assign(nodo, { tipo, instancia, base, guion });
      }
      if (!atributos.parent) {
        raiz = nodo;
        if (uid) raiz.uid = uid;
      } else {
        const ruta = sinComillas(atributos.parent);
        const padre = buscar(ruta);
        if (!padre) throw new Error(`Escena .tscn no válida: falta el nodo ${ruta}`);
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

/** @param {string} carpeta dónde están las demás escenas y los scripts */
export function escribirTscn(raiz, carpeta = "res://") {
  const externos = []; // Líneas [ext_resource], sin su id.
  const externo = (tipo, ruta, donde = carpeta) => {
    const linea = `[ext_resource type="${tipo}" path=${comillas(donde + ruta)}`;
    if (!externos.includes(linea)) externos.push(linea);
    return `ExtResource("${externos.indexOf(linea) + 1}")`;
  };
  const propios = new Map(); // recurso → id
  let subrecursos = "";
  let nodos = "";
  const rutas = new Map(); // nodo → ruta
  const escribirValor = (valor) => (typeof valor !== "object" ? valor
    : Array.isArray(valor) ? valor.map(escribirValor).join("")
      : valor.ruta ? externo(valor.tipo, valor.ruta, "res://") // Lo que no es texto no cambia de carpeta.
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
  const visitar = (nodo, padre) => {
    nodos += `\n[node name=${comillas(nodo.nombre)}`;
    if (!nodo.instancia) nodos += ` type=${comillas(nodo.tipo)}`;
    if (padre !== null) nodos += ` parent=${comillas(padre)}`;
    if (nodo.instancia) nodos += ` instance=${externo("PackedScene", nodo.instancia, esBinario(nodo.instancia) ? "res://" : carpeta)}`;
    for (const [clave, valor] of Object.entries(nodo.otros ?? {})) nodos += ` ${clave}=${valor}`;
    nodos += "]\n";
    if (nodo.script) nodos += `script = ${externo("Script", nodo.script)}\n`;
    nodos += escribirProps(nodo.props);
    const ruta = padre === null ? "." : padre === "." ? nodo.nombre : `${padre}/${nodo.nombre}`;
    rutas.set(nodo, ruta);
    for (const hijo of nodo.hijos) visitar(hijo, ruta);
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
  const recursos = externos.map((linea, i) => `${linea} id="${i + 1}"]\n`).join("");
  return `[gd_scene format=3${raiz.uid ? ` uid=${raiz.uid}` : ""}]\n${recursos && "\n" + recursos}${subrecursos}${nodos}${conexiones && "\n" + conexiones}`;
}
