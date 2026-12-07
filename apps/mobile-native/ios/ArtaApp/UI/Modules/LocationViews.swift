import SwiftUI
import UIKit

/// La hoja de aceptar la ubicación (docs/UBICACION.md). La app nunca se bloquea por esto (Apple 5.1.1):
/// con «Ahora no» sigue igual y vuelve a preguntar a otro día.
struct LocationConsentSheet: View {
    @ObservedObject private var tracker = LocationTracker.shared
    @State private var busy = false
    @State private var errorMessage: String?
    @State private var privacyPage: SafariPage?
    /// Alto del contenido (con sus márgenes), medido; la hoja se ajusta a él (ronda 11, defecto 15).
    @State private var contentHeight: CGFloat = 0
    /// Detente en el que está la hoja. Ronda 12 (defecto 6): sin `selection`, la hoja abría en el primer detente y, aunque la
    /// medida cambiara después, se quedaba en esa altura vieja. Ahora cada medida nueva mueve también el detente puesto, salvo
    /// que la persona ya la haya subido a «grande».
    @State private var selectedDetent: PresentationDetent = .fraction(CGFloat(0.62))

    /// Aire bajo el último renglón (la hoja termina ahí: el indicador de inicio solo ocupa los ~13 pt de abajo).
    /// Ronda 13 (defecto 2): el hueco de la hoja (del último renglón a su borde) debe quedar en ≤ 24 pt; con 18 pt de aire y
    /// ≈ 3 pt de la línea del texto salen ≈ 21 pt. La prueba de captura lo mide y falla si pasa de 24.
    private static let bottomPadding: CGFloat = 18

    /// Ronda 13 (defecto 2): el detente es EXACTAMENTE el alto medido del contenido, sin sumarle los 34 pt del indicador de
    /// inicio (con ellos el hueco ya salía de 50 pt aunque la medida fuera exacta). El `ScrollView` ignora el inset de abajo
    /// (ver `body`) para que ese alto sea el del área visible y nada se recorte.
    private var fittedDetent: PresentationDetent {
        .height(contentHeight)
    }

    /// Ronda 11 (defecto 15): antes la hoja medía el 62 % de la pantalla y dejaba ≈ 130 pt en blanco al pie (24 %). Con el alto
    /// medido del contenido queda ajustada; «grande» sigue disponible para letra grande. Mientras no se mide, el 62 % de siempre.
    private var detents: Set<PresentationDetent> {
        if contentHeight > 0 {
            return [fittedDetent, .large]
        }
        return [.fraction(CGFloat(0.62)), .large]
    }

    var body: some View {
        ScrollView {
            contenido
        }
        // Ronda 13 (defecto 2): sin el inset de abajo del `ScrollView` (el área visible = la hoja entera) y sin rebote si cabe.
        .ignoresSafeArea(.container, edges: .bottom)
        .scrollBounceBehavior(.basedOnSize)
        // Ronda 13 (defecto 2): la medida sale de una COPIA invisible del contenido (`regla`), fuera del `ScrollView`: R11 y R12 la
        // tomaban con un `GeometryReader` en el fondo del propio contenido y la hoja salía 136 pt más alta que el texto (la
        // medida no bajaba aunque la hoja se ajustara). La copia lleva `fixedSize` en vertical: su alto es el ideal del texto al
        // ancho real, no el que le proponga el `ScrollView` ni la hoja.
        .background(alignment: .top) { regla }
        .onPreferenceChange(LocationSheetHeightKey.self) { height in
            let delta: CGFloat = abs(height - contentHeight)
            guard height > 0, delta > CGFloat(1) else { return }
            contentHeight = height
            // Si la hoja sigue en el detente ajustado (o en el provisional del 62 %), se ajusta a la medida nueva.
            if selectedDetent != .large { selectedDetent = .height(height) }
        }
        .presentationDetents(detents, selection: $selectedDetent)
        .presentationDragIndicator(.visible)
        .presentationBackground(ArtaColor.bgElev)
        .accessibilityIdentifier("location-sheet")
        .sheet(item: $privacyPage) { page in
            SafariView(url: page.url, onFinish: { privacyPage = nil })
                .ignoresSafeArea()
        }
    }

    /// Copia invisible del contenido que solo sirve para medir su alto ideal (sin toques ni lectura de pantalla: así los
    /// identificadores de la prueba, p. ej. `location-accept`, siguen siendo únicos).
    private var regla: some View {
        contenido
            .fixedSize(horizontal: false, vertical: true)
            .background(
                GeometryReader { proxy in
                    Color.clear.preference(key: LocationSheetHeightKey.self, value: proxy.size.height)
                }
            )
            .opacity(0)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }

    /// El contenido de la hoja con sus márgenes (arriba 24, abajo `bottomPadding`).
    private var contenido: some View {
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
                privacyPage = SafariPage(url: ArtaAppMeta.privacidadURL)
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
                    accept()
                } label: {
                    Text(busy ? "Guardando…" : "Aceptar")
                }
                .buttonStyle(ArtaPrimaryButtonStyle())
                .disabled(busy)
                .accessibilityIdentifier("location-accept")

                Button {
                    Haptics.tap()
                    tracker.showsConsent = false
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

/// Alto del contenido de la hoja de ubicación (para ajustar su detente).
private struct LocationSheetHeightKey: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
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
