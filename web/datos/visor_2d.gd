extends "res://visor.gd"
# La vista 2D. Con js/vista_2d.js.

const BRAZO = 70 # Puntos entre el centro del nodo y los tiradores de rotar y escalar.
# Lo que se puede cambiar de cada forma de colisión arrastrando.
const FORMAS = {
    "RectangleShape2D": ["size"], "CircleShape2D": ["radius"], "CapsuleShape2D": ["radius", "height"],
    "SegmentShape2D": ["a", "b"], "SeparationRayShape2D": ["length"], "WorldBoundaryShape2D": ["distance"]}

var pantalla = Vector2(
    ProjectSettings.get_setting("display/window/size/viewport_width"),
    ProjectSettings.get_setting("display/window/size/viewport_height"))
var cuadricula = 0 # Separación en píxeles del juego, o 0 si está desactivada.
var encuadre = Transform2D() # De la escena a píxeles del canvas.
var con_rejilla = false # Se está pintando un tilemap.
var trazado = {} # Lo que se pinta con el dedo puesto.


func publicas():
    return ["cargar", "encuadrar", "tocar", "elegir", "tirador", "empezar", "arrastrar", "cancelar",
        "rejilla", "trazo", "trazar", "dejar", "borrar_trazo"]


func iniciar(capa):
    get_viewport().disable_3d = true
    PhysicsServer2D.set_active(false)
    capa.follow_viewport_enabled = true
    get_window().size_changed.connect(aplicar)


func al_cargar():
    # Los contenedores colocan a sus hijos en el fotograma siguiente.
    await get_tree().process_frame
    await get_tree().process_frame
    lienzo.queue_redraw()


# ---------- Funciones públicas ----------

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
        if n == escena or not n.is_visible_in_tree() or is_zero_approx(t.determinant()) or bloqueado(n):
            continue
        var r = medida(n)
        var local = t.affine_inverse() * toque
        var dentro = r != null and r.has_point(local)
        if n is Line2D or n is Path2D or n is NavigationRegion2D: # Se eligen por su línea.
            if trozo_en(n, toque, a[2]):
                exactos.append({"altura": altura(n) + [i], "nodos": [n]})
                continue
        if n is TileMapLayer and r != null: # Entre sus casillas se ve lo que hay detrás.
            if n.get_cell_source_id(n.local_to_map(local)) == -1:
                continue
        var cerca = local.clamp(r.position, r.end) if r != null else Vector2.ZERO
        if not dentro and (t * cerca).distance_to(toque) > a[2]:
            continue
        # Al tocar una forma se elige antes su cuerpo, y en un botón táctil, lo que lo ancla: es lo que se suele querer mover.
        var cuerpo = n.get_parent()
        var de_otro = (n is CollisionShape2D or n is CollisionPolygon2D) and cuerpo is CollisionObject2D or n is TouchScreenButton and cuerpo is Control
        var nodos = [cuerpo, n] if de_otro and cuerpo != escena else [n]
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


# [ruta, herramienta, cuadrícula, JSON de las rutas de los que se mueven con él]
func elegir(a):
    elegido = escena.get_node_or_null(NodePath(a[0]))
    herramienta = a[1] if elegido is CanvasItem else ""
    cuadricula = a[2]
    otros = nodos_en(a[3])
    region = elegido if elegido is NavigationRegion2D else null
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
    var claves = de_lugar(n)
    var forma = n.shape if n is CollisionShape2D else null
    arrastre = {
        "que": a[0], "inicio": Vector2(a[1], a[2]), "padre": a_padre(n), "t": n.get_transform(),
        "posicion": n.position, "caja": caja(n), "pivote": pivote(n), "giro": 0.0, "angulo": null,
        "nodo": valores(n, claves + ["rotation", "scale"]),
        "otros": otros.map(func(o): return {"n": o, "padre": a_padre(o), "antes": valores(o, de_lugar(o))}),
        "forma": valores(forma, FORMAS.get(forma.get_class(), [])) if forma else {}}


func de_lugar(n):
    return ["offset_left", "offset_top", "offset_right", "offset_bottom"] if n is Control else ["position"]


# [x, y] → {nodo, forma: propiedades que han cambiado, texto: descripción, otros: [{nodo, forma}] de los que se mueven con él}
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
            acompanar(arrastre.padre.basis_xform(n.position - arrastre.posicion))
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
    responder({"nodo": cambios(n, arrastre.nodo), "forma": cambios(n.shape, arrastre.forma) if arrastre.forma else {}, "texto": texto,
        "otros": arrastre.otros.map(func(o): return {"nodo": cambios(o.n, o.antes), "forma": {}})})


# Los demás marcados hacen el mismo camino por la escena que el elegido.
func acompanar(paso):
    for o in arrastre.otros:
        if is_zero_approx(o.padre.determinant()):
            continue
        var suyo = o.padre.affine_inverse().basis_xform(paso)
        for clave in o.antes:
            var va = suyo if clave == "position" else suyo.x if clave in ["offset_left", "offset_right"] else suyo.y
            o.n.set(clave, o.antes[clave] + va)


# Deja el nodo como estaba al empezar.
func cancelar(_a):
    for clave in arrastre.nodo:
        elegido.set(clave, arrastre.nodo[clave])
    for clave in arrastre.forma:
        elegido.shape.set(clave, arrastre.forma[clave])
    acompanar(Vector2.ZERO)
    lienzo.queue_redraw()


# ---------- Pintar un tilemap ----------

# [si se está pintando] → [lado de una casilla en píxeles del canvas, centro de lo pintado o null]
func rejilla(a):
    con_rejilla = a[0]
    trazado = {}
    lienzo.queue_redraw()
    if not con_rejilla or not elegido is TileMapLayer or not elegido.tile_set:
        return
    var t = encuadre * a_escena(elegido)
    var r = medida(elegido)
    var centro = t * r.get_center() if r != null else Vector2.ZERO
    responder([minf(t.x.length() * elegido.tile_set.tile_size.x, t.y.length() * elegido.tile_set.tile_size.y),
        [centro.x, centro.y] if r != null else null])


func casilla_en(x, y):
    return elegido.local_to_map((encuadre * a_escena(elegido)).affine_inverse() * Vector2(x, y))


# [herramienta, x, y, fuente (-1 borra), columna, fila, postura]
func trazo(a):
    var c = casilla_en(a[1], a[2])
    trazado = {"que": a[0], "antes": elegido.tile_map_data, "desde": c, "hasta": c, "fuente": int(a[3]), "casilla": Vector2i(a[4], a[5]), "postura": int(a[6])}
    if trazado.que == "pincel":
        poner(c)
    lienzo.queue_redraw()


# [x, y]
func trazar(a):
    if not trazado:
        return
    var c = casilla_en(a[0], a[1])
    if trazado.que == "pincel":
        for p in Geometry2D.bresenham_line(trazado.hasta, c): # El dedo puede saltarse casillas.
            poner(p)
    trazado.hasta = c.clamp(trazado.desde - Vector2i(200, 200), trazado.desde + Vector2i(200, 200)) if trazado.que == "rectangulo" else c
    lienzo.queue_redraw()


# → {datos: lo pintado, en base64} o, si no ha cambiado nada, {motivo}
func dejar(_a):
    var motivo = null
    if trazado and trazado.que == "rectangulo":
        var r = rectangulo()
        for x in range(r.position.x, r.end.x):
            for y in range(r.position.y, r.end.y):
                poner(Vector2i(x, y))
    elif trazado and trazado.que == "rellenar":
        motivo = rellenar(trazado.hasta)
    elegido.update_internals() # Si no, las casillas recién borradas aún están en los datos, vacías.
    var datos = elegido.tile_map_data
    if not trazado or datos == trazado.antes:
        responder({"motivo": motivo})
    else:
        responder({"datos": Marshalls.raw_to_base64(datos) if elegido.get_used_rect().has_area() else ""})
    trazado = {}
    lienzo.queue_redraw()


func borrar_trazo(_a):
    if trazado:
        elegido.tile_map_data = trazado.antes
    trazado = {}
    lienzo.queue_redraw()


func poner(c):
    if trazado.fuente == -1:
        elegido.erase_cell(c)
    else:
        elegido.set_cell(c, trazado.fuente, trazado.casilla, trazado.postura)


func rectangulo():
    var esquina = trazado.desde.min(trazado.hasta)
    return Rect2i(esquina, trazado.desde.max(trazado.hasta) - esquina + Vector2i.ONE)


func que_hay(c):
    return [elegido.get_cell_source_id(c), elegido.get_cell_atlas_coords(c), elegido.get_cell_alternative_tile(c)]


# Cambia la casilla tocada y todas las que son iguales y están pegadas. Un hueco, solo si está entre lo ya pintado.
func rellenar(desde):
    var era = que_hay(desde)
    var limites = elegido.get_used_rect()
    if era[0] == -1 and not limites.has_point(desde):
        return null if trazado.fuente == -1 else "Rellena los huecos que quedan entre lo ya pintado"
    if era == ([-1, Vector2i(-1, -1), -1] if trazado.fuente == -1 else [trazado.fuente, trazado.casilla, trazado.postura]):
        return null
    var faltan = [desde]
    while faltan:
        var c = faltan.pop_back()
        if not limites.has_point(c) or que_hay(c) != era:
            continue
        poner(c)
        for lado in [Vector2i.LEFT, Vector2i.RIGHT, Vector2i.UP, Vector2i.DOWN]:
            faltan.append(c + lado)
    return null


func dibujar_rejilla(p):
    var t = a_escena(elegido)
    var lado = Vector2(elegido.tile_set.tile_size)
    lienzo.draw_set_transform_matrix(t)
    var grosor = p / t.x.length() if t.x.length() else p
    if elegido.tile_set.tile_shape == TileSet.TILE_SHAPE_SQUARE and lado.x * t.x.length() > 6 * p:
        var zona = (encuadre * t).affine_inverse() * Rect2(Vector2.ZERO, DisplayServer.window_get_size())
        var color = Color(1, 1, 1, 0.16)
        for x in range(floori(zona.position.x / lado.x), ceili(zona.end.x / lado.x) + 1):
            lienzo.draw_line(Vector2(x * lado.x, zona.position.y), Vector2(x * lado.x, zona.end.y), color, grosor)
        for y in range(floori(zona.position.y / lado.y), ceili(zona.end.y / lado.y) + 1):
            lienzo.draw_line(Vector2(zona.position.x, y * lado.y), Vector2(zona.end.x, y * lado.y), color, grosor)
    if trazado and trazado.que == "rectangulo":
        var r = Rect2(rectangulo())
        r = Rect2(r.position * lado, r.size * lado)
        var color = ROJO if trazado.fuente == -1 else NARANJA
        lienzo.draw_rect(r, Color(color, 0.35))
        lienzo.draw_rect(r, color, false, 2 * grosor)
    lienzo.draw_set_transform_matrix(Transform2D())


# ---------- Puntos ----------

# De las coordenadas de los puntos de un nodo a la escena. Un Polygon2D los dibuja desplazados.
func de_puntos(n):
    var t = a_escena(n)
    return t.translated_local(n.offset) if n is Polygon2D else t


func en_pantalla(n, lugar):
    return encuadre * de_puntos(n) * lugar


func parte_de(n, t, toque):
    var a = en_pantalla(n, t.a)
    var b = en_pantalla(n, t.b)
    return a.distance_to(Geometry2D.get_closest_point_to_segment(toque, a, b)) / maxf(a.distance_to(b), 0.001)


# A la cuadrícula, o a un píxel entero.
func encajar(lugar):
    if not cuadricula:
        return lugar.round()
    var t = de_puntos(editado.nodo)
    return t.affine_inverse() * (t * lugar).snapped(Vector2(cuadricula, cuadricula))


func lugar_libre(toque):
    return encajar((encuadre * de_puntos(editado.nodo)).affine_inverse() * toque)


# [x, y del dedo, x, y de donde empezó, x, y del punto entonces] → dónde queda el punto
func llevar(a):
    var t = (encuadre * de_puntos(editado.nodo)).affine_inverse()
    responder(lista_de(encajar(Vector2(a[4], a[5]) + t.basis_xform(Vector2(a[0] - a[2], a[1] - a[3])))))


func segmento(n, a, b, color):
    var t = de_puntos(n)
    lienzo.draw_line(t * a, t * b, color, 2 * punto / encuadre.x.x, true)


func bola(n, lugar, radio, color, borde):
    var p = punto / encuadre.x.x
    var donde = de_puntos(n) * lugar
    lienzo.draw_circle(donde, (radio + 2) * p, borde)
    lienzo.draw_circle(donde, radio * p, color)


# ---------- Navegación ----------

func calcular(a):
    var n = escena.get_node(NodePath(a[0]))
    if not n.navigation_polygon or not n.navigation_polygon.get_outline_count():
        responder({"motivo": "Marca antes su contorno, con Puntos"})
        return
    n.bake_navigation_polygon(false)
    region = n
    lienzo.queue_redraw()
    responder({"vertices": var_to_str(n.navigation_polygon.vertices), "polygons": var_to_str(n.navigation_polygon.get("polygons"))} \
        if n.navigation_polygon.get_polygon_count() else {"motivo": "No queda sitio por donde andar dentro del contorno"})


func dibujar_region():
    lienzo.draw_set_transform_matrix(a_escena(region))
    var zona = region.navigation_polygon
    for i in zona.get_polygon_count():
        var esquinas = PackedVector2Array(Array(zona.get_polygon(i)).map(func(v): return zona.vertices[v]))
        lienzo.draw_colored_polygon(esquinas, Color(AZUL, 0.3))
        lienzo.draw_polyline(esquinas + PackedVector2Array([esquinas[0]]), Color(AZUL, 0.7), punto / encuadre.x.x)
    lienzo.draw_set_transform_matrix(Transform2D())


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
    # En una animación, dar una vuelta entera no es lo mismo que quedarse quieto.
    n.rotation = deg_to_rad(grados if jugador else wrapf(grados, -180, 180))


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
    if not herramienta or not elegido or otros:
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

func preparar(n):
    n.process_mode = Node.PROCESS_MODE_INHERIT
    if n is Window:
        n.visible = false
    elif n is Camera2D:
        n.enabled = false
    elif n is CanvasLayer:
        n.follow_viewport_enabled = true
    elif n is AnimationPlayer:
        n.autoplay = "" # La escena se ve como está guardada.
    elif n is AnimatedSprite2D:
        n.autoplay = "" # Como en el editor: se ve el fotograma elegido, quieto.
    elif n is TileMapLayer:
        n.collision_visibility_mode = TileMapLayer.DEBUG_VISIBILITY_MODE_FORCE_HIDE # Taparían el dibujo.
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
    elif n is TileMapLayer and n.tile_set and n.get_used_rect().has_area():
        var usado = n.get_used_rect()
        var lado = Vector2(n.tile_set.tile_size)
        r = Rect2(n.map_to_local(usado.position) - lado / 2, Vector2(usado.size) * lado)
    elif n is Sprite2D and n.texture:
        r = n.get_rect()
    elif n is AnimatedSprite2D:
        var imagen = fotograma(n)
        if imagen:
            r = Rect2(n.offset, imagen.get_size())
            if n.centered:
                r.position -= r.size / 2
    elif (n is Polygon2D or n is CollisionPolygon2D) and n.polygon:
        r = Rect2(n.polygon[0], Vector2.ZERO)
        for p in n.polygon:
            r = r.expand(p)
        if n is Polygon2D:
            r.position += n.offset
    return r if r.size != Vector2.ZERO else null


func fotograma(n):
    var f = n.sprite_frames
    if not f or not f.has_animation(n.animation) or n.frame >= f.get_frame_count(n.animation):
        return null
    return f.get_frame_texture(n.animation, n.frame)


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
    lienzo.draw_rect(Rect2(Vector2.ZERO, pantalla), CELESTE, false, 1.5 * p)
    for n in dibujables():
        if n != escena and propio(n) == n and n.is_visible_in_tree() and medida(n) == null:
            cruz(a_escena(n).origin, 5 * p, Color(1, 1, 1, 0.6), p)
        if n is Path2D and n.is_visible_in_tree():
            dibujar_linea(n, CELESTE)
    if region and region.navigation_polygon:
        dibujar_region()
    if editado:
        dibujar_edicion()
    elif con_rejilla and elegido is TileMapLayer and elegido.tile_set:
        dibujar_rejilla(p)
    elif elegido is CanvasItem and elegido != escena:
        var t = a_escena(elegido)
        contorno(elegido, 2 * p)
        if elegido is Line2D or elegido is Path2D or elegido is NavigationRegion2D:
            dibujar_linea(elegido, NARANJA)
        if elegido.scene_file_path: # Una copia: se marca todo lo que lleva dentro.
            contorno_de_copia(elegido, p)
        cruz(t.origin, 9 * p, NARANJA, 2 * p)
        var de_pantalla = encuadre.affine_inverse()
        for tirador_ in tiradores():
            var lugar = de_pantalla * tirador_.lugar
            var color = {"escalar_x": ROJO, "escalar_y": VERDE}.get(tirador_.nombre, NARANJA)
            if herramienta != "mover":
                lienzo.draw_line(t * pivote(elegido), lugar, color, 2 * p)
            lienzo.draw_circle(lugar, 9.5 * p, Color(0.08, 0.12, 0.17))
            lienzo.draw_circle(lugar, 8 * p, color)
    for n in otros:
        if n is CanvasItem and n.is_visible_in_tree():
            contorno(n, 2 * p)
            if n.scene_file_path:
                contorno_de_copia(n, p)
            cruz(a_escena(n).origin, 9 * p, NARANJA, 2 * p)
    lienzo.draw_set_transform_matrix(encuadre.affine_inverse())
    dibujar_carteles()
    lienzo.draw_set_transform_matrix(Transform2D())


func origen_en_pantalla(n):
    return encuadre * a_escena(n).origin


# Según los ejes de la escena, como se usa al mover algo.
func punta_de(n, hacia):
    if hacia.size() != 2:
        return null
    return origen_en_pantalla(n) + Vector2(hacia[0], hacia[1]).normalized() * FLECHA * punto


func contorno_de_copia(copia, grosor):
    for n in dibujables():
        if n != copia and propio(n) == copia and n.is_visible_in_tree():
            contorno(n, grosor)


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
