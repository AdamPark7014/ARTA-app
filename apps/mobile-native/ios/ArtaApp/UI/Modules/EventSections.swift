import SwiftUI

// Checklist, Campaña y Órdenes nativas en el evento (Adam, 12-12-2026: «todo debe ser nativo… de la forma más profesional»).
// Antes las tres abrían la vista web. Lo que se ve sale de `GET events/:id`; llenar un formato, armar la campaña o pedir una orden
// siguen en la web, a un toque, para quien puede hacerlo (mismos permisos que la web).

// MARK: - Reglas (sin vista)

enum EventSections {
    /// «1 – 16 dic 2026», «30 nov – 2 dic 2026», «30 dic 2026 – 2 ene 2027» o «16 dic 2026». Siempre con año (Adam, 12-12-2026).
    static func range(_ from: String?, _ to: String?) -> String? {
        let a = day(from)
        let b = day(to)
        guard let start = a ?? b else { return nil }
        guard let end = b, let a, a != end else { return label(start, month: true, year: true) }
        let cal = Calendar(identifier: .gregorian)
        let sameYear = cal.component(.year, from: start) == cal.component(.year, from: end)
        let sameMonth = sameYear && cal.component(.month, from: start) == cal.component(.month, from: end)
        let left = label(start, month: !sameMonth, year: !sameYear)
        return "\(left) – \(label(end, month: true, year: true))"
    }

    private static let iso: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "America/Mexico_City")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    private static func fmt(_ pattern: String) -> DateFormatter {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = TimeZone(identifier: "America/Mexico_City")
        f.dateFormat = pattern
        return f
    }

    private static let dOnly = fmt("d")
    private static let dMonth = fmt("d MMM")
    private static let dMonthYear = fmt("d MMM yyyy")

    static func day(_ raw: String?) -> Date? {
        guard let raw = raw?.trimmingCharacters(in: .whitespaces), raw.count >= 10 else { return nil }
        return iso.date(from: String(raw.prefix(10)))
    }

    private static func label(_ date: Date, month: Bool, year: Bool) -> String {
        let f = year ? dMonthYear : month ? dMonth : dOnly
        return f.string(from: date).replacingOccurrences(of: ".", with: "")
    }

    static func campaignStatus(_ s: String?) -> (String, PillTone) {
        switch (s ?? "DRAFT").uppercased() {
        case "REVIEW": return ("Por autorizar", .warn)
        case "AUTHORIZED": return ("Autorizada", .info)
        case "PAID": return ("Pagada", .ok)
        default: return ("Borrador", .neutral)
        }
    }

    static func checklistStatus(_ c: EventChecklistRef, eventDone: Bool) -> (String, PillTone) {
        switch (c.status ?? "").uppercased() {
        case "SEALED": return ("Sellado", .ok)
        case "APPROVED": return ("Autorizado", .ok)
        case "REVIEW": return ("Por autorizar", .warn)
        default:
            if eventDone { return ("Cerrado", .neutral) }
            return (c.progressPct ?? 0 > 0 ? "En curso" : "Sin empezar", c.progressPct ?? 0 > 0 ? .info : .neutral)
        }
    }

    /// Órdenes del evento sin los addendums (esos viven en su sección).
    static func orders(_ event: ArtaEventDetail) -> [EventPurchaseOrderRef] {
        (event.purchaseOrders ?? []).filter { !$0.isAdendum }.sorted { ($0.createdAt ?? "") > ($1.createdAt ?? "") }
    }

    static func sum(_ rows: [EventPurchaseOrderRef], _ status: String) -> (count: Int, amount: Double) {
        let hit = rows.filter { $0.status == status }
        return (hit.count, hit.reduce(0) { $0 + ($1.amount?.value ?? 0) })
    }
}

// MARK: - Piezas

/// Mosaico chico de cifra: «Por autorizar · $37,700 · 1 orden».
private struct FigureTile: View {
    let label: String
    let value: String
    let sub: String
    var tone: PillTone = .neutral

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                if tone == .warn { Circle().fill(ArtaColor.warn).frame(width: 7, height: 7) }
                Text(label).font(.footnote).foregroundStyle(ArtaColor.muted).lineLimit(2)
            }
            Text(value)
                .font(.headline)
                .monospacedDigit()
                .foregroundStyle(ArtaColor.text)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(sub).font(.caption).foregroundStyle(ArtaColor.tertiary).lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(ArtaSpace.m)
        .background(ArtaCardBackground())
        .accessibilityElement(children: .combine)
    }
}

private struct ProgressLine: View {
    let fraction: Double
    var tint: Color

    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .leading) {
                Capsule().fill(ArtaColor.surface2)
                if fraction > 0 {
                    Capsule().fill(tint).frame(width: max(6, proxy.size.width * min(1, fraction)))
                }
            }
        }
        .frame(height: 6)
        .accessibilityHidden(true)
    }
}

private struct PrimaryWide: View {
    let title: String
    let icon: String
    let tint: Color
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label(title, systemImage: icon).frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderedProminent)
        .controlSize(.large)
        .tint(tint)
    }
}

private struct SecondaryWide: View {
    let title: String
    let icon: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label(title, systemImage: icon).frame(maxWidth: .infinity)
        }
        .buttonStyle(.bordered)
        .controlSize(.large)
        .tint(ArtaColor.text)
    }
}

// MARK: - Checklist

struct EventChecklistPane: View {
    let event: ArtaEventDetail
    let canCreate: Bool
    let open: (EventChecklistRef) -> Void
    let openAll: () -> Void

    var body: some View {
        let rows = event.checklists ?? []
        let done = event.isClosed
        let ready = rows.filter { ChecklistBucket.of($0, eventDone: done) == .ready }
        let review = rows.filter { ChecklistBucket.of($0, eventDone: done) == .review }
        let todo = rows.filter { ChecklistBucket.of($0, eventDone: done) == .todo }
            .sorted { ($0.progressPct ?? 0) < ($1.progressPct ?? 0) }
        let tint = ModuleTint.style(tab: .eventos).ink
        return VStack(alignment: .leading, spacing: 12) {
            if rows.isEmpty {
                ModuleEmptyView(
                    icon: "checklist",
                    title: "Sin formatos",
                    message: canCreate ? "Agrega los formatos del evento desde la web; aquí verás su avance." : "Cuando el evento tenga formatos, aparecerán aquí."
                )
                .frame(minHeight: 240)
                if canCreate { SecondaryWide(title: "Agregar formatos en la web", icon: "plus", action: openAll) }
            } else {
                VStack(alignment: .leading, spacing: ArtaSpace.s) {
                    HStack(alignment: .firstTextBaseline) {
                        Text("\(ready.count) de \(rows.count) listos")
                            .font(.title3.weight(.semibold))
                            .monospacedDigit()
                            .foregroundStyle(ArtaColor.text)
                        Spacer()
                        Text(todo.isEmpty ? (review.isEmpty ? "Todo terminado" : "\(review.count) por autorizar") : "\(todo.count) por terminar")
                            .font(.footnote)
                            .foregroundStyle(ArtaColor.muted)
                    }
                    ProgressLine(fraction: Double(ready.count) / Double(max(rows.count, 1)), tint: tint)
                }
                .padding(ArtaSpace.l)
                .background(ArtaCardBackground())
                .accessibilityElement(children: .combine)

                if !todo.isEmpty { group("Por terminar", todo, tint: tint) }
                if !review.isEmpty { group("Por autorizar", review, tint: tint) }
                if !ready.isEmpty { group("Listos", ready, tint: tint) }
            }
        }
    }

    private func group(_ title: String, _ items: [EventChecklistRef], tint: Color) -> some View {
        CardSection(title: title, count: items.count, items: items) { c in
            Button {
                Haptics.tap()
                open(c)
            } label: {
                VStack(alignment: .leading, spacing: ArtaSpace.s) {
                    HStack(alignment: .firstTextBaseline, spacing: ArtaSpace.m) {
                        Text(c.title?.moduleTrimmed.nilIfEmpty ?? "Formato")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(ArtaColor.text)
                            .multilineTextAlignment(.leading)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        let st = EventSections.checklistStatus(c, eventDone: event.isClosed)
                        StatusPill(text: st.0, tone: st.1)
                    }
                    HStack(spacing: ArtaSpace.m) {
                        ProgressLine(fraction: (c.progressPct ?? 0) / 100, tint: tint)
                        Text("\(Int((c.progressPct ?? 0).rounded())) %")
                            .font(.caption.weight(.semibold))
                            .monospacedDigit()
                            .foregroundStyle(ArtaColor.muted)
                            .fixedSize()
                    }
                    let who = c.assignmentLine()
                    if !who.isEmpty {
                        Text(who).font(.caption).foregroundStyle(ArtaColor.muted).lineLimit(2)
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(ArtaPressStyle(scale: 0.99))
            .accessibilityHint("Abre el formato")
        }
    }
}

// MARK: - Campaña

struct EventCampaignPane: View {
    let event: ArtaEventDetail
    /// Quien edita la campaña ve el precio interno y el ahorro (como en la web).
    let canEdit: Bool
    let openWeb: () -> Void

    var body: some View {
        let campaign = event.campaign
        let concepts = campaign?.concepts ?? []
        let tint = ModuleTint.style(tab: .eventos).ink
        return VStack(alignment: .leading, spacing: 12) {
            if concepts.isEmpty && (campaign?.convenios ?? []).isEmpty {
                ModuleEmptyView(
                    icon: "megaphone",
                    title: "Sin campaña",
                    message: canEdit ? "Arma la campaña con conceptos de la lista de precios desde la web." : "Cuando se arme la campaña del evento, aparecerá aquí."
                )
                .frame(minHeight: 240)
                if canEdit { SecondaryWide(title: "Armar campaña en la web", icon: "plus", action: openWeb) }
            } else {
                header(campaign, concepts)
                if !concepts.isEmpty {
                    CardSection(title: "Conceptos", count: concepts.count, items: concepts) { row in
                        conceptRow(row)
                    }
                }
                if let notes = campaign?.finalNotes, !notes.isEmpty {
                    CardSection(title: "Notas", items: notes) { n in
                        VStack(alignment: .leading, spacing: 2) {
                            if let when = EventSections.range(n.from, n.to) {
                                Text(when).font(.caption.weight(.semibold)).foregroundStyle(ArtaColor.muted)
                            }
                            Text(n.text).font(.subheadline).foregroundStyle(ArtaColor.text).fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                if let zones = campaign?.convenios, !zones.isEmpty {
                    let status = EventSections.campaignStatus(campaign?.convenioStatus)
                    VStack(alignment: .leading, spacing: ArtaSpace.s) {
                        HStack {
                            ArtaSectionHeader("Convenios", count: zones.count)
                            Spacer()
                            StatusPill(text: status.0, tone: status.1)
                        }
                        .padding(.horizontal, ArtaSpace.xs)
                        CardSection(items: zones) { z in
                            HStack(alignment: .firstTextBaseline) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(z.zona).font(.subheadline.weight(.semibold)).foregroundStyle(ArtaColor.text)
                                    Text("\(Int(z.qty)) cortesías · \(Money.mxn(z.price)) c/u")
                                        .font(.caption).monospacedDigit().foregroundStyle(ArtaColor.muted)
                                }
                                Spacer()
                                Text(Money.mxn(z.qty * (z.price ?? 0)))
                                    .font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(ArtaColor.text)
                            }
                        }
                    }
                }
                if canEdit { SecondaryWide(title: "Editar en la web", icon: "square.and.pencil", action: openWeb) }
            }
        }
        .tint(tint)
    }

    private func header(_ campaign: EventCampaignRef?, _ concepts: [EventCampaignRef.Concept]) -> some View {
        let status = EventSections.campaignStatus(campaign?.status)
        let externo = concepts.reduce(0.0) { $0 + $1.qty * ($1.precioExterno ?? 0) }
        let interno = concepts.reduce(0.0) { $0 + $1.qty * ($1.precioInterno ?? 0) }
        let firstDay = concepts.compactMap { EventSections.day($0.from) }.min()
        let lastDay = concepts.compactMap { EventSections.day($0.to ?? $0.from) }.max()
        let iso: (Date?) -> String? = { d in
            d.map { let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.timeZone = TimeZone(identifier: "America/Mexico_City"); return f.string(from: $0) }
        }
        return VStack(alignment: .leading, spacing: ArtaSpace.m) {
            HStack(alignment: .firstTextBaseline) {
                Text("Campaña publicitaria").font(.headline).foregroundStyle(ArtaColor.text)
                Spacer()
                StatusPill(text: status.0, tone: status.1)
            }
            if let span = EventSections.range(iso(firstDay), iso(lastDay)) {
                Label(span, systemImage: "calendar").font(.footnote).foregroundStyle(ArtaColor.muted)
            }
            HStack(spacing: ArtaSpace.m) {
                FigureTile(label: "Al cliente", value: Money.mxn(externo), sub: "\(concepts.count) conceptos")
                if canEdit {
                    FigureTile(label: "Costo interno", value: Money.mxn(interno), sub: externo > interno ? "Ahorro \(Money.mxn(externo - interno))" : "Sin ahorro")
                }
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .padding(ArtaSpace.l)
        .background(ArtaCardBackground())
    }

    private func conceptRow(_ row: EventCampaignRef.Concept) -> some View {
        HStack(alignment: .top, spacing: ArtaSpace.m) {
            VStack(alignment: .leading, spacing: 3) {
                Text(row.concept)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(ArtaColor.text)
                    .fixedSize(horizontal: false, vertical: true)
                if let when = EventSections.range(row.from, row.to) {
                    Text(when).font(.caption).monospacedDigit().foregroundStyle(ArtaColor.muted)
                }
                Text("\(row.qty.formatted(.number.precision(.fractionLength(0...2)))) × \(Money.mxn(row.precioExterno))")
                    .font(.caption).monospacedDigit().foregroundStyle(ArtaColor.tertiary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .trailing, spacing: 2) {
                Text(Money.mxn(row.qty * (row.precioExterno ?? 0)))
                    .font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(ArtaColor.text).fixedSize()
                if canEdit, let interno = row.precioInterno {
                    Text("Interno \(Money.mxn(row.qty * interno))")
                        .font(.caption2).monospacedDigit().foregroundStyle(ArtaColor.tertiary).fixedSize()
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Órdenes de compra

struct EventOrdersPane: View {
    let event: ArtaEventDetail
    /// JP, Chacho y Arturo (`po.edit`): piden órdenes nuevas.
    let canRequest: Bool
    let open: (EventPurchaseOrderRef) -> Void
    let request: () -> Void

    var body: some View {
        let rows = EventSections.orders(event)
        let pending = EventSections.sum(rows, "PENDING_AUTH")
        let toPay = EventSections.sum(rows, "AUTHORIZED")
        let paid = EventSections.sum(rows, "PAID")
        let tint = ModuleTint.style(tab: .eventos).ink
        return VStack(alignment: .leading, spacing: 12) {
            if canRequest && !event.isClosed {
                PrimaryWide(title: "Solicitar orden de compra", icon: "plus", tint: tint, action: request)
                    .accessibilityIdentifier("orders-new")
            }
            if rows.isEmpty {
                ModuleEmptyView(icon: "doc.text", title: "Sin órdenes de compra", message: "Las órdenes del evento aparecerán aquí con su estado.")
                    .frame(minHeight: 240)
            } else {
                HStack(spacing: ArtaSpace.s) {
                    FigureTile(label: "Por autorizar", value: Money.mxn(pending.amount), sub: count(pending.count), tone: pending.count > 0 ? .warn : .neutral)
                    FigureTile(label: "Por pagar", value: Money.mxn(toPay.amount), sub: count(toPay.count))
                    FigureTile(label: "Pagadas", value: Money.mxn(paid.amount), sub: count(paid.count))
                }
                .fixedSize(horizontal: false, vertical: true)
                CardSection(title: "Órdenes", count: rows.count, items: rows) { po in
                    Button {
                        Haptics.tap()
                        open(po)
                    } label: {
                        HStack(alignment: .top, spacing: ArtaSpace.m) {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(po.vendorName?.moduleTrimmed.nilIfEmpty ?? "Sin proveedor")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(ArtaColor.text)
                                    .multilineTextAlignment(.leading)
                                    .lineLimit(2)
                                if let what = po.description?.moduleTrimmed.nilIfEmpty ?? po.rubro?.capitalized {
                                    Text(what).font(.caption).foregroundStyle(ArtaColor.muted).lineLimit(2).multilineTextAlignment(.leading)
                                }
                                if let created = po.createdAt {
                                    Text(MDate.dayText(created)).font(.caption).monospacedDigit().foregroundStyle(ArtaColor.tertiary)
                                }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            VStack(alignment: .trailing, spacing: 6) {
                                Text(Money.mxn(po.amount?.value))
                                    .font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(ArtaColor.text).fixedSize()
                                StatusPill(text: POInfo.statusLabel(po.status), tone: POInfo.statusTone(po.status))
                            }
                        }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(ArtaPressStyle(scale: 0.99))
                    .accessibilityHint("Abre la orden")
                }
            }
        }
    }

    private func count(_ n: Int) -> String { n == 1 ? "1 orden" : "\(n) órdenes" }
}
