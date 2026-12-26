// Hojas para ver, añadir, renombrar, borrar y elegir las imágenes, los sonidos y los modelos del proyecto.
import { borrarArchivo, renombrarArchivo, rutaLibre, usosDe } from "./archivos.js";
import { icono } from "./clases.js";
import { nombreDeScript } from "./escena.js";
import { abrirHoja, confirmar, elemento, fila } from "./hojas.js";
import { abrirImagen, comoBlob, convertir, imagenesDe, megas } from "./imagenes.js";
import { convertirModelos, esModelo, modelosEn } from "./modelos.js";
import { claseDeSonido, convertirSonido, estaEnBucle, megasDeSonido, ponerBucle, sonidoComoBlob, sonidosEn } from "./sonidos.js";
import { avisarDeNombre, avisosDeBorrado, pedirRuta } from "./vista_escena.js";

const LADOS = [512, 1024, 2048]; // A lo que se puede reducir una imagen grande.
const SIN_PREGUNTAR = 1024;
const SIN_REDUCIR = 4096; // Lado máximo de una imagen que se puede dejar como está.
const LARGO = 20; // Megas a partir de los que conviene no descomprimir un sonido entero.

const decimal = (n) => n.toLocaleString("es", { maximumFractionDigits: 1 });
const enMegas = (n) => (n < 0.1 ? "menos de 0,1 MB" : `${decimal(n)} MB`);

/** <img> con una imagen del proyecto. */
function miniatura(archivos, ruta, className = "miniatura") {
  const img = elemento("img", { alt: "", className });
  if (!archivos[ruta]) return img;
  img.src = URL.createObjectURL(comoBlob(ruta, archivos[ruta]));
  img.addEventListener("load", () => URL.revokeObjectURL(img.src), { once: true });
  return img;
}

/** Lo que representa a un archivo en una lista: la imagen, o un icono. */
export const muestra = (archivos, ruta) =>
  (claseDeSonido(ruta) ? icono("AudioStreamPlayer") : esModelo(ruta) ? icono("MeshInstance3D") : miniatura(archivos, ruta));

/**
 * @param {Record<string, string | Uint8Array>} archivos
 * @param {() => void} guardar
 * @param {(cambiar: () => void) => void} cambiarArchivos hace un cambio que afecta a las escenas
 * @param {(hacer: () => Promise<any>) => Promise<any>} sinVista hace algo que necesita el motor para él solo
 */
export function crearVistaArchivos(archivos, guardar, cambiarArchivos, sinVista) {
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

  const filaDeSonido = (ruta, accion) => elemento("button", { onclick: accion }, muestra(archivos, ruta),
    elemento("span", {}, ruta, elemento("small", {
      textContent: `${peso(ruta)}${estaEnBucle(archivos, ruta) ? ", en bucle" : ""}`,
    })));

  const filaDeModelo = (ruta, accion) => elemento("button", { onclick: accion }, muestra(archivos, ruta),
    elemento("span", {}, ruta, elemento("small", { textContent: peso(ruta) })));

  const peso = (ruta) => {
    const kb = archivos[ruta].length / 1024;
    return kb < 1000 ? `${decimal(kb)} KB` : `${decimal(kb / 1024)} MB`;
  };

  // ---------- Añadir ----------

  /** @param {number} mayor lado más largo  @param {number} mb memoria de la que más ocupa */
  const preguntarLado = (mayor, mb) => new Promise((resolver) => {
    let elegido = null;
    const cerrar = abrirHoja("Tamaño de las imágenes grandes", [
      elemento("p", { textContent: `La mayor mide ${mayor} píxeles de lado. Cuanto más pequeña, menos memoria gasta el juego.` }),
      elemento("p", { textContent: "Una hoja de sprites es mejor no reducirla: los fotogramas dejarían de medir píxeles enteros." }),
      elemento("div", { className: "lista" }, ...LADOS.filter((l) => l < mayor).map((lado) =>
        fila("ToolScale", `Hasta ${lado} píxeles (unos ${enMegas(megas(lado, lado))} o menos cada una)`,
          () => { elegido = lado; cerrar(); })),
      ...(mayor <= SIN_REDUCIR ? [fila("ImageTexture", `Sin reducir (${enMegas(mb)} la que más)`, () => { elegido = mayor; cerrar(); })] : [])),
    ], () => resolver(elegido));
  });

  async function anadirImagenes(elegidos, decir) {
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
    const lado = mayor > SIN_PREGUNTAR ? await preguntarLado(mayor,
      Math.max(...leidas.map(({ img }) => megas(img.naturalWidth, img.naturalHeight)))) : mayor;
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

  async function anadirSonidos(elegidos, decir) {
    const nuevos = [];
    const fallos = [];
    for (const archivo of elegidos) {
      decir(`Preparando ${archivo.name}…`);
      try {
        const { extension, bytes } = await convertirSonido(archivo);
        const ruta = rutaLibre(archivos, nombreDeScript(archivo.name.replace(/\.\w+$/, ""), "sonido"), extension);
        archivos[ruta] = bytes;
        nuevos.push(ruta);
      } catch {
        fallos.push(archivo.name);
      }
    }
    if (nuevos.length) guardar();
    decir(fallos.length ? `No se han podido leer: ${fallos.join(", ")}.` : "");
    return nuevos;
  }

  async function anadirModelos(elegidos, decir) {
    decir("Preparando con Godot… Puede tardar unos segundos.");
    const leidos = [];
    for (const archivo of elegidos) leidos.push(new Uint8Array(await archivo.arrayBuffer()));
    const resultados = await sinVista(() => convertirModelos(leidos));
    const nuevos = [];
    const fallos = [];
    for (const [i, { error }] of resultados.entries()) {
      if (error) {
        fallos.push(`${elegidos[i].name}: ${error}.`);
        continue;
      }
      const ruta = rutaLibre(archivos, nombreDeScript(elegidos[i].name.replace(/\.\w+$/, ""), "modelo"), ".glb");
      archivos[ruta] = leidos[i];
      nuevos.push(ruta);
    }
    if (nuevos.length) guardar();
    decir(fallos.join(" "));
    return nuevos;
  }

  /** Botón que abre las fotos o los archivos del móvil. */
  function botonAnadir({ anadir, textoAnadir: textContent, accept }, decir, alAnadir) {
    const campo = elemento("input", { type: "file", accept, multiple: true, hidden: true });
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

  // Por la clase de recurso que piden los nodos.
  const CLASES = {
    Texture2D: { titulo: "Imágenes", textoAnadir: "Añadir imágenes", vacio: "Este proyecto todavía no tiene imágenes.",
      accept: "image/*", anadir: anadirImagenes, rutas: imagenesDe, fila: filaDeImagen, ver: verImagen },
    AudioStream: { titulo: "Sonidos", textoAnadir: "Añadir sonidos", vacio: "Este proyecto todavía no tiene sonidos.",
      accept: "audio/*,.mp3,.wav,.m4a", anadir: anadirSonidos, rutas: sonidosEn, fila: filaDeSonido, ver: verSonido },
    // Sin `accept`: el iPhone no conoce los .glb y no dejaría elegirlos.
    PackedScene: { titulo: "Modelos 3D", textoAnadir: "Añadir modelos .glb", vacio: "Este proyecto todavía no tiene modelos.",
      accept: "", anadir: anadirModelos, rutas: modelosEn, fila: filaDeModelo, ver: verModelo },
  };

  function abrir(nombre) {
    const clase = CLASES[nombre];
    const lista = elemento("div", { className: "lista" });
    const total = elemento("p");
    const [aviso, decir] = crearAviso();
    const pintar = () => {
      const rutas = clase.rutas(archivos);
      let suma = 0;
      total.textContent = rutas.length ? "" : clase.vacio;
      lista.replaceChildren(...rutas.map((ruta) => clase.fila(ruta, () => clase.ver(ruta, pintar), (n) => {
        suma += n;
        total.textContent = `Todas a la vez ocuparían ${enMegas(suma)} en el juego. Procura no pasar de 300.`;
      })));
    };
    abrirHoja(clase.titulo, [...botonAnadir(clase, decir, pintar), aviso, total, lista]);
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
    const cerrar = abrirHoja(ruta, [img, datos, ...acciones(ruta, () => cerrar(), alCambiar)]);
  }

  function verSonido(ruta, alCambiar) {
    const datos = elemento("p", { textContent: `${peso(ruta)} guardado.` });
    const url = URL.createObjectURL(sonidoComoBlob(ruta, archivos[ruta]));
    const audio = elemento("audio", { controls: true, preload: "metadata", src: url, loop: estaEnBucle(archivos, ruta) });
    audio.addEventListener("loadedmetadata", () => {
      if (!Number.isFinite(audio.duration)) return;
      const n = megasDeSonido(audio.duration);
      datos.textContent = `Dura ${decimal(audio.duration)} s. ${peso(ruta)} guardado, y ${enMegas(n)} de memoria cuando suena.${
        n > LARGO ? " Para gastar menos, pon Playback Type en Stream en el nodo que lo use." : ""}`;
    });
    const bucle = elemento("input", { type: "checkbox", checked: audio.loop, onchange: () => {
      ponerBucle(archivos, ruta, bucle.checked);
      audio.loop = bucle.checked;
      guardar();
      alCambiar();
    } });
    const cerrar = abrirHoja(ruta, [audio, datos, elemento("label", { className: "casilla" }, bucle, "Repetir en bucle"),
      ...acciones(ruta, () => cerrar(), alCambiar)], () => {
      audio.pause(); // Sin esto seguiría sonando con la hoja cerrada.
      URL.revokeObjectURL(url);
    });
  }

  async function verModelo(ruta, alCambiar) {
    const datos = elemento("p", { textContent: "Leyendo…" });
    const animaciones = elemento("p");
    const cerrar = abrirHoja(ruta, [datos, animaciones, ...acciones(ruta, () => cerrar(), alCambiar)]);
    const [{ error, datos: d }] = await sinVista(() => convertirModelos([archivos[ruta]]));
    if (error) {
      datos.textContent = `No se puede usar: ${error}.`;
      return;
    }
    const texturas = d.pixeles * 4 * 4 / 3 / 2 ** 20; // Con sus versiones reducidas (mipmaps).
    datos.textContent = `Mide ${d.medidas.map(decimal).join(" × ")} metros. ${decimal(d.triangulos)} triángulos. ${
      texturas ? `Sus texturas ocupan ${enMegas(texturas)} en el juego` : "Sin texturas"}, y el archivo, ${peso(ruta)}.`;
    animaciones.textContent = d.animaciones.length ? `Animaciones, en su nodo AnimationPlayer: ${d.animaciones.join(", ")}.` : "Sin animaciones.";
  }

  /** Lo que se puede hacer con cualquier archivo. */
  function acciones(ruta, cerrar, alCambiar) {
    return [elemento("p", {}, "En un script: ", elemento("code", { textContent: `load("res://${ruta}")` })),
      elemento("div", { className: "lista" },
        fila("Rename", "Renombrar", renombrar), fila("Remove", "Borrar", borrar))];

    async function renombrar() {
      const [, base, extension] = ruta.match(/^(.*)(\.\w+)$/);
      const nueva = await pedirRuta(archivos, "Renombrar archivo", base, "Aceptar", extension, ruta);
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

  /** Hoja para elegir un archivo del proyecto o añadir otro. */
  function elegir(nombre, titulo, alElegir) {
    const clase = CLASES[nombre];
    const poner = (ruta) => { cerrar(); alElegir(ruta); };
    const lista = elemento("div", { className: "lista" });
    const [aviso, decir] = crearAviso();
    const pintar = () => lista.replaceChildren(...clase.rutas(archivos).map((ruta) => clase.fila(ruta, () => poner(ruta))));
    const cerrar = abrirHoja(titulo, [lista, aviso, ...botonAnadir(clase, decir, (nuevas) => {
      if (nuevas.length === 1) poner(nuevas[0]);
      else pintar();
    })]);
    pintar();
  }

  /** Hoja para elegir varias imágenes: se añaden en el orden en que se tocan. */
  function elegirImagenes(titulo, alElegir) {
    const clase = CLASES.Texture2D;
    const elegidas = [];
    const filas = new Map(); // ruta → botón
    const lista = elemento("div", { className: "lista" });
    const [aviso, decir] = crearAviso();
    const poner = elemento("button", { className: "principal", onclick: () => { cerrar(); alElegir(elegidas); } });
    const marcar = () => {
      for (const [ruta, b] of filas) {
        const puesto = elegidas.indexOf(ruta) + 1;
        b.setAttribute("aria-pressed", puesto > 0);
        b.lastChild.textContent = puesto || "";
      }
      poner.disabled = !elegidas.length;
      poner.textContent = elegidas.length ? `Poner ${elegidas.length}` : "Toca las imágenes en orden";
    };
    const pintar = () => {
      filas.clear();
      for (const ruta of clase.rutas(archivos)) {
        const b = clase.fila(ruta, () => {
          if (elegidas.includes(ruta)) elegidas.splice(elegidas.indexOf(ruta), 1);
          else elegidas.push(ruta);
          marcar();
        });
        b.append(elemento("b", { className: "orden" }));
        filas.set(ruta, b);
      }
      lista.replaceChildren(...filas.values());
      marcar();
    };
    const cerrar = abrirHoja(titulo, [lista, aviso, ...botonAnadir(clase, decir, (nuevas) => {
      elegidas.push(...nuevas);
      pintar();
    }), poner]);
    pintar();
  }

  return { abrir, elegir, elegirImagenes, verModelo: (ruta) => verModelo(ruta, () => {}) };
}
