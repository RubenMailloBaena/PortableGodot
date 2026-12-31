// Los grupos de un nodo ("enemigos"), que un script usa con is_in_group() o get_nodes_in_group(). No sabe nada de la interfaz.
//
// Los que se le ponen a un nodo están en la cabecera del nodo (`otros.groups`, en js/tscn.js). Una copia tiene además los de la raíz
// de su escena (`grupos`), y Godot no deja quitárselos.
import { comillas, sinComillas } from "./tscn.js";

const EN_ESCENA = /^\[node .*?\bgroups=((?:\[|PackedStringArray\()(?:"(?:[^"\\]|\\.)*"|[^"\])])*)/gm;
const GLOBALES = /^\[global_group\]\n([^]*?)(?=^\[\w+\]|(?![^]))/m;
const TEXTO = /"(?:[^"\\]|\\.)*"/g;
const enLista = (valor) => (valor?.match(TEXTO) ?? []).map(sinComillas);

export const propios = (nodo) => enLista(nodo.otros?.groups);
export const heredados = (nodo) => nodo.grupos ?? [];
export const gruposDe = (nodo) => [...new Set([...heredados(nodo), ...propios(nodo)])];

export function ponerGrupo(nodo, nombre, si) {
  const lista = propios(nodo).filter((g) => g !== nombre);
  if (si) lista.push(nombre);
  const { groups, ...resto } = nodo.otros ?? {};
  nodo.otros = lista.length ? { ...resto, groups: `[${lista.map(comillas).join(", ")}]` } : resto;
}

/** Todos los del proyecto: grupo → escenas y scripts donde se pone. */
export function gruposEn(archivos) {
  const donde = new Map();
  const anotar = (grupo, ruta) => {
    if (!donde.has(grupo)) donde.set(grupo, new Set());
    if (ruta) donde.get(grupo).add(ruta);
  };
  // Los que el editor llama globales: existen aunque no los tenga nadie.
  const globales = archivos["project.godot"].match(GLOBALES)?.[1] ?? "";
  for (const [, nombre] of globales.matchAll(/^"?([^"\n=]+)"?="/gm)) anotar(nombre);
  for (const ruta of Object.keys(archivos).sort()) {
    if (ruta.endsWith(".tscn")) {
      for (const [, lista] of archivos[ruta].matchAll(EN_ESCENA)) {
        for (const g of enLista(lista)) anotar(g, ruta);
      }
    } else if (ruta.endsWith(".gd")) {
      for (const [, nombre] of archivos[ruta].matchAll(/^[^#\n]*\badd_to_group\(\s*&?"([^"\n]+)"/gm)) anotar(nombre, ruta);
    }
  }
  return new Map([...donde].sort(([a], [b]) => a.localeCompare(b)).map(([g, rutas]) => [g, [...rutas]]));
}

// ---------- Cambiar el nombre de un grupo en todo el proyecto ----------

const EN_CODIGO = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|#.*/g;
const PIDE_GRUPO = /\b(?:(?:is_in|add_to|remove_from|has|get_nodes_in|get_first_node_in|get_node_count_in|call|notify|set)_group\(|(?:call|notify|set)_group_flags\([^,()]*,)\s*[&^]?$/;

/** Dónde se nombra en los scripts, con la forma de `usosEnCodigo` (js/renombrar.js). Un texto igual que no se le da a una función de grupos es dudoso. */
export function usosDeGrupo(archivos, nombre) {
  const buscado = comillas(nombre).slice(1, -1);
  return Object.keys(archivos).filter((r) => r.endsWith(".gd") && archivos[r].includes(buscado)).sort().flatMap((ruta) => {
    let inicio = 0;
    return archivos[ruta].split("\n").flatMap((texto, linea) => {
      const desde = inicio;
      inicio += texto.length + 1;
      return [...texto.matchAll(EN_CODIGO)].filter(([t]) => t[0] !== "#" && t.slice(1, -1) === buscado).map(({ index }) => {
        const seguro = PIDE_GRUPO.test(texto.slice(0, index));
        return { ruta, i: desde + index + 1, linea, columna: index + 1, largo: buscado.length, texto, seguro, marcado: seguro || /gr(ou|u)p/i.test(texto.slice(0, index)) };
      });
    });
  });
}

/** Las escenas y el project.godot que lo llevan, ya cambiados: [{ ruta, texto, nodos }]. */
export function grupoEnDatos(archivos, nombre, nuevo) {
  const cambiados = Object.keys(archivos).filter((r) => r.endsWith(".tscn")).sort().map((ruta) => {
    let nodos = 0;
    const texto = archivos[ruta].replace(EN_ESCENA, (todo, lista) => {
      const otra = lista.replace(TEXTO, (t) => (sinComillas(t) === nombre ? comillas(nuevo) : t));
      if (enLista(lista).includes(nombre)) nodos++;
      return todo.slice(0, todo.length - lista.length) + otra;
    });
    return { ruta, texto, nodos };
  }).filter((d) => d.nodos);
  const proyecto = archivos["project.godot"];
  const clave = /^\w+$/.test(nuevo) ? nuevo : comillas(nuevo);
  const texto = proyecto.replace(GLOBALES, (seccion) => seccion.split("\n")
    .map((l) => (l.match(/^"?([^"=]+)"?=/)?.[1] === nombre ? clave + l.slice(l.indexOf("=")) : l)).join("\n"));
  return texto === proyecto ? cambiados : [...cambiados, { ruta: "project.godot", texto, nodos: 0 }];
}

/** Por qué no vale un nombre, o null. */
export function revisarGrupo(archivos, nombre, nuevo) {
  if (!nuevo) return "Escribe un nombre.";
  if (/["'\\\n]/.test(nuevo)) return "No puede llevar comillas ni barras invertidas.";
  if (nuevo === nombre) return "Es el mismo nombre.";
  return gruposEn(archivos).has(nuevo) ? "Ya hay un grupo con ese nombre." : null;
}
