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
        // Ronda 13 (defecto 3): con la portada bajo la barra de estado la hora va en blanco (8:1 sobre el índigo); al desplazar, o al
        // salir de esta pantalla, vuelve a la oscura de siempre.
        .onAppear { StatusBarOverride.shared.set(light: timeOverCover) }
        .onChange(of: timeOverCover) { _, over in StatusBarOverride.shared.set(light: over) }
        .onDisappear { StatusBarOverride.shared.set(light: false) }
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

    /// Color de la persona: el MISMO en la lista, en la tarea, en Todo y en su perfil, también para quien usa la app. Ronda 13
    /// (defecto 6): hasta la ronda 9 quien usaba la app llevaba aquí el morado de la marca (porque su tono era un café apagado);
    /// con el tono ámbar de Daniela eso la volvía otra persona al tocar su fila (ámbar en Todo y la Tarea, morada en su perfil).
    private func personColor(_ name: String) -> Color {
        PersonTone.color(for: name)
    }

    /// Alto de la portada bajo la barra de estado (sin contar la barra): lo que se ve de ella hasta el disco de las iniciales.
    private static let coverHeight: CGFloat = 140

    /// Hasta dónde se desplaza la portada antes de que la hora vuelva a ir oscura (la franja de la barra de estado la cubre).
    private static let lightTimeUntil: CGFloat = 24

    /// Mientras la portada de color está bajo la barra de estado (sin desplazar), la hora va en blanco; en cuanto sube y entra el
    /// velo de la barra, vuelve a ser oscura. Solo esta pantalla: `StatusBarOverride` lo lee la raíz (`ArtaApp`).
    /// Ronda 14: salvo que la portada sea de ámbar vivo (`PersonTone.cover(for:).whiteTime == false`): ahí la hora se queda oscura.
    private var timeOverCover: Bool {
        guard let p = profile else { return false }
        return scrollY < Self.lightTimeUntil && PersonTone.cover(for: p.fullName).whiteTime
    }

    /// Portada bajo la barra de estado (ronda 9, defecto 4; maqueta aprobada): degradado del color vivo de la persona. Ronda 11
    /// (defecto 14): antes partía de `PersonTone.deep` (61 % del brillo) y lo oscurecía otro 30 %, un bloque casi negro (#402F1C en
    /// Lucía); ahora el tono mismo con 10 % y 30 % de negro. El disco de las iniciales lleva el tono de la persona, algo más claro que
    /// la portada, y su aro blanco lo separa de ella. Ronda 13 (defecto 6): el color es siempre el de `PersonTone`, también en el perfil
    /// propio (antes morado de la marca).
    ///
    /// Ronda 13 (defecto 3): `height` ya incluye la barra de estado (`coverTop + 140`): la portada arranca en el borde de la pantalla
    /// y el color llega por detrás de la hora (antes una franja de ≈ 54 pt de gris con la hora y la portada pegada debajo, como un
    /// rectángulo suelto). El borde de abajo queda donde estaba, así que nada de lo de debajo se mueve.
    ///
    /// Ronda 14 (defecto 3): la portada de Daniela (#8B5200 a #6C4000) se leía café, no ámbar. Los tonos cálidos saturados llevan ahora
    /// una portada de ámbar vivo y la hora va oscura encima (`PersonTone.cover`); el resto, como antes.
    private func cover(_ name: String, height: CGFloat) -> some View {
        return LinearGradient(
            colors: PersonTone.cover(for: name).colors,
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
        .frame(height: height)
        .accessibilityHidden(true)
    }

    @ViewBuilder
    private func content(_ p: ProfileDto) -> some View {
        let tone = personColor(p.fullName)
        GeometryReader { geo in
          ScrollView {
            VStack(spacing: 0) {
                // Ronda 13 (defecto 3): la portada sube hasta el borde de la pantalla, por detrás de la hora (en blanco mientras la
                // portada esté ahí: `StatusBarOverride`). Su borde de abajo cae donde caía antes (muesca: barra − 8 pt; iPhone SE,
                // sin muesca: justo bajo la barra de 20 pt), así que el disco, el nombre y las tarjetas no se mueven. El «atrás» (a
                // 62 pt) sigue dentro de la portada.
                let coverTop: CGFloat = geo.safeAreaInsets.top > 24 ? geo.safeAreaInsets.top - 8 : geo.safeAreaInsets.top
                cover(p.fullName, height: coverTop + Self.coverHeight)
                // Iniciales grandes, montadas sobre el borde de la portada.
                // Ronda 13 (defecto 5): es un logotipo de persona dentro de un disco fijo de 92 pt, no texto de lectura: no crece con la
                // letra (en AX3 a AX5 «DR» pisaba el aro blanco y la «D» se fundía con él). Tope en «Grande» (el tamaño por omisión, igual
                // que antes) y, por si el nombre trae tres letras, un renglón con reducción.
                Text(initials(of: p.fullName))
                    .font(.arta(32, .bold))
                    .dynamicTypeSize(...DynamicTypeSize.large)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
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

/// Hora clara de la barra de estado en UNA pantalla (ronda 13, defecto 3: la portada del perfil sube hasta el borde y la hora, oscura
/// por ser ARTA un tema claro, no se leía sobre el índigo). SwiftUI no tiene un modificador de iOS 17 para el estilo de la barra de
/// estado, y `preferredColorScheme` de una pantalla interior pierde contra el de la raíz; por eso lo lleva la raíz (`ArtaApp`), que
/// lee esta bandera: con ella encendida pide el esquema oscuro (hora blanca) y sin ella el de la entidad. Todo el color de la app sale
/// de `ArtaColor` (por entidad, no por esquema), así que la pantalla no cambia de aspecto: solo la hora.
@MainActor
final class StatusBarOverride: ObservableObject {
    static let shared = StatusBarOverride()
    @Published private(set) var light = false

    func set(light value: Bool) {
        if light != value { light = value }
    }
}
