import Foundation

// Reglas de dinero sin pantalla (minuta del 14-12-2026 y Adam, 30-12-2026). Las mismas que Android (`PayRules.kt`, `NewOrder.kt`,
// `Administracion.kt`), la web (`lib/pay-fields.ts`) y el API (`purchase-orders/pay-data.ts`), que es quien manda. Solo Foundation:
// se prueban fuera de Xcode (`apps/mobile-native/ios/pruebas-logica`).

enum Adendums {
    static let personMax = 160

    /// «0121 8000 1234 5678 90»: una CLABE o cuenta en grupos de 4, como la web (`groupAccount`).
    static func groupAccount(_ value: String?) -> String {
        guard let value else { return "" }
        let digits = value.filter { !$0.isWhitespace }
        guard digits.count >= 10, digits.allSatisfy({ ("0"..."9").contains($0) }) else { return value }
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
        guard !clean.isEmpty, clean.allSatisfy({ ("0"..."9").contains($0) || $0 == "." }), let value = Double(clean) else { return nil }
        let rounded = (value * 100).rounded() / 100
        return rounded > 0 && rounded < 1_000_000_000 ? rounded : nil
    }
}

/// Cómo se paga: efectivo no pide nada, depósito pide el número de cuenta y transferencia pide CLABE, banco y, en una orden, concepto.
enum PayRules {
    enum Method: String, CaseIterable, Hashable {
        case transfer = "TRANSFERENCIA", deposit = "DEPOSITO", cash = "EFECTIVO"

        var label: String {
            switch self {
            case .transfer: return "Transferencia"
            case .deposit: return "Depósito"
            case .cash: return "Efectivo"
            }
        }
    }

    enum Field { case account, bank, reference }

    struct Value: Equatable {
        var method: Method = .transfer
        var account = ""
        var bank = ""
        var reference = ""
    }

    struct Problem: Equatable {
        let field: Field
        let text: String
    }

    static let bankMax = 80
    static let referenceMax = 40

    private static let banks: [String: String] = [
        "002": "Banamex", "012": "BBVA", "014": "Santander", "021": "HSBC", "030": "BanBajío", "036": "Inbursa", "042": "Mifel",
        "044": "Scotiabank", "058": "Banregio", "062": "Afirme", "072": "Banorte", "127": "Banco Azteca", "137": "BanCoppel",
        "638": "Nu México", "646": "STP", "722": "Mercado Pago",
    ]

    static func digits(_ v: String?) -> String { (v ?? "").filter { ("0"..."9").contains($0) } }

    /// Los tres primeros dígitos de la CLABE dicen el banco: un campo menos que escribir.
    static func bankOfClabe(_ v: String) -> String { banks[String(digits(v).prefix(3))] ?? "" }

    /// Escribir la cuenta: en transferencia el banco se llena solo, salvo que la persona ya haya puesto otro.
    static func withAccount(_ v: Value, _ raw: String) -> Value {
        var next = v
        next.account = String(digits(raw).prefix(30))
        guard v.method == .transfer else { return next }
        if trimmed(v.bank).isEmpty || v.bank == bankOfClabe(v.account) { next.bank = bankOfClabe(next.account) }
        return next
    }

    /// Dígito de control de la CLABE (Banxico): pesos 3-7-1 sobre los 17 primeros, cada producto mod 10.
    static func clabeControlOk(_ raw: String) -> Bool {
        let d = raw.compactMap(\.wholeNumberValue)
        guard raw.count == 18, d.count == 18 else { return false }
        let weights = [3, 7, 1]
        let sum = (0..<17).reduce(0) { $0 + (d[$1] * weights[$1 % 3]) % 10 }
        return (10 - sum % 10) % 10 == d[17]
    }

    /// Lo primero que falta. Con carátula bancaria (`hasFile`, solo addendum) la cuenta puede ir en la imagen.
    static func problem(_ v: Value, needsReference: Bool, hasFile: Bool = false) -> Problem? {
        if v.method == .cash { return nil }
        let d = digits(v.account)
        if hasFile && d.isEmpty { return nil }
        if v.method == .deposit {
            return (8...20).contains(d.count) ? nil : Problem(field: .account, text: "Escribe el número de cuenta")
        }
        if d.count != 18 { return Problem(field: .account, text: "La CLABE lleva 18 dígitos") }
        if !clabeControlOk(d) { return Problem(field: .account, text: "Un dígito de la CLABE no cuadra: revísala") }
        if trimmed(v.bank).isEmpty { return Problem(field: .bank, text: "Escribe el banco") }
        if needsReference && trimmed(v.reference).isEmpty { return Problem(field: .reference, text: "Escribe el concepto de la transferencia") }
        return nil
    }

    /// Cómo sale el dinero de verdad: en un addendum manda `adendumMethod` (los de antes eran transferencia).
    static func effective(_ paymentMethod: String?, _ adendumMethod: String?) -> String? {
        guard paymentMethod == "ADENDUM" else { return paymentMethod }
        return trimmed(adendumMethod ?? "").isEmpty ? "TRANSFERENCIA" : adendumMethod
    }

    /// «BBVA, 0121 8000 1234 5678 99»; `nil` si no hay cuenta escrita.
    static func accountLine(_ bank: String?, _ account: String?) -> String? {
        let number = Adendums.groupAccount(trimmed(account ?? ""))
        guard !number.isEmpty else { return nil }
        let name = trimmed(bank ?? "")
        return name.isEmpty ? number : "\(name), \(number)"
    }

    static func trimmed(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }
}

/// Cuerpo de `POST purchase-orders`: una orden (con firma de entregado) o un addendum (`paymentMethod = ADENDUM`). Lo que no aplica
/// queda en `nil` y no viaja.
struct PurchaseOrderCreateBody: Encodable, Equatable {
    struct Line: Encodable, Equatable {
        let concept: String
        var qty: Double = 1
        let unitPrice: Double
    }

    struct Signature: Encodable, Equatable {
        let signerName: String
        /// PNG en data URL.
        let imageDataUrl: String
    }

    let eventId: String
    let rubro: String
    let paymentMethod: String
    let payeeType: String
    let vendorName: String
    let description: String
    var withIva = false
    let lines: [Line]
    var payAccount: String?
    var payBank: String?
    var payReference: String?
    var signature: Signature?
    var adendumPerson: String?
    var adendumMethod: String?
    var adendumAccount: String?
    var adendumFileUrl: String?
    var adendumFileName: String?
}

/// Solicitud de una orden de compra: a quién, cuánto, por qué y cómo se paga; ya llena se firma de entregado y se manda a autorizar.
enum NewOrder {
    static let conceptMax = 200

    /// Los conceptos de siempre, a un toque.
    static let concepts = [
        "Transportación", "Rider", "Liquidación de artista", "Anticipo de artista", "Audio", "Luces", "Planta de luz", "Hospedaje",
        "Catering", "Publicidad", "Seguridad",
    ]

    struct Form: Equatable {
        var vendor = ""
        var amount = ""
        var concept = ""
        var pay = PayRules.Value()
        /// La persona escribió su propio concepto de transferencia; si no, va el del pago.
        var ownReference = false

        var effectivePay: PayRules.Value {
            guard !ownReference else { return pay }
            var v = pay
            v.reference = String(PayRules.trimmed(concept).prefix(PayRules.referenceMax))
            return v
        }
    }

    struct Problems: Equatable {
        var vendor: String?
        var amount: String?
        var concept: String?
        var pay: PayRules.Problem?
        var signature: String?
        var any: Bool { self != Problems() }
    }

    static func validate(_ form: Form, signed: Bool) -> Problems {
        Problems(
            vendor: PayRules.trimmed(form.vendor).count < 3 ? "Escribe a quién se le paga" : nil,
            amount: Adendums.parseAmount(form.amount) == nil ? "Escribe la cantidad" : nil,
            concept: PayRules.trimmed(form.concept).count < 3 ? "Escribe el concepto del pago" : nil,
            pay: PayRules.problem(form.effectivePay, needsReference: true),
            signature: signed ? nil : "Falta la firma de entregado"
        )
    }

    private static let rubroByWord: [(String, String)] = [
        ("transport|flete|vuelo|avion|camioneta|gasolina|casetas", "transporte"),
        ("hospedaje|hotel", "hospedaje"),
        ("planta", "planta_luz"),
        ("audio|sonido|bocina|microfon", "audio"),
        ("\\bluz\\b|luces|ilumina", "luces"),
        ("catering|comida|aliment|camerino", "catering"),
        ("public|campan|espectacular|radio|redes|volante|pendon", "publicidad"),
        ("artista|honorario|liquidacion|musico", "artes"),
    ]

    /// El cierre agrupa por rubro: sale del concepto del pago para no preguntarlo dos veces (`rubroOfConcept` de la web).
    static func rubro(of concept: String) -> String {
        let text = concept.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX")).lowercased()
        func has(_ pattern: String) -> Bool { text.range(of: pattern, options: .regularExpression) != nil }
        if let hit = rubroByWord.first(where: { has($0.0) }) { return hit.1 }
        return has("\\brider\\b") ? "Rider" : "Varios"
    }

    /// `nil` si falta algo. En efectivo no viaja ninguna cuenta.
    static func requestBody(eventId: String, form: Form, signature: PurchaseOrderCreateBody.Signature?) -> PurchaseOrderCreateBody? {
        guard let signature, !validate(form, signed: true).any, let amount = Adendums.parseAmount(form.amount) else { return nil }
        let pay = form.effectivePay
        let concept = String(PayRules.trimmed(form.concept).prefix(conceptMax))
        var body = PurchaseOrderCreateBody(
            eventId: eventId, rubro: rubro(of: concept), paymentMethod: pay.method.rawValue, payeeType: "PROVEEDOR",
            vendorName: String(PayRules.trimmed(form.vendor).prefix(Adendums.personMax)), description: "",
            lines: [.init(concept: concept, unitPrice: amount)]
        )
        if pay.method != .cash {
            body.payAccount = PayRules.digits(pay.account)
            body.payBank = PayRules.trimmed(pay.bank)
            if pay.method == .transfer { body.payReference = PayRules.trimmed(pay.reference) }
        }
        body.signature = signature
        return body
    }
}

/// Un addendum: la solicitud a la boletera para que pague a un tercero con lo recaudado en taquilla.
enum NewAdendum {
    struct Form: Equatable {
        var person = ""
        var amount = ""
        var concept = ""
        var pay = PayRules.Value()
        /// Ya eligió la carátula bancaria: la cuenta puede ir en la imagen.
        var hasFile = false
    }

    struct Problems: Equatable {
        var person: String?
        var amount: String?
        var concept: String?
        var pay: PayRules.Problem?
        var any: Bool { self != Problems() }
    }

    static func validate(_ form: Form) -> Problems {
        Problems(
            person: PayRules.trimmed(form.person).count < 3 ? "Escribe a quién se le paga" : nil,
            amount: Adendums.parseAmount(form.amount) == nil ? "Escribe el monto" : nil,
            concept: PayRules.trimmed(form.concept).isEmpty ? "Escribe por qué se le paga" : nil,
            pay: PayRules.problem(form.pay, needsReference: false, hasFile: form.hasFile)
        )
    }

    static func requestBody(eventId: String, form: Form, fileUrl: String?, fileName: String?) -> PurchaseOrderCreateBody? {
        guard !validate(form).any, let amount = Adendums.parseAmount(form.amount) else { return nil }
        let who = String(PayRules.trimmed(form.person).prefix(Adendums.personMax))
        let why = PayRules.trimmed(form.concept)
        var body = PurchaseOrderCreateBody(
            eventId: eventId, rubro: "artes", paymentMethod: "ADENDUM", payeeType: "OTRO", vendorName: who, description: why,
            lines: [.init(concept: why, unitPrice: amount)]
        )
        body.adendumPerson = who
        body.adendumMethod = form.pay.method.rawValue
        if form.pay.method != .cash {
            let account = PayRules.digits(form.pay.account)
            body.adendumAccount = account.isEmpty ? nil : account
            let bank = PayRules.trimmed(form.pay.bank)
            body.payBank = bank.isEmpty ? nil : bank
        }
        if let fileUrl, !fileUrl.isEmpty {
            body.adendumFileUrl = fileUrl
            body.adendumFileName = fileName
        }
        return body
    }
}
