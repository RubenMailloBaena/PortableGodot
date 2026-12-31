import { guardar, guardarProyecto as guardarArchivos, idAbierto, leer } from "./almacen.js";
import { crearAnimador } from "./animador.js";
import { borrarArchivo, cruzadas, guionesDe, principalDe, recursosDe, temasDe } from "./archivos.js";
import { archivoDe as archivoDeBuses } from "./buses.js";
import { carpetaDe, estaEn, moverArchivos, recordarCon } from "./carpetas.js";
import { casillasDe } from "./casillas.js";
import { icono } from "./clases.js";
import { crearDocumento } from "./documento.js";
import { cargarDatos, crearAyudante, paginaDeClase } from "./completar.js";
import { crearAyudanteDeShader } from "./completar_shader.js";
import { crearEditor } from "./editor.js";
import { ejecutar } from "./ejecutor.js";
import { GDSCRIPT } from "./gdscript.js";
import { abrirHoja, cerrarHojas, confirmar, elemento, fila } from "./hojas.js";
import { MB_POR_TEXTURA, MAXIMO, SCRIPT_MEMORIA } from "./memoria.js";
import { crearPanel } from "./panel.js";
import { pantallaDe } from "./configuracion.js";
import { archivosIniciales, empaquetar } from "./proyecto.js";
import { crearProyectos, leerAbierto } from "./proyectos.js";
import { abrirModoIA } from "./modo_ia.js";
import { describirPaso, informe3D, PASOS, SCRIPT_3D } from "./prueba3d.js";
import { buscarRuta, rutaDe } from "./escena.js";
import { crearRevisor } from "./revisor.js";
import { esShader, SHADER, shadersDe } from "./shader.js";
import { DATOS, esJson, jsonDe, revisarJson } from "./json.js";
import { traerLoDeAntes } from "./partidas.js";
import { conLimite } from "./bytes.js";
import { crearVista } from "./vista.js";
import { crearAjustes, preguntarAjustes } from "./vista_ajustes.js";
import { crearZonaDeJuego } from "./vista_mando.js";
import { abrirGuia } from "./vista_guia.js";
import { abrirAcciones } from "./vista_acciones.js";
import { abrirAutoload } from "./vista_autoload.js";
import { abrirBuses } from "./vista_buses.js";
import { abrirBuscar } from "./vista_buscar.js";
import { abrirConfiguracion } from "./vista_configuracion.js";
import { crearVistaArchivos } from "./vista_archivos.js";
import { lineaDe } from "./senales.js";
import { claseDeSonido, sonidosEn } from "./sonidos.js";
import { esFuente } from "./fuentes.js";
import { esImagen } from "./imagenes.js";
import { esModelo } from "./modelos.js";
import { abrirCopia } from "./vista_copia.js";
import { avisarDeRutas, avisosDeBorrado, crearVistaEscena, pedirRuta, ponerArchivo } from "./vista_escena.js";
import { crearExplorador } from "./vista_explorador.js";
import { crearVistaFotogramas } from "./vista_fotogramas.js";
import { abrirFunciones, crearPestanas } from "./vista_guiones.js";
import { crearVistaInspector } from "./vista_inspector.js";
import { abrirJson } from "./vista_json.js";
import { abrirPartida } from "./vista_partidas.js";
import { crearBotonDeProyecto } from "./vista_proyectos.js";
import { abrirRenombrar } from "./vista_renombrar.js";
import { crearVistaRecursos } from "./vista_recursos.js";
import { crearVistaTemas } from "./vista_temas.js";
import { olvidarCopiado } from "./varios.js";

const $ = (id) => document.getElementById(id);
const panel = crearPanel($("panel"), irAError, (ruta) => archivos !== null && !test && ruta in archivos);
const estado = (texto) => { $("estado").textContent = texto; };
const mensaje = (e) => e?.message ?? String(e);

/** Escribe en Salida y, si es un error y no está a la vista, marca la pestaña. */
function escribir(texto, clase) {
  panel.escribir(texto, clase);
  if (clase === "error" || conPrints) zona?.escribir(texto, clase);
  if (clase === "error" && $("vista-salida").hidden) boton("salida").classList.add("con-errores");
}

addEventListener("error", (e) => escribir("[app] " + e.message, "error"));
addEventListener("unhandledrejection", (e) => escribir("[app] " + mensaje(e.reason), "error"));

// ---------- Pestañas ----------

const VISTAS = ["escena", "vista", "inspector", "script", "salida"];
const boton = (vista) => document.querySelector(`nav [data-vista="${vista}"]`);
let vistaActual = "escena";
let inspector = null;
let vista = null; // La pestaña Vista: la escena dibujada, en 2D o en 3D.
let revisor = null; // Busca errores en el script o el shader abierto.
let recursos = null; // Las hojas de imágenes y sonidos.
let propios = null; // Las de los recursos propios.
let temas = null; // Las de los temas.
let inspectorSuelto = null; // Crea un Inspector dentro de una hoja, para otra cosa que no es un nodo.

function mostrarVista(pestana) {
  soltarCampo();
  vistaActual = pestana;
  for (const v of VISTAS) {
    $(`vista-${v}`).hidden = v !== pestana;
    boton(v).toggleAttribute("aria-current", false);
  }
  boton(pestana).setAttribute("aria-current", "page");
  if (pestana === "salida") boton("salida").classList.remove("con-errores");
  if (pestana === "inspector") inspector?.pintar(); // El script puede tener @export nuevos.
  if (pestana === "script" && abierto && editor.texto !== archivos[abierto]) abrirScript(abierto); // Lo ha cambiado otra pestaña.
  abrirMotor();
}

/** La vista y el revisor de scripts son otros motores en marcha. Solo existe el de la pestaña que se
 *  está viendo: dos a la vez gastarían el doble de memoria. */
function abrirMotor() {
  if (vistaActual !== "vista") vista?.cerrar();
  if (vistaActual !== "script" || esJson(abierto ?? "")) revisor?.cerrar();
  if (vistaActual === "vista") vista?.abrir();
  if (vistaActual === "script" && abierto && !esJson(abierto)) {
    revisor?.abrir();
    cargarDatos().then(() => { conDatos = true; });
  }
}
function cerrarMotores() {
  vista?.cerrar();
  revisor?.cerrar();
}

/** Cierra el teclado. De paso, el campo que se estaba editando guarda su valor. */
function soltarCampo() {
  document.activeElement?.blur();
}
for (const v of VISTAS) boton(v).addEventListener("click", () => mostrarVista(v));

// ---------- Proyecto y guardado automático ----------

let proyectos = null; // La lista. Solo uno está abierto.
let archivos = null; // Ruta → contenido: los archivos .tscn, .gd y .gdshader del proyecto abierto, sus imágenes, sonidos y modelos.
let abierto = null; // Script, shader o .json que se ve en el editor.
let doc = null; // La escena abierta.
let abiertos = {}; // Las pestañas de la pestaña Script: id del proyecto → ruta → cuándo se vio.
let mandos = {}; // Lo elegido para el mando y los mensajes de Play: id del proyecto → sus opciones.
let plegados = {}; // Los nodos plegados en Escena: id del proyecto → escena → rutas.
let exploradores = {}; // Lo que recuerda el explorador: id del proyecto → { carpetas (las vacías), plegadas, recientes (escenas) }.
let guardando = null; // Escritura en curso, si la hay.
let hayCambios = false;
let sinGuardar = null; // Por qué no se ha podido guardar lo último.

/** Guarda el proyecto. Si ya hay una escritura en curso, encadena otra al acabar. */
function guardarProyecto() {
  hayCambios = true;
  guardando ??= (async () => {
    try {
      while (hayCambios) {
        hayCambios = false;
        await guardarArchivos(archivos);
      }
      sinGuardar = null;
    } catch (e) {
      sinGuardar = e;
      escribir("[app] No se ha podido guardar el proyecto: " + mensaje(e), "error");
    } finally {
      guardando = null;
    }
  })();
  return guardando;
}

/** Espera a que el proyecto esté guardado del todo. Lanza un error si no se puede. */
async function acabarDeGuardar() {
  soltarCampo();
  guardarProyecto();
  while (guardando) await guardando;
  if (sinGuardar) throw sinGuardar;
}

/** Hace un cambio en los archivos que afecta a las escenas. La vista se vuelve a abrir,
 *  porque lleva dentro las imágenes y el tamaño de la pantalla. */
function cambiarArchivos(cambiar, desdeElPrincipio = false, escena = doc.ruta) {
  cerrarMotores();
  cambiar();
  const guardado = guardarProyecto();
  doc.reabrir(!desdeElPrincipio && escena in archivos ? escena : principalDe(archivos));
  if (desdeElPrincipio) {
    editor.olvidar();
    pestanas.olvidar();
  }
  abrirScript(!desdeElPrincipio && abierto in archivos ? abierto : pestanas.ultimo ?? codigosDe()[0] ?? null);
  mostrarVista(vistaActual);
  return guardado;
}

const delExplorador = () => (exploradores[idAbierto()] ??= { carpetas: [], plegadas: [], recientes: [] });
recordarCon(() => delExplorador().carpetas);
const guardarExplorador = () => { guardar("explorador", exploradores).catch(() => {}); }; // Si no se pudiera, solo se perdería cómo se ve.

/** Cambia la ruta de unos archivos, y con ella todo lo que la recuerda.
 *  @param {Map<string, string>} nuevas la de antes → la nueva
 *  @param {[string, string]} [carpeta] si lo que se mueve o se renombra es una entera: su ruta de antes y la nueva */
function mover(nuevas, carpeta) {
  const nueva = (ruta) => nuevas.get(ruta) ?? ruta;
  let hecho = { guiones: [], dudosos: [] };
  if (nuevas.size) {
    cambiarArchivos(() => {
      hecho = moverArchivos(archivos, nuevas);
      pestanas.renombrar(nuevas);
      editor.renombrar(nuevas);
      abierto = nueva(abierto);
      const suyos = Object.entries(plegados[idAbierto()] ?? {});
      if (suyos.length) plegados[idAbierto()] = Object.fromEntries(suyos.map(([ruta, nodos]) => [nueva(ruta), nodos]));
      guardar("plegados", plegados).catch(() => {});
    }, false, nueva(doc.ruta));
  }
  const suyo = delExplorador();
  suyo.recientes = [...new Set(suyo.recientes.map(nueva))];
  if (carpeta) {
    const [antes, ahora] = carpeta;
    for (const lista of ["carpetas", "plegadas"]) suyo[lista] = suyo[lista].map((c) => (estaEn(c, antes) ? ahora + c.slice(antes.length) : c));
  } else for (const ruta of nuevas.keys()) if (carpetaDe(ruta)) suyo.carpetas.push(carpetaDe(ruta)); // Que no desaparezca al quedarse vacía.
  suyo.carpetas = [...new Set(suyo.carpetas)];
  guardarExplorador();
  avisarDeRutas(carpeta ? "Carpeta cambiada" : "Archivos cambiados", hecho);
}

/** Hace algo que abre otro motor. */
async function sinVista(hacer) {
  cerrarMotores();
  try {
    return await hacer();
  } finally {
    abrirMotor();
  }
}

/** Cambia todos los archivos por otros. El objeto `archivos` es siempre el mismo, porque
 *  lo comparten todas las vistas. */
const sustituirProyecto = (nuevos) => cambiarArchivos(() => {
  vista.olvidar();
  olvidarCopiado(); // Lo copiado usa archivos del otro.
  for (const ruta of Object.keys(archivos)) delete archivos[ruta];
  Object.assign(archivos, nuevos);
}, true);

// ---------- Editor de scripts, shaders y .json ----------

const codigosDe = () => [...guionesDe(archivos), ...shadersDe(archivos), ...jsonDe(archivos)];
/** El autocompletado y la documentación de lo que hay abierto, o null si sus datos aún no han llegado. */
const ayudanteDe = (ruta) => (esJson(ruta) ? null : esShader(ruta) ? crearAyudanteDeShader(ruta) : conDatos ? crearAyudante(archivos, ruta) : null);

const editor = crearEditor($("editor"), {
  alCambiar(texto) {
    archivos[abierto] = texto;
    guardarProyecto();
    revisar(PAUSA);
  },
  clases: () => new Set(guionesDe(archivos).map((r) => archivos[r].match(/^class_name\s+(\w+)/m)?.[1]).filter(Boolean)),
  ayudante: () => ayudanteDe(abierto),
  irA: (sitio) => saltar(sitio),
  volver: () => pestanas.volver(),
  renombrar: renombrarNombre,
  alCambiarLetra: (letra) => guardar("letra", letra),
});
let conDatos = false; // Los del autocompletado, que se leen al abrir la pestaña.
const PAUSA = 700; // Milisegundos sin escribir antes de buscar errores.

/** Busca errores en lo que se está viendo. Los de un .json no necesitan el motor. */
let relojDeDatos = 0;
function revisar(espera = 0) {
  clearTimeout(relojDeDatos);
  if (!esJson(abierto)) return revisor.pedir(abierto, espera);
  const ruta = abierto;
  relojDeDatos = setTimeout(() => { if (ruta === abierto && ruta in archivos) editor.marcar(revisarJson(archivos[ruta])); }, espera);
}

const pestanas = crearPestanas($("pestanas"), {
  archivos: () => archivos,
  leer: () => (abiertos[idAbierto()] ??= {}),
  guardar() { guardar("abiertos", abiertos).catch(() => {}); }, // Si no se pudiera, solo se perderían las pestañas.
  abrir: (ruta) => abrirScript(ruta),
  volver({ ruta, ...lugar }) {
    if (ruta !== abierto) abrirScript(ruta);
    editor.ponerLugar(lugar);
  },
  alCambiarVuelta: (hay) => editor.ponerVuelta(hay),
});

/** Va a un trozo de un script y lo resalta. Se puede volver a donde se estaba. */
function saltar({ ruta, linea, columna, largo }) {
  if (abierto) pestanas.apuntar({ ruta: abierto, ...editor.lugar });
  if (ruta !== abierto) abrirScript(ruta);
  if (vistaActual !== "script") mostrarVista("script");
  editor.resaltar(linea, columna, largo);
}

/** Cambia el nombre de lo que hay en el cursor, en todo el proyecto. */
async function renombrarNombre() {
  await cargarDatos();
  conDatos = true;
  const { lugar } = editor;
  soltarCampo(); // Si no, al cerrarse la hoja el foco vuelve al editor y se pierde el cursor.
  abrirRenombrar(archivos, abierto, lugar.cursor, (cambios) => {
    const rutas = Object.keys(cambios);
    if (rutas.length === 1 && rutas[0] === abierto) return editor.cambiar(cambios[abierto], lugar); // Se puede deshacer.
    const cambiar = () => Object.assign(archivos, cambios);
    if (rutas.some((r) => /\.t(scn|res)$/.test(r))) cambiarArchivos(cambiar);
    else {
      cambiar();
      guardarProyecto();
      abrirScript(abierto);
    }
    editor.ponerLugar(lugar);
  });
}

/** Tras tocar un error en Salida. Si el juego está en marcha, lo para. */
async function irAError(ruta, linea) {
  if (juego) {
    if (parando) return;
    vistaActual = "script";
    await parar();
  }
  if (!(ruta in archivos)) return;
  const lineas = archivos[ruta].split("\n");
  const n = Math.min(linea, lineas.length - 1);
  const columna = lineas[n].match(/^\s*/)[0].length;
  saltar({ ruta, linea: n, columna, largo: Math.max(1, lineas[n].length - columna) });
}

function abrirScript(ruta) {
  abierto = ruta;
  pestanas.usar(ruta);
  $("barra-script").hidden = $("editor").hidden = !ruta;
  $("sin-scripts").hidden = Boolean(ruta);
  if (!ruta) return;
  ponerArchivo($("archivo"), esShader(ruta) ? "Shader" : esJson(ruta) ? "FileList" : "Script", ruta);
  $("archivo").setAttribute("aria-label", `${ruta}. Abrir otro`);
  $("funciones").hidden = esJson(ruta);
  $("ordenar").hidden = esJson(ruta) || esShader(ruta);
  editor.abrir(ruta, archivos[ruta], esShader(ruta) ? SHADER : esJson(ruta) ? DATOS : GDSCRIPT);
  if (vistaActual === "script") abrirMotor(); // Entre un script y un .json, uno necesita el motor y el otro no.
  revisar();
}

/** Abre un script por una de sus funciones. No enfoca el editor, para que no salga el teclado. */
function abrirFuncion(ruta, funcion) {
  abrirScript(ruta);
  mostrarVista("script");
  editor.irALinea(lineaDe(archivos[ruta], funcion));
}
$("funciones").append(icono("MemberMethod"));
$("funciones").addEventListener("click", async () => {
  await cargarDatos();
  conDatos = true;
  const linea = archivos[abierto].slice(0, editor.cursor).split("\n").length - 1;
  abrirFunciones(abierto, ayudanteDe(abierto).indice(archivos[abierto]), linea, (f) => saltar({ ...f, ruta: abierto }),
    { plegadas: editor.hayPlegadas, plegar: editor.plegarTodas });
});
$("ordenar").append(icono("Clear"));
$("ordenar").addEventListener("click", editor.ordenar);
$("buscar").append(icono("Search"));
$("buscar").addEventListener("click", editor.buscar);
$("archivo").addEventListener("click", () => explorar(true));
$("renombrar-script").append(icono("Rename"));
$("renombrar-script").addEventListener("click", async () => {
  const ruta = abierto;
  const [, base, extension] = ruta.match(/^(.*)(\.\w+)$/);
  const nueva = await pedirRuta(archivos, "Renombrar archivo", base, "Aceptar", extension, ruta);
  if (nueva) mover(new Map([[ruta, nueva]]));
});
$("borrar-script").append(icono("Remove"));
$("borrar-script").addEventListener("click", async () => {
  const ruta = abierto;
  if (!await confirmar(`Borrar ${ruta}`, avisosDeBorrado(archivos, ruta), "Borrar")) return;
  cambiarArchivos(() => borrarArchivo(archivos, ruta));
});

// ---------- Explorador ----------

let explorar = null; // Abre su hoja. Con `true`, solo con lo que se edita en la pestaña Script.

/** Abre un archivo del explorador donde se edita. Devuelve si hay que cerrar el explorador: los que tienen su propia hoja salen encima. */
function abrirArchivo(ruta, alCambiar) {
  if (ruta.endsWith(".tscn")) {
    doc.abrir(ruta);
    mostrarVista("escena");
    return true;
  }
  if (codigosDe().includes(ruta)) {
    abrirScript(ruta);
    mostrarVista("script");
    return true;
  }
  const clase = esImagen(ruta) ? "Texture2D" : claseDeSonido(ruta) ? "AudioStream" : esModelo(ruta) ? "PackedScene" : esFuente(ruta) ? "Font"
    : casillasDe(archivos).includes(ruta) ? "TileSet" : null;
  if (clase) recursos.ver(clase, ruta, alCambiar);
  else if (temasDe(archivos).includes(ruta)) temas.ver(ruta, alCambiar);
  else if (recursosDe(archivos).includes(ruta)) propios.ver(ruta, alCambiar);
  else if (ruta === archivoDeBuses(archivos)) verBuses();
  else {
    const cerrar = abrirHoja(ruta, [elemento("p", { textContent: "La app lo conserva y lo usa al jugar, pero no lo edita." }), ...recursos.acciones(ruta, () => cerrar(), alCambiar)]);
  }
  return false;
}

// ---------- Play y Stop ----------

let juego = null;
let ajustes = null; // La barra que hay bajo el juego.
let zona = null; // Y debajo, las pestañas Controles y Salida.
let conPrints = false; // Lo que escribe el motor antes de empezar el juego solo va a Salida.

function mostrarJuego(si) {
  document.body.classList.toggle("jugando", si);
  for (const v of VISTAS) $(`vista-${v}`).hidden = si && v !== "salida";
  $("juego").hidden = !si;
  $("play").hidden = si;
  $("menu").hidden = si;
  $("stop").hidden = !si;
  $("stop").disabled = false;
}

let huboErrores = false;
let parando = false;
let ruido = false;

/** Al cerrarse, el motor a veces se queja de su propia memoria interna. No es un fallo
 *  del juego, así que tras Stop solo se muestran los errores que vienen de scripts. */
function esRuidoDeCierre(texto) {
  if (/^\w+( \w+)?: /.test(texto)) ruido = parando && /^(ERROR|WARNING): /.test(texto);
  return ruido; // Las líneas "   at: ..." siguen la suerte de su error.
}

/** @param {Promise<string>} [guion] datos/ajustes.gd, para poder pausarlo y ajustarlo
 *  @param {{ id: string, nombre: string }} [suyo] el proyecto, si tiene partida guardada */
function iniciar(proyecto, alRecibir, guion, suyo) {
  panel.limpiar();
  huboErrores = parando = ruido = conPrints = false;
  boton("salida").classList.remove("con-errores");
  estado("Cargando…");
  mostrarJuego(true);
  cerrarMotores();
  const avisarDe = (texto) => escribir("[app] " + texto, "error");
  // Si no se pudiera, se juega igual, pero sin lo guardado antes.
  const traida = suyo && conLimite(traerLoDeAntes(suyo.id, suyo.nombre), 3).catch(() => avisarDe("No se ha podido traer la partida guardada de antes."));
  const pck = Promise.all([guion, traida]).then(([texto]) => empaquetar(proyecto, avisarDe, texto, suyo?.id));
  for (const [a, b] of cruzadas(proyecto)) {
    const usa = `usa @export_file("*${b.match(/\.\w+$/)[0]}") y load().`;
    avisarDe(a === b ? `${a} se guarda a sí mismo en una variable, y Godot no puede cargarlo así. En su lugar, ${usa}`
      : `${a} y ${b} se cargan el uno al otro, y Godot no puede: alguna variable quedará vacía o el juego no arrancará. En uno de ellos, ${usa}`);
  }
  juego = ejecutar($("juego"), pck, (tipo, dato) => {
    if (tipo === "error" && esRuidoDeCierre(dato)) return;
    if (tipo === "salida" || tipo === "error") escribir(dato, tipo);
    if (tipo === "error") huboErrores = true;
    if (tipo === "empieza") conPrints = true;
    if (tipo === "terminado") zona.apagar();
    alRecibir(tipo, dato);
  });
}

$("play").addEventListener("click", () => {
  soltarCampo(); // Antes de empaquetar, para incluir lo último que se ha escrito.
  guardarProyecto();
  const conSonido = sonidosEn(archivos).length > 0;
  const { ancho, alto } = pantallaDe(archivos);
  const enMarcha = ancho > alto ? "En marcha. Gira el móvil para verlo más grande." : "En marcha"; // Girado, esto no se ve.
  // Por defecto, con el iPhone en silencio Safari calla a los juegos, pero no al reproductor de la
  // app. "playback" lo iguala, a cambio de parar la música de otras apps: solo si hay sonidos.
  if (navigator.audioSession) navigator.audioSession.type = conSonido ? "playback" : "auto";
  iniciar(archivos, (tipo, dato) => {
    if (tipo === "arrancado") estado(enMarcha);
    if (tipo === "sonido" && conSonido && !parando) estado(dato ? enMarcha : "En marcha. Toca el juego para que suene.");
    if (tipo === "ajustable") {
      ajustes.listo();
      zona.listo();
    }
  }, fetch("datos/ajustes.gd").then((r) => (r.ok ? r.text() : undefined), () => undefined), proyectos.actual); // Sin él, se juega igual.
  ajustes.abrir(juego);
  zona.abrir(juego);
});

async function parar() {
  $("stop").disabled = true;
  parando = true;
  soltarCampo(); // Lo último que se ha escrito al ajustar también cuenta.
  zona.cerrar(); // Antes que la barra: lo pulsado se suelta a través de ella.
  const cambios = ajustes.cerrar();
  estado("Parando…");
  await juego.parar();
  juego = null;
  pantalla?.release();
  pantalla = null;
  document.body.classList.remove("sin-panel");
  mostrarJuego(false);
  estado("");
  mostrarVista(vistaActual); // La pestaña en la que se estaba antes de Play.
  if (huboErrores && vistaActual !== "salida") boton("salida").classList.add("con-errores");
  await cerrarTest("detenido");
  if (cambios.length) preguntarAjustes(doc, archivos, cambios);
}
$("stop").addEventListener("click", parar);

// ---------- Tests ----------

let pantalla = null; // Lo que la mantiene encendida durante el Test 3D.
let test = null; // { clave, datos } mientras hay uno en marcha.

const cantidad = (n) => `${n} ${n === 1 ? "textura" : "texturas"} (${n * MB_POR_TEXTURA} MB)`;

const RESULTADOS = {
  "en curso": (n) => `La página se cerró durante el último test de memoria, con ${cantidad(n)} cargadas.`,
  detenido: (n) => `Último test de memoria: lo paraste con ${cantidad(n)}, sin cierres.`,
  agotado: (n) => `Último test de memoria: el navegador se quedó sin memoria gráfica tras ${cantidad(n)}.`,
  completado: (n) => `Último test de memoria: completado, ${cantidad(n)}.`,
};
// Clave de cada test en IndexedDB → cómo se cuenta su resultado.
const INFORMES = {
  memoria: ({ situacion, texturas }) => RESULTADOS[situacion](texturas),
  prueba3d: informe3D,
};

const guardarTest = () => guardar(test.clave, { ...test.datos, situacion: "en curso" });

/** Anota cómo acabó el test. Solo cuenta el primer final. */
async function cerrarTest(situacion) {
  if (!test) return;
  const { clave } = test;
  const datos = { ...test.datos, situacion };
  test = null;
  await guardar(clave, datos);
  escribir(INFORMES[clave](datos), situacion === "agotado" ? "error" : "salida");
}

async function empezarTest(clave, datos, proyecto, alRecibir) {
  await guardarProyecto();
  test = { clave, datos };
  await guardarTest();
  vistaActual = "salida"; // Al parar, se lee ahí el resultado.
  iniciar(proyecto, (tipo, dato) => { if (test) alRecibir(tipo, dato); });
}

/** Guarda por dónde va el test y, solo entonces, deja que siga. */
async function confirmarTest(n) {
  await guardarTest();
  if (test) juego.enviar({ tipo: "confirmada", n });
}

const testDeMemoria = () => empezarTest("memoria", { texturas: 0 }, archivosIniciales(SCRIPT_MEMORIA), async (tipo, n) => {
  if (tipo === "arrancado") estado("Test de memoria: preparando…");
  if (tipo === "textura") {
    test.datos.texturas = n;
    estado(`Test de memoria: ${cantidad(n)}`);
    await confirmarTest(n);
  }
  if (tipo === "agotado") {
    estado(`Memoria gráfica agotada tras ${cantidad(test.datos.texturas)}`);
    await cerrarTest("agotado");
  }
  if (tipo === "completado") {
    estado(`Completado: ${cantidad(MAXIMO)}`);
    await cerrarTest("completado");
  }
});

async function test3D() {
  // Que la pantalla no se apague a mitad: dura casi un minuto y no hay que tocarla.
  pantalla = await navigator.wakeLock?.request("screen").catch(() => null);
  const acabar = async (situacion) => {
    await cerrarTest(situacion);
    $("stop").click(); // La tabla se lee en Salida.
  };
  document.body.classList.add("sin-panel"); // Más sitio para el juego: mide el caso difícil.
  await empezarTest("prueba3d", { paso: 0, medidas: [] }, archivosIniciales(SCRIPT_3D, "Node3D"), async (tipo, dato) => {
    if (tipo === "paso") {
      test.datos.paso = dato;
      estado(`${dato + 1} de ${PASOS.length}. ${describirPaso(dato)}`);
      await confirmarTest(dato + 1);
    }
    if (tipo === "medida") test.datos.medidas.push(dato);
    if (tipo === "agotado" || tipo === "completado") await acabar(tipo);
  });
}

// ---------- Menú ----------

let conexion = ""; // Estado del uso sin conexión.

$("menu").append(icono("GuiTabMenuHl"));
/** De qué trata la documentación que se va a abrir: de lo que hay en el cursor del script o del nodo elegido. */
const queDocumentar = () => (vistaActual === "script" && abierto && ayudanteDe(abierto)
  ?.documentacion(archivos[abierto], editor.cursor)) || paginaDeClase(doc.elegido.tipo);
const abrirDocumentacion = (pagina) => window.open(`https://docs.godotengine.org/es/4.x/${pagina}`, "_blank", "noopener");
const preguntar = () => abrirModoIA({
  archivos, guion: abierto, escena: doc.ruta,
  errores: [...editor.errores.map((e) => `${abierto}, ${e}`), ...panel.errores],
});

const verConfiguracion = () => abrirConfiguracion(archivos, {
  guardar: guardarProyecto,
  alCambiarPantalla() { // La vista la lleva dentro.
    vista.reencajar();
    if (vistaActual !== "vista") return;
    vista.cerrar();
    vista.abrir();
  },
});
const verBuses = () => abrirBuses(archivos, { guardar: guardarProyecto, cambiarArchivos, crearInspector: inspectorSuelto });
const verAutoload = () => abrirAutoload(archivos, {
  guardar() { guardarProyecto(); if (abierto) revisar(); }, // Los scripts que lo nombran dejan de estar mal, o empiezan a estarlo.
  abrirScript(ruta) { abrirScript(ruta); mostrarVista("script"); },
  abrirEscena(ruta) { doc.abrir(ruta); mostrarVista("escena"); },
});

$("menu").addEventListener("click", () => {
  const { titulo, pagina } = queDocumentar();
  const boton = (dibujo, nombre, accion, detalle) => elemento("button", { onclick: () => { cerrar(); accion(); } },
    icono(dibujo), elemento("span", { textContent: nombre }, ...(detalle ? [elemento("small", { textContent: detalle })] : [])));
  const seccion = (nombre, ...botones) => [elemento("h3", { textContent: nombre }), elemento("div", { className: "rejilla" }, ...botones)];
  const deTipo = (dibujo, nombre, tipo) => boton(dibujo, nombre, () => recursos.abrir(tipo));
  const cerrar = abrirHoja("PhoneGodot", [elemento("div", { className: "menu" },
    elemento("p", { textContent: conexion }),
    ...seccion("Ayuda y búsqueda",
      boton("Info", "Guía de la app", abrirGuia),
      boton("Search", "Buscar en los scripts", () => abrirBuscar(archivos, saltar)),
      boton("Help", "Documentación", () => abrirDocumentacion(pagina), titulo),
      boton("HelpSearch", "Modo IA de Google", preguntar)),
    ...seccion("Archivos",
      deTipo("ImageTexture", "Imágenes", "Texture2D"),
      deTipo("AudioStreamPlayer", "Sonidos", "AudioStream"),
      deTipo("MeshInstance3D", "Modelos 3D", "PackedScene"),
      deTipo("TileSet", "Casillas", "TileSet"),
      deTipo("FontFile", "Fuentes", "Font"),
      boton("Theme", "Temas", () => temas.abrir()),
      boton("ResourcePreloader", "Recursos", () => propios.abrir(), "Armas, enemigos… con tus datos"),
      boton("FileList", "Datos .json", () => abrirJson(archivos, { guardar: guardarProyecto, abrir(ruta) { abrirScript(ruta); mostrarVista("script"); } }))),
    ...seccion("Proyecto",
      boton("InputEventAction", "Acciones", () => abrirAcciones(archivos, guardarProyecto)),
      boton("TouchScreenButton", "Mando y mensajes", () => zona.abrirMando()),
      boton("Tools", "Ajustes del proyecto", verConfiguracion),
      boton("AutoPlay", "Autoload", verAutoload),
      boton("AudioBusLayout", "Buses de audio", verBuses, "Volumen y efectos"),
      boton("FileAccess", "Partida guardada", () => abrirPartida(proyectos.actual), "Verla y borrarla"),
      boton("Save", "Copia en GitHub", () => abrirCopia(archivos, proyectos), "Guardar y recuperar todo")),
    ...seccion("Pruebas del móvil",
      boton("GPUParticles2D", "Test de memoria", testDeMemoria),
      boton("Camera3D", "Test 3D (1 minuto)", test3D)))]);
});

// ---------- Teclado del iPhone ----------

// Al abrirse, iOS no encoge la página: solo la parte visible (visualViewport).
function ajustarAlTeclado() {
  const vista = window.visualViewport;
  const conTeclado = document.activeElement?.matches("textarea, input") && innerHeight - vista.height > 120;
  document.body.classList.toggle("teclado", conTeclado);
  if (conTeclado) {
    document.body.style.setProperty("--alto", `${vista.height}px`);
    scrollTo(0, 0);
  } else {
    document.body.style.removeProperty("--alto"); // Vuelve al alto normal del CSS.
  }
}
window.visualViewport?.addEventListener("resize", ajustarAlTeclado);
// Con el teclado abierto, iOS a veces desplaza la página entera al escribir.
window.visualViewport?.addEventListener("scroll", () => {
  if (document.body.matches(".teclado.programando") && visualViewport.offsetTop) scrollTo(0, 0);
});
addEventListener("focusout", () => setTimeout(ajustarAlTeclado, 0));

// ---------- Franja inferior de iOS ----------

// Instalada, iOS da a la página menos alto que la pantalla (le resta la barra de
// estado) y deja abajo una franja en la que NO dibuja nada: estirar la app hasta el
// borde corta las pestañas. Lo que sí se puede es no sumarle además el margen de
// seguridad inferior, porque la franja ya separa del borde.
function medirFranja() {
  const instalada = matchMedia("(display-mode: standalone)").matches;
  const vertical = matchMedia("(orientation: portrait)").matches;
  const franja = instalada && vertical ? screen.height - document.documentElement.clientHeight : 0;
  document.body.style.setProperty("--franja", `${Math.max(0, franja)}px`);
}
addEventListener("resize", medirFranja);
medirFranja();

// ---------- Uso sin conexión ----------

const VERSION_NUEVA = "Hay una versión nueva: cierra la app del todo y vuelve a abrirla.";

/** El estado se lee en el menú. Si pide hacer algo, el botón lleva un punto. */
function avisar(texto, importante = false) {
  conexion = texto;
  $("menu").classList.toggle("con-aviso", importante);
}

async function prepararSinConexion() {
  if (!("serviceWorker" in navigator)) return avisar("Este navegador no permite el uso sin conexión.");
  try {
    const registro = await navigator.serviceWorker.register("sw.js");
    const vigilar = (sw) => sw?.addEventListener("statechange", () => {
      if (sw.state === "activated") avisar("Lista para usar sin conexión.");
      else if (sw.state === "installed" && registro.active) avisar(VERSION_NUEVA, true);
      else if (sw.state === "redundant" && !registro.active) avisar("No se ha podido descargar todo. Vuelve a abrir la app con conexión.", true);
    });
    registro.addEventListener("updatefound", () => vigilar(registro.installing));
    if (registro.waiting) avisar(VERSION_NUEVA, true);
    else if (registro.active) avisar("Lista para usar sin conexión.");
    else avisar("Descargando para poder usarla sin conexión…");
    vigilar(registro.installing);
  } catch (e) {
    avisar("Sin modo sin conexión: " + mensaje(e));
  }
}

// ---------- Arranque ----------

const pintarProyecto = crearBotonDeProyecto($("proyecto"), () => proyectos);

async function empezar() {
  try {
    // Sin ninguno, es la primera vez, o viene de la versión que solo guardaba un script.
    const leido = await leerAbierto(async () => archivosIniciales(await leer("script")));
    ({ archivos } = leido);
    proyectos = crearProyectos(archivos, leido.indice, {
      acabarDeGuardar, guardar: guardarProyecto, sustituir: sustituirProyecto, sinVista, alCambiar: () => pintarProyecto(),
    });
    editor.ponerLetra(await leer("letra") ?? 16);
    [plegados, abiertos, mandos, exploradores] = [await leer("plegados") ?? {}, await leer("abiertos") ?? {}, await leer("mandos") ?? {}, await leer("explorador") ?? {}];
    for (const datos of [plegados, abiertos, mandos, exploradores]) for (const id of Object.keys(datos)) if (!proyectos.lista.some((p) => p.id === id)) delete datos[id];
    for (const [clave, informe] of Object.entries(INFORMES)) {
      const ultimo = await leer(clave);
      if (ultimo) escribir(informe(ultimo));
      if (ultimo?.situacion === "en curso") mostrarVista("salida");
    }
  } catch (e) {
    // Sin poder leer no se deja editar: guardar encima borraría el proyecto.
    escribir("[app] No se ha podido leer lo guardado. Cierra la app y vuelve a abrirla. " + mensaje(e), "error");
    mostrarVista("salida");
    return;
  }
  doc = crearDocumento(archivos, principalDe(archivos), guardarProyecto);
  revisor = crearRevisor(archivos, (ruta, errores) => { if (ruta === abierto) editor.marcar(errores); });
  const animador = crearAnimador(doc); // Antes que las vistas: cuando ellas se dibujen, ya estará al día.
  recursos = crearVistaArchivos(archivos, guardarProyecto, cambiarArchivos, mover, sinVista);
  const abrirFotogramas = crearVistaFotogramas(doc, archivos, recursos);
  const guiones = {
    abrir: abrirFuncion,
    escribir(ruta, texto) {
      archivos[ruta] = texto;
      guardarProyecto();
    },
    abrirArchivo(ruta) { abrirScript(ruta); mostrarVista("script"); },
    cambiar(cambios) {
      const donde = rutaDe(doc.raiz, doc.elegido);
      cambiarArchivos(() => Object.assign(archivos, cambios));
      doc.elegir(buscarRuta(doc.raiz, donde) ?? doc.raiz);
    },
    propios: () => propios,
    temas: () => temas,
  };
  const nuevoInspector = (contenedor, soloPropiedades) => crearVistaInspector(contenedor, doc, archivos, recursos.elegir, guiones, abrirFotogramas, animador, (jugador) => {
    mostrarVista("vista");
    vista.verAnimaciones(jugador);
  }, soloPropiedades);
  inspectorSuelto = (contenedor, recurso) => crearVistaInspector(contenedor, recurso, archivos, recursos.elegir,
    { ...guiones, abrirArchivo(ruta) { cerrarHojas(); guiones.abrirArchivo(ruta); } }, () => {}, { jugador: null, alCambiar() {} }, () => {}, true);
  const comunes = { guardar: guardarProyecto, acciones: recursos.acciones, abrirScript: guiones.abrirArchivo, crearInspector: inspectorSuelto };
  propios = crearVistaRecursos(archivos, comunes);
  temas = crearVistaTemas(archivos, doc, comunes);
  inspector = nuevoInspector($("vista-inspector"));
  vista = crearVista($("vista-vista"), doc, archivos, animador, recursos, (contenedor) => nuevoInspector(contenedor, true), temas, guiones);
  ajustes = crearAjustes({ barra: $("mandos"), zona: $("ajustes"), tocador: $("tocador") }, archivos, { alAjustar: (si) => zona.ajustar(si), alPausar: () => zona.soltar() });
  zona = crearZonaDeJuego({ pestanas: $("pestanas-juego"), mando: $("mando"), panel: $("panel"), mensajes: $("mensajes"), colocador: $("colocador") }, {
    archivos: () => archivos,
    leer: () => (mandos[idAbierto()] ??= {}),
    guardar() { guardar("mandos", mandos).catch(() => {}); }, // Si no se pudiera, volverían los normales.
    pulsar: ajustes.pulsar,
    dejarDeAjustar: ajustes.dejarDeAjustar,
    simular(si) { // Para colocar el mando sin jugar: la pantalla de Play, sin juego.
      if (si) cerrarMotores();
      mostrarJuego(si);
      if (!si) mostrarVista(vistaActual);
    },
  });
  explorar = crearExplorador(archivos, {
    estado: delExplorador, guardar: guardarExplorador, abierto: (soloCodigo) => (soloCodigo ? abierto : doc.ruta), abrir: abrirArchivo, mover,
  });
  const apuntarEscena = () => {
    const { recientes } = delExplorador();
    if (recientes[0] === doc.ruta) return;
    recientes.splice(0, Infinity, doc.ruta, ...recientes.filter((r) => r !== doc.ruta).slice(0, 9));
    guardarExplorador();
  };
  apuntarEscena();
  doc.alCambiar(apuntarEscena);
  crearVistaEscena(doc, {
    barra: $("escenas"),
    arbol: $("arbol"),
    acciones: $("acciones"),
    archivos,
    guardar: guardarProyecto,
    abrirScript(ruta) {
      abrirScript(ruta);
      mostrarVista("script");
    },
    verModelo: recursos.verModelo,
    verInspector: () => mostrarVista("inspector"),
    verArchivos: () => explorar(),
    cambiarRutas: mover,
    // Si no se pudiera guardar, solo se perdería cómo se ve el árbol.
    plegados: { leer: () => (plegados[idAbierto()] ??= {}), guardar: () => { guardar("plegados", plegados).catch(() => {}); } },
  });
  pintarProyecto();
  abrirScript(pestanas.ultimo ?? codigosDe()[0] ?? null);
  $("play").disabled = $("menu").disabled = false;
  // Pide que el sistema no borre los datos por falta de espacio.
  navigator.storage?.persist?.().catch(() => {});
}

mostrarVista("escena");
empezar();
prepararSinConexion();
