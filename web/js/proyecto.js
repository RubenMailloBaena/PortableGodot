// El proyecto: un conjunto de archivos de Godot de verdad, ruta → texto (o bytes, las imágenes y los sonidos).
// Se guarda así en IndexedDB y así se empaqueta en cada Play.
import { conAutoload } from "./autoload.js";
import { conCarpeta } from "./partidas.js";
import { crearPck } from "./pck.js";
import { esBinario, importar } from "./recursos.js";
import { esAjusteDeSonido } from "./sonidos.js";
import { TEMA_VACIO } from "./temas.js";

const ESCENA = "principal.tscn";

const PROJECT_GODOT = `config_version=5

[application]

config/name="Prueba"
run/main_scene="res://${ESCENA}"
config/features=PackedStringArray("4.8", "GL Compatibility")

[display]

window/size/viewport_width=720
window/size/viewport_height=1280
window/stretch/mode="canvas_items"
window/stretch/aspect="expand"

[rendering]

renderer/rendering_method="gl_compatibility"
renderer/rendering_method.mobile="gl_compatibility"
`;

const ESCENA_INICIAL = `[gd_scene format=3]

[ext_resource type="Script" path="res://principal.gd" id="1"]

[node name="Principal" type="Node2D"]
script = ExtResource("1")
`;

// Sangrado con espacios: el teclado del iPhone no tiene tabulador.
export const SCRIPT_EJEMPLO = `extends Node2D

var velocidad = 300.0
var lado = 120.0
var x = 0.0
var direccion = 1.0


func _ready():
    print("Juego iniciado. Velocidad: ", velocidad)


func _process(delta):
    var limite = get_viewport_rect().size.x - lado
    x += velocidad * direccion * delta
    if x < 0.0 or x > limite:
        x = clampf(x, 0.0, limite)
        direccion = -direccion
        print("Rebote")
    queue_redraw()


func _draw():
    var y = (get_viewport_rect().size.y - lado) / 2.0
    draw_rect(Rect2(x, y, lado, lado), Color.ORANGE)
`;

/** Proyecto con un solo nodo y su script, o sin él si es null. */
export const archivosIniciales = (script = SCRIPT_EJEMPLO, tipo = "Node2D") => (script === null ? {
  "project.godot": PROJECT_GODOT,
  [ESCENA]: `[gd_scene format=3]\n\n[node name="Principal" type="${tipo}"]\n`,
} : {
  "project.godot": PROJECT_GODOT,
  [ESCENA]: ESCENA_INICIAL.replace("Node2D", tipo),
  "principal.gd": script,
});

/** El nombre del proyecto está en su project.godot, como en el editor. */
const NOMBRE = /^config\/name=(".*")$/m;
export function nombreDe(texto) {
  try {
    return JSON.parse(texto.match(NOMBRE)[1]) || "Juego";
  } catch {
    return "Juego";
  }
}
export function conNombre(texto, nombre) {
  const linea = `config/name=${JSON.stringify(nombre)}`;
  if (NOMBRE.test(texto)) return texto.replace(NOMBRE, () => linea);
  return /^\[application\]$/m.test(texto) ? texto.replace(/^\[application\]$/m, (t) => `${t}\n\n${linea}`) : `${texto}\n[application]\n\n${linea}\n`;
}

/** Completa un proyecto guardado por una versión anterior, que tenía una sola escena. */
export const actualizarProyecto = (archivos) => ({ "project.godot": PROJECT_GODOT, ...archivos });

export const plantillaScript = (tipo) => `extends ${tipo}


# Se llama una vez, cuando el nodo entra en la escena.
func _ready() -> void:
    pass


# Se llama en cada fotograma. delta es el tiempo desde el anterior.
func _process(delta: float) -> void:
    pass
`;

/** Lista de clases globales (class_name), que en el PC mantiene el editor de Godot.
 *  Sin ella, un script no puede usar las clases definidas en otro. */
export function cacheDeClases(archivos) {
  const lista = [];
  for (const [ruta, texto] of Object.entries(archivos)) {
    const nombre = ruta.endsWith(".gd") && texto.match(/^class_name\s+(\w+)/m)?.[1];
    if (!nombre) continue;
    const base = texto.match(/^(?:class_name\s+\w+\s+)?extends\s+(\w+)/m)?.[1] ?? "RefCounted";
    lista.push(`{"base": &"${base}", "class": &"${nombre}", "icon": "", "is_abstract": false, ` +
      `"is_tool": false, "language": &"GDScript", "path": "res://${ruta}"}`);
  }
  return `list=[${lista.join(", ")}]\n`;
}

/** Lo que se añade a un juego para poder pausarlo y ajustarlo. Es un Autoload, y el último, para que los demás sigan en su sitio. */
const conAjustes = (proyecto, guion) => (!guion ? { "project.godot": proyecto } : {
  "project.godot": conAutoload(proyecto, "_PhoneGodot", ".phonegodot/ajustes.gd"),
  ".phonegodot/ajustes.gd": guion,
});

/** @param {(texto: string) => void} alFallar avisos sobre imágenes y sonidos que no se pueden leer
 *  @param {string} [ajustes] datos/ajustes.gd, si va a poder ajustarse
 *  @param {string} [id] el del proyecto, para que tenga su propia partida guardada */
export const empaquetar = async (archivos, alFallar, ajustes, id) => crearPck({
  ".godot/global_script_class_cache.cfg": cacheDeClases(archivos),
  ...Object.fromEntries(Object.entries(archivos).filter(([ruta]) => !esBinario(ruta) && !esAjusteDeSonido(ruta))),
  ...await importar(archivos, alFallar),
  ...conAjustes(id === undefined ? archivos["project.godot"] : conCarpeta(archivos["project.godot"], id), ajustes),
});

/** El visor de la pestaña Vista: un proyecto aparte con sus scripts y los recursos del usuario.
 *  @param {"2D" | "3D"} vista
 *  @param {string} comun visor.gd
 *  @param {string} guion el de esa vista, que hereda de él */
export async function empaquetarVisor(vista, comun, guion, { ancho, alto }, archivos, alFallar) {
  const proyecto = PROJECT_GODOT.replace(ESCENA, "visor.tscn").replace("width=720", `width=${ancho}`).replace("height=1280", `height=${alto}`)
    // En 2D, la pantalla del juego se estira hasta llenar el canvas; en 3D, un píxel es un píxel.
    .replace('aspect="expand"', 'aspect="ignore"').replace('mode="canvas_items"', vista === "2D" ? "$&" : 'mode="disabled"');
  return crearPck({
    "project.godot": `${proyecto}\n[audio]\n\ndriver/driver="Dummy"\n\n[gui]\n\ntheme/custom="res://tema.tres"\n`, // Sin sonido.
    "tema.tres": TEMA_VACIO, // El del proyecto se pone en cada carga.
    ".godot/global_script_class_cache.cfg": cacheDeClases({}),
    "visor.tscn": ESCENA_INICIAL.replace("principal.gd", "vista.gd").replace('type="Node2D"', 'type="Node"'),
    "visor.gd": comun,
    "vista.gd": guion,
    ...Object.fromEntries(Object.entries(archivos).filter(([ruta]) => ruta.endsWith(".gdshaderinc"))), // Los shaders los nombran con res://
    ...await importar(archivos, alFallar, vista),
  });
}
