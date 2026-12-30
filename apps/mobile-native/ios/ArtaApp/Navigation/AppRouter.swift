import Foundation

/// Pestañas de la app: las mismas de la barra inferior del panel en teléfono (`BottomNav.tsx`):
/// Inicio, Eventos, Tareas, Chat y Más, en ese orden y en Android igual. Avisos no es pestaña:
/// como en la web, es la campana de arriba, que abre la bandeja encima de la pestaña actual.
/// Fuera de `AppRouter` para que `PanelLink`, que no corre en el hilo principal, pueda nombrarlas.
enum AppTab: Hashable {
    case inicio, eventos, tareas, chats, mas
}

/// A dónde lleva una ruta interna del panel: una pantalla nativa, solo una pestaña o «Enviados»,
/// que es un filtro dentro de Avisos (`/notifications?tab=enviados`).
enum PanelTarget: Equatable {
    case screen(AppRoute)
    case tab(AppTab)
    case sentNotices
    /// `/tasks?filtro=vencidas` (o «Vencen hoy» en Inicio): la pestaña Tareas con ese filtro puesto.
    case tasks(filter: TasksView.Filter)
}

/// Traduce las rutas internas del panel (la `url` de cada aviso, los enlaces de
/// la vista web y `arta://`) a pantallas nativas. Contrato de paridad §4.
enum PanelLink {
    /// Pestañas del hub del evento con versión nativa; las demás se quedan en la web.
    /// `WebSession.interceptScript` repite estas reglas en JavaScript.
    static let nativeEventTabs: Set<String> = ["overview", "tasks", "adendum", "testigos"]

    /// Avisos que piden una decisión (mismo criterio que `notification-push-meta.ts`).
    /// `po.to_pay` y `po.to_transfer` no van aquí a propósito: su destino es la orden (`/purchase-orders?po=<id>`, vista
    /// web), donde contabilidad paga y sube el comprobante; Aprobaciones solo enseña lo que se autoriza.
    private static let approvalTypes: Set<String> = [
        "po.requested", "po.updated", "po.aging",
        "task.submitted", "checklist.submitted", "checklist.signature_needed",
        "checklist.returned", "checklist.signature_backlog",
        "advance.requested", "advance.to_pay",
    ]

    /// Push o campana: con `channel_id` es de una conversación (mensajes y menciones); con
    /// `parent_id`, de una respuesta en hilo, que abre ese hilo.
    static func target(
        channelId: String?, messageId: String?, url: String?, type: String?, parentId: String? = nil
    ) -> PanelTarget? {
        // El recordatorio de ubicación siempre lleva a Inicio, traiga la liga que traiga.
        if (type ?? "").lowercased() == NoticeKinds.locationReminder { return .tab(.inicio) }
        if let channelId, !channelId.isEmpty {
            let thread = parentId.flatMap { $0.isEmpty ? nil : $0 }
            return .screen(.chat(channelId: channelId, messageId: messageId, parentId: thread))
        }
        guard let url, !url.isEmpty else { return nil }
        return target(path: url, type: type)
    }

    /// Cualquier ruta del panel: la pantalla nativa si existe, si no la vista web en esa ruta.
    static func target(path raw: String, type: String? = nil) -> PanelTarget {
        let path = normalize(raw)
        if let native = nativeTarget(path: path) { return native }
        // La ruta va también como respaldo: si la OC o el anticipo ya no están en Aprobaciones, se abre en la web.
        if isPendingApproval(path: path, type: type) { return .screen(.approvals(focus: approvalFocus(path), web: path)) }
        return .screen(.web(path: path, title: nil))
    }

    /// Solo las rutas con pantalla nativa; `nil` = se queda en la web.
    static func nativeTarget(path raw: String) -> PanelTarget? {
        guard let comps = URLComponents(string: normalize(raw)) else { return nil }
        let items = comps.queryItems ?? []
        func value(_ name: String) -> String? {
            guard let v = items.first(where: { $0.name == name })?.value, !v.isEmpty else { return nil }
            return v
        }
        let parts = comps.path.split(separator: "/").map(String.init)
        guard let first = parts.first else { return nil }
        switch first {
        case "chat":
            guard parts.count == 1 else { return nil }
            if let channel = value("channel") {
                return .screen(.chat(channelId: channel, messageId: value("msg"), parentId: value("thread")))
            }
            return .tab(.chats)
        case "tasks":
            if parts.count == 2 { return parts[1] == "new" ? nil : .screen(.task(parts[1])) }
            guard parts.count == 1 else { return nil }
            if let task = value("task") { return .screen(.task(task)) }
            // `?filtro=` del tablero web; otro valor, la pestaña tal cual.
            switch value("filtro") ?? "" {
            case "vencidas": return .tasks(filter: .overdue)
            case "abiertas": return .tasks(filter: .open)
            default: return .tab(.tareas)
            }
        case "events":
            // `/events`: la pestaña Eventos; `?scope=active|past`, la lista con ese periodo.
            if parts.count == 1 {
                guard let scope = value("scope") else { return .tab(.eventos) }
                return .screen(.events(scope: scope))
            }
            guard parts.count == 2, parts[1] != "new" else { return nil }
            if let task = value("task") { return .screen(.task(task)) }
            let tab = value("tab")
            // 13-12-2026: Checklist, Campaña y Órdenes también son nativas, pero solo la liga «pelona»: con un formato, una orden,
            // un alta o «editar» se queda en la web (ahí se llenan). La vista web no las intercepta (su script usa `nativeEventTabs`).
            if let tab, ["checklists", "checklist", "formatos"].contains(tab), value("checklist") == nil, value("ver") == nil {
                return .screen(.event(parts[1], tab: "checklists"))
            }
            if tab == "campaign", value("editar") == nil { return .screen(.event(parts[1], tab: "campaign")) }
            if tab == "ocs", value("po") == nil, value("nueva") == nil { return .screen(.event(parts[1], tab: "ocs")) }
            if let tab, !nativeEventTabs.contains(tab) { return nil }
            return .screen(.event(parts[1], tab: tab))
        case "dashboard":
            return parts.count == 1 ? .tab(.inicio) : nil
        case "administracion":
            guard parts.count == 1 else { return nil }
            return .screen(.administracion(view: value("vista"), eventId: value("evento")))
        case "finanzas":
            // Lo que era Finanzas ahora es la sección Comprobantes de Administración.
            return parts.count == 1 ? .screen(.administracion(view: "comprobantes")) : nil
        case "perfil":
            return parts.count == 2 ? .screen(.profile(parts[1])) : nil
        case "todo":
            return parts.count == 1 ? .tab(.mas) : nil
        case "notifications":
            guard parts.count == 1 else { return nil }
            return value("tab") == "enviados" ? .sentNotices : .screen(.notifications)
        default:
            return nil
        }
    }

    /// `arta://chat?channel=…`, `arta://avisos`, `arta://tasks/<id>`, `arta://web?path=…`
    /// y enlaces `https://` del propio panel.
    static func target(url: URL) -> PanelTarget? {
        if url.scheme == "arta" {
            let comps = URLComponents(url: url, resolvingAgainstBaseURL: false)
            let host = url.host ?? ""
            switch host {
            case "":
                return nil
            case "avisos", "notifications":
                let tab = comps?.queryItems?.first(where: { $0.name == "tab" })?.value
                return tab == "enviados" ? .sentNotices : .screen(.notifications)
            case "web":
                let path = comps?.queryItems?.first(where: { $0.name == "path" })?.value ?? "/dashboard"
                return target(path: path)
            default:
                var path = "/" + host + (comps?.percentEncodedPath ?? "")
                if let query = comps?.percentEncodedQuery, !query.isEmpty { path += "?" + query }
                return target(path: path)
            }
        }
        guard let host = url.host?.lowercased(), host == ApiConfig.origin.host?.lowercased() else { return nil }
        return target(path: pathAndQuery(of: url))
    }

    /// `/events/1?tab=tasks` de una URL absoluta (sin el fragmento).
    static func pathAndQuery(of url: URL) -> String {
        guard let comps = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return "/" }
        var out = comps.percentEncodedPath.isEmpty ? "/" : comps.percentEncodedPath
        if let query = comps.percentEncodedQuery, !query.isEmpty { out += "?" + query }
        return out
    }

    private static func normalize(_ raw: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://"), let url = URL(string: trimmed) {
            return pathAndQuery(of: url)
        }
        if trimmed.isEmpty { return "/dashboard" }
        return trimmed.hasPrefix("/") ? trimmed : "/" + trimmed
    }

    /// `/purchase-orders?po=<id>` o `/advances?advance=<id>`: lo que hay que abrir en Aprobaciones.
    private static func approvalFocus(_ path: String) -> String? {
        let items = URLComponents(string: path)?.queryItems ?? []
        for name in ["po", "advance"] {
            if let v = items.first(where: { $0.name == name })?.value, !v.isEmpty { return v }
        }
        return nil
    }

    private static func isPendingApproval(path: String, type: String?) -> Bool {
        guard path.hasPrefix("/advances") || path.hasPrefix("/purchase-orders") else { return false }
        guard let t = type?.lowercased(), !t.isEmpty else { return false }
        return approvalTypes.contains(t) || t.hasSuffix(".review")
    }
}

enum ChatRoute: Hashable {
    case conversation(channelId: String, focusMessageId: String?)
    case thread(channelId: String, rootId: String)
    case channelInfo(channelId: String)
    case saved
}

/// Pedido de saltar a un mensaje en una conversación que ya está en la pila (fijados desde la info del canal).
struct ChatJump: Equatable {
    let channelId: String
    let messageId: String
}

/// Pestaña y pila de navegación. Vive fuera de las vistas para que un toque en
/// un push (que puede llegar antes de que exista la interfaz) sepa a dónde ir.
@MainActor
final class AppRouter: ObservableObject {
    typealias Tab = AppTab

    static let shared = AppRouter()

    @Published var tab: Tab = .inicio
    @Published var chatPath: [ChatRoute] = []
    @Published var chatJump: ChatJump?
    @Published var inicioPath: [AppRoute] = []
    @Published var eventosPath: [AppRoute] = []
    @Published var tareasPath: [AppRoute] = []
    @Published var masPath: [AppRoute] = []
    /// Pidieron abrir «Enviados». Lo recoge Avisos, que puede no existir todavía si llegó un push.
    @Published var wantsSentNotices = false
    /// Filtro que Tareas debe poner al aparecer («Vencen hoy» en Inicio, `/tasks?filtro=vencidas`).
    /// Lo consume `TasksView` y lo deja en `nil`.
    @Published var pendingTasksFilter: TasksView.Filter?

    private init() {}

    /// Desde una pantalla: apila en la pestaña actual. La pila de Chats es de
    /// `ChatRoute`, así que desde ahí la ruta se abre en su pestaña natural.
    func open(_ route: AppRoute) {
        if case let .chat(channelId, messageId, parentId) = route {
            openChat(channelId, messageId: messageId, parentId: parentId)
            return
        }
        let target = tab == .chats ? Self.home(for: route) : tab
        tab = target
        push(route, on: target)
    }

    /// Push tocado o `arta://`: pestaña natural de la ruta con la pila limpia.
    func openFromLink(_ route: AppRoute) {
        if case let .chat(channelId, messageId, parentId) = route {
            openChat(channelId, messageId: messageId, parentId: parentId)
            return
        }
        let target = Self.home(for: route)
        setPath([route], on: target)
        tab = target
    }

    func follow(_ target: PanelTarget, fromLink: Bool = false) {
        switch target {
        case .screen(let route):
            if fromLink { openFromLink(route) } else { open(route) }
        case .tab(let tab):
            select(tab)
        case .sentNotices:
            wantsSentNotices = true
            if fromLink { openFromLink(.notifications) } else { open(.notifications) }
        case .tasks(let filter):
            openTasks(filter: filter)
        }
    }

    /// La pestaña Tareas en su raíz con un filtro puesto (Vencidas, Pendientes…).
    func openTasks(filter: TasksView.Filter) {
        pendingTasksFilter = filter
        tareasPath = []
        tab = .tareas
    }

    /// Ruta interna del panel (`url` de un aviso o un enlace). Contrato §4.
    func openPanel(path: String, type: String? = nil, fromLink: Bool = false) {
        follow(PanelLink.target(path: path, type: type), fromLink: fromLink)
    }

    /// Cambia de pestaña; si ya estaba en ella, vuelve a la raíz (como UIKit).
    func select(_ tab: Tab) {
        if self.tab == tab {
            if tab == .chats { chatPath = [] } else { setPath([], on: tab) }
        }
        self.tab = tab
    }

    /// Con `parentId` (aviso de una respuesta) abre la conversación en la raíz y encima el hilo.
    func openChat(_ channelId: String, messageId: String? = nil, parentId: String? = nil) {
        tab = .chats
        if let parentId, !parentId.isEmpty {
            chatPath = [
                .conversation(channelId: channelId, focusMessageId: parentId),
                .thread(channelId: channelId, rootId: parentId),
            ]
        } else {
            chatPath = [.conversation(channelId: channelId, focusMessageId: messageId)]
        }
    }

    func reset() {
        tab = .inicio
        wantsSentNotices = false
        pendingTasksFilter = nil
        resetStacks()
    }

    /// Cambio de entidad: lo abierto en cada pestaña era de la otra; se queda la pestaña.
    func resetStacks() {
        chatPath = []
        chatJump = nil
        inicioPath = []
        eventosPath = []
        tareasPath = []
        masPath = []
    }

    static func home(for route: AppRoute) -> Tab {
        switch route {
        case .task: return .tareas
        case .event, .events: return .eventos
        case .approvals, .notifications: return .inicio
        case .web, .administracion, .blockedUsers, .notificationPreferences, .cartelera, .show, .profile: return .mas
        case .chat: return .chats
        }
    }

    private func push(_ route: AppRoute, on tab: Tab) {
        var stack = currentPath(on: tab)
        guard stack.last != route else { return }
        stack.append(route)
        setPath(stack, on: tab)
    }

    /// La bandeja de avisos está arriba de la pila de la pestaña actual (acuse de visto).
    var showsNotices: Bool { currentPath(on: tab).last == .notifications }

    /// La campana: abre Avisos encima de lo que se esté viendo; «atrás» regresa ahí.
    func openNotices() { open(.notifications) }

    private func currentPath(on tab: Tab) -> [AppRoute] {
        switch tab {
        case .inicio: return inicioPath
        case .eventos: return eventosPath
        case .tareas: return tareasPath
        case .mas: return masPath
        case .chats: return []
        }
    }

    private func setPath(_ path: [AppRoute], on tab: Tab) {
        switch tab {
        case .inicio: inicioPath = path
        case .eventos: eventosPath = path
        case .tareas: tareasPath = path
        case .mas: masPath = path
        case .chats: break
        }
    }
}
