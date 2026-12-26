extends Node
# Calcula la forma de colisión de un modelo o una figura, como el menú Malla del editor.
# Lo abre js/colisiones.js en un motor aparte, con el nodo dentro de res://nodo.tscn.

const MAXIMO = 64 # Puntos de una forma simplificada: con más, chocar cuesta más y no se nota.
const GROSOR = 0.05 # El que se le da a lo plano, porque una forma simplificada tiene que tener volumen.


func _ready():
    var exacta = FileAccess.get_file_as_string("res://clase.txt") == "exacta"
    var raiz = load("res://nodo.tscn").instantiate()
    add_child(raiz)
    await get_tree().process_frame
    var formas = []
    for m in raiz.find_children("*", "MeshInstance3D", true, false):
        if not m.mesh or not m.is_visible_in_tree():
            continue
        # Con huesos, los vértices no están donde dice la malla, sino donde los llevan ellos.
        var malla = m.bake_mesh_from_current_skeleton_pose() if m.skin and m.get_node_or_null(m.skeleton) is Skeleton3D else m.mesh
        var puntos = malla.get_faces() if exacta else simplificar(malla)
        puntos = m.global_transform * puntos
        if exacta and m.global_basis.determinant() < 0:
            puntos.reverse() # Al reflejarla, las caras quedarían del revés.
        if puntos.size() >= 3:
            var numeros = []
            for p in puntos:
                numeros.append_array([p.x, p.y, p.z])
            formas.append(numeros)
    JavaScriptBridge.get_interface("window").formas(JSON.stringify(formas))


# Los puntos de la envoltura de una malla, o los que más sobresalen si son demasiados.
func simplificar(malla):
    var caja = malla.get_aabb()
    var eje = caja.get_shortest_axis()
    var puntos = PackedVector3Array()
    if caja.get_shortest_axis_size() < 0.001:
        for v in malla.get_faces():
            if not puntos.has(v):
                puntos.append(v)
    else:
        puntos = malla.create_convex_shape(true, false).points
    if puntos.size() > MAXIMO:
        var elegidos = {}
        for i in MAXIMO: # Direcciones repartidas por una esfera.
            var y = 1 - (i + 0.5) * 2 / MAXIMO
            var giro = i * PI * (3 - sqrt(5))
            var hacia = Vector3(cos(giro) * sqrt(1 - y * y), y, sin(giro) * sqrt(1 - y * y))
            var mejor = puntos[0]
            for p in puntos:
                if p.dot(hacia) > mejor.dot(hacia):
                    mejor = p
            elegidos[mejor] = true
        puntos = PackedVector3Array(elegidos.keys())
    if caja.get_shortest_axis_size() < 0.001:
        for p in puntos.duplicate():
            puntos.append(p - eje * GROSOR)
    return puntos
