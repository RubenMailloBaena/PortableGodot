extends Node
# Dibuja la escena en la pestaña Vista. No forma parte del proyecto del usuario: lo carga
# js/vista.js, que llama desde JavaScript a las funciones de publicas() y lee la respuesta
# (JSON) en window.respuesta. Los puntos llegan en píxeles del canvas.
# Aquí está lo común; lo de cada vista, en visor_2d.gd y visor_3d.gd.

const NARANJA = Color(1, 0.6, 0.4)
const ROJO = Color(0.96, 0.2, 0.32)
const VERDE = Color(0.53, 0.84, 0.01)
const AZUL = Color(0.16, 0.55, 0.96)
const CELESTE = Color(0.44, 0.73, 0.98)
const AMARILLO = Color(1, 0.85, 0.35)
const FLECHA = 48 # Puntos que mide la de un vector: enseña hacia dónde va, no cuánto vale.

var ventana = JavaScriptBridge.get_interface("window")
var llamadas = [] # Si no se guardan, Godot las libera.
var marco = Node.new() # Contiene la escena, parada.
var lienzo = Node2D.new() # Dibuja por encima la selección y las ayudas.
var escena: Node
var elegido: Node
var otros = [] # Los demás nodos marcados, que se mueven con el elegido.
var herramienta = "" # "mover", "rotar" o "escalar"; vacía si el nodo no la admite.
var jugador # El AnimationPlayer cuya animación se está viendo, o null.
var reposo = [] # Lo que cambia esa animación, tal como está en la escena: [objeto, propiedad, valor].
var emisoras = [] # Las partículas en marcha.
var vuelta = 0 # Cambia cada vez que se empieza de nuevo.
var arrastre = {} # Estado del nodo al empezar a arrastrar.
var punto = 1.0 # Píxeles del canvas por cada punto de la pantalla del móvil.
var editado = null # Los puntos que se están editando: {nodo, elegido (o -1), asa ("", "entra" o "sale"), flechas}.
var carteles = [] # {nodo, nombre, datos, flechas}: ver js/carteles.js.
var region = null # La NavigationRegion elegida: se enseña por dónde se puede andar.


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
    for nombre in publicas() + ["animar", "leer", "emitir", "rotular", "editar", "tocar_punto", "llevar", "calcular"]:
        var llamada = JavaScriptBridge.create_callback(Callable(self, nombre))
        llamadas.append(llamada)
        ventana[nombre] = llamada
    JavaScriptBridge.eval("enviar('visor')", true)


func responder(dato):
    ventana.respuesta = JSON.stringify(dato)


# [JSON {ruta: texto} de la escena y las que lleva dentro, ruta, ruta del tema del proyecto, o vacía] → si se ha podido cargar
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
    var tema = ResourceLoader.load(a[2]) if a[2] else Theme.new()
    for ruta in archivos:
        DirAccess.remove_absolute(ruta)
    responder(nueva != null)
    if nueva == null:
        return
    if escena:
        escena.free()
    if tema is Theme:
        var general = ThemeDB.get_project_theme()
        general.clear()
        general.merge_with(tema)
        general.default_font = tema.default_font
        general.default_font_size = tema.default_font_size
        general.default_base_scale = tema.default_base_scale
    escena = nueva
    vuelta += 1
    OS.low_processor_usage_mode = true
    elegido = null
    otros = []
    editado = null
    region = null
    carteles = []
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


# Con el candado puesto, en él o en uno que lo contiene, no se toca. El de la raíz solo cuenta para ella.
func bloqueado(n):
    n = propio(n)
    while n and n != escena:
        if n.get_meta("_edit_lock_", false):
            return true
        n = n.get_parent()
    return false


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


# Los nodos de una lista de rutas, en JSON.
func nodos_en(rutas):
    return JSON.parse_string(rutas).map(func(r): return escena.get_node_or_null(NodePath(r))).filter(func(n): return n != null)


func numero(valor):
    return str(snappedf(valor, 0.01)).trim_suffix(".0")


func lista_de(v):
    return [v.x, v.y, v.z] if v is Vector3 else [v.x, v.y]


# ---------- Puntos de una línea, un polígono o un camino ----------

# [JSON {ruta, valores: {propiedad: texto, o {tipo, props} si es un recurso}, elegido, asa, flechas}, o null para dejar de editar]
func editar(a):
    editado = JSON.parse_string(a[0])
    if editado:
        editado.nodo = escena.get_node(NodePath(editado.ruta))
        editado.elegido = int(editado.elegido)
        for propiedad in editado.valores:
            editado.nodo.set(propiedad, crear(editado.valores[propiedad]))
        herramienta = "mover"
    al_editar()
    lienzo.queue_redraw()


func crear(valor):
    if valor is String:
        return str_to_var(valor)
    var recurso = ClassDB.instantiate(valor.tipo)
    for propiedad in valor.props:
        recurso.set(propiedad, str_to_var(valor.props[propiedad]))
    return recurso


# Los puntos de un nodo, en sus coordenadas, y las asas de cada uno si es una curva.
func linea_de(n):
    var l = {"puntos": [], "entra": [], "sale": [], "cerrada": false}
    if (n is Path2D or n is Path3D) and n.curve:
        for i in n.curve.point_count:
            l.puntos.append(n.curve.get_point_position(i))
            l.entra.append(n.curve.get_point_in(i))
            l.sale.append(n.curve.get_point_out(i))
        l.cerrada = n is Path3D and n.curve.closed
        if n is Path2D and l.puntos.size() > 3 and l.puntos[0] == l.puntos[-1]: # Así se cierra una Curve2D.
            l.cerrada = true
            l.puntos.pop_back()
            l.sale.pop_back()
            l.entra[0] = l.entra.pop_back()
    elif n is Line2D:
        l.puntos = Array(n.points)
        l.cerrada = n.closed
    elif n is Polygon2D or n is CollisionPolygon2D:
        l.puntos = Array(n.polygon)
        l.cerrada = true
    elif n is NavigationRegion2D and n.navigation_polygon and n.navigation_polygon.get_outline_count():
        l.puntos = Array(n.navigation_polygon.get_outline(0))
        l.cerrada = true
    l.cerrada = l.cerrada and l.puntos.size() > 2
    return l


# Los segmentos con los que se dibuja una línea: [{lado, t0, t1, a, b}]. Un lado curvo tiene varios.
func trozos(l):
    var hechos = []
    var cuantos = l.puntos.size()
    for i in cuantos if l.cerrada else cuantos - 1:
        var j = (i + 1) % cuantos
        var a = l.puntos[i]
        var b = l.puntos[j]
        var es_curvo = l.sale and not (l.sale[i].is_zero_approx() and l.entra[j].is_zero_approx())
        var pasos = 20 if es_curvo else 1
        var antes = a
        for k in pasos:
            var t = (k + 1.0) / pasos
            var aqui = a.bezier_interpolate(a + l.sale[i], b + l.entra[j], b, t) if es_curvo else b
            hechos.append({"lado": i, "t0": float(k) / pasos, "t1": t, "a": antes, "b": aqui})
            antes = aqui
    return hechos


# Lo que se puede tocar: las asas del punto elegido y todos los puntos.
func marcas(l):
    var hechas = []
    var i = editado.elegido
    if l.sale and i >= 0 and i < l.puntos.size():
        for asa in ["entra", "sale"]:
            if not l[asa][i].is_zero_approx():
                hechas.append({"punto": i, "asa": asa, "lugar": l.puntos[i] + l[asa][i]})
    for k in l.puntos.size():
        hechas.append({"punto": k, "asa": "", "lugar": l.puntos[k]})
    return hechas


# El trozo de la línea de un nodo que hay a menos de `margen` píxeles, o null.
func trozo_en(n, toque, margen):
    var mejor = null
    for t in trozos(linea_de(n)):
        var a = en_pantalla(n, t.a)
        var b = en_pantalla(n, t.b)
        if a == null or b == null:
            continue
        var lejos = Geometry2D.get_closest_point_to_segment(toque, a, b).distance_to(toque)
        if lejos < margen:
            margen = lejos
            mejor = t
    return mejor


# [x, y, margen] → {punto, asa}; si ahí no hay ninguno, {lado, t, lugar} de la línea; y si tampoco, {lugar} para uno nuevo, o null
func tocar_punto(a):
    var toque = Vector2(a[0], a[1])
    var n = editado.nodo
    var mejor = null
    var distancia = a[2]
    for m in marcas(linea_de(n)):
        var aqui = en_pantalla(n, m.lugar)
        if aqui != null and aqui.distance_to(toque) < distancia:
            distancia = aqui.distance_to(toque)
            mejor = {"punto": m.punto, "asa": m.asa}
    if mejor:
        responder(mejor)
        return
    var t = trozo_en(n, toque, a[2] * 0.7)
    if t:
        var parte = parte_de(n, t, toque)
        responder({"lado": t.lado, "t": lerpf(t.t0, t.t1, parte), "lugar": lista_de(t.a.lerp(t.b, parte))})
        return
    var donde = lugar_libre(toque)
    if donde != null:
        responder({"lugar": lista_de(donde)})


func dibujar_linea(n, color):
    for t in trozos(linea_de(n)):
        segmento(n, t.a, t.b, color)


func dibujar_edicion():
    var n = editado.nodo
    dibujar_linea(n, NARANJA)
    var l = linea_de(n)
    var hechas = marcas(l)
    for m in hechas:
        if m.asa:
            segmento(n, l.puntos[m.punto], m.lugar, AZUL)
    hechas.reverse() # Las asas, encima.
    for m in hechas:
        var es = m.punto == editado.elegido and m.asa == editado.asa
        var color = AZUL if m.asa else VERDE if m.punto == 0 else NARANJA
        bola(n, m.lugar, 9 if es else 7, Color.WHITE if es else color, color if es else Color(0.08, 0.12, 0.17))


# ---------- Carteles ----------

# [JSON de los carteles, con la ruta de su nodo]
func rotular(a):
    carteles = []
    for c in JSON.parse_string(a[0]):
        c.nodo = escena.get_node_or_null(NodePath(c.ruta)) if escena else null
        if c.nodo is CanvasItem or c.nodo is Node3D:
            carteles.append(c)
    lienzo.queue_redraw()


# En píxeles del canvas.
func dibujar_carteles():
    var letra = ThemeDB.fallback_font
    for c in carteles:
        if not c.nodo.is_visible_in_tree():
            continue
        var centro = origen_en_pantalla(c.nodo)
        if centro == null:
            continue
        var sube = false
        for f in c.flechas:
            var punta = punta_de(c.nodo, f.hacia)
            if punta == null:
                continue
            sube = sube or punta.y < centro.y - 12 * punto
            flecha(centro, punta)
            if c.flechas.size() > 1: # Con una sola, ya se sabe cuál es.
                escribir(letra, punta + (punta - centro).normalized() * 12 * punto, [f.nombre])
        var lineas = [c.nombre] + c.datos
        escribir(letra, centro + Vector2(0, (14 + lineas.size() * 7) * punto * (1 if sube else -1)), lineas) # Donde no estorbe a las flechas.


func flecha(desde, hasta):
    var largo = desde.distance_to(hasta)
    if largo < 4 * punto: # En 3D, viene hacia la cámara o se aleja de ella.
        lienzo.draw_circle(desde, 5 * punto, AMARILLO)
        return
    var hacia = (hasta - desde) / largo * minf(9 * punto, largo)
    var cola = hasta - hacia
    lienzo.draw_line(desde, cola, Color(0, 0, 0, 0.5), 5 * punto, true)
    lienzo.draw_line(desde, cola, AMARILLO, 3 * punto, true)
    lienzo.draw_colored_polygon(PackedVector2Array([hasta, cola + hacia.orthogonal() * 0.7, cola - hacia.orthogonal() * 0.7]), AMARILLO)


# La primera línea es el nombre; las otras, lo que vale cada variable.
func escribir(letra, centro, lineas):
    var cuerpo = int(11 * punto)
    var medidas = lineas.map(func(l): return letra.get_string_size(l, HORIZONTAL_ALIGNMENT_LEFT, -1, cuerpo))
    var ancho = medidas.map(func(m): return m.x).max()
    var alto = 14 * punto
    var caja = Rect2(centro - Vector2(ancho / 2 + 5 * punto, lineas.size() * alto / 2 + punto), Vector2(ancho + 10 * punto, lineas.size() * alto + 2 * punto))
    lienzo.draw_rect(caja, Color(0.08, 0.12, 0.17, 0.85))
    for i in lineas.size():
        lienzo.draw_string(letra, Vector2(centro.x - medidas[i].x / 2, caja.position.y + alto * (i + 0.8) + punto), lineas[i], HORIZONTAL_ALIGNMENT_LEFT, -1, cuerpo,
            AMARILLO if i or lineas.size() == 1 else Color(1, 1, 1, 0.8))


# ---------- Lo que pone cada vista ----------

# El sitio de un nodo en píxeles del canvas, o null si no se ve.
func origen_en_pantalla(_n):
    return null


# Dónde acaba la flecha de un vector que sale de él, o null si no es de esta vista.
func punta_de(_n, _hacia):
    return null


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


func al_editar():
    pass


# Un punto de un nodo, en píxeles del canvas, o null si no se ve.
func en_pantalla(_n, _lugar):
    pass


# A qué altura de un trozo, de 0 a 1, está el dedo.
func parte_de(_n, _trozo, _toque):
    pass


# Dónde quedaría un punto nuevo, en las coordenadas del nodo que se edita, o null.
func lugar_libre(_toque):
    pass


func llevar(_a):
    pass


# [ruta] → {vertices, polygons} por donde se puede andar en una NavigationRegion, o {motivo}
func calcular(_a):
    pass


func segmento(_n, _a, _b, _color):
    pass


func bola(_n, _lugar, _radio, _color, _borde):
    pass
