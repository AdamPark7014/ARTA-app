import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

// Addendums nativos (Adam, 12-12-2026: «mejora el tema de adendums que sea rápido, eficiente y bien hecho»).
//
// Un addendum es la solicitud a la boletera para que pague a un tercero (artista, proveedor del show…) con lo recaudado en
// taquilla, en lugar de que salga de ARTA; se descuenta en la liquidación del evento. En el API es una orden de compra con
// forma de pago ADENDUM (rubro «artes», beneficiario «OTRO», una partida), igual que la ventana «Nuevo addendum» de la web:
// se crea «por autorizar» y Arturo la autoriza como cualquier OC.

extension Adendums {
    /// Lo que cuenta para el cierre: todo menos lo no autorizado y lo cancelado.
    static func live(_ rows: [EventPurchaseOrderRef]) -> [EventPurchaseOrderRef] {
        rows.filter { $0.isAdendum && $0.status != "REJECTED" && $0.status != "CANCELLED" }
    }

    /// «A quién le paga la boletera»: suma por persona, de mayor a menor.
    static func byPerson(_ rows: [EventPurchaseOrderRef]) -> [(name: String, amount: Double)] {
        var sums: [String: Double] = [:]
        for po in live(rows) {
            let raw = (po.adendumPerson ?? po.vendorName ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            sums[raw.isEmpty ? "Sin nombre" : raw, default: 0] += po.amount?.value ?? 0
        }
        return sums.map { (name: $0.key, amount: $0.value) }.sorted { $0.amount > $1.amount || ($0.amount == $1.amount && $0.name < $1.name) }
    }
}

// MARK: - Resumen con barras

/// Una barra por persona, proporcional a lo que se le pidió pagar a la boletera, y el total del evento.
struct AdendumSummaryCard: View {
    let rows: [EventPurchaseOrderRef]

    var body: some View {
        let people = Adendums.byPerson(rows)
        let top = people.first?.amount ?? 0
        let total = people.reduce(0) { $0 + $1.amount }
        let tint = ModuleTint.style(tab: .eventos).ink
        return VStack(alignment: .leading, spacing: ArtaSpace.m) {
            Text("A quién le paga la boletera")
                .font(.headline)
                .foregroundStyle(ArtaColor.text)
            ForEach(people, id: \.name) { person in
                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(person.name)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(ArtaColor.text)
                            .lineLimit(2)
                        Spacer(minLength: ArtaSpace.s)
                        Text(Money.mxn(person.amount))
                            .font(.subheadline.weight(.semibold))
                            .monospacedDigit()
                            .foregroundStyle(ArtaColor.text)
                    }
                    GeometryReader { proxy in
                        let fraction = top > 0 ? person.amount / top : 0
                        ZStack(alignment: .leading) {
                            Capsule().fill(ArtaColor.surface2)
                            Capsule().fill(tint).frame(width: max(6, proxy.size.width * fraction))
                        }
                    }
                    .frame(height: 8)
                    .accessibilityHidden(true)
                }
                .accessibilityElement(children: .combine)
            }
            Divider()
            HStack {
                Text("Total del evento").font(.subheadline).foregroundStyle(ArtaColor.muted)
                Spacer()
                Text(Money.mxn(total)).font(.headline).monospacedDigit().foregroundStyle(ArtaColor.text)
            }
        }
        .padding(ArtaSpace.l)
        .background(ArtaColor.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

// MARK: - Nuevo addendum

/// Hoja nativa (formulario del sistema) para pedir un addendum: a quién, cuánto, por qué, cómo se paga y su archivo opcional. Las
/// reglas y el cuerpo del pedido viven en `NewAdendum`.
struct AdendumFormSheet: View {
    let eventId: String
    let onCreated: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var form = NewAdendum.Form()
    @State private var submitted = false
    @State private var askDiscard = false
    @State private var fileURL: URL?
    @State private var fileName: String?
    @State private var photoItem: PhotosPickerItem?
    @State private var showFiles = false
    @State private var sending = false
    @State private var error: String?
    @FocusState private var focus: Field?

    private enum Field { case person, amount, concept }

    private var problems: NewAdendum.Problems { submitted ? NewAdendum.validate(form) : .init() }
    private var dirty: Bool { form != NewAdendum.Form() }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Persona o empresa", text: $form.person)
                        .textContentType(.name)
                        .focused($focus, equals: .person)
                        .submitLabel(.next)
                        .onSubmit { focus = .amount }
                        .accessibilityIdentifier("adendum-person")
                    FieldProblem(problems.person)
                } header: {
                    Text("A quién se le paga")
                }
                Section {
                    TextField("$0.00", text: $form.amount)
                        .keyboardType(.decimalPad)
                        .monospacedDigit()
                        .focused($focus, equals: .amount)
                        .accessibilityIdentifier("adendum-amount")
                    FieldProblem(problems.amount)
                } header: {
                    Text("Monto")
                } footer: {
                    if let amount = Adendums.parseAmount(form.amount) { Text(Money.mxn(amount)) }
                }
                Section {
                    TextField("Ej. pago del artista, hospedaje, transporte", text: $form.concept, axis: .vertical)
                        .lineLimit(1...3)
                        .focused($focus, equals: .concept)
                        .accessibilityIdentifier("adendum-concept")
                    FieldProblem(problems.concept)
                } header: {
                    Text("Por qué")
                }
                PayFieldsSection(value: $form.pay, problem: problems.pay)
                Section {
                    if let fileName {
                        Label(fileName, systemImage: "doc.fill")
                            .lineLimit(1)
                        Button("Quitar archivo", role: .destructive) {
                            fileURL = nil
                            self.fileName = nil
                            form.hasFile = false
                        }
                    } else {
                        PhotosPicker(selection: $photoItem, matching: .images) {
                            Label("Foto de la carátula o la carta", systemImage: "camera")
                        }
                        Button {
                            showFiles = true
                        } label: {
                            Label("PDF o archivo", systemImage: "folder")
                        }
                    }
                } header: {
                    Text("Carátula bancaria o carta (opcional)")
                } footer: {
                    Text("Se manda a autorizar. La boletera paga con lo recaudado y se descuenta en el cierre.")
                }
                if let error {
                    Section {
                        Label(error, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle("Nuevo addendum")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { if dirty { askDiscard = true } else { dismiss() } }.disabled(sending)
                }
                ToolbarItem(placement: .confirmationAction) {
                    if sending {
                        ProgressView()
                    } else {
                        Button("Enviar") { Task { await submit() } }
                            .fontWeight(.semibold)
                            .accessibilityIdentifier("adendum-submit")
                    }
                }
            }
            .fileImporter(isPresented: $showFiles, allowedContentTypes: [.pdf, .image]) { result in
                if case let .success(url) = result { pickFile(url) }
            }
            .onChange(of: photoItem) { _, item in
                guard let item else { return }
                Task { await pickPhoto(item) }
            }
            .confirmationDialog("¿Descartar este addendum?", isPresented: $askDiscard, titleVisibility: .visible) {
                Button("Descartar", role: .destructive) { dismiss() }
                Button("Seguir", role: .cancel) {}
            } message: {
                Text("Lo que capturaste se pierde.")
            }
            .interactiveDismissDisabled(sending || dirty)
            .onAppear { focus = .person }
        }
    }

    private func pickFile(_ url: URL) {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let copy = FileManager.default.temporaryDirectory.appendingPathComponent("adendum-\(UUID().uuidString)-\(url.lastPathComponent)")
        do {
            try FileManager.default.copyItem(at: url, to: copy)
            fileURL = copy
            form.hasFile = true
            fileName = url.lastPathComponent
        } catch {
            self.error = "No se pudo leer el archivo. Intenta con otro."
        }
    }

    private func pickPhoto(_ item: PhotosPickerItem) async {
        defer { photoItem = nil }
        guard let data = try? await item.loadTransferable(type: Data.self) else {
            error = "No se pudo leer la foto. Intenta con otra."
            return
        }
        let copy = FileManager.default.temporaryDirectory.appendingPathComponent("adendum-\(UUID().uuidString).jpg")
        do {
            try data.write(to: copy)
            fileURL = copy
            form.hasFile = true
            fileName = "Foto del addendum.jpg"
        } catch {
            self.error = "No se pudo leer la foto. Intenta con otra."
        }
    }

    private func mime(for name: String) -> String {
        let ext = (name as NSString).pathExtension.lowercased()
        if ext == "pdf" { return "application/pdf" }
        if ext == "png" { return "image/png" }
        if ext == "heic" { return "image/heic" }
        return "image/jpeg"
    }

    private func submit() async {
        guard !sending else { return }
        submitted = true
        guard !NewAdendum.validate(form).any else {
            Haptics.error()
            return
        }
        sending = true
        error = nil
        defer { sending = false }
        do {
            var uploadedUrl: String?
            if let fileURL, let fileName {
                let up = try await ApiClient.shared.uploadFile(
                    "uploads", fileURL: fileURL, filename: fileName, mime: mime(for: fileName),
                    fields: ["eventId": eventId, "module": "oc"]
                )
                uploadedUrl = up.url
            }
            guard let body = NewAdendum.requestBody(eventId: eventId, form: form, fileUrl: uploadedUrl, fileName: fileName) else { return }
            try await ApiClient.shared.send("POST", "purchase-orders", body: body)
            Haptics.success()
            onCreated()
            dismiss()
        } catch {
            self.error = (error as? ApiError)?.message ?? "No se pudo enviar el addendum. Revisa tu conexión e intenta de nuevo."
        }
    }
}
