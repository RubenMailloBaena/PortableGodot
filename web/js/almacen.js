// Guardado en IndexedDB: un único almacén clave → valor.
// Claves: "archivos" (el proyecto), "github" (la copia, ver vista_copia.js), "memoria"
// y "prueba3d" (último resultado de cada test) y "script" (de la primera versión, que solo tenía uno).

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
