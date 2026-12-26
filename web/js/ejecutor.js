// Ejecuta un .pck en un iframe nuevo y lo destruye al parar, para que el
// navegador pueda recuperar la memoria del motor.

// Milisegundos antes de avisar de que el juego no arranca. Convertir modelos puede tardar.
const [PARA_PREPARAR, PARA_ARRANCAR] = [120000, 20000];

/**
 * @param {HTMLElement} contenedor dónde se inserta el iframe
 * @param {ArrayBuffer | Promise<ArrayBuffer>} pck
 * @param {(tipo: string, dato?: any) => void} alRecibir mensajes del juego
 * @param {{ args?: string[], focusCanvas?: boolean }} opciones para el motor
 * @returns {{enviar: (m: object) => void, parar: () => Promise<void>, cerrar: () => void, ventana: Window}}
 */
export function ejecutar(contenedor, pck, alRecibir, opciones = {}) {
  const marco = document.createElement("iframe");
  marco.title = "Juego";
  marco.allow = "autoplay; fullscreen";
  marco.src = "juego.html";

  let avisarFin;
  const fin = new Promise((resolver) => { avisarFin = resolver; });
  let parada = null;

  // Si no arranca, que se sepa en qué paso se ha quedado.
  let paso = "preparar el proyecto";
  let motorListo = false;
  let preparado = null;
  let vigilante;
  const vigilar = (plazo) => {
    clearTimeout(vigilante);
    vigilante = setTimeout(() => alRecibir("error",
      `[app] El juego no arranca. Se ha quedado en: ${paso}${motorListo ? "" : " (y falta cargar la página del motor)"}.`), plazo);
  };
  vigilar(PARA_PREPARAR);

  function entregar() {
    if (!motorListo || !preparado || !marco.contentWindow) return;
    paso = "entregar el proyecto al motor";
    // Se transfiere el búfer en vez de copiarlo.
    marco.contentWindow.postMessage({ tipo: "arrancar", pck: preparado, opciones }, location.origin, [preparado]);
    preparado = null;
  }
  Promise.resolve(pck).then((listo) => {
    if (!marco.isConnected) return; // Se ha parado mientras tanto.
    vigilar(PARA_ARRANCAR);
    preparado = listo;
    entregar();
  }, (e) => {
    clearTimeout(vigilante);
    alRecibir("error", "[app] No se ha podido preparar el juego: " + (e?.message ?? e));
  });

  function recibir(e) {
    if (e.source !== marco.contentWindow || e.origin !== location.origin) return;
    const { tipo, dato } = e.data;
    if (tipo === "lista") {
      motorListo = true;
      entregar();
    } else if (tipo === "cargando") {
      paso = "cargar el motor";
    } else if (tipo === "arrancado") {
      clearTimeout(vigilante);
    } else if (tipo === "terminado") {
      avisarFin();
    }
    alRecibir(tipo, dato);
  }
  addEventListener("message", recibir);
  contenedor.append(marco);

  const enviar = (m) => marco.contentWindow?.postMessage(m, location.origin);

  return {
    enviar,
    get ventana() { return marco.contentWindow; },
    /** Cierra al momento, sin que el motor se despida. Vale aunque el iframe esté oculto,
     *  cuando el motor no recibe fotogramas y no podría contestar. */
    cerrar() {
      clearTimeout(vigilante);
      removeEventListener("message", recibir);
      marco.contentWindow?.terminar?.(); // Suelta la memoria gráfica.
      marco.remove();
    },
    parar() {
      clearTimeout(vigilante);
      parada ??= (async () => {
        enviar({ tipo: "parar" });
        // Como mucho 1,5 s: si el juego no contesta, se elimina igualmente.
        await Promise.race([fin, new Promise((r) => setTimeout(r, 1500))]);
        removeEventListener("message", recibir);
        marco.remove();
      })();
      return parada;
    },
  };
}
