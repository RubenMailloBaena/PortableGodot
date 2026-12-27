// Ayudas para montar archivos binarios y para no esperar nunca sin límite.

export const extension = (ruta) => ruta.match(/\.(\w+)$/)?.[1].toLowerCase();

export const texto = (t) => new TextEncoder().encode(t);

export function juntar(...partes) {
  const todo = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) { todo.set(p, i); i += p.length; }
  return todo;
}

/** Enteros de 32 bits, little-endian salvo que se pida lo contrario. */
export function enteros(lista, bigEndian = false) {
  const v = new DataView(new ArrayBuffer(lista.length * 4));
  lista.forEach((n, i) => v.setInt32(i * 4, n, !bigEndian));
  return new Uint8Array(v.buffer);
}

/** Falla si la promesa tarda demasiado: nada puede dejar Play esperando para siempre. */
export const conLimite = (promesa, segundos) => Promise.race([promesa,
  new Promise((_, fallar) => { setTimeout(() => fallar(new Error("tarda demasiado")), segundos * 1000); })]);

// ---------- Recursos binarios de Godot (core/io/resource_format_binary.cpp) ----------

const cadena = (t) => { const b = texto(t); return juntar(enteros([b.length + 1]), b, new Uint8Array(1)); };

/** Un valor como lo guarda ResourceFormatSaverBinary: su tipo y sus datos. */
function valor(v) {
  if (typeof v === "boolean") return [enteros([2, v ? 1 : 0])];
  if (typeof v === "number") return [enteros([3, v])];
  return [enteros([31, v.length]), v, new Uint8Array(-v.length & 3)]; // Los bytes, con relleno a 4.
}

/** Recurso binario de Godot (.res) sin nada dentro ni fuera. */
export function escribirRecurso(clase, props) {
  const nombres = Object.keys(props);
  const antes = juntar(
    texto("RSRC"), enteros([0, 0, 4, 8, 6]), cadena(clase), // Versión de Godot y del formato.
    enteros([0, 0, 3, -1, -1, ...Array(11).fill(0)]), // Opciones, sin uid, y reservados.
    enteros([nombres.length]), ...nombres.map(cadena),
    enteros([0, 1]), cadena("local://1")); // Ningún recurso externo y uno interno.
  return juntar(antes, enteros([antes.length + 8, 0]), cadena(clase), enteros([nombres.length]),
    ...nombres.flatMap((n, i) => [enteros([i]), ...valor(props[n])]), texto("RSRC"));
}
