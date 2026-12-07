package expo.modules.hojas

import android.content.ClipData
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.pdf.LoadParams
import android.graphics.pdf.PdfDocument
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import androidx.core.content.FileProvider
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/**
 * Lo que el escáner hace con la cámara, para fotos y PDFs que vienen de afuera:
 * - `paginasDePdf`: cada página de un PDF a JPG (PdfRenderer).
 * - `detectarBordes`: las 4 esquinas del papel en la foto.
 * - `procesar`: endereza la hoja con esas esquinas y le aplica el filtro (fotocopia, color u original).
 * - `leerTexto`: el texto impreso de la hoja, leído en el teléfono (ML Kit), para saber qué papel es.
 */
class HojasModule : Module() {
  private val contexto get() = appContext.reactContext ?: throw CodedException("Sin contexto de Android")
  private val lector by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }

  override fun definition() = ModuleDefinition {
    Name("Hojas")

    // La app sabe por esto que el APK trae la cámara con puntas en vivo (uno viejo no la tiene).
    Constant("camaraEnVivo") { true }

    View(CamaraHojasView::class) {
      Events("onBordes", "onLista", "onFalla")
      Prop("linterna") { view: CamaraHojasView, prendida: Boolean? -> view.linterna = prendida ?: false }
      AsyncFunction("sacar") { view: CamaraHojasView, promise: Promise -> view.sacar(promise) }
      OnViewDestroys { view: CamaraHojasView -> view.liberar() }
    }

    // `clave`: la contraseña, si el PDF la tiene (los resúmenes de tarjeta suelen venir con el DNI).
    AsyncFunction("paginasDePdf") { uri: String, ancho: Int, clave: String? ->
      val salida = mutableListOf<String>()
      val lote = System.currentTimeMillis()
      abrirDescriptor(uri).use { fd ->
        abrirPdf(fd, clave).use { renderer ->
          for (i in 0 until renderer.pageCount) {
            renderer.openPage(i).use { page ->
              val escala = ancho.toFloat() / page.width
              // Tope de alto para tickets muy largos: no más de 4 veces el ancho.
              val alto = min((page.height * escala).roundToInt(), ancho * 4).coerceAtLeast(1)
              val bmp = Bitmap.createBitmap(ancho, alto, Bitmap.Config.ARGB_8888)
              bmp.eraseColor(Color.WHITE) // el PDF viene con fondo transparente
              page.render(bmp, null, Matrix().apply { setScale(escala, escala) }, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
              salida.add(guardar(bmp, "pdf-$lote-${i + 1}"))
              bmp.recycle()
            }
          }
        }
      }
      salida
    }

    AsyncFunction("detectarBordes") { uri: String ->
      val bmp = cargar(uri, 360)
      val r = detectarPapel(bmp)
      bmp.recycle()
      r
    }

    // PDF con una página por foto, cada página del tamaño de su foto (una factura apaisada sale
    // apaisada, un ticket sale largo): sin márgenes blancos. El lado largo mide lo que un A4 (842 pt).
    AsyncFunction("armarPdf") { uris: List<String>, destino: String ->
      val pdf = PdfDocument()
      try {
        uris.forEachIndexed { i, uri ->
          val bmp = cargar(uri, 2200)
          val k = 842f / max(bmp.width, bmp.height)
          val ancho = (bmp.width * k).roundToInt().coerceAtLeast(1)
          val alto = (bmp.height * k).roundToInt().coerceAtLeast(1)
          val pagina = pdf.startPage(PdfDocument.PageInfo.Builder(ancho, alto, i + 1).create())
          val pincel = Paint(Paint.FILTER_BITMAP_FLAG)
          pagina.canvas.drawBitmap(bmp, Matrix().apply { setScale(ancho.toFloat() / bmp.width, alto.toFloat() / bmp.height) }, pincel)
          pdf.finishPage(pagina)
          bmp.recycle()
        }
        val archivo = File(Uri.parse(destino).path ?: destino)
        archivo.parentFile?.mkdirs()
        FileOutputStream(archivo).use { pdf.writeTo(it) }
        Uri.fromFile(archivo).toString()
      } finally {
        pdf.close()
      }
    }

    // Varios archivos de una (WhatsApp, mail…): expo-sharing manda de a uno. Usa el FileProvider de
    // expo-sharing, que ya da acceso a la caché, donde se arman los PDF.
    AsyncFunction("compartirVarios") { uris: List<String>, tipo: String, titulo: String ->
      val autoridad = contexto.packageName + ".SharingFileProvider"
      val lista = ArrayList(uris.map { FileProvider.getUriForFile(contexto, autoridad, File(Uri.parse(it).path ?: it)) })
      if (lista.isEmpty()) throw CodedException("No hay archivos para compartir")
      val envio = Intent(Intent.ACTION_SEND_MULTIPLE).apply {
        type = tipo
        putParcelableArrayListExtra(Intent.EXTRA_STREAM, lista)
        // El permiso de lectura viaja con el ClipData: así llega a todos los archivos, no solo al primero.
        clipData = ClipData.newRawUri(null, lista[0]).also { c -> lista.drop(1).forEach { c.addItem(ClipData.Item(it)) } }
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      val menu = Intent.createChooser(envio, titulo).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      val actividad = appContext.currentActivity
      if (actividad != null) actividad.startActivity(menu) else contexto.startActivity(menu.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    AsyncFunction("leerTexto") { uri: String, promise: Promise ->
      val bmp = try {
        cargar(uri, 1600)
      } catch (e: Exception) {
        promise.reject("ERR_TEXTO", e.message ?: "No se pudo leer la imagen", e)
        return@AsyncFunction
      }
      lector.process(InputImage.fromBitmap(bmp, 0))
        .addOnSuccessListener { texto -> promise.resolve(texto.text) }
        .addOnFailureListener { e -> promise.reject("ERR_TEXTO", e.message ?: "No se pudo leer el texto", e) }
        .addOnCompleteListener { bmp.recycle() }
    }

    AsyncFunction("procesar") { uri: String, puntos: List<Double>?, filtro: String ->
      var bmp = cargar(uri, 2400)
      if (puntos != null && puntos.size == 8) {
        val derecha = enderezar(bmp, puntos)
        bmp.recycle()
        bmp = derecha
      }
      if (filtro == "fotocopia" || filtro == "color") filtrar(bmp, filtro == "fotocopia")
      val salida = guardar(bmp, "hoja-${System.currentTimeMillis()}-${(Math.random() * 1e6).toInt()}")
      bmp.recycle()
      salida
    }
  }

  /**
   * PdfRenderer, con contraseña si hace falta. Abrir con contraseña existe desde Android 15;
   * antes, un PDF protegido no se puede abrir. ERR_PDF_CLAVE: la pide o la que vino no sirve.
   * ERR_PDF_CLAVE_SIN_SOPORTE: tiene contraseña y este Android no sabe abrirlo.
   */
  private fun abrirPdf(fd: ParcelFileDescriptor, clave: String?): PdfRenderer {
    try {
      if (clave != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
        return PdfRenderer(fd, LoadParams.Builder().setPassword(clave).build())
      }
      return PdfRenderer(fd)
    } catch (e: SecurityException) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
        throw CodedException("ERR_PDF_CLAVE_SIN_SOPORTE", "El PDF tiene contraseña y este Android no puede abrirlo", e)
      }
      throw CodedException("ERR_PDF_CLAVE", if (clave == null) "El PDF tiene contraseña" else "La contraseña no es correcta", e)
    }
  }

  private fun abrirDescriptor(uri: String): ParcelFileDescriptor =
    if (uri.startsWith("content://")) {
      contexto.contentResolver.openFileDescriptor(Uri.parse(uri), "r") ?: throw CodedException("No se pudo abrir el archivo")
    } else {
      ParcelFileDescriptor.open(File(Uri.parse(uri).path ?: uri), ParcelFileDescriptor.MODE_READ_ONLY)
    }

  /** Carga la imagen (ya con la rotación aplicada desde JS) con el lado largo hasta `maxLado`. */
  private fun cargar(uri: String, maxLado: Int): Bitmap {
    val ruta = Uri.parse(uri).path ?: uri
    val medidas = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(ruta, medidas)
    var muestra = 1
    while (max(medidas.outWidth, medidas.outHeight) / (muestra * 2) >= maxLado) muestra *= 2
    val original = BitmapFactory.decodeFile(ruta, BitmapFactory.Options().apply { inSampleSize = muestra; inMutable = true })
      ?: throw CodedException("No se pudo leer la imagen")
    val lado = max(original.width, original.height)
    if (lado <= maxLado) return original
    val k = maxLado.toFloat() / lado
    val chica = Bitmap.createScaledBitmap(original, (original.width * k).roundToInt(), (original.height * k).roundToInt(), true)
    original.recycle()
    return chica.copy(Bitmap.Config.ARGB_8888, true).also { chica.recycle() }
  }

  private fun guardar(bmp: Bitmap, nombre: String): String {
    val archivo = File(contexto.cacheDir, "$nombre.jpg")
    FileOutputStream(archivo).use { bmp.compress(Bitmap.CompressFormat.JPEG, 90, it) }
    return Uri.fromFile(archivo).toString()
  }

  /** Lleva el cuadrilátero de `puntos` (0..1, en orden ai, ad, bd, bi) a un rectángulo derecho. */
  private fun enderezar(bmp: Bitmap, puntos: List<Double>): Bitmap {
    val w = bmp.width.toFloat()
    val h = bmp.height.toFloat()
    val src = FloatArray(8) { i -> (puntos[i] * if (i % 2 == 0) w else h).toFloat() }
    fun dist(a: Int, b: Int) = hypot(src[a * 2] - src[b * 2], src[a * 2 + 1] - src[b * 2 + 1])
    var ancho = max(dist(0, 1), dist(3, 2))
    var alto = max(dist(0, 3), dist(1, 2))
    val k = min(1f, 2400f / max(ancho, alto))
    ancho = max(1f, ancho * k)
    alto = max(1f, alto * k)
    val dst = floatArrayOf(0f, 0f, ancho, 0f, ancho, alto, 0f, alto)
    val m = Matrix()
    m.setPolyToPoly(src, 0, dst, 0, 4)
    val salida = Bitmap.createBitmap(ancho.roundToInt(), alto.roundToInt(), Bitmap.Config.ARGB_8888)
    salida.eraseColor(Color.WHITE)
    Canvas(salida).drawBitmap(bmp, m, Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG))
    return salida
  }

  /**
   * Fotocopia: divide cada punto por el "fondo" (lo más claro de su zona) para sacar sombras
   * y luz despareja; después blanco puro al papel y negro a la letra.
   * Color: lo mismo canal por canal y más suave, para que se vean sellos y firmas.
   */
  private fun filtrar(bmp: Bitmap, fotocopia: Boolean) {
    val w = bmp.width
    val h = bmp.height
    val px = IntArray(w * h)
    bmp.getPixels(px, 0, w, 0, 0, w, h)

    // Fondo: máximo de luminancia por bloque, suavizado entre bloques vecinos.
    val bloque = max(16, max(w, h) / 48)
    val bw = (w + bloque - 1) / bloque
    val bh = (h + bloque - 1) / bloque
    val maximo = IntArray(bw * bh)
    for (y in 0 until h) {
      val fila = (y / bloque) * bw
      for (x in 0 until w) {
        val l = luminancia(px[y * w + x])
        val b = fila + x / bloque
        if (l > maximo[b]) maximo[b] = l
      }
    }
    val fondo = FloatArray(bw * bh)
    for (by in 0 until bh) for (bx in 0 until bw) {
      var s = 0f
      var n = 0
      for (dy in -1..1) for (dx in -1..1) {
        val x = bx + dx
        val y = by + dy
        if (x in 0 until bw && y in 0 until bh) { s += maximo[y * bw + x]; n++ }
      }
      fondo[by * bw + bx] = max(40f, s / n)
    }

    val curva = IntArray(1024) { i ->
      val n = i / 1023f * 1.25f // cociente punto/fondo, de 0 a 1,25
      val t = if (fotocopia) ((n - 0.45f) / 0.42f).coerceIn(0f, 1f).pow(1.6f) else ((n - 0.1f) / 0.78f).coerceIn(0f, 1f)
      (t * 255).roundToInt()
    }
    fun mapear(v: Int, f: Float): Int = curva[((v / f) / 1.25f * 1023).toInt().coerceIn(0, 1023)]

    for (y in 0 until h) {
      // Interpolación bilineal del fondo entre los centros de los bloques.
      val fy = ((y + 0.5f) / bloque - 0.5f).coerceIn(0f, (bh - 1).toFloat())
      val y0 = fy.toInt()
      val y1 = min(y0 + 1, bh - 1)
      val ty = fy - y0
      for (x in 0 until w) {
        val fx = ((x + 0.5f) / bloque - 0.5f).coerceIn(0f, (bw - 1).toFloat())
        val x0 = fx.toInt()
        val x1 = min(x0 + 1, bw - 1)
        val tx = fx - x0
        val f = (fondo[y0 * bw + x0] * (1 - tx) + fondo[y0 * bw + x1] * tx) * (1 - ty) +
          (fondo[y1 * bw + x0] * (1 - tx) + fondo[y1 * bw + x1] * tx) * ty
        val c = px[y * w + x]
        px[y * w + x] = if (fotocopia) {
          val v = mapear(luminancia(c), f)
          Color.rgb(v, v, v)
        } else {
          Color.rgb(mapear(Color.red(c), f), mapear(Color.green(c), f), mapear(Color.blue(c), f))
        }
      }
    }
    bmp.setPixels(px, 0, w, 0, 0, w, h)
  }

}

/**
 * Busca el papel: lo más claro de la foto (umbral de Otsu), la mancha clara más grande,
 * y sus 4 puntas. La confianza baja si la mancha no se parece a un cuadrilátero
 * o si ocupa casi toda la foto o muy poco.
 */
internal fun detectarPapel(bmp: Bitmap): Map<String, Any> {
  val w = bmp.width
  val h = bmp.height
  val px = IntArray(w * h)
  bmp.getPixels(px, 0, w, 0, 0, w, h)
  val gris = IntArray(w * h) { i -> luminancia(px[i]) }

  // Umbral de Otsu.
  val hist = IntArray(256)
  gris.forEach { hist[it]++ }
  val total = gris.size
  var suma = 0.0
  for (i in 0 until 256) suma += i * hist[i].toDouble()
  var sumaB = 0.0
  var pesoB = 0
  var mejor = 0.0
  var umbral = 128
  var contraste = 0.0
  for (t in 0 until 256) {
    pesoB += hist[t]
    if (pesoB == 0) continue
    val pesoF = total - pesoB
    if (pesoF == 0) break
    sumaB += t * hist[t].toDouble()
    val mB = sumaB / pesoB
    val mF = (suma - sumaB) / pesoF
    val entre = pesoB.toDouble() * pesoF * (mB - mF) * (mB - mF)
    if (entre > mejor) {
      mejor = entre
      umbral = t
      contraste = mF - mB
    }
  }

  // Mancha clara más grande (vecinos de a 4).
  val etiqueta = IntArray(w * h)
  val pila = IntArray(w * h)
  var mayor = 0
  var mayorTam = 0
  var actual = 0
  for (inicio in 0 until w * h) {
    if (gris[inicio] <= umbral || etiqueta[inicio] != 0) continue
    actual++
    var tope = 0
    var tam = 0
    pila[tope++] = inicio
    etiqueta[inicio] = actual
    while (tope > 0) {
      val p = pila[--tope]
      tam++
      val x = p % w
      val y = p / w
      if (x > 0) { val q = p - 1; if (etiqueta[q] == 0 && gris[q] > umbral) { etiqueta[q] = actual; pila[tope++] = q } }
      if (x < w - 1) { val q = p + 1; if (etiqueta[q] == 0 && gris[q] > umbral) { etiqueta[q] = actual; pila[tope++] = q } }
      if (y > 0) { val q = p - w; if (etiqueta[q] == 0 && gris[q] > umbral) { etiqueta[q] = actual; pila[tope++] = q } }
      if (y < h - 1) { val q = p + w; if (etiqueta[q] == 0 && gris[q] > umbral) { etiqueta[q] = actual; pila[tope++] = q } }
    }
    if (tam > mayorTam) {
      mayorTam = tam
      mayor = actual
    }
  }

  val todo = listOf(0.0, 0.0, 1.0, 0.0, 1.0, 1.0, 0.0, 1.0)
  if (mayor == 0) return mapOf("puntos" to todo, "confianza" to 0.0, "contraste" to contraste)

  // Puntas: arriba-izq (min x+y), arriba-der (max x-y), abajo-der (max x+y), abajo-izq (min x-y).
  var ai = 0; var ad = 0; var bd = 0; var bi = 0
  var minS = Int.MAX_VALUE; var maxD = Int.MIN_VALUE; var maxS = Int.MIN_VALUE; var minD = Int.MAX_VALUE
  for (p in 0 until w * h) {
    if (etiqueta[p] != mayor) continue
    val x = p % w
    val y = p / w
    if (x + y < minS) { minS = x + y; ai = p }
    if (x - y > maxD) { maxD = x - y; ad = p }
    if (x + y > maxS) { maxS = x + y; bd = p }
    if (x - y < minD) { minD = x - y; bi = p }
  }
  val esquinas = listOf(ai, ad, bd, bi).flatMap { listOf((it % w).toDouble(), (it / w).toDouble()) }

  // Área del cuadrilátero (fórmula del zapato).
  var area = 0.0
  for (i in 0 until 4) {
    val j = (i + 1) % 4
    area += esquinas[i * 2] * esquinas[j * 2 + 1] - esquinas[j * 2] * esquinas[i * 2 + 1]
  }
  area = abs(area) / 2
  val relleno = if (area > 0) mayorTam / area else 0.0 // cuánto de la figura es papel
  val cubre = area / total // cuánto de la foto ocupa

  var confianza = min(1.0, relleno) * 0.7 + 0.3
  if (cubre < 0.12) confianza *= 0.4
  if (cubre > 0.96) confianza *= 0.6 // la foto ya es casi toda papel: puede que no haya bordes
  if (relleno < 0.8) confianza *= 0.6

  // Si ocupa casi toda la foto, mejor no recortar.
  val puntos = if (cubre > 0.96) todo else esquinas.mapIndexed { i, v -> v / (if (i % 2 == 0) w - 1 else h - 1) }
  // contraste: cuánto más clara es la parte clara que la oscura (0 a 255). En una foto sin papel es bajo.
  return mapOf("puntos" to puntos, "confianza" to confianza, "contraste" to contraste)
}

internal fun luminancia(c: Int): Int = (Color.red(c) * 299 + Color.green(c) * 587 + Color.blue(c) * 114) / 1000
