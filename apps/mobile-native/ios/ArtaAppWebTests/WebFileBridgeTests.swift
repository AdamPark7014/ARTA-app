import UIKit
import WebKit
import XCTest

// Pruebas de las descargas y del «Compartir» de la vista web (ronda 12). Compilan `ArtaApp/UI/Web/WebFileBridge.swift` tal cual (ver
// `ArtaAppWebTests` en `project.yml`) y no abren la app: las de WebKit cargan una página propia en un `WKWebView` con el MISMO script
// que lleva `ArtaWebView` y revisan lo que le llega a la app por `window.webkit.messageHandlers.artaNative`.
//
// Cómo se corren (macOS; no hay forma de correrlas en Windows):
//   cd apps/mobile-native/ios && xcodegen generate
//   xcodebuild test -project ArtaApp.xcodeproj -scheme ArtaAppWebTests \
//     -destination 'platform=iOS Simulator,name=iPhone 16' CODE_SIGNING_ALLOWED=NO
// o el flujo `.github/workflows/ios-pruebas-web.yml`.

// MARK: - Lógica pura

final class WebFileRoutingTests: XCTestCase {
    func testAgenteDeUsuarioLlevaArtaApp() {
        let name = WebAgent.applicationName(version: "1.0.6", systemVersion: "26.2", model: "iPhone")
        XCTAssertEqual(name, "Mobile/15E148 ArtaApp/1.0.6 (iOS 26.2; iPhone)")
        let ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) " + name
        XCTAssertTrue(WebAgent.isArtaApp(userAgent: ua), "La web entra en modo app solo si el agente trae «ArtaApp/»")
        XCTAssertFalse(WebAgent.isArtaApp(userAgent: "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"))
    }

    func testBlobYDataDeArchivoSeLeenDesdeLaPagina() {
        XCTAssertTrue(WebFileRouting.isPageLocalFile(URL(string: "blob:https://arta.artaproducciones.com/0b6f1c2e")!))
        XCTAssertTrue(WebFileRouting.isPageLocalFile(URL(string: "data:application/pdf;base64,JVBERi0xLjQ=")!))
        XCTAssertTrue(WebFileRouting.isPageLocalFile(URL(string: "data:text/csv;charset=utf-8,a%2Cb")!))
    }

    func testContenidoPropioDeLaPaginaNoEsArchivo() {
        XCTAssertFalse(WebFileRouting.isPageLocalFile(URL(string: "data:text/html,%3Cp%3Ehola%3C%2Fp%3E")!))
        XCTAssertFalse(WebFileRouting.isPageLocalFile(URL(string: "data:image/png;base64,iVBORw0KGgo=")!))
        XCTAssertFalse(WebFileRouting.isPageLocalFile(URL(string: "https://arta.artaproducciones.com/api/files/1/inline")!))
        XCTAssertFalse(WebFileRouting.isPageLocalFile(URL(string: "about:blank")!))
    }

    /// El PDF de entrega de la web: `GET /api/files/handoff/<token>/<nombre>.pdf` con `Content-Disposition: attachment`.
    func testLaRespuestaDeEntregaSeAbreComoArchivo() {
        XCTAssertTrue(WebFileRouting.isHandoffPath("/api/files/handoff/Ab12_x/Orden%20de%20compra.pdf"))
        XCTAssertFalse(WebFileRouting.isHandoffPath("/api/files/123/inline"))
        XCTAssertTrue(WebFileRouting.shouldOpenAsFile(
            mimeType: "application/pdf",
            contentDisposition: "attachment; filename=\"Orden de compra.pdf\"; filename*=UTF-8''Orden%20de%20compra.pdf",
            canShowMIMEType: true
        ))
    }

    func testQueRespuestasSeAbrenComoArchivo() {
        // PDF aunque venga «inline» (WKWebView lo pintaría pelón, sin «Compartir»).
        XCTAssertTrue(WebFileRouting.shouldOpenAsFile(mimeType: "application/pdf", contentDisposition: nil, canShowMIMEType: true))
        // Tipos que WebKit no muestra.
        XCTAssertTrue(WebFileRouting.shouldOpenAsFile(mimeType: "application/vnd.ms-excel", contentDisposition: nil, canShowMIMEType: false))
        // `attachment` en cualquier mayúscula.
        XCTAssertTrue(WebFileRouting.shouldOpenAsFile(mimeType: "application/json", contentDisposition: "Attachment; filename=x.json", canShowMIMEType: true))
        // Páginas e imágenes se muestran.
        XCTAssertFalse(WebFileRouting.shouldOpenAsFile(mimeType: "text/html", contentDisposition: nil, canShowMIMEType: true))
        XCTAssertFalse(WebFileRouting.shouldOpenAsFile(mimeType: "image/png", contentDisposition: "inline", canShowMIMEType: true))
    }
}

final class WebFileNamingTests: XCTestCase {
    func testNombresSeguros() {
        XCTAssertEqual(WebFileNaming.safeName("OC 12/ Sonido.pdf", mime: "application/pdf"), "OC 12- Sonido.pdf")
        XCTAssertEqual(WebFileNaming.safeName("a:b*c?.pdf", mime: nil), "a-b-c-.pdf")
        XCTAssertEqual(WebFileNaming.safeName("reporte.pdf", mime: "application/octet-stream"), "reporte.pdf")
    }

    func testSinNombreOSinExtensionSeUsaElTipo() {
        XCTAssertEqual(WebFileNaming.safeName(nil, mime: "application/pdf"), "archivo.pdf")
        XCTAssertEqual(WebFileNaming.safeName("  ..  ", mime: "text/csv"), "archivo.csv")
        XCTAssertEqual(WebFileNaming.safeName("x", mime: "application/pdf; charset=binary"), "x.pdf")
        XCTAssertEqual(WebFileNaming.safeName("..", mime: nil), "archivo")
        XCTAssertEqual(
            WebFileNaming.safeName("inline", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
            "inline.xlsx"
        )
    }

    func testNombreLargoConservaLaExtension() {
        let name = WebFileNaming.safeName(String(repeating: "a", count: 300) + ".pdf", mime: "application/pdf")
        XCTAssertLessThanOrEqual(name.count, 120)
        XCTAssertTrue(name.hasSuffix(".pdf"))
    }

    func testGuardaElArchivoYLoSobrescribe() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("web-tests-\(UUID().uuidString)", isDirectory: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let first = try WebFileStore.save(Data("%PDF-1.4 uno".utf8), name: "OC.pdf", mime: "application/pdf", in: folder)
        let second = try WebFileStore.save(Data("%PDF-1.4 dos".utf8), name: "OC.pdf", mime: "application/pdf", in: folder)
        XCTAssertEqual(first, second)
        XCTAssertEqual(first.lastPathComponent, "OC.pdf")
        XCTAssertEqual(try Data(contentsOf: second), Data("%PDF-1.4 dos".utf8))
    }
}

final class WebFileMessageTests: XCTestCase {
    func testRutaDelPanel() {
        XCTAssertEqual(WebFileBridge.parse("/chat"), .path("/chat"))
        XCTAssertNil(WebFileBridge.parse("javascript:alert(1)"))
    }

    func testArchivoDeLaPagina() {
        let body: [String: Any] = ["t": "file", "name": "OC.pdf", "mime": "application/pdf", "data": Data("hola".utf8).base64EncodedString()]
        XCTAssertEqual(
            WebFileBridge.parse(body),
            .file(WebFilePart(name: "OC.pdf", mime: "application/pdf", data: Data("hola".utf8)))
        )
    }

    func testArchivoVacioSeAvisa() {
        let body: [String: Any] = ["t": "file", "name": "OC.pdf", "mime": "application/pdf", "data": ""]
        XCTAssertEqual(WebFileBridge.parse(body), .failure(WebFileBridge.genericFailure))
    }

    func testCompartir() {
        let body: [String: Any] = [
            "t": "share", "title": "ARTA", "text": "", "url": "https://arta.artaproducciones.com/p/arta", "files": [Any](),
        ]
        XCTAssertEqual(
            WebFileBridge.parse(body),
            .share(WebSharePayload(title: "ARTA", text: "", url: URL(string: "https://arta.artaproducciones.com/p/arta"), files: []))
        )
        XCTAssertNil(WebFileBridge.parse(["t": "share", "title": "", "text": "", "url": "", "files": [Any]()] as [String: Any]))
    }

    func testDescargaNormalConElNombreQuePidioLaPagina() {
        let body: [String: Any] = ["t": "download", "url": "https://arta.artaproducciones.com/api/files/1/inline", "name": "Plan.xlsx"]
        XCTAssertEqual(
            WebFileBridge.parse(body),
            .download(url: URL(string: "https://arta.artaproducciones.com/api/files/1/inline")!, name: "Plan.xlsx")
        )
        // Sin nombre (`download=""`) y solo http/https.
        let unnamed: [String: Any] = ["t": "download", "url": "https://arta.artaproducciones.com/x.csv", "name": ""]
        XCTAssertEqual(WebFileBridge.parse(unnamed), .download(url: URL(string: "https://arta.artaproducciones.com/x.csv")!, name: nil))
        XCTAssertNil(WebFileBridge.parse(["t": "download", "url": "ftp://x/y.pdf", "name": "y.pdf"] as [String: Any]))
    }

    func testErrorYDesconocidos() {
        XCTAssertEqual(WebFileBridge.parse(["t": "error", "message": "Muy grande"] as [String: Any]), .failure("Muy grande"))
        XCTAssertNil(WebFileBridge.parse(["t": "otra-cosa"] as [String: Any]))
        XCTAssertNil(WebFileBridge.parse(42))
    }

    func testLiteralDeJavaScript() {
        XCTAssertEqual(WebFileBridge.jsStringLiteral("a\"b\nc"), "\"a\\\"b\\nc\"")
        let script = WebFileBridge.readFileScript(url: "blob:https://arta.artaproducciones.com/x", name: nil)
        XCTAssertEqual(script, "window.__artaSendFile && window.__artaSendFile(\"blob:https://arta.artaproducciones.com/x\", null);")
        XCTAssertTrue(WebFileBridge.script(messageName: "artaNative").contains("messageHandlers.artaNative"))
    }
}

// MARK: - El script dentro de WebKit

/// Carga una página en un `WKWebView` con el agente y el script de `ArtaWebView` y deja ver lo que llega por `artaNative`.
@MainActor
final class WebFileBridgeScriptTests: XCTestCase {
    private static let origin = URL(string: "https://arta.artaproducciones.com")!

    @MainActor private final class Recorder: NSObject, WKScriptMessageHandler {
        var bodies: [Any] = []
        var onMessage: (() -> Void)?

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            bodies.append(message.body)
            onMessage?()
        }
    }

    @MainActor private final class Loaded: NSObject, WKNavigationDelegate {
        var onFinish: (() -> Void)?

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            onFinish?()
        }
    }

    private struct Harness {
        let webView: WKWebView
        let recorder: Recorder
        let loaded: Loaded
    }

    /// Caja para sacar el resultado de un cierre sin mutar una variable capturada.
    private final class Box {
        var value: Any?
    }

    /// Página con ayudantes para armar PDF, enlaces y `File`s como lo hace `downloadBlob` de la web.
    private static let page = """
    <!doctype html><html><body>
    <script>
    function pdfUrl() {
      return URL.createObjectURL(new Blob(['%PDF-1.4 prueba'], { type: 'application/pdf' }));
    }
    function clickConnectedBlobLink() {
      var a = document.createElement('a');
      a.href = pdfUrl();
      a.download = 'OC prueba.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    function clickLooseBlobLink() {
      var a = document.createElement('a');
      a.href = pdfUrl();
      a.download = 'Suelto.pdf';
      a.click();
    }
    function openBlobWindow() {
      window.__opened = window.open(pdfUrl());
    }
    function clickDownloadLink() {
      var a = document.createElement('a');
      a.href = '/api/files/42/inline';
      a.download = 'Plan.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    function shareText() {
      navigator.share({ title: 'ARTA', text: 'Mira esto', url: '/p/arta' });
    }
    function shareFile() {
      navigator.share({ files: [new File(['hola'], 'nota.txt', { type: 'text/plain' })] });
    }
    function shareBigFile() {
      // 61 MB: pasa del tope de 60 MB (ronda 13, defecto 8). La promesa se rechaza (AbortError) y la app recibe el aviso.
      window.__shareResult = 'pendiente';
      navigator.share({ files: [new File([new Uint8Array(61 * 1024 * 1024)], 'video.mp4', { type: 'video/mp4' })] })
        .then(function () { window.__shareResult = 'ok'; }, function (err) { window.__shareResult = err.name; });
    }
    </script>
    </body></html>
    """

    private func makeHarness() -> Harness {
        let recorder = Recorder()
        let loaded = Loaded()
        let config = WKWebViewConfiguration()
        config.applicationNameForUserAgent = WebAgent.applicationName(version: "9.9.9", systemVersion: "17.0", model: "iPhone")
        let controller = WKUserContentController()
        controller.addUserScript(WKUserScript(
            source: WebFileBridge.script(messageName: "artaNative"),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        controller.add(recorder, name: "artaNative")
        config.userContentController = controller
        let webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 800), configuration: config)
        webView.navigationDelegate = loaded
        let ready = expectation(description: "página cargada")
        loaded.onFinish = { ready.fulfill() }
        webView.loadHTMLString(Self.page, baseURL: Self.origin)
        wait(for: [ready], timeout: 20)
        return Harness(webView: webView, recorder: recorder, loaded: loaded)
    }

    /// Ejecuta `js` y devuelve el primer mensaje que llegue a `artaNative` (o `nil` si no llega ninguno en 20 s).
    private func firstMessage(after js: String, in harness: Harness) -> Any? {
        let arrived = expectation(description: "mensaje de la página")
        arrived.assertForOverFulfill = false
        harness.recorder.onMessage = { arrived.fulfill() }
        harness.webView.evaluateJavaScript(js, completionHandler: nil)
        wait(for: [arrived], timeout: 20)
        harness.recorder.onMessage = nil
        return harness.recorder.bodies.first
    }

    /// Ejecuta `js` y devuelve su resultado (síncrono: sirve para expresiones, no para promesas).
    private func evaluate(_ js: String, in harness: Harness) -> Any? {
        let box = Box()
        let done = expectation(description: "resultado de JavaScript")
        harness.webView.evaluateJavaScript(js) { value, _ in
            box.value = value
            done.fulfill()
        }
        wait(for: [done], timeout: 20)
        return box.value
    }

    func testElAgenteDeWebKitLlevaArtaApp() {
        let harness = makeHarness()
        let agent = (evaluate("navigator.userAgent", in: harness) as? String) ?? ""
        XCTAssertTrue(agent.contains("ArtaApp/9.9.9"), "Agente real de WebKit: \(agent)")
        XCTAssertTrue(WebAgent.isArtaApp(userAgent: agent))
    }

    func testEnlaceBlobConDescargaLlegaComoArchivo() {
        let harness = makeHarness()
        guard let body = firstMessage(after: "clickConnectedBlobLink()", in: harness) else { return XCTFail("No llegó nada por artaNative") }
        XCTAssertEqual(
            WebFileBridge.parse(body),
            .file(WebFilePart(name: "OC prueba.pdf", mime: "application/pdf", data: Data("%PDF-1.4 prueba".utf8)))
        )
    }

    func testEnlaceBlobSueltoTambienLlegaComoArchivo() {
        let harness = makeHarness()
        guard let body = firstMessage(after: "clickLooseBlobLink()", in: harness) else { return XCTFail("No llegó nada por artaNative") }
        XCTAssertEqual(
            WebFileBridge.parse(body),
            .file(WebFilePart(name: "Suelto.pdf", mime: "application/pdf", data: Data("%PDF-1.4 prueba".utf8)))
        )
    }

    func testWindowOpenDeUnBlobLlegaComoArchivoYNoAbreVentana() {
        let harness = makeHarness()
        guard let body = firstMessage(after: "openBlobWindow()", in: harness) else { return XCTFail("No llegó nada por artaNative") }
        guard case .file(let part)? = WebFileBridge.parse(body) else {
            return XCTFail("window.open(blob:) debía llegar como archivo, llegó \(body)")
        }
        XCTAssertEqual(part.data, Data("%PDF-1.4 prueba".utf8))
        XCTAssertEqual(evaluate("window.__opened === null", in: harness) as? Bool, true)
    }

    func testEnlaceDeDescargaNormalAvisaConElNombreDePagina() {
        let harness = makeHarness()
        guard let body = firstMessage(after: "clickDownloadLink()", in: harness) else { return XCTFail("No llegó nada por artaNative") }
        XCTAssertEqual(
            WebFileBridge.parse(body),
            .download(url: URL(string: "https://arta.artaproducciones.com/api/files/42/inline")!, name: "Plan.xlsx")
        )
    }

    func testNavigatorShareLlegaALaApp() {
        let harness = makeHarness()
        guard let body = firstMessage(after: "shareText()", in: harness) else { return XCTFail("No llegó nada por artaNative") }
        XCTAssertEqual(
            WebFileBridge.parse(body),
            .share(WebSharePayload(title: "ARTA", text: "Mira esto", url: URL(string: "https://arta.artaproducciones.com/p/arta"), files: []))
        )
    }

    func testNavigatorShareConArchivo() {
        let harness = makeHarness()
        guard let body = firstMessage(after: "shareFile()", in: harness) else { return XCTFail("No llegó nada por artaNative") }
        XCTAssertEqual(
            WebFileBridge.parse(body),
            .share(WebSharePayload(
                title: "", text: "", url: nil,
                files: [WebFilePart(name: "nota.txt", mime: "text/plain", data: Data("hola".utf8))]
            ))
        )
    }

    /// Ronda 13 (defecto 8): un archivo de más de 60 MB no se pasa a base64 (≈ 80 MB de texto dentro de la página): la app recibe el
    /// aviso en palabras y la página, una cancelación en vez de un error propio.
    func testNavigatorShareConArchivoMuyGrandeSeAvisaYNoSeManda() {
        let harness = makeHarness()
        guard let body = firstMessage(after: "shareBigFile()", in: harness) else { return XCTFail("No llegó nada por artaNative") }
        XCTAssertEqual(WebFileBridge.parse(body), .failure(WebFileBridge.shareTooLargeFailure))
        XCTAssertEqual(harness.recorder.bodies.count, 1, "No debe llegar además un `share` con el archivo")
    }

    func testCanShareDiceQueSi() {
        let harness = makeHarness()
        XCTAssertEqual(evaluate("navigator.canShare({ url: 'https://arta.artaproducciones.com' })", in: harness) as? Bool, true)
    }
}
