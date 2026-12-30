// Los buses de audio: grupos de sonidos con su volumen y sus efectos. Están en default_bus_layout.tres, como los guarda el
// panel Audio del editor, con propiedades como "bus/1/volume_db". No sabe nada de la interfaz.
import { abrirEscena, escenasDe, guionesDe } from "./archivos.js";
import { conAjuste, leerAjuste } from "./configuracion.js";
import { recorrer } from "./escena.js";
import { ordenar } from "./propiedades.js";
import { comillas, escribirTres, escribirTscn, leerTres, sinComillas } from "./tscn.js";

const PROYECTO = "project.godot";
export const PRINCIPAL = "Master"; // El primero, por el que sale todo. No se puede quitar ni renombrar.

/** Los efectos que se ofrecen, los más usados primero. Los demás del editor se conservan, pero no se editan. */
export const EFECTOS = [["AudioEffectReverb", "Reverb", "Eco de sala: una cueva, una iglesia"], ["AudioEffectDelay", "Delay", "Repite el sonido, cada vez más flojo"],
  ["AudioEffectLowPassFilter", "Low Pass Filter", "Quita los agudos: bajo el agua, detrás de una pared"], ["AudioEffectHighPassFilter", "High Pass Filter", "Quita los graves: un altavoz pequeño"],
  ["AudioEffectBandPassFilter", "Band Pass Filter", "Deja solo una franja: una radio, un teléfono"], ["AudioEffectDistortion", "Distortion", "Lo rompe y lo ensucia"],
  ["AudioEffectPitchShift", "Pitch Shift", "Más grave o más agudo, a la misma velocidad"], ["AudioEffectChorus", "Chorus", "Como si sonaran varios a la vez"],
  ["AudioEffectPhaser", "Phaser", "Un barrido que va y viene"], ["AudioEffectAmplify", "Amplify", "Más o menos volumen"], ["AudioEffectPanner", "Panner", "Hacia un lado"],
  ["AudioEffectStereoEnhance", "Stereo Enhance", "Más ancho entre los dos lados"], ["AudioEffectCompressor", "Compressor", "Acerca lo fuerte y lo flojo"],
  ["AudioEffectHardLimiter", "Hard Limiter", "No deja que se pase de volumen"]];
export const nombreDeEfecto = (tipo) => EFECTOS.find(([t]) => t === tipo)?.[1] ?? tipo.replace(/^AudioEffect/, "");

/** El archivo de los buses. En el PC se puede cambiar por otro. */
export const archivoDe = (archivos) => leerAjuste(archivos[PROYECTO], "audio", "buses/default_bus_layout")?.match(/^"res:\/\/(.+)"$/)?.[1] ?? "default_bus_layout.tres";

const texto = (valor) => sinComillas(valor.replace(/^&/, ""));
const NORMAL = { name: '&""', solo: "false", mute: "false", bypass_fx: "false", volume_db: "0.0", send: '&"Master"' };

/**
 * Los buses, del principal al último. `props` son los valores como están escritos: name, volume_db, mute, send…
 * @returns {{ nombre: string, props: Record<string, string>, efectos: { efecto: { tipo: string, props: object }, activo: boolean }[] }[]}
 */
export function leerBuses(archivos, escrito = archivos[archivoDe(archivos)]) {
  const buses = [{ nombre: PRINCIPAL, props: {}, efectos: [] }];
  if (!escrito) return buses;
  const { props } = leerTres(escrito);
  for (const [clave, valor] of Object.entries(props)) {
    const [, n, nombre, i, parte] = clave.match(/^bus\/(\d+)\/(\w+)(?:\/(\d+)\/(\w+))?$/) ?? [];
    if (n === undefined) continue;
    const bus = buses[n] ??= { nombre: "", props: {}, efectos: [] };
    if (nombre !== "effect") bus.props[nombre] = valor;
    else (bus.efectos[i] ??= { efecto: null, activo: true })[parte === "effect" ? "efecto" : "activo"] = parte === "effect" ? valor : valor === "true";
    if (nombre === "name" && Number(n)) bus.nombre = texto(valor);
  }
  for (const bus of buses) bus.efectos = bus.efectos.filter((e) => e?.efecto);
  return buses;
}

/** El mismo texto que escribe el editor. Del principal solo se guarda lo cambiado. */
function escribirBuses(archivos, buses, escrito = archivos[archivoDe(archivos)]) {
  const props = {};
  buses.forEach((bus, n) => {
    // El envío nunca va vacío, aunque valga: en la web, al cargarlo, Godot conectaría el bus consigo mismo y no sonaría.
    const suyas = n ? { ...NORMAL, ...bus.props, name: `&${comillas(bus.nombre)}`, send: `&${comillas(envioDe(bus))}` }
      : Object.fromEntries(Object.entries(bus.props).filter(([clave, valor]) => clave !== "name" && valor !== NORMAL[clave]));
    for (const [clave, valor] of Object.entries(suyas)) props[`bus/${n}/${clave}`] = valor;
    bus.efectos.forEach(({ efecto, activo }, i) => {
      props[`bus/${n}/effect/${i}/effect`] = efecto;
      props[`bus/${n}/effect/${i}/enabled`] = String(activo);
    });
  });
  return escribirTres({ tipo: "AudioBusLayout", uid: escrito && leerTres(escrito).uid, props });
}

/** Cambia algo de los buses. @param {(buses: ReturnType<typeof leerBuses>) => void} cambiar */
export function cambiarBuses(archivos, cambiar) {
  const buses = leerBuses(archivos);
  cambiar(buses);
  archivos[archivoDe(archivos)] = escribirBuses(archivos, buses);
}

export const nombresDeBuses = (archivos) => {
  try { return leerBuses(archivos).map((b) => b.nombre); } catch { return [PRINCIPAL]; }
};

export const volumenDe = (bus) => Number(bus.props.volume_db ?? 0);
export const envioDe = (bus) => texto(bus.props.send ?? NORMAL.send) || PRINCIPAL;
export const ponerEnvio = (bus, nombre) => { bus.props.send = `&${comillas(nombre)}`; };

/** Por qué no vale un nombre, o null. */
export function falloDeNombre(archivos, nombre, actual) {
  if (!nombre) return "Escribe un nombre.";
  if (/[,:"\\]/.test(nombre)) return "Sin comas, dos puntos, comillas ni barras.";
  return nombre !== actual && nombresDeBuses(archivos).includes(nombre) ? "Ya hay un bus con ese nombre." : null;
}

// ---------- Quién usa cada bus ----------

const DE_BUS = /^(bus|audio_bus_name|reverb_bus_name)$/;

/** Los nodos que van por un bus: [{ ruta, nodo, clave, raiz }]. */
function nodosDe(archivos, nombre) {
  const valor = `&${comillas(nombre)}`;
  return escenasDe(archivos).filter((ruta) => archivos[ruta].includes(` = ${valor}`)).flatMap((ruta) => {
    const raiz = abrirEscena(archivos, ruta);
    return [...recorrer(raiz)].flatMap(({ nodo }) => Object.keys(nodo.props).filter((clave) => DE_BUS.test(clave) && nodo.props[clave] === valor)
      .map((clave) => ({ ruta, nodo, clave, raiz })));
  });
}
export const cuantosUsan = (archivos, nombre) => nodosDe(archivos, nombre).length;

/** Los scripts que lo nombran entre comillas. */
export const guionesQueNombran = (archivos, nombre) => guionesDe(archivos).filter((r) => archivos[r].includes(`"${nombre}"`) || archivos[r].includes(`'${nombre}'`));

/** Lo renombra o, con `null`, lo borra, también en los nodos que lo usan. Sus sonidos vuelven entonces al principal. */
export function renombrarBus(archivos, nombre, nuevo) {
  const valor = nuevo && `&${comillas(nuevo)}`;
  const tocadas = new Map();
  for (const { ruta, nodo, clave, raiz } of nodosDe(archivos, nombre)) {
    if (valor) nodo.props[clave] = valor;
    else delete nodo.props[clave];
    tocadas.set(ruta, raiz);
  }
  for (const [ruta, raiz] of tocadas) archivos[ruta] = escribirTscn(raiz);
  cambiarBuses(archivos, (buses) => {
    const suyo = buses.findIndex((b, i) => i && b.nombre === nombre);
    for (const bus of buses) {
      if (bus.props.send && envioDe(bus) === nombre) ponerEnvio(bus, nuevo ?? envioDe(buses[suyo]));
      for (const { efecto } of bus.efectos) {
        if (efecto.props?.sidechain !== `&${comillas(nombre)}`) continue;
        if (valor) efecto.props.sidechain = valor;
        else delete efecto.props.sidechain;
      }
    }
    if (nuevo) buses[suyo].nombre = nuevo;
    else buses.splice(suyo, 1);
  });
}

/** Cómo se lee y se escribe un efecto, para js/documento.js: con la forma de un nodo sin hijos, lo dibuja el mismo Inspector. */
export const formatoDeEfecto = (nombre, i) => {
  const suyo = (buses) => buses.find((b) => b.nombre === nombre).efectos[i];
  return {
    abrir(archivos, ruta, escrito = archivos[ruta]) {
      const { tipo, props } = suyo(leerBuses(archivos, escrito)).efecto;
      return { nombre: nombreDeEfecto(tipo), tipo, script: null, props, hijos: [] };
    },
    escribir(archivos, efecto) {
      const buses = leerBuses(archivos);
      ordenar(efecto);
      suyo(buses).efecto = { tipo: efecto.tipo, props: efecto.props };
      return escribirBuses(archivos, buses);
    },
  };
};

// ---------- Mezcla ----------

// En la web, Godot deja por defecto que cada sonido lo haga el navegador (Sample): es más ligero, pero los efectos no se oyen. Con Stream
// los mezcla él. El ajuste lleva ".web": en el PC se oyen siempre.
const MEZCLA = ["audio", "general/default_playback_type.web"];
export const conEfectos = (archivos) => leerAjuste(archivos[PROYECTO], ...MEZCLA) === "0";
export function ponerConEfectos(archivos, si) {
  archivos[PROYECTO] = conAjuste(archivos[PROYECTO], ...MEZCLA, si ? "0" : null);
}
