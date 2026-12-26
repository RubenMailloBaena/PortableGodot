extends Node
# Dibuja la escena en la pestaña 2D. No forma parte del proyecto del usuario: lo carga
# js/vista_2d.js, que llama desde JavaScript a las funciones de PUBLICAS y lee la
# respuesta (JSON) en window.respuesta. Los puntos llegan en píxeles del canvas.

const PUBLICAS = ["cargar", "encuadrar", "tocar", "elegir", "tirador", "empezar", "arrastrar", "cancelar"]
const NARANJA = Color(1, 0.6, 0.4)
const ROJO = Color(0.96, 0.2, 0.32)
const VERDE = Color(0.53, 0.84, 0.01)
const BRAZO = 70 # Puntos entre el centro del nodo y los tiradores de rotar y escalar.
# Lo que se puede cambiar de cada forma de colisión arrastrando.
const FORMAS = {
    "RectangleShape2D": ["size"], "CircleShape2D": ["radius"], "CapsuleShape2D": ["radius", "height"],
    "SegmentShape2D": ["a", "b"], "SeparationRayShape2D": ["length"], "WorldBoundaryShape2D": ["distance"]}

var ventana = JavaScriptBridge.get_interface("window")
var llamadas = [] # Si no se guardan, Godot las libera.
var pantalla = Vector2(
    ProjectSettings.get_setting("display/window/size/viewport_width"),
    ProjectSettings.get_setting("display/window/size/viewport_height"))
var marco = Node.new() # Contiene la escena, parada.
var lienzo = Node2D.new() # Dibuja por encima el marco, los ejes y la selección.
var escena: Node
var elegido: Node
var herramienta = "" # "mover", "rotar" o "escalar"; vacía si el nodo no la admite.
var cuadricula = 0 # Separación en píxeles del juego, o 0 si está desactivada.
var arrastre = {} # Estado del nodo al empezar a arrastrar.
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

# [JSON {ruta: texto} de la escena y las que lleva dentro, ruta] → si se ha podido cargar
func cargar(a):
    # En /tmp, porque user:// se guardaría en el navegador.
    var archivos = JSON.parse_string(a[0])
    for ruta in archivos:
        DirAccess.make_dir_recursive_absolute(ruta.get_base_dir())
        var f = FileAccess.open(ruta, FileAccess.WRITE)
        f.store_string(archivos[ruta])
        f.close()
    var paquete = ResourceLoader.load(a[1], "PackedScene", ResourceLoader.CACHE_MODE_IGNORE_DEEP)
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
        for nodo in h.nodos:
            var n = propio(nodo)
            if n == escena:
                continue
            var ruta = str(escena.get_path_to(n))
            if not ruta in rutas:
                rutas.append(ruta)
    responder(rutas)


# [ruta, herramienta, cuadrícula]
func elegir(a):
    elegido = escena.get_node_or_null(NodePath(a[0]))
    herramienta = a[1] if elegido is CanvasItem else ""
    cuadricula = a[2]
    lienzo.queue_redraw()


# [x, y, margen] → nombre del tirador que hay ahí, o null
func tirador(a):
    var toque = Vector2(a[0], a[1])
    var mejor = null
    var distancia = a[2]
    for t in tiradores():
        if t.lugar.distance_to(toque) < distancia:
            distancia = t.lugar.distance_to(toque)
            mejor = t.nombre
    responder(mejor)


# [herramienta o tirador, x, y]
func empezar(a):
    var n = elegido
    var claves = ["offset_left", "offset_top", "offset_right", "offset_bottom"] if n is Control else ["position"]
    var forma = n.shape if n is CollisionShape2D else null
    arrastre = {
        "que": a[0], "inicio": Vector2(a[1], a[2]), "padre": a_padre(n), "t": n.get_transform(),
        "posicion": n.position, "caja": caja(n), "pivote": pivote(n), "giro": 0.0, "angulo": null,
        "nodo": valores(n, claves + ["rotation", "scale"]),
        "forma": valores(forma, FORMAS.get(forma.get_class(), [])) if forma else {}}


# [x, y] → {nodo, forma: propiedades que han cambiado, texto: descripción}
func arrastrar(a):
    var n = elegido
    var toque = Vector2(a[0], a[1])
    var de_pantalla = (encuadre * arrastre.padre).affine_inverse()
    var desde = de_pantalla * arrastre.inicio
    var hasta = de_pantalla * toque
    var texto = ""
    match arrastre.que:
        "mover":
            mover(n, hasta - desde)
            texto = "x %s, y %s" % [numero(n.position.x), numero(n.position.y)]
        "rotar":
            rotar(n, desde, hasta)
            texto = numero(rad_to_deg(n.rotation)) + "°"
        "escalar", "escalar_x", "escalar_y":
            escalar(n, toque)
            texto = "Escala %s, %s" % [numero(n.scale.x), numero(n.scale.y)]
        _:
            var al_nodo = arrastre.t.affine_inverse()
            texto = estirar(n, al_nodo * hasta - al_nodo * desde)
    lienzo.queue_redraw()
    responder({"nodo": cambios(n, arrastre.nodo), "forma": cambios(n.shape, arrastre.forma) if arrastre.forma else {}, "texto": texto})


# Deja el nodo como estaba al empezar.
func cancelar(_a):
    for clave in arrastre.nodo:
        elegido.set(clave, arrastre.nodo[clave])
    for clave in arrastre.forma:
        elegido.shape.set(clave, arrastre.forma[clave])
    lienzo.queue_redraw()


# ---------- Herramientas ----------

func mover(n, paso):
    if n is Control:
        # Lo que se redondea es la distancia al ancla, que es lo que se guarda.
        var esquina = Vector2(arrastre.nodo.offset_left, arrastre.nodo.offset_top)
        paso = ajustar(arrastre.posicion + paso) - arrastre.posicion if cuadricula else (esquina + paso).round() - esquina
        n.offset_left = arrastre.nodo.offset_left + paso.x
        n.offset_top = arrastre.nodo.offset_top + paso.y
        n.offset_right = arrastre.nodo.offset_right + paso.x
        n.offset_bottom = arrastre.nodo.offset_bottom + paso.y
    else:
        n.position = ajustar(arrastre.posicion + paso)


func rotar(n, desde, hasta):
    var centro = arrastre.t * arrastre.pivote
    if arrastre.angulo == null:
        arrastre.angulo = (desde - centro).angle()
    var angulo = (hasta - centro).angle()
    # Se suma poco a poco para poder pasar de media vuelta.
    arrastre.giro += angle_difference(arrastre.angulo, angulo)
    arrastre.angulo = angulo
    var grados = snappedf(rad_to_deg(arrastre.nodo.rotation + arrastre.giro), 15 if cuadricula else 1)
    n.rotation = deg_to_rad(wrapf(grados, -180, 180))


func escalar(n, toque):
    var t = encuadre * arrastre.padre * arrastre.t
    var brazo = BRAZO * punto
    var factor = Vector2.ONE
    if arrastre.que == "escalar":
        var centro = t * arrastre.pivote
        var antes = arrastre.inicio.distance_to(centro)
        factor *= 1 + (toque.distance_to(centro) - antes) / maxf(antes, brazo)
    elif arrastre.que == "escalar_x":
        factor.x += (toque - arrastre.inicio).dot(t.x.normalized()) / brazo
    else:
        factor.y += (toque - arrastre.inicio).dot(t.y.normalized()) / brazo
    var minimo = 0.1 if cuadricula else 0.01
    for eje in [Vector2.AXIS_X, Vector2.AXIS_Y]:
        if factor[eje] != 1: # Con escala 0 el nodo desaparece y ya no se puede recuperar.
            var antes = arrastre.nodo.scale[eje]
            var nueva = maxf(snappedf(absf(antes) * maxf(factor[eje], 0), minimo), minimo)
            factor[eje] = nueva * (-1 if antes < 0 else 1)
        else:
            factor[eje] = arrastre.nodo.scale[eje]
    n.scale = factor


# Cambia el tamaño. El paso está en las coordenadas del nodo.
func estirar(n, paso):
    var antes = arrastre.forma
    var forma = n.shape if n is CollisionShape2D else null
    match arrastre.que:
        "radio":
            forma.radius = largo(antes.radius + paso.x)
            return "Radio " + numero(forma.radius)
        "alto":
            forma.height = largo(antes.height + 2 * paso.y)
            return "Alto " + numero(forma.height)
        "largo":
            forma.length = largo(antes.length + paso.y)
            return "Largo " + numero(forma.length)
        "distancia":
            forma.distance = snappedf(antes.distance + paso.dot(forma.normal), maxf(cuadricula, 1))
            return "Distancia " + numero(forma.distance)
        "a", "b":
            var extremo = arrastre.t.affine_inverse() * ajustar(arrastre.t * (antes[arrastre.que] + paso))
            forma.set(arrastre.que, extremo)
            return "x %s, y %s" % [numero(extremo.x), numero(extremo.y)]

    # Un rectángulo: se mueven los lados del tirador y el contrario se queda quieto.
    var lado = str_to_var(arrastre.que)
    var r = arrastre.caja
    var esquina = r.get_center() + lado * r.size / 2 + paso
    if cuadricula or is_zero_approx(arrastre.t.get_rotation()):
        esquina = arrastre.t.affine_inverse() * ajustar(arrastre.t * esquina)
    var minimo = n.get_combined_minimum_size().max(Vector2.ONE) if n is Control else Vector2.ONE
    var inicio = r.position
    var fin = r.end
    for eje in [Vector2.AXIS_X, Vector2.AXIS_Y]:
        if lado[eje] > 0:
            fin[eje] = maxf(esquina[eje], inicio[eje] + minimo[eje])
        elif lado[eje] < 0:
            inicio[eje] = minf(esquina[eje], fin[eje] - minimo[eje])
    var nuevo = Rect2(inicio, fin - inicio)
    if forma:
        forma.size = nuevo.size
        n.position = arrastre.t * nuevo.get_center() # Una forma crece desde su centro.
    else:
        # El giro se hace alrededor del pivote, que puede depender del tamaño.
        var fijo = Vector2(r.end.x if lado.x < 0 else r.position.x, r.end.y if lado.y < 0 else r.position.y)
        var centro = n.pivot_offset + n.pivot_offset_ratio * nuevo.size
        var posicion = arrastre.t * fijo - centro - arrastre.t.basis_xform(fijo - nuevo.position - centro)
        var total = n.get_parent_area_size()
        n.offset_left = posicion.x - n.anchor_left * total.x
        n.offset_top = posicion.y - n.anchor_top * total.y
        n.offset_right = posicion.x + nuevo.size.x - n.anchor_right * total.x
        n.offset_bottom = posicion.y + nuevo.size.y - n.anchor_bottom * total.y
    return "%s × %s" % [numero(nuevo.size.x), numero(nuevo.size.y)]


# Lleva un punto (en coordenadas del padre) a la cuadrícula, o a un píxel entero.
func ajustar(lugar):
    if not cuadricula:
        return lugar.round()
    return arrastre.padre.affine_inverse() * (arrastre.padre * lugar).snapped(Vector2(cuadricula, cuadricula))


func largo(valor):
    var paso = maxf(cuadricula, 1)
    return maxf(snappedf(valor, paso), paso)


func numero(valor):
    return str(snappedf(valor, 0.01)).trim_suffix(".0")


func valores(objeto, claves):
    var d = {}
    for clave in claves:
        d[clave] = objeto.get(clave)
    return d


func cambios(objeto, antes):
    var d = {}
    for clave in antes:
        if objeto.get(clave) != antes[clave]:
            d[clave] = var_to_str(objeto.get(clave))
    return d


# Tiradores del nodo elegido: [{nombre, lugar (en píxeles del canvas)}]
func tiradores():
    if not herramienta or not elegido:
        return []
    var n = elegido
    var t = encuadre * a_escena(n)
    if is_zero_approx(t.determinant()):
        return []
    var centro = t * pivote(n)
    var brazo = BRAZO * punto
    if herramienta == "rotar":
        return [{"nombre": "rotar", "lugar": centro + t.x.normalized() * brazo}]
    if herramienta == "escalar":
        return [{"nombre": "escalar_x", "lugar": centro + t.x.normalized() * brazo},
            {"nombre": "escalar_y", "lugar": centro + t.y.normalized() * brazo}]
    # La forma de una copia es la de la escena original: aquí no se cambia.
    var forma = n.shape if n is CollisionShape2D and not n.scene_file_path else null
    if n is Control or forma is RectangleShape2D:
        return tiradores_de_caja(t, caja(n))
    if forma is CircleShape2D:
        return [fuera(t, "radio", Vector2(forma.radius, 0), Vector2.RIGHT)]
    if forma is CapsuleShape2D:
        return [fuera(t, "radio", Vector2(forma.radius, 0), Vector2.RIGHT),
            fuera(t, "alto", Vector2(0, forma.height / 2), Vector2.DOWN)]
    if forma is SegmentShape2D:
        return [fuera(t, "a", forma.a, Vector2.ZERO), fuera(t, "b", forma.b, Vector2.ZERO)]
    if forma is SeparationRayShape2D:
        return [fuera(t, "largo", Vector2(0, forma.length), Vector2.DOWN)]
    if forma is WorldBoundaryShape2D:
        return [fuera(t, "distancia", forma.normal * forma.distance, forma.normal)]
    return []


func tiradores_de_caja(t, r):
    var lista = []
    for x in [-1, 0, 1]:
        for y in [-1, 0, 1]:
            var lado = Vector2(x, y)
            if lado == Vector2.ZERO:
                continue
            # En un lado corto, el tirador del medio estorbaría a los de las esquinas.
            if x == 0 and t.x.length() * r.size.x < 36 * punto or y == 0 and t.y.length() * r.size.y < 36 * punto:
                continue
            lista.append(fuera(t, var_to_str(lado), r.get_center() + lado * r.size / 2, lado))
    return lista


# Un poco hacia fuera, para que no tape el nodo.
func fuera(t, nombre, lugar, direccion):
    return {"nombre": nombre, "lugar": t * lugar + t.basis_xform(direccion).normalized() * 14 * punto}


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


# Lo de dentro de una copia de otra escena no se toca aquí: cuenta como la copia.
func propio(n):
    while n != escena and n.owner and n.owner != escena:
        n = n.owner
    return n


# Rectángulo de un nodo en sus propias coordenadas, o null si no tiene tamaño.
func medida(n):
    var r = Rect2()
    if n is Control:
        r = Rect2(Vector2.ZERO, n.size)
    elif n is CollisionShape2D and n.shape:
        r = n.shape.get_rect()
    elif n is Sprite2D and n.texture:
        r = n.get_rect()
    elif n is Polygon2D and n.polygon:
        r = Rect2(n.polygon[0], Vector2.ZERO)
        for p in n.polygon:
            r = r.expand(p)
        r.position += n.offset
    return r if r.size != Vector2.ZERO else null


# Como medida(), pero un Control siempre tiene caja, aunque esté vacía.
func caja(n):
    if n is Control:
        return Rect2(Vector2.ZERO, n.size)
    var r = medida(n)
    return r if r != null else Rect2()


func pivote(n):
    return n.pivot_offset + n.pivot_offset_ratio * n.size if n is Control else Vector2.ZERO


# De las coordenadas del padre, que son las de la posición del nodo, a la escena.
func a_padre(n):
    var padre = n.get_parent()
    if padre is CanvasItem and not n.top_level:
        return a_escena(padre)
    var capa = n.get_canvas_layer_node()
    return capa.transform if capa else Transform2D()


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
    if cuadricula:
        dibujar_cuadricula(p)
    lienzo.draw_line(Vector2(-100000, 0), Vector2(100000, 0), Color(ROJO, 0.6), p)
    lienzo.draw_line(Vector2(0, -100000), Vector2(0, 100000), Color(VERDE, 0.6), p)
    lienzo.draw_rect(Rect2(Vector2.ZERO, pantalla), Color(0.44, 0.73, 0.98), false, 1.5 * p)
    for n in dibujables():
        if n != escena and propio(n) == n and n.is_visible_in_tree() and medida(n) == null:
            cruz(a_escena(n).origin, 5 * p, Color(1, 1, 1, 0.6), p)
    if elegido is CanvasItem and elegido != escena:
        var t = a_escena(elegido)
        contorno(elegido, 2 * p)
        if elegido.scene_file_path: # Una copia: se marca todo lo que lleva dentro.
            for n in dibujables():
                if n != elegido and propio(n) == elegido and n.is_visible_in_tree():
                    contorno(n, p)
        cruz(t.origin, 9 * p, NARANJA, 2 * p)
        var de_pantalla = encuadre.affine_inverse()
        for tirador_ in tiradores():
            var lugar = de_pantalla * tirador_.lugar
            var color = {"escalar_x": ROJO, "escalar_y": VERDE}.get(tirador_.nombre, NARANJA)
            if herramienta != "mover":
                lienzo.draw_line(t * pivote(elegido), lugar, color, 2 * p)
            lienzo.draw_circle(lugar, 9.5 * p, Color(0.08, 0.12, 0.17))
            lienzo.draw_circle(lugar, 8 * p, color)


func contorno(n, grosor):
    var r = medida(n)
    if r != null:
        var esquinas = PackedVector2Array([r.position, Vector2(r.end.x, r.position.y), r.end, Vector2(r.position.x, r.end.y), r.position])
        lienzo.draw_polyline(a_escena(n) * esquinas, NARANJA, grosor)


func dibujar_cuadricula(p):
    var paso = float(cuadricula)
    while paso < 6 * p: # De lejos se dibuja una línea de cada cuatro.
        paso *= 4
    var zona = encuadre.affine_inverse() * Rect2(Vector2.ZERO, DisplayServer.window_get_size())
    var color = Color(1, 1, 1, 0.1)
    var x = snappedf(zona.position.x, paso)
    while x < zona.end.x:
        lienzo.draw_line(Vector2(x, zona.position.y), Vector2(x, zona.end.y), color, p)
        x += paso
    var y = snappedf(zona.position.y, paso)
    while y < zona.end.y:
        lienzo.draw_line(Vector2(zona.position.x, y), Vector2(zona.end.x, y), color, p)
        y += paso


func cruz(centro, radio, color, grosor):
    lienzo.draw_line(centro - Vector2(radio, 0), centro + Vector2(radio, 0), color, grosor)
    lienzo.draw_line(centro - Vector2(0, radio), centro + Vector2(0, radio), color, grosor)
