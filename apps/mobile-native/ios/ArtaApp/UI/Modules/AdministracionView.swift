import SwiftUI

/// Administración (minuta del 14-12-2026 y Adam, 30-12-2026): el dinero de todos los eventos, sin entrar a ninguno. La abren solo
/// contabilidad y dirección general; el API responde lo mismo. Lo autorizado en cada evento llega solo: aquí se dice de qué caja salió,
/// quién lo entregó y cuándo.
struct AdministracionView: View {
    @EnvironmentObject private var router: AppRouter
    @State private var profile: ModulesProfile?
    @State private var data: AdminPayments?
    @State private var error: String?
    @State private var section: Administracion.Section
    @State private var eventId: String?
    @State private var showDelivered = false
    @State private var editing: Target?
    @State private var flash: String?
    /// Sube con cada recarga: las secciones que traen lo suyo vuelven a pedirlo.
    @State private var tick = 0

    private let entity = EntityContext.entity.rawValue
    static let module = ModuleTint.style(for: "/administracion")

    /// Lo que se está capturando: sin fila es un pago nuevo.
    private struct Target: Identifiable {
        let row: AdminPayment?
        var id: String { row.map { $0.source + $0.id } ?? "nuevo" }
    }

    init(view: String? = nil, eventId: String? = nil) {
        _section = State(initialValue: .of(view))
        _eventId = State(initialValue: eventId)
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
                ScrollViewReader { proxy in
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(Administracion.Section.allCases, id: \.self) { s in
                            ArtaChip(title: s.label, isOn: section == s, module: Self.module) { section = s }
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
                    switch section {
                    case .payments: payments(data)
                    case .events: byEvent(data)
                    case .adendums: AdminAdendumsPane(event: event, rows: data.rows, tick: tick, picker: { eventPicker(data, all: "Elige un evento") }, open: open)
                    case .proofs: AdminProofsPane(entity: entity, tick: tick, canPay: profile?.canMarkPaid == true, say: say)
                    case .excel: AdminExcelPane(tick: tick, say: say)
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
        let rows = data.rows.filter { event == nil || $0.event?.id == event?.id }
        let owed = Administracion.owed(rows)
        let delivered = Administracion.delivered(rows)
        let shown = showDelivered ? delivered : owed
        eventPicker(data, all: "Todos los eventos")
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
            Text((row.isAddendum ? "Addendum, " : "") + (row.event?.name ?? "Gasto general"))
                .font(.subheadline).foregroundStyle(ArtaColor.muted).lineLimit(2)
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

    // MARK: Por evento

    @ViewBuilder
    private func byEvent(_ data: AdminPayments) -> some View {
        let totals = Administracion.byEvent(data.rows)
        if totals.isEmpty {
            ModuleEmptyView(icon: "star", title: "Sin pagos de eventos",
                            message: "Cuando un evento tenga órdenes o addendums autorizados, aquí ves cuánto debe.")
                .frame(minHeight: 240)
        } else {
            CardSection(items: totals) { t in
                Button {
                    eventId = t.id
                    showDelivered = false
                    section = .payments
                } label: {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(t.name).font(.subheadline.weight(.semibold)).foregroundStyle(ArtaColor.text).multilineTextAlignment(.leading)
                        AmountLine(label: "Debe", amount: t.owed, strong: true)
                        if t.adendums > 0 { AmountLine(label: "Addendums", amount: t.adendums) }
                        AmountLine(label: "Entregado", amount: t.delivered)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(ArtaPressStyle(scale: 0.99))
                .accessibilityHint("Abre los pagos del evento")
            }
        }
    }

    // MARK: Piezas

    /// El evento por el que se filtra: el menú del sistema.
    private func eventPicker(_ data: AdminPayments, all: String) -> some View {
        Picker("Evento", selection: $eventId) {
            Text(all).tag(String?.none)
            ForEach(data.events) { Text($0.name).tag(String?.some($0.id)) }
        }
        .pickerStyle(.menu)
        .frame(minHeight: 44)
        .accessibilityIdentifier("admin-evento")
    }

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

struct AdminAdendumsPane<EventMenu: View>: View {
    let event: AdminEventRef?
    let rows: [AdminPayment]
    let tick: Int
    @ViewBuilder let picker: () -> EventMenu
    let open: (EventPurchaseOrderRef) -> Void
    @State private var list: [EventPurchaseOrderRef]?
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: ArtaSpace.m) {
            picker()
            if let event {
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
            } else {
                ModuleEmptyView(icon: "star", title: "Elige un evento", message: "Aquí se consultan sus addendums y lo que suman a lo que debe.")
                    .frame(minHeight: 240)
            }
        }
        .task(id: "\(event?.id ?? "")-\(tick)") { await load() }
        .onChange(of: event?.id) { _, _ in
            list = nil
            error = nil
        }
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
        guard let id = event?.id else { return }
        do {
            let found = try await ApiClient.shared.eventOrders(id).filter(\.isAdendum)
            guard id == event?.id else { return }
            list = found
            error = nil
        } catch {
            if !error.isModuleCancellation { self.error = error.userMessage }
        }
    }
}
