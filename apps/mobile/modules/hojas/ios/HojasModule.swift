import CoreImage
import CoreImage.CIFilterBuiltins
import ExpoModulesCore
import PDFKit
import UIKit
import Vision

/// Lo mismo que la versión de Android, con herramientas de Apple:
/// PDFKit para los PDF, Vision para los bordes y Core Image para enderezar y filtrar.
public class HojasModule: Module {
  private let ci = CIContext()

  public func definition() -> ModuleDefinition {
    Name("Hojas")

    // `clave`: la contraseña, si el PDF la tiene (los resúmenes de tarjeta suelen venir con el DNI).
    AsyncFunction("paginasDePdf") { (uri: String, ancho: Int, clave: String?) -> [String] in
      let pdf = try self.abrirPdf(uri, clave)
      return try self.paginas(pdf, 0, pdf.pageCount, ancho)
    }

    // Un tramo de páginas [desde, hasta) y cuántas tiene el PDF en total: así JS muestra el avance
    // ("página 37 de 120") y no convierte las páginas que después no van a entrar.
    AsyncFunction("paginasDePdfTramo") { (uri: String, ancho: Int, clave: String?, desde: Int, hasta: Int) -> [String: Any] in
      let pdf = try self.abrirPdf(uri, clave)
      return ["paginas": try self.paginas(pdf, desde, hasta, ancho), "total": pdf.pageCount]
    }

    AsyncFunction("detectarBordes") { (uri: String) -> [String: Any] in
      let todo: [Double] = [0, 0, 1, 0, 1, 1, 0, 1]
      guard let img = self.cargar(uri), let cg = self.ci.createCGImage(img, from: img.extent) else {
        return ["puntos": todo, "confianza": 0.0]
      }
      let pedido = VNDetectRectanglesRequest()
      pedido.minimumAspectRatio = 0.1
      pedido.maximumAspectRatio = 1
      pedido.minimumSize = 0.2
      pedido.quadratureTolerance = 30
      pedido.maximumObservations = 1
      try VNImageRequestHandler(cgImage: cg).perform([pedido])
      guard let r = pedido.results?.first else { return ["puntos": todo, "confianza": 0.0] }
      // Vision cuenta y desde abajo.
      let p = [r.topLeft, r.topRight, r.bottomRight, r.bottomLeft].flatMap { [Double($0.x), Double(1 - $0.y)] }
      return ["puntos": p, "confianza": Double(r.confidence)]
    }

    // El texto impreso de la hoja, leído en el teléfono (Vision), para saber qué papel es.
    AsyncFunction("leerTexto") { (uri: String) -> String in
      guard let img = self.cargar(uri), let cg = self.ci.createCGImage(img, from: img.extent) else { return "" }
      let pedido = VNRecognizeTextRequest()
      pedido.recognitionLevel = .fast
      pedido.recognitionLanguages = ["es-ES"]
      try VNImageRequestHandler(cgImage: cg).perform([pedido])
      return (pedido.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
    }

    AsyncFunction("procesar") { (uri: String, puntos: [Double]?, filtro: String) -> String in
      guard var img = self.cargar(uri) else { throw Exception(name: "ImagenInvalida", description: "No se pudo leer la imagen") }
      if let p = puntos, p.count == 8 {
        let w = img.extent.width
        let h = img.extent.height
        // Core Image cuenta y desde abajo.
        func punto(_ i: Int) -> CIVector { CIVector(x: CGFloat(p[i * 2]) * w, y: (1 - CGFloat(p[i * 2 + 1])) * h) }
        let f = CIFilter.perspectiveCorrection()
        f.inputImage = img
        f.topLeft = punto(0).cgPoint
        f.topRight = punto(1).cgPoint
        f.bottomRight = punto(2).cgPoint
        f.bottomLeft = punto(3).cgPoint
        if let salida = f.outputImage { img = salida }
      }
      let lado = max(img.extent.width, img.extent.height)
      if lado > 2400 { img = img.transformed(by: CGAffineTransform(scaleX: 2400 / lado, y: 2400 / lado)) }
      if filtro == "fotocopia" || filtro == "color" { img = self.filtrar(img, fotocopia: filtro == "fotocopia") }
      guard let cg = self.ci.createCGImage(img, from: img.extent) else { throw Exception(name: "Proceso", description: "No se pudo procesar la hoja") }
      return try self.guardar(UIImage(cgImage: cg), "hoja-\(Int(Date().timeIntervalSince1970 * 1000))-\(Int.random(in: 0..<1_000_000))")
    }
  }

  private func cargar(_ uri: String) -> CIImage? {
    guard let url = URL(string: uri) else { return nil }
    return CIImage(contentsOf: url, options: [.applyOrientationProperty: true])
  }

  private func abrirPdf(_ uri: String, _ clave: String?) throws -> PDFDocument {
    guard let url = URL(string: uri), let pdf = PDFDocument(url: url) else {
      throw Exception(name: "PdfInvalido", description: "No se pudo abrir el PDF")
    }
    if pdf.isLocked && !(clave.map { pdf.unlock(withPassword: $0) } ?? false) {
      throw Exception(name: "ERR_PDF_CLAVE", description: clave == nil ? "El PDF tiene contraseña" : "La contraseña no es correcta", code: "ERR_PDF_CLAVE")
    }
    return pdf
  }

  /// Las páginas [desde, hasta) como JPG en la caché. Cada una se suelta de la memoria apenas se guarda
  /// (autoreleasepool): sin eso, un PDF de 100 hojas juntaba todas las imágenes hasta el final y la app se cerraba.
  private func paginas(_ pdf: PDFDocument, _ desde: Int, _ hasta: Int, _ ancho: Int) throws -> [String] {
    let inicio = max(0, desde)
    let fin = min(hasta, pdf.pageCount)
    guard inicio < fin else { return [] }
    let lote = Int(Date().timeIntervalSince1970 * 1000)
    var salida: [String] = []
    for i in inicio..<fin {
      try autoreleasepool {
        guard let pagina = pdf.page(at: i) else { return }
        let caja = pagina.bounds(for: .mediaBox)
        let escala = CGFloat(ancho) / caja.width
        let tam = CGSize(width: CGFloat(ancho), height: min(caja.height * escala, CGFloat(ancho * 4)))
        let formato = UIGraphicsImageRendererFormat()
        formato.scale = 1
        let imagen = UIGraphicsImageRenderer(size: tam, format: formato).image { ctx in
          UIColor.white.setFill()
          ctx.fill(CGRect(origin: .zero, size: tam))
          ctx.cgContext.translateBy(x: 0, y: caja.height * escala)
          ctx.cgContext.scaleBy(x: escala, y: -escala)
          pagina.draw(with: .mediaBox, to: ctx.cgContext)
        }
        salida.append(try self.guardar(imagen, "pdf-\(lote)-\(i + 1)"))
      }
    }
    return salida
  }

  private func guardar(_ imagen: UIImage, _ nombre: String) throws -> String {
    guard let datos = imagen.jpegData(compressionQuality: 0.9) else { throw Exception(name: "Jpg", description: "No se pudo guardar la hoja") }
    let archivo = FileManager.default.temporaryDirectory.appendingPathComponent("\(nombre).jpg")
    try datos.write(to: archivo)
    return archivo.absoluteString
  }

  /// Divide por el fondo (máximo de la zona, desenfocado) para sacar sombras, y después ajusta la curva.
  private func filtrar(_ img: CIImage, fotocopia: Bool) -> CIImage {
    let base = fotocopia ? img.applyingFilter("CIColorControls", parameters: [kCIInputSaturationKey: 0]) : img
    let radio = max(img.extent.width, img.extent.height) / 60
    let fondo = base
      .clampedToExtent()
      .applyingFilter("CIMorphologyMaximum", parameters: [kCIInputRadiusKey: radio])
      .applyingGaussianBlur(sigma: Double(radio))
      .cropped(to: img.extent)
    // Divide el fondo de la mezcla (la hoja) por la imagen de arriba (su "fondo" de luz).
    let dividida = fondo.applyingFilter("CIDivideBlendMode", parameters: [kCIInputBackgroundImageKey: base])
    let curva = fotocopia
      ? [CIVector(x: 0, y: 0), CIVector(x: 0.45, y: 0), CIVector(x: 0.7, y: 0.3), CIVector(x: 0.87, y: 1), CIVector(x: 1, y: 1)]
      : [CIVector(x: 0, y: 0), CIVector(x: 0.1, y: 0), CIVector(x: 0.5, y: 0.5), CIVector(x: 0.88, y: 1), CIVector(x: 1, y: 1)]
    return dividida.applyingFilter("CIToneCurve", parameters: [
      "inputPoint0": curva[0], "inputPoint1": curva[1], "inputPoint2": curva[2], "inputPoint3": curva[3], "inputPoint4": curva[4],
    ]).cropped(to: img.extent)
  }
}
