import QuickLook
import SwiftUI

/// Hub del evento: Resumen, Tareas, Adendum y Testigos nativos; el resto de pestañas de la web
/// (`apps/web/app/(app)/events/[id]/page.tsx`) se abren en la vista web.
struct EventDetailView: View {
    let eventId: String

    /// Lo que se pinta aquí mismo; los demás módulos se abren en la vista web.
    enum Pane {
        case summary, tasks, adendum, testigos
    }

    @EnvironmentObject private var router: AppRouter
    @Environment(\.openURL) private var openURL
    @State private var event: ArtaEventDetail?
    @State private var profile: ModulesProfile?
    @State private var tasks: [ArtaTask] = []
    @State private var pane: Pane = .summary
    /// Grupo puesto en la barra de la web: resumen, produccion, dinero o venta.
    @State private var group: String = "resumen"
    @State private var loading = true
    @State private var error: String?
    @State private var refreshError: String?
    @State private var openingChat = false
    @State private var chatError: String?
    @State private var showNewTask = false
    @State private var showDone = false
    /// «Mencionado en el chat» (docs/CHAT-V2-CONTRATO.md §9). Sin ninguno, la sección no aparece.
    @State private var backlinks: [ChatBacklink] = []
    /// `GET testigos/event/:id`; `nil` hasta que se abre la pestaña por primera vez.
    /// Anticipos de este evento que esperan aprobación: «Por autorizar» cuenta órdenes y anticipos (ronda 8, defecto 8).
    @State private var pendingAdvances: [AdvanceRow] = []
    @State private var witnesses: [EventWitness]?
    @State private var witnessesError: String?
    @State private var previewURL: URL?
    /// Adendum o testigo cuyo archivo se está bajando para abrirlo.
    @State private var openingFileId: String?
    /// «Abrir en la web»: pidiendo el acceso de un solo uso.
    @State private var openingWeb = false

    /// `tab`: pestaña con la que se abre (`tasks`, `adendum`, `testigos`; otra o `nil` = Resumen),
    /// la misma `?tab=` de la web que llega en un aviso o una liga.
    init(eventId: String, tab: String? = nil) {
        self.eventId = eventId
        let first = Self.initialPane(for: tab)
        _pane = State(initialValue: first)
        _group = State(initialValue: Self.groupOf(first))
    }

    private static func groupOf(_ pane: Pane) -> String {
        switch pane {
        case .summary: return "resumen"
        case .tasks, .testigos: return "produccion"
        case .adendum: return "dinero"
        }
    }

    /// `TAB_GROUPS` de la web (EventTabBar).
    private static let tabGroups: [(key: String, label: String, tabs: [String])] = [
        ("produccion", "Producción", ["checklists", "tasks", "files", "testigos"]),
        ("dinero", "Dinero", ["finance", "ocs", "sponsors", "adendum"]),
        ("venta", "Venta", ["campaign", "ticketing"]),
    ]

    private static func initialPane(for tab: String?) -> Pane {
        switch tab ?? "" {
        case "tasks": return .tasks
        case "adendum": return .adendum
        case "testigos": return .testigos
        default: return .summary
        }
    }

    private var openTasks: [ArtaTask] {
        tasks
            .filter { !$0.isDone }
            .sorted {
                let a = DueBucket.of($0), b = DueBucket.of($1)
                if a != b { return a.rawValue < b.rawValue }
                return (MDate.dueDay($0.dueAt) ?? .distantFuture) < (MDate.dueDay($1.dueAt) ?? .distantFuture)
            }
    }

    private var doneTasks: [ArtaTask] { tasks.filter(\.isDone) }

    var body: some View {
        Group {
            if let event {
                content(event)
            } else if loading {
                ModuleSkeletonList(rows: 4)
            } else {
                ModuleErrorView(message: error ?? "No se encontró el evento.", module: ModuleTint.style(tab: .eventos)) {
                    loading = true
                    Task { await load() }
                }
            }
        }
        .artaScreenBackground()
        // Ronda 7 (defecto 7): ningún control hereda el azul del sistema dentro del módulo Eventos (botón de chat, enlaces).
        .tint(ModuleTint.style(for: "/events").ink)
        .navigationTitle(event?.name ?? "Evento")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            // El nombre va grande en la página (como la web); arriba solo queda volver y el chat.
            ToolbarItem(placement: .principal) { Color.clear.frame(width: 1, height: 1) }
            ToolbarItem(placement: .topBarTrailing) {
                // Contabilidad y practicantes no entran por su cuenta: el API responde 403.
                if Rbac.canJoinEventChannels(profile?.role) {
                    Button {
                        Task { await openChat() }
                    } label: {
                        if openingChat {
                            ProgressView()
                        } else {
                            Image(systemName: "bubble.left.and.bubble.right")
                        }
                    }
                    .disabled(openingChat || event == nil)
                    .accessibilityLabel("Chat del evento")
                }
            }
        }
        .task { await load() }
        .quickLookPreview($previewURL)
        .sheet(isPresented: $showNewTask) {
            TaskFormSheet(mode: .create(eventId: eventId)) { created in
                tasks.insert(created, at: 0)
                pane = .tasks
            }
        }
    }

    // MARK: Contenido

    private func content(_ event: ArtaEventDetail) -> some View {
        let tabs = modules(event)
        // Una pestaña que ya no le toca (cambió el rol al recargar) cae en Resumen.
        let current = tabs.contains(where: { $0.pane == pane }) ? pane : Pane.summary
        return ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                EventWebHeader(event: event)
                if let chatError {
                    InlineErrorRow(message: chatError) {
                        Task { await openChat() }
                    }
                } else if let refreshError {
                    InlineErrorRow(message: refreshError) {
                        Task { await load() }
                    }
                }
                groupBar(event, tabs: tabs, selected: current)
                switch current {
                case .summary:
                    summary(event)
                        .transition(.opacity)
                case .tasks:
                    tasksPane(event)
                        .transition(.opacity)
                case .adendum:
                    adendumPane(event)
                        .transition(.opacity)
                case .testigos:
                    testigosPane
                        .transition(.opacity)
                }
                // Ronda 11 (defecto 7): con datos de muestra no se ofrece salir a la web; quien revisa la app (guía 4.2) ve solo pantallas
                // nativas (y en el demo no hay sesión web que firmar).
                if !DemoMode.isActive { openInWebButton }
            }
            .padding(.horizontal, ArtaLayout.gutter)
            .padding(.vertical, ArtaSpace.l)
        }
        .refreshable { await load() }
        .artaTabBarScrim()
    }

    /// El evento completo en el navegador con la misma sesión (acceso de un solo uso), como en Android.
    private var openInWebButton: some View {
        Button {
            Haptics.tap()
            openingWeb = true
            Task {
                let url = await WebSession.signedURL(path: "/events/\(eventId)")
                openURL(url)
                openingWeb = false
            }
        } label: {
            HStack(spacing: ArtaSpace.xs) {
                if openingWeb {
                    ProgressView().controlSize(.small).tint(ArtaColor.tertiary)
                } else {
                    Image(systemName: "safari")
                }
                Text("Abrir en la web")
            }
            .font(.footnote.weight(.semibold))
            .foregroundStyle(ArtaColor.muted)
            .padding(.vertical, ArtaSpace.s)
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.98))
        .disabled(openingWeb)
        .accessibilityIdentifier("event-open-web")
    }

    // MARK: Resumen

    private func summary(_ event: ArtaEventDetail) -> some View {
        let checklists = event.checklists ?? []
        // Ronda 7 (defecto 5): una sola medida del avance, «3 de 8» (formatos listos de los que lleva el evento), la misma de
        // Inicio y de Eventos; ya no un 56 % de promedio que contradecía al 37 % de la barra.
        let ready = checklists.filter { ChecklistBucket.of($0, eventDone: event.isClosed) == .ready }.count
        let orders = event.purchaseOrders ?? []
        let pendingOrders = orders.filter { $0.status == "PENDING_AUTH" }.count
        let pendingAmount = orders.filter { $0.status == "PENDING_AUTH" }.reduce(0) { $0 + ($1.amount?.value ?? 0) }
        let toPay = orders.filter { $0.status == "AUTHORIZED" }.reduce(0) { $0 + ($1.amount?.value ?? 0) }
        let todo = checklists.filter { ChecklistBucket.of($0, eventDone: event.isClosed) == .todo }.count
        let review = checklists.filter { ChecklistBucket.of($0, eventDone: event.isClosed) == .review }.count
        let behind = checklists
            .filter { ChecklistBucket.of($0, eventDone: event.isClosed) != .ready }
            .sorted { ($0.progressPct ?? 0) < ($1.progressPct ?? 0) }
        // Ronda 8 (defecto 1): los 2 más atrasados (con «Ver los N» para el resto), no 4: con un solo formato la tarjeta de «Notas»
        // quedaba cortada por la barra de pestañas (corrida 47567685116); con 2 la tarjeta cierra sobre la barra y «Notas» queda bajo ella.
        // Ronda 13 (defecto 1): «Lo siguiente» ya no lleva su frase de detalle (la pantalla se acortó ~30 pt) y con 2 formatos el
        // título de «Notas» (825–841 pt) asomaba a medio fundir sobre la barra (arranca en 852 pt). Con más de 2 atrasados se muestran
        // 3: la tarjeta crece ≈ 57 pt y «Notas» queda bajo la barra. Con 2 o menos, igual que antes.
        // Ronda 14 (defecto 2): la cuenta de R13 («cierra a ≈ 3 pt sobre la barra») estaba mal: con 3 formatos la barra de progreso del
        // tercero caía en 832–835 pt, DENTRO del desvanecido de la barra flotante (828–852 pt), a media luz (hasta 45 % más pálida),
        // y la prueba lo marcaba NO LIMPIO. No se baja (el texto del tercero, a 813–825 pt, entraría al desvanecido): se SUBE ≈ 18 pt
        // quitando el alto que el enlace «Ver los 8» (44 pt de toque) le sumaba al renglón del título (ver más abajo). El tercero
        // queda con su barra en ≈ 814–817 pt y su texto en ≈ 795–807 pt: todo sobre los 828 pt.
        let fmtLimit = behind.count > 2 ? 3 : 2
        let fmtList = Array((behind.isEmpty ? checklists : behind).prefix(fmtLimit))
        let createsFormats = profile.map { Rbac.canCreateFormats($0.access, entityOf(event)) } ?? false
        let next = EventNextSteps.build(
            event: event,
            openTasks: openTasks,
            canAddFormats: createsFormats,
            seesFormats: sees(.formats, event),
            seesTasks: sees(.tasks, event),
            canAuthorizePo: profile?.authorizesPO(entity: entityOf(event)) == true,
            openFormats: { ver in
                router.open(AppRoute.web(path: "/events/\(event.id)?tab=checklists" + (ver.map { "&ver=\($0)" } ?? ""), title: "Formatos"))
            },
            openChecklist: { c in
                router.open(AppRoute.web(path: "/events/\(event.id)?tab=checklists&checklist=\(c.id)", title: c.title ?? "Formato"))
            },
            openOrders: { openWeb(event, tab: "ocs", label: "Órdenes de compra") },
            openTasksPane: { withAnimation(.snappy(duration: 0.25)) { pane = .tasks; group = "produccion" } }
        )
        let showPo = sees(.po, event)
        let anyFigure = !checklists.isEmpty || (showPo && !orders.isEmpty)
        var facts: [(String, String)] = [
            ("Fecha del evento", EventSheetText.dateLabel(event.startsAt) ?? "—"),
            ("Horario", event.schedule?.moduleTrimmed.nilIfEmpty ?? "—"),
            ("Funciones", event.functions.map(String.init) ?? "—"),
            ("Recinto", [event.venue, event.city].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ").nilIfEmpty ?? "—"),
            ("Promotor", event.promoter?.moduleTrimmed.nilIfEmpty ?? "—"),
        ]
        if let artist = event.artist, !artist.isEmpty, artist != event.name { facts.insert(("Artista", artist), at: 0) }
        return VStack(alignment: .leading, spacing: 12) {
            if let next {
                EventNextInk(steps: next)
            }

            if anyFigure {
                HStack(spacing: 12) {
                    if !checklists.isEmpty {
                        EventWebTile(label: "Formatos", value: "\(ready) de \(checklists.count)",
                                     sub: todo > 0 ? "\(todo) por terminar" : review > 0 ? "\(review) por autorizar" : "Todos terminados") {
                            openWeb(event, tab: "checklists", label: "Formatos")
                        }
                    }
                    if showPo {
                        poTile(event, orders: orders, pendingOrders: pendingOrders, pendingAmount: pendingAmount, toPay: toPay)
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
            }

            if !checklists.isEmpty {
                EventWebSurface(title: behind.isEmpty ? "Formatos" : "Formatos más atrasados") {
                    if sees(.formats, event) {
                        // Ronda 8 (defecto 17): con el color del módulo y un chevron, como enlace (antes negro y sin forma de enlace).
                        Button {
                            openWeb(event, tab: "checklists", label: "Formatos")
                        } label: {
                            HStack(spacing: 4) {
                                Text("Ver los \(checklists.count)")
                                Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold))
                            }
                            .font(.arta(15, .semibold))
                            .foregroundStyle(ModuleTint.style(for: "/events").ink)
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        // Ronda 14 (defecto 2): el botón sigue midiendo 44 pt (toque y accesibilidad), pero el renglón del título solo
                        // le presta 24: el relleno negativo (−10 arriba y abajo) quita de la maqueta el alto que le sumaba (el
                        // renglón pasa de 44 a ≈ 26 pt y todo lo de abajo sube ≈ 18 pt). Los 10 pt que el botón sobresale caen en el
                        // relleno de la tarjeta (arriba) y en los 12 pt de aire bajo el título (abajo), sin tocar la primera fila.
                        .padding(.vertical, -10)
                    }
                } content: {
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(Array(fmtList.enumerated()), id: \.element.id) { i, checklist in
                            if i > 0 { Rectangle().fill(ArtaColor.line).frame(height: 0.5) }
                            Button {
                                router.open(AppRoute.web(path: "/events/\(event.id)?tab=checklists&checklist=\(checklist.id)",
                                                         title: checklist.title ?? "Formato"))
                            } label: {
                                VStack(alignment: .leading, spacing: 6) {
                                    HStack(alignment: .firstTextBaseline) {
                                        Text(EventSheetText.shortTitle(checklist.title, max: 64))
                                            .font(.arta(16, .semibold))
                                            .foregroundStyle(ArtaColor.text)
                                            .lineLimit(2)
                                            .multilineTextAlignment(.leading)
                                        Spacer(minLength: 8)
                                        Text("\(Int(checklist.progressPct ?? 0)) %")
                                            .font(.arta(13, .semibold))
                                            .monospacedDigit()
                                            .foregroundStyle(ArtaColor.muted)
                                    }
                                    Text(checklist.assignmentLine())
                                        .font(.arta(13, .regular))
                                        .foregroundStyle(ArtaColor.muted)
                                        .lineLimit(2)
                                        .multilineTextAlignment(.leading)
                                    ProgressBar(value: (checklist.progressPct ?? 0) / 100, tint: ModuleTint.style(for: "/events").color)
                                }
                                // Ronda 9 (defecto 3): 8 pt de aire (antes 10) para que la tarjeta cierre sobre la barra sin desplazar.
                                .padding(.vertical, 8)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(ArtaPressStyle(scale: 0.99))
                        }
                    }
                }
            }

            EventWebSurface(title: "Notas") {
                if let notes = event.notes?.moduleTrimmed, !notes.isEmpty {
                    Text(notes).font(.arta(17, .regular)).foregroundStyle(ArtaColor.text).textSelection(.enabled)
                        .fixedSize(horizontal: false, vertical: true)
                } else {
                    Text("Sin notas del equipo.").font(.arta(15, .regular)).foregroundStyle(ArtaColor.muted)
                }
            }

            EventWebSurface(title: "Datos del evento") {
                EventFactsList(facts: facts)
                if let description = event.description?.moduleTrimmed, !description.isEmpty {
                    Text(description)
                        .font(.arta(17, .regular))
                        .foregroundStyle(ArtaColor.text)
                        .fixedSize(horizontal: false, vertical: true)
                        .textSelection(.enabled)
                        .padding(.top, 8)
                }
            }

            // La venta en línea se abre aparte: algunas boleteras no se dejan embeber (igual que la web).
            if let boletera = event.boleteraUrl?.moduleTrimmed, !boletera.isEmpty {
                EventWebSurface(title: "Venta en línea") {
                    Button("Abrir aparte") { openExternal(boletera) }
                        .font(.arta(15, .semibold))
                        .foregroundStyle(ArtaColor.text)
                        .padding(.horizontal, 14)
                        .frame(minHeight: 44)
                        // Relleno tonal suave en vez del contorno gris (ronda 5, 05-12-2026).
                        .background(Capsule().fill(ArtaColor.surface2))
                        .accessibilityIdentifier("event-open-boletera")
                } content: {
                    Text(URL(string: boletera)?.host?.replacingOccurrences(of: "www.", with: "") ?? boletera)
                        .font(.arta(15, .regular))
                        .foregroundStyle(ArtaColor.muted)
                        .lineLimit(1)
                }
            }

            if !backlinks.isEmpty {
                ChatBacklinksCard(links: backlinks)
            }
        }
    }

    /// «Por autorizar · $46,100 · 1 orden · 1 anticipo» (rondas 7 y 8): el monto y cuántas órdenes y anticipos esperan visto
    /// bueno en este evento, lo mismo que cuenta «Te toca a ti» en Inicio.
    @ViewBuilder
    private func poTile(_ event: ArtaEventDetail, orders: [EventPurchaseOrderRef], pendingOrders: Int, pendingAmount: Double, toPay: Double) -> some View {
        let advances = pendingAdvances.count
        let advanceAmount = pendingAdvances.reduce(0) { $0 + ($1.amount?.value ?? 0) }
        let waiting = pendingOrders + advances
        let label = waiting == 0 && toPay > 0 ? "Por pagar" : "Por autorizar"
        let value: String? = waiting > 0 ? HomeText.money(pendingAmount + advanceAmount) : (toPay > 0 ? HomeText.money(toPay) : nil)
        let sub: String = {
            if orders.isEmpty && advances == 0 { return "Sin órdenes todavía" }
            if waiting > 0 {
                var parts: [String] = []
                if pendingOrders > 0 { parts.append(pendingOrders == 1 ? "1 orden" : "\(pendingOrders) órdenes") }
                if advances > 0 { parts.append(advances == 1 ? "1 anticipo" : "\(advances) anticipos") }
                return parts.joined(separator: " · ")
            }
            if toPay > 0 { return "Ya autorizada" }
            return "Nada por autorizar"
        }()
        EventWebTile(label: label, value: value, sub: sub, warn: waiting > 0) {
            openWeb(event, tab: "ocs", label: "Órdenes de compra")
        }
    }

    // MARK: Tareas del evento

    private func tasksPane(_ event: ArtaEventDetail) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            if !event.isClosed && profile?.canCreateTasks != false {
                Button {
                    Haptics.tap()
                    showNewTask = true
                } label: {
                    Label("Nueva tarea del evento", systemImage: "plus")
                }
                // Ronda 9 (defecto 5): el botón principal de Eventos es morado, no el azul del sistema.
                .buttonStyle(ModulePrimaryButtonStyle(module: ModuleTint.style(for: "/events")))
                .accessibilityIdentifier("event-new-task")
            }
            if tasks.isEmpty {
                ModuleEmptyView(icon: "checklist", title: "Sin tareas", message: "Las tareas ligadas a este evento aparecerán aquí.")
                    .frame(minHeight: 240)
            } else {
                ModuleCard(title: "Abiertas", count: openTasks.count) {
                    if openTasks.isEmpty {
                        Text("Todo hecho.").font(.subheadline).foregroundStyle(ArtaColor.muted)
                    } else {
                        taskList(openTasks)
                    }
                }
                if !doneTasks.isEmpty {
                    Button {
                        Haptics.selection()
                        withAnimation(.snappy(duration: 0.25)) { showDone.toggle() }
                    } label: {
                        Label(showDone ? "Ocultar hechas" : "Ver hechas (\(doneTasks.count))",
                              systemImage: showDone ? "chevron.up" : "chevron.down")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(ModuleTint.style(for: "/events").ink)
                            .artaHitArea(dx: ArtaSpace.s, dy: ArtaSpace.m)
                    }
                    .buttonStyle(ArtaPressStyle(scale: 0.97))
                    if showDone {
                        ModuleCard(title: "Hechas", count: doneTasks.count) {
                            taskList(doneTasks)
                        }
                    }
                }
            }
        }
    }

    private func taskList(_ list: [ArtaTask]) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(list) { task in
                Button {
                    router.open(AppRoute.task(task.id))
                } label: {
                    TaskRow(task: task, showEvent: false)
                }
                .buttonStyle(ArtaPressStyle(scale: 0.99))
                if task.id != list.last?.id {
                    ArtaDivider(leading: 36)
                }
            }
        }
    }

    // MARK: Adendum

    /// Las órdenes con esa forma de pago: a quién, a qué cuenta, cuánto y su archivo. Solo lectura:
    /// se crean y se autorizan como cualquier OC, en la web.
    private func adendumPane(_ event: ArtaEventDetail) -> some View {
        let rows = (event.purchaseOrders ?? [])
            .filter(\.isAdendum)
            .sorted { ($0.createdAt ?? "") > ($1.createdAt ?? "") }
        let total = rows.reduce(0.0) { $0 + ($1.amount?.value ?? 0) }
        return VStack(alignment: .leading, spacing: 12) {
            if rows.isEmpty {
                ModuleEmptyView(icon: "banknote", title: "Sin adendas", message: "Cuando se haga una, aparecerá aquí.")
                    .frame(minHeight: 240)
            } else {
                CardSection(title: "Adenda", count: rows.count, items: rows) { po in
                    adendumRow(po)
                }
                FactRow(label: "Monto total", value: Money.mxn(total))
                    .padding(.horizontal, ArtaSpace.xs)
            }
        }
    }

    private func adendumRow(_ po: EventPurchaseOrderRef) -> some View {
        VStack(alignment: .leading, spacing: ArtaSpace.s) {
            HStack(alignment: .top, spacing: ArtaSpace.m) {
                VStack(alignment: .leading, spacing: ArtaSpace.xs) {
                    Text(adendumName(po))
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(ArtaColor.text)
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                    if let account = po.adendumAccount?.moduleTrimmed, !account.isEmpty {
                        Text("Cuenta \(account)")
                            .font(.caption)
                            .monospacedDigit()
                            .foregroundStyle(ArtaColor.muted)
                            .textSelection(.enabled)
                    }
                    if let created = po.createdAt {
                        Text(MDate.dayText(created))
                            .font(.caption)
                            .monospacedDigit()
                            .foregroundStyle(ArtaColor.tertiary)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .layoutPriority(1)
                VStack(alignment: .trailing, spacing: 6) {
                    Text(Money.mxn(po.amount?.value))
                        .font(.subheadline.weight(.semibold))
                        .monospacedDigit()
                        .foregroundStyle(ArtaColor.text)
                        .fixedSize()
                    StatusPill(text: POInfo.statusLabel(po.status), tone: POInfo.statusTone(po.status))
                }
            }
            HStack(spacing: ArtaSpace.l) {
                if let file = po.adendumFileUrl, !file.isEmpty {
                    linkButton(fileLabel(po.adendumFileName, fallback: "Ver archivo"), icon: "paperclip", busy: openingFileId == po.id) {
                        openFile(file, name: po.adendumFileName, id: po.id)
                    }
                }
                // La orden completa (conceptos, comprobantes, quién la autorizó) vive en la web, seleccionada.
                linkButton("Ver orden", icon: "arrow.up.right") {
                    router.open(AppRoute.web(path: "/events/\(eventId)?tab=ocs&po=\(po.id)", title: "Orden de compra"))
                }
                Spacer(minLength: 0)
            }
        }
    }

    private func adendumName(_ po: EventPurchaseOrderRef) -> String {
        if let person = po.adendumPerson?.moduleTrimmed, !person.isEmpty { return person }
        if let vendor = po.vendorName?.moduleTrimmed, !vendor.isEmpty { return vendor }
        return "Sin persona"
    }

    // MARK: Testigos de publicidad

    /// La prueba de que cada anuncio salió. Solo lectura: subirlos sigue siendo del panel web.
    private var testigosPane: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let witnessesError {
                InlineErrorRow(message: witnessesError) {
                    Task { await loadWitnesses() }
                }
            }
            if let witnesses {
                if witnesses.isEmpty {
                    ModuleEmptyView(icon: "photo.on.rectangle", title: "Sin testigos todavía", message: "Cuando se suban, aparecerán aquí.")
                        .frame(minHeight: 240)
                } else {
                    ForEach(witnesses) { witness in
                        witnessCard(witness)
                    }
                }
            } else if witnessesError == nil {
                ProgressView()
                    .tint(ModuleTint.style(for: "/events").ink)
                    .frame(maxWidth: .infinity, minHeight: 160)
            }
        }
        .task {
            if witnesses == nil { await loadWitnesses() }
        }
    }

    private func witnessCard(_ witness: EventWitness) -> some View {
        VStack(alignment: .leading, spacing: ArtaSpace.s) {
            if witness.isImage, let path = witness.fileUrl, let url = ApiConfig.resolve(path) {
                Button {
                    openFile(path, name: witness.fileName ?? witness.title, id: witness.id)
                } label: {
                    AsyncImage(url: url) { phase in
                        switch phase {
                        case .success(let image):
                            image.resizable()
                                .scaledToFit()
                                .frame(maxWidth: .infinity, maxHeight: 280)
                        case .failure:
                            Image(systemName: "photo")
                                .font(.largeTitle)
                                .foregroundStyle(ArtaColor.muted)
                                .frame(maxWidth: .infinity, minHeight: 160)
                                .background(ArtaColor.inset)
                        default:
                            ProgressView()
                                .tint(ModuleTint.style(for: "/events").ink)
                                .frame(maxWidth: .infinity, minHeight: 160)
                                .background(ArtaColor.surface2)
                        }
                    }
                    .clipShape(RoundedRectangle(cornerRadius: ArtaRadius.inner, style: .continuous))
                    .contentShape(Rectangle())
                }
                .buttonStyle(ArtaPressStyle(scale: 0.99))
                .disabled(openingFileId != nil)
                .accessibilityLabel("Foto: \(witness.title ?? witness.mediumLabel)")
            }
            HStack(spacing: ArtaSpace.s) {
                StatusPill(text: witness.mediumLabel)
                if witness.isPublic == true {
                    StatusPill(text: "En el sitio", tone: .ok)
                }
            }
            if let title = witness.title?.moduleTrimmed, !title.isEmpty {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(ArtaColor.text)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let note = witness.note?.moduleTrimmed, !note.isEmpty {
                Text(note)
                    .font(.footnote)
                    .foregroundStyle(ArtaColor.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            let meta = witnessMeta(witness)
            if !meta.isEmpty {
                Text(meta)
                    .font(.caption)
                    .monospacedDigit()
                    .foregroundStyle(ArtaColor.tertiary)
            }
            if !witness.isImage, let file = witness.fileUrl, !file.isEmpty {
                linkButton(fileLabel(witness.fileName, fallback: "Abrir archivo"), icon: "paperclip", busy: openingFileId == witness.id) {
                    openFile(file, name: witness.fileName ?? witness.title, id: witness.id)
                }
            }
            if let link = witness.link?.moduleTrimmed, !link.isEmpty {
                linkButton("Abrir liga", icon: "arrow.up.right") {
                    openExternal(link)
                }
            }
        }
        .artaCard()
    }

    /// «12 sept 2026 · Ana López», lo que haya.
    private func witnessMeta(_ witness: EventWitness) -> String {
        var parts: [String] = []
        let day = MDate.dayText(witness.publishedAt)
        if !day.isEmpty { parts.append(day) }
        if let by = witness.createdBy?.fullName, !by.isEmpty { parts.append(by) }
        return parts.joined(separator: " · ")
    }

    private func fileLabel(_ name: String?, fallback: String) -> String {
        guard let name = name?.moduleTrimmed, !name.isEmpty else { return fallback }
        return name
    }

    /// Acción de texto de una fila (archivo o liga): discreta, con el área de toque completa.
    private func linkButton(_ title: String, icon: String, busy: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: ArtaSpace.xs) {
                if busy {
                    ProgressView().controlSize(.small).tint(ArtaColor.tertiary)
                } else {
                    Image(systemName: icon)
                }
                Text(title).lineLimit(1)
            }
            .font(.footnote.weight(.semibold))
            .foregroundStyle(ArtaColor.text)
            .padding(.vertical, ArtaSpace.xs)
            .artaHitArea(dx: ArtaSpace.xs, dy: ArtaSpace.s)
        }
        .buttonStyle(ArtaPressStyle(scale: 0.97))
        .disabled(openingFileId != nil)
    }

    // MARK: Módulos del evento

    /// `Event.entity`; si una respuesta no lo trae, la entidad activa (de ahí se abrió el evento).
    private func entityOf(_ event: ArtaEventDetail) -> String {
        event.entity ?? EntityContext.entity.rawValue
    }

    private func sees(_ module: EventModule, _ event: ArtaEventDetail) -> Bool {
        profile?.sees(module, in: entityOf(event)) == true
    }

    /// Mismo orden y mismas condiciones que `modules` en la página del evento de la web (01-11-2026):
    /// Resumen, Corrida, Campaña, Formatos, OC, Convenios, Boletera, Tareas, Documentos, Adendum, Testigos.
    private func modules(_ event: ArtaEventDetail) -> [EventModuleTab] {
        let orders = event.purchaseOrders ?? []
        let pendingOrders = orders.filter { $0.status == "PENDING_AUTH" || $0.status == "AUTHORIZED" }.count
        var tabs = [EventModuleTab(key: "overview", label: "Resumen", count: 0, pane: .summary)]
        if sees(.corrida, event) { tabs.append(EventModuleTab(key: "finance", label: "Corrida", count: 0)) }
        if sees(.campaign, event) { tabs.append(EventModuleTab(key: "campaign", label: "Campaña", count: 0)) }
        if sees(.formats, event) { tabs.append(EventModuleTab(key: "checklists", label: "Formatos", count: (event.checklists ?? []).count)) }
        if sees(.po, event) { tabs.append(EventModuleTab(key: "ocs", label: "Órdenes de compra", count: pendingOrders)) }
        if sees(.convenios, event) { tabs.append(EventModuleTab(key: "sponsors", label: "Convenios", count: 0)) }
        if sees(.ticketing, event) { tabs.append(EventModuleTab(key: "ticketing", label: "Boletera", count: 0)) }
        if sees(.tasks, event) { tabs.append(EventModuleTab(key: "tasks", label: "Tareas", count: openTasks.count, pane: .tasks)) }
        if sees(.documents, event) { tabs.append(EventModuleTab(key: "files", label: "Documentos", count: (event.files ?? []).count)) }
        if sees(.adendum, event) {
            tabs.append(EventModuleTab(key: "adendum", label: "Adenda", count: orders.filter(\.isAdendum).count, pane: .adendum))
        }
        if sees(.testigos, event) {
            tabs.append(EventModuleTab(key: "testigos", label: "Testigos de publicidad", count: 0, pane: .testigos))
        }
        return tabs
    }

    /// Barra de la web: Resumen | Producción | Dinero | Venta y, debajo, los módulos del grupo puesto.
    /// Lo nativo se pinta aquí; lo demás se abre en la vista web.
    private func groupBar(_ event: ArtaEventDetail, tabs: [EventModuleTab], selected: Pane) -> some View {
        let groups = Self.tabGroups.compactMap { g -> (key: String, label: String, tabs: [EventModuleTab])? in
            let mods = g.tabs.compactMap { key in tabs.first { $0.key == key } }
            return mods.isEmpty ? nil : (key: g.key, label: g.label, tabs: mods)
        }
        let current = group == "resumen" || groups.contains(where: { $0.key == group }) ? group : "resumen"
        let mods = groups.first { $0.key == current }?.tabs ?? []
        let bar: [(key: String, label: String)] = [(key: "resumen", label: "Resumen")] + groups.map { (key: $0.key, label: $0.label) }
        return VStack(alignment: .leading, spacing: 8) {
            EventGroupBar(groups: bar, selected: current) { key in
                Haptics.selection()
                if key == "resumen" {
                    withAnimation(.snappy(duration: 0.22)) { group = key; pane = .summary }
                    return
                }
                guard let g = groups.first(where: { $0.key == key }) else { return }
                if let native = g.tabs.first(where: { $0.pane != nil }), let target = native.pane {
                    withAnimation(.snappy(duration: 0.22)) { group = key; pane = target }
                } else if let first = g.tabs.first {
                    openWeb(event, tab: first.key, label: first.label)
                }
            }
            if !mods.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 4) {
                        ForEach(mods) { tab in
                            EventSubTab(label: tab.label, count: tab.count, isOn: tab.pane != nil && tab.pane == selected, opensWeb: tab.pane == nil) {
                                if let target = tab.pane {
                                    Haptics.selection()
                                    withAnimation(.snappy(duration: 0.22)) { pane = target }
                                } else {
                                    openWeb(event, tab: tab.key, label: tab.label)
                                }
                            }
                            .accessibilityIdentifier("event-module-\(tab.key)")
                        }
                    }
                    .padding(.horizontal, ArtaLayout.gutter)
                }
                .artaHorizontalEdgeFade(ArtaLayout.gutter)
                .padding(.horizontal, -ArtaLayout.gutter)
            }
        }
    }

    private func openWeb(_ event: ArtaEventDetail, tab: String, label: String) {
        Haptics.tap()
        router.open(AppRoute.web(path: "/events/\(event.id)?tab=\(tab)", title: label))
    }

    // MARK: Datos

    private func load() async {
        do {
            let me = try await ModulesProfileStore.shared.load()
            profile = me
            let detail = try await ApiClient.shared.event(eventId)
            event = detail
            tasks = (try? await ApiClient.shared.eventTasks(eventId)) ?? detail.tasks ?? []
            error = nil
            refreshError = nil
        } catch {
            if !error.isModuleCancellation {
                if event != nil { refreshError = error.userMessage } else { self.error = error.userMessage }
            }
        }
        loading = false
        // Sin permiso o con un API viejo, la lista queda vacía y el mosaico cuenta solo órdenes.
        pendingAdvances = ((try? await ApiClient.shared.pendingAdvances()) ?? [])
            .filter { $0.isPending && ($0.eventId == eventId || $0.event?.id == eventId) }
        // API viejo o sin acceso: la sección simplemente no aparece.
        if let links = try? await ApiClient.shared.refBacklinks(kind: ChatRefKind.event.rawValue, id: eventId) {
            backlinks = links
        }
        // Tirar para actualizar con la pestaña abierta; la primera carga la pide la pestaña.
        if pane == .testigos { await loadWitnesses() }
    }

    /// Aparte del evento: si falla, lo demás sigue. Un API aún sin la ruta (404) se lee como «sin testigos».
    private func loadWitnesses() async {
        do {
            witnesses = try await ApiClient.shared.eventWitnesses(eventId)
            witnessesError = nil
        } catch {
            if error.isModuleCancellation { return }
            if let api = error as? ApiError, api.status == 404 {
                witnesses = []
                witnessesError = nil
            } else {
                witnessesError = error.userMessage
            }
        }
    }

    /// Baja el archivo con la sesión y lo abre con Vista Rápida (foto, PDF, Excel…).
    private func openFile(_ path: String, name: String?, id: String) {
        Haptics.tap()
        openingFileId = id
        Task {
            do {
                previewURL = try await ModuleFiles.download(path, name: name)
            } catch {
                if !error.isModuleCancellation { refreshError = error.userMessage }
            }
            openingFileId = nil
        }
    }

    /// Liga externa (boletera, publicación de un testigo): solo http(s), en el navegador.
    private func openExternal(_ raw: String) {
        guard let url = URL(string: raw), let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http" else { return }
        Haptics.tap()
        openURL(url)
    }

    private func openChat() async {
        openingChat = true
        chatError = nil
        do {
            let channelId = try await ApiClient.shared.openEventChannel(eventId)
            Haptics.tap()
            router.open(AppRoute.chat(channelId: channelId, messageId: nil))
        } catch {
            Haptics.error()
            chatError = error.userMessage
        }
        openingChat = false
    }
}

/// Un módulo del evento. `key` es la pestaña de la web (`?tab=`); con `pane` se pinta aquí mismo.
private struct EventModuleTab: Identifiable {
    let key: String
    let label: String
    let count: Int
    var pane: EventDetailView.Pane?
    var id: String { key }
}
