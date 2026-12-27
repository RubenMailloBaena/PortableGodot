// Las partículas: qué propiedades se enseñan de sus nodos y de su material, y cómo empieza un material nuevo.
import { heredado } from "./propiedades.js";

export const esEmisor = (tipo) => /^[GC]PUParticles[23]D$/.test(tipo);
export const esDeParticulas = (tipo) => esEmisor(tipo) || tipo === "ParticleProcessMaterial";

/** Los que al cambiar hacen aparecer o desaparecer otras propiedades. */
export const MANDAN = /^(emission_shape|collision_mode|turbulence_enabled|use_\w+|split_scale|draw_passes|particle_flag_disable_z|transform_align)$/;

// Lo que el renderizador web de Godot no sabe hacer: estelas y partículas que sueltan otras.
const NO_EN_WEB = /^(trail_|sub_emitter)/;

const [ESFERA, SUPERFICIE, CAJA, PUNTOS, PUNTOS_CON_DIRECCION, ANILLO] = [1, 2, 3, 4, 5, 6]; // emission_shape
const RIGIDA = 1; // collision_mode
const DE_FORMA = [[/^emission_sphere_radius$/, [ESFERA, SUPERFICIE]], [/^emission_(box|rect)_extents$/, [CAJA]], [/^emission_ring_/, [ANILLO]],
  [/^emission_normal(s|_texture)$/, [PUNTOS_CON_DIRECCION]], [/^emission_(point|color)/, [PUNTOS, PUNTOS_CON_DIRECCION]]];

/** Si una propiedad pinta algo ahora mismo. Son las reglas del editor (_validate_property de cada clase). */
export function sirve(objeto, nombre) {
  if (NO_EN_WEB.test(nombre)) return false;
  const valor = (n) => objeto.props[n] ?? heredado(objeto, n);
  const activo = (n) => valor(n) === "true";
  const formas = DE_FORMA.find(([patron]) => patron.test(nombre))?.[1];
  if (formas) return formas.includes(Number(valor("emission_shape")));
  if (nombre === "seed") return activo("use_fixed_seed");
  if (nombre.startsWith("scale_curve_")) return activo("split_scale");
  if (/^draw_pass_\d/.test(nombre)) return Number(nombre.at(-1)) <= Number(valor("draw_passes"));
  if (nombre === "transform_align_axis") return valor("transform_align") === "4"; // Local Billboard
  if (nombre === "transform_align_channel_filter") return valor("transform_align") === "1";
  if (objeto.tipo === "CPUParticles3D") return !nombre.startsWith("orbit_") || activo("particle_flag_disable_z");
  if (objeto.tipo !== "ParticleProcessMaterial") return true;
  if (/^turbulence_(?!enabled$)/.test(nombre)) return activo("turbulence_enabled");
  if (/^collision_(friction|bounce)$/.test(nombre)) return Number(valor("collision_mode")) === RIGIDA;
  if (/^rotation_velocity_3d_/.test(nombre)) return activo("use_rotation_velocity_3d");
  if (/^rotation_3d_/.test(nombre)) return activo("use_rotation_3d") && !activo("particle_flag_disable_z");
  if (/^scale_3d_/.test(nombre)) return activo("use_scale_3d");
  if (/^scale_(min|max)$/.test(nombre)) return !activo("use_scale_3d");
  if (/^(directional_velocity|scale_over_velocity)_(min|max)$/.test(nombre)) return Boolean(objeto.props[nombre.replace(/m(in|ax)$/, "curve")]);
  if (/^orbit_velocity_(min|max)$/.test(nombre)) return Boolean(objeto.props.orbit_velocity_curve) || activo("particle_flag_disable_z");
  return true;
}

/** Un recurso recién creado para una propiedad de `objeto`. Godot adapta el material de las partículas 2D, porque está pensado para 3D. */
export const crearRecurso = (tipo, objeto) => ({ tipo, props: tipo === "ParticleProcessMaterial" && objeto.tipo === "GPUParticles2D"
  ? { particle_flag_disable_z: "true", gravity: "Vector3(0, 98, 0)" } : {} });
