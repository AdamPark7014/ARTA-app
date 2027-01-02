import CryptoKit
import UIKit
import XCTest

/// Capturas de la ficha de App Store con el simulador de iPhone (6.9").
///
/// La app arranca en MODO DEMO (`-ArtaDemo YES`): entra sin
/// login como la cuenta de las fixtures y sirve las respuestas grabadas del API
/// sin red (`ArtaApp/Demo`). La barra de estado (9:41, batería llena) la fija
/// `simctl status_bar` desde `.github/workflows/ios-screenshots.yml`.
///
/// Recorrido y nombres de los adjuntos (`NN-nombre`, lifetime `.keepAlways`). Ronda 9 (05-12-2026): son 10, el máximo que
/// admite App Store Connect por tamaño, y el NÚMERO es el orden de subida (lo que más vende, primero: los pósters de Eventos):
///   01-inicio  02-eventos  03-evento-detalle  04-tareas  05-tarea  06-avisos  07-chats  08-chat-evento  09-todo  10-perfil-otro
/// (Antes: 02-chats 03-chat-evento 05-aprobaciones 06-eventos 06b-evento-detalle 07-tarea 08-todo y 09-evento-produccion, que
/// dejó el paquete de tienda —CTA azul, «Abrir en la web» a media pantalla— y queda en `debug/` como `arta-28-evento-produccion`.)
/// Ronda 9: 03, 05 y 10 se capturan en desplazamiento 0 (con el título, el estado y el botón principal a la vista): un
/// encabezado cortado arriba es peor que una tarjeta que se desvanece bajo la barra. Regla de corte (`evaluarCabecera`): una
/// tarjeta entera que asoma bajo la barra flotante (la barra ya trae su desvanecido) no es corte si su encabezado queda visible
/// y ninguna línea de texto se parte; el resultado va a `corte-NN-nombre`.
/// Ronda 8 (05-12-2026): ninguna captura de tienda queda cortada por la barra de pestañas. `colocarCorteLimpio` lee los
/// píxeles de la pantalla (bandas de contenido contra el fondo) y desplaza con un arrastre lento hasta que lo último que se
/// ve termina en un hueco entre tarjetas (ni un pedazo de la siguiente asoma sobre la barra); lo que hizo queda en el
/// adjunto de texto `corte-NN-nombre` (a debug/). «09» es el detalle del evento en Producción (antes un segundo perfil).
/// Ronda 6 (05-12-2026): «05-aprobaciones» son los Avisos en «Por atender» (con Autorizar, Aprobar y Pagar), no Inicio otra
/// vez; «06-eventos» es la pestaña Eventos con sus pósters (con Eventos encendida en la barra) y «06b-evento-detalle» el
/// detalle abierto desde esa lista. Cada captura espera un elemento propio de su pantalla: si no aparece, no se numera como
/// de tienda (queda `dbg-NN-…-no-coincide`) y al final se prueba que ningún par de capturas tenga el mismo contenido.
/// El reloj y la zona de la demo son fijos (sáb 5 dic 2026, 09:41, America/Mexico_City): ya no hace falta fijar `TZ`.
/// Las capturas de tienda son de Arta (tema claro). Después, para revisar el tema oscuro, Todo → Productora cambia a
/// Auditorio (la cuenta demo es híbrida) y se adjuntan capturas de revisión `auditorio-*` (sin prefijo `NN-`: van a
/// `debug/` del artefacto de logs, no a la tienda).
/// Para revisar cortes también se adjuntan (a `debug/`, nunca a la tienda): `arta-*` (detalle
/// de tarea, hojas, finales de pantalla contra la barra de pestañas, Más, info del canal),
/// `auditorio-*`, `xxl-*` (relanzando con letra grande, Dynamic Type XXL), `ax1-*`, `ax2-*`, `ax3-*`, `ax4-*` y `ax5-*`
/// (tamaños de accesibilidad AX1 a AX5, con Tareas, Chat, Avisos, Todo y el perfil) y `login-*` (relanzando sin modo demo).
/// Ronda 8: el mismo recorrido a dos tamaños distintos no puede dar capturas idénticas (en R7 `ax3-*` y `ax5-*` eran la
/// misma por un tope de la app); `comprobarLetraGrandeDistinta` falla el test si dos niveles dan el mismo PNG.
///
/// Identificadores que pone la app:
///   tab-inicio  tab-eventos  tab-tareas  tab-chats  tab-mas         (HomeView, pestañas)
///   tab-avisos                                                      (HomeView, campana de arriba)
///   chat-event-<id> / chat-row-<id>                                 (ChatListView)
///   inicio-approvals  inicio-approvals-card  inicio-event-<id>      (InicioView)
///   inicio-greeting                                                 (InicioMosaico)
///   task-row-<id>  tasks-filter-<filtro>                            (TasksView)
///   approval-order-<id>                                             (ApprovalsView)
///   more-entity-picker  entity-notice                               (MoreView, ActiveEntity)
///   notice-filter-<filtro>  notice-row-<id>  notice-prefs           (NotificationsView)
///   event-module-<clave>  event-group-<grupo>                       (EventDetailView; el Resumen es event-module-overview)
///   location-accept  location-later  location-privacy               (LocationConsentSheet)
///
/// Revisión de Avisos (a `debug/`): `arta-20-avisos-por-atender`, `arta-21/22-avisos-preferencias`,
/// `arta-23-avisos-enviados`, `auditorio-11-avisos-preferencias` y `auditorio-12-avisos-enviados`.
///
/// Revisión de lo demás (a `debug/`): `arta-24-evento-arriba` (la ficha con la fila de módulos sobre la barra
/// de pestañas, que en `06-eventos` queda tapada) y `arta-25-hoja-ubicacion` (relanzando con
/// `-ArtaDemoUbicacion YES`: con `-ArtaDemo YES` a secas la hoja no sale, para no tapar ninguna captura).
///
/// Todo es TOLERANTE: si una pantalla no aparece se anota como omitida, se adjunta el
/// árbol de accesibilidad (`dbg-*`) y el test sigue con las demás. Solo falla si la
/// app no llega a las pestañas o si no salió ni una captura.
///
/// Además de los adjuntos, si existe `ARTA_SHOT_DIR` (el flujo la pasa como
/// `TEST_RUNNER_ARTA_SHOT_DIR`) cada PNG se escribe también ahí: red de seguridad
/// por si `xcresulttool` cambia de formato.
@MainActor
final class StoreScreenshotsUITests: XCTestCase {

    // MARK: - Estado

    private var app: XCUIApplication!
    private var monitorDeAlertas: NSObjectProtocol?
    private var capturadas: [String] = []
    private var omitidas: [String] = []
    private var revisiones: [String] = []
    /// Huella (SHA-256 del PNG) de cada captura de tienda, para detectar dos capturas iguales.
    private var huellas: [String: String] = [:]
    /// Huella de CADA captura de revisión (ax*, xxl-*, arta-*…), para que dos tamaños de letra no den la misma imagen.
    private var huellasDebug: [String: String] = [:]
    /// Lo que hizo `colocarCorteLimpio` / `evaluarCabecera` en cada captura de tienda (va al resumen).
    private var cortes: [String] = []
    /// Grupos de capturas idénticas ya avisados (la comprobación corre dos veces).
    private var repetidasAvisadas = Set<String>()

    /// Botones que aceptan una alerta del sistema (no se espera ninguna: el demo no pide permisos).
    private static let botonesPermitir = [
        "Permitir",
        "Permitir al usar la app",
        "Permitir una vez",
        "Aceptar",
        "OK",
        "Allow",
        "Allow While Using App",
        "Allow Once"
    ]

    /// Una pestaña del `TabView`: identificador que pone la app y etiqueta visible.
    private struct Pestana {
        let id: String
        let etiqueta: String

        static let inicio = Pestana(id: "tab-inicio", etiqueta: "Inicio")
        static let eventos = Pestana(id: "tab-eventos", etiqueta: "Eventos")
        static let chats = Pestana(id: "tab-chats", etiqueta: "Chat")
        static let tareas = Pestana(id: "tab-tareas", etiqueta: "Tareas")
        static let mas = Pestana(id: "tab-mas", etiqueta: "Todo")
        /// No es pestaña: la campana de arriba (como en la web), en la raíz de Inicio.
        static let avisos = Pestana(id: "tab-avisos", etiqueta: "Avisos")
    }

    // MARK: - Ciclo de vida

    override func setUpWithError() throws {
        try super.setUpWithError()
        // Una pantalla que falla no debe tumbar las demás.
        continueAfterFailure = true
        XCUIDevice.shared.orientation = .portrait

        monitorDeAlertas = addUIInterruptionMonitor(withDescription: "Alertas del sistema") { [weak self] alerta in
            self?.pulsarPermitir(en: alerta) ?? false
        }

        app = XCUIApplication()
        app.launchArguments = [
            "-ArtaDemo", "YES",
            "-AppleLanguages", "(es-MX)",
            "-AppleLocale", "es_MX"
        ]
        // Equivale a `-ArtaDemo YES`.
        app.launchEnvironment["ARTA_DEMO"] = "1"
        // Ronda 6: nada de `TZ`. El demo congela su reloj en sáb 5 dic 2026, 09:41 (America/Mexico_City) y la app fija esa
        // zona al arrancar, así que las capturas dicen lo mismo a cualquier hora y en cualquier zona del runner.
        app.launch()
    }

    // MARK: - Test

    func testCapturasDeTienda() throws {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()

        // Con el demo activo, la app salta el login y muestra las pestañas.
        guard buscar(elementosDePestana(.inicio), timeout: 40) != nil else {
            if porId("login-email").exists {
                adjuntarJerarquia("dbg-login")
                adjuntarCapturaDebug("dbg-login")
                XCTFail("Se ve el login: el modo demo no se activó (¿compilación Debug? ¿-ArtaDemo YES?)")
            } else {
                adjuntarJerarquia("dbg-sin-pestanas")
                adjuntarCapturaDebug("dbg-sin-pestanas")
                XCTFail("No aparece la barra de pestañas")
            }
            return
        }

        // 1. Inicio: el mosaico de tinta con el show que sigue, «Te toca a ti» y lo comprometido (como la web).
        _ = buscar([porId("inicio-greeting"), porId("inicio-approvals-card"), app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Buen")).firstMatch], timeout: 20)
        pausa(1.5)
        capturar(1, "inicio", llegada: { self.porId("inicio-greeting").exists || self.porId("inicio-approvals-card").exists })
        adjuntarJerarquia("dbg-inicio")

        // 7 y 8. Chats y el canal del evento (al final del paquete: lo que menos vende, pero la OC ya va dentro de la burbuja).
        if irAPestana(.chats) {
            if buscar([porPrefijo("chat-event-"), porPrefijo("chat-row-"), app.cells.firstMatch], timeout: 15) == nil {
                omitir("chats: la lista no mostró conversaciones a tiempo")
            }
            pausa(1.0)
            capturar(7, "chats", llegada: { self.porId("chat-chip-all").exists })
            adjuntarJerarquia("dbg-chats")

            let tituloChats = tituloActual()
            let canalDelEvento = [
                porPrefijo("chat-event-"),
                app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Trío Luna de Plata")).firstMatch,
                app.cells.matching(NSPredicate(format: "label CONTAINS %@", "Trío Luna de Plata")).firstMatch,
                porPrefijo("chat-row-"),
                app.cells.firstMatch
            ]
            if abrir(canalDelEvento, desde: tituloChats, llegada: { !self.porId("chat-chip-all").exists }) {
                // Mensajes cargados: la conversación ya no muestra indicador.
                pausa(1.5)
                capturar(8, "chat-evento", llegada: { !self.porId("chat-chip-all").exists })
                volver(a: tituloChats, pestana: .chats)
            } else {
                omitir("chat-evento: no se pudo abrir el canal del evento ni otro canal")
                adjuntarJerarquia("dbg-sin-canal")
            }
        } else {
            omitir("chats / chat-evento: no se encontró la pestaña Chats")
        }

        // 4. Tareas.
        if irAPestana(.tareas) {
            _ = buscar([porPrefijo("task-row-")], timeout: 10)
            pausa(1.5)
            capturar(4, "tareas", llegada: { self.porPrefijo("task-row-").exists })
        } else {
            omitir("tareas: no se encontró la pestaña")
        }

        // 6. Avisos en «Por atender»: lo que te toca decidir, con Autorizar, Aprobar y Pagar (ronda 6: antes era Inicio otra vez).
        if irAPestana(.avisos), buscar([porId("notice-filter-action")], timeout: 10) != nil {
            tocarSiExiste([porId("notice-filter-action")], timeout: 4)
            _ = buscar([porPrefijo("notice-row-")], timeout: 8)
            pausa(1.0)
            capturar(6, "avisos", llegada: { self.porPrefijo("notice-row-").exists && self.porId("notice-filter-action").exists })
        } else {
            omitir("avisos: no se pudo abrir Avisos desde Inicio")
            adjuntarJerarquia("dbg-sin-avisos")
        }

        // 5. El detalle de una tarea: la del rider técnico, con «Entregar con evidencia» y el naranja de Tareas. Ronda 9 (defecto 2):
        // en desplazamiento 0 (antes subía 277 pt y salía sin título, sin estado y sin el botón principal).
        if irAPestana(.tareas) {
            _ = buscar([porPrefijo("task-row-")], timeout: 10)
            let tituloTareas = tituloActual()
            let rider = porId("task-row-cda29bbe09655a95f799bee13")
            if abrir([rider, porPrefijo("task-row-")], desde: tituloTareas, llegada: { !self.porPrefijo("tasks-filter-").exists && !self.porId("tasks-quick-add").exists }) {
                pausa(1.5)
                capturar(5, "tarea", llegada: { !self.porPrefijo("tasks-filter-").exists }, corte: .encabezado)
                volver(a: tituloTareas, pestana: .tareas)
            } else {
                omitir("tarea: no se abrió el detalle de la tarea del rider")
                adjuntarJerarquia("dbg-sin-tarea")
            }
        }

        // 2 y 3. Eventos: la pestaña con sus pósters (lo que más vende) y, desde esa lista, el detalle del primer evento en
        // desplazamiento 0 (ronda 9, defecto 3: antes el póster salía rebanado arriba y el título pegado al botón atrás).
        if irAPestana(.eventos) {
            _ = buscar([porPrefijo("events-row-")], timeout: 15)
            pausa(2.0)
            capturar(2, "eventos", llegada: { self.porPrefijo("events-row-").exists })
            adjuntarJerarquia("dbg-eventos")
            let tituloEventos = tituloActual()
            if abrir([porPrefijo("events-row-")], desde: tituloEventos, llegada: { self.porId("event-module-overview").exists }) {
                pausa(1.5)
                capturar(3, "evento-detalle", llegada: { self.porId("event-module-overview").exists }, corte: .limpio(arriba: nil))
                // El mismo evento en Producción: ya no es captura de tienda (ronda 9, defecto 1); queda en debug/.
                capturarEventoProduccion()
                capturarSeccionesDelEvento()
                volver(a: tituloEventos, pestana: .eventos)
            } else {
                omitir("evento-detalle: no se abrió el primer evento de la lista de Eventos")
                adjuntarJerarquia("dbg-sin-evento-detalle")
            }
        } else {
            omitir("eventos: no se encontró la pestaña Eventos")
        }

        // 9. «Todo» (cada módulo a un toque, con su color). El perfil propio ya no es captura de tienda (ronda 8: el 10 es el
        // perfil de otra persona y no deben ir dos perfiles); se revisa aparte en `arta-26-perfil-propio` (debug).
        if tocarSiExiste([app.tabBars.buttons.matching(identifier: "tab-mas").firstMatch, porId("tab-mas"), app.tabBars.buttons["Todo"]], timeout: 6) {
            pausa(1.5)
            // La barra de estado termina en y≈62: la tarjeta del perfil no puede quedar a medias debajo de ella (arriba: 64).
            capturar(9, "todo", llegada: { self.porId("more-profile").exists }, corte: .limpio(arriba: 64))
            for _ in 0..<2 { app.swipeDown(); pausa(0.5) }
            if tocarSiExiste([porId("more-profile")], timeout: 6) {
                _ = buscar([porId("profile-back")], timeout: 10)
                pausa(2.0)
                revisar("arta-26-perfil-propio")
                volver(a: "Todo", pestana: .mas)
            } else {
                omitir("perfil propio: no se encontró el acceso en Todo")
            }
        } else {
            omitir("todo: no se encontró la pestaña")
        }

        // 10. Perfil de otra persona (Lucía), abierto directo con `ARTA_DEMO_OPEN` (rediseño 05-12-2026), en desplazamiento 0:
        // la portada completa bajo la hora, sin la franja de la barra de estado (ronda 9, defecto 4).
        app.terminate()
        app.launchEnvironment["ARTA_DEMO_OPEN"] = "/perfil/c56ea4d06e6e4b57237532cd4"
        app.launch()
        _ = buscar([porId("profile-back")], timeout: 40)
        pausa(5.0)
        capturar(10, "perfil-otro", llegada: { self.porId("profile-back").exists }, corte: .encabezado)
        app.launchEnvironment["ARTA_DEMO_OPEN"] = nil
        app.terminate()
        app.launch()
        _ = buscar(elementosDePestana(.inicio), timeout: 40)
        pausa(2.0)

        // Más pantallas de Arta para revisar cortes (no son capturas de tienda: van a debug/).
        recorrerArtaExtra()

        // Tema oscuro: Auditorio (revisión visual, no son capturas de tienda).
        recorrerAuditorio()

        comprobarCapturasDistintas()
        adjuntarResumen()
        XCTAssertFalse(capturadas.isEmpty, "No se pudo hacer ni una sola captura")

        // Estados de pantalla: sin datos, con error y cargando (ronda 9, defecto 17). Relanzan la app con `-ArtaDemoEstado`.
        recorrerEstados()

        // Administración, con la persona de contabilidad (30-12-2026).
        capturarAdministracion()

        // Relanzando la app: letra grande (XXL y tamaños de accesibilidad), la hoja de ubicación y la pantalla de entrada.
        recorrerLetraGrande(categoria: "UICTContentSizeCategoryXXL", prefijo: "xxl", completo: true)
        recorrerLetraGrande(categoria: "UICTContentSizeCategoryAccessibilityM", prefijo: "ax1", completo: true)
        recorrerLetraGrande(categoria: "UICTContentSizeCategoryAccessibilityL", prefijo: "ax2", completo: true)
        recorrerLetraGrande(categoria: "UICTContentSizeCategoryAccessibilityXL", prefijo: "ax3", completo: true)
        // AX4 (ronda 8): el nivel que faltaba entre AX3 y AX5. En R7 la app topaba en AX3 y AX5 salía igual a AX3.
        recorrerLetraGrande(categoria: "UICTContentSizeCategoryAccessibilityXXL", prefijo: "ax4", completo: true)
        recorrerLetraGrande(categoria: "UICTContentSizeCategoryAccessibilityXXXL", prefijo: "ax5", completo: true)
        comprobarLetraGrandeDistinta()
        capturarHojaDeUbicacion()
        capturarLogin()
        // Ronda 9 (defecto 17): ningún par de capturas, de tienda o de revisión, puede ser idéntico (MD5/SHA-256 repetido = una
        // navegación que no ocurrió); el guion falla en vez de «Omitidas (0)».
        comprobarCapturasDistintas()
        adjuntarResumen()
    }

    // MARK: - iPhone chico (ronda 11, defecto 12)

    /// Revisión en un iPhone de 375 pt (SE de tercera generación o mini): Inicio, Tareas, Chat, Todo y el perfil de otra persona.
    /// NO son capturas de tienda (App Store Connect no las pide a este tamaño): se llaman `se-NN-…`, van al artefacto
    /// `ios-screenshots-iphone-chico` y sirven para ver cortes, botones montados o texto partido en la pantalla más angosta.
    /// El flujo lo lanza aparte (`-only-testing:…/testRevisionIphoneChico`) en un segundo simulador; en el de 6.9" se omite.
    func testRevisionIphoneChico() throws {
        try XCTSkipUnless(app.frame.width <= 400, "Solo para iPhone chico (ancho \(Int(app.frame.width)) pt)")
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(elementosDePestana(.inicio), timeout: 40) != nil else {
            adjuntarJerarquia("dbg-se-sin-pestanas")
            adjuntarCapturaDebug("dbg-se-sin-pestanas")
            XCTFail("No aparece la barra de pestañas en el iPhone chico")
            return
        }
        adjuntarTexto("se-medidas", "Ancho de pantalla: \(Int(app.frame.width)) pt; alto: \(Int(app.frame.height)) pt")

        _ = buscar([porId("inicio-greeting"), porId("inicio-approvals-card")], timeout: 20)
        pausa(1.5)
        revisar("se-01-inicio")

        if irAPestana(.tareas) {
            _ = buscar([porPrefijo("task-row-")], timeout: 10)
            pausa(1.5)
            revisar("se-02-tareas")
        } else {
            omitir("se: no se encontró la pestaña Tareas")
        }

        if irAPestana(.chats) {
            _ = buscar([porPrefijo("chat-event-"), porPrefijo("chat-row-"), app.cells.firstMatch], timeout: 15)
            pausa(1.0)
            revisar("se-03-chats")
        } else {
            omitir("se: no se encontró la pestaña Chat")
        }

        if tocarSiExiste([app.tabBars.buttons.matching(identifier: "tab-mas").firstMatch, porId("tab-mas"), app.tabBars.buttons["Todo"]], timeout: 6) {
            pausa(1.5)
            revisar("se-04-todo")
        } else {
            omitir("se: no se encontró la pestaña Todo")
        }

        // El perfil de otra persona (Lucía), abierto directo como la captura 10 de tienda.
        app.terminate()
        app.launchEnvironment["ARTA_DEMO_OPEN"] = "/perfil/c56ea4d06e6e4b57237532cd4"
        app.launch()
        _ = buscar([porId("profile-back")], timeout: 40)
        pausa(5.0)
        revisar("se-05-perfil-otro")
        app.launchEnvironment["ARTA_DEMO_OPEN"] = nil

        comprobarCapturasDistintas()
        adjuntarResumen()
    }

    /// Ningún par de capturas de tienda puede tener el mismo contenido (ronda 6: `05-aprobaciones` salió byte a byte igual a
    /// `01-inicio`). Un duplicado casi siempre es una navegación que no ocurrió.
    ///
    /// Ronda 9 (defecto 17): también las de revisión (`debug/`). En R9 `auditorio-09-inicio-abajo` salió igual a
    /// `auditorio-01-inicio` y el resumen decía «Omitidas (0)». Las de letra grande (`xxl-`, `ax1-` … `ax5-`) tienen su propia
    /// comprobación por nivel (`comprobarLetraGrandeDistinta`).
    ///
    /// Ronda 11 (defecto 3): cuatro capturas de revisión son A PROPÓSITO la misma pantalla que su captura de tienda (la del paquete
    /// de revisión se deja para verla en `debug/`): `gemelas` las declara una por una. Solo se perdona la pareja declarada
    /// (misma huella que SU captura de tienda); si la gemela sale distinta se compara como cualquier otra, y si coincide con una
    /// tercera captura el grupo se sigue marcando (la de tienda se queda en el grupo). Antes el detector las juntaba a todas y el
    /// job terminaba en rojo (código 65) con las diez imágenes bien.
    private func comprobarCapturasDistintas() {
        var porHash: [String: [String]] = [:]
        for (etiqueta, huella) in huellas { porHash[huella, default: []].append(etiqueta) }
        let niveles = ["xxl-", "ax1-", "ax2-", "ax3-", "ax4-", "ax5-"]
        for (etiqueta, huella) in huellasDebug where !niveles.contains(where: { etiqueta.hasPrefix($0) }) {
            if let tienda = Self.gemelas[etiqueta], huellas[tienda] == huella { continue }
            porHash[huella, default: []].append(etiqueta)
        }
        let repetidas = porHash.values.filter { $0.count > 1 }
        for grupo in repetidas {
            let nombres = grupo.sorted().joined(separator: " = ")
            guard repetidasAvisadas.insert(nombres).inserted else { continue }
            omitir("CAPTURAS IDÉNTICAS: \(nombres)")
            XCTFail("Capturas idénticas: \(nombres)")
        }
    }

    /// Capturas de revisión (`debug/`) que repiten a propósito una captura de tienda: revisión → captura de tienda.
    /// Los nombres de tienda llevan el número de orden (`NN-nombre`): si cambian en el guion, hay que cambiarlos aquí.
    private static let gemelas: [String: String] = [
        "arta-08-tareas-filtros-al-final": "04-tareas",
        "arta-09-tarea": "05-tarea",
        "arta-20-avisos-por-atender": "06-avisos",
        "arta-17-mas": "09-todo"
    ]

    private func adjuntarResumen() {
        let listaCapturadas = capturadas.joined(separator: ", ")
        let listaOmitidas = omitidas.map { "  - \($0)" }.joined(separator: "\n")
        let listaCortes = cortes.map { "  - \($0)" }.joined(separator: "\n")
        adjuntarTexto(
            "resumen",
            "Capturadas (\(capturadas.count)): \(listaCapturadas)\nCortes contra la barra:\n\(listaCortes)\nRevisión: \(revisiones.joined(separator: ", "))\nOmitidas (\(omitidas.count)):\n\(listaOmitidas)\n"
        )
    }

    // MARK: - Revisión de Arta (cortes, hojas y finales de pantalla)

    private func recorrerArtaExtra() {
        // Tareas: la fila de filtros desplazada al final y el detalle de una tarea.
        if irAPestana(.tareas) {
            pausa(1.0)
            // Arrastre por coordenadas a la altura de los chips: un `swipe` sobre un chip que
            // queda fuera de la pantalla aborta la prueba («visible frame is empty»).
            let filtro = porPrefijo("tasks-filter-")
            if buscar([filtro], timeout: 5) != nil, filtro.isHittable {
                let y = filtro.frame.midY
                let ancho = app.frame.width
                arrastrar(desde: CGPoint(x: ancho * 0.85, y: y), hasta: CGPoint(x: ancho * 0.1, y: y))
                pausa(0.8)
                revisar("arta-08-tareas-filtros-al-final")
                arrastrar(desde: CGPoint(x: ancho * 0.1, y: y), hasta: CGPoint(x: ancho * 0.9, y: y))
                pausa(0.5)
            }
            if abrir([porPrefijo("task-row-")], desde: "Tareas") {
                pausa(1.5)
                revisar("arta-09-tarea")
                deslizarArriba(2)
                revisar("arta-10-tarea-abajo")
                volver(a: "Tareas", pestana: .tareas)
            } else {
                omitir("revisión: no se abrió ninguna tarea")
            }
        }

        if irAPestana(.inicio) {
            asegurarRaiz(.inicio, titulo: "Inicio")
            // El final de Inicio contra la barra de pestañas.
            deslizarArriba(4)
            revisar("arta-11-inicio-abajo")
            subirAlInicio(porId("inicio-greeting"))

            // Hoja de nueva tarea.
            if tocarSiExiste([porId("inicio-new-task")], timeout: 6) {
                pausa(1.5)
                revisar("arta-12-nueva-tarea")
                cerrarHoja(["Cancelar"])
            }

            // Aprobaciones y el detalle de la orden de compra.
            asegurarRaiz(.inicio, titulo: "Inicio")
            if abrir([porId("inicio-approvals"), porId("inicio-approvals-card")], desde: "Inicio", llegada: { self.porPrefijo("approval-order-").exists }) {
                pausa(1.2)
                if tocarSiExiste([porPrefijo("approval-order-")], timeout: 6) {
                    pausa(1.8)
                    revisar("arta-13-orden-de-compra")
                    deslizarArriba(2)
                    revisar("arta-14-orden-de-compra-abajo")
                    cerrarHoja(["Cerrar"])
                }
                volver(a: "Inicio", pestana: .inicio)
            }

            // Evento: el final de la ficha y su pestaña de tareas.
            asegurarRaiz(.inicio, titulo: "Inicio")
            if abrir([porPrefijo("inicio-event-")], desde: "Inicio", llegada: { self.porId("event-module-overview").exists }) {
                pausa(1.5)
                subirFilaDeModulos()
                revisar("arta-24-evento-arriba")
                deslizarArriba(4)
                revisar("arta-15-evento-abajo")
                for _ in 0..<4 { app.swipeDown(); pausa(0.4) }
                // Ronda 8: la barra del evento ya no es un segmentado «Tareas»: es Resumen | Producción | Dinero | Venta.
                if tocarSiExiste([porId("event-group-produccion")], timeout: 4) {
                    pausa(1.0)
                    revisar("arta-16-evento-produccion")
                    if tocarSiExiste([porId("event-group-dinero")], timeout: 4) {
                        pausa(1.0)
                        revisar("arta-27-evento-dinero")
                    }
                }
                volver(a: "Inicio", pestana: .inicio)
            }
        }

        // Más: arriba y el final de la lista.
        if tocarSiExiste([app.tabBars.buttons.matching(identifier: "tab-mas").firstMatch, porId("tab-mas"), app.tabBars.buttons["Todo"]], timeout: 6) {
            pausa(1.0)
            revisar("arta-17-mas")
            deslizarArriba(4)
            revisar("arta-18-mas-abajo")
        }

        // Chats: información del canal del evento (desde el título de la conversación).
        if irAPestana(.chats) {
            pausa(0.8)
            let tituloChats = tituloActual()
            if abrir([porPrefijo("chat-event-")], desde: tituloChats) {
                pausa(1.5)
                let cabecera = app.navigationBars.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Noche de Boleros")).firstMatch
                if tocarSiExiste([cabecera], timeout: 4) {
                    pausa(1.5)
                    revisar("arta-19-canal-info")
                }
                volver(a: tituloChats, pestana: .chats)
                volver(a: tituloChats, pestana: .chats)
            }
        }

        // Avisos: el filtro «Por atender» y las preferencias (desde la barra).
        if irAPestana(.avisos) {
            pausa(1.0)
            if tocarSiExiste([porId("notice-filter-action")], timeout: 4) {
                pausa(0.8)
                revisar("arta-20-avisos-por-atender")
                tocarSiExiste([porId("notice-filter-all")], timeout: 3)
            }
            if tocarSiExiste([porId("notice-filter-sent")], timeout: 4) {
                pausa(0.8)
                revisar("arta-23-avisos-enviados")
                tocarSiExiste([porId("notice-filter-all")], timeout: 3)
            }
            if abrir([porId("notice-prefs")], desde: "Avisos") {
                pausa(1.2)
                revisar("arta-21-avisos-preferencias")
                deslizarArriba(2)
                revisar("arta-22-avisos-preferencias-abajo")
                volver(a: "Avisos", pestana: .avisos)
            } else {
                omitir("revisión: no se abrieron las preferencias de avisos")
            }
        }
    }

    // MARK: - Estados de pantalla (ronda 9, defecto 17)

    /// Relanza la app en modo demo con `-ArtaDemoEstado <estado>` (`vacio`, `error` o `lento`; ver `DemoState`) y espera las pestañas.
    private func relanzar(estado: String) -> Bool {
        app.terminate()
        app.launchArguments = [
            "-ArtaDemo", "YES",
            "-ArtaDemoEstado", estado,
            "-AppleLanguages", "(es-MX)",
            "-AppleLocale", "es_MX"
        ]
        app.launch()
        guard buscar(elementosDePestana(.inicio), timeout: 40) != nil else {
            omitir("estado \(estado): la app no llegó a las pestañas")
            adjuntarJerarquia("dbg-estado-\(estado)-sin-pestanas")
            return false
        }
        pausa(1.5)
        return true
    }

    /// Lo que ninguna fixture graba: pantallas sin datos, con error de red y cargando. Van a `debug/` como `estado-*` (no son de
    /// tienda). Una captura que salga igual a otra hace fallar el guion (`comprobarCapturasDistintas`).
    private func recorrerEstados() {
        // Sin datos: Tareas, Chat y Avisos.
        if relanzar(estado: "vacio") {
            if irAPestana(.tareas) {
                pausa(1.5)
                revisar("estado-vacio-01-tareas")
            }
            if irAPestana(.chats) {
                pausa(1.5)
                revisar("estado-vacio-02-chats")
            }
            if irAPestana(.avisos) {
                pausa(1.2)
                revisar("estado-vacio-03-avisos")
            }
        }
        // Con error de red: Inicio y Tareas (cada una con su «Reintentar»).
        if relanzar(estado: "error") {
            revisar("estado-error-01-inicio")
            if irAPestana(.tareas) {
                pausa(1.5)
                revisar("estado-error-02-tareas")
            }
        }
        // Cargando: las respuestas tardan 25 s, así que Inicio se ve con su esqueleto.
        if relanzar(estado: "lento") {
            revisar("estado-carga-01-inicio")
        }
        app.terminate()
        app.launchArguments = [
            "-ArtaDemo", "YES",
            "-AppleLanguages", "(es-MX)",
            "-AppleLocale", "es_MX"
        ]
    }

    // MARK: - Letra grande y entrada (relanzan la app)

    /// Dynamic Type: lo que antes se cortaba con «…» debe acomodarse en más renglones y todo el cuerpo debe crecer, no solo
    /// el título (ronda 6). `categoria` es el nombre de UIKit (`UICTContentSizeCategoryXXL`, `…AccessibilityL`, `…AccessibilityXL`)
    /// y `prefijo` el de las capturas de revisión (`xxl-`, `ax2-`, `ax3-`). Con `completo` también Tareas, Chat y Avisos.
    private func recorrerLetraGrande(categoria: String, prefijo: String, completo: Bool) {
        app.terminate()
        app.launchArguments = [
            "-ArtaDemo", "YES",
            "-AppleLanguages", "(es-MX)",
            "-AppleLocale", "es_MX",
            "-UIPreferredContentSizeCategoryName", categoria
        ]
        app.launch()
        guard buscar(elementosDePestana(.inicio), timeout: 40) != nil else {
            omitir("letra grande \(prefijo): la app no llegó a las pestañas")
            return
        }
        _ = buscar([app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Buen")).firstMatch], timeout: 20)
        pausa(1.5)
        revisar("\(prefijo)-01-inicio")
        deslizarArriba(3)
        revisar("\(prefijo)-02-inicio-medio")
        guard completo else { return }
        if irAPestana(.tareas) {
            pausa(1.5)
            revisar("\(prefijo)-03-tareas")
        }
        if irAPestana(.chats) {
            pausa(1.2)
            revisar("\(prefijo)-04-chats")
        }
        // La campana vive en la raíz de Inicio: se sube hasta que se pueda tocar y se espera a que Avisos de verdad se vea
        // (ronda 6: `xxl-05-avisos` salió con la lista de Chat porque el toque no navegó).
        // Ronda 7 (revisión 2): en AX2 el toque de Inicio no cambió de pestaña a la primera y la campana cayó sobre Tareas
        // (`omitido: no se abrieron los Avisos`). Hasta tres intentos, cada uno desde Inicio y con su saludo a la vista.
        var avisosAbiertos = false
        for _ in 0..<3 {
            guard irAPestana(.inicio) else { continue }
            pausa(0.8)
            _ = buscar([app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Buen")).firstMatch], timeout: 6)
            subirAlInicio(porId("tab-avisos"))
            tocarSiExiste([porId("tab-avisos")], timeout: 6)
            if buscar([porId("notice-filter-all"), porId("notice-filter-action")], timeout: 10) != nil {
                avisosAbiertos = true
                break
            }
            adjuntarJerarquia("dbg-\(prefijo)-reintento-avisos")
        }
        if avisosAbiertos {
            pausa(1.2)
            revisar("\(prefijo)-05-avisos")
        } else {
            omitir("letra grande \(prefijo): no se abrieron los Avisos")
            adjuntarJerarquia("dbg-\(prefijo)-sin-avisos")
        }
        if tocarSiExiste([app.tabBars.buttons.matching(identifier: "tab-mas").firstMatch, porId("tab-mas"), app.tabBars.buttons["Todo"]], timeout: 6) {
            pausa(1.2)
            revisar("\(prefijo)-06-todo")
            // El perfil propio con letra grande (ronda 7: la tarjeta de Todo y la portada tenían que probarse también aquí).
            if tocarSiExiste([porId("more-profile")], timeout: 6), buscar([porId("profile-back")], timeout: 8) != nil {
                pausa(1.5)
                revisar("\(prefijo)-07-perfil")
            }
        }
    }

    /// La hoja de ubicación se pide aparte: con `-ArtaDemo YES` a secas no sale. No se acepta: el demo no mide,
    /// pero un diálogo del sistema no aporta nada a la captura.
    private func capturarHojaDeUbicacion() {
        app.terminate()
        app.launchArguments = [
            "-ArtaDemo", "YES",
            "-ArtaDemoUbicacion", "YES",
            "-AppleLanguages", "(es-MX)",
            "-AppleLocale", "es_MX"
        ]
        app.launch()
        guard buscar([porId("location-accept")], timeout: 40) != nil else {
            omitir("hoja de ubicación: no apareció con -ArtaDemoUbicacion YES")
            adjuntarJerarquia("dbg-sin-hoja-ubicacion")
            return
        }
        // Ronda 13 (defecto 2): la hoja se ajusta a su contenido con una animación; se espera a que termine antes de capturar y medir.
        pausa(1.8)
        revisar("arta-25-hoja-ubicacion")
        medirHuecoDeLaHoja()
        // «Ahora no» la cierra y la app sigue: Apple exige que no se bloquee (5.1.1).
        tocarSiExiste([porId("location-later")], timeout: 3)
        pausa(1.0)
        if porId("location-accept").exists {
            omitir("hoja de ubicación: «Ahora no» no la cerró")
            adjuntarJerarquia("dbg-hoja-ubicacion-abierta")
        }
    }

    /// Hueco máximo (pt) entre el último renglón de la hoja de ubicación y su borde de abajo (ronda 13, defecto 2).
    private static let huecoMaximoHoja: Double = 24

    /// Ronda 13 (defecto 2): mide en una captura cuántos pt en blanco quedan bajo el último renglón de la hoja de ubicación y
    /// FALLA la prueba si pasan de 24 (en R12 eran 136). El borde de abajo de la hoja es la primera fila blanca de la columna
    /// central contando desde abajo (bajo la hoja se ve la pantalla atenuada, gris).
    ///
    /// Ronda 14 (defecto 1): la medida de R13 decía 0.3 pt en una hoja con 136.0 pt vacíos. El «último renglón» era la primera fila con
    /// `luz < 232` entre x = 56 pt y el ancho − 56 pt, y la hoja de iOS 26 flota con esquinas de ≈ 51 pt de radio (su borde recto
    /// de abajo empieza en x = 59 pt): en x = 56 pt la fila del borde ya cae FUERA de la curva, en el gris atenuado (196), y ese gris
    /// se contaba como texto. Ahora: (1) solo se mira entre x = 100 pt y el ancho − 100 pt, bien dentro del tramo recto; (2) se
    /// descartan las 10 pt de arriba del borde (el indicador de inicio y el filo de la hoja); (3) «tinta» es algo claramente más
    /// oscuro que el blanco de LA HOJA (el blanco medido en su centro − 40 niveles), no un número fijo. Probado contra
    /// `18-arta-25-hoja-ubicacion.png` de R13 con la misma lógica en Python (PIL): borde 947.7 pt, último renglón 811.7 pt, hueco
    /// 136.0 pt (la medida vieja da 0.3 pt). Si no se puede medir con la hoja a la vista, la prueba también FALLA: un «no medí»
    /// silencioso es lo que dejó pasar el defecto dos rondas.
    @discardableResult
    private func medirHuecoDeLaHoja() -> Double? {
        let captura = XCUIScreen.main.screenshot()
        guard let imagen = captura.image.cgImage else {
            fallarMedidaDeLaHoja("no se pudo leer la captura para medir el hueco")
            return nil
        }
        let ancho = imagen.width
        let alto = imagen.height
        guard ancho > 0, alto > 0 else {
            fallarMedidaDeLaHoja("la captura salió vacía; no se midió el hueco")
            return nil
        }
        var datos = [UInt8](repeating: 0, count: ancho * alto * 4)
        let dibujada: Bool = datos.withUnsafeMutableBytes { memoria -> Bool in
            guard let contexto = CGContext(
                data: memoria.baseAddress,
                width: ancho,
                height: alto,
                bitsPerComponent: 8,
                bytesPerRow: ancho * 4,
                space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ) else { return false }
            contexto.draw(imagen, in: CGRect(x: 0, y: 0, width: ancho, height: alto))
            return true
        }
        guard dibujada else {
            fallarMedidaDeLaHoja("no se pudo decodificar la captura para medir el hueco")
            return nil
        }
        let pixeles = datos
        let escala: Double = Double(ancho) / Double(max(app.frame.width, 1))

        func luz(_ px: Int, _ py: Int) -> Double {
            let x = min(max(px, 0), ancho - 1)
            let y = min(max(py, 0), alto - 1)
            let i = (y * ancho + x) * 4
            return 0.299 * Double(pixeles[i]) + 0.587 * Double(pixeles[i + 1]) + 0.114 * Double(pixeles[i + 2])
        }

        // Borde de abajo de la hoja: tres columnas centrales blancas a la vez.
        let centro: Int = ancho / 2
        let separacion: Int = Int(40 * escala)
        var bordeAbajo: Int?
        var y: Int = alto - 1
        while y > alto / 2 {
            if luz(centro, y) >= 250, luz(centro - separacion, y) >= 250, luz(centro + separacion, y) >= 250 {
                bordeAbajo = y
                break
            }
            y -= 1
        }
        guard let borde = bordeAbajo else {
            fallarMedidaDeLaHoja("no se encontró el borde de abajo de la hoja; no se midió el hueco")
            return nil
        }

        // Último renglón (ronda 14): la primera fila con tinta subiendo desde el borde, SOLO entre x = 100 pt y el ancho − 100 pt
        // (el tramo recto del borde: las esquinas de la hoja de iOS 26 llegan hasta x ≈ 59 pt y su gris atenuado no es texto) y sin
        // las 10 pt de arriba del borde. «Tinta» = más oscuro que el blanco de la propia hoja por más de 40 niveles.
        let blancoDeLaHoja: Double = luz(centro, borde - 1)
        let umbralDeTinta: Double = blancoDeLaHoja - 40
        let desdeX: Int = Int(100 * escala)
        let hastaX: Int = ancho - Int(100 * escala)
        let paso: Int = max(Int(2 * escala), 1)
        let descartar: Int = Int(10 * escala)
        var ultimo: Int?
        var fila: Int = borde - 1 - descartar
        while fila > borde - Int(400 * escala), fila > 0 {
            var x: Int = desdeX
            var hayTinta = false
            while x < hastaX {
                if luz(x, fila) < umbralDeTinta { hayTinta = true; break }
                x += paso
            }
            if hayTinta { ultimo = fila; break }
            fila -= 1
        }
        guard let ultimaFila = ultimo else {
            fallarMedidaDeLaHoja("no se encontró ningún renglón sobre el borde de abajo; no se midió el hueco")
            return nil
        }

        let hueco: Double = Double(borde - ultimaFila) / escala
        var texto = "borde de abajo de la hoja: y=\(String(format: "%.1f", Double(borde) / escala)) pt\n"
            + "último renglón (tinta): y=\(String(format: "%.1f", Double(ultimaFila) / escala)) pt\n"
            + "blanco de la hoja: \(Int(blancoDeLaHoja)) · tinta: luz < \(Int(umbralDeTinta)) · columnas x = \(Int(100)) … ancho − \(Int(100)) pt\n"
            + "hueco: \(String(format: "%.1f", hueco)) pt (máximo \(Int(Self.huecoMaximoHoja)) pt)"
        // Comprobación cruzada por accesibilidad (solo informativa): el alto de la hoja y el pie del último texto.
        let hoja = porId("location-sheet")
        let pie = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Si eliges")).firstMatch
        if hoja.exists, pie.exists {
            texto += "\naccesibilidad: hoja y=\(String(format: "%.1f", Double(hoja.frame.minY))) … \(String(format: "%.1f", Double(hoja.frame.maxY))) pt"
                + " · último texto termina en y=\(String(format: "%.1f", Double(pie.frame.maxY))) pt"
        }
        adjuntarTexto("medida-hoja-ubicacion", texto)
        if hueco > Self.huecoMaximoHoja {
            omitir("hoja de ubicación: \(String(format: "%.1f", hueco)) pt vacíos bajo el último renglón (máximo \(Int(Self.huecoMaximoHoja)))")
            XCTFail("La hoja de ubicación deja \(String(format: "%.1f", hueco)) pt vacíos bajo el último renglón (máximo \(Int(Self.huecoMaximoHoja)) pt)")
        }
        return hueco
    }

    /// No poder medir la hoja ya a la vista es un fallo, no una omisión (ronda 14): una medida que «no encuentra nada» y deja pasar
    /// la prueba fue justo lo que escondió 136 pt vacíos en R13.
    private func fallarMedidaDeLaHoja(_ motivo: String) {
        omitir("hoja de ubicación: \(motivo)")
        adjuntarTexto("medida-hoja-ubicacion", "SIN MEDIR: \(motivo)")
        XCTFail("hoja de ubicación: \(motivo)")
    }

    /// Arrastre lento desde abajo hasta que la fila de módulos del evento quede sobre la barra de pestañas.
    /// Sin inercia (`withVelocity`): un `swipeUp` se pasa de largo y la fila se va por arriba.
    private func subirFilaDeModulos() {
        let fila = porId("event-module-overview")
        guard buscar([fila], timeout: 6) != nil else {
            omitir("evento: no apareció la fila de módulos")
            adjuntarJerarquia("dbg-sin-fila-modulos")
            return
        }
        // Revisión 05-12-2026: la barra de pestañas es propia (cápsula flotante); su tope es el de sus botones.
        let barra = app.tabBars.firstMatch.exists ? app.tabBars.firstMatch : porId("tab-inicio")
        for _ in 0..<4 {
            let tope = barra.exists ? barra.frame.minY : app.frame.height
            // Una fila y un poco del contenido de abajo a la vista.
            let sobra = fila.frame.midY - (tope - 130)
            if sobra <= 0 { return }
            let origen = app.coordinate(withNormalizedOffset: .zero)
            let desde = origen.withOffset(CGVector(dx: app.frame.width * 0.5, dy: tope - 20))
            let hasta = origen.withOffset(CGVector(dx: app.frame.width * 0.5, dy: tope - 20 - min(sobra + 10, tope * 0.7)))
            desde.press(forDuration: 0.05, thenDragTo: hasta, withVelocity: .slow, thenHoldForDuration: 0.2)
            pausa(0.6)
        }
    }

    /// Sin modo demo y sin sesión guardada, la app abre en la pantalla de entrada.
    private func capturarLogin() {
        app.terminate()
        app.launchArguments = ["-ArtaDemo", "NO", "-AppleLanguages", "(es-MX)", "-AppleLocale", "es_MX"]
        app.launchEnvironment = [:]
        app.launch()
        if let correo = buscar([porId("login-email")], timeout: 30) {
            pausa(1.0)
            revisar("login-01-entrada")
            capturarCartelera()
            // Con el teclado arriba: el formulario sube y nada queda tapado.
            if correo.isHittable {
                correo.tap()
                pausa(1.2)
                revisar("login-02-teclado")
            }
        } else {
            omitir("login: no apareció la pantalla de entrada")
            adjuntarJerarquia("dbg-sin-login")
        }
    }

    /// La cartelera sin cuenta: datos reales de producción, con sus pósters.
    private func capturarCartelera() {
        guard let boton = buscar([porId("login-cartelera")], timeout: 5), boton.isHittable else {
            omitir("cartelera: no apareció el botón en la entrada")
            return
        }
        boton.tap()
        if let tarjeta = buscar([porId("cartelera-show")], timeout: 25) {
            pausa(4.0)
            revisar("login-03-cartelera")
            tarjeta.tap()
            pausa(4.0)
            revisar("login-04-show")
            app.navigationBars.buttons.firstMatch.tap()
            pausa(1.0)
        } else {
            omitir("cartelera: no cargó ningún show")
            adjuntarJerarquia("dbg-sin-cartelera")
        }
        if let cerrar = buscar([porId("cartelera-cerrar")], timeout: 5) {
            cerrar.tap()
            pausa(1.0)
        }
    }

    /// Captura de revisión (sin prefijo `NN-`: el flujo la deja en debug/, no en la tienda). Ronda 9 (defecto 17): una
    /// captura «de más abajo» (`…-abajo`, `…-medio`) de una pantalla que cabe entera sale idéntica a la de arriba; esa no se
    /// repite (queda anotada en «Omitidas»). Cualquier otro par idéntico hace fallar el guion (`comprobarCapturasDistintas`).
    private func revisar(_ nombre: String) {
        despejarAlertas()
        esperarSinCarga()
        let pantalla = XCUIScreen.main.screenshot()
        if nombre.hasSuffix("-abajo") || nombre.hasSuffix("-medio"),
           let otra = nombreConHuella(huella(de: pantalla)) {
            omitir("\(nombre): la pantalla no se desplazó (cabe entera; idéntica a \(otra)); no se repite")
            return
        }
        adjuntarCapturaDebug(nombre, pantalla: pantalla)
        revisiones.append(nombre)
    }

    /// El nombre de una captura ya hecha con esa huella (de tienda o de revisión).
    private func nombreConHuella(_ huellaPng: String) -> String? {
        huellas.first(where: { $0.value == huellaPng })?.key ?? huellasDebug.first(where: { $0.value == huellaPng })?.key
    }

    /// Arrastre entre dos puntos de la pantalla (no depende de que un elemento siga visible).
    private func arrastrar(desde: CGPoint, hasta: CGPoint) {
        let origen = app.coordinate(withNormalizedOffset: .zero)
        let inicio = origen.withOffset(CGVector(dx: desde.x, dy: desde.y))
        let fin = origen.withOffset(CGVector(dx: hasta.x, dy: hasta.y))
        inicio.press(forDuration: 0.05, thenDragTo: fin)
    }

    private func deslizarArriba(_ veces: Int) {
        for _ in 0..<veces {
            app.swipeUp()
            pausa(0.5)
        }
        pausa(0.6)
    }

    /// Cierra una hoja con su botón («Cancelar», «Cerrar») o, si no aparece, deslizándola hacia abajo.
    private func cerrarHoja(_ botones: [String]) {
        for nombre in botones {
            let boton = app.buttons[nombre]
            if boton.exists && boton.isHittable {
                boton.tap()
                pausa(1.0)
                return
            }
        }
        let inicio = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.15))
        let fin = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.95))
        inicio.press(forDuration: 0.05, thenDragTo: fin)
        pausa(1.0)
    }

    // MARK: - Auditorio (tema oscuro)

    /// Cambia de productora desde Todo → Productora (el chip de Inicio se quitó en la ronda 6). `true` si el menú existía.
    private func cambiarProductora(a nombre: String) -> Bool {
        guard tocarSiExiste([app.tabBars.buttons.matching(identifier: "tab-mas").firstMatch, porId("tab-mas"), app.tabBars.buttons["Todo"]], timeout: 6),
              buscar([porId("more-entity-picker")], timeout: 8) != nil else { return false }
        // Todo puede quedar desplazado de la revisión anterior: se sube hasta poder tocar la fila «Productora».
        subirAlInicio(porId("more-entity-picker"))
        tocarSiExiste([porId("more-entity-picker")], timeout: 4)
        pausa(0.6)
        guard let opcion = buscar([app.buttons[nombre], app.menuItems[nombre]], timeout: 4) else {
            adjuntarJerarquia("dbg-menu-productora")
            return false
        }
        opcion.tap()
        // El aviso «Ahora en Auditorio» dura 1,6 s.
        pausa(0.5)
        if porId("entity-notice").exists {
            adjuntarCapturaDebug("\(nombre == "ARTA" ? "arta" : "auditorio")-00-aviso")
        }
        pausa(1.5)
        return true
    }

    private func recorrerAuditorio() {
        guard irAPestana(.inicio) else {
            omitir("auditorio: no se encontró la pestaña Inicio")
            return
        }
        asegurarRaiz(.inicio, titulo: "Inicio")
        guard cambiarProductora(a: "Auditorio") else {
            omitir("auditorio: Todo → Productora no ofreció el cambio")
            adjuntarJerarquia("dbg-sin-cambio")
            return
        }
        guard irAPestana(.inicio) else {
            omitir("auditorio: no se volvió a Inicio tras el cambio")
            return
        }
        _ = buscar([app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Buen")).firstMatch], timeout: 20)
        pausa(2.0)
        esperarSinCarga()
        adjuntarCapturaDebug("auditorio-01-inicio")
        adjuntarJerarquia("dbg-auditorio-inicio")

        if irAPestana(.chats) {
            _ = buscar([porPrefijo("chat-event-"), porPrefijo("chat-row-"), app.cells.firstMatch], timeout: 15)
            pausa(1.0)
            esperarSinCarga()
            adjuntarCapturaDebug("auditorio-02-chats")
            let tituloChats = tituloActual()
            if abrir([porPrefijo("chat-event-"), porPrefijo("chat-row-"), app.cells.firstMatch], desde: tituloChats) {
                pausa(1.5)
                esperarSinCarga()
                adjuntarCapturaDebug("auditorio-03-chat")
                volver(a: tituloChats, pestana: .chats)
            }
        }
        if irAPestana(.tareas) {
            pausa(1.5)
            esperarSinCarga()
            adjuntarCapturaDebug("auditorio-04-tareas")
        }
        if irAPestana(.avisos) {
            pausa(1.0)
            esperarSinCarga()
            adjuntarCapturaDebug("auditorio-05-avisos")
            if tocarSiExiste([porId("notice-filter-sent")], timeout: 4) {
                pausa(0.8)
                revisar("auditorio-12-avisos-enviados")
                tocarSiExiste([porId("notice-filter-all")], timeout: 3)
            }
            if abrir([porId("notice-prefs")], desde: "Avisos") {
                pausa(1.2)
                revisar("auditorio-11-avisos-preferencias")
                volver(a: "Avisos", pestana: .avisos)
            }
        }
        if tocarSiExiste([app.tabBars.buttons.matching(identifier: "tab-mas").firstMatch, porId("tab-mas"), app.tabBars.buttons["Todo"]], timeout: 6) {
            pausa(1.0)
            adjuntarCapturaDebug("auditorio-06-mas")
            deslizarArriba(4)
            revisar("auditorio-07-mas-abajo")
        }
        if irAPestana(.tareas) {
            pausa(1.0)
            if abrir([porPrefijo("task-row-")], desde: "Tareas") {
                pausa(1.5)
                revisar("auditorio-08-tarea")
                volver(a: "Tareas", pestana: .tareas)
            }
        }
        if irAPestana(.inicio) {
            asegurarRaiz(.inicio, titulo: "Inicio")
            deslizarArriba(4)
            revisar("auditorio-09-inicio-abajo")
            subirAlInicio(porId("inicio-greeting"))
            if abrir([porId("inicio-approvals"), porId("inicio-approvals-card")], desde: "Inicio", llegada: { self.porPrefijo("approval-order-").exists }) {
                pausa(1.5)
                revisar("auditorio-10-aprobaciones")
                volver(a: "Inicio", pestana: .inicio)
            }
        }

        // De regreso a Arta, como estaba.
        if !cambiarProductora(a: "ARTA") {
            omitir("auditorio: no se pudo volver a ARTA desde Todo → Productora")
        }
        _ = irAPestana(.inicio)
    }

    /// Desliza hacia abajo (el contenido sube) hasta que el elemento de arriba se pueda tocar.
    private func subirAlInicio(_ elemento: XCUIElement) {
        var intentos = 0
        while elemento.exists && !elemento.isHittable && intentos < 5 {
            app.swipeDown()
            pausa(0.6)
            intentos += 1
        }
    }

    // MARK: - Evento en Producción (09)

    /// `arta-28-evento-produccion` (debug). Desde el detalle del evento abierto: arriba, «Producción» (sus tareas nativas: «Nueva
    /// tarea del evento» y «Abiertas»). Ronda 9 (defecto 1): dejó el paquete de tienda (10 de 11; trae «Abrir en la web» y un
    /// segundo segmentado), pero se sigue revisando aquí.
    private func capturarEventoProduccion() {
        // Se regresa arriba para ver la barra de grupos y se parte de cero.
        for _ in 0..<2 { app.swipeDown(); pausa(0.5) }
        guard tocarSiExiste([porId("event-group-produccion"), app.buttons["Producción"]], timeout: 6) else {
            omitir("evento-produccion: no se encontró el grupo Producción en el detalle del evento")
            adjuntarJerarquia("dbg-sin-grupo-produccion")
            return
        }
        let nuevaTarea = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Nueva tarea")).firstMatch
        _ = buscar([nuevaTarea, app.staticTexts["Abiertas"]], timeout: 8)
        pausa(1.5)
        let llego = Date().addingTimeInterval(8)
        while !(nuevaTarea.exists || app.staticTexts["Abiertas"].exists) && Date() < llego { pausa(0.3) }
        revisar("arta-28-evento-produccion")
    }

    // MARK: - Secciones del evento y addendums (12-12-2026)

    /// `arta-30…34` (revisión, no tienda): las cinco secciones del evento abierto (Resumen, Checklist, Campaña, Órdenes de compra y
    /// Addendums), `arta-35-nuevo-adendum` y `arta-36-nueva-orden`, las hojas nativas ya llenas. Se cierran con «Cancelar» y
    /// «Descartar»: no se envía nada.
    private func capturarSeccionesDelEvento() {
        for _ in 0..<2 { app.swipeDown(); pausa(0.4) }
        let secciones: [(String, String)] = [
            ("event-module-overview", "arta-30-evento-resumen"), ("event-group-checklist", "arta-31-evento-checklist"),
            ("event-group-campana", "arta-32-evento-campana"), ("event-group-ordenes", "arta-33-evento-ordenes"),
            ("event-group-adendums", "arta-34-evento-adendums")
        ]
        // 12-12-2026: las cinco secciones son nativas y se pintan en el mismo evento (antes Checklist, Campaña y Órdenes abrían
        // la web encima). Se captura cada una arriba y, si es larga, una segunda vez más abajo.
        for (clave, nombre) in secciones {
            if tocarSiExiste([porId(clave)], timeout: 5) {
                pausa(1.5)
                revisar(nombre)
                if clave != "event-module-overview" {
                    app.swipeUp()
                    pausa(1.0)
                    revisar(nombre + "-abajo")
                    for _ in 0..<2 { app.swipeDown(); pausa(0.4) }
                }
            } else {
                omitir("\(nombre): no se encontró la sección \(clave)")
            }
        }
        guard tocarSiExiste([porId("adendum-new")], timeout: 5) else {
            omitir("nuevo-adendum: no salió el botón «Nuevo addendum» (¿po.edit en la demo?)")
            adjuntarJerarquia("dbg-sin-nuevo-adendum")
            return
        }
        let campos: [(String, String)] = [
            ("adendum-person", "Trío Luna de Plata"), ("adendum-amount", "15000"),
            ("adendum-concept", "Hospedaje del trío, dos noches"), ("pay-account", "012180001234567899")
        ]
        llenar(campos)
        pausa(1.0)
        revisar("arta-35-nuevo-adendum")
        descartarHoja()
        guard tocarSiExiste([porId("event-group-ordenes")], timeout: 5), tocarSiExiste([porId("orders-new")], timeout: 5) else {
            omitir("nueva-orden: no salió «Solicitar orden de compra»")
            return
        }
        llenar([
            ("order-vendor", "Audio Profesional Demo"), ("order-amount", "28500"),
            ("order-concept", "Renta de audio"), ("pay-account", "012180001234567899")
        ])
        app.swipeUp()
        pausa(0.6)
        _ = tocarSiExiste([porId("order-sign-name")], timeout: 4)
        pausa(1.0)
        revisar("arta-36-nueva-orden")
        descartarHoja()
    }

    private func llenar(_ campos: [(String, String)]) {
        for (id, texto) in campos {
            let campo = app.textFields[id].exists ? app.textFields[id] : app.textViews[id]
            if !campo.waitForExistence(timeout: 2) { app.swipeUp() }
            if campo.waitForExistence(timeout: 4) {
                campo.tap()
                campo.typeText(texto)
            }
        }
    }

    private func descartarHoja() {
        _ = tocarSiExiste([app.buttons["Cancelar"]], timeout: 4)
        _ = tocarSiExiste([app.buttons["Descartar"]], timeout: 3)
        pausa(1.0)
    }

    /// Administración con la persona de contabilidad (`-ArtaDemoRol contabilidad`): el arte de todos los eventos, lo que no es de uno
    /// solo y, al tocar un evento, lo suyo y el cuadro de un pago.
    private func capturarAdministracion() {
        app.terminate()
        app.launchArguments = [
            "-ArtaDemo", "YES", "-ArtaDemoRol", "contabilidad", "-AppleLanguages", "(es-MX)", "-AppleLocale", "es_MX"
        ]
        app.launch()
        guard tocarSiExiste([porId("inicio-administracion")], timeout: 40) else {
            omitir("administración: no salió su acceso en Inicio")
            return
        }
        func secciones(_ claves: [String], prefijo: String) {
            for seccion in claves {
                guard tocarSiExiste([porId("admin-\(seccion)")], timeout: 6) else {
                    omitir("administración: no se encontró la sección \(seccion)")
                    continue
                }
                pausa(1.2)
                revisar("\(prefijo)-\(seccion)")
            }
        }
        pausa(1.5)
        revisar("adm-eventos")
        secciones(["pagos", "comprobantes", "excel"], prefijo: "adm")
        // La fila se recorre con la sección abierta: se regresa de una en una hasta que «Eventos» quede a la vista.
        for seccion in ["comprobantes", "pagos", "eventos"] {
            _ = tocarSiExiste([porId("admin-\(seccion)")], timeout: 4)
            pausa(0.6)
        }
        // «Noche de Boleros»: la que debe, con addendums.
        guard tocarSiExiste([porId("admin-evento-cbf9b2784b0797342c1629b09")], timeout: 6) else {
            omitir("administración: no abrió un evento")
            return
        }
        pausa(1.2)
        secciones(["adendums", "comprobantes", "pagos"], prefijo: "adm-evento")
        if tocarSiExiste([porId("admin-nuevo-pago")], timeout: 4) {
            pausa(1.0)
            revisar("adm-pago")
            _ = tocarSiExiste([app.buttons["Cancelar"]], timeout: 4)
        }
        app.terminate()
        app.launchArguments = ["-ArtaDemo", "YES", "-AppleLanguages", "(es-MX)", "-AppleLocale", "es_MX"]
    }

    // MARK: - Cortes limpios (ronda 8)

    /// La barra de pestañas flotante es una cápsula que empieza en y≈850 pt y trae un desvanecido de 24 pt encima. Se leen las
    /// filas 62…839: lo que cae en 832…839 es lo que se vería asomando sobre la barra. Con esas 8 filas vacías, lo último que
    /// se ve (tarjeta, fila o botón) termina completo en un hueco y no hay un pedazo de la siguiente.
    /// 12-12-2026: la barra ya es la del sistema (`TabView`, iOS 26): su cápsula de vidrio empieza en y≈873 pt (medido en las
    /// capturas de la corrida 49049347395). Se miran las 12 filas justo arriba de ella (856…867): con la pantalla vacía ahí solo
    /// hay 2–4 niveles de diferencia (el borde del sistema); algo que pase de 5.5 es contenido que sigue bajo la barra.
    private static let filaCorteDesde = 856
    private static let filaCorteHasta = 867

    /// Un bloque de contenido: filas consecutivas (en puntos) con algo distinto al fondo de la pantalla.
    private struct Banda {
        var arriba: Int
        var abajo: Int
        var alto: Int { abajo - arriba + 1 }
    }

    private struct Lectura {
        var filas: [Int: Bool]
        var bandas: [Banda]
        /// Filas con TEXTO (píxeles mucho más oscuros que el fondo), no solo con el blanco de una tarjeta.
        var texto: [Int: Bool] = [:]

        func hayContenido(_ rango: ClosedRange<Int>) -> Bool {
            rango.contains(where: { filas[$0] == true })
        }

        func hayTexto(_ rango: ClosedRange<Int>) -> Bool {
            rango.contains(where: { texto[$0] == true })
        }
    }

    /// Fotografía la pantalla y la reduce a filas «con contenido / sin contenido» (por puntos) y a bandas. Una fila tiene
    /// contenido si alguna de sus 12 muestras difiere del fondo (columna de 6 pt): más clara (el blanco de las tarjetas sobre
    /// el gris de la página) o mucho más oscura (texto, iconos). El filo y la sombra de una tarjeta (hasta -14 niveles en sus
    /// 3 primeras filas de abajo) no cuentan; el desvanecido sobre la barra atenúa el contraste y por eso el umbral baja ahí.
    private func leerPantalla(desde yMin: Int) -> Lectura? {
        let captura = XCUIScreen.main.screenshot()
        guard let imagen = captura.image.cgImage else { return nil }
        let ancho = imagen.width
        let alto = imagen.height
        guard ancho > 0, alto > 0 else { return nil }
        var datos = [UInt8](repeating: 0, count: ancho * alto * 4)
        let dibujada: Bool = datos.withUnsafeMutableBytes { memoria -> Bool in
            guard let contexto = CGContext(
                data: memoria.baseAddress,
                width: ancho,
                height: alto,
                bitsPerComponent: 8,
                bytesPerRow: ancho * 4,
                space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ) else { return false }
            contexto.draw(imagen, in: CGRect(x: 0, y: 0, width: ancho, height: alto))
            return true
        }
        guard dibujada else { return nil }
        let escala = Double(ancho) / Double(max(app.frame.width, 1))
        let pixeles = datos

        func luz(_ x: Double, _ y: Int) -> Double {
            let px = min(max(Int(x * escala), 0), ancho - 1)
            let py = min(max(Int((Double(y) + 0.5) * escala), 0), alto - 1)
            let i = (py * ancho + px) * 4
            return 0.299 * Double(pixeles[i]) + 0.587 * Double(pixeles[i + 1]) + 0.114 * Double(pixeles[i + 2])
        }

        let columnas: [Double] = [28, 44, 60, 100, 140, 180, 220, 260, 300, 340, 380, 412]
        var filas: [Int: Bool] = [:]
        var texto: [Int: Bool] = [:]
        for y in yMin...Self.filaCorteHasta {
            let referencia = luz(6, y)
            // Sin desvanecido sobre la barra del sistema: el contraste es el mismo hasta su borde.
            let visible = 1.0
            var contenido = false
            var oscuro = false
            for x in columnas {
                let diferencia = luz(x, y) - referencia
                let umbral = y >= Self.filaCorteDesde ? 5.5 : max(2.2 * visible, 1.6)
                if diferencia > umbral || diferencia < -24 * visible {
                    contenido = true
                }
                // Texto: bastante más oscuro que cualquier sombra o filo de tarjeta (esos no pasan de -14 niveles).
                if diferencia < -45 * visible { oscuro = true }
            }
            filas[y] = contenido
            texto[y] = oscuro
        }

        // Bandas: filas con contenido separadas por menos de 6 filas vacías son la misma.
        var crudas: [Banda] = []
        var inicio: Int?
        var ultimo = 0
        for y in yMin...Self.filaCorteHasta {
            if filas[y] == true {
                if inicio == nil { inicio = y }
                ultimo = y
            } else if let i = inicio, y - ultimo >= 6 {
                crudas.append(Banda(arriba: i, abajo: ultimo))
                inicio = nil
            }
        }
        if let i = inicio { crudas.append(Banda(arriba: i, abajo: ultimo)) }

        // Un renglón suelto (el título de un grupo) pegado a lo de abajo es parte de ello: no se corta entre los dos.
        var bandas: [Banda] = []
        for banda in crudas {
            if let previa = bandas.last, previa.alto < 34, banda.arriba - previa.abajo <= 14 {
                bandas[bandas.count - 1].abajo = banda.abajo
            } else {
                bandas.append(banda)
            }
        }
        return Lectura(filas: filas, bandas: bandas, texto: texto)
    }

    /// Cuánto se movió de verdad el contenido entre dos lecturas (positivo: subió), emparejando bandas del mismo alto.
    private func desplazamientoReal(antes: [Banda], despues: [Banda], esperado: Double) -> Double? {
        if antes.count == despues.count, zip(antes, despues).allSatisfy({ $0.arriba == $1.arriba && $0.abajo == $1.abajo }) {
            return 0
        }
        var mejor: (error: Double, desplazamiento: Double)?
        for a in antes where a.arriba > 100 && a.arriba < 700 {
            for b in despues where abs(a.alto - b.alto) <= 6 {
                let d = Double(a.arriba - b.arriba)
                let error = abs(d - esperado)
                if error <= 26, mejor == nil || error < (mejor?.error ?? 0) {
                    mejor = (error, d)
                }
            }
        }
        return mejor?.desplazamiento
    }

    /// Mueve el contenido `delta` pt (positivo: sube, el dedo va hacia arriba) con un arrastre lento y sin inercia.
    /// `holgura` es el recorrido del dedo que se pierde antes de que el desplazamiento arranque (se calibra con lo medido).
    private func desplazar(_ delta: Double, holgura: Double) {
        let recorrido = CGFloat(abs(delta) + holgura)
        let origen = app.coordinate(withNormalizedOffset: .zero)
        // En el margen izquierdo (fuera de las tarjetas): arrastrar desde el centro abría el menú «Productora» de Todo y la
        // pantalla dejaba de moverse (corrida 49049347395).
        let x: CGFloat = 8
        let sube = delta > 0
        let yInicio: CGFloat = sube ? 760 : 200
        let yFin = min(max(sube ? yInicio - recorrido : yInicio + recorrido, 120), 800)
        let desde = origen.withOffset(CGVector(dx: x, dy: yInicio))
        let hasta = origen.withOffset(CGVector(dx: x, dy: yFin))
        desde.press(forDuration: 0.05, thenDragTo: hasta, withVelocity: .slow, thenHoldForDuration: 0.3)
        pausa(0.7)
    }

    /// Ronda 9 (defectos 2, 3 y 4): la captura se queda en desplazamiento 0 y solo se mide lo que asoma bajo la barra. Regla: una
    /// tarjeta entera que asoma bajo la barra flotante (que ya trae su desvanecido) NO es corte si su encabezado queda visible y
    /// ninguna línea de texto se parte; un encabezado cortado arriba es peor que una tarjeta que se desvanece abajo. Aquí:
    /// - nada en las filas 832…839: limpio;
    /// - algo, pero sin texto en esas filas y con un bloque alto (≥ 60 pt) que arranca a la vista: la tarjeta se desvanece (acepta);
    /// - texto en esas filas: una línea se parte bajo la barra (NO LIMPIO: se anota y, desde la ronda 13, la prueba FALLA; no se
    ///   mueve nada). Solo se llama desde `capturar` con una captura de tienda.
    @discardableResult
    private func evaluarCabecera(_ etiqueta: String) -> Bool {
        var bitacora: [String] = ["desplazamiento 0: no se mueve nada"]
        var limpia = false
        var detalle = "sin leer"
        if let lectura = leerPantalla(desde: 64) {
            let bajo = lectura.hayContenido(Self.filaCorteDesde...Self.filaCorteHasta)
            let texto = lectura.hayTexto(Self.filaCorteDesde...Self.filaCorteHasta)
            let ultima = lectura.bandas.last
            bitacora.append("últimas bandas: " + lectura.bandas.suffix(3).map { "\($0.arriba)-\($0.abajo)" }.joined(separator: " "))
            if !bajo {
                limpia = true
                detalle = "nada asoma bajo la barra"
            } else if !texto, let ultima, ultima.alto >= 60, ultima.arriba <= 760 {
                limpia = true
                detalle = "una tarjeta entera se desvanece bajo la barra (arriba y=\(ultima.arriba), alto \(ultima.alto) pt), sin texto partido"
            } else {
                detalle = texto ? "una línea de texto se parte bajo la barra" : "un bloque corto asoma bajo la barra"
            }
        } else {
            bitacora.append("no se pudo leer la pantalla")
        }
        bitacora.append("REGLA DE LA TARJETA: \(detalle)")
        bitacora.append(limpia ? "RESULTADO: limpio" : "RESULTADO: NO LIMPIO")
        adjuntarTexto("corte-\(etiqueta)", bitacora.joined(separator: "\n"))
        cortes.append("\(etiqueta): \(limpia ? "limpio" : "NO LIMPIO") (desplazamiento 0; \(detalle))")
        if !limpia {
            omitir("\(etiqueta): algo se corta bajo la barra de pestañas con desplazamiento 0 (ver corte-\(etiqueta))")
            // Ronda 13 (defecto 1): esta función solo corre en capturas de TIENDA. En R12 «03-evento-detalle» salió con «Notas» a
            // medio fundir, el guion lo anotó como NO LIMPIO y la entregó igual. Ahora el corte sucio hace fallar la prueba.
            XCTFail("\(etiqueta): NO LIMPIO, una línea de texto o un bloque se corta bajo la barra de pestañas (ver corte-\(etiqueta))")
        }
        return limpia
    }

    /// Deja la pantalla actual (recién abierta, arriba del todo) con el último bloque completo sobre la barra de pestañas.
    ///
    /// Lee la pantalla y, mientras las filas 832…839 tengan contenido (algo cortado o un pedazo asomando de la siguiente):
    /// - si lo cortado es un bloque que apenas asoma (hasta 110 pt), baja el contenido lo justo para esconderlo;
    /// - si no se puede (ya está arriba del todo) o el bloque es grande, sube de 24 en 24 hasta que su borde de abajo se vea.
    /// `arriba` (pt donde termina la barra de título o de estado): si ahí hay un bloque cortado, sube de 10 en 10 hasta que
    /// aparezca el hueco, siempre que abajo siga limpio; si no lo logra, se queda como estaba y lo anota.
    /// Devuelve si quedó limpio; el detalle va al adjunto `corte-<etiqueta>` y al resumen.
    @discardableResult
    private func colocarCorteLimpio(_ etiqueta: String, arriba: Int? = nil) -> Bool {
        let yMin = (arriba ?? 62) + 2
        var holgura = 10.0
        var subido = 0.0
        var anterior: Lectura?
        var ultimoDelta = 0.0
        var tanteoArriba = false
        var aceptarArriba = false
        var limpia = false
        var bitacora: [String] = []

        for paso in 0..<30 {
            guard let lectura = leerPantalla(desde: yMin) else {
                bitacora.append("paso \(paso): no se pudo leer la pantalla")
                break
            }
            // Lo que de verdad se movió con el último arrastre (calibra la holgura y la cuenta de lo subido).
            var real: Double?
            if let previa = anterior, ultimoDelta != 0 {
                real = desplazamientoReal(antes: previa.bandas, despues: lectura.bandas, esperado: ultimoDelta)
                if let real {
                    subido = max(0, subido + real)
                    if abs(real) > 3 {
                        holgura = min(max(abs(ultimoDelta) + holgura - abs(real), 0), 25)
                    }
                    // Bajar sin que se mueva nada: se está arriba del todo.
                    if ultimoDelta < 0 && abs(real) < 3 { subido = 0 }
                } else {
                    subido = max(0, subido + ultimoDelta)
                }
            }

            let sucio = lectura.hayContenido(Self.filaCorteDesde...Self.filaCorteHasta)
            var arribaCortado = false
            if let arriba {
                arribaCortado = lectura.hayContenido((arriba + 3)...(arriba + 7))
            }
            let resumenBandas = lectura.bandas.suffix(3).map { "\($0.arriba)-\($0.abajo)" }.joined(separator: " ")
            bitacora.append("paso \(paso): sucio=\(sucio) arribaCortado=\(arribaCortado) subido≈\(Int(subido)) holgura≈\(Int(holgura)) real=\(real.map { String(Int($0)) } ?? "?") últimas bandas: \(resumenBandas)")

            if !sucio && (!arribaCortado || aceptarArriba) {
                limpia = true
                if arribaCortado { bitacora.append("arriba cortado: no se pudo evitar sin ensuciar abajo") }
                break
            }

            var delta = 0.0
            if sucio {
                if tanteoArriba {
                    // El último tanteo hacia arriba dejó algo asomando abajo: se deshace y se acepta el borde de arriba.
                    delta = -min(ultimoDelta, 10)
                    tanteoArriba = false
                    aceptarArriba = true
                } else if let ultima = lectura.bandas.last {
                    // Que el bloque que asoma quede con su borde de arriba en y≈844 (bajo el desvanecido): lo de arriba termina ~17 pt antes.
                    let descenso = Double(870 - ultima.arriba)
                    if descenso <= 110 && subido >= descenso - 8 {
                        delta = -descenso
                    } else {
                        delta = 24
                    }
                } else {
                    break
                }
            } else {
                // Abajo limpio y arriba cortado: de a poco hacia arriba.
                delta = 10
                tanteoArriba = true
            }
            // Arriba del todo no se puede subir más: si el último arrastre hacia arriba no movió nada, es el final.
            if let real, abs(real) < 3, ultimoDelta > 0, delta > 0 {
                bitacora.append("fin de la pantalla: no se puede subir más")
                // Si abajo ya estaba limpio, solo queda el borde de arriba sin resolver: se acepta y se anota.
                if !sucio { limpia = true }
                break
            }
            anterior = lectura
            ultimoDelta = delta
            desplazar(delta, holgura: holgura)
        }

        bitacora.append(limpia ? "RESULTADO: limpio" : "RESULTADO: NO LIMPIO")
        adjuntarTexto("corte-\(etiqueta)", bitacora.joined(separator: "\n"))
        cortes.append("\(etiqueta): \(limpia ? "limpio" : "NO LIMPIO") (subido≈\(Int(subido)) pt)")
        if !limpia {
            omitir("\(etiqueta): el corte contra la barra de pestañas no quedó limpio (ver corte-\(etiqueta))")
            // Ronda 13 (defecto 1): igual que `evaluarCabecera`, una captura de tienda con el corte sucio no se perdona.
            XCTFail("\(etiqueta): NO LIMPIO, el corte contra la barra de pestañas no quedó limpio (ver corte-\(etiqueta))")
        }
        return limpia
    }

    // MARK: - Captura

    /// Qué hacer con el borde de abajo de una captura de tienda (la barra de pestañas flotante empieza en y≈850).
    private enum Corte {
        /// Nada: la pantalla se captura como está.
        case ninguno
        /// Se desplaza hasta que lo último que se ve termina entre tarjetas (`colocarCorteLimpio`). `arriba`: dónde termina la
        /// barra de título o de estado.
        case limpio(arriba: Int?)
        /// Desplazamiento 0, sin mover nada (ronda 9): el título, el estado y el botón principal tienen que verse; solo se MIDE
        /// si algo se corta bajo la barra (`evaluarCabecera`).
        case encabezado
    }

    /// Captura de pantalla completa `NN-nombre`, adjunta al resultado. `llegada` dice qué debe verse para que sea la
    /// pantalla que promete el nombre (ronda 6): si no aparece en 8 s, la captura no se numera como de tienda y queda como
    /// `dbg-NN-nombre-no-coincide` para poder mirarla.
    private func capturar(
        _ numero: Int,
        _ nombre: String,
        sufijo: String = "",
        llegada: (() -> Bool)? = nil,
        corte: Corte = .ninguno
    ) {
        despejarAlertas()
        esperarSinCarga()
        let prefijo = (numero < 10 ? "0\(numero)" : "\(numero)") + sufijo
        let etiqueta = "\(prefijo)-\(nombre)"
        if let llegada {
            let limite = Date().addingTimeInterval(8)
            while !llegada() && Date() < limite { pausa(0.3) }
            if !llegada() {
                omitir("\(etiqueta): no se vio lo propio de la pantalla; la captura queda en debug como no-coincide")
                adjuntarJerarquia("dbg-\(etiqueta)")
                adjuntarCapturaDebug("dbg-\(etiqueta)-no-coincide")
                return
            }
        }
        switch corte {
        case .ninguno:
            break
        case .limpio(let arriba):
            colocarCorteLimpio(etiqueta, arriba: arriba)
            // El indicador de desplazamiento tarda ~1 s en apagarse: no debe salir en la captura.
            pausa(1.8)
            esperarSinCarga()
        case .encabezado:
            evaluarCabecera(etiqueta)
        }
        let pantalla = XCUIScreen.main.screenshot()

        let adjunto = XCTAttachment(screenshot: pantalla)
        adjunto.name = etiqueta
        adjunto.lifetime = .keepAlways
        add(adjunto)
        guardarEnDisco(pantalla, etiqueta)
        huellas[etiqueta] = huella(de: pantalla)
        capturadas.append(etiqueta)
    }

    /// Captura para depurar (no es de tienda: el flujo no la confunde con las `NN-`).
    private func adjuntarCapturaDebug(_ nombre: String, pantalla: XCUIScreenshot? = nil) {
        let captura = pantalla ?? XCUIScreen.main.screenshot()
        let adjunto = XCTAttachment(screenshot: captura)
        adjunto.name = nombre
        adjunto.lifetime = .keepAlways
        add(adjunto)
        huellasDebug[nombre] = huella(de: captura)
    }

    /// SHA-256 del PNG: dos capturas con la misma huella son la misma imagen.
    private func huella(de pantalla: XCUIScreenshot) -> String {
        SHA256.hash(data: pantalla.pngRepresentation).map { String(format: "%02x", $0) }.joined()
    }

    /// Una misma pantalla a dos tamaños de letra distintos nunca puede dar el mismo PNG (ronda 8: `ax3-*` y `ax5-*` de R7
    /// eran copias porque la app topaba en AX3). Compara `xxl`, `ax1` … `ax5` por nombre de pantalla (`01-inicio`, …).
    private func comprobarLetraGrandeDistinta() {
        let niveles = ["xxl", "ax1", "ax2", "ax3", "ax4", "ax5"]
        var porPantalla: [String: [String: String]] = [:]
        for (nombre, huellaPng) in huellasDebug {
            for nivel in niveles where nombre.hasPrefix(nivel + "-") {
                let pantalla = String(nombre.dropFirst(nivel.count + 1))
                porPantalla[pantalla, default: [:]][nivel] = huellaPng
            }
        }
        for (pantalla, porNivel) in porPantalla {
            var porHuella: [String: [String]] = [:]
            for (nivel, huellaPng) in porNivel { porHuella[huellaPng, default: []].append(nivel) }
            for grupo in porHuella.values where grupo.count > 1 {
                let nombres = grupo.sorted().map { "\($0)-\(pantalla)" }.joined(separator: " = ")
                omitir("LETRA GRANDE IDÉNTICA: \(nombres)")
                XCTFail("Capturas de letra grande idénticas: \(nombres)")
            }
        }
    }

    /// Copia el PNG a `ARTA_SHOT_DIR` si existe. Un fallo aquí no rompe nada.
    private func guardarEnDisco(_ pantalla: XCUIScreenshot, _ etiqueta: String) {
        guard let ruta = ProcessInfo.processInfo.environment["ARTA_SHOT_DIR"], !ruta.isEmpty else { return }
        let carpeta = URL(fileURLWithPath: ruta, isDirectory: true)
        try? FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
        try? pantalla.pngRepresentation.write(to: carpeta.appendingPathComponent("\(etiqueta).png"))
    }

    private func omitir(_ motivo: String) {
        omitidas.append(motivo)
    }

    private func adjuntarTexto(_ nombre: String, _ texto: String) {
        let adjunto = XCTAttachment(string: texto)
        adjunto.name = nombre
        adjunto.lifetime = .keepAlways
        add(adjunto)
    }

    /// Árbol de accesibilidad de la pantalla actual: dice qué identificadores existen.
    private func adjuntarJerarquia(_ nombre: String) {
        adjuntarTexto(nombre, app.debugDescription)
    }

    // MARK: - Elementos

    /// 12-12-2026: los segmentados son el `Picker` del sistema; sus opciones se buscan por la etiqueta si el identificador no llega.
    private static let segmentos = ["notice-filter-action": "Por atender", "notice-filter-all": "Todos", "notice-filter-sent": "Enviados"]

    private func porId(_ id: String) -> XCUIElement {
        let elemento = app.descendants(matching: .any).matching(identifier: id).firstMatch
        if let etiqueta = Self.segmentos[id], !elemento.exists {
            return app.segmentedControls.buttons[etiqueta].firstMatch
        }
        return elemento
    }

    private func porPrefijo(_ prefijo: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@", prefijo)).firstMatch
    }

    /// Por identificador (lo pone la app) y, como plan B, por la etiqueta visible.
    private func elementosDePestana(_ pestana: Pestana) -> [XCUIElement] {
        [
            app.tabBars.buttons.matching(identifier: pestana.id).firstMatch,
            app.tabBars.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", pestana.etiqueta)).firstMatch,
            porId(pestana.id)
        ]
    }

    /// Título de la barra de navegación visible ("" si no hay): sirve para saber si
    /// un toque navegó de verdad.
    private func tituloActual() -> String {
        let barra = app.navigationBars.firstMatch
        return barra.exists ? barra.identifier : ""
    }

    // MARK: - Navegación

    private func irAPestana(_ pestana: Pestana) -> Bool {
        guard pestana.id == Pestana.avisos.id else {
            return tocarSiExiste(elementosDePestana(pestana), timeout: 8)
        }
        // La campana vive en la raíz de Inicio: primero Inicio (un toque la devuelve a su raíz; pasado más de medio segundo
        // no cuenta como doble toque de cambio de entidad), se sube hasta poder tocarla y se espera a que Avisos de
        // verdad se vea. Ronda 6 (05-12-2026): antes, tras Tareas el toque no navegaba y 05/07 se omitían; un reintento
        // desde la misma raíz lo resuelve (igual que la letra grande, que ya funcionaba).
        _ = tocarSiExiste(elementosDePestana(.inicio), timeout: 6)
        pausa(0.8)
        for _ in 0..<2 {
            subirAlInicio(porId(pestana.id))
            if tocarSiExiste([porId(pestana.id)], timeout: 6),
               buscar([porId("notice-filter-all"), porId("notice-filter-action")], timeout: 6) != nil {
                return true
            }
        }
        return false
    }

    /// Si la pila de la pestaña quedó con algo encima, tocar la pestaña activa vuelve a su raíz.
    private func asegurarRaiz(_ pestana: Pestana, titulo: String) {
        if tituloActual() == titulo { return }
        _ = irAPestana(pestana)
        pausa(0.8)
    }

    /// Toca el primer candidato que exista y devuelve `true` solo si la pantalla cambió. Sin barra de navegación (muchas
    /// pantallas la ocultan) el título no sirve: `llegada` dice qué debe verse en la pantalla nueva (ronda 6: antes un
    /// título vacío antes y después daba por buena una navegación que no ocurrió).
    private func abrir(_ candidatos: [XCUIElement], desde titulo: String, llegada: (() -> Bool)? = nil) -> Bool {
        guard tocarSiExiste(candidatos, timeout: 10) else { return false }
        let limite = Date().addingTimeInterval(6)
        while Date() < limite {
            if let llegada {
                if llegada() { return true }
            } else if tituloActual() != titulo {
                return true
            }
            pausa(0.3)
        }
        return false
    }

    /// Vuelve a la pantalla raíz: botón «atrás» de la barra, deslizar desde el borde
    /// o, al final, tocar otra vez la pestaña (la app vuelve a la raíz).
    private func volver(a tituloRaiz: String, pestana: Pestana) {
        for intento in 0..<4 {
            if tituloActual() == tituloRaiz && !porId("profile-back").exists { return }
            despejarAlertas()
            switch intento {
            case 0, 2:
                // El «atrás» del sistema; si no se reconoce, el primer botón de la barra. El perfil trae el suyo (círculo de 44 pt).
                let barra = app.navigationBars.firstMatch
                let candidatos = [
                    porId("profile-back"),
                    barra.buttons.matching(identifier: "BackButton").firstMatch,
                    barra.buttons.matching(NSPredicate(format: "label == %@", tituloRaiz)).firstMatch,
                    barra.buttons.firstMatch
                ]
                if let atras = buscar(candidatos, timeout: 1) { tocar(atras) }
            case 1:
                deslizarAtras()
            default:
                _ = irAPestana(pestana)
            }
            pausa(0.8)
        }
    }

    private func deslizarAtras() {
        let inicio = app.coordinate(withNormalizedOffset: CGVector(dx: 0.01, dy: 0.5))
        let fin = app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5))
        inicio.press(forDuration: 0.05, thenDragTo: fin)
    }

    // MARK: - Búsqueda y toques tolerantes

    /// Primer elemento que exista; consulta cada 0,25 s hasta agotar el tiempo.
    private func buscar(_ candidatos: [XCUIElement], timeout: TimeInterval) -> XCUIElement? {
        let limite = Date().addingTimeInterval(timeout)
        repeat {
            for candidato in candidatos where candidato.exists {
                return candidato
            }
            pausa(0.25)
        } while Date() < limite
        return nil
    }

    /// Toca el primer candidato que exista. `false` (sin fallar el test) si ninguno aparece.
    @discardableResult
    private func tocarSiExiste(_ candidatos: [XCUIElement], timeout: TimeInterval = 6) -> Bool {
        despejarAlertas()
        guard let elemento = buscar(candidatos, timeout: timeout) else { return false }
        tocar(elemento)
        pausa(0.8)
        return true
    }

    /// `tap()` falla si el elemento no es «hittable»: primero se desplaza la pantalla
    /// hacia él y, si aun así no lo es, se toca por coordenada.
    private func tocar(_ elemento: XCUIElement) {
        var intentos = 0
        while elemento.exists && !elemento.isHittable && intentos < 4 {
            app.swipeUp()
            pausa(0.5)
            intentos += 1
        }
        if elemento.isHittable {
            elemento.tap()
        } else {
            elemento.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        }
    }

    /// Espera (poco) a que no quede ningún indicador de carga.
    private func esperarSinCarga(_ segundos: TimeInterval = 5) {
        let limite = Date().addingTimeInterval(segundos)
        while Date() < limite {
            if app.activityIndicators.count == 0 { return }
            pausa(0.3)
        }
    }

    private func pausa(_ segundos: TimeInterval) {
        Thread.sleep(forTimeInterval: segundos)
    }

    // MARK: - Alertas

    /// Alertas del sistema (SpringBoard) y de la propia app («Algo falló» → «Entendido»).
    private func despejarAlertas() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for _ in 0..<3 {
            let alerta = springboard.alerts.firstMatch
            guard alerta.exists, pulsarPermitir(en: alerta) else { break }
            pausa(0.6)
        }
        let propia = app.alerts.firstMatch
        if propia.exists {
            let entendido = propia.buttons["Entendido"]
            if entendido.exists {
                entendido.tap()
            } else if propia.buttons.firstMatch.exists {
                propia.buttons.firstMatch.tap()
            }
            pausa(0.5)
        }
    }

    private func pulsarPermitir(en alerta: XCUIElement) -> Bool {
        for nombre in Self.botonesPermitir {
            let boton = alerta.buttons[nombre]
            if boton.exists {
                boton.tap()
                return true
            }
        }
        let cualquiera = alerta.buttons.firstMatch
        if cualquiera.exists {
            cualquiera.tap()
            return true
        }
        return false
    }
}
