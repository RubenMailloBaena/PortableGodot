extends "res://visor.gd"
# La vista 3D. Con js/vista_3d.js.

const RADIO_ICONO = 14 # Puntos.

var camara = Camera3D.new()
var luz = DirectionalLight3D.new() # De prueba, para las escenas que no tienen ninguna.
var entorno = Environment.new() # El de la luz de prueba: aclara las sombras.
var suelo = MeshInstance3D.new() # La cuadrícula de y = 0.
var cuadros = Vector4.ZERO # Con qué separación y centro está hecha.
var iconos = {} # Clase → textura.
var puntos = [] # Los nodos que se dibujan con un icono.
var caja = null # Lo que rodea al elegido, en sus coordenadas, o null.
var horneadas = {} # Malla con huesos → la misma en su postura.
var triangulos = {} # Malla → TriangleMesh, para saber si se ha tocado.


func publicas():
    return ["cargar", "encuadrar", "tocar", "elegir", "medir", "dibujos"]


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
    suelo.material_override = material
    suelo.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
    add_child(suelo)


func preparar(n):
    n.process_mode = Node.PROCESS_MODE_INHERIT
    if n is Window or n is CanvasItem or n is CanvasLayer:
        n.visible = false # Se ve en la vista 2D.
    elif n is Camera3D:
        n.current = false
    for hijo in n.get_children():
        preparar(hijo)


func al_cargar():
    horneadas.clear()
    triangulos.clear()
    camara.make_current()
    var luces = escena.find_children("*", "Light3D", true, false)
    if escena is Light3D:
        luces.append(escena)
    luz.visible = not luces.any(func(l): return l.is_visible_in_tree())
    camara.environment = entorno if luz.visible and escena.find_children("*", "WorldEnvironment", true, false).is_empty() else null
    ventana.conLuzDePrueba = luz.visible
    for esqueleto in escena.find_children("*", "Skeleton3D", true, false):
        esqueleto.force_update_all_bone_transforms() # Si no, lo haría en el fotograma siguiente.
    puntos = nodos(escena).filter(es_punto)
    lienzo.queue_redraw()
    # Los textos y los bloques CSG no tienen tamaño hasta el fotograma siguiente.
    await get_tree().process_frame
    caja = caja_de(elegido) if elegido else null
    lienzo.queue_redraw()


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
    cuadricular(centro, a[5])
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
        if n == escena:
            continue
        var lugar = null
        var encima = false # Los iconos se dibujan por encima de todo, y lo pequeño es difícil de tocar.
        if medida(n) != null:
            var zona = zona_en_pantalla(n)
            encima = zona != null and zona.size.x < a[2] * 2 and zona.size.y < a[2] * 2 and zona.grow(a[2] / 2).has_point(toque)
            lugar = n.global_transform * medida(n).get_center() if encima else choque(n, origen, rayo)
        elif n in puntos and not camara.is_position_behind(n.global_position):
            if camara.unproject_position(n.global_position).distance_to(toque) < a[2]:
                encima = true
                lugar = n.global_position
        if lugar == null:
            continue
        # Al tocar algo de un cuerpo se elige antes el cuerpo: es lo que se suele querer mover.
        var cuerpo = n.get_parent()
        var suyos = [cuerpo, n] if cuerpo is CollisionObject3D and cuerpo != escena else [n]
        hallados.append({"encima": encima, "distancia": origen.distance_to(lugar), "nodos": suyos})
    hallados.sort_custom(func(x, y): return x.distancia < y.distancia if x.encima == y.encima else x.encima)
    var rutas = []
    for h in hallados:
        for nodo in h.nodos:
            var ruta = str(escena.get_path_to(propio(nodo)))
            if ruta != "." and not ruta in rutas:
                rutas.append(ruta)
    responder(rutas)


# [ruta]
func elegir(a):
    elegido = escena.get_node_or_null(NodePath(a[0]))
    if elegido == escena or not elegido is Node3D or not elegido.is_visible_in_tree():
        elegido = null
    caja = caja_de(elegido) if elegido else null
    lienzo.queue_redraw()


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


# Dónde da un rayo a un nodo, o null.
func choque(n, origen, rayo):
    var al_nodo = n.global_transform.affine_inverse()
    var desde = al_nodo * origen
    var hacia = (al_nodo.basis * rayo).normalized()
    var lugar = medida(n).grow(0.001).intersects_ray(desde, hacia)
    if lugar == null:
        return null
    var m = malla(n)
    if m:
        if not triangulos.has(m):
            triangulos[m] = m.generate_triangle_mesh()
        if triangulos[m]:
            var dato = triangulos[m].intersect_ray(desde, hacia)
            if not dato:
                return null
            lugar = dato.position
    return n.global_transform * lugar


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

# Cuadros de 1 metro; de lejos, de 10 o de 100. Se desvanecen con la distancia.
func cuadricular(centro, distancia):
    var paso = 1.0 if distancia < 40 else 10.0 if distancia < 400 else 100.0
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
    if elegido:
        dibujar_elegido()
    for n in puntos:
        if camara.is_position_behind(n.global_position):
            continue
        var lugar = camara.unproject_position(n.global_position)
        lienzo.draw_circle(lugar, RADIO_ICONO * punto, Color(0.08, 0.12, 0.17, 0.75))
        if n == elegido:
            lienzo.draw_arc(lugar, RADIO_ICONO * punto, 0, TAU, 32, NARANJA, 2 * punto, true)
        var icono = iconos.get(n.get_class())
        if icono:
            lienzo.draw_texture(icono, lugar - icono.get_size() / 2)


func dibujar_elegido():
    var t = elegido.global_transform
    if caja != null:
        for i in 8: # Cada esquina, con las tres que tiene al lado.
            for bit in [1, 2, 4]:
                if not i & bit:
                    linea(t * caja.get_endpoint(i), t * caja.get_endpoint(i | bit), NARANJA)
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
