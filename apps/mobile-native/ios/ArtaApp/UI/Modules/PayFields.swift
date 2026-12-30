import SwiftUI
import UIKit

/// Forma de pago y lo que pide cada una, dentro de un `Form`: efectivo, nada; depósito, el número de cuenta; transferencia, CLABE y banco
/// y, en una orden, también el concepto. La comparten la orden y el addendum. Las reglas viven en `PayRules`.
struct PayFieldsSection: View {
    @Binding var value: PayRules.Value
    let problem: PayRules.Problem?
    /// Solo la orden pide el concepto de la transferencia; escribirlo a mano deja de copiar el del pago.
    var reference: Binding<String>? = nil

    private func error(_ field: PayRules.Field) -> String? { problem?.field == field ? problem?.text : nil }

    var body: some View {
        Section {
            Picker("Forma de pago", selection: $value.method) {
                ForEach(PayRules.Method.allCases, id: \.self) { Text($0.label).tag($0) }
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("pay-method")
            if value.method != .cash {
                TextField(value.method == .transfer ? "CLABE" : "Número de cuenta", text: Binding(
                    get: { Adendums.groupAccount(value.account) },
                    set: { value = PayRules.withAccount(value, $0) }
                ))
                .keyboardType(.numberPad)
                .monospacedDigit()
                .accessibilityIdentifier("pay-account")
                FieldProblem(error(.account))
                TextField(value.method == .transfer ? "Banco" : "Banco (opcional)", text: $value.bank)
                    .textInputAutocapitalization(.words)
                    .onChange(of: value.bank) { _, v in
                        if v.count > PayRules.bankMax { value.bank = String(v.prefix(PayRules.bankMax)) }
                    }
                FieldProblem(error(.bank))
                if value.method == .transfer, let reference {
                    TextField("Concepto de la transferencia", text: reference)
                    FieldProblem(error(.reference))
                }
            }
        } header: {
            Text("Forma de pago")
        } footer: {
            if value.method == .cash {
                Text("En efectivo no se pide cuenta ni comprobante.")
            } else if value.method == .transfer {
                let n = PayRules.digits(value.account).count
                if n > 0 { Text("\(n) de 18 dígitos").monospacedDigit() }
            }
        }
    }
}

/// Lo que falta en un campo, en rojo y debajo de él.
struct FieldProblem: View {
    let text: String?
    init(_ text: String?) { self.text = text }

    var body: some View {
        if let text {
            Text(text).font(.footnote).foregroundStyle(ArtaColor.danger).listRowSeparator(.hidden, edges: .top)
        }
    }
}

/// Lo firmado: trazos con el dedo (de 0 a 1 en cada eje) o el nombre escrito en cursiva, para quien no puede dibujar.
struct SignatureInk: Equatable {
    var strokes: [[CGPoint]] = []
    var typedName: String?

    var isEmpty: Bool { (typedName ?? "").isEmpty && !strokes.contains { $0.count > 1 } }

    /// La misma rutina para la pantalla y para la imagen que se manda.
    func draw(in ctx: CGContext, size: CGSize) {
        if let typedName, !typedName.isEmpty {
            var points = size.height * 0.36
            func text() -> NSAttributedString {
                let font = UIFont(name: "SnellRoundhand", size: points) ?? UIFont.italicSystemFont(ofSize: points)
                return NSAttributedString(string: typedName, attributes: [.font: font, .foregroundColor: UIColor.black])
            }
            while text().size().width > size.width * 0.92 && points > 10 { points *= 0.94 }
            let box = text().size()
            UIGraphicsPushContext(ctx)
            text().draw(at: CGPoint(x: (size.width - box.width) / 2, y: (size.height - box.height) / 2))
            UIGraphicsPopContext()
            return
        }
        ctx.setStrokeColor(UIColor.black.cgColor)
        ctx.setLineWidth(size.height * 0.018)
        ctx.setLineCap(.round)
        ctx.setLineJoin(.round)
        for stroke in strokes where stroke.count > 1 {
            ctx.addLines(between: stroke.map { CGPoint(x: $0.x * size.width, y: $0.y * size.height) })
            ctx.strokePath()
        }
    }

    /// Como la pide el API: PNG sobre blanco en data URL (muy por debajo de su tope de 400,000 caracteres).
    func pngDataUrl() -> String {
        let size = CGSize(width: 900, height: 300)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let png = UIGraphicsImageRenderer(size: size, format: format).pngData { r in
            UIColor.white.setFill()
            r.fill(CGRect(origin: .zero, size: size))
            draw(in: r.cgContext, size: size)
        }
        return "data:image/png;base64," + png.base64EncodedString()
    }
}

/// «Firma de entregado»: se dibuja con el dedo o se firma con el nombre. El papel es blanco también en el tema oscuro, como sale en la orden.
struct SignatureSection: View {
    @Binding var ink: SignatureInk
    /// Mientras se firma, el formulario no se desplaza.
    @Binding var signing: Bool
    let signerName: String
    let problem: String?
    @State private var live: [CGPoint] = []

    var body: some View {
        Section {
            GeometryReader { proxy in
                Canvas { context, size in
                    let shown = live.isEmpty ? ink : SignatureInk(strokes: ink.strokes + [live])
                    context.withCGContext { shown.draw(in: $0, size: size) }
                }
                .contentShape(Rectangle())
                .highPriorityGesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { g in
                            signing = true
                            live.append(CGPoint(
                                x: min(1, max(0, g.location.x / proxy.size.width)),
                                y: min(1, max(0, g.location.y / proxy.size.height))
                            ))
                        }
                        .onEnded { _ in
                            if live.count > 1 { ink = SignatureInk(strokes: ink.strokes + [live]) }
                            live = []
                            signing = false
                        }
                )
            }
            .frame(height: 150)
            .listRowInsets(EdgeInsets())
            .listRowBackground(Color.white)
            .accessibilityElement()
            .accessibilityLabel(ink.isEmpty ? "Recuadro para firmar con el dedo" : "Firmado por \(signerName)")
            .accessibilityIdentifier("order-signature")
            FieldProblem(problem)
            if ink.isEmpty {
                Button("Firmar con mi nombre") { ink = SignatureInk(typedName: signerName) }
                    .disabled(signerName.isEmpty)
                    .accessibilityIdentifier("order-sign-name")
            } else {
                Button("Borrar firma", role: .destructive) { ink = SignatureInk() }
            }
        } header: {
            Text("Firma de entregado")
        } footer: {
            Text(signerName)
        }
    }
}
