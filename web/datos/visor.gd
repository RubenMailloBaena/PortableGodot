extends Node
# Dibuja la escena en la pestaña 2D. No forma parte del proyecto del usuario: lo carga
# js/vista_2d.js, que llama desde JavaScript a las funciones de PUBLICAS y lee la
# respuesta (JSON) en window.respuesta. Los puntos llegan en píxeles del canvas.

const PUBLICAS = ["cargar", "encuadrar", "tocar", "elegir", "poner"]
const NARANJA = Color(1, 0.6, 0.4)

var ventana = JavaScriptBridge.get_interface("window")
var llamadas = [] # Si no se guardan, Godot las libera.
var pantalla = Vector2(
    ProjectSettings.get_setting("display/window/size/viewport_width"),
    ProjectSettings.get_setting("display/window/size/viewport_height"))
var marco = Node.new() # Contiene la escena, parada.
var lienzo = Node2D.new() # Dibuja por encima el marco, los ejes y la selección.
var escena: Node
var elegido: Node
var encuadre = Transform2D() # De la escena a píxeles del canvas.
var punto = 1.0 # Píxeles del canvas por cada punto de la pantalla del móvil.


func _ready():
    OS.low_processor_usage_mode = true # Solo dibuja cuando algo cambia.
    get_tree().debug_collisions_hint = true
    get_viewport().disable_3d = true
    PhysicsServer2D.set_active(false)
    marco.process_mode = Node.PROCESS_MODE_DISABLED
    add_child(marco)
    var capa = CanvasLayer.new()
    capa.layer = 1000
    capa.follow_viewport_enabled = true
    capa.add_child(lienzo)
    add_child(capa)
    lienzo.draw.connect(dibujar)
    get_window().size_changed.connect(aplicar)
    for nombre in PUBLICAS:
        var llamada = JavaScriptBridge.create_callback(Callable(self, nombre))
        llamadas.append(llamada)
        ventana[nombre] = llamada
    JavaScriptBridge.eval("enviar('visor')", true)


func responder(dato):
    ventana.respuesta = JSON.stringify(dato)


# ---------- Funciones públicas ----------

# [texto de la escena] → si se ha podido cargar
func cargar(a):
    # En /tmp, porque user:// se guardaría en el navegador.
    var f = FileAccess.open("/tmp/visor.tscn", FileAccess.WRITE)
    f.store_string(a[0])
    f.close()
    var paquete = ResourceLoader.load("/tmp/visor.tscn", "PackedScene", ResourceLoader.CACHE_MODE_IGNORE)
    var nueva = paquete.instantiate() if paquete else null
    responder(nueva != null)
    if nueva == null:
        return
    if escena:
        escena.free()
    escena = nueva
    elegido = null
    preparar(escena)
    marco.add_child(escena)
    # Los contenedores colocan a sus hijos en el fotograma siguiente.
    await get_tree().process_frame
    await get_tree().process_frame
    lienzo.queue_redraw()


# [ampliación, x, y, píxeles por punto]
func encuadrar(a):
    encuadre = Transform2D(0, Vector2(a[0], a[0]), 0, Vector2(a[1], a[2]))
    punto = a[3]
    aplicar()


# [x, y, margen] → rutas de los nodos que hay ahí, del de encima al de debajo
func tocar(a):
    var toque = Vector2(a[0], a[1])
    var exactos = []
    var cercanos = []
    var i = 0
    for n in dibujables():
        i += 1
        var t = encuadre * a_escena(n)
        if n == escena or not n.is_visible_in_tree() or is_zero_approx(t.determinant()):
            continue
        var r = medida(n)
        var local = t.affine_inverse() * toque
        var dentro = r != null and r.has_point(local)
        var cerca = local.clamp(r.position, r.end) if r != null else Vector2.ZERO
        if not dentro and (t * cerca).distance_to(toque) > a[2]:
            continue
        # Al tocar una forma se elige antes su cuerpo: es lo que se suele querer mover.
        var cuerpo = n.get_parent()
        var nodos = [cuerpo, n] if n is CollisionShape2D and cuerpo is CollisionObject2D and cuerpo != escena else [n]
        var lista = exactos if dentro or r == null else cercanos
        lista.append({"altura": altura(n) + [i], "nodos": nodos})
    var hallados = exactos if exactos else cercanos
    hallados.sort_custom(func(x, y): return x.altura > y.altura)
    var rutas = []
    for h in hallados:
        for n in h.nodos:
            var ruta = str(escena.get_path_to(n))
            if not ruta in rutas:
                rutas.append(ruta)
    responder(rutas)


# [ruta] → ejes del padre [x.x, x.y, y.x, y.y], para convertir un arrastre, o null
func elegir(a):
    elegido = escena.get_node_or_null(NodePath(a[0]))
    lienzo.queue_redraw()
    if not elegido is CanvasItem:
        return responder(null)
    var padre = elegido.get_parent()
    var t = Transform2D()
    if padre is CanvasItem and not elegido.top_level:
        t = a_escena(padre)
    elif elegido.get_canvas_layer_node():
        t = elegido.get_canvas_layer_node().transform
    responder(null if is_zero_approx(t.determinant()) else [t.x.x, t.x.y, t.y.x, t.y.y])


# [ruta, JSON {propiedad: valor como en un .tscn}]
func poner(a):
    var n = escena.get_node(NodePath(a[0]))
    var valores = JSON.parse_string(a[1])
    for clave in valores:
        n.set(clave, str_to_var(valores[clave]))
    lienzo.queue_redraw()


# ---------- Escena ----------

# Deja quieto todo lo que se movería o taparía la vista.
func preparar(n):
    n.process_mode = Node.PROCESS_MODE_INHERIT
    if n is Window:
        n.visible = false
    elif n is Camera2D:
        n.enabled = false
    elif n is CanvasLayer:
        n.follow_viewport_enabled = true
    for hijo in n.get_children():
        preparar(hijo)


func dibujables():
    var lista = escena.find_children("*", "CanvasItem", true, false)
    if escena is CanvasItem:
        lista.push_front(escena)
    return lista


# Rectángulo de un nodo en sus propias coordenadas, o null si no tiene tamaño.
func medida(n):
    var r = Rect2()
    if n is Control:
        r = Rect2(Vector2.ZERO, n.size)
    elif n is CollisionShape2D and n.shape:
        r = n.shape.get_rect()
    elif n is Sprite2D and n.texture:
        r = n.get_rect()
    return r if r.size != Vector2.ZERO else null


func a_escena(n):
    var capa = n.get_canvas_layer_node()
    return capa.transform * n.get_global_transform() if capa else n.get_global_transform()


# Capa y z: lo que decide qué se dibuja encima, antes que el orden en el árbol.
func altura(n):
    var capa = n.get_canvas_layer_node()
    var z = 0
    var m = n
    while m is CanvasItem:
        z += m.z_index
        if not m.z_as_relative:
            break
        m = m.get_parent()
    return [capa.layer if capa else 0, z]


# ---------- Dibujo ----------

func aplicar():
    # El motor estira la pantalla del juego hasta llenar el canvas: aquí se compensa.
    get_viewport().canvas_transform = get_viewport().get_final_transform().affine_inverse() * encuadre
    lienzo.queue_redraw()


func dibujar():
    if not escena:
        return
    var p = punto / encuadre.x.x # Un punto de la pantalla del móvil, en unidades de la escena.
    lienzo.draw_line(Vector2(-100000, 0), Vector2(100000, 0), Color(0.96, 0.2, 0.32, 0.6), p)
    lienzo.draw_line(Vector2(0, -100000), Vector2(0, 100000), Color(0.53, 0.84, 0.01, 0.6), p)
    lienzo.draw_rect(Rect2(Vector2.ZERO, pantalla), Color(0.44, 0.73, 0.98), false, 1.5 * p)
    for n in dibujables():
        if n != escena and n.is_visible_in_tree() and medida(n) == null:
            cruz(a_escena(n).origin, 5 * p, Color(1, 1, 1, 0.6), p)
    if elegido is CanvasItem and elegido != escena:
        var t = a_escena(elegido)
        var r = medida(elegido)
        if r != null:
            var esquinas = PackedVector2Array([r.position, Vector2(r.end.x, r.position.y), r.end, Vector2(r.position.x, r.end.y), r.position])
            lienzo.draw_polyline(t * esquinas, NARANJA, 2 * p)
        cruz(t.origin, 9 * p, NARANJA, 2 * p)


func cruz(centro, radio, color, grosor):
    lienzo.draw_line(centro - Vector2(radio, 0), centro + Vector2(radio, 0), color, grosor)
    lienzo.draw_line(centro - Vector2(0, radio), centro + Vector2(0, radio), color, grosor)
