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
    @Environment(\.dynamicTypeSize) private var typeSize
    @ObservedObject private var presence = PresenceStore.shared
    @State private var profile: ProfileDto?
    @State private var error: String?
    @State private var opening = false
    /// Cuánto se ha desplazado el perfil (pt). La franja de la barra de estado solo se pinta cuando la portada ya salió de ella.
    @State private var scrollY: CGFloat = 0

    private var isSelf: Bool { userId == meId }
    private static let link = Color(hex: 0x006AD6)
    private static let entityLabel = ["ARTA": "ARTA", "EXPLANADA": "Auditorio"]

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
                        Rectangle().fill(ArtaColor.surface2).frame(height: 150)
                        Circle().fill(ArtaColor.surface2).frame(width: 92, height: 92).padding(.top, -58)
                        SkeletonBar(width: 190, height: 18)
                        SkeletonBar(width: 140, height: 10)
                        ArtaSkeletonRows(rows: 2)
                            .padding(.horizontal, ArtaLayout.gutter)
                    }
                    .artaShimmer()
                }
                .scrollDisabled(true)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Cargando perfil")
            }
        }
        .artaScreenBackground()
        // Abajo, el desvanecido de siempre; arriba, la franja de la barra de estado (hora sobre el fondo crema).
        .contentMargins(.bottom, ArtaLayout.scrollBottomMargin, for: .scrollContent)
        .overlay(alignment: .bottom) { ArtaBottomScrim() }
        // Sin barra de navegación (el «atrás» del sistema salía como una píldora ovalada con aro de enfoque en iOS 26). Ronda 8
        // (defecto 10): como en la maqueta, la hora va sobre el fondo y la portada empieza debajo, de color sólido (sin la lavada
        // lavanda de la ronda 7); el «atrás» queda a 62 pt como en Avisos, Evento, Tarea y Chat.
        .toolbar(.hidden, for: .navigationBar)
        .navigationBarBackButtonHidden(true)
        // Ronda 9 (defecto 4): la maqueta no tiene losa crema sobre la portada. La franja de la barra de estado se pinta solo
        // cuando la portada ya subió bajo la hora (de 24 pt de desplazamiento en adelante, con 16 pt de entrada suave).
        .overlay(alignment: .top) {
            ArtaStatusBarScrim().opacity(Double(min(max((scrollY - CGFloat(24)) / CGFloat(16), CGFloat(0)), CGFloat(1))))
        }
        .overlay(alignment: .topLeading) { backButton }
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
            // Ronda 9 (defecto 8): si el directorio aún no repartió los tonos, esta persona ya tiene el suyo.
            PersonTone.register([(id: p.id, name: p.fullName)])
        } catch {
            if profile == nil { self.error = error.localizedDescription }
        }
    }

    /// El mismo botón redondo de 44 pt de las demás pantallas (`ArtaRoundButton`), blanco casi opaco para que se vea igual sobre
    /// la portada de cualquier color (ronda 9, defecto 4: el chevron salía más fino y chico que el de Avisos y Evento).
    private var backButton: some View {
        ArtaRoundButton(
            systemImage: "chevron.left",
            label: "Atrás",
            fill: Color.white.opacity(0.94),
            glyph: Color(hex: 0x1C1C1E),
            identifier: "profile-back"
        ) {
            dismiss()
        }
        .shadow(color: Color.black.opacity(0.18), radius: 6, x: 0, y: 2)
        .padding(.leading, 20)
    }

    /// Color de la persona; para quien usa la app, el morado de la marca (no el café de su tono).
    private func personColor(_ name: String) -> Color {
        isSelf ? Self.brandPurple : PersonTone.color(for: name)
    }

    private static let brandPurple = Color(hex: 0x6B3F9E)

    /// Portada bajo la barra de estado (ronda 9, defecto 4; maqueta aprobada): degradado del color vivo de la persona. Ronda 11
    /// (defecto 14): antes partía de `PersonTone.deep` (61 % del brillo) y lo oscurecía otro 30 %, un bloque casi negro (#402F1C en
    /// Lucía); ahora el tono mismo con 10 % y 30 % de negro (marrón #6B4E2F a #4F3A23) y, para quien usa la app, el morado de la
    /// marca sin el 39 % de negro de antes. El disco de las iniciales lleva el tono de la persona, algo más claro que la portada, y su
    /// aro blanco lo separa de ella.
    private func cover(_ name: String) -> some View {
        let base: Color = isSelf ? Self.brandPurple : PersonTone.color(for: name)
        return LinearGradient(
            colors: [base.darkened(0.10), base.darkened(0.30)],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
        // Ronda 9 (defecto 4): 140 pt (antes 150) para que todo el perfil, hasta «Contacto», quepa sin desplazar y la captura de
        // tienda salga con la portada completa bajo la hora.
        .frame(height: 140)
        .accessibilityHidden(true)
    }

    @ViewBuilder
    private func content(_ p: ProfileDto) -> some View {
        let tone = personColor(p.fullName)
        GeometryReader { geo in
          ScrollView {
            VStack(spacing: 0) {
                // La portada empieza 8 pt arriba del borde de la barra de estado: la hora (que termina ~45 pt) queda sobre el fondo
                // y el «atrás» (a 62 pt) cae dentro de la portada. Ronda 12 (defecto 2): ese «−8» solo sirve con isla o muesca
                // (margen de 54-62 pt). En el iPhone SE (barra de 20 pt) la portada subía a 12 pt y pisaba «Carrier» y la hora
                // (que ocupan hasta ~15 pt): sin muesca la portada arranca justo bajo la barra de estado.
                let coverTop: CGFloat = geo.safeAreaInsets.top > 24 ? geo.safeAreaInsets.top - 8 : geo.safeAreaInsets.top
                Color.clear.frame(height: coverTop)
                cover(p.fullName)
                // Iniciales grandes, montadas sobre el borde de la portada.
                Text(initials(of: p.fullName))
                    .font(.arta(32, .bold))
                    .foregroundStyle(Color.white)
                    .frame(width: 92, height: 92)
                    .background(Circle().fill(tone))
                    .overlay(Circle().strokeBorder(ArtaTheme.isLight ? Color.white : ArtaColor.bg, lineWidth: 4))
                    .shadow(color: Color.black.opacity(0.2), radius: 8, x: 0, y: 3)
                    .padding(.top, -46)
                    .accessibilityHidden(true)

                VStack(spacing: 4) {
                    Text(p.fullName)
                        .font(.arta(25, .bold))
                        .tracking(-0.4)
                        .foregroundStyle(ArtaColor.text)
                        .multilineTextAlignment(.center)
                        .accessibilityAddTraits(.isHeader)
                    Text(subtitle(p))
                        .font(.arta(14.5, .regular))
                        .foregroundStyle(ArtaColor.muted)
                        .multilineTextAlignment(.center)
                    // Con letra de accesibilidad los chips se apilan (revisión ronda 7 b: el segundo se montaba sobre las acciones).
                    let chipLayout = typeSize.isAccessibilitySize
                        ? AnyLayout(VStackLayout(spacing: 6))
                        : AnyLayout(FlowLayout(spacing: 6))
                    chipLayout {
                        ForEach(p.entities, id: \.self) { chip(Self.entityLabel[$0] ?? $0) }
                        if !p.active { chip("Sin acceso", color: ArtaColor.danger) }
                        if !isSelf && presence.isOnline(userId) { onlineChip }
                    }
                    .padding(.top, 8)
                }
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 8)

                actions(p)
                    .padding(.horizontal, ArtaLayout.gutter)
                    .padding(.vertical, 4)

                stats(p.stats)
                    .padding(.horizontal, ArtaLayout.gutter)
                    .padding(.vertical, 4)

                if let pending = p.pending {
                    pendingCard(pending, openCount: p.stats.openTasks)
                        .padding(.horizontal, ArtaLayout.gutter)
                        .padding(.vertical, 4)
                }

                let facts = contactFacts(p)
                if !facts.isEmpty {
                    groupLabel("Contacto")
                    group {
                        ForEach(Array(facts.enumerated()), id: \.offset) { i, fact in
                            if i > 0 { ArtaDivider(leading: 16) }
                            Button {
                                if let url = fact.url { openURL(url) }
                            } label: {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(fact.label).font(.arta(13, .regular)).foregroundStyle(ArtaColor.muted)
                                    Text(fact.value).font(.arta(17, .regular)).foregroundStyle(fact.url == nil ? ArtaColor.text : Self.link)
                                }
                                .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
                                .padding(.horizontal, 16)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .disabled(fact.url == nil)
                        }
                    }
                }
                Color.clear.frame(height: 32)
            }
            .background(
                GeometryReader { proxy in
                    Color.clear.preference(key: ProfileScrollKey.self, value: -proxy.frame(in: .named("perfil-scroll")).minY)
                }
            )
          }
          .coordinateSpace(name: "perfil-scroll")
          .onPreferenceChange(ProfileScrollKey.self) { scrollY = $0 }
          .ignoresSafeArea(.container, edges: .top)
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
        // Con letra de accesibilidad los atajos se apilan, icono a la izquierda y nombre completo (ronda 9, defecto 11:
        // «Mis tareas» salía cortado en tres columnas).
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: 8))
            : AnyLayout(HStackLayout(spacing: 8))
        return layout {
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
            // Caja de 28 × 28 para el ícono (el del aviso con punto es más alto) y 6 pt de separación: las etiquetas de todas
            // las tarjetas quedan en el mismo renglón (ronda 6).
            let face = typeSize.isAccessibilitySize
                ? AnyLayout(HStackLayout(spacing: 14))
                : AnyLayout(VStackLayout(spacing: 6))
            face {
                Image(systemName: icon)
                    .font(.system(size: 20, weight: .medium))
                    .symbolRenderingMode(.monochrome)
                    .frame(width: 28, height: 28)
                Text(label)
                    .font(.arta(13, .semibold))
                    .lineLimit(typeSize.isAccessibilitySize ? 2 : 1)
                    .fixedSize(horizontal: false, vertical: typeSize.isAccessibilitySize)
                if typeSize.isAccessibilitySize { Spacer(minLength: 0) }
            }
            .foregroundStyle(Self.link)
            .padding(.horizontal, typeSize.isAccessibilitySize ? 16 : 0)
            .frame(maxWidth: .infinity, minHeight: typeSize.isAccessibilitySize ? 56 : 60, alignment: typeSize.isAccessibilitySize ? .leading : .center)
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
            StatItem(label: s.overdueTasks == 1 ? "Vencida" : "Vencidas", value: "\(s.overdueTasks)", alert: s.overdueTasks > 0),
            StatItem(label: "Hechas en 30 días", value: "\(s.doneTasks30)", alert: false),
        ]
        if s.authorizedThisMonth > 0 || (s.authorizedAmountThisMonth ?? 0) > 0 {
            let value = s.authorizedAmountThisMonth.map { Money.mxn($0) } ?? "\(s.authorizedThisMonth) OC"
            list.append(StatItem(label: "Autorizó este mes", value: value, alert: false))
        }
        return list
    }

    @ViewBuilder
    private func stats(_ s: ProfileDto.Stats) -> some View {
        // Tres cifras en un renglón; cuatro en dos de dos (sin tarjeta huérfana, revisión 05-12-2026). Con letra de
        // accesibilidad (revisión ronda 7 b) una por renglón, cifra y nombre a la vista completos, sin «abiert…» ni «He-chas».
        let items = statItems(s)
        if typeSize.isAccessibilitySize {
            VStack(spacing: 8) {
                ForEach(items) { item in
                    HStack(alignment: .firstTextBaseline, spacing: 14) {
                        Text(item.value)
                            .font(.arta(26, .bold))
                            .monospacedDigit()
                            .foregroundStyle(item.alert ? ArtaColor.danger : ArtaColor.text)
                        Text(item.label)
                            .font(.arta(15, .regular))
                            .foregroundStyle(ArtaColor.muted)
                            .fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 0)
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .accessibilityElement(children: .combine)
                }
            }
        } else {
            // Ronda 11 (defecto 2): con `LazyVGrid` cada celda se centraba en su renglón y la que partía su etiqueta en dos
            // («Hechas en 30 días») sobresalía 3 pt por arriba y por abajo. Cada renglón es un `HStack` alineado arriba cuyo alto
            // es el de la celda más alta (`fixedSize` vertical + `maxHeight: .infinity` en cada tarjeta): las cifras miden igual.
            let perRow: Int = items.count == 3 ? 3 : 2
            let rows: [[StatItem]] = stride(from: 0, to: items.count, by: perRow).map { start in
                Array(items[start..<min(start + perRow, items.count)])
            }
            VStack(spacing: 8) {
                ForEach(0..<rows.count, id: \.self) { index in
                    HStack(alignment: .top, spacing: 8) {
                        ForEach(rows[index]) { item in
                            statTile(item)
                        }
                        // Renglón incompleto (p. ej. 5 cifras): hueco vacío en lugar de estirar la última tarjeta.
                        if rows[index].count < perRow {
                            ForEach(0..<(perRow - rows[index].count), id: \.self) { _ in
                                Color.clear.frame(maxWidth: .infinity)
                            }
                        }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    /// Tarjeta de una cifra del perfil; toma el alto de su renglón.
    private func statTile(_ item: StatItem) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(item.value)
                .font(.arta(22, .bold))
                .monospacedDigit()
                .foregroundStyle(item.alert ? ArtaColor.danger : ArtaColor.text)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(item.label)
                .font(.arta(12.5, .regular))
                .foregroundStyle(ArtaColor.muted)
                .lineLimit(3)
                .fixedSize(horizontal: false, vertical: true)
        }
        // Alto mínimo por contenido (ronda 6: 72 pt; ronda 9: 52, para que «Contacto» termine antes de la barra).
        .frame(maxWidth: .infinity, minHeight: 52, maxHeight: .infinity, alignment: .topLeading)
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(ArtaColor.bgElev, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    /// Cuántas filas de «Lo que le toca» caben sin empujar lo demás: dos completas y «Ver todas (N)» (ronda 7, defecto 8: la tercera
    /// quedaba cortada con «Sin evento · Sin avance» desvaneciéndose).
    private var pendingLimit: Int { 2 }

    /// «Lo que le toca», lo más próximo a vencer primero (lo que ya venció arriba; sin fecha, al final), con la misma fila de
    /// Tareas (ronda 6: «vence hoy 23:00» en rojo, «Entregada · espera visto bueno» en ámbar, la fecha en gris).
    private func pendingCard(_ pending: [ProfileDto.Pending], openCount: Int) -> some View {
        let sorted = pending.sorted { (MDate.dueDay($0.dueAt) ?? .distantFuture) < (MDate.dueDay($1.dueAt) ?? .distantFuture) }
        let shown = Array(sorted.prefix(pendingLimit))
        let more = max(openCount - shown.count, 0)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text(isSelf ? "Lo que te toca" : "Lo que le toca")
                    .font(.arta(18, .bold))
                    .foregroundStyle(ArtaColor.text)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                if isSelf || more > 0 {
                    Button {
                        router.select(.tareas)
                    } label: {
                        Text(more > 0 ? "Ver todas (\(openCount))" : "Ver todas")
                            .font(.arta(14, .semibold))
                            .foregroundStyle(Self.link)
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("profile-pending-all")
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 6)
            if shown.isEmpty {
                Text("Nada pendiente. Todo al día.")
                    .font(.arta(15, .regular))
                    .foregroundStyle(ArtaColor.muted)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 16)
                    .padding(.top, 4)
                    .padding(.bottom, 16)
            }
            ForEach(shown) { t in
                ArtaDivider(leading: 16)
                Button {
                    router.open(.task(t.id))
                } label: {
                    TaskListRow(task: task(from: t))
                }
                .buttonStyle(ArtaPressStyle(scale: 0.99))
            }
        }
        .moduleCard()
    }

    /// La fila de Tareas pide una tarea completa; del perfil solo llegan estos campos.
    /// Ronda 6 (05-12-2026): lo pendiente del perfil es de esta persona; sin responsable ni «visto» la fila decía «Sin responsable».
    private func task(from t: ProfileDto.Pending) -> ArtaTask {
        ArtaTask(id: t.id, title: t.title, status: t.status ?? "OPEN", dueAt: t.dueAt, seenAt: "1970-01-01T00:00:00.000Z",
                 assigneeId: userId, event: t.event)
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
        return list
    }

    private func chip(_ text: String, color: Color = ArtaColor.muted) -> some View {
        Text(text)
            .font(.arta(12.5, .semibold))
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
        .font(.arta(12.5, .semibold))
        .foregroundStyle(ArtaTheme.isLight ? Color(hex: 0x1B7332) : ArtaColor.ok)
        .padding(.horizontal, 10)
        .padding(.vertical, 4)
        .background(ArtaColor.bgElev, in: Capsule())
        .overlay(Capsule().strokeBorder(ArtaColor.line, lineWidth: 1))
    }

    private func groupLabel(_ text: String) -> some View {
        Text(text)
            .font(.arta(13, .semibold))
            .foregroundStyle(ArtaColor.muted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.leading, ArtaLayout.gutter + 4)
            .padding(.top, 12)
            .padding(.bottom, 8)
            .accessibilityAddTraits(.isHeader)
    }

    private func group<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        VStack(spacing: 0) { content() }
            .moduleCard()
            .padding(.horizontal, ArtaLayout.gutter)
    }
}

private extension Color {
    /// El mismo color con `amount` (0 a 1) de negro mezclado (`Color.mix` es de iOS 18).
    func darkened(_ amount: Double) -> Color {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        UIColor(self).getRed(&r, green: &g, blue: &b, alpha: &a)
        let k = 1 - amount
        return Color(red: Double(r) * k, green: Double(g) * k, blue: Double(b) * k)
    }
}

private struct ProfileScrollKey: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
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
