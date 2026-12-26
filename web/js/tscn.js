// Lectura y escritura de escenas en el formato de texto de Godot (.tscn).
//
// Escena en memoria: el nodo raíz. Cada nodo es
//   { nombre, tipo, script, props, hijos }
// donde script es una ruta ("principal.gd") o null, y props guarda el texto de cada
// valor tal como lo escribe Godot ("Vector2(1, 2)"), sin interpretarlo. La excepción son
// los recursos propios de la escena (una forma de colisión), que son { tipo, props }.

export const comillas = (t) => `"${t.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
export const sinComillas = (t) => t.slice(1, -1).replace(/\\(.)/gs, "$1");

/** Avanza desde i hasta el primer carácter que cumpla `fin`, sin contar los que
 *  estén dentro de textos entre comillas o de (), [] y {}. */
function saltar(texto, i, fin) {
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
        const hasta = saltar(dentro, igual + 1, esEspacio);
        seccion.atributos[dentro.slice(j, igual)] = dentro.slice(igual + 1, hasta);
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

export function leerTscn(texto) {
  const recursos = {}; // id → ruta sin "res://"
  const propios = {}; // id → { tipo, props }
  // Godot escribe cada recurso antes de usarlo, así que ya está leído.
  const enlazar = (props) => {
    for (const [clave, valor] of Object.entries(props)) {
      const id = valor.match(/^SubResource\("(.+)"\)$/)?.[1];
      if (id) props[clave] = propios[id];
    }
    return props;
  };
  let raiz = null;
  for (const { tipo, atributos, props } of secciones(texto)) {
    if (tipo === "gd_scene") continue;
    if (tipo === "ext_resource") {
      recursos[sinComillas(atributos.id)] = sinComillas(atributos.path).replace("res://", "");
    } else if (tipo === "sub_resource") {
      propios[sinComillas(atributos.id)] = { tipo: sinComillas(atributos.type), props: enlazar(props) };
    } else if (tipo === "node") {
      const { script, ...resto } = props;
      const id = script?.match(/^ExtResource\("(.+)"\)$/)?.[1];
      const nodo = {
        nombre: sinComillas(atributos.name),
        tipo: sinComillas(atributos.type),
        script: id ? recursos[id] : null,
        props: enlazar(resto),
        hijos: [],
      };
      if (!atributos.parent) {
        raiz = nodo;
      } else {
        const ruta = sinComillas(atributos.parent);
        const padre = ruta === "." ? raiz : ruta.split("/").reduce(
          (n, nombre) => n?.hijos.find((h) => h.nombre === nombre), raiz);
        if (!padre) throw new Error(`Escena .tscn no válida: falta el nodo ${ruta}`);
        padre.hijos.push(nodo);
      }
    } else {
      throw new Error(`Escena .tscn con una sección que aún no se admite: ${tipo}`);
    }
  }
  if (!raiz) throw new Error("La escena no tiene ningún nodo");
  return raiz;
}

export function escribirTscn(raiz) {
  const scripts = [];
  const propios = new Map(); // recurso → id
  let subrecursos = "";
  let nodos = "";
  const escribirProps = (props) => Object.entries(props).map(([clave, valor]) =>
    `${clave} = ${typeof valor === "object" ? `SubResource("${idDe(valor)}")` : valor}\n`).join("");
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
    nodos += `\n[node name=${comillas(nodo.nombre)} type=${comillas(nodo.tipo)}`;
    nodos += padre === null ? "]\n" : ` parent=${comillas(padre)}]\n`;
    if (nodo.script) {
      if (!scripts.includes(nodo.script)) scripts.push(nodo.script);
      nodos += `script = ExtResource("${scripts.indexOf(nodo.script) + 1}")\n`;
    }
    nodos += escribirProps(nodo.props);
    const ruta = padre === null ? "." : padre === "." ? nodo.nombre : `${padre}/${nodo.nombre}`;
    for (const hijo of nodo.hijos) visitar(hijo, ruta);
  };
  visitar(raiz, null);
  const recursos = scripts.map((s, i) =>
    `[ext_resource type="Script" path=${comillas("res://" + s)} id="${i + 1}"]\n`).join("");
  return `[gd_scene format=3]\n${recursos && "\n" + recursos}${subrecursos}${nodos}`;
}
