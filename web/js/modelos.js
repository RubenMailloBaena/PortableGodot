// Modelos 3D (.glb) del proyecto: prepararlos como lo hace el editor de Godot al importar.
//
// En el proyecto está el .glb tal cual. Para usarlo hay que convertirlo en una escena, y eso solo
// sabe hacerlo Godot: se abre un momento otro motor con datos/conversor.gd. El resultado se guarda
// en IndexedDB, fuera del proyecto, para hacerlo una sola vez con cada modelo.
import { anotarModelos, guardar, idAbierto, leer } from "./almacen.js";
import { conLimite, extension } from "./bytes.js";
import { ejecutar } from "./ejecutor.js";
import { crearPck } from "./pck.js";

export const esModelo = (ruta) => extension(ruta) === "glb";
export const modelosEn = (archivos) => Object.keys(archivos).filter(esModelo).sort();

const PREFIJO = "modelo:2:"; // El número cambia si cambia el conversor.
const ESPERA = 90000; // Milisegundos sin noticias del motor antes de dejarlo.

/** Por qué no se puede usar un archivo, o undefined si a primera vista está bien. */
function problemaDe(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes.length < 20 || v.getUint32(0) !== 0x676c5446) return "no es un .glb"; // "glTF"
  try {
    const datos = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + v.getUint32(12, true))));
    if ([...datos.buffers ?? [], ...datos.images ?? []].some((d) => d.uri && !d.uri.startsWith("data:"))) return "le faltan archivos que van aparte";
    const compresion = (datos.extensionsRequired ?? []).find((e) => /draco|meshopt|basisu/i.test(e));
    if (compresion) return `usa una compresión que Godot no lee (${compresion}); expórtalo sin comprimir`;
  } catch {
    return "está dañado";
  }
}

const convertidos = new WeakMap(); // bytes → { escena, datos } o { error }

async function claveDe(bytes) {
  const resumen = new Uint8Array(await crypto.subtle.digest("SHA-1", bytes));
  return PREFIJO + Array.from(resumen, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Abre un motor que no se ve, con un script de datos/ y los archivos que necesite. Devuelve la función que lo cierra. */
export async function conMotorAparte(guion, archivos, alRecibir) {
  const codigo = await (await fetch(`datos/${guion}.gd`)).text();
  const pck = crearPck({
    "project.godot": 'config_version=5\n\n[application]\n\nrun/main_scene="res://aparte.tscn"\n\n' +
      '[audio]\n\ndriver/driver="Dummy"\n\n[rendering]\n\nrenderer/rendering_method="gl_compatibility"\n',
    "aparte.tscn": '[gd_scene format=3]\n\n[ext_resource type="Script" path="res://aparte.gd" id="1"]\n\n' +
      '[node name="Aparte" type="Node"]\nscript = ExtResource("1")\n',
    "aparte.gd": codigo,
    ...archivos,
  });
  // Tiene que estar en pantalla, aunque no se vea: oculto del todo, el motor no avanza.
  const lugar = document.createElement("div");
  lugar.className = "motor-auxiliar";
  document.body.append(lugar);
  const motor = ejecutar(lugar, pck, alRecibir);
  return () => { motor.cerrar(); lugar.remove(); };
}

/** Abre un motor y convierte los modelos de uno en uno. Los que no lleguen quedan sin resultado. */
function conMotor(modelos) {
  return new Promise((resolver, rechazar) => {
    const resultados = [];
    let plazo;
    let cerrar = () => {};
    const acabar = () => { clearTimeout(plazo); cerrar(); resolver(resultados); };
    const esperar = () => { clearTimeout(plazo); plazo = setTimeout(acabar, ESPERA); };
    esperar();
    conMotorAparte("conversor", { "cuantos.txt": String(modelos.length), ...Object.fromEntries(modelos.map((bytes, i) => [`${i}.glb`, bytes])) }, (tipo, dato) => {
      if (tipo === "agotado" || tipo === "terminado") return acabar();
      if (tipo !== "modelo") return;
      resultados[dato.i] = dato.escena
        ? { escena: Uint8Array.from(atob(dato.escena), (c) => c.charCodeAt(0)), datos: JSON.parse(dato.datos) }
        : { error: "Godot no ha podido leerlo" };
      if (dato.i === modelos.length - 1) acabar();
      else esperar();
    }).then((f) => { cerrar = f; }, (e) => { clearTimeout(plazo); rechazar(e); });
  });
}

let cola = Promise.resolve(); // Nunca dos conversiones a la vez, por la memoria.

/** Convierte modelos. Devuelve, por cada uno, { escena, datos } o { error }.
 *  @param {Uint8Array[]} modelos */
export function convertirModelos(modelos) {
  const turno = cola.then(async () => {
    const pendientes = [];
    for (const bytes of modelos) {
      if (convertidos.has(bytes)) continue;
      const error = problemaDe(bytes);
      const hecho = error ? { error } : await leer(await claveDe(bytes));
      if (hecho) convertidos.set(bytes, hecho);
      else pendientes.push(bytes);
    }
    if (pendientes.length) {
      const resultados = await conMotor(pendientes);
      for (const [i, bytes] of pendientes.entries()) {
        if (!resultados[i]) continue; // Se intentará la próxima vez.
        convertidos.set(bytes, resultados[i]);
        if (resultados[i].escena) await guardar(await claveDe(bytes), resultados[i]);
      }
    }
    return modelos.map((bytes) => convertidos.get(bytes) ?? { error: "el motor no ha terminado, quizá por falta de memoria" });
  });
  cola = turno.catch(() => {});
  return turno;
}

/** Los nodos que lleva dentro un modelo ya convertido (ver js/por_dentro.js), o undefined si aún no se sabe. */
export const arbolDe = (bytes) => convertidos.get(bytes)?.datos?.arbol;

/** Los modelos que alguna escena abre por dentro y de los que aún no se sabe qué llevan. */
const sinArbol = (archivos) => modelosEn(archivos).filter((ruta) => !arbolDe(archivos[ruta])
  && Object.entries(archivos).some(([r, texto]) => r.endsWith(".tscn") && texto.includes(`"res://${ruta}"`) && /^\[editable |^\[node (?!.* (?:type|instance)=)|^\[node (?!.* parent=).* instance=/m.test(texto)));

/** Hay que llamarla antes de abrir las escenas de un proyecto. Casi siempre están convertidos de antes, y no abre ningún motor.
 *  @param {(hacer: () => Promise<void>) => Promise<void>} [conMotor] cierra los demás motores mientras tanto */
export async function prepararArboles(archivos, conMotor = (hacer) => hacer()) {
  const rutas = sinArbol(archivos);
  if (!rutas.length) return;
  // Si tarda demasiado se abre igual, y de esos modelos solo se ve lo que nombra la escena.
  await conMotor(() => conLimite(convertirModelos(rutas.map((ruta) => archivos[ruta])), ESPERA / 1000)).catch(() => {});
}

/** Para la vista 2D y el revisor: los mismos nodos, sin nada que dibujar. */
const vaciaDe = (arbol = []) => {
  const nodos = (lista, padre) => lista.map(({ nombre, tipo, hijos }) =>
    `\n[node name=${JSON.stringify(nombre)} type="${tipo}" parent=${JSON.stringify(padre)}]\n${nodos(hijos, padre === "." ? nombre : `${padre}/${nombre}`)}`).join("");
  return `[gd_scene format=3]\n\n[node name="Modelo" type="Node3D"]\n${nodos(arbol, ".")}`;
};

/** Lo que va en el .pck en lugar de los modelos.
 *  @param {boolean} vacios para la vista 2D, que no los dibuja */
export async function escenasDeModelos(archivos, alFallar = () => {}, vacios = false) {
  const rutas = modelosEn(archivos);
  const proyecto = idAbierto();
  const salida = {};
  const poner = (ruta, destino, contenido) => {
    salida[destino] = contenido;
    salida[`${ruta}.import`] = `[remap]\n\nimporter="scene"\ntype="PackedScene"\npath="res://${destino}"\n`;
  };
  if (vacios) {
    rutas.forEach((ruta, i) => poner(ruta, `.godot/imported/m${i}.tscn`, vaciaDe(arbolDe(archivos[ruta]))));
    return salida;
  }
  const resultados = await convertirModelos(rutas.map((ruta) => archivos[ruta]));
  for (const [i, { escena, error }] of resultados.entries()) {
    if (error) alFallar(`No se puede usar el modelo ${rutas[i]}: ${error}`);
    else poner(rutas[i], `.godot/imported/m${i}.scn`, escena);
  }
  // Lo convertido que ya no es de ningún modelo, sobra. Sin project.godot, no son todos los del proyecto.
  if (archivos["project.godot"]) await anotarModelos(proyecto, await Promise.all(rutas.map((ruta) => claveDe(archivos[ruta]))));
  return salida;
}
