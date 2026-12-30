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
    @Environment(\.artaTabActive) private var tabActive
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
    /// «Ver» de una orden de compra (detalle de solo lectura).
    @State private var viewingOrder: PurchaseOrderRow?
    /// La lupa de arriba: busca entre los eventos y las tareas que esta pantalla ya cargó.
    @State private var showSearch = false
    /// Para volver a contar al regresar a la pantalla (se aprobó algo, se cerró una tarea).
    @State private var lastLoadedAt = Date.distantPast
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @ScaledMetric(relativeTo: .largeTitle) private var greetingSize: CGFloat = 32
    @ScaledMetric(relativeTo: .title) private var figureSize: CGFloat = 28

    private var isLight: Bool { activeEntity.current == .arta }

    /// Crear evento: `event.create` y poder editar la información del evento en la entidad activa (igual que la web).
    private var canCreateEvents: Bool {
        guard let profile else { return false }
        let entity = activeEntity.current.rawValue
        return Rbac.hasPermission(profile.role, profile.permissions, "event.create")
            && Rbac.canEditEventInfo(profile.access, entity)
            && Rbac.canAccessEventOps(profile.entities ?? [], profile.role, entity)
    }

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

    // MARK: Cuerpo (revisión 05-12-2026, maqueta aprobada)

    // Inicio abre con lo que te toca (cada pendiente con sus botones en la misma tarjeta), el evento que sigue con su
    // póster y, abajo, solo los módulos que NO están en la barra de pestañas. Todo sale de lo que esta pantalla ya cargaba.

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: ArtaSpace.m) {
                topBar
                greetingBlock
                bodyContent
            }
            .padding(.horizontal, ArtaLayout.gutter)
            .padding(.bottom, ArtaSpace.l)
        }
        .refreshable { await load() }
        // El final ya no asoma cortado detrás de la barra de pestañas flotante.
        .artaTabBarScrim()
        .artaScreenBackground()
        // El título queda para el botón «atrás» de lo que se abre encima; el encabezado es propio.
        .navigationTitle("Inicio")
        .toolbar(.hidden, for: .navigationBar)
        .task(id: tabActive) {
            guard tabActive else { return }
            if !loaded || Date().timeIntervalSince(lastLoadedAt) > 5 { await load() }
        }
        .sheet(isPresented: $showNewTask) {
            TaskFormSheet(mode: .create(eventId: nil)) { _ in
                Task { await load() }
            }
        }
        .sheet(isPresented: $showSearch) {
            InicioSearchSheet(events: activeEvents, tasks: myTasks) { route in
                showSearch = false
                router.open(route)
            }
        }
        // «Ver» de una orden de compra: su detalle, solo para leer (la decisión va por «Autorizar»).
        .sheet(item: $viewingOrder) { row in
            PurchaseOrderSheet(
                row: row,
                canDecide: false,
                onDecided: { _ in Task { await load() } },
                onOpen: { route in
                    viewingOrder = nil
                    router.open(route)
                }
            )
        }
    }

    @ViewBuilder
    private var bodyContent: some View {
        if !loaded && loading {
            ArtaSkeletonRows(rows: 3)
        } else if !loaded, let error {
            ModuleErrorView(message: error, module: ModuleTint.style(tab: .inicio)) {
                Task { await load(showSkeleton: true) }
            }
            .frame(minHeight: 360)
        } else {
            if let problem = location.problem {
                LocationNoticeRow(problem: problem)
            }
            if let refreshError {
                InlineErrorRow(message: refreshError) {
                    Task { await load() }
                }
            }
            // Minuta del 09-12-2026 (Arturo): solo tres accesos, como la web. Lo que espera a dirección (OC por autorizar)
            // le llega por la campana y por push; el tablero anterior queda en el historial de Git.
            InicioAccesos(canCreate: canCreateEvents, isArta: isLight, canSeeMoney: profile?.canSeeAdministracion == true)
        }
    }

    /// La marca, el chip de entidad (solo híbridos cambian) y la campana. Misma altura que el resto de las pestañas.
    private var topBar: some View {
        HStack(spacing: ArtaSpace.s) {
            brandMark
            Spacer(minLength: 12)
            ArtaRoundButton(systemImage: "magnifyingglass", label: "Buscar", identifier: "inicio-search") {
                showSearch = true
            }
            NoticesBellButton(unread: noticeUnread)
        }
        .frame(minHeight: 44)
    }

    /// «Buenos días, Daniela»: con espacio duro entre «Buenos» y «días» el renglón parte antes del nombre, no después de «Buenos»
    /// (ronda 8, defecto 17).
    private var greetingTitle: String {
        let greeting = HomeText.greeting().replacingOccurrences(of: " ", with: "\u{00A0}")
        return firstName.isEmpty ? greeting : "\(greeting), \(firstName)"
    }

    /// Lo que espera una decisión: cada orden, anticipo o entrega por aprobar y cada tarea que vence hoy o ya venció. Ronda 9
    /// (defecto 7): «Pagar» una orden ya autorizada es un trámite, no una decisión; se cuenta aparte («· 1 por pagar»), así el
    /// subtítulo, las filas de «Te toca a ti» y «Ver las 4» dicen lo mismo.
    private var payCount: Int { approvalItems.filter { Self.isPayItem($0) }.count }
    private var waitingCount: Int { max(turnRows.count - payCount, 0) }

    /// La fecha, sola en su renglón: «sábado 5 de diciembre».
    private var greetingDate: String { HomeText.longDate() }

    /// Segundo renglón del saludo (ronda 11, defecto 4): «3 cosas esperan tu decisión · 1 por pagar». Antes era una sola cadena con
    /// la fecha y partía «· 1 / por pagar» (el número separado de su sustantivo). Ahora son dos renglones deliberados; las cifras
    /// van pegadas a su palabra (espacio duro) y el «·» pegado a la idea de antes, así que si hace falta partir, parte entre las
    /// dos ideas («… decisión ·» / «1 por pagar») y nunca dentro de «1 por pagar». Nil mientras carga: no se anuncia lo que no se sabe.
    private var greetingStatus: String? {
        guard loaded else { return nil }
        let nbsp: String = "\u{00A0}"
        let pay: String? = payCount > 0 ? "\(payCount)\(nbsp)por\(nbsp)pagar" : nil
        let waiting: String
        switch waitingCount {
        case 0: return pay ?? "todo al día"
        case 1: waiting = "1\(nbsp)cosa espera tu decisión"
        default: waiting = "\(waitingCount)\(nbsp)cosas esperan tu decisión"
        }
        guard let pay else { return waiting }
        return waiting + nbsp + "· " + pay
    }

    private var greetingBlock: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(greetingTitle)
                .font(.system(size: greetingSize, weight: .bold))
                .tracking(-0.8)
                .foregroundStyle(ArtaColor.text)
                .lineLimit(2)
                .minimumScaleFactor(0.7)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier("inicio-greeting")
            Text(greetingDate)
                .font(.arta(15, .regular))
                .foregroundStyle(ArtaColor.muted)
                .fixedSize(horizontal: false, vertical: true)
            if let status = greetingStatus {
                Text(status)
                    .font(.arta(15, .regular))
                    .foregroundStyle(ArtaColor.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("inicio-greeting-status")
            }
        }
        // Mismo alto de título que las demás pestañas: allá hay una rayita de color entre la barra y el título.
        .padding(.top, 14)
        .padding(.bottom, 2)
    }

    // MARK: Te toca a ti

    /// Una fila de la tarjeta: un pendiente de decisión, una tarea que vence o un renglón resumen de la web.
    private enum TurnRow: Identifiable {
        case approval(ApprovalItem)
        case due(ArtaTask)
        case extra(HomeTurn)

        var id: String {
            switch self {
            case .approval(let item): return "a-" + item.id
            case .due(let task): return "d-" + task.id
            case .extra(let turn): return "x-" + turn.id
            }
        }
    }

    /// Todo lo que cuenta la tarjeta (ronda 5, 05-12-2026): el subtítulo «N cosas esperan tu decisión» y «Ver todo (N)»
    /// salen de esta misma lista; la tarjeta enseña las 3 primeras.
    /// Ronda 8 (defecto 2): lo que pide una decisión o vence hoy va primero y «Pagar» (una orden ya autorizada, un trámite que
    /// vive en Órdenes) al final; así la tarea «Vence hoy 23:00», lo único con hora límite, ya no queda fuera de las 3 filas.
    private var turnRows: [TurnRow] {
        let items = approvalItems
        let decisions: [TurnRow] = items.filter { !Self.isPayItem($0) }.map { TurnRow.approval($0) }
        let pay: [TurnRow] = items.filter { Self.isPayItem($0) }.map { TurnRow.approval($0) }
        let due: [TurnRow] = dueTasks.map { TurnRow.due($0) }
        let extras: [TurnRow] = extraTurns.map { TurnRow.extra($0) }
        return decisions + due + pay + extras
    }

    /// Una orden ya autorizada que solo falta pagar.
    private static func isPayItem(_ item: ApprovalItem) -> Bool {
        item.id.hasPrefix("po-") && item.order?.isPending != true
    }

    private static let maxTurnRows = 3

    private var turnsCard: some View {
        let all = turnRows
        let shown = Array(all.prefix(Self.maxTurnRows))
        let hasApprovals = !approvalItems.isEmpty
        return VStack(alignment: .leading, spacing: 0) {
            // Ronda 7 (defecto 12): en letra grande la cabecera se apila y «Ver todo» no se parte en dos renglones.
            // Ronda 8 (defecto 2): el conteo se dice una sola vez (en el subtítulo del saludo); ni «3 de 4» ni «Ver todo (4)».
            let hiddenSome = all.count > Self.maxTurnRows
            let headerLayout = dynamicTypeSize >= .xxLarge
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
                : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: ArtaSpace.s))
            headerLayout {
                Text("Te toca a ti")
                    .font(.arta(18, .bold))
                    .foregroundStyle(ArtaColor.text)
                    .accessibilityAddTraits(.isHeader)
                if dynamicTypeSize < .xxLarge { Spacer(minLength: ArtaSpace.s) }
                if hasApprovals || hiddenSome {
                    Button {
                        if hasApprovals {
                            router.open(AppRoute.approvals())
                        } else {
                            router.openTasks(filter: .open)
                        }
                    } label: {
                        // Ronda 9 (defecto 7): si la tarjeta esconde filas, dice cuántas son en total («Ver las 4»).
                        Text(hiddenSome ? "Ver las \(all.count)" : "Ver todo")
                            .font(.arta(14, .semibold))
                            .foregroundStyle(ArtaColor.accent)
                            .lineLimit(1)
                            .fixedSize(horizontal: true, vertical: false)
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("inicio-approvals")
                }
            }
            // Mismo alto con o sin «Ver todo»: la tarjeta de Auditorio (al día, sin botón) dejaba «Te toca a ti» pegado al borde.
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.top, 2)
            if all.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Nada espera tu visto bueno.")
                        .font(.arta(16, .semibold))
                        .foregroundStyle(ArtaColor.text)
                    Text("Las órdenes, formatos y tareas que te toquen aparecen aquí.")
                        .font(.arta(14, .regular))
                        .foregroundStyle(ArtaColor.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(.horizontal, 16)
                .padding(.top, 4)
                .padding(.bottom, 16)
            }
            ForEach(shown) { row in
                ArtaDivider(leading: 16)
                rowView(row)
            }
        }
        .moduleCard()
        .accessibilityIdentifier("inicio-approvals-card")
    }

    @ViewBuilder
    private func rowView(_ row: TurnRow) -> some View {
        switch row {
        case .approval(let item): turnRow(item)
        case .due(let task): dueRow(task)
        case .extra(let turn): extraRow(turn)
        }
    }

    /// Un pendiente con sus botones en la misma tarjeta: «Autorizar» / «Aprobar» en cápsula del color del tipo y «Ver».
    /// Ronda 6 (05-12-2026): título y subtítulo hasta DOS renglones y el monto en su propia columna (antes el monto le
    /// quitaba ancho al título y salía «Orden de compra · Sonido Quet…»); con letra de accesibilidad el monto baja
    /// debajo del texto y los dos botones se apilan. Cada botón tiene área de toque de 44 pt.
    private func turnRow(_ item: ApprovalItem) -> some View {
        // Ronda 7 (defecto 12): desde XXL el monto baja bajo el título (antes solo en accesibilidad y salía «Banquetes La Cazuela A…»).
        let stacked = dynamicTypeSize >= .xxLarge
        return VStack(alignment: .leading, spacing: 0) {
            Button {
                router.open(item.route)
            } label: {
                HStack(alignment: stacked ? .top : .center, spacing: 12) {
                    ModuleGlyph(symbol: item.symbol, module: item.module, size: 36)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.title)
                            .font(.arta(15, .semibold))
                            .foregroundStyle(ArtaColor.text)
                            .lineLimit(stacked ? 5 : 3)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                        if !item.detail.isEmpty {
                            Text(item.detail)
                                .font(.arta(13))
                                .foregroundStyle(ArtaColor.muted)
                                .lineLimit(stacked ? 4 : 2)
                                .multilineTextAlignment(.leading)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        if stacked, let amount = item.amount {
                            amountText(amount).padding(.top, 2)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .layoutPriority(1)
                    if !stacked, let amount = item.amount {
                        amountText(amount)
                    }
                }
                // Ronda 14 (defecto 5): «Anticipo de hospedaje · Valeria O.» medía 36 pt (el alto del ícono; título y detalle de un
                // renglón cada uno). +4 pt arriba y abajo llevan el botón a ≥ 44 pt (toque y accesibilidad)…
                .padding(.vertical, ArtaSpace.xs)
                .contentShape(Rectangle())
            }
            .buttonStyle(ArtaPressStyle(scale: 0.99))
            // …y el relleno negativo devuelve esos 8 pt a la maqueta: la fila no crece (la captura 01-inicio cierra a 24 pt de la
            // barra y no hay de dónde sacar 8 pt). El botón sobresale 4 pt por arriba (relleno de la fila) y 4 por abajo (los 4 pt de
            // aire sobre los botones «Autorizar» / «Aprobar»), sin pisarlos.
            .padding(.vertical, -ArtaSpace.xs)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { turnButtons(item) }
                VStack(alignment: .leading, spacing: 0) { turnButtons(item) }
            }
            // Alineados con el texto (ícono de 36 + 12).
            .padding(.leading, 48)
            // Ronda 13 (defecto 4): los botones (44 pt) arrancaban a 2.3 pt del renglón de arriba y terminaban a 2.7 pt de la línea
            // de abajo (había un `.bottom, -6` y 8 pt de relleno de la fila). Ahora 4 pt arriba, nada de relleno negativo y 10 pt de
            // relleno de la fila: ≈ 6 pt de aire arriba y ≈ 10 pt abajo; cada fila con botones crece 14 pt.
            .padding(.top, 4)
            .padding(.bottom, 0)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
    }

    private func amountText(_ amount: String) -> some View {
        Text(amount)
            .font(.arta(15, .semibold))
            .monospacedDigit()
            .foregroundStyle(ArtaColor.text)
            .lineLimit(1)
            .fixedSize()
    }

    @ViewBuilder
    private func turnButtons(_ item: ApprovalItem) -> some View {
        // Ronda 9 (defecto 12): VoiceOver lee «Autorizar orden de compra Sonido Quetzal Pro», no cuatro «Ver» iguales.
        let spoken = Self.spokenTitle(item.title)
        if let verb = item.verb {
            ModuleCapsuleButton(title: verb, module: item.module, spokenLabel: "\(verb) \(spoken)") { router.open(item.route) }
                .accessibilityIdentifier("inicio-approve-\(item.id)")
        }
        ModuleCapsuleButton(title: "Ver", module: item.module, filled: false, spokenLabel: "Ver \(spoken)") { view(item) }
            .accessibilityIdentifier("inicio-view-\(item.id)")
    }

    /// «Orden de compra · Sonido Quetzal Pro» → «orden de compra Sonido Quetzal Pro» (para la etiqueta de VoiceOver de un botón).
    private static func spokenTitle(_ title: String) -> String {
        let plain = title.replacingOccurrences(of: " · ", with: " ")
        return plain.prefix(1).lowercased() + plain.dropFirst()
    }

    /// «Ver»: la orden de compra se abre en su detalle de solo lectura; lo demás, donde se resuelve.
    private func view(_ item: ApprovalItem) {
        if let order = item.order {
            viewingOrder = order
        } else {
            router.open(item.route)
        }
    }

    /// La tarea que vence hoy (o ya venció), con su etiqueta roja.
    private func dueRow(_ task: ArtaTask) -> some View {
        Button {
            router.open(AppRoute.task(task.id))
        } label: {
            HStack(alignment: .center, spacing: 12) {
                ModuleGlyph(symbol: "checkmark.square", module: ModuleTint.style(for: "/tasks"), size: 36)
                VStack(alignment: .leading, spacing: 3) {
                    Text(task.title)
                        .font(.arta(15, .semibold))
                        .foregroundStyle(ArtaColor.text)
                        .lineLimit(dynamicTypeSize.isAccessibilitySize ? 4 : 2)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    TaskMetaLine(
                        tags: MDate.dueText(task.dueAt).map { [MetaTag(text: capFirst($0), tone: .danger)] } ?? [],
                        parts: [task.event?.name?.moduleTrimmed ?? ""]
                    )
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.99))
        .accessibilityIdentifier("inicio-turn-task-\(task.id)")
    }

    /// Lo que la web cuenta aparte y aquí no tiene un renglón propio: las OC pagadas sin comprobante y los formatos por
    /// autorizar. Las OC por autorizar, por pagar sin comprobante y fuera de día de cobro YA tienen su fila (una por orden):
    /// no se repiten como resumen (ronda 5: la misma OC salía dos veces).
    private var extraTurns: [HomeTurn] {
        let keep: Set<String> = ["po-paid_no_proof", "formats"]
        return turns.filter { keep.contains($0.id) }
    }

    private func extraRow(_ turn: HomeTurn) -> some View {
        let module = ModuleTint.style(for: turn.id == "formats" ? "/events" : "/purchase-orders")
        return Button(action: turn.open) {
            HStack(alignment: .center, spacing: 12) {
                ModuleGlyph(symbol: turn.id == "formats" ? "list.clipboard" : "doc.text", module: module, size: 36)
                VStack(alignment: .leading, spacing: 1) {
                    Text((turn.count.map { "\($0) " } ?? "") + turn.title)
                        .font(.arta(15, .semibold))
                        .foregroundStyle(ArtaColor.text)
                        .lineLimit(1)
                        .truncationMode(.tail)
                    if let sub = turn.sub {
                        Text(sub)
                            .font(.arta(13, .regular))
                            .foregroundStyle(ArtaColor.muted)
                            .lineLimit(1)
                            .truncationMode(.tail)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(ArtaColor.tertiary)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.99))
        .accessibilityIdentifier("inicio-turn-\(turn.id)")
    }

    // MARK: El evento que sigue

    private struct NextShow {
        let id: String
        let name: String
        let start: Date
        let line: String
        let formats: Int?
        let progress: Double?
        let done: Int?
        let posterUrl: String?
    }

    /// El que sigue: el mismo del mosaico de la web (`analytics/overview`) o, sin él, el próximo de la lista de eventos.
    private var nextShow: NextShow? {
        var pick: ArtaEvent? = nextEvent
        if let hero = heroShow, let match = activeEvents.first(where: { $0.id == hero.id }) { pick = match }
        guard let event = pick, let start = parseDate(event.startsAt) else { return nil }
        let health = ((overview?.eventHealth ?? []) + (overview?.upcoming ?? [])).first { $0.id == event.id }
        return NextShow(
            id: event.id,
            name: event.name,
            start: start,
            line: EventWebText.shortLine(event),
            formats: health?.checklistCount,
            progress: health?.avgProgress?.value,
            done: health?.checklistsDone,
            posterUrl: event.posterUrl ?? health?.posterUrl
        )
    }

    /// «Sigue · en 5 días», «Sigue · hoy», «En curso».
    private static func sigueText(_ show: NextShow) -> String {
        let days = HomeText.daysUntil(show.start)
        if days < 0 { return "En curso" }
        if days == 0 { return "Sigue · hoy" }
        if days == 1 { return "Sigue · mañana" }
        return "Sigue · en \(days) días"
    }

    private func nextEventCard(_ show: NextShow) -> some View {
        Button {
            router.open(AppRoute.event(show.id))
        } label: {
            // Ronda 7 (defecto 12): en letra de accesibilidad el póster pasa arriba y el texto ocupa todo el ancho.
            let heroLayout = dynamicTypeSize.isAccessibilitySize
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
                : AnyLayout(HStackLayout(spacing: 12))
            heroLayout {
                EventPoster(name: show.name, width: 74, height: 98, imagePath: show.posterUrl)
                VStack(alignment: .leading, spacing: 2) {
                    Text(Self.sigueText(show))
                        .font(.arta(12.5, .semibold))
                        .foregroundStyle(ModuleTint.style(for: "/events").ink)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(show.name)
                        .font(.arta(19, .bold))
                        .foregroundStyle(ArtaColor.text)
                        .lineLimit(3)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(show.line)
                        .font(.arta(13, .regular))
                        .monospacedDigit()
                        .foregroundStyle(ArtaColor.muted)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    EventFormatsLine(formats: show.formats, progress: show.progress, done: show.done)
                        .padding(.top, 6)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(12)
            .moduleCard()
        }
        .buttonStyle(ArtaPressStyle(scale: 0.99))
        .accessibilityIdentifier("inicio-event-\(show.id)")
    }

    // MARK: Mosaico de arriba (igual que la web)

    private var heroShow: HomeOverview.OverviewEvent? {
        guard profile?.activeEventEntity != nil, let overview else { return nil }
        let cutoff = artaNow().addingTimeInterval(-4 * 3600)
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

    /// ARTA: el logotipo real (tinta). Auditorio: «AUDITORIO» en plata (un solo nombre en toda la app).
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
            Text("AUDITORIO")
                .font(.arta(20, .bold))
                .tracking(1.2)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .foregroundStyle(ArtaColor.text)
                .accessibilityLabel("Auditorio")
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
        hello.font = Font.system(size: greetingSize, weight: .semibold)
        guard !firstName.isEmpty else { return hello }
        var name = AttributedString(firstName)
        name.font = Font.system(size: greetingSize, weight: .semibold)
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
        let now = artaNow()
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
                    .font(.system(size: figureSize, weight: .semibold).monospacedDigit())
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
        let now = artaNow()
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

    /// Un pendiente de decisión (orden, anticipo o entrega), con el color y el verbo de su tipo.
    private struct ApprovalItem: Identifiable {
        let id: String
        let title: String
        let detail: String
        let amount: String?
        let symbol: String
        let module: ModuleStyle
        /// «Autorizar», «Aprobar», «Pagar»; `nil` si todavía no toca (una orden por pagar fuera del día de cobro).
        let verb: String?
        let route: AppRoute
        /// Solo las órdenes: «Ver» abre su detalle de solo lectura.
        let order: PurchaseOrderRow?
    }

    private var approvalItems: [ApprovalItem] {
        var out: [ApprovalItem] = []
        let ordersStyle = ModuleTint.style(for: "/purchase-orders")
        // Ronda 13 (defecto 7): el anticipo lleva el color de su módulo «Anticipos» (verde bosque), el mismo de su tarjeta de Todo.
        let moneyStyle = ModuleTint.style(for: "/advances")
        let tasksStyle = ModuleTint.style(for: "/tasks")
        for order in approvalOrders {
            // «Orden de compra · Sonido Quetzal Pro», «Noche de Boleros · la pidió Mateo R.».
            var title = "Orden de compra"
            if let vendor = order.vendorName?.moduleTrimmed, !vendor.isEmpty {
                title += " · " + vendor
            } else if let rubro = order.rubro, !rubro.isEmpty {
                title += " · " + POInfo.rubroLabel(rubro).lowercased()
            }
            var who: String?
            if let name = order.createdBy?.moduleTrimmed, !name.isEmpty { who = "la pidió " + Self.shortName(name) }
            // Por autorizar, o autorizada que me toca pagar («Pagar» solo en día de cobro, como Android).
            let verb: String? = order.isPending ? "Autorizar" : (canPayNow ? "Pagar" : nil)
            out.append(ApprovalItem(
                id: "po-\(order.id)",
                title: title,
                detail: Self.joined([order.eventName, who]),
                amount: order.amount.map { HomeText.money($0.value) },
                symbol: "doc.text",
                module: ordersStyle,
                verb: verb,
                route: .approvals(focus: order.id, web: "/purchase-orders?po=\(order.id)"),
                order: order
            ))
        }
        for advance in approvalAdvances {
            var title = Self.advanceTitle(advance.label)
            if let name = advance.uploadedBy?.name { title += " · " + Self.shortName(name) }
            let verb: String? = advance.isPending ? "Aprobar" : (profile?.canMarkPaid == true ? "Pagar" : nil)
            out.append(ApprovalItem(
                id: "adv-\(advance.id)",
                title: title,
                detail: Self.joined([advance.event?.name, advance.note]),
                amount: advance.amount.map { HomeText.money($0.value) },
                symbol: "banknote",
                module: moneyStyle,
                verb: verb,
                route: .approvals(focus: advance.id, web: "/advances?advance=\(advance.id)"),
                order: nil
            ))
        }
        for task in approvalTasks {
            // El título de la tarea manda (hasta tres renglones); el tipo y el evento, abajo.
            out.append(ApprovalItem(
                id: "task-\(task.id)",
                title: task.title,
                detail: Self.joined(["Entrega de tarea", task.event?.name]),
                amount: nil,
                symbol: "checkmark.square",
                module: tasksStyle,
                verb: "Aprobar",
                route: .task(task.id),
                order: nil
            ))
        }
        // Mismo orden que Android (`turnRowsOf`): entregas por revisar, órdenes por autorizar, anticipos y órdenes por pagar.
        // Con las horas de Avisos que coinciden con los mensajes (ronda 7, revisión 2), «Te toca a ti» y «Por atender» salen
        // en el mismo orden en las dos apps.
        func rank(_ item: ApprovalItem) -> Int {
            if item.id.hasPrefix("task-") { return 0 }
            if item.id.hasPrefix("po-") { return item.order?.isPending == true ? 1 : 3 }
            return 2
        }
        return out.enumerated()
            .sorted { (rank($0.element), $0.offset) < (rank($1.element), $1.offset) }
            .map(\.element)
    }

    /// «Mateo Ríos Calderón» → «Mateo R.».
    private static func shortName(_ full: String) -> String {
        let words = full.split(separator: " ").map(String.init)
        guard words.count > 1, let initial = words[1].first else { return full }
        return words[0] + " " + String(initial).uppercased() + "."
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
        let now = artaNow()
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
    /// Ronda 9 (defecto 5): el color del módulo dueño de la pantalla (el naranja de Tareas en su detalle). Sin él, el acento global.
    var tint: Color? = nil

    var body: some View {
        Circle()
            .fill(active ? (tint.map { AnyShapeStyle($0) } ?? ArtaColor.accentFill) : AnyShapeStyle(ArtaColor.bg))
            .overlay(Circle().strokeBorder(tint ?? ArtaColor.accent, lineWidth: 2))
            .frame(width: 9, height: 9)
    }
}

/// La lupa de Inicio (revisión 05-12-2026, maqueta aprobada): busca por nombre, artista o recinto entre los eventos y por
/// título o evento entre tus tareas. Solo usa lo que Inicio ya cargó: no hay búsqueda nueva en el API.
struct InicioSearchSheet: View {
    let events: [ArtaEvent]
    let tasks: [ArtaTask]
    let onOpen: (AppRoute) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var query = ""

    private static func fold(_ text: String) -> String {
        text.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
    }

    private var eventResults: [ArtaEvent] {
        let q = Self.fold(query.moduleTrimmed)
        guard !q.isEmpty else { return [] }
        let found = events.filter { event in
            Self.fold([event.name, event.artist, event.venue, event.city].compactMap { $0 }.joined(separator: " ")).contains(q)
        }
        return Array(found.prefix(8))
    }

    private var taskResults: [ArtaTask] {
        let q = Self.fold(query.moduleTrimmed)
        guard !q.isEmpty else { return [] }
        let found = tasks.filter { task in
            Self.fold([task.title, task.event?.name].compactMap { $0 }.joined(separator: " ")).contains(q)
        }
        return Array(found.prefix(8))
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: ArtaSpace.m) {
                    ArtaSearchField(prompt: "Buscar eventos y tareas", text: $query, autofocus: true)
                    if query.moduleTrimmed.isEmpty {
                        Text("Escribe el nombre de un evento, de un artista, de un recinto o de una tarea.")
                            .font(.arta(15, .regular))
                            .foregroundStyle(ArtaColor.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    } else if eventResults.isEmpty && taskResults.isEmpty {
                        Text("Nada coincide con «\(query.moduleTrimmed)».")
                            .font(.arta(15, .regular))
                            .foregroundStyle(ArtaColor.muted)
                    }
                    if !eventResults.isEmpty {
                        resultSection("Eventos") {
                            ForEach(eventResults) { event in
                                resultRow(
                                    symbol: "star",
                                    module: ModuleTint.style(for: "/events"),
                                    title: event.name,
                                    detail: EventWebText.shortLine(event)
                                ) { onOpen(.event(event.id)) }
                            }
                        }
                    }
                    if !taskResults.isEmpty {
                        resultSection("Tareas") {
                            ForEach(taskResults) { task in
                                resultRow(
                                    symbol: "checkmark.square",
                                    module: ModuleTint.style(for: "/tasks"),
                                    title: task.title,
                                    detail: task.event?.name?.nonEmpty ?? "Sin evento"
                                ) { onOpen(.task(task.id)) }
                            }
                        }
                    }
                }
                .padding(.horizontal, ArtaLayout.gutter)
                .padding(.vertical, ArtaSpace.m)
            }
            .scrollDismissesKeyboard(.interactively)
            .background(ArtaColor.bg)
            .navigationTitle("Buscar")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cerrar") { dismiss() }
                }
            }
        }
        .presentationDetents([.large])
    }

    private func resultSection<Content: View>(_ title: String, @ViewBuilder _ content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: ArtaSpace.s) {
            Text(title)
                .font(.arta(13, .semibold))
                .foregroundStyle(ArtaColor.muted)
                .padding(.horizontal, 4)
                .accessibilityAddTraits(.isHeader)
            VStack(spacing: 0) { content() }
                .moduleCard()
        }
    }

    private func resultRow(symbol: String, module: ModuleStyle, title: String, detail: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 12) {
                ModuleGlyph(symbol: symbol, module: module, size: 36)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.arta(15.5, .semibold))
                        .foregroundStyle(ArtaColor.text)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                    Text(detail)
                        .font(.arta(13, .regular))
                        .foregroundStyle(ArtaColor.muted)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.99))
    }
}
