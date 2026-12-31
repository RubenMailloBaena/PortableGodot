extends "res://visor.gd"
# La vista 3D. Con js/vista_3d.js.

const RADIO_ICONO = 14 # Puntos.
const BRAZO = 95 # Puntos que miden las flechas y el radio de los aros.
const EJES = ["x", "y", "z"]
const COLORES = [ROJO, VERDE, AZUL]

var camara = Camera3D.new()
var luz = DirectionalLight3D.new() # De prueba, para las escenas que no tienen ninguna.
var entorno = Environment.new() # El de la luz de prueba: aclara las sombras.
var suelo = MeshInstance3D.new() # La cuadrícula de y = 0.
var cuadros = Vector4.ZERO # Con qué separación y centro está hecha.
var cuadricula = 0 # Los metros de cada paso, o 0 si no se ajusta a nada.
var mirada = [Vector3.ZERO, 10.0] # A dónde mira la cámara y desde qué distancia.
var iconos = {} # Clase → textura.
var puntos = [] # Los nodos que se dibujan con un icono.
var caja = null # Lo que rodea al elegido, en sus coordenadas, o null.
var cajas = [] # Lo que rodea a cada uno de los otros marcados.
var horneadas = {} # Malla con huesos → la misma en su postura.
var triangulos = {} # Malla → TriangleMesh, para saber si se ha tocado.
var sitio = Node3D.new() # Donde está el nodo cuyos puntos se editan.
var ficha = Node3D.new() # Está en el punto elegido, y es lo que mueven entonces las flechas.
var zona = MeshInstance3D.new() # Por donde se puede andar en la región elegida.


func publicas():
    return ["cargar", "encuadrar", "tocar", "elegir", "medir", "dibujos", "tirador", "empezar", "arrastrar", "soltar", "cancelar",
        "apoyar", "lugar", "asentar"]


func iniciar(_capa):
    PhysicsServer3D.set_active(false)
    camara.fov = 70 # Como en el editor. js/vista_3d.js cuenta con ello.
    add_child(camara)
    camara.make_current()
    luz.rotation_degrees = Vector3(-50, 30, 0)
    add_child(luz)
    entorno.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    entorno.ambient_light_color = Color.WHITE
    entorno.ambient_light_energy = 0.35
    var material = StandardMaterial3D.new()
    material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
    material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
    material.vertex_color_use_as_albedo = true
    material.disable_fog = true
    suelo.material_override = material
    suelo.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
    add_child(suelo)
    zona.material_override = material.duplicate()
    zona.material_override.cull_mode = BaseMaterial3D.CULL_DISABLED
    zona.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
    add_child(zona)
    add_child(sitio)
    sitio.add_child(ficha)


func preparar(n):
    n.process_mode = Node.PROCESS_MODE_INHERIT
    if n is Window or n is CanvasItem or n is CanvasLayer:
        n.visible = false # Se ve en la vista 2D.
    elif n is Camera3D:
        n.current = false
    elif n is AnimationPlayer:
        n.autoplay = "" # La escena se ve como está guardada.
    elif n is AnimatedSprite3D:
        n.autoplay = "" # Como en el editor: se ve el fotograma elegido, quieto.
    for hijo in n.get_children():
        preparar(hijo)


func al_cargar():
    horneadas.clear()
    triangulos.clear()
    zona.mesh = null
    camara.make_current()
    var luces = escena.find_children("*", "Light3D", true, false)
    if escena is Light3D:
        luces.append(escena)
    luz.visible = not luces.any(func(l): return l.is_visible_in_tree())
    var mundos = escena.find_children("*", "WorldEnvironment", true, false)
    if escena is WorldEnvironment:
        mundos.append(escena)
    camara.environment = entorno if luz.visible and not mundos.any(func(m): return m.environment != null) else null
    ventana.conLuzDePrueba = luz.visible
    for esqueleto in escena.find_children("*", "Skeleton3D", true, false):
        esqueleto.force_update_all_bone_transforms() # Si no, lo haría en el fotograma siguiente.
    puntos = nodos(escena).filter(es_punto)
    lienzo.queue_redraw()
    # Los textos y los bloques CSG no tienen tamaño hasta el fotograma siguiente.
    await get_tree().process_frame
    medir_cajas()
    lienzo.queue_redraw()


func al_animar():
    medir_cajas()


func medir_cajas():
    caja = caja_de(elegido) if elegido else null
    cajas = otros.map(caja_de)


# ---------- Funciones públicas ----------

# [JSON {clase: icono en SVG}, píxeles por punto]
func dibujos(a):
    var nuevos = JSON.parse_string(a[0])
    for clase in nuevos:
        if not iconos.has(clase):
            var imagen = Image.new()
            imagen.load_svg_from_string(nuevos[clase], a[1] * 1.25)
            iconos[clase] = ImageTexture.create_from_image(imagen)


# [x, y, z del punto al que se mira, giro, inclinación, distancia, píxeles por punto]
func encuadrar(a):
    var centro = Vector3(a[0], a[1], a[2])
    var base = Basis.from_euler(Vector3(-a[4], a[3], 0))
    camara.near = clampf(a[5] / 100, 0.01, 1)
    camara.far = maxf(a[5] * 20, 2000)
    camara.transform = Transform3D(base, centro + base.z * a[5])
    punto = a[6]
    mirada = [centro, a[5]]
    cuadricular()
    lienzo.queue_redraw()


# [ruta] → [centro, medidas] de lo que ocupa el nodo
func medir(a):
    var n = escena.get_node_or_null(NodePath(a[0]))
    var total = null
    for m in nodos(n):
        var suya = null
        if medida(m) != null:
            suya = m.global_transform * medida(m)
        elif m in puntos or m is GeometryInstance3D:
            suya = AABB(m.global_position, Vector3.ZERO)
            for t in trozos(linea_de(m)):
                suya = suya.expand(m.global_transform * t.a).expand(m.global_transform * t.b)
        if suya != null:
            total = total.merge(suya) if total != null else suya
    if total == null:
        total = AABB(n.global_position if n is Node3D else Vector3.ZERO, Vector3.ZERO)
    var c = total.get_center()
    responder([[c.x, c.y, c.z], [total.size.x, total.size.y, total.size.z]])


# [x, y, margen] → rutas de los nodos que hay ahí, del más cercano al más lejano
func tocar(a):
    var toque = Vector2(a[0], a[1])
    var origen = camara.project_ray_origin(toque)
    var rayo = camara.project_ray_normal(toque)
    var hallados = []
    for n in nodos(escena):
        if n == escena or bloqueado(n):
            continue
        var lugar = null
        var encima = false # Los iconos se dibujan por encima de todo, y lo pequeño es difícil de tocar.
        if medida(n) != null:
            var zona = zona_en_pantalla(n)
            encima = zona != null and zona.size.x < a[2] * 2 and zona.size.y < a[2] * 2 and zona.grow(a[2] / 2).has_point(toque)
            var dado = null if encima else choque(n, origen, rayo)
            lugar = n.global_transform * medida(n).get_center() if encima else dado.lugar if dado else null
        elif n in puntos and not camara.is_position_behind(n.global_position):
            if camara.unproject_position(n.global_position).distance_to(toque) < a[2]:
                encima = true
                lugar = n.global_position
        if lugar == null and n is Path3D:
            var t = trozo_en(n, toque, a[2] * 0.7)
            if t:
                encima = true
                lugar = n.global_transform * t.a
        if lugar == null:
            continue
        # Al tocar algo de un cuerpo se elige antes el cuerpo: es lo que se suele querer mover.
        var cuerpo = n.get_parent()
        var suyos = [cuerpo, n] if cuerpo is CollisionObject3D and cuerpo != escena else [n]
        var de = cuerpo.get_parent() if suyos.size() == 2 else null
        if de != escena and (de is MeshInstance3D or de and de.scene_file_path.ends_with(".glb")): # Una colisión hecha con su forma.
            suyos.push_front(de)
        hallados.append({"encima": encima, "distancia": origen.distance_to(lugar), "nodos": suyos})
    hallados.sort_custom(func(x, y): return x.distancia < y.distancia if x.encima == y.encima else x.encima)
    var rutas = []
    for h in hallados:
        for nodo in h.nodos:
            var ruta = str(escena.get_path_to(propio(nodo)))
            if ruta != "." and not ruta in rutas:
                rutas.append(ruta)
            # Un modelo abierto por dentro: primero él y, al tocar otra vez, la parte que se ha tocado.
            if propio(nodo) != nodo and nodo.owner and nodo.owner == propio(nodo) and escena.is_editable_instance(nodo.owner):
                rutas.append(str(escena.get_path_to(nodo)))
    responder(rutas)


# [ruta, herramienta, cuadrícula, JSON de las rutas de los que se mueven con él]
func elegir(a):
    herramienta = a[1]
    cuadricula = a[2]
    cuadricular()
    elegido = escena.get_node_or_null(NodePath(a[0]))
    var otra = elegido if elegido is NavigationRegion3D else null
    if otra != region:
        region = otra
        pintar_zona()
    if elegido == escena or not elegido is Node3D or not elegido.is_visible_in_tree():
        elegido = null
    otros = nodos_en(a[3]).filter(func(n): return n is Node3D)
    medir_cajas()
    lienzo.queue_redraw()


# [x, y, margen] → nombre del tirador que hay ahí, o null
func tirador(a):
    var toque = Vector2(a[0], a[1])
    var mejor = null
    var distancia = a[2]
    for t in tiradores():
        var suya = INF
        for i in t.puntos.size() - 1:
            suya = minf(suya, Geometry2D.get_closest_point_to_segment(toque, t.puntos[i], t.puntos[i + 1]).distance_to(toque))
        if t.forma == "cuadro" and Geometry2D.is_point_in_polygon(toque, t.puntos):
            suya = 0
        if suya < distancia:
            distancia = suya
            mejor = t.nombre
    responder(mejor)


# [tirador, x, y]
func empezar(a):
    var n = asido()
    var nombre = a[0]
    arrastre = {
        "que": nombre, "eje": EJES.find(nombre), "t": n.transform, "escala": n.scale, "origen": n.global_position,
        "padre": padre_de(n), "base": base_de_tiradores(),
        "largo": largo_de_tiradores(), "inicio": Vector2(a[1], a[2]), "giro": 0.0,
        "otros": otros.map(func(o): return {"n": o, "t": o.transform, "origen": o.global_position})}
    arrastre.desde = lugar_de_arrastre(arrastre.inicio)
    if herramienta == "rotar":
        preparar_giro()


# [x, y] → {parte, valor, texto: descripción, otros: [{parte, valor}] de los que se mueven con él}
func arrastrar(a):
    var toque = Vector2(a[0], a[1])
    var n = asido()
    var parte = {"mover": "position", "rotar": "rotation", "escalar": "scale"}[herramienta]
    var texto = ""
    match herramienta:
        "mover":
            mover(n, toque)
            for o in arrastre.otros:
                if padre_de(o.n).basis.determinant() != 0:
                    o.n.global_position = o.origen + n.global_position - arrastre.origen
            texto = "x %s, y %s, z %s" % [numero(n.position.x), numero(n.position.y), numero(n.position.z)]
        "rotar":
            rotar(n, toque)
            var g = n.rotation_degrees
            texto = "x %s°, y %s°, z %s°" % [numero(g.x), numero(g.y), numero(g.z)]
        "escalar":
            escalar(n, toque)
            texto = "Escala %s, %s, %s" % [numero(n.scale.x), numero(n.scale.y), numero(n.scale.z)]
    lienzo.queue_redraw()
    var v = n.get(parte)
    responder({"parte": parte, "valor": [v.x, v.y, v.z], "texto": texto,
        "otros": arrastre.otros.map(func(o): return {"parte": "position", "valor": lista_de(o.n.position)})})


func soltar(_a):
    arrastre = {}
    lienzo.queue_redraw()


# Deja el nodo como estaba al empezar.
func cancelar(_a):
    asido().transform = arrastre.t
    for o in arrastre.otros:
        o.n.transform = o.t
    arrastre = {}
    lienzo.queue_redraw()


# ---------- Montar ----------

# La malla más cercana que toca un rayo, sin contar la de unos nodos: {lugar, normal}, o null.
# Las formas de colisión no cuentan: en el juego no se ven, y una zona puede ocupar medio nivel.
func superficie(origen, rayo, mallas):
    var mejor = null
    for n in mallas:
        var dado = choque(n, origen, rayo)
        if dado and (mejor == null or origen.distance_squared_to(dado.lugar) < origen.distance_squared_to(mejor.lugar)):
            mejor = dado
    return mejor


func mallas_salvo(excluidos):
    return nodos(escena).filter(func(n): return not n is CollisionShape3D and not n in excluidos and medida(n) != null)


# La caja, recta, que rodea lo que se ve de un nodo; si no se ve nada, su punto.
func caja_recta(n):
    var total = null
    for solo_mallas in [true, false]:
        for m in nodos(n):
            if medida(m) != null and (not solo_mallas or not m is CollisionShape3D):
                var suya = m.global_transform * medida(m)
                total = total.merge(suya) if total != null else suya
        if total != null:
            return total
    return AABB(n.global_position, Vector3.ZERO)


func responder_lugar(n, donde):
    n.position = padre_de(n).affine_inverse() * donde
    lienzo.queue_redraw()
    responder([n.position.x, n.position.y, n.position.z])


# Lleva el nodo elegido, en vertical, a lo más alto que tenga debajo; si no hay nada, a y = 0. → su posición
func apoyar(_a):
    if not elegido or padre_de(elegido).basis.determinant() == 0:
        return
    var c = caja_recta(elegido)
    var debajo = mallas_salvo(nodos(elegido)).filter(func(n):
        var suya = n.global_transform * medida(n)
        return suya.position.y <= c.end.y and suya.grow(0.001).intersects(AABB(Vector3(c.position.x, suya.position.y, c.position.z), Vector3(c.size.x, suya.size.y, c.size.z))))
    var suelo_aqui = null
    for i in 5:
        for j in 5: # Desde su parte de arriba, por si está medio hundido, y sin llegar al borde, donde puede haber una pared.
            var desde = Vector3(c.position.x + c.size.x * (0.02 + 0.24 * i), c.end.y + 0.001, c.position.z + c.size.z * (0.02 + 0.24 * j))
            var dado = superficie(desde, Vector3.DOWN, debajo)
            if dado and (suelo_aqui == null or dado.lugar.y > suelo_aqui):
                suelo_aqui = dado.lugar.y
    responder_lugar(elegido, elegido.global_position + Vector3.UP * ((suelo_aqui if suelo_aqui != null else 0.0) - c.position.y))


# [x, y] → [x, y, z, y hacia dónde mira la superficie] de lo que hay bajo el dedo, o nada
func lugar(a):
    var dado = bajo_el_dedo(Vector2(a[0], a[1]))
    if dado:
        responder(lista_de(dado.lugar) + lista_de(dado.normal))


# {lugar, normal} de la superficie que hay ahí o, si no hay nada, del plano y = 0. Cerca del horizonte, null.
func bajo_el_dedo(toque):
    var origen = camara.project_ray_origin(toque)
    var rayo = camara.project_ray_normal(toque)
    var dado = superficie(origen, rayo, mallas_salvo([]))
    if dado == null:
        var punto_suelo = Plane(Vector3.UP, 0).intersects_ray(origen, rayo)
        if punto_suelo == null or punto_suelo.distance_to(origen) > mirada[1] * 20: # Cerca del horizonte, un dedo son kilómetros.
            return null
        dado = {"lugar": punto_suelo, "normal": Vector3.UP if rayo.y < 0 else Vector3.DOWN}
    return dado


# [ruta, x, y, z, y hacia dónde mira la superficie, seguro] → la posición del nodo para que la toque sin meterse en ella,
# o nada si todavía no se sabe lo que mide y no es seguro.
func asentar(a):
    var n = escena.get_node_or_null(NodePath(a[0]))
    if not n is Node3D or padre_de(n).basis.determinant() == 0:
        return
    if not a[7] and nodos(n).any(func(m): return tiene_forma(m) and medida(m) == null):
        return
    var hasta = Vector3(a[1], a[2], a[3])
    var normal = Vector3(a[4], a[5], a[6])
    var c = caja_recta(n)
    var desde = c.position - n.global_position # De su punto a la esquina baja de la caja.
    var donde = hasta
    if cuadricula:
        donde = hasta.snapped(Vector3.ONE * cuadricula)
    if absf(normal.y) > 0.5: # Un suelo, aunque esté inclinado, o un techo.
        donde.y = hasta.y - desde.y - (0.0 if normal.y > 0 else c.size.y)
    else: # Una pared: se pega a ella, y con cuadrícula se alinea por abajo, como un bloque.
        if cuadricula:
            donde.y = floorf(hasta.y / cuadricula + 0.001) * cuadricula - desde.y
        var hacia = Vector3(normal.x, 0, normal.z).normalized()
        var fondo = 0.0
        for i in 8:
            fondo = minf(fondo, hacia.dot(desde + c.size * Vector3(i & 1, i >> 1 & 1, i >> 2 & 1)))
        donde += hacia * (hacia.dot(hasta - donde) - fondo)
    responder_lugar(n, donde)
    caja = caja_de(elegido) if elegido else null


# ---------- Puntos de un camino ----------

func al_editar():
    if not editado:
        return
    sitio.transform = editado.nodo.global_transform
    var l = linea_de(editado.nodo)
    var i = editado.elegido
    if i < 0 or i >= l.puntos.size():
        editado.flechas = false
        return
    ficha.position = l.puntos[i] + (l[editado.asa][i] if editado.asa else Vector3.ZERO)


# Lo que mueven los tiradores: el nodo elegido o, si se editan sus puntos, el punto elegido.
func asido():
    if editado:
        return ficha if editado.flechas else null
    return elegido


func en_pantalla(n, lugar):
    var p = n.global_transform * lugar
    return null if camara.is_position_behind(p) else camara.unproject_position(p)


func parte_de(n, t, toque):
    var a = n.global_transform * t.a
    var b = n.global_transform * t.b
    var origen = camara.project_ray_origin(toque)
    var cerca = Geometry3D.get_closest_points_between_segments(a, b, origen, origen + camara.project_ray_normal(toque) * camara.far)[0]
    return a.distance_to(cerca) / maxf(a.distance_to(b), 0.0001)


# Sobre lo que se ha tocado. Con cuadrícula, se ajusta sin separarse del suelo.
func lugar_libre(toque):
    var dado = bajo_el_dedo(toque)
    if not dado:
        return null
    var donde = dado.lugar.snapped(Vector3.ONE * (cuadricula if cuadricula else 0.01))
    if absf(dado.normal.y) > 0.5:
        donde.y = dado.lugar.y
    return editado.nodo.global_transform.affine_inverse() * donde


# [x, y] → dónde queda un punto que se arrastra por encima de las cosas
func llevar(a):
    var donde = lugar_libre(Vector2(a[0], a[1]))
    if donde != null:
        responder(lista_de(donde))


func segmento(n, a, b, color):
    linea(n.global_transform * a, n.global_transform * b, color)


func bola(n, lugar, radio, color, borde):
    var donde = en_pantalla(n, lugar)
    if donde != null:
        lienzo.draw_circle(donde, (radio + 2) * punto, borde)
        lienzo.draw_circle(donde, radio * punto, color)


# ---------- Navegación ----------

const MAXIMO_CELDAS = 4000000 # Con más, tardaría demasiado y faltaría memoria.

func calcular(a):
    var n = escena.get_node(NodePath(a[0]))
    if not n.navigation_mesh:
        n.navigation_mesh = NavigationMesh.new()
    var malla_nav = n.navigation_mesh
    var datos = NavigationMeshSourceGeometryData3D.new()
    NavigationServer3D.parse_source_geometry_data(malla_nav, datos, n)
    if not datos.has_data():
        responder({"motivo": "No hay nada por donde andar: mete el suelo y las paredes dentro de " + n.name})
        return
    var medidas = datos.get_bounds().size / malla_nav.cell_size
    if medidas.x * medidas.z > MAXIMO_CELDAS:
        responder({"motivo": "Es demasiado grande para el móvil. Divídelo en varias zonas"})
        return
    NavigationServer3D.bake_from_source_geometry_data(malla_nav, datos)
    region = n
    pintar_zona()
    responder({"vertices": var_to_str(malla_nav.vertices), "polygons": var_to_str(malla_nav.get("polygons"))} \
        if malla_nav.get_polygon_count() else {"motivo": "No queda ningún sitio por donde quepa. Mira Agent Radius en el Inspector"})


func pintar_zona():
    zona.mesh = null
    var malla_nav = region.navigation_mesh if region else null
    if not malla_nav or not malla_nav.get_polygon_count():
        return
    zona.transform = region.global_transform
    var caras = PackedVector3Array()
    var bordes = PackedVector3Array()
    for i in malla_nav.get_polygon_count():
        var p = Array(malla_nav.get_polygon(i)).map(func(v): return malla_nav.vertices[v])
        for k in p.size():
            bordes.append_array([p[k], p[(k + 1) % p.size()]])
            if k > 1:
                caras.append_array([p[0], p[k - 1], p[k]])
    var dibujo = ArrayMesh.new()
    for capa in [[Mesh.PRIMITIVE_TRIANGLES, caras, 0.3], [Mesh.PRIMITIVE_LINES, bordes, 0.8]]:
        var datos = []
        datos.resize(Mesh.ARRAY_MAX)
        datos[Mesh.ARRAY_VERTEX] = capa[1]
        var colores = PackedColorArray()
        colores.resize(capa[1].size())
        colores.fill(Color(AZUL, capa[2]))
        datos[Mesh.ARRAY_COLOR] = colores
        dibujo.add_surface_from_arrays(capa[0], datos)
    zona.mesh = dibujo


# ---------- Herramientas ----------

# Como en el editor: se mueve y se gira según los ejes de la escena, y se escala según los del nodo.
func base_de_tiradores():
    return asido().global_basis.orthonormalized() if herramienta == "escalar" else Basis.IDENTITY


# De dónde parte la posición del nodo.
func padre_de(n):
    var padre = n.get_parent()
    return padre.global_transform if padre is Node3D and not n.top_level else Transform3D.IDENTITY


# Metros que hacen que un tirador mida BRAZO puntos, esté el nodo cerca o lejos.
func largo_de_tiradores():
    var lejos = (asido().global_position - camara.global_position).dot(-camara.global_basis.z)
    return BRAZO * punto * 2 * lejos * tan(deg_to_rad(camara.fov / 2)) / get_viewport().get_visible_rect().size.y


# Dónde toca el dedo la recta o el plano por el que se arrastra, o null si apunta fuera.
func lugar_de_arrastre(toque):
    var a = arrastre
    var rayo = camara.project_ray_normal(toque)
    var normal
    if a.eje < 0: # Un plano: su nombre dice los dos ejes en los que se mueve.
        normal = a.base[normal_de(a.que)] if a.que != "todo" else camara.global_basis.z
    else: # El plano que contiene el eje y mira más de frente a la cámara.
        var eje = a.base[a.eje]
        normal = eje.cross(eje.cross(camara.global_position - a.origen)).normalized()
    var lugar = Plane(normal, a.origen).intersects_ray(camara.global_position, rayo)
    # Cerca del horizonte, un dedo son kilómetros.
    if lugar == null or lugar.distance_to(camara.global_position) > camara.global_position.distance_to(a.origen) * 20:
        return null
    return lugar - a.origen if a.eje < 0 else a.base[a.eje] * (lugar - a.origen).dot(a.base[a.eje])


func normal_de(plano):
    for i in 3:
        if not EJES[i] in plano:
            return i


func mover(n, toque):
    var hasta = lugar_de_arrastre(toque)
    if hasta == null or arrastre.desde == null:
        return
    var lugar = arrastre.origen + hasta - arrastre.desde
    var paso = float(cuadricula) if cuadricula else 0.01 if arrastre.largo > 0.2 else 0.001
    for i in 3:
        lugar[i] = snappedf(lugar[i], paso) if EJES[i] in arrastre.que or arrastre.que == "todo" else arrastre.origen[i]
    n.position = arrastre.padre.affine_inverse() * lugar


# Un aro que se ve de frente se gira dando vueltas; uno que se ve de canto, tirando de él.
func preparar_giro():
    var a = arrastre
    var eje = a.base[a.eje]
    a.de_frente = absf(eje.dot(a.origen.direction_to(camara.global_position))) > 0.4
    if a.de_frente:
        a.angulo = angulo_en_aro(a.inicio)
        return
    var mejor = INF
    var u = perpendicular(eje)
    for i in 64:
        var p = u.rotated(eje, TAU * i / 64) * a.largo
        if p.dot(camara.global_position - a.origen) < 0:
            continue
        var aqui = camara.unproject_position(a.origen + p)
        if aqui.distance_to(a.inicio) < mejor:
            mejor = aqui.distance_to(a.inicio)
            var siguiente = camara.unproject_position(a.origen + p.rotated(eje, 0.05))
            a.sentido = aqui.direction_to(siguiente)


# Ángulo alrededor del eje de donde toca el dedo, o null.
func angulo_en_aro(toque):
    var a = arrastre
    var eje = a.base[a.eje]
    var lugar = Plane(eje, a.origen).intersects_ray(camara.global_position, camara.project_ray_normal(toque))
    return perpendicular(eje).signed_angle_to(lugar - a.origen, eje) if lugar != null else null


func rotar(n, toque):
    var a = arrastre
    if a.de_frente:
        var angulo = angulo_en_aro(toque)
        if angulo == null or a.angulo == null:
            return
        a.giro += angle_difference(a.angulo, angulo) # Poco a poco, para poder pasar de media vuelta.
        a.angulo = angulo
    else:
        a.giro = (toque - a.inicio).dot(a.sentido) / (BRAZO * punto)
    var giro = deg_to_rad(snappedf(rad_to_deg(a.giro), 15 if cuadricula else 1))
    var eje = (a.padre.basis.orthonormalized().inverse() * a.base[a.eje]).normalized()
    n.transform = Transform3D(Basis(eje, giro) * a.t.basis, a.t.origin)


func escalar(n, toque):
    var a = arrastre
    var paso = 0.1 if cuadricula else 0.01
    var nueva = a.escala
    if a.que == "todo":
        var tirado = toque - a.inicio
        var factor = maxf(1 + (tirado.x - tirado.y) / (BRAZO * punto), 0)
        # Se redondea el lado mayor, y los demás lo siguen para no deformarse.
        var mayor = a.escala.abs().max_axis_index()
        var grande = absf(a.escala[mayor])
        nueva = a.escala * maxf(snappedf(grande * factor, paso), paso) / grande
    else:
        var hasta = lugar_de_arrastre(toque)
        if hasta == null or a.desde == null:
            return
        var factor = maxf(1 + (hasta - a.desde).dot(a.base[a.eje]) / a.largo, 0)
        nueva[a.eje] = maxf(snappedf(absf(nueva[a.eje]) * factor, paso), paso) * signf(nueva[a.eje])
    n.transform = Transform3D(a.t.basis * Basis.from_scale(nueva / a.escala), a.t.origin)


func perpendicular(eje):
    return eje.cross(Vector3.UP if absf(eje.y) < 0.9 else Vector3.RIGHT).normalized()


# Los del nodo elegido: [{nombre, forma, color, puntos (en píxeles del canvas)}]
func tiradores():
    var n = asido()
    if not herramienta or not n or camara.is_position_behind(n.global_position):
        return []
    # Dentro de algo aplastado a escala 0 no hay a dónde moverse.
    if padre_de(n).basis.determinant() == 0:
        return []
    var lista = []
    var origen = n.global_position
    var a_camara = origen.direction_to(camara.global_position)
    var base = base_de_tiradores()
    var largo = largo_de_tiradores()
    var en_pantalla = func(p): return camara.unproject_position(origen + p * largo)
    for i in 3:
        var eje = base[i]
        if herramienta == "rotar":
            # De canto solo se ve la mitad de delante.
            var aro = PackedVector2Array()
            var de_frente = absf(eje.dot(a_camara)) > 0.9
            var u = a_camara.cross(eje).normalized() if not de_frente else perpendicular(eje)
            if not de_frente and u.cross(eje).dot(a_camara) > 0:
                u = -u
            var vuelta = TAU if de_frente else PI
            for k in 41:
                aro.append(en_pantalla.call(u.rotated(eje, vuelta * k / 40)))
            lista.append({"nombre": EJES[i], "forma": "aro", "color": COLORES[i], "puntos": aro})
            continue
        if absf(eje.dot(a_camara)) < 0.96: # Si apunta a la cámara no se puede tirar de él.
            lista.append({"nombre": EJES[i], "forma": "flecha", "color": COLORES[i],
                "puntos": PackedVector2Array([en_pantalla.call(eje * 0.3), en_pantalla.call(eje)])})
        if herramienta == "mover" and absf(eje.dot(a_camara)) > 0.25:
            var u = base[(i + 1) % 3]
            var v = base[(i + 2) % 3]
            lista.append({"nombre": "xyz".replace(EJES[i], ""), "forma": "cuadro", "color": COLORES[i], "puntos": PackedVector2Array([
                en_pantalla.call(u * 0.35 + v * 0.35), en_pantalla.call(u * 0.6 + v * 0.35),
                en_pantalla.call(u * 0.6 + v * 0.6), en_pantalla.call(u * 0.35 + v * 0.6)])})
    if herramienta == "escalar":
        var centro = camara.unproject_position(origen)
        lista.append({"nombre": "todo", "forma": "centro", "color": Color.WHITE, "puntos": PackedVector2Array([centro, centro])})
    return lista


# ---------- Escena ----------

# Un nodo 3D y los que lleva dentro, si se ven.
func nodos(n):
    var lista = n.find_children("*", "Node3D", true, false)
    if n is Node3D:
        lista.push_front(n)
    return lista.filter(func(m): return m.is_visible_in_tree() and m.global_basis.determinant() != 0)


# La malla que se ve de un nodo, o null.
func malla(n):
    if n is MeshInstance3D and n.mesh:
        # Con huesos, los vértices no están donde dice la malla, sino donde los llevan ellos.
        if n.skin and n.get_node_or_null(n.skeleton) is Skeleton3D:
            if not horneadas.has(n):
                horneadas[n] = n.bake_mesh_from_current_skeleton_pose()
            return horneadas[n]
        return n.mesh
    if n is CollisionShape3D and n.shape:
        if not horneadas.has(n):
            horneadas[n] = malla_de_forma(n.shape)
        return horneadas[n]
    return null


func malla_de_forma(forma):
    var m = null
    if forma is BoxShape3D:
        m = BoxMesh.new()
        m.size = forma.size
    elif forma is SphereShape3D:
        m = SphereMesh.new()
        m.radius = forma.radius
        m.height = forma.radius * 2
    elif forma is CapsuleShape3D or forma is CylinderShape3D:
        m = CapsuleMesh.new() if forma is CapsuleShape3D else CylinderMesh.new()
        m.height = forma.height
        if m is CapsuleMesh:
            m.radius = forma.radius
        else:
            m.top_radius = forma.radius
            m.bottom_radius = forma.radius
    elif forma is ConcavePolygonShape3D: # La de debug son líneas, y hacen falta caras para saber qué se toca.
        var datos = []
        datos.resize(Mesh.ARRAY_MAX)
        datos[Mesh.ARRAY_VERTEX] = forma.get_faces()
        m = ArrayMesh.new()
        m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, datos)
    elif not forma is WorldBoundaryShape3D: # No tiene fin.
        m = forma.get_debug_mesh()
    return m


# Caja de un nodo en sus propias coordenadas, o null si no tiene tamaño.
func medida(n):
    var m = malla(n)
    var c = AABB()
    if m:
        c = m.get_aabb()
    elif tiene_forma(n):
        c = n.get_aabb()
    return c if c.size != Vector3.ZERO else null


# La caja que rodea un nodo y todo lo que lleva dentro, girada como él.
func caja_de(padre):
    var total = null
    for n in nodos(padre):
        if medida(n) != null:
            var suya = padre.global_transform.affine_inverse() * n.global_transform * medida(n)
            total = total.merge(suya) if total != null else suya
    return total


# Los nodos propios que no se ven por sí solos: se dibujan con un icono.
func es_punto(n):
    if n == escena or propio(n) != n:
        return false
    return not nodos(n).any(func(m): return medida(m) != null or tiene_forma(m))


# Se ve algo de él, aunque no sea una malla: textos, sprites, bloques CSG...
func tiene_forma(n):
    return n is GeometryInstance3D and not (n is MeshInstance3D or n is GPUParticles3D or n is CPUParticles3D)


# Dónde da un rayo a un nodo: {lugar, normal}, o null.
func choque(n, origen, rayo):
    var al_nodo = n.global_transform.affine_inverse()
    var desde = al_nodo * origen
    var hacia = (al_nodo.basis * rayo).normalized()
    var lugar = medida(n).grow(0.001).intersects_ray(desde, hacia)
    if lugar == null:
        return null
    # Sin malla, la cara de la caja en la que ha dado.
    var c = medida(n)
    var lado = (lugar - c.get_center()) / (c.size / 2).max(Vector3.ONE * 0.0001)
    var normal = Vector3.ZERO
    normal[lado.abs().max_axis_index()] = signf(lado[lado.abs().max_axis_index()])
    var m = malla(n)
    if m:
        if not triangulos.has(m):
            triangulos[m] = m.generate_triangle_mesh()
        if triangulos[m]:
            var dato = triangulos[m].intersect_ray(desde, hacia)
            if not dato: # Justo por donde se unen dos triángulos, el rayo puede colarse: se prueba un pelo al lado.
                dato = triangulos[m].intersect_ray(desde + Vector3(0.00013, 0.00007, 0.00011) * c.size.length(), hacia)
            if not dato:
                return null
            lugar = dato.position
            normal = dato.normal
    normal = (al_nodo.basis.transposed() * normal).normalized()
    return {"lugar": n.global_transform * lugar, "normal": -normal if normal.dot(rayo) > 0 else normal}


# Rectángulo que ocupa un nodo en la pantalla, o null si parte de él queda detrás de la cámara.
func zona_en_pantalla(n):
    var zona = null
    for i in 8:
        var esquina = n.global_transform * medida(n).get_endpoint(i)
        if camara.is_position_behind(esquina):
            return null
        var p = camara.unproject_position(esquina)
        zona = zona.expand(p) if zona != null else Rect2(p, Vector2.ZERO)
    return zona


# ---------- Dibujo ----------

# Cuadros de 1 metro, o del paso elegido; de lejos, 10 o 100 veces mayores. Se desvanecen con la distancia.
func cuadricular():
    var centro = mirada[0]
    var paso = float(cuadricula) if cuadricula else 1.0
    paso *= 1 if mirada[1] < 40 * paso else 10 if mirada[1] < 400 * paso else 100
    var medio = (Vector3(centro.x, 0, centro.z) / paso / 10).round() * paso * 10
    var clave = Vector4(medio.x, medio.y, medio.z, paso)
    if clave == cuadros:
        return
    cuadros = clave
    var lugares = PackedVector3Array()
    var colores = PackedColorArray()
    var cuantos = 60
    var tramo = 10
    for i in range(-cuantos, cuantos + 1):
        for j in range(-cuantos, cuantos, tramo):
            for eje in [Vector3.RIGHT, Vector3.BACK]:
                var otro = Vector3.BACK if eje == Vector3.RIGHT else Vector3.RIGHT
                var fijo = medio + otro * i * paso
                var color = Color(1, 1, 1, 0.45 if i % 10 == 0 else 0.2)
                if is_zero_approx(fijo.dot(otro)):
                    color = Color(ROJO if eje == Vector3.RIGHT else AZUL, 1)
                for k in [j, j + tramo]:
                    lugares.append(fijo + eje * k * paso)
                    colores.append(Color(color, color.a * clampf(1 - Vector2(i, k).length() / cuantos, 0, 1)))
    var datos = []
    datos.resize(Mesh.ARRAY_MAX)
    datos[Mesh.ARRAY_VERTEX] = lugares
    datos[Mesh.ARRAY_COLOR] = colores
    var dibujo = ArrayMesh.new()
    dibujo.add_surface_from_arrays(Mesh.PRIMITIVE_LINES, datos)
    suelo.mesh = dibujo


func dibujar():
    if not escena:
        return
    for n in nodos(escena):
        if n is Path3D:
            dibujar_linea(n, NARANJA if n == elegido else CELESTE)
    if elegido and not editado:
        dibujar_elegido()
    for i in otros.size():
        if otros[i].is_visible_in_tree():
            dibujar_caja(otros[i], cajas[i])
    for n in puntos:
        if camara.is_position_behind(n.global_position):
            continue
        var lugar = camara.unproject_position(n.global_position)
        lienzo.draw_circle(lugar, RADIO_ICONO * punto, Color(0.08, 0.12, 0.17, 0.75))
        if n == elegido or n in otros:
            lienzo.draw_arc(lugar, RADIO_ICONO * punto, 0, TAU, 32, NARANJA, 2 * punto, true)
        var icono = iconos.get(n.get_class())
        if icono:
            lienzo.draw_texture(icono, lugar - icono.get_size() / 2)
    if editado:
        dibujar_edicion()
    dibujar_carteles()
    dibujar_tiradores()


func origen_en_pantalla(n):
    return null if camara.is_position_behind(n.global_position) else camara.unproject_position(n.global_position)


# Según los ejes de la escena, como se usa al mover algo.
func punta_de(n, hacia):
    if hacia.size() != 3:
        return null
    var lejos = (n.global_position - camara.global_position).dot(-camara.global_basis.z)
    var largo = FLECHA * punto * 2 * lejos * tan(deg_to_rad(camara.fov / 2)) / get_viewport().get_visible_rect().size.y
    var punta = n.global_position + Vector3(hacia[0], hacia[1], hacia[2]).normalized() * largo
    return null if camara.is_position_behind(punta) else camara.unproject_position(punta)


func dibujar_tiradores():
    if arrastre and arrastre.eje >= 0 and herramienta != "rotar": # La recta por la que se mueve.
        var eje = arrastre.base[arrastre.eje] * arrastre.largo * 20
        linea(arrastre.origen - eje, arrastre.origen + eje, Color(COLORES[arrastre.eje], 0.5))
    for t in tiradores():
        if arrastre and t.nombre != arrastre.que:
            continue # Mientras se arrastra uno, los demás estorban.
        var color = t.color.lightened(0.35) if arrastre else t.color
        var fin = t.puntos[-1]
        match t.forma:
            "aro":
                lienzo.draw_polyline(t.puntos, Color(0, 0, 0, 0.35), 6 * punto, true)
                lienzo.draw_polyline(t.puntos, color, 3.5 * punto, true)
            "cuadro":
                lienzo.draw_colored_polygon(t.puntos, Color(color, 0.55))
                lienzo.draw_polyline(t.puntos + PackedVector2Array([t.puntos[0]]), color, 1.5 * punto, true)
            "centro":
                lienzo.draw_circle(fin, 11 * punto, Color(0, 0, 0, 0.35))
                lienzo.draw_circle(fin, 9 * punto, color)
            "flecha":
                lienzo.draw_line(t.puntos[0], fin, Color(0, 0, 0, 0.35), 6 * punto, true)
                lienzo.draw_line(t.puntos[0], fin, color, 3.5 * punto, true)
                if herramienta == "escalar":
                    lienzo.draw_rect(Rect2(fin, Vector2.ZERO).grow(8 * punto), color)
                else:
                    var hacia = t.puntos[0].direction_to(fin) * 11 * punto
                    lienzo.draw_colored_polygon(PackedVector2Array([fin + hacia, fin + hacia.orthogonal() * 0.8 - hacia * 0.6, fin - hacia.orthogonal() * 0.8 - hacia * 0.6]), color)


func dibujar_caja(n, suya):
    if suya == null:
        return
    var t = n.global_transform
    for i in 8: # Cada esquina, con las tres que tiene al lado.
        for bit in [1, 2, 4]:
            if not i & bit:
                linea(t * suya.get_endpoint(i), t * suya.get_endpoint(i | bit), NARANJA)


func dibujar_elegido():
    var t = elegido.global_transform
    dibujar_caja(elegido, caja)
    var r = t.orthonormalized()
    if elegido is Camera3D:
        dibujar_camara(r)
    elif elegido is DirectionalLight3D:
        for lado in [Vector3.ZERO, Vector3.RIGHT, Vector3.LEFT, Vector3.UP, Vector3.DOWN]:
            linea(r * (lado * 0.2), r * (lado * 0.2 + Vector3.FORWARD * 1.5), NARANJA)
    elif elegido is OmniLight3D:
        for eje in [Vector3.RIGHT, Vector3.UP, Vector3.BACK]:
            circulo(t.origin, eje, elegido.omni_range)
    elif elegido is SpotLight3D:
        var angulo = deg_to_rad(minf(elegido.spot_angle, 89))
        var ancho = elegido.spot_range * sin(angulo)
        var fondo = Vector3.FORWARD * elegido.spot_range * cos(angulo)
        circulo(r * fondo, r.basis.z, ancho)
        for lado in [Vector3.RIGHT, Vector3.LEFT, Vector3.UP, Vector3.DOWN]:
            linea(t.origin, r * (fondo + lado * ancho), NARANJA)


# Lo que ve la cámara del juego, hasta metro y medio.
func dibujar_camara(r):
    var forma = float(ProjectSettings.get_setting("display/window/size/viewport_width")) \
        / ProjectSettings.get_setting("display/window/size/viewport_height")
    var recta = elegido.projection == Camera3D.PROJECTION_ORTHOGONAL
    var fondo = 1.5
    var medio = elegido.size / 2 if recta else tan(deg_to_rad(elegido.fov / 2)) * fondo
    var lado = Vector2(medio, medio / forma) if elegido.keep_aspect == Camera3D.KEEP_WIDTH else Vector2(medio * forma, medio)
    var esquinas = [Vector2(-1, -1), Vector2(1, -1), Vector2(1, 1), Vector2(-1, 1)].map(func(e): return e * lado)
    for i in 4:
        var e = esquinas[i]
        var f = esquinas[(i + 1) % 4]
        linea(r * (Vector3(e.x, e.y, 0) if recta else Vector3.ZERO), r * Vector3(e.x, e.y, -fondo), NARANJA)
        linea(r * Vector3(e.x, e.y, -fondo), r * Vector3(f.x, f.y, -fondo), NARANJA)


func circulo(centro, eje, radio):
    var u = eje.cross(Vector3.UP if absf(eje.normalized().y) < 0.9 else Vector3.RIGHT).normalized() * radio
    var v = eje.normalized().cross(u)
    for i in 48:
        var a = TAU * i / 48
        var b = TAU * (i + 1) / 48
        linea(centro + u * cos(a) + v * sin(a), centro + u * cos(b) + v * sin(b), NARANJA)


# Una línea de la escena, por encima de todo. Se corta donde empieza a ver la cámara.
func linea(a, b, color):
    var frente = -camara.global_basis.z
    var plano = Plane(frente, camara.global_position + frente * camara.near * 1.01)
    var da = plano.distance_to(a)
    var db = plano.distance_to(b)
    if da < 0 and db < 0:
        return
    if da < 0:
        a = a.lerp(b, da / (da - db))
    elif db < 0:
        b = b.lerp(a, db / (db - da))
    lienzo.draw_line(camara.unproject_position(a), camara.unproject_position(b), color, 1.5 * punto, true)
