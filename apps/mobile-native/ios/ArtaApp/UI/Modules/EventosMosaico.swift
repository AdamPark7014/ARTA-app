import SwiftUI

// Lista de eventos homologada con el panel web en el teléfono (events/page.tsx): arriba el show más
// cercano en el mosaico de tinta y, debajo, «Después» en un solo mosaico blanco con un renglón por
// evento. Mismas palabras, tamaños (15/20/16/13) y colores que la web.

enum EventsInk {
    /// En oscuro (Auditorio) sube a #2C2C2E: igual al fondo se perdía (revisión 05-12-2026).
    static var ink: Color { ArtaTheme.isLight ? Color(hex: 0x1D1D1F) : Color(hex: 0x2C2C2E) }
    static let muted = Color(hex: 0xB7B7BC)
    static let track = Color(hex: 0xFFFFFF, opacity: 0.16)
    static let secondary = Color(hex: 0x515154)
    static let dateFill = Color(hex: 0xF5F5F7)
}

/// Las fechas y el lugar con las mismas palabras que la web (`eventWhen` y `whenText`).
enum EventWebText {
    private static let weekdays = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"]
    static let months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    private static var cal: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.locale = Locale(identifier: "es_MX")
        c.timeZone = ArtaClock.zone
        return c
    }

    private static func cap(_ s: String) -> String { s.prefix(1).uppercased() + s.dropFirst() }

    /// «lun 7 dic · en 5 días», «13 – 14 dic · en 11 días».
    static func eventWhen(_ e: ArtaEvent, now: Date = artaNow()) -> String {
        guard let s = parseDate(e.startsAt) else { return "" }
        let c = cal
        let en = parseDate(e.endsAt)
        let sd = c.startOfDay(for: s)
        let multi = en.map { c.startOfDay(for: $0) > sd } ?? false
        let sy = c.component(.year, from: s), ny = c.component(.year, from: now)
        let year = sy != ny || (multi && c.component(.year, from: en!) != ny)
        let sm = c.component(.month, from: s) - 1, sday = c.component(.day, from: s)
        var date: String
        if multi, let en {
            let em = c.component(.month, from: en) - 1, eday = c.component(.day, from: en), ey = c.component(.year, from: en)
            let from = (sm == em && sy == ey) ? "\(sday)" : "\(sday) \(months[sm])"
            date = "\(from) – \(eday) \(months[em])" + (year ? " \(ey)" : "")
        } else {
            date = "\(weekdays[c.component(.weekday, from: s) - 1]) \(sday) \(months[sm])" + (year ? " \(sy)" : "")
        }
        let today = c.startOfDay(for: now)
        let days = c.dateComponents([.day], from: today, to: sd).day ?? 0
        let last = c.startOfDay(for: en ?? s)
        var rel = ""
        if days == 0 { rel = "hoy" }
        else if days == 1 { rel = "mañana" }
        else if days > 1 && days <= 90 { rel = "en \(days) días" }
        else if days < 0 && last >= today { rel = "en curso" }
        return rel.isEmpty ? date : "\(date) · \(rel)"
    }

    /// «Hoy, 21:00», «Mañana, 20:30», «Lun 7 dic, en 5 días», «Cancelado, era el jue 17 dic».
    static func when(_ e: ArtaEvent, now: Date = artaNow()) -> String {
        guard let s = parseDate(e.startsAt) else { return "Sin fecha" }
        let c = cal
        let days = c.dateComponents([.day], from: c.startOfDay(for: now), to: c.startOfDay(for: s)).day ?? 0
        let base = eventWhen(e, now: now)
        let date = base.components(separatedBy: " · ").first ?? base
        if e.status == "CANCELLED" { return days >= 0 ? "Cancelado, era el \(date)" : cap(date) }
        let time = String(format: "%02d:%02d", c.component(.hour, from: s), c.component(.minute, from: s))
        let at = time != "00:00" ? ", \(time)" : ""
        let multi = parseDate(e.endsAt).map { c.startOfDay(for: $0) > c.startOfDay(for: s) } ?? false
        if days == 0 && !multi { return "Hoy\(at)" }
        if days == 1 && !multi { return "Mañana\(at)" }
        return cap(base.replacingOccurrences(of: " · ", with: ", "))
    }

    /// Revisión 05-12-2026 (maqueta aprobada): «mié 9 dic · 20:30 · Foro Jardín Quetzal», la misma línea en Inicio y Eventos.
    /// Sin hora (medianoche) no la repite; sin lugar, tampoco.
    static func shortLine(_ e: ArtaEvent, now: Date = artaNow()) -> String {
        guard let s = parseDate(e.startsAt) else { return "Sin fecha" }
        let c = cal
        let base = eventWhen(e, now: now)
        var parts: [String] = [base.components(separatedBy: " · ").first ?? base]
        let time = String(format: "%02d:%02d", c.component(.hour, from: s), c.component(.minute, from: s))
        if time != "00:00" { parts.append(time) }
        // Ronda 6: solo el recinto (o la ciudad si no hay recinto); la ciudad completa va en el detalle.
        let venue = e.venue?.trimmingCharacters(in: .whitespaces) ?? ""
        let city = (e.city ?? "").split(separator: ",").first.map { String($0).trimmingCharacters(in: .whitespaces) } ?? ""
        let where_ = venue.isEmpty ? city : venue
        if !where_.isEmpty { parts.append(where_) }
        return parts.joined(separator: " · ")
    }

    /// Lugar sin repetir la ciudad de casa: «Foro Jardín Quetzal, San Andrés Cholula».
    static func place(_ e: ArtaEvent) -> String {
        let city = e.city?.trimmingCharacters(in: .whitespaces)
        let keepCity = (city?.isEmpty == false && city?.lowercased() != "puebla") ? city : nil
        return [e.venue?.trimmingCharacters(in: .whitespaces), keepCity].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")
    }

    static func pct(_ v: Double) -> String { "\(Int(min(100, max(0, v)).rounded())) %" }

    /// Pasado = cerrado/cancelado o con fecha (fin o inicio) anterior a hoy (`isPastEvent`).
    static func isPast(_ e: ArtaEvent, now: Date = artaNow()) -> Bool {
        if e.status == "CLOSED" || e.status == "CANCELLED" { return true }
        guard let s = parseDate(e.startsAt) else { return false }
        return (parseDate(e.endsAt) ?? s) < cal.startOfDay(for: now)
    }

    static func monthShort(_ d: Date) -> String { months[cal.component(.month, from: d) - 1] }
    static func day(_ d: Date) -> String { "\(cal.component(.day, from: d))" }
}

/// El show más cercano, en el mosaico de tinta (`.ev-lead`).
struct EventsLeadCard: View {
    let event: ArtaEvent
    let progress: Double?
    let onOpen: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(EventWebText.when(event))
                .font(.arta(15, .medium))
                .foregroundStyle(EventsInk.muted)
            Text(event.name)
                .font(.arta(20, .semibold))
                .foregroundStyle(.white)
                .lineLimit(2)
                .padding(.top, 4)
                .accessibilityAddTraits(.isHeader)
            let place = EventWebText.place(event)
            if !place.isEmpty {
                Text(place)
                    .font(.arta(15, .regular))
                    .foregroundStyle(EventsInk.muted)
                    .padding(.top, 4)
            }
            HStack(alignment: .center, spacing: 16) {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text("Avance de formatos")
                            .font(.arta(15, .regular))
                            .foregroundStyle(EventsInk.muted)
                        Spacer(minLength: 8)
                        if let progress {
                            Text(EventWebText.pct(progress))
                                .font(.arta(15, .semibold))
                                .monospacedDigit()
                                .foregroundStyle(.white)
                        }
                    }
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(EventsInk.track)
                            if let progress, progress > 0 {
                                Capsule().fill(Color.white).frame(width: max(8, geo.size.width * min(1, progress / 100)))
                            }
                        }
                    }
                    .frame(height: 8)
                    .accessibilityHidden(true)
                }
                Button(action: onOpen) {
                    Text("Abrir evento")
                        .font(.arta(15, .semibold))
                        .foregroundStyle(EventsInk.ink)
                        .padding(.horizontal, 16)
                        .frame(minHeight: 44)
                        .background(Color.white, in: Capsule())
                }
                .buttonStyle(ArtaPressStyle(scale: 0.98))
            }
            .padding(.top, 16)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(EventsInk.ink, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .environment(\.colorScheme, .dark)
    }
}

/// El mosaico blanco de la lista (`.ev-listtile`): título opcional, grupos y renglones con línea fina.
struct EventsListTile: View {
    let title: String?
    let groups: [(title: String?, rows: [ArtaEvent])]
    let progress: [String: Double]
    let showProgress: Bool
    let onOpen: (ArtaEvent) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let title {
                Text(title)
                    .font(.arta(15, .semibold))
                    .foregroundStyle(EventsInk.secondary)
                    .padding(.top, 12)
                    .accessibilityAddTraits(.isHeader)
            }
            ForEach(Array(groups.enumerated()), id: \.offset) { gi, group in
                if let gt = group.title {
                    Text(gt)
                        .font(.arta(13, .semibold))
                        .foregroundStyle(EventsInk.secondary)
                        .padding(.top, 12)
                }
                ForEach(Array(group.rows.enumerated()), id: \.element.id) { i, e in
                    if i > 0 || (gi > 0 && group.title == nil) {
                        Divider().padding(.leading, 52)
                    }
                    Button { onOpen(e) } label: {
                        row(e, progress: (showProgress && e.status != "CANCELLED") ? progress[e.id] : nil)
                    }
                    .buttonStyle(ArtaPressStyle(scale: 0.99))
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    private func row(_ e: ArtaEvent, progress: Double?) -> some View {
        HStack(spacing: 12) {
            VStack(spacing: 0) {
                if let start = parseDate(e.startsAt) {
                    Text(EventWebText.day(start))
                        .font(.arta(16, .semibold))
                        .monospacedDigit()
                        .foregroundStyle(ArtaColor.text)
                    Text(EventWebText.monthShort(start))
                        .font(.arta(13, .regular))
                        .foregroundStyle(EventsInk.secondary)
                } else {
                    Text("—").font(.arta(13, .regular)).foregroundStyle(EventsInk.secondary)
                }
            }
            .frame(width: 40, height: 40)
            .background(EventsInk.dateFill, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 0) {
                Text(e.name)
                    .font(.arta(16, .semibold))
                    .foregroundStyle(ArtaColor.text)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                Text(EventWebText.when(e))
                    .font(.arta(13, .regular))
                    .monospacedDigit()
                    .foregroundStyle(ArtaColor.text)
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let progress {
                Text(EventWebText.pct(progress))
                    .font(.arta(13, .regular))
                    .monospacedDigit()
                    .foregroundStyle(EventsInk.secondary)
            }
            if let status = e.status, ["DRAFT", "CLOSED", "CANCELLED"].contains(status) {
                StatusPill(text: EventInfo.statusLabel(status), tone: EventInfo.statusTone(status))
            }
        }
        .padding(.vertical, 12)
        .contentShape(Rectangle())
    }
}

/// La lupa redonda de 44 junto al segmentado (`.ev-tools__lupa`).
struct EventsSearchToggle: View {
    let open: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: open ? "xmark" : "magnifyingglass")
                .font(.system(size: 17, weight: .regular))
                .foregroundStyle(ArtaColor.text)
                .frame(width: 44, height: 44)
                .background(ArtaColor.bgElev, in: Circle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.96))
        .accessibilityLabel(open ? "Cerrar búsqueda" : "Buscar evento")
    }
}
