import Combine
import SwiftUI
import UIKit

/// Con sesión. La app trabaja en una entidad a la vez (docs/entidades-arta-auditorio.md):
/// al cambiar, `HomeView` se rehace entera, así cada pantalla recarga sus listas con
/// `?entity=`, los globos se vuelven a contar y todo se repinta con el acento nuevo.
struct SignedInView: View {
    let user: UserDto
    @EnvironmentObject private var activeEntity: ActiveEntity
    @EnvironmentObject private var router: AppRouter
    @ObservedObject private var location = LocationTracker.shared

    /// Dentro de una conversación la pastilla taparía la barra para escribir, justo arriba de las pestañas.
    private var showsDemoBanner: Bool {
        DemoMode.enteredFromLogin && !(router.tab == .chats && !router.chatPath.isEmpty)
    }

    var body: some View {
        ZStack {
            // Debajo, el fondo de la entidad nueva: el cambio pasa por papel o por negro limpios.
            // El `id` lo rehace al cambiar (lee la entidad de `EntityContext`, que SwiftUI no observa).
            ArtaScreenBackground()
                .id(activeEntity.current)
            HomeView(user: user)
                .id(activeEntity.current)
                // Cambio de entidad: la app vieja se va rápido y la nueva entra suave, sin que
                // las dos se vean encimadas a media transición.
                // Revisión 05-12-2026: sin retraso al entrar; la pantalla nueva nace con su encabezado y su esqueleto, nunca negra.
                .transition(.asymmetric(
                    insertion: .opacity.animation(.easeOut(duration: 0.2)),
                    removal: .opacity.animation(.easeIn(duration: 0.12))
                ))
        }
        .overlay(alignment: .top) {
            EntityNoticeBanner(notice: activeEntity.notice)
        }
        // Explorando con datos de muestra desde la entrada: pastilla con «Salir». Con
        // `-ArtaDemo YES` (capturas y video de tienda) no se enseña.
        .overlay(alignment: .bottom) {
            ZStack {
                if showsDemoBanner {
                    DemoBanner()
                        .transition(.opacity)
                }
            }
            .animation(.easeOut(duration: 0.18), value: showsDemoBanner)
            // Se queda sobre las pestañas aunque suba el teclado (buscador).
            .ignoresSafeArea(.keyboard, edges: .bottom)
        }
        // Ubicación del equipo (docs/UBICACION.md): explica antes del diálogo del sistema y no bloquea nada.
        .sheet(isPresented: $location.showsConsent, onDismiss: { location.consentClosed() }) {
            LocationConsentSheet()
        }
    }
}

struct HomeView: View {
    let user: UserDto
    @EnvironmentObject private var router: AppRouter
    @EnvironmentObject private var activeEntity: ActiveEntity
    @State private var chatUnread = 0
    @State private var noticeUnread = 0
    @State private var lastInicioTap = Date.distantPast
    @State private var countsTask: Task<Void, Never>?

    /// Tocar la pestaña ya activa vuelve a su raíz (`AppRouter.select`); dos toques
    /// seguidos en Inicio cambian de entidad.
    private func select(_ tab: AppRouter.Tab) {
        if tab == .inicio { inicioTapped() }
        router.select(tab)
    }

    /// Doble toque en la casita (como Facebook): Arta ⇄ Auditorio, solo para híbridos.
    /// El primer toque ya devolvió Inicio a su raíz; el segundo, si llega pronto, cambia.
    private func inicioTapped() {
        let now = Date()
        let isDouble = router.tab == .inicio && now.timeIntervalSince(lastInicioTap) < 0.4
        lastInicioTap = isDouble ? .distantPast : now
        if isDouble { activeEntity.toggle() }
    }

    /// Adam, 12-12-2026: «todo debe ser nativo». La barra de pestañas vuelve a ser la del sistema (`TabView`): tamaño, vidrio,
    /// globos, VoiceOver y letra grande los pone iOS. Tocar la pestaña activa sigue llevando a su raíz: el `set` del enlace
    /// también llega cuando se toca la que ya está elegida.
    private var tabSelection: Binding<AppTab> {
        Binding(get: { router.tab }, set: { select($0) })
    }

    var body: some View {
        TabView(selection: tabSelection) {
            inicioStack
                .environment(\.artaTabActive, router.tab == .inicio)
                .tabItem { Label("Inicio", systemImage: "house") }
                .tag(AppTab.inicio)
                .accessibilityIdentifier("tab-inicio")
            eventosStack
                .environment(\.artaTabActive, router.tab == .eventos)
                .tabItem { Label("Eventos", systemImage: "star") }
                .tag(AppTab.eventos)
                .accessibilityIdentifier("tab-eventos")
            tareasStack
                .environment(\.artaTabActive, router.tab == .tareas)
                .tabItem { Label("Tareas", systemImage: "checkmark.square") }
                .tag(AppTab.tareas)
                .accessibilityIdentifier("tab-tareas")
            chatStack
                .environment(\.artaTabActive, router.tab == .chats)
                .tabItem { Label("Chat", systemImage: "bubble.left") }
                .badge(chatUnread)
                .tag(AppTab.chats)
                .accessibilityIdentifier("tab-chats")
            masStack
                .environment(\.artaTabActive, router.tab == .mas)
                .tabItem { Label("Todo", systemImage: "square.grid.2x2") }
                .tag(AppTab.mas)
                .accessibilityIdentifier("tab-mas")
        }
        // La pestaña activa en el color de su módulo, como antes en la barra propia.
        .tint(ModuleTint.style(tab: router.tab).ink)
        // La barra del sistema ya reserva su espacio: el contenido no necesita el aire de la barra flotante.
        .environment(\.artaBarReserved, 0)
        .task {
            // Personas bloqueadas en el chat: el socket ignora lo que manden (docs/chat-reportar-bloquear.md).
            ChatBlocks.shared.refresh(force: true)
            // Ronda 9 (defecto 8): se reparte un color por persona con todo el equipo a la vista, para que dos personas
            // (Lucía y Valeria en la demo) nunca salgan del mismo tono ni del de un módulo.
            let tonos = Task { await Self.repartirTonos() }
            // Solo en el modo de muestra: las capturas de tienda abren una pantalla de adentro directo (`ARTA_DEMO_OPEN`).
            if DemoMode.isActive, let path = ProcessInfo.processInfo.environment["ARTA_DEMO_OPEN"], !path.isEmpty {
                await tonos.value
                router.follow(PanelLink.target(path: path), fromLink: true)
            }
            await loadCounts()
        }
        // El socket manda el total de todas las entidades: a un híbrido solo le sirve
        // como señal para volver a contar la activa por HTTP.
        .onReceive(RealtimeClient.shared.chatUnread) { total in
            if activeEntity.isHybrid { scheduleCounts() } else { chatUnread = total }
        }
        .onReceive(RealtimeClient.shared.notificationsUnread) { total in
            if activeEntity.isHybrid { scheduleCounts() } else { noticeUnread = total }
        }
        .onReceive(RealtimeClient.shared.connected.filter { $0 }) { _ in Task { await loadCounts() } }
        .onChange(of: chatUnread + noticeUnread) { _, total in PushManager.shared.setBadge(total) }
    }

    // Mismas pestañas y en el mismo orden que la barra del panel en teléfono (`BottomNav.tsx`). Cada raíz dibuja su propio
    // encabezado (`ArtaScreenHeader`): la barra de navegación del sistema solo aparece en las pantallas que se abren encima.

    private var inicioStack: some View {
        NavigationStack(path: $router.inicioPath) {
            InicioView(user: user, chatUnread: chatUnread, noticeUnread: noticeUnread)
                .artaBarInset()
                .navigationDestination(for: AppRoute.self) { destination($0) }
        }
    }

    private var eventosStack: some View {
        NavigationStack(path: $router.eventosPath) {
            EventsView(isRoot: true)
                .artaBarInset()
                .tint(ModuleTint.style(tab: .eventos).ink)
                .navigationDestination(for: AppRoute.self) { destination($0) }
        }
    }

    private var tareasStack: some View {
        NavigationStack(path: $router.tareasPath) {
            TasksView()
                .artaBarInset()
                .tint(ModuleTint.style(tab: .tareas).ink)
                .navigationDestination(for: AppRoute.self) { destination($0) }
        }
    }

    private var chatStack: some View {
        NavigationStack(path: $router.chatPath) {
            ChatListView()
                .artaBarInset()
                .tint(ModuleTint.style(tab: .chats).ink)
                .navigationDestination(for: ChatRoute.self) { route in
                    switch route {
                    case let .conversation(channelId, focus):
                        // Dentro de una conversación, como WhatsApp: sin barra de pestañas.
                        ConversationView(channelId: channelId, parentId: nil, focusMessageId: focus)
                            .toolbar(.hidden, for: .tabBar)
                    case let .thread(channelId, rootId):
                        ConversationView(channelId: channelId, parentId: rootId, focusMessageId: nil)
                            .toolbar(.hidden, for: .tabBar)
                    case let .channelInfo(channelId):
                        ChannelInfoView(channelId: channelId)
                    case .saved:
                        SavedMessagesView()
                    }
                }
        }
    }

    private var masStack: some View {
        NavigationStack(path: $router.masPath) {
            MoreView(user: user, chatUnread: chatUnread)
                .artaBarInset()
                .navigationDestination(for: AppRoute.self) { destination($0) }
        }
    }

    /// Directorio del equipo → reparto de tonos de persona (`PersonTone.register`). Un fallo de red no importa: cada quien
    /// conserva el tono que le sale de su nombre.
    private static func repartirTonos() async {
        guard let people = try? await ApiClient.shared.directory() else { return }
        PersonTone.register(people.map { (id: $0.id, name: $0.name) })
    }

    /// Globos de Chats y Avisos: solo la entidad activa (`?entity=` en `ApiClient`).
    private func loadCounts() async {
        let chat = try? await ApiClient.shared.chatUnread()
        let notices = try? await ApiClient.shared.notificationsUnread()
        if let chat { chatUnread = chat }
        if let notices { noticeUnread = notices }
        // Tras cambiar de entidad la suma puede quedar igual a la inicial (0) y `onChange`
        // no saltaría: el número del ícono se fija aquí también.
        if chat != nil && notices != nil { PushManager.shared.setBadge(chatUnread + noticeUnread) }
    }

    /// Ráfagas del socket (varios mensajes seguidos) → una sola recuenta.
    private func scheduleCounts() {
        countsTask?.cancel()
        countsTask = Task {
            try? await Task.sleep(nanoseconds: 400_000_000)
            guard !Task.isCancelled else { return }
            await loadCounts()
        }
    }

    /// Mismas pantallas en cualquier pestaña que no sea Chat (su pila es de `ChatRoute`).
    @ViewBuilder
    private func destination(_ route: AppRoute) -> some View {
        // La barra de navegación se vuelve sólida al desplazar: sin ella el contenido pasaba por detrás del título y
        // del botón atrás (revisión 05-12-2026). Con el aire que ocupa la barra de pestañas flotante abajo.
        if case .profile = route {
            // El perfil lleva su portada a sangre bajo la barra: su barra es transparente (ronda 5, 05-12-2026).
            destinationContent(route)
                .artaBarInset()
        } else {
            destinationContent(route)
                .artaBarInset()
                .toolbarBackground(ArtaColor.bg, for: .navigationBar)
                .tint(Self.routeTint(route))
        }
    }

    /// Ronda 7 (defecto 7): cada pantalla que se abre encima lleva el tinte de su módulo y no el azul del sistema.
    private static func routeTint(_ route: AppRoute) -> Color? {
        switch route {
        case .task: return ModuleTint.style(tab: .tareas).ink
        case .event, .events: return ModuleTint.style(tab: .eventos).ink
        case .chat: return ModuleTint.style(tab: .chats).ink
        case .administracion: return ModuleTint.style(for: "/administracion").ink
        default: return nil
        }
    }

    @ViewBuilder
    private func destinationContent(_ route: AppRoute) -> some View {
        switch route {
        case .task(let taskId):
            TaskDetailView(taskId: taskId)
        case let .event(eventId, tab):
            EventDetailView(eventId: eventId, tab: tab)
        case let .approvals(focus, web):
            ApprovalsView(focus: focus, focusWeb: web)
        case let .web(path, title):
            // En el modo de muestra no hay sesión que compartir con la web.
            if DemoMode.isActive {
                DemoWebUnavailableView(title: title)
            } else {
                ArtaWebView(path: path, title: title)
            }
        case let .chat(channelId, messageId, parentId):
            ConversationView(channelId: channelId, parentId: parentId, focusMessageId: messageId)
        case .blockedUsers:
            BlockedUsersView()
        case .notificationPreferences:
            NotificationPreferencesView()
        case let .administracion(view, eventId):
            AdministracionView(view: view, eventId: eventId)
        case .cartelera:
            CarteleraView()
        case .show(let show):
            ShowDetailView(show: show)
        case let .events(scope, calendar):
            EventsView(scope: scope, calendar: calendar)
        case .notifications:
            NotificationsView(onUnreadChange: { noticeUnread = $0 })
        case .profile(let userId):
            ProfileView(userId: userId, meId: user.id)
        }
    }
}

/// La campana de avisos, como en la barra superior del panel: abre la bandeja encima de la pestaña actual y lleva el
/// número de sin leer (el rojo del panel). Revisión 05-12-2026 (maqueta aprobada): botón redondo; vive en el
/// encabezado de Inicio.
struct NoticesBellButton: View {
    let unread: Int
    @EnvironmentObject private var router: AppRouter

    var body: some View {
        Button {
            Haptics.selection()
            router.openNotices()
        } label: {
            ArtaRoundLabel(systemImage: "bell", badge: unread)
        }
        .buttonStyle(ArtaPressStyle(scale: 0.94))
        .accessibilityIdentifier("tab-avisos")
        .accessibilityLabel(unread > 0 ? "Avisos, \(unread) sin leer" : "Avisos")
    }
}

/// La misma campana en la barra de las demás pestañas.
private struct NoticesBell: ViewModifier {
    let unread: Int

    func body(content: Content) -> some View {
        content.toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NoticesBellButton(unread: unread)
            }
        }
    }
}

extension View {
    func noticesBell(unread: Int) -> some View { modifier(NoticesBell(unread: unread)) }
}

// MARK: - Barra de pestañas

/// Adam, 12-12-2026: la barra de pestañas es la del sistema (`TabView`). Queda solo la medida que usan los avisos flotantes
/// (cartel del modo de muestra) para no quedar encima de ella.
enum ArtaFloatingTabBar {
    static let reserved: CGFloat = 56
}
