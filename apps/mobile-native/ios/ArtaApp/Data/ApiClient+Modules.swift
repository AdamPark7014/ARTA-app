import Foundation

// Rutas de los módulos diarios. Mismas llamadas que hace el panel web en
// `app/(app)/{dashboard,tasks,calendar,events,purchase-orders}`.
extension ApiClient {
    // MARK: Perfil

    func modulesProfile() async throws -> ModulesProfile {
        let res: ModulesMeResponse = try await get("auth/me")
        return res.user
    }

    func directory() async throws -> [DirectoryPerson] { try await get("users/directory") }

    // MARK: Tareas

    /// Listados de tareas de la entidad activa (`?entity=`, docs/entidades-arta-auditorio.md).
    func myTasks() async throws -> [ArtaTask] { try await entityTasks("tasks/mine") }
    func requestedTasks() async throws -> [ArtaTask] { try await entityTasks("tasks/requested") }

    /// Solo dirección y convenios (403 para el resto).
    func teamTasks(status: String? = nil) async throws -> [ArtaTask] {
        try await entityTasks("tasks/workload", query: ["status": status])
    }

    /// Respaldo mientras el API ignore `?entity=`: fuera las tareas de la otra entidad.
    private func entityTasks(_ path: String, query: [String: String?] = [:]) async throws -> [ArtaTask] {
        let entity = EntityContext.query
        var params = query
        params["entity"] = entity
        let list: [ArtaTask] = try await get(path, query: params)
        return list.filter { EntityContext.keeps($0.entity ?? $0.event?.entity, for: entity) }
    }

    func eventTasks(_ eventId: String) async throws -> [ArtaTask] { try await get("tasks/event/\(eventId)") }
    func task(_ id: String) async throws -> ArtaTask { try await get("tasks/\(id)") }

    /// Sin evento, la tarea es de la entidad activa; con evento, el API copia la del evento.
    func createTask(_ body: CreateTaskBody) async throws -> ArtaTask {
        var payload = body
        if payload.eventId == nil && payload.entity == nil { payload.entity = EntityContext.query }
        return try await send("POST", "tasks", body: payload, as: ArtaTask.self)
    }

    func updateTask(_ id: String, _ body: UpdateTaskBody) async throws -> ArtaTask {
        try await send("PATCH", "tasks/\(id)", body: body, as: ArtaTask.self)
    }

    func deleteTask(_ id: String) async throws { try await send("DELETE", "tasks/\(id)") }

    /// Entrega con evidencia: va a revisión de quien la pidió (o se cierra si no hay quien apruebe).
    func submitTask(_ id: String, note: String) async throws -> ArtaTask {
        try await send("POST", "tasks/\(id)/submit", body: SubmitTaskBody(completionNote: note), as: ArtaTask.self)
    }

    func approveTask(_ id: String) async throws -> ArtaTask {
        try await send("POST", "tasks/\(id)/approve", as: ArtaTask.self)
    }

    func rejectTask(_ id: String, note: String) async throws -> ArtaTask {
        try await send("POST", "tasks/\(id)/reject", body: RejectTaskBody(note: note), as: ArtaTask.self)
    }

    /// Queda en `activities` con `action: "comment"`. Responde la tarea completa.
    func commentTask(_ id: String, body: String) async throws -> ArtaTask {
        try await send("POST", "tasks/\(id)/comments", body: TaskCommentBody(body: body), as: ArtaTask.self)
    }

    /// `POST tasks/:id/evidence` (multipart: `file`, `label`, `note`). Responde la evidencia
    /// (`fileUrl`), no un `UploadResult`, por eso no sirve `uploadFile`.
    func uploadTaskEvidence(_ taskId: String, data fileData: Data, filename: String, mime: String, note: String? = nil) async throws -> TaskEvidence {
        var req = request("POST", "tasks/\(taskId)/evidence")
        let boundary = "arta-\(UUID().uuidString)"
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 120
        let safeName = filename.components(separatedBy: CharacterSet(charactersIn: "\"\r\n")).joined()
        var body = Data()
        func field(_ name: String, _ value: String) {
            body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n".utf8))
        }
        field("label", safeName)
        if let note, !note.isEmpty { field("note", note) }
        body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(safeName)\"\r\nContent-Type: \(mime)\r\n\r\n".utf8))
        body.append(fileData)
        body.append(Data("\r\n--\(boundary)--\r\n".utf8))
        req.httpBody = body
        let data = try await perform(req)
        return try JSONDecoder().decode(TaskEvidence.self, from: data)
    }

    // MARK: Eventos

    /// Eventos de la entidad activa (o de `entity`). Sin entidad conocida, todas las que la
    /// persona opera. `scope`: active | past | all.
    func events(scope: String? = nil, entity: String? = EntityContext.query) async throws -> [ArtaEvent] {
        let list: [ArtaEvent] = try await get("events", query: ["scope": scope, "entity": entity])
        return list.filter { EntityContext.keeps($0.entity, for: entity) }
    }

    func event(_ id: String) async throws -> ArtaEventDetail { try await get("events/\(id)") }

    /// Testigos de publicidad del evento (solo lectura: subirlos es del panel web). 404 = API aún sin la ruta.
    func eventWitnesses(_ eventId: String) async throws -> [EventWitness] { try await get("testigos/event/\(eventId)") }

    /// Abre (o crea) el canal de chat del evento y devuelve su id.
    func openEventChannel(_ eventId: String) async throws -> String {
        let channel = try await send("POST", "chat/event/\(eventId)", as: EventChannelRef.self)
        return channel.id
    }

    // MARK: Notas del calendario

    func calendarNotes(entity: String, from: String? = nil, to: String? = nil) async throws -> [CalendarNote] {
        try await get("calendar/notes", query: ["entity": entity, "from": from, "to": to])
    }

    func createCalendarNote(_ body: CalendarNoteBody) async throws -> CalendarNote {
        try await send("POST", "calendar/notes", body: body, as: CalendarNote.self)
    }

    func updateCalendarNote(_ id: String, text: String) async throws -> CalendarNote {
        try await send("PATCH", "calendar/notes/\(id)", body: CalendarNoteTextBody(text: text), as: CalendarNote.self)
    }

    func deleteCalendarNote(_ id: String) async throws { try await send("DELETE", "calendar/notes/\(id)") }

    // MARK: Órdenes de compra

    /// Todas las órdenes de una entidad (la misma lista que «Pagos y autorizaciones» en la web).
    /// Inicio: el mismo resumen que el panel web (`analytics.controller.ts` › overview).
    func homeOverview(entity: String) async throws -> HomeOverview {
        try await get("analytics/overview", query: ["entity": entity])
    }

    func purchaseOrders(entity: String) async throws -> [PurchaseOrderRow] {
        let res: PurchaseOrderAnalytics = try await get("analytics/purchase-orders", query: ["entity": entity])
        return (res.orders ?? []).map { row in
            var copy = row
            copy.entity = entity
            return copy
        }
    }

    func purchaseOrder(_ id: String) async throws -> PurchaseOrderDetail { try await get("purchase-orders/\(id)") }

    /// AUTHORIZED / REJECTED piden `po.authorize`; el API no guarda motivo de rechazo.
    /// PAID pide `po.mark_paid`, comprobante (salvo efectivo) y día de cobro (`purchaseOrderWindow`).
    func setPurchaseOrderStatus(_ id: String, status: String) async throws {
        try await send("PATCH", "purchase-orders/\(id)/status", body: PurchaseOrderStatusBody(status: status))
    }

    /// Días de cobro: `canPayNow` dice si hoy se registran pagos. Solo lo consulta quien marca pagado.
    func purchaseOrderWindow() async throws -> PurchaseOrderWindow { try await get("purchase-orders/window") }

    /// ¿Hoy se pueden marcar pagadas? `false` sin `po.mark_paid` (ni se consulta) o si la consulta falla:
    /// la orden se queda en «por pagar», como en Android. No lanza, para correr en paralelo con la lista.
    func canPayPurchaseOrdersNow(canMarkPaid: Bool) async -> Bool {
        guard canMarkPaid, let window = try? await purchaseOrderWindow() else { return false }
        return window.canPayNow ?? false
    }

    // MARK: Anticipos (docs/ANTICIPOS-CONTRATO.md)

    /// Lo que yo puedo resolver: `PENDING` si apruebo, `APPROVED` si pago. 404 = API aún sin la ruta.
    /// Solo la entidad activa.
    func pendingAdvances() async throws -> [AdvanceRow] {
        let entity = EntityContext.query
        let list: [AdvanceRow] = try await get("finance/advances/pending", query: ["entity": entity])
        return list.filter { EntityContext.keeps($0.entity ?? $0.event?.entity, for: entity) }
    }

    func approveAdvance(_ id: String) async throws {
        try await send("PATCH", "finance/advances/\(id)/approve")
    }

    /// `reason` obligatorio (≥3 caracteres).
    func rejectAdvance(_ id: String, reason: String) async throws {
        try await send("PATCH", "finance/advances/\(id)/reject", body: AdvanceRejectBody(reason: reason))
    }

    /// Sin comprobante de pago en esta versión: cuerpo `{}`.
    func markAdvancePaid(_ id: String) async throws {
        try await send("PATCH", "finance/advances/\(id)/paid", body: [String: String]())
    }
}
