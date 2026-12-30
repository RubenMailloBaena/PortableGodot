// Operaciones sobre el árbol de nodos. No sabe nada de la interfaz.

export const crearNodo = (tipo, nombre = tipo) => ({ nombre, tipo, script: null, props: {}, hijos: [] });

export function* recorrer(nodo, nivel = 0) {
  yield { nodo, nivel };
  for (const hijo of nodo.hijos) yield* recorrer(hijo, nivel + 1);
}

export function padreDe(raiz, nodo) {
  for (const { nodo: n } of recorrer(raiz)) if (n.hijos.includes(nodo)) return n;
  return null;
}

export const contiene = (nodo, otro) => [...recorrer(nodo)].some((r) => r.nodo === otro);

/** Ruta desde la raíz, para reencontrar un nodo tras deshacer. */
export function rutaDe(raiz, nodo) {
  const partes = [];
  for (let n = nodo; n && n !== raiz; n = padreDe(raiz, n)) partes.unshift(n.nombre);
  return partes;
}

export const buscarRuta = (raiz, ruta) =>
  ruta.reduce((n, nombre) => n?.hijos.find((h) => h.nombre === nombre), raiz) ?? null;

// Un nodo con el candado del editor de Godot: en la vista no se elige ni se mueve tocándolo.
export const CANDADO = "metadata/_edit_lock_";
export const conCandado = (nodo) => (nodo.props[CANDADO] ?? nodo.base?.[CANDADO]) === "true";

export function ponerCandado(nodos, si) {
  for (const n of nodos) {
    delete n.props[CANDADO];
    if (conCandado(n) !== si) n.props[CANDADO] = String(si);
  }
}

/** El que lo bloquea en Vista, él mismo u otro que lo contiene, o null. El de la raíz solo cuenta para ella. */
export function bloqueadoPor(raiz, nodo) {
  for (let n = nodo; n && n !== raiz; n = padreDe(raiz, n)) if (conCandado(n)) return n;
  return null;
}

/** Quita los caracteres que Godot no permite en el nombre de un nodo. */
export const limpiarNombre = (nombre) => nombre.replace(/[.:@/"%\n]/g, "").trim();

/** Como Godot: si el nombre ya lo tiene un hermano, le pone el siguiente número. */
export function nombreLibre(padre, nombre, salvo = null) {
  const usados = new Set(padre?.hijos.filter((h) => h !== salvo).map((h) => h.nombre));
  if (!usados.has(nombre)) return nombre;
  const base = nombre.replace(/\d+$/, "") || nombre;
  // "Sprite2D" termina en letra, así que pasa a "Sprite2D2", igual que en Godot.
  let n = Number(nombre.slice(base.length)) || 1;
  do n++; while (usados.has(base + n));
  return base + n;
}

export function anadir(padre, nodo, posicion = padre.hijos.length) {
  nodo.nombre = nombreLibre(padre, nodo.nombre);
  padre.hijos.splice(posicion, 0, nodo);
}

export function quitar(raiz, nodo) {
  const padre = padreDe(raiz, nodo);
  padre.hijos.splice(padre.hijos.indexOf(nodo), 1);
  return padre;
}

export function duplicar(raiz, nodo) {
  const padre = padreDe(raiz, nodo);
  const sinConexiones = ({ conexiones, hijos, ...resto }) => ({ ...resto, hijos: hijos.map(sinConexiones) });
  const copia = structuredClone(sinConexiones(nodo));
  for (const { nodo: n } of recorrer(copia)) delete n.otros?.unique_id; // Godot le dará otro.
  // Como Godot: la copia conecta sus señales con lo mismo, o con su copia si también se ha duplicado.
  const copias = [...recorrer(copia)].map((r) => r.nodo);
  const pareja = new Map([...recorrer(nodo)].map((r, i) => [r.nodo, copias[i]]));
  for (const [antes, ahora] of pareja) {
    ahora.conexiones = antes.conexiones?.map((c) => ({ ...c, hacia: pareja.get(c.hacia) ?? c.hacia, otros: { ...c.otros } }));
  }
  anadir(padre, copia, padre.hijos.indexOf(nodo) + 1);
  return copia;
}

/** Sube (-1) o baja (+1) un nodo entre sus hermanos. */
export function desplazar(raiz, nodo, paso) {
  const { hijos } = padreDe(raiz, nodo);
  const i = hijos.indexOf(nodo);
  if (!hijos[i + paso] || hijos[i + paso].dentro) return false; // Los de un modelo van siempre delante.
  [hijos[i], hijos[i + paso]] = [hijos[i + paso], hijos[i]];
  return true;
}

/** "enemigo_volador" → "EnemigoVolador", para la raíz de una escena nueva. */
export const nombreDeNodo = (archivo) =>
  archivo.replace(/(^|_)(.)/g, (_, raya, letra) => letra.toUpperCase());

/** "EnemigoVolador2D" → "enemigo_volador_2d", como los nombres de script de Godot. */
export function nombreDeScript(nombre, vacio = "script") {
  return nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .replace(/([a-z])([A-Z0-9])/g, "$1_$2")
    .replace(/\W+/g, "_").replace(/^_+|_+$/g, "").toLowerCase() || vacio;
}
