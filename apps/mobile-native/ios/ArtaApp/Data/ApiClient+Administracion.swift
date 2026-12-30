import Foundation

// Administración (30-12-2026): solo contabilidad y dirección general; a los demás el API les responde 403.
extension ApiClient {
    private struct NameBody: Encodable { let name: String }
    private struct ProofBody: Encodable { let fileUrl: String; let amount: Double }

    func adminPayments(entity: String) async throws -> AdminPayments { try await get("administracion/pagos", query: ["entity": entity]) }

    /// De una orden o addendum se guarda su control; lo demás se crea o se corrige completo.
    func savePayment(_ row: AdminPayment?, _ body: Administracion.PaymentBody) async throws {
        guard let row else { return try await send("POST", "administracion/pagos", body: body) }
        if row.isManual {
            try await send("PATCH", "administracion/pagos/\(row.id)", body: body)
        } else {
            try await send("PUT", "administracion/pagos/orden/\(row.id)", body: body)
        }
    }

    func deletePayment(_ id: String) async throws { try await send("DELETE", "administracion/pagos/\(id)") }

    func eventOrders(_ eventId: String) async throws -> [EventPurchaseOrderRef] { try await get("purchase-orders/event/\(eventId)") }

    func financeSummary(entity: String, from: String, to: String) async throws -> FinanceSummary {
        try await get("finanzas/resumen", query: ["entity": entity, "from": from, "to": to])
    }

    func addOrderProof(_ orderId: String, fileUrl: String, amount: Double) async throws {
        try await send("POST", "purchase-orders/\(orderId)/proofs", body: ProofBody(fileUrl: fileUrl, amount: amount))
    }

    // MARK: Excel

    func adminFiles() async throws -> [AdminFile] { try await get("administracion/archivos") }

    func createAdminFile(name: String) async throws -> AdminFile {
        try await send("POST", "administracion/archivos", body: NameBody(name: name), as: AdminFile.self)
    }

    func renameAdminFile(_ id: String, name: String) async throws {
        try await send("PATCH", "administracion/archivos/\(id)", body: NameBody(name: name))
    }

    func deleteAdminFile(_ id: String) async throws { try await send("DELETE", "administracion/archivos/\(id)") }

    /// Uno nuevo (`replacing = nil`) o el contenido que reemplaza al de un archivo que ya está.
    func uploadAdminFile(data fileData: Data, filename: String, replacing id: String?) async throws -> AdminFile {
        var req = id.map { request("PUT", "administracion/archivos/\($0)/contenido") } ?? request("POST", "administracion/archivos/subir")
        let boundary = "arta-\(UUID().uuidString)"
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 120
        let safeName = filename.components(separatedBy: CharacterSet(charactersIn: "\"\r\n")).joined()
        var body = Data()
        if id == nil {
            body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"name\"\r\n\r\n\(safeName)\r\n".utf8))
        }
        body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(safeName)\"\r\nContent-Type: \(Administracion.excelMime)\r\n\r\n".utf8))
        body.append(fileData)
        body.append(Data("\r\n--\(boundary)--\r\n".utf8))
        req.httpBody = body
        return try JSONDecoder().decode(AdminFile.self, from: try await perform(req))
    }
}
