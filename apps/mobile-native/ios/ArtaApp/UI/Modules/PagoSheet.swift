import SwiftUI

/// Un pago de Administración: evento, concepto, monto, a quién se le debe, de qué caja sale, quién lo entregó y cuándo. De una orden o un
/// addendum, el evento, el concepto y el monto ya vienen puestos. Las reglas viven en `Administracion`.
struct PagoSheet: View {
    let row: AdminPayment?
    let data: AdminPayments
    let entity: String
    let onSaved: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var form: Administracion.Form
    @State private var submitted = false
    @State private var busy = false
    @State private var error: String?
    @State private var askDiscard = false
    @State private var askDelete = false
    private let initial: Administracion.Form

    init(row: AdminPayment?, data: AdminPayments, entity: String, eventId: String?, myName: String, onSaved: @escaping (String) -> Void) {
        self.row = row
        self.data = data
        self.entity = entity
        self.onSaved = onSaved
        initial = Administracion.form(of: row, eventId: eventId, myName: myName, today: MDate.ymdString(artaNow()))
        _form = State(initialValue: initial)
    }

    private var fromEvent: Bool { row.map { !$0.isManual } ?? false }
    private var problems: Administracion.Problems { submitted ? Administracion.validate(form, fromEvent: fromEvent) : .init() }

    var body: some View {
        NavigationStack {
            SwiftUI.Form {
                if fromEvent, let row {
                    Section {
                        LabeledContent("Concepto", value: row.concept)
                        LabeledContent("Evento", value: row.event?.name ?? "Evento")
                        LabeledContent("Monto", value: Money.mxn(row.amount))
                    }
                } else {
                    Section {
                        Picker("Evento", selection: $form.eventId) {
                            Text("Sin evento (gasto general)").tag(String?.none)
                            ForEach(data.events) { Text($0.name).tag(String?.some($0.id)) }
                        }
                        .pickerStyle(.navigationLink)
                        TextField("Concepto", text: $form.concept).accessibilityIdentifier("pago-concepto")
                        FieldProblem(problems.concept)
                        TextField("Monto", text: $form.amount).keyboardType(.decimalPad).monospacedDigit()
                            .accessibilityIdentifier("pago-monto")
                        FieldProblem(problems.amount)
                    }
                }
                Section {
                    TextField("Persona o empresa", text: $form.owedTo).textInputAutocapitalization(.words)
                    FieldProblem(problems.owedTo)
                } header: {
                    Text("A quién se le debe")
                }
                Section {
                    Picker("De qué caja sale", selection: $form.cashBox) {
                        Text("Sin elegir").tag(String?.none)
                        ForEach(data.cashBoxes, id: \.key) { Text($0.label).tag(String?.some($0.key)) }
                    }
                    FieldProblem(problems.cashBox)
                    Toggle("Ya se entregó el dinero", isOn: $form.delivered)
                        .accessibilityIdentifier("pago-entregado")
                    if form.delivered {
                        TextField("Quién lo entregó", text: $form.deliveredBy).textInputAutocapitalization(.words)
                        FieldProblem(problems.deliveredBy)
                        DatePicker("Fecha de entrega", selection: Binding(
                            get: { MDate.fromYMD(form.deliveredAt) ?? artaNow() },
                            set: { form.deliveredAt = MDate.ymdString($0) }
                        ), displayedComponents: .date)
                    }
                }
                if let error {
                    Section { Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(ArtaColor.danger) }
                }
                if let row, row.isManual {
                    Section { Button("Eliminar pago", role: .destructive) { askDelete = true } }
                }
            }
            .disabled(busy)
            .navigationTitle(fromEvent ? "Entrega del pago" : row == nil ? "Registrar pago" : "Editar pago")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { if form != initial { askDiscard = true } else { dismiss() } }.disabled(busy)
                }
                ToolbarItem(placement: .confirmationAction) {
                    if busy {
                        ProgressView()
                    } else {
                        Button("Guardar") { save() }.fontWeight(.semibold).accessibilityIdentifier("pago-guardar")
                    }
                }
            }
            .confirmationDialog("¿Descartar los cambios?", isPresented: $askDiscard, titleVisibility: .visible) {
                Button("Descartar", role: .destructive) { dismiss() }
                Button("Seguir", role: .cancel) {}
            }
            .alert("¿Eliminar este pago?", isPresented: $askDelete) {
                Button("Eliminar", role: .destructive) {
                    if let row { run("Pago eliminado") { try await ApiClient.shared.deletePayment(row.id) } }
                }
                Button("Cancelar", role: .cancel) {}
            } message: {
                Text("\(row?.concept ?? ""), \(Money.mxn(row?.amount)).")
            }
            .interactiveDismissDisabled(busy || form != initial)
        }
    }

    private func save() {
        submitted = true
        guard !Administracion.validate(form, fromEvent: fromEvent).any else {
            Haptics.error()
            return
        }
        let body = Administracion.PaymentBody(form: form, fromEvent: fromEvent, entity: entity)
        let to = PayRules.trimmed(form.owedTo)
        run(form.delivered ? "Entrega a \(to) registrada" : "Pago a \(to) guardado") { try await ApiClient.shared.savePayment(row, body) }
    }

    private func run(_ done: String, _ work: @escaping () async throws -> Void) {
        guard !busy else { return }
        busy = true
        error = nil
        Task {
            do {
                try await work()
                Haptics.success()
                onSaved(done)
                dismiss()
            } catch {
                Haptics.error()
                self.error = error.userMessage
            }
            busy = false
        }
    }
}
