// Guardado en IndexedDB: un único almacén clave → valor.
// Claves: "archivos" (los textos del proyecto), "archivo:ruta" (cada imagen o sonido),
// "modelo:…" (cada modelo 3D ya convertido, ver modelos.js), "github" (la copia, ver vista_copia.js), "letra" y "letraGuia" (el tamaño de la del editor y la de la guía), "cuadriculas" (el paso de la de cada vista), "memoria" y "prueba3d" (último resultado de cada test) y "script" (de la primera versión, que solo tenía uno).

const BASE = "phonegodot";
const ALMACEN = "datos";

let conexion = null;

function abrir() {
  conexion ??= new Promise((resolver, rechazar) => {
    const peticion = indexedDB.open(BASE, 1);
    peticion.onupgradeneeded = () => peticion.result.createObjectStore(ALMACEN);
    peticion.onsuccess = () => {
      // iOS puede cerrar la base con la app en segundo plano: se reabre al usarla.
      peticion.result.onclose = () => { conexion = null; };
      resolver(peticion.result);
    };
    peticion.onerror = () => { conexion = null; rechazar(peticion.error); };
  });
  return conexion;
}

async function transaccion(modo, accion, reintentar = true) {
  const base = await abrir();
  try {
    return await new Promise((resolver, rechazar) => {
      // "strict": no se da por guardado hasta que está en disco.
      const t = base.transaction(ALMACEN, modo, { durability: "strict" });
      const peticion = accion(t.objectStore(ALMACEN));
      t.oncomplete = () => resolver(peticion.result);
      t.onerror = t.onabort = () => rechazar(t.error ?? new Error("Transacción cancelada"));
    });
  } catch (e) {
    if (!reintentar || e.name !== "InvalidStateError") throw e;
    conexion = null; // La conexión se había cerrado: un segundo intento.
    return transaccion(modo, accion, false);
  }
}

export const leer = (clave) => transaccion("readonly", (a) => a.get(clave));
export const guardar = (clave, valor) => transaccion("readwrite", (a) => a.put(valor, clave));

const conPrefijo = (prefijo) => IDBKeyRange.bound(prefijo, prefijo + "\uffff");

/** Borra las entradas que empiezan así y no están en la lista. */
export async function borrarSalvo(prefijo, claves) {
  const sobran = (await transaccion("readonly", (a) => a.getAllKeys(conPrefijo(prefijo)))).filter((c) => !claves.includes(c));
  for (const clave of sobran) await transaccion("readwrite", (a) => a.delete(clave));
}

// ---------- Proyecto ----------
// Los textos van juntos y se escriben enteros en cada cambio. Lo demás (imágenes, sonidos y
// modelos), cada uno en su entrada, y solo se escriben cuando son nuevos.

const ARCHIVO = "archivo:";
let guardadas = new Map(); // Ruta → bytes que ya están en la base.

/** Devuelve { ruta: texto o bytes }, o undefined si aún no hay proyecto. */
export async function leerProyecto() {
  const rango = conPrefijo(ARCHIVO);
  const [textos, claves, valores] = await Promise.all([leer("archivos"),
    transaccion("readonly", (a) => a.getAllKeys(rango)), transaccion("readonly", (a) => a.getAll(rango))]);
  guardadas = new Map(claves.map((clave, i) => [clave.slice(ARCHIVO.length), valores[i]]));
  return textos && { ...textos, ...Object.fromEntries(guardadas) };
}

/** Guarda todo en una sola transacción: o queda entero, o como estaba. */
export async function guardarProyecto(archivos) {
  const esTexto = ([, contenido]) => typeof contenido === "string";
  const textos = Object.fromEntries(Object.entries(archivos).filter(esTexto));
  const binarios = new Map(Object.entries(archivos).filter((a) => !esTexto(a)));
  await transaccion("readwrite", (a) => {
    for (const [ruta, bytes] of binarios) if (guardadas.get(ruta) !== bytes) a.put(bytes, ARCHIVO + ruta);
    for (const ruta of guardadas.keys()) if (!binarios.has(ruta)) a.delete(ARCHIVO + ruta);
    return a.put(textos, "archivos");
  });
  guardadas = binarios;
}
