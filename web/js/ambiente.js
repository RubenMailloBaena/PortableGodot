// El ambiente de una escena 3D: el cielo, la luz ambiental, la niebla y los efectos (WorldEnvironment y su Environment).
import { crearNodo, recorrer } from "./escena.js";
import { heredado } from "./propiedades.js";

/** Los que al cambiar hacen aparecer o desaparecer otras propiedades. */
export const MANDAN = /^(background_mode|ambient_light_source|reflected_light_source|tonemap_mode|fog_mode|\w+_enabled)$/;

// Lo que el renderizador web de Godot no sabe hacer: solo funciona en Forward+.
const NO_EN_WEB = new RegExp("^(ssr_|ssil_|sdfgi_|volumetric_fog_|glow_(levels|normalized|strength|mix|blend_mode|map)|" +
  "ssao_(?!enabled$|radius$|intensity$)|background_(intensity|camera_feed_id)$)");

const [COLOR, CIELO, CANVAS] = [1, 2, 3]; // background_mode
const [AMBIENTE_NO, AMBIENTE_COLOR, AMBIENTE_CIELO] = [1, 2, 3]; // ambient_light_source
const REFLEJO_CIELO = 2; // reflected_light_source
const [LINEAL, AGX] = [0, 4]; // tonemap_mode

/** Si una propiedad de un Environment pinta algo ahora mismo. Son las reglas del editor (Environment::_validate_property). */
export function sirve(entorno, nombre) {
  if (NO_EN_WEB.test(nombre)) return false;
  const numero = (n) => Number(entorno.props[n] ?? heredado(entorno, n));
  const activo = (n) => (entorno.props[n] ?? heredado(entorno, n)) === "true";
  const [fondo, ambiente, tono] = ["background_mode", "ambient_light_source", "tonemap_mode"].map(numero);
  const grupo = nombre.match(/^(ssao|glow|fog|adjustment)_(?!enabled$)/)?.[1];
  if (grupo && !activo(`${grupo}_enabled`)) return false;
  if (/^sky(_|$)/.test(nombre) || nombre === "ambient_light_sky_contribution") {
    return fondo === CIELO || ambiente === AMBIENTE_CIELO || numero("reflected_light_source") === REFLEJO_CIELO;
  }
  if (nombre.startsWith("fog_depth_")) return numero("fog_mode") === 1;
  if (nombre === "fog_aerial_perspective") return fondo === CIELO;
  if (nombre === "ambient_light_color" || nombre === "ambient_light_energy") return ambiente !== AMBIENTE_NO;
  if (nombre === "tonemap_white") return tono !== LINEAL && tono !== AGX;
  if (nombre.startsWith("tonemap_agx_")) return tono === AGX;
  if (nombre === "background_color") return fondo === COLOR || ambiente === AMBIENTE_COLOR;
  if (nombre === "background_canvas_max_layer") return fondo === CANVAS;
  return true;
}

/** El primer WorldEnvironment de una escena. Godot solo hace caso a uno. */
export const ambienteDe = (raiz) => [...recorrer(raiz)].map((r) => r.nodo).find((n) => n.tipo === "WorldEnvironment");

/** Un WorldEnvironment con el cielo de Godot, para no tener que crear sus tres recursos uno a uno. */
export function crearCielo() {
  const nodo = crearNodo("WorldEnvironment");
  nodo.props.environment = { tipo: "Environment", props: {
    background_mode: String(CIELO),
    sky: { tipo: "Sky", props: { sky_material: { tipo: "ProceduralSkyMaterial", props: {} } } },
  } };
  return nodo;
}
