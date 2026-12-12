import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

// Adendums nativos (Adam, 12-12-2026: «mejora el tema de adendums que sea rápido, eficiente y bien hecho»).
//
// Un adendum es la solicitud a la boletera para que pague a un tercero (artista, proveedor del show…) con lo recaudado en
// taquilla, en lugar de que salga de ARTA; se descuenta en la liquidación del evento. En el API es una orden de compra con
// forma de pago ADENDUM (rubro «artes», beneficiario «OTRO», una partida), igual que la ventana «Nuevo adendum» de la web:
// se crea «por autorizar» y Arturo la autoriza como cualquier OC.

/// Cuerpo de `POST purchase-orders` para un adendum.
struct AdendumCreateBody: Encodable, Equatable {
    struct Line: Encodable, Equatable {
        let concept: String
        let qty: Double
        let unitPrice: Double
    }

    let eventId: String
    let rubro = "artes"
    let paymentMethod = "ADENDUM"
    let payeeType = "OTRO"
    let vendorName: String
    let adendumPerson: String
    let adendumAccount: String
    let description: String
    let withIva = false
    let lines: [Line]
    var adendumFileUrl: String?
    var adendumFileName: String?

    init(eventId: String, person: String, account: String, concept: String, amount: Double, fileUrl: String?, fileName: String?) {
        let who = person.trimmingCharacters(in: .whitespacesAndNewlines)
        let why = concept.trimmingCharacters(in: .whitespacesAndNewlines)
        self.eventId = eventId
        vendorName = who
        adendumPerson = who
        adendumAccount = account.filter { !$0.isWhitespace }
        description = why
        lines = [Line(concept: why, qty: 1, unitPrice: amount)]
        adendumFileUrl = fileUrl
        adendumFileName = fileName
    }
}

enum Adendums {
    /// «0121 8000 1234 5678 90»: una CLABE o cuenta en grupos de 4, como la web (`groupAccount`).
    static func groupAccount(_ value: String?) -> String {
        guard let value else { return "" }
        let digits = value.filter { !$0.isWhitespace }
        guard digits.count >= 10, digits.allSatisfy(\.isNumber) else { return value }
        var out = ""
        for (i, ch) in digits.enumerated() {
            if i > 0 && i % 4 == 0 { out.append(" ") }
            out.append(ch)
        }
        return out
    }

    /// Monto escrito a mano («12,500.50», «$ 3000») → número; `nil` si no es un monto válido.
    static func parseAmount(_ text: String) -> Double? {
        let clean = text.replacingOccurrences(of: ",", with: "").replacingOccurrences(of: "$", with: "")
            .trimmingCharacters(in: .whitespaces)
        guard let value = Double(clean), value > 0, value.isFinite else { return nil }
        return (value * 100).rounded() / 100
    }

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

// MARK: - Nuevo adendum

/// Hoja nativa (formulario del sistema) para pedir un adendum: a quién, cuánto, por qué, la cuenta y la carta opcional.
struct AdendumFormSheet: View {
    let eventId: String
    let onCreated: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var person = ""
    @State private var amountText = ""
    @State private var concept = ""
    @State private var account = ""
    @State private var fileURL: URL?
    @State private var fileName: String?
    @State private var photoItem: PhotosPickerItem?
    @State private var showFiles = false
    @State private var sending = false
    @State private var error: String?
    @FocusState private var focus: Field?

    private enum Field { case person, amount, concept, account }

    private var amount: Double? { Adendums.parseAmount(amountText) }
    private var accountDigits: String { account.filter { !$0.isWhitespace } }
    private var ready: Bool {
        person.trimmingCharacters(in: .whitespaces).count >= 3 && amount != nil
            && !concept.trimmingCharacters(in: .whitespaces).isEmpty && accountDigits.count >= 4
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Persona o empresa", text: $person)
                        .textContentType(.name)
                        .focused($focus, equals: .person)
                        .submitLabel(.next)
                        .onSubmit { focus = .amount }
                        .accessibilityIdentifier("adendum-person")
                } header: {
                    Text("A quién se le paga")
                }
                Section {
                    TextField("$0.00", text: $amountText)
                        .keyboardType(.decimalPad)
                        .monospacedDigit()
                        .focused($focus, equals: .amount)
                        .accessibilityIdentifier("adendum-amount")
                } header: {
                    Text("Monto")
                } footer: {
                    if let amount { Text(Money.mxn(amount)) }
                }
                Section {
                    TextField("Ej. pago del artista, hospedaje, transporte", text: $concept, axis: .vertical)
                        .lineLimit(1...3)
                        .focused($focus, equals: .concept)
                        .accessibilityIdentifier("adendum-concept")
                } header: {
                    Text("Por qué")
                }
                Section {
                    TextField("CLABE o número de cuenta", text: $account)
                        .keyboardType(.numberPad)
                        .monospacedDigit()
                        .focused($focus, equals: .account)
                        .accessibilityIdentifier("adendum-account")
                } header: {
                    Text("Cuenta")
                } footer: {
                    if accountDigits.count >= 10 { Text(Adendums.groupAccount(accountDigits)).monospacedDigit() }
                }
                Section {
                    if let fileName {
                        Label(fileName, systemImage: "doc.fill")
                            .lineLimit(1)
                        Button("Quitar archivo", role: .destructive) {
                            fileURL = nil
                            self.fileName = nil
                        }
                    } else {
                        PhotosPicker(selection: $photoItem, matching: .images) {
                            Label("Foto de la carta", systemImage: "camera")
                        }
                        Button {
                            showFiles = true
                        } label: {
                            Label("PDF o archivo", systemImage: "folder")
                        }
                    }
                } header: {
                    Text("Carta para la boletera (opcional)")
                } footer: {
                    Text("Se envía a autorizar como orden de compra. La boletera paga con lo recaudado y se descuenta en el cierre.")
                }
                if let error {
                    Section {
                        Label(error, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle("Nuevo adendum")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }.disabled(sending)
                }
                ToolbarItem(placement: .confirmationAction) {
                    if sending {
                        ProgressView()
                    } else {
                        Button("Enviar") { Task { await submit() } }
                            .fontWeight(.semibold)
                            .disabled(!ready)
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
            .interactiveDismissDisabled(sending)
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
            fileName = "Carta del adendum.jpg"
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
        guard ready, let amount, !sending else { return }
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
            let body = AdendumCreateBody(
                eventId: eventId, person: person, account: account, concept: concept, amount: amount,
                fileUrl: uploadedUrl, fileName: uploadedUrl == nil ? nil : fileName
            )
            try await ApiClient.shared.send("POST", "purchase-orders", body: body)
            Haptics.success()
            onCreated()
            dismiss()
        } catch {
            self.error = (error as? ApiError)?.message ?? "No se pudo enviar el adendum. Revisa tu conexión e intenta de nuevo."
        }
    }
}
