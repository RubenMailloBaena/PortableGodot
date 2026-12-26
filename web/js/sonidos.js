// Sonidos del proyecto: añadirlos y prepararlos como lo hace el editor de Godot al importar.
//
// En el proyecto está el MP3 o el WAV tal cual. Si suena en bucle, al lado hay un
// "sonido.mp3.import" con esa opción: es donde la guarda el editor, que lo completa al abrirlo.
// En el .pck, en su lugar, va un recurso binario de Godot (core/io/resource_format_binary.cpp).
import { conLimite, enteros, extension, juntar, texto } from "./bytes.js";

const TIPOS = {
  mp3: { clase: "AudioStreamMP3", mime: "audio/mpeg" },
  wav: { clase: "AudioStreamWAV", mime: "audio/wav" },
};

export const claseDeSonido = (ruta) => TIPOS[extension(ruta)]?.clase;
export const sonidosEn = (archivos) => Object.keys(archivos).filter(claseDeSonido).sort();
export const esAjusteDeSonido = (ruta) => /\.(mp3|wav)\.import$/i.test(ruta);
export const sonidoComoBlob = (ruta, bytes) => new Blob([bytes], { type: TIPOS[extension(ruta)].mime });

/** Memoria de un sonido mientras se usa: el motor web lo descomprime entero, a 44100 Hz,
 *  en estéreo y con 4 bytes por muestra. */
export const megasDeSonido = (segundos) => segundos * 44100 * 2 * 4 / 2 ** 20;

// ---------- WAV ----------

/** Lee un WAV y devuelve { canales, frecuencia, datos (16 bits), marcos, bucle }. Falla si no lo entiende. */
export function leerWav(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const nombre = (i) => String.fromCharCode(...bytes.subarray(i, i + 4));
  if (bytes.length < 12 || nombre(0) !== "RIFF" || nombre(8) !== "WAVE") throw new Error("no es un WAV");
  let formato, canales, frecuencia, bits, crudo, bucle;
  for (let i = 12; i + 8 <= bytes.length;) {
    const [id, d] = [nombre(i), i + 8];
    const largo = Math.min(v.getUint32(i + 4, true), bytes.length - d);
    if (id === "fmt ") {
      [formato, canales, frecuencia, bits] = [v.getUint16(d, true), v.getUint16(d + 2, true), v.getUint32(d + 4, true), v.getUint16(d + 14, true)];
      if (formato === 0xfffe) formato = v.getUint16(d + 24, true); // Formato extendido.
    } else if (id === "data") {
      crudo = bytes.subarray(d, d + largo);
    } else if (id === "smpl" && largo >= 60 && v.getUint32(d + 28, true) > 0 && v.getUint32(d + 40, true) < 3) {
      bucle = { modo: v.getUint32(d + 40, true) + 1, inicio: v.getUint32(d + 44, true), fin: v.getUint32(d + 48, true) };
    }
    i = d + largo + (largo % 2);
  }
  const entero = formato === 1 && [8, 16, 24, 32].includes(bits);
  if (!crudo || !(entero || (formato === 3 && bits === 32)) || canales < 1 || canales > 2) throw new Error("WAV no admitido");
  const ancho = bits / 8;
  const muestras = Math.floor(crudo.length / ancho / canales) * canales;
  let datos = crudo.subarray(0, muestras * ancho);
  if (bits !== 16) {
    const de = new DataView(crudo.buffer, crudo.byteOffset, crudo.length);
    const a = new DataView(new ArrayBuffer(muestras * 2));
    for (let i = 0; i < muestras; i++) {
      a.setInt16(i * 2, formato === 3 ? aEntero(de.getFloat32(i * 4, true))
        : bits === 8 ? (crudo[i] - 128) << 8 : de.getInt16(i * ancho + ancho - 2, true), true);
    }
    datos = new Uint8Array(a.buffer);
  }
  return { canales, frecuencia, datos, marcos: muestras / canales, bucle };
}

const aEntero = (n) => Math.round(Math.max(-1, Math.min(1, n)) * 32767);

function escribirWav(audio) {
  const canales = Math.min(2, audio.numberOfChannels);
  const pistas = Array.from({ length: canales }, (_, c) => audio.getChannelData(c));
  const largo = audio.length * canales * 2;
  const v = new DataView(new ArrayBuffer(44 + largo));
  const bytes = new Uint8Array(v.buffer);
  bytes.set(texto("RIFF    WAVEfmt "));
  bytes.set(texto("data"), 36);
  [[4, 36 + largo], [16, 16], [24, audio.sampleRate], [28, audio.sampleRate * canales * 2], [40, largo]].forEach(([i, n]) => v.setUint32(i, n, true));
  [[20, 1], [22, canales], [32, canales * 2], [34, 16]].forEach(([i, n]) => v.setUint16(i, n, true));
  for (let i = 0, p = 44; i < audio.length; i++) {
    for (const pista of pistas) { v.setInt16(p, aEntero(pista[i]), true); p += 2; }
  }
  return bytes;
}

/** Convierte un archivo del móvil en un sonido del proyecto: { extension, bytes }.
 *  Un MP3 o un WAV se dejan como están. Lo demás (notas de voz, M4A…) pasa a WAV. */
export async function convertirSonido(archivo) {
  const bytes = new Uint8Array(await conLimite(archivo.arrayBuffer(), 30));
  const etiquetado = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33; // "ID3"
  // Una trama MP3 empieza con 11 unos y dice "capa III"; un AAC empieza parecido, pero con otra capa.
  if (etiquetado || (bytes[0] === 0xff && (bytes[1] & 0xe6) === 0xe2)) return { extension: ".mp3", bytes };
  try {
    leerWav(bytes);
    return { extension: ".wav", bytes };
  } catch { /* No es un WAV que Godot entienda: se convierte. */ }
  const contexto = new OfflineAudioContext(1, 1, 44100);
  return { extension: ".wav", bytes: escribirWav(await conLimite(contexto.decodeAudioData(bytes.buffer), 60)) };
}

// ---------- Bucle ----------

const ajuste = (archivos, ruta, clave) =>
  archivos[`${ruta}.import`]?.match(new RegExp(`^${clave}=(.*)$`, "m"))?.[1];

/** Cómo se repite un WAV: { modo, inicio, fin }, con modo 0 si no se repite. */
function bucleDeWav(archivos, ruta, { marcos, bucle }) {
  const opcion = Number(ajuste(archivos, ruta, "edit/loop_mode") ?? 0); // 0: lo que diga el archivo.
  if (opcion === 0 && bucle) return bucle;
  if (opcion < 2) return { modo: 0, inicio: 0, fin: 0 };
  const marco = (clave, defecto) => {
    const n = Number(ajuste(archivos, ruta, clave) ?? defecto);
    return Math.max(0, Math.min(marcos, n < 0 ? n + marcos : n)); // Los negativos cuentan desde el final.
  };
  return { modo: opcion - 1, inicio: marco("edit/loop_begin", 0), fin: marco("edit/loop_end", -1) };
}

export function estaEnBucle(archivos, ruta) {
  if (extension(ruta) === "mp3") return ajuste(archivos, ruta, "loop") === "true";
  try {
    return bucleDeWav(archivos, ruta, leerWav(archivos[ruta])).modo > 0;
  } catch {
    return false;
  }
}

export function ponerBucle(archivos, ruta, activado) {
  const esMp3 = extension(ruta) === "mp3";
  const clave = esMp3 ? "loop" : "edit/loop_mode";
  const linea = `${clave}=${esMp3 ? activado : activado ? 2 : 1}`;
  const antes = archivos[`${ruta}.import`]
    ?? `[remap]\n\nimporter="${extension(ruta)}"\ntype="${claseDeSonido(ruta)}"\n\n[params]\n\n`;
  archivos[`${ruta}.import`] = ajuste(archivos, ruta, clave) === undefined ? `${antes.trimEnd()}\n${linea}\n`
    : antes.replace(new RegExp(`^${clave}=.*$`, "m"), linea);
}

// ---------- Preparar para el motor ----------

const cadena = (t) => { const b = texto(t); return juntar(enteros([b.length + 1]), b, new Uint8Array(1)); };

/** Un valor como lo guarda ResourceFormatSaverBinary: su tipo y sus datos. */
function valor(v) {
  if (typeof v === "boolean") return [enteros([2, v ? 1 : 0])];
  if (typeof v === "number") return [enteros([3, v])];
  return [enteros([31, v.length]), v, new Uint8Array(-v.length & 3)]; // Los bytes, con relleno a 4.
}

/** Recurso binario de Godot (.res) sin nada dentro ni fuera. */
function escribirRecurso(clase, props) {
  const nombres = Object.keys(props);
  const antes = juntar(
    texto("RSRC"), enteros([0, 0, 4, 8, 6]), cadena(clase), // Versión de Godot y del formato.
    enteros([0, 0, 3, -1, -1, ...Array(11).fill(0)]), // Opciones, sin uid, y reservados.
    enteros([nombres.length]), ...nombres.map(cadena),
    enteros([0, 1]), cadena("local://1")); // Ningún recurso externo y uno interno.
  return juntar(antes, enteros([antes.length + 8, 0]), cadena(clase), enteros([nombres.length]),
    ...nombres.flatMap((n, i) => [enteros([i]), ...valor(props[n])]), texto("RSRC"));
}

function crearSonido(archivos, ruta) {
  const bytes = archivos[ruta];
  if (extension(ruta) === "mp3") return { data: bytes, loop: estaEnBucle(archivos, ruta) };
  const wav = leerWav(bytes);
  const { modo, inicio, fin } = bucleDeWav(archivos, ruta, wav);
  return { data: wav.datos, format: 1, loop_mode: modo, loop_begin: inicio, loop_end: fin,
    mix_rate: wav.frecuencia, stereo: wav.canales === 2 };
}

/** Lo que va en el .pck en lugar de los sonidos. */
export function sonidosDe(archivos, alFallar, mudos) {
  const salida = {};
  for (const [i, ruta] of sonidosEn(archivos).entries()) {
    const clase = claseDeSonido(ruta);
    const destino = `.godot/imported/s${i}.res`;
    try {
      salida[destino] = escribirRecurso(clase, mudos ? {} : crearSonido(archivos, ruta));
    } catch (e) {
      alFallar(`No se puede leer el sonido ${ruta} (${e?.message ?? e})`);
      continue;
    }
    salida[`${ruta}.import`] = `[remap]\n\nimporter="${extension(ruta)}"\ntype="${clase}"\npath="res://${destino}"\n`;
  }
  return salida;
}
