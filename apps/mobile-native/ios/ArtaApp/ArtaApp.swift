import SwiftUI

@main
struct ArtaApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var session = Session.shared
    @StateObject private var router = AppRouter.shared
    /// Arta o Auditorio: acento, datos y marca de toda la app.
    @StateObject private var activeEntity = ActiveEntity.shared
    /// Hora clara de la barra de estado en una sola pantalla (el perfil con su portada de color; ronda 13, defecto 3).
    @StateObject private var statusBar = StatusBarOverride.shared
    @Environment(\.scenePhase) private var scenePhase

    init() {
        // Ronda 6: la zona de México antes que cualquier formateador (días, horas y «en 4 días» iguales en todo teléfono).
        ArtaClock.configure()
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                // Ronda 8 (defecto 3): sin tope. Quien elige «accesibilidad 4» o «5» en Ajustes recibe esa letra (antes la app se
                // detenía en AX3 y las capturas AX5 eran copias de AX3). Las filas de acciones se apilan desde AX1; la barra de
                // pestañas conserva su propio tope (`HomeView`).
                .environmentObject(session)
                .environmentObject(router)
                .environmentObject(activeEntity)
                // Sistema visual (docs/diseno/SISTEMA-VISUAL.md): Arta claro, Auditorio oscuro.
                // El esquema va en la raíz para que hojas, alertas, teclados y selectores coincidan.
                // Ronda 13 (defecto 3): con `statusBar.light` (portada de color bajo la hora) pide el esquema oscuro = hora blanca; el
                // color de la app no cambia porque sale de `ArtaColor` (por entidad), no del esquema.
                .preferredColorScheme(statusBar.light ? ColorScheme.dark : ArtaTheme.colorScheme(for: activeEntity.current))
                .tint(activeEntity.current.accent)
                // SF Pro Rounded en toda la app («letras redondeadas amigables»).
                .buttonBorderShape(activeEntity.current == .arta ? .capsule : .roundedRectangle(radius: 4))
                .task { await session.restore() }
                .onOpenURL { url in
                    if let target = PanelLink.target(url: url) { router.follow(target, fromLink: true) }
                }
                .onChange(of: scenePhase) { _, phase in
                    guard session.currentUser != nil else { return }
                    switch phase {
                    case .active:
                        RealtimeClient.shared.connect()
                        LocationTracker.shared.appBecameActive()
                    case .background:
                        RealtimeClient.shared.pause()
                        LocationTracker.shared.appEnteredBackground()
                    default: break
                    }
                }
        }
    }
}

struct RootView: View {
    @EnvironmentObject private var session: Session

    var body: some View {
        Group {
            switch session.state {
            case .loading:
                ZStack {
                    ArtaScreenBackground()
                    ProgressView().tint(ArtaColor.tertiary)
                }
            case .signedOut:
                LoginView()
            case .signedIn(let user):
                SignedInView(user: user)
            }
        }
        .animation(.default, value: session.state)
    }
}
