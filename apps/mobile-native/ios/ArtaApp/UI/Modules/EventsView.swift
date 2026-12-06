import SwiftUI

/// Eventos en lista (actuales, pasados, todos; como la web) o en calendario mensual con las notas del equipo.
struct EventsView: View {
    enum Mode {
        case list, calendar
    }

    enum Scope: String, CaseIterable, Identifiable {
        case active = "Actuales"
        case past = "Pasados"
        case all = "Todos"
        var id: String { rawValue }

        /// Revisión 05-12-2026 (maqueta aprobada): «Próximos / Pasados / Todos».
        var title: String { self == .active ? "Próximos" : rawValue }
    }

    @EnvironmentObject private var router: AppRouter
    @Environment(\.artaTabActive) private var tabActive
    /// La pestaña Eventos (encabezado propio); `false` cuando se abre encima de otra pantalla (calendario de Inicio, Todo).
    let isRoot: Bool
    @State private var mode: Mode = .list
    @State private var scope: Scope = .active
    @State private var query = ""
    @State private var searchOpen = false
    /// Avance de formatos por evento (`analytics/overview`); complemento: si falla, la lista ya está.
    @State private var progress: [String: Double] = [:]
    /// Cuántos formatos tiene cada evento (`analytics/overview`, `checklistCount`).
    @State private var formatCounts: [String: Int] = [:]
    @State private var formatsDone: [String: Int] = [:]
    /// Órdenes por autorizar por evento (solo para quien las autoriza).
    @State private var pendingOrders: [String: Int] = [:]
    @State private var profile: ModulesProfile?
    @State private var events: [ArtaEvent] = []
    @State private var loading = true
    @State private var loaded = false
    @State private var error: String?
    @State private var refreshError: String?
    @State private var month: Date = MonthGrid.startOfMonth(artaNow())
    @State private var selectedDay: Date = MonthGrid.calendar.startOfDay(for: artaNow())
    @State private var notes: [CalendarNote] = []
    @State private var notesError: String?
    @State private var editingNote: NoteDraft?

    /// `scope`: active | past (como `/events?scope=`); `calendar`: abre en el mes en vez de la lista.
    init(scope: String? = nil, calendar: Bool = false, isRoot: Bool = false) {
        self.isRoot = isRoot
        _mode = State(initialValue: calendar ? .calendar : .list)
        _scope = State(initialValue: scope == "past" ? .past : scope == "all" ? .all : .active)
    }

    /// Solo la entidad activa: las notas y los eventos ya no se juntan entre Arta y Auditorio.
    private var noteEntities: [String] { profile?.activeEventEntity.map { [$0] } ?? [] }

    private var searched: [ArtaEvent] {
        let q = Self.fold(query.moduleTrimmed)
        guard !q.isEmpty else { return events }
        return events.filter { e in
            let haystack = [e.name, e.artist, e.promoter, e.venue, e.city].compactMap { $0 }.joined(separator: " ")
            return Self.fold(haystack).contains(q)
        }
    }

    private var scoped: [ArtaEvent] {
        let rows = searched.filter { scope == .all || EventWebText.isPast($0) == (scope == .past) }
        let byStart: (ArtaEvent, ArtaEvent) -> Bool = {
            (parseDate($0.startsAt) ?? .distantFuture) < (parseDate($1.startsAt) ?? .distantFuture)
        }
        if scope == .past {
            return rows.sorted { (parseDate($0.startsAt) ?? .distantPast) > (parseDate($1.startsAt) ?? .distantPast) }
        }
        return rows.sorted(by: byStart)
    }

    // MARK: Cuerpo (revisión 05-12-2026, maqueta aprobada)

    // Eventos: segmentado Próximos / Pasados / Todos, secciones «Esta semana» y «Después», cada evento con su póster, su
    // fecha, su avance de formatos y, si aplica, «1 orden por autorizar»; el «+» morado de arriba abre el alta que ya existe.
    // En la pestaña (`isRoot`) el encabezado es propio; abierto encima de otra pantalla (el calendario de Inicio), conserva
    // la barra de navegación con su botón «atrás».

    private var module: ModuleStyle { ModuleTint.style(tab: .eventos) }

    /// Puede crear eventos: el alta vive en la web (`/events/new`), como en el menú de «Todo».
    private var canCreateEvent: Bool {
        profile?.activeEventEntity != nil && profile?.can("event.create") == true
    }

    private func openNewEvent() {
        Haptics.tap()
        router.open(AppRoute.web(path: "/events/new", title: "Nuevo evento"))
    }

    var body: some View {
        Group {
            if mode == .calendar && loaded {
                calendarContent
            } else {
                listShell
            }
        }
        .artaScreenBackground(glow: false)
        // El título queda para el botón «atrás» de lo que se abre encima; en la pestaña el encabezado es propio.
        .navigationTitle(mode == .list ? "Eventos" : "Calendario")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(isRoot ? .hidden : .automatic, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                // Solo cuando se abre encima de otra pantalla (calendario de Inicio): en la pestaña no hay barra.
                if !isRoot {
                    Button {
                        Haptics.selection()
                        withAnimation(.snappy(duration: 0.22)) { mode = mode == .list ? .calendar : .list }
                    } label: {
                        Image(systemName: mode == .list ? "calendar" : "list.bullet")
                    }
                    .accessibilityLabel(mode == .list ? "Ver calendario" : "Ver lista")
                }
            }
        }
        .task(id: tabActive) {
            guard tabActive else { return }
            if !loaded { await load() }
        }
        .sheet(item: $editingNote) { draft in
            CalendarNoteSheet(
                draft: draft,
                entities: noteEntities,
                onSaved: { saved in
                    if let index = notes.firstIndex(where: { $0.id == saved.id }) {
                        notes[index] = saved
                    } else {
                        notes.append(saved)
                    }
                },
                onDeleted: { id in
                    notes.removeAll { $0.id == id }
                }
            )
        }
    }

    // MARK: Lista

    private var listShell: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: ArtaSpace.m) {
                if isRoot { rootHeader }
                if loaded { controls }
                stateOrRows
            }
            .padding(.horizontal, ArtaLayout.gutter)
            .padding(.top, isRoot ? 0 : ArtaSpace.s)
            .padding(.bottom, ArtaSpace.l)
        }
        .refreshable { await load() }
        .artaTabBarScrim(glow: false)
    }

    /// «3 próximos · 2 en 7 días» (ronda 6: «esta semana» engañaba; es una ventana de 7 días, no la semana de calendario).
    private var headerSubtitle: String? {
        guard loaded else { return nil }
        let upcoming = events.filter { !EventWebText.isPast($0) && $0.status != "CANCELLED" }
        if upcoming.isEmpty { return "Sin eventos próximos" }
        let week = upcoming.filter { Self.isThisWeek($0) }.count
        return "\(upcoming.count) \(upcoming.count == 1 ? "próximo" : "próximos") · \(week) en 7 días"
    }

    private var rootHeader: some View {
        ArtaScreenHeader("Eventos", subtitle: headerSubtitle, module: module) {
            ArtaRoundButton(
                systemImage: (searchOpen || !query.isEmpty) ? "xmark" : "magnifyingglass",
                label: (searchOpen || !query.isEmpty) ? "Cerrar búsqueda" : "Buscar evento",
                identifier: "events-search"
            ) {
                if searchOpen || !query.isEmpty {
                    query = ""
                    searchOpen = false
                } else {
                    searchOpen = true
                }
            }
            if canCreateEvent {
                ArtaRoundButton(systemImage: "plus", label: "Nuevo evento", fill: module.fill, glyph: module.onFill, identifier: "events-new") {
                    openNewEvent()
                }
            }
        }
    }

    @ViewBuilder
    private var controls: some View {
        if mode == .list {
            ArtaSegmented(
                options: Scope.allCases,
                selection: $scope,
                title: { $0.title },
                identifier: { "events-scope-\($0.id)" }
            )
            if searchOpen || !query.isEmpty {
                ArtaSearchField(prompt: "Buscar por evento, artista o recinto", text: $query, autofocus: true)
            }
        }
    }

    @ViewBuilder
    private var stateOrRows: some View {
        if !loaded && loading {
            ArtaSkeletonRows(rows: 3, leading: .poster)
        } else if !loaded, let error {
            ModuleErrorView(message: error, module: module) {
                Task { await load(showSkeleton: true) }
            }
            .frame(minHeight: 360)
        } else {
            listRows
        }
    }

    @ViewBuilder
    private var listRows: some View {
        let rows = scoped
        if let refreshError {
            InlineErrorRow(message: refreshError) {
                Task { await load() }
            }
        }
        if rows.isEmpty {
            if canCreateEvent && query.moduleTrimmed.isEmpty && scope != .past {
                EmptyState(
                    icon: "calendar",
                    title: emptyTitle,
                    message: emptyMessage,
                    actionTitle: "Nuevo evento",
                    action: { openNewEvent() },
                    module: module
                )
                .frame(minHeight: 360)
            } else {
                ModuleEmptyView(icon: "calendar", title: emptyTitle, message: emptyMessage)
                    .frame(minHeight: 360)
            }
        } else {
            ForEach(sections(for: rows)) { section in
                eventSection(section)
            }
        }
    }

    private struct EventSectionData: Identifiable {
        let title: String?
        let rows: [ArtaEvent]

        var id: String { title ?? "todos" }
    }

    /// En curso o dentro de los próximos 7 días (y que no se ha ido).
    private static func isThisWeek(_ event: ArtaEvent) -> Bool {
        guard !EventWebText.isPast(event), let start = parseDate(event.startsAt) else { return false }
        return MDate.daysFromToday(start) <= 7
    }

    /// «Próximos 7 días» y «Después»; en «Todos», lo que ya pasó al final; en «Pasados», los cancelados aparte.
    private func sections(for rows: [ArtaEvent]) -> [EventSectionData] {
        var out: [EventSectionData] = []
        if scope == .past {
            let done: [ArtaEvent] = rows.filter { $0.status != "CANCELLED" }
            let cancelled: [ArtaEvent] = rows.filter { $0.status == "CANCELLED" }
            if !done.isEmpty { out.append(EventSectionData(title: nil, rows: done)) }
            if !cancelled.isEmpty { out.append(EventSectionData(title: "Cancelados", rows: cancelled)) }
            return out
        }
        let week: [ArtaEvent] = rows.filter { Self.isThisWeek($0) }
        let later: [ArtaEvent] = rows.filter { !Self.isThisWeek($0) && !EventWebText.isPast($0) }
        let past: [ArtaEvent] = rows.filter { EventWebText.isPast($0) }
        if !week.isEmpty { out.append(EventSectionData(title: "Próximos 7 días", rows: week)) }
        if !later.isEmpty { out.append(EventSectionData(title: "Después", rows: later)) }
        if !past.isEmpty { out.append(EventSectionData(title: "Pasados", rows: past)) }
        return out
    }

    private func eventSection(_ section: EventSectionData) -> some View {
        VStack(alignment: .leading, spacing: ArtaSpace.s) {
            if let title = section.title {
                Text(title)
                    .font(.arta(13, .semibold))
                    .foregroundStyle(ArtaColor.muted)
                    .padding(.horizontal, 4)
                    .accessibilityAddTraits(.isHeader)
            }
            VStack(spacing: 0) {
                ForEach(section.rows) { event in
                    if event.id != section.rows.first?.id {
                        ArtaDivider(leading: 82)
                    }
                    Button {
                        router.open(AppRoute.event(event.id))
                    } label: {
                        eventCard(event)
                    }
                    .buttonStyle(ArtaPressStyle(scale: 0.99))
                    .accessibilityIdentifier("events-row-\(event.id)")
                }
            }
            .moduleCard()
        }
    }

    /// Póster, nombre, «mié 9 dic · 20:30 · Foro Jardín Quetzal», avance de formatos y lo que espera tu autorización.
    private func eventCard(_ e: ArtaEvent) -> some View {
        let known = formatCounts[e.id] != nil || progress[e.id] != nil
        let showProgress = known && scope != .past && e.status != "CANCELLED" && !EventWebText.isPast(e)
        let waiting = pendingOrders[e.id] ?? 0
        return HStack(alignment: .center, spacing: 12) {
            EventPoster(name: e.name, width: 58, height: 76, imagePath: e.posterUrl)
            VStack(alignment: .leading, spacing: 2) {
                Text(e.name)
                    .font(.arta(16, .semibold))
                    .foregroundStyle(ArtaColor.text)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                Text(EventWebText.shortLine(e))
                    .font(.arta(13, .regular))
                    .monospacedDigit()
                    .foregroundStyle(ArtaColor.muted)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                if showProgress {
                    EventFormatsLine(formats: formatCounts[e.id], progress: progress[e.id], done: formatsDone[e.id])
                        .padding(.top, 6)
                }
                if waiting > 0 {
                    ArtaTag(text: waiting == 1 ? "1 orden por autorizar" : "\(waiting) órdenes por autorizar", tone: .warn)
                        .padding(.top, 6)
                }
                if let status = e.status, ["DRAFT", "CLOSED", "CANCELLED"].contains(status) {
                    StatusPill(text: EventInfo.statusLabel(status), tone: EventInfo.statusTone(status))
                        .padding(.top, 6)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(12)
        .contentShape(Rectangle())
    }

    /// Pasados: los cancelados al final, en su propio grupo (como la web).
    private func listGroups(_ rest: [ArtaEvent]) -> [(title: String?, rows: [ArtaEvent])] {
        guard scope == .past else { return [(title: nil, rows: rest)] }
        let done: [ArtaEvent] = rest.filter { $0.status != "CANCELLED" }
        let cancelled: [ArtaEvent] = rest.filter { $0.status == "CANCELLED" }
        var out: [(title: String?, rows: [ArtaEvent])] = []
        if !done.isEmpty { out.append((title: nil, rows: done)) }
        if !cancelled.isEmpty { out.append((title: "Cancelados", rows: cancelled)) }
        return out
    }

    /// El show más cercano que no se ha ido ni se canceló (`lead` de la web).
    private func leadEvent(_ rows: [ArtaEvent]) -> ArtaEvent? {
        let today = MonthGrid.calendar.startOfDay(for: artaNow())
        return rows.first { e in
            guard e.status != "CANCELLED", let s = parseDate(e.startsAt) else { return false }
            return MonthGrid.calendar.startOfDay(for: parseDate(e.endsAt) ?? s) >= today
        }
    }

    private var emptyTitle: String {
        if !query.moduleTrimmed.isEmpty { return "Nada con esa búsqueda" }
        switch scope {
        case .past: return "Aún no hay eventos pasados"
        default: return "Aún no hay eventos en \(EntityContext.entity == .arta ? "ARTA" : "el Auditorio")"
        }
    }

    private var emptyMessage: String {
        if noteEntities.isEmpty { return "Tu rol no opera eventos en \(EntityContext.entity.shortName)." }
        if !query.moduleTrimmed.isEmpty { return "Prueba con el nombre del artista o del recinto." }
        if scope == .past { return "Los eventos aparecen aquí al terminar o al cancelarse." }
        return "Cada evento reúne sus formatos, órdenes de compra, campaña y tareas."
    }

    // MARK: Calendario

    private var calendarContent: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                monthHeader
                VStack(spacing: 6) {
                    HStack(spacing: 4) {
                        ForEach(0..<7, id: \.self) { index in
                            Text(MonthGrid.weekdaySymbols[index])
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(ArtaColor.muted)
                                .frame(maxWidth: .infinity)
                        }
                    }
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 7), spacing: 4) {
                        ForEach(MonthGrid.days(for: month), id: \.self) { day in
                            dayCell(day)
                        }
                    }
                }
                .artaCard(padding: 12)
                dayAgenda
            }
            .padding(.horizontal, ArtaLayout.gutter)
            .padding(.vertical, ArtaSpace.l)
        }
        .artaTabBarScrim(glow: false)
        .refreshable {
            await load()
            await loadNotes()
        }
        .task(id: month) { await loadNotes() }
    }

    private var monthHeader: some View {
        HStack(spacing: 12) {
            Button {
                shiftMonth(-1)
            } label: {
                Image(systemName: "chevron.left")
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel("Mes anterior")
            Spacer()
            Text(MDate.monthTitle(month))
                .font(.headline)
                .foregroundStyle(ArtaColor.text)
            Spacer()
            Button {
                shiftMonth(1)
            } label: {
                Image(systemName: "chevron.right")
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel("Mes siguiente")
            Button {
                Haptics.tap()
                month = MonthGrid.startOfMonth(artaNow())
                selectedDay = MonthGrid.calendar.startOfDay(for: artaNow())
            } label: {
                Text("Hoy")
                    .font(.subheadline.weight(.semibold))
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
            }
        }
        .foregroundStyle(ModuleTint.style(for: "/events").ink)
        .buttonStyle(.plain)
    }

    private func dayCell(_ day: Date) -> some View {
        let cal = MonthGrid.calendar
        let inMonth = cal.isDate(day, equalTo: month, toGranularity: .month)
        let isToday = ArtaClock.isToday(day)
        let isSelected = cal.isDate(day, inSameDayAs: selectedDay)
        let hasEvents = !events(on: day).isEmpty
        let key = MDate.ymdString(day)
        let hasNotes = notes.contains { $0.date.hasPrefix(key) }
        let numberColor: Color = isSelected ? ArtaColor.onAccent : (inMonth ? ArtaColor.text : ArtaColor.tertiary.opacity(0.6))
        return Button {
            Haptics.tap()
            selectedDay = day
            if !inMonth { month = MonthGrid.startOfMonth(day) }
        } label: {
            VStack(spacing: 3) {
                Text(MDate.dayNumber(day))
                    .font(.subheadline.weight(isToday ? .bold : .regular))
                    .monospacedDigit()
                    .foregroundStyle(numberColor)
                // Punto lleno = evento; punto de contorno = nota (monocromo, sin colores).
                HStack(spacing: 3) {
                    Circle()
                        .fill(hasEvents ? (isSelected ? ArtaColor.onAccent : ModuleTint.style(for: "/events").ink) : Color.clear)
                        .frame(width: 5, height: 5)
                    Circle()
                        .strokeBorder(hasNotes ? (isSelected ? ArtaColor.onAccent : ModuleTint.style(for: "/events").ink) : Color.clear, lineWidth: 1)
                        .frame(width: 5, height: 5)
                }
            }
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(RoundedRectangle(cornerRadius: ArtaRadius.item, style: .continuous).fill(isSelected ? AnyShapeStyle(ModuleTint.style(for: "/events").fill) : AnyShapeStyle(Color.clear)))
            .overlay(RoundedRectangle(cornerRadius: ArtaRadius.item, style: .continuous).strokeBorder(isToday && !isSelected ? ArtaColor.lineStrong : Color.clear, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private var dayAgenda: some View {
        let dayEvents = events(on: selectedDay)
        let key = MDate.ymdString(selectedDay)
        let dayNotes = notes.filter { $0.date.hasPrefix(key) }
        return VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(MDate.longDayTitle(selectedDay))
                    .font(.headline)
                    .foregroundStyle(ArtaColor.text)
                Spacer()
                if !noteEntities.isEmpty {
                    Button {
                        Haptics.tap()
                        editingNote = NoteDraft(date: selectedDay, note: nil)
                    } label: {
                        Label("Nota", systemImage: "plus")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(ModuleTint.style(for: "/events").ink)
                            .artaHitArea(dx: ArtaSpace.s, dy: ArtaSpace.m)
                    }
                    .buttonStyle(ArtaPressStyle(scale: 0.97))
                }
            }
            if let notesError {
                Label(notesError, systemImage: "exclamationmark.triangle.fill")
                    .font(.footnote)
                    .foregroundStyle(ArtaColor.danger)
            }
            if dayEvents.isEmpty && dayNotes.isEmpty {
                Text("Sin eventos ni notas este día.")
                    .font(.subheadline)
                    .foregroundStyle(ArtaColor.muted)
            }
            ForEach(dayEvents) { event in
                Button {
                    router.open(AppRoute.event(event.id))
                } label: {
                    EventRow(event: event)
                        .artaCard(padding: 12)
                }
                .buttonStyle(ArtaPressStyle(scale: 0.99))
            }
            ForEach(dayNotes) { note in
                Button {
                    editingNote = NoteDraft(date: selectedDay, note: note)
                } label: {
                    noteRow(note)
                }
                .buttonStyle(ArtaPressStyle(scale: 0.99))
            }
        }
    }

    private func noteRow(_ note: CalendarNote) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: "note.text")
                .foregroundStyle(ArtaColor.muted)
                .frame(width: 24)
            VStack(alignment: .leading, spacing: 3) {
                Text(note.text)
                    .font(.subheadline)
                    .foregroundStyle(ArtaColor.text)
                    .multilineTextAlignment(.leading)
                let author = note.updatedBy?.name ?? note.createdBy?.name
                Text([EntityInfo.label(note.entity), author].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(.caption)
                    .foregroundStyle(ArtaColor.muted)
            }
            Spacer(minLength: 4)
            Image(systemName: "pencil")
                .font(.caption)
                .foregroundStyle(ArtaColor.muted)
        }
        .artaCard(padding: 12)
        .contentShape(Rectangle())
    }

    private func events(on day: Date) -> [ArtaEvent] {
        let cal = MonthGrid.calendar
        let target = cal.startOfDay(for: day)
        return searched.filter { e in
            guard let start = parseDate(e.startsAt) else { return false }
            let first = cal.startOfDay(for: start)
            let last = cal.startOfDay(for: parseDate(e.endsAt) ?? start)
            return target >= first && target <= max(first, last)
        }
    }

    private func shiftMonth(_ delta: Int) {
        Haptics.tap()
        guard let next = MonthGrid.calendar.date(byAdding: .month, value: delta, to: month) else { return }
        month = MonthGrid.startOfMonth(next)
        let today = artaNow()
        if MonthGrid.calendar.isDate(today, equalTo: month, toGranularity: .month) {
            selectedDay = MonthGrid.calendar.startOfDay(for: today)
        } else {
            selectedDay = month
        }
    }

    // MARK: Datos

    private func loadProgress(entity: String) async {
        guard let o = try? await ApiClient.shared.homeOverview(entity: entity) else { return }
        let health = o.eventHealth ?? []
        progress = Dictionary(health.map { ($0.id, $0.avgProgress?.value ?? 0) }, uniquingKeysWith: { a, _ in a })
        formatCounts = Dictionary(
            health.compactMap { event in event.checklistCount.map { (event.id, $0) } },
            uniquingKeysWith: { a, _ in a }
        )
        formatsDone = Dictionary(
            health.compactMap { event in event.checklistsDone.map { (event.id, $0) } },
            uniquingKeysWith: { a, _ in a }
        )
    }

    /// «1 orden por autorizar»: solo a quien las autoriza (mismo candado que Inicio y Aprobaciones). Si falla, no se enseña.
    private func loadPendingOrders(_ me: ModulesProfile, entity: String) async {
        guard me.authorizesPO(entity: entity), let rows = try? await ApiClient.shared.purchaseOrders(entity: entity) else {
            pendingOrders = [:]
            return
        }
        var counts: [String: Int] = [:]
        for row in rows where row.isPending && !row.isEventClosed {
            if let eventId = row.eventId { counts[eventId, default: 0] += 1 }
        }
        pendingOrders = counts
    }

    private func load(showSkeleton: Bool = false) async {
        if showSkeleton {
            loading = true
            error = nil
        }
        do {
            let me = try await ModulesProfileStore.shared.load()
            profile = me
            if let entity = me.activeEventEntity {
                events = try await ApiClient.shared.events(scope: "all", entity: entity)
                Task { await loadProgress(entity: entity) }
                Task { await loadPendingOrders(me, entity: entity) }
            } else {
                events = []
            }
            loaded = true
            error = nil
            refreshError = nil
        } catch {
            if !error.isModuleCancellation {
                if loaded { refreshError = error.userMessage } else { self.error = error.userMessage }
            }
        }
        loading = false
    }

    /// Notas de la entidad activa (el API exige una) para las semanas visibles del mes.
    private func loadNotes() async {
        guard let me = profile else { return }
        let days = MonthGrid.days(for: month)
        guard let first = days.first, let last = days.last else { return }
        let from = MDate.ymdString(first)
        let to = MDate.ymdString(last)
        guard let entity = me.activeEventEntity else {
            notes = []
            notesError = nil
            return
        }
        do {
            var list = try await ApiClient.shared.calendarNotes(entity: entity, from: from, to: to)
            for index in list.indices where list[index].entity == nil {
                list[index].entity = entity
            }
            notes = list
            notesError = nil
        } catch {
            if !error.isModuleCancellation { notesError = error.userMessage }
        }
    }

    // MARK: Reglas (mismas que `apps/web/app/(app)/events/page.tsx`)

    private static func fold(_ s: String) -> String {
        s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
    }
}

// MARK: - Fila de evento (también la usa Inicio)

struct EventRow: View {
    let event: ArtaEvent

    private var place: String {
        [event.venue, event.city].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }

    private var startDate: Date? { parseDate(event.startsAt) }

    var body: some View {
        HStack(spacing: 12) {
            VStack(spacing: 0) {
                if let startDate {
                    Text(MDate.shortMonth(startDate))
                        .font(.arta(12, .medium))
                        .foregroundStyle(ArtaColor.tertiary)
                    Text(MDate.dayNumber(startDate))
                        .font(.arta(20, .semibold))
                        .monospacedDigit()
                        .foregroundStyle(ArtaColor.text)
                } else {
                    // Sin fecha: el ícono en vez de una raya suelta (al lado dice «Sin fecha»).
                    Image(systemName: "calendar")
                        .font(.system(size: 17, weight: .regular))
                        .foregroundStyle(ArtaColor.tertiary)
                        .accessibilityHidden(true)
                }
            }
            .frame(width: 46, height: 50)
            .background(RoundedRectangle(cornerRadius: ArtaRadius.item, style: .continuous).fill(ArtaColor.surface2))

            VStack(alignment: .leading, spacing: 3) {
                Text(event.name)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(ArtaColor.text)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                Text(MDate.eventWhen(event.startsAt, event.endsAt))
                    .font(.caption.weight(.medium))
                    .monospacedDigit()
                    .foregroundStyle(ArtaColor.muted)
                if !place.isEmpty {
                    Text(place)
                        .font(.caption)
                        .foregroundStyle(ArtaColor.tertiary)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .layoutPriority(1)
            VStack(alignment: .trailing, spacing: 4) {
                if let status = event.status, !status.isEmpty, status != "ACTIVE" {
                    StatusPill(text: EventInfo.statusLabel(status), tone: EventInfo.statusTone(status))
                }
                if let entity = event.entity {
                    Text(EntityInfo.label(entity))
                        .font(.caption2)
                        .foregroundStyle(ArtaColor.tertiary)
                }
            }
        }
        .contentShape(Rectangle())
    }
}

enum EventInfo {
    static func statusLabel(_ status: String?) -> String {
        switch status ?? "" {
        case "DRAFT": return "Borrador"
        case "ACTIVE": return "Activo"
        case "CLOSED": return "Cerrado"
        case "CANCELLED": return "Cancelado"
        default: return status ?? ""
        }
    }

    static func statusTone(_ status: String?) -> PillTone {
        switch status ?? "" {
        case "ACTIVE": return .ok
        case "CLOSED": return .info
        case "CANCELLED": return .danger
        default: return .neutral
        }
    }
}

// MARK: - Cuadrícula del mes (lunes primero, como `MonthCalendar.tsx` de la web)

enum MonthGrid {
    static let weekdaySymbols = ["L", "M", "M", "J", "V", "S", "D"]

    static var calendar: Calendar { ArtaClock.calendar }

    static func startOfMonth(_ date: Date) -> Date {
        let cal = calendar
        return cal.date(from: cal.dateComponents([.year, .month], from: date)) ?? cal.startOfDay(for: date)
    }

    /// Seis semanas completas para que la cuadrícula no cambie de alto entre meses.
    static func days(for month: Date) -> [Date] {
        let cal = calendar
        let first = startOfMonth(month)
        let offset = (cal.component(.weekday, from: first) + 5) % 7
        guard let gridStart = cal.date(byAdding: .day, value: -offset, to: first) else { return [] }
        return (0..<42).compactMap { cal.date(byAdding: .day, value: $0, to: gridStart) }
    }
}

// MARK: - Nota del calendario

struct NoteDraft: Identifiable {
    let id = UUID()
    let date: Date
    let note: CalendarNote?
}

struct CalendarNoteSheet: View {
    let draft: NoteDraft
    let entities: [String]
    let onSaved: (CalendarNote) -> Void
    let onDeleted: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var text: String
    @State private var entity: String
    @State private var saving = false
    @State private var error: String?
    @State private var confirmDelete = false

    private static let maxLength = 500

    init(draft: NoteDraft, entities: [String], onSaved: @escaping (CalendarNote) -> Void, onDeleted: @escaping (String) -> Void) {
        self.draft = draft
        self.entities = entities
        self.onSaved = onSaved
        self.onDeleted = onDeleted
        _text = State(initialValue: draft.note?.text ?? "")
        _entity = State(initialValue: draft.note?.entity ?? entities.first ?? "")
    }

    private var canSave: Bool {
        !text.moduleTrimmed.isEmpty && !entity.isEmpty && !saving
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Label(MDate.longDayTitle(draft.date), systemImage: "calendar")
                        .foregroundStyle(ArtaColor.text)
                }
                .listRowBackground(ArtaColor.bgElev)

                if draft.note == nil && entities.count > 1 {
                    Section {
                        Picker("Entidad", selection: $entity) {
                            ForEach(entities, id: \.self) { key in
                                Text(EntityInfo.label(key)).tag(key)
                            }
                        }
                        .pickerStyle(.segmented)
                    } header: {
                        ArtaSectionHeader("Calendario")
                    }
                    .listRowBackground(ArtaColor.bgElev)
                }

                Section {
                    TextField("Ensayo, montaje, junta, recordatorio…", text: $text, axis: .vertical)
                        .lineLimit(3...8)
                } header: {
                    ArtaSectionHeader("Nota")
                } footer: {
                    Text("\(text.count)/\(Self.maxLength)")
                }
                .listRowBackground(ArtaColor.bgElev)

                if let error {
                    Section {
                        Text(error).foregroundStyle(ArtaColor.danger)
                    }
                    .listRowBackground(ArtaColor.bgElev)
                }

                if draft.note != nil {
                    Section {
                        Button("Eliminar nota", role: .destructive) {
                            confirmDelete = true
                        }
                    }
                    .listRowBackground(ArtaColor.bgElev)
                }
            }
            .tint(ModuleTint.style(for: "/events").ink)
            .scrollContentBackground(.hidden)
            .background(ArtaColor.bg)
            .navigationTitle(draft.note == nil ? "Nueva nota" : "Editar nota")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if saving {
                        ProgressView()
                    } else {
                        Button("Guardar") {
                            Task { await save() }
                        }
                        .disabled(!canSave)
                    }
                }
            }
            .onChange(of: text) { _, newValue in
                if newValue.count > Self.maxLength { text = String(newValue.prefix(Self.maxLength)) }
            }
            .confirmationDialog("¿Eliminar esta nota?", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("Eliminar", role: .destructive) {
                    Task { await deleteNote() }
                }
                Button("Cancelar", role: .cancel) {}
            } message: {
                Text("Se borra del calendario del equipo.")
            }
            .interactiveDismissDisabled(saving)
        }
    }

    private func save() async {
        let value = text.moduleTrimmed
        guard !value.isEmpty, !entity.isEmpty else { return }
        saving = true
        error = nil
        do {
            var saved: CalendarNote
            if let note = draft.note {
                saved = try await ApiClient.shared.updateCalendarNote(note.id, text: value)
            } else {
                let body = CalendarNoteBody(entity: entity, date: MDate.ymdString(draft.date), text: value)
                saved = try await ApiClient.shared.createCalendarNote(body)
            }
            if saved.entity == nil { saved.entity = draft.note?.entity ?? entity }
            Haptics.success()
            onSaved(saved)
            dismiss()
        } catch {
            Haptics.error()
            self.error = error.userMessage
        }
        saving = false
    }

    private func deleteNote() async {
        guard let note = draft.note else { return }
        saving = true
        error = nil
        do {
            try await ApiClient.shared.deleteCalendarNote(note.id)
            Haptics.warning()
            onDeleted(note.id)
            dismiss()
        } catch {
            Haptics.error()
            self.error = error.userMessage
        }
        saving = false
    }
}
