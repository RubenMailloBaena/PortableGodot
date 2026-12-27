// Navegación: por dónde puede andar un personaje dentro de una NavigationRegion2D o 3D. Lo calcula el visor (datos/visor_2d.gd y
// visor_3d.gd) al tocar Calcular en Vista; mover al personaje es cosa de los scripts del usuario.
import { heredado } from "./propiedades.js";
import { recursoPropio } from "./puntos.js";

export const esRegion = (nodo) => /^NavigationRegion[23]D$/.test(nodo.tipo);

/** Guarda lo calculado en el nodo. */
export function guardarZona(nodo, { vertices, polygons }) {
  const recurso = nodo.tipo === "NavigationRegion3D"
    ? recursoPropio(nodo, "navigation_mesh", "NavigationMesh") : recursoPropio(nodo, "navigation_polygon", "NavigationPolygon");
  recurso.props = { vertices, polygons, ...Object.fromEntries(Object.entries(recurso.props).filter(([n]) => !/^(vertices|polygons)$/.test(n))) };
}

// ---------- En el Inspector ----------

export const esDeNavegacion = (tipo) => /^(NavigationMesh|NavigationPolygon|Curve[23]D)$/.test(tipo);

/** Los que al cambiar hacen aparecer o desaparecer otras propiedades. */
export const MANDAN = /parsed_geometry_type$|source_geometry_mode$/;

const SOLO_MALLAS = 0, HIJOS = 0; // parsed_geometry_type y source_geometry_mode

/** Si una propiedad sirve de algo ahora mismo, con las reglas del editor. Los puntos de una curva se cambian en Vista. */
export function sirve(objeto, nombre) {
  const valor = (n) => Number(objeto.props[n] ?? heredado(objeto, n));
  const prefijo = objeto.tipo === "NavigationMesh" ? "geometry_" : "";
  if (nombre === "point_count" || nombre.startsWith("filter_baking_aabb")) return false;
  if (nombre.endsWith("collision_mask")) return valor(`${prefijo}parsed_geometry_type`) !== SOLO_MALLAS;
  if (nombre.endsWith("group_name")) return valor(`${prefijo}source_geometry_mode`) !== HIJOS;
  return true;
}
