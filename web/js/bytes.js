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
