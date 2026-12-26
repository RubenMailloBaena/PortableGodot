// Test 3D: mide los fotogramas por segundo de escenas 3D cada vez más pesadas.
//
// Como en el test de memoria, antes de cada paso se avisa a la página y se ESPERA a que
// esté guardado: si iOS cierra la app, se sabe en qué paso ha sido.

/** Lo que mide cada paso. También son los datos del script: solo números y booleanos. */
export const PASOS = [
  ...[100, 500, 1000, 2000].map((objetos) => ({ objetos, cajas: 0, sombras: false, escala: 1 })),
  ...[100, 500, 1000, 2000].map((objetos) => ({ objetos, cajas: 0, sombras: true, escala: 1 })),
  ...[1000, 2000].map((objetos) => ({ objetos, cajas: 0, sombras: true, escala: 0.5 })),
  ...[100, 300].map((cajas) => ({ objetos: 0, cajas, sombras: true, escala: 1 })),
];

const grupo = ({ cajas, sombras, escala }) =>
  cajas ? "Física, con sombras" : escala < 1 ? "Con sombras, a media resolución" : sombras ? "Con sombras" : "Sin sombras";
const nombre = ({ objetos, cajas }) => (cajas ? `${cajas} cajas cayendo` : `${objetos} objetos`);
export const describirPaso = (n) => `${grupo(PASOS[n])}: ${nombre(PASOS[n])}`;

const FINALES = {
  "en curso": ({ paso }) => `La página se cerró en el paso ${paso + 1} de ${PASOS.length}. ${describirPaso(paso)}.`,
  detenido: () => "Lo paraste antes de terminar.",
  agotado: ({ paso }) => `El navegador se quedó sin memoria gráfica en el paso ${paso + 1}. ${describirPaso(paso)}.`,
  completado: () => "Completado.",
};

/** Texto con la tabla. Las medidas van en el orden de PASOS.
 *  @param {{situacion: string, paso: number, medidas: {fps: number, minimo: number, pantalla: string}[]}} datos */
export function informe3D(datos) {
  const lineas = ["TEST 3D" + (datos.medidas.length ? `, a ${datos.medidas[0].pantalla} píxeles` : "")];
  datos.medidas.forEach(({ fps, minimo }, i) => {
    if (!i || grupo(PASOS[i]) !== grupo(PASOS[i - 1])) lineas.push("", grupo(PASOS[i]).padEnd(32) + " fps  mín.");
    lineas.push("  " + nombre(PASOS[i]).padEnd(30) + String(fps).padStart(4) + String(minimo).padStart(6));
  });
  return [...lineas, "", FINALES[datos.situacion](datos)].join("\n");
}

export const SCRIPT_3D = `extends Node3D

const PASOS = ${JSON.stringify(PASOS)}
const RADIO = 11.0
const SEGUNDOS = 3.0

var sol = DirectionalLight3D.new()
var giro = Node3D.new()
var puestos = []
var mallas = [BoxMesh.new(), SphereMesh.new(), CylinderMesh.new()]


func _ready():
    # Unos cientos de triángulos cada una, como los modelos de un juego pequeño.
    mallas[1].radial_segments = 16
    mallas[1].rings = 8
    mallas[2].radial_segments = 16
    mallas[2].height = 1.0
    crear_mundo()
    for i in PASOS.size():
        JavaScriptBridge.eval("paso(%d)" % i, true)
        while int(JavaScriptBridge.eval("confirmadas", true)) < i + 1:
            await get_tree().process_frame
        preparar(PASOS[i])
        await medir()
    JavaScriptBridge.eval("completado()", true)


func _process(delta):
    giro.rotation.y += delta * 0.4


func crear_mundo():
    var mundo = WorldEnvironment.new()
    mundo.environment = Environment.new()
    mundo.environment.background_mode = Environment.BG_SKY
    mundo.environment.sky = Sky.new()
    mundo.environment.sky.sky_material = ProceduralSkyMaterial.new()
    add_child(mundo)
    sol.rotation_degrees = Vector3(-50, 40, 0)
    add_child(sol)
    # La cámara gira alrededor y siempre ve todos los objetos.
    var camara = Camera3D.new()
    camara.keep_aspect = Camera3D.KEEP_WIDTH
    camara.fov = 60
    camara.position = Vector3(0, 17, 21)
    camara.rotation_degrees.x = -39
    giro.add_child(camara)
    add_child(giro)
    var suelo = StaticBody3D.new()
    suelo.add_child(dibujo(BoxMesh.new(), Color.DIM_GRAY))
    suelo.add_child(CollisionShape3D.new())
    suelo.get_child(0).mesh.size = Vector3(30, 1, 30)
    suelo.get_child(1).shape = BoxShape3D.new()
    suelo.get_child(1).shape.size = Vector3(30, 1, 30)
    suelo.position.y = -0.5
    add_child(suelo)


func dibujo(malla, color):
    var nodo = MeshInstance3D.new()
    nodo.mesh = malla
    # Un material por objeto: así cada uno se dibuja aparte, que es el caso difícil.
    nodo.material_override = StandardMaterial3D.new()
    nodo.material_override.albedo_color = color
    return nodo


func preparar(paso):
    for nodo in puestos:
        nodo.queue_free()
    puestos = []
    # Mismos objetos y mismo recorrido de la cámara en todos los pasos, para poder comparar.
    seed(1)
    giro.rotation.y = 0
    sol.shadow_enabled = paso.sombras
    get_viewport().scaling_3d_scale = paso.escala
    for i in paso.objetos:
        var nodo = dibujo(mallas[i % 3], Color.from_hsv(randf(), 0.7, 0.9))
        nodo.position = Vector3(RADIO * sqrt(randf()), randf_range(0.5, 3), 0).rotated(Vector3.UP, randf() * TAU)
        nodo.scale = Vector3.ONE * 0.6
        puestos.append(nodo)
        add_child(nodo)
    for i in paso.cajas:
        var nodo = RigidBody3D.new()
        nodo.add_child(dibujo(mallas[0], Color.from_hsv(randf(), 0.7, 0.9)))
        nodo.add_child(CollisionShape3D.new())
        nodo.get_child(1).shape = BoxShape3D.new()
        nodo.position = Vector3(randf_range(-4, 4), 1 + i * 0.1, randf_range(-4, 4))
        puestos.append(nodo)
        add_child(nodo)


func medir():
    # El primer segundo no cuenta: se preparan los sombreadores.
    var inicio = Time.get_ticks_usec()
    for i in 5:
        await get_tree().process_frame
    while Time.get_ticks_usec() - inicio < 1000000:
        await get_tree().process_frame
    var tiempos = []
    var suma = 0.0
    var pausas = 0
    var antes = Time.get_ticks_usec()
    while suma < SEGUNDOS:
        await get_tree().process_frame
        var ahora = Time.get_ticks_usec()
        var tiempo = (ahora - antes) / 1000000.0
        antes = ahora
        # Más de un segundo sin dibujar: seguramente se ha salido de la app.
        if tiempo > 1.0 and pausas < 3:
            pausas += 1
            continue
        tiempos.append(tiempo)
        suma += tiempo
    tiempos.sort()
    # "Mínimo": los fps del 5 % de fotogramas más lentos, para notar los tirones.
    var lento = tiempos[int((tiempos.size() - 1) * 0.95)]
    var ventana = DisplayServer.window_get_size()
    JavaScriptBridge.eval("medida(%s)" % JSON.stringify({
        "fps": roundi(tiempos.size() / suma),
        "minimo": roundi(1.0 / maxf(lento, 0.001)),
        "pantalla": "%d×%d" % [ventana.x, ventana.y],
        "objetos": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_OBJECTS_IN_FRAME),
        "llamadas": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME),
        "triangulos": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME),
    }), true)
`;
