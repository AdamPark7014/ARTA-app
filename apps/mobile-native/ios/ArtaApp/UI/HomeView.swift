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
    /// Revisión 05-12-2026 (maqueta aprobada): barra de pestañas flotante propia. Cada pestaña se crea al abrirla por
    /// primera vez y queda viva (con su pila y su desplazamiento), como en `TabView`; las demás no se ven.
    @State private var visited: Set<AppTab> = [.inicio]
    @State private var keyboardUp = false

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

    /// Dentro de una conversación, como WhatsApp: sin barra de pestañas.
    private var barHidden: Bool { router.tab == .chats && !router.chatPath.isEmpty }

    /// Lo que se le deja libre al contenido abajo: la barra flotante y su aire; con el teclado arriba, nada.
    private var barReserved: CGFloat { (barHidden || keyboardUp) ? 0 : ArtaFloatingTabBar.reserved }

    var body: some View {
        ZStack {
            page(.inicio) { inicioStack }
            page(.eventos) { eventosStack }
            page(.tareas) { tareasStack }
            page(.chats) { chatStack }
            page(.mas) { masStack }
        }
        .environment(\.artaBarReserved, barReserved)
        .overlay(alignment: .bottom) {
            if !barHidden && !keyboardUp {
                // Ronda 7 (defecto 8): fondo opaco bajo toda la barra (y a sus lados) con un desvanecido corto arriba;
                // antes se veían filas y botones fantasma asomando entre la barra y el contenido.
                ZStack(alignment: .bottom) {
                    ArtaBarBackdrop()
                    ArtaFloatingTabBar(selection: router.tab, chatUnread: chatUnread) { select($0) }
                        .padding(.horizontal, 12)
                        .padding(.bottom, ArtaFloatingTabBar.bottomGap)
                }
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.easeOut(duration: 0.2), value: barHidden)
        .onChange(of: router.tab, initial: true) { _, tab in visited.insert(tab) }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in keyboardUp = true }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in keyboardUp = false }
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

    /// Una pestaña: viva desde que se abre, visible solo si es la activa. Las demás no reciben toques ni las lee VoiceOver.
    @ViewBuilder
    private func page<Content: View>(_ tab: AppTab, @ViewBuilder content: () -> Content) -> some View {
        if visited.contains(tab) || router.tab == tab {
            let active = router.tab == tab
            content()
                .environment(\.artaTabActive, active)
                .opacity(active ? 1 : 0)
                .allowsHitTesting(active)
                .accessibilityHidden(!active)
                .zIndex(active ? 1 : 0)
        }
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
                        ConversationView(channelId: channelId, parentId: nil, focusMessageId: focus)
                    case let .thread(channelId, rootId):
                        ConversationView(channelId: channelId, parentId: rootId, focusMessageId: nil)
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

// MARK: - Barra de pestañas flotante

/// Revisión 05-12-2026 (maqueta aprobada): cápsula flotante con la pestaña activa en el color de su módulo y un fondo
/// suave de ese color. Mismos identificadores de siempre (`tab-inicio`, `tab-eventos`, `tab-tareas`, `tab-chats`,
/// `tab-mas`) para las pruebas de capturas.
struct ArtaFloatingTabBar: View {
    let selection: AppTab
    let chatUnread: Int
    let onSelect: (AppTab) -> Void

    static let height: CGFloat = 62
    static let bottomGap: CGFloat = 8
    /// Lo que se le deja libre al contenido: la barra y su aire con el borde de abajo.
    static var reserved: CGFloat { height + bottomGap }

    private struct Item: Identifiable {
        let tab: AppTab
        let title: String
        let symbol: String
        let identifier: String

        var id: String { identifier }
    }

    private static let items: [Item] = [
        Item(tab: .inicio, title: "Inicio", symbol: "house", identifier: "tab-inicio"),
        Item(tab: .eventos, title: "Eventos", symbol: "star", identifier: "tab-eventos"),
        Item(tab: .tareas, title: "Tareas", symbol: "checkmark.square", identifier: "tab-tareas"),
        Item(tab: .chats, title: "Chat", symbol: "bubble.left", identifier: "tab-chats"),
        Item(tab: .mas, title: "Todo", symbol: "square.grid.2x2", identifier: "tab-mas"),
    ]

    var body: some View {
        HStack(spacing: 2) {
            ForEach(Self.items) { item in
                tabButton(item)
            }
        }
        .padding(.horizontal, 6)
        .frame(height: Self.height)
        // La barra no crece más allá de «xxxLarge» (permitido por HIG): con letra de accesibilidad las cinco etiquetas
        // no caben; el resto de la pantalla sí crece (ronda 6).
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .background(Capsule().fill(ArtaTheme.isLight ? Color.white.opacity(0.96) : Color(hex: 0x2A2A2D, opacity: 0.96)))
        .overlay(Capsule().strokeBorder(ArtaTheme.isLight ? Color.black.opacity(0.06) : Color.white.opacity(0.10), lineWidth: 0.5))
        // Sombra corta y suave (ronda 5, 05-12-2026): antes se leía como una mancha gris grande bajo la barra.
        .shadow(color: Color.black.opacity(ArtaTheme.isLight ? 0.10 : 0.35), radius: 8, x: 0, y: 3)
        .accessibilityElement(children: .contain)
    }

    private func tabButton(_ item: Item) -> some View {
        let on = item.tab == selection
        let module = ModuleTint.style(tab: item.tab)
        let unread = item.tab == .chats ? chatUnread : 0
        return Button {
            onSelect(item.tab)
        } label: {
            VStack(spacing: 2) {
                // Ronda 11 (defecto 10): el símbolo `checkmark.square` trae su propia descripción («Seleccionado»), que se sumaba al
                // botón y hacía que «Tareas» saliera seleccionada siempre. El botón ya dice todo con su rótulo y su rasgo (abajo).
                Image(systemName: item.symbol)
                    .font(.system(size: 22, weight: .regular))
                    .frame(height: 26)
                    .overlay(alignment: .topTrailing) {
                        if unread > 0 { ArtaBadge(count: unread).offset(x: 12, y: -6) }
                    }
                    .accessibilityHidden(true)
                Text(item.title)
                    .font(.arta(10.5, .semibold))
                    .lineLimit(1)
                    .accessibilityHidden(true)
            }
            .foregroundStyle(on ? module.ink : ArtaColor.tertiary)
            .frame(maxWidth: .infinity)
            .frame(height: 52)
            .background {
                if on {
                    RoundedRectangle(cornerRadius: 20, style: .continuous).fill(module.soft)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier(item.identifier)
        .accessibilityLabel(unread > 0 ? "\(item.title), \(unread) sin leer" : item.title)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}
