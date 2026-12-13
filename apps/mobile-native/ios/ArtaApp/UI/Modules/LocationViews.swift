import SwiftUI
import UIKit

/// La hoja de aceptar la ubicación (docs/UBICACION.md). La app nunca se bloquea por esto (Apple 5.1.1):
/// con «Ahora no» sigue igual y vuelve a preguntar a otro día.
///
/// Ronda 14 (defecto 1, tercera ronda con 136 pt vacíos al pie, 24.9 %): en R11, R12 y R13 la hoja midió siempre 546.3 pt =
/// 0.62 × 881.1 pt, o sea el detente PROVISIONAL del 62 % (`.fraction(0.62)`) con el que arrancaba; el `.height(medida)` que
/// llegaba después (de un `GeometryReader` y un `onPreferenceChange`, con o sin `selection`) nunca se aplicó: las tres rondas dieron
/// la misma altura aunque el alto medido y el relleno cambiaran. No hay forma de probar en este equipo (sin Mac) por qué iOS ignora
/// el cambio de detentes con la hoja ya presentada; por eso ahora NO hay cambio posterior: el detente se calcula en el primer
/// cuadro (`LocationSheetMetrics`, con el contenido real puesto en un `UIHostingController` al ancho real de la hoja) y es el
/// único que la hoja conoce al presentarse. Sin `selection`: la hoja abre en el más bajo del conjunto.
@MainActor
struct LocationConsentSheet: View {
    @ObservedObject private var tracker = LocationTracker.shared
    @State private var busy = false
    @State private var errorMessage: String?
    @State private var privacyPage: SafariPage?
    @Environment(\.dynamicTypeSize) private var typeSize

    /// Detentes: el alto medido del contenido y «grande» (para letra de accesibilidad o para leer con calma). Si la medida falla
    /// (no debería), el 62 % de siempre.
    private var detents: Set<PresentationDetent> {
        if let alto = LocationSheetMetrics.height(typeSize: typeSize, errorMessage: errorMessage) {
            return [.height(alto), .large]
        }
        return [.fraction(CGFloat(0.62)), .large]
    }

    var body: some View {
        ScrollView {
            LocationConsentContent(
                busy: busy,
                errorMessage: errorMessage,
                onPrivacy: { privacyPage = SafariPage(url: ArtaAppMeta.privacidadURL) },
                onAccept: { accept() },
                onLater: {
                    Haptics.tap()
                    tracker.showsConsent = false
                }
            )
        }
        // Sin el inset de abajo del `ScrollView` (el área visible = la hoja entera) y sin rebote si cabe.
        .ignoresSafeArea(.container, edges: .bottom)
        .scrollBounceBehavior(.basedOnSize)
        .presentationDetents(detents)
        .presentationDragIndicator(.visible)
        .presentationBackground(ArtaColor.bgElev)
        .accessibilityIdentifier("location-sheet")
        .sheet(item: $privacyPage) { page in
            SafariView(url: page.url, onFinish: { privacyPage = nil })
                .ignoresSafeArea()
        }
    }

    private func accept() {
        Haptics.tap()
        busy = true
        errorMessage = nil
        Task {
            let failure = await tracker.acceptConsent()
            busy = false
            errorMessage = failure
        }
    }
}

/// El contenido de la hoja con sus márgenes (arriba 24, abajo `bottomPadding`). Sin estado propio: lo usan la hoja y la medida
/// (`LocationSheetMetrics`), así que lo que se mide es exactamente lo que se dibuja.
struct LocationConsentContent: View {
    let busy: Bool
    let errorMessage: String?
    let onPrivacy: () -> Void
    let onAccept: () -> Void
    let onLater: () -> Void

    /// Aire bajo el último renglón. Ronda 14: 12 pt (el hueco del último renglón al borde de la hoja queda en ≈ 15 pt con los ≈ 3 pt
    /// de la línea del texto; la prueba de captura falla si pasa de 24). Aun si la hoja saliera hasta 8 pt más baja o más alta que
    /// la medida, el texto no se corta (queda relleno) y el hueco sigue en ≤ 24 pt.
    static let bottomPadding: CGFloat = 12

    var body: some View {
        VStack(alignment: .leading, spacing: ArtaSpace.l) {
            Text("Compartir tu ubicación")
                .font(ArtaFont.display(24, weight: .semibold))
                .foregroundStyle(ArtaColor.text)
                .fixedSize(horizontal: false, vertical: true)
            Text("Para coordinar al equipo, ARTA registra:")
                .font(.subheadline)
                .foregroundStyle(ArtaColor.muted)
                .fixedSize(horizontal: false, vertical: true)

            VStack(alignment: .leading, spacing: ArtaSpace.m) {
                row("clock", "Tu ubicación cada media hora, de 10:00 a 18:00, hora de Puebla.")
                row("iphone", "Solo mientras la app está abierta. Si está cerrada, te recordamos abrirla.")
                row("eye", "Solo la ve dirección general.")
                row("trash", "Se borra a los 90 días.")
            }

            Button {
                onPrivacy()
            } label: {
                Label("Aviso de privacidad", systemImage: "hand.raised")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(ArtaColor.text)
                    .artaHitArea(dx: ArtaSpace.s, dy: ArtaSpace.m)
            }
            .buttonStyle(ArtaPressStyle(scale: 0.97))
            .accessibilityIdentifier("location-privacy")

            if let errorMessage {
                InlineErrorRow(message: errorMessage)
            }

            VStack(spacing: ArtaSpace.s) {
                Button {
                    onAccept()
                } label: {
                    Text(busy ? "Guardando…" : "Aceptar")
                }
                .buttonStyle(ArtaPrimaryButtonStyle())
                .disabled(busy)
                .accessibilityIdentifier("location-accept")

                Button {
                    onLater()
                } label: {
                    Text("Ahora no")
                }
                .buttonStyle(ArtaSecondaryButtonStyle())
                .disabled(busy)
                .accessibilityIdentifier("location-later")
            }

            Text("Si eliges «Ahora no», la app sigue igual y te preguntamos otro día.")
                .font(.caption)
                .foregroundStyle(ArtaColor.tertiary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, ArtaSpace.xl)
        .padding(.top, ArtaSpace.xxl)
        .padding(.bottom, Self.bottomPadding)
    }

    private func row(_ icon: String, _ text: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: ArtaSpace.m) {
            Image(systemName: icon)
                .font(.subheadline)
                .foregroundStyle(ArtaColor.muted)
                .frame(width: 22)
                .accessibilityHidden(true)
            Text(text)
                .font(.subheadline)
                .foregroundStyle(ArtaColor.text)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// Alto que debe tener la hoja de ubicación, calculado SIN esperar a que la hoja se dibuje (ronda 14, defecto 1): el contenido real
/// (`LocationConsentContent`) se pone en un `UIHostingController` suelto, al ancho que tendrá la hoja, y se le pide su tamaño ideal.
/// Es síncrono, así que el primer cuadro de la hoja ya trae su detente definitivo. El resultado se guarda por ancho, tamaño de letra
/// y mensaje de error para no armar un controlador en cada `body`.
@MainActor
enum LocationSheetMetrics {
    private static var cache: [String: CGFloat] = [:]

    /// Ancho de la hoja en pt. Con iPhone la hoja de iOS 17 y 18 llega de borde a borde; la de iOS 26 flota con 8 pt de margen a cada
    /// lado (medido en la captura de R13: 424 pt de 440). En iPad es una hoja de formulario de 540 pt.
    static func sheetWidth() -> CGFloat {
        let screen: CGFloat? = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .first?
            .screen.bounds.width
        let full: CGFloat = screen ?? CGFloat(390)
        var width: CGFloat = full
        if #available(iOS 26, *) { width = full - CGFloat(16) }
        return min(width, CGFloat(540))
    }

    /// Alto del contenido con sus márgenes, redondeado hacia arriba; `nil` si no se pudo medir (la hoja usa entonces el 62 %).
    static func height(typeSize: DynamicTypeSize, errorMessage: String?) -> CGFloat? {
        let width: CGFloat = sheetWidth()
        let key = "\(Int(width.rounded()))|\(typeSize)|\(errorMessage ?? "")"
        if let guardado = cache[key] { return guardado }
        let muestra = LocationConsentContent(
            busy: false,
            errorMessage: errorMessage,
            onPrivacy: {},
            onAccept: {},
            onLater: {}
        )
        .environment(\.dynamicTypeSize, typeSize)
        .frame(width: width)
        .fixedSize(horizontal: false, vertical: true)
        let anfitrion = UIHostingController(rootView: muestra)
        // Ronda 14b: sin esto el controlador suelto sumaba el área segura (≈ 34 pt del indicador de inicio) al alto ideal y la hoja
        // salió con 45 pt vacíos al pie (run 47809891351, intento 2: hoja 456 pt, último renglón a 44 pt del borde).
        anfitrion.safeAreaRegions = []
        let tamano: CGSize = anfitrion.sizeThatFits(in: CGSize(width: width, height: CGFloat(10000)))
        var alto: CGFloat = tamano.height.rounded(.up)
        // 12-12-2026: en iOS 26 la hoja flotante sale 30 pt más alta que su detente `.height` (cinco corridas seguidas con 45.0 pt
        // vacíos al pie = 12 de margen + 3 de la línea + 30). Se descuentan 28: el pie queda en ≈ 17 pt y, si algún día iOS lo
        // corrige, el texto no se corta (la hoja trae `ScrollView` y desplaza esos 28 pt).
        if #available(iOS 26, *), UIDevice.current.userInterfaceIdiom == .phone { alto -= CGFloat(28) }
        // Un alto absurdo (cero, infinito, o de una pantalla entera) es una medida fallida: mejor el 62 % que una hoja mal puesta.
        guard alto.isFinite, alto >= CGFloat(160), alto <= CGFloat(2000) else { return nil }
        cache[key] = alto
        return alto
    }
}

/// Aviso discreto en Inicio: permiso negado o ubicación apagada, con el camino a Ajustes.
struct LocationNoticeRow: View {
    let problem: LocationState

    private var message: String {
        problem == .off ? "La ubicación de tu teléfono está apagada." : "ARTA no tiene permiso para ver tu ubicación."
    }

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: ArtaSpace.s) {
            Label(message, systemImage: "location.slash")
                .font(.footnote)
                .foregroundStyle(ArtaColor.muted)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button {
                Haptics.tap()
                guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
                UIApplication.shared.open(url)
            } label: {
                Text("Ir a Ajustes")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(ArtaColor.text)
                    .fixedSize()
                    .artaHitArea(dx: ArtaSpace.s, dy: ArtaSpace.m)
            }
            .buttonStyle(ArtaPressStyle(scale: 0.96))
            .accessibilityIdentifier("location-settings")
        }
        .padding(.horizontal, ArtaSpace.xs)
    }
}
