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
var jugador # El AnimationPlayer cuya animación se está viendo, o null.
var reposo = [] # Lo que cambia esa animación, tal como está en la escena: [objeto, propiedad, valor].
var emisoras = [] # Las partículas en marcha.
var vuelta = 0 # Cambia cada vez que se empieza de nuevo.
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
    for nombre in publicas() + ["animar", "leer", "emitir"]:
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
    vuelta += 1
    OS.low_processor_usage_mode = true
    elegido = null
    jugador = null
    reposo = []
    preparar(escena)
    marco.add_child(escena)
    al_cargar()


# Pone en marcha todas las partículas de la escena, también las que esperan a que un script las lance.
func emitir(_a):
    emisoras = ([escena] + escena.find_children("*", "", true, false)).filter(func(n):
        return (n is GPUParticles2D or n is GPUParticles3D or n is CPUParticles2D or n is CPUParticles3D) and n.is_visible_in_tree())
    OS.low_processor_usage_mode = emisoras.is_empty() # Cambian en cada fotograma.
    for n in emisoras:
        n.process_mode = Node.PROCESS_MODE_ALWAYS
        n.speed_scale = n.speed_scale # Si no, las de GPU no se enteran de que ya no están paradas.
    lanzar(emisoras)
    repetir()


func lanzar(cuales):
    for n in cuales:
        n.restart()
        n.emitting = true


# Las de un solo disparo se lanzan otra vez cuando han acabado todas, para que sigan a la vez.
func repetir():
    vuelta += 1
    var esta = vuelta
    var cortas = emisoras.filter(func(n): return n.one_shot)
    if cortas.is_empty():
        return
    var espera = cortas.map(func(n): return n.lifetime * (2.0 - n.explosiveness) / maxf(n.speed_scale, 0.01)).max()
    await get_tree().create_timer(espera + 0.6).timeout
    if esta != vuelta:
        return
    lanzar(cortas)
    repetir()


# Lo de dentro de una copia de otra escena no se toca aquí: cuenta como la copia.
func propio(n):
    while n != escena and n.owner != escena:
        n = n.owner if n.owner else n.get_parent() # Sin dueño: lo ha creado el propio motor.
    return n


# [ruta de un AnimationPlayer, animación, segundos] → pone la escena como en ese momento.
# Con la ruta vacía, como está guardada.
func animar(a):
    var otro = escena.get_node_or_null(NodePath(a[0])) if a[0] else null
    if otro != jugador or otro and otro.assigned_animation != a[1]:
        reposar()
        if otro and otro.has_animation(a[1]):
            jugador = otro
            recordar(jugador.get_animation(a[1]))
            jugador.assigned_animation = a[1]
    if jugador:
        jugador.seek(a[2], true, true) # Sin llamar a funciones ni hacer sonar nada.
    al_animar()
    lienzo.queue_redraw()


func recordar(animacion):
    var base = jugador.get_node_or_null(jugador.root_node)
    if not base:
        return
    for i in animacion.get_track_count():
        var ruta = animacion.track_get_path(i)
        if not base.has_node(NodePath(ruta.get_concatenated_names())):
            continue
        var hallado = base.get_node_and_resource(ruta)
        var tipo = animacion.track_get_type(i)
        if tipo in [Animation.TYPE_VALUE, Animation.TYPE_BEZIER]:
            var objeto = hallado[1] if hallado[1] else hallado[0]
            reposo.append([objeto, hallado[2], objeto.get_indexed(hallado[2])])
        elif hallado[0] is Node3D:
            reposo.append([hallado[0], NodePath(":transform"), hallado[0].transform])


func reposar():
    for r in reposo:
        r[0].set_indexed(r[1], r[2])
    reposo = []
    jugador = null


# [JSON [propiedad, ...]] → {propiedad: su valor ahora en el nodo elegido}
func leer(a):
    var d = {}
    for propiedad in JSON.parse_string(a[0]):
        var valor = elegido.get_indexed(NodePath(":" + propiedad))
        if valor != null:
            d[propiedad] = var_to_str(valor)
    responder(d)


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


func al_animar():
    pass


func dibujar():
    pass
