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
                .transition(.asymmetric(
                    insertion: .opacity.animation(.easeOut(duration: 0.26).delay(0.1)),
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
    private var tabSelection: Binding<AppRouter.Tab> {
        Binding(get: { router.tab }, set: { tab in
            if tab == .inicio { inicioTapped() }
            router.select(tab)
        })
    }

    /// Doble toque en la casita (como Facebook): Arta ⇄ Auditorio, solo para híbridos.
    /// El primer toque ya devolvió Inicio a su raíz; el segundo, si llega pronto, cambia.
    private func inicioTapped() {
        let now = Date()
        let isDouble = router.tab == .inicio && now.timeIntervalSince(lastInicioTap) < 0.4
        lastInicioTap = isDouble ? .distantPast : now
        if isDouble { activeEntity.toggle() }
    }

    var body: some View {
        TabView(selection: tabSelection) {
            NavigationStack(path: $router.inicioPath) {
                InicioView(user: user, chatUnread: chatUnread, noticeUnread: noticeUnread)
                    .navigationDestination(for: AppRoute.self) { destination($0) }
            }
            // Identificadores en la etiqueta de cada pestaña para la prueba de
            // interfaz de las capturas. Solo en la etiqueta: puestos sobre la
            // pila de navegación pisarían los de todas las pantallas de dentro.
            .tabItem { Label("Inicio", systemImage: "house").environment(\.symbolVariants, .none).accessibilityIdentifier("tab-inicio") }
            .tag(AppRouter.Tab.inicio)

            // Mismas pestañas y en el mismo orden que la barra del panel en teléfono (`BottomNav.tsx`),
            // con los iconos de contorno de la web (sin la variante rellena que pone iOS).
            NavigationStack(path: $router.eventosPath) {
                EventsView()
                    .noticesBell(unread: noticeUnread)
                    .navigationDestination(for: AppRoute.self) { destination($0) }
            }
            .tabItem { Label("Eventos", systemImage: "star").environment(\.symbolVariants, .none).accessibilityIdentifier("tab-eventos") }
            .tag(AppRouter.Tab.eventos)

            NavigationStack(path: $router.tareasPath) {
                TasksView()
                    .noticesBell(unread: noticeUnread)
                    .navigationDestination(for: AppRoute.self) { destination($0) }
            }
            .tabItem { Label("Tareas", systemImage: "checkmark.square").environment(\.symbolVariants, .none).accessibilityIdentifier("tab-tareas") }
            .tag(AppRouter.Tab.tareas)

            NavigationStack(path: $router.chatPath) {
                ChatListView()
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
            .tabItem { Label("Chat", systemImage: "bubble.left").environment(\.symbolVariants, .none).accessibilityIdentifier("tab-chats") }
            .badge(chatUnread)
            .tag(AppRouter.Tab.chats)

            NavigationStack(path: $router.masPath) {
                MoreView(user: user, chatUnread: chatUnread)
                    .noticesBell(unread: noticeUnread)
                    .navigationDestination(for: AppRoute.self) { destination($0) }
            }
            // «Todo» (Adam, 04-12-2026): cada módulo a un toque; el id se queda `tab-mas` por las pruebas de interfaz.
            .tabItem { Label("Todo", systemImage: "square.grid.2x2").environment(\.symbolVariants, .none).accessibilityIdentifier("tab-mas") }
            .tag(AppRouter.Tab.mas)
        }
        .task {
            // Personas bloqueadas en el chat: el socket ignora lo que manden (docs/chat-reportar-bloquear.md).
            ChatBlocks.shared.refresh(force: true)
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
        // del botón atrás (revisión 05-12-2026).
        destinationContent(route)
            .toolbarBackground(ArtaColor.bg, for: .navigationBar)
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

/// La campana de avisos, como en la barra superior del panel: abre la bandeja encima de la
/// pestaña actual y lleva el número de sin leer (el rojo del panel). En Inicio va en el encabezado.
struct NoticesBellButton: View {
    let unread: Int
    @EnvironmentObject private var router: AppRouter

    var body: some View {
        Button {
            Haptics.selection()
            router.openNotices()
        } label: {
            Image(systemName: "bell")
                .font(.system(size: 17, weight: .regular))
                .foregroundStyle(ArtaColor.text)
                .frame(width: 44, height: 44)
                .overlay(alignment: .topTrailing) {
                    if unread > 0 {
                        Text(unread > 99 ? "99+" : "\(unread)")
                            .font(.system(size: 11, weight: .semibold))
                            .monospacedDigit()
                            .foregroundStyle(.white)
                            .padding(.horizontal, 5)
                            .frame(minWidth: 18, minHeight: 18)
                            .background(Capsule().fill(Color(hex: 0xD70015)))
                            .offset(x: -2, y: 4)
                    }
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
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
