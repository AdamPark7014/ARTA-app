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
    @State private var profile: ModulesProfile?
    @State private var scope: Scope = .mine
    @State private var filter: Filter = .open
    @State private var query = ""
    @State private var tasks: [ArtaTask] = []
    @State private var loading = true
    @State private var error: String?
    @State private var showCreate = false
    @State private var flash: String?
    /// La recarga falló con la lista ya en pantalla.
    @State private var refreshError: String?

    private var scopes: [Scope] { profile?.seesTeamTasks == true ? Scope.allCases : [.mine, .requested] }

    var body: some View {
        content
            .artaScreenBackground(glow: false)
            .navigationTitle("Tareas")
            // Como la web: título grande, «Nueva tarea», el mosaico de hoy y debajo el mosaico de controles.
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    // El API responde 403 a quien no crea tareas (carpetas, practicante, contenido y catering).
                    if profile?.canCreateTasks != false {
                        Button {
                            Haptics.tap()
                            showCreate = true
                        } label: {
                            Image(systemName: "plus")
                        }
                        .accessibilityLabel("Nueva tarea")
                    }
                }
            }
            .sheet(isPresented: $showCreate) {
                TaskFormSheet(mode: .create(eventId: nil)) { created in
                    if belongsToScope(created) { tasks.insert(created, at: 0) }
                    showFlash(created.people.isEmpty
                        ? "Tarea creada"
                        : "Tarea asignada a \(created.people.map(\.name).joined(separator: ", "))")
                }
            }
            .task { await load() }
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

    // MARK: Contenido

    @ViewBuilder
    private var content: some View {
        if loading && tasks.isEmpty {
            ModuleSkeletonList()
        } else if let error, tasks.isEmpty {
            ModuleErrorView(message: error) {
                Task { await load(resetting: true) }
            }
        } else {
            // Tarjetas propias en vez de la lista agrupada del sistema: esquinas de la entidad
            // (16 en ARTA, 6 en Auditorio) y encabezados «cap» con su contador, como el resto.
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 10) {
                    if let refreshError {
                        InlineErrorRow(message: refreshError) {
                            Task { await load() }
                        }
                    }
                    if profile?.canCreateTasks != false {
                        quickAdd
                    }
                    // Sin el mosaico «Para hoy / N»: repetía la cabecera del grupo y los filtros (revisión 05-12-2026).
                    header
                    ForEach(groups, id: \.bucket) { group in
                        CardSection(title: group.bucket.title, count: group.tasks.count, alert: group.bucket == .overdue,
                                    items: group.tasks, dividerInset: 36, rowPadding: ArtaSpace.s) { task in
                            Button {
                                router.open(AppRoute.task(task.id))
                            } label: {
                                TaskRow(task: task)
                            }
                            .buttonStyle(ArtaPressStyle(scale: 0.99))
                            // Para la prueba de interfaz de las capturas (detalle de tarea).
                            .accessibilityIdentifier("task-row-\(task.id)")
                        }
                    }
                    if groups.isEmpty {
                        emptyView
                            .frame(minHeight: 360)
                    }
                }
                .padding(.horizontal, ArtaLayout.gutter)
                .padding(.top, ArtaSpace.s)
                .padding(.bottom, ArtaSpace.l)
            }
            .refreshable { await load() }
            .artaTabBarScrim(glow: false)
            .flashToast(flash)
        }
    }

    /// El mosaico blanco de controles de la web (`.tk-bar`): segmentado, búsqueda y filtros con su cuenta.
    private var header: some View {
        VStack(spacing: 8) {
            if scopes.count > 1 {
                Picker("Vista", selection: $scope) {
                    ForEach(scopes) { s in
                        Text(s.title).tag(s)
                    }
                }
                .pickerStyle(.segmented)
            }
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(ArtaColor.tertiary)
                TextField("Buscar tarea o persona", text: $query)
                    .font(.system(size: 17))
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                if !query.isEmpty {
                    Button { query = "" } label: {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(ArtaColor.tertiary)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Borrar búsqueda")
                }
            }
            .padding(.horizontal, 12)
            .frame(minHeight: 44)
            .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(ArtaColor.lineStrong, lineWidth: 1))
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(Filter.allCases) { f in
                        chip(f)
                    }
                }
            }
        }
        .padding(8)
        .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    /// «Nueva tarea: escribe qué hay que hacer», el campo de arriba de la web; abre el formulario.
    private var quickAdd: some View {
        Button {
            Haptics.tap()
            showCreate = true
        } label: {
            HStack(spacing: 12) {
                Image(systemName: "plus")
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(ArtaColor.tertiary)
                Text("Nueva tarea: escribe qué hay que hacer")
                    .font(.system(size: 16))
                    .foregroundStyle(ArtaColor.tertiary)
                    .lineLimit(1)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 16)
            .frame(minHeight: 52)
            .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .buttonStyle(ArtaPressStyle(scale: 0.99))
        .accessibilityLabel("Nueva tarea")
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

    /// El dato que manda (mosaico de tinta de la web): lo que vence hoy o ya venció; en «Las que pedí»,
    /// las entregas que esperan tu visto bueno.
    private var inkTile: some View {
        let overdue = tasks.filter { DueBucket.of($0) == .overdue }.count
        let today = tasks.filter { DueBucket.of($0) == .today }.count
        let open = tasks.filter { !$0.isDone }.count
        let review = tasks.filter { $0.isPendingApproval }.count
        let requested = scope == .requested
        let value = requested ? review : overdue + today
        return HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(requested ? "Por aprobar" : "Para hoy")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(.white)
                Group {
                    if requested {
                        Text(review == 0 ? "Ninguna entrega espera tu visto bueno" : review == 1 ? "Una entrega espera tu visto bueno" : "\(review) entregas esperan tu visto bueno")
                    } else if overdue > 0 || today > 0 {
                        (overdue > 0 ? Text(overdue == 1 ? "1 vencida" : "\(overdue) vencidas").foregroundColor(Color(hex: 0xFF6961)) : Text(""))
                            + Text(overdue > 0 && today > 0 ? " y " : "")
                            + Text(today > 0 ? "\(today) de hoy" : "")
                    } else {
                        Text(open > 0 ? "Nada vence hoy. \(open) \(open == 1 ? "pendiente" : "pendientes") en total" : "Nada vence hoy")
                    }
                }
                .font(.system(size: 15))
                .foregroundStyle(EventsInk.muted)
            }
            Spacer(minLength: 8)
            Text("\(value)")
                .font(.system(size: 28, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(.white)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(EventsInk.ink, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    /// Píldora de filtro de la web: blanca con filete; la elegida con filete oscuro. La cuenta de vencidas en rojo.
    private func chip(_ f: Filter) -> some View {
        let n = count(f)
        let on = f == filter
        return Button {
            withAnimation(.snappy(duration: 0.22)) { filter = f }
            Haptics.selection()
        } label: {
            HStack(spacing: 8) {
                Text(f.title)
                    .font(.system(size: 16, weight: on ? .semibold : .regular))
                    .foregroundStyle(ArtaColor.text)
                if n > 0 {
                    Text("\(n)")
                        .font(.system(size: 14, weight: .semibold))
                        .monospacedDigit()
                        .foregroundStyle(f == .overdue ? Color(hex: 0xC4170C) : ArtaColor.muted)
                }
            }
            .padding(.horizontal, 16)
            .frame(minHeight: 44)
            .background(on ? ArtaColor.surface2.opacity(0.5) : ArtaColor.bgElev, in: Capsule())
            .overlay(Capsule().stroke(on ? EventsInk.ink : ArtaColor.line, lineWidth: on ? 1.5 : 1))
        }
        .buttonStyle(ArtaPressStyle(scale: 0.97))
        .accessibilityAddTraits(on ? .isSelected : [])
        .accessibilityIdentifier("tasks-filter-\(f.rawValue)")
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
                       })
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
        if let state = TaskInfo.webState(task), state.plain {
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

    /// El renglón de la web (`TaskRow.tsx`): círculo (lleno si ya se entregó o se hizo), título de 16,
    /// «vence hoy · evento · estado» en 13, la píldora si pide atención y la cara gris de quien la tiene.
    var body: some View {
        let closed = task.isDone || task.isPendingApproval
        HStack(alignment: .center, spacing: 16) {
            Circle()
                .fill(closed ? ArtaColor.muted : Color.clear)
                .overlay(Circle().stroke(closed ? Color.clear : ArtaColor.tertiary, lineWidth: 1.5))
                .frame(width: 24, height: 24)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(task.title)
                    .strikethrough(task.isDone, color: ArtaColor.tertiary)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(task.isDone ? ArtaColor.muted : ArtaColor.text)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                if let meta {
                    meta
                        .font(.system(size: 13))
                        .monospacedDigit()
                        .lineLimit(1)
                }
                if !task.isDone, let note = task.rejectionNote, !note.isEmpty {
                    Text("Corrección: \(note)")
                        .font(.system(size: 13))
                        .foregroundStyle(ArtaColor.danger)
                        .lineLimit(2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let state = TaskInfo.webState(task), !state.plain {
                StatusPill(text: state.label, tone: state.tone)
            }
            if let initials {
                Text(initials)
                    .font(.system(size: 12, weight: .semibold))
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
    @State private var dueDate = Date()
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
