// Los carteles de Vista: el nombre de un nodo y lo que valen sus variables @export con #vista detrás.
// Para Godot es un comentario: ni se ve en el juego ni molesta en el PC. Los dibuja datos/visor.gd.
import { abrirEscena } from "./archivos.js";
import { exportadas, leerLista } from "./exportadas.js";
import { opciones } from "./campos.js";
import { MARCA, marcaEn } from "./gdscript.js";
import { esModelo } from "./modelos.js";
import { PISTA } from "./propiedades.js";
import { leerPares, leerValor, T } from "./valores.js";

const LARGO = 24; // Letras de un valor.
const PUNTOS = { Marker2D: true, Marker3D: true }; // No se ven y solo señalan un sitio: su nombre sale siempre.

/** Los nombres de las variables de un script que la llevan. */
export function marcadas(codigo) {
  if (!codigo.includes(MARCA)) return new Set();
  return new Set(codigo.split("\n").flatMap((linea) => {
    const [, nombre, nota] = linea.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""').match(/^[^#]*\bvar\s+([\p{L}_][\p{L}\p{N}_]*)[^#]*(#.*)$/u) ?? [];
    return nombre && marcaEn(nota) >= 0 ? [nombre] : [];
  }));
}

const cortar = (t) => (t.length > LARGO ? `${t.slice(0, LARGO - 1)}…` : t).replace(/\s+/g, " ");
const redondo = (n) => String(Number(n.toFixed(2)));

/** Un valor en pocas letras. */
function enCorto(p, valor) {
  if (valor === undefined || valor === "null") return p.nota ? cortar(p.nota.replace("Por defecto: ", "")) : "vacío";
  if (typeof valor === "object" && !Array.isArray(valor)) return valor.ruta ? cortar(valor.ruta.replace(/^.*\/|\.\w+$/g, "")) : valor.tipo;
  if (p.lista) {
    const dentro = leerLista(valor, p.lista);
    return dentro ? cortar(`[${dentro.map((e) => enCorto(p.lista.elemento, e)).join(", ")}]`) : "…";
  }
  if (p.diccionario) {
    const pares = leerPares(valor);
    return pares ? cortar(`{${pares.map(([c, v]) => `${enCorto(p.diccionario.clave, c)}: ${enCorto(p.diccionario.valor, v)}`).join(", ")}}`) : "…";
  }
  if (p.nodo) return cortar(String(valor).match(/^NodePath\("(.*)"\)$/)?.[1].replace(/^.*\//, "") || "vacío");
  const v = leerValor(p.tipo, valor);
  if (v === undefined) return cortar(String(valor));
  if (p.pista === PISTA.OPCIONES && p.tipo === T.INT) return opciones(p.texto).find(([, n]) => n === v)?.[0] ?? String(v);
  if (typeof v === "boolean") return v ? "sí" : "no";
  if (typeof v === "number") return redondo(v);
  if (Array.isArray(v)) return `(${v.map(redondo).join(", ")})`;
  if (!v) return "vacío";
  return cortar(String(v).startsWith("res://") ? String(v).replace(/^.*\/|\.\w+$/g, "") : String(v));
}

const FLECHAS = [T.VECTOR2, T.VECTOR2I, T.VECTOR3, T.VECTOR3I];

/**
 * Los de una escena y los de las copias que lleva dentro.
 * @returns {{ ruta: string, nombre: string, datos: string[], flechas: { nombre: string, hacia: number[] }[] }[]}
 */
export function cartelesDe(archivos, raiz) {
  const deGuion = new Map(); // Script → sus variables marcadas.
  const variablesDe = (guion) => {
    if (!deGuion.has(guion)) {
      deGuion.set(guion, exportadas(archivos, guion).filter((p) => marcadas(archivos[p.escritaEn]).has(p.nombre)));
    }
    return deGuion.get(guion);
  };
  const deEscena = new Map(); // Escena → los de dentro, sin el de su raíz: ese lo pone cada copia, con sus valores.
  const deDentro = (escena) => {
    if (!deEscena.has(escena)) {
      deEscena.set(escena, []); // Por si se contuviera a sí misma.
      deEscena.set(escena, deHijos(abrirEscena(archivos, escena), ""));
    }
    return deEscena.get(escena);
  };
  function suyo(nodo, ruta) {
    const guion = nodo.script ?? nodo.guion;
    const variables = guion && archivos[guion] !== undefined ? variablesDe(guion) : [];
    if (!variables.length && !PUNTOS[nodo.tipo]) return [];
    const valores = variables.map((p) => [p, nodo.props[p.nombre] ?? nodo.base?.[p.nombre] ?? p.defecto]);
    return [{
      ruta, nombre: nodo.nombre,
      datos: valores.map(([p, valor]) => `${p.nombre}: ${enCorto(p, valor)}`),
      flechas: valores.filter(([p]) => FLECHAS.includes(p.tipo)).map(([p, valor]) => ({ nombre: p.nombre, hacia: leerValor(p.tipo, valor) }))
        .filter(({ hacia }) => hacia?.some((n) => n)),
    }];
  }
  const deHijos = (padre, antes) => padre.hijos.flatMap((nodo) => {
    const ruta = antes + nodo.nombre;
    const dentro = nodo.instancia && !esModelo(nodo.instancia) && archivos[nodo.instancia] ? deDentro(nodo.instancia) : [];
    return [...suyo(nodo, ruta), ...dentro.map((c) => ({ ...c, ruta: `${ruta}/${c.ruta}` })), ...deHijos(nodo, `${ruta}/`)];
  });
  return [...suyo(raiz, "."), ...deHijos(raiz, "")];
}
