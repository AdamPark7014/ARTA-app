import SwiftUI

/// Tareas: mismas vistas que la web (`/tasks/mine`, `/tasks/requested`, `/tasks/workload`),
/// agrupadas por vencimiento.
struct TasksView: View {
    enum Scope: String, CaseIterable, Identifiable {
        case mine, requested, team

        var id: String { rawValue }

        var title: String {
            switch self {
            case .mine: return "Mías"
            case .requested: return "Las que pedí"
            case .team: return "Todas"
            }
        }
    }

    enum Filter: String, CaseIterable, Identifiable {
        // Mismo orden que los filtros de la web.
        case open, overdue, approval, blocked, done, all

        var id: String { rawValue }

        var title: String {
            switch self {
            case .open: return "Pendientes"
            case .overdue: return "Vencidas"
            case .blocked: return "Bloqueadas"
            case .approval: return "Por aprobar"
            case .done: return "Hechas"
            case .all: return "Todas"
            }
        }
    }

    struct DueGroup {
        let bucket: DueBucket
        let tasks: [ArtaTask]
    }

    @EnvironmentObject private var router: AppRouter
    @Environment(\.artaTabActive) private var tabActive
    @State private var profile: ModulesProfile?
    @State private var scope: Scope = .mine
    @State private var filter: Filter = .open
    @State private var query = ""
    @State private var tasks: [ArtaTask] = []
    @State private var loading = true
    @State private var error: String?
    @State private var showCreate = false
    /// La lupa de arriba abre el campo de búsqueda.
    @State private var searchOpen = false
    @State private var flash: String?
    /// La recarga falló con la lista ya en pantalla.
    @State private var refreshError: String?

    private var scopes: [Scope] { profile?.seesTeamTasks == true ? Scope.allCases : [.mine, .requested] }

    // MARK: Cuerpo (revisión 05-12-2026, maqueta aprobada)

    // Tareas: segmentado Mías / Las que pedí, el campo «Nueva tarea» (sin el «+» duplicado arriba), secciones Hoy y Esta
    // semana, y cada tarea con su estado dicho en palabras en una etiqueta. Los demás filtros, en una fila desplazable.

    private var module: ModuleStyle { ModuleTint.style(tab: .tareas) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: ArtaSpace.m) {
                header
                controls
                rows
            }
            .artaScreenColumn(margin: ArtaLayout.gutter)
            .padding(.bottom, ArtaSpace.l)
        }
        .refreshable { await load() }
        .artaTabBarScrim(glow: false)
        .flashToast(flash)
        .artaScreenBackground(glow: false)
        // El título queda para el botón «atrás» de la tarea que se abre encima; el encabezado es propio.
        .navigationTitle("Tareas")
        .toolbar(.hidden, for: .navigationBar)
        .sheet(isPresented: $showCreate) {
            TaskFormSheet(mode: .create(eventId: nil)) { created in
                if belongsToScope(created) { tasks.insert(created, at: 0) }
                showFlash(created.people.isEmpty
                    ? "Tarea creada"
                    : "Tarea asignada a \(created.people.map(\.name).joined(separator: ", "))")
            }
        }
        .task(id: tabActive) {
            guard tabActive else { return }
            await load()
        }
        .onChange(of: scope) { _, _ in
            Haptics.selection()
            Task { await load(resetting: true) }
        }
        // Inicio («Vencen hoy») o `/tasks?filtro=vencidas` piden un filtro: se pone al llegar o si ya estaba abierta.
        .onAppear { applyPendingFilter() }
        .onChange(of: router.pendingTasksFilter) { _, _ in applyPendingFilter() }
    }

    /// Consume `router.pendingTasksFilter` una sola vez.
    private func applyPendingFilter() {
        guard let pending = router.pendingTasksFilter else { return }
        router.pendingTasksFilter = nil
        withAnimation(.snappy(duration: 0.22)) { filter = pending }
    }

    // MARK: Encabezado y controles

    /// «4 abiertas · 1 vence hoy».
    private var headerSubtitle: String? {
        guard !loading || !tasks.isEmpty else { return nil }
        // Ronda 11 (defecto 6): si la carga falló no se sabe cuántas hay; «Sin pendientes» sobre «No se pudo cargar» se contradecía.
        if error != nil && tasks.isEmpty { return nil }
        let open = tasks.filter { !$0.isDone }.count
        // Ronda 12 (defecto 9): sin nada abierto el vacío de la lista ya dice «Sin tareas pendientes»; repetirlo en el subtítulo
        // era decir lo mismo dos veces en una pantalla casi vacía.
        if open == 0 { return nil }
        var parts: [String] = ["\(open) \(open == 1 ? "abierta" : "abiertas")"]
        let overdue = tasks.filter { DueBucket.of($0) == .overdue }.count
        let today = tasks.filter { DueBucket.of($0) == .today }.count
        if overdue > 0 { parts.append("\(overdue) \(overdue == 1 ? "vencida" : "vencidas")") }
        if today > 0 { parts.append("\(today) \(today == 1 ? "vence" : "vencen") hoy") }
        return parts.joined(separator: " · ")
    }

    private var header: some View {
        ArtaScreenHeader("Tareas", subtitle: headerSubtitle, module: module) {
            ArtaRoundButton(
                systemImage: (searchOpen || !query.isEmpty) ? "xmark" : "magnifyingglass",
                label: (searchOpen || !query.isEmpty) ? "Cerrar búsqueda" : "Buscar tarea",
                identifier: "tasks-search"
            ) {
                if searchOpen || !query.isEmpty {
                    query = ""
                    searchOpen = false
                } else {
                    searchOpen = true
                }
            }
            filterMenu
        }
    }

    /// Los demás filtros (Pendientes, Vencidas, Por aprobar, Bloqueadas, Hechas, Todas) van en un menú, no en una fila de
    /// chips (ronda 5, 05-12-2026): en el iPhone arriba solo quedan el segmentado y el campo rápido.
    private var filterMenu: some View {
        Menu {
            ForEach(Filter.allCases) { f in
                Button {
                    withAnimation(.snappy(duration: 0.22)) { filter = f }
                    Haptics.selection()
                } label: {
                    let n = count(f)
                    let title = n > 0 ? "\(f.title) (\(n))" : f.title
                    if f == filter {
                        Label(title, systemImage: "checkmark")
                    } else {
                        Text(title)
                    }
                }
                .accessibilityIdentifier("tasks-filter-\(f.rawValue)")
            }
        } label: {
            ArtaRoundLabel(
                systemImage: filter == .open ? "line.3.horizontal.decrease" : "line.3.horizontal.decrease.circle.fill",
                fill: filter == .open ? nil : module.fill,
                glyph: filter == .open ? nil : module.onFill
            )
        }
        .accessibilityLabel(filter == .open ? "Filtrar tareas" : "Filtrar tareas, ahora \(filter.title)")
        .accessibilityIdentifier("tasks-filter-menu")
    }

    @ViewBuilder
    private var controls: some View {
        if scopes.count > 1 {
            ArtaSegmented(
                options: scopes,
                selection: $scope,
                title: { $0.title },
                identifier: { "tasks-scope-\($0.rawValue)" }
            )
        }
        // El API responde 403 a quien no crea tareas (carpetas, practicante, contenido y catering).
        if profile?.canCreateTasks != false {
            quickAdd
        }
        if searchOpen || !query.isEmpty {
            ArtaSearchField(prompt: "Buscar tarea o persona", text: $query, autofocus: true)
        }
        if filter != .open {
            // El filtro elegido en el menú, con salida a «Pendientes».
            HStack {
                ArtaChip(title: "\(filter.title) ✕", isOn: true, module: module) {
                    withAnimation(.snappy(duration: 0.22)) { filter = .open }
                }
                .accessibilityLabel("Quitar el filtro \(filter.title)")
                .accessibilityIdentifier("tasks-filter-clear")
                Spacer(minLength: 0)
            }
        }
    }

    /// «Nueva tarea: escribe qué hay que hacer», el campo de arriba de la web; abre el formulario.
    private var quickAdd: some View {
        Button {
            Haptics.tap()
            showCreate = true
        } label: {
            HStack(spacing: 10) {
                Image(systemName: "plus")
                    .font(.system(size: 14, weight: .bold))
                    .foregroundStyle(module.onFill)
                    .frame(width: 26, height: 26)
                    .background(Circle().fill(module.fill))
                Text("Nueva tarea: escribe qué hay que hacer")
                    .font(.arta(15, .regular))
                    .foregroundStyle(ArtaColor.muted)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 14)
            // Con letra grande el texto baja a dos renglones: el aire de arriba y abajo crece con él (ronda 7 b: «hay que
            // hacer» tocaba el borde de la tarjeta en AX2).
            .padding(.vertical, 10)
            .frame(minHeight: 52)
            .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(ArtaColor.line, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.99))
        .accessibilityLabel("Nueva tarea")
        .accessibilityIdentifier("tasks-quick-add")
    }

    private func count(_ f: Filter) -> Int {
        switch f {
        case .open: return tasks.filter { !$0.isDone }.count
        case .overdue: return tasks.filter { DueBucket.of($0) == .overdue }.count
        case .approval: return tasks.filter { $0.isPendingApproval }.count
        case .blocked: return tasks.filter { $0.status == "BLOCKED" }.count
        case .done: return tasks.filter { $0.isDone }.count
        case .all: return tasks.count
        }
    }

    // MARK: Lista

    @ViewBuilder
    private var rows: some View {
        if loading && tasks.isEmpty {
            ArtaSkeletonRows(rows: 4, leading: .circle)
        } else if let error, tasks.isEmpty {
            ModuleErrorView(message: error, module: module) {
                Task { await load(resetting: true) }
            }
            .frame(minHeight: 320)
        } else {
            if let refreshError {
                InlineErrorRow(message: refreshError) {
                    Task { await load() }
                }
            }
            ForEach(groups, id: \.bucket) { group in
                groupCard(group)
            }
            if groups.isEmpty {
                emptyView
                    .frame(minHeight: 320)
            }
        }
    }

    /// «Hoy» y «Esta semana» como la maqueta; lo demás, con las palabras de siempre.
    private static func sectionTitle(_ bucket: DueBucket) -> String {
        bucket == .today ? "Hoy" : bucket.title
    }

    private func groupCard(_ group: DueGroup) -> some View {
        VStack(alignment: .leading, spacing: ArtaSpace.s) {
            HStack(spacing: ArtaSpace.s) {
                Text(Self.sectionTitle(group.bucket))
                    .font(.arta(13, .semibold))
                    .foregroundStyle(group.bucket == .overdue ? ArtaColor.danger : ArtaColor.muted)
                    .accessibilityAddTraits(.isHeader)
                Text("\(group.tasks.count)")
                    .font(.arta(13, .semibold))
                    .monospacedDigit()
                    .foregroundStyle(group.bucket == .overdue ? ArtaColor.danger : ArtaColor.muted)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 4)
            VStack(spacing: 0) {
                ForEach(group.tasks) { task in
                    if task.id != group.tasks.first?.id {
                        ArtaDivider(leading: 52)
                    }
                    Button {
                        router.open(AppRoute.task(task.id))
                    } label: {
                        TaskListRow(task: task)
                    }
                    .buttonStyle(ArtaPressStyle(scale: 0.99))
                    // Para la prueba de interfaz de las capturas (detalle de tarea).
                    .accessibilityIdentifier("task-row-\(task.id)")
                }
            }
            .moduleCard()
        }
    }

    @ViewBuilder
    private var emptyView: some View {
        if !query.moduleTrimmed.isEmpty || (filter != .open && !tasks.isEmpty) {
            // Un toque regresa a «Pendientes» sin búsqueda, en vez de dejar a la persona adivinando qué filtró.
            EmptyState(icon: "line.3.horizontal.decrease.circle", title: "Sin resultados", message: "Prueba otro filtro o limpia la búsqueda.",
                       actionTitle: "Limpiar filtros", action: {
                           Haptics.tap()
                           withAnimation(.snappy(duration: 0.22)) {
                               filter = .open
                               query = ""
                           }
                       }, module: module)
        } else {
            switch scope {
            case .mine:
                ModuleEmptyView(icon: "checkmark.circle", title: "Sin tareas pendientes", message: "Cuando alguien te asigne una tarea, aparecerá aquí.")
            case .requested:
                ModuleEmptyView(icon: "paperplane", title: "No has pedido apoyo todavía", message: "Toca + para pedirle una tarea a alguien del equipo.")
            case .team:
                ModuleEmptyView(icon: "person.3", title: "El equipo no tiene tareas abiertas")
            }
        }
    }

    // MARK: Datos

    private var filtered: [ArtaTask] {
        var list = tasks
        switch filter {
        case .open: list = list.filter { !$0.isDone }
        case .overdue: list = list.filter { DueBucket.of($0) == .overdue }
        case .blocked: list = list.filter { $0.status == "BLOCKED" }
        case .approval: list = list.filter { $0.isPendingApproval }
        case .done: list = list.filter { $0.isDone }
        case .all: break
        }
        let q = query.moduleTrimmed.lowercased()
        if !q.isEmpty { list = list.filter { matches($0, q) } }
        return list
    }

    private func matches(_ t: ArtaTask, _ q: String) -> Bool {
        if t.title.lowercased().contains(q) { return true }
        if (t.module ?? "").lowercased().contains(q) { return true }
        if (t.detail ?? "").lowercased().contains(q) { return true }
        if (t.event?.name ?? "").lowercased().contains(q) { return true }
        return t.people.contains { $0.name.lowercased().contains(q) }
    }

    private var groups: [DueGroup] {
        let byBucket = Dictionary(grouping: filtered) { DueBucket.of($0) }
        return DueBucket.allCases.compactMap { bucket in
            guard let items = byBucket[bucket], !items.isEmpty else { return nil }
            let sorted = items.sorted { ($0.dueAt ?? "~") < ($1.dueAt ?? "~") }
            return DueGroup(bucket: bucket, tasks: sorted)
        }
    }

    private func belongsToScope(_ t: ArtaTask) -> Bool {
        guard let me = profile?.id else { return false }
        switch scope {
        case .team: return true
        case .mine: return t.isAssignee(me)
        case .requested: return t.createdById == me && !t.isAssignee(me)
        }
    }

    private func load(resetting: Bool = false) async {
        if resetting {
            loading = true
            tasks = []
            error = nil
        }
        let requested = scope
        do {
            let p = try await ModulesProfileStore.shared.load()
            profile = p
            if requested == .team && !p.seesTeamTasks {
                scope = .mine
                return
            }
            let list: [ArtaTask]
            switch requested {
            case .mine: list = try await ApiClient.shared.myTasks()
            case .requested: list = try await ApiClient.shared.requestedTasks()
            case .team: list = try await ApiClient.shared.teamTasks()
            }
            // Si la persona cambió de vista mientras cargaba, esta respuesta ya no aplica.
            guard requested == scope else { return }
            tasks = list
            error = nil
            refreshError = nil
        } catch {
            if !error.isModuleCancellation {
                if tasks.isEmpty { self.error = error.userMessage } else { refreshError = error.userMessage }
            }
        }
        loading = false
    }

    private func showFlash(_ text: String) {
        Haptics.success()
        flash = text
        Task {
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            if flash == text { flash = nil }
        }
    }
}

// MARK: - Fila

struct TaskRow: View {
    let task: ArtaTask
    var showEvent = true

    private var overdue: Bool { DueBucket.of(task) == .overdue }

    private var icon: String {
        if task.isDone { return "checkmark.circle.fill" }
        if task.isPendingApproval { return "hourglass.circle" }
        if task.status == "BLOCKED" { return "exclamationmark.octagon" }
        return "circle"
    }

    /// Monocromo: hecha en terciario, por aprobar en tinta/plata; rojo solo si está vencida o bloqueada.
    private var iconColor: Color {
        if task.isDone { return ArtaColor.tertiary }
        if task.status == "BLOCKED" || overdue { return ArtaColor.danger }
        if task.isPendingApproval { return ArtaColor.accent }
        return ArtaColor.tertiary
    }

    /// «vence hoy 23:00 · Noche de Boleros»: un solo texto que se acomoda en dos renglones
    /// en vez de cortar la hora o el evento con puntos suspensivos.
    private var meta: Text? {
        var parts: [Text] = []
        if !task.isDone, let due = MDate.dueText(task.dueAt) {
            parts.append(Text(due).foregroundColor(overdue ? ArtaColor.danger : ArtaColor.tertiary))
        }
        if showEvent, let name = task.event?.name?.moduleTrimmed, !name.isEmpty {
            parts.append(Text(name).foregroundColor(ArtaColor.tertiary))
        }
        // Lo normal (en curso, sin abrir, vista) va en gris dentro del renglón, como la web.
        // Ronda 9 (defecto 18): «Sin avance» es el estado por omisión y no dice nada; se calla (queda «En curso», «Sin abrir»).
        if let state = TaskInfo.webState(task), state.plain, state.label != "Sin avance" {
            parts.append(Text(state.label).foregroundColor(ArtaColor.tertiary))
        }
        guard let first = parts.first else { return nil }
        return parts.dropFirst().reduce(first) { $0 + Text(" · ").foregroundColor(ArtaColor.tertiary) + $1 }
    }

    private var initials: String? {
        guard let name = task.people.first?.name else { return nil }
        let s = name.split(separator: " ").prefix(2).compactMap { $0.first.map { String($0).uppercased() } }.joined()
        return s.isEmpty ? nil : s
    }

    /// Ronda 8: hecha con palomita, entregada (espera visto bueno) con medio círculo relleno y abierta con el aro vacío
    /// (antes un disco gris lleno para las dos primeras, que se leía como «seleccionada»).
    @ViewBuilder
    private var stateGlyph: some View {
        if task.isDone {
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 24))
                .foregroundStyle(ArtaColor.ok)
                .accessibilityHidden(true)
        } else if task.isPendingApproval {
            Image(systemName: "circle.lefthalf.filled")
                .font(.system(size: 24))
                .foregroundStyle(ModuleTint.style(for: "/tasks").ink)
                .accessibilityHidden(true)
        } else {
            Circle()
                .stroke(ArtaColor.tertiary, lineWidth: 1.5)
                .accessibilityHidden(true)
        }
    }

    /// El renglón de la web (`TaskRow.tsx`): círculo (palomita si se hizo, medio lleno si se entregó), título de 16,
    /// «vence hoy · evento · estado» en 13, la píldora si pide atención y la cara gris de quien la tiene.
    var body: some View {
        HStack(alignment: .center, spacing: 6) {
            // Ronda 7: marco de 44 x 44 con el círculo de 24 dentro (el resto de la fila queda donde estaba).
            stateGlyph
                .frame(width: 24, height: 24)
                .frame(width: 44, height: 44)
                .padding(.leading, -10)
                .contentShape(Rectangle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(task.title)
                    .strikethrough(task.isDone, color: ArtaColor.tertiary)
                    .font(.arta(16, .semibold))
                    .foregroundStyle(task.isDone ? ArtaColor.muted : ArtaColor.text)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                if let meta {
                    meta
                        .font(.arta(13, .regular))
                        .monospacedDigit()
                        .lineLimit(1)
                }
                if !task.isDone, let note = task.rejectionNote, !note.isEmpty {
                    Text("Corrección: \(note)")
                        .font(.arta(13, .regular))
                        .foregroundStyle(ArtaColor.danger)
                        .lineLimit(2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let state = TaskInfo.webState(task), !state.plain {
                if task.isPendingApproval {
                    // Ronda 9 (defecto 9): la misma etiqueta ámbar rellena de la lista de Tareas, corta por ser fila angosta.
                    ArtaTag(text: TaskInfo.deliveredShort, tone: .warn).fixedSize()
                } else {
                    StatusPill(text: state.label, tone: state.tone)
                }
            }
            if let initials {
                Text(initials)
                    .font(.arta(12, .semibold))
                    .foregroundStyle(ArtaColor.text)
                    .frame(width: 28, height: 28)
                    .background(ArtaColor.surface2, in: Circle())
                    .accessibilityLabel(task.people.map(\.name).joined(separator: ", "))
            }
        }
        .frame(minHeight: 44)
        .padding(.vertical, 6)
        .contentShape(Rectangle())
    }
}

// MARK: - Fila de la maqueta (revisión 05-12-2026)

/// La fila de Tareas y del perfil: círculo de estado claro, título de hasta tres renglones y, debajo, el estado dicho en
/// palabras en una etiqueta (roja «Vence hoy 23:00», ámbar «Entregada · espera visto bueno», gris con la fecha) y el
/// evento, sin cortar a media palabra. Sin el avatar de quien la tiene: en «Mías» siempre eres tú.
struct TaskListRow: View {
    let task: ArtaTask
    var showEvent = true

    private var module: ModuleStyle { ModuleTint.style(for: "/tasks") }
    private var bucket: DueBucket { DueBucket.of(task) }
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        // Ronda 7: la casilla vive en un marco de 44 x 44 (HIG) con el círculo de 24 dentro; los márgenes de la fila se
        // reparten para que círculo y texto queden donde estaban (círculo a 16 pt del borde, texto a 52).
        HStack(alignment: .top, spacing: 2) {
            stateCircle
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
            VStack(alignment: .leading, spacing: 4) {
                Text(task.title)
                    .strikethrough(task.isDone, color: ArtaColor.tertiary)
                    .font(.arta(15.5, .semibold))
                    .foregroundStyle(task.isDone ? ArtaColor.muted : ArtaColor.text)
                    // Ronda 9 (defecto 13): desde AX4 el título se lee completo («Trío Luna de Pla…» salía cortado en el tercer renglón).
                    .lineLimit(typeSize >= .accessibility4 ? nil : 3)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                TaskMetaLine(tags: metaTags, parts: metaParts)
                if !task.isDone, let note = task.rejectionNote, !note.isEmpty {
                    Text("Corrección: \(note)")
                        .font(.arta(13, .regular))
                        .foregroundStyle(ArtaColor.danger)
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.leading, 6)
        .padding(.trailing, 16)
        .padding(.vertical, 2)
        .contentShape(Rectangle())
    }

    /// Hecha, entregada (espera visto bueno), bloqueada o abierta: se distinguen por forma y color, no solo por color.
    @ViewBuilder
    private var stateCircle: some View {
        if task.isDone {
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 24))
                .foregroundStyle(ArtaColor.ok)
                .frame(width: 24, height: 24)
                .accessibilityHidden(true)
        } else if task.isPendingApproval {
            // Ronda 8 (defecto 14): medio círculo relleno, no un círculo con punto (que se leía como el radio «seleccionado»).
            Image(systemName: "circle.lefthalf.filled")
                .font(.system(size: 24))
                .foregroundStyle(module.ink)
                .frame(width: 24, height: 24)
                .accessibilityHidden(true)
        } else {
            Circle()
                .strokeBorder(task.status == "BLOCKED" ? ArtaColor.danger : ArtaColor.lineStrong, lineWidth: 2)
                .frame(width: 24, height: 24)
                .accessibilityHidden(true)
        }
    }

    /// Estado dicho en una etiqueta: hecha, entregada (espera visto bueno), bloqueada, roja si vence hoy o ya venció,
    /// o gris con la fecha. Pidieron cambios y similares, ámbar.
    private var metaTags: [MetaTag] { Self.tags(for: task) }

    /// Las etiquetas de estado y vencimiento de una tarea: las mismas en la lista, en Inicio y en su detalle.
    static func tags(for task: ArtaTask) -> [MetaTag] {
        let bucket = DueBucket.of(task)
        var out: [MetaTag] = []
        if task.isDone {
            out.append(MetaTag(text: "Hecha", tone: .neutral))
        } else if task.isPendingApproval {
            out.append(MetaTag(text: TaskInfo.delivered, tone: .warn))
            // Ronda 8 (defecto 14): la fecha siempre va en su píldora gris, también aquí (antes quedaba suelta, «dom 6 dic»).
            if let day = day(task.dueAt) { out.append(MetaTag(text: day, tone: .neutral)) }
        } else if task.status == "BLOCKED" {
            out.append(MetaTag(text: "Bloqueada", tone: .warn))
        } else if let due = MDate.dueText(task.dueAt), bucket == .overdue || bucket == .today {
            out.append(MetaTag(text: capFirst(due), tone: .danger))
        } else {
            out.append(MetaTag(text: day(task.dueAt) ?? "Sin fecha", tone: .neutral))
        }
        if !task.isDone, let state = TaskInfo.webState(task), !state.plain, !task.isPendingApproval, state.label != "Bloqueada" {
            out.append(MetaTag(text: state.label, tone: state.tone == .warn ? .warn : .neutral))
        }
        return out
    }

    /// Lo demás, separado por «·»: la fecha de una entrega, el evento («Sin evento») y el estado normal («Sin avance»).
    private var metaParts: [String] {
        var out: [String] = []
        if showEvent { out.append(task.event?.name?.nonEmpty ?? "Sin evento") }
        // Ronda 9 (defecto 18): «Sin evento · Sin avance» era una doble negación; «Sin avance» (el estado por omisión) se calla.
        if !task.isDone, let state = TaskInfo.webState(task), state.plain, state.label != "Sin avance" { out.append(state.label) }
        return out
    }

    /// «lun 7 dic».
    private static func day(_ iso: String?) -> String? {
        let text = MDate.dayShort(iso)
        return text.isEmpty ? nil : text
    }
}

extension String {
    /// `nil` si no hay nada que enseñar (vacío o solo espacios).
    var nonEmpty: String? { moduleTrimmed.isEmpty ? nil : moduleTrimmed }
}

// MARK: - Crear / editar

struct TaskFormSheet: View {
    enum Mode {
        case create(eventId: String?)
        case edit(ArtaTask)
    }

    let mode: Mode
    let onSaved: (ArtaTask) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var detail = ""
    @State private var module = ""
    @State private var eventId: String? = nil
    @State private var assigneeIds: [String] = []
    @State private var hasDue = false
    @State private var withTime = false
    @State private var dueDate = artaNow()
    @State private var directory: [DirectoryPerson] = []
    @State private var events: [ArtaEvent] = []
    @State private var saving = false
    @State private var error: String?
    @State private var showPeople = false
    @State private var didPrefill = false

    private var isCreate: Bool {
        if case .create = mode { return true }
        return false
    }

    private var fixedEventId: String? {
        if case let .create(id) = mode { return id }
        return nil
    }

    private var dueComponents: DatePickerComponents { withTime ? [.date, .hourAndMinute] : .date }

    private var assigneeSummary: String {
        if assigneeIds.isEmpty { return "Sin asignar" }
        let names = assigneeIds.map { id in directory.first(where: { $0.id == id })?.name ?? knownName(id) }
        return names.joined(separator: ", ")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Qué hay que hacer", text: $title, axis: .vertical)
                        .lineLimit(1...3)
                    TextField("Detalle (opcional)", text: $detail, axis: .vertical)
                        .lineLimit(3...8)
                }
                .listRowBackground(ArtaColor.bgElev)

                Section {
                    Button {
                        showPeople = true
                    } label: {
                        HStack {
                            Text(assigneeSummary)
                                .foregroundStyle(assigneeIds.isEmpty ? ArtaColor.muted : ArtaColor.text)
                                .lineLimit(2)
                            Spacer()
                            Image(systemName: "chevron.right").foregroundStyle(ArtaColor.muted)
                        }
                    }
                } header: {
                    ArtaSectionHeader("Responsables")
                } footer: {
                    Text("La primera persona queda como responsable principal. A cada quien le llega el aviso.")
                }
                .listRowBackground(ArtaColor.bgElev)

                if isCreate && fixedEventId == nil {
                    Section {
                        Picker("Evento", selection: $eventId) {
                            Text("Sin evento").tag(String?.none)
                            ForEach(events) { ev in
                                Text(ev.name).tag(Optional(ev.id))
                            }
                        }
                    } header: {
                        ArtaSectionHeader("Evento")
                    } footer: {
                        // Los eventos de la lista ya son solo de la entidad activa.
                        Text("Sin evento, la tarea queda en \(EntityContext.entity.brandName).")
                    }
                    .listRowBackground(ArtaColor.bgElev)
                }

                Section {
                    Toggle("Con fecha", isOn: $hasDue.animation())
                    if hasDue {
                        Toggle("Con hora", isOn: $withTime.animation())
                        DatePicker("Fecha", selection: $dueDate, displayedComponents: dueComponents)
                            .environment(\.locale, Locale(identifier: "es_MX"))
                    }
                } header: {
                    ArtaSectionHeader("Vencimiento")
                }
                .tint(ArtaColor.accent)
                .listRowBackground(ArtaColor.bgElev)

                Section {
                    TextField("producción / campaña…", text: $module)
                } header: {
                    ArtaSectionHeader("Módulo")
                }
                .listRowBackground(ArtaColor.bgElev)

                if let error {
                    Section {
                        Text(error).foregroundStyle(ArtaColor.danger)
                    }
                    .listRowBackground(ArtaColor.bgElev)
                }
            }
            .scrollContentBackground(.hidden)
            .background(ArtaColor.bg)
            .navigationTitle(isCreate ? "Nueva tarea" : "Editar tarea")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if saving {
                        ProgressView()
                    } else {
                        Button(isCreate ? "Asignar" : "Guardar") {
                            Task { await save() }
                        }
                        .disabled(title.moduleTrimmed.isEmpty)
                    }
                }
            }
            .sheet(isPresented: $showPeople) {
                AssigneePickerSheet(directory: directory, selection: $assigneeIds)
            }
            .onAppear(perform: prefill)
            .task { await loadOptions() }
            .interactiveDismissDisabled(saving)
        }
    }

    private func knownName(_ id: String) -> String {
        if case let .edit(task) = mode, let p = task.people.first(where: { $0.id == id }) { return p.name }
        return "Persona"
    }

    private func prefill() {
        guard !didPrefill else { return }
        didPrefill = true
        guard case let .edit(task) = mode else { return }
        title = task.title
        detail = task.detail ?? ""
        module = task.module ?? ""
        assigneeIds = task.allAssigneeIds
        if let due = task.dueAt, let day = MDate.dueDay(due) {
            hasDue = true
            withTime = MDate.dueHasTime(due)
            dueDate = withTime ? (parseDate(due) ?? day) : day
        }
    }

    private func loadOptions() async {
        if directory.isEmpty, let people = try? await ApiClient.shared.directory() {
            directory = people
        }
        if isCreate && fixedEventId == nil && events.isEmpty, let list = try? await ApiClient.shared.events() {
            // El API no deja crear tareas en eventos cerrados o cancelados.
            events = list
                .filter { $0.status != "CLOSED" && $0.status != "CANCELLED" }
                .sorted { ($0.startsAt ?? "~") < ($1.startsAt ?? "~") }
        }
    }

    /// Solo fecha: `AAAA-MM-DD` (igual que la web). Con hora: ISO completo.
    private var dueValue: String? {
        guard hasDue else { return nil }
        if withTime { return ISO8601DateFormatter().string(from: dueDate) }
        return MDate.ymdString(dueDate)
    }

    private func save() async {
        let cleanTitle = title.moduleTrimmed
        guard !cleanTitle.isEmpty else { return }
        saving = true
        error = nil
        do {
            let saved: ArtaTask
            switch mode {
            case let .create(fixed):
                let body = CreateTaskBody(
                    title: cleanTitle,
                    detail: detail.moduleTrimmed.isEmpty ? nil : detail.moduleTrimmed,
                    module: module.moduleTrimmed.isEmpty ? nil : module.moduleTrimmed,
                    assigneeIds: assigneeIds,
                    eventId: fixed ?? eventId,
                    dueAt: dueValue
                )
                saved = try await ApiClient.shared.createTask(body)
            case let .edit(task):
                let body = UpdateTaskBody(
                    title: cleanTitle,
                    detail: detail.moduleTrimmed,
                    module: module.moduleTrimmed,
                    assigneeIds: assigneeIds,
                    dueAt: .some(dueValue)
                )
                saved = try await ApiClient.shared.updateTask(task.id, body)
            }
            Haptics.success()
            onSaved(saved)
            dismiss()
        } catch {
            Haptics.error()
            self.error = error.userMessage
        }
        saving = false
    }
}

/// Elegir 1 o más responsables, en orden (la primera es la principal).
struct AssigneePickerSheet: View {
    let directory: [DirectoryPerson]
    @Binding var selection: [String]

    @Environment(\.dismiss) private var dismiss
    @State private var query = ""

    private var filtered: [DirectoryPerson] {
        let q = query.moduleTrimmed.lowercased()
        guard !q.isEmpty else { return directory }
        return directory.filter { $0.name.lowercased().contains(q) || ($0.title ?? "").lowercased().contains(q) }
    }

    var body: some View {
        NavigationStack {
            List {
                ForEach(filtered) { person in
                    Button {
                        toggle(person.id)
                    } label: {
                        row(person)
                    }
                    .listRowBackground(ArtaColor.bgElev)
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .background(ArtaColor.bg)
            .overlay {
                if directory.isEmpty { ProgressView().tint(ArtaColor.accent) }
            }
            .searchable(text: $query, prompt: "Buscar persona")
            .navigationTitle("Responsables")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    if !selection.isEmpty {
                        Button("Quitar todos") { selection = [] }
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Listo") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }

    private func row(_ person: DirectoryPerson) -> some View {
        HStack(spacing: 12) {
            Avatar(name: person.name, size: 32)
            VStack(alignment: .leading, spacing: 2) {
                Text(person.name).foregroundStyle(ArtaColor.text)
                if let title = person.title, !title.isEmpty {
                    Text(title).font(.caption).foregroundStyle(ArtaColor.muted)
                }
            }
            Spacer()
            if let index = selection.firstIndex(of: person.id) {
                if index == 0 { StatusPill(text: "Principal", tone: .accent) }
                Image(systemName: "checkmark.circle.fill").foregroundStyle(ArtaColor.accent)
            } else {
                Image(systemName: "circle").foregroundStyle(ArtaColor.muted)
            }
        }
        .contentShape(Rectangle())
    }

    private func toggle(_ id: String) {
        Haptics.tap()
        if let index = selection.firstIndex(of: id) {
            selection.remove(at: index)
        } else {
            selection.append(id)
        }
    }
}
