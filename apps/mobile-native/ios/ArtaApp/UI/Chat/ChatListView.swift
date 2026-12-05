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
    @Published private(set) var results: [ChatMessage] = []
    @Published private(set) var searching = false
    @Published private(set) var searchError: String?
    @Published private(set) var dndUntil: Date?

    private var bag = Set<AnyCancellable>()
    private let reloadSubject = PassthroughSubject<Void, Never>()
    private var searchTask: Task<Void, Never>?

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
        channels.filter { $0.joined && (!unreadOnly || $0.unread > 0) }
    }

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
        } catch {
            if channels.isEmpty { self.error = error.userMessage }
        }
        loading = false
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

    var dndActive: Bool { (dndUntil ?? .distantPast) > Date() }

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
        let cal = Calendar.current
        let tomorrow = cal.date(byAdding: .day, value: 1, to: Date()) ?? Date().addingTimeInterval(86_400)
        return cal.date(bySettingHour: 8, minute: 0, second: 0, of: tomorrow) ?? tomorrow
    }
}

struct ChatListView: View {
    @StateObject private var model = ChatListModel()
    @EnvironmentObject private var router: AppRouter
    @ObservedObject private var presence = PresenceStore.shared
    @State private var composing = false
    /// Borradores por canal (texto con tokens), releídos al volver a la lista.
    @State private var drafts: [String: String] = [:]
    @AppStorage("chat.list.channelsOpen") private var channelsOpen = true
    @AppStorage("chat.list.eventsOpen") private var eventsOpen = true
    @AppStorage("chat.list.directOpen") private var directOpen = true
    @AppStorage("chat.list.exploreOpen") private var exploreOpen = false

    var body: some View {
        List {
            if model.trimmedQuery.isEmpty {
                conversationSections
            } else {
                searchSections
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .artaTabBarScrim()
        .artaScreenBackground()
        .overlay { overlay }
        .searchable(text: $model.query, prompt: "Buscar")
        .refreshable { await model.load() }
        .navigationTitle("Chat")
        .toolbar { toolbar }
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
        .task {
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

    /// Como la web en el teléfono: la luna de No molestar y el lápiz junto a «Buscar».
    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItemGroup(placement: .topBarTrailing) {
            Menu {
                Section("No molestar") {
                    if model.dndActive {
                        Button { model.setDnd(nil) } label: { Label("Desactivar", systemImage: "bell") }
                    }
                    Button("1 hora") { model.setDnd(Date().addingTimeInterval(3_600)) }
                    Button("8 horas") { model.setDnd(Date().addingTimeInterval(8 * 3_600)) }
                    Button("Hasta mañana a las 8:00") { model.setDnd(ChatListModel.tomorrowMorning()) }
                }
            } label: {
                Image(systemName: model.dndActive ? "moon.fill" : "moon")
                    .foregroundStyle(model.dndActive ? ArtaColor.accent : ArtaColor.text)
                    .frame(width: 44, height: 44)
            }
            .accessibilityLabel("No molestar")
            Button {
                Haptics.tap()
                composing = true
            } label: {
                Image(systemName: "pencil")
                    .foregroundStyle(ArtaColor.text)
                    .frame(width: 44, height: 44)
            }
            .accessibilityLabel("Nueva conversación")
        }
    }

    /// «Guardados» en píldora blanca de 44, como la web.
    private var savedPill: some View {
        Button { router.chatPath.append(.saved) } label: {
            HStack(spacing: 8) {
                Image(systemName: "bookmark").font(.system(size: 15, weight: .medium))
                Text("Guardados").font(.system(size: 16, weight: .semibold))
            }
            .foregroundStyle(ArtaColor.text)
            .padding(.horizontal, 16)
            .frame(minHeight: 44)
            .background(ArtaColor.bgElev, in: Capsule())
            .overlay(Capsule().stroke(ArtaColor.line, lineWidth: 1))
        }
        .buttonStyle(ArtaPressStyle(scale: 0.98))
        .listRowBackground(Color.clear)
        .listRowSeparator(.hidden)
        .listRowInsets(EdgeInsets(top: 4, leading: ArtaLayout.gutter, bottom: 4, trailing: ArtaLayout.gutter))
    }

    // MARK: Lista

    @ViewBuilder
    private var conversationSections: some View {
        if model.dndActive { dndBanner }
        savedPill
        section("Canales", items: model.channelSection, canAdd: true)
        section("Eventos", items: model.eventSection, canAdd: false)
        section("Mensajes directos", items: model.directSection, canAdd: true)
        if !model.explore.isEmpty {
            Section {
                if exploreOpen {
                    ForEach(model.explore) { channel in
                        NavigationLink(value: ChatRoute.conversation(channelId: channel.id, focusMessageId: nil)) {
                            ExploreRow(channel: channel)
                        }
                        .listRowBackground(Color.clear)
                        .listRowSeparatorTint(ArtaColor.line)
                    }
                }
            } header: {
                sectionHeader("Explorar canales", count: model.explore.count, unread: 0, open: $exploreOpen)
            }
        }
    }

    /// «Canales», «Eventos», «Mensajes directos» en 15 y gris, con el + de la web donde se puede crear.
    @ViewBuilder
    private func section(_ title: String, items: [ChannelSummary], canAdd: Bool) -> some View {
        if !items.isEmpty {
            Section {
                ForEach(items) { channel in row(channel) }
            } header: {
                HStack {
                    Text(title)
                        .font(.system(size: 15))
                        .foregroundStyle(ArtaColor.muted)
                        .accessibilityAddTraits(.isHeader)
                    Spacer()
                    if canAdd {
                        Button {
                            Haptics.tap()
                            composing = true
                        } label: {
                            Image(systemName: "plus")
                                .font(.system(size: 16, weight: .regular))
                                .foregroundStyle(ArtaColor.muted)
                                .frame(width: 44, height: 44)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Nueva conversación en \(title)")
                    }
                }
                .frame(minHeight: 44)
                .textCase(nil)
            }
        }
    }

    private func sectionHeader(_ title: String, count: Int? = nil, unread: Int, open: Binding<Bool>) -> some View {
        Button {
            Haptics.selection()
            withAnimation(.easeInOut(duration: 0.2)) { open.wrappedValue.toggle() }
        } label: {
            // Mismo encabezado «cap» que el resto de la app, con la flecha para plegar.
            HStack(spacing: ArtaSpace.s) {
                Image(systemName: "chevron.right")
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(ArtaColor.tertiary)
                    .rotationEffect(.degrees(open.wrappedValue ? 90 : 0))
                    .frame(width: 10)
                CapLabel(title)
                if let count { QuietCount(count: count) }
                Spacer()
                if !open.wrappedValue && unread > 0 { CountBadge(count: unread, muted: false) }
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .textCase(nil)
        .accessibilityLabel(open.wrappedValue ? "Contraer \(title)" : "Expandir \(title)")
    }

    private func row(_ channel: ChannelSummary) -> some View {
        // Botón y no NavigationLink: la web no pinta la flecha de la derecha.
        Button { router.chatPath.append(.conversation(channelId: channel.id, focusMessageId: nil)) } label: {
            ChannelRow(channel: channel, online: presence.isOnline(channel.peer?.id), draft: drafts[channel.id])
        }
        .buttonStyle(.plain)
        .listRowSeparator(.hidden)
        .listRowInsets(EdgeInsets(top: 8, leading: ArtaLayout.gutter, bottom: 8, trailing: ArtaLayout.gutter))
        // Para la prueba de interfaz de las capturas (abre el canal de un evento).
        .accessibilityIdentifier(channel.isEvent ? "chat-event-\(channel.id)" : "chat-row-\(channel.id)")
        .listRowBackground(Color.clear)
        .listRowSeparatorTint(ArtaColor.line)
    }

    private var dndBanner: some View {
        HStack(spacing: 10) {
            Image(systemName: "moon.fill")
                .foregroundStyle(ArtaColor.accent)
            Text(dndText)
                .font(.footnote)
                .foregroundStyle(ArtaColor.text)
            Spacer(minLength: 8)
            Button {
                model.setDnd(nil)
            } label: {
                Text("Desactivar")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(ArtaColor.accent)
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 10)
        .background(RoundedRectangle(cornerRadius: ArtaRadius.item, style: .continuous).fill(ArtaColor.accentSoft))
        .listRowBackground(Color.clear)
        .listRowSeparator(.hidden)
    }

    private var dndText: String {
        guard let until = model.dndUntil else { return "No molestar activado" }
        let sameDay = Calendar.current.isDateInToday(until)
        return "No molestar hasta " + until.formatted(date: sameDay ? .omitted : .abbreviated, time: .shortened)
    }

    // MARK: Búsqueda

    @ViewBuilder
    private var searchSections: some View {
        let matches = Array(model.channelMatches.prefix(8))
        if !matches.isEmpty {
            Section {
                ForEach(matches) { channel in row(channel) }
            } header: {
                ArtaSectionHeader("Conversaciones", count: matches.count)
            }
        }
        if model.searchesMessages {
            Section {
                if model.searching && model.results.isEmpty {
                    HStack {
                        Spacer()
                        ProgressView().tint(ArtaColor.accent)
                        Spacer()
                    }
                    .listRowBackground(Color.clear)
                } else if let failure = model.searchError {
                    Text(failure)
                        .font(.footnote)
                        .foregroundStyle(ArtaColor.danger)
                        .listRowBackground(Color.clear)
                } else if model.results.isEmpty {
                    Text("Ningún mensaje coincide con «\(model.trimmedQuery)».")
                        .font(.footnote)
                        .foregroundStyle(ArtaColor.muted)
                        .listRowBackground(Color.clear)
                } else {
                    ForEach(model.results) { message in
                        Button { openResult(message) } label: {
                            SearchResultRow(message: message, query: model.trimmedQuery)
                        }
                        .buttonStyle(.plain)
                        .listRowBackground(Color.clear)
                        .listRowSeparatorTint(ArtaColor.line)
                    }
                }
            } header: {
                ArtaSectionHeader("Mensajes", count: model.results.isEmpty ? nil : model.results.count)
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

    // MARK: Estados

    @ViewBuilder
    private var overlay: some View {
        if model.loading && model.channels.isEmpty {
            ChatListSkeleton()
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                .artaScreenBackground()
        } else if let error = model.error, model.channels.isEmpty {
            ChatErrorState(message: error) { model.retry() }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .artaScreenBackground()
        } else if model.trimmedQuery.isEmpty && model.visibleCount == 0 {
            EmptyState(
                icon: model.unreadOnly ? "checkmark.circle" : "bubble.left.and.bubble.right",
                title: model.unreadOnly ? "Todo al día" : "Sin conversaciones",
                message: model.unreadOnly ? "No tienes mensajes sin leer." : "Toca el lápiz para escribirle a alguien."
            )
        }
    }
}

// MARK: - Filas

private struct ChannelRow: View {
    let channel: ChannelSummary
    let online: Bool
    let draft: String?

    private var bold: Bool { channel.unread > 0 && !channel.isMuted }

    /// Canal de evento: «Noche de Boleros» de título y «Trío Luna de Plata» debajo.
    private var name: EventChannelName {
        EventChannelName(channel.displayName, isEvent: channel.isEvent && !channel.isDirect && !channel.isGroup)
    }

    var body: some View {
        HStack(spacing: 12) {
            avatar
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline, spacing: 5) {
                    if channel.isPrivate && !channel.isGroup {
                        Image(systemName: "lock.fill").font(.caption2).foregroundStyle(ArtaColor.muted)
                    }
                    if channel.isAnnouncement {
                        Image(systemName: "megaphone.fill").font(.caption2).foregroundStyle(ArtaColor.muted)
                    }
                    Text(name.title)
                        .font(.system(size: 16, weight: bold ? .bold : .semibold))
                        .foregroundStyle(channel.isMuted && !bold ? ArtaColor.muted : ArtaColor.text)
                        .lineLimit(1)
                        .layoutPriority(1)
                    Spacer(minLength: 4)
                    Text(relativeTime(channel.lastMessageAt))
                        .font(.system(size: 13))
                        .monospacedDigit()
                        .foregroundStyle(ArtaColor.muted)
                        .fixedSize()
                }
                HStack(spacing: 6) {
                    preview
                        .font(.system(size: 15))
                        .lineLimit(1)
                    Spacer(minLength: 4)
                    if channel.isMuted {
                        Image(systemName: "bell.slash.fill").font(.caption).foregroundStyle(ArtaColor.muted)
                    }
                    if channel.unread > 0 {
                        Text(channel.unread > 99 ? "99+" : "\(channel.unread)")
                            .font(.system(size: 12, weight: .semibold))
                            .monospacedDigit()
                            .foregroundStyle(.white)
                            .padding(.horizontal, 6)
                            .frame(minWidth: 22, minHeight: 20)
                            .background(channel.isMuted ? ArtaColor.tertiary : NoticeWeb.blue, in: Capsule())
                    }
                }
            }
        }
        .frame(minHeight: 40)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    /// Foto de color como WhatsApp (Adam, 04-12-2026), igual que la web: en directos la persona con su tono; canal en
    /// verde con #, evento en morado con calendario.
    @ViewBuilder
    private var avatar: some View {
        if channel.isGroup {
            StackedAvatars(names: groupMemberNames(channel.name), size: 40)
        } else if channel.isDirect {
            Text(initials(channel.displayName))
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 40, height: 40)
                .background(PersonTone.color(for: channel.displayName), in: Circle())
                .overlay(alignment: .bottomTrailing) { PresenceDot(online: online, size: 11) }
        } else {
            Group {
                if channel.isEvent {
                    Image(systemName: "calendar").font(.system(size: 16, weight: .semibold))
                } else if channel.isAnnouncement {
                    Image(systemName: "megaphone.fill").font(.system(size: 15, weight: .semibold))
                } else {
                    Text("#").font(.system(size: 18, weight: .bold))
                }
            }
            .foregroundStyle(.white)
            .frame(width: 40, height: 40)
            .background(channel.isEvent ? Color(hex: 0x6C3289) : channel.isAnnouncement ? Color(hex: 0xC2510A) : Color(hex: 0x207B37), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        }
    }

    private func initials(_ name: String) -> String {
        let parts = name.split(whereSeparator: { $0 == " " }).prefix(2)
        let s = parts.compactMap { $0.first.map { String($0).uppercased() } }.joined()
        return s.isEmpty ? "A" : s
    }

    @ViewBuilder
    private var preview: some View {
        if let draft, !draft.isEmpty {
            // Monocromo: el color es solo para alertas reales.
            Text("Borrador: ").foregroundColor(ArtaColor.text).fontWeight(.semibold) + Text(plainText(draft)).foregroundColor(ArtaColor.muted)
        } else {
            Text(plainText(channel.lastMessagePreview ?? channel.topic ?? ""))
                .foregroundStyle(bold ? ArtaColor.text : ArtaColor.muted)
        }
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
                .overlay(ArtaControlShape().strokeBorder(ArtaColor.lineStrong, lineWidth: 1))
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
            out[range].foregroundColor = ArtaColor.accent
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
                    .foregroundStyle(ArtaColor.accent)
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
                    Picker("Tipo", selection: $mode) {
                        ForEach(Mode.allCases) { Text($0.rawValue).tag($0) }
                    }
                    .pickerStyle(.segmented)
                }
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)
                if mode == .channel {
                    Section {
                        TextField("Nombre del canal", text: $name)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        TextField("Tema (opcional)", text: $topic)
                        Toggle("Privado", isOn: $isPrivate)
                            .tint(ArtaColor.accent)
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
            .tint(ArtaColor.accent)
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
