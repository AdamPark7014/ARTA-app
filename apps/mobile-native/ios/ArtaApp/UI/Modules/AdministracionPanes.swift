import QuickLook
import SwiftUI
import UniformTypeIdentifiers

// Administración, las dos secciones que traen lo suyo: Comprobantes (lo que antes era Finanzas) y Excel.

// MARK: - Comprobantes

/// Lo autorizado que falta pagar, lo pagado con su comprobante y los anticipos. Subir un comprobante no sale de aquí.
struct AdminProofsPane: View {
    let entity: String
    let tick: Int
    let canPay: Bool
    /// Dentro de un evento, solo lo suyo.
    var eventId: String?
    let say: (String) -> Void

    private enum Kind: String, CaseIterable { case toPay = "Por pagar", paid = "Pagado", advances = "Anticipos" }

    @EnvironmentObject private var router: AppRouter
    @State private var kind: Kind = .toPay
    @State private var period: Administracion.Period = .month
    @State private var data: FinanceSummary?
    @State private var error: String?
    @State private var reload = 0
    @State private var busyId: String?
    @State private var target: FinanceOrder?
    @State private var picking = false
    @State private var previewURL: URL?

    var body: some View {
        VStack(alignment: .leading, spacing: ArtaSpace.m) {
            ArtaSegmented(options: Kind.allCases, selection: $kind, title: { $0.rawValue })
            // Lo que falta pagar no depende del periodo.
            if kind != .toPay {
                Picker("Periodo", selection: $period) {
                    ForEach(Administracion.Period.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.menu)
                .frame(minHeight: 44)
            }
            if let data {
                if let error { InlineErrorRow(message: error) { reload += 1 } }
                if kind == .advances {
                    advances((data.advances ?? []).filter { eventId == nil || $0.event?.id == eventId })
                } else {
                    orders(((kind == .toPay ? data.toPay : data.paid) ?? []).filter { eventId == nil || $0.event?.id == eventId })
                }
            } else if let error {
                ModuleErrorView(message: error, module: AdministracionView.module) { reload += 1 }
            } else {
                ProgressView().frame(maxWidth: .infinity, minHeight: 160)
            }
        }
        .task(id: "\(period.rawValue)-\(tick)-\(reload)") { await load() }
        .quickLookPreview($previewURL)
        .fileImporter(isPresented: $picking, allowedContentTypes: [.pdf, .image]) { result in
            if case let .success(url) = result, let order = target { Task { await upload(url, order) } }
        }
    }

    @ViewBuilder
    private func orders(_ list: [FinanceOrder]) -> some View {
        if list.isEmpty {
            ModuleEmptyView(
                icon: "doc.text",
                title: kind == .toPay ? "Nada por pagar" : "Sin pagos en este periodo",
                message: kind == .toPay ? "Cuando se autorice una orden, aparece aquí hasta que se pague." : "Prueba con otro periodo arriba."
            )
            .frame(minHeight: 240)
        } else {
            CardSection(items: list) { o in
                VStack(alignment: .leading, spacing: ArtaSpace.s) {
                    Button {
                        Haptics.tap()
                        if kind == .toPay && canPay {
                            router.open(.approvals(focus: o.id, web: "/purchase-orders/\(o.id)"))
                        } else {
                            router.open(.web(path: "/purchase-orders/\(o.id)", title: "Orden de compra"))
                        }
                    } label: {
                        VStack(alignment: .leading, spacing: 3) {
                            TitleAmount(title: o.vendorName?.moduleTrimmed.nilIfEmpty ?? o.rubro ?? "Orden de compra", amount: o.amount)
                            if let event = o.event { Text(event.name).font(.subheadline).foregroundStyle(ArtaColor.muted).lineLimit(2) }
                            Text(detail(o)).font(.caption).foregroundStyle(ArtaColor.muted)
                        }
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(ArtaPressStyle(scale: 0.99))
                    .accessibilityHint("Abre la orden")
                    if let proof = o.proofs?.first {
                        action("Ver comprobante", id: o.id) { openFile(proof.fileUrl, id: o.id) }
                    } else if o.needsProof == true && kind == .toPay {
                        // Como en la web: se sube desde «Por pagar»; en lo ya pagado solo se avisa que falta.
                        action("Subir comprobante", id: o.id) {
                            target = o
                            picking = true
                        }
                    } else if o.needsProof == true {
                        Text("Falta el comprobante").font(.caption).foregroundStyle(ArtaColor.danger)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func advances(_ list: [FinanceAdvance]) -> some View {
        if list.isEmpty {
            ModuleEmptyView(icon: "banknote", title: "Sin anticipos en el periodo", message: "Aquí salen los aprobados por pagar y los pagados.")
                .frame(minHeight: 240)
        } else {
            CardSection(items: list) { a in
                VStack(alignment: .leading, spacing: 3) {
                    TitleAmount(title: a.label?.moduleTrimmed.nilIfEmpty ?? "Anticipo", amount: a.amount)
                    if let event = a.event { Text(event.name).font(.subheadline).foregroundStyle(ArtaColor.muted) }
                    Text(a.status == "PAID" ? "Pagado" + (a.paidAt.map { " el \(MDate.dayText($0))" } ?? "") : "Por pagar")
                        .font(.caption).foregroundStyle(ArtaColor.muted)
                    if let url = a.proofUrl, !url.isEmpty { action("Ver comprobante", id: a.id) { openFile(url, id: a.id) } }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    private func detail(_ o: FinanceOrder) -> String {
        let paid = kind == .paid
        let day = (paid ? o.paidAt : o.authorizedAt).map { (paid ? "pagada el " : "autorizada el ") + MDate.dayText($0) }
        return [o.paymentLabel?.nilIfEmpty, day].compactMap { $0 }.joined(separator: " · ")
    }

    private func action(_ title: String, id: String, run: @escaping () -> Void) -> some View {
        Button(action: run) {
            HStack {
                if busyId == id { ProgressView().controlSize(.small) }
                Text(title)
            }
            .frame(maxWidth: .infinity, minHeight: 32)
        }
        .buttonStyle(.bordered)
        .disabled(busyId != nil)
    }

    private func load() async {
        let r = Administracion.range(of: period, today: artaNow(), calendar: ArtaClock.calendar)
        do {
            data = try await ApiClient.shared.financeSummary(entity: entity, from: MDate.ymdString(r.from), to: MDate.ymdString(r.to))
            error = nil
        } catch {
            if !error.isModuleCancellation { self.error = error.userMessage }
        }
    }

    private func upload(_ url: URL, _ order: FinanceOrder) async {
        guard busyId == nil, let eventId = order.event?.id else { return }
        guard let file = ModuleFiles.read(url) else { return say("No se pudo leer el archivo. Intenta con otro.") }
        busyId = order.id
        defer { busyId = nil }
        do {
            let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("comprobante-\(UUID().uuidString)")
            try file.data.write(to: tmp)
            defer { try? FileManager.default.removeItem(at: tmp) }
            let up = try await ApiClient.shared.uploadFile("uploads", fileURL: tmp, filename: file.name, mime: file.mime,
                                                           fields: ["eventId": eventId, "module": "oc"])
            try await ApiClient.shared.addOrderProof(order.id, fileUrl: up.url, amount: order.amount)
            Haptics.success()
            say("Comprobante guardado")
            reload += 1
        } catch {
            Haptics.error()
            say(error.userMessage)
        }
    }

    private func openFile(_ path: String, id: String) {
        Haptics.tap()
        busyId = id
        Task {
            do { previewURL = try await ModuleFiles.download(path, name: nil) } catch { say(error.userMessage) }
            busyId = nil
        }
    }
}

// MARK: - Excel

/// Los Excel de contabilidad: se crean, se bajan, se trabajan en Excel y se vuelven a subir. El que se sube reemplaza al anterior; no se
/// guardan versiones.
struct AdminExcelPane: View {
    let tick: Int
    let say: (String) -> Void

    @State private var files: [AdminFile]?
    @State private var error: String?
    @State private var reload = 0
    /// Lo que está trabajando: el id de un archivo, «nuevo» o «subir».
    @State private var busy: String?
    @State private var naming = false
    @State private var renaming: AdminFile?
    @State private var name = ""
    @State private var deleting: AdminFile?
    @State private var picking = false
    /// Al que se le suben los cambios; `nil` = uno nuevo.
    @State private var replacing: AdminFile?
    @State private var saving = false
    @State private var savingURL: URL?
    @State private var previewURL: URL?

    private static let excel = UTType(filenameExtension: "xlsx") ?? .spreadsheet

    var body: some View {
        VStack(alignment: .leading, spacing: ArtaSpace.m) {
            if let files {
                if let error { InlineErrorRow(message: error) { reload += 1 } }
                HStack(spacing: 8) {
                    Button { ask(nil) } label: { label("Nuevo Excel", key: "nuevo") }
                        .buttonStyle(ModulePrimaryButtonStyle(module: AdministracionView.module))
                        .accessibilityIdentifier("excel-nuevo")
                    Button {
                        replacing = nil
                        picking = true
                    } label: { label("Subir Excel", key: "subir").frame(maxWidth: .infinity, minHeight: 32) }
                        .buttonStyle(.bordered)
                        .buttonBorderShape(.capsule)
                }
                .disabled(busy != nil)
                if files.isEmpty {
                    ModuleEmptyView(icon: "tablecells", title: "Sin archivos de Excel",
                                    message: "Crea uno o sube el que ya usas. Se baja, se trabaja en Excel y se vuelve a subir.")
                        .frame(minHeight: 240)
                } else {
                    CardSection(items: files) { row($0) }
                }
            } else if let error {
                ModuleErrorView(message: error, module: AdministracionView.module) { reload += 1 }
            } else {
                ProgressView().frame(maxWidth: .infinity, minHeight: 160)
            }
        }
        .task(id: "\(tick)-\(reload)") { await load() }
        .quickLookPreview($previewURL)
        .fileImporter(isPresented: $picking, allowedContentTypes: [Self.excel]) { result in
            if case let .success(url) = result { upload(url, to: replacing) }
        }
        .background {
            Color.clear.fileMover(isPresented: $saving, file: savingURL) { result in
                if case .success = result { say("Guardado. Al terminar, súbelo con «Subir cambios».") }
            }
        }
        .alert(renaming == nil ? "Nuevo Excel" : "Cambiar nombre", isPresented: $naming) {
            TextField("Ej. Contabilidad enero 2027", text: $name)
            Button(renaming == nil ? "Crear" : "Guardar") { saveName() }
            Button("Cancelar", role: .cancel) {}
        }
        .alert("¿Eliminar «\(deleting?.name ?? "")»?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), presenting: deleting) { f in
            Button("Eliminar", role: .destructive) {
                run(f.id) {
                    try await ApiClient.shared.deleteAdminFile(f.id)
                    return "«\(f.name)» eliminado"
                }
            }
            Button("Cancelar", role: .cancel) {}
        }
    }

    private func row(_ f: AdminFile) -> some View {
        VStack(alignment: .leading, spacing: ArtaSpace.s) {
            HStack(alignment: .top) {
                Button { download(f) { previewURL = $0 } } label: {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(f.name).font(.subheadline.weight(.semibold)).foregroundStyle(ArtaColor.text).lineLimit(2)
                        Text([MDate.dayText(f.updatedAt).nilIfEmpty, f.updatedBy?.fullName, Administracion.sizeLabel(f.sizeBytes ?? 0)]
                            .compactMap { $0 }.joined(separator: ", "))
                            .font(.caption).foregroundStyle(ArtaColor.muted)
                    }
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(ArtaPressStyle(scale: 0.99))
                .accessibilityHint("Abre el Excel")
                Menu {
                    Button("Cambiar nombre", systemImage: "pencil") { ask(f) }
                    Button("Eliminar", systemImage: "trash", role: .destructive) { deleting = f }
                } label: {
                    Image(systemName: "ellipsis").frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .accessibilityLabel("Más acciones de \(f.name)")
            }
            HStack(spacing: 8) {
                Button {
                    download(f) {
                        savingURL = $0
                        saving = true
                    }
                } label: { Text("Descargar").frame(maxWidth: .infinity, minHeight: 32) }
                Button {
                    replacing = f
                    picking = true
                } label: { label("Subir cambios", key: f.id).frame(maxWidth: .infinity, minHeight: 32) }
            }
            .buttonStyle(.bordered)
        }
        .disabled(busy != nil)
    }

    private func label(_ title: String, key: String) -> some View {
        HStack {
            if busy == key { ProgressView().controlSize(.small) }
            Text(title).lineLimit(1).minimumScaleFactor(0.8)
        }
    }

    private func ask(_ file: AdminFile?) {
        renaming = file
        name = file.map { $0.name.hasSuffix(".xlsx") ? String($0.name.dropLast(5)) : $0.name } ?? ""
        naming = true
    }

    private func saveName() {
        let clean = String(name.moduleTrimmed.prefix(120))
        guard !clean.isEmpty else { return }
        if let f = renaming {
            run(f.id) {
                try await ApiClient.shared.renameAdminFile(f.id, name: clean)
                return "Nombre cambiado"
            }
        } else {
            run("nuevo") {
                let created = try await ApiClient.shared.createAdminFile(name: clean)
                return "«\(created.name)» creado. Descárgalo para trabajarlo."
            }
        }
    }

    private func upload(_ url: URL, to target: AdminFile?) {
        guard let file = ModuleFiles.read(url) else { return say("No se pudo leer el archivo. Intenta con otro.") }
        if let problem = Administracion.excelProblem(name: file.name, size: file.data.count) { return say(problem) }
        run(target?.id ?? "subir") {
            let saved = try await ApiClient.shared.uploadAdminFile(data: file.data, filename: file.name, replacing: target?.id)
            return "«\(saved.name)» \(target == nil ? "subido" : "actualizado")"
        }
    }

    private func download(_ f: AdminFile, then: @escaping (URL) -> Void) {
        guard busy == nil else { return }
        busy = f.id
        Task {
            do { then(try await ModuleFiles.download(Administracion.downloadPath(f.id), name: f.name)) } catch { say(error.userMessage) }
            busy = nil
        }
    }

    private func run(_ key: String, _ work: @escaping () async throws -> String) {
        guard busy == nil else { return }
        busy = key
        Task {
            do {
                let text = try await work()
                Haptics.success()
                say(text)
                reload += 1
            } catch {
                Haptics.error()
                say(error.userMessage)
            }
            busy = nil
        }
    }

    private func load() async {
        do {
            files = try await ApiClient.shared.adminFiles()
            error = nil
        } catch {
            if !error.isModuleCancellation { self.error = error.userMessage }
        }
    }
}
