import SwiftUI

// Avisos homologados con el panel web en el teléfono (notifications/page.tsx y NoticeRow): arriba, en
// el mosaico de tinta, lo que espera tu decisión con su botón («Resolver», «Entregar», «Revisar»…);
// abajo el historial por día en un mosaico blanco. Mismos tamaños (16/15/13) y palabras que la web.

enum NoticeWeb {
    /// Cuántos caben en el mosaico de tinta antes de «Ver los N» (`INK_MAX` de la web).
    static let inkMax = 3
    static let blue = Color(hex: 0x006AD6)
    static let inkLine = Color(hex: 0xFFFFFF, opacity: 0.16)

    private static let taskToDeliver: Set<String> = [
        "task.assigned", "task.reassigned", "task.rejected", "task.reopened", "task.due_soon", "task.overdue", "chat.ref.task",
    ]
    private static let actionVerb: [String: String] = [
        "po.authorized": "Pagar",
        "po.to_pay": "Pagar",
        "advance.requested": "Revisar",
        "advance.approved": "Pagar",
        "checklist.assigned": "Llenar",
        "checklist.signature_needed": "Firmar",
    ]

    /// `noticeAction` de la web: el verbo del siguiente paso; lo que solo informa no lleva botón.
    static func verb(_ n: NotificationDto) -> String? {
        if n.isRead { return nil }
        let t = n.type.lowercased()
        let link = n.linkUrl ?? ""
        let task = link.range(of: "[?&]task=[^&#]+", options: .regularExpression) != nil
        if task && taskToDeliver.contains(t) { return "Entregar" }
        if task && t == "task.submitted" { return "Revisar" }
        if !link.isEmpty, let v = actionVerb[t] { return v }
        if !link.isEmpty && NoticeChannel.of(n.type) == .approvals && !t.hasPrefix("campaign.") && !t.hasPrefix("convenios.") { return "Revisar" }
        return nil
    }

    /// Un trozo del mosaico blanco del historial dentro de la lista: el primero redondea arriba y el último abajo.
    @MainActor static func slice(first: Bool, last: Bool) -> some View {
        UnevenRoundedRectangle(
            topLeadingRadius: first ? 14 : 0,
            bottomLeadingRadius: last ? 14 : 0,
            bottomTrailingRadius: last ? 14 : 0,
            topTrailingRadius: first ? 14 : 0,
            style: .continuous
        )
        .fill(ArtaColor.bgElev)
        .padding(.horizontal, ArtaLayout.gutter)
    }
}

/// El mosaico de tinta (`.nt-ink`): «3 esperan tu decisión» y hasta tres renglones con su botón.
struct NoticesInkTile: View {
    let rows: [NotificationDto]
    let total: Int
    let now: Date
    let onOpen: (NotificationDto) -> Void
    let onMarkRead: (NotificationDto) -> Void
    let onSeeAll: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text("\(total)")
                    .font(.system(size: 28, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(.white)
                Text(total == 1 ? "espera tu decisión" : "esperan tu decisión")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(EventsInk.muted)
                    .accessibilityAddTraits(.isHeader)
            }
            if rows.isEmpty {
                Text("Nada espera tu visto bueno ahora.")
                    .font(.system(size: 15))
                    .foregroundStyle(EventsInk.muted)
                    .padding(.top, 8)
                    .padding(.bottom, 4)
            }
            ForEach(Array(rows.enumerated()), id: \.element.id) { i, n in
                if i > 0 { Rectangle().fill(NoticeWeb.inkLine).frame(height: 0.5).padding(.leading, 40) }
                NoticeWebRow(item: n, now: now, onInk: true, onOpen: { onOpen(n) }, onMarkRead: { onMarkRead(n) })
            }
            if total > rows.count {
                Button(action: onSeeAll) {
                    Text("Ver los \(total)")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(EventsInk.ink, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .environment(\.colorScheme, .dark)
    }
}

/// El renglón de la web: círculo con el ícono del tema (lleno si espera algo de ti), punto y título,
/// cuerpo, «Tema · hace 3 h», y debajo el botón del siguiente paso con la palomita de leído.
struct NoticeWebRow: View {
    let item: NotificationDto
    let now: Date
    let onInk: Bool
    let onOpen: () -> Void
    let onMarkRead: () -> Void

    private var channel: NoticeChannel { NoticeChannel.of(item.type) }

    private var meta: String {
        let age = NoticeKinds.age(item.createdAt, now: now)
        return age.isEmpty ? channel.label : "\(channel.label) · \(age)"
    }

    var body: some View {
        let action = NoticeKinds.needsAction(item.type)
        let verb = NoticeWeb.verb(item)
        let titleColor: Color = onInk ? .white : ArtaColor.text
        let soft: Color = onInk ? EventsInk.muted : ArtaColor.muted
        VStack(alignment: .leading, spacing: 0) {
            Button(action: onOpen) {
                HStack(alignment: .top, spacing: 16) {
                    Image(systemName: channel.icon)
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(onInk || action ? Color.white : ArtaColor.muted)
                        .frame(width: 24, height: 24)
                        .background {
                            if onInk {
                                Circle().stroke(Color.white, lineWidth: 1.5)
                            } else if action {
                                Circle().fill(NoticeWeb.blue)
                            } else {
                                Circle().stroke(ArtaColor.tertiary, lineWidth: 1.5)
                            }
                        }
                        .padding(.top, 1)
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(alignment: .top, spacing: 8) {
                            if !item.isRead {
                                Circle().fill(onInk ? Color.white : NoticeWeb.blue).frame(width: 7, height: 7).padding(.top, 8)
                            }
                            Text(item.title)
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(titleColor)
                                .lineLimit(2)
                                .multilineTextAlignment(.leading)
                        }
                        if let text = item.body, !text.isEmpty {
                            Text(plainText(text))
                                .font(.system(size: 15))
                                .monospacedDigit()
                                .foregroundStyle(soft)
                                .lineLimit(3)
                                .multilineTextAlignment(.leading)
                        }
                        Text(meta)
                            .font(.system(size: 13))
                            .monospacedDigit()
                            .foregroundStyle(soft)
                            .lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.vertical, 12)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityValue(item.isRead ? "" : "Sin leer")

            if verb != nil || !item.isRead {
                HStack(spacing: 8) {
                    if let verb {
                        Button(action: onOpen) {
                            Text(verb)
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(onInk ? EventsInk.ink : ArtaColor.text)
                                .padding(.horizontal, 18)
                                .frame(minHeight: 44)
                                .background {
                                    if onInk { Capsule().fill(Color.white) } else { Capsule().stroke(ArtaColor.lineStrong, lineWidth: 1) }
                                }
                        }
                        .buttonStyle(ArtaPressStyle(scale: 0.97))
                    }
                    if !item.isRead {
                        // Con texto (revisión 05-12-2026): la palomita sola no decía si aprobaba o marcaba leído.
                        Button(action: onMarkRead) {
                            Text("Leído")
                                .font(.system(size: 15, weight: .medium))
                                .foregroundStyle(soft)
                                .padding(.horizontal, 12)
                                .frame(minHeight: 44)
                                .contentShape(Capsule())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Marcar como leído")
                    }
                }
                .padding(.leading, 40)
                .padding(.bottom, 12)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
