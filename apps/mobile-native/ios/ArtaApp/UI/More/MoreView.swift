import SwiftUI
import UIKit

/// Pestaña «Todo» (revisión 05-12-2026, maqueta aprobada): tu perfil arriba; Dinero, Eventos y Sitio y seguridad en rejillas
/// de mosaicos de color (sin repetir Inicio, Eventos, Tareas ni Chat, que ya están en la barra) y los ajustes de la app con
/// un solo estilo de fila. Cada módulo abre su pantalla nativa o la vista web. Contrato de paridad §1.
struct MoreView: View {
    let user: UserDto
    var chatUnread: Int = 0

    @EnvironmentObject private var session: Session
    @EnvironmentObject private var activeEntity: ActiveEntity
    @Environment(\.openURL) private var openURL
    @Environment(\.artaTabActive) private var tabActive
    @State private var access: WebAccess
    @State private var confirmLogout = false
    @State private var confirmDeleteAccount = false
    @State private var busy = false
    @State private var openingSafari = false
    @State private var legalPage: SafariPage?
    /// Órdenes que te tocan (por autorizar o por pagar): la misma cuenta que la insignia de Inicio.
    @State private var orderBadge = 0
    /// Anticipos por aprobar (o por pagar si me toca): la misma cuenta que «Te toca a ti» (ronda 8, defecto 8).
    @State private var advanceBadge = 0
    @Environment(\.dynamicTypeSize) private var typeSize
    @ScaledMetric(relativeTo: .body) private var avatarSize: CGFloat = 48

    init(user: UserDto, chatUnread: Int = 0) {
        self.user = user
        self.chatUnread = chatUnread
        _access = State(initialValue: WebAccess(roleKey: user.roleKey ?? "", permissions: [], entities: []))
    }

    private var sections: [WebModuleSection] {
        // Campañas y Corridas solo en Arta: manda el negocio en el que se está trabajando.
        // Sin encabezados huérfanos: un grupo sin módulos no se dibuja (ni su tarjeta vacía).
        let grouped = WebModule.todoSections(WebModule.visible(for: access, entity: activeEntity.current.rawValue))
            .filter { !$0.modules.isEmpty }
        // Ronda 5 (05-12-2026): con 8 módulos o menos, una sola tarjeta «Módulos» (sin secciones de uno o dos mosaicos).
        let total = grouped.reduce(0) { $0 + $1.modules.count }
        if total <= 8 && grouped.count > 1 {
            return [WebModuleSection(group: "Módulos", modules: grouped.flatMap(\.modules))]
        }
        return grouped
    }

    var body: some View {
        ScrollView {
            // Ronda 8 (defecto 1): 18 pt entre bloques (antes 12). Con el aire extra la primera pantalla termina con «Sitio y seguridad»
            // completo y el título del siguiente grupo ya queda del todo bajo la barra de pestañas, no huérfano sobre ella.
            VStack(alignment: .leading, spacing: ArtaSpace.m + 6) {
                ArtaScreenHeader("Todo", module: ModuleTint.style(tab: .mas))
                profileCard

                // Solo híbridos (docs/entidades-arta-auditorio.md). Ronda 6: una fila «Productora» con menú (antes «Entidad» con
                // un segmentado azul dentro de otra tarjeta y una nota de desarrollador). Al cambiar, la app se rehace.
                if activeEntity.isHybrid {
                    entityRow
                        .moduleCard()
                }

                // «Todo» (Adam, 04-12-2026: «entrar a ver todos los demás módulos genera mucha fricción»): cada módulo a
                // un toque con su color, en rejilla de cuatro. Dinero / Eventos / Sitio y seguridad, como la maqueta.
                ForEach(sections) { section in
                    VStack(alignment: .leading, spacing: ArtaSpace.s) {
                        sectionLabel(section.group)
                        ModuleLauncherGrid(modules: section.modules, chatUnread: chatUnread, badges: ["/purchase-orders": orderBadge, "/advances": advanceBadge])
                            .padding(.vertical, 14)
                            .padding(.horizontal, 8)
                            .moduleCard()
                    }
                }

                if !PushManager.shared.firebaseEnabled {
                    Label("Esta compilación no tiene Firebase configurado: no llegarán avisos push.", systemImage: "bell.slash")
                        .font(.footnote)
                        .foregroundStyle(ArtaColor.muted)
                        .padding(ArtaSpace.m)
                        .moduleCard()
                }

                settingsSections
                accountSections
            }
            .padding(.horizontal, ArtaLayout.gutter)
            .padding(.bottom, ArtaSpace.l)
        }
        .artaTabBarScrim()
        .artaScreenBackground()
        .navigationTitle("Todo")
        .toolbar(.hidden, for: .navigationBar)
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
        .task(id: tabActive) {
            guard tabActive else { return }
            await loadAccess()
            await loadOrderBadge()
        }
        .refreshable {
            await loadAccess()
            await loadOrderBadge()
        }
    }

    /// Fila «Productora» con menú: ARTA o Auditorio, con palomita en la activa. Área de toque de 52 pt.
    private var entityRow: some View {
        Menu {
            ForEach(ArtaEntity.allCases) { entity in
                Button {
                    Haptics.selection()
                    activeEntity.select(entity)
                } label: {
                    if entity == activeEntity.current {
                        Label(entity.shortName, systemImage: "checkmark")
                    } else {
                        Text(entity.shortName)
                    }
                }
                .accessibilityIdentifier("more-entity-\(entity.rawValue)")
            }
        } label: {
            // Ronda 8: en letra grande la etiqueta no se parte («Produc-tora»): la productora pasa debajo, con el selector.
            let layout = typeSize.isAccessibilitySize
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                : AnyLayout(HStackLayout(spacing: 12))
            layout {
                Text("Productora")
                    .font(.arta(16))
                    .foregroundStyle(ArtaColor.text)
                    .fixedSize(horizontal: false, vertical: true)
                if !typeSize.isAccessibilitySize { Spacer(minLength: 8) }
                HStack(spacing: 12) {
                    Text(activeEntity.current.shortName)
                        .font(.arta(16))
                        .foregroundStyle(ArtaColor.muted)
                    Image(systemName: "chevron.up.chevron.down")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(ArtaColor.tertiary)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, typeSize.isAccessibilitySize ? 12 : 0)
            .frame(maxWidth: .infinity, alignment: .leading)
            .frame(minHeight: 52)
            .contentShape(Rectangle())
        }
        .accessibilityHint("Cambia de productora")
        .accessibilityIdentifier("more-entity-picker")
    }

    private func sectionLabel(_ title: String) -> some View {
        Text(title)
            .font(.arta(13, .semibold))
            .foregroundStyle(ArtaColor.muted)
            .padding(.horizontal, 4)
            .padding(.top, ArtaSpace.xs)
            .accessibilityAddTraits(.isHeader)
    }

    // MARK: Perfil

    /// Toca y abre tu perfil (pendientes, cifras y seguridad), como la web.
    private var profileCard: some View {
        NavigationLink(value: AppRoute.profile(user.id)) {
            // En tamaños de accesibilidad el nombre y el cargo pasan debajo del avatar: antes el nombre se partía en 4 renglones.
            let layout = typeSize.isAccessibilitySize
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
                : AnyLayout(HStackLayout(alignment: .center, spacing: 12))
            layout {
                HStack(spacing: 12) {
                    Avatar(name: user.name, size: min(avatarSize, 64))
                    if typeSize.isAccessibilitySize { Spacer(minLength: 8) }
                    if typeSize.isAccessibilitySize {
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(ArtaColor.tertiary)
                    }
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(user.name)
                        .font(.arta(16, .semibold))
                        .foregroundStyle(ArtaColor.text)
                        .lineLimit(3)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(profileLine)
                        .font(.arta(13, .regular))
                        .foregroundStyle(ArtaColor.muted)
                        .lineLimit(3)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityIdentifier("more-entity-brand")
                }
                if !typeSize.isAccessibilitySize {
                    Spacer(minLength: 8)
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(ArtaColor.tertiary)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .frame(minHeight: 44)
            .moduleCard()
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.99))
        .accessibilityIdentifier("more-profile")
    }

    /// «Coordinación de producción · Arta».
    private var profileLine: String {
        let head: String
        if let title = user.title, !title.isEmpty {
            head = title
        } else if let email = user.email, !email.isEmpty {
            head = email
        } else {
            head = WebModule.roleLabel(access.roleKey)
        }
        // Ronda 12 (defecto 9): espacio duro antes del punto, para que el «·» se quede con lo de antes y no abra el segundo
        // renglón en el iPhone SE («Coordinación de producción» / «· ARTA»).
        return head + "\u{00A0}· " + activeEntity.current.shortName
    }

    // MARK: Ajustes (una sola forma de fila)

    private var settingsSections: some View {
        VStack(alignment: .leading, spacing: ArtaSpace.m) {
            VStack(alignment: .leading, spacing: ArtaSpace.s) {
                sectionLabel("Avisos y chat")
                VStack(spacing: 0) {
                    // Qué llega al teléfono, horario silencioso, No molestar y el permiso de iOS.
                    NavigationLink(value: AppRoute.notificationPreferences) {
                        settingsRow("Preferencias de avisos", symbol: "bell.badge", tint: 0xC62828, trailing: "chevron.right")
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("more-notification-prefs")
                    ArtaDivider(leading: 58)
                    // Apple (1.2): quien bloquea en el chat puede revisar y deshacer el bloqueo.
                    NavigationLink(value: AppRoute.blockedUsers) {
                        settingsRow("Usuarios bloqueados", symbol: "person.crop.circle.badge.xmark", tint: 0x546E7A, trailing: "chevron.right")
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("more-blocked-users")
                }
                .moduleCard()
            }
            VStack(alignment: .leading, spacing: ArtaSpace.s) {
                sectionLabel("Sitio y app")
                VStack(spacing: 0) {
                    NavigationLink(value: AppRoute.cartelera) {
                        settingsRow("Cartelera", symbol: "ticket", tint: 0x6A1B9A, trailing: "chevron.right")
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("more-cartelera")
                    // Ronda 11 (defecto 7): con datos de muestra no hay salida a Safari (el revisor de Apple ve solo pantallas nativas).
                    if !DemoMode.isActive {
                        ArtaDivider(leading: 58)
                        Button {
                            Haptics.tap()
                            openingSafari = true
                            Task {
                                let url = await WebSession.signedURL(path: "/dashboard")
                                _ = await UIApplication.shared.open(url)
                                openingSafari = false
                            }
                        } label: {
                            settingsRow("Abrir en Safari", symbol: "safari", tint: 0x0B57D0, trailing: "arrow.up.right", busy: openingSafari)
                        }
                        .buttonStyle(.plain)
                        .disabled(openingSafari)
                    }
                }
                .moduleCard()
            }
            // Apple (5.1.1) exige que privacidad, términos y soporte se abran
            // desde dentro de la app; se leen en hoja sin perder la pestaña.
            VStack(alignment: .leading, spacing: ArtaSpace.s) {
                sectionLabel("Legal y soporte")
                VStack(spacing: 0) {
                    legalRow("Aviso de privacidad", symbol: "hand.raised", tint: 0x3949AB, url: ArtaAppMeta.privacidadURL, id: "more-privacy")
                    ArtaDivider(leading: 58)
                    legalRow("Términos de uso", symbol: "doc.text", tint: 0x00796B, url: ArtaAppMeta.terminosURL, id: "more-terms")
                    ArtaDivider(leading: 58)
                    legalRow("Soporte", symbol: "questionmark.circle", tint: 0x00838F, url: ArtaAppMeta.soporteURL, id: "more-support")
                }
                .moduleCard()
            }
        }
    }

    private var accountSections: some View {
        VStack(alignment: .leading, spacing: ArtaSpace.m) {
            Button(role: .destructive) {
                Haptics.tap()
                confirmLogout = true
            } label: {
                Text(busy ? "Cerrando sesión…" : "Cerrar sesión")
                    .font(.arta(16, .semibold))
                    .foregroundStyle(ArtaColor.danger)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .moduleCard()
                    .contentShape(Rectangle())
            }
            .buttonStyle(ArtaPressStyle(scale: 0.99))
            .disabled(busy)
            .accessibilityIdentifier("more-logout")

            Text("ARTA \(ArtaAppMeta.versionLabel)")
                .font(.footnote)
                .foregroundStyle(ArtaColor.muted)
                .frame(maxWidth: .infinity)
                .padding(.top, ArtaSpace.xs)
                .accessibilityIdentifier("more-version")

            // Eliminar la cuenta, separado y al final (ronda 5, 05-12-2026), lejos de «Cerrar sesión».
            // Eliminación de cuenta (guideline 5.1.1(v)): se pide desde la app
            // y se completa en la web, porque las cuentas las crea quien
            // administra la organización. En Safari y no en hoja: ahí la
            // persona puede tener ya su sesión del panel.
            Button(role: .destructive) {
                confirmDeleteAccount = true
            } label: {
                Text("Eliminar mi cuenta")
                    .font(.arta(15, .medium))
                    .foregroundStyle(ArtaColor.danger)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(ArtaPressStyle(scale: 0.99))
            .disabled(busy)
            .padding(.top, ArtaSpace.xl)
            .accessibilityIdentifier("more-delete-account")
            .confirmationDialog("¿Eliminar tu cuenta?", isPresented: $confirmDeleteAccount, titleVisibility: .visible) {
                Button("Continuar en la web", role: .destructive) { openURL(ArtaAppMeta.eliminarCuentaURL) }
                Button("Cancelar", role: .cancel) {}
            } message: {
                // Baja = cuenta desactivada; lo que creó se queda en la organización (regla de Adam, 07-10-2026).
                Text("La baja de tu cuenta se solicita en la web de ARTA: tu acceso se desactiva y lo que creaste se queda en tu equipo. Se abrirá en tu navegador.")
            }
        }
        .padding(.top, ArtaSpace.xs)
    }

    /// Eventos actuales y pasados tienen pantalla nativa (`EventsView`); el resto abre la vista web.
    private func route(for module: WebModule) -> AppRoute {
        switch module.path {
        case "/events?scope=active": return .events(scope: "active")
        case "/events?scope=past": return .events(scope: "past")
        case "/administracion": return .administracion()
        default: return .web(path: module.path, title: module.label)
        }
    }

    /// La misma fila en todos los ajustes: ícono blanco en cuadro de color (nunca gris), título de 16 y, si navega,
    /// su chevron; «arrow.up.right» si sale de la app.
    private func settingsRow(_ title: String, symbol: String, tint: UInt32, trailing: String, busy: Bool = false) -> some View {
        HStack(spacing: 12) {
            ModuleGlyph(symbol: symbol, module: ModuleStyle(base: tint), size: 30)
            Text(title)
                .font(.arta(16, .regular))
                .foregroundStyle(ArtaColor.text)
            Spacer(minLength: ArtaSpace.s)
            if busy {
                ProgressView().tint(ArtaColor.tertiary)
            } else {
                Image(systemName: trailing)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(ArtaColor.tertiary)
            }
        }
        .padding(.horizontal, 16)
        .frame(minHeight: 52)
        .contentShape(Rectangle())
    }

    private func legalRow(_ title: String, symbol: String, tint: UInt32, url: URL, id: String) -> some View {
        Button {
            legalPage = SafariPage(url: url)
        } label: {
            settingsRow(title, symbol: symbol, tint: tint, trailing: "chevron.right")
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier(id)
    }

    /// La cuenta de Inicio: por autorizar si autorizas, por pagar si marcas pagado; solo la entidad activa y eventos abiertos.
    private func loadOrderBadge() async {
        if let me = try? await ModulesProfileStore.shared.load(expectedUserId: user.id) {
            let advances = (try? await ApiClient.shared.pendingAdvances()) ?? []
            advanceBadge = advances.filter { $0.isPending || ($0.isApproved && me.canMarkPaid) }.count
        } else {
            advanceBadge = 0
        }
        guard let me = try? await ModulesProfileStore.shared.load(expectedUserId: user.id),
              let entity = me.activeEventEntity,
              me.authorizesPO(entity: entity) || me.canMarkPaid,
              let rows = try? await ApiClient.shared.purchaseOrders(entity: entity) else {
            orderBadge = 0
            return
        }
        let authorizes = me.authorizesPO(entity: entity)
        orderBadge = rows.filter { row in
            guard !row.isEventClosed else { return false }
            return (row.isPending && authorizes) || (row.isAwaitingPayment && me.canMarkPaid)
        }.count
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

    static let portfolioGroup = "Todas las productoras"

    private static let direction = ["dir_general", "dir_adjunta", "super_admin"]
    private static let admins = ["dir_general", "super_admin"]
    private static let adminPerms = ["users.manage", "everything"]
    private static let formatPerms = ["checklist.edit", "event.create", "everything"]

    /// Inicio, Chat y Tareas no están: son pestañas nativas.
    static let catalog: [WebModule] = [
        // Mismos nombres, grupos y orden que el menú del panel (`NAV_ITEMS`).
        // 30-12-2026 (Adam): solo contabilidad y dirección general (`canSee` lo repite para que nadie más entre por permiso).
        WebModule(path: "/administracion", label: "Administración", icon: "building.columns", group: "Dinero"),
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
        WebModule(path: "/settings", label: "Notificaciones", icon: "gearshape", group: "Admin",
                  permissions: adminPerms, roles: direction),
        WebModule(path: "/organizations", label: "Organización", icon: "building.2", group: "Admin",
                  permissions: adminPerms, roles: admins),
        WebModule(path: "/security", label: "Sesiones", icon: "lock.shield", group: "Admin"),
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
        "contabilidad": "Contabilidad",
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
            let at = (hoy.firstIndex(where: { $0.path == "/dashboard" }).map { $0 + 1 }) ?? 1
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

    /// Lo que ya está en la barra de pestañas: Inicio, Eventos, Tareas y Chat.
    private static let tabBarPaths: Set<String> = ["/dashboard", "/events?scope=active", "/tasks", "/chat"]

    /// Los de todos los días para Inicio: solo los módulos que NO están en la barra (revisión 05-12-2026, maqueta aprobada:
    /// sin Inicio, Eventos, Tareas ni Chat, y sin «Nuevo evento» ni «Eventos pasados»), hasta 8.
    static func launcher(for access: WebAccess, entity: String) -> [WebModule] {
        let all = visible(for: access, entity: entity).flatMap(\.modules)
        let rest = all.filter {
            !tabBarPaths.contains($0.path) && !$0.path.hasPrefix("/events/new") && !$0.path.contains("scope=past")
        }
        // Lo de todos los días primero, en el orden de la maqueta: Administración, Calendario, Órdenes, Ubicación.
        let first = ["/administracion", "/calendar", "/purchase-orders", "/ubicacion"]
        let ordered = rest.enumerated().sorted { a, b in
            let ra = first.firstIndex(of: a.element.path) ?? first.count
            let rb = first.firstIndex(of: b.element.path) ?? first.count
            return ra == rb ? a.offset < b.offset : ra < rb
        }.map(\.element)
        // Ronda 6: una sola fila de 4 (la segunda quedaba a medias bajo la barra de pestañas); el resto, en «Todo».
        return Array(ordered.prefix(4))
    }

    /// «Todo» (maqueta aprobada 05-12-2026): sin lo que ya está en la barra y agrupado como Dinero / Eventos / Equipo y
    /// sitio; Admin y las vistas de portafolio se quedan al final como estaban.
    static func todoSections(_ sections: [WebModuleSection]) -> [WebModuleSection] {
        let regroup: [String: String] = [
            "/administracion": "Dinero", "/purchase-orders": "Dinero", "/advances": "Dinero",
            "/calendar": "Eventos", "/events/new": "Eventos", "/events?scope=past": "Eventos",
            "/campaigns": "Eventos", "/ticketing": "Eventos", "/folders": "Eventos",
            "/checklists": "Eventos", "/hospitality": "Eventos",
            "/ubicacion": "Sitio y seguridad", "/studio": "Sitio y seguridad", "/site": "Sitio y seguridad", "/security": "Sitio y seguridad",
        ]
        let rank = ["Dinero", "Eventos", "Sitio y seguridad", "Admin", portfolioGroup]
        var order: [String] = []
        var groups: [String: [WebModule]] = [:]
        // Ronda 8 (defecto 7): «Nuevo evento» (el «+» de Eventos) y «Pasados» (un segmento de Eventos) no son mosaicos: «Sin repetir lo
        // que ya está en la barra» (maqueta aprobada).
        for module in sections.flatMap(\.modules)
            where !tabBarPaths.contains(module.path) && !module.path.hasPrefix("/events/new") && !module.path.contains("scope=past") {
            let group = regroup[module.path] ?? module.group
            if groups[group] == nil { order.append(group) }
            groups[group, default: []].append(module)
        }
        let sorted = order.enumerated().sorted { a, b in
            let ra = rank.firstIndex(of: a.element) ?? (rank.count + a.offset)
            let rb = rank.firstIndex(of: b.element) ?? (rank.count + b.offset)
            return ra < rb
        }.map(\.element)
        return sorted.map { WebModuleSection(group: $0, modules: groups[$0] ?? []) }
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

    /// Minuta del 09-12-2026 (Arturo): fuera del menú, como en la web (`retired` de `NAV_ITEMS`). Las pantallas y sus
    /// datos siguen; cada evento lleva sus órdenes, su campaña y sus addendums.
    static let retired: Set<String> = [
        "/purchase-orders", "/campaigns", "/ticketing", "/webhooks", "/digests", "/finance", "/advances", "/vendor",
        // Adam (12-12-2026): «literal eliminaras muchos módulos». Notificaciones ya es «Ajustes de avisos» de la app.
        "/hospitality", "/transport", "/catering", "/press", "/arts", "/pendones", "/risk", "/maintenance",
        "/settings", "/checklists", "/studio/practicantes",
    ]

    private static func canSee(_ module: WebModule, access: WebAccess, entity: String) -> Bool {
        if retired.contains(module.path) { return false }
        let role = access.roleKey
        let isTop = role == "super_admin" || role == "dir_general"
        if !module.entities.isEmpty && !module.entities.contains(entity) { return false }
        if module.path == "/administracion" && !Rbac.canSeeAdministracion(role) { return false }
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
    /// Revisión 05-12-2026 (maqueta aprobada): ÚNICO mapa de color por módulo; `color(for:)` y `ModuleStyle` salen de aquí.
    static func hex(for path: String) -> UInt32 {
        if path.hasPrefix("/events/new") { return 0x5E35B1 }
        if path.contains("scope=past") { return 0xAB47BC }
        if path.hasPrefix("/studio/practicantes") { return 0x00796B }
        let key = path.dropFirst().split(separator: "/").first.map { String($0.split(separator: "?").first ?? "") } ?? ""
        switch key {
        case "dashboard": return 0x1A73E8
        case "administracion", "finanzas": return 0x1E8E3E
        case "finance": return 0x1E8E3E
        // Ronda 13 (defecto 7): Anticipos era #2E7D32, casi el verde de Finanzas (#1E8E3E; 9.5 de distancia CIELAB, en la misma tarjeta
        // «Dinero»). Pasaba a un verde bosque propio (#12541F, blanco 9:1). Sus avisos, su fila de Inicio y sus referencias del chat
        // usan este mismo color (`/advances`). Ronda 14: ahora #157548 (ver abajo).
        // Ronda 14 (defecto 3): #12541F (L 20 %, el mosaico más oscuro de Todo, casi negro junto a Finanzas) sube a un esmeralda
        // #157548 (H 152°, S 70 %, L 27 %): 21 de distancia CIELAB a Finanzas (#1E8E3E, H 137°), 31 al olivo de Valeria y 21 al verde
        // azulado de Chat; blanco 5.7:1 (el ícono pide 3:1). Android (`MoreScreen.kt`): «advances» y sus avisos/filas → #157548.
        case "advances": return 0x157548
        case "tasks": return 0xC2510A
        // Ronda 8 (defecto 7): Plantillas en pizarra (antes el mismo morado que Campañas).
        // Ronda 14 (defecto 3): #455A64 (S 18 %) era casi la pizarra de Mateo (#4A5F6B) y de Auditoría. Pasa a un petróleo
        // #2F6B7C (H 193°, S 45 %, L 34 %; blanco 6:1), a 30 de distancia CIELAB del azul de Mateo (#1D65A5). Android: «checklists»
        // → #2F6B7C. Auditoría (`audit`) conserva #455A64.
        case "checklists": return 0x2F6B7C
        case "digests": return 0x546E7A
        case "risk": return 0xBF360C
        case "calendar": return 0xD93025
        case "chat": return 0x00897B
        case "ubicacion": return 0x00838F
        case "vendor": return 0x00838F
        case "events": return 0x8E24AA
        case "webhooks": return 0x6A1B9A
        case "arts": return 0x8E24AA
        case "purchase-orders": return 0xC2185B
        case "organizations": return 0xAD1457
        case "campaigns": return 0x6A1B9A
        case "press": return 0xC2185B
        case "testigos": return 0xAD1457
        case "ticketing": return 0x5E35B1
        // Ronda 9 (defecto 11): Hospedaje en cian; con Boletera (violeta) y Seguridad (índigo) eran tres tonos casi iguales.
        // Ronda 11 (defecto 13): el cian (#00838F) era primo del verde azulado de Chat (#00897B); Hospedaje pasa a un café propio
        // (#8B5E3C, ningún otro módulo es café). Android (`MoreScreen.kt`) tiene hoy #4527A0: igualarlo a #8B5E3C.
        case "hospitality": return 0x8B5E3C
        case "studio": return 0x00838F
        case "transport": return 0x006064
        case "site": return 0x0B57D0
        case "users": return 0x5C4DB1
        // Carpetas en el azul de la maqueta (antes un morado más entre cinco).
        // Ronda 11 (defecto 13): ese azul se confundía con el de Sitio web a tamaño de ícono; Carpetas pasa a un dorado (#9A7B00,
        // el color de carpeta de siempre; el gris azulado #546E7A de la revisión chocaba con Plantillas, #455A64, en la misma
        // tarjeta). Android (`MoreScreen.kt`) tiene hoy #0277BD: igualarlo a #9A7B00.
        case "folders": return 0x9A7B00
        case "security": return 0x3949AB
        case "pendones": return 0xC62828
        case "notifications": return 0xC62828
        case "catering": return 0xE8710A
        case "audit": return 0x455A64
        case "settings": return 0x546E7A
        case "maintenance": return 0x546E7A
        default: return 0x546E7A
        }
    }

    static func color(for path: String) -> Color { Color(hex: hex(for: path)) }
}


/// Rejilla de módulos como la pantalla de inicio del teléfono (`ModuleLauncher.tsx`): cuadro de color de 54 con ícono
/// blanco, nombre abajo y su número en rojo (`badges`: por ruta del módulo, p. ej. las órdenes por autorizar). La usan
/// «Todo» e Inicio; cada módulo abre su pantalla nativa si la hay.
struct ModuleLauncherGrid: View {
    let modules: [WebModule]
    var chatUnread: Int = 0
    var badges: [String: Int] = [:]

    @EnvironmentObject private var router: AppRouter

    private static let shortLabel = [
        "Órdenes de compra": "Órdenes",
        "Eventos pasados": "Pasados",
        "Ver sitio Arta": "Sitio web",
        "Studio web": "Studio",
        "Carpetas generales": "Carpetas",
    ]

    @Environment(\.dynamicTypeSize) private var typeSize
    /// Ronda 8 (defecto 19): el ícono y su recuadro crecen con la letra (hasta 1.6x) en vez de quedarse en 54 pt junto a texto de 40.
    @ScaledMetric(relativeTo: .body) private var iconScale: CGFloat = 1
    private var glyphScale: CGFloat { min(iconScale, 1.6) }

    /// Columnas según la letra: con Dynamic Type grande ya no caben 4 etiquetas sin partir palabras («Finan-zas»,
    /// «Antici-pos»): 3 desde XL, 2 en accesibilidad 1-2 y una lista de ícono + texto desde accesibilidad 3.
    private var columnCount: Int {
        if typeSize >= .accessibility3 { return 1 }
        if typeSize.isAccessibilitySize { return max(min(modules.count, 2), 1) }
        if typeSize >= .xLarge { return max(min(modules.count, modules.count == 4 ? 2 : 3), 1) }
        // La ronda 9 (defecto 11) repartía tantas columnas como módulos (hasta 4) para no dejar huecos a la derecha de la tarjeta.
        // Ronda 12 (defecto 7): así Dinero (3 columnas), Eventos (4) y «Sitio y seguridad» (2) tenían mallas distintas y ningún
        // mosaico caía bajo otro (centros a 90/220/350, 73/171/269/367 y 122/317 pt). Como en la maqueta aprobada, siempre 4
        // columnas con los mosaicos alineados a la izquierda: Finanzas, Calendario y Ubicación quedan en una misma columna, y la
        // fila de abajo de Eventos (Plantillas, Hospedaje) en las dos primeras.
        return 4
    }

    var body: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: columnCount == 1 ? 0 : 6), count: columnCount),
                  spacing: columnCount == 1 ? 6 : 14) {
            ForEach(modules) { module in
                Button {
                    Haptics.tap()
                    router.follow(PanelLink.target(path: module.path))
                } label: {
                    tile(module)
                }
                .buttonStyle(ArtaPressStyle(scale: 0.96))
                .accessibilityLabel(accessibilityText(module))
            }
        }
    }

    private func count(for module: WebModule) -> Int {
        module.path == "/chat" ? chatUnread : (badges[module.path] ?? 0)
    }

    private func accessibilityText(_ module: WebModule) -> String {
        let n = count(for: module)
        return n > 0 ? "\(module.label), \(n) pendientes" : module.label
    }

    private func tile(_ module: WebModule) -> some View {
        let color = ModuleTint.color(for: module.path)
        let n = count(for: module)
        let icon = Image(systemName: module.icon)
            .font(.system(size: 25 * glyphScale, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: 54 * glyphScale, height: 54 * glyphScale)
            .background {
                ZStack {
                    color
                    LinearGradient(colors: [Color.white.opacity(0.08), .clear], startPoint: .top, endPoint: .bottom)
                }
                .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
            }
            .overlay(alignment: .topTrailing) {
                if n > 0 { ArtaBadge(count: n).offset(x: 8, y: -6) }
            }
        let label = Self.shortLabel[module.label] ?? module.label
        return Group {
            if columnCount == 1 {
                // Lista de ícono + texto: la etiqueta ocupa el ancho, sin partir palabras.
                // 22 pt entre el ícono y el nombre: la insignia (a 8 pt fuera del ícono) ya no se monta sobre la primera letra.
                HStack(spacing: 22) {
                    icon
                    Text(label)
                        .font(.arta(12, .medium))
                        .foregroundStyle(ArtaColor.text)
                        .multilineTextAlignment(.leading)
                        .lineLimit(2)
                        .minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .frame(minHeight: 54 * glyphScale)
                .padding(.horizontal, 6)
            } else {
                VStack(spacing: 6) {
                    icon
                    Text(label)
                        .font(.arta(12, .medium))
                        .foregroundStyle(ArtaColor.text)
                        .multilineTextAlignment(.center)
                        .lineLimit(2)
                        .minimumScaleFactor(0.75)
                        .allowsTightening(true)
                        .frame(maxWidth: .infinity)
                }
                .frame(maxWidth: .infinity)
            }
        }
        .contentShape(Rectangle())
    }
}

/// Los módulos de todos los días en Inicio, debajo del evento que sigue: en su tarjeta y solo los que NO están en la barra.
struct HomeLauncher: View {
    let user: UserDto
    var chatUnread: Int = 0
    var badges: [String: Int] = [:]

    @EnvironmentObject private var activeEntity: ActiveEntity
    @State private var access: WebAccess

    init(user: UserDto, chatUnread: Int = 0, badges: [String: Int] = [:]) {
        self.user = user
        self.chatUnread = chatUnread
        self.badges = badges
        _access = State(initialValue: WebAccess(roleKey: user.roleKey ?? "", permissions: [], entities: []))
    }

    var body: some View {
        let modules = WebModule.launcher(for: access, entity: activeEntity.current.rawValue)
        Group {
            if !modules.isEmpty {
                ModuleLauncherGrid(modules: modules, chatUnread: chatUnread, badges: badges)
                    .padding(.vertical, 14)
                    .padding(.horizontal, 8)
                    .moduleCard()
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
