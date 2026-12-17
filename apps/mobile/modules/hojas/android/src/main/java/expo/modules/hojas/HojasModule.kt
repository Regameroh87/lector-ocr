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
import android.media.ExifInterface
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.Locale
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
      abrirDescriptor(uri).use { fd ->
        abrirPdf(fd, clave).use { renderer -> paginas(renderer, 0, renderer.pageCount, ancho) }
      }
    }

    // Un tramo de páginas [desde, hasta) y cuántas tiene el PDF en total: así JS muestra el avance
    // ("página 37 de 120") y no convierte las páginas que después no van a entrar.
    AsyncFunction("paginasDePdfTramo") { uri: String, ancho: Int, clave: String?, desde: Int, hasta: Int ->
      abrirDescriptor(uri).use { fd ->
        abrirPdf(fd, clave).use { renderer ->
          mapOf("paginas" to paginas(renderer, desde, hasta, ancho), "total" to renderer.pageCount)
        }
      }
    }

    AsyncFunction("detectarBordes") { uri: String ->
      val bmp = cargar(uri, 360)
      val r = detectarPapel(bmp)
      bmp.recycle()
      r
    }

    // PDF con una página por foto, cada página del tamaño de su foto (una factura apaisada sale
    // apaisada, un ticket sale largo): sin márgenes blancos. El lado largo mide lo que un A4 (842 pt).
    // El JPG de cada hoja va adentro tal cual (pesa lo mismo que la foto); con `maxLado` o `calidad`
    // se achica antes: es el "comprimir".
    AsyncFunction("armarPdf") { uris: List<String>, destino: String, maxLado: Int?, calidad: Int? ->
      val paginas = uris.map { jpgDe(it, maxLado, calidad) }
      val archivo = File(Uri.parse(destino).path ?: destino)
      archivo.parentFile?.mkdirs()
      escribirPdf(paginas, archivo)
      Uri.fromFile(archivo).toString()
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
  /** El JPG de una hoja para el PDF: el archivo tal cual si se puede, o achicado y recomprimido. */
  private fun jpgDe(uri: String, maxLado: Int?, calidad: Int?): Jpg {
    val ruta = Uri.parse(uri).path ?: uri
    if (maxLado == null && calidad == null) {
      val bytes = File(ruta).readBytes()
      val sof = leerSof(bytes)
      val giro = try {
        ExifInterface(ruta).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
      } catch (_: Exception) {
        ExifInterface.ORIENTATION_NORMAL
      }
      // Gris o color y derecho: va tal cual. CMYK o girado por EXIF (el PDF no lo lee): se rehace.
      val derecho = giro == ExifInterface.ORIENTATION_NORMAL || giro == ExifInterface.ORIENTATION_UNDEFINED
      if (sof != null && (sof.componentes == 1 || sof.componentes == 3) && derecho) return Jpg(bytes, sof.ancho, sof.alto, sof.componentes)
    }
    val bmp = cargar(uri, maxLado ?: 2400)
    val salida = ByteArrayOutputStream()
    bmp.compress(Bitmap.CompressFormat.JPEG, calidad ?: 90, salida)
    val jpg = Jpg(salida.toByteArray(), bmp.width, bmp.height, 3)
    bmp.recycle()
    return jpg
  }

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

  /** Las páginas [desde, hasta) como JPG en la caché, de a una: cada bitmap se suelta apenas se guarda. */
  private fun paginas(renderer: PdfRenderer, desde: Int, hasta: Int, ancho: Int): List<String> {
    val salida = mutableListOf<String>()
    val lote = System.currentTimeMillis()
    for (i in max(0, desde) until min(hasta, renderer.pageCount)) {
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
    return salida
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
 * Busca el papel. Prueba varios cortes de "lo claro" (Otsu sobre toda la foto y Otsu otra vez dentro
 * de lo claro), en brillo y en "blanco" (el menor de R, G y B: separa el papel de una mesa de madera o
 * de color), y se queda con la mancha que más parece una hoja: un cuadrilátero lleno, entero dentro
 * del cuadro y con borde (más clara adentro que afuera). Con un solo corte, algo oscuro en la foto (los
 * zapatos, el piso) hacía que una mesa clara contara como papel junto con la hoja.
 *
 * `confianza` (0 a 1) baja si la mancha no se parece a un cuadrilátero, si ocupa casi toda la foto o
 * muy poco, o si no tiene borde. `contraste`: cuánto más clara es la hoja justo adentro de su borde que
 * justo afuera (0 a 255). `apoyo`: qué parte del borde se despega del fondo (0 a 1).
 */
internal fun detectarPapel(bmp: Bitmap): Map<String, Any> {
  val w = bmp.width
  val h = bmp.height
  val px = IntArray(w * h)
  bmp.getPixels(px, 0, w, 0, 0, w, h)
  val gris = IntArray(w * h) { i -> luminancia(px[i]) }
  val blanco = IntArray(w * h) { i -> val c = px[i]; min(Color.red(c), min(Color.green(c), Color.blue(c))) }
  val etiqueta = IntArray(w * h)
  val pila = IntArray(w * h)

  var mejor: Mancha? = null
  for (canal in arrayOf(gris, blanco)) {
    val primero = otsu(canal, 0) ?: continue
    // Dentro de lo claro, otro corte: si lo claro era la mesa junto con la hoja, acá se separan.
    val segundo = otsu(canal, primero.umbral + 1)
    for (corte in listOfNotNull(primero, segundo)) {
      for (m in manchas(canal, corte.umbral, w, h, etiqueta, pila, gris, blanco)) {
        if (mejor == null || m.puntaje > mejor.puntaje) mejor = m
      }
    }
  }

  val todo = listOf(0.0, 0.0, 1.0, 0.0, 1.0, 1.0, 0.0, 1.0)
  val m = mejor ?: return mapOf("puntos" to todo, "confianza" to 0.0, "contraste" to 0.0, "apoyo" to 0.0)
  // Si ocupa casi toda la foto, mejor no recortar.
  val puntos = if (m.cubre > 0.96) todo else m.puntos
  return mapOf("puntos" to puntos, "confianza" to m.confianza, "contraste" to m.contraste, "apoyo" to m.apoyo)
}

private class Corte(val umbral: Int)

private class Mancha(
  val puntos: List<Double>,
  val confianza: Double,
  /** Para elegir entre manchas: además de la confianza, que no siga fuera del cuadro y que no sea chica. */
  val puntaje: Double,
  val contraste: Double,
  val apoyo: Double,
  val cubre: Double
)

/** Umbral de Otsu entre los valores de `desde` para arriba; null si son muy pocos o no hay corte. */
private fun otsu(canal: IntArray, desde: Int): Corte? {
  val hist = IntArray(256)
  var total = 0
  for (v in canal) if (v >= desde) { hist[v]++; total++ }
  if (total < canal.size * 0.04) return null
  var suma = 0.0
  for (i in desde until 256) suma += i * hist[i].toDouble()
  var sumaB = 0.0
  var pesoB = 0
  var mejor = 0.0
  var umbral = -1
  for (t in desde until 256) {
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
    }
  }
  return if (umbral < 0) null else Corte(umbral)
}

/**
 * Las manchas más claras que `umbral` (vecinos de a 4): las 3 más grandes que pasen el 3 % de la foto
 * (las demás son letras, vetas de la mesa o reflejos), con sus puntas y cuánto parecen una hoja.
 */
private fun manchas(canal: IntArray, umbral: Int, w: Int, h: Int, etiqueta: IntArray, pila: IntArray, gris: IntArray, blanco: IntArray): List<Mancha> {
  val n = w * h
  etiqueta.fill(0)
  var tams = IntArray(1024)
  var actual = 0
  for (inicio in 0 until n) {
    if (canal[inicio] <= umbral || etiqueta[inicio] != 0) continue
    actual++
    if (actual >= tams.size) tams = tams.copyOf(tams.size * 2)
    var tope = 0
    var tam = 0
    pila[tope++] = inicio
    etiqueta[inicio] = actual
    while (tope > 0) {
      val p = pila[--tope]
      tam++
      val x = p % w
      val y = p / w
      if (x > 0) { val q = p - 1; if (etiqueta[q] == 0 && canal[q] > umbral) { etiqueta[q] = actual; pila[tope++] = q } }
      if (x < w - 1) { val q = p + 1; if (etiqueta[q] == 0 && canal[q] > umbral) { etiqueta[q] = actual; pila[tope++] = q } }
      if (y > 0) { val q = p - w; if (etiqueta[q] == 0 && canal[q] > umbral) { etiqueta[q] = actual; pila[tope++] = q } }
      if (y < h - 1) { val q = p + w; if (etiqueta[q] == 0 && canal[q] > umbral) { etiqueta[q] = actual; pila[tope++] = q } }
    }
    tams[actual] = tam
  }
  val elegidas = (1..actual).filter { tams[it] >= n * 0.03 }.sortedByDescending { tams[it] }.take(3)
  if (elegidas.isEmpty()) return emptyList()
  val indice = IntArray(actual + 1) { -1 }
  elegidas.forEachIndexed { j, l -> indice[l] = j }

  // Puntas: arriba-izq (min x+y), arriba-der (max x-y), abajo-der (max x+y), abajo-izq (min x-y).
  val k = elegidas.size
  val minS = IntArray(k) { Int.MAX_VALUE }
  val maxD = IntArray(k) { Int.MIN_VALUE }
  val maxS = IntArray(k) { Int.MIN_VALUE }
  val minD = IntArray(k) { Int.MAX_VALUE }
  val puntas = IntArray(k * 4)
  // De dónde a dónde va la mancha en cada fila: el área con los huecos (letras, el QR) rellenos.
  val desdeX = IntArray(k * h) { Int.MAX_VALUE }
  val hastaX = IntArray(k * h) { -1 }
  for (p in 0 until n) {
    val l = etiqueta[p]
    if (l == 0) continue
    val j = indice[l]
    if (j < 0) continue
    val x = p % w
    val y = p / w
    if (x + y < minS[j]) { minS[j] = x + y; puntas[j * 4] = p }
    if (x - y > maxD[j]) { maxD[j] = x - y; puntas[j * 4 + 1] = p }
    if (x + y > maxS[j]) { maxS[j] = x + y; puntas[j * 4 + 2] = p }
    if (x - y < minD[j]) { minD[j] = x - y; puntas[j * 4 + 3] = p }
    if (x < desdeX[j * h + y]) desdeX[j * h + y] = x
    if (x > hastaX[j * h + y]) hastaX[j * h + y] = x
  }

  return elegidas.indices.map { j ->
    val q = DoubleArray(8)
    for (i in 0 until 4) {
      val p = puntas[j * 4 + i]
      q[i * 2] = (p % w).toDouble()
      q[i * 2 + 1] = (p / w).toDouble()
    }
    // Área del cuadrilátero (fórmula del zapato).
    var area = 0.0
    for (i in 0 until 4) {
      val s = (i + 1) % 4
      area += q[i * 2] * q[s * 2 + 1] - q[s * 2] * q[i * 2 + 1]
    }
    area = abs(area) / 2
    var lleno = 0L
    for (y in 0 until h) {
      val hasta = hastaX[j * h + y]
      if (hasta >= 0) lleno += hasta - desdeX[j * h + y] + 1
    }
    val relleno = if (area > 0) lleno / area else 0.0 // cuánto de la figura es papel
    val cubre = area / n // cuánto de la foto ocupa
    var base = min(1.0, relleno) * 0.7 + 0.3
    if (cubre < 0.12) base *= 0.4
    if (cubre > 0.96) base *= 0.6 // la foto ya es casi toda papel: puede que no haya bordes
    if (relleno < 0.8) base *= 0.6

    val puntos = q.mapIndexed { i, v -> v / (if (i % 2 == 0) w - 1 else h - 1) }
    // Dos o más puntas pegadas al borde de la foto: la mancha sigue afuera (la mesa, una pared).
    val toca = puntos.chunked(2).count { (x, y) -> x < 0.015 || x > 0.985 || y < 0.015 || y > 0.985 }
    val (apoyo, contraste) = borde(q, gris, blanco, w, h)
    Mancha(
      puntos = puntos,
      confianza = base * (0.5 + 0.5 * apoyo),
      // Una caja impresa dentro de la hoja también es un cuadrilátero claro: por eso pesan el borde y el tamaño.
      puntaje = base * apoyo * (if (toca >= 2) 1.0 - 0.2 * toca else 1.0) * min(1.0, 0.5 + cubre),
      contraste = contraste,
      apoyo = apoyo,
      cubre = cubre
    )
  }
}

/**
 * Si la mancha tiene borde de hoja: a lo largo de cada lado, un poco adentro tiene que ser más clara (o
 * más blanca) que un poco afuera. Devuelve qué parte de las muestras lo cumple y la diferencia promedio.
 * Lo que cae fuera de la foto no cuenta; si casi nada se ve, no se sabe: 1 y 0.
 */
private fun borde(q: DoubleArray, gris: IntArray, blanco: IntArray, w: Int, h: Int): Pair<Double, Double> {
  val d = max(3.0, max(w, h) * 0.025)
  val cx = (q[0] + q[2] + q[4] + q[6]) / 4
  val cy = (q[1] + q[3] + q[5] + q[7]) / 4
  fun prom(c: IntArray, x: Double, y: Double): Double {
    val px = x.roundToInt()
    val py = y.roundToInt()
    var s = 0
    for (dy in -1..1) for (dx in -1..1) s += c[(py + dy) * w + px + dx]
    return s / 9.0
  }
  var validas = 0
  var buenas = 0
  var suma = 0.0
  for (i in 0 until 4) {
    val s = (i + 1) % 4
    val ax = q[i * 2]
    val ay = q[i * 2 + 1]
    val bx = q[s * 2]
    val by = q[s * 2 + 1]
    val largo = hypot(bx - ax, by - ay)
    if (largo < 1) continue
    // La normal del lado, hacia afuera de la mancha.
    var nx = (by - ay) / largo
    var ny = -(bx - ax) / largo
    if (((ax + bx) / 2 - cx) * nx + ((ay + by) / 2 - cy) * ny < 0) {
      nx = -nx
      ny = -ny
    }
    // 12 muestras por lado, sin las puntas.
    for (m in 1..12) {
      val t = m / 13.0
      val x = ax + (bx - ax) * t
      val y = ay + (by - ay) * t
      val ox = x + nx * d
      val oy = y + ny * d
      val ix = x - nx * d
      val iy = y - ny * d
      if (ox < 1 || oy < 1 || ox > w - 2 || oy > h - 2 || ix < 1 || iy < 1 || ix > w - 2 || iy > h - 2) continue
      validas++
      val dif = max(prom(gris, ix, iy) - prom(gris, ox, oy), prom(blanco, ix, iy) - prom(blanco, ox, oy))
      suma += dif
      if (dif >= 20) buenas++
    }
  }
  return if (validas < 6) Pair(1.0, 0.0) else Pair(buenas.toDouble() / validas, suma / validas)
}

internal fun luminancia(c: Int): Int = (Color.red(c) * 299 + Color.green(c) * 587 + Color.blue(c) * 114) / 1000

internal class Jpg(val bytes: ByteArray, val ancho: Int, val alto: Int, val componentes: Int)

/** Medidas y canales de un JPG, leídos del encabezado (SOF), sin abrir la imagen. null si no es un JPG. */
internal fun leerSof(b: ByteArray): Jpg? {
  fun u(i: Int) = b[i].toInt() and 0xFF
  if (b.size < 4 || u(0) != 0xFF || u(1) != 0xD8) return null
  var i = 2
  while (i + 9 < b.size) {
    if (u(i) != 0xFF) { i++; continue }
    val m = u(i + 1)
    if (m == 0xFF || m == 0x01 || m in 0xD0..0xD8) { i++; continue }
    if (m in 0xC0..0xCF && m != 0xC4 && m != 0xC8 && m != 0xCC) {
      return Jpg(b, (u(i + 7) shl 8) or u(i + 8), (u(i + 5) shl 8) or u(i + 6), u(i + 9))
    }
    i += 2 + ((u(i + 2) shl 8) or u(i + 3))
  }
  return null
}

/**
 * Un PDF chico escrito a mano: una página por JPG, del tamaño del JPG (lado largo 842 pt), con la
 * imagen adentro sin volver a comprimirla (DCTDecode). PdfDocument de Android la guardaba sin
 * comprimir y una hoja de 190 KB terminaba en un PDF de 1 MB.
 */
internal fun escribirPdf(paginas: List<Jpg>, archivo: File) {
  BufferedOutputStream(FileOutputStream(archivo)).use { out ->
    var pos = 0L
    val lugares = LongArray(2 + 3 * paginas.size)
    fun w(t: String) { val b = t.toByteArray(Charsets.ISO_8859_1); out.write(b); pos += b.size }
    fun obj(n: Int) { lugares[n - 1] = pos; w("$n 0 obj\n") }
    fun num(v: Double) = String.format(Locale.US, "%.2f", v)
    w("%PDF-1.4\n")
    out.write(byteArrayOf(0x25, 0xE2.toByte(), 0xE3.toByte(), 0xCF.toByte(), 0xD3.toByte(), 0x0A)); pos += 6
    obj(1); w("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    obj(2); w("<< /Type /Pages /Count ${paginas.size} /Kids [${paginas.indices.joinToString(" ") { "${3 + 3 * it} 0 R" }}] >>\nendobj\n")
    paginas.forEachIndexed { i, p ->
      val k = 842.0 / max(p.ancho, p.alto)
      val ancho = num(p.ancho * k)
      val alto = num(p.alto * k)
      obj(3 + 3 * i)
      w("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 $ancho $alto] /Resources << /XObject << /Im0 ${5 + 3 * i} 0 R >> >> /Contents ${4 + 3 * i} 0 R >>\nendobj\n")
      val dibujo = "q $ancho 0 0 $alto 0 0 cm /Im0 Do Q"
      obj(4 + 3 * i); w("<< /Length ${dibujo.length} >>\nstream\n$dibujo\nendstream\nendobj\n")
      obj(5 + 3 * i)
      val color = if (p.componentes == 1) "/DeviceGray" else "/DeviceRGB"
      w("<< /Type /XObject /Subtype /Image /Width ${p.ancho} /Height ${p.alto} /ColorSpace $color /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.size} >>\nstream\n")
      out.write(p.bytes); pos += p.bytes.size
      w("\nendstream\nendobj\n")
    }
    val xref = pos
    w("xref\n0 ${lugares.size + 1}\n0000000000 65535 f \n")
    lugares.forEach { w(String.format(Locale.US, "%010d 00000 n \n", it)) }
    w("trailer\n<< /Size ${lugares.size + 1} /Root 1 0 R >>\nstartxref\n$xref\n%%EOF\n")
  }
}
