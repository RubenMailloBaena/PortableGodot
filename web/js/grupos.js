// Los grupos de un nodo ("enemigos"), que un script usa con is_in_group() o get_nodes_in_group(). No sabe nada de la interfaz.
//
// Los que se le ponen a un nodo están en la cabecera del nodo (`otros.groups`, en js/tscn.js). Una copia tiene además los de la raíz
// de su escena (`grupos`), y Godot no deja quitárselos.
import { comillas, sinComillas } from "./tscn.js";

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
  const globales = archivos["project.godot"].match(/^\[global_group\]\n([^]*?)(?=^\[\w+\]|(?![^]))/m)?.[1] ?? "";
  for (const [, nombre] of globales.matchAll(/^"?([^"\n=]+)"?="/gm)) anotar(nombre);
  for (const ruta of Object.keys(archivos).sort()) {
    if (ruta.endsWith(".tscn")) {
      for (const [, lista] of archivos[ruta].matchAll(/^\[node .*?\bgroups=((?:\[|PackedStringArray\()(?:"(?:[^"\\]|\\.)*"|[^"\])])*)/gm)) {
        for (const g of enLista(lista)) anotar(g, ruta);
      }
    } else if (ruta.endsWith(".gd")) {
      for (const [, nombre] of archivos[ruta].matchAll(/^[^#\n]*\badd_to_group\(\s*&?"([^"\n]+)"/gm)) anotar(nombre, ruta);
    }
  }
  return new Map([...donde].sort(([a], [b]) => a.localeCompare(b)).map(([g, rutas]) => [g, [...rutas]]));
}
