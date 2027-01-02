import SwiftUI

/// Inicio con tres accesos (minuta del 09-12-2026, Arturo): «la entrada debe ser muy concreta, con pocos accesos».
/// Crear evento, Eventos actuales y Eventos pasados, con el logo de ARTA. Igual que el Inicio de la web.
struct InicioAccesos: View {
    /// Puede crear eventos en la entidad activa (`event.create` y editar la información del evento).
    let canCreate: Bool
    /// Contabilidad y los dos directores entran a Administración sin pasar por un evento (30-12-2026).
    var canSeeMoney = false
    @EnvironmentObject private var router: AppRouter

    var body: some View {
        VStack(spacing: 14) {
            if canCreate {
                card(icon: "acc_crear", title: "Crear evento", sub: "Abre el checklist de creación") {
                    router.open(AppRoute.web(path: "/events/new", title: "Crear evento"))
                }
                .accessibilityIdentifier("inicio-crear-evento")
            }
            card(icon: "acc_eventos", title: "Eventos actuales", sub: "Los que vienen, con su arte") {
                router.open(AppRoute.events(scope: "active"))
            }
            .accessibilityIdentifier("inicio-eventos-actuales")
            card(icon: "acc_pasados", title: "Eventos pasados", sub: "Los que ya fueron") {
                router.open(AppRoute.events(scope: "past"))
            }
            .accessibilityIdentifier("inicio-eventos-pasados")
            if canSeeMoney {
                card(icon: "acc_admin", title: "Administración", sub: "El dinero de todos los eventos") {
                    router.open(AppRoute.administracion())
                }
                .accessibilityIdentifier("inicio-administracion")
            }
        }
    }

    private func card(icon: String, title: String, sub: String, action: @escaping () -> Void) -> some View {
        Button {
            Haptics.tap()
            action()
        } label: {
            HStack(spacing: 16) {
                ModuleIcon(id: icon, size: 72)
                VStack(alignment: .leading, spacing: 4) {
                    Text(title)
                        .font(.arta(20, .bold))
                        .foregroundStyle(ArtaColor.text)
                        .multilineTextAlignment(.leading)
                    Text(sub)
                        .font(.arta(15, .regular))
                        .foregroundStyle(ArtaColor.muted)
                        .multilineTextAlignment(.leading)
                }
                Spacer(minLength: 8)
                Image(systemName: "chevron.right")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(ArtaColor.tertiary)
            }
            .padding(16)
            .frame(maxWidth: .infinity, minHeight: 100, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(ArtaColor.surface))
            .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(ArtaColor.line, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.98))
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    }
}
