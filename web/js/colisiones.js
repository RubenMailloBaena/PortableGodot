// Colisiones automáticas: la forma de colisión de un modelo o de una figura 3D, como el menú Malla del editor de Godot.
// Las figuras básicas tienen su forma en Godot. Las demás se calculan en un motor aparte, con datos/colisiones.gd.
import { hereda } from "./clases.js";
import { anadir, crearNodo, padreDe } from "./escena.js";
import { leerParte } from "./espacio.js";
import { conMotorAparte, escenasDeModelos, esModelo } from "./modelos.js";
import { ordenar } from "./propiedades.js";
import { escribirTscn } from "./tscn.js";
import { leerValor, T } from "./valores.js";

const ESPERA = 60000; // Milisegundos.
export const MAXIMO = 10000; // Triángulos de una exacta: van escritos en la escena, que se guarda con cada cambio.

const numero = (malla, nombre, normal) => Number(malla.props[nombre] ?? normal);
/** La forma de Godot que es igual que una malla básica, o null. */
function formaIgual(malla) {
  const { tipo, props } = malla;
  const con = (forma, nombres) => ({ tipo: forma, props: Object.fromEntries(nombres.filter(([de]) => de in props).map(([de, a]) => [a, props[de]])) });
  if (tipo === "BoxMesh") return con("BoxShape3D", [["size", "size"]]);
  if (tipo === "CapsuleMesh") return con("CapsuleShape3D", [["radius", "radius"], ["height", "height"]]);
  if (tipo === "SphereMesh" && props.is_hemisphere !== "true" && numero(malla, "height", 1) === 2 * numero(malla, "radius", 0.5)) {
    return con("SphereShape3D", [["radius", "radius"]]);
  }
  if (tipo === "CylinderMesh" && numero(malla, "top_radius", 0.5) === numero(malla, "bottom_radius", 0.5)) {
    return con("CylinderShape3D", [["top_radius", "radius"], ["height", "height"]]);
  }
  return null;
}

const sinEscala = (nodo) => leerValor(T.VECTOR3, leerParte(nodo, "scale")).every((v) => Math.abs(v - 1) < 1e-4);

/** Qué colisiones se le pueden hacer a un nodo: "igual", "exacta" o "simplificada".
 *  Una exacta está hueca y no puede moverse: solo sirve en un StaticBody3D. */
export function colisionesPara(raiz, nodo) {
  if (nodo.instancia ? !esModelo(nodo.instancia) : nodo.tipo !== "MeshInstance3D" || !nodo.props.mesh?.tipo) return [];
  const { cuerpo, camino } = cuerpoDe(raiz, nodo);
  if (!nodo.instancia && formaIgual(nodo.props.mesh) && (!cuerpo || (camino.length === 1 && sinEscala(nodo)))) return ["igual"];
  return !cuerpo || cuerpo.tipo === "StaticBody3D" ? ["exacta", "simplificada"] : ["simplificada"];
}

/** El cuerpo físico en el que está un nodo, y los nodos que hay desde él, con este incluido. */
function cuerpoDe(raiz, nodo) {
  const camino = [nodo];
  for (let n = padreDe(raiz, nodo); n; n = padreDe(raiz, n)) {
    if (hereda(n.tipo, "CollisionObject3D")) return { cuerpo: n, camino };
    camino.unshift(n);
  }
  return { cuerpo: null, camino };
}

/** Una escena con solo lo que hace falta para calcular: el nodo y, si va en un cuerpo, dónde está dentro de él. */
function escenaDe(nodo, cuerpo, camino) {
  const raiz = crearNodo("Node3D", "Raiz");
  let dentro = raiz;
  for (const n of cuerpo ? camino : [nodo]) {
    const copia = crearNodo(hereda(n.tipo, "Node3D") ? "Node3D" : "Node", "Nodo");
    if (n === nodo && n.instancia) Object.assign(copia, { instancia: n.instancia, base: n.base, guion: null });
    else if (n === nodo) {
      const { tipo, props } = n.props.mesh; // Sin el material, que no hace falta y puede llevar imágenes.
      copia.tipo = "MeshInstance3D";
      copia.props.mesh = { tipo, props: Object.fromEntries(Object.entries(props).filter(([, v]) => typeof v === "string")) };
    }
    const transform = cuerpo && (n.props.transform ?? n.base?.transform);
    if (transform) copia.props.transform = transform;
    dentro.hijos.push(copia);
    dentro = copia;
  }
  return raiz;
}

/** Una lista de números (x, y, z) por cada malla, o null si el motor no responde. */
async function calcular(archivos, escena, modelo, clase) {
  let fallo = "";
  const modelos = modelo ? await escenasDeModelos({ [modelo]: archivos[modelo] }, (texto) => { fallo = texto; }) : {};
  if (fallo) throw new Error(`${fallo}.`);
  return new Promise((resolver, rechazar) => {
    const acabar = (formas) => { clearTimeout(plazo); cerrar(); resolver(formas); };
    const plazo = setTimeout(() => acabar(null), ESPERA);
    let cerrar = () => {};
    conMotorAparte("colisiones", { "nodo.tscn": escribirTscn(escena), "clase.txt": clase, ...modelos }, (tipo, dato) => {
      if (tipo === "agotado" || tipo === "terminado") acabar(null);
      if (tipo === "formas") acabar(JSON.parse(dato));
    }).then((f) => { cerrar = f; }, (e) => { clearTimeout(plazo); rechazar(e); });
  });
}

/** Los números, con los decimales que se notan según el tamaño: de sobra para chocar, y ocupan la mitad. */
function escribirPuntos(numeros) {
  const mayor = numeros.reduce((m, n) => Math.max(m, Math.abs(n)), 1e-6);
  const decimales = Math.min(8, Math.max(0, 4 - Math.floor(Math.log10(mayor))));
  return `PackedVector3Array(${numeros.map((n) => Number(n.toFixed(decimales)) || 0).join(", ")})`;
}

/** Le hace una colisión a un nodo. Si está en un cuerpo físico, la forma va en ese cuerpo; si no, en un StaticBody3D dentro de él.
 *  @param {() => boolean} sigue si, al acabar de calcular, todavía hay que ponerla
 *  Devuelve el nodo creado, o null. Lanza un error que se puede enseñar si no es posible. */
export async function ponerColision(archivos, raiz, nodo, clase, sigue = () => true) {
  const { cuerpo, camino } = cuerpoDe(raiz, nodo);
  let formas;
  if (clase === "igual") formas = [formaIgual(nodo.props.mesh)];
  else {
    const listas = await calcular(archivos, escenaDe(nodo, cuerpo, camino), nodo.instancia, clase);
    if (!listas) throw new Error("Godot no ha terminado, quizá por falta de memoria.");
    if (!listas.length) throw new Error("No tiene ninguna malla.");
    if (clase === "exacta") {
      const triangulos = listas.reduce((n, l) => n + l.length / 9, 0);
      if (triangulos > MAXIMO) throw new Error(`Tiene ${triangulos.toLocaleString("es")} triángulos y una colisión exacta admite ${MAXIMO.toLocaleString("es")}. Usa la simplificada.`);
      formas = [{ tipo: "ConcavePolygonShape3D", props: { data: escribirPuntos(listas.flat()) } }];
    } else formas = listas.map((l) => ({ tipo: "ConvexPolygonShape3D", props: { points: escribirPuntos(l) } }));
  }
  if (!sigue()) return null;
  const destino = cuerpo ?? crearNodo("StaticBody3D");
  const nuevos = formas.map((shape) => {
    const n = crearNodo("CollisionShape3D");
    n.props.shape = shape;
    if (clase === "igual" && cuerpo && nodo.props.transform) n.props.transform = nodo.props.transform;
    ordenar(n);
    anadir(destino, n);
    return n;
  });
  if (!cuerpo) anadir(nodo, destino);
  return cuerpo ? nuevos[0] : destino;
}
