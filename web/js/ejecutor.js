// Ejecuta un .pck en un iframe nuevo y lo destruye al parar, para que el
// navegador pueda recuperar la memoria del motor.

/**
 * @param {HTMLElement} contenedor dónde se inserta el iframe
 * @param {ArrayBuffer | Promise<ArrayBuffer>} pck
 * @param {(tipo: string, dato?: any) => void} alRecibir mensajes del juego
 * @returns {{enviar: (m: object) => void, parar: () => Promise<void>, cerrar: () => void, ventana: Window}}
 */
export function ejecutar(contenedor, pck, alRecibir) {
  const marco = document.createElement("iframe");
  marco.title = "Juego";
  marco.allow = "autoplay; fullscreen";
  marco.src = "juego.html";

  let avisarFin;
  const fin = new Promise((resolver) => { avisarFin = resolver; });
  let parada = null;

  function recibir(e) {
    if (e.source !== marco.contentWindow || e.origin !== location.origin) return;
    const { tipo, dato } = e.data;
    if (tipo === "lista") {
      // Se transfiere el búfer en vez de copiarlo. Si ya se ha parado, no hay ventana.
      Promise.resolve(pck).then(
        (listo) => marco.contentWindow?.postMessage({ tipo: "arrancar", pck: listo }, location.origin, [listo]),
        (e) => alRecibir("error", "[app] No se ha podido preparar el juego: " + (e?.message ?? e)));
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
      removeEventListener("message", recibir);
      marco.contentWindow?.terminar?.(); // Suelta la memoria gráfica.
      marco.remove();
    },
    parar() {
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
