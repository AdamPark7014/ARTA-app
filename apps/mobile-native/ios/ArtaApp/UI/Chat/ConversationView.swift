import PhotosUI
import QuickLook
import SwiftUI
import UIKit
import UniformTypeIdentifiers

struct ConversationView: View {
    @StateObject private var model: ConversationModel
    @EnvironmentObject private var router: AppRouter
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.artaTabActive) private var tabActive
    @ObservedObject private var presence = PresenceStore.shared
    @ObservedObject private var blocks = ChatBlocks.shared

    @State private var draft = ""
    /// «@Nombre» visible en el borrador → id, para mandar el token `[@Nombre](user:id)`.
    @State private var mentionMap: [String: String] = [:]
    /// «@Etiqueta» visible en el borrador → lo elegido en el selector (contrato §9). Al enviar viaja
    /// lo que siga escrito en el texto.
    @State private var refMap: [String: ChatRef] = [:]
    /// Resultados de `chat/refs/search` para lo que se va escribiendo tras «@».
    @State private var refResults: [ChatRef] = []
    /// «Crear tarea» desde el menú de este mensaje.
    @State private var taskSource: ChatMessage?
    /// «Entregar» desde la tarjeta: la hoja de siempre, con la tarea ya cargada.
    @State private var deliverTask: ArtaTask?
    @State private var editing: ChatMessage?
    @State private var replyingTo: ChatMessage?
    @State private var actionTarget: ChatMessage?
    @State private var confirmDelete: ChatMessage?
    /// Reportar y bloquear (docs/chat-reportar-bloquear.md).
    @State private var reportTarget: ChatMessage?
    @State private var blockTarget: BlockTarget?
    /// Aviso breve arriba de los mensajes («Gracias. Un administrador…»).
    @State private var flash: String?
    @State private var showPins = false
    @State private var pinned: [ChatMessage] = []
    @State private var pinsLoading = false
    /// Se está bajando un documento para abrirlo con Vista Rápida.
    @State private var openingFile = false
    @State private var showPhotos = false
    @State private var photoItems: [PhotosPickerItem] = []
    @State private var showFiles = false
    @State private var showCamera = false
    @State private var gallery: GalleryRequest?
    @State private var videoURL: URL?
    @State private var previewURL: URL?
    @State private var shareURL: URL?
    @StateObject private var recorder = VoiceRecorder()
    @State private var olderAnchor: String?
    @State private var onScreen = false
    @State private var highlighted: String?
    @State private var atBottom = true
    @State private var newBelow = 0
    @State private var draftLoaded = false
    @State private var didInitialScroll = false
    /// Ronda 9 (defecto 19): el día del primer mensaje que se ve, cuando su píldora («Ayer», «Hoy»…) ya subió fuera de la pantalla.
    @State private var stickyDay: Date?
    @FocusState private var composerFocused: Bool

    private static let bottomId = "conversation-bottom"
    private static let unreadId = "unread-divider"
    private static let composerIcon: CGFloat = 30
    /// Lo que se va escribiendo tras «@»: hasta dos palabras, porque las etiquetas llevan espacios.
    private static let mentionTail = #"@([^\s@]{0,30}(?: [^\s@]{0,30})?)$"#

    init(channelId: String, parentId: String?, focusMessageId: String?) {
        _model = StateObject(wrappedValue: ConversationModel(channelId: channelId, parentId: parentId, focusMessageId: focusMessageId))
    }

    private var inThread: Bool { model.parentId != nil }
    private var isDirect: Bool { model.channel?.isDirect ?? false }
    private var isPeerOnline: Bool { presence.isOnline(model.channel?.peer?.id) }

    var body: some View {
        VStack(spacing: 0) {
            content
                .fullScreenCover(item: Binding(get: { videoURL.map(IdentifiedURL.init) }, set: { videoURL = $0?.url })) { item in
                    VideoScreen(url: item.url)
                }
                .sheet(item: $actionTarget) { m in
                    MessageActionsSheet(
                        message: m,
                        myId: model.myId,
                        canThread: !inThread,
                        canEdit: model.canEdit(m),
                        canDelete: model.canDelete(m),
                        canReport: model.canReport(m),
                        canBlock: model.canBlock(m),
                        canCreateTask: model.canCreateTask(m)
                    ) { action in
                        actionTarget = nil
                        if case .react(let emoji) = action {
                            model.react(m, emoji)
                            Haptics.react()
                        } else {
                            // Esperar a que cierre la hoja antes de abrir otra cosa (diálogo, teclado).
                            later(0.35) { perform(action, on: m) }
                        }
                    }
                }
                .overlay(alignment: .top) { flashBanner }
                .animation(.easeInOut(duration: 0.2), value: flash)
                .overlay(alignment: .top) { openingFileBanner }
                .animation(.easeInOut(duration: 0.2), value: openingFile)
                .confirmationDialog(
                    blockTitle,
                    isPresented: Binding(get: { blockTarget != nil }, set: { if !$0 { blockTarget = nil } }),
                    titleVisibility: .visible,
                    presenting: blockTarget
                ) { target in
                    Button("Bloquear", role: .destructive) { confirmBlock(target) }
                    Button("Cancelar", role: .cancel) {}
                } message: { _ in
                    Text("No verás sus mensajes y no podrá escribirte por mensaje directo. Puedes desbloquearlo en Más › Usuarios bloqueados.")
                }
            composerArea
                .fullScreenCover(isPresented: $showCamera) {
                    CameraPicker { result in
                        showCamera = false
                        if let result { sendCamera(result) }
                    }
                    .ignoresSafeArea()
                }
                .sheet(item: Binding(get: { shareURL.map(IdentifiedURL.init) }, set: { shareURL = $0?.url })) { item in
                    ActivityView(items: [item.url])
                        .presentationDetents([.medium, .large])
                }
        }
        // Revisión 05-12-2026 (maqueta aprobada): el papel cálido de la conversación, sobre el que se ven las burbujas blancas
        // de los demás y las verdes mías.
        .background(ArtaColor.chatBackground)
        // Los mensajes que suben no se enciman a la hora ni a las señales.
        .overlay(alignment: .top) { ArtaStatusBarScrim(glow: false, tint: ArtaColor.chatBackground) }
        .navigationBarTitleDisplayMode(.inline)
        // Un solo tono de arriba abajo (ronda 5, 05-12-2026): la barra del chat usa el mismo papel que la conversación.
        .toolbarBackground(ArtaColor.chatBackground, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .toolbar { toolbarContent }
        // Dentro de una conversación, como WhatsApp: sin la barra de pestañas, el campo de mensaje al fondo con aire.
        .toolbar(.hidden, for: .tabBar)
        .onAppear {
            onScreen = true
            model.start()
            model.onVisible(scenePhase == .active)
            loadDraft()
            presence.refresh()
            blocks.refresh()
        }
        .onDisappear {
            onScreen = false
            model.onVisible(false)
            ChatAudioPlayer.shared.stop()
            recorder.cancel()
        }
        .onChange(of: scenePhase) { _, phase in
            if onScreen { model.onVisible(phase == .active && tabActive) }
        }
        // Las pestañas ya no se desmontan (revisión 05-12-2026): una conversación abierta en una pestaña que no se ve no
        // cuenta como leída.
        .onChange(of: tabActive) { _, active in
            if onScreen { model.onVisible(active && scenePhase == .active) }
        }
        .alert("Algo falló", isPresented: Binding(get: { model.error != nil }, set: { if !$0 { model.error = nil } })) {
            Button("Entendido", role: .cancel) { model.error = nil }
        } message: {
            Text(model.error ?? "")
        }
        .confirmationDialog("¿Eliminar este mensaje?", isPresented: Binding(get: { confirmDelete != nil }, set: { if !$0 { confirmDelete = nil } }), titleVisibility: .visible) {
            Button("Eliminar para todos", role: .destructive) {
                if let m = confirmDelete {
                    model.delete(m)
                    Haptics.warning()
                }
                confirmDelete = nil
            }
            Button("Cancelar", role: .cancel) { confirmDelete = nil }
        }
        .sheet(isPresented: $showPins) { pinsSheet }
        .sheet(item: $reportTarget) { m in
            ReportMessageSheet(message: m) {
                show("Gracias. Un administrador lo revisará en menos de 24 horas.")
            }
        }
        .sheet(item: $taskSource) { m in
            CreateTaskFromMessageSheet(
                message: m,
                members: model.channel?.allMembers ?? [],
                eventId: model.channel?.eventId,
                create: { body in try await model.createTask(body, from: m) },
                onDone: { announced in show(announced ? "Tarea creada y avisada en el hilo" : "Tarea creada") }
            )
        }
        .sheet(item: $deliverTask) { task in
            DeliverTaskSheet(task: task) { _ in
                model.requestCards([ChatRefInput(kind: ChatRefKind.task.rawValue, id: task.id)])
                show("Entrega enviada a revisión")
            }
        }
        .fullScreenCover(item: $gallery) { request in
            ImageGallery(request: request)
        }
        .quickLookPreview($previewURL)
        .photosPicker(isPresented: $showPhotos, selection: $photoItems, maxSelectionCount: 10, matching: .any(of: [.images, .videos]))
        .onChange(of: photoItems) { _, items in
            guard !items.isEmpty else { return }
            photoItems = []
            sendPicked(items)
        }
        .fileImporter(isPresented: $showFiles, allowedContentTypes: [.item], allowsMultipleSelection: true) { result in
            switch result {
            case .success(let urls): sendDocuments(urls)
            case .failure(let error): model.error = error.userMessage
            }
        }
    }

    /// Cargando (esqueleto), error con «Reintentar», o la lista (con su estado vacío).
    @ViewBuilder
    private var content: some View {
        if model.loading && model.messages.isEmpty {
            ChatSkeleton()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if let failure = model.loadError, model.messages.isEmpty {
            ChatErrorState(message: failure) { model.retryLoad() }
        } else {
            messageList
        }
    }

    /// La pila de Chats es de `ChatRoute`; desde otra pestaña se abre en Chats.
    private func pushChat(_ route: ChatRoute) {
        if router.tab == .chats {
            router.chatPath.append(route)
        } else {
            router.tab = .chats
            router.chatPath = [.conversation(channelId: model.channelId, focusMessageId: nil), route]
        }
    }

    // MARK: Encabezado

    @ToolbarContentBuilder
    private var toolbarContent: some ToolbarContent {
        ToolbarItem(placement: .principal) {
            if inThread {
                titleBlock
            } else {
                Button { pushChat(.channelInfo(channelId: model.channelId)) } label: { titleBlock }
                    .buttonStyle(.plain)
                    .accessibilityHint("Abre la información de la conversación")
            }
        }
        if !inThread {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button { pushChat(.channelInfo(channelId: model.channelId)) } label: {
                        Label(isDirect ? "Detalles" : "Información del canal", systemImage: "info.circle")
                    }
                    Button {
                        showPins = true
                        pinsLoading = true
                        Task {
                            pinned = await model.pins()
                            pinsLoading = false
                        }
                    } label: { Label("Mensajes fijados", systemImage: "pin") }
                    Button { pushChat(.saved) } label: { Label("Mensajes guardados", systemImage: "bookmark") }
                    if model.channel?.isMuted == true {
                        Button { model.mute(false, hours: nil) } label: { Label("Quitar silencio", systemImage: "bell") }
                    } else {
                        Menu {
                            Button("8 horas") { model.mute(true, hours: 8) }
                            Button("1 semana") { model.mute(true, hours: 24 * 7) }
                            Button("Siempre") { model.mute(true, hours: nil) }
                        } label: { Label("Silenciar", systemImage: "bell.slash") }
                    }
                    // Directo 1:1: bloquear o desbloquear a la otra persona.
                    if let peer = model.directPeer {
                        if blocks.isBlocked(peer.id) {
                            Button { unblockPeer(peer) } label: {
                                Label("Desbloquear", systemImage: "person.crop.circle.badge.checkmark")
                            }
                            .accessibilityIdentifier("chat-header-unblock")
                        } else {
                            Button(role: .destructive) {
                                blockTarget = BlockTarget(id: peer.id, name: peer.fullName)
                            } label: {
                                Label("Bloquear", systemImage: "hand.raised")
                            }
                            .accessibilityIdentifier("chat-header-block")
                        }
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                }
                .tint(ArtaColor.chatInk)
                .accessibilityLabel("Más opciones")
            }
        }
    }

    /// Canal de evento: el evento de título; el artista pasa al subtítulo.
    private var channelName: EventChannelName? {
        guard let ch = model.channel else { return nil }
        return EventChannelName(ch.displayName, isEvent: ch.isEvent && !ch.isDirect && !ch.isGroup)
    }

    private var titleBlock: some View {
        HStack(spacing: 8) {
            if !inThread { headerAvatar }
            VStack(alignment: inThread ? .center : .leading, spacing: 1) {
                Text(inThread ? "Hilo" : (channelName?.title ?? "…"))
                    .font(.headline)
                    .foregroundStyle(ArtaColor.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
                if !subtitle.isEmpty {
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(subtitleColor)
                        .lineLimit(1)
                        .minimumScaleFactor(0.9)
                }
            }
        }
        .frame(maxWidth: 280)
        .contentShape(Rectangle())
    }

    @ViewBuilder
    private var headerAvatar: some View {
        if let ch = model.channel {
            if ch.isGroup {
                let others = ch.allMembers.filter { $0.id != model.myId }.map(\.fullName)
                StackedAvatars(names: others.isEmpty ? groupMemberNames(ch.name) : others, size: 30)
            } else if ch.isDirect {
                Avatar(name: ch.displayName, size: 30)
                    .overlay(alignment: .bottomTrailing) {
                        if isPeerOnline { PresenceDot(online: true, size: 10) }
                    }
            } else {
                // El mismo cuadro de la lista: morado con calendario en un evento, verde azulado con «#» en un canal,
                // naranja con megáfono en anuncios (revisión 05-12-2026: ya no un «#» gris).
                ChannelGlyph(kind: ch.isEvent ? .event : (ch.postingRestricted == true ? .announcement : .channel), size: 34)
            }
        }
    }

    private var subtitleColor: Color {
        if !model.typing.isEmpty { return ArtaColor.chatInk }
        if !inThread && isDirect && isPeerOnline { return ArtaColor.online }
        return ArtaColor.muted
    }

    /// Única indicación de «escribiendo…»: aquí, sin barra que empuje el composer.
    private var subtitle: String {
        if !model.typing.isEmpty {
            return model.typing.count == 1 ? "\(model.typing[0]) está escribiendo…" : "Varios están escribiendo…"
        }
        if inThread { return channelName?.title ?? "" }
        guard let ch = model.channel else { return "" }
        if ch.isDirect { return isPeerOnline ? "en línea" : (ch.peer?.title ?? "Mensaje directo") }
        // «Trío Luna de Plata» en vez de un título cortado; el tema genérico sobra.
        if let context = channelName?.context {
            // «Trío Luna de Plata · 4 personas» (ronda 6, como la maqueta).
            if let n = ch.memberCount, n > 1 { return "\(context) · \(n) personas" }
            return context
        }
        if let topic = ch.topic, !topic.isEmpty { return topic }
        var parts: [String] = []
        if let n = ch.memberCount, n > 0 { parts.append(n == 1 ? "1 miembro" : "\(n) miembros") }
        if ch.isMuted { parts.append("silenciado") }
        return parts.joined(separator: " · ")
    }

    // MARK: Mensajes

    private enum RowKind {
        case day(Date)
        case unread
        case message(ChatMessage, showAuthor: Bool, seen: String?)
        case threadDivider(Int)
    }

    private struct Row: Identifiable {
        let id: String
        let kind: RowKind
    }

    private var rows: [Row] {
        var out: [Row] = []
        var lastDay: Date?
        var prev: ChatMessage?
        let me = model.myId
        let lastMine = model.messages.last(where: { $0.author.id == me && !$0.pending && !$0.failed && !$0.isDeleted && !$0.isSystem })?.id
        for (index, m) in model.messages.enumerated() {
            if let day = dayKey(m.createdAt), day != lastDay {
                out.append(Row(id: "day-\(Int(day.timeIntervalSince1970))", kind: .day(day)))
                lastDay = day
                prev = nil
            }
            if m.id == model.unreadMarkerId {
                out.append(Row(id: Self.unreadId, kind: .unread))
                prev = nil
            }
            var grouped = false
            if let p = prev, p.author.id == m.author.id, !p.isSystem, m.replyTo == nil,
               let a = parseDate(p.createdAt), let b = parseDate(m.createdAt), b.timeIntervalSince(a) < 300 {
                grouped = true
            }
            let seen = m.id == lastMine ? model.seenLabel(m) : nil
            out.append(Row(id: m.id, kind: .message(m, showAuthor: !grouped, seen: seen)))
            // Solo si la raíz sigue en la lista (puede salir si se bloqueó a quien la escribió).
            if inThread && index == 0 && m.id == model.parentId {
                out.append(Row(id: "thread-divider", kind: .threadDivider(model.messages.count - 1)))
                prev = nil
            } else {
                prev = m
            }
        }
        return out
    }

    private var messageList: some View {
        GeometryReader { geo in
            let maxBubble = max(200, geo.size.width * 0.78)
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 2) {
                        if model.hasMore {
                            ProgressView()
                                .tint(ArtaColor.chatInk)
                                .padding(12)
                                .onAppear {
                                    olderAnchor = model.messages.first?.id
                                    model.loadOlder()
                                }
                        }
                        ForEach(rows) { row in
                            rowView(row, maxBubble: maxBubble)
                                .background(rowFrameReader(row.id))
                                .id(row.id)
                        }
                        if model.hasNewer {
                            ProgressView()
                                .tint(ArtaColor.chatInk)
                                .padding(12)
                                .onAppear { model.loadNewer() }
                        }
                        Color.clear
                            .frame(height: 1)
                            .id(Self.bottomId)
                            .onAppear {
                                atBottom = true
                                newBelow = 0
                            }
                            .onDisappear { atBottom = false }
                    }
                    .padding(.horizontal, 10)
                    // Ronda 11 (defecto 1): la lista va anclada abajo; reservar sitio arriba no mueve nada cuando el contenido ya desborda
                    // (`contentMargins` no sirve aquí). Lo que sube la fila de día «Ayer» a la vista, en su lugar natural y sin píldora
                    // flotante encima de la primera burbuja, es quitar altura de lo de abajo: 2 pt al pie (antes 14; el campo de mensaje
                    // trae 8 pt propios), 6 pt en lugar de 8 pt en las filas de día y de «Mensajes nuevos» y 5 pt en lugar de 6 pt
                    // entre grupos. En `08-chat-evento` (medido en R10: primera burbuja a 13 pt del borde) suman ≈ 25 pt: la burbuja
                    // queda a ≈ 38 pt y la fila de día cabe entera (34 pt) sobre ella. Si el contenido crece, la píldora fija
                    // vuelve a salir, ahora de 3 a 25 pt.
                    .padding(.top, 8)
                    .padding(.bottom, 2)
                }
                .coordinateSpace(name: Self.listSpace)
                .onPreferenceChange(ChatRowFramesKey.self) { updateStickyDay($0) }
                .overlay(alignment: .top) { stickyDayPill }
                .defaultScrollAnchor(.bottom)
                // `.interactively` + el ancla abajo colgaba la app al arrastrar la conversación con el
                // teclado abierto (el teclado sigue al dedo, el ancla corrige el desplazamiento, y así
                // sin fin; iOS 26, corrida 37651715359). Al empezar a desplazar se baja de una vez.
                .scrollDismissesKeyboard(.immediately)
                .overlay {
                    if model.messages.isEmpty && !model.loading && model.loadError == nil {
                        EmptyState(icon: "hand.wave", title: "Aún no hay mensajes", message: "Escribe el primero.")
                    }
                }
                .overlay(alignment: .bottomTrailing) {
                    jumpButton(proxy).animation(.easeOut(duration: 0.2), value: atBottom)
                }
                .onChange(of: model.messages.last?.id) { _, id in
                    guard id != nil, let last = model.messages.last else { return }
                    if atBottom || last.author.id == model.myId {
                        withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo(Self.bottomId, anchor: .bottom) }
                    } else if !model.hasNewer {
                        newBelow += 1
                    }
                }
                .onChange(of: model.loadingOlder) { was, now in
                    if was && !now, let anchor = olderAnchor { proxy.scrollTo(anchor, anchor: .top) }
                }
                .onChange(of: model.loading) { _, loading in
                    guard !loading, !didInitialScroll else { return }
                    didInitialScroll = true
                    guard model.unreadMarkerId != nil, model.jumpRequest == nil else { return }
                    let unread = model.unreadAtOpen
                    later(0.15) {
                        proxy.scrollTo(Self.unreadId, anchor: .top)
                        newBelow = unread
                    }
                }
                .onChange(of: model.jumpRequest) { _, request in
                    guard let request else { return }
                    model.jumpRequest = nil
                    highlighted = request.id
                    later(0.15) {
                        withAnimation { proxy.scrollTo(request.id, anchor: .center) }
                    }
                    later(2.5) {
                        withAnimation { if highlighted == request.id { highlighted = nil } }
                    }
                }
                .onChange(of: router.chatJump) { _, jump in
                    guard let jump, jump.channelId == model.channelId, !inThread else { return }
                    router.chatJump = nil
                    model.jump(to: jump.messageId)
                }
            }
        }
    }

    // MARK: Día pegajoso (ronda 9, defecto 19)

    private static let listSpace = "conversation-list"
    /// Separación entre el borde de arriba de la lista y la píldora fija; con su alto (≈ 22 pt) ocupa de 3 a 25 pt.
    private static let stickyPillTop: CGFloat = 3

    /// Mide dónde está cada fila de la lista (sin cambiar su tamaño).
    private func rowFrameReader(_ id: String) -> some View {
        GeometryReader { proxy in
            let frame = proxy.frame(in: .named(Self.listSpace))
            Color.clear.preference(key: ChatRowFramesKey.self, value: [id: ChatRowFrame(minY: frame.minY, maxY: frame.maxY)])
        }
    }

    /// La lista va anclada abajo: el primer grupo de mensajes arranca fuera de la pantalla y su píldora de día («Ayer») no se
    /// ve (en `03-chat-evento` los mensajes de las 14:08 salían sin día). Si el primer mensaje visible es de un día cuya píldora
    /// ya no está a la vista, ese día queda fijo arriba, como en WhatsApp.
    private func updateStickyDay(_ frames: [String: ChatRowFrame]) {
        var top: (minY: CGFloat, day: Date)?
        for row in rows {
            guard case .message(let m, _, _) = row.kind, let frame = frames[row.id], frame.maxY > 36,
                  let day = dayKey(m.createdAt) else { continue }
            if let current = top, current.minY <= frame.minY { continue }
            top = (frame.minY, day)
        }
        var wanted: Date?
        if let top {
            let header = frames["day-\(Int(top.day.timeIntervalSince1970))"]
            let headerVisible = header.map { $0.minY >= -2 && $0.maxY > 0 } ?? false
            wanted = headerVisible ? nil : top.day
        }
        if stickyDay != wanted { stickyDay = wanted }
    }

    @ViewBuilder
    private var stickyDayPill: some View {
        if let day = stickyDay {
            Text(dayLabel(day))
                .font(.caption.weight(.medium))
                .foregroundStyle(ArtaColor.muted)
                .padding(.horizontal, 10)
                .padding(.vertical, 4)
                .background(ArtaControlShape().fill(ArtaColor.surface))
                .overlay(ArtaControlShape().strokeBorder(ArtaColor.line, lineWidth: 1))
                .padding(.top, Self.stickyPillTop)
                .allowsHitTesting(false)
                // Ronda 11: VoiceOver oye de qué día es el primer mensaje que se ve (la fila real de día ya salió de la pantalla).
                .accessibilityAddTraits(.isHeader)
        }
    }

    // DispatchQueue.main.asyncAfter recibe un closure @Sendable en el SDK de iOS 18;
    // un Task en el MainActor evita avisos de aislamiento al tocar estado de la vista.
    private func later(_ seconds: Double, _ work: @escaping @MainActor () -> Void) {
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
            work()
        }
    }

    /// «↓» para volver abajo; con mensajes nuevos debajo, «↓ N nuevos».
    @ViewBuilder
    private func jumpButton(_ proxy: ScrollViewProxy) -> some View {
        if !atBottom || model.hasNewer {
            Button {
                newBelow = 0
                if model.hasNewer {
                    Task {
                        await model.loadLatest()
                        try? await Task.sleep(nanoseconds: 150_000_000)
                        proxy.scrollTo(Self.bottomId, anchor: .bottom)
                    }
                } else {
                    withAnimation(.easeOut(duration: 0.25)) { proxy.scrollTo(Self.bottomId, anchor: .bottom) }
                }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "arrow.down")
                    if newBelow > 0 { Text(newBelow == 1 ? "1 nuevo" : "\(newBelow) nuevos") }
                }
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(newBelow > 0 ? ArtaColor.chatOnFill : ArtaColor.text)
                .padding(.horizontal, newBelow > 0 ? 14 : 12)
                .padding(.vertical, 10)
                .background(ArtaControlShape().fill(newBelow > 0 ? ArtaColor.chatFill : AnyShapeStyle(ArtaColor.surface2)))
                .shadow(color: ArtaTheme.isLight ? Color(hex: 0x0C0C0D, opacity: 0.12) : .black.opacity(0.5), radius: 8, y: 3)
            }
            .buttonStyle(.plain)
            .padding(14)
            .transition(.scale.combined(with: .opacity))
            .accessibilityLabel(newBelow > 0 ? "Ir a los \(newBelow) mensajes nuevos" : "Ir al final")
        }
    }

    @ViewBuilder
    private func rowView(_ row: Row, maxBubble: CGFloat) -> some View {
        switch row.kind {
        case .day(let day):
            Text(dayLabel(day))
                .font(.caption.weight(.medium))
                .foregroundStyle(ArtaColor.muted)
                .padding(.horizontal, 10)
                .padding(.vertical, 4)
                .background(ArtaControlShape().fill(ArtaColor.surface))
                .overlay(ArtaControlShape().strokeBorder(ArtaColor.line, lineWidth: 1))
                .padding(.vertical, 6)
        case .unread:
            HStack(spacing: 8) {
                Rectangle().fill(ArtaColor.chatInk.opacity(0.35)).frame(height: 1)
                Text("Mensajes nuevos")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(ArtaColor.chatInk)
                    .fixedSize()
                Rectangle().fill(ArtaColor.chatInk.opacity(0.35)).frame(height: 1)
            }
            .padding(.vertical, 6)
        case .threadDivider(let count):
            HStack {
                Rectangle().fill(ArtaColor.line).frame(height: 1)
                Text(count == 1 ? "1 respuesta" : "\(count) respuestas")
                    .font(.caption)
                    .foregroundStyle(ArtaColor.muted)
                    .fixedSize()
                Rectangle().fill(ArtaColor.line).frame(height: 1)
            }
            .padding(.vertical, 8)
        case let .message(m, showAuthor, seen):
            if m.isSystem {
                Text(plainText(m.text))
                    .font(.caption)
                    .foregroundStyle(ArtaColor.muted)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 6)
            } else {
                let interactive = !m.pending && !m.failed && !m.isDeleted
                MessageBubble(
                    message: m,
                    mine: m.author.id == model.myId,
                    showAuthor: showAuthor,
                    showName: !isDirect,
                    read: m.author.id == model.myId && model.readers(m) > 0,
                    seenLabel: seen,
                    highlighted: highlighted == m.id,
                    showReplies: !inThread,
                    myId: model.myId,
                    maxWidth: maxBubble,
                    refs: model.refs(for: m),
                    refBusy: model.refBusy,
                    onReact: { emoji in
                        model.react(m, emoji)
                        Haptics.react()
                    },
                    onMoreReactions: { openActions(m) },
                    onThread: { pushChat(.thread(channelId: model.channelId, rootId: m.id)) },
                    onRetry: { model.retry(m) },
                    onDiscard: { model.discard(m) },
                    onImage: { openImage($0) },
                    onVideo: { videoURL = $0 },
                    onFile: { openFile($0) },
                    onQuote: { model.jump(to: $0) },
                    onRefAction: { ref, action in runRefAction(ref, action) }
                )
                .padding(.top, showAuthor ? 5 : 0)
                .modifier(SwipeToReply(enabled: interactive) { startReply(m) })
                .simultaneousGesture(
                    LongPressGesture(minimumDuration: 0.4).onEnded { _ in openActions(m) },
                    including: m.pending ? .subviews : .all
                )
                .accessibilityAction(named: "Acciones del mensaje") { openActions(m) }
                .accessibilityAction(named: "Responder citando") { if interactive { startReply(m) } }
            }
        }
    }

    private func openActions(_ m: ChatMessage) {
        Haptics.longPress()
        actionTarget = m
    }

    /// Botones de la tarjeta (contrato §9). Solo tareas: el dinero y las firmas se ven en su pantalla.
    private func runRefAction(_ ref: ChatRef, _ action: ChatRefAction) {
        Haptics.tap()
        Task { await performRefAction(ref, action) }
    }

    private func performRefAction(_ ref: ChatRef, _ action: ChatRefAction) async {
        switch action {
        case .deliver:
            if let task = await model.taskToDeliver(ref) { deliverTask = task }
        case .complete:
            if await model.completeTask(ref) {
                Haptics.success()
                show("Tarea hecha")
            }
        case .approve:
            if await model.approveTask(ref) {
                Haptics.success()
                show("Entrega aprobada")
            }
        }
    }

    private func perform(_ action: MessageAction, on m: ChatMessage) {
        switch action {
        case .react(let emoji):
            model.react(m, emoji)
            Haptics.react()
        case .reply:
            startReply(m)
        case .thread:
            pushChat(.thread(channelId: model.channelId, rootId: m.id))
        case .copy:
            UIPasteboard.general.string = plainText(m.text)
            Haptics.success()
            show("Texto copiado")
        case .save:
            model.toggleSave(m)
        case .pin:
            model.togglePin(m)
        case .share:
            if let a = m.attachment { share(a) }
        case .edit:
            startEditing(m)
        case .delete:
            confirmDelete = m
        case .report:
            reportTarget = m
        case .block:
            blockTarget = BlockTarget(id: m.author.id, name: m.author.fullName)
        case .createTask:
            taskSource = m
        }
    }

    // MARK: Reportar y bloquear (docs/chat-reportar-bloquear.md)

    private var blockTitle: String {
        guard let target = blockTarget else { return "¿Bloquear?" }
        return "¿Bloquear a \(target.displayName)?"
    }

    /// Sus mensajes desaparecen de esta pantalla en cuanto el API confirma (`ChatBlocks.ids`).
    private func confirmBlock(_ target: BlockTarget) {
        Task {
            if await model.block(target.id, name: target.name) {
                Haptics.success()
                show("Bloqueaste a \(target.displayName)")
            }
        }
    }

    private func unblockPeer(_ peer: ChatPeer) {
        Task {
            if await model.unblock(peer.id) {
                Haptics.success()
                show("Desbloqueaste a \(peer.fullName)")
            }
        }
    }

    private func show(_ text: String) {
        flash = text
        later(3) {
            if flash == text { flash = nil }
        }
    }

    @ViewBuilder
    private var flashBanner: some View {
        if let flash {
            Text(flash)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(ArtaColor.chatOnFill)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(RoundedRectangle(cornerRadius: ArtaRadius.inner, style: .continuous).fill(ArtaColor.chatFill))
                .shadow(color: ArtaTheme.isLight ? Color(hex: 0x0C0C0D, opacity: 0.18) : .black.opacity(0.55), radius: 10, y: 5)
                .padding(.horizontal, 16)
                .padding(.top, 10)
                .transition(.move(edge: .top).combined(with: .opacity))
                .onTapGesture { self.flash = nil }
                .accessibilityIdentifier("chat-flash")
        }
    }

    /// Vista Rápida tarda lo que tarde en bajar el archivo: que se note que ya va.
    @ViewBuilder
    private var openingFileBanner: some View {
        if openingFile {
            HStack(spacing: ArtaSpace.s) {
                ProgressView().tint(ArtaColor.tertiary)
                Text("Abriendo archivo…")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(ArtaColor.text)
            }
            .padding(.horizontal, ArtaSpace.l)
            .padding(.vertical, ArtaSpace.s)
            .background(ArtaControlShape().fill(ArtaColor.surface))
            .overlay(ArtaControlShape().strokeBorder(ArtaColor.lineStrong, lineWidth: 1))
            .padding(.top, 10)
            .transition(.opacity)
        }
    }

    private func openImage(_ url: URL) {
        let urls = model.messages.compactMap { m -> URL? in
            guard !m.isDeleted, let a = m.attachment, a.isImage else { return nil }
            return ApiConfig.resolve(a.url)
        }
        let list = urls.contains(url) ? urls : [url]
        gallery = GalleryRequest(urls: list, start: list.firstIndex(of: url) ?? 0)
    }

    // MARK: Redactar

    private var mentionQuery: String? {
        guard let range = draft.range(of: #"(^|\s)"# + Self.mentionTail, options: .regularExpression) else { return nil }
        let match = draft[range]
        guard let at = match.firstIndex(of: "@") else { return nil }
        let query = String(match[match.index(after: at)...])
        // Lo recién elegido («@Luces ») ya no es una búsqueda, aunque le sigas escribiendo.
        let known = Array(mentionMap.keys) + Array(refMap.keys)
        if known.contains(where: { query == $0 || query.hasPrefix($0 + " ") }) { return nil }
        return query
    }

    /// Selector del «@»: las personas y, abajo, lo que se puede arrobar, agrupado por tipo.
    @ViewBuilder
    private func mentionPicker(_ query: String) -> some View {
        let people = model.mentionCandidates(query)
        let groups = ChatRefKind.allCases.compactMap { kind -> RefGroup? in
            let items = refResults.filter { $0.kind == kind.rawValue }
            return items.isEmpty ? nil : RefGroup(kind: kind, items: items)
        }
        // El alto de lo que hay, para no tapar la conversación con una lista de una sola fila.
        let peopleHeight = CGFloat(people.count) * 44
        let refsHeight = groups.reduce(CGFloat(0)) { $0 + 32 + CGFloat($1.items.count) * 52 }
        if !people.isEmpty || !groups.isEmpty {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(people) { person in
                        Button { insertMention(person) } label: {
                            HStack(spacing: 10) {
                                Avatar(name: person.fullName, size: 28)
                                    .overlay(alignment: .bottomTrailing) {
                                        if presence.isOnline(person.id) { PresenceDot(online: true, size: 9) }
                                    }
                                Text(person.fullName).foregroundStyle(ArtaColor.text)
                                Spacer()
                            }
                            .padding(.horizontal, 14)
                            .padding(.vertical, 8)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                    ForEach(groups) { group in
                        CapLabel(group.kind.title)
                            .padding(.horizontal, 14)
                            .padding(.top, ArtaSpace.m)
                            .padding(.bottom, ArtaSpace.xs)
                        ForEach(group.items, id: \.key) { ref in
                            refPickerRow(ref)
                        }
                    }
                }
            }
            .frame(maxHeight: min(240, peopleHeight + refsHeight))
        }
    }

    private func refPickerRow(_ ref: ChatRef) -> some View {
        Button { insertRef(ref) } label: {
            HStack(spacing: 10) {
                Image(systemName: ref.symbol)
                    .font(.system(size: 15, weight: .regular))
                    .foregroundStyle(ArtaColor.tertiary)
                    .frame(width: 28, height: 28)
                VStack(alignment: .leading, spacing: 1) {
                    Text(ref.displayTitle)
                        .foregroundStyle(ArtaColor.text)
                        .lineLimit(1)
                    if !ref.detailLine.isEmpty {
                        Text(ref.detailLine)
                            .font(.caption)
                            .foregroundStyle(ArtaColor.muted)
                            .lineLimit(1)
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    /// Espera a que se deje de teclear; lo anterior se queda en pantalla mientras llega lo nuevo.
    private func searchRefs(_ query: String?) async {
        guard let query else {
            refResults = []
            return
        }
        try? await Task.sleep(nanoseconds: 180_000_000)
        if Task.isCancelled { return }
        let results = await model.searchRefs(query)
        if Task.isCancelled { return }
        refResults = results
    }

    @ViewBuilder
    private var composerArea: some View {
        if let ch = model.channel, !ch.mayPost {
            Text("Solo dirección publica en este canal.")
                .font(.footnote)
                .foregroundStyle(ArtaColor.muted)
                .frame(maxWidth: .infinity)
                .padding(14)
                .background(ArtaColor.chatBackground)
        } else {
            VStack(spacing: 0) {
                if let q = mentionQuery {
                    mentionPicker(q)
                }
                if let editing {
                    contextBar(
                        icon: "pencil",
                        title: "Editando mensaje",
                        detail: plainText(editing.text),
                        cancelLabel: "Cancelar edición",
                        onCancel: cancelEditing
                    )
                } else if let reply = replyingTo {
                    contextBar(
                        icon: "arrowshape.turn.up.left.fill",
                        title: "Respondiendo a \(reply.author.fullName)",
                        detail: replyExcerpt(reply),
                        cancelLabel: "Cancelar respuesta",
                        onCancel: { replyingTo = nil }
                    )
                }
                if let upload = model.upload { UploadBar(progress: upload) }
                if draft.count > chatMessageLimit - 500 {
                    Text("\(draft.count) / \(chatMessageLimit)")
                        .font(.caption2.monospacedDigit())
                        .foregroundStyle(draft.count >= chatMessageLimit ? ArtaColor.danger : ArtaColor.muted)
                        .frame(maxWidth: .infinity, alignment: .trailing)
                        .padding(.horizontal, 16)
                        .padding(.top, 4)
                }
                if recorder.isRecording {
                    RecordingBar(recorder: recorder, onCancel: { recorder.cancel() }, onSend: finishRecording)
                } else {
                    composerRow
                }
            }
            .background(ArtaColor.chatBackground)
            .task(id: mentionQuery) { await searchRefs(mentionQuery) }
        }
    }

    private func contextBar(icon: String, title: String, detail: String, cancelLabel: String, onCancel: @escaping () -> Void) -> some View {
        HStack(spacing: 10) {
            Image(systemName: icon)
                .font(.system(size: 15))
                .foregroundStyle(ArtaColor.chatInk)
                .frame(width: 22)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.caption.weight(.semibold)).foregroundStyle(ArtaColor.chatInk).lineLimit(1)
                Text(detail).font(.caption).foregroundStyle(ArtaColor.muted).lineLimit(1)
            }
            Spacer()
            Button(action: onCancel) {
                Image(systemName: "xmark.circle.fill")
                    .font(.system(size: 20))
                    .foregroundStyle(ArtaColor.muted)
                    .artaHitArea(dx: ArtaSpace.m, dy: ArtaSpace.m)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(cancelLabel)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .overlay(alignment: .leading) { Rectangle().fill(ArtaColor.chatInk).frame(width: 3) }
    }

    private func replyExcerpt(_ m: ChatMessage) -> String {
        if !m.text.isEmpty { return plainText(m.text) }
        return m.attachment?.name ?? "Adjunto"
    }

    private var draftIsEmpty: Bool { draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    /// Revisión 05-12-2026 (maqueta aprobada): campo redondo con el clip adentro y, aparte, el botón redondo de micrófono
    /// (o enviar) en el color del Chat. El clip abre el mismo menú de adjuntos de siempre.
    private var composerRow: some View {
        let chat = ModuleTint.style(tab: .chats)
        return HStack(alignment: .bottom, spacing: 8) {
            HStack(alignment: .bottom, spacing: 8) {
                if editing == nil {
                    // Se puede seguir adjuntando mientras sube lo anterior: entra a la cola.
                    Menu {
                        if CameraPicker.isAvailable {
                            Button { showCamera = true } label: { Label("Cámara", systemImage: "camera") }
                        }
                        Button { showPhotos = true } label: { Label("Fotos y videos", systemImage: "photo.on.rectangle") }
                        Button { showFiles = true } label: { Label("Documento", systemImage: "doc") }
                    } label: {
                        Image(systemName: "paperclip")
                            .font(.system(size: 20, weight: .regular))
                            .foregroundStyle(model.uploading ? chat.ink : ArtaColor.tertiary)
                            .frame(width: 30, height: 32)
                            // 44 pt para el dedo sin agrandar la barra.
                            .artaHitArea(dx: ArtaSpace.xs, dy: ArtaSpace.s)
                    }
                    .accessibilityLabel("Adjuntar")
                }
                // El texto de ayuda en el gris terciario (≥ 4.5:1 sobre el campo blanco), no el del sistema.
                TextField(
                    "",
                    text: $draft,
                    prompt: Text(inThread ? "Responder en el hilo" : "Mensaje").foregroundColor(ArtaColor.tertiary),
                    axis: .vertical
                )
                    .lineLimit(1...6)
                    .focused($composerFocused)
                    .padding(.vertical, 8)
                    .foregroundStyle(ArtaColor.text)
                    .tint(chat.ink)
                    .onChange(of: draft) { _, value in onDraftChange(value) }
            }
            .padding(.leading, editing == nil ? 10 : 16)
            .padding(.trailing, 14)
            .frame(minHeight: 44)
            .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(ArtaColor.surface))
            .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(ArtaColor.lineStrong, lineWidth: 1))
            if editing == nil && draftIsEmpty {
                Button(action: startRecording) {
                    Image(systemName: "mic.fill")
                        .font(.system(size: 19, weight: .semibold))
                        .foregroundStyle(chat.onFill)
                        .frame(width: 44, height: 44)
                        .background(Circle().fill(chat.fill))
                }
                .buttonStyle(ArtaPressStyle(scale: 0.94))
                .accessibilityLabel("Grabar nota de voz")
            } else {
                Button(action: submit) {
                    Image(systemName: editing == nil ? "arrow.up" : "checkmark")
                        .font(.system(size: 19, weight: .bold))
                        .foregroundStyle(draftIsEmpty ? ArtaColor.tertiary : chat.onFill)
                        .frame(width: 44, height: 44)
                        .background(Circle().fill(draftIsEmpty ? ArtaColor.surface2 : chat.fill))
                }
                .buttonStyle(ArtaPressStyle(scale: 0.94))
                .disabled(draftIsEmpty)
                .accessibilityLabel(editing == nil ? "Enviar" : "Guardar")
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
    }

    private func onDraftChange(_ value: String) {
        if value.count > chatMessageLimit {
            draft = String(value.prefix(chatMessageLimit))
            return
        }
        if !value.isEmpty && editing == nil { model.onTyping() }
        if editing == nil && draftLoaded {
            ChatDrafts.save(resolvedDraft(), channelId: model.channelId, parentId: model.parentId)
            ChatDrafts.saveRefs(draftRefs(), channelId: model.channelId, parentId: model.parentId)
        }
    }

    private func loadDraft() {
        guard !draftLoaded else { return }
        restoreSavedDraft()
        draftLoaded = true
    }

    private func restoreSavedDraft() {
        let saved = ChatDrafts.load(channelId: model.channelId, parentId: model.parentId)
        guard !saved.isEmpty else { return }
        setDraft(fromTokens: saved)
        refMap = refsByLabel(ChatDrafts.loadRefs(channelId: model.channelId, parentId: model.parentId))
    }

    /// Texto con tokens `[@Nombre](user:id)` → borrador visible con «@Nombre» y su mapa de ids.
    private func setDraft(fromTokens text: String) {
        var map: [String: String] = [:]
        if let regex = try? NSRegularExpression(pattern: #"\[@([^\]]{1,80})\]\(user:([\w-]{1,64})\)"#) {
            let ns = text as NSString
            for match in regex.matches(in: text, range: NSRange(location: 0, length: ns.length)) {
                map[ns.substring(with: match.range(at: 1))] = ns.substring(with: match.range(at: 2))
            }
        }
        mentionMap = map
        draft = plainText(text)
    }

    private func insertMention(_ person: ChannelMember) {
        guard let range = draft.range(of: Self.mentionTail, options: .regularExpression) else { return }
        // Antes de tocar el texto: `onDraftChange` ya debe saber que esto es una mención.
        mentionMap[person.fullName] = person.id
        draft.replaceSubrange(range, with: "@\(person.fullName) ")
    }

    private func insertRef(_ ref: ChatRef) {
        guard let range = draft.range(of: Self.mentionTail, options: .regularExpression) else { return }
        Haptics.selection()
        refMap[ref.label] = ref
        draft.replaceSubrange(range, with: "@\(ref.label) ")
    }

    private func refsByLabel(_ refs: [ChatRef]) -> [String: ChatRef] {
        var map: [String: ChatRef] = [:]
        for ref in refs where !ref.label.isEmpty { map[ref.label] = ref }
        return map
    }

    /// Lo elegido que sigue escrito en el texto, en el orden en que aparece y con el tope del API.
    private func draftRefs() -> [ChatRef] {
        let found = refMap.compactMap { label, ref -> (offset: Int, ref: ChatRef)? in
            guard let range = draft.range(of: "@" + label) else { return nil }
            return (offset: draft.distance(from: draft.startIndex, to: range.lowerBound), ref: ref)
        }
        return found
            .sorted { $0.offset < $1.offset }
            .prefix(chatRefsPerMessage)
            .map { $0.ref }
    }

    /// Borrador con «@Nombre» convertidos al token que entiende el API.
    private func resolvedDraft() -> String {
        var text = draft
        for (name, id) in mentionMap.sorted(by: { $0.key.count > $1.key.count }) {
            text = text.replacingOccurrences(of: "@\(name)", with: mentionToken(name: name, userId: id))
        }
        return text
    }

    private func takeDraft() -> String {
        let text = resolvedDraft()
        draft = ""
        mentionMap = [:]
        refMap = [:]
        ChatDrafts.save("", channelId: model.channelId, parentId: model.parentId)
        ChatDrafts.saveRefs([], channelId: model.channelId, parentId: model.parentId)
        return text
    }

    private func takeReply() -> ChatMessage? {
        let reply = replyingTo
        replyingTo = nil
        return reply
    }

    private func submit() {
        if let editing {
            // Sin nada ligado ni elegido no se manda `refs`: el API viejo no lo conoce.
            model.edit(editing, resolvedDraft(), refs: refMap.isEmpty ? nil : draftRefs())
            cancelEditing()
            return
        }
        let reply = takeReply()
        let refs = draftRefs()
        model.send(takeDraft(), replyTo: reply, refs: refs)
        Haptics.send()
    }

    private func startReply(_ m: ChatMessage) {
        if editing != nil { cancelEditing() }
        replyingTo = m
        composerFocused = true
    }

    private func startEditing(_ m: ChatMessage) {
        replyingTo = nil
        editing = m
        setDraft(fromTokens: m.text)
        refMap = refsByLabel(model.refs(for: m))
        composerFocused = true
    }

    /// Al salir de la edición vuelve el borrador que había (no se guardó mientras se editaba).
    private func cancelEditing() {
        editing = nil
        draft = ""
        mentionMap = [:]
        refMap = [:]
        restoreSavedDraft()
    }

    // MARK: Adjuntos

    /// Varias fotos y videos de la galería: cada uno en su mensaje.
    private func sendPicked(_ items: [PhotosPickerItem]) {
        let jobs: [@Sendable () async throws -> PreparedUpload] = items.map { item in
            let isVideo = item.supportedContentTypes.contains { $0.conforms(to: .movie) }
            return { @Sendable in
                if isVideo {
                    guard let movie = try await item.loadTransferable(type: PickedMovie.self) else {
                        throw MediaError("No se pudo leer el video")
                    }
                    return try await MediaPrep.video(at: movie.url, ownsSource: true)
                }
                guard let data = try await item.loadTransferable(type: Data.self) else {
                    throw MediaError("No se pudo leer la foto")
                }
                return try await MediaPrep.photo(data: data)
            }
        }
        let reply = takeReply()
        let refs = draftRefs()
        model.sendFiles(jobs, caption: takeDraft(), replyTo: reply, refs: refs)
    }

    private func sendDocuments(_ urls: [URL]) {
        let jobs: [@Sendable () async throws -> PreparedUpload] = urls.map { url in
            { @Sendable in try await MediaPrep.document(at: url) }
        }
        let reply = takeReply()
        let refs = draftRefs()
        model.sendFiles(jobs, caption: takeDraft(), replyTo: reply, refs: refs)
    }

    private func sendCamera(_ result: CameraPicker.Result) {
        let job: @Sendable () async throws -> PreparedUpload
        switch result {
        case .photo(let image):
            job = { @Sendable in try await MediaPrep.photo(image: image) }
        case .video(let url):
            job = { @Sendable in try await MediaPrep.video(at: url, ownsSource: true) }
        }
        let reply = takeReply()
        let refs = draftRefs()
        model.sendFiles([job], caption: takeDraft(), replyTo: reply, refs: refs)
    }

    private func startRecording() {
        Haptics.tap()
        Task {
            do {
                try await recorder.start()
            } catch {
                model.error = error.userMessage
            }
        }
    }

    private func finishRecording() {
        guard let url = recorder.stop() else {
            model.error = "Mantén la grabación al menos un segundo."
            return
        }
        let reply = takeReply()
        model.sendFiles([{ @Sendable in MediaPrep.voice(url) }], caption: "", replyTo: reply)
        Haptics.send()
    }

    private func share(_ attachment: ChatAttachment) {
        guard let url = ApiConfig.resolve(attachment.url) else { return }
        Task {
            do {
                shareURL = try await ApiClient.shared.download(url, suggestedName: attachment.name)
            } catch {
                model.error = error.userMessage
            }
        }
    }

    private func openFile(_ attachment: ChatAttachment) {
        guard let url = ApiConfig.resolve(attachment.url), !openingFile else { return }
        openingFile = true
        Task {
            do {
                previewURL = try await ApiClient.shared.download(url, suggestedName: attachment.name)
            } catch {
                model.error = error.userMessage
            }
            openingFile = false
        }
    }

    // MARK: Fijados

    private var pinsSheet: some View {
        NavigationStack {
            List(pinned) { m in
                Button {
                    showPins = false
                    model.jump(to: m.id)
                } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(m.author.fullName).font(.subheadline.weight(.semibold)).foregroundStyle(ArtaColor.chatInk)
                            Spacer()
                            Text(relativeTime(m.createdAt)).font(.caption).foregroundStyle(ArtaColor.muted)
                        }
                        Text(plainText(m.text.isEmpty ? (m.attachment?.name ?? "Adjunto") : m.text))
                            .font(.subheadline)
                            .foregroundStyle(ArtaColor.text)
                            .lineLimit(3)
                    }
                }
                .listRowBackground(ArtaColor.bgElev)
            }
            .scrollContentBackground(.hidden)
            .background(ArtaColor.bg)
            .overlay {
                if pinsLoading {
                    ProgressView().tint(ArtaColor.tertiary)
                } else if pinned.isEmpty {
                    EmptyState(icon: "pin", title: "Nada fijado", message: "Mantén presionado un mensaje para fijarlo.")
                }
            }
            .navigationTitle("Fijados")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Listo") { showPins = false } } }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }
}

// MARK: - Selector

/// Resultados del «@» de un tipo, en el orden de `ChatRefKind`.
private struct RefGroup: Identifiable {
    let kind: ChatRefKind
    let items: [ChatRef]

    var id: String { kind.rawValue }
}

// MARK: - Bloquear

/// A quién se va a bloquear (menú de un mensaje o encabezado de un directo).
private struct BlockTarget: Identifiable, Equatable {
    let id: String
    let name: String

    var displayName: String {
        let n = name.trimmingCharacters(in: .whitespacesAndNewlines)
        return n.isEmpty ? "esta persona" : n
    }
}

// MARK: - Deslizar para responder

/// Arrastrar la burbuja hacia la derecha responde citando (como WhatsApp/Slack móvil).
private struct SwipeToReply: ViewModifier {
    let enabled: Bool
    var onReply: () -> Void
    @State private var dx: CGFloat = 0
    @State private var armed = false

    private static let threshold: CGFloat = 60

    func body(content: Content) -> some View {
        content
            .offset(x: dx)
            .background(alignment: .leading) {
                Image(systemName: "arrowshape.turn.up.left.fill")
                    .font(.subheadline)
                    .foregroundStyle(ArtaColor.chatInk)
                    .opacity(Double(min(1, dx / Self.threshold)))
                    .scaleEffect(armed ? 1.15 : 0.85)
                    .padding(.leading, 4)
            }
            .simultaneousGesture(
                DragGesture(minimumDistance: 20)
                    .onChanged { value in
                        let w = value.translation.width
                        guard w > 0, w > abs(value.translation.height) * 1.6 else { return }
                        dx = min(90, w * 0.7)
                        if dx >= Self.threshold && !armed {
                            armed = true
                            Haptics.react()
                        }
                    }
                    .onEnded { _ in
                        if armed { onReply() }
                        armed = false
                        withAnimation(.spring(response: 0.3, dampingFraction: 0.8)) { dx = 0 }
                    },
                including: enabled ? .all : .subviews
            )
    }
}

// MARK: - Burbuja

struct MessageBubble: View {
    let message: ChatMessage
    let mine: Bool
    let showAuthor: Bool
    let showName: Bool
    let read: Bool
    let seenLabel: String?
    let highlighted: Bool
    let showReplies: Bool
    let myId: String
    let maxWidth: CGFloat
    /// Lo arrobado (contrato §9), con su tarjeta más nueva.
    let refs: [ChatRef]
    let refBusy: String?
    var onReact: (String) -> Void
    var onMoreReactions: () -> Void
    var onThread: () -> Void
    var onRetry: () -> Void
    var onDiscard: () -> Void
    var onImage: (URL) -> Void
    var onVideo: (URL) -> Void
    var onFile: (ChatAttachment) -> Void
    var onQuote: (String) -> Void
    var onRefAction: (ChatRef, ChatRefAction) -> Void

    /// Sin acceso no hay tarjeta, solo el chip.
    private var refCards: [ChatRef] {
        message.isDeleted ? [] : refs.filter(\.showsCard)
    }

    private var linkURL: String? {
        guard !message.isDeleted, message.attachment == nil, !message.pending else { return nil }
        return ChatMarkdown.firstURL(in: message.text)
    }

    /// Mensaje corto de una línea: la hora va en la misma línea que el texto.
    private var inlineMeta: Bool {
        guard !message.isDeleted, message.attachment == nil, message.replyTo == nil, linkURL == nil, refCards.isEmpty else { return false }
        let text = message.text
        guard !text.isEmpty, !text.contains("\n"), !text.contains("```") else { return false }
        return plainText(text).count <= 28
    }

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            if mine {
                Spacer(minLength: 0)
            } else if showName {
                if showAuthor { Avatar(name: message.author.fullName, size: 30) } else { Color.clear.frame(width: 30, height: 1) }
            }
            VStack(alignment: mine ? .trailing : .leading, spacing: 4) {
                bubble
                if !message.allReactions.isEmpty && !message.isDeleted { reactions }
                if showReplies && message.replies > 0 {
                    Button(action: onThread) {
                        Text(message.replies == 1 ? "1 respuesta ›" : "\(message.replies) respuestas ›")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(ArtaColor.chatInk)
                            .artaHitArea(dx: ArtaSpace.s, dy: ArtaSpace.s)
                    }
                    .buttonStyle(.plain)
                }
                if message.failed {
                    HStack(spacing: 12) {
                        Text("No se envió").foregroundStyle(ArtaColor.danger)
                        Button(action: onRetry) {
                            Text("Reintentar")
                                .foregroundStyle(ArtaColor.chatInk)
                                .artaHitArea(dx: ArtaSpace.xs, dy: ArtaSpace.m)
                        }
                        Button(action: onDiscard) {
                            Text("Descartar")
                                .foregroundStyle(ArtaColor.muted)
                                .artaHitArea(dx: ArtaSpace.xs, dy: ArtaSpace.m)
                        }
                    }
                    .font(.caption)
                }
                if let seenLabel {
                    Text(seenLabel)
                        .font(.caption2)
                        .foregroundStyle(ArtaColor.muted)
                }
            }
            .frame(maxWidth: maxWidth, alignment: mine ? .trailing : .leading)
            if !mine { Spacer(minLength: 0) }
        }
    }

    private var bubble: some View {
        BubbleStack(spacing: 4) {
            if showName && showAuthor && !mine {
                // Revisión 05-12-2026 (maqueta aprobada): el nombre de cada persona en su color.
                Text(message.author.fullName)
                    .font(.arta(12.5, .bold))
                    .foregroundStyle(PersonTone.ink(for: message.author.fullName))
            }
            if message.pinnedAt != nil && !message.isDeleted {
                Label("Fijado", systemImage: "pin.fill")
                    .font(.caption2)
                    .foregroundStyle(ArtaColor.muted)
            }
            if let ref = message.replyTo, !message.isDeleted {
                QuoteBlock(ref: ref)
                    .onTapGesture { onQuote(ref.id) }
            }
            if message.isDeleted {
                HStack(alignment: .lastTextBaseline, spacing: 6) {
                    Label("Mensaje eliminado", systemImage: "nosign")
                        .font(.subheadline.italic())
                        .foregroundStyle(ArtaColor.muted)
                    meta
                }
            } else if inlineMeta {
                HStack(alignment: .lastTextBaseline, spacing: 8) {
                    ChatRichText(source: message.text, refs: refs)
                    meta
                }
            } else {
                if let attachment = message.attachment {
                    AttachmentContent(attachment: attachment, mine: mine, onImage: onImage, onVideo: onVideo, onFile: onFile)
                }
                if !message.text.isEmpty {
                    ChatRichText(source: message.text, refs: refs)
                }
                if let linkURL {
                    LinkPreviewCard(url: linkURL)
                }
                // Ronda 9 (defecto 6): la tarjeta de la OC va dentro de la burbuja, entre el texto y la hora; las reacciones
                // quedan pegadas a su borde inferior.
                if !refCards.isEmpty {
                    ChatRefCards(refs: refCards, busyKey: refBusy, inBubble: true, onAction: onRefAction)
                }
                meta
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(RoundedRectangle(cornerRadius: ArtaRadius.bubble, style: .continuous).fill(message.isDeleted ? Color.clear : (mine ? ArtaColor.mine : ArtaColor.surface)))
        .overlay(RoundedRectangle(cornerRadius: ArtaRadius.bubble, style: .continuous).strokeBorder(bubbleStroke, lineWidth: highlighted ? 1.5 : 1))
        .opacity(message.pending ? 0.75 : 1)
    }

    private var bubbleStroke: Color {
        if highlighted { return ArtaColor.chatInk }
        if message.isDeleted { return ArtaColor.lineStrong }
        // Las burbujas ajenas (superficie) llevan línea fina para separarse del fondo.
        return mine ? Color.clear : ArtaColor.line
    }

    private var meta: some View {
        HStack(spacing: 4) {
            if message.isSaved && !message.isDeleted {
                Image(systemName: "bookmark.fill").foregroundStyle(ArtaColor.chatInk).accessibilityLabel("Guardado")
            }
            if message.editedAt != nil && !message.isDeleted { Text("editado") }
            Text(messageTime(message.createdAt))
            if mine && !message.isDeleted { tick }
        }
        .font(.caption2)
        .foregroundStyle(ArtaColor.muted)
        .fixedSize()
    }

    @ViewBuilder
    private var tick: some View {
        if message.pending {
            Image(systemName: "clock")
        } else if message.failed {
            Image(systemName: "exclamationmark.circle.fill").foregroundStyle(ArtaColor.danger)
        } else if read {
            // Verde azulado del Chat (ronda 6; antes el azul de acento).
            Text("✓✓").foregroundStyle(ModuleTint.style(tab: .chats).ink).accessibilityLabel("Leído")
        } else {
            Text("✓").accessibilityLabel("Enviado")
        }
    }

    private var reactions: some View {
        FlowLayout(spacing: 6) {
            ForEach(message.allReactions, id: \.emoji) { r in
                let reacted = r.userIds?.contains(myId) ?? false
                Button { onReact(r.emoji) } label: {
                    HStack(spacing: 4) {
                        Text(r.emoji)
                        Text("\(r.count)").font(.caption.weight(.semibold))
                    }
                    .padding(.horizontal, 12)
                    // Ronda 8 (defecto 6): la reacción se dibuja de 44 pt (antes ~30 con el área de toque ampliada).
                    .frame(minWidth: 44, minHeight: 44)
                    .background(ArtaControlShape().fill(reacted ? ArtaColor.chatSoft : ArtaColor.surface2))
                    .overlay(ArtaControlShape().strokeBorder(reacted ? ArtaColor.chatInk : Color.clear, lineWidth: 1))
                    .foregroundStyle(ArtaColor.text)
                    .contentShape(ArtaControlShape())
                }
                .buttonStyle(.plain)
                .contextMenu {
                    if let users = r.users, !users.isEmpty {
                        ForEach(users, id: \.id) { u in
                            Text(u.id == myId ? "Tú" : u.fullName)
                        }
                    } else {
                        Text(r.count == 1 ? "1 persona" : "\(r.count) personas")
                    }
                }
                .accessibilityLabel("\(r.emoji) \(r.count)")
            }
            Button(action: onMoreReactions) {
                Image(systemName: "face.smiling")
                    .font(.callout)
                    .foregroundStyle(ArtaColor.muted)
                    .frame(minWidth: 44, minHeight: 44)
                    .background(ArtaControlShape().fill(ArtaColor.surface2))
                    .contentShape(ArtaControlShape())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Agregar reacción")
        }
    }
}

// MARK: - Piezas

/// Dónde está una fila de la conversación (en el espacio de la lista): lo usa el día pegajoso.
private struct ChatRowFrame: Equatable {
    let minY: CGFloat
    let maxY: CGFloat
}

private struct ChatRowFramesKey: PreferenceKey {
    static let defaultValue: [String: ChatRowFrame] = [:]

    static func reduce(value: inout [String: ChatRowFrame], nextValue: () -> [String: ChatRowFrame]) {
        value.merge(nextValue()) { _, new in new }
    }
}

struct FlowLayout: Layout {
    var spacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxWidth = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, rowHeight: CGFloat = 0, width: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > maxWidth {
                x = 0
                y += rowHeight + spacing
                rowHeight = 0
            }
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
            width = max(width, x - spacing)
        }
        return CGSize(width: width, height: y + rowHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, rowHeight: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            // Tolerancia de medio punto: `sizeThatFits` devuelve justo lo que cabe en un renglón y el redondeo del ancho
            // hacía saltar el último elemento a un segundo renglón fuera de la altura medida (chips del perfil con letra grande).
            if x > bounds.minX && x + size.width > bounds.maxX + 0.5 {
                x = bounds.minX
                y += rowHeight + spacing
                rowHeight = 0
            }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
    }
}

/// Columna de la burbuja: el contenido alineado a la izquierda y la última
/// fila (hora y palomitas) a la derecha, con el ancho del contenido y no el de la pantalla.
struct BubbleStack: Layout {
    var spacing: CGFloat = 4

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let limit = ProposedViewSize(width: proposal.width, height: nil)
        let sizes = subviews.map { $0.sizeThatFits(limit) }
        let width = min(sizes.map(\.width).max() ?? 0, proposal.width ?? .infinity)
        let height = sizes.map(\.height).reduce(0, +) + spacing * CGFloat(max(0, sizes.count - 1))
        return CGSize(width: width, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let limit = ProposedViewSize(width: bounds.width, height: nil)
        var y = bounds.minY
        for (index, view) in subviews.enumerated() {
            let size = view.sizeThatFits(limit)
            let x = index == subviews.count - 1 ? bounds.maxX - size.width : bounds.minX
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(width: size.width, height: size.height))
            y += size.height + spacing
        }
    }
}

struct TypingDots: View {
    var body: some View {
        TimelineView(.animation) { context in
            let t = context.date.timeIntervalSinceReferenceDate
            HStack(spacing: 3) {
                ForEach(0..<3, id: \.self) { i in
                    Circle()
                        .fill(ArtaColor.chatInk)
                        .frame(width: 5, height: 5)
                        .opacity(0.3 + 0.7 * abs(sin(t * 3 + Double(i) * 0.6)))
                }
            }
        }
    }
}

struct IdentifiedURL: Identifiable {
    let url: URL
    var id: String { url.absoluteString }
}
