import SwiftUI

/// «Solicitar orden de compra» dentro del evento (minuta del 14-12-2026): a quién, cuánto, el concepto y la forma de pago; ya llena se
/// firma de entregado y se manda a autorizar. Las reglas y el cuerpo del pedido viven en `NewOrder`.
struct NewOrderSheet: View {
    let eventId: String
    let eventName: String
    let signerName: String
    let onCreated: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var form = NewOrder.Form()
    @State private var ink = SignatureInk()
    @State private var signing = false
    @State private var submitted = false
    @State private var sending = false
    @State private var error: String?
    @State private var askDiscard = false

    private var problems: NewOrder.Problems { submitted ? NewOrder.validate(form, signed: !ink.isEmpty) : .init() }
    private var dirty: Bool { form != NewOrder.Form() || !ink.isEmpty }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Persona o empresa", text: $form.vendor)
                        .textContentType(.name)
                        .accessibilityIdentifier("order-vendor")
                    FieldProblem(problems.vendor)
                } header: {
                    Text("A quién se le paga")
                }
                Section {
                    TextField("$0.00", text: $form.amount)
                        .keyboardType(.decimalPad)
                        .monospacedDigit()
                        .accessibilityIdentifier("order-amount")
                    FieldProblem(problems.amount)
                } header: {
                    Text("Cantidad")
                } footer: {
                    if let amount = Adendums.parseAmount(form.amount) { Text(Money.mxn(amount)) }
                }
                Section {
                    TextField("Ej. transportación del artista", text: $form.concept, axis: .vertical)
                        .lineLimit(1...3)
                        .accessibilityIdentifier("order-concept")
                    FieldProblem(problems.concept)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(NewOrder.concepts, id: \.self) { c in
                                ArtaChip(title: c, isOn: form.concept == c, module: ModuleTint.style(for: "/purchase-orders")) { form.concept = c }
                            }
                        }
                    }
                } header: {
                    Text("Concepto del pago")
                }
                PayFieldsSection(value: $form.pay, problem: problems.pay, reference: Binding(
                    get: { form.effectivePay.reference },
                    set: { v in
                        guard v != form.effectivePay.reference else { return }
                        form.pay.reference = String(v.prefix(PayRules.referenceMax))
                        form.ownReference = true
                    }
                ))
                SignatureSection(ink: $ink, signing: $signing, signerName: signerName, problem: problems.signature)
                if let error {
                    Section { Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(ArtaColor.danger) }
                }
                Section {
                    Button { Task { await submit() } } label: {
                        if sending { ProgressView() } else { Text("Mandar a autorizar") }
                    }
                    .buttonStyle(ModulePrimaryButtonStyle(module: ModuleTint.style(for: "/purchase-orders")))
                    .disabled(sending)
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
                    .accessibilityIdentifier("order-submit")
                }
            }
            .scrollDisabled(signing)
            .disabled(sending)
            // Se firma lo que se manda: cambiar algo después de firmar quita la firma (como en la web).
            .onChange(of: form) { _, _ in
                if !ink.isEmpty { ink = SignatureInk() }
                error = nil
            }
            .navigationTitle("Orden de compra")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { if dirty { askDiscard = true } else { dismiss() } }.disabled(sending)
                }
            }
            .safeAreaInset(edge: .top, spacing: 0) {
                Text(eventName).font(.footnote).foregroundStyle(ArtaColor.muted).lineLimit(1).padding(.horizontal, ArtaLayout.gutter)
            }
            .confirmationDialog("¿Descartar esta orden?", isPresented: $askDiscard, titleVisibility: .visible) {
                Button("Descartar", role: .destructive) { dismiss() }
                Button("Seguir", role: .cancel) {}
            } message: {
                Text("Lo que capturaste se pierde.")
            }
            .interactiveDismissDisabled(sending || dirty)
        }
    }

    private func submit() async {
        guard !sending else { return }
        submitted = true
        guard let body = NewOrder.requestBody(
            eventId: eventId, form: form,
            signature: ink.isEmpty ? nil : .init(signerName: signerName, imageDataUrl: ink.pngDataUrl())
        ) else {
            Haptics.error()
            return
        }
        sending = true
        error = nil
        defer { sending = false }
        do {
            try await ApiClient.shared.send("POST", "purchase-orders", body: body)
            Haptics.success()
            onCreated()
            dismiss()
        } catch {
            Haptics.error()
            self.error = error.userMessage
        }
    }
}
