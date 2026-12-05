import SwiftUI
import UIKit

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
/// la persona en degradado con sus iniciales grandes encima, nombre, puesto · «en ARTA desde AAAA», entidades y «En línea»,
/// tres atajos (escribirle, llamarle, mandarle correo), tres cifras en un renglón y «Lo que le toca» por vencimiento
/// (revisión 05-12-2026, maqueta aprobada).
@MainActor
struct ProfileView: View {
    let userId: String
    let meId: String

    @EnvironmentObject private var router: AppRouter
    @Environment(\.openURL) private var openURL
    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var presence = PresenceStore.shared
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
                // Esqueleto del perfil: portada, nombre y tarjetas, nunca una pantalla vacía.
                ScrollView {
                    VStack(spacing: ArtaSpace.m) {
                        Rectangle().fill(ArtaColor.surface2).frame(height: Self.statusInset + 150)
                        Circle().fill(ArtaColor.surface2).frame(width: 92, height: 92).padding(.top, -58)
                        SkeletonBar(width: 190, height: 18)
                        SkeletonBar(width: 140, height: 10)
                        ArtaSkeletonRows(rows: 2)
                            .padding(.horizontal, ArtaLayout.gutter)
                    }
                    .artaShimmer()
                }
                .scrollDisabled(true)
                .ignoresSafeArea(.container, edges: .top)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Cargando perfil")
            }
        }
        .artaScreenBackground()
        // Sin el desvanecido de arriba (`artaTabBarScrim` lo trae): la portada llega hasta la barra de estado. Abajo, el de siempre.
        .contentMargins(.bottom, ArtaLayout.scrollBottomMargin, for: .scrollContent)
        .overlay(alignment: .bottom) { ArtaBottomScrim() }
        // El nombre ya va en la pantalla: la barra queda sin título (revisión 05-12-2026). Ronda 5: barra transparente sobre la
        // portada, con el «atrás» blanco y la hora clara.
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(true)
        .toolbarBackground(.hidden, for: .navigationBar)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button {
                    dismiss()
                } label: {
                    Image(systemName: "chevron.left")
                        .font(.system(size: 16, weight: .bold))
                        .foregroundStyle(Color.white)
                        .frame(width: 36, height: 36)
                        .background(Circle().fill(Color.black.opacity(0.3)))
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("Atrás")
            }
        }
        .background(SwipeBackEnabler())
        .task {
            presence.refresh()
            await load()
        }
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

    /// Alto de la barra de estado (hora, señales, isla): la portada empieza arriba de todo y lo cubre.
    @MainActor private static var statusInset: CGFloat {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let top = scene?.windows.first?.safeAreaInsets.top ?? 0
        return top > 0 ? top : 54
    }

    /// Portada a sangre bajo la barra de estado, en degradado limpio del tono de la persona (el de su foto en el chat), con un
    /// brillo arriba a la derecha.
    private func cover(_ name: String) -> some View {
        ZStack {
            LinearGradient(
                colors: PersonTone.coverColors(for: name),
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            RadialGradient(
                colors: [Color.white.opacity(0.16), Color.clear],
                center: .topTrailing,
                startRadius: 0,
                endRadius: 220
            )
        }
        .frame(height: Self.statusInset + 150)
        .accessibilityHidden(true)
    }

    @ViewBuilder
    private func content(_ p: ProfileDto) -> some View {
        let tone = PersonTone.color(for: p.fullName)
        ScrollView {
            VStack(spacing: 0) {
                cover(p.fullName)
                // Iniciales grandes, montadas sobre el borde de la portada.
                Text(initials(of: p.fullName))
                    .font(.system(size: 32, weight: .bold))
                    .foregroundStyle(Color.white)
                    .frame(width: 92, height: 92)
                    .background(Circle().fill(tone))
                    .overlay(Circle().strokeBorder(ArtaColor.bg, lineWidth: 4))
                    .padding(.top, -46)
                    .accessibilityHidden(true)

                VStack(spacing: 4) {
                    Text(p.fullName)
                        .font(.system(size: 25, weight: .bold))
                        .tracking(-0.4)
                        .foregroundStyle(ArtaColor.text)
                        .multilineTextAlignment(.center)
                        .accessibilityAddTraits(.isHeader)
                    Text(subtitle(p))
                        .font(.system(size: 14.5))
                        .foregroundStyle(ArtaColor.muted)
                        .multilineTextAlignment(.center)
                    FlowLayout(spacing: 6) {
                        ForEach(p.entities, id: \.self) { chip(Self.entityLabel[$0] ?? $0) }
                        if let title = p.title, !title.isEmpty, let role = p.roleLabel, role != title { chip(role) }
                        if !p.active { chip("Sin acceso", color: ArtaColor.danger) }
                        if !isSelf && presence.isOnline(userId) { onlineChip }
                    }
                    .padding(.top, 8)
                }
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 12)

                actions(p)
                    .padding(.horizontal, ArtaLayout.gutter)
                    .padding(.vertical, 6)

                stats(p.stats)
                    .padding(.horizontal, ArtaLayout.gutter)
                    .padding(.vertical, 6)

                if let pending = p.pending {
                    pendingCard(pending)
                        .padding(.horizontal, ArtaLayout.gutter)
                        .padding(.vertical, 6)
                }

                groupLabel("Contacto")
                group {
                    let facts = contactFacts(p)
                    ForEach(Array(facts.enumerated()), id: \.offset) { i, fact in
                        if i > 0 { ArtaDivider(leading: 16) }
                        Button {
                            if let url = fact.url { openURL(url) }
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(fact.label).font(.system(size: 13)).foregroundStyle(ArtaColor.muted)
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
        .ignoresSafeArea(.container, edges: .top)
    }

    private func subtitle(_ p: ProfileDto) -> String {
        var parts: [String] = []
        if let title = p.title, !title.isEmpty { parts.append(title) } else if let role = p.roleLabel { parts.append(role) }
        if let created = p.createdAt, created.count >= 4, let year = Int(created.prefix(4)) { parts.append("en ARTA desde \(year)") }
        return parts.joined(separator: " · ")
    }

    @ViewBuilder
    private func actions(_ p: ProfileDto) -> some View {
        HStack(spacing: 8) {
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
                Text(label).font(.system(size: 13, weight: .semibold)).lineLimit(1)
            }
            .foregroundStyle(Self.link)
            .frame(maxWidth: .infinity, minHeight: 64)
            .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .buttonStyle(ArtaPressStyle(scale: 0.97))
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
        return LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: items.count == 3 ? 3 : 2), spacing: 8) {
            ForEach(items) { item in
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.value)
                        .font(.system(size: 22, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(item.alert ? ArtaColor.danger : ArtaColor.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                    Text(item.label)
                        .font(.system(size: 12.5))
                        .foregroundStyle(ArtaColor.muted)
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                // Misma altura en todas (ronda 5): la cifra arriba, la etiqueta debajo siempre en el mismo renglón.
                .frame(maxWidth: .infinity, minHeight: 84, alignment: .topLeading)
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .accessibilityElement(children: .combine)
            }
        }
    }

    /// «Lo que le toca», lo más próximo a vencer primero (lo que ya venció arriba; sin fecha, al final).
    private func pendingCard(_ pending: [ProfileDto.Pending]) -> some View {
        let sorted = pending.sorted { (MDate.dueDay($0.dueAt) ?? .distantFuture) < (MDate.dueDay($1.dueAt) ?? .distantFuture) }
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text(isSelf ? "Lo que te toca" : "Lo que le toca")
                    .font(.system(size: 18, weight: .bold))
                    .foregroundStyle(ArtaColor.text)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                if isSelf {
                    Button {
                        router.select(.tareas)
                    } label: {
                        Text("Ver todas")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(Self.link)
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 6)
            if sorted.isEmpty {
                Text("Nada pendiente. Todo al día.")
                    .font(.system(size: 15))
                    .foregroundStyle(ArtaColor.muted)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 16)
                    .padding(.top, 4)
                    .padding(.bottom, 16)
            }
            ForEach(sorted) { t in
                ArtaDivider(leading: 16)
                pendingRow(t)
            }
        }
        .moduleCard()
    }

    private func pendingRow(_ t: ProfileDto.Pending) -> some View {
        let overdue = MDate.dueDay(t.dueAt).map { MDate.daysFromToday($0) < 0 } ?? false
        return Button {
            router.open(.task(t.id))
        } label: {
            HStack(alignment: .top, spacing: 12) {
                Circle()
                    .strokeBorder(ArtaColor.lineStrong, lineWidth: 2)
                    .frame(width: 24, height: 24)
                    .padding(.top, 1)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 4) {
                    Text(t.title)
                        .font(.system(size: 15.5, weight: .semibold))
                        .foregroundStyle(ArtaColor.text)
                        .lineLimit(3)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    TaskMetaLine(
                        tags: [pendingTag(t, overdue: overdue)],
                        parts: [t.event?.name ?? ""]
                    )
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.99))
    }

    /// «Venció ayer» en rojo; si no, la fecha en gris («lun 7 dic»), igual que en Tareas.
    private func pendingTag(_ t: ProfileDto.Pending, overdue: Bool) -> MetaTag {
        if overdue, let due = MDate.dueText(t.dueAt) { return MetaTag(text: capFirst(due), tone: .danger) }
        let day = MDate.dayShort(t.dueAt)
        return MetaTag(text: day.isEmpty ? "Sin fecha" : day, tone: .neutral)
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
            .font(.system(size: 12.5, weight: .semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(ArtaColor.bgElev, in: Capsule())
            .overlay(Capsule().strokeBorder(ArtaColor.line, lineWidth: 1))
    }

    /// «● En línea», con el verde legible (≥ 4.5:1) en las dos entidades.
    private var onlineChip: some View {
        HStack(spacing: 5) {
            Circle().fill(ArtaColor.online).frame(width: 7, height: 7)
            Text("En línea")
        }
        .font(.system(size: 12.5, weight: .semibold))
        .foregroundStyle(ArtaTheme.isLight ? Color(hex: 0x1B7332) : ArtaColor.ok)
        .padding(.horizontal, 10)
        .padding(.vertical, 4)
        .background(ArtaColor.bgElev, in: Capsule())
        .overlay(Capsule().strokeBorder(ArtaColor.line, lineWidth: 1))
    }

    private func groupLabel(_ text: String) -> some View {
        Text(text)
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(ArtaColor.muted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.leading, ArtaLayout.gutter + 4)
            .padding(.top, 18)
            .padding(.bottom, 8)
            .accessibilityAddTraits(.isHeader)
    }

    private func group<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        VStack(spacing: 0) { content() }
            .moduleCard()
            .padding(.horizontal, ArtaLayout.gutter)
    }
}

/// Con el botón «atrás» propio, iOS apaga el deslizar desde el borde; aquí se vuelve a prender (solo en pantallas apiladas).
private struct SwipeBackEnabler: UIViewControllerRepresentable {
    final class Holder: UIViewController {
        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            guard let nav = navigationController, nav.viewControllers.count > 1 else { return }
            nav.interactivePopGestureRecognizer?.delegate = nil
            nav.interactivePopGestureRecognizer?.isEnabled = true
        }
    }

    func makeUIViewController(context: Context) -> Holder { Holder() }

    func updateUIViewController(_ uiViewController: Holder, context: Context) {}
}
