extends Node
# Acompaña al juego en cada Play, para pausarlo, ir paso a paso y ajustar sus @export en marcha.
# No forma parte del proyecto del usuario: lo añade empaquetar (js/proyecto.js), solo a esa ejecución, como Autoload.
# js/vista_ajustes.js llama a las funciones de publicas() y lee la respuesta (JSON) en window.respuesta.

const EDITABLES = [TYPE_BOOL, TYPE_INT, TYPE_FLOAT, TYPE_STRING, TYPE_STRING_NAME, TYPE_VECTOR2, TYPE_VECTOR2I,
    TYPE_VECTOR3, TYPE_COLOR]

var ventana = JavaScriptBridge.get_interface("window")
var llamadas = [] # Si no se guardan, Godot las libera.
var pausado = false # Con el botón de la app: el juego puede tener su propia pausa.
var pausa_del_juego = false
var avanzando = false
var puestos = {} # "escena|ruta|propiedad" → {escena, ruta, nombre, antes, valor, ids}, para los nodos que aún no existen.


func _init():
    ventana.empieza() # Lo que se haya escrito hasta ahora es del motor, no del juego.


func _ready():
    process_mode = Node.PROCESS_MODE_ALWAYS
    for nombre in ["pulsar", "pausar", "avanzar", "velocidad", "colisiones", "nodos", "valores", "cambiar",
            "arbol", "ficha", "leer", "asignar"]:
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
