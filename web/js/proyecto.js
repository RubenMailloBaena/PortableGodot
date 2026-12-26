// Archivos del proyecto de Godot que se empaquetan en cada Play.
import { crearPck } from "./pck.js";

const PROJECT_GODOT = `config_version=5

[application]

config/name="Prueba"
run/main_scene="res://principal.tscn"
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

const PRINCIPAL_TSCN = `[gd_scene load_steps=2 format=3]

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

export function crearProyecto(script) {
  return crearPck({
    "project.godot": PROJECT_GODOT,
    "principal.tscn": PRINCIPAL_TSCN,
    "principal.gd": script,
    // El editor de Godot genera esta caché de clases globales (class_name).
    // Aquí no hay ninguna; sin el archivo, el motor muestra un error al arrancar.
    ".godot/global_script_class_cache.cfg": "list=[]\n",
  });
}
