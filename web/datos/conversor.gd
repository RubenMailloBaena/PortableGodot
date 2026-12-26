extends Node
# Convierte los modelos .glb en escenas de Godot, como hace el editor al importarlos.
# Lo abre js/modelos.js en un motor aparte. Los modelos son res://0.glb, res://1.glb...

const TANGENTES_Y_NOMBRES = 2 | 8 | 16 # EditorSceneFormatImporter no existe fuera del editor.


func _ready() -> void:
	var pagina := JavaScriptBridge.get_interface("window")
	for i in int(FileAccess.get_file_as_string("res://cuantos.txt")):
		await get_tree().process_frame
		var datos := {}
		var escena := convertir("res://%d.glb" % i, datos)
		pagina.modelo(i, Marshalls.raw_to_base64(escena), JSON.stringify(datos))


func convertir(ruta: String, datos: Dictionary) -> PackedByteArray:
	var documento := GLTFDocument.new()
	var estado := GLTFState.new()
	if documento.append_from_buffer(FileAccess.get_file_as_bytes(ruta), "", estado, TANGENTES_Y_NOMBRES) != OK:
		return PackedByteArray()
	var raiz := documento.generate_scene(estado)
	if raiz == null:
		return PackedByteArray()
	datos.animaciones = []
	for reproductor: AnimationPlayer in raiz.find_children("*", "AnimationPlayer", true, false):
		repetir_animaciones(reproductor)
		datos.animaciones.append_array(reproductor.get_animation_list())
	datos.esqueleto = not raiz.find_children("*", "Skeleton3D", true, false).is_empty()
	datos.pixeles = 0
	for textura: Texture2D in estado.get_images():
		if textura:
			datos.pixeles += textura.get_width() * textura.get_height()
	datos.triangulos = 0
	var cajas: Array[AABB] = []
	medir(raiz, Transform3D(), datos, cajas)
	var caja := cajas[0] if cajas else AABB()
	for otra in cajas:
		caja = caja.merge(otra)
	datos.medidas = [caja.size.x, caja.size.y, caja.size.z]
	var escena := PackedScene.new()
	var error := escena.pack(raiz)
	raiz.free()
	if error != OK or ResourceSaver.save(escena, "/tmp/modelo.scn", ResourceSaver.FLAG_COMPRESS) != OK:
		return PackedByteArray()
	return FileAccess.get_file_as_bytes("/tmp/modelo.scn")


# Como el editor: "correr-loop" se repite y pasa a llamarse "correr".
func repetir_animaciones(reproductor: AnimationPlayer) -> void:
	for biblioteca in reproductor.get_animation_library_list():
		var animaciones := reproductor.get_animation_library(biblioteca)
		for original in animaciones.get_animation_list():
			var nombre := String(original)
			for sufijo in ["loop_mode", "loop", "cycle"]:
				var base := nombre.rstrip("0123456789_ ")
				var final := nombre.substr(base.length())
				var limpio := nombre
				if base.containsn("$" + sufijo):
					limpio = base.replace("$" + sufijo, "") + final
				elif base.to_lower().ends_with("-" + sufijo) or base.to_lower().ends_with("_" + sufijo):
					limpio = base.left(-sufijo.length() - 1) + final
				else:
					continue
				animaciones.get_animation(nombre).loop_mode = Animation.LOOP_LINEAR
				if limpio and not animaciones.has_animation(limpio):
					animaciones.rename_animation(nombre, limpio)
					nombre = limpio


func medir(nodo: Node, donde: Transform3D, datos: Dictionary, cajas: Array[AABB]) -> void:
	if nodo is Node3D:
		donde *= nodo.transform
	if nodo is MeshInstance3D and nodo.mesh:
		cajas.append(donde * nodo.mesh.get_aabb())
		for i in nodo.mesh.get_surface_count():
			var indices: int = nodo.mesh.surface_get_array_index_len(i)
			datos.triangulos += (indices if indices else nodo.mesh.surface_get_array_len(i)) / 3
	for hijo in nodo.get_children():
		medir(hijo, donde, datos, cajas)
