import SwiftUI

/// Pantalla de inicio según la propuesta aprobada (docs/diseno/SISTEMA-VISUAL.md): marca y
/// chip de la entidad, fecha y saludo, dos cifras, «Hoy» como línea de tiempo cuando hay
/// evento, lo que espera mi visto bueno con su estado (lleno = requiere acción, borde =
/// informativo), mis pendientes, accesos y la semana. Todo de la entidad activa (el chip la
/// muestra y, a los híbridos, la cambia). Solo usa lo que ya se cargaba: sin rutas nuevas.
struct InicioView: View {
    let user: UserDto
    var chatUnread: Int = 0
    /// Globo de la campana (lo cuenta `HomeView`): en Inicio la campana va en el encabezado, junto al chip.
    var noticeUnread: Int = 0

    @EnvironmentObject private var router: AppRouter
    @EnvironmentObject private var activeEntity: ActiveEntity
    @ObservedObject private var location = LocationTracker.shared
    @State private var profile: ModulesProfile?
    @State private var myTasks: [ArtaTask] = []
    /// Eventos activos de la entidad (la semana y el próximo show salen de aquí).
    @State private var activeEvents: [ArtaEvent] = []
    @State private var approvalTasks: [ArtaTask] = []
    @State private var approvalOrders: [PurchaseOrderRow] = []
    @State private var approvalAdvances: [AdvanceRow] = []
    /// Hoy es día de cobro (`GET purchase-orders/window`): las autorizadas dicen «Pagar»; si no, «Por pagar».
    @State private var canPayNow = false
    /// El resumen del Inicio web (`analytics/overview`): héroe, «Te toca a ti» y lo comprometido.
    @State private var overview: HomeOverview?
    @State private var loading = true
    @State private var loaded = false
    @State private var error: String?
    @State private var refreshError: String?
    @State private var showNewTask = false
    /// Para volver a contar al regresar a la pantalla (se aprobó algo, se cerró una tarea).
    @State private var lastLoadedAt = Date.distantPast
    @ScaledMetric(relativeTo: .largeTitle) private var greetingSize: CGFloat = 30
    @ScaledMetric(relativeTo: .title) private var figureSize: CGFloat = 28

    private var isLight: Bool { activeEntity.current == .arta }

    private var firstName: String {
        let full = (profile?.fullName ?? user.fullName ?? "").moduleTrimmed
        return full.split(separator: " ").first.map(String.init) ?? ""
    }

    private var openTasks: [ArtaTask] { myTasks.filter { !$0.isDone } }

    private var dueTasks: [ArtaTask] {
        let buckets: [DueBucket] = [.overdue, .today]
        return openTasks
            .filter { buckets.contains(DueBucket.of($0)) }
            .sorted { (MDate.dueDay($0.dueAt) ?? .distantFuture) < (MDate.dueDay($1.dueAt) ?? .distantFuture) }
    }

    private var overdueCount: Int { openTasks.filter { DueBucket.of($0) == .overdue }.count }
    private var dueTodayCount: Int { openTasks.filter { DueBucket.of($0) == .today }.count }

    private var taskApprovals: Int { approvalTasks.count }
    private var poApprovals: Int { approvalOrders.count }
    private var advanceApprovals: Int { approvalAdvances.count }
    private var totalApprovals: Int { taskApprovals + poApprovals + advanceApprovals }

    private var showsApprovals: Bool {
        profile?.canAuthorizePO == true || profile?.canMarkPaid == true || profile?.isDirection == true
            || taskApprovals > 0 || advanceApprovals > 0
    }

    /// Mismo candado que la pestaña del evento (`canSeeModule`), en el negocio activo.
    private var seesPurchaseOrders: Bool {
        profile?.sees(.po, in: activeEntity.current.rawValue) == true
    }

    /// Calendario de shows: también el practicante, en solo lectura. Sin perfil todavía, a la vista.
    private var seesCalendar: Bool {
        guard let profile else { return true }
        return Rbac.canSeeEventCalendar(profile.entities ?? [], profile.role, activeEntity.current.rawValue)
    }

    private var upcoming: [ArtaEvent] { Self.nextSevenDays(activeEvents) }

    var body: some View {
        Group {
            if !loaded && loading {
                ModuleSkeletonList(rows: 5)
            } else if !loaded, let error {
                ModuleErrorView(message: error) {
                    Task { await load(showSkeleton: true) }
                }
            } else {
                content
            }
        }
        .artaScreenBackground()
        .navigationTitle("Inicio")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            // La marca y el chip van en el encabezado de la pantalla, no en la barra.
            ToolbarItem(placement: .principal) {
                Color.clear.frame(width: 1, height: 1).accessibilityHidden(true)
            }
        }
        .task {
            if !loaded || Date().timeIntervalSince(lastLoadedAt) > 5 { await load() }
        }
        .sheet(isPresented: $showNewTask) {
            TaskFormSheet(mode: .create(eventId: nil)) { _ in
                Task { await load() }
            }
        }
    }

    // MARK: Contenido

    private var content: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: ArtaSpace.m) {
                header
                    .padding(.bottom, ArtaSpace.xs)
                // Como el Inicio del panel en el teléfono: tinta con el show que sigue, «Te toca a ti» y lo comprometido.
                hero
                // Los módulos a un toque, con su color y su número (04-12-2026), como Inicio de la web.
                HomeLauncher(user: user, chatUnread: chatUnread)
                if let problem = location.problem {
                    LocationNoticeRow(problem: problem)
                }
                if let refreshError {
                    InlineErrorRow(message: refreshError) {
                        Task { await load() }
                    }
                }
                HomeTurnsCard(turns: turns)
                if let overview, seesPurchaseOrders {
                    HomeCommittedCard(overview: overview) { router.open(AppRoute.approvals()) }
                }
                if !timeline.isEmpty { todayCard }
                tasksCard
                eventsCard
                if EntityContext.entity == .arta {
                    CarteleraStrip()
                        .padding(.top, ArtaSpace.s)
                }
            }
            .padding(.horizontal, ArtaLayout.gutter)
            // La barra de navegación queda vacía (la marca va aquí): el encabezado sube a su altura.
            .padding(.top, -24)
            .padding(.bottom, ArtaSpace.l)
        }
        .refreshable { await load() }
        // El final (Próximos 7 días) ya no asoma cortado detrás de la barra de pestañas.
        .artaTabBarScrim()
    }

    // MARK: Mosaico de arriba (igual que la web)

    private var heroShow: HomeOverview.OverviewEvent? {
        guard profile?.activeEventEntity != nil, let overview else { return nil }
        let cutoff = Date().addingTimeInterval(-4 * 3600)
        return ((overview.upcoming ?? []) + (overview.eventHealth ?? []))
            .first { parseDate($0.startsAt).map { $0 >= cutoff } ?? false }
    }

    private var hero: some View {
        let none = (overview?.upcoming ?? []).isEmpty && (overview?.eventHealth ?? []).isEmpty
        return HomeHero(
            firstName: firstName,
            show: heroShow,
            emptyTitle: none ? "Aún no hay eventos" : "Sin eventos cerca",
            emptyText: none ? "Crea el primer evento: aquí verás cuál sigue y cómo van sus formatos." : "No hay eventos en los próximos 14 días.",
            emptyAction: profile?.activeEventEntity != nil ? (label: "Ver eventos", run: { router.open(AppRoute.events()) }) : nil,
            onOpen: { router.open(AppRoute.event($0)) }
        )
    }

    private var turns: [HomeTurn] {
        let entity = profile?.activeEventEntity
        return HomeTurns.build(
            overview: overview,
            advances: approvalAdvances,
            deliveries: approvalTasks.count,
            canAuthorize: entity.map { profile?.authorizesPO(entity: $0) == true } ?? false,
            canPay: profile?.canMarkPaid == true,
            approvesMoney: profile?.canAuthorizePO == true || profile?.canMarkPaid == true,
            router: router
        )
    }

    // MARK: Encabezado y saludo

    private var header: some View {
        HStack(alignment: .center) {
            brandMark
            Spacer(minLength: 12)
            EntityChip()
            NoticesBellButton(unread: noticeUnread)
                .padding(.trailing, -10)
        }
    }

    /// ARTA: el logotipo real (tinta). Auditorio: «EXPLANADA» en plata.
    @ViewBuilder
    private var brandMark: some View {
        if isLight {
            Image("ArtaWordmark")
                .resizable()
                .renderingMode(.template)
                .scaledToFit()
                .frame(height: 25)
                .foregroundStyle(ArtaColor.text)
                .accessibilityLabel("Arta Producciones")
        } else {
            Text("EXPLANADA")
                .font(.system(size: 20, weight: .bold))
                .tracking(1.2)
                .foregroundStyle(ArtaColor.text)
                .accessibilityLabel("Auditorio Explanada")
        }
    }

    private var greeting: some View {
        VStack(alignment: .leading, spacing: 4) {
            CapLabel(MDate.todayTitle())
            Text(greetingText)
                .tracking(-0.6)
                .foregroundStyle(ArtaColor.text)
                .lineLimit(2)
                .minimumScaleFactor(0.8)
                .accessibilityIdentifier("inicio-greeting")
        }
    }

    /// «Hola, **José Luis**»: ligero con el nombre en 600.
    private var greetingText: AttributedString {
        var hello = AttributedString(firstName.isEmpty ? "Hola" : "Hola, ")
        hello.font = ArtaFont.display(greetingSize, weight: .semibold)
        guard !firstName.isEmpty else { return hello }
        var name = AttributedString(firstName)
        name.font = ArtaFont.display(greetingSize, weight: .semibold)
        return hello + name
    }

    // MARK: Cifras

    /// ARTA: por aprobar (o el próximo evento) y lo que vence hoy. Auditorio: el próximo show
    /// y lo que espera aprobación (o lo que vence hoy).
    private var kpiRow: some View {
        HStack(alignment: .top, spacing: 12) {
            if isLight {
                if showsApprovals { approvalsKPI } else { nextEventKPI }
                dueKPI
            } else {
                nextEventKPI
                if showsApprovals { approvalsKPI } else { dueKPI }
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private var approvalsKPI: some View {
        var parts: [String] = []
        if poApprovals > 0 { parts.append("\(poApprovals) OC") }
        if advanceApprovals > 0 { parts.append(advanceApprovals == 1 ? "1 anticipo" : "\(advanceApprovals) anticipos") }
        if taskApprovals > 0 { parts.append(taskApprovals == 1 ? "1 entrega" : "\(taskApprovals) entregas") }
        return kpi(
            "Por aprobar",
            value: "\(totalApprovals)",
            detail: parts.isEmpty ? "Nada pendiente" : parts.joined(separator: " · "),
            id: "inicio-kpi-approvals"
        ) {
            router.open(AppRoute.approvals())
        }
    }

    private var dueKPI: some View {
        let open = openTasks.count
        var detail = open == 0 ? "Sin pendientes" : "de \(open) abiertas"
        if overdueCount > 0 { detail = (overdueCount == 1 ? "1 vencida" : "\(overdueCount) vencidas") + " · " + detail }
        return kpi("Vencen hoy", value: "\(dueTodayCount)", detail: detail, id: "inicio-kpi-due") {
            // Con vencidas, Tareas abre en «Vencidas»; si no, en «Pendientes» (Hoy va arriba).
            router.openTasks(filter: overdueCount > 0 ? .overdue : .open)
        }
    }

    private var nextEventKPI: some View {
        let label = isLight ? "Próximo evento" : "Próximo show"
        guard let event = nextEvent, let start = parseDate(event.startsAt) else {
            // Sin fecha próxima, la palabra va en el lugar de la cifra (nunca una raya suelta).
            return kpi(label, value: "Sin fechas", detail: "Nada próximo en el calendario", quiet: true, id: "inicio-kpi-next") {
                openCalendar()
            }
        }
        let now = Date()
        let end = parseDate(event.endsAt) ?? start
        let days = MDate.daysFromToday(start)
        let value: String
        if start <= now && now <= end {
            value = "En curso"
        } else if days <= 0 {
            value = "Hoy"
        } else if days == 1 {
            value = "Mañana"
        } else {
            value = "\(days) días"
        }
        let who = (event.artist?.moduleTrimmed).flatMap { $0.isEmpty ? nil : $0 } ?? event.name
        return kpi(label, value: value, detail: who + " · " + MDate.dayMonthText(start), silver: true, id: "inicio-kpi-next") {
            router.open(AppRoute.event(event.id))
        }
    }

    /// Tarjeta de cifra: etiqueta, cifra ligera tabular y detalle en terciario.
    private func kpi(
        _ label: String,
        value: String,
        detail: String?,
        silver: Bool = false,
        quiet: Bool = false,
        id: String,
        action: @escaping () -> Void
    ) -> some View {
        Button {
            Haptics.tap()
            action()
        } label: {
            VStack(alignment: .leading, spacing: 6) {
                CapLabel(label)
                Text(value)
                    .font(ArtaFont.figure(figureSize))
                    .tracking(-0.8)
                    .foregroundStyle(quiet ? AnyShapeStyle(ArtaColor.muted) : (silver ? ArtaColor.figureStyle : AnyShapeStyle(ArtaColor.text)))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                if let detail {
                    Text(detail)
                        .font(.caption)
                        .monospacedDigit()
                        .foregroundStyle(ArtaColor.tertiary)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .artaCard(padding: ArtaSpace.l)
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle())
        .accessibilityIdentifier(id)
    }

    // MARK: Hoy

    private struct TimelineItem: Identifiable {
        let id: String
        let time: Date?
        let title: String
        let detail: String?
        /// Relleno = ya empezó o en curso; contorno = pendiente.
        let active: Bool
        let route: AppRoute
    }

    /// Eventos que ocupan el día de hoy (empiezan hoy o siguen en curso).
    private var todayEvents: [ArtaEvent] {
        activeEvents
            .filter { event in
                guard let start = parseDate(event.startsAt) else { return false }
                let end = parseDate(event.endsAt) ?? start
                return MDate.daysFromToday(start) <= 0 && MDate.daysFromToday(end) >= 0
            }
            .sorted { (parseDate($0.startsAt) ?? .distantFuture) < (parseDate($1.startsAt) ?? .distantFuture) }
    }

    /// Solo si hay evento hoy: su inicio y su cierre, y mis tareas que vencen hoy a una hora.
    private var timeline: [TimelineItem] {
        let events = todayEvents
        guard !events.isEmpty else { return [] }
        let now = Date()
        var items: [TimelineItem] = []
        for event in events {
            guard let start = parseDate(event.startsAt) else { continue }
            let end = parseDate(event.endsAt)
            let running = start <= now && (end.map { now <= $0 } ?? false)
            var detail: [String] = []
            if let venue = event.venue?.moduleTrimmed, !venue.isEmpty { detail.append(venue) }
            if running { detail.append("en curso") }
            items.append(TimelineItem(
                id: "start-\(event.id)",
                time: MDate.daysFromToday(start) == 0 ? start : nil,
                title: event.name,
                detail: detail.isEmpty ? nil : detail.joined(separator: " · "),
                active: start <= now,
                route: .event(event.id)
            ))
            if let end, MDate.daysFromToday(end) == 0, end.timeIntervalSince(start) >= 60 {
                items.append(TimelineItem(
                    id: "end-\(event.id)",
                    time: end,
                    title: "Cierre",
                    detail: event.name,
                    active: end <= now,
                    route: .event(event.id)
                ))
            }
        }
        for task in openTasks where DueBucket.of(task) == .today && MDate.dueHasTime(task.dueAt) {
            guard let due = parseDate(task.dueAt) else { continue }
            items.append(TimelineItem(
                id: "task-\(task.id)",
                time: due,
                title: task.title,
                detail: task.event?.name ?? "Tarea",
                active: false,
                route: .task(task.id)
            ))
        }
        return items.sorted { ($0.time ?? .distantPast) < ($1.time ?? .distantPast) }
    }

    private var todayCard: some View {
        let items = timeline
        // Con un solo evento hoy su nombre ya va en la línea de tiempo: arriba, solo cuántos hay.
        return PanelCard(title: "Hoy", trailing: todayEvents.count == 1 ? nil : "\(todayEvents.count) eventos") {
            VStack(alignment: .leading, spacing: ArtaSpace.m) {
                ForEach(items) { item in
                    Button {
                        router.open(item.route)
                    } label: {
                        timelineRow(item)
                    }
                    .buttonStyle(ArtaPressStyle(scale: 0.99))
                    .accessibilityIdentifier("inicio-today-\(item.id)")
                }
            }
        }
    }

    private func timelineRow(_ item: TimelineItem) -> some View {
        HStack(alignment: .top, spacing: 10) {
            // Sin hora: un evento que empezó otro día y sigue hoy.
            Text(item.time.map(MDate.timeText) ?? "Hoy")
                .font(.caption.monospacedDigit())
                .foregroundStyle(ArtaColor.tertiary)
                .frame(width: 42, alignment: .leading)
                .padding(.top, 1)
            TimelineDot(active: item.active)
                .padding(.top, 4)
            VStack(alignment: .leading, spacing: 2) {
                Text(item.title)
                    .font(.subheadline)
                    .foregroundStyle(ArtaColor.text)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                if let detail = item.detail {
                    Text(detail)
                        .font(.caption)
                        .foregroundStyle(ArtaColor.tertiary)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
        }
        .contentShape(Rectangle())
    }

    // MARK: Aprobaciones

    private struct ApprovalItem: Identifiable {
        let id: String
        let title: String
        let detail: String
        let amount: String?
        let status: String
        let tone: PillTone
        let route: AppRoute
    }

    private var approvalItems: [ApprovalItem] {
        var out: [ApprovalItem] = []
        for order in approvalOrders {
            let rubro = order.rubro?.isEmpty == false ? " · " + POInfo.rubroLabel(order.rubro).lowercased() : ""
            out.append(ApprovalItem(
                id: "po-\(order.id)",
                title: "Orden de compra" + rubro,
                detail: Self.joined([order.vendorName, order.eventName]),
                amount: Money.mxn(order.amount?.value),
                // Por autorizar, o autorizada que me toca pagar («Pagar» solo en día de cobro, como Android).
                status: order.isPending ? "Autorizar" : (canPayNow ? "Pagar" : "Por pagar"),
                tone: order.isPending ? .warn : .info,
                route: .approvals(focus: order.id, web: "/purchase-orders?po=\(order.id)")
            ))
        }
        for advance in approvalAdvances {
            out.append(ApprovalItem(
                id: "adv-\(advance.id)",
                title: Self.advanceTitle(advance.label),
                detail: Self.joined([advance.uploadedBy?.name, advance.event?.name]),
                amount: Money.mxn(advance.amount?.value),
                status: advance.isPending ? "Revisar" : "Por pagar",
                tone: advance.isPending ? .warn : .info,
                route: .approvals(focus: advance.id, web: "/advances?advance=\(advance.id)")
            ))
        }
        for task in approvalTasks {
            // El título de la tarea manda (hasta dos renglones); el tipo y el evento, abajo.
            out.append(ApprovalItem(
                id: "task-\(task.id)",
                title: task.title,
                detail: Self.joined(["Entrega de tarea", task.event?.name]),
                amount: nil,
                status: "Revisar",
                tone: .warn,
                route: .task(task.id)
            ))
        }
        return out
    }

    private var approvalsCard: some View {
        let items = Array(approvalItems.prefix(4))
        return PanelCard(
            title: "Esperan tu visto bueno",
            trailing: "Ver todo",
            trailingId: "inicio-approvals-card",
            trailingAction: { router.open(AppRoute.approvals()) }
        ) {
            if items.isEmpty {
                Text("Nada espera tu visto bueno por ahora.")
                    .font(.subheadline)
                    .foregroundStyle(ArtaColor.muted)
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(items) { item in
                        if item.id != items.first?.id {
                            ArtaDivider()
                        }
                        Button {
                            router.open(item.route)
                        } label: {
                            approvalRow(item)
                        }
                        .buttonStyle(ArtaPressStyle(scale: 0.99))
                    }
                    if approvalItems.count > items.count {
                        Button {
                            router.open(AppRoute.approvals())
                        } label: {
                            Text("y \(approvalItems.count - items.count) más en Aprobaciones")
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(ArtaColor.accent)
                                .padding(.top, ArtaSpace.s)
                                .artaHitArea(dx: ArtaSpace.s, dy: ArtaSpace.m)
                        }
                        .buttonStyle(ArtaPressStyle(scale: 0.97))
                        .accessibilityIdentifier("inicio-approvals-more")
                    }
                }
                // Primera y última fila sin aire de más contra el título y el borde.
                .padding(.vertical, -ArtaSpace.s)
            }
        }
    }

    /// Texto a la izquierda en dos renglones si hace falta; monto arriba y estado abajo a la
    /// derecha, en su propia columna, para que ninguno le quite el ancho al otro.
    private func approvalRow(_ item: ApprovalItem) -> some View {
        HStack(alignment: .top, spacing: ArtaSpace.m) {
            VStack(alignment: .leading, spacing: 3) {
                Text(item.title)
                    .font(.subheadline)
                    .foregroundStyle(ArtaColor.text)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                if !item.detail.isEmpty {
                    Text(item.detail)
                        .font(.caption)
                        .foregroundStyle(ArtaColor.tertiary)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .layoutPriority(1)
            VStack(alignment: .trailing, spacing: 6) {
                if let amount = item.amount {
                    Text(amount)
                        .font(.subheadline.weight(.semibold))
                        .monospacedDigit()
                        .foregroundStyle(ArtaColor.text)
                        .lineLimit(1)
                        .fixedSize()
                }
                StatusPill(text: item.status, tone: item.tone)
            }
        }
        .padding(.vertical, ArtaSpace.m)
        .contentShape(Rectangle())
    }

    /// «Anticipo de hospedaje» tal cual (sin «Anticipo · Anticipo de…»); si la etiqueta no
    /// dice que es anticipo, se antepone.
    private static func advanceTitle(_ label: String?) -> String {
        let clean = label?.moduleTrimmed ?? ""
        guard !clean.isEmpty else { return "Anticipo" }
        let folded = clean.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "es_MX"))
        if folded.hasPrefix("anticipo") { return clean }
        return "Anticipo · " + clean
    }

    // MARK: Pendientes

    private var tasksCard: some View {
        PanelCard(title: "Para hoy", trailing: "Tareas", trailingId: "inicio-tasks-all", trailingAction: { router.select(.tareas) }) {
            if dueTasks.isEmpty {
                Label(openTasks.isEmpty
                      ? "Sin pendientes. Todo al día."
                      : "Nada vence hoy. Tienes \(pluralized(openTasks.count, "pendiente", "pendientes")) más adelante.",
                      systemImage: "checkmark.circle")
                    .font(.subheadline)
                    .foregroundStyle(ArtaColor.muted)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                let shown = Array(dueTasks.prefix(6))
                VStack(alignment: .leading, spacing: ArtaSpace.s) {
                    ForEach(shown) { task in
                        Button {
                            router.open(AppRoute.task(task.id))
                        } label: {
                            TaskRow(task: task)
                        }
                        .buttonStyle(ArtaPressStyle(scale: 0.99))
                        if task.id != shown.last?.id {
                            // Sangría hasta el texto (ícono 24 + 12), no de lado a lado.
                            ArtaDivider(leading: 36)
                        }
                    }
                    if dueTasks.count > shown.count {
                        Button {
                            router.select(.tareas)
                        } label: {
                            Text("Ver \(dueTasks.count - shown.count) más en Tareas")
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(ArtaColor.accent)
                                .artaHitArea(dx: ArtaSpace.s, dy: ArtaSpace.m)
                        }
                        .buttonStyle(ArtaPressStyle(scale: 0.97))
                    }
                }
            }
        }
    }

    // MARK: Accesos

    private struct Shortcut: Identifiable {
        let id: String
        let title: String
        let icon: String
        var badge = 0
        var primary = false
        let action: () -> Void
    }

    private var shortcutItems: [Shortcut] {
        var items: [Shortcut] = []
        // El API responde 403 a quien no crea tareas (carpetas, practicante, contenido y catering).
        if profile?.canCreateTasks != false {
            items.append(Shortcut(id: "inicio-new-task", title: "Nueva tarea", icon: "plus", primary: true) { showNewTask = true })
        }
        items.append(Shortcut(id: "inicio-my-tasks", title: "Mis tareas", icon: "checklist") { router.select(.tareas) })
        if showsApprovals {
            items.append(Shortcut(id: "inicio-approvals", title: "Aprobaciones", icon: "checkmark.seal", badge: totalApprovals) {
                router.open(AppRoute.approvals())
            })
        }
        if seesCalendar {
            items.append(Shortcut(id: "inicio-calendar", title: "Calendario", icon: "calendar") {
                openCalendar()
            })
        }
        if seesPurchaseOrders {
            items.append(Shortcut(id: "inicio-purchase-orders", title: "Órdenes de compra", icon: "doc.text") {
                router.open(AppRoute.web(path: "/purchase-orders", title: "Órdenes de compra"))
            })
        }
        // Como en Android: quien ve finanzas tiene los anticipos a un toque (solicitudes e historial, en la web).
        if profile?.seesFinance == true {
            items.append(Shortcut(id: "inicio-advances", title: "Anticipos", icon: "banknote") {
                router.open(AppRoute.web(path: "/advances", title: "Anticipos"))
            })
        }
        return items
    }

    /// El calendario nativo (Eventos en modo mes) para quien opera eventos; el practicante, que solo
    /// lee los shows, sigue en el calendario de la web.
    private func openCalendar() {
        if profile?.activeEventEntity != nil {
            router.open(AppRoute.events(calendar: true))
        } else {
            router.open(AppRoute.web(path: "/calendar", title: "Calendario"))
        }
    }

    /// Dos columnas con renglones del mismo alto; si sobra uno, ocupa el renglón completo
    /// (sin un mosaico huérfano a media pantalla).
    private var shortcuts: some View {
        let items = shortcutItems
        let rows = stride(from: 0, to: items.count, by: 2).map { Array(items[$0..<min($0 + 2, items.count)]) }
        return VStack(alignment: .leading, spacing: ArtaSpace.m) {
            CapLabel("Accesos")
                .padding(.leading, ArtaSpace.xs)
            VStack(spacing: ArtaSpace.m) {
                ForEach(rows, id: \.first?.id) { row in
                    HStack(spacing: ArtaSpace.m) {
                        ForEach(row) { item in tile(item) }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    /// `id`: identificador de accesibilidad (lo usan las pruebas de interfaz de las capturas).
    private func tile(_ item: Shortcut) -> some View {
        Button {
            Haptics.tap()
            item.action()
        } label: {
            HStack(spacing: ArtaSpace.s) {
                Image(systemName: item.icon)
                    .font(.system(size: 16, weight: item.primary ? .semibold : .regular))
                    .frame(width: 20)
                // Varias palabras: hasta dos renglones. Una sola («Aprobaciones»): se achica un
                // poco antes que partirla con guion.
                Text(item.title)
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(item.title.contains(" ") ? 2 : 1)
                    .minimumScaleFactor(0.75)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .layoutPriority(1)
                Spacer(minLength: 0)
                if item.badge > 0 { CountBadge(count: item.badge) }
            }
            .foregroundStyle(item.primary ? ArtaColor.onAccent : ArtaColor.text)
            .padding(.horizontal, 14)
            .padding(.vertical, 14)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .background {
                if item.primary {
                    RoundedRectangle(cornerRadius: ArtaRadius.card, style: .continuous).fill(ArtaColor.accentFill)
                } else {
                    ArtaCardBackground()
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle())
        .accessibilityIdentifier(item.id)
    }

    // MARK: Semana

    private var eventsCard: some View {
        PanelCard(
            title: "Próximos 7 días",
            trailing: "Calendario",
            trailingId: "inicio-events-calendar",
            trailingAction: { openCalendar() }
        ) {
            if upcoming.isEmpty {
                Label("Sin eventos esta semana.", systemImage: "calendar")
                    .font(.subheadline)
                    .foregroundStyle(ArtaColor.muted)
            } else {
                let rows = upcoming
                VStack(alignment: .leading, spacing: ArtaSpace.m) {
                    ForEach(rows) { event in
                        if event.id != rows.first?.id {
                            // Sangría hasta el texto (cuadro de fecha 46 + 12).
                            ArtaDivider(leading: 58)
                        }
                        Button {
                            router.open(AppRoute.event(event.id))
                        } label: {
                            EventRow(event: event)
                        }
                        .buttonStyle(ArtaPressStyle(scale: 0.99))
                        .accessibilityIdentifier("inicio-event-\(event.id)")
                    }
                }
            }
        }
    }

    // MARK: Datos

    private var nextEvent: ArtaEvent? {
        let now = Date()
        return activeEvents
            .filter { event in
                guard let start = parseDate(event.startsAt) else { return false }
                let end = parseDate(event.endsAt) ?? start
                return end >= now || MDate.daysFromToday(start) >= 0
            }
            .min { (parseDate($0.startsAt) ?? .distantFuture) < (parseDate($1.startsAt) ?? .distantFuture) }
    }

    private static func joined(_ parts: [String?]) -> String {
        parts.compactMap { $0?.moduleTrimmed }.filter { !$0.isEmpty }.joined(separator: " · ")
    }

    private func load(showSkeleton: Bool = false) async {
        if showSkeleton {
            loading = true
            error = nil
        }
        do {
            let me = try await ModulesProfileStore.shared.load(expectedUserId: user.id)
            profile = me
            let tasks = try await ApiClient.shared.myTasks()
            var events: [ArtaEvent] = []
            if let entity = me.activeEventEntity {
                events = try await ApiClient.shared.events(scope: "active", entity: entity)
            }
            myTasks = tasks
            activeEvents = events
            if let entity = me.activeEventEntity {
                // Si falla, el mosaico queda con lo último que se cargó (sin tumbar la pantalla).
                if let fresh = try? await ApiClient.shared.homeOverview(entity: entity) { overview = fresh }
            } else {
                overview = nil
            }
            await loadApprovals(me)
            loaded = true
            lastLoadedAt = Date()
            error = nil
            refreshError = nil
        } catch {
            if !error.isModuleCancellation {
                if loaded { refreshError = error.userMessage } else { self.error = error.userMessage }
            }
        }
        loading = false
    }

    /// Lo que espera mi visto bueno. Una lista que falla no tumba la pantalla.
    private func loadApprovals(_ me: ModulesProfile) async {
        var pending: [String: ArtaTask] = [:]
        if let requested = try? await ApiClient.shared.requestedTasks() {
            for task in requested where task.isPendingApproval { pending[task.id] = task }
        }
        if me.isDirection, let team = try? await ApiClient.shared.teamTasks(status: "PENDING_APPROVAL") {
            for task in team where task.isPendingApproval { pending[task.id] = task }
        }
        approvalTasks = pending.values.sorted { ($0.submittedAt ?? "") > ($1.submittedAt ?? "") }

        // Solo las órdenes de la entidad activa: por autorizar si autorizo, por pagar si marco pagado (como Android).
        // La lista y el día de cobro se piden a la vez: una sola espera.
        var orders: [PurchaseOrderRow] = []
        var payNow = false
        if let entity = me.activeEventEntity, me.authorizesPO(entity: entity) || me.canMarkPaid {
            async let fetchedRows = ApiClient.shared.purchaseOrders(entity: entity)
            async let windowOpen = ApiClient.shared.canPayPurchaseOrdersNow(canMarkPaid: me.canMarkPaid)
            let rows = (try? await fetchedRows) ?? []
            payNow = await windowOpen
            let authorizes = me.authorizesPO(entity: entity)
            orders = rows.filter { row in
                guard !row.isEventClosed else { return false }
                return (row.isPending && authorizes) || (row.isAwaitingPayment && me.canMarkPaid)
            }
        }
        approvalOrders = orders
        canPayNow = payNow

        // `GET finance/advances/pending`: lo que puedo aprobar o pagar. Si falla, cuenta 0 sin tumbar la pantalla.
        let advances = (try? await ApiClient.shared.pendingAdvances()) ?? []
        approvalAdvances = advances.filter { $0.isPending || $0.isApproved }
    }

    /// En curso o que empiezan entre hoy y dentro de 7 días.
    private static func nextSevenDays(_ events: [ArtaEvent]) -> [ArtaEvent] {
        events
            .filter { event in
                guard let start = parseDate(event.startsAt) else { return false }
                let startDay = MDate.daysFromToday(start)
                if (0...7).contains(startDay) { return true }
                if startDay < 0, let end = parseDate(event.endsAt) { return MDate.daysFromToday(end) >= 0 }
                return false
            }
            .sorted { (parseDate($0.startsAt) ?? .distantFuture) < (parseDate($1.startsAt) ?? .distantFuture) }
    }
}

/// Punto de la línea de tiempo: relleno = hecho o en curso; contorno = pendiente.
/// Relleno y contorno en el azul del sistema.
struct TimelineDot: View {
    let active: Bool

    var body: some View {
        Circle()
            .fill(active ? ArtaColor.accentFill : AnyShapeStyle(ArtaColor.bg))
            .overlay(Circle().strokeBorder(ArtaColor.accent, lineWidth: 2))
            .frame(width: 9, height: 9)
    }
}
