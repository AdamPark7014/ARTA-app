import PhotosUI
import QuickLook
import SwiftUI
import UniformTypeIdentifiers

/// Ronda 5 (05-12-2026): el detalle de una tarea va en el naranja de Tareas (acentos, íconos y botón principal), no en azul.
private var tasksStyle: ModuleStyle { ModuleTint.style(for: "/tasks") }
private var tasksInk: Color { tasksStyle.ink }

/// Detalle de una tarea con las mismas acciones que la web, según permiso y estado
/// (`apps/api/src/tasks/task-workflow.ts`).
struct TaskDetailView: View {
    let taskId: String

    @EnvironmentObject private var router: AppRouter
    @Environment(\.dismiss) private var dismiss
    @State private var task: ArtaTask?
    @State private var profile: ModulesProfile?
    @State private var loading = true
    @State private var error: String?
    @State private var busy = false
    @State private var actionError: String?
    @State private var showDeliver = false
    @State private var showReject = false
    @State private var showEdit = false
    @State private var confirmDelete = false
    @State private var previewURL: URL?
    @State private var showImporter = false
    @State private var photoItems: [PhotosPickerItem] = []
    @State private var uploading = false
    /// Qué acción va en camino («DONE», «OPEN», «approve»…): su botón enseña la carga.
    @State private var runningAction: String?
    /// Evidencia que se está bajando para abrirla.
    @State private var openingEvidenceId: String?
    /// Lo hecho, un momento abajo de la pantalla («Entrega aprobada»).
    @State private var flash: String?
    @State private var comment = ""
    @State private var sendingComment = false
    @State private var commentError: String?
    /// «Mencionado en el chat» (docs/CHAT-V2-CONTRATO.md §9). Sin ninguno, la sección no aparece.
    @State private var backlinks: [ChatBacklink] = []

    private static let commentLimit = 2000

    private var me: String? { profile?.id }

    var body: some View {
        Group {
            if let task {
                detail(task)
            } else if loading {
                ModuleSkeletonList(rows: 4)
            } else {
                ModuleErrorView(message: error ?? "No se encontró la tarea.", module: tasksStyle) {
                    Task { await load(showSkeleton: true) }
                }
            }
        }
        .artaScreenBackground()
        .navigationTitle("Tarea")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            // Ronda 8: el título con su color propio (el del sistema salía casi blanco sobre la barra al desplazar).
            ToolbarItem(placement: .principal) {
                Text("Tarea")
                    .font(.arta(17, .semibold))
                    .foregroundStyle(ArtaColor.text)
                    .accessibilityAddTraits(.isHeader)
            }
            ToolbarItem(placement: .topBarTrailing) {
                if busy {
                    ProgressView()
                } else if let task {
                    menu(task)
                }
            }
        }
        .task { await load() }
        .flashToast(flash)
        .quickLookPreview($previewURL)
        .sheet(isPresented: $showDeliver) {
            if let task {
                DeliverTaskSheet(task: task) { updated in
                    self.task = updated
                    show("Entrega enviada a revisión")
                }
            }
        }
        .sheet(isPresented: $showReject) {
            if let task {
                RejectTaskSheet(task: task) { updated in
                    self.task = updated
                    show("Se pidió corrección")
                }
            }
        }
        .sheet(isPresented: $showEdit) {
            if let task {
                TaskFormSheet(mode: .edit(task)) { updated in
                    self.task = updated
                }
            }
        }
        .confirmationDialog("¿Eliminar esta tarea?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Eliminar", role: .destructive) {
                Task { await deleteTask() }
            }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text("Se borra para todos sus responsables. No se puede deshacer.")
        }
        .fileImporter(isPresented: $showImporter, allowedContentTypes: [.item], allowsMultipleSelection: true) { result in
            if case let .success(urls) = result {
                let files = urls.compactMap { ModuleFiles.read($0) }
                Task { await upload(files) }
            }
        }
        .onChange(of: photoItems) { _, items in
            guard !items.isEmpty else { return }
            Task {
                var files: [PickedFile] = []
                for item in items {
                    if let file = await ModuleFiles.photo(item) { files.append(file) }
                }
                photoItems = []
                await upload(files)
            }
        }
    }

    // MARK: Permisos (mismas reglas que el API)

    private func canReview(_ t: ArtaTask) -> Bool {
        t.isPendingApproval && (t.createdById == me || profile?.isDirection == true)
    }

    private func canDeliver(_ t: ArtaTask) -> Bool {
        t.needsApproval && t.isAssignee(me) && !t.isDone && !t.isPendingApproval
    }

    /// El API exige entrega con evidencia cuando quien la tiene debe pasar por visto bueno.
    private func canMarkDone(_ t: ArtaTask) -> Bool {
        !t.isDone && !t.isPendingApproval && !(t.needsApproval && t.isAssignee(me))
    }

    private func canReopen(_ t: ArtaTask) -> Bool { t.isDone || t.isPendingApproval }

    private func canAttach(_ t: ArtaTask) -> Bool {
        t.isAssignee(me) || t.createdById == me || profile?.isDirection == true
    }

    // MARK: Vista

    private func detail(_ t: ArtaTask) -> some View {
        ScrollView {
            // Ronda 9 (defecto 2): 12 pt entre tarjetas (antes 16): con el título, el estado y el botón principal a la vista en
            // desplazamiento 0, el campo del comentario ya no queda partido bajo la barra de pestañas.
            VStack(alignment: .leading, spacing: 12) {
                headerCard(t)
                if let actionError {
                    InlineErrorRow(message: actionError)
                }
                actionsCard(t)
                if let detailText = t.detail, !detailText.isEmpty {
                    ModuleCard(title: "Detalle") {
                        Text(detailText).font(.body).foregroundStyle(ArtaColor.text).textSelection(.enabled)
                    }
                }
                deliveryCard(t)
                peopleCard(t)
                evidenceCard(t)
                historyCard(t)
                if !backlinks.isEmpty {
                    ChatBacklinksCard(links: backlinks)
                }
            }
            .padding(.horizontal, ArtaLayout.gutter)
            .padding(.top, ArtaSpace.l)
            // Ronda 8 (defecto 1): aire extra al final para poder dejar la última tarjeta completa sobre la barra de pestañas
            // sin que arriba quede cortado el botón principal bajo la barra de título.
            .padding(.bottom, ArtaSpace.l + 24)
        }
        .refreshable { await load() }
        .artaTabBarScrim()
    }

    /// El estado normal en palabras («En curso», «Sin abrir») para la línea de metadatos; vacío si pide atención (va en etiqueta).
    /// Ronda 11 (defecto 16): «Sin avance» es el estado por omisión y no dice nada; se calla como en la lista de Tareas.
    private static func plainStateParts(_ t: ArtaTask) -> [String] {
        guard let state = TaskInfo.webState(t), state.plain, state.label != "Sin avance" else { return [] }
        return [state.label]
    }

    private func headerCard(_ t: ArtaTask) -> some View {
        ModuleCard {
            VStack(alignment: .leading, spacing: ArtaSpace.s) {
                // 600 como el nombre del evento (el sistema no usa negritas de 700 en títulos).
                Text(t.title)
                    .font(.title3.weight(.semibold))
                    .tracking(-0.3)
                    .foregroundStyle(ArtaColor.text)
                    .fixedSize(horizontal: false, vertical: true)
                    .textSelection(.enabled)
                    .padding(.bottom, ArtaSpace.xxs)
                // Ronda 5 (05-12-2026): las mismas etiquetas que la lista («Vence hoy 23:00» en rojo, «Entregada · espera visto
                // bueno» en ámbar, la fecha en gris) y el estado normal en palabras («En curso», «Sin abrir»).
                TaskMetaLine(
                    tags: TaskListRow.tags(for: t),
                    parts: Self.plainStateParts(t)
                )
                if let event = t.event {
                    Button {
                        router.open(AppRoute.event(event.id))
                    } label: {
                        Label(event.name ?? "Evento", systemImage: "calendar")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(tasksInk)
                            .multilineTextAlignment(.leading)
                            .artaHitArea(dy: ArtaSpace.m)
                    }
                    .buttonStyle(ArtaPressStyle(scale: 0.97))
                } else {
                    Label("Sin evento", systemImage: "calendar").font(.subheadline).foregroundStyle(ArtaColor.muted)
                }
                if let module = t.module, !module.isEmpty {
                    FactRow(label: "Módulo", value: module)
                }
                if let by = t.createdBy {
                    FactRow(label: "Pidió", value: by.name)
                }
                if let created = t.createdAt, !created.isEmpty {
                    FactRow(label: "Creada", value: MDate.stampText(created))
                }
                if !t.isDone, let note = t.rejectionNote, !note.isEmpty {
                    Label("Corrección pedida: \(note)", systemImage: "exclamationmark.bubble.fill")
                        .font(.footnote)
                        .foregroundStyle(ArtaColor.danger)
                }
            }
        }
    }

    @ViewBuilder
    private func actionsCard(_ t: ArtaTask) -> some View {
        if t.isEventClosed {
            Label("Evento cerrado: la tarea queda en solo lectura.", systemImage: "lock.fill")
                .font(.footnote)
                .foregroundStyle(ArtaColor.muted)
        } else {
            VStack(spacing: 8) {
                if canReview(t) {
                    actionButton("Aprobar entrega", icon: "checkmark.seal.fill", prominent: true, running: runningAction == "approve") {
                        Task { await approve() }
                    }
                    actionButton("Pedir corrección", icon: "arrow.uturn.left", destructive: true) {
                        Haptics.tap()
                        showReject = true
                    }
                }
                if canDeliver(t) {
                    actionButton("Entregar con evidencia", icon: "tray.and.arrow.up.fill", prominent: true) {
                        Haptics.tap()
                        showDeliver = true
                    }
                }
                if canMarkDone(t) {
                    actionButton("Marcar hecha", icon: "checkmark.circle", prominent: true, running: runningAction == "DONE") {
                        Task { await setStatus("DONE") }
                    }
                }
                if canReopen(t) && !canReview(t) {
                    actionButton("Reabrir", icon: "arrow.counterclockwise", running: runningAction == "OPEN") {
                        Task { await setStatus("OPEN") }
                    }
                }
            }
            .disabled(busy)
        }
    }

    /// Principal = acento (tinta o plata); secundaria = superficie con borde; la corrección, igual de
    /// discreta con el texto en rojo (abre la hoja del motivo, con su confirmación).
    @ViewBuilder
    private func actionButton(
        _ title: String,
        icon: String,
        prominent: Bool = false,
        destructive: Bool = false,
        running: Bool = false,
        action: @escaping () -> Void
    ) -> some View {
        let button = Button(action: action) {
            HStack(spacing: ArtaSpace.s) {
                if running {
                    ProgressView().tint(ArtaColor.tertiary)
                } else {
                    Image(systemName: icon)
                }
                Text(title)
            }
        }
        if prominent {
            button.buttonStyle(ModulePrimaryButtonStyle(module: tasksStyle))
        } else if destructive {
            button.buttonStyle(ArtaDestructiveButtonStyle())
        } else {
            button.buttonStyle(ArtaSecondaryButtonStyle())
        }
    }

    @ViewBuilder
    private func deliveryCard(_ t: ArtaTask) -> some View {
        let hasNote = !(t.completionNote ?? "").isEmpty
        if hasNote || t.submittedAt != nil || t.approvedAt != nil {
            ModuleCard(title: "Entrega") {
                VStack(alignment: .leading, spacing: 8) {
                    if let note = t.completionNote, !note.isEmpty {
                        Text(note).font(.body).foregroundStyle(ArtaColor.text).textSelection(.enabled)
                    }
                    if let submitted = t.submittedAt {
                        FactRow(label: "Entregada", value: MDate.stampText(submitted))
                    }
                    if t.isDone, let approved = t.approvedAt {
                        FactRow(label: "Aprobada", value: [t.approvedBy?.name, MDate.stampText(approved)].compactMap { $0 }.joined(separator: " · "))
                    }
                }
            }
        }
    }

    private func peopleCard(_ t: ArtaTask) -> some View {
        ModuleCard(title: "Responsables") {
            if t.people.isEmpty {
                Text("Sin asignar").font(.subheadline).foregroundStyle(ArtaColor.muted)
            } else {
                VStack(alignment: .leading, spacing: ArtaSpace.m) {
                    ForEach(Array(t.people.enumerated()), id: \.element.id) { index, person in
                        HStack(spacing: ArtaSpace.m) {
                            Avatar(name: person.name, size: 32)
                            Text(person.name)
                                .font(.subheadline)
                                .foregroundStyle(ArtaColor.text)
                                .fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: ArtaSpace.s)
                            if index == 0 && t.people.count > 1 {
                                StatusPill(text: "Principal", tone: .accent)
                            }
                        }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func evidenceCard(_ t: ArtaTask) -> some View {
        let attach = canAttach(t) && !t.isEventClosed
        if !t.evidenceList.isEmpty || attach {
            ModuleCard(title: "Evidencias y archivos") {
                VStack(alignment: .leading, spacing: ArtaSpace.m) {
                    ForEach(t.evidenceList) { ev in
                        Button {
                            open(ev)
                        } label: {
                            HStack(spacing: 12) {
                                Image(systemName: fileIcon(ev.fileUrl)).foregroundStyle(tasksInk).frame(width: 24)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(ev.displayName)
                                        .font(.subheadline)
                                        .foregroundStyle(ArtaColor.text)
                                        .lineLimit(2)
                                        .truncationMode(.middle)
                                    Text([ev.uploadedBy?.name, MDate.stampText(ev.createdAt)].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                                        .font(.caption)
                                        .foregroundStyle(ArtaColor.muted)
                                    if let note = ev.note, !note.isEmpty {
                                        Text(note).font(.caption).foregroundStyle(ArtaColor.muted).lineLimit(2)
                                    }
                                }
                                Spacer()
                                if openingEvidenceId == ev.id {
                                    ProgressView().controlSize(.small).tint(ArtaColor.tertiary)
                                } else {
                                    Image(systemName: "eye").foregroundStyle(ArtaColor.muted)
                                }
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(ArtaPressStyle(scale: 0.99))
                        .disabled(openingEvidenceId != nil)
                    }
                    if t.evidenceList.isEmpty {
                        Text("Todavía no hay archivos.").font(.subheadline).foregroundStyle(ArtaColor.muted)
                    }
                    if attach {
                        // Botones secundarios de verdad (contorno), no texto suelto que parece etiqueta.
                        HStack(spacing: ArtaSpace.s) {
                            PhotosPicker(selection: $photoItems, maxSelectionCount: 5, matching: .images) {
                                Label("Foto", systemImage: "photo")
                            }
                            .buttonStyle(ArtaSecondaryButtonStyle(fullWidth: false, compact: true))
                            Button {
                                showImporter = true
                            } label: {
                                Label("Archivo", systemImage: "doc.badge.plus")
                            }
                            .buttonStyle(ArtaSecondaryButtonStyle(fullWidth: false, compact: true))
                            Spacer(minLength: 0)
                            if uploading { ProgressView().tint(tasksInk) }
                        }
                        .padding(.top, ArtaSpace.xs)
                        .disabled(uploading)
                    }
                }
            }
        }
    }

    /// El API no deja comentar en un evento cerrado (`assertEventNotClosed`).
    @ViewBuilder
    private func historyCard(_ t: ArtaTask) -> some View {
        if !t.activityList.isEmpty || !t.isEventClosed {
            ModuleCard(title: "Comentarios e historial") {
                VStack(alignment: .leading, spacing: 12) {
                    if !t.isEventClosed {
                        commentBox
                    }
                    ForEach(t.activityList) { item in
                        HStack(alignment: .top, spacing: 10) {
                            TimelineDot(active: true, tint: ModuleTint.style(for: "/tasks").ink).padding(.top, 5)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(TaskInfo.actionLabel(item.action)).font(.subheadline.weight(.semibold)).foregroundStyle(ArtaColor.text)
                                Text([item.actor?.name ?? "Sistema", MDate.stampText(item.createdAt)].filter { !$0.isEmpty }.joined(separator: " · "))
                                    .font(.caption)
                                    .monospacedDigit()
                                    .foregroundStyle(ArtaColor.muted)
                                    .fixedSize(horizontal: false, vertical: true)
                                if let extra = TaskInfo.activityDetail(item) {
                                    Text(extra)
                                        .font(item.action == "comment" ? .subheadline : .footnote)
                                        .foregroundStyle(ArtaColor.text)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    /// Campo del sistema (superficie suave, borde de línea fuerte) y su botón, abajo a la derecha.
    private var commentBox: some View {
        let shape = RoundedRectangle(cornerRadius: ArtaRadius.inner, style: .continuous)
        return VStack(alignment: .trailing, spacing: ArtaSpace.s) {
            // Ronda 8 (defecto 5): el texto de ayuda en el gris secundario (≥ 4.5:1 en claro y oscuro), no en el del sistema (1.7:1).
            TextField("Comentario", text: $comment, prompt: Text("Escribe un comentario").foregroundStyle(ArtaColor.muted), axis: .vertical)
                .lineLimit(1...6)
                .font(.subheadline)
                .foregroundStyle(ArtaColor.text)
                .tint(tasksInk)
                .padding(.horizontal, ArtaSpace.m)
                .padding(.vertical, 10)
                .background(shape.fill(ArtaColor.surfaceSoft))
                .overlay(shape.strokeBorder(ArtaColor.lineStrong, lineWidth: 1))
                .onChange(of: comment) { _, value in
                    if value.count > Self.commentLimit { comment = String(value.prefix(Self.commentLimit)) }
                }
                .accessibilityIdentifier("task-comment-field")
            if let commentError {
                InlineErrorRow(message: commentError)
            }
            Button {
                Task { await sendComment() }
            } label: {
                HStack(spacing: ArtaSpace.xs) {
                    if sendingComment {
                        ProgressView()
                            .controlSize(.small)
                            .tint(ArtaColor.tertiary)
                    }
                    Text("Comentar")
                }
            }
            .buttonStyle(ModulePrimaryButtonStyle(module: tasksStyle, fullWidth: false, compact: true))
            .disabled(comment.moduleTrimmed.isEmpty || sendingComment)
            .accessibilityIdentifier("task-comment-send")
        }
        .padding(.bottom, ArtaSpace.xs)
    }

    private func menu(_ t: ArtaTask) -> some View {
        Menu {
            if !t.isEventClosed {
                Button {
                    showEdit = true
                } label: {
                    Label("Editar", systemImage: "pencil")
                }
                if !t.isDone && !t.isPendingApproval && t.status != "IN_PROGRESS" {
                    Button {
                        Task { await setStatus("IN_PROGRESS") }
                    } label: {
                        Label("Marcar en curso", systemImage: "play.circle")
                    }
                }
                if !t.isDone && !t.isPendingApproval {
                    Button {
                        Task { await setStatus(t.status == "BLOCKED" ? "OPEN" : "BLOCKED") }
                    } label: {
                        Label(t.status == "BLOCKED" ? "Desbloquear" : "Bloquear",
                              systemImage: t.status == "BLOCKED" ? "lock.open" : "exclamationmark.octagon")
                    }
                }
                if canReopen(t) {
                    Button {
                        Task { await setStatus("OPEN") }
                    } label: {
                        Label("Reabrir", systemImage: "arrow.counterclockwise")
                    }
                }
            }
            if let event = t.event {
                Button {
                    router.open(AppRoute.event(event.id))
                } label: {
                    Label("Abrir evento", systemImage: "calendar")
                }
            }
            if !t.isEventClosed {
                Divider()
                Button(role: .destructive) {
                    confirmDelete = true
                } label: {
                    Label("Eliminar", systemImage: "trash")
                }
            }
        } label: {
            Image(systemName: "ellipsis.circle")
        }
        .accessibilityLabel("Más acciones")
    }

    private func fileIcon(_ path: String) -> String {
        switch (path as NSString).pathExtension.lowercased() {
        case "jpg", "jpeg", "png", "gif", "webp", "heic": return "photo"
        case "pdf": return "doc.richtext"
        case "xls", "xlsx", "csv": return "tablecells"
        default: return "doc"
        }
    }

    // MARK: Acciones

    private func load(showSkeleton: Bool = false) async {
        if showSkeleton {
            loading = true
            error = nil
        }
        do {
            profile = try await ModulesProfileStore.shared.load()
            task = try await ApiClient.shared.task(taskId)
            error = nil
        } catch {
            if !error.isModuleCancellation { self.error = error.userMessage }
        }
        loading = false
        // API viejo o sin acceso: la sección simplemente no aparece.
        if let links = try? await ApiClient.shared.refBacklinks(kind: ChatRefKind.task.rawValue, id: taskId) {
            backlinks = links
        }
    }

    private func sendComment() async {
        let body = comment.moduleTrimmed
        guard !body.isEmpty, !sendingComment else { return }
        sendingComment = true
        commentError = nil
        do {
            task = try await ApiClient.shared.commentTask(taskId, body: body)
            comment = ""
            Haptics.success()
            show("Comentario agregado")
        } catch {
            Haptics.error()
            commentError = error.userMessage
        }
        sendingComment = false
    }

    private func run(_ action: String, done: String, _ op: () async throws -> ArtaTask) async {
        busy = true
        runningAction = action
        actionError = nil
        do {
            task = try await op()
            Haptics.success()
            show(done)
        } catch {
            Haptics.error()
            actionError = error.userMessage
        }
        busy = false
        runningAction = nil
    }

    private func setStatus(_ status: String) async {
        let id = taskId
        let done: String
        switch status {
        case "DONE": done = "Tarea hecha"
        case "IN_PROGRESS": done = "Tarea en curso"
        case "BLOCKED": done = "Tarea bloqueada"
        default: done = "Tarea reabierta"
        }
        await run(status, done: done) { try await ApiClient.shared.updateTask(id, UpdateTaskBody(status: status)) }
    }

    private func approve() async {
        let id = taskId
        await run("approve", done: "Entrega aprobada") { try await ApiClient.shared.approveTask(id) }
    }

    private func show(_ text: String) {
        flash = text
        Task {
            try? await Task.sleep(nanoseconds: 3_000_000_000)
            if flash == text { flash = nil }
        }
    }

    private func deleteTask() async {
        busy = true
        do {
            try await ApiClient.shared.deleteTask(taskId)
            Haptics.success()
            dismiss()
        } catch {
            Haptics.error()
            actionError = error.userMessage
        }
        busy = false
    }

    private func upload(_ files: [PickedFile]) async {
        guard !files.isEmpty else { return }
        uploading = true
        actionError = nil
        do {
            for file in files {
                _ = try await ApiClient.shared.uploadTaskEvidence(taskId, data: file.data, filename: file.name, mime: file.mime)
            }
            task = try await ApiClient.shared.task(taskId)
            Haptics.success()
        } catch {
            Haptics.error()
            actionError = error.userMessage
        }
        uploading = false
    }

    private func open(_ evidence: TaskEvidence) {
        Haptics.tap()
        openingEvidenceId = evidence.id
        actionError = nil
        Task {
            do {
                previewURL = try await ModuleFiles.download(evidence.fileUrl, name: evidence.label)
            } catch {
                if !error.isModuleCancellation { actionError = error.userMessage }
            }
            openingEvidenceId = nil
        }
    }
}

// MARK: - Entregar

/// Entrega con evidencia: nota escrita y/o archivos (al menos uno de los dos, o archivos ya subidos).
struct DeliverTaskSheet: View {
    let task: ArtaTask
    let onDone: (ArtaTask) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var note = ""
    @State private var files: [PickedFile] = []
    @State private var photoItems: [PhotosPickerItem] = []
    @State private var showImporter = false
    @State private var sending = false
    @State private var error: String?

    private var canSend: Bool {
        !note.moduleTrimmed.isEmpty || !files.isEmpty || !task.evidenceList.isEmpty
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(task.title).font(.headline).foregroundStyle(ArtaColor.text)
                        if let by = task.createdBy {
                            Text("Pidió \(by.name)").font(.footnote).foregroundStyle(ArtaColor.muted)
                        }
                    }
                }
                .listRowBackground(ArtaColor.bgElev)

                if let rejection = task.rejectionNote, !rejection.isEmpty {
                    Section {
                        Label("Corrección pedida: \(rejection)", systemImage: "exclamationmark.bubble.fill")
                            .font(.footnote)
                            .foregroundStyle(ArtaColor.danger)
                    }
                    .listRowBackground(ArtaColor.bgElev)
                }

                Section {
                    TextField("Describe lo realizado, referencias, números, contactos…", text: $note, axis: .vertical)
                        .lineLimit(4...10)
                } header: {
                    ArtaSectionHeader("¿Qué hiciste?")
                }
                .listRowBackground(ArtaColor.bgElev)

                Section {
                    ForEach(files) { file in
                        HStack {
                            Image(systemName: file.mime.hasPrefix("image/") ? "photo" : "doc").foregroundStyle(tasksInk)
                            Text(file.name).lineLimit(1)
                            Spacer()
                            Text(fileSize(Int64(file.data.count))).font(.caption).foregroundStyle(ArtaColor.muted)
                        }
                    }
                    .onDelete { files.remove(atOffsets: $0) }
                    PhotosPicker(selection: $photoItems, maxSelectionCount: 5, matching: .images) {
                        Label("Agregar foto", systemImage: "photo.badge.plus")
                    }
                    Button {
                        showImporter = true
                    } label: {
                        Label("Agregar archivo (PDF, Excel…)", systemImage: "doc.badge.plus")
                    }
                } header: {
                    ArtaSectionHeader("Evidencia")
                } footer: {
                    if !task.evidenceList.isEmpty {
                        Text(task.evidenceList.count == 1
                             ? "Ya hay 1 archivo adjunto en esta tarea."
                             : "Ya hay \(task.evidenceList.count) archivos adjuntos en esta tarea.")
                    }
                }
                .listRowBackground(ArtaColor.bgElev)

                if let error {
                    Section {
                        Text(error).foregroundStyle(ArtaColor.danger)
                    }
                    .listRowBackground(ArtaColor.bgElev)
                }
            }
            .tint(tasksInk)
            .scrollContentBackground(.hidden)
            .background(ArtaColor.bg)
            .navigationTitle("Entregar tarea")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if sending {
                        ProgressView()
                    } else {
                        Button("Enviar") {
                            Task { await send() }
                        }
                        .disabled(!canSend)
                    }
                }
            }
            .fileImporter(isPresented: $showImporter, allowedContentTypes: [.item], allowsMultipleSelection: true) { result in
                if case let .success(urls) = result {
                    files.append(contentsOf: urls.compactMap { ModuleFiles.read($0) })
                }
            }
            .onChange(of: photoItems) { _, items in
                guard !items.isEmpty else { return }
                Task {
                    for item in items {
                        if let file = await ModuleFiles.photo(item) { files.append(file) }
                    }
                    photoItems = []
                }
            }
            .interactiveDismissDisabled(sending)
        }
    }

    private func send() async {
        guard canSend else {
            error = "Agrega una nota o al menos un archivo de evidencia."
            return
        }
        sending = true
        error = nil
        do {
            // Se quita cada archivo al subirlo: si falla la entrega, reintentar no lo duplica.
            while let file = files.first {
                _ = try await ApiClient.shared.uploadTaskEvidence(task.id, data: file.data, filename: file.name, mime: file.mime)
                files.removeFirst()
            }
            let updated = try await ApiClient.shared.submitTask(task.id, note: note.moduleTrimmed)
            Haptics.success()
            onDone(updated)
            dismiss()
        } catch {
            Haptics.error()
            self.error = error.userMessage
        }
        sending = false
    }
}

// MARK: - Pedir corrección

struct RejectTaskSheet: View {
    let task: ArtaTask
    let onDone: (ArtaTask) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var note = ""
    @State private var sending = false
    @State private var error: String?
    @State private var confirm = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(task.title).font(.headline).foregroundStyle(ArtaColor.text)
                    if let delivered = task.completionNote, !delivered.isEmpty {
                        Text("Entrega: \(delivered)").font(.footnote).foregroundStyle(ArtaColor.muted)
                    }
                }
                .listRowBackground(ArtaColor.bgElev)

                Section {
                    TextField("Qué falta o qué corregir…", text: $note, axis: .vertical)
                        .lineLimit(3...8)
                } header: {
                    ArtaSectionHeader("Motivo")
                } footer: {
                    Text("La tarea vuelve a «En curso» y a sus responsables les llega el aviso con tu motivo.")
                }
                .listRowBackground(ArtaColor.bgElev)

                if let error {
                    Section {
                        Text(error).foregroundStyle(ArtaColor.danger)
                    }
                    .listRowBackground(ArtaColor.bgElev)
                }
            }
            .scrollContentBackground(.hidden)
            .background(ArtaColor.bg)
            .navigationTitle("Pedir corrección")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if sending {
                        ProgressView()
                    } else {
                        Button("Rechazar") { confirm = true }
                            .disabled(note.moduleTrimmed.isEmpty)
                    }
                }
            }
            .confirmationDialog("¿Rechazar la entrega?", isPresented: $confirm, titleVisibility: .visible) {
                Button("Rechazar entrega", role: .destructive) {
                    Task { await send() }
                }
                Button("Cancelar", role: .cancel) {}
            }
            .interactiveDismissDisabled(sending)
        }
    }

    private func send() async {
        let reason = note.moduleTrimmed
        guard !reason.isEmpty else { return }
        sending = true
        error = nil
        do {
            let updated = try await ApiClient.shared.rejectTask(task.id, note: reason)
            Haptics.warning()
            onDone(updated)
            dismiss()
        } catch {
            Haptics.error()
            self.error = error.userMessage
        }
        sending = false
    }
}
