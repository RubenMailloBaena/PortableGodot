extends Node
# Dibuja la escena en la pestaña Vista. No forma parte del proyecto del usuario: lo carga
# js/vista.js, que llama desde JavaScript a las funciones de publicas() y lee la respuesta
# (JSON) en window.respuesta. Los puntos llegan en píxeles del canvas.
# Aquí está lo común; lo de cada vista, en visor_2d.gd y visor_3d.gd.

const NARANJA = Color(1, 0.6, 0.4)
const ROJO = Color(0.96, 0.2, 0.32)
const VERDE = Color(0.53, 0.84, 0.01)
const AZUL = Color(0.16, 0.55, 0.96)

var ventana = JavaScriptBridge.get_interface("window")
var llamadas = [] # Si no se guardan, Godot las libera.
var marco = Node.new() # Contiene la escena, parada.
var lienzo = Node2D.new() # Dibuja por encima la selección y las ayudas.
var escena: Node
var elegido: Node
var herramienta = "" # "mover", "rotar" o "escalar"; vacía si el nodo no la admite.
var arrastre = {} # Estado del nodo al empezar a arrastrar.
var punto = 1.0 # Píxeles del canvas por cada punto de la pantalla del móvil.


func _ready():
    OS.low_processor_usage_mode = true # Solo dibuja cuando algo cambia.
    get_tree().debug_collisions_hint = true
    marco.process_mode = Node.PROCESS_MODE_DISABLED
    add_child(marco)
    var capa = CanvasLayer.new()
    capa.layer = 1000
    capa.add_child(lienzo)
    add_child(capa)
    lienzo.draw.connect(dibujar)
    iniciar(capa)
    for nombre in publicas():
        var llamada = JavaScriptBridge.create_callback(Callable(self, nombre))
        llamadas.append(llamada)
        ventana[nombre] = llamada
    JavaScriptBridge.eval("enviar('visor')", true)


func responder(dato):
    ventana.respuesta = JSON.stringify(dato)


# [JSON {ruta: texto} de la escena y las que lleva dentro, ruta] → si se ha podido cargar
# Cada vez llega con rutas nuevas: así lo que no cambia, como los modelos, no se vuelve a leer.
func cargar(a):
    # En /tmp, porque user:// se guardaría en el navegador.
    var archivos = JSON.parse_string(a[0])
    for ruta in archivos:
        DirAccess.make_dir_recursive_absolute(ruta.get_base_dir())
        var f = FileAccess.open(ruta, FileAccess.WRITE)
        f.store_string(archivos[ruta])
        f.close()
    var paquete = ResourceLoader.load(a[1], "PackedScene")
    var nueva = paquete.instantiate() if paquete else null
    for ruta in archivos:
        DirAccess.remove_absolute(ruta)
    responder(nueva != null)
    if nueva == null:
        return
    if escena:
        escena.free()
    escena = nueva
    elegido = null
    preparar(escena)
    marco.add_child(escena)
    al_cargar()


# Lo de dentro de una copia de otra escena no se toca aquí: cuenta como la copia.
func propio(n):
    while n != escena and n.owner != escena:
        n = n.owner if n.owner else n.get_parent() # Sin dueño: lo ha creado el propio motor.
    return n


func numero(valor):
    return str(snappedf(valor, 0.01)).trim_suffix(".0")


# ---------- Lo que pone cada vista ----------

func publicas():
    return []


func iniciar(_capa):
    pass


# Deja quieto todo lo que se movería o taparía la vista.
func preparar(_nodo):
    pass


func al_cargar():
    pass


func dibujar():
    pass
