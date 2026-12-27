// Los temas (Theme): archivos .tres con el aspecto de muchos nodos de interfaz a la vez. No sabe nada de la interfaz de la app.
//
// Sus propiedades se llaman "Button/styles/normal": el tipo de nodo, el grupo y el dato. Abierto tiene la forma de un nodo sin
// hijos (ver js/tscn.js), y así lo dibuja el mismo Inspector. Lo que la app no enseña, como los iconos, se conserva.
import { temasDe } from "./archivos.js";
import { hereda, padreDeClase } from "./clases.js";
import { conAjuste, leerAjuste } from "./configuracion.js";
import { padreDe } from "./escena.js";
import { PISTA, porDefecto, propiedadesDeTema } from "./propiedades.js";
import { escribirTres, leerTres, sinComillas } from "./tscn.js";
import { T } from "./valores.js";

const PROYECTO = "project.godot";
const AJUSTE = ["gui", "theme/custom"];
const DE_NODO = "theme_override_";

export const TEMA_VACIO = '[gd_resource type="Theme" format=3]\n\n[resource]\n';

/** Los que más se cambian, para ofrecerlos primero. */
export const HABITUALES = [["Button", "Botones, y también casillas y desplegables"], ["Label", "Textos"], ["Panel", "Fondos"],
  ["PanelContainer", "Fondos que se ajustan a lo que llevan dentro"], ["ProgressBar", "Barras de vida, de carga…"], ["LineEdit", "Campos para escribir"],
  ["CheckBox", "Casillas"], ["HSlider", "Deslizadores"]];

// ---------- Leer y escribir ----------

/** Como Godot: primero lo general y después, por orden alfabético. */
function ordenadas(props) {
  const puesto = (nombre) => (nombre.includes("/") ? 1 : 0);
  return Object.fromEntries(Object.entries(props).sort(([a], [b]) => puesto(a) - puesto(b) || (a < b ? -1 : 1)));
}

/** Cómo se lee y se escribe uno, para js/documento.js.
 *  @param {{ tipos: Set<string>, solo?: string }} ver qué enseña el Inspector: también esos tipos, aunque no tengan nada, o solo uno */
export const formato = (ver) => ({
  abrir(archivos, ruta, texto = archivos[ruta]) {
    const { props, uid } = leerTres(texto);
    return { nombre: ruta, tipo: "Theme", script: null, props, hijos: [], uid, ver };
  },
  escribir: (_, { props, uid }) => escribirTres({ tipo: "Theme", uid, props: ordenadas(props) }),
});

const leidos = new Map(); // ruta → { texto, props }
export function propsDe(archivos, ruta) {
  const texto = archivos[ruta];
  if (!texto) return {};
  if (leidos.get(ruta)?.texto !== texto) {
    let props = {};
    try { ({ props } = leerTres(texto)); } catch { /* uno del PC que no se sabe leer */ }
    leidos.set(ruta, { texto, props });
  }
  return leidos.get(ruta).props;
}

// ---------- Qué tiene ----------

/** La clase de Godot de un tipo: una variante, como "Titulo", dice de cuál sale. */
function claseDe(props, tipo) {
  for (let i = 0; i < 10 && props[`${tipo}/base_type`]; i++) tipo = sinComillas(props[`${tipo}/base_type`].replace(/^&/, ""));
  return tipo;
}

export const tiposDe = (props) => [...new Set(Object.keys(props).filter((n) => n.includes("/")).map((n) => n.split("/")[0]))];

/** Lo que se enseña de un tema, como `seccionesDe` (js/propiedades.js). */
export function seccionesDeTema({ props, ver: { tipos, solo } }) {
  const general = { titulo: "Theme", icono: "Theme", props: [
    { nombre: "default_font", etiqueta: "Default Font", tipo: T.OBJECT, pista: PISTA.RECURSO, texto: "Font", grupo: null },
    { nombre: "default_font_size", etiqueta: "Default Font Size", tipo: T.INT, pista: PISTA.RANGO, texto: "1,256,1,or_greater,suffix:px", grupo: null, defecto: "16" }] };
  const suyos = solo ? [solo] : [...new Set([...tiposDe(props), ...tipos])].sort();
  const secciones = suyos.map((tipo) => {
    const clase = claseDe(props, tipo);
    return { titulo: tipo, icono: clase, props: propiedadesDeTema(clase).map((p) => {
      const nombre = `${tipo}/${p.nombre.slice(DE_NODO.length)}`;
      // Siempre se guarda: un valor igual que el de Godot puede tapar el de otro tema.
      return { ...p, nombre, siempre: true, defecto: p.grupo === "Font Sizes" && props.default_font_size || porDefecto(clase, p.nombre) };
    }) };
  });
  return solo ? secciones : [general, ...secciones];
}

/** Pasa a un tema los cambios que tiene un nodo. Devuelve cuántos eran. */
export function llevarA(tema, nodo) {
  const suyos = propiosDe(nodo);
  for (const nombre of suyos) tema.props[`${tipoEn(tema.props, nodo)}/${nombre.slice(DE_NODO.length)}`] = structuredClone(nodo.props[nombre]);
  return suyos.length;
}
export const propiosDe = (nodo) => Object.keys(nodo.props).filter((n) => n.startsWith(DE_NODO));
export function quitarPropios(nodo) {
  for (const nombre of propiosDe(nodo)) delete nodo.props[nombre];
}

const varianteDe = (nodo) => sinComillas((nodo.props.theme_type_variation ?? nodo.base?.theme_type_variation ?? '&""').replace(/^&/, ""));
/** Con qué tipo de un tema se cambia un nodo: su variante, si el tema la tiene, o su clase. */
export const tipoEn = (props, nodo) => (props[`${varianteDe(nodo)}/base_type`] ? varianteDe(nodo) : nodo.tipo);

// ---------- Dónde se usa ----------

/** El de todo el proyecto: su ruta, o undefined. */
export const delProyecto = (archivos) => {
  const valor = leerAjuste(archivos[PROYECTO], ...AJUSTE);
  return valor && sinComillas(valor).replace("res://", "") || undefined;
};
/** @param {string | null} ruta con `null`, ninguno */
export function ponerDelProyecto(archivos, ruta) {
  archivos[PROYECTO] = conAjuste(archivos[PROYECTO], ...AJUSTE, ruta === null ? null : `"res://${ruta}"`);
}

/** Los temas de los que un nodo toma su aspecto, del que más manda al que menos: { ruta?, props }.
 *  Pasan de padres a hijos mientras sean nodos de interfaz; el del proyecto llega a todos. */
export function temasQueLlegan(archivos, raiz, nodo) {
  const hallados = [];
  for (let n = nodo; n && (hereda(n.tipo, "Control") || hereda(n.tipo, "Window")); n = padreDe(raiz, n)) {
    const tema = n.props.theme ?? n.base?.theme;
    if (tema?.ruta) hallados.push({ ruta: tema.ruta, props: propsDe(archivos, tema.ruta) });
    else if (tema?.props) hallados.push({ props: tema.props });
  }
  const general = delProyecto(archivos);
  if (general in archivos) hallados.push({ ruta: general, props: propsDe(archivos, general) });
  return hallados;
}

/** Lo que vale para un nodo una propiedad "theme_override_…" que no tiene puesta, según sus temas. Busca como Godot. */
export function valorDelTema(archivos, raiz, nodo, nombre) {
  const [grupo] = nombre.slice(DE_NODO.length).split("/");
  for (const { props } of temasQueLlegan(archivos, raiz, nodo)) {
    const general = { fonts: props.default_font, font_sizes: props.default_font_size }[grupo];
    const tipos = [];
    for (let v = varianteDe(nodo); props[`${v}/base_type`] && tipos.length < 10; v = sinComillas(props[`${v}/base_type`].replace(/^&/, ""))) tipos.push(v);
    for (let c = nodo.tipo; c && c !== "Node"; c = padreDeClase(c)) if (!tipos.includes(c)) tipos.push(c);
    for (const tipo of tipos) {
      const valor = props[`${tipo}/${nombre.slice(DE_NODO.length)}`] ?? general;
      if (valor !== undefined) return valor;
    }
  }
  return undefined;
}

export { temasDe };
