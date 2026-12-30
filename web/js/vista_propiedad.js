// La hoja de una propiedad, al tocar su nombre en el Inspector: qué hace, y copiar y pegar su valor.
import { cargadasCon } from "./archivos.js";
import { opciones } from "./campos.js";
import { explicar } from "./explicaciones.js";
import { abrirHoja, elemento, fila } from "./hojas.js";
import { antepasados, PISTA } from "./propiedades.js";
import { escribirValor, leerValor, T } from "./valores.js";

let copiado = null; // { p, valor }. Vale para toda la app, también al cambiar de escena.

const PARIENTES = [[T.INT, T.FLOAT], [T.VECTOR2, T.VECTOR2I], [T.VECTOR3, T.VECTOR3I], [T.VECTOR4, T.VECTOR4I], [T.RECT2, T.RECT2I], [T.STRING, T.STRING_NAME]];
/** Un número que en realidad es una opción, o unas casillas: solo vale en otra igual. */
const especial = (p) => [PISTA.OPCIONES, PISTA.CASILLAS, PISTA.ACCION, PISTA.BUS, ...PISTA.CAPAS].includes(p.pista);
/** Una ruta a un nodo depende de dónde esté el que la tiene. */
const llevaNodos = (p) => p.nodo || p.tipo === T.NODE_PATH || p.lista && llevaNodos(p.lista.elemento) || p.diccionario && llevaNodos(p.diccionario.valor);

const rutasDe = (valor) => [valor].flat().flatMap((v) => (typeof v !== "object" || !v ? [] : [v.ruta, ...Object.values(v.props ?? {}).flatMap(rutasDe)])).filter(Boolean);

/** Lo copiado, como valor de `p`, o undefined si no vale para ella. */
function paraPegar(archivos, ruta, p) {
  if (!copiado || llevaNodos(p) || p.aviso) return undefined;
  const { p: de, valor } = copiado;
  if (rutasDe(valor).some((r) => !(r in archivos) || r === ruta || cargadasCon(archivos, r).has(ruta))) return undefined;
  if (p.tipo === T.OBJECT || de.tipo === T.OBJECT) {
    if (de.tipo !== p.tipo || typeof valor !== "object") return undefined;
    if (p.escena || p.datos) return de.escena === p.escena && (p.datos === true ? de.datos : de.datos === p.datos) ? valor : undefined;
    const clases = p.texto.split(",");
    return de.texto === p.texto || [...antepasados(valor.tipo)].some((c) => clases.includes(c)) ? valor : undefined;
  }
  if (p.lista || p.diccionario || de.lista || de.diccionario) return de.tipo === p.tipo && de.texto === p.texto ? valor : undefined;
  if ((especial(p) || especial(de)) && (de.pista !== p.pista || de.texto !== p.texto)) return undefined;
  if (de.tipo !== p.tipo && !PARIENTES.some((f) => f.includes(p.tipo) && f.includes(de.tipo))) return undefined;
  let nuevo = leerValor(de.tipo, valor);
  if (nuevo === undefined) return undefined;
  if (p.pista === PISTA.RANGO && typeof nuevo === "number") {
    const partes = p.texto.split(",");
    const vuelta = partes.includes("radians_as_degrees") ? Math.PI / 180 : 1;
    if (!partes.includes("or_less")) nuevo = Math.max(nuevo, partes[0] * vuelta);
    if (!partes.includes("or_greater")) nuevo = Math.min(nuevo, partes[1] * vuelta);
  }
  return escribirValor(p.tipo, nuevo);
}

/** Un valor, en pocas letras. */
function enCorto(p, valor) {
  if (Array.isArray(valor) || p.lista || p.diccionario) return p.texto;
  if (typeof valor === "object") return valor.ruta ?? valor.tipo;
  if (p.pista === PISTA.OPCIONES && p.tipo === T.INT) return opciones(p.texto).find(([, n]) => String(n) === valor)?.[0] ?? valor;
  return valor.length > 60 ? `${valor.slice(0, 60)}…` : valor;
}

/** @param {{ leer(): any, poner(valor: any): void }} acceso
 *  @param {string} ruta la escena, o el recurso, donde está */
export function abrirPropiedad(archivos, ruta, objeto, p, acceso) {
  const explicacion = elemento("p", { className: "explicada" });
  const web = elemento("div", { className: "lista", hidden: true });
  explicar(archivos, objeto, p).then(({ texto, pagina }) => {
    explicacion.replaceChildren(...texto.split("`").map((t, i) => (i % 2 ? elemento("code", { textContent: t }) : t)));
    if (!pagina) return;
    web.append(fila("Help", "Leer más en la documentación", () => window.open(`https://docs.godotengine.org/es/4.x/${pagina}`, "_blank", "noopener")));
    web.hidden = false;
  });
  const valor = acceso.leer();
  const nuevo = paraPegar(archivos, ruta, p);
  const copiar = fila("Duplicate", "Copiar el valor", () => { copiado = { p, valor: structuredClone(valor) }; cerrar(); }, valor ? enCorto(p, valor) : "Está vacío");
  copiar.disabled = !valor || llevaNodos(p) || Boolean(p.aviso);
  const pegar = fila("Add", "Pegar", () => { cerrar(); acceso.poner(structuredClone(nuevo)); },
    !copiado ? "No has copiado nada" : nuevo === undefined ? `Lo copiado no vale aquí: ${enCorto(copiado.p, copiado.valor)}` : enCorto(p, nuevo));
  pegar.disabled = nuevo === undefined;
  const cerrar = abrirHoja(p.etiqueta, [elemento("div", { className: "desplazable" },
    ...(/^\d+$/.test(p.nombre) || p.todas ? [] : [elemento("p", {}, "En un script: ", elemento("code", { textContent: p.nombre.includes("/") ? `set("${p.nombre}", …)` : p.nombre }))]),
    explicacion, elemento("div", { className: "lista" }, copiar, pegar), web)]);
}
