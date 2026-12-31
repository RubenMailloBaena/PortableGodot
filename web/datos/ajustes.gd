extends Node
# Acompaña al juego en cada Play, para pausarlo, ir paso a paso y ajustar sus @export en marcha.
# No forma parte del proyecto del usuario: lo añade empaquetar (js/proyecto.js), solo a esa ejecución, como Autoload.
# js/vista_ajustes.js llama a las funciones de publicas() y lee la respuesta (JSON) en window.respuesta.

const EDITABLES = [TYPE_BOOL, TYPE_INT, TYPE_FLOAT, TYPE_STRING, TYPE_STRING_NAME, TYPE_VECTOR2, TYPE_VECTOR2I,
    TYPE_VECTOR3, TYPE_COLOR]
const NARANJA = Color(1, 0.6, 0.4) # El recuadro, como en Vista.
const MAXIMO_PARTES = 200 # Las que se miran para rodear un nodo: se hace en cada fotograma.

var ventana = JavaScriptBridge.get_interface("window")
var llamadas = [] # Si no se guardan, Godot las libera.
var pausado = false # Con el botón de la app: el juego puede tener su propia pausa.
var pausa_del_juego = false
var avanzando = false
var puestos = {} # "escena|ruta|propiedad" → {escena, ruta, nombre, antes, valor, ids}, para los nodos que aún no existen.
var senalado = 0 # El id del nodo del recuadro, o 0.
var lienzo = null # Donde se dibuja. No se crea hasta que hace falta.
var punto = 1.0 # Píxeles del canvas por cada punto de la pantalla del móvil.


func _init():
    ventana.empieza() # Lo que se haya escrito hasta ahora es del motor, no del juego.


func _ready():
    process_mode = Node.PROCESS_MODE_ALWAYS
    set_process(false) # Solo hace falta con un recuadro.
    for nombre in ["pulsar", "pausar", "avanzar", "velocidad", "colisiones", "nodos", "valores", "cambiar",
            "arbol", "ficha", "leer", "asignar", "tocar", "senalar"]:
        var llamada = JavaScriptBridge.create_callback(Callable(self, nombre))
        llamadas.append(llamada)
        ventana[nombre] = llamada
    esconderse.call_deferred()


# Pasa a ser un nodo interno: así el juego no lo encuentra al recorrer los hijos de root.
func esconderse():
    var root = get_tree().root
    root.remove_child(self)
    root.add_child(self, false, Node.INTERNAL_MODE_BACK)
    ventana.ajustable()


func responder(dato):
    ventana.respuesta = JSON.stringify(dato)


# [acción, si se pulsa y, solo del joystick, con cuánta fuerza]. Con parse_input_event llega también a _input y a la interfaz, y un toque entero entre dos fotogramas no se pierde.
func pulsar(a):
    if not InputMap.has_action(a[0]): # Borrada, o creada con el juego en marcha.
        InputMap.add_action(a[0])
    if a.size() > 2: # Un InputEventAction no lleva la fuerza. Es lo mismo que hace un VirtualJoystick.
        Input.flush_buffered_events() # Lo de antes, primero.
        if a[1]:
            Input.action_press(a[0], a[2])
        else:
            Input.action_release(a[0])
        return
    var evento = InputEventAction.new()
    evento.action = a[0]
    evento.pressed = a[1]
    Input.parse_input_event(evento)


# [si se pausa]
func pausar(a):
    if a[0] == pausado:
        return
    Input.flush_buffered_events() # Lo que se acaba de soltar tiene que llegar a los nodos antes de que se paren.
    pausado = a[0]
    if pausado:
        pausa_del_juego = get_tree().paused
    get_tree().paused = pausado or pausa_del_juego


# Un paso de física.
func avanzar(_a):
    if avanzando:
        return
    pausar([true])
    avanzando = true
    await get_tree().physics_frame
    get_tree().paused = pausa_del_juego
    await get_tree().physics_frame
    pausa_del_juego = get_tree().paused # Puede haberla cambiado en ese paso.
    avanzando = false
    get_tree().paused = pausado or pausa_del_juego


# [1, 0.5 o 0.25]
func velocidad(a):
    Engine.time_scale = float(a[0])


# [si se ven]
func colisiones(a):
    get_tree().debug_collisions_hint = a[0]


# ---------- Variables @export ----------

func exportadas(n):
    if not n.get_script():
        return []
    return n.get_property_list().filter(func(p): return p.usage & PROPERTY_USAGE_SCRIPT_VARIABLE and p.usage & PROPERTY_USAGE_EDITOR \
        and p.usage & PROPERTY_USAGE_STORAGE and p.type in EDITABLES)


# De qué escenas viene un nodo: [[escena, ruta dentro de ella], …], empezando por la de más adentro.
func cadena(n):
    var lista = []
    if n.scene_file_path:
        lista.append([n.scene_file_path, "."])
    var de = n.owner
    while de:
        lista.append([de.scene_file_path, str(de.get_path_to(n))])
        de = de.owner
    return lista


# → [{id, nombre, guion, cadena, propiedades: [{nombre, tipo, pista, texto}]}] de los nodos que tienen algo que ajustar
func nodos(_a):
    var lista = []
    for n in get_tree().root.find_children("*", "", true, false):
        var propias = exportadas(n)
        if propias:
            lista.append({"id": str(n.get_instance_id()), "nombre": n.name, "guion": n.get_script().resource_path, "cadena": cadena(n),
                "propiedades": propias.map(func(p): return {"nombre": p.name, "tipo": p.type, "pista": p.hint, "texto": p.hint_string})})
    responder(lista)


# [id] → {propiedad: valor, como en un .tscn}, o null si el nodo ya no existe
func valores(a):
    var n = instance_from_id(int(a[0]))
    responder(null if n == null or n.is_queued_for_deletion() else exportadas(n).reduce(func(d, p):
        d[p.name] = var_to_str(n.get(p.name))
        return d, {}))


# [JSON con los id, propiedad, valor, escena, ruta, valor que había en la escena]
func cambiar(a):
    var valor = str_to_var(a[2])
    var clave = "%s|%s|%s" % [a[3], a[4], a[1]]
    var ids = Array(JSON.parse_string(a[0])).map(func(id): return int(id))
    for id in puestos[clave].ids if clave in puestos else []: # Los que han salido después.
        if not id in ids:
            ids.append(id)
    ids = ids.filter(func(id): return is_instance_id_valid(id))
    for id in ids:
        poner(instance_from_id(id), a[1], valor)
    if not a[3]:
        return
    if not puestos:
        get_tree().node_added.connect(al_entrar)
    puestos[clave] = {"escena": a[3], "ruta": a[4], "nombre": a[1], "antes": str_to_var(a[5]), "valor": valor, "ids": ids}


func poner(n, nombre, valor):
    n.set(nombre, type_convert(valor, typeof(n.get(nombre))))


# Un enemigo nuevo, o el nivel que empieza otra vez: sale con lo ajustado, si trae el valor que había en la escena.
func al_entrar(n):
    if not n.get_script():
        return
    var de = cadena(n)
    for p in puestos.values():
        if [p.escena, p.ruta] in de and p.nombre in n and n.get(p.nombre) == type_convert(p.antes, typeof(n.get(p.nombre))):
            poner(n, p.nombre, p.valor)
            p.ids.append(n.get_instance_id())


# ---------- El árbol del juego (js/vista_arbol.js) ----------

# → [[id, nombre, clase, class_name del script, nivel, cuántos hijos, si es una copia de escena, visible (null si no lo tiene)]], en orden
func arbol(_a):
    var lista = []
    recorrer(get_tree().root, 0, lista)
    responder(lista)


func recorrer(padre, nivel, lista):
    for n in padre.get_children(): # Sin los internos, como este.
        var guion = n.get_script()
        lista.append([str(n.get_instance_id()), n.name, n.get_class(), guion.get_global_name() if guion else "", nivel, n.get_child_count(),
            n.scene_file_path != "", n.get("visible")])
        recorrer(n, nivel + 1, lista)


# [id] → {nombre, clase, guion, ruta, variables: [{nombre, tipo, pista, texto}], propiedades: [nombre]}, o null si ya no existe
func ficha(a):
    var n = vivo(a[0])
    if n == null:
        return responder(null)
    var guion = n.get_script()
    var todas = n.get_property_list()
    responder({"nombre": n.name, "clase": n.get_class(), "guion": guion.resource_path if guion else "", "ruta": str(get_tree().root.get_path_to(n)),
        "variables": todas.filter(func(p): return p.usage & PROPERTY_USAGE_SCRIPT_VARIABLE).map(func(p):
            return {"nombre": p.name, "tipo": p.type, "pista": p.hint, "texto": p.hint_string}),
        "propiedades": todas.filter(func(p): return p.usage & PROPERTY_USAGE_EDITOR and not p.usage & PROPERTY_USAGE_SCRIPT_VARIABLE).map(func(p): return p.name)
            + ["velocity", "global_position", "time_left"].filter(func(p): return p in n)}) # Las que el editor no enseña, porque solo sirven al jugar.


# [id, JSON con los nombres] → {nombre: valor}, o null si ya no existe
func leer(a):
    var n = vivo(a[0])
    if n == null:
        return responder(null)
    var valores_de = {}
    for nombre in JSON.parse_string(a[1]):
        valores_de[nombre] = contar(n.get(nombre))
    responder(valores_de)


# [id, propiedad, valor]
func asignar(a):
    var n = vivo(a[0])
    if n:
        poner(n, a[1], str_to_var(a[2]))


func vivo(id):
    var n = instance_from_id(int(id)) if is_instance_id_valid(int(id)) else null
    return null if n == null or n.is_queued_for_deletion() or not n.is_inside_tree() else n


# Un valor, para enseñarlo: {tipo, texto}, y si es un objeto o tiene muchos elementos, lo que haga falta en vez del texto.
func contar(v):
    var tipo = typeof(v)
    if tipo == TYPE_OBJECT:
        if not is_instance_valid(v):
            return {"tipo": tipo, "borrado": true}
        if v is Node:
            return {"tipo": tipo, "nodo": str(v.get_instance_id()) if vivo(v.get_instance_id()) else "", "nombre": v.name if v.name else v.get_class(), "clase": v.get_class()}
        return {"tipo": tipo, "clase": v.get_class(), "ruta": v.resource_path if v is Resource else ""}
    if tipo == TYPE_DICTIONARY or tipo >= TYPE_ARRAY:
        var cuantos = v.size()
        var claves = v.keys().slice(0, 10) if tipo == TYPE_DICTIONARY else range(mini(cuantos, 10))
        return {"tipo": tipo, "cuantos": cuantos, "elementos": claves.map(func(c):
            return en_corto(v[c]) if tipo != TYPE_DICTIONARY else "%s: %s" % [en_corto(c), en_corto(v[c])])}
    if tipo in [TYPE_CALLABLE, TYPE_SIGNAL, TYPE_RID]:
        return {"tipo": tipo, "fijo": str(v)}
    return {"tipo": tipo, "texto": var_to_str(v)}


func en_corto(v):
    if typeof(v) == TYPE_OBJECT:
        if not is_instance_valid(v):
            return "ya borrado"
        if v is Node:
            return "%s (%s)" % [v.name, v.get_class()]
    return str(v).left(80)


# ---------- Elegir un nodo tocando el juego ----------

# [x, y, margen], en píxeles del canvas → ids de lo que hay ahí. Primero, lo que se ve delante; al final, lo que no se ve.
func tocar(a):
    var final = get_tree().root.get_final_transform()
    var toque = final.affine_inverse() * Vector2(a[0], a[1])
    var margen = a[2] / final.get_scale().x
    var hallados = [] # {nodo, orden}. El orden empieza por: 0, en 2D; 1, en 3D; 2, cerca del dedo; 3 y 4, formas de colisión; 5, algo que no se ve.
    var pequenos = [] # En 3D, lo que de lejos no llega a lo que ocupa un dedo.
    var fondo = INF # A qué distancia está lo más cercano que se toca en 3D.
    var i = 0
    for n in todos(get_tree().root, []):
        i += 1
        if not (n is CanvasItem or n is Node3D) or not n.is_visible_in_tree():
            continue
        var de = a_raiz(n.get_viewport())
        if de == null:
            continue
        if n is CanvasItem:
            var orden = toque_2d(n, de * n.get_global_transform_with_canvas(), toque, margen)
            if orden:
                hallados.append({"nodo": n, "orden": orden + [-i]})
            continue
        var camara = n.get_viewport().get_camera_3d()
        if camara == null or n is VisualInstance3D and not camara.cull_mask & n.layers:
            continue
        var en_vista = de.affine_inverse() * toque
        var origen = camara.project_ray_origin(en_vista)
        var lugar = choque(n, origen, camara.project_ray_normal(en_vista))
        if lugar != null:
            var forma = n is CollisionShape3D
            hallados.append({"nodo": n, "orden": [4 if forma else 1, origen.distance_to(lugar), -i]})
            if not forma:
                fondo = minf(fondo, origen.distance_to(lugar))
            continue
        var pieza = pieza_3d(n)
        var centro = pieza[0] * pieza[1].get_center() if pieza else n.global_position
        if camara.is_position_behind(centro):
            continue
        var lejos = (de * camara.unproject_position(centro)).distance_to(toque)
        if lejos > margen:
            continue
        var radio = (pieza[0] * pieza[1]).get_longest_axis_size() / 2 if pieza else 0.0
        var hallado = {"nodo": n, "orden": [2, lejos, -i]}
        if pieza and not n is CollisionShape3D and (de * camara.unproject_position(centro + camara.global_basis.x.normalized() * radio)).distance_to(de * camara.unproject_position(centro)) < margen:
            pequenos.append([hallado, origen.distance_to(centro) - radio * 2])
        hallados.append(hallado)
    for p in pequenos:
        if p[1] <= fondo: # Si no, está detrás de algo.
            p[0].orden = [1, -1 / (1 + p[0].orden[1]), 0]
    if hallados.any(func(h): return h.orden[0] < 5): # Lo que no se ve, solo si no hay otra cosa.
        hallados = hallados.filter(func(h): return h.orden[0] < 5)
    hallados.sort_custom(func(x, y): return x.orden < y.orden)
    var ids = []
    for h in hallados:
        for n in candidatos(h.nodo):
            var id = str(n.get_instance_id())
            if not id in ids:
                ids.append(id)
    responder(ids.slice(0, 20))


# Los nodos que hay dentro de otro, en orden y sin los internos.
func todos(padre, lista, maximo = INF):
    for n in padre.get_children():
        if lista.size() >= maximo:
            break
        lista.append(n)
        todos(n, lista, maximo)
    return lista


# De las coordenadas de un viewport a las de root, que son las del lienzo. Null si lo que dibuja acaba en una textura.
func a_raiz(v):
    if v == get_tree().root:
        return Transform2D()
    var padre = v.get_parent()
    var de = a_raiz(padre.get_viewport())
    if de == null:
        return null
    if v is Window:
        return de * Transform2D(0, Vector2(v.position)) * v.get_final_transform()
    if padre is SubViewportContainer:
        var escala = padre.size / Vector2(v.size) if padre.stretch else Vector2.ONE
        return de * padre.get_global_transform_with_canvas() * Transform2D(0, escala, 0, Vector2.ZERO) * v.get_final_transform()
    return null


# Al tocar una parte de algo se suele querer ese algo: lo más cercano que es un cuerpo, una copia de escena o tiene script.
func candidatos(n):
    var modelo = n
    var m = n
    while m and m != get_tree().root and m != get_tree().current_scene:
        if m.scene_file_path.ends_with(".glb"):
            modelo = m
        elif m is CollisionObject2D or m is CollisionObject3D:
            return [m, n]
        elif m.scene_file_path or m.get_script():
            # Si lleva cuerpos dentro puede ser un nivel entero, y en la interfaz se quiere el botón, no el menú.
            var entero = n is Control or m.find_children("*", "CollisionObject2D", true, false) or m.find_children("*", "CollisionObject3D", true, false)
            return [n, m] if entero else [m, n]
        m = m.get_parent()
    return [modelo, n]


# El principio de su orden si está ahí, o null.
func toque_2d(n, t, toque, margen):
    if is_zero_approx(t.determinant()):
        return null
    var r = medida_2d(n)
    var local = t.affine_inverse() * toque
    if n is Line2D and n.points.size() > 1:
        var lejos = INF
        for i in n.points.size() - 1:
            lejos = minf(lejos, (t * Geometry2D.get_closest_point_to_segment(local, n.points[i], n.points[i + 1])).distance_to(toque))
        if lejos > maxf(n.width / 2 * t.get_scale().x, margen / 2):
            return null
    elif r == null or not r.has_point(local):
        var lejos = (t * (local.clamp(r.position, r.end) if r != null else Vector2.ZERO)).distance_to(toque)
        return [2, lejos] if lejos < margen else null
    elif n is TileMapLayer and n.get_cell_source_id(n.local_to_map(local)) == -1: # Entre sus casillas se ve lo que hay detrás.
        return null
    elif (n is Polygon2D or n is CollisionPolygon2D) and not Geometry2D.is_point_in_polygon(local - (n.offset if n is Polygon2D else Vector2.ZERO), n.polygon):
        return null
    var capa = n.get_canvas_layer_node()
    var z = 0
    var m = n
    while m is CanvasItem:
        z += m.z_index
        if not m.z_as_relative:
            break
        m = m.get_parent()
    var grupo = 3 if n is CollisionShape2D or n is CollisionPolygon2D else 0 if se_ve(n) else 5
    return [grupo, -capa.layer if capa else 0, -z]


# Un contenedor o un fundido transparente pueden ocupar toda la pantalla, y no se ven.
func se_ve(n):
    if n.get_class() == "Control" or n is Container and not n is PanelContainer:
        return false
    if n is Label and not n.text or n is TextureRect and not n.texture:
        return false
    var alfa = n.self_modulate.a * (n.color.a if n is ColorRect or n is Polygon2D else 1.0)
    while n is CanvasItem:
        alfa *= n.modulate.a
        n = n.get_parent()
    return alfa > 0.05


# Rectángulo de un nodo en sus propias coordenadas, o null si no tiene tamaño.
func medida_2d(n):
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
    elif n is AnimatedSprite2D and n.sprite_frames and n.sprite_frames.has_animation(n.animation) and n.frame < n.sprite_frames.get_frame_count(n.animation):
        var imagen = n.sprite_frames.get_frame_texture(n.animation, n.frame)
        if imagen:
            r = Rect2(n.offset - (imagen.get_size() / 2 if n.centered else Vector2.ZERO), imagen.get_size())
    elif n is TouchScreenButton and n.texture_normal:
        r = Rect2(Vector2.ZERO, n.texture_normal.get_size())
    elif n is TouchScreenButton and n.shape: # Como los de la app, que no llevan imagen.
        r = n.shape.get_rect()
    elif (n is Polygon2D or n is CollisionPolygon2D) and n.polygon or n is Line2D and n.points:
        var puntos = n.points if n is Line2D else n.polygon
        r = Rect2(puntos[0], Vector2.ZERO)
        for p in puntos:
            r = r.expand(p)
        if n is Polygon2D:
            r.position += n.offset
        elif n is Line2D:
            r = r.grow(n.width / 2)
    return r if r.size != Vector2.ZERO else null


# [de sus coordenadas al mundo, su caja], o null si no tiene tamaño.
func pieza_3d(n):
    var c = AABB()
    var t = n.global_transform
    if n is CollisionShape3D and n.shape and not n.shape is WorldBoundaryShape3D: # Ese no tiene fin.
        c = n.shape.get_debug_mesh().get_aabb()
    elif n is MeshInstance3D and esqueleto_de(n): # Sus vértices no están donde dice la malla, sino donde los llevan los huesos.
        var e = esqueleto_de(n)
        t = e.global_transform
        for i in e.get_bone_count():
            var lugar = e.get_bone_global_pose(i).origin
            c = c.expand(lugar) if i else AABB(lugar, Vector3.ZERO)
        c = c.grow(c.get_longest_axis_size() * 0.12)
    elif n is GeometryInstance3D and not (n is GPUParticles3D or n is CPUParticles3D):
        c = n.get_aabb()
    return [t, c] if c.size != Vector3.ZERO and not is_zero_approx(t.basis.determinant()) else null


func esqueleto_de(n):
    var e = n.get_node_or_null(n.skeleton) if n.skin else null
    return e if e is Skeleton3D and e.get_bone_count() else null


# Dónde da un rayo a un nodo, o null.
func choque(n, origen, rayo):
    var pieza = pieza_3d(n)
    if pieza == null:
        return null
    var dentro = pieza[0].affine_inverse()
    var lugar = pieza[1].grow(0.001).intersects_ray(dentro * origen, (dentro.basis * rayo).normalized())
    if lugar == null and not pieza[1].has_point(dentro * origen):
        return null
    if n is MeshInstance3D:
        var malla = n.bake_mesh_from_current_skeleton_pose() if esqueleto_de(n) else n.mesh
        var triangulos = malla.generate_triangle_mesh()
        if triangulos:
            var al_nodo = n.global_transform.affine_inverse()
            var dato = triangulos.intersect_ray(al_nodo * origen, (al_nodo.basis * rayo).normalized())
            return n.global_transform * dato.position if dato else null
    return pieza[0] * lugar if lugar != null else origen


# ---------- El recuadro ----------

# [id, píxeles del canvas por cada punto de la pantalla del móvil]. Con el id vacío, ningún recuadro.
func senalar(a):
    senalado = int(a[0])
    punto = a[1]
    if senalado and not lienzo:
        lienzo = Node2D.new()
        lienzo.draw.connect(dibujar)
        var capa = CanvasLayer.new()
        capa.layer = 1000
        capa.add_child(lienzo)
        add_child(capa)
    set_process(senalado != 0)
    if lienzo:
        lienzo.queue_redraw()


func _process(_delta):
    lienzo.queue_redraw()


func dibujar():
    var n = vivo(senalado) if senalado else null
    if not (n is CanvasItem or n is Node3D):
        return
    var de = a_raiz(n.get_viewport())
    if de == null:
        return
    if n is CanvasItem:
        var t = n.get_global_transform_with_canvas()
        var r = medida_2d(n)
        if r == null and not is_zero_approx(t.determinant()):
            for m in partes(n, "CanvasItem", medida_2d):
                var suya = t.affine_inverse() * m.get_global_transform_with_canvas() * medida_2d(m)
                r = r.merge(suya) if r != null else suya
        if r == null:
            return cruz(de * t.origin)
        var esquinas = de * t * PackedVector2Array([r.position, Vector2(r.end.x, r.position.y), r.end, Vector2(r.position.x, r.end.y)])
        for i in 4:
            linea(esquinas[i], esquinas[(i + 1) % 4])
        return
    var camara = n.get_viewport().get_camera_3d()
    if camara == null:
        return
    var pieza = pieza_3d(n)
    if pieza == null and not is_zero_approx(n.global_basis.determinant()):
        for m in partes(n, "Node3D", pieza_3d):
            var suya = pieza_3d(m)
            suya = n.global_transform.affine_inverse() * suya[0] * suya[1]
            pieza = [n.global_transform, pieza[1].merge(suya) if pieza else suya]
    if pieza == null:
        if not camara.is_position_behind(n.global_position):
            cruz(de * camara.unproject_position(n.global_position))
        return
    for i in 8: # Cada esquina, con las tres que tiene al lado.
        for bit in [1, 2, 4]:
            if not i & bit:
                linea_3d(camara, de, pieza[0] * pieza[1].get_endpoint(i), pieza[0] * pieza[1].get_endpoint(i | bit))


# Lo que se ve dentro de un nodo que no se ve por sí solo. Si no hay nada, sus formas de colisión.
func partes(n, clase, medir):
    var lista = todos(n, [], MAXIMO_PARTES).filter(func(m): return m.is_class(clase) and m.get_viewport() == n.get_viewport() \
        and (m.is_visible_in_tree() or not n.is_visible_in_tree()) and medir.call(m) != null)
    var vistas = lista.filter(func(m): return not (m is CollisionShape2D or m is CollisionPolygon2D or m is CollisionShape3D))
    return vistas if vistas else lista


# Se corta donde empieza a ver la cámara.
func linea_3d(camara, de, a, b):
    var frente = -camara.global_basis.z.normalized()
    var plano = Plane(frente, camara.global_position + frente * camara.near * 1.01)
    var da = plano.distance_to(a)
    var db = plano.distance_to(b)
    if da < 0 and db < 0:
        return
    if da < 0:
        a = a.lerp(b, da / (da - db))
    elif db < 0:
        b = b.lerp(a, db / (db - da))
    linea(de * camara.unproject_position(a), de * camara.unproject_position(b))


# Con un borde oscuro, para que se vea sobre cualquier fondo.
func linea(a, b):
    var grosor = punto / get_tree().root.get_final_transform().get_scale().x
    if get_tree().root.content_scale_mode == Window.CONTENT_SCALE_MODE_VIEWPORT: # Se dibuja con los píxeles del juego.
        grosor = maxf(grosor, 0.5)
    lienzo.draw_line(a, b, Color(0, 0, 0, 0.5), 4 * grosor)
    lienzo.draw_line(a, b, NARANJA, 2 * grosor)


func cruz(centro):
    var brazo = 9 * punto / get_tree().root.get_final_transform().get_scale().x
    linea(centro - Vector2(brazo, 0), centro + Vector2(brazo, 0))
    linea(centro - Vector2(0, brazo), centro + Vector2(0, brazo))
