import { guardar, leer } from "./almacen.js";
import { ejecutar } from "./ejecutor.js";
import { MB_POR_TEXTURA, MAXIMO, SCRIPT_MEMORIA } from "./memoria.js";
import { crearPanel } from "./panel.js";
import { crearProyecto, SCRIPT_EJEMPLO } from "./proyecto.js";

const $ = (id) => document.getElementById(id);
const codigo = $("codigo");
const panel = crearPanel($("panel"));
const estado = (texto) => { $("estado").textContent = texto; };
const mensaje = (e) => e?.message ?? String(e);

addEventListener("error", (e) => panel.escribir("[app] " + e.message, "error"));
addEventListener("unhandledrejection", (e) => panel.escribir("[app] " + mensaje(e.reason), "error"));

// ---------- Editor y guardado automático ----------

let guardando = null; // Escritura en curso, si la hay.
let hayCambios = false;

/** Guarda la última versión. Si ya hay una escritura en curso, encadena otra. */
function guardarScript() {
  hayCambios = true;
  guardando ??= (async () => {
    try {
      while (hayCambios) {
        hayCambios = false;
        await guardar("script", codigo.value);
      }
    } catch (e) {
      panel.escribir("[app] No se ha podido guardar el script: " + mensaje(e), "error");
    } finally {
      guardando = null;
    }
  })();
  return guardando;
}

// iOS cambia " ' y -- por comillas y rayas tipográficas, que GDScript no entiende.
const TIPOGRAFICOS = { "“": '"', "”": '"', "„": '"', "‘": "'", "’": "'", "—": "--" };

function enderezarComillas() {
  const cambiar = (t) => t.replace(/[“”„‘’—]/g, (c) => TIPOGRAFICOS[c]);
  const { value, selectionStart, selectionEnd } = codigo;
  const nuevo = cambiar(value);
  if (nuevo === value) return;
  codigo.value = nuevo;
  codigo.setSelectionRange(
    cambiar(value.slice(0, selectionStart)).length,
    cambiar(value.slice(0, selectionEnd)).length);
}

codigo.addEventListener("input", (e) => {
  if (!e.isComposing) enderezarComillas();
  guardarScript();
});

// ---------- Play y Stop ----------

let juego = null;

function mostrarJuego(si) {
  codigo.hidden = si;
  $("juego").hidden = !si;
  $("play").hidden = si;
  $("memoria").hidden = si;
  $("stop").hidden = !si;
  $("stop").disabled = false;
}

function iniciar(script, alRecibir) {
  codigo.blur(); // Cierra el teclado.
  panel.limpiar();
  estado("Cargando…");
  mostrarJuego(true);
  juego = ejecutar($("juego"), crearProyecto(script), (tipo, dato) => {
    if (tipo === "salida" || tipo === "error") panel.escribir(dato, tipo);
    alRecibir(tipo, dato);
  });
}

$("play").addEventListener("click", () => {
  guardarScript();
  iniciar(codigo.value, (tipo) => {
    if (tipo === "arrancado") estado("En marcha");
  });
});

$("stop").addEventListener("click", async () => {
  $("stop").disabled = true;
  estado("Parando…");
  await juego.parar();
  juego = null;
  mostrarJuego(false);
  estado("");
  await cerrarTest("detenido");
});

// ---------- Test de memoria ----------

let test = null; // {texturas} mientras hay un test en marcha.

const cantidad = (n) => `${n} ${n === 1 ? "textura" : "texturas"} (${n * MB_POR_TEXTURA} MB)`;

const RESULTADOS = {
  "en curso": (n) => `La página se cerró durante el último test de memoria, con ${cantidad(n)} cargadas.`,
  detenido: (n) => `Último test de memoria: lo paraste con ${cantidad(n)}, sin cierres.`,
  agotado: (n) => `Último test de memoria: el navegador se quedó sin memoria gráfica tras ${cantidad(n)}.`,
  completado: (n) => `Último test de memoria: completado, ${cantidad(n)}.`,
};

const guardarTest = (situacion, texturas) => guardar("memoria", { situacion, texturas });

/** Anota cómo acabó el test. Solo cuenta el primer final. */
async function cerrarTest(situacion) {
  if (!test) return;
  const { texturas } = test;
  test = null;
  await guardarTest(situacion, texturas);
  panel.escribir(RESULTADOS[situacion](texturas), situacion === "agotado" ? "error" : "salida");
}

$("memoria").addEventListener("click", async () => {
  $("memoria").disabled = $("play").disabled = true;
  try {
    await guardarScript();
    await guardarTest("en curso", 0);
  } finally {
    $("memoria").disabled = $("play").disabled = false;
  }
  test = { texturas: 0 };
  iniciar(SCRIPT_MEMORIA, async (tipo, n) => {
    if (!test) return;
    if (tipo === "arrancado") estado("Test de memoria: preparando…");
    if (tipo === "textura") {
      test.texturas = n;
      await guardarTest("en curso", n);
      if (!test) return;
      estado(`Test de memoria: ${cantidad(n)}`);
      juego.enviar({ tipo: "confirmada", n });
    }
    if (tipo === "agotado") {
      estado(`Memoria gráfica agotada tras ${cantidad(test.texturas)}`);
      await cerrarTest("agotado");
    }
    if (tipo === "completado") {
      estado(`Completado: ${cantidad(MAXIMO)}`);
      await cerrarTest("completado");
    }
  });
});

// ---------- Teclado del iPhone ----------

// Al abrirse, iOS no encoge la página: solo la parte visible (visualViewport).
function ajustarAlTeclado() {
  const vista = window.visualViewport;
  const abierto = document.activeElement === codigo && innerHeight - vista.height > 120;
  document.body.classList.toggle("teclado", abierto);
  document.body.style.setProperty("--alto", abierto ? `${vista.height}px` : "100%");
  if (abierto) scrollTo(0, 0);
}
window.visualViewport?.addEventListener("resize", ajustarAlTeclado);
codigo.addEventListener("blur", ajustarAlTeclado);

// ---------- Uso sin conexión ----------

async function prepararSinConexion() {
  const conexion = (texto) => { $("conexion").textContent = texto; };
  if (!("serviceWorker" in navigator)) return conexion("Este navegador no permite el uso sin conexión.");
  try {
    const registro = await navigator.serviceWorker.register("sw.js");
    const vigilar = (sw) => sw?.addEventListener("statechange", () => {
      if (sw.state === "activated") conexion("Lista para usar sin conexión.");
      else if (sw.state === "installed" && registro.active) conexion("Hay una versión nueva: cierra la app y vuelve a abrirla.");
      else if (sw.state === "redundant" && !registro.active) conexion("No se ha podido descargar todo. Vuelve a abrir la app con conexión.");
    });
    registro.addEventListener("updatefound", () => vigilar(registro.installing));
    if (registro.waiting) conexion("Hay una versión nueva: cierra la app y vuelve a abrirla.");
    else if (registro.active) conexion("Lista para usar sin conexión.");
    else conexion("Descargando para poder usarla sin conexión…");
    vigilar(registro.installing);
  } catch (e) {
    conexion("Sin modo sin conexión: " + mensaje(e));
  }
}

// ---------- Arranque ----------

async function empezar() {
  let script;
  try {
    script = await leer("script");
    const ultimo = await leer("memoria");
    if (ultimo) panel.escribir(RESULTADOS[ultimo.situacion](ultimo.texturas));
  } catch (e) {
    panel.escribir("[app] No se ha podido leer lo guardado: " + mensaje(e), "error");
  }
  codigo.value = script ?? SCRIPT_EJEMPLO;
  codigo.disabled = $("play").disabled = $("memoria").disabled = false;
  // Pide que el sistema no borre los datos por falta de espacio.
  navigator.storage?.persist?.().catch(() => {});
}

empezar();
prepararSinConexion();
