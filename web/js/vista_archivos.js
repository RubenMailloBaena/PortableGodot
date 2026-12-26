// Hojas para ver, añadir, renombrar, borrar y elegir las imágenes del proyecto.
import { borrarArchivo, renombrarArchivo, rutaLibre, usosDe } from "./archivos.js";
import { nombreDeScript } from "./escena.js";
import { abrirHoja, confirmar, elemento, fila } from "./hojas.js";
import { abrirImagen, comoBlob, convertir, imagenesDe, megas } from "./imagenes.js";
import { avisarDeNombre, avisosDeBorrado, pedirRuta } from "./vista_escena.js";

const LADOS = [512, 1024, 2048]; // A lo que se puede reducir una imagen grande.
const SIN_PREGUNTAR = 1024;

const decimal = (n) => n.toLocaleString("es", { maximumFractionDigits: 1 });
const enMegas = (n) => (n < 0.1 ? "menos de 0,1 MB" : `${decimal(n)} MB`);

/** <img> con una imagen del proyecto. */
export function miniatura(archivos, ruta, className = "miniatura") {
  const img = elemento("img", { alt: "", className });
  if (!archivos[ruta]) return img;
  img.src = URL.createObjectURL(comoBlob(ruta, archivos[ruta]));
  img.addEventListener("load", () => URL.revokeObjectURL(img.src), { once: true });
  return img;
}

/**
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {() => void} guardar
 * @param {(cambiar: () => void) => void} cambiarArchivos hace un cambio que afecta a las escenas
 */
export function crearVistaArchivos(archivos, guardar, cambiarArchivos) {
  /** Fila con miniatura, nombre y tamaño. */
  function filaDeImagen(ruta, accion, alMedir) {
    const datos = elemento("small");
    const img = miniatura(archivos, ruta);
    img.addEventListener("load", () => {
      const n = megas(img.naturalWidth, img.naturalHeight);
      datos.textContent = `${img.naturalWidth} × ${img.naturalHeight}, ${enMegas(n)}`;
      alMedir?.(n);
    });
    img.addEventListener("error", () => { datos.textContent = "No se puede leer"; });
    return elemento("button", { onclick: accion }, img, elemento("span", {}, ruta, datos));
  }

  // ---------- Añadir ----------

  const preguntarLado = (mayor) => new Promise((resolver) => {
    let elegido = null;
    const cerrar = abrirHoja("Tamaño de las imágenes grandes", [
      elemento("p", { textContent: `La mayor mide ${mayor} píxeles de lado. Cuanto más pequeña, menos memoria gasta el juego.` }),
      elemento("div", { className: "lista" }, ...LADOS.filter((l) => l < mayor).map((lado) =>
        fila("ToolScale", `Hasta ${lado} píxeles (unos ${enMegas(megas(lado, lado))} o menos cada una)`,
          () => { elegido = lado; cerrar(); }))),
    ], () => resolver(elegido));
  });

  async function anadir(elegidos, decir) {
    const leidas = [];
    const fallos = [];
    decir("Leyendo…");
    for (const archivo of elegidos) {
      try {
        leidas.push({ archivo, img: await abrirImagen(archivo) });
      } catch {
        fallos.push(archivo.name);
      }
    }
    const mayor = Math.max(0, ...leidas.map(({ img }) => Math.max(img.naturalWidth, img.naturalHeight)));
    const lado = mayor > SIN_PREGUNTAR ? await preguntarLado(mayor) : mayor;
    const nuevas = [];
    if (lado !== null) {
      for (const { archivo, img } of leidas) {
        decir(`Preparando ${archivo.name}…`);
        const { extension, bytes } = await convertir(archivo, img, lado);
        const ruta = rutaLibre(archivos, nombreDeScript(archivo.name.replace(/\.\w+$/, ""), "imagen"), extension);
        archivos[ruta] = bytes;
        nuevas.push(ruta);
      }
    }
    if (nuevas.length) guardar();
    decir(fallos.length ? `No se han podido leer: ${fallos.join(", ")}.` : "");
    return nuevas;
  }

  /** Botón que abre las fotos o los archivos del móvil. */
  function botonAnadir(textContent, decir, alAnadir) {
    const campo = elemento("input", { type: "file", accept: "image/*", multiple: true, hidden: true });
    const boton = elemento("button", { textContent, className: "principal", onclick: () => campo.click() });
    campo.onchange = async () => {
      const elegidos = [...campo.files];
      campo.value = ""; // Para poder elegir otra vez el mismo.
      if (!elegidos.length) return;
      boton.disabled = true;
      try {
        alAnadir(await anadir(elegidos, decir));
      } finally {
        boton.disabled = false;
      }
    };
    return [boton, campo];
  }

  function crearAviso() {
    const aviso = elemento("p");
    aviso.setAttribute("role", "status");
    return [aviso, (textContent) => { aviso.textContent = textContent; }];
  }

  // ---------- Lista ----------

  function abrir() {
    const lista = elemento("div", { className: "lista" });
    const total = elemento("p");
    const [aviso, decir] = crearAviso();
    const pintar = () => {
      const rutas = imagenesDe(archivos);
      let suma = 0;
      total.textContent = rutas.length ? "" : "Este proyecto todavía no tiene imágenes.";
      lista.replaceChildren(...rutas.map((ruta) => filaDeImagen(ruta, () => verImagen(ruta, pintar), (n) => {
        suma += n;
        total.textContent = `Todas a la vez ocuparían ${enMegas(suma)} en el juego. Procura no pasar de 300.`;
      })));
    };
    abrirHoja("Imágenes", [...botonAnadir("Añadir imágenes", decir, pintar), aviso, total, lista]);
    pintar();
  }

  function verImagen(ruta, alCambiar) {
    const datos = elemento("p");
    const img = miniatura(archivos, ruta, "muestra");
    img.addEventListener("load", () => {
      const { naturalWidth: ancho, naturalHeight: alto } = img;
      img.classList.toggle("pixelada", Math.max(ancho, alto) <= 128);
      datos.textContent = `${ancho} × ${alto} píxeles. Ocupa ${enMegas(megas(ancho, alto))} en el juego y ${
        decimal(archivos[ruta].length / 1024)} KB guardada.`;
    });
    const cerrar = abrirHoja(ruta, [img, datos,
      elemento("p", {}, "En un script: ", elemento("code", { textContent: `load("res://${ruta}")` })),
      elemento("div", { className: "lista" },
        fila("Rename", "Renombrar", renombrar), fila("Remove", "Borrar", borrar))]);

    async function renombrar() {
      const [, base, extension] = ruta.match(/^(.*)(\.\w+)$/);
      const nueva = await pedirRuta(archivos, "Renombrar imagen", base, "Aceptar", extension, ruta);
      if (!nueva) return;
      const { guiones } = usosDe(archivos, ruta);
      cambiarArchivos(() => renombrarArchivo(archivos, ruta, nueva));
      cerrar();
      alCambiar();
      avisarDeNombre(guiones, ruta, nueva);
    }

    async function borrar() {
      if (!await confirmar(`Borrar ${ruta}`, avisosDeBorrado(archivos, ruta), "Borrar")) return;
      cambiarArchivos(() => borrarArchivo(archivos, ruta));
      cerrar();
      alCambiar();
    }
  }

  /** Hoja para elegir una imagen del proyecto o añadir otra. */
  function elegir(titulo, alElegir) {
    const poner = (ruta) => { cerrar(); alElegir(ruta); };
    const lista = elemento("div", { className: "lista" });
    const [aviso, decir] = crearAviso();
    const pintar = () => lista.replaceChildren(...imagenesDe(archivos).map((ruta) => filaDeImagen(ruta, () => poner(ruta))));
    const cerrar = abrirHoja(titulo, [lista, aviso, ...botonAnadir("Añadir imágenes", decir, (nuevas) => {
      if (nuevas.length === 1) poner(nuevas[0]);
      else pintar();
    })]);
    pintar();
  }

  return { abrir, elegir };
}
