// Test de memoria: script de Godot que carga texturas de 1024×1024 hasta que
// el navegador no pueda más.
//
// Tras dibujar cada textura avisa a la página (textura(n), en juego.html) y
// ESPERA a que n esté guardado en IndexedDB antes de crear la siguiente. Así, si
// iOS cierra la página, el número guardado es el de la última que sí cupo.

export const MB_POR_TEXTURA = 4; // 1024 × 1024 × 4 bytes (RGBA8, sin mipmaps)
export const MAXIMO = 1000;

export const SCRIPT_MEMORIA = `extends Node2D

const LADO = 1024
const MAXIMO = ${MAXIMO}
const COLUMNAS = 16

var bloques = []
var texturas = []


func _ready():
    # 64 bloques de 64 KB de ruido suman una textura. Barajarlos da texturas
    # distintas entre sí sin generar un millón de números cada vez.
    for b in 64:
        var enteros = PackedInt32Array()
        enteros.resize(16384)
        for i in enteros.size():
            enteros[i] = randi()
        bloques.append(enteros.to_byte_array())

    while texturas.size() < MAXIMO:
        cargar_textura()
        queue_redraw()
        # Dos fotogramas dibujados: la textura ya ha llegado a la gráfica.
        await RenderingServer.frame_post_draw
        await RenderingServer.frame_post_draw
        JavaScriptBridge.eval("textura(%d)" % texturas.size(), true)
        while int(JavaScriptBridge.eval("confirmadas", true)) < texturas.size():
            await get_tree().process_frame
    JavaScriptBridge.eval("completado()", true)


func cargar_textura():
    bloques.shuffle()
    var datos = PackedByteArray()
    for bloque in bloques:
        datos.append_array(bloque)
    var imagen = Image.create_from_data(LADO, LADO, false, Image.FORMAT_RGBA8, datos)
    texturas.append(ImageTexture.create_from_image(imagen))


func _draw():
    var lado = get_viewport_rect().size.x / COLUMNAS
    for i in texturas.size():
        var esquina = Vector2(i % COLUMNAS, i / COLUMNAS) * lado
        draw_texture_rect(texturas[i], Rect2(esquina, Vector2(lado, lado)), false)
`;
