// Lo que se puede poner en una escena 3D: las figuras de Godot y las escenas y modelos del proyecto.
// Lo usan Añadir, en Escena, y Colocar, en la vista 3D.
import { cargadasCon, escenasDe, original } from "./archivos.js";
import { hereda } from "./clases.js";
import { buscarRuta, crearNodo, duplicar, anadir, rutaDe } from "./escena.js";
import { abrirHoja, elemento, fila } from "./hojas.js";
import { esModelo, modelosEn } from "./modelos.js";
import { ordenar } from "./propiedades.js";

// Mallas básicas de Godot: clase, cómo se llama aquí y nombre del nodo (sin tildes, para usarlo con $).
const FIGURAS = [["BoxMesh", "Cubo", "Cubo"], ["SphereMesh", "Esfera", "Esfera"], ["CylinderMesh", "Cilindro", "Cilindro"],
  ["CapsuleMesh", "Cápsula", "Capsula"], ["PlaneMesh", "Plano", "Plano"], ["PrismMesh", "Prisma", "Prisma"], ["TorusMesh", "Anillo", "Anillo"]];

/** [{ icono, texto, crear }]: cada `crear` hace un nodo nuevo. */
export const figuras3D = () => FIGURAS.map(([tipo, texto, nombre]) => ({ icono: tipo, texto: `${texto} (${tipo})`, nombre: texto, crear() {
  const nodo = crearNodo("MeshInstance3D", nombre);
  nodo.props.mesh = { tipo, props: {} };
  return nodo;
} }));

/** Las escenas y los modelos que caben en una escena: no puede contener otra en la que ya está ella, ni una que la guarde en una variable. */
export const escenasYModelos = (archivos, escena) =>
  [...escenasDe(archivos).filter((r) => !cargadasCon(archivos, r).has(escena)), ...modelosEn(archivos)].map((instancia) => ({
    icono: esModelo(instancia) ? "MeshInstance3D" : "PackedScene", texto: instancia, nombre: instancia, crear() {
      const { nombre, tipo, base, guion, grupos } = original(archivos, instancia);
      return { ...crearNodo(tipo, nombre), instancia, base, guion, grupos };
    },
  }));

/** Pregunta qué se va a colocar.
 *  @param alElegir recibe { nombre, poner }. Cada `poner()` mete uno en la escena y lo devuelve, o null si ya no se puede. */
export function elegirQueColocar(doc, archivos, alElegir) {
  const elegido = doc.elegido;
  const es3D = elegido !== doc.raiz && hereda(elegido.tipo, "Node3D");
  // Un Node3D corriente sirve de carpeta. Se recuerda su ruta: al deshacer, los nodos son otros.
  const destino = es3D && elegido.tipo === "Node3D" && !elegido.instancia && !elegido.dentro ? elegido : doc.raiz;
  const [suya, deDestino] = [elegido, destino].map((n) => rutaDe(doc.raiz, n));
  const elegir = (que) => () => { cerrar(); alElegir(que); };
  const nuevo = ({ icono, texto, nombre, crear }) => fila(icono, texto, elegir({ nombre, poner() {
    const padre = buscarRuta(doc.raiz, deDestino);
    if (!padre) return null;
    const nodo = crear();
    ordenar(nodo);
    anadir(padre, nodo);
    return nodo;
  } }));
  const seccion = (titulo, filas) => (filas.length ? [elemento("h3", { textContent: titulo }), ...filas] : []);
  const escenas = escenasYModelos(archivos, doc.ruta).filter(({ texto, crear }) => esModelo(texto) || hereda(crear().tipo, "Node3D"));
  const cerrar = abrirHoja("¿Qué quieres colocar?", [elemento("div", { className: "lista" },
    ...(es3D ? [fila(elegido.tipo, `Copias de ${elegido.nombre}`, elegir({ nombre: `una copia de ${elegido.nombre}`, poner() {
      const nodo = buscarRuta(doc.raiz, suya);
      return nodo && duplicar(doc.raiz, nodo);
    } }), "Con su giro, su tamaño y todo lo que lleva dentro")] : []),
    ...seccion("Tus escenas y modelos", escenas.map(nuevo)),
    ...seccion("Figuras 3D", figuras3D().map(nuevo))),
  elemento("p", { textContent: `Lo nuevo irá dentro de ${destino.nombre}.` })]);
}
