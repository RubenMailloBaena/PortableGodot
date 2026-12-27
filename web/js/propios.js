// Los recursos propios: archivos .tres con los datos de un tipo del usuario, que es un script con `class_name` y `extends Resource`.
//
// Uno abierto tiene la misma forma que un nodo sin hijos (ver js/tscn.js), con el script de su tipo: así sirve para él
// todo lo que ya hace el Inspector con las variables @export. Uno sin archivo, dentro de un nodo o de otro recurso, es
// { tipo: "Resource", props }, y su script está en `props.script`.
import { guionesDe, recursosDe } from "./archivos.js";
import { claseBase, exportadas, nombreDeClase } from "./exportadas.js";
import { herencia } from "./senales.js";
import { escribirTres, leerTres } from "./tscn.js";

/** ¿Es el script de un tipo, o de uno que hereda de él? Con `true` vale cualquiera. */
const esDelTipo = (archivos, guion, pedido) => pedido === true || [...herencia(archivos, guion)].includes(pedido);

/** Los scripts de los tipos de los que se puede crear un recurso. */
export const tiposDeRecurso = (archivos, pedido = true) => guionesDe(archivos).filter((r) =>
  nombreDeClase(archivos[r]) && !/^@abstract\s+(class_name|extends)\b/m.test(archivos[r])
  && claseBase(archivos, r) === "Resource" && esDelTipo(archivos, r, pedido));

/** El script del tipo de un recurso, o null si no se sabe. */
export function tipoDeRecurso(archivos, ruta) {
  try {
    return leerTres(archivos[ruta]).props.script?.ruta ?? null;
  } catch {
    return null;
  }
}

/** Los recursos que valen para una variable de ese tipo. */
export const recursosDelTipo = (archivos, pedido) => recursosDe(archivos).filter((r) => {
  const guion = tipoDeRecurso(archivos, r);
  return guion ? esDelTipo(archivos, guion, pedido) : pedido === true;
});

function abrir(archivos, ruta, texto = archivos[ruta]) {
  const { props: { script, ...props }, uid } = leerTres(texto);
  return { nombre: ruta, tipo: "Resource", script: script?.ruta ?? null, props, hijos: [], uid };
}

/** Las variables van en el orden del script, como las escribe Godot, y antes, el propio script. */
function enOrden(archivos, script, props) {
  const orden = ["script", ...(script in archivos ? exportadas(archivos, script).map((p) => p.nombre) : [])];
  const puesto = (nombre) => (orden.indexOf(nombre) + orden.length + 1) % (orden.length + 1); // Las que ya no existen, al final.
  return Object.fromEntries(Object.entries(props).sort(([a], [b]) => puesto(a) - puesto(b)));
}

const escribir = (archivos, { script, props, uid }) => escribirTres({
  tipo: "Resource", clase: archivos[script] && nombreDeClase(archivos[script]), uid,
  props: enOrden(archivos, script, { ...(script && { script: { tipo: "Script", ruta: script } }), ...props }),
});

/** Uno sin archivo. */
export const crearDentro = (guion) => ({ tipo: "Resource", props: { script: { tipo: "Script", ruta: guion } } });

export function ordenarDentro(archivos, objeto) {
  objeto.props = enOrden(archivos, objeto.props.script?.ruta, objeto.props);
}

/** Cómo se lee y se escribe un recurso, para js/documento.js. */
export const FORMATO = { abrir, escribir };

export const crearRecurso = (archivos, script) => escribir(archivos, { script, props: {} });

/** El texto de una copia. El uid es del original. */
export const copiaDe = (archivos, ruta) => escribirTres({ ...leerTres(archivos[ruta]), uid: undefined });

/** El script de un tipo nuevo. */
export const plantillaDeTipo = (clase) => `class_name ${clase}
extends Resource


# Cada variable con @export es un dato que se rellena en cada recurso.
# @export var nombre: String
`;
