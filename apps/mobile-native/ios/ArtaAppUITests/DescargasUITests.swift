import XCTest

/// Descargas de PDF dentro de la app, de punta a punta (07-12-2026).
///
/// Adam: «le puse descargar pdf y no se descargó… checa que todo eso ya quede perfecto en las aplicaciones».
/// Corre en `.github/workflows/apps-descargas.yml` contra el API y la web de verdad del runner
/// (`ARTA_API_BASE_URL=http://localhost:3100/api`). Sin las variables `ARTA_E2E_*` se salta: el resto de los
/// flujos de UI (capturas, video) no la corren.
///
/// 1. OC › «Descargar PDF» (el PDF lo arma el navegador: el caso de Adam).
/// 2. Evento › Órdenes › «⋯» › «Descargar PDF» (el PDF lo arma el servidor).
///
/// En los dos tiene que abrirse la vista previa del sistema (con «Compartir») y, al cerrarla, la página sigue ahí.
/// El flujo revisa después que los PDF estén en la carpeta de la app y empiecen con `%PDF-`.
final class DescargasUITests: XCTestCase {
    private var app: XCUIApplication!
    private var out: String?

    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testDescargarPdfDentroDeLaApp() throws {
        let env = ProcessInfo.processInfo.environment
        guard let email = env["ARTA_E2E_EMAIL"], !email.isEmpty,
              let password = env["ARTA_E2E_PASSWORD"],
              let po = env["ARTA_E2E_PO"],
              let vendor = env["ARTA_E2E_VENDOR"]
        else { throw XCTSkip("Solo corre en apps-descargas.yml (faltan ARTA_E2E_*)") }
        out = env["ARTA_E2E_OUT"]

        addUIInterruptionMonitor(withDescription: "Permisos") { alert in
            for label in ["Permitir", "Allow", "Permitir al usar la app", "Allow While Using App", "OK"] {
                let b = alert.buttons[label]
                if b.exists { b.tap(); return true }
            }
            return false
        }

        app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(es-MX)", "-AppleLocale", "es_MX"]
        app.launch()

        // Entrada
        let correo = app.textFields["login-email"]
        XCTAssertTrue(correo.waitForExistence(timeout: 90), "No apareció la entrada")
        shot("00-entrada")
        correo.tap()
        correo.typeText(email)
        let clave = app.secureTextFields["login-password"].exists ? app.secureTextFields["login-password"] : app.textFields["login-password"]
        clave.tap()
        clave.typeText(password)
        app.buttons["Entrar"].firstMatch.tap()
        let inicio = app.buttons["Inicio"].firstMatch
        XCTAssertTrue(inicio.waitForExistence(timeout: 90), "No entró")
        app.tap() // dispara el monitor si quedó un permiso encima
        sleep(2)
        shot("01-inicio")

        // 1. La OC sola, como llega una persona: Inicio › Órdenes › la orden › «Descargar PDF».
        // Los accesos van debajo de «Te toca a ti»: se baja hasta verlos.
        XCTAssertTrue(app.staticTexts["inicio-greeting"].waitForExistence(timeout: 30))
        sleep(3)
        let ordenes = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Órdenes de compra")).firstMatch
        for _ in 0..<8 where !(ordenes.exists && ordenes.isHittable) {
            app.swipeUp()
            sleep(1)
        }
        esperar(ordenes, "1-inicio-ordenes", "No apareció el acceso a Órdenes en Inicio")
        ordenes.tap()
        XCTAssertTrue(app.webViews.staticTexts["Órdenes de compra"].firstMatch.waitForExistence(timeout: 60), "No abrió la lista de órdenes")
        let fila = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", vendor)).firstMatch
        for _ in 0..<8 where !(fila.exists && fila.isHittable) {
            app.webViews.firstMatch.swipeUp()
            sleep(1)
        }
        esperar(fila, "1-lista-ordenes", "No apareció la orden en la lista")
        fila.tap()
        let descargar = app.webViews.buttons["Descargar PDF"].firstMatch
        esperar(descargar, "1-oc-detalle", "No abrió la OC en la vista web")
        shot("1-oc-detalle-antes")
        descargar.tap()
        esperarVistaPrevia("1-oc-detalle")
        XCTAssertTrue(app.webViews.buttons["Descargar PDF"].firstMatch.waitForExistence(timeout: 20), "La OC no siguió en su lugar")

        // 2. Las órdenes del evento («Editar en el evento»): menú «⋯» › «Descargar PDF».
        let alEvento = app.webViews.links.matching(NSPredicate(format: "label IN %@", ["Editar en el evento", "Ver en el evento"])).firstMatch
        esperar(alEvento, "2-enlace-evento", "No apareció «Editar en el evento»")
        alEvento.tap()
        // WebKit expone el «⋯» (botón con menú) como «Other», no como «Button»: se busca por su nombre.
        let mas = app.webViews.descendants(matching: .any)
            .matching(NSPredicate(format: "label == %@", "Más acciones de la orden de \(vendor)"))
            .firstMatch
        esperar(mas, "2-evento-ordenes", "No abrió las órdenes del evento")
        shot("2-evento-ordenes-antes")
        mas.tap()
        let opcion = app.webViews.descendants(matching: .any)
            .matching(NSPredicate(format: "label == %@ AND elementType != %d", "Descargar PDF", XCUIElement.ElementType.staticText.rawValue))
            .firstMatch
        XCTAssertTrue(opcion.waitForExistence(timeout: 20), "No apareció «Descargar PDF» en el menú")
        opcion.tap()
        esperarVistaPrevia("2-evento-ordenes")
        XCTAssertTrue(mas.waitForExistence(timeout: 20), "Las órdenes del evento no siguieron en su lugar")
    }

    /// `arta://…` como lo abre un aviso. iOS puede preguntar «¿Abrir en ARTA?»: se acepta.
    private func abrir(_ link: String) {
        app.open(URL(string: link)!)
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for label in ["Abrir", "Open"] {
            let b = springboard.buttons[label]
            if b.waitForExistence(timeout: 3) { b.tap(); break }
        }
        app.activate()
    }

    /// Espera el elemento; si no llega, deja captura y el árbol de la pantalla en el log.
    private func esperar(_ el: XCUIElement, _ nombre: String, _ mensaje: String) {
        if el.waitForExistence(timeout: 90) { return }
        shot("\(nombre)-error")
        print("DESCARGAS iOS · árbol:\n\(app.debugDescription.prefix(60000))")
        XCTFail(mensaje)
    }

    /// La vista previa del sistema (Quick Look) con su botón «Compartir»; se cierra y se vuelve a la página.
    private func esperarVistaPrevia(_ nombre: String) {
        let compartir = app.buttons.matching(NSPredicate(format: "label IN %@", ["Compartir", "Share"])).firstMatch
        let ok = compartir.waitForExistence(timeout: 60)
        sleep(8) // que Quick Look termine de pintar el PDF (el del servidor pesa ~80 KB y en el simulador de CI tarda)
        shot("\(nombre)-despues")
        XCTAssertTrue(ok, "\(nombre): no se abrió la vista previa del PDF")
        print("DESCARGAS iOS · \(nombre): vista previa abierta")
        // «Listo» cierra; si Quick Look escondió sus barras (toque o aviso de autollenado), un toque al centro las regresa.
        let listo = app.buttons.matching(NSPredicate(format: "label IN %@", ["Listo", "OK", "Done", "Cerrar", "Close"])).firstMatch
        for intento in 0..<5 where compartir.exists && compartir.isHittable {
            if listo.exists && listo.isHittable {
                listo.tap()
            } else if intento < 3 {
                app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
            } else {
                app.swipeDown(velocity: .fast)
            }
            sleep(3)
        }
        if compartir.exists && compartir.isHittable { shot("\(nombre)-no-cerro") }
        XCTAssertFalse(compartir.exists && compartir.isHittable, "\(nombre): la vista previa no se cerró")
    }

    private func shot(_ nombre: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let adjunto = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        adjunto.name = nombre
        adjunto.lifetime = .keepAlways
        add(adjunto)
        if let out {
            try? FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true)
            try? png.write(to: URL(fileURLWithPath: out).appendingPathComponent("\(nombre).png"))
        }
    }
}
