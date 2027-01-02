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

    // MARK: Revisión 05-12-2026 (maqueta aprobada): cada aviso en una tarjeta blanca con el color de su módulo

    /// El módulo de un aviso: orden de compra → Órdenes, anticipos → Anticipos, finanzas → Finanzas, tareas → Tareas, chat → Chat,
    /// eventos → Eventos, campañas → Campañas, formatos y archivos → Plantillas; lo demás, Inicio.
    static func module(for n: NotificationDto) -> ModuleStyle {
        let t = n.type.lowercased()
        let path: String
        if t.hasPrefix("po.") {
            path = "/purchase-orders"
        } else if t.hasPrefix("advance.") {
            // Ronda 13 (defecto 7): los anticipos llevan el color de su módulo (verde bosque), no el de Finanzas.
            path = "/advances"
        } else if t.hasPrefix("finance.") || t.hasSuffix(".paid") {
            path = "/administracion"
        } else if t.hasPrefix("task.") {
            path = "/tasks"
        } else if t.hasPrefix("chat.") {
            path = "/chat"
        } else if t.hasPrefix("event.") || t.hasPrefix("ticketing.") {
            path = "/events"
        } else if t.hasPrefix("campaign.") || t.hasPrefix("convenios.") {
            path = "/campaigns"
        } else if ["checklist.", "document.", "file.", "folder.", "slot."].contains(where: { t.hasPrefix($0) }) {
            path = "/checklists"
        } else if t.hasPrefix("notice.") {
            // Ronda 7 (defecto 6): el acuse de «ya vio» no es de ningún módulo; gris neutro en vez del azul de Inicio.
            return ModuleStyle(base: 0x515154)
        } else {
            path = "/dashboard"
        }
        return ModuleTint.style(for: path)
    }

    /// El ícono del aviso: el propio del tipo (acuse de visto, ubicación) o el de su módulo.
    static func icon(for n: NotificationDto) -> String {
        let t = n.type.lowercased()
        if t == NoticeKinds.locationReminder { return "ubicacion" }
        if t.hasPrefix("po.") { return "ordenes" }
        if t.hasPrefix("advance.") { return "anticipos" }
        if t.hasPrefix("finance.") || t.hasSuffix(".paid") { return "administracion" }
        if t.hasPrefix("task.") || t == "chat.ref.task" { return "tareas" }
        if t.hasPrefix("chat.") { return "chat" }
        if t.hasPrefix("event.") || t.hasPrefix("ticketing.") { return "eventos" }
        if t.hasPrefix("checklist.") { return "formatos" }
        if t.hasPrefix("campaign.") || t.hasPrefix("convenios.") { return "campanas" }
        if ["document.", "file.", "folder.", "slot."].contains(where: { t.hasPrefix($0) }) { return "carpetas" }
        return "avisos"
    }

    /// El verbo del botón: «Autorizar» una orden, «Aprobar» un anticipo o una entrega, «Abrir tarea», «Pagar»… `nil` si el
    /// aviso solo informa o ya está leído (entonces no lleva botón).
    static func cardVerb(_ n: NotificationDto) -> String? {
        guard let base = verb(n) else { return nil }
        let t = n.type.lowercased()
        if ["po.requested", "po.updated", "po.aging"].contains(t) { return "Autorizar" }
        if t == "advance.requested" || t == "task.submitted" { return "Aprobar" }
        if base == "Entregar" { return "Abrir tarea" }
        return base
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
                    .font(.arta(28, .semibold))
                    .monospacedDigit()
                    .foregroundStyle(.white)
                Text(total == 1 ? "espera tu decisión" : "esperan tu decisión")
                    .font(.arta(15, .semibold))
                    .foregroundStyle(EventsInk.muted)
                    .accessibilityAddTraits(.isHeader)
            }
            if rows.isEmpty {
                Text("Nada espera tu visto bueno ahora.")
                    .font(.arta(15, .regular))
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
                        .font(.arta(15, .semibold))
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
                                .font(.arta(16, .semibold))
                                .foregroundStyle(titleColor)
                                .lineLimit(2)
                                .multilineTextAlignment(.leading)
                        }
                        if let text = item.body, !text.isEmpty {
                            Text(plainText(text))
                                .font(.arta(15, .regular))
                                .monospacedDigit()
                                .foregroundStyle(soft)
                                .lineLimit(3)
                                .multilineTextAlignment(.leading)
                        }
                        Text(meta)
                            .font(.arta(13, .regular))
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
                                .font(.arta(16, .semibold))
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
                                .font(.arta(15, .medium))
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

/// Revisión 05-12-2026 (maqueta aprobada): un aviso en tarjeta blanca (ya no la losa negra): ícono del color de su módulo,
/// título, detalle, tiempo y botones con verbo (Autorizar, Aprobar, Abrir tarea, Pagar) + «Ver». La misma forma en todos
/// los filtros. Texto ≥ 4.5:1 en las dos entidades.
struct NoticeCardRow: View {
    let item: NotificationDto
    let now: Date
    let onOpen: () -> Void

    private var module: ModuleStyle { NoticeWeb.module(for: item) }
    private var channel: NoticeChannel { NoticeChannel.of(item.type) }
    @ScaledMetric(relativeTo: .body) private var glyphSize: CGFloat = 36
    @Environment(\.dynamicTypeSize) private var typeSize

    private var age: String {
        let text = NoticeKinds.age(item.createdAt, now: now)
        return text.isEmpty ? channel.label : text
    }

    var body: some View {
        let verb = NoticeWeb.cardVerb(item)
        HStack(alignment: .top, spacing: 12) {
            ModuleIcon(id: NoticeWeb.icon(for: item), size: min(glyphSize, 48))
                .padding(.top, 1)
            VStack(alignment: .leading, spacing: 2) {
                Button(action: onOpen) {
                    VStack(alignment: .leading, spacing: 2) {
                        // Ronda 7 (defecto 3): el título era `.system(15)` fijo y el detalle escalaba; en AX2 el detalle quedaba
                        // más grande que el título. Los dos escalan y el título conserva la jerarquía (callout > footnote).
                        Text(NoticeKinds.cleanDetail(item.title))
                            .font(.arta(16, item.isRead ? .medium : .semibold))
                            .foregroundStyle(ArtaColor.text)
                            .lineLimit(typeSize.isAccessibilitySize ? 6 : 3)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                        if let text = item.body, !text.isEmpty {
                            Text(NoticeKinds.cleanDetail(plainText(text)))
                                .font(.arta(13.5, .regular))
                                .foregroundStyle(ArtaColor.muted)
                                // Con letra de accesibilidad el detalle se lee completo («Noch…» en AX3, revisión ronda 7 b).
                                .lineLimit(typeSize.isAccessibilitySize ? 6 : 2)
                                .multilineTextAlignment(.leading)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        HStack(spacing: 6) {
                            if !item.isRead {
                                Circle().fill(module.color).frame(width: 7, height: 7)
                                    .accessibilityHidden(true)
                            }
                            Text(age)
                                .font(.arta(12.5, .regular))
                                .monospacedDigit()
                                .foregroundStyle(ArtaColor.muted)
                                .lineLimit(1)
                            if let count = item.bundleCount, count > 1 {
                                QuietCount(count: count)
                                    .accessibilityLabel("\(count) avisos juntos")
                            }
                        }
                        .padding(.top, 2)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .frame(minHeight: 44, alignment: .topLeading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityValue(item.isRead ? "" : "Sin leer")
                // Solo los botones con verbo (Autorizar, Aprobar, Abrir tarea, Pagar…) y «Ver». Marcar como leído es el ícono
                // de arriba o el menú contextual (ronda 5, 05-12-2026: sin «Leído» en cada fila). En letra grande se apilan.
                if let verb {
                    // Ronda 9 (defecto 12): VoiceOver dice a qué aviso se refiere cada botón (antes, «Autorizar» y «Ver» sueltos).
                    let spoken = NoticeKinds.cleanDetail(item.title)
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 8) {
                            ModuleCapsuleButton(title: verb, module: module, spokenLabel: "\(verb): \(spoken)", action: onOpen)
                            ModuleCapsuleButton(title: "Ver", module: module, filled: false, spokenLabel: "Ver: \(spoken)", action: onOpen)
                        }
                        VStack(alignment: .leading, spacing: 8) {
                            ModuleCapsuleButton(title: verb, module: module, spokenLabel: "\(verb): \(spoken)", action: onOpen)
                            ModuleCapsuleButton(title: "Ver", module: module, filled: false, spokenLabel: "Ver: \(spoken)", action: onOpen)
                        }
                    }
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
