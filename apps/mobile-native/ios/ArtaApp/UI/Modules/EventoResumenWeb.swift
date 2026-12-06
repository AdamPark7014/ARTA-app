import SwiftUI

// Resumen del evento homologado con la web (`events/[id]/page.tsx`, `EventOverviewPanel`, `next-steps.ts`,
// `EventTabBar`): título grande con «En 6 días · mar, 8 de dic de 2026 · 18:00 a 23:30», la barra
// Resumen | Producción | Dinero con sus módulos debajo, el mosaico de tinta «Lo siguiente» y
// «Datos del evento» con la etiqueta arriba del dato.

enum EventSheetText {
    private static let mexico = TimeZone(identifier: "America/Mexico_City") ?? .current

    private static let dayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.timeZone = ArtaClock.zone
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = mexico
        f.dateFormat = "EEEE d 'de' MMMM 'de' yyyy"
        return f
    }()

    private static func formatter(_ pattern: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = mexico
        f.dateFormat = pattern
        return f
    }

    private static let dayNoYear = formatter("EEEE d 'de' MMMM")
    private static let shortNoYear = formatter("EEE d MMM")
    private static let shortWithYear = formatter("EEE d MMM yyyy")

    /// El año solo si no es el actual (la misma regla de la cartelera).
    private static func isThisYear(_ date: Date) -> Bool {
        let cal = ArtaClock.calendar
        return cal.component(.year, from: date) == cal.component(.year, from: artaNow())
    }

    /// «miércoles 9 de diciembre» (ronda 9, defecto 10: sin el año cuando es el actual; «miércoles 9 de diciembre de 2027» si no).
    static func dateLabel(_ iso: String?) -> String? {
        guard let date = parseDate(iso) else { return nil }
        let text = isThisYear(date) ? dayNoYear.string(from: date) : dayFormatter.string(from: date)
        return text.replacingOccurrences(of: ".", with: "")
    }

    /// «mié 9 dic» (con el año solo si no es el actual): el día del encabezado del detalle, en un renglón.
    static func dateShort(_ iso: String?) -> String? {
        guard let date = parseDate(iso) else { return nil }
        let text = isThisYear(date) ? shortNoYear.string(from: date) : shortWithYear.string(from: date)
        return text.replacingOccurrences(of: ".", with: "")
    }

    /// Días de calendario hasta el evento (negativo si ya pasó).
    static func daysTo(_ iso: String?) -> Int? {
        guard let date = parseDate(iso) else { return nil }
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = mexico
        return cal.dateComponents([.day], from: cal.startOfDay(for: artaNow()), to: cal.startOfDay(for: date)).day
    }

    static func plural(_ n: Int, _ one: String, _ many: String) -> String { "\(n) \(n == 1 ? one : many)" }

    /// `shortTitle` de la web: corta en « — », «(» o «:» y, si sigue largo, en un espacio antes de 48.
    static func shortTitle(_ title: String?, max: Int = 48) -> String {
        let raw = (title ?? "Formato").trimmingCharacters(in: .whitespacesAndNewlines)
        var t = raw
        for sep in [" — ", " – ", " - ", " (", ": "] {
            if let r = t.range(of: sep) { t = String(t[..<r.lowerBound]) }
        }
        if t.isEmpty { t = raw }
        if t.count > max {
            let cut = String(t.prefix(max))
            if let sp = cut.lastIndex(of: " "), cut.distance(from: cut.startIndex, to: sp) > 24 {
                t = String(cut[..<sp])
            } else {
                t = cut
            }
            t = t.trimmingCharacters(in: CharacterSet(charactersIn: " ,.;")) + "…"
        }
        return t
    }
}

/// `checklistBucket` de la web.
enum ChecklistBucket {
    case todo, review, ready

    static func of(_ c: EventChecklistRef, eventDone: Bool) -> ChecklistBucket {
        let s = (c.status ?? "").uppercased()
        if s == "SEALED" || s == "APPROVED" { return .ready }
        if s == "REVIEW" { return .review }
        return eventDone ? .ready : .todo
    }
}

/// Un atajo del mosaico de tinta: «1 orden espera tu autorización · Revisar».
struct EventNextExtra: Identifiable {
    let id: String
    let label: String
    let cta: String
    let action: () -> Void
}

/// Lo que dice el mosaico «Lo siguiente» (`eventNextSteps` de la web).
struct EventNextSteps {
    let headline: String
    let detail: String?
    let actionLabel: String?
    let action: (() -> Void)?
    let extras: [EventNextExtra]

    @MainActor
    static func build(
        event: ArtaEventDetail,
        openTasks: [ArtaTask],
        canAddFormats: Bool,
        seesFormats: Bool,
        seesTasks: Bool,
        canAuthorizePo: Bool,
        openFormats: @escaping (String?) -> Void,
        openChecklist: @escaping (EventChecklistRef) -> Void,
        openOrders: @escaping () -> Void,
        openTasksPane: @escaping () -> Void
    ) -> EventNextSteps? {
        if event.isClosed { return nil }
        let days = EventSheetText.daysTo(event.startsAt)
        if let days, days < 0 { return nil }
        let checklists = event.checklists ?? []
        let todo = checklists.filter { ChecklistBucket.of($0, eventDone: false) == .todo }
        let review = checklists.filter { ChecklistBucket.of($0, eventDone: false) == .review }
        var headline: String
        var detail: String?
        var label: String?
        var action: (() -> Void)?
        if checklists.isEmpty {
            headline = "Este evento aún no tiene formatos"
            detail = "Los formatos son las hojas que llena cada área: producción, seguridad, hospitalidad. Elige de las plantillas los que lleva el evento."
            if canAddFormats { label = "Agregar formatos"; action = { openFormats("agregar") } }
        } else if !todo.isEmpty {
            let worst = todo.min { ($0.progressPct ?? 0) < ($1.progressPct ?? 0) } ?? todo[0]
            let pct = Int((worst.progressPct ?? 0).rounded())
            headline = todo.count == 1 ? "Falta un formato: \(EventSheetText.shortTitle(worst.title))" : "Faltan \(todo.count) formatos"
            // Ronda 7 (defecto 5): «Responsable: Mateo Ríos Calderón · vence en 2 días» (antes «Lo debe …», que suena a deuda)
            // y sin la frase «Faltan 4 días para el evento»: el chip «En 4 días» de arriba ya lo dice.
            let who: String = {
                if let name = worst.owner?.fullName?.trimmingCharacters(in: .whitespacesAndNewlines), !name.isEmpty { return "Responsable: \(name)" }
                return "Sin responsable"
            }()
            let whoDue = [who, MDate.dueText(worst.dueAt)].compactMap { $0 }.joined(separator: " · ")
            detail = [
                "\(todo.count == 1 ? "Es" : "El más atrasado es") \(EventSheetText.shortTitle(worst.title)) (\(pct) %)",
                whoDue,
            ].joined(separator: ". ")
            label = "Abrir formato"
            action = { openChecklist(worst) }
        } else if !review.isEmpty {
            headline = "\(EventSheetText.plural(review.count, "formato espera", "formatos esperan")) autorización"
            detail = nil
            label = "Ver cuáles"
            action = { openFormats("revision") }
        } else {
            headline = "Formatos al día"
            detail = EventSheetText.plural(checklists.count, "formato terminado", "formatos terminados")
        }
        if !seesFormats { label = nil; action = nil }

        var extras: [EventNextExtra] = []
        if !todo.isEmpty && !review.isEmpty && seesFormats {
            extras.append(EventNextExtra(id: "review", label: EventSheetText.plural(review.count, "formato espera autorización", "formatos esperan autorización"), cta: "Ver") { openFormats("revision") })
        }
        // Ronda 5 (05-12-2026): ya no hay renglón «N órdenes esperan tu autorización»: la tarjeta «Órdenes por autorizar» de
        // abajo dice lo mismo y no se repite.
        let overdue = openTasks.filter { DueBucket.of($0) == .overdue }.count
        if overdue > 0 && seesTasks {
            extras.append(EventNextExtra(id: "tasks", label: EventSheetText.plural(overdue, "tarea vencida", "tareas vencidas"), cta: "Ver", action: openTasksPane))
        }
        return EventNextSteps(headline: headline, detail: detail, actionLabel: label, action: action, extras: Array(extras.prefix(3)))
    }
}

/// Encabezado de la web: el nombre a 28 y debajo cuándo, qué día y el horario.
struct EventWebHeader: View {
    let event: ArtaEventDetail

    /// Ronda 9 (defecto 10): dos renglones, no tres. «En 4 días · mié 9 dic» (el año solo si no es el actual) y, debajo, «20:30 a
    /// 23:30 · Foro Jardín Quetzal» (horario y recinto, que Eventos e Inicio ya traían). Así el encabezado también es ≈ 20 pt más
    /// bajo y el resumen cabe sin desplazar en la captura de tienda.
    private var meta: some View {
        let countdown = event.isClosed ? nil : MDate.countdown(event.startsAt)
        let day = EventSheetText.dateShort(event.startsAt)
        let muted = ArtaColor.muted
        var first: Text?
        if let countdown, let day {
            first = Text(countdown).fontWeight(.semibold).foregroundStyle(ModuleTint.style(for: "/events").ink)
                + Text(" · " + day).foregroundStyle(muted)
        } else if let countdown {
            first = Text(countdown).fontWeight(.semibold).foregroundStyle(ModuleTint.style(for: "/events").ink)
        } else if let day {
            first = Text(day).foregroundStyle(muted)
        }
        var second: [String] = []
        if let schedule = event.schedule?.trimmingCharacters(in: .whitespacesAndNewlines), !schedule.isEmpty {
            second.append(schedule)
        } else if let start = parseDate(event.startsAt) {
            let time = MDate.timeText(start)
            if time != "00:00" { second.append(time) }
        }
        if let venue = event.venue?.trimmingCharacters(in: .whitespacesAndNewlines), !venue.isEmpty { second.append(venue) }
        let secondLine = second.filter { !$0.isEmpty }.joined(separator: " · ")
        return VStack(alignment: .leading, spacing: 2) {
            if let first { first }
            if !secondLine.isEmpty {
                Text(secondLine).foregroundStyle(muted)
            }
        }
    }

    var body: some View {
        // Ronda 6 (05-12-2026): el póster del evento junto al nombre (antes el detalle no traía arte), si el evento tiene uno.
        HStack(alignment: .top, spacing: 14) {
            if let poster = event.posterUrl, !poster.isEmpty {
                // Ronda 9 (defecto 3): 64 × 85 (antes 72 × 96) para que el encabezado mida lo que su texto y no lo que su póster.
                EventPoster(name: event.name, width: 64, height: 85, imagePath: poster)
                    .padding(.top, 4)
            }
            titleBlock
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var titleBlock: some View {
        VStack(alignment: .leading, spacing: 4) {
            // Ronda 5 (05-12-2026): encabezado del color del módulo Eventos (la misma rayita morada de la pestaña).
            Capsule()
                .fill(ModuleTint.style(for: "/events").color)
                .frame(width: 44, height: 4)
                .padding(.bottom, 4)
                .accessibilityHidden(true)
            Text(event.name)
                .font(.arta(28, .semibold))
                .tracking(-0.4)
                .foregroundStyle(ArtaColor.text)
                .fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled)
                .accessibilityAddTraits(.isHeader)
            meta
                .font(.arta(15, .regular))
                .monospacedDigit()
                .fixedSize(horizontal: false, vertical: true)
            if event.isClosed {
                Text("Evento cerrado: solo lectura.")
                    .font(.arta(15, .regular))
                    .foregroundStyle(ArtaColor.muted)
                    .padding(.top, 4)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Barra de grupos de la web: un riel gris con el grupo puesto en blanco (Resumen | Producción | Dinero | Venta).
struct EventGroupBar: View {
    let groups: [(key: String, label: String)]
    let selected: String
    let onSelect: (String) -> Void

    var body: some View {
        HStack(spacing: 2) {
            ForEach(groups, id: \.key) { g in
                let on = g.key == selected
                Button {
                    onSelect(g.key)
                } label: {
                    Text(g.label)
                        .font(.system(size: 16, weight: on ? .semibold : .medium))
                        .foregroundStyle(on ? ArtaColor.text : ArtaColor.muted)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background {
                            if on {
                                RoundedRectangle(cornerRadius: 10, style: .continuous)
                                    .fill(ArtaColor.bgElev)
                                    .shadow(color: .black.opacity(0.08), radius: 2, y: 1)
                            }
                        }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
                .accessibilityIdentifier(g.key == "resumen" ? "event-module-overview" : "event-group-\(g.key)")
            }
        }
        .padding(3)
        .background(RoundedRectangle(cornerRadius: 13, style: .continuous).fill(ArtaColor.surface2))
    }
}

/// Módulos del grupo puesto: texto gris y el puesto en una cápsula blanca, con su número (como la web).
struct EventSubTab: View {
    let label: String
    let count: Int
    let isOn: Bool
    let opensWeb: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Text(label).lineLimit(1).fixedSize()
                if count > 0 {
                    Text("\(count)")
                        .font(.arta(13, .semibold))
                        .monospacedDigit()
                        .foregroundStyle(ArtaColor.muted)
                        .padding(.horizontal, 6)
                        .frame(minHeight: 20)
                        .background(Capsule().fill(ArtaColor.surface2))
                }
            }
            .font(.system(size: 16, weight: isOn ? .semibold : .regular))
            .foregroundStyle(isOn ? ArtaColor.text : ArtaColor.muted)
            .padding(.horizontal, 16)
            .frame(minHeight: 44)
            .background {
                if isOn { Capsule().fill(ArtaColor.bgElev) }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.96))
        .accessibilityAddTraits(isOn ? .isSelected : [])
        .accessibilityHint(opensWeb ? "Se abre en la vista web" : "")
    }
}

/// «Lo siguiente» (`NextStepsStrip`). Ronda 5 (05-12-2026): tarjeta blanca con acento morado (ya no la losa negra), en las dos
/// entidades; el botón y los enlaces van en el morado del módulo Eventos.
struct EventNextInk: View {
    let steps: EventNextSteps

    private var module: ModuleStyle { ModuleTint.style(for: "/events") }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Lo siguiente")
                .font(.arta(13, .semibold))
                .foregroundStyle(module.ink)
            Text(steps.headline)
                .font(.arta(20, .semibold))
                .foregroundStyle(ArtaColor.text)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 4)
                .accessibilityAddTraits(.isHeader)
            if let detail = steps.detail, !detail.isEmpty {
                Text(detail)
                    .font(.arta(15, .regular))
                    .foregroundStyle(ArtaColor.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 8)
            }
            if let label = steps.actionLabel, let action = steps.action {
                Button(action: action) {
                    Text(label)
                        .font(.arta(16, .semibold))
                        .foregroundStyle(module.onFill)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background(Capsule().fill(module.fill))
                }
                .buttonStyle(ArtaPressStyle(scale: 0.98))
                .padding(.top, 16)
                .accessibilityIdentifier("event-next-action")
            }
            if !steps.extras.isEmpty {
                VStack(spacing: 0) {
                    ForEach(steps.extras) { x in
                        ArtaDivider()
                        HStack(spacing: 12) {
                            Text(x.label)
                                .font(.arta(15, .regular))
                                .foregroundStyle(ArtaColor.text)
                                .frame(maxWidth: .infinity, alignment: .leading)
                            Button(action: x.action) {
                                Text(x.cta)
                                    .font(.arta(15, .semibold))
                                    .foregroundStyle(module.ink)
                                    .frame(minWidth: 44, minHeight: 44)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .padding(.top, 16)
            }
        }
        .padding(.vertical, 16)
        .padding(.leading, 22)
        .padding(.trailing, 16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(ArtaCardBackground(radius: 14))
        .overlay(alignment: .leading) {
            Capsule()
                .fill(module.color)
                .frame(width: 4)
                .padding(.vertical, 14)
                .padding(.leading, 8)
        }
    }
}

/// Mosaico blanco de cifra de la web (`Tile`): punto de aviso, etiqueta, cifra a 28 y el detalle.
struct EventWebTile: View {
    let label: String
    let value: String?
    let sub: String
    var warn = false
    let action: (() -> Void)?

    var body: some View {
        Button {
            action?()
        } label: {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 8) {
                    if warn { Circle().fill(ArtaColor.warn).frame(width: 7, height: 7) }
                    Text(label).font(.arta(15, .regular)).foregroundStyle(ArtaColor.muted).lineLimit(2)
                }
                Text(value ?? "—")
                    .font(.arta(28, .semibold))
                    .monospacedDigit()
                    .foregroundStyle(value == nil ? ArtaColor.muted : ArtaColor.text)
                Text(sub)
                    .font(.arta(15, .regular))
                    .monospacedDigit()
                    .foregroundStyle(ArtaColor.muted)
                    .lineLimit(2)
            }
            .padding(16)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.98))
        .disabled(action == nil)
    }
}

/// Tarjeta blanca con su título a 20 (`surface` de la web).
struct EventWebSurface<Content: View, Trailing: View>: View {
    let title: String
    @ViewBuilder let trailing: () -> Trailing
    @ViewBuilder let content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text(title)
                    .font(.arta(20, .semibold))
                    .foregroundStyle(ArtaColor.text)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                trailing()
            }
            content()
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

extension EventWebSurface where Trailing == EmptyView {
    init(title: String, @ViewBuilder content: @escaping () -> Content) {
        self.title = title
        self.trailing = { EmptyView() }
        self.content = content
    }
}

/// «Datos del evento»: la etiqueta arriba y el dato debajo, con una línea entre renglones.
struct EventFactsList: View {
    let facts: [(String, String)]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(facts.enumerated()), id: \.offset) { i, f in
                if i > 0 { Rectangle().fill(ArtaColor.line).frame(height: 0.5) }
                VStack(alignment: .leading, spacing: 2) {
                    Text(f.0).font(.arta(15, .regular)).foregroundStyle(ArtaColor.muted)
                    Text(f.1)
                        .font(.arta(16, .regular))
                        .monospacedDigit()
                        .foregroundStyle(ArtaColor.text)
                        .fixedSize(horizontal: false, vertical: true)
                        .textSelection(.enabled)
                }
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

extension String {
    /// `nil` si queda vacío (para «—» en los datos del evento).
    var nilIfEmpty: String? { isEmpty ? nil : self }
}
