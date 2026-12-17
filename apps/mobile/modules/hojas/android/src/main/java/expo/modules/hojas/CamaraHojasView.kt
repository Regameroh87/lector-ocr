package expo.modules.hojas

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Matrix
import android.media.MediaActionSound
import android.net.Uri
import android.os.SystemClock
import android.util.Log
import android.util.Size
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.UseCaseGroup
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.max

class BordesEvento(
  /** Esquinas del papel en proporción de lo que se ve (0 a 1): ai, ad, bd, bi como [x, y, …]. */
  @Field val puntos: List<Double>,
  @Field val confianza: Double
) : Record

class FallaEvento(@Field val mensaje: String) : Record

/**
 * La cámara de escanear: muestra la imagen y, en cada cuadro, busca el papel con el mismo detector
 * que usa Revisar (`detectarPapel`, a 360 px) y avisa dónde están sus puntas. Todo se recorta a lo
 * que se ve (ViewPort), así las puntas, el visor y la foto sacada coinciden.
 */
@SuppressLint("ViewConstructor")
class CamaraHojasView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onBordes by EventDispatcher<BordesEvento>()
  private val onLista by EventDispatcher<Unit>()
  private val onFalla by EventDispatcher<FallaEvento>()

  private val vista = PreviewView(context).apply {
    // TextureView: respeta las esquinas redondeadas del visor.
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
    scaleType = PreviewView.ScaleType.FILL_CENTER
  }
  private val analizador: ExecutorService = Executors.newSingleThreadExecutor()
  private var proveedor: ProcessCameraProvider? = null
  private var camara: Camera? = null
  private var preview: Preview? = null
  private var analisis: ImageAnalysis? = null
  private var captura: ImageCapture? = null
  private var conectada = false
  private var liberada = false
  private var ultimo = 0L
  private val sonido by lazy { MediaActionSound().apply { load(MediaActionSound.SHUTTER_CLICK) } }

  var linterna = false
    set(v) {
      field = v
      camara?.cameraControl?.enableTorch(v)
    }

  // La vista previa agrega su TextureView después; sin esto React Native no la acomoda y queda en negro.
  override val shouldUseAndroidLayout = true

  init {
    addView(vista)
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    measureChild(vista, widthMeasureSpec, heightMeasureSpec)
    setMeasuredDimension(resolveSize(vista.measuredWidth, widthMeasureSpec), resolveSize(vista.measuredHeight, heightMeasureSpec))
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    vista.layout(0, 0, right - left, bottom - top)
    // El ViewPort sale del tamaño del visor: se conecta la cámara recién cuando ya tiene medida.
    if (!conectada && right - left > 0 && bottom - top > 0) {
      conectada = true
      vista.post { conectar() }
    }
  }

  private fun conectar() {
    val futuro = ProcessCameraProvider.getInstance(context)
    futuro.addListener({
      if (liberada) return@addListener
      try {
        val p = futuro.get()
        proveedor = p
        val cuatroTercios = AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY
        val pv = Preview.Builder()
          .setResolutionSelector(ResolutionSelector.Builder().setAspectRatioStrategy(cuatroTercios).build())
          .build()
          .also { it.surfaceProvider = vista.surfaceProvider }
        val an = ImageAnalysis.Builder()
          .setResolutionSelector(
            ResolutionSelector.Builder()
              .setAspectRatioStrategy(cuatroTercios)
              .setResolutionStrategy(ResolutionStrategy(Size(640, 480), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER))
              .build()
          )
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
          .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
          .build()
          .also { it.setAnalyzer(analizador) { img -> analizar(img) } }
        val cap = ImageCapture.Builder()
          .setResolutionSelector(
            ResolutionSelector.Builder()
              .setAspectRatioStrategy(cuatroTercios)
              // Unos 12 MP alcanzan para leer una factura; Revisar la achica a 2400 px igual.
              .setResolutionStrategy(ResolutionStrategy(Size(4000, 3000), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER))
              .build()
          )
          .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
          .setJpegQuality(92)
          .build()
        val grupo = UseCaseGroup.Builder().addUseCase(pv).addUseCase(an).addUseCase(cap)
        vista.viewPort?.let { grupo.setViewPort(it) }
        val duenio = appContext.currentActivity as? LifecycleOwner ?: throw IllegalStateException("Sin pantalla activa")
        p.unbind(*listOfNotNull(preview, analisis, captura).toTypedArray())
        camara = p.bindToLifecycle(duenio, CameraSelector.DEFAULT_BACK_CAMERA, grupo.build())
        preview = pv
        analisis = an
        captura = cap
        if (linterna) camara?.cameraControl?.enableTorch(true)
        onLista(Unit)
      } catch (e: Exception) {
        onFalla(FallaEvento(e.message ?: e.javaClass.simpleName))
      }
    }, ContextCompat.getMainExecutor(context))
  }

  /** Un cuadro de la cámara: se recorta a lo que se ve, se endereza, se achica y se buscan las puntas. */
  private fun analizar(img: ImageProxy) {
    try {
      val ahora = SystemClock.uptimeMillis()
      if (ahora - ultimo < 80) return
      ultimo = ahora
      val completa = img.toBitmap()
      val r = img.cropRect
      val recorte = if (r.width() in 1 until completa.width || r.height() in 1 until completa.height) {
        Bitmap.createBitmap(completa, r.left, r.top, r.width(), r.height())
      } else {
        completa
      }
      val k = 360f / max(recorte.width, recorte.height)
      val m = Matrix().apply {
        postScale(k, k)
        postRotate(img.imageInfo.rotationDegrees.toFloat())
      }
      val chica = Bitmap.createBitmap(recorte, 0, 0, recorte.width, recorte.height, m, true)
      if (recorte !== completa) recorte.recycle()
      completa.recycle()
      val d = detectarPapel(chica)
      chica.recycle()
      @Suppress("UNCHECKED_CAST")
      val puntos = d["puntos"] as List<Double>
      val contraste = d["contraste"] as Double
      val apoyo = d["apoyo"] as Double
      // En vivo se pide más que en una foto suelta: el borde de una hoja de verdad se despega de lo que
      // la rodea (en casi todo su contorno), y si la mancha toca dos o más bordes del cuadro es la mesa
      // o una pared, no una hoja entera a la vista.
      val tocaBorde = puntos.chunked(2).count { (x, y) -> x < 0.015 || x > 0.985 || y < 0.015 || y > 0.985 }
      val confianza = if (contraste < 25 || apoyo < 0.5 || tocaBorde >= 2) 0.0 else d["confianza"] as Double
      post { if (!liberada) onBordes(BordesEvento(puntos, confianza)) }
    } catch (e: Exception) {
      // Un cuadro que no se pudo leer no importa: viene otro enseguida.
      Log.w("CamaraHojas", "cuadro", e)
    } finally {
      img.close()
    }
  }

  /** Saca la foto (recortada a lo que se ve) y devuelve el JPG en la caché. */
  fun sacar(promise: Promise) {
    val cap = captura ?: return promise.reject("ERR_CAMARA", "La cámara todavía no está lista", null)
    val archivo = File(context.cacheDir, "escaneo-${System.currentTimeMillis()}.jpg")
    sonido.play(MediaActionSound.SHUTTER_CLICK)
    cap.takePicture(
      ImageCapture.OutputFileOptions.Builder(archivo).build(),
      ContextCompat.getMainExecutor(context),
      object : ImageCapture.OnImageSavedCallback {
        override fun onImageSaved(salida: ImageCapture.OutputFileResults) {
          promise.resolve(Uri.fromFile(archivo).toString())
        }

        override fun onError(e: ImageCaptureException) {
          promise.reject("ERR_CAMARA", e.message ?: "No se pudo sacar la foto", e)
        }
      }
    )
  }

  fun liberar() {
    liberada = true
    proveedor?.unbind(*listOfNotNull(preview, analisis, captura).toTypedArray())
    analisis?.clearAnalyzer()
    analizador.shutdown()
    camara = null
  }
}

