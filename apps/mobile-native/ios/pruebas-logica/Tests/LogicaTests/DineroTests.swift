import Foundation
import XCTest
@testable import Logica

// Las mismas pruebas que Android (`PayRulesTest.kt`, `AdministracionTest.kt`): si una regla cambia, cambia en las dos.

final class PagoTests: XCTestCase {
    private let clabe = "002010077777777771"
    private var wire: PayRules.Value { .init(method: .transfer, account: clabe, bank: "Banamex", reference: "Renta de audio") }

    private func with(_ v: PayRules.Value, _ change: (inout PayRules.Value) -> Void) -> PayRules.Value {
        var c = v
        change(&c)
        return c
    }

    func testSoloTresFormasDePago() {
        XCTAssertEqual(PayRules.Method.allCases.map(\.label), ["Transferencia", "Depósito", "Efectivo"])
    }

    func testEfectivoNoPideNada() {
        XCTAssertNil(PayRules.problem(.init(method: .cash), needsReference: true))
    }

    func testDepositoPideSoloLaCuenta() {
        func p(_ account: String) -> PayRules.Problem? { PayRules.problem(.init(method: .deposit, account: account), needsReference: true) }
        XCTAssertEqual(p("")?.text, "Escribe el número de cuenta")
        XCTAssertNotNil(p("1234567"))
        XCTAssertNil(p("12345678"))
        XCTAssertNotNil(p(String(repeating: "1", count: 21)))
    }

    func testTransferenciaPideClabeBancoYEnUnaOrdenConcepto() {
        XCTAssertNil(PayRules.problem(wire, needsReference: true))
        XCTAssertEqual(PayRules.problem(with(wire) { $0.account = "0020" }, needsReference: true)?.text, "La CLABE lleva 18 dígitos")
        XCTAssertEqual(PayRules.problem(with(wire) { $0.account = "002010077777777772" }, needsReference: true)?.text,
                       "Un dígito de la CLABE no cuadra: revísala")
        XCTAssertEqual(PayRules.problem(with(wire) { $0.bank = " " }, needsReference: true)?.field, .bank)
        XCTAssertEqual(PayRules.problem(with(wire) { $0.reference = "" }, needsReference: true)?.field, .reference)
        XCTAssertNil(PayRules.problem(with(wire) { $0.reference = "" }, needsReference: false))
    }

    func testElBancoSeLlenaSoloSalvoQueSeHayaEscritoOtro() {
        XCTAssertEqual(PayRules.withAccount(.init(), "0020 1007 7777 7777 71").bank, "Banamex")
        XCTAssertEqual(PayRules.withAccount(.init(bank: "Mi banco"), clabe).bank, "Mi banco")
        XCTAssertEqual(PayRules.withAccount(PayRules.withAccount(.init(), "002"), "012").bank, "BBVA")
    }

    func testAddendumViejoEraTransferencia() {
        XCTAssertEqual(PayRules.effective("ADENDUM", nil), "TRANSFERENCIA")
        XCTAssertEqual(PayRules.effective("ADENDUM", "EFECTIVO"), "EFECTIVO")
        XCTAssertEqual(PayRules.effective("CHEQUE", nil), "CHEQUE")
        XCTAssertEqual(PayRules.accountLine("BBVA", "012180001234567899"), "BBVA, 0121 8000 1234 5678 99")
    }

    // MARK: Orden

    private var order: NewOrder.Form {
        NewOrder.Form(vendor: " Audio Pro ", amount: "12,500", concept: "Audio principal", pay: with(wire) { $0.reference = "" })
    }
    private let signed = PurchaseOrderCreateBody.Signature(signerName: "Mateo Ríos", imageDataUrl: "data:image/png;base64,AAAA")

    private func json(_ body: some Encodable) throws -> [String: Any] {
        try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(body)) as? [String: Any])
    }

    func testLaOrdenNoSaleSinFirma() {
        XCTAssertEqual(NewOrder.validate(order, signed: false).signature, "Falta la firma de entregado")
        XCTAssertFalse(NewOrder.validate(order, signed: true).any)
        XCTAssertNil(NewOrder.requestBody(eventId: "e1", form: order, signature: nil))
        var zero = order
        zero.amount = "0"
        XCTAssertNil(NewOrder.requestBody(eventId: "e1", form: zero, signature: signed))
    }

    func testElCuerpoDeLaOrdenEsElQuePideElApi() throws {
        let body = try json(XCTUnwrap(NewOrder.requestBody(eventId: "e1", form: order, signature: signed)))
        XCTAssertEqual(body["vendorName"] as? String, "Audio Pro")
        XCTAssertEqual(body["rubro"] as? String, "audio")
        XCTAssertEqual(body["paymentMethod"] as? String, "TRANSFERENCIA")
        XCTAssertEqual(body["payAccount"] as? String, clabe)
        XCTAssertEqual(body["payBank"] as? String, "Banamex")
        XCTAssertEqual(body["payReference"] as? String, "Audio principal")
        let line = try XCTUnwrap((body["lines"] as? [[String: Any]])?.first)
        XCTAssertEqual(line["unitPrice"] as? Double, 12500)
        XCTAssertEqual(line["qty"] as? Double, 1)
        XCTAssertEqual((body["signature"] as? [String: String])?["signerName"], "Mateo Ríos")
        // Lo de un addendum no viaja en una orden.
        XCTAssertFalse(body.keys.contains { $0.hasPrefix("adendum") })

        var cash = order
        cash.pay.method = .cash
        let c = try json(XCTUnwrap(NewOrder.requestBody(eventId: "e1", form: cash, signature: signed)))
        XCTAssertEqual(c["paymentMethod"] as? String, "EFECTIVO")
        XCTAssertFalse(c.keys.contains { ["payAccount", "payBank", "payReference"].contains($0) })
    }

    func testElRubroSaleDelConcepto() {
        let expected = [
            "Transportación": "transporte", "Hospedaje": "hospedaje", "Planta de luz": "planta_luz", "Luces": "luces",
            "Catering": "catering", "Publicidad": "publicidad", "Liquidación de artista": "artes", "Rider": "Rider", "Seguridad": "Varios",
        ]
        for (concept, rubro) in expected { XCTAssertEqual(NewOrder.rubro(of: concept), rubro, concept) }
    }

    // MARK: Addendum

    func testElAddendumLlevaSuPropiaFormaDePago() throws {
        var form = NewAdendum.Form(person: "Trío Luna", amount: "15000", concept: "Hospedaje", pay: wire)
        var body = try json(XCTUnwrap(NewAdendum.requestBody(eventId: "e1", form: form, fileUrl: nil, fileName: nil)))
        XCTAssertEqual(body["paymentMethod"] as? String, "ADENDUM")
        XCTAssertEqual(body["adendumMethod"] as? String, "TRANSFERENCIA")
        XCTAssertEqual(body["adendumAccount"] as? String, clabe)
        XCTAssertNil(body["signature"])
        form.pay = .init(method: .cash)
        body = try json(XCTUnwrap(NewAdendum.requestBody(eventId: "e1", form: form, fileUrl: nil, fileName: nil)))
        XCTAssertEqual(body["adendumMethod"] as? String, "EFECTIVO")
        XCTAssertNil(body["adendumAccount"])
        // Con la carátula bancaria la cuenta puede ir en la imagen.
        form.pay = .init()
        XCTAssertTrue(NewAdendum.validate(form).any)
        form.hasFile = true
        XCTAssertFalse(NewAdendum.validate(form).any)
    }
}

final class AdministracionTests: XCTestCase {
    private let e1 = AdminEventRef(id: "e1", name: "Festival")
    private let e2 = AdminEventRef(id: "e2", name: "Boleros")
    private var rows: [AdminPayment] {
        [
            .init(id: "a", source: "ORDEN", event: e1, concept: "", amount: 0.1),
            .init(id: "b", source: "ADDENDUM", event: e1, concept: "", amount: 0.2),
            .init(id: "c", source: "ORDEN", event: e2, concept: "", amount: 500),
            .init(id: "d", source: "MANUAL", event: e1, concept: "", amount: 40, cashBox: "BARRA", deliveredAt: "2026-12-03T18:00:00.000Z"),
            .init(id: "f", source: "MANUAL", concept: "", amount: 7),
        ]
    }

    func testElDineroSumaSinPerderCentavos() {
        XCTAssertEqual(Administracion.sum(Array(rows.prefix(2))), 0.3)
        XCTAssertEqual(Administracion.owed(rows).count, 4)
        XCTAssertEqual(Administracion.sum(Administracion.delivered(rows)), 40)
    }

    func testCadaEventoDebeSusOrdenesYSusAddendums() {
        XCTAssertEqual(Administracion.owed(of: "e1", rows), 0.3)
        XCTAssertEqual(Administracion.owed(of: "e2", rows), 500)
        XCTAssertEqual(Administracion.owed(of: "e1", rows.filter { $0.id == "d" }), 0)
        XCTAssertNil(Administracion.owed(of: "e3", rows))
    }

    /// Adam, 01-01-2027: la entrada enseña todos los eventos, también los que no tienen pagos.
    func testLaEntradaEnsenaTodosLosEventos() {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "America/Mexico_City")!
        let hoy = cal.date(from: DateComponents(year: 2026, month: 12, day: 30))!
        func ev(_ id: String, _ starts: String?, _ ends: String? = nil, _ status: String = "ACTIVE") -> AdminEventRef {
            AdminEventRef(id: id, name: "Evento \(id)", status: status, startsAt: starts, endsAt: ends)
        }
        let wall = Administracion.wall([
            ev("lejos", "2027-03-01T02:00:00.000Z"),
            ev("sinFecha", nil),
            ev("e1", "2026-12-20T02:00:00.000Z"),
            // Anoche a las 20:00 de México ya es «hoy» en UTC: cuenta como pasado.
            ev("anoche", "2026-12-30T02:00:00.000Z"),
            ev("hoy", "2026-12-28T18:00:00.000Z", "2026-12-30T18:00:00.000Z"),
            ev("cancelado", "2027-02-01T02:00:00.000Z", nil, "CANCELLED"),
        ], rows, startOfToday: hoy)
        XCTAssertEqual(wall.current.map(\.id), ["hoy", "lejos", "sinFecha"])
        XCTAssertEqual(wall.past.map(\.id), ["cancelado", "anoche", "e1"])
        XCTAssertEqual(wall.past.last?.owed, 0.3)
        XCTAssertNil(wall.current.first?.owed)
        XCTAssertEqual(Administracion.wall([e1, e2], rows, query: " FESTI ", startOfToday: hoy).current.map(\.id), ["e1"])
    }

    func testEntregarPideCajaYQuien() {
        var form = Administracion.Form(owedTo: "Audio Pro", deliveredAt: "2026-12-30")
        XCTAssertFalse(Administracion.validate(form, fromEvent: true).any)
        XCTAssertNotNil(Administracion.validate(form, fromEvent: false).concept)
        XCTAssertNotNil(Administracion.validate(form, fromEvent: false).amount)
        form.delivered = true
        XCTAssertNotNil(Administracion.validate(form, fromEvent: true).cashBox)
        XCTAssertNotNil(Administracion.validate(form, fromEvent: true).deliveredBy)
    }

    func testQuitarLaEntregaViajaComoNull() throws {
        func sent(_ form: Administracion.Form, fromEvent: Bool) throws -> [String: Any] {
            let data = try JSONEncoder().encode(Administracion.PaymentBody(form: form, fromEvent: fromEvent, entity: "ARTA"))
            return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        }
        var form = Administracion.Form(eventId: "e1", concept: "Vallas", amount: "9,200.50", owedTo: " Estructuras ", cashBox: "VENTA",
                                       delivered: true, deliveredBy: " Ana ", deliveredAt: "2026-12-30")
        let control = try sent(form, fromEvent: true)
        XCTAssertEqual(control as? [String: String], ["cashBox": "VENTA", "owedTo": "Estructuras", "deliveredBy": "Ana", "deliveredAt": "2026-12-30"])
        let manual = try sent(form, fromEvent: false)
        XCTAssertEqual(manual["amount"] as? Double, 9200.5)
        XCTAssertEqual(manual["eventId"] as? String, "e1")
        form.delivered = false
        form.eventId = nil
        let undone = try sent(form, fromEvent: false)
        XCTAssertTrue(undone["deliveredAt"] is NSNull)
        XCTAssertTrue(undone["deliveredBy"] is NSNull)
        XCTAssertTrue(undone["eventId"] is NSNull)
    }

    func testEditarPartDeLoGuardado() {
        let form = Administracion.form(of: rows[3], eventId: nil, myName: "Paula", today: "2026-12-30")
        XCTAssertEqual(form.amount, "40")
        XCTAssertEqual(form.deliveredAt, "2026-12-03")
        XCTAssertEqual(Administracion.form(of: nil, eventId: "e2", myName: "Paula", today: "2026-12-30").deliveredBy, "Paula")
    }

    func testPeriodosYSecciones() {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "America/Mexico_City")!
        func day(_ m: Int, _ d: Int) -> Date { cal.date(from: DateComponents(year: 2026, month: m, day: d))! }
        let previous = Administracion.range(of: .previous, today: day(12, 30), calendar: cal)
        XCTAssertEqual(previous.from, day(11, 1))
        XCTAssertEqual(previous.to, day(11, 30))
        XCTAssertEqual(Administracion.range(of: .month, today: day(12, 30), calendar: cal).from, day(12, 1))
        XCTAssertEqual(Administracion.Section.of("excel", inEvent: false), .excel)
        XCTAssertEqual(Administracion.Section.of("otra", inEvent: false), .events)
        XCTAssertEqual(Administracion.Section.of("adendums", inEvent: false), .events)
        XCTAssertEqual(Administracion.Section.of("adendums", inEvent: true), .adendums)
        XCTAssertEqual(Administracion.Section.of("excel", inEvent: true), .payments)
    }

    func testSoloExcelHastaDiezMegas() {
        XCTAssertNil(Administracion.excelProblem(name: "Caja.XLSX", size: 1000))
        XCTAssertNotNil(Administracion.excelProblem(name: "caja.xls", size: 1000))
        XCTAssertNotNil(Administracion.excelProblem(name: "caja.xlsx", size: Administracion.excelMaxBytes + 1))
        XCTAssertEqual(Administracion.sizeLabel(10), "1 kB")
        XCTAssertEqual(Administracion.sizeLabel(2_621_440), "2.5 MB")
    }
}

final class PermisosTests: XCTestCase {
    func testAdministracionSoloContabilidadYDireccionGeneral() {
        XCTAssertEqual(Rbac.ROLE_PERMISSIONS.keys.filter { Rbac.canSeeAdministracion($0) }.sorted(), ["contabilidad", "dir_general"])
    }

    func testContabilidadSoloVeElDineroDelEventoNiConPermisosExtra() {
        let user = AccessUser(roleKey: "contabilidad", entities: ["ARTA", "EXPLANADA"], permissions: ["everything", "campaign.edit", "corrida.view"])
        let all: [EventModule] = [.corrida, .campaign, .formats, .po, .convenios, .ticketing, .tasks, .documents, .adendum, .testigos]
        XCTAssertEqual(all.filter { Rbac.canSeeModule(user, "ARTA", $0) }, [.po, .adendum])
        XCTAssertFalse(Rbac.canSeeFormat(user, "ARTA", "PRODUCCION"))
    }
}
