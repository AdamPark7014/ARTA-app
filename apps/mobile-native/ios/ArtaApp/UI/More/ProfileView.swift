import SwiftUI

/// `GET /users/:id/profile`: lo mismo que `/perfil/[id]` de la web y `ProfileScreen` de Android.
struct ProfileDto: Decodable, Equatable {
    struct Stats: Decodable, Equatable {
        var openTasks: Int = 0
        var overdueTasks: Int = 0
        var doneTasks30: Int = 0
        var authorizedThisMonth: Int = 0
        var authorizedAmountThisMonth: Double?
    }

    struct Pending: Decodable, Equatable, Identifiable {
        let id: String
        var title: String
        var status: String?
        var dueAt: String?
        var event: TaskEventRef?
    }

    let id: String
    var fullName: String
    var title: String?
    var email: String?
    var phone: String?
    var roleKey: String?
    var roleLabel: String?
    var entities: [String]
    var active: Bool
    var createdAt: String?
    var stats: Stats
    /// Solo la persona misma y dirección; `nil` para los demás.
    var pending: [Pending]?
}

/// Perfil de una persona, nativo (Adam, 04-12-2026: «me meto al perfil del CEO… no te dice nada»): portada del color de
/// la persona, foto, puesto, entidades, atajos para escribirle, llamarle o mandarle correo, cifras de trabajo y, para uno
/// mismo y dirección, lo que le toca.
struct ProfileView: View {
    let userId: String
    let meId: String

    @EnvironmentObject private var router: AppRouter
    @Environment(\.openURL) private var openURL
    @State private var profile: ProfileDto?
    @State private var error: String?
    @State private var opening = false

    private var isSelf: Bool { userId == meId }
    private static let link = Color(hex: 0x006AD6)
    private static let entityLabel = ["ARTA": "Arta", "EXPLANADA": "Auditorio"]

    var body: some View {
        Group {
            if let p = profile {
                content(p)
            } else if let error {
                EmptyState(icon: "exclamationmark.triangle", title: "No pudimos cargar el perfil", message: error, actionTitle: "Reintentar") {
                    Task { await load() }
                }
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .artaScreenBackground()
        .artaTabBarScrim()
        .navigationTitle(profile?.fullName ?? "Perfil")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        do {
            let p: ProfileDto = try await ApiClient.shared.get("users/\(userId)/profile")
            profile = p
            error = nil
        } catch {
            if profile == nil { self.error = error.localizedDescription }
        }
    }

    @ViewBuilder
    private func content(_ p: ProfileDto) -> some View {
        let tone = PersonTone.color(for: p.fullName)
        ScrollView {
            VStack(spacing: 0) {
                // Portada del color de la persona y la foto montada encima, como Contactos.
                ZStack(alignment: .bottom) {
                    LinearGradient(colors: [tone.opacity(0.30), tone.opacity(0.08)], startPoint: .top, endPoint: .bottom)
                        .frame(height: 120)
                        .frame(maxHeight: .infinity, alignment: .top)
                    ZStack {
                        Circle().fill(ArtaColor.bg)
                        Circle().fill(tone).padding(4)
                        Text(initials(of: p.fullName))
                            .font(.system(size: 38, weight: .semibold))
                            .foregroundStyle(.white)
                    }
                    .frame(width: 104, height: 104)
                    .accessibilityHidden(true)
                }
                .frame(height: 196)

                VStack(spacing: 4) {
                    Text(p.fullName)
                        .font(.system(size: 26, weight: .bold))
                        .foregroundStyle(ArtaColor.text)
                        .multilineTextAlignment(.center)
                        .accessibilityAddTraits(.isHeader)
                    Text(subtitle(p))
                        .font(.system(size: 15))
                        .foregroundStyle(ArtaColor.muted)
                        .multilineTextAlignment(.center)
                    HStack(spacing: 6) {
                        ForEach(p.entities, id: \.self) { chip(Self.entityLabel[$0] ?? $0) }
                        if let title = p.title, !title.isEmpty, let role = p.roleLabel, role != title { chip(role) }
                        if !p.active { chip("Sin acceso", color: ArtaColor.danger) }
                    }
                    .padding(.top, 6)
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 12)

                actions(p)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)

                stats(p.stats)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)

                if let pending = p.pending {
                    groupLabel(isSelf ? "Lo que te toca" : "Lo que le toca")
                    group {
                        if pending.isEmpty {
                            Text("Nada pendiente. Todo al día.")
                                .font(.system(size: 15))
                                .foregroundStyle(ArtaColor.muted)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(16)
                        } else {
                            ForEach(Array(pending.enumerated()), id: \.element.id) { i, t in
                                if i > 0 { Divider().padding(.leading, 52) }
                                pendingRow(t)
                            }
                        }
                    }
                }

                groupLabel("Contacto")
                group {
                    let facts = contactFacts(p)
                    ForEach(Array(facts.enumerated()), id: \.offset) { i, fact in
                        if i > 0 { Divider().padding(.leading, 16) }
                        Button {
                            if let url = fact.url { openURL(url) }
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(fact.label).font(.system(size: 13)).foregroundStyle(ArtaColor.tertiary)
                                Text(fact.value).font(.system(size: 17)).foregroundStyle(fact.url == nil ? ArtaColor.text : Self.link)
                            }
                            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
                            .padding(.horizontal, 16)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .disabled(fact.url == nil)
                    }
                }
                .padding(.bottom, 32)
            }
        }
    }

    private func subtitle(_ p: ProfileDto) -> String {
        var parts: [String] = []
        if let title = p.title, !title.isEmpty { parts.append(title) } else if let role = p.roleLabel { parts.append(role) }
        if let created = p.createdAt, created.count >= 4, let year = Int(created.prefix(4)) { parts.append("en ARTA desde \(year)") }
        return parts.joined(separator: " · ")
    }

    @ViewBuilder
    private func actions(_ p: ProfileDto) -> some View {
        HStack(spacing: 10) {
            if isSelf {
                action("checkmark.square", "Mis tareas") { router.select(.tareas) }
                action("bell.badge", "Avisos") { router.open(.notificationPreferences) }
            } else {
                action("bubble.left", opening ? "Abriendo…" : "Mensaje") { message() }
                if let phone = p.phone, !phone.isEmpty, let url = URL(string: "tel:" + phone.filter { $0.isNumber || $0 == "+" }) {
                    action("phone", "Llamar") { openURL(url) }
                }
                if let email = p.email, !email.isEmpty, let url = URL(string: "mailto:\(email)") {
                    action("envelope", "Correo") { openURL(url) }
                }
            }
        }
    }

    private func message() {
        guard !opening else { return }
        opening = true
        Task {
            defer { opening = false }
            if let channel = try? await ApiClient.shared.openDirect(userId) {
                router.open(.chat(channelId: channel.id, messageId: nil))
            }
        }
    }

    private func action(_ icon: String, _ label: String, _ run: @escaping () -> Void) -> some View {
        Button {
            Haptics.tap()
            run()
        } label: {
            VStack(spacing: 4) {
                Image(systemName: icon).font(.system(size: 20, weight: .medium))
                Text(label).font(.system(size: 13, weight: .medium)).lineLimit(1)
            }
            .foregroundStyle(Self.link)
            .frame(maxWidth: .infinity, minHeight: 64)
            .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(.plain)
    }

    private struct StatItem: Identifiable {
        let label: String
        let value: String
        let alert: Bool
        var id: String { label }
    }

    private func statItems(_ s: ProfileDto.Stats) -> [StatItem] {
        var list = [
            StatItem(label: "Tareas abiertas", value: "\(s.openTasks)", alert: false),
            StatItem(label: "Vencidas", value: "\(s.overdueTasks)", alert: s.overdueTasks > 0),
            StatItem(label: "Hechas en 30 días", value: "\(s.doneTasks30)", alert: false),
        ]
        if s.authorizedThisMonth > 0 || (s.authorizedAmountThisMonth ?? 0) > 0 {
            let value = s.authorizedAmountThisMonth.map { Money.mxn($0) } ?? "\(s.authorizedThisMonth) OC"
            list.append(StatItem(label: "Autorizó este mes", value: value, alert: false))
        }
        return list
    }

    private func stats(_ s: ProfileDto.Stats) -> some View {
        // Tres cifras en un renglón; cuatro en dos de dos (sin tarjeta huérfana, revisión 05-12-2026).
        let items = statItems(s)
        return LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: items.count == 3 ? 3 : 2), spacing: 10) {
            ForEach(items) { item in
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.value)
                        .font(.system(size: 24, weight: .bold))
                        .foregroundStyle(item.alert ? ArtaColor.danger : ArtaColor.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                    Text(item.label).font(.system(size: 13)).foregroundStyle(ArtaColor.muted).lineLimit(2).fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 14)
                .padding(.vertical, 12)
                .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func pendingRow(_ t: ProfileDto.Pending) -> some View {
        Button {
            router.open(.task(t.id))
        } label: {
            HStack(spacing: 12) {
                Image(systemName: "checkmark.square")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 26, height: 26)
                    .background(ModuleTint.orange, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(t.title).font(.system(size: 17)).foregroundStyle(ArtaColor.text).lineLimit(2)
                    Text(pendingLine(t))
                        .font(.system(size: 13))
                        .foregroundStyle(ArtaColor.tertiary)
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(ArtaColor.tertiary.opacity(0.6))
            }
            .padding(.horizontal, 16)
            .frame(minHeight: 60)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func pendingLine(_ t: ProfileDto.Pending) -> String {
        var due = MDate.dueText(t.dueAt) ?? "sin fecha"
        due = due.prefix(1).uppercased() + due.dropFirst()
        if let name = t.event?.name, !name.isEmpty { return due + " · " + name }
        return due
    }

    private struct Fact {
        let label: String
        let value: String
        let url: URL?
    }

    private func contactFacts(_ p: ProfileDto) -> [Fact] {
        var list: [Fact] = []
        if let email = p.email, !email.isEmpty { list.append(Fact(label: "Correo", value: email, url: URL(string: "mailto:\(email)"))) }
        if let phone = p.phone, !phone.isEmpty {
            list.append(Fact(label: "Teléfono", value: phone, url: URL(string: "tel:" + phone.filter { $0.isNumber || $0 == "+" })))
        }
        list.append(Fact(label: "Puesto", value: p.roleLabel ?? p.title ?? "—", url: nil))
        return list
    }

    private func chip(_ text: String, color: Color = ArtaColor.muted) -> some View {
        Text(text)
            .font(.system(size: 13))
            .foregroundStyle(color)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(ArtaColor.surface2, in: Capsule())
    }

    private func groupLabel(_ text: String) -> some View {
        Text(text)
            .font(.system(size: 15))
            .foregroundStyle(ArtaColor.tertiary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.leading, 32)
            .padding(.top, 24)
            .padding(.bottom, 8)
            .accessibilityAddTraits(.isHeader)
    }

    private func group<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        VStack(spacing: 0) { content() }
            .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .padding(.horizontal, 16)
    }
}
