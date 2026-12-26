// Imágenes del proyecto: añadirlas y prepararlas como lo hace el editor de Godot al importar.
//
// En el proyecto está la imagen tal cual. En el .pck, en su lugar, van dos archivos:
//   foto.png.import          dice qué recurso hay que cargar cuando se pide foto.png
//   .godot/imported/….ctex   la textura: una cabecera y un PNG
// Formato del .ctex: scene/resources/compressed_texture.cpp, load_image_from_file.

const TIPOS = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml" };
const extension = (ruta) => ruta.match(/\.(\w+)$/)?.[1].toLowerCase();

export const esImagen = (ruta) => extension(ruta) in TIPOS;
export const imagenesDe = (archivos) => Object.keys(archivos).filter(esImagen).sort();
export const comoBlob = (ruta, bytes) => new Blob([bytes], { type: TIPOS[extension(ruta)] });

/** Memoria de una imagen dentro del juego: 4 bytes por píxel. */
export const megas = (ancho, alto) => ancho * alto * 4 / 2 ** 20;

/** Falla si la promesa tarda demasiado: nada puede dejar Play esperando para siempre. */
const conLimite = (promesa, segundos) => Promise.race([promesa,
  new Promise((_, fallar) => { setTimeout(() => fallar(new Error("tarda demasiado")), segundos * 1000); })]);

/** Blob → <img> ya cargada. Falla si el navegador no sabe leerla.
 *  Sin img.decode(): hay versiones de Safari en las que a veces no contesta nunca. */
export async function abrirImagen(blob) {
  const img = new Image();
  const url = URL.createObjectURL(blob);
  try {
    await conLimite(new Promise((resolver, fallar) => {
      img.onload = resolver;
      img.onerror = () => fallar(new Error("formato no admitido"));
      img.src = url;
    }), 15);
  } finally {
    URL.revokeObjectURL(url);
  }
  if (!img.naturalWidth) throw new Error("no tiene tamaño");
  return img;
}

function dibujar(img, ancho, alto) {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: ancho, height: alto });
  const c = canvas.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.drawImage(img, 0, 0, ancho, alto);
  return canvas;
}

const aBytes = async (blob) => new Uint8Array(await blob.arrayBuffer());

async function codificar(canvas, tipo) {
  const blob = await conLimite(new Promise((resolver) => canvas.toBlob(resolver, tipo, 0.9)), 15);
  canvas.width = canvas.height = 0; // En iOS, la memoria de un canvas tarda en soltarse.
  return aBytes(blob);
}

/** Convierte un archivo del móvil en una imagen del proyecto: { extension, bytes }.
 *  Las fotos se guardan en JPEG; lo demás, en PNG, que admite transparencia.
 *  @param {number} lado máximo; si es mayor, se reduce */
export async function convertir(archivo, img, lado) {
  const factor = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
  if (archivo.type === "image/png" && factor === 1) return { extension: ".png", bytes: await aBytes(archivo) };
  const medida = (n) => Math.max(1, Math.round(n * factor));
  const canvas = dibujar(img, medida(img.naturalWidth), medida(img.naturalHeight));
  const esFoto = /jpe?g|hei[cf]/i.test(archivo.type);
  return { extension: esFoto ? ".jpg" : ".png", bytes: await codificar(canvas, esFoto ? "image/jpeg" : "image/png") };
}

// ---------- Preparar para el motor ----------

const texto = (t) => new TextEncoder().encode(t);

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function juntar(...partes) {
  const todo = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) { todo.set(p, i); i += p.length; }
  return todo;
}

const enteros = (lista, bigEndian = false) => {
  const v = new DataView(new ArrayBuffer(lista.length * 4));
  lista.forEach((n, i) => v.setInt32(i * 4, n, !bigEndian));
  return new Uint8Array(v.buffer);
};

function trozo(tipo, datos) {
  const cuerpo = juntar(texto(tipo), datos);
  let crc = -1;
  for (const b of cuerpo) crc = CRC[(crc ^ b) & 255] ^ (crc >>> 8);
  return juntar(enteros([datos.length], true), cuerpo, enteros([~crc], true));
}

/** Escribe un PNG. El del canvas no sirve: borra el color de los píxeles transparentes. */
async function escribirPng({ data, width, height }) {
  const ancho = width * 4;
  const filas = new Uint8Array((ancho + 1) * height);
  for (let y = 0; y < height; y++) {
    const desde = y * (ancho + 1);
    filas[desde] = 1; // Filtro "Sub": cada píxel, menos el de su izquierda.
    for (let x = 0; x < ancho; x++) {
      filas[desde + 1 + x] = data[y * ancho + x] - (x < 4 ? 0 : data[y * ancho + x - 4]);
    }
  }
  const comprimido = new Blob([filas]).stream().pipeThrough(new CompressionStream("deflate"));
  return juntar(
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    trozo("IHDR", juntar(enteros([width, height], true), Uint8Array.of(8, 6, 0, 0, 0))),
    trozo("IDAT", new Uint8Array(await new Response(comprimido).arrayBuffer())),
    trozo("IEND", new Uint8Array()));
}

/** Da a los píxeles transparentes el color del borde más cercano, como Image.fix_alpha_edges.
 *  Sin esto, al ampliar o reducir la imagen se le ve un contorno oscuro.
 *  Devuelve false si la imagen no tiene nada transparente. */
function extenderBordes({ data, width, height }) {
  const listo = new Uint8Array(width * height);
  let transparente = false;
  for (let i = 0; i < listo.length; i++) {
    listo[i] = data[i * 4 + 3] >= 20 ? 1 : 0;
    transparente ||= data[i * 4 + 3] < 255;
  }
  for (let vuelta = 0; transparente && vuelta < 4; vuelta++) {
    const nuevos = [];
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i++) {
        if (listo[i]) continue;
        const vecino = x > 0 && listo[i - 1] ? i - 1 : x < width - 1 && listo[i + 1] ? i + 1
          : y > 0 && listo[i - width] ? i - width : y < height - 1 && listo[i + width] ? i + width : -1;
        if (vecino < 0) continue;
        data.copyWithin(i * 4, vecino * 4, vecino * 4 + 3);
        nuevos.push(i);
      }
    }
    for (const i of nuevos) listo[i] = 1;
  }
  return transparente;
}

/** ¿Puede tener transparencia este PNG? Por su tipo de color o por su trozo tRNS. */
function puedeSerTransparente(png) {
  if (png[25] >= 4) return true;
  const v = new DataView(png.buffer, png.byteOffset, png.length);
  for (let i = 8; i + 8 <= png.length; i += v.getUint32(i) + 12) {
    const tipo = v.getUint32(i + 4);
    if (tipo === 0x74524e53) return true; // tRNS
    if (tipo === 0x49444154) return false; // IDAT
  }
  return false;
}

let sinCompresor = false; // Si CompressionStream falla una vez, no se vuelve a esperar por él.

async function crearTextura(ruta, bytes, avisar) {
  const esPng = extension(ruta) === "png";
  const img = await abrirImagen(comoBlob(ruta, bytes));
  const [ancho, alto] = [img.naturalWidth, img.naturalHeight];
  let png = esPng ? bytes : null;
  if (!esPng || puedeSerTransparente(bytes)) {
    const canvas = dibujar(img, ancho, alto);
    const pixeles = canvas.getContext("2d").getImageData(0, 0, ancho, alto);
    if (extenderBordes(pixeles) && !sinCompresor) {
      try {
        png = await conLimite(escribirPng(pixeles), 5);
      } catch (e) {
        sinCompresor = true;
        avisar(`Las imágenes pueden verse con un borde oscuro: no se han podido comprimir (${e?.message ?? e})`);
      }
    }
    png ??= await codificar(canvas, "image/png");
    canvas.width = canvas.height = 0;
  }
  const RGBA8 = 5;
  return juntar(
    texto("GST2"), enteros([1, ancho, alto, 0, -1, 0, 0, 0]), // Versión, tamaño, opciones y reservados.
    enteros([1, ancho | (alto << 16), 0, RGBA8, png.length + 4]), // Un PNG, sin mipmaps.
    texto("PNG "), png);
}

const preparadas = new WeakMap(); // bytes → textura, para no repetirlo en cada Play.

/** Lo que va en el .pck en lugar de las imágenes.
 *  @param {(texto: string) => void} alFallar recibe un aviso por cada problema */
export async function texturasDe(archivos, alFallar) {
  const salida = {};
  for (const [i, ruta] of imagenesDe(archivos).entries()) { // De una en una, por la memoria.
    const bytes = archivos[ruta];
    try {
      if (!preparadas.has(bytes)) preparadas.set(bytes, await crearTextura(ruta, bytes, alFallar));
    } catch (e) {
      alFallar(`No se puede leer la imagen ${ruta} (${e?.message ?? e})`);
      continue;
    }
    const destino = `.godot/imported/${i}.ctex`;
    salida[destino] = preparadas.get(bytes);
    salida[ruta + ".import"] = `[remap]\n\nimporter="texture"\ntype="CompressedTexture2D"\npath="res://${destino}"\n`;
  }
  return salida;
}
