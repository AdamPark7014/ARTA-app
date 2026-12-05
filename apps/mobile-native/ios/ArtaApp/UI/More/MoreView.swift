import SwiftUI
import UIKit

/// Pestaña «Más»: perfil, todos los módulos del panel web que el rol puede ver
/// (cada uno abre la vista web) y los ajustes de la app. Contrato de paridad §1.
struct MoreView: View {
    let user: UserDto
    var chatUnread: Int = 0

    @EnvironmentObject private var session: Session
    @EnvironmentObject private var activeEntity: ActiveEntity
    @Environment(\.openURL) private var openURL
    @State private var access: WebAccess
    @State private var confirmLogout = false
    @State private var confirmDeleteAccount = false
    @State private var busy = false
    @State private var openingSafari = false
    @State private var legalPage: SafariPage?

    init(user: UserDto, chatUnread: Int = 0) {
        self.user = user
        self.chatUnread = chatUnread
        _access = State(initialValue: WebAccess(roleKey: user.roleKey ?? "", permissions: [], entities: []))
    }

    private var sections: [WebModuleSection] {
        // Campañas y Corridas solo en Arta: manda el negocio en el que se está trabajando.
        WebModule.withNativeTabs(WebModule.visible(for: access, entity: activeEntity.current.rawValue), roleKey: access.roleKey)
    }

    var body: some View {
        List {
            Section {
                // Toca y abre tu perfil (pendientes, cifras y seguridad), como la web.
                NavigationLink(value: AppRoute.profile(user.id)) { profileHeader }
                    .accessibilityIdentifier("more-profile")
            }
            .listRowBackground(ArtaColor.bgElev)

            // Solo híbridos (docs/entidades-arta-auditorio.md). Al cambiar, la app se rehace en la otra entidad.
            if activeEntity.isHybrid {
                Section {
                    Picker("Entidad", selection: entitySelection) {
                        ForEach(ArtaEntity.allCases) { entity in
                            Text(entity.shortName).tag(entity)
                        }
                    }
                    .pickerStyle(.segmented)
                    .accessibilityIdentifier("more-entity-picker")
                } header: {
                    ArtaSectionHeader("Entidad")
                } footer: {
                    Text("Atajo: doble toque en la pestaña Inicio.")
                }
                .listRowBackground(ArtaColor.bgElev)
            }

            // «Todo» (Adam, 04-12-2026: «entrar a ver todos los demás módulos genera mucha fricción»): cada módulo a
            // un toque con su color, en rejilla de cuatro como la pantalla de inicio. Mismo orden que `todo/page.tsx`.
            ForEach(sections) { section in
                Section {
                    ModuleLauncherGrid(modules: section.modules, chatUnread: chatUnread)
                        .padding(.vertical, 10)
                } header: {
                    ArtaSectionHeader(section.group)
                }
                .listRowBackground(ArtaColor.bgElev)
                .listRowInsets(EdgeInsets(top: 0, leading: 8, bottom: 0, trailing: 8))
            }

            if !PushManager.shared.firebaseEnabled {
                Section {
                    Label("Esta compilación no tiene Firebase configurado: no llegarán avisos push.", systemImage: "bell.slash")
                        .font(.footnote)
                        .foregroundStyle(ArtaColor.muted)
                }
                .listRowBackground(ArtaColor.bgElev)
            }

            // Qué llega al teléfono, horario silencioso, No molestar y el permiso de iOS.
            Section {
                NavigationLink(value: AppRoute.cartelera) {
                    rowLabel("Cartelera", systemImage: "ticket", tile: ModuleTint.purple)
                }
                .accessibilityIdentifier("more-cartelera")
            } header: {
                ArtaSectionHeader("Sitio")
            }
            .listRowBackground(ArtaColor.bgElev)

            Section {
                NavigationLink(value: AppRoute.notificationPreferences) {
                    rowLabel("Preferencias de avisos", systemImage: "bell.badge", tile: ModuleTint.red)
                }
                .accessibilityIdentifier("more-notification-prefs")
            } header: {
                ArtaSectionHeader("Avisos")
            }
            .listRowBackground(ArtaColor.bgElev)

            // Apple (1.2): quien bloquea en el chat puede revisar y deshacer el bloqueo.
            Section {
                NavigationLink(value: AppRoute.blockedUsers) {
                    rowLabel("Usuarios bloqueados", systemImage: "person.crop.circle.badge.xmark", tile: ModuleTint.gray)
                }
                .accessibilityIdentifier("more-blocked-users")
            } header: {
                ArtaSectionHeader("Chat")
            }
            .listRowBackground(ArtaColor.bgElev)

            Section {
                Button {
                    Haptics.tap()
                    openingSafari = true
                    Task {
                        let url = await WebSession.signedURL(path: "/dashboard")
                        _ = await UIApplication.shared.open(url)
                        openingSafari = false
                    }
                } label: {
                    HStack {
                        rowLabel("Abrir en Safari", systemImage: "safari", tile: ModuleTint.blue)
                        Spacer(minLength: ArtaSpace.s)
                        if openingSafari { ProgressView().tint(ArtaColor.tertiary) }
                    }
                }
                .disabled(openingSafari)
            } header: {
                ArtaSectionHeader("App")
            }
            .listRowBackground(ArtaColor.bgElev)

            // Apple (5.1.1) exige que privacidad, términos y soporte se abran
            // desde dentro de la app; se leen en hoja sin perder la pestaña.
            Section {
                legalRow("Aviso de privacidad", systemImage: "hand.raised", url: ArtaAppMeta.privacidadURL, id: "more-privacy")
                legalRow("Términos de uso", systemImage: "doc.text", url: ArtaAppMeta.terminosURL, id: "more-terms")
                legalRow("Soporte", systemImage: "questionmark.circle", url: ArtaAppMeta.soporteURL, id: "more-support")
            } header: {
                ArtaSectionHeader("Legal y soporte")
            }
            .listRowBackground(ArtaColor.bgElev)

            Section {
                Button(role: .destructive) {
                    Haptics.tap()
                    confirmLogout = true
                } label: {
                    Text(busy ? "Cerrando sesión…" : "Cerrar sesión").frame(maxWidth: .infinity)
                }
                .disabled(busy)
                .accessibilityIdentifier("more-logout")
            }
            .listRowBackground(ArtaColor.bgElev)

            // Eliminar la cuenta en su propia sección, lejos de «Cerrar sesión» (revisión 05-12-2026: estaban pegados).
            Section {
                // Eliminación de cuenta (guideline 5.1.1(v)): se pide desde la app
                // y se completa en la web, porque las cuentas las crea quien
                // administra la organización. En Safari y no en hoja: ahí la
                // persona puede tener ya su sesión del panel.
                Button(role: .destructive) {
                    confirmDeleteAccount = true
                } label: {
                    Text("Eliminar mi cuenta").frame(maxWidth: .infinity)
                }
                .disabled(busy)
                .accessibilityIdentifier("more-delete-account")
                .confirmationDialog("¿Eliminar tu cuenta?", isPresented: $confirmDeleteAccount, titleVisibility: .visible) {
                    Button("Continuar en la web", role: .destructive) { openURL(ArtaAppMeta.eliminarCuentaURL) }
                    Button("Cancelar", role: .cancel) {}
                } message: {
                    // Baja = cuenta desactivada; lo que creó se queda en la organización (regla de Adam, 07-10-2026).
                    Text("La baja de tu cuenta se solicita en la web de ARTA: tu acceso se desactiva y lo que creaste se queda en tu equipo. Se abrirá en tu navegador.")
                }
            } footer: {
                Text("ARTA \(ArtaAppMeta.versionLabel)")
                    .frame(maxWidth: .infinity)
                    .padding(.top, 8)
                    .accessibilityIdentifier("more-version")
            }
            .listRowBackground(ArtaColor.bgElev)
        }
        .scrollContentBackground(.hidden)
        .artaTabBarScrim()
        .artaScreenBackground()
        .navigationTitle("Todo")
        .confirmationDialog("¿Cerrar sesión en este teléfono?", isPresented: $confirmLogout, titleVisibility: .visible) {
            Button("Cerrar sesión", role: .destructive) {
                UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                busy = true
                Task { await session.logout() }
            }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text("Dejarás de recibir avisos de ARTA aquí hasta que vuelvas a entrar.")
        }
        .sheet(item: $legalPage) { page in
            SafariView(url: page.url, onFinish: { legalPage = nil })
                .ignoresSafeArea()
        }
        .task { await loadAccess() }
        .refreshable { await loadAccess() }
    }

    private var entitySelection: Binding<ArtaEntity> {
        Binding(get: { activeEntity.current }, set: { activeEntity.select($0) })
    }

    private var profileHeader: some View {
        HStack(spacing: 16) {
            Avatar(name: user.name, size: 56)
            VStack(alignment: .leading, spacing: ArtaSpace.xs) {
                Text(user.name)
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(ArtaColor.text)
                    .fixedSize(horizontal: false, vertical: true)
                if let title = user.title, !title.isEmpty {
                    Text(title)
                        .font(.subheadline)
                        .foregroundStyle(ArtaColor.muted)
                        .fixedSize(horizontal: false, vertical: true)
                } else if let email = user.email {
                    Text(email)
                        .font(.subheadline)
                        .foregroundStyle(ArtaColor.muted)
                        .lineLimit(1)
                        .truncationMode(.middle)
                }
                StatusPill(text: WebModule.roleLabel(access.roleKey), tone: .accent)
                    .padding(.top, ArtaSpace.xxs)
                Text(activeEntity.current.brandName)
                    .font(.caption)
                    .foregroundStyle(ArtaColor.tertiary)
                    .accessibilityIdentifier("more-entity-brand")
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, ArtaSpace.s)
    }

    /// Eventos actuales y pasados tienen pantalla nativa (`EventsView`); el resto abre la vista web.
    private func route(for module: WebModule) -> AppRoute {
        switch module.path {
        case "/events?scope=active": return .events(scope: "active")
        case "/events?scope=past": return .events(scope: "past")
        default: return .web(path: module.path, title: module.label)
        }
    }

    /// La misma fila en todo Más, como el menú del panel en el teléfono (Ajustes de iOS): letra de 17 e
    /// ícono blanco en cuadro de color con brillo, del color del módulo.
    private func rowLabel(_ title: String, systemImage: String, tile: Color = ModuleTint.gray) -> some View {
        Label {
            Text(title)
                .font(.system(size: 17))
                .foregroundStyle(ArtaColor.text)
        } icon: {
            Image(systemName: systemImage)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 26, height: 26)
                .background {
                    ZStack {
                        tile
                        LinearGradient(colors: [Color.white.opacity(0.28), .clear], startPoint: .top, endPoint: .bottom)
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                }
        }
        .frame(minHeight: 36)
    }

    private func legalRow(_ title: String, systemImage: String, url: URL, id: String) -> some View {
        Button {
            legalPage = SafariPage(url: url)
        } label: {
            rowLabel(title, systemImage: systemImage, tile: ModuleTint.gray)
        }
        .accessibilityIdentifier(id)
    }

    /// `UserDto` no trae permisos extra ni entidades; `/auth/me` sí.
    private func loadAccess() async {
        guard let res: MeAccessResponse = try? await ApiClient.shared.get("auth/me") else { return }
        access = WebAccess(
            roleKey: res.user.roleKey ?? user.roleKey ?? "",
            permissions: res.user.permissions ?? [],
            entities: res.user.entities ?? []
        )
    }
}

private struct MeAccessResponse: Decodable {
    let user: MeAccess
}

private struct MeAccess: Decodable {
    var roleKey: String?
    var permissions: [String]?
    var entities: [String]?
}

struct WebAccess: Equatable {
    var roleKey: String
    var permissions: [String]
    var entities: [String]
}

struct WebModuleSection: Identifiable {
    let group: String
    let modules: [WebModule]

    var id: String { group }
}

/// Un módulo del menú lateral de la web. Catálogo y reglas copiados de
/// `apps/web/lib/access-matrix.ts` (`NAV_ITEMS`, `canSeeNavItem`, `visibleNavItems`);
/// los permisos, de `Data/Rbac.swift`. Si cambian allá, cambian aquí.
struct WebModule: Identifiable, Hashable {
    let path: String
    let label: String
    let icon: String
    let group: String
    var permissions: [String] = []
    var roles: [String] = []
    var entities: [String] = []
    var requiresEventOps = false
    var requiresCalendar = false

    var id: String { path }

    static let portfolioGroup = "Vistas de portafolio"

    private static let direction = ["dir_general", "dir_adjunta", "super_admin"]
    private static let admins = ["dir_general", "super_admin"]
    private static let adminPerms = ["users.manage", "everything"]
    private static let formatPerms = ["checklist.edit", "event.create", "everything"]

    /// Inicio, Chat y Tareas no están: son pestañas nativas.
    static let catalog: [WebModule] = [
        // Mismos nombres, grupos y orden que el menú del panel (`NAV_ITEMS`).
        WebModule(path: "/finanzas", label: "Finanzas", icon: "chart.line.uptrend.xyaxis", group: "Hoy",
                  permissions: ["finanzas.view", "everything"]),
        WebModule(path: "/events/new", label: "Nuevo evento", icon: "plus", group: "Eventos",
                  permissions: ["event.create", "everything"], requiresEventOps: true),
        WebModule(path: "/events?scope=active", label: "Eventos", icon: "star", group: "Eventos",
                  requiresEventOps: true),
        WebModule(path: "/events?scope=past", label: "Eventos pasados", icon: "clock.arrow.circlepath", group: "Eventos",
                  requiresEventOps: true),
        WebModule(path: "/calendar", label: "Calendario", icon: "calendar", group: "Hoy",
                  requiresCalendar: true),

        WebModule(path: "/ubicacion", label: "Ubicación", icon: "location", group: "Equipo",
                  roles: admins),

        WebModule(path: "/purchase-orders", label: "Órdenes de compra", icon: "doc.text", group: "Dinero",
                  permissions: ["po.view", "po.edit", "po.authorize", "po.mark_paid", "everything"], requiresEventOps: true),
        WebModule(path: "/campaigns", label: "Campañas", icon: "megaphone", group: "Eventos",
                  permissions: ["campaign.view", "campaign.edit", "everything"], entities: ["ARTA"], requiresEventOps: true),
        WebModule(path: "/ticketing", label: "Boletera", icon: "ticket", group: "Eventos",
                  permissions: ["ticketing.view", "ticketing.edit", "everything"], requiresEventOps: true),

        WebModule(path: "/studio", label: "Studio web", icon: "paintbrush", group: "Sitio web",
                  permissions: ["studio.edit", "everything"], entities: ["ARTA"]),
        WebModule(path: "/site", label: "Ver sitio Arta", icon: "globe", group: "Sitio web",
                  entities: ["ARTA"]),

        WebModule(path: "/users", label: "Usuarios", icon: "person.2", group: "Admin",
                  permissions: ["users.manage", "users.create"], roles: admins),
        WebModule(path: "/settings", label: "Configuración", icon: "gearshape", group: "Admin",
                  permissions: adminPerms, roles: direction),
        WebModule(path: "/organizations", label: "Organización", icon: "building.2", group: "Admin",
                  permissions: adminPerms, roles: admins),
        WebModule(path: "/security", label: "Seguridad", icon: "lock.shield", group: "Admin"),
        WebModule(path: "/audit", label: "Auditoría", icon: "list.bullet.clipboard", group: "Admin",
                  permissions: adminPerms, roles: direction),
        WebModule(path: "/webhooks", label: "Conexiones", icon: "arrow.triangle.branch", group: "Admin",
                  permissions: adminPerms, roles: direction),
        WebModule(path: "/digests", label: "Resúmenes", icon: "envelope.open", group: "Admin",
                  permissions: adminPerms, roles: direction),

        WebModule(path: "/checklists", label: "Plantillas", icon: "checklist", group: portfolioGroup,
                  permissions: ["checklist.edit", "everything"], requiresEventOps: true),
        WebModule(path: "/folders", label: "Carpetas generales", icon: "folder", group: portfolioGroup,
                  permissions: ["folders.edit", "checklist.edit", "everything"]),
        WebModule(path: "/testigos", label: "Testigos de publicidad", icon: "photo.on.rectangle", group: portfolioGroup,
                  permissions: ["testigos.edit", "everything"]),
        WebModule(path: "/studio/practicantes", label: "Perfiles de practicante", icon: "person.badge.plus", group: portfolioGroup,
                  permissions: ["practicantes.manage", "everything"]),
        WebModule(path: "/finance", label: "Corridas", icon: "tablecells", group: portfolioGroup,
                  permissions: ["corrida.view", "everything"], entities: ["ARTA"], requiresEventOps: true),
        WebModule(path: "/advances", label: "Anticipos", icon: "banknote", group: portfolioGroup,
                  permissions: ["checklist.edit", "finance.view", "finance.edit", "everything"], requiresEventOps: true),
        WebModule(path: "/hospitality", label: "Hospedaje", icon: "bed.double", group: portfolioGroup,
                  permissions: formatPerms, requiresEventOps: true),
        WebModule(path: "/transport", label: "Transportación", icon: "bus", group: portfolioGroup,
                  permissions: formatPerms, requiresEventOps: true),
        WebModule(path: "/catering", label: "Catering", icon: "fork.knife", group: portfolioGroup,
                  permissions: formatPerms, requiresEventOps: true),
        WebModule(path: "/press", label: "Rueda de prensa", icon: "mic", group: portfolioGroup,
                  permissions: formatPerms, requiresEventOps: true),
        WebModule(path: "/arts", label: "Artes", icon: "paintpalette", group: portfolioGroup,
                  permissions: formatPerms, requiresEventOps: true),
        WebModule(path: "/pendones", label: "Pendones", icon: "flag", group: portfolioGroup,
                  permissions: formatPerms, requiresEventOps: true),
        WebModule(path: "/risk", label: "Riesgo", icon: "exclamationmark.triangle", group: portfolioGroup,
                  permissions: formatPerms, requiresEventOps: true),
        WebModule(path: "/maintenance", label: "Mantenimiento", icon: "wrench.and.screwdriver", group: portfolioGroup,
                  permissions: formatPerms, entities: ["EXPLANADA"], requiresEventOps: true),
        WebModule(path: "/vendor", label: "PIN proveedores", icon: "key", group: portfolioGroup,
                  permissions: ["vendor.pin", "everything"], requiresEventOps: true),
    ]

    private static let roleLabels: [String: String] = [
        "super_admin": "Administración de plataforma",
        "dir_general": "Dirección general",
        "dir_adjunta": "Dirección adjunta",
        "gerente_arta": "Gerencia Arta",
        "dir_auditorio": "Dirección Auditorio",
        "logistica": "Logística y producción",
        "convenios": "Convenios y patrocinios",
        "enlace_gobierno": "Enlace gobierno y pagos",
        "solo_carpetas": "Solo carpetas",
        "contabilidad": "Contabilidad y comercial",
        "practicante": "Practicante (sitio y testigos)",
        "compras": "Compras",
        "produccion": "Producción",
        "contenido": "Contenido e imágenes",
        "catering": "Catering",
    ]

    /// Roles que trabajan sobre carpetas: «Carpetas generales» vuelve al menú.
    private static let folderCentricRoles: Set<String> = ["convenios", "enlace_gobierno", "solo_carpetas"]

    /// `ROLE_SURFACED`: vistas de portafolio que para un rol son su trabajo diario y salen a «Control».
    private static let roleSurfaced: [String: Set<String>] = [
        "contabilidad": ["/advances"],
        "practicante": ["/testigos"],
    ]

    static func roleLabel(_ roleKey: String) -> String {
        if let known = roleLabels[roleKey] { return known }
        let plain = roleKey.replacingOccurrences(of: "_", with: " ").trimmingCharacters(in: .whitespaces)
        guard let first = plain.first else { return "Equipo ARTA" }
        return String(first).uppercased() + String(plain.dropFirst())
    }

    /// Módulos visibles agrupados en el orden del menú web (`visibleNavItems`).
    /// Roles que ven Tareas (`EVERYONE_BUT_FOLDERS` de la web).
    private static let taskRoles = [
        "super_admin", "dir_general", "dir_adjunta", "gerente_arta", "dir_auditorio", "logistica", "convenios",
        "enlace_gobierno", "contabilidad", "compras", "produccion",
    ]

    /// «Todo» e Inicio muestran también Inicio, Tareas y Chat (que son pestañas), como la web en el teléfono.
    static func withNativeTabs(_ sections: [WebModuleSection], roleKey: String) -> [WebModuleSection] {
        let inicio = WebModule(path: "/dashboard", label: "Inicio", icon: "house", group: "Hoy")
        let tareas = WebModule(path: "/tasks", label: "Tareas", icon: "checkmark.square", group: "Hoy")
        let chat = WebModule(path: "/chat", label: "Chat", icon: "bubble.left", group: "Hoy")
        var list = sections
        var hoy = list.first(where: { $0.group == "Hoy" })?.modules ?? []
        hoy.insert(inicio, at: 0)
        if taskRoles.contains(roleKey) {
            let at = (hoy.firstIndex(where: { $0.path == "/finanzas" }).map { $0 + 1 }) ?? 1
            hoy.insert(tareas, at: at)
        }
        hoy.append(chat)
        if let i = list.firstIndex(where: { $0.group == "Hoy" }) {
            list[i] = WebModuleSection(group: "Hoy", modules: hoy)
        } else {
            list.insert(WebModuleSection(group: "Hoy", modules: hoy), at: 0)
        }
        return list
    }

    /// Los de todos los días para Inicio (como la web): sin Inicio, «Nuevo evento» ni «Eventos pasados», hasta 8.
    static func launcher(for access: WebAccess, entity: String) -> [WebModule] {
        let all = withNativeTabs(visible(for: access, entity: entity), roleKey: access.roleKey).flatMap(\.modules)
        return Array(all.filter { $0.path != "/dashboard" && !$0.path.hasPrefix("/events/new") && !$0.path.contains("scope=past") }.prefix(8))
    }

    static func visible(for access: WebAccess, entity: String) -> [WebModuleSection] {
        // El practicante no trabaja con carpetas generales: su menú es Studio, testigos y calendario.
        let needsFolders = access.roleKey != "practicante"
            && (!canAccessEventOps(access.roleKey, entity: entity) || folderCentricRoles.contains(access.roleKey))
        let surfaced = roleSurfaced[access.roleKey] ?? []
        var order: [String] = []
        var groups: [String: [WebModule]] = [:]
        for module in catalog where canSee(module, access: access, entity: entity) {
            var group = module.group
            if module.path == "/folders" && needsFolders {
                group = "Equipo"
            } else if surfaced.contains(module.path) {
                group = "Eventos"
            }
            if groups[group] == nil { order.append(group) }
            groups[group, default: []].append(module)
        }
        // Los grupos en el orden del menú de la web; lo demás al final.
        let rank = ["Hoy", "Eventos", "Dinero", "Equipo", "Sitio web", "Admin"]
        let sorted = order.enumerated().sorted { a, b in
            let ra = rank.firstIndex(of: a.element) ?? (rank.count + a.offset)
            let rb = rank.firstIndex(of: b.element) ?? (rank.count + b.offset)
            return ra < rb
        }.map(\.element)
        return sorted.map { WebModuleSection(group: $0, modules: groups[$0] ?? []) }
    }

    private static func canSee(_ module: WebModule, access: WebAccess, entity: String) -> Bool {
        let role = access.roleKey
        let isTop = role == "super_admin" || role == "dir_general"
        if !module.entities.isEmpty && !module.entities.contains(entity) { return false }
        if module.path == "/folders" && !Rbac.canSeeGeneralFolders(role) { return false }
        if module.path == "/ubicacion" && !Rbac.canSeeTeamLocation(role) { return false }
        if module.requiresEventOps && !canAccessEventOps(role, entity: entity) { return false }
        if module.requiresCalendar && !Rbac.canSeeEventCalendar([entity], role, entity) { return false }
        if !module.roles.isEmpty && !module.roles.contains(role) && !isTop { return false }
        return hasAny(module.permissions, access: access)
    }

    /// `canAccessEventOps` de access-matrix: el menú solo mira el rol en esta entidad.
    private static func canAccessEventOps(_ role: String, entity: String) -> Bool {
        Rbac.canAccessEventOps([entity], role, entity)
    }

    /// `userHasPermission` de access-matrix.
    private static func hasAny(_ needed: [String], access: WebAccess) -> Bool {
        if needed.isEmpty { return true }
        let role = access.roleKey
        if role == "super_admin" || role == "dir_general" { return true }
        if access.permissions.contains("everything") { return true }
        return needed.contains { Rbac.hasPermission(role, access.permissions, $0) }
    }
}

/// Colores del sistema de Apple por módulo: el mismo mapa `$mods` de `apps/web/styles/_color.scss`.
enum ModuleTint {
    static let red = Color(hex: 0xFF3B30)
    static let orange = Color(hex: 0xFF9500)
    static let green = Color(hex: 0x34C759)
    static let mint = Color(hex: 0x00C7BE)
    static let teal = Color(hex: 0x30B0C7)
    static let cyan = Color(hex: 0x32ADE6)
    static let blue = Color(hex: 0x007AFF)
    static let indigo = Color(hex: 0x5856D6)
    static let purple = Color(hex: 0xAF52DE)
    static let pink = Color(hex: 0xFF2D55)
    static let brown = Color(hex: 0xA2845E)
    static let gray = Color(hex: 0x8E8E93)
    static let graphite = Color(hex: 0x636366)

    /// Un tono propio por módulo y hondo para que el ícono blanco pase 3:1 (revisión del 05-12-2026); igual que Android.
    static func color(for path: String) -> Color {
        if path.hasPrefix("/events/new") { return Color(hex: 0x5E35B1) }
        if path.contains("scope=past") { return Color(hex: 0x6D4C41) }
        if path.hasPrefix("/studio/practicantes") { return Color(hex: 0x00796B) }
        let key = path.dropFirst().split(separator: "/").first.map { String($0.split(separator: "?").first ?? "") } ?? ""
        switch key {
        case "dashboard": return Color(hex: 0x1A73E8)
        case "finanzas": return Color(hex: 0x1E8E3E)
        case "finance": return Color(hex: 0x1E8E3E)
        case "advances": return Color(hex: 0x2E7D32)
        case "tasks": return Color(hex: 0xC2510A)
        case "checklists": return Color(hex: 0x5D4037)
        case "digests": return Color(hex: 0x5D4037)
        case "risk": return Color(hex: 0xBF360C)
        case "calendar": return Color(hex: 0xD93025)
        case "chat": return Color(hex: 0x00897B)
        case "ubicacion": return Color(hex: 0x00838F)
        case "vendor": return Color(hex: 0x00838F)
        case "events": return Color(hex: 0x8E24AA)
        case "webhooks": return Color(hex: 0x6A1B9A)
        case "arts": return Color(hex: 0x8E24AA)
        case "purchase-orders": return Color(hex: 0xC2185B)
        case "organizations": return Color(hex: 0xAD1457)
        case "campaigns": return Color(hex: 0x6A1B9A)
        case "press": return Color(hex: 0xC2185B)
        case "testigos": return Color(hex: 0xAD1457)
        case "ticketing": return Color(hex: 0x5E35B1)
        case "hospitality": return Color(hex: 0x4527A0)
        case "studio": return Color(hex: 0x00838F)
        case "transport": return Color(hex: 0x006064)
        case "site": return Color(hex: 0x0B57D0)
        case "users": return Color(hex: 0x5C4DB1)
        case "folders": return Color(hex: 0x0277BD)
        case "security": return Color(hex: 0x3949AB)
        case "pendones": return Color(hex: 0xC62828)
        case "notifications": return Color(hex: 0xC62828)
        case "catering": return Color(hex: 0xE8710A)
        case "audit": return Color(hex: 0x455A64)
        case "settings": return Color(hex: 0x546E7A)
        case "maintenance": return Color(hex: 0x546E7A)
        default: return Color(hex: 0x546E7A)
        }
    }
}


/// Rejilla de módulos como la pantalla de inicio del teléfono (`ModuleLauncher.tsx`): cuadro de color de 60 con ícono
/// blanco, nombre abajo y su número en rojo. La usan «Todo» e Inicio; cada módulo abre su pantalla nativa si la hay.
struct ModuleLauncherGrid: View {
    let modules: [WebModule]
    var chatUnread: Int = 0

    @EnvironmentObject private var router: AppRouter

    private static let shortLabel = [
        "Órdenes de compra": "Órdenes",
        "Eventos pasados": "Pasados",
        "Ver sitio Arta": "Sitio",
        "Studio web": "Studio",
    ]

    var body: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 4), spacing: 14) {
            ForEach(modules) { module in
                Button {
                    Haptics.tap()
                    router.follow(PanelLink.target(path: module.path))
                } label: {
                    tile(module)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(module.path == "/chat" && chatUnread > 0 ? "\(module.label), \(chatUnread) sin leer" : module.label)
            }
        }
    }

    private func tile(_ module: WebModule) -> some View {
        let color = ModuleTint.color(for: module.path)
        let n = module.path == "/chat" ? chatUnread : 0
        return VStack(spacing: 6) {
            Image(systemName: module.icon)
                .font(.system(size: 24, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 60, height: 60)
                .background {
                    ZStack {
                        color
                        LinearGradient(colors: [Color.white.opacity(0.08), .clear], startPoint: .top, endPoint: .bottom)
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
                }
                .overlay(alignment: .topTrailing) {
                    if n > 0 {
                        Text(n > 99 ? "99+" : "\(n)")
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 6)
                            .frame(minHeight: 20)
                            .background(Color(hex: 0xD70015), in: Capsule())
                            .offset(x: 8, y: -6)
                    }
                }
            Text(Self.shortLabel[module.label] ?? module.label)
                .font(.system(size: 12))
                .foregroundStyle(ArtaColor.text)
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .frame(maxWidth: .infinity)
        }
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
    }
}

/// Los módulos de todos los días en Inicio, debajo del evento que sigue (como Inicio de la web en el teléfono).
struct HomeLauncher: View {
    let user: UserDto
    var chatUnread: Int = 0

    @EnvironmentObject private var activeEntity: ActiveEntity
    @State private var access: WebAccess

    init(user: UserDto, chatUnread: Int = 0) {
        self.user = user
        self.chatUnread = chatUnread
        _access = State(initialValue: WebAccess(roleKey: user.roleKey ?? "", permissions: [], entities: []))
    }

    var body: some View {
        let modules = WebModule.launcher(for: access, entity: activeEntity.current.rawValue)
        Group {
            if !modules.isEmpty {
                ModuleLauncherGrid(modules: modules, chatUnread: chatUnread)
                    .padding(.vertical, 4)
            }
        }
        .task {
            guard let res: HomeLauncherMe = try? await ApiClient.shared.get("auth/me") else { return }
            access = WebAccess(
                roleKey: res.user.roleKey ?? user.roleKey ?? "",
                permissions: res.user.permissions ?? [],
                entities: res.user.entities ?? []
            )
        }
    }
}

private struct HomeLauncherMe: Decodable {
    struct User: Decodable {
        var roleKey: String?
        var permissions: [String]?
        var entities: [String]?
    }
    let user: User
}
