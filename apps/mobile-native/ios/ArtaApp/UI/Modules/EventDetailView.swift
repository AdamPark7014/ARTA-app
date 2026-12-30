import QuickLook
import SwiftUI

/// Hub del evento: Resumen, Tareas, Addendums y Testigos nativos; el resto de pestañas de la web
/// (`apps/web/app/(app)/events/[id]/page.tsx`) se abren en la vista web.
struct EventDetailView: View {
    let eventId: String

    /// Lo que se pinta aquí mismo; los demás módulos se abren en la vista web.
    enum Pane {
        case summary, tasks, adendum, testigos
        /// Nativas desde el 12-12-2026 (antes abrían la web).
        case checklist, campaign, orders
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
    /// «Nuevo addendum» nativo (12-12-2026).
    @State private var showNewAdendum = false
    @State private var adendumSent = false
    /// «Solicitar orden de compra» nativo (30-12-2026).
    @State private var showNewOrder = false
    @State private var orderSent = false
    @State private var showDone = false
    /// «Mencionado en el chat» (docs/CHAT-V2-CONTRATO.md §9). Sin ninguno, la sección no aparece.
    @State private var backlinks: [ChatBacklink] = []
    /// `GET testigos/event/:id`; `nil` hasta que se abre la pestaña por primera vez.
    /// Anticipos de este evento que esperan aprobación: «Por autorizar» cuenta órdenes y anticipos (ronda 8, defecto 8).
    @State private var pendingAdvances: [AdvanceRow] = []
    @State private var witnesses: [EventWitness]?
    @State private var witnessesError: String?
    @State private var previewURL: URL?
    /// Addendum o testigo cuyo archivo se está bajando para abrirlo.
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
        case .summary, .tasks, .testigos: return "resumen"
        case .adendum: return "adendums"
        case .checklist: return "checklist"
        case .campaign: return "campana"
        case .orders: return "ordenes"
        }
    }

    /// `TAB_GROUPS` de la web (EventTabBar). Minuta del 09-12-2026: cinco secciones al mismo nivel y sin pantallas
    /// anidadas: Resumen, Checklist, Campaña publicitaria, Órdenes de compra y Addendums. 12-12-2026: en la barra van cortas
    /// («Campaña», «Órdenes»): las cinco caben sin «Campaña…»; la pantalla que abren conserva el nombre completo.
    private static let tabGroups: [(key: String, label: String, tabs: [String])] = [
        ("checklist", "Checklist", ["checklists"]),
        ("campana", "Campaña", ["campaign"]),
        ("ordenes", "Órdenes", ["ocs"]),
        ("adendums", "Addendums", ["adendum"]),
    ]

    private static func initialPane(for tab: String?) -> Pane {
        switch tab ?? "" {
        case "adendum": return .adendum
        case "checklists": return .checklist
        case "campaign": return .campaign
        case "ocs": return .orders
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
        .sheet(isPresented: $showNewAdendum) {
            AdendumFormSheet(eventId: eventId) {
                adendumSent = true
                Task { await load() }
            }
        }
        .sheet(isPresented: $showNewOrder) {
            NewOrderSheet(eventId: eventId, eventName: event?.name ?? "", signerName: profile?.fullName ?? "") {
                orderSent = true
                Task { await load() }
            }
        }
        .alert("Orden enviada a autorizar", isPresented: $orderSent) {
            Button("Listo", role: .cancel) {}
        } message: {
            Text("Quien autoriza la verá en sus órdenes por autorizar.")
        }
        .alert("Addendum enviado a autorizar", isPresented: $adendumSent) {
            Button("Listo", role: .cancel) {}
        } message: {
            Text("Arturo lo verá en sus órdenes por autorizar.")
        }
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
                case .checklist:
                    EventChecklistPane(
                        event: event,
                        canCreate: profile.map { Rbac.canCreateFormats($0.access, entityOf(event)) } ?? false,
                        open: { c in
                            router.open(AppRoute.web(path: "/events/\(event.id)?tab=checklists&checklist=\(c.id)", title: c.title ?? "Formato"))
                        },
                        openAll: { openWeb(event, tab: "checklists", label: "Checklist") }
                    )
                    .transition(.opacity)
                case .campaign:
                    EventCampaignPane(
                        event: event,
                        canEdit: profile.map { Rbac.canEditCampaign($0.access, entityOf(event)) } ?? false,
                        openWeb: { openWeb(event, tab: "campaign", label: "Campaña publicitaria") }
                    )
                    .transition(.opacity)
                case .orders:
                    EventOrdersPane(
                        event: event,
                        canRequest: profile?.can("po.edit") == true,
                        open: { po in openOrder(event, po) },
                        request: {
                            Haptics.tap()
                            showNewOrder = true
                        }
                    )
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
        // Contabilidad (Adam, 30-12-2026): del evento, solo su dinero; ni formatos, ni venta en línea, ni chat.
        let moneyOnly = !sees(.formats, event)
        let next = moneyOnly ? nil : EventNextSteps.build(
            event: event,
            openTasks: openTasks,
            canAddFormats: createsFormats,
            seesFormats: sees(.formats, event),
            seesTasks: sees(.tasks, event),
            canAuthorizePo: profile?.authorizesPO(entity: entityOf(event)) == true,
            openFormats: { ver in
                // Igual que Android: «agregar» se llena en la web; lo demás abre la sección nativa de Checklist.
                if ver == "agregar" {
                    router.open(AppRoute.web(path: "/events/\(event.id)?tab=checklists&ver=agregar", title: "Formatos"))
                } else {
                    Haptics.selection()
                    withAnimation(.snappy(duration: 0.22)) { group = "checklist"; pane = .checklist }
                }
            },
            openChecklist: { c in
                router.open(AppRoute.web(path: "/events/\(event.id)?tab=checklists&checklist=\(c.id)", title: c.title ?? "Formato"))
            },
            openOrders: { showOrders() },
            openTasksPane: { router.select(.tareas) }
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
        // Contabilidad no necesita horario ni funciones; la fecha ya está en la cabecera.
        if moneyOnly { facts.removeAll { ["Fecha del evento", "Horario", "Funciones"].contains($0.0) } }
        if let artist = event.artist, !artist.isEmpty, artist != event.name { facts.insert(("Artista", artist), at: 0) }
        return VStack(alignment: .leading, spacing: 12) {
            if let next {
                EventNextInk(steps: next)
            }

            if anyFigure {
                HStack(spacing: 12) {
                    if !checklists.isEmpty && !moneyOnly {
                        EventWebTile(label: "Formatos", value: "\(ready) de \(checklists.count)",
                                     sub: todo > 0 ? "\(todo) por terminar" : review > 0 ? "\(review) por autorizar" : "Todos terminados") {
                            Haptics.selection()
                            withAnimation(.snappy(duration: 0.22)) { group = "checklist"; pane = .checklist }
                        }
                    }
                    if showPo {
                        poTile(event, orders: orders, pendingOrders: pendingOrders, pendingAmount: pendingAmount, toPay: toPay)
                    }
                    if moneyOnly { paidTile(orders.filter { $0.status == "PAID" }) }
                }
                .fixedSize(horizontal: false, vertical: true)
            }

            // Minuta 09-12-2026: el cierre (venta, inversión, resultado, aforo, socios) se llena en la web; aquí, la entrada.
            if showsClosing(event) {
                EventWebSurface(title: "Cierre del evento") {
                    Button("Abrir") {
                        Haptics.tap()
                        router.open(AppRoute.web(path: "/events/\(event.id)", title: "Cierre del evento"))
                    }
                    .font(.arta(15, .semibold))
                    .foregroundStyle(ArtaColor.text)
                    .padding(.horizontal, 14)
                    .frame(minHeight: 44)
                    .background(Capsule().fill(ArtaColor.surface2))
                    .accessibilityIdentifier("event-open-cierre")
                } content: {
                    Text("Venta, inversión, resultado, aforo y socios.")
                        .font(.arta(15, .regular))
                        .foregroundStyle(ArtaColor.muted)
                }
            }

            // Minuta 09-12-2026: sin «formatos atrasados» ni «Notas» en el Resumen (igual que la web).

            EventWebSurface(title: "Datos del evento") {
                EventFactsList(facts: facts)
                if let description = event.description?.moduleTrimmed, !description.isEmpty, !moneyOnly {
                    Text(description)
                        .font(.arta(17, .regular))
                        .foregroundStyle(ArtaColor.text)
                        .fixedSize(horizontal: false, vertical: true)
                        .textSelection(.enabled)
                        .padding(.top, 8)
                }
            }

            // La venta en línea se abre aparte: algunas boleteras no se dejan embeber (igual que la web).
            if let boletera = event.boleteraUrl?.moduleTrimmed, !boletera.isEmpty, !moneyOnly {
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

            if !backlinks.isEmpty && !moneyOnly {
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
                // La cifra junta órdenes y addendums: se dice cuántos hay de cada uno.
                let adendums = orders.filter { $0.status == "PENDING_AUTH" && $0.paymentMethod == "ADENDUM" }.count
                let plain = pendingOrders - adendums
                if plain > 0 { parts.append(plain == 1 ? "1 orden" : "\(plain) órdenes") }
                if adendums > 0 { parts.append(adendums == 1 ? "1 addendum" : "\(adendums) addendums") }
                if advances > 0 { parts.append(advances == 1 ? "1 anticipo" : "\(advances) anticipos") }
                return parts.joined(separator: " · ")
            }
            if toPay > 0 { return "Ya autorizada" }
            return "Nada por autorizar"
        }()
        EventWebTile(label: label, value: value, sub: sub, warn: waiting > 0) {
            showOrders()
        }
    }

    /// Lo ya pagado del evento, para contabilidad.
    private func paidTile(_ paid: [EventPurchaseOrderRef]) -> some View {
        let total = paid.reduce(0) { $0 + ($1.amount?.value ?? 0) }
        return EventWebTile(label: "Pagado", value: paid.isEmpty ? nil : HomeText.money(total),
                            sub: paid.isEmpty ? "Sin pagos todavía" : paid.count == 1 ? "1 pago" : "\(paid.count) pagos") {
            showOrders()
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

    // MARK: Addendums

    /// Las órdenes con esa forma de pago: a quién, a qué cuenta, cuánto y su archivo. 12-12-2026: se piden aquí mismo con
    /// «Nuevo addendum» (hoja nativa, quien puede hacer OC: JP, Chacho y Arturo) y arriba va «A quién le paga la boletera».
    private func adendumPane(_ event: ArtaEventDetail) -> some View {
        let rows = (event.purchaseOrders ?? [])
            .filter(\.isAdendum)
            .sorted { ($0.createdAt ?? "") > ($1.createdAt ?? "") }
        let canCreate = !event.isClosed && profile?.can("po.edit") == true
        return VStack(alignment: .leading, spacing: 12) {
            if canCreate {
                Button {
                    showNewAdendum = true
                } label: {
                    Label("Nuevo addendum", systemImage: "plus")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .tint(ModuleTint.style(tab: .eventos).ink)
                .accessibilityIdentifier("adendum-new")
            }
            if rows.isEmpty {
                ModuleEmptyView(
                    icon: "banknote",
                    title: "Sin addendums",
                    message: canCreate
                        ? "Un addendum le pide a la boletera que pague a alguien con lo recaudado. Lleva a quién, cuánto, por qué y cómo se paga."
                        : "Cuando se haga uno, aparecerá aquí."
                )
                .frame(minHeight: 240)
            } else {
                if !Adendums.byPerson(rows).isEmpty {
                    AdendumSummaryCard(rows: rows)
                }
                CardSection(title: "Addendums", count: rows.count, items: rows) { po in
                    adendumRow(po)
                }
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
                    Text(POInfo.paymentLabel(PayRules.effective(po.paymentMethod, po.adendumMethod)))
                        .font(.caption)
                        .foregroundStyle(ArtaColor.muted)
                    if let account = PayRules.accountLine(po.payBank, po.adendumAccount) {
                        Text(account)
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
                // El addendum mismo: ahí se autoriza y se paga.
                linkButton("Ver addendum", icon: "arrow.up.right") {
                    if let event { openOrder(event, po) }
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
    /// Resumen, Corrida, Campaña, Formatos, OC, Convenios, Boletera, Tareas, Documentos, Addendums, Testigos.
    private func modules(_ event: ArtaEventDetail) -> [EventModuleTab] {
        let orders = event.purchaseOrders ?? []
        let pendingOrders = orders.filter { $0.status == "PENDING_AUTH" || $0.status == "AUTHORIZED" }.count
        var tabs = [EventModuleTab(key: "overview", label: "Resumen", count: 0, pane: .summary)]
        // Minuta del 09-12-2026: Corrida, Convenios, Boletera, Tareas, Documentos y Testigos ya no son pestañas.
        if sees(.formats, event) {
            tabs.append(EventModuleTab(key: "checklists", label: "Checklist", count: (event.checklists ?? []).count, pane: .checklist))
        }
        if sees(.campaign, event) { tabs.append(EventModuleTab(key: "campaign", label: "Campaña publicitaria", count: 0, pane: .campaign)) }
        if sees(.po, event) { tabs.append(EventModuleTab(key: "ocs", label: "Órdenes de compra", count: pendingOrders, pane: .orders)) }
        if sees(.adendum, event) {
            tabs.append(EventModuleTab(key: "adendum", label: "Addendums", count: orders.filter(\.isAdendum).count, pane: .adendum))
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
            // Cada sección lleva un solo módulo: sin segunda tira (minuta 09-12-2026).
            if mods.count > 1 {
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

    /// El cierre lo ven dirección y quien ve finanzas, cuando el evento ya pasó o se cerró (igual que la web).
    private func showsClosing(_ event: ArtaEventDetail) -> Bool {
        guard let me = profile, me.isDirection || me.can("finance.view") || me.can("finanzas.view") else { return false }
        if event.isClosed { return true }
        guard let raw = event.startsAt else { return false }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let start = f.date(from: raw) ?? ISO8601DateFormatter().date(from: raw)
        return start.map { $0 < Date() } ?? false
    }

    /// La sección Órdenes (nativa) desde el mosaico y desde «Lo siguiente».
    private func showOrders() {
        Haptics.selection()
        withAnimation(.snappy(duration: 0.22)) { group = "ordenes"; pane = .orders }
    }

    /// Una orden por autorizar, para quien autoriza, se abre en Aprobaciones (nativa); las demás, en su ficha de la web.
    private func openOrder(_ event: ArtaEventDetail, _ po: EventPurchaseOrderRef) {
        // Quien la autoriza o la paga la abre en Aprobaciones (nativa); los demás, en su página.
        let path = "/purchase-orders/\(po.id)"
        let mine = (po.status == "PENDING_AUTH" && profile?.authorizesPO(entity: entityOf(event)) == true)
            || (po.status == "AUTHORIZED" && profile?.canMarkPaid == true)
        router.open(mine ? AppRoute.approvals(focus: po.id, web: path)
            : AppRoute.web(path: path, title: po.isAdendum ? "Addendum" : "Orden de compra"))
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
