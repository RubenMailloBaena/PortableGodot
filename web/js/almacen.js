// Guardado en IndexedDB: un único almacén clave → valor.
// Claves:
//   "proyectos": la lista y cuál está abierto (ver proyectos.js)
//   "archivos" y "archivo:ruta": los textos y cada imagen, sonido o modelo del primer proyecto
//   "proyecto:id:archivos" y "proyecto:id:archivo:ruta": los de los demás
//   "modelo:…": cada modelo 3D ya convertido (ver modelos.js), y "modelosDe:id": los que usa cada proyecto
//   "github": la copia (ver vista_copia.js)
//   "letra" y "letraGuia": el tamaño de la del editor y la de la guía. "cuadriculas": el paso de la de cada vista
//   "abiertos": las pestañas de la pestaña Script, por proyecto
//   "mandos": qué pulsa el mando de Play, si está encendido, y si salen los mensajes, por proyecto
//   "explorador": las carpetas vacías, las plegadas y las últimas escenas, por proyecto
//   "plegados": los nodos plegados en Escena, por proyecto y escena
//   "memoria" y "prueba3d": el último resultado de cada test
//   "script": de la primera versión, que solo tenía uno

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

// ---------- Proyectos ----------
// De cada uno, los textos van juntos y se escriben enteros en cada cambio. Lo demás (imágenes, sonidos y
// modelos), cada uno en su entrada, y solo se escriben cuando son nuevos.
// Sus claves empiezan por "proyecto:id:", salvo las del primero, que se guardaba antes de que hubiera varios y tiene
// el id vacío: así no ha habido que mover nada.

const raizDe = (id) => (id ? `proyecto:${id}:` : "");
const textosDe = (id) => `${raizDe(id)}archivos`;
const binariosDe = (id) => `${raizDe(id)}archivo:`;
const modelosDe = (id) => `modelosDe:${id}`;

let abierto = { id: "", guardadas: new Map() }; // guardadas: ruta → bytes que ya están en la base.

/** Los textos por un lado y lo demás por otro. */
function separar(archivos) {
  const esTexto = ([, contenido]) => typeof contenido === "string";
  return {
    textos: Object.fromEntries(Object.entries(archivos).filter(esTexto)),
    binarios: new Map(Object.entries(archivos).filter((a) => !esTexto(a))),
  };
}

/** Devuelve { id, guardadas, archivos: { ruta: texto o bytes } }; sin `archivos` si no existe. */
export async function leerProyecto(id) {
  const rango = conPrefijo(binariosDe(id));
  const [textos, claves, valores] = await Promise.all([leer(textosDe(id)),
    transaccion("readonly", (a) => a.getAllKeys(rango)), transaccion("readonly", (a) => a.getAll(rango))]);
  const guardadas = new Map(claves.map((clave, i) => [clave.slice(binariosDe(id).length), valores[i]]));
  return { id, guardadas, archivos: textos && { ...textos, ...Object.fromEntries(guardadas) } };
}

/** A partir de ahora, `guardarProyecto` guarda en este. @param leido lo que devuelve `leerProyecto` */
export function ponerAbierto({ id, guardadas }) {
  abierto = { id, guardadas };
}
export const idAbierto = () => abierto.id;

/** Guarda el proyecto abierto en una sola transacción: o queda entero, o como estaba. */
export async function guardarProyecto(archivos) {
  const este = abierto;
  const { textos, binarios } = separar(archivos);
  await transaccion("readwrite", (a) => {
    for (const [ruta, bytes] of binarios) if (este.guardadas.get(ruta) !== bytes) a.put(bytes, binariosDe(este.id) + ruta);
    for (const ruta of este.guardadas.keys()) if (!binarios.has(ruta)) a.delete(binariosDe(este.id) + ruta);
    return a.put(textos, textosDe(este.id));
  });
  este.guardadas = binarios;
}

/** Escribe entero un proyecto que no es el abierto, junto con la lista de proyectos: o las dos cosas, o ninguna. */
export function escribirProyecto(id, archivos, indice) {
  const { textos, binarios } = separar(archivos);
  return transaccion("readwrite", (a) => {
    a.delete(conPrefijo(binariosDe(id)));
    for (const [ruta, bytes] of binarios) a.put(bytes, binariosDe(id) + ruta);
    a.put(textos, textosDe(id));
    return a.put(indice, "proyectos");
  });
}

export const borrarProyecto = (id, indice) => transaccion("readwrite", (a) => {
  a.delete(conPrefijo(binariosDe(id)));
  a.delete(textosDe(id));
  a.delete(modelosDe(id));
  return a.put(indice, "proyectos");
});

/** Anota qué modelos convertidos usa un proyecto y borra los que ya no usa ninguno. */
export async function anotarModelos(id, claves) {
  await guardar(modelosDe(id), claves);
  await borrarSalvo("modelo:", (await transaccion("readonly", (a) => a.getAll(conPrefijo(modelosDe(""))))).flat());
}
