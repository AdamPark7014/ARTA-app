import Foundation

// Administración (minuta del 14-12-2026 y Adam, 30-12-2026): el dinero de todos los eventos. Aquí lo que no es pantalla: los datos del
// API (`finanzas/administracion.controller.ts`), sumar, juntar por evento, validar un pago y armar lo que se manda.

/// Un evento de Administración. En una fila solo vienen `id` y `name`; en la lista, también su fecha y su arte.
struct AdminEventRef: Codable, Equatable, Identifiable, Hashable {
    let id: String
    var name: String
    var status: String?
    var startsAt: String?
    var endsAt: String?
    var posterUrl: String?
}

/// Un pago: de un evento (`ORDEN` o `ADDENDUM`: concepto y monto vienen de ahí) o capturado aquí (`MANUAL`).
struct AdminPayment: Codable, Equatable, Identifiable {
    let id: String
    var source: String
    var event: AdminEventRef?
    var concept: String
    var amount: Double
    var paymentMethod: String?
    var cashBox: String?
    var owedTo: String?
    var deliveredBy: String?
    var deliveredAt: String?
    var paid: Bool?

    /// Una orden ya pagada no se debe, aunque falte anotar de qué caja salió.
    var isSettled: Bool { deliveredAt != nil || paid == true }
    var isManual: Bool { source == "MANUAL" }
    var isAddendum: Bool { source == "ADDENDUM" }
}

struct AdminCashBox: Codable, Equatable, Hashable {
    let key: String
    let label: String
}

struct AdminPayments: Codable {
    var cashBoxes: [AdminCashBox]
    var events: [AdminEventRef]
    var rows: [AdminPayment]
}

/// Un Excel de contabilidad: se baja, se trabaja y se vuelve a subir; el nuevo reemplaza al anterior.
struct AdminFile: Codable, Equatable, Identifiable {
    struct Author: Codable, Equatable { var fullName: String? }
    let id: String
    var name: String
    var sizeBytes: Int?
    var updatedAt: String?
    var updatedBy: Author?
}

struct FinanceOrder: Codable, Equatable, Identifiable {
    struct Proof: Codable, Equatable { let id: String; var fileUrl: String }
    let id: String
    var vendorName: String?
    var rubro: String?
    var amount: Double
    var paymentLabel: String?
    var authorizedAt: String?
    var paidAt: String?
    var event: AdminEventRef?
    var proofs: [Proof]?
    var needsProof: Bool?
}

struct FinanceAdvance: Codable, Equatable, Identifiable {
    let id: String
    var label: String?
    var amount: Double
    var status: String?
    var event: AdminEventRef?
    var paidAt: String?
    var proofUrl: String?
}

struct FinanceSummary: Codable {
    var toPay: [FinanceOrder]?
    var paid: [FinanceOrder]?
    var advances: [FinanceAdvance]?
}

enum Administracion {
    /// Las secciones y su `?vista=` de la web.
    enum Section: String, CaseIterable, Hashable {
        case events = "eventos", payments = "pagos", adendums, proofs = "comprobantes", excel

        var label: String {
            switch self {
            case .payments: return "Todos los pagos"
            case .events: return "Eventos"
            case .adendums: return "Addendums"
            case .proofs: return "Comprobantes"
            case .excel: return "Excel"
            }
        }

        /// La entrada (el arte de todos los eventos y lo que no es de uno solo) o, dentro de un evento, solo lo suyo.
        static func sections(inEvent: Bool) -> [Section] { inEvent ? [.payments, .adendums, .proofs] : [.events, .payments, .proofs, .excel] }

        /// La sección de `?vista=`; la que no existe ahí (o ninguna) abre la primera.
        static func of(_ key: String?, inEvent: Bool) -> Section {
            let all = sections(inEvent: inEvent)
            return all.first { $0.rawValue == (key ?? "").lowercased() } ?? all[0]
        }
    }

    /// Suma en centavos enteros: sin los 0.1 + 0.2 de los decimales.
    static func sum(_ rows: [AdminPayment]) -> Double {
        Double(rows.reduce(0) { $0 + Int(($1.amount * 100).rounded()) }) / 100
    }

    static func owed(_ rows: [AdminPayment]) -> [AdminPayment] { rows.filter { !$0.isSettled } }
    static func delivered(_ rows: [AdminPayment]) -> [AdminPayment] { rows.filter { $0.isSettled } }
    static func countLabel(_ n: Int) -> String { n == 0 ? "Ninguno" : n == 1 ? "1 pago" : "\(n) pagos" }

    /// Un evento en la entrada: lo que debe; `nil` = todavía no tiene pagos.
    struct WallEvent: Equatable, Identifiable {
        let event: AdminEventRef
        let owed: Double?
        var id: String { event.id }
    }

    struct Wall: Equatable {
        var current: [WallEvent]
        var past: [WallEvent]
    }

    /// El API manda las fechas en UTC y con el mismo formato (`2026-12-31T02:00:00.000Z`): se comparan como texto contra el
    /// inicio de hoy en México.
    static func isPast(_ e: AdminEventRef, startOfToday: Date) -> Bool {
        if e.status == "CLOSED" || e.status == "CANCELLED" { return true }
        guard let last = e.endsAt ?? e.startsAt else { return false }
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return last < iso.string(from: startOfToday)
    }

    /// Lo que debe un evento (órdenes, addendums y lo capturado aquí); `nil` sin ningún pago.
    static func owed(of eventId: String, _ rows: [AdminPayment]) -> Double? {
        let mine = rows.filter { $0.event?.id == eventId }
        return mine.isEmpty ? nil : sum(owed(mine))
    }

    /// Todos los eventos, tengan o no pagos: los que vienen del más próximo al más lejano y los pasados del más reciente al más viejo.
    static func wall(_ events: [AdminEventRef], _ rows: [AdminPayment], query: String = "", startOfToday: Date) -> Wall {
        let needle = PayRules.trimmed(query)
        let found = events.filter { needle.isEmpty || $0.name.range(of: needle, options: .caseInsensitive) != nil }
        func build(_ list: [AdminEventRef]) -> [WallEvent] { list.map { WallEvent(event: $0, owed: owed(of: $0.id, rows)) } }
        return Wall(
            current: build(found.filter { !isPast($0, startOfToday: startOfToday) }.sorted { ($0.startsAt ?? "9999") < ($1.startsAt ?? "9999") }),
            past: build(found.filter { isPast($0, startOfToday: startOfToday) }.sorted { ($0.startsAt ?? "") > ($1.startsAt ?? "") })
        )
    }

    /// Lo que se escribe en el cuadro de un pago. `deliveredAt` es `AAAA-MM-DD`.
    struct Form: Equatable {
        var eventId: String?
        var concept = ""
        var amount = ""
        var owedTo = ""
        var cashBox: String?
        var delivered = false
        var deliveredBy = ""
        var deliveredAt: String
    }

    struct Problems: Equatable {
        var concept: String?
        var amount: String?
        var owedTo: String?
        var cashBox: String?
        var deliveredBy: String?
        var any: Bool { self != Problems() }
    }

    static func form(of row: AdminPayment?, eventId: String?, myName: String, today: String) -> Form {
        guard let row else { return Form(eventId: eventId, deliveredBy: myName, deliveredAt: today) }
        let whole = row.amount.rounded() == row.amount
        return Form(
            eventId: row.event?.id, concept: row.concept,
            amount: whole ? String(Int(row.amount)) : String(format: "%.2f", row.amount),
            owedTo: row.owedTo ?? "", cashBox: row.cashBox, delivered: row.deliveredAt != nil,
            deliveredBy: row.deliveredBy ?? myName,
            // El API guarda la entrega al mediodía de México: el día es el de la fecha escrita.
            deliveredAt: row.deliveredAt.map { String($0.prefix(10)) } ?? today
        )
    }

    /// De una orden o addendum (`fromEvent`) el concepto y el monto ya vienen puestos.
    static func validate(_ form: Form, fromEvent: Bool) -> Problems {
        Problems(
            concept: !fromEvent && PayRules.trimmed(form.concept).count < 3 ? "Escribe el concepto" : nil,
            amount: !fromEvent && Adendums.parseAmount(form.amount) == nil ? "Escribe el monto" : nil,
            owedTo: PayRules.trimmed(form.owedTo).count < 3 ? "Escribe a quién se le debe" : nil,
            cashBox: form.delivered && (form.cashBox ?? "").isEmpty ? "Elige de qué caja salió" : nil,
            deliveredBy: form.delivered && PayRules.trimmed(form.deliveredBy).isEmpty ? "Escribe quién entregó el dinero" : nil
        )
    }

    /// El control viaja siempre y con `null` explícito (quitar la entrega la borra); evento, concepto y monto, solo en un pago capturado aquí.
    struct PaymentBody: Encodable {
        let form: Form
        let fromEvent: Bool
        let entity: String

        private enum Keys: String, CodingKey { case cashBox, owedTo, deliveredBy, deliveredAt, entity, eventId, concept, amount }

        func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: Keys.self)
            try c.encode(form.cashBox, forKey: .cashBox)
            try c.encode(PayRules.trimmed(form.owedTo), forKey: .owedTo)
            try c.encode(form.delivered ? PayRules.trimmed(form.deliveredBy) : nil, forKey: .deliveredBy)
            try c.encode(form.delivered ? form.deliveredAt : nil, forKey: .deliveredAt)
            guard !fromEvent else { return }
            try c.encode(entity, forKey: .entity)
            try c.encode(form.eventId, forKey: .eventId)
            try c.encode(PayRules.trimmed(form.concept), forKey: .concept)
            try c.encode(Adendums.parseAmount(form.amount), forKey: .amount)
        }
    }

    // MARK: Comprobantes

    enum Period: String, CaseIterable, Hashable {
        case month = "Este mes", previous = "Mes pasado", days30 = "Últimos 30 días", year = "Este año"
    }

    static func range(of period: Period, today: Date, calendar: Calendar) -> (from: Date, to: Date) {
        let month = calendar.dateInterval(of: .month, for: today)?.start ?? today
        switch period {
        case .month: return (month, today)
        case .previous:
            return (calendar.date(byAdding: .month, value: -1, to: month) ?? month, calendar.date(byAdding: .day, value: -1, to: month) ?? month)
        case .days30: return (calendar.date(byAdding: .day, value: -29, to: today) ?? today, today)
        case .year: return (calendar.dateInterval(of: .year, for: today)?.start ?? today, today)
        }
    }

    // MARK: Excel

    static let excelMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    /// 10 MB, el tope del API: se avisa antes de gastar datos.
    static let excelMaxBytes = 10 * 1024 * 1024

    static func downloadPath(_ fileId: String) -> String { "/api/administracion/archivos/\(fileId)/descargar" }

    /// El API solo recibe .xlsx (el formato de Excel desde 2007). `nil` = se puede subir.
    static func excelProblem(name: String, size: Int) -> String? {
        if !name.lowercased().hasSuffix(".xlsx") { return "Solo se aceptan archivos de Excel (.xlsx)" }
        return size > excelMaxBytes ? "El Excel pesa más de 10 MB" : nil
    }

    static func sizeLabel(_ bytes: Int) -> String {
        bytes >= 1024 * 1024 ? String(format: "%.1f MB", Double(bytes) / 1_048_576) : "\(max(1, bytes / 1024)) kB"
    }
}
