import SwiftUI

// Inicio homologado con el panel web en el teléfono (dashboard/page.tsx): el mosaico de tinta con el
// saludo y el show que sigue, «Te toca a ti» con un renglón por lo que falta y «Comprometido sin
// pagar» con sus barras. Mismas palabras, mismo orden y mismos colores que la web.

/// Tinta del mosaico principal y azul del sistema: los mismos valores que la web.
enum HomeInk {
    /// En oscuro (Auditorio) sube a #2C2C2E: igual al fondo se perdía (revisión 05-12-2026).
    static var ink: Color { ArtaTheme.isLight ? Color(hex: 0x1D1D1F) : Color(hex: 0x2C2C2E) }
    static let muted = Color(hex: 0xFFFFFF, opacity: 0.7)
    static let track = Color(hex: 0xFFFFFF, opacity: 0.2)
    static let blue = Color(hex: 0x006AD6)
}

enum HomeText {
    static func greeting(_ now: Date = artaNow()) -> String {
        let h = ArtaClock.calendar.component(.hour, from: now)
        if h < 12 { return "Buenos días" }
        if h < 19 { return "Buenas tardes" }
        return "Buenas noches"
    }

    private static func format(_ pattern: String, _ date: Date) -> String {
        let f = DateFormatter()
        f.timeZone = ArtaClock.zone
        f.locale = Locale(identifier: "es_MX")
        f.dateFormat = pattern
        return f.string(from: date).replacingOccurrences(of: ".", with: "")
    }

    /// «sábado 5 de diciembre»: el día en minúscula, como el resto de la app («sáb 12 dic», «mié 9 dic»); ronda 11, defecto 16
    /// (antes «Sábado», con capital solo aquí y en el mosaico del Auditorio).
    static func longDate(_ now: Date = artaNow()) -> String {
        format("EEEE d 'de' MMMM 'de' yyyy", now)
    }

    /// «Hoy a las 20:30», «Esta noche a las 21:00», «Mañana a las 18:00» o «Lun 7 dic, 02:30», como la web.
    static func when(_ start: Date, now: Date = artaNow()) -> String {
        let cal = ArtaClock.calendar
        let days = cal.dateComponents([.day], from: cal.startOfDay(for: now), to: cal.startOfDay(for: start)).day ?? 0
        let hm = format("HH:mm", start)
        if days <= 0 { return (cal.component(.hour, from: now) >= 17 ? "Esta noche" : "Hoy") + " a las \(hm)" }
        if days == 1 { return "Mañana a las \(hm)" }
        let wd = format("EEE", start)
        return wd.prefix(1).uppercased() + wd.dropFirst() + " " + format("d MMM yyyy", start) + ", " + hm
    }

    static func daysUntil(_ start: Date, now: Date = artaNow()) -> Int {
        let cal = ArtaClock.calendar
        return cal.dateComponents([.day], from: cal.startOfDay(for: now), to: cal.startOfDay(for: start)).day ?? 0
    }

    static func money(_ value: Double) -> String {
        Money.mxn(value).replacingOccurrences(of: ".00", with: "")
    }
}

/// El mosaico de tinta: saludo, fecha, el show que sigue con su avance y «Abrir evento».
struct HomeHero: View {
    let firstName: String
    let show: HomeOverview.OverviewEvent?
    let emptyTitle: String
    let emptyText: String
    var emptyAction: (label: String, run: () -> Void)?
    let onOpen: (String) -> Void

    var body: some View {
        let now = artaNow()
        VStack(alignment: .leading, spacing: 0) {
            Text(firstName.isEmpty ? HomeText.greeting(now) : "\(HomeText.greeting(now)), \(firstName)")
                .font(.arta(20, .semibold))
                .foregroundStyle(.white)
                .accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier("inicio-greeting")
            Text(HomeText.longDate(now))
                .font(.arta(15, .regular))
                .foregroundStyle(HomeInk.muted)
            Spacer().frame(height: 16)
            if let show, let start = parseDate(show.startsAt) {
                Text(HomeText.when(start, now: now))
                    .font(.arta(28, .semibold))
                    .tracking(-0.6)
                    .foregroundStyle(.white)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                Text(show.name ?? "")
                    .font(.arta(20, .semibold))
                    .foregroundStyle(.white)
                    .lineLimit(1)
                Spacer().frame(height: 16)
                let days = HomeText.daysUntil(start, now: now)
                let pct = min(100, max(0, show.avgProgress?.value ?? 0))
                HStack(alignment: .center, spacing: 16) {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text("Avance de formatos" + (days > 1 ? ", en \(days) días" : ""))
                                .frame(maxWidth: .infinity, alignment: .leading)
                            Text("\(Int(pct.rounded())) %")
                        }
                        .font(.arta(15, .regular))
                        .foregroundStyle(HomeInk.muted)
                        HomeBar(fraction: pct / 100, track: HomeInk.track, fill: .white)
                    }
                    pill("Abrir evento") { onOpen(show.id) }
                        .accessibilityIdentifier("inicio-event-\(show.id)")
                }
            } else {
                Text(emptyTitle)
                    .font(.arta(20, .semibold))
                    .foregroundStyle(.white)
                Text(emptyText)
                    .font(.arta(15, .regular))
                    .foregroundStyle(HomeInk.muted)
                if let emptyAction {
                    Spacer().frame(height: 16)
                    pill(emptyAction.label, action: emptyAction.run)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(HomeInk.ink, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .environment(\.colorScheme, .dark)
    }

    private func pill(_ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .font(.arta(15, .semibold))
                .foregroundStyle(HomeInk.ink)
                .padding(.horizontal, 16)
                .frame(minHeight: 44)
                .background(Color.white, in: Capsule())
        }
        .buttonStyle(.plain)
    }
}

struct HomeBar: View {
    let fraction: Double
    let track: Color
    let fill: Color

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(track)
                if fraction > 0 {
                    Capsule().fill(fill).frame(width: max(6, geo.size.width * min(1, fraction)))
                }
            }
        }
        .frame(height: 6)
        .accessibilityHidden(true)
    }
}

/// Un renglón de «Te toca a ti»: cuántos, qué falta y el monto o la pista; se toca para resolverlo.
struct HomeTurn: Identifiable {
    let id: String
    let title: String
    let count: Int?
    let sub: String?
    let open: () -> Void
}

enum HomeTurns {
    private struct PoRow { let key: String; let authorize: Bool; let title: String; let hint: String }

    /// Las mismas filas y palabras que la web (`PO_APPROVAL_ROWS`).
    private static let poRows: [PoRow] = [
        PoRow(key: "unauthorized", authorize: true, title: "OC por autorizar", hint: "esperan tu visto bueno"),
        PoRow(key: "no_proof", authorize: false, title: "OC por pagar sin comprobante", hint: "súbelo para poder pagar"),
        PoRow(key: "unpaid", authorize: false, title: "OC por pagar", hint: "listas para pagar hoy"),
        PoRow(key: "off_pay_day", authorize: false, title: "OC fuera de día de cobro", hint: "se pagan el próximo día de cobro"),
        PoRow(key: "paid_no_proof", authorize: false, title: "OC por comprobar", hint: "pagadas; falta subir el comprobante"),
    ]

    static let barLabel: [String: String] = [
        "unauthorized": "Por autorizar",
        "no_proof": "Por pagar sin comprobante",
        "unpaid": "Por pagar",
        "off_pay_day": "Fuera de día de cobro",
    ]
    static let barOrder = ["unauthorized", "no_proof", "unpaid", "off_pay_day"]

    /// Arma «Te toca a ti» como la web: OC por lo que les falta, anticipos, formatos, entregas y vencidas.
    @MainActor
    static func build(
        overview: HomeOverview?,
        advances: [AdvanceRow],
        deliveries: Int,
        canAuthorize: Bool,
        canPay: Bool,
        approvesMoney: Bool,
        router: AppRouter
    ) -> [HomeTurn] {
        var out: [HomeTurn] = []
        for row in poRows {
            guard let st = overview?.poStates?.first(where: { $0.key == row.key }), let n = st.count, n > 0 else { continue }
            guard row.authorize ? canAuthorize : canPay else { continue }
            let over = st.over7 ?? 0
            let sub = HomeText.money(st.amount?.value ?? 0) + "; " + (over > 0 ? "\(over) con más de 7 días" : row.hint)
            out.append(HomeTurn(id: "po-\(row.key)", title: row.title, count: n, sub: sub) { router.open(AppRoute.approvals()) })
        }
        for status in ["PENDING", "APPROVED"] {
            let rows = advances.filter { $0.advanceStatus == status }
            guard !rows.isEmpty else { continue }
            let sum = rows.reduce(0) { $0 + ($1.amount?.value ?? 0) }
            let approve = status == "PENDING"
            let focus = rows.count == 1 ? rows[0].id : nil
            out.append(HomeTurn(id: "advances-\(status)", title: approve ? "Anticipos por aprobar" : "Anticipos por pagar", count: rows.count, sub: HomeText.money(sum)) {
                router.open(AppRoute.approvals(focus: focus))
            })
        }
        if approvesMoney, let n = overview?.kpis?.pendingAuthorized, n > 0 {
            let review = (overview?.eventHealth ?? []).filter { ($0.reviewChecklists ?? 0) > 0 }
            let sub = review.count == 1 ? "Entregados en \(review[0].name ?? "el evento")" : "Entregados; esperan tu autorización"
            out.append(HomeTurn(id: "formats", title: "Formatos por autorizar", count: n, sub: sub) {
                if review.count == 1 { router.open(AppRoute.event(review[0].id)) } else { router.open(AppRoute.web(path: "/events?scope=active&ver=revision", title: "Formatos por autorizar")) }
            })
        }
        if deliveries > 0 {
            out.append(HomeTurn(id: "deliveries", title: deliveries == 1 ? "Entrega por aprobar" : "Entregas por aprobar", count: deliveries, sub: "De tareas que pediste") {
                router.open(AppRoute.approvals())
            })
        }
        if let k = overview?.kpis, let overdue = k.overdueTasks, overdue > 0 {
            out.append(HomeTurn(id: "tasks", title: overdue == 1 ? "Tarea vencida" : "Tareas vencidas", count: overdue, sub: "de \(k.openTasks ?? 0) abiertas") {
                router.openTasks(filter: .overdue)
            })
        }
        return out
    }
}

/// Tarjeta blanca del mosaico (la misma de la web: radio 16, relleno 16).
private struct HomeTile<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) { content }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

struct HomeTurnsCard: View {
    let turns: [HomeTurn]

    var body: some View {
        let waiting = turns.reduce(0) { $0 + ($1.count ?? 0) }
        HomeTile {
            HStack {
                Text("Te toca a ti")
                    .font(.arta(20, .semibold))
                    .foregroundStyle(ArtaColor.text)
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                Text(waiting > 0 ? "\(waiting) \(waiting == 1 ? "pendiente" : "pendientes")" : (turns.isEmpty ? "Al día" : ""))
                    .font(.arta(15, .regular))
                    .foregroundStyle(ArtaColor.muted)
            }
            .padding(.bottom, 8)
            if turns.isEmpty {
                Text("Nada espera tu visto bueno.")
                    .font(.arta(17, .regular))
                    .foregroundStyle(ArtaColor.text)
                Text("Las órdenes, formatos y tareas que te toquen aparecen aquí.")
                    .font(.arta(15, .regular))
                    .foregroundStyle(ArtaColor.muted)
            } else {
                ForEach(Array(turns.enumerated()), id: \.element.id) { i, t in
                    if i > 0 { Divider().overlay(ArtaColor.line) }
                    Button(action: t.open) {
                        HStack(spacing: 0) {
                            Text(t.count.map(String.init) ?? "")
                                .font(.arta(28, .medium))
                                .monospacedDigit()
                                .foregroundStyle(ArtaColor.text)
                                .frame(minWidth: 48, alignment: .leading)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(t.title)
                                    .font(.arta(17, .medium))
                                    .foregroundStyle(ArtaColor.text)
                                if let sub = t.sub {
                                    Text(sub)
                                        .font(.arta(15, .regular))
                                        .foregroundStyle(ArtaColor.muted)
                                }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            Image(systemName: "chevron.right")
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(ArtaColor.tertiary)
                        }
                        .frame(minHeight: 60)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier(t.id.hasPrefix("po-") || t.id.hasPrefix("advances-") ? "inicio-approvals" : "inicio-turn-\(t.id)")
                }
            }
        }
        .accessibilityIdentifier("inicio-approvals-card")
    }
}

/// «Comprometido sin pagar»: el total y una barra azul por lo que le falta a cada grupo de órdenes.
struct HomeCommittedCard: View {
    let overview: HomeOverview
    let open: () -> Void

    var body: some View {
        let states = overview.poStates ?? []
        let bars = HomeTurns.barOrder.compactMap { key in states.first(where: { $0.key == key && ($0.amount?.value ?? 0) > 0 }) }
        let total = bars.reduce(0) { $0 + ($1.amount?.value ?? 0) }
        // Parte del total comprometido (revisión 05-12-2026: antes era relativo al mayor y se leía 100 %).
        let maxAmount = max(1, bars.map { $0.amount?.value ?? 0 }.reduce(0, +))
        Button(action: open) {
            HomeTile {
                Text("Comprometido sin pagar")
                    .font(.arta(15, .regular))
                    .foregroundStyle(ArtaColor.muted)
                Text(HomeText.money(total))
                    .font(.arta(28, .semibold))
                    .tracking(-0.6)
                    .monospacedDigit()
                    .foregroundStyle(ArtaColor.text)
                if bars.isEmpty {
                    Text("Nada por autorizar ni por pagar.")
                        .font(.arta(15, .regular))
                        .foregroundStyle(ArtaColor.muted)
                }
                ForEach(bars, id: \.key) { b in
                    HStack(alignment: .lastTextBaseline, spacing: 8) {
                        Text(HomeTurns.barLabel[b.key] ?? b.key)
                            .font(.arta(15, .regular))
                            .foregroundStyle(ArtaColor.text)
                        Text((b.count ?? 0) == 1 ? "1 orden" : "\(b.count ?? 0) órdenes")
                            .font(.arta(13, .regular))
                            .foregroundStyle(ArtaColor.tertiary)
                        Spacer()
                        Text(HomeText.money(b.amount?.value ?? 0))
                            .font(.arta(15, .regular))
                            .monospacedDigit()
                            .foregroundStyle(ArtaColor.text)
                    }
                    .padding(.top, 16)
                    HomeBar(fraction: (b.amount?.value ?? 0) / maxAmount, track: ArtaColor.line, fill: HomeInk.blue)
                        .padding(.top, 8)
                }
            }
        }
        .buttonStyle(.plain)
    }
}
