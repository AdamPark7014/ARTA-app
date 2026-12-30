import Foundation

/// Interceptor HTTP del modo demo. Va primero en las configuraciones
/// de `ApiClient` (`DemoMode.install(on:)`) y registrado para `URLSession.shared`
/// (`DemoMode.bootstrap()`): con el demo activo NINGUNA petición http(s) de la app
/// sale a la red. Las respuestas las decide `DemoBackend`.
final class DemoURLProtocol: URLProtocol {
    override class func canInit(with request: URLRequest) -> Bool {
        guard DemoMode.isActive, let scheme = request.url?.scheme?.lowercased() else { return false }
        return scheme == "http" || scheme == "https"
    }

    override class func canonicalRequest(for request: URLRequest) -> URLRequest {
        request
    }

    /// Con `-ArtaDemoEstado lento` la respuesta se retrasa; `stopLoading` la cancela si la app ya no la espera.
    private var pending: DispatchWorkItem?

    override func startLoading() {
        let path = request.url.flatMap { DemoBackend.apiPath(of: $0) } ?? ""
        let delay = DemoState.delay(path: path, method: (request.httpMethod ?? "GET").uppercased())
        guard delay > 0 else {
            respond()
            return
        }
        let work = DispatchWorkItem { [weak self] in self?.respond() }
        pending = work
        DispatchQueue.global().asyncAfter(deadline: .now() + delay, execute: work)
    }

    private func respond() {
        let reply = DemoBackend.reply(to: request)
        let url = request.url ?? ApiConfig.baseURL
        let headers = ["Content-Type": "application/json; charset=utf-8"]
        guard let response = HTTPURLResponse(url: url, statusCode: reply.status, httpVersion: "HTTP/1.1", headerFields: headers) else {
            client?.urlProtocol(self, didFailWithError: URLError(.cannotParseResponse))
            return
        }
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        if !reply.data.isEmpty {
            client?.urlProtocol(self, didLoad: reply.data)
        }
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {
        pending?.cancel()
    }
}

/// «Servidor» del demo. Reglas:
///  - GET del API: la fixture de la clave exacta (`DemoFixtures.key`) y, si no hay,
///    la de la ruta sin query (`events?scope=active` → `events`). Sin fixture: 404,
///    que las pantallas ya tratan como «sin datos» o con su vista de error.
///  - POST/PATCH/DELETE: nada se guarda. 200 con lo grabado del recurso o de su
///    padre (`tasks/x/approve` → `tasks/x`) para que los decodificadores lo acepten;
///    si no hay, `{"ok":true}`. «Chat del evento» (`POST chat/event/:id`) devuelve el
///    canal grabado de ese evento.
///  - Lo que no es del API (fotos de `/uploads`, el socket, otros hosts): 404 vacío.
///  - Avisos: los contesta `DemoNotices`, que sí recuerda leídos y preferencias mientras la
///    app sigue abierta (así se prueban los filtros y el horario silencioso).
/// Las fechas de las respuestas se mueven al día de hoy (`DemoClock.shift`).
enum DemoBackend {
    struct Reply {
        let status: Int
        let data: Data
    }

    static func reply(to request: URLRequest) -> Reply {
        guard let url = request.url, let path = apiPath(of: url) else {
            return Reply(status: 404, data: Data())
        }
        let method = (request.httpMethod ?? "GET").uppercased()
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        // Ronda 9: estados de pantalla forzados (`-ArtaDemoEstado vacio|error|lento`); sin el argumento, nunca responde.
        if let forced = DemoState.reply(path: path, method: method) { return forced }
        if path.hasPrefix("notifications"),
           let notices = DemoNotices.reply(path: path, method: method, query: items, body: method == "PATCH" ? bodyData(of: request) : nil) {
            return notices
        }
        guard method == "GET" || method == "HEAD" else {
            return mutation(path: path)
        }
        if path == "auth/me", let me = DemoMode.meData() { return Reply(status: 200, data: DemoClock.shift(me)) }
        let key = DemoFixtures.key(path: path, queryItems: items)
        if let data = DemoFixtures.data(forKey: key) ?? DemoFixtures.data(forKey: path) {
            // Cada entidad ve lo suyo (revisión 05-12-2026: en Auditorio salían chats y tareas de Arta).
            if let entity = items.first(where: { $0.name == "entity" })?.value, !entity.isEmpty,
               ["chat/channels", "tasks/mine", "tasks/requested"].contains(path) {
                return Reply(status: 200, data: DemoClock.shift(filterByEntity(data, entity: entity, path: path)))
            }
            return Reply(status: 200, data: DemoClock.shift(data))
        }
        // Reportar y bloquear (docs/chat-reportar-bloquear.md): sin fixture, nadie bloqueado.
        if path == "chat/blocks" {
            return json(200, "[]")
        }
        // Perfil (`users/:id/profile`, 04-12-2026): se arma con el directorio y mis tareas grabadas.
        let parts = path.split(separator: "/").map(String.init)
        // Las órdenes y addendums de un evento salen del evento grabado, como en Android.
        if parts.count == 3, parts[0] == "purchase-orders", parts[1] == "event" {
            let event = DemoFixtures.data(forKey: "events/\(parts[2])")
                .flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] }
            let orders = event?["purchaseOrders"] as? [[String: Any]] ?? []
            return Reply(status: 200, data: DemoClock.shift((try? JSONSerialization.data(withJSONObject: orders)) ?? Data("[]".utf8)))
        }
        if parts.count == 3, parts[0] == "users", parts[2] == "profile", let reply = profile(parts[1]) {
            return reply
        }
        return json(404, #"{"statusCode":404,"message":"Sin datos de muestra para esta pantalla."}"#)
    }

    /// `https://host/api/chat/channels?x=1` → `chat/channels`. `nil` si no es del API.
    static func apiPath(of url: URL) -> String? {
        let base = ApiConfig.baseURL
        guard let host = url.host?.lowercased(), host == base.host?.lowercased() else { return nil }
        var prefix = base.path
        if !prefix.hasSuffix("/") { prefix += "/" }
        let full = url.path
        guard full.hasPrefix(prefix) else { return nil }
        let relative = String(full.dropFirst(prefix.count)).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        return relative.isEmpty ? nil : relative
    }

    private static func mutation(path: String) -> Reply {
        let parts = path.split(separator: "/").map(String.init)
        // Reportar un mensaje y bloquear/desbloquear: nada que grabar, solo `ok`.
        if parts.count == 4, parts[0] == "chat",
           (parts[1] == "messages" && parts[3] == "report") || (parts[1] == "users" && parts[3] == "block") {
            return json(200, #"{"ok":true}"#)
        }
        // Excel de Administración: crear, subir y reemplazar contestan el archivo; en la muestra nada se guarda.
        if parts.count >= 2, parts[0] == "administracion", parts[1] == "archivos" {
            return json(200, #"{"id":"demo-excel","name":"Excel de muestra.xlsx","sizeBytes":18432}"#)
        }
        if parts.count == 3, parts[0] == "chat", parts[1] == "event", let channelId = eventChannelId(parts[2]) {
            return json(200, "{\"id\":\"\(channelId)\"}")
        }
        if let data = DemoFixtures.data(forKey: path) {
            return Reply(status: 200, data: DemoClock.shift(data))
        }
        if parts.count > 1, let data = DemoFixtures.data(forKey: parts.dropLast().joined(separator: "/")) {
            return Reply(status: 200, data: DemoClock.shift(data))
        }
        return json(200, #"{"ok":true}"#)
    }

    /// Id del canal de chat grabado cuyo `eventId` es ese evento.
    private static func eventChannelId(_ eventId: String) -> String? {
        guard let data = DemoFixtures.data(forKey: "chat/channels") else { return nil }
        let list = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] ?? []
        let match = list.first(where: { ($0["eventId"] as? String) == eventId })
        return match?["id"] as? String
    }

    /// Entidad de cada evento grabado (`events`), para separar Arta y Auditorio en la muestra.
    private static var eventEntities: [String: String] {
        guard let data = DemoFixtures.data(forKey: "events"),
              let list = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else { return [:] }
        var map: [String: String] = [:]
        for e in list { if let id = e["id"] as? String, let ent = e["entity"] as? String { map[id] = ent } }
        return map
    }

    /// Entidad de una fila, la MISMA regla que Android (`DemoEntities.of`): la suya, la de su evento (anidado o por `eventId`) o,
    /// sin evento, la de la migración: canales y tareas de ARTA; los directos y grupos de directos son de nadie (`nil` = se ven
    /// en las dos). Ronda 7 (defecto 14): antes lo que no tenía evento (general, directos, tareas sueltas) salía en Auditorio.
    private static func entityOf(path: String, row: [String: Any], events: [String: String]) -> String? {
        if let own = row["entity"] as? String, !own.isEmpty { return own }
        if let nested = (row["event"] as? [String: Any])?["entity"] as? String, !nested.isEmpty { return nested }
        if let eventId = row["eventId"] as? String, let owner = events[eventId] { return owner }
        if path == "chat/channels" {
            let direct = (row["kind"] as? String) == "DIRECT" || (row["isGroupDm"] as? Bool) == true
            return direct ? nil : "ARTA"
        }
        if path.hasPrefix("tasks/") { return "ARTA" }
        return nil
    }

    /// Canales y tareas de otra entidad fuera; lo personal (nadie) se queda.
    private static func filterByEntity(_ data: Data, entity: String, path: String) -> Data {
        guard let list = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else { return data }
        let events = eventEntities
        let kept = list.filter { row in
            guard let owner = entityOf(path: path, row: row, events: events) else { return true }
            return owner == entity
        }
        return (try? JSONSerialization.data(withJSONObject: kept)) ?? data
    }

    private static func profile(_ id: String) -> Reply? {
        func rows(_ key: String) -> [[String: Any]] {
            guard let data = DemoFixtures.data(forKey: key) else { return [] }
            return (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] ?? []
        }
        let me = DemoFixtures.data(forKey: "auth/me")
            .flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] }?["user"] as? [String: Any]
        let self_ = (me?["id"] as? String) == id
        guard let person = rows("users/directory").first(where: { ($0["id"] as? String) == id }) ?? (self_ ? me : nil) else {
            return nil
        }
        let open = self_ ? rows("tasks/mine").filter { ($0["status"] as? String) != "DONE" } : []
        let pending: Any = self_
            ? open.prefix(5).map { t -> [String: Any] in
                ["id": t["id"] ?? "", "title": t["title"] ?? "", "status": t["status"] ?? "", "dueAt": t["dueAt"] ?? NSNull(), "event": t["event"] ?? NSNull()]
            }
            : NSNull()
        let body: [String: Any] = [
            "id": id,
            "fullName": person["fullName"] ?? "",
            "title": person["title"] ?? NSNull(),
            "email": person["email"] ?? NSNull(),
            "phone": NSNull(),
            "roleKey": person["roleKey"] ?? NSNull(),
            "entities": ["ARTA"],
            "active": true,
            "createdAt": "2025-03-01T12:00:00.000Z",
            "stats": ["openTasks": open.count, "overdueTasks": 0, "doneTasks30": self_ ? 6 : 3, "authorizedThisMonth": 0, "authorizedAmountThisMonth": NSNull()] as [String: Any],
            "pending": pending,
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: body) else { return nil }
        return Reply(status: 200, data: DemoClock.shift(data))
    }

    fileprivate static func json(_ status: Int, _ body: String) -> Reply {
        Reply(status: status, data: Data(body.utf8))
    }

    /// Dentro de un `URLProtocol` el cuerpo suele llegar como flujo, no en `httpBody`.
    private static func bodyData(of request: URLRequest) -> Data? {
        if let body = request.httpBody { return body }
        guard let stream = request.httpBodyStream else { return nil }
        stream.open()
        defer { stream.close() }
        var out = Data()
        var buffer = [UInt8](repeating: 0, count: 4096)
        while stream.hasBytesAvailable {
            let count = stream.read(&buffer, maxLength: buffer.count)
            if count <= 0 { break }
            out.append(buffer, count: count)
        }
        return out
    }
}

/// Avisos del modo de muestra. La lista sale de la fixture de siempre; lo leído y las preferencias
/// se guardan solo en memoria mientras la app sigue abierta. `URLProtocol` corre en los hilos de
/// URLSession: todo el estado va con candado.
private enum DemoNotices {
    private static let lock = NSLock()
    private static var readIds = Set<String>()
    /// Entidades a las que ya se les hizo «Leer todo» (`""` = sin `entity`, todas).
    private static var readAllEntities = Set<String>()
    private static var prefs: Data?

    private static let defaultPrefs = #"{"muted":[],"quietHours":{"enabled":false,"start":"22:00","end":"07:00"}}"#

    /// Las mismas personas de `chat/colleagues`.
    private static let lucia = (id: "c56ea4d06e6e4b57237532cd4", name: "Lucía Méndez Arriaga")
    private static let mateo = (id: "c7c0ae50aaa46fda9060d0947", name: "Mateo Ríos Calderón")
    private static let valeria = (id: "ce08d1dd4a18c703877519be3", name: "Valeria Ortega Luna")
    /// Base de las fechas de muestra (ronda 6, 05-12-2026): el «hoy» congelado de la demo (sáb 5 dic, 09:41 de
    /// México), el mismo de las fixtures, para que «hace 12 min» cuadre con el chat y los avisos.
    private static var sampleNow: Date { DemoClock.now }

    /// `nil`: no es de avisos, sigue la lógica general.
    static func reply(path: String, method: String, query: [URLQueryItem], body: Data?) -> DemoBackend.Reply? {
        let entity = query.first(where: { $0.name == "entity" })?.value ?? ""
        switch (method, path) {
        case ("GET", "notifications/preferences"):
            return savedPrefs()
        case ("PATCH", "notifications/preferences"):
            return savePrefs(body)
        case ("GET", "notifications"):
            // La fixture cabe entera en la primera página: `before` ya no trae nada más.
            if query.contains(where: { $0.name == "before" }) { return DemoBackend.json(200, "[]") }
            let unreadOnly = query.first(where: { $0.name == "unread" })?.value == "1"
            let rows = notices(entity: entity).filter { !unreadOnly || !isRead($0) }
            return encode(rows)
        case ("GET", "notifications/unread-count"):
            let count = notices(entity: entity).filter { !isRead($0) }.count
            return DemoBackend.json(200, "{\"count\":\(count)}")
        case ("POST", "notifications/read-all"):
            lock.lock()
            readAllEntities.insert(entity)
            lock.unlock()
            return DemoBackend.json(200, #"{"ok":true}"#)
        case ("GET", "notifications/sent"):
            return encode(sentRows(entity: entity))
        case ("POST", "notifications/seen"):
            // La app no lo manda en el demo; si llegara, no se marca nada.
            return DemoBackend.json(200, #"{"seen":0}"#)
        default:
            break
        }
        let parts = path.split(separator: "/").map(String.init)
        if method == "PATCH", parts.count == 3, parts[0] == "notifications", parts[2] == "read" {
            lock.lock()
            readIds.insert(parts[1])
            lock.unlock()
            return DemoBackend.json(200, #"{"ok":true}"#)
        }
        return nil
    }

    private static func savedPrefs() -> DemoBackend.Reply {
        lock.lock()
        let saved = prefs
        lock.unlock()
        return saved.map { DemoBackend.Reply(status: 200, data: $0) } ?? DemoBackend.json(200, defaultPrefs)
    }

    private static func savePrefs(_ body: Data?) -> DemoBackend.Reply {
        guard let body, !body.isEmpty else { return savedPrefs() }
        lock.lock()
        prefs = body
        lock.unlock()
        return DemoBackend.Reply(status: 200, data: body)
    }

    /// Filas de la fixture con fechas al día, de esa entidad y con `readAt` si ya se leyeron aquí.
    private static func notices(entity: String) -> [[String: Any]] {
        guard let raw = DemoFixtures.data(forKey: "notifications") else { return [] }
        let recorded = (try? JSONSerialization.jsonObject(with: DemoClock.shift(raw))) as? [[String: Any]] ?? []
        let list = recorded + [seenReceipt()]
        lock.lock()
        let ids = readIds
        let allRead = readAllEntities
        lock.unlock()
        let stamp = ISO8601DateFormatter().string(from: DemoClock.now)
        return list.compactMap { (row: [String: Any]) -> [String: Any]? in
            let rowEntity = row["entity"] as? String
            if !entity.isEmpty, let rowEntity, rowEntity != entity { return nil }
            guard !isRead(row) else { return row }
            let rowId = (row["id"] as? String) ?? ""
            let readHere = ids.contains(rowId)
                || allRead.contains("")
                || (rowEntity == nil && !allRead.isEmpty)
                || (rowEntity.map { allRead.contains($0) } ?? false)
            guard readHere else { return row }
            var copy = row
            copy["readAt"] = stamp
            return copy
        }
    }

    private static func isRead(_ row: [String: Any]) -> Bool {
        row["readAt"] is String
    }

    // MARK: Acuse de visto (sin fixture: va aquí con fechas relativas a hoy)

    /// El acuse de lo que Lucía vio en `sentRows`: enseña el ojo y su liga a «Enviados».
    private static func seenReceipt() -> [String: Any] {
        [
            "id": "demo-notice-seen",
            "type": "notice.seen",
            "title": "Lucía M. vio tus menciones",
            "body": "Noche de Boleros · Enviar el plano de escenario",
            "linkUrl": "/notifications?tab=enviados",
            "entity": "ARTA",
            // Ya leído: el acuse es informativo y no cuenta en «Por atender» ni en la campana.
            "readAt": minutesAgo(11),
            "createdAt": minutesAgo(12),
            "actor": ["id": lucia.id, "fullName": lucia.name],
        ]
    }

    /// `GET notifications/sent`, de lo más nuevo a lo más viejo y con un ejemplo de cada estado de la
    /// píldora. Títulos como los arma el API; ligas a tareas y canales que sí existen en el demo.
    private static func sentRows(entity: String) -> [[String: Any]] {
        var rows: [[String: Any]] = []
        // Ronda 7 (defecto 14): Auditorio tiene sus propios canales y tareas; lo que ve aquí es suyo, no de ARTA.
        if entity.isEmpty || entity == "EXPLANADA" {
            // Ronda 8 (defecto 12): «Enviados» cuenta lo mismo que el chat y el historial de cada tarea. Daniela no escribió en el
            // canal «general» de Auditorio, así que no hay mención suya; la tarea se creó el 2 dic a las 10:00 (71 h 41 min).
            rows += [
                sentRow(
                    "task.assigned",
                    "Asignaste a Mateo R.: Revisar el rider de luces con el recinto",
                    "/events/c159b2f535555db3effcb05ba?tab=tasks&task=cfafcd6b5a7c948bfde6d8c25",
                    minutes: 4301,
                    [person(mateo, seen: 4290)]
                ),
            ]
        }
        if entity.isEmpty || entity == "ARTA" {
            rows += [
                // Ronda 8 (defecto 12): las horas son las de los mensajes y tareas de las fixtures. La mención en «general» es del
                // jueves 4 dic 16:59 (1002 min), la del canal del evento de ayer 19:10 (871 min) y la del plano coincide con la
                // entrega de las 06:41 (180 min). Se quitó el «comentó» de hace 20 min: la tarea del rider no tiene comentarios.
                sentRow("chat.mention", "Mencionaste a Mateo R. y Valeria O. en general", "/chat?channel=c7f77b485b329c6ecd8b7dfba", minutes: 1002, [
                    person(mateo, seen: 560), person(valeria, seen: 560),
                ]),
                sentRow(
                    "chat.mention",
                    "Mencionaste a Lucía M. y Mateo R. en Trío Luna de Plata · Noche de Boleros",
                    "/chat?channel=c65090e75d0dc02ce58fd8254",
                    minutes: 871,
                    [person(lucia, seen: 12), person(mateo, read: 40)]
                ),
                sentRow(
                    "task.mention",
                    "Mencionaste a Lucía M. y Mateo R. en: Enviar el plano de escenario al recinto",
                    "/events/cbf9b2784b0797342c1629b09?tab=tasks&task=c3b2a1069f3d808b124c49e08",
                    minutes: 180,
                    [person(lucia, seen: 12), person(mateo, seen: 130)]
                ),
                sentRow(
                    "task.assigned",
                    "Asignaste a Mateo R.: Confirmar el recinto y el acceso de proveedores",
                    "/events/cbf9b2784b0797342c1629b09?tab=tasks&task=c40c99ec13d86f7ea7b453962",
                    minutes: 4320,
                    [person(mateo, seen: 4300)]
                ),
                sentRow(
                    "task.assigned",
                    "Asignaste a Mateo R.: Cerrar la lista de medios para la rueda de prensa",
                    "/events/c3a7d51e90b24f68c1e0a5d72?tab=tasks&task=ced2acc3fbe422e89ea322ed0",
                    minutes: 2880,
                    [person(mateo, seen: 2860)]
                ),
            ]
        }
        // De lo más nuevo a lo más viejo (las fechas ISO se ordenan como texto).
        return rows.sorted { (($0["createdAt"] as? String) ?? "") > (($1["createdAt"] as? String) ?? "") }
    }

    private static func sentRow(_ type: String, _ title: String, _ link: String, minutes: Int, _ recipients: [[String: Any]]) -> [String: Any] {
        [
            "key": "\(type)|\(link)|\(title)",
            "type": type,
            "title": title,
            "linkUrl": link,
            "createdAt": minutesAgo(minutes),
            "recipients": recipients,
        ]
    }

    private static func person(_ who: (id: String, name: String), seen: Int? = nil, read: Int? = nil) -> [String: Any] {
        ["id": who.id, "fullName": who.name, "seenAt": optionalStamp(seen), "readAt": optionalStamp(read)]
    }

    private static func optionalStamp(_ minutes: Int?) -> Any {
        guard let minutes else { return NSNull() }
        return minutesAgo(minutes)
    }

    private static func minutesAgo(_ minutes: Int) -> String {
        ISO8601DateFormatter().string(from: sampleNow.addingTimeInterval(TimeInterval(-60 * minutes)))
    }

    private static func encode(_ rows: [[String: Any]]) -> DemoBackend.Reply {
        guard let data = try? JSONSerialization.data(withJSONObject: rows) else {
            return DemoBackend.json(200, "[]")
        }
        return DemoBackend.Reply(status: 200, data: data)
    }
}
