import Foundation

/// El «ahora» de toda la interfaz (ronda 6, 05-12-2026): en el modo de muestra es el reloj congelado de la demo
/// (sábado 5 de diciembre de 2026, 09:41 de México); en la app real es la hora del sistema.
/// Todo texto relativo («hace 21 min», «en 4 días», «Buenos días», «Vence hoy») sale de aquí, no de `Date()`.
func artaNow() -> Date {
    DemoMode.isActive ? DemoClock.now : Date()
}

/// La zona de ARTA: un evento ocurre en un lugar (Puebla), no donde esté el teléfono. Se fija como zona por omisión
/// de la app al arrancar, así `Calendar.current` y cada `DateFormatter` cuentan los días y dicen la hora de México
/// (la captura del simulador en otra zona ya no cambia «mié 9 dic · 20:30» por «jue 10 dic · 09:30»).
enum ArtaClock {
    static let zone: TimeZone = TimeZone(identifier: "America/Mexico_City") ?? TimeZone.current

    /// Debe correr antes de crear cualquier formateador (`ArtaApp.init` y `AppDelegate`).
    static func configure() {
        NSTimeZone.default = zone
    }

    /// Calendario gregoriano de México, semana de lunes a domingo.
    static let calendar: Calendar = {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = zone
        cal.locale = Locale(identifier: "es_MX")
        cal.firstWeekday = 2
        cal.minimumDaysInFirstWeek = 4
        return cal
    }()

    /// «Hoy» y «ayer» según el reloj de la app (no el del sistema: en la demo está congelado).
    static func isToday(_ day: Date) -> Bool { calendar.isDate(day, inSameDayAs: artaNow()) }

    static func isYesterday(_ day: Date) -> Bool {
        guard let yesterday = calendar.date(byAdding: .day, value: -1, to: artaNow()) else { return false }
        return calendar.isDate(day, inSameDayAs: yesterday)
    }

    private static func makeFormatter(_ pattern: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = zone
        f.calendar = calendar
        f.dateFormat = pattern
        return f
    }

    private static let hourMinute = makeFormatter("HH:mm")
    private static let dayHourMinute = makeFormatter("EEE d MMM yyyy · HH:mm")

    /// «20:30» si es hoy y se pide sin día; si no, «mié 9 dic · 20:30». Siempre 24 h, como el resto de la app
    /// (`.formatted(time: .shortened)` salía «8:30 p. m.», ronda 6).
    static func stamp(_ date: Date, omitDay: Bool = false) -> String {
        (omitDay ? hourMinute : dayHourMinute).string(from: date).replacingOccurrences(of: ".", with: "")
    }
}
