extends Node
# Busca errores en los scripts y los shaders del proyecto sin ejecutarlo. No forma parte de él: lo carga js/revisor.js,
# que llama a revisar() desde JavaScript y lee la respuesta (JSON) en window.respuesta.

class Registro extends Logger:
    var errores = []

    var shader = "" # El que se está revisando: sus errores llegan sin decir de qué archivo son.

    func _log_error(_funcion, archivo, linea, codigo, razon, _avisar, tipo, _pila):
        if shader:
            if tipo == ERROR_TYPE_SHADER:
                errores.append([shader, linea, razon if razon else codigo])
            return
        errores.append([archivo, linea, razon if razon else codigo])


var ventana = JavaScriptBridge.get_interface("window")
var registro = Registro.new()
var llamada = JavaScriptBridge.create_callback(revisar) # Si no se guarda, Godot la libera.


func _ready():
    OS.add_logger(registro)
    ventana.revisar = llamada
    JavaScriptBridge.eval("enviar('visor')", true)


# [ruta del script o del shader, JSON {ruta: texto, o null si se ha borrado} de lo que ha cambiado, JSON {nombre: ruta} de los Autoload]
# → [[archivo, línea, mensaje, y true si es solo un aviso], ...]
func revisar(a):
    var cambios = JSON.parse_string(a[1])
    # En la web, lo que no está en el .pck se busca en "/", y ahí sí se puede escribir.
    for ruta in cambios:
        if cambios[ruta] == null:
            DirAccess.remove_absolute("/" + ruta)
            continue
        DirAccess.make_dir_recursive_absolute(("/" + ruta).get_base_dir())
        var f = FileAccess.open("/" + ruta, FileAccess.WRITE)
        f.store_string(cambios[ruta])
        f.close()
    var globales = JSON.parse_string(a[2])
    for nombre in globales: # Así se conocen, pero no se ponen en marcha.
        ProjectSettings.set_setting("autoload/" + nombre, globales[nombre])
    registro.errores = []
    var ruta = "res://" + a[0]
    var texto = FileAccess.get_file_as_string(ruta)
    if ruta.ends_with(".gdshader"):
        registro.shader = ruta
        var shader = Shader.new()
        shader.code = texto
        shader.get_shader_uniform_list() # Hasta que no hace falta, no lo lee.
        registro.shader = ""
        ventana.respuesta = JSON.stringify(registro.errores)
        return
    var guion = GDScript.new()
    guion.source_code = texto
    guion.take_over_path(ruta)
    guion.reload()
    # Los de compilar no cuentan: salen siempre con un Autoload, que solo existe con el juego en marcha.
    if not registro.errores.any(func(e): return e[0] == ruta and not e[2].begins_with("Compile Error")):
        avisos(guion)
    ventana.respuesta = JSON.stringify(registro.errores)


# Godot solo da los avisos si hay un depurador, pero los que se tratan como errores salen siempre.
# Va en otra pasada, porque un script con uno de estos errores no se puede usar.
func avisos(guion):
    var antes = registro.errores
    registro.errores = []
    var ajustes = ProjectSettings.get_property_list().map(func(p): return p.name).filter(func(n):
        return n.begins_with("debug/gdscript/warnings/") and typeof(ProjectSettings.get_setting(n)) == TYPE_INT and ProjectSettings.get_setting(n) == 1)
    for a in ajustes:
        ProjectSettings.set_setting(a, 2)
    ProjectSettings.settings_changed.emit() # Si no, no los lee hasta el fotograma siguiente.
    guion.reload()
    for a in ajustes:
        ProjectSettings.set_setting(a, 1)
    ProjectSettings.settings_changed.emit()
    var final = " (Warning treated as error.)"
    var suyos = registro.errores.filter(func(e): return e[2].ends_with(final))
    registro.errores = antes + suyos.map(func(e): return [e[0], e[1], e[2].trim_suffix(final), true])
