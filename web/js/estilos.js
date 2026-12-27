// El aspecto de los nodos de interfaz: estilos (StyleBox), textos (LabelSettings) y fuentes con cambios (FontVariation).
// Dice qué se enseña de cada uno y en qué orden: un StyleBoxFlat tiene 27 propiedades, y casi siempre bastan siete.
import { seccionesDe } from "./propiedades.js";
import { leerValor, T } from "./valores.js";

/** Los tipos de propiedad que se eligen con estas filas. */
export const esDeAspecto = (texto) => /^(StyleBox\w*|LabelSettings|Font|FontFile|FontVariation)$/.test(texto);
export const admiteArchivo = (texto) => /^Font(File)?$/.test(texto);
/** Lo que se ve al editar el aspecto de un nodo en Vista. */
export const esAspectoDe = (p) => p.nombre.startsWith("theme_") || p.tipo === T.OBJECT && (p.texto === "Theme" || esDeAspecto(p.texto));

/** Lo que se puede crear para una propiedad: [tipo, para qué sirve]. */
export const creables = (texto) => [
  ["StyleBoxFlat", "Un color, con bordes, esquinas redondeadas y sombra"],
  ["StyleBoxTexture", "Una imagen tuya, que se estira sin deformar las esquinas"],
  ["StyleBoxEmpty", "Sin fondo"],
  ["StyleBoxLine", "Una línea"],
  ["LabelSettings", "Fuente, contorno y sombra"],
  ["FontVariation", "Negrita y separación entre letras"],
].filter(([tipo]) => tipo === texto || (texto === "StyleBox" && tipo.startsWith("StyleBox")) || (texto === "Font" && tipo === "FontVariation"));

const LADOS = ["left", "top", "right", "bottom"];
const ESQUINAS = ["top_left", "top_right", "bottom_right", "bottom_left"];
/** Un solo valor para los cuatro lados o las cuatro esquinas. */
const TODAS = Object.fromEntries([["corner_radius", "Corner Radius", ESQUINAS], ["border_width", "Border Width", LADOS],
  ["texture_margin", "Texture Margin", LADOS], ["content_margin", "Content Margin", LADOS]]
  .map(([nombre, etiqueta, partes]) => [nombre, { nombre, etiqueta, todas: partes.map((parte) => `${nombre}_${parte}`) }]));

// Lo que va primero, fuera de los grupos plegados. Lo demás queda en los suyos, debajo.
const PRIMERO = {
  StyleBoxFlat: ["bg_color", "corner_radius", "border_width", "border_color", "shadow_size", "shadow_color", "content_margin"],
  StyleBoxTexture: ["texture", "texture_margin", "modulate_color", "content_margin"],
  StyleBoxEmpty: ["content_margin"],
  StyleBoxLine: ["color", "thickness", "vertical", "content_margin"],
  LabelSettings: ["font", "font_size", "font_color", "outline_size", "outline_color", "shadow_color", "shadow_offset", "shadow_size", "line_spacing", "paragraph_spacing"],
  FontVariation: ["base_font", "variation_embolden", "spacing_glyph", "spacing_space", "spacing_top", "spacing_bottom", "baseline_offset"],
};
const ETIQUETAS = { variation_embolden: "Embolden", modulate_color: "Color" };
const NOTAS = { variation_embolden: "negrita", spacing_glyph: "entre letras", spacing_space: "entre palabras", content_margin: "-1: el del borde",
  texture_margin: "lo que no se estira" };
const SOLO_LO_PRIMERO = /^(LabelSettings|FontVariation)$/; // Lo demás es raro, o no tiene campo.

/** Todo lo que se enseña de un recurso de aspecto, en una sola sección. */
export function seccionDe(tipo) {
  const props = seccionesDe(tipo).flatMap((s) => s.props);
  const primero = PRIMERO[tipo] ?? [];
  const cabeza = primero.map((nombre) => {
    const todas = TODAS[nombre];
    const p = props.find((q) => q.nombre === (todas?.todas[0] ?? nombre));
    return { ...p, etiqueta: ETIQUETAS[nombre] ?? enTitulo(nombre), ...todas, nota: NOTAS[nombre], grupo: null };
  });
  return { titulo: tipo, props: [...cabeza, ...(SOLO_LO_PRIMERO.test(tipo) ? [] : props.filter((p) => !primero.includes(p.nombre)))] };
}

const enTitulo = (nombre) => nombre.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());

/** Los otros estilos, o fuentes, que ya tiene un nodo, para empezar con una copia: [propiedad, recurso]. */
export const otrosDe = (objeto, p) => {
  const familia = p.nombre.match(/^(theme_override_|.+\/)(styles|fonts)\//)?.[0];
  return familia ? Object.entries(objeto.props).filter(([nombre, v]) => nombre !== p.nombre && nombre.startsWith(familia) && v.props) : [];
};

/** Un StyleBoxFlat en pequeño, para reconocerlo sin abrirlo. */
export function enCss({ props }) {
  const color = (nombre, defecto) => {
    const [r, g, b, a] = leerValor(T.COLOR, props[nombre]) ?? defecto;
    return `rgb(${[r, g, b].map((n) => Math.round(Math.min(1, n) * 255)).join(" ")} / ${a})`;
  };
  const numeros = (prefijo, partes, tope) => partes.map((parte) => `${Math.min(tope, Number(props[`${prefijo}_${parte}`] ?? 0) / 2)}px`).join(" ");
  return {
    background: props.draw_center === "false" ? "none" : color("bg_color", [0.6, 0.6, 0.6, 1]),
    borderStyle: "solid",
    borderColor: color("border_color", [0.8, 0.8, 0.8, 1]),
    borderWidth: numeros("border_width", ["top", "right", "bottom", "left"], 6),
    borderRadius: numeros("corner_radius", ESQUINAS, 12),
  };
}
