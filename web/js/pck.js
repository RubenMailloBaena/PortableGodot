// Generador de archivos .pck de Godot 4.8 (formato 4, sin cifrar).
//
// Sigue lo que escribe el motor en core/io/pck_packer.cpp:
//
//   CABECERA (104 bytes)
//     u32  "GDPC"            u32  versión del formato (4)
//     u32  mayor, menor, parche de Godot
//     u32  opciones          (2 = desplazamientos relativos a la base)
//     u64  base de archivos  u64  posición del índice
//     16 × u32 reservados
//   DATOS   cada archivo, alineado a 32 bytes
//   ÍNDICE
//     u32  número de archivos
//     por cada uno: u32 longitud de la ruta (con relleno a 4), ruta en UTF-8,
//                   u64 posición (relativa a la base), u64 tamaño,
//                   16 bytes de MD5, u32 opciones
//
// Todo va en little-endian. El MD5 se deja a cero: el lector del motor lo guarda
// pero no lo comprueba (el propio motor usa ceros al leer desde una carpeta).

const FORMATO = 4;
const GODOT = [4, 8, 0];
const RELATIVO_A_BASE = 2;
const ALINEACION = 32;
const CABECERA = 6 * 4 + 2 * 8 + 16 * 4;

const alinear = (n, a) => Math.ceil(n / a) * a;

/**
 * @param {Object<string, string|Uint8Array>} archivos ruta (sin "res://") → contenido
 * @returns {ArrayBuffer}
 */
export function crearPck(archivos) {
  const utf8 = new TextEncoder();
  const base = alinear(CABECERA, ALINEACION);

  // 1. Calcular dónde cae cada cosa.
  let posicion = base;
  const entradas = Object.entries(archivos).map(([ruta, contenido]) => {
    const datos = typeof contenido === "string" ? utf8.encode(contenido) : contenido;
    const entrada = { ruta: utf8.encode(ruta), datos, posicion };
    posicion = alinear(posicion + datos.length, ALINEACION);
    return entrada;
  });
  const indice = posicion;
  const tamIndice = entradas.reduce(
    (total, e) => total + 4 + alinear(e.ruta.length, 4) + 8 + 8 + 16 + 4, 4);

  // 2. Escribir. El relleno ya vale cero porque el búfer nace a cero.
  const bufer = new ArrayBuffer(indice + tamIndice);
  const bytes = new Uint8Array(bufer);
  const vista = new DataView(bufer);
  let p = 0;
  const u32 = (v) => { vista.setUint32(p, v, true); p += 4; };
  const u64 = (v) => { vista.setBigUint64(p, BigInt(v), true); p += 8; };

  bytes.set(utf8.encode("GDPC"), 0);
  p = 4;
  u32(FORMATO);
  GODOT.forEach(u32);
  u32(RELATIVO_A_BASE);
  u64(base);
  u64(indice);

  for (const e of entradas) bytes.set(e.datos, e.posicion);

  p = indice;
  u32(entradas.length);
  for (const e of entradas) {
    const largo = alinear(e.ruta.length, 4);
    u32(largo);
    bytes.set(e.ruta, p);
    p += largo;
    u64(e.posicion - base);
    u64(e.datos.length);
    p += 16; // MD5 a cero
    u32(0);
  }
  return bufer;
}
