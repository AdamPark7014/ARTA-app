import SwiftUI

/// Inicio con tres accesos (minuta del 09-12-2026, Arturo): «la entrada debe ser muy concreta, con pocos accesos».
/// Crear evento, Eventos actuales y Eventos pasados, con el logo de ARTA. Igual que el Inicio de la web.
struct InicioAccesos: View {
    /// Puede crear eventos en la entidad activa (`event.create` y editar la información del evento).
    let canCreate: Bool
    let isArta: Bool
    /// Contabilidad y los dos directores entran a Administración sin pasar por un evento (30-12-2026).
    var canSeeMoney = false
    @EnvironmentObject private var router: AppRouter

    var body: some View {
        VStack(spacing: 14) {
            if canCreate {
                card(title: "Crear evento", sub: "Abre el checklist de creación", sign: "plus", tint: Color(hex: 0xC2410C)) {
                    router.open(AppRoute.web(path: "/events/new", title: "Crear evento"))
                }
                .accessibilityIdentifier("inicio-crear-evento")
            }
            card(title: "Eventos actuales", sub: "Los que vienen, con su arte", sign: nil, tint: Color(hex: 0x1D4ED8)) {
                router.open(AppRoute.events(scope: "active"))
            }
            .accessibilityIdentifier("inicio-eventos-actuales")
            card(title: "Eventos pasados", sub: "Los que ya fueron", sign: "arrow.counterclockwise", tint: Color(hex: 0x4B5563)) {
                router.open(AppRoute.events(scope: "past"))
            }
            .accessibilityIdentifier("inicio-eventos-pasados")
            if canSeeMoney {
                card(title: "Administración", sub: "El dinero de todos los eventos", sign: "dollarsign", tint: ModuleTint.style(for: "/administracion").color) {
                    router.open(AppRoute.administracion())
                }
                .accessibilityIdentifier("inicio-administracion")
            }
        }
    }

    private func card(title: String, sub: String, sign: String?, tint: Color, action: @escaping () -> Void) -> some View {
        Button {
            Haptics.tap()
            action()
        } label: {
            HStack(spacing: 16) {
                ZStack(alignment: .bottomTrailing) {
                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                        .fill(tint)
                        .frame(width: 68, height: 68)
                        .overlay {
                            if isArta {
                                Image("ArtaLogo")
                                    .resizable()
                                    .renderingMode(.template)
                                    .scaledToFit()
                                    .foregroundStyle(.white)
                                    .padding(12)
                            } else {
                                Text("E").font(.arta(30, .bold)).foregroundStyle(.white)
                            }
                        }
                    if let sign {
                        Image(systemName: sign)
                            .font(.system(size: 13, weight: .heavy))
                            .foregroundStyle(tint)
                            .frame(width: 26, height: 26)
                            .background(Circle().fill(Color.white))
                            .overlay(Circle().stroke(tint, lineWidth: 2))
                            .offset(x: 6, y: 6)
                    }
                }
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
