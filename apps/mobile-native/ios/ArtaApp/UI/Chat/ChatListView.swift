import Combine
import SwiftUI

@MainActor
final class ChatListModel: ObservableObject {
    @Published private(set) var channels: [ChannelSummary] = []
    @Published private(set) var loading = true
    @Published var error: String?
    @Published var actionError: String?
    @Published var query = ""
    @Published var unreadOnly = false
    /// Chip «Eventos»: solo las conversaciones de eventos.
    @Published var eventsOnly = false
    @Published private(set) var results: [ChatMessage] = []
    @Published private(set) var searching = false
    @Published private(set) var searchError: String?
    @Published private(set) var dndUntil: Date?
    /// Cuáles de mis últimos mensajes ya leyó alguien (canal → `lastMessageAt` al que corresponde). Solo para las palomitas.
    @Published private(set) var readStamps: [String: String] = [:]

    /// Quién escribió lo último en una conversación, para «Mateo: …» / «Tú: …». Sale de `lastMessageAuthor` y
    /// `lastMessageAuthorId` de `chat/channels` (ronda 5, 05-12-2026); ya no se pide el último mensaje de cada canal.
    struct LastSender: Equatable {
        /// Primer nombre de quien escribió; vacío si no hay.
        let name: String
        let mine: Bool
        let read: Bool
    }

    private var bag = Set<AnyCancellable>()
    private let reloadSubject = PassthroughSubject<Void, Never>()
    private var searchTask: Task<Void, Never>?
    private var readTask: Task<Void, Never>?
    private var readChecked: [String: Date] = [:]

    init() {
        // Ráfagas de actividad (varios mensajes seguidos) → una sola recarga.
        reloadSubject
            .debounce(for: .milliseconds(400), scheduler: DispatchQueue.main)
            .sink { [weak self] in Task { await self?.load() } }
            .store(in: &bag)
        let rt = RealtimeClient.shared
        rt.activity.map { _ in () }
            .merge(with: rt.channelsChanged.map { _ in () }, rt.connected.filter { $0 }.map { _ in () })
            .sink { [weak self] in self?.reloadSubject.send(()) }
            .store(in: &bag)
        $query
            .removeDuplicates()
            .debounce(for: .milliseconds(350), scheduler: DispatchQueue.main)
            .sink { [weak self] q in self?.runSearch(q) }
            .store(in: &bag)
    }

    var trimmedQuery: String { query.trimmingCharacters(in: .whitespacesAndNewlines) }
    /// Búsqueda de mensajes en el API desde 2 caracteres; antes solo se filtran nombres.
    var searchesMessages: Bool { trimmedQuery.count >= 2 }

    // MARK: Secciones (tipo Slack)

    private var joined: [ChannelSummary] {
        channels.filter { $0.joined && (!unreadOnly || $0.unread > 0) && (!eventsOnly || $0.isEvent) }
    }

    /// Una sola lista como la maqueta (revisión 05-12-2026): directos, canales y eventos juntos, lo más reciente arriba.
    var flat: [ChannelSummary] { joined.sorted(by: Self.byRecency) }

    private static func byName(_ a: ChannelSummary, _ b: ChannelSummary) -> Bool {
        a.displayName.localizedCaseInsensitiveCompare(b.displayName) == .orderedAscending
    }

    private static func byRecency(_ a: ChannelSummary, _ b: ChannelSummary) -> Bool {
        (a.lastMessageAt ?? "") > (b.lastMessageAt ?? "")
    }

    var channelSection: [ChannelSummary] {
        joined.filter { !$0.isDirect && !$0.isGroup && !$0.isEvent }.sorted(by: Self.byName)
    }

    var eventSection: [ChannelSummary] {
        joined.filter { $0.isEvent && !$0.isDirect && !$0.isGroup }.sorted(by: Self.byRecency)
    }

    var directSection: [ChannelSummary] {
        joined.filter { $0.isDirect || $0.isGroup }.sorted(by: Self.byRecency)
    }

    /// Canales públicos donde no estoy: abrirlos me une (el API une al entrar).
    var explore: [ChannelSummary] {
        guard !unreadOnly else { return [] }
        return channels.filter { !$0.joined && !$0.isDirect && !$0.isGroup }.sorted(by: Self.byName)
    }

    var visibleCount: Int { channelSection.count + eventSection.count + directSection.count + explore.count }

    var channelMatches: [ChannelSummary] {
        let q = trimmedQuery.lowercased()
        guard !q.isEmpty else { return [] }
        return channels
            .filter { $0.displayName.lowercased().contains(q) || ($0.topic?.lowercased().contains(q) ?? false) }
            .sorted { a, b in
                if a.joined != b.joined { return a.joined }
                return Self.byRecency(a, b)
            }
    }

    // MARK: Carga

    func load() async {
        do {
            channels = try await ApiClient.shared.channels()
            error = nil
            refreshReads()
        } catch {
            if channels.isEmpty { self.error = error.userMessage }
        }
        loading = false
    }

    func lastSender(for channel: ChannelSummary) -> LastSender? {
        guard let author = channel.lastMessageAuthor?.trimmingCharacters(in: .whitespacesAndNewlines), !author.isEmpty else { return nil }
        let myId = Session.shared.currentUser?.id ?? ""
        let mine = !myId.isEmpty && channel.lastMessageAuthorId == myId
        let first = author.split(separator: " ").first.map(String.init) ?? ""
        let read = mine && channel.lastMessageAt != nil && readStamps[channel.id] == channel.lastMessageAt
        return LastSender(name: first, mine: mine, read: read)
    }

    /// Palomitas dobles: de mis últimos mensajes, ¿alguien ya los leyó? (`lastReadAt` de los miembros del canal.) Solo se
    /// pregunta por las conversaciones donde lo último es mío y a lo mucho cada 30 s por conversación.
    private func refreshReads() {
        let myId = Session.shared.currentUser?.id ?? ""
        guard !myId.isEmpty else { return }
        let now = Date()
        let targets = Array(
            channels
                .filter { channel in
                    guard channel.joined, channel.lastMessageAuthorId == myId, let stamp = channel.lastMessageAt else { return false }
                    if readStamps[channel.id] == stamp { return false }
                    return now.timeIntervalSince(readChecked[channel.id] ?? .distantPast) > 30
                }
                .sorted(by: Self.byRecency)
                .prefix(6)
        )
        guard !targets.isEmpty else { return }
        readTask?.cancel()
        readTask = Task { [weak self] in
            for channel in targets {
                if Task.isCancelled { return }
                self?.readChecked[channel.id] = Date()
                guard let detail = try? await ApiClient.shared.channel(channel.id), let stamp = channel.lastMessageAt else { continue }
                let sentAt = parseDate(stamp) ?? .distantFuture
                let read = detail.allMembers.contains { member in
                    guard member.id != myId, let seen = parseDate(member.lastReadAt) else { return false }
                    return seen >= sentAt
                }
                if read && !Task.isCancelled { self?.readStamps[channel.id] = stamp }
            }
        }
    }

    func retry() {
        loading = true
        error = nil
        Task { await load() }
    }

    private func runSearch(_ raw: String) {
        searchTask?.cancel()
        let q = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard q.count >= 2 else {
            results = []
            searching = false
            searchError = nil
            return
        }
        searching = true
        searchTask = Task {
            do {
                let found = try await ApiClient.shared.search(q)
                guard !Task.isCancelled else { return }
                results = found
                searchError = nil
            } catch {
                guard !Task.isCancelled else { return }
                searchError = error.userMessage
            }
            searching = false
        }
    }

    // MARK: No molestar

    var dndActive: Bool { (dndUntil ?? .distantPast) > artaNow() }

    func loadPrefs() async {
        guard let prefs = try? await ApiClient.shared.chatPrefs() else { return }
        dndUntil = parseDate(prefs.dndUntil)
    }

    func setDnd(_ until: Date?) {
        let previous = dndUntil
        dndUntil = until
        Haptics.tap()
        Task {
            do {
                try await ApiClient.shared.setDnd(until: until.map(isoString))
            } catch {
                dndUntil = previous
                actionError = error.userMessage
            }
        }
    }

    static func tomorrowMorning() -> Date {
        let cal = ArtaClock.calendar
        let tomorrow = cal.date(byAdding: .day, value: 1, to: artaNow()) ?? artaNow().addingTimeInterval(86_400)
        return cal.date(bySettingHour: 8, minute: 0, second: 0, of: tomorrow) ?? tomorrow
    }
}

struct ChatListView: View {
    @StateObject private var model = ChatListModel()
    @EnvironmentObject private var router: AppRouter
    @Environment(\.artaTabActive) private var tabActive
    @ObservedObject private var presence = PresenceStore.shared
    @State private var composing = false
    /// Borradores por canal (texto con tokens), releídos al volver a la lista.
    @State private var drafts: [String: String] = [:]
    @AppStorage("chat.list.exploreOpen") private var exploreOpen = false

    private var module: ModuleStyle { ModuleTint.style(tab: .chats) }

    // Revisión 05-12-2026 (maqueta aprobada): como WhatsApp. Encabezado propio con «…» (donde vive «No molestar») y «+»,
    // buscador «Buscar chats y mensajes», chips Todos / No leídos / Eventos / Guardados y una sola lista por reciente.
    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                header
                    .padding(.horizontal, ArtaLayout.gutter)
                ArtaSearchField(prompt: "Buscar chats y mensajes", text: $model.query)
                    .padding(.horizontal, ArtaLayout.gutter)
                    .padding(.bottom, ArtaSpace.s)
                chips
                stateOrRows
            }
            .padding(.bottom, ArtaSpace.l)
        }
        .refreshable { await model.load() }
        .artaTabBarScrim()
        .artaScreenBackground()
        .navigationTitle("Chat")
        .toolbar(.hidden, for: .navigationBar)
        .sheet(isPresented: $composing) {
            NewConversationSheet { channelId in
                composing = false
                router.openChat(channelId)
            }
        }
        .alert("Algo falló", isPresented: Binding(get: { model.actionError != nil }, set: { if !$0 { model.actionError = nil } })) {
            Button("Entendido", role: .cancel) { model.actionError = nil }
        } message: {
            Text(model.actionError ?? "")
        }
        .task(id: tabActive) {
            guard tabActive else { return }
            presence.refresh()
            ChatBlocks.shared.refresh()
            await model.load()
            await model.loadPrefs()
        }
        .onAppear { refreshDrafts() }
        .onChange(of: model.channels) { _, _ in refreshDrafts() }
    }

    private func refreshDrafts() {
        var out: [String: String] = [:]
        for channel in model.channels {
            let draft = ChatDrafts.load(channelId: channel.id, parentId: nil)
            if !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { out[channel.id] = draft }
        }
        drafts = out
    }

    // MARK: Encabezado

    /// «Chat» con la rayita del módulo, «No molestar» y el «+» relleno. Ronda 9 (defecto 15): el círculo de tres puntos no decía
    /// qué escondía y repetía lo que ya está a la vista («Nueva conversación» es el «+»; «Guardados», un chip). Queda solo
    /// «No molestar», con su campana; al activarlo el botón dice «No molestar» con su rótulo visible.
    private var header: some View {
        ArtaScreenHeader("Chat", module: module) {
            Menu {
                Section("No molestar") {
                    if model.dndActive {
                        Button { model.setDnd(nil) } label: { Label("Desactivar", systemImage: "moon") }
                    }
                    Button("1 hora") { model.setDnd(artaNow().addingTimeInterval(3_600)) }
                    Button("8 horas") { model.setDnd(artaNow().addingTimeInterval(8 * 3_600)) }
                    Button("Hasta mañana a las 8:00") { model.setDnd(ChatListModel.tomorrowMorning()) }
                }
            } label: {
                if model.dndActive {
                    Label("No molestar", systemImage: "moon.fill")
                        .font(.arta(14, .semibold))
                        .foregroundStyle(module.ink)
                        .padding(.horizontal, 14)
                        .frame(minHeight: 44)
                        .background(Capsule().fill(module.soft))
                        .contentShape(Capsule())
                } else {
                    // Ronda 11 (defecto 11): campana normal; la tachada se leía como «avisos apagados», lo contrario de lo que pasa con
                    // «No molestar» apagado. Ronda 12 (defecto 3): la campana es la de Avisos en Inicio (y abre otra cosa), así que aquí
                    // va la luna, en contorno con «No molestar» apagado y rellena con su rótulo al activarlo (rama de arriba).
                    ArtaRoundLabel(systemImage: "moon")
                        .accessibilityLabel("No molestar")
                }
            }
            .accessibilityLabel(model.dndActive ? "No molestar activado" : "No molestar, apagado")
            .accessibilityIdentifier("chat-more")
            ArtaRoundButton(systemImage: "plus", label: "Nueva conversación", fill: module.fill, glyph: module.onFill, identifier: "chat-new") {
                composing = true
            }
        }
    }

    /// Ronda 8: mensajes sin leer (la suma de los globos de la lista), el mismo número del globo de la pestaña Chat
    /// (antes contaba chats con algo sin leer y no coincidía).
    private var unreadChats: Int { model.channels.filter { $0.joined && $0.unread > 0 && !$0.isMuted }.reduce(0) { $0 + $1.unread } }

    /// Ronda 13 (defecto 9): relleno de los chips de la fila (13 pt, no 16): con 16 los cuatro medían ≈ 413 pt y el último terminaba a
    /// 7 pt del borde en un iPhone de 440 pt (sin margen de 20 ni corte claro de que se desliza); con 13 miden ≈ 389 y sobran ≈ 31 pt.
    /// En pantallas más angostas o con letra grande la fila se desliza y el último chip asoma cortado por el desvanecido del borde.
    private static let chipPadding: CGFloat = 13

    private var chips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: ArtaSpace.s) {
                ArtaChip(title: "Todos", isOn: !model.unreadOnly && !model.eventsOnly, module: module, horizontalPadding: Self.chipPadding) {
                    model.unreadOnly = false
                    model.eventsOnly = false
                }
                .accessibilityIdentifier("chat-chip-all")
                ArtaChip(title: "No leídos", isOn: model.unreadOnly, module: module, count: unreadChats > 0 ? "\(unreadChats)" : nil,
                         horizontalPadding: Self.chipPadding) {
                    model.unreadOnly = true
                    model.eventsOnly = false
                }
                .accessibilityIdentifier("chat-chip-unread")
                ArtaChip(title: "Eventos", isOn: model.eventsOnly, module: module, horizontalPadding: Self.chipPadding) {
                    model.unreadOnly = false
                    model.eventsOnly = true
                }
                .accessibilityIdentifier("chat-chip-events")
                ArtaChip(title: "Guardados", isOn: false, module: module, horizontalPadding: Self.chipPadding) {
                    router.chatPath.append(.saved)
                }
                .accessibilityIdentifier("chat-chip-saved")
            }
            .padding(.horizontal, ArtaLayout.gutter)
        }
        .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
        .artaHorizontalEdgeFade(ArtaLayout.gutter)
        .padding(.bottom, ArtaSpace.xs)
    }

    // MARK: Lista

    @ViewBuilder
    private var stateOrRows: some View {
        if model.loading && model.channels.isEmpty {
            ChatListSkeleton()
        } else if let error = model.error, model.channels.isEmpty {
            ChatErrorState(message: error) { model.retry() }
                .frame(minHeight: 360)
        } else if !model.trimmedQuery.isEmpty {
            searchRows
        } else if model.flat.isEmpty && model.explore.isEmpty {
            emptyState
        } else {
            conversationRows
        }
    }

    @ViewBuilder
    private var emptyState: some View {
        if model.unreadOnly {
            EmptyState(icon: "checkmark.circle", title: "Todo al día", message: "No tienes mensajes sin leer.")
                .frame(minHeight: 320)
        } else if model.eventsOnly {
            EmptyState(icon: "calendar", title: "Sin chats de eventos", message: "Cada evento tiene su conversación; aparece aquí cuando te unen.")
                .frame(minHeight: 320)
        } else {
            EmptyState(
                icon: "bubble.left.and.bubble.right",
                title: "Sin conversaciones",
                message: "Escríbele a alguien del equipo para empezar.",
                actionTitle: "Nueva conversación",
                action: { composing = true },
                module: module
            )
            .frame(minHeight: 320)
        }
    }

    @ViewBuilder
    private var conversationRows: some View {
        if model.dndActive { dndBanner }
        ForEach(model.flat) { channel in
            row(channel)
        }
        if !model.explore.isEmpty {
            Button {
                Haptics.selection()
                withAnimation(.easeInOut(duration: 0.2)) { exploreOpen.toggle() }
            } label: {
                HStack(spacing: ArtaSpace.s) {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(ArtaColor.tertiary)
                        .rotationEffect(.degrees(exploreOpen ? 90 : 0))
                        .frame(width: 10)
                    CapLabel("Explorar canales")
                    QuietCount(count: model.explore.count)
                    Spacer()
                }
                .padding(.horizontal, ArtaLayout.gutter)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(exploreOpen ? "Contraer Explorar canales" : "Expandir Explorar canales")
            if exploreOpen {
                ForEach(model.explore) { channel in
                    Button {
                        router.chatPath.append(.conversation(channelId: channel.id, focusMessageId: nil))
                    } label: {
                        ExploreRow(channel: channel)
                            .padding(.horizontal, ArtaLayout.gutter)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func row(_ channel: ChannelSummary) -> some View {
        // Botón y no NavigationLink: la web no pinta la flecha de la derecha.
        Button { router.chatPath.append(.conversation(channelId: channel.id, focusMessageId: nil)) } label: {
            ChannelRow(
                channel: channel,
                online: presence.isOnline(channel.peer?.id),
                draft: drafts[channel.id],
                sender: model.lastSender(for: channel)
            )
            .padding(.horizontal, ArtaLayout.gutter)
            .padding(.vertical, 9)
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.99))
        // Para la prueba de interfaz de las capturas (abre el canal de un evento).
        .accessibilityIdentifier(channel.isEvent ? "chat-event-\(channel.id)" : "chat-row-\(channel.id)")
    }

    private var dndBanner: some View {
        HStack(spacing: 10) {
            Image(systemName: "moon.fill")
                .foregroundStyle(ArtaColor.chatInk)
            Text(dndText)
                .font(.footnote)
                .foregroundStyle(ArtaColor.text)
            Spacer(minLength: 8)
            Button {
                model.setDnd(nil)
            } label: {
                Text("Desactivar")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(ArtaColor.chatInk)
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 10)
        .background(RoundedRectangle(cornerRadius: ArtaRadius.item, style: .continuous).fill(ArtaColor.chatSoft))
        .padding(.horizontal, ArtaLayout.gutter)
        .padding(.vertical, ArtaSpace.xs)
    }

    private var dndText: String {
        guard let until = model.dndUntil else { return "No molestar activado" }
        let sameDay = ArtaClock.isToday(until)
        return "No molestar hasta " + ArtaClock.stamp(until, omitDay: sameDay)
    }

    // MARK: Búsqueda

    @ViewBuilder
    private var searchRows: some View {
        let matches = Array(model.channelMatches.prefix(8))
        if !matches.isEmpty {
            ArtaSectionHeader("Conversaciones", count: matches.count)
                .padding(.horizontal, ArtaLayout.gutter)
                .padding(.top, ArtaSpace.s)
            ForEach(matches) { channel in
                row(channel)
            }
        }
        if model.searchesMessages {
            ArtaSectionHeader("Mensajes", count: model.results.isEmpty ? nil : model.results.count)
                .padding(.horizontal, ArtaLayout.gutter)
                .padding(.top, ArtaSpace.m)
            if model.searching && model.results.isEmpty {
                HStack {
                    Spacer()
                    ProgressView().tint(ArtaColor.chatInk)
                    Spacer()
                }
                .padding(ArtaSpace.l)
            } else if let failure = model.searchError {
                Text(failure)
                    .font(.footnote)
                    .foregroundStyle(ArtaColor.danger)
                    .padding(.horizontal, ArtaLayout.gutter)
                    .padding(.vertical, ArtaSpace.s)
            } else if model.results.isEmpty {
                Text("Ningún mensaje coincide con «\(model.trimmedQuery)».")
                    .font(.footnote)
                    .foregroundStyle(ArtaColor.muted)
                    .padding(.horizontal, ArtaLayout.gutter)
                    .padding(.vertical, ArtaSpace.s)
            } else {
                ForEach(model.results) { message in
                    Button { openResult(message) } label: {
                        SearchResultRow(message: message, query: model.trimmedQuery)
                            .padding(.horizontal, ArtaLayout.gutter)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func openResult(_ m: ChatMessage) {
        let channelId = m.channel?.id ?? m.channelId
        if let root = m.parentId {
            router.chatPath.append(.thread(channelId: channelId, rootId: root))
        } else {
            router.chatPath.append(.conversation(channelId: channelId, focusMessageId: m.id))
        }
    }
}

// MARK: - Filas

private struct ChannelRow: View {
    let channel: ChannelSummary
    let online: Bool
    let draft: String?
    let sender: ChatListModel.LastSender?

    private var module: ModuleStyle { ModuleTint.style(tab: .chats) }
    private var unread: Bool { channel.unread > 0 && !channel.isMuted }
    @Environment(\.dynamicTypeSize) private var typeSize
    /// El avatar crece con la letra (hasta 64 pt) para que el título y la hora no queden más grandes que la cara.
    @ScaledMetric(relativeTo: .body) private var avatarSize: CGFloat = 48

    /// Canal de evento: «Noche de Boleros» de título y «Trío Luna de Plata» debajo.
    private var name: EventChannelName {
        EventChannelName(channel.displayName, isEvent: channel.isEvent && !channel.isDirect && !channel.isGroup)
    }

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            ChannelAvatar(channel: channel, online: online, size: min(avatarSize, 64))
            VStack(alignment: .leading, spacing: 2) {
                titleLine
                // Ronda 9 (defecto 13): con letra de accesibilidad el orden es título, vista previa y, al final, la hora en «caption»
                // (antes la hora quedaba entre el título y la vista previa, del tamaño del título).
                HStack(alignment: .top, spacing: 8) {
                    preview
                        .font(.arta(14, .regular))
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if channel.isMuted {
                        Image(systemName: "bell.slash.fill").font(.caption).foregroundStyle(ArtaColor.muted)
                    }
                    if channel.unread > 0 {
                        Text(channel.unread > 99 ? "99+" : "\(channel.unread)")
                            .font(.arta(12, .bold))
                            .monospacedDigit()
                            .foregroundStyle(channel.isMuted ? Color.white : module.onFill)
                            .padding(.horizontal, 6)
                            .frame(minWidth: 22, minHeight: 22)
                            .background(channel.isMuted ? ArtaColor.tertiary : module.fill, in: Capsule())
                    }
                }
                if typeSize.isAccessibilitySize { timeText.padding(.top, 2) }
            }
        }
        .frame(minHeight: 56)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    /// Título y hora. Ronda 7 (defecto 3): las dos letras escalan con la del sistema (antes el título era fijo y quedaba
    /// más chico que la vista previa en AX2); con letra de accesibilidad la hora baja debajo del título.
    @ViewBuilder
    private var titleLine: some View {
        let titleColor: Color = channel.isMuted && !unread ? ArtaColor.muted : ArtaColor.text
        let lock = channel.isPrivate && !channel.isGroup
        if typeSize.isAccessibilitySize {
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                if lock { Image(systemName: "lock.fill").font(.caption2).foregroundStyle(ArtaColor.muted) }
                Text(name.title)
                    .font(.arta(16, unread ? .bold : .semibold))
                    .foregroundStyle(titleColor)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
        } else {
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                if lock { Image(systemName: "lock.fill").font(.caption2).foregroundStyle(ArtaColor.muted) }
                Text(name.title)
                    .font(.arta(16, unread ? .bold : .semibold))
                    .foregroundStyle(titleColor)
                    .lineLimit(1)
                    .layoutPriority(1)
                Spacer(minLength: 4)
                timeText
            }
        }
    }

    /// La hora, en el verde azulado del módulo cuando hay sin leer.
    private var timeText: some View {
        Text(relativeTime(channel.lastMessageAt))
            // Ronda 8 (defecto 19): con letra de accesibilidad la hora va en «caption» (no compite con el título).
            .font(typeSize.isAccessibilitySize ? Font.system(.caption).weight(unread ? .bold : .regular) : .arta(12.5, unread ? .bold : .regular))
            .monospacedDigit()
            .foregroundStyle(unread ? module.ink : ArtaColor.muted)
            .fixedSize()
    }

    /// «Mateo: Ya subí la cotización…», «Tú: ¿Pudiste hablar con el manager? ✓✓» o, en un directo ajeno, solo el texto.
    private var preview: Text {
        if let draft, !draft.isEmpty {
            // Monocromo: el color es solo para alertas reales.
            return Text("Borrador: ").foregroundColor(ArtaColor.text).fontWeight(.semibold) + Text(plainText(draft)).foregroundColor(ArtaColor.muted)
        }
        let message = plainText(channel.lastMessagePreview ?? channel.topic ?? "")
        let bodyColor = unread ? ArtaColor.text : ArtaColor.muted
        guard let sender else { return Text(message).foregroundColor(bodyColor) }
        var out = Text("")
        if sender.mine {
            out = out + Text("Tú: ").foregroundColor(ArtaColor.text).fontWeight(.semibold)
        } else if !sender.name.isEmpty && !channel.isDirect {
            out = out + Text(sender.name + ": ").foregroundColor(ArtaColor.text).fontWeight(.semibold)
        }
        out = out + Text(message).foregroundColor(bodyColor)
        if sender.mine {
            out = out + Text(sender.read ? " ✓✓" : " ✓").foregroundColor(sender.read ? module.ink : ArtaColor.muted)
        }
        return out
    }
}

private struct ExploreRow: View {
    let channel: ChannelSummary

    private var subtitle: String {
        if let topic = channel.topic, !topic.isEmpty { return plainText(topic) }
        if let n = channel.memberCount { return n == 1 ? "1 miembro" : "\(n) miembros" }
        return "Canal público"
    }

    var body: some View {
        HStack(spacing: 12) {
            Avatar(name: channel.displayName, size: 40, channel: true)
            VStack(alignment: .leading, spacing: 2) {
                Text(channel.displayName)
                    .foregroundStyle(ArtaColor.text)
                    .lineLimit(1)
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(ArtaColor.muted)
                    .lineLimit(1)
            }
            Spacer(minLength: 8)
            Text("Unirse")
                .font(.caption.weight(.semibold))
                .foregroundStyle(ArtaColor.text)
                .padding(.horizontal, 12)
                .padding(.vertical, 5)
                // Relleno tonal suave en vez del contorno gris (ronda 5, 05-12-2026).
                .background(ArtaControlShape().fill(ArtaColor.surface2))
        }
        .padding(.vertical, 3)
    }
}

private struct SearchResultRow: View {
    let message: ChatMessage
    let query: String

    private var highlighted: AttributedString {
        let text: String
        if message.isDeleted {
            text = "Mensaje eliminado"
        } else {
            text = plainText(message.text.isEmpty ? (message.attachment?.name ?? "Adjunto") : message.text)
        }
        var out = AttributedString(text)
        guard !query.isEmpty else { return out }
        var start = out.startIndex
        while start < out.endIndex, let range = out[start...].range(of: query, options: [.caseInsensitive, .diacriticInsensitive]) {
            out[range].foregroundColor = ArtaColor.chatInk
            out[range].font = Font.subheadline.weight(.semibold)
            start = range.upperBound
        }
        return out
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                Text(message.channel?.label ?? "Conversación")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(ArtaColor.chatInk)
                    .lineLimit(1)
                if message.parentId != nil {
                    Text("· en un hilo")
                        .font(.caption)
                        .foregroundStyle(ArtaColor.muted)
                }
                Spacer(minLength: 4)
                Text(relativeTime(message.createdAt))
                    .font(.caption)
                    .foregroundStyle(ArtaColor.muted)
            }
            HStack(alignment: .top, spacing: 10) {
                Avatar(name: message.author.fullName, size: 30)
                VStack(alignment: .leading, spacing: 2) {
                    Text(message.author.fullName)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(ArtaColor.text)
                    Text(highlighted)
                        .font(.subheadline)
                        .foregroundStyle(ArtaColor.muted)
                        .lineLimit(3)
                }
            }
        }
        .padding(.vertical, 4)
        .contentShape(Rectangle())
    }
}

/// Esqueleto de la lista mientras llega la primera carga (con el brillo del tema).
private struct ChatListSkeleton: View {
    var body: some View {
        VStack(spacing: 20) {
            ForEach(0..<8, id: \.self) { i in
                HStack(spacing: 12) {
                    Circle()
                        .fill(ArtaColor.surface2)
                        .frame(width: 50, height: 50)
                    VStack(alignment: .leading, spacing: 8) {
                        SkeletonBar(width: CGFloat(110 + (i * 37) % 90), height: 12)
                        SkeletonBar(width: CGFloat(170 + (i * 53) % 80), height: 10)
                    }
                    Spacer()
                }
            }
        }
        .padding(.horizontal, ArtaLayout.gutter)
        .padding(.vertical, ArtaSpace.l)
        .artaShimmer()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando conversaciones")
    }
}

// MARK: - Nueva conversación

/// Directo (un toque), grupo (de 2 a 8 personas además de mí) o canal (nombre, tema, privado, miembros).
struct NewConversationSheet: View {
    enum Mode: String, CaseIterable, Identifiable {
        case direct = "Directo"
        case group = "Grupo"
        case channel = "Canal"
        var id: String { rawValue }
    }

    let onOpen: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var mode: Mode = .direct
    @State private var selected: [Colleague] = []
    @State private var name = ""
    @State private var topic = ""
    @State private var isPrivate = false
    @State private var busy = false
    @State private var error: String?

    private static let groupLimit = 8

    private var canCreate: Bool {
        switch mode {
        case .direct: return false
        case .group: return selected.count >= 2 && selected.count <= Self.groupLimit
        case .channel: return !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
    }

    private var pickHandler: ((Colleague) -> Void)? {
        guard mode == .direct else { return nil }
        return { person in openDirect(person) }
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    // Ronda 5 (05-12-2026): el segmentado de la maqueta, de margen a margen (sin sangría de la lista).
                    ArtaSegmented(options: Mode.allCases, selection: $mode, title: { $0.rawValue }, identifier: { "newchat-mode-\($0.rawValue)" })
                }
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)
                .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 8, trailing: 0))
                if mode == .channel {
                    Section {
                        TextField("Nombre del canal", text: $name)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        TextField("Tema (opcional)", text: $topic)
                        Toggle("Privado", isOn: $isPrivate)
                            .tint(ArtaColor.chatInk)
                    } header: {
                        ArtaSectionHeader("Canal")
                    } footer: {
                        Text(isPrivate ? "Solo lo ven las personas que agregues." : "Cualquiera de la organización puede encontrarlo y unirse.")
                    }
                    .listRowBackground(ArtaColor.bgElev)
                } else if mode == .group {
                    Section {
                        Text("Elige de 2 a \(Self.groupLimit) personas.")
                            .font(.footnote)
                            .foregroundStyle(ArtaColor.muted)
                    }
                    .listRowBackground(Color.clear)
                }
                if let error {
                    Section {
                        Text(error).foregroundStyle(ArtaColor.danger)
                    }
                    .listRowBackground(ArtaColor.bgElev)
                }
                PeoplePickerSections(
                    selected: $selected,
                    limit: mode == .group ? Self.groupLimit : nil,
                    onPick: pickHandler
                )
            }
            .scrollContentBackground(.hidden)
            .background(ArtaColor.bg)
            .tint(ArtaColor.chatInk)
            .navigationTitle("Nueva conversación")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if busy {
                        ProgressView()
                    } else if mode != .direct {
                        Button(mode == .group ? "Crear grupo" : "Crear canal") { create() }
                            .fontWeight(.semibold)
                            .disabled(!canCreate)
                    }
                }
            }
            .onChange(of: mode) { _, newMode in
                error = nil
                if newMode == .group && selected.count > Self.groupLimit {
                    selected = Array(selected.prefix(Self.groupLimit))
                }
            }
        }
        .presentationDetents([.large])
    }

    private func openDirect(_ person: Colleague) {
        guard !busy else { return }
        busy = true
        error = nil
        Task {
            do {
                let channel = try await ApiClient.shared.openDirect(person.id)
                Haptics.tap()
                onOpen(channel.id)
            } catch {
                Haptics.error()
                self.error = error.userMessage
            }
            busy = false
        }
    }

    private func create() {
        guard canCreate, !busy else { return }
        busy = true
        error = nil
        let ids = selected.map(\.id)
        let creatingGroup = mode == .group
        let channelName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let channelTopic = topic.trimmingCharacters(in: .whitespacesAndNewlines)
        let kind = isPrivate ? "PRIVATE" : "PUBLIC"
        Task {
            do {
                let detail: ChannelDetail
                if creatingGroup {
                    detail = try await ApiClient.shared.groupDm(ids)
                } else {
                    detail = try await ApiClient.shared.createChannel(CreateChannelBody(
                        name: channelName,
                        kind: kind,
                        topic: channelTopic.isEmpty ? nil : channelTopic,
                        description: nil,
                        memberIds: ids.isEmpty ? nil : ids
                    ))
                }
                Haptics.success()
                onOpen(detail.id)
            } catch {
                Haptics.error()
                self.error = error.userMessage
            }
            busy = false
        }
    }
}
