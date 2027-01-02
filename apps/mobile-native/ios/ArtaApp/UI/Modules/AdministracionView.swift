import SwiftUI

/// Administración (minuta del 14-12-2026 y Adam, 30-12-2026): el dinero de todos los eventos. Abre con el arte de todos y
/// tocar uno despliega lo suyo: pagos, addendums y comprobantes (Adam, 01-01-2027). La abren solo contabilidad y dirección general; el
/// API responde lo mismo. Lo autorizado en cada evento llega solo: aquí se dice de qué caja salió, quién lo entregó y cuándo.
struct AdministracionView: View {
    @EnvironmentObject private var router: AppRouter
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var profile: ModulesProfile?
    @State private var data: AdminPayments?
    @State private var error: String?
    @State private var section: Administracion.Section
    @State private var query = ""
    @State private var showDelivered = false
    @State private var editing: Target?
    @State private var flash: String?
    /// Sube con cada recarga: las secciones que traen lo suyo vuelven a pedirlo.
    @State private var tick = 0

    /// Con evento, la pantalla es la de ese evento; sin él, la entrada.
    private let eventId: String?
    private let entity = EntityContext.entity.rawValue
    static let module = ModuleTint.style(for: "/administracion")

    /// Lo que se está capturando: sin fila es un pago nuevo.
    private struct Target: Identifiable {
        let row: AdminPayment?
        var id: String { row.map { $0.source + $0.id } ?? "nuevo" }
    }

    init(view: String? = nil, eventId: String? = nil) {
        let id = eventId.flatMap { $0.isEmpty ? nil : $0 }
        self.eventId = id
        _section = State(initialValue: .of(view, inEvent: id != nil))
    }

    private var event: AdminEventRef? { data?.events.first { $0.id == eventId } }

    var body: some View {
        Group {
            if let profile, !Rbac.canSeeAdministracion(profile.role) {
                ModuleEmptyView(icon: "lock", title: "No tienes acceso a Administración", message: "La ven solo contabilidad y dirección general.")
                    .frame(maxHeight: .infinity)
            } else {
                screen
            }
        }
        .artaScreenBackground()
        .tint(Self.module.ink)
        .navigationTitle("Administración")
        .navigationBarTitleDisplayMode(.inline)
        .flashToast(flash)
        .task { await load() }
        .sheet(item: $editing) { target in
            if let data {
                PagoSheet(row: target.row, data: data, entity: entity, eventId: event?.id, myName: profile?.fullName ?? "") { text in
                    say(text)
                    Task { await load() }
                }
            }
        }
    }

    private var screen: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: ArtaSpace.m) {
                if let event { header(event, data?.rows ?? []) }
                ScrollViewReader { proxy in
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(Administracion.Section.sections(inEvent: eventId != nil), id: \.self) { s in
                            ArtaChip(title: eventId != nil && s == .payments ? "Pagos" : s.label, isOn: section == s, module: Self.module) { section = s }
                                .accessibilityIdentifier("admin-\(s.rawValue)")
                                .id(s)
                        }
                    }
                    .padding(.horizontal, ArtaLayout.gutter)
                }
                // La sección abierta siempre queda a la vista, aunque se llegue por una liga.
                .onAppear { proxy.scrollTo(section, anchor: .center) }
                .onChange(of: section) { _, s in withAnimation { proxy.scrollTo(s, anchor: .center) } }
                }
                .padding(.horizontal, -ArtaLayout.gutter)
                if let data {
                    if let error { InlineErrorRow(message: error) { Task { await load() } } }
                    if eventId != nil && event == nil {
                        // Una liga a un evento del otro negocio (o borrado): nunca se enseñan los pagos de todos como si fueran suyos.
                        ModuleEmptyView(icon: "star", title: "Ese evento no está aquí", message: "Puede ser del otro negocio. Cámbialo arriba en Inicio y vuelve a abrirlo.")
                            .frame(minHeight: 240)
                    } else {
                    switch section {
                    case .events: wall(data)
                    case .payments: payments(data)
                    case .adendums: if let event { AdminAdendumsPane(event: event, rows: data.rows, tick: tick, open: open) }
                    case .proofs: AdminProofsPane(entity: entity, tick: tick, canPay: profile?.canMarkPaid == true, eventId: eventId, say: say)
                    case .excel: AdminExcelPane(tick: tick, say: say)
                    }
                    }
                } else if let error {
                    ModuleErrorView(message: error, module: Self.module) { Task { await load() } }
                } else {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 240)
                }
            }
            .padding(.horizontal, ArtaLayout.gutter)
            .padding(.vertical, ArtaSpace.l)
        }
        .refreshable { await load() }
        .artaTabBarScrim()
    }

    // MARK: Pagos

    @ViewBuilder
    private func payments(_ data: AdminPayments) -> some View {
        let rows = data.rows.filter { eventId == nil || $0.event?.id == eventId }
        let owed = Administracion.owed(rows)
        let delivered = Administracion.delivered(rows)
        let shown = showDelivered ? delivered : owed
        HStack(spacing: 8) {
            figure("Por entregar", owed, on: !showDelivered) { showDelivered = false }
            figure("Entregado", delivered, on: showDelivered) { showDelivered = true }
        }
        .fixedSize(horizontal: false, vertical: true)
        Button { editing = Target(row: nil) } label: { Label("Registrar pago", systemImage: "plus") }
            .buttonStyle(ModulePrimaryButtonStyle(module: Self.module))
            .accessibilityIdentifier("admin-nuevo-pago")
        if showDelivered && !delivered.isEmpty {
            ModuleCard(title: "Entregado por caja") {
                ForEach(data.cashBoxes, id: \.key) { box in
                    let total = Administracion.sum(delivered.filter { $0.cashBox == box.key })
                    if total > 0 { AmountLine(label: box.label, amount: total) }
                }
            }
        }
        if shown.isEmpty {
            ModuleEmptyView(
                icon: "banknote",
                title: showDelivered ? "Nada entregado todavía" : "Nada por entregar",
                message: showDelivered ? "Abre un pago por entregar y marca cuándo se entregó." : "Lo que se autoriza en cada evento aparece aquí solo."
            )
            .frame(minHeight: 240)
        } else {
            CardSection(items: shown) { row in
                Button { editing = Target(row: row) } label: { paymentRow(row, box: data.cashBoxes.first { $0.key == row.cashBox }?.label) }
                    .buttonStyle(ArtaPressStyle(scale: 0.99))
                    .accessibilityHint("Completa el pago")
            }
        }
    }

    private func figure(_ label: String, _ rows: [AdminPayment], on: Bool, action: @escaping () -> Void) -> some View {
        Button {
            Haptics.selection()
            action()
        } label: {
            VStack(alignment: .leading, spacing: 4) {
                Text(label).font(.footnote).foregroundStyle(on ? Self.module.ink : ArtaColor.muted)
                Text(Money.mxn(Administracion.sum(rows))).font(.title3.weight(.semibold)).monospacedDigit()
                    .foregroundStyle(ArtaColor.text).lineLimit(1).minimumScaleFactor(0.7)
                Text(Administracion.countLabel(rows.count)).font(.caption).foregroundStyle(ArtaColor.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(ArtaSpace.m)
            .background(ArtaCardBackground())
            .overlay(alignment: .bottom) {
                if on { Capsule().fill(Self.module.color).frame(height: 3).padding(.horizontal, ArtaSpace.m) }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.98))
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(on ? [.isButton, .isSelected] : .isButton)
    }

    /// Un pago: qué, de qué evento, a quién y de qué caja; tocarlo lo completa.
    private func paymentRow(_ row: AdminPayment, box: String?) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            TitleAmount(title: row.concept, amount: row.amount)
            if let origin = origin(row) { Text(origin).font(.subheadline).foregroundStyle(ArtaColor.muted).lineLimit(2) }
            Text([row.owedTo.flatMap { $0.isEmpty ? nil : "A \($0)" }, box ?? "Sin caja"].compactMap { $0 }.joined(separator: " · "))
                .font(.caption).foregroundStyle(ArtaColor.muted)
            if let day = row.deliveredAt {
                Text("Entregado el \(MDate.dayText(day))" + ((row.deliveredBy ?? "").isEmpty ? "" : " por \(row.deliveredBy ?? "")"))
                    .font(.caption).foregroundStyle(Self.module.ink)
            } else if row.paid == true {
                Text("Pagada, falta la caja").font(.caption).foregroundStyle(ArtaColor.muted)
            }
        }
        .multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
    }

    /// Dentro del evento su nombre ya está arriba: ahí solo se dice de dónde sale el pago.
    private func origin(_ row: AdminPayment) -> String? {
        if event != nil { return row.isAddendum ? "Addendum" : row.isManual ? nil : "Orden de compra" }
        return (row.isAddendum ? "Addendum, " : "") + (row.event?.name ?? "Gasto general")
    }

    // MARK: Eventos

    /// La entrada: el arte de todos los eventos, tengan o no pagos, con lo que debe cada uno.
    @ViewBuilder
    private func wall(_ data: AdminPayments) -> some View {
        if data.events.isEmpty {
            ModuleEmptyView(icon: "star", title: "Aún no hay eventos", message: "Cuando haya, aparecen aquí con su arte y lo que deben.")
                .frame(minHeight: 240)
        } else {
            let owed = Administracion.owed(data.rows)
            Text(owed.isEmpty ? "Nada por entregar." : "\(Money.mxn(Administracion.sum(owed))) por entregar en \(Administracion.countLabel(owed.count)).")
                .font(.subheadline).monospacedDigit().foregroundStyle(ArtaColor.muted)
            if data.events.count > 6 { searchField }
            let found = Administracion.wall(data.events, data.rows, query: query, startOfToday: ArtaClock.calendar.startOfDay(for: artaNow()))
            if found.current.isEmpty && found.past.isEmpty {
                ModuleEmptyView(icon: "magnifyingglass", title: "Nada con esa búsqueda", message: "Prueba con otra parte del nombre.")
                    .frame(minHeight: 240)
            }
            group("Actuales", found.current)
            group("Pasados", found.past)
        }
    }

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(ArtaColor.muted).accessibilityHidden(true)
            TextField("Buscar evento", text: $query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
            if !query.isEmpty {
                Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(ArtaColor.muted).frame(width: 44, height: 44) }
                    .accessibilityLabel("Borrar la búsqueda")
            }
        }
        .padding(.leading, 12)
        .frame(minHeight: 44)
        .background(ArtaColor.surface2, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    @ViewBuilder
    private func group(_ title: String, _ list: [Administracion.WallEvent]) -> some View {
        if !list.isEmpty {
            Text(title).font(.headline).foregroundStyle(ArtaColor.text).accessibilityAddTraits(.isHeader).padding(.top, 4)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: typeSize.isAccessibilitySize ? 280 : 152), spacing: 12, alignment: .top)], spacing: 12) {
                ForEach(list) { item in
                    Button {
                        Haptics.tap()
                        router.open(.administracion(eventId: item.id))
                    } label: {
                        wallCard(item)
                    }
                    .buttonStyle(ArtaPressStyle(scale: 0.98))
                    .accessibilityElement(children: .combine)
                    .accessibilityAddTraits(.isButton)
                    .accessibilityHint("Despliega sus pagos, addendums y comprobantes")
                    .accessibilityIdentifier("admin-evento-\(item.id)")
                }
            }
        }
    }

    private func wallCard(_ item: Administracion.WallEvent) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            AdminEventArt(event: item.event)
                .aspectRatio(4 / 5, contentMode: .fit)
            VStack(alignment: .leading, spacing: 2) {
                // Dos renglones por lo menos: así las tarjetas de una fila miden casi siempre lo mismo.
                Text(item.event.name).font(.subheadline.weight(.semibold)).foregroundStyle(ArtaColor.text).lineLimit(2...3)
                Text(stamp(item.event)).font(.caption).foregroundStyle(ArtaColor.muted).lineLimit(typeSize.isAccessibilitySize ? 2 : 1).minimumScaleFactor(0.85)
                Text(owedLabel(item.owed)).font(.subheadline.weight((item.owed ?? 0) > 0 ? .semibold : .regular)).monospacedDigit()
                    .foregroundStyle((item.owed ?? 0) > 0 ? ArtaColor.text : ArtaColor.muted)
            }
            .multilineTextAlignment(.leading)
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(ArtaCardBackground())
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .contentShape(Rectangle())
    }

    private func owedLabel(_ owed: Double?) -> String {
        guard let owed else { return "Sin pagos" }
        return owed > 0 ? "Debe \(Money.mxn(owed))" : "Todo entregado"
    }

    /// «Mié 9 dic 2026, 20:30», la misma fecha que en Eventos.
    private func stamp(_ e: AdminEventRef) -> String {
        EventWebText.when(ArtaEvent(id: e.id, name: e.name, status: e.status, startsAt: e.startsAt, endsAt: e.endsAt))
    }

    /// Arriba de todo lo de un evento: su arte, su fecha y lo que debe. Tocarlo abre el evento.
    private func header(_ e: AdminEventRef, _ rows: [AdminPayment]) -> some View {
        Button {
            Haptics.tap()
            router.open(.event(e.id))
        } label: {
            HStack(spacing: 12) {
                AdminEventArt(event: e, showsName: false)
                    .frame(width: 76, height: 95)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(e.name).font(.title3.weight(.semibold)).foregroundStyle(ArtaColor.text).lineLimit(3)
                    Text(stamp(e)).font(.subheadline).foregroundStyle(ArtaColor.muted)
                    Text(owedLabel(Administracion.owed(of: e.id, rows))).font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(ArtaColor.text)
                }
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right").font(.system(size: 14, weight: .semibold)).foregroundStyle(ArtaColor.tertiary)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.99))
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
        .accessibilityHint("Abre el evento")
        .accessibilityIdentifier("admin-abrir-evento")
    }

    // MARK: Piezas

    /// Quien paga abre la autorizada en Aprobaciones (nativa); los demás, su página.
    private func open(_ po: EventPurchaseOrderRef) {
        Haptics.tap()
        if po.status == "AUTHORIZED", profile?.canMarkPaid == true {
            router.open(.approvals(focus: po.id, web: "/purchase-orders/\(po.id)"))
        } else {
            router.open(.web(path: "/purchase-orders/\(po.id)", title: "Addendum"))
        }
    }

    private func say(_ text: String) {
        flash = text
        Task {
            try? await Task.sleep(nanoseconds: 3_000_000_000)
            if flash == text { flash = nil }
        }
    }

    private func load() async {
        do {
            let me = try await ModulesProfileStore.shared.load()
            profile = me
            guard Rbac.canSeeAdministracion(me.role) else { return }
            data = try await ApiClient.shared.adminPayments(entity: entity)
            error = nil
            tick += 1
        } catch {
            if !error.isModuleCancellation { self.error = error.userMessage }
        }
    }
}

/// El arte del evento a lo que mida su marco; sin arte, el nombre con «?» (minuta del 09-12-2026).
struct AdminEventArt: View {
    let event: AdminEventRef
    var showsName = true

    var body: some View {
        Color(hex: 0x1F2937)
            .overlay {
                if let path = event.posterUrl, !path.isEmpty {
                    if let local = DemoPosters.image(path) {
                        Image(uiImage: local).resizable().scaledToFill()
                    } else if let url = ApiConfig.resolve(path) {
                        AsyncImage(url: url) { phase in
                            if let image = phase.image { image.resizable().scaledToFill() } else if phase.error != nil { noArt }
                        }
                    } else {
                        noArt
                    }
                } else {
                    noArt
                }
            }
            .clipped()
            .accessibilityHidden(true)
    }

    private var noArt: some View {
        VStack(spacing: 6) {
            Text("?").font(.system(size: 30, weight: .bold)).foregroundStyle(Color.white.opacity(0.7))
            if showsName { Text(event.name).font(.subheadline.weight(.semibold)).foregroundStyle(Color.white).lineLimit(3) }
        }
        .multilineTextAlignment(.center)
        .padding(8)
    }
}

struct TitleAmount: View {
    let title: String
    let amount: Double?

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: ArtaSpace.m) {
            Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(ArtaColor.text).lineLimit(2)
                .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
            Text(Money.mxn(amount)).font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(ArtaColor.text).fixedSize()
        }
    }
}

struct AmountLine: View {
    let label: String
    let amount: Double
    var strong = false

    var body: some View {
        HStack {
            Text(label).font(.subheadline).foregroundStyle(ArtaColor.muted)
            Spacer(minLength: ArtaSpace.s)
            Text(Money.mxn(amount)).font(.subheadline.weight(strong ? .semibold : .regular)).monospacedDigit().foregroundStyle(ArtaColor.text)
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Addendums (solo consulta)

struct AdminAdendumsPane: View {
    let event: AdminEventRef
    let rows: [AdminPayment]
    let tick: Int
    let open: (EventPurchaseOrderRef) -> Void
    @State private var list: [EventPurchaseOrderRef]?
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: ArtaSpace.m) {
            if let list {
                if list.isEmpty {
                    ModuleEmptyView(icon: "doc.text", title: "Sin addendums", message: "Este evento no tiene addendums.").frame(minHeight: 240)
                } else {
                    let owed = Administracion.owed(rows.filter { $0.event?.id == event.id })
                    ModuleCard {
                        AmountLine(label: "Debe el evento", amount: Administracion.sum(owed), strong: true)
                        AmountLine(label: "De eso, addendums", amount: Administracion.sum(owed.filter(\.isAddendum)))
                    }
                    CardSection(items: list) { po in
                        Button { open(po) } label: { row(po) }
                            .buttonStyle(ArtaPressStyle(scale: 0.99))
                            .accessibilityHint("Abre el addendum")
                    }
                }
            } else if let error {
                ModuleErrorView(message: error, module: AdministracionView.module) { Task { await load() } }
            } else {
                ProgressView().frame(maxWidth: .infinity, minHeight: 160)
            }
        }
        .task(id: "\(event.id)-\(tick)") { await load() }
    }

    private func row(_ po: EventPurchaseOrderRef) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            TitleAmount(title: po.adendumPerson?.moduleTrimmed.nilIfEmpty ?? po.vendorName ?? "Addendum", amount: po.amount?.value)
            Text([POInfo.paymentLabel(PayRules.effective(po.paymentMethod, po.adendumMethod)), PayRules.accountLine(po.payBank, po.adendumAccount)]
                .compactMap { $0 }.joined(separator: " · "))
                .font(.caption).monospacedDigit().foregroundStyle(ArtaColor.muted).multilineTextAlignment(.leading)
            StatusPill(text: POInfo.statusLabel(po.status), tone: POInfo.statusTone(po.status))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
    }

    private func load() async {
        do {
            list = try await ApiClient.shared.eventOrders(event.id).filter(\.isAdendum)
            error = nil
        } catch {
            if !error.isModuleCancellation { self.error = error.userMessage }
        }
    }
}
