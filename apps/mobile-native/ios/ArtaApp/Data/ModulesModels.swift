import Foundation

// Contratos de los módulos diarios (Inicio, Tareas, Eventos, Aprobaciones), con
// las mismas formas que devuelven `tasks`, `events`, `calendar/notes`,
// `purchase-orders` y `analytics/purchase-orders`. Todo lo que el API puede
// omitir es opcional; las fechas llegan como texto ISO y se leen con `parseDate`.

// MARK: - Montos

/// `Decimal` de Prisma llega como texto («1234.50»); los montos de analytics, como número.
struct FlexDouble: Codable, Equatable, Hashable {
    let value: Double

    init(_ value: Double) { self.value = value }

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if let d = try? c.decode(Double.self) {
            value = d
        } else if let s = try? c.decode(String.self), let d = Double(s.trimmingCharacters(in: .whitespaces)) {
            value = d
        } else {
            // Un monto ilegible no debe tumbar la lista entera.
            value = 0
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        try c.encode(value)
    }
}

// MARK: - Perfil con permisos

/// `GET auth/me` completo: `UserDto` no trae entidades ni permisos.
struct ModulesProfile: Codable, Equatable {
    let id: String
    var fullName: String?
    var roleKey: String?
    var entities: [String]?
    var permissions: [String]?
}

struct ModulesMeResponse: Codable {
    let user: ModulesProfile
}

extension ModulesProfile {
    var role: String { roleKey ?? "" }

    /// Lo que piden las reglas de `Data/Rbac.swift`.
    var access: AccessUser { AccessUser(roleKey: role, entities: entities, permissions: permissions) }

    /// `isDirectionRole` del API: aprueba cualquier entrega y reabre.
    var isDirection: Bool { Rbac.isDirectionRole(role) }

    /// `hasPermission` (`Data/Rbac.swift`).
    func can(_ permission: String) -> Bool { Rbac.hasPermission(role, permissions, permission) }

    /// `canSeeModule`: ¿ve este módulo en este negocio?
    func sees(_ module: EventModule, in entity: String) -> Bool { Rbac.canSeeModule(access, entity, module) }

    /// La entidad activa (`ActiveEntity`) si la persona opera eventos en ella; `nil` si no.
    /// La app ya no junta las dos entidades: todo se pide de la activa.
    var activeEventEntity: String? {
        let active = EntityContext.entity.rawValue
        return Rbac.canAccessEventOps(entities ?? [], role, active) ? active : nil
    }

    var canCreateTasks: Bool { Rbac.canCreateTasks(role) }

    /// Ve «Todas las tareas» (`GET tasks/workload`).
    var seesTeamTasks: Bool {
        ["super_admin", "dir_general", "dir_adjunta", "gerente_arta", "dir_auditorio", "convenios"].contains(role)
    }

    var canAuthorizePO: Bool { can("po.authorize") }

    /// Administración: contabilidad y dirección general.
    var canSeeAdministracion: Bool { Rbac.canSeeAdministracion(role) }

    /// Marca pagadas las órdenes autorizadas (`PATCH purchase-orders/:id/status` con `PAID`).
    var canMarkPaid: Bool { can("po.mark_paid") }

    /// Ve anticipos y finanzas en la web (`/advances`), como `canSeeFinance` en Android.
    var seesFinance: Bool { can("finance.view") || can("finance.edit") }

    /// El API además limita: gerencia de Arta solo autoriza Arta y Auditorio solo Explanada.
    func authorizesPO(entity: String?) -> Bool {
        guard canAuthorizePO else { return false }
        if role == "gerente_arta" { return entity == "ARTA" }
        if role == "dir_auditorio" { return entity == "EXPLANADA" }
        return true
    }
}

// MARK: - Personas

struct PersonRef: Codable, Equatable, Hashable, Identifiable {
    let id: String
    var fullName: String?
    var email: String?

    var name: String {
        if let fullName, !fullName.isEmpty { return fullName }
        return email ?? "Sin nombre"
    }
}

struct NameRef: Codable, Equatable, Hashable {
    var fullName: String?
}

/// `GET users/directory`.
struct DirectoryPerson: Codable, Equatable, Hashable, Identifiable {
    let id: String
    var fullName: String?
    var email: String?
    var title: String?
    var roleKey: String?

    var name: String {
        if let fullName, !fullName.isEmpty { return fullName }
        return email ?? "Sin nombre"
    }
}

// MARK: - Tareas

struct TaskEventRef: Codable, Equatable, Hashable {
    let id: String
    var name: String?
    var status: String?
    var entity: String?
}

struct TaskEvidence: Codable, Equatable, Identifiable {
    let id: String
    let fileUrl: String
    var label: String?
    var note: String?
    var createdAt: String?
    var uploadedBy: PersonRef?

    var displayName: String {
        if let label, !label.isEmpty { return label }
        return (fileUrl as NSString).lastPathComponent
    }
}

struct TaskActivity: Codable, Equatable, Identifiable {
    let id: String
    let action: String
    var detail: String?
    var createdAt: String?
    var actor: PersonRef?
}

/// Fila de `TaskAssignment` con `assigneeIds` / `assignees` (el principal primero).
struct ArtaTask: Codable, Equatable, Identifiable {
    let id: String
    var title: String
    var module: String?
    var detail: String?
    var status: String
    var dueAt: String?
    var seenAt: String?
    var submittedAt: String?
    var completionNote: String?
    var rejectionNote: String?
    var approvedAt: String?
    var rejectedAt: String?
    var createdAt: String?
    var updatedAt: String?
    var eventId: String?
    var assigneeId: String?
    var assignee: PersonRef?
    var assigneeIds: [String]?
    var assignees: [PersonRef]?
    var createdById: String?
    var createdBy: PersonRef?
    var approvedBy: PersonRef?
    var rejectedBy: PersonRef?
    var event: TaskEventRef?
    var evidences: [TaskEvidence]?
    var activities: [TaskActivity]?
    /// ARTA | EXPLANADA (con evento, la del evento). Falta en el API viejo.
    var entity: String?
}

extension ArtaTask {
    var allAssigneeIds: [String] {
        if let ids = assigneeIds, !ids.isEmpty { return ids }
        return assigneeId.map { [$0] } ?? []
    }

    var people: [PersonRef] {
        if let list = assignees, !list.isEmpty { return list }
        return assignee.map { [$0] } ?? []
    }

    func isAssignee(_ userId: String?) -> Bool {
        guard let userId else { return false }
        return allAssigneeIds.contains(userId)
    }

    /// Hay quien pidió y no está entre los responsables: hace falta visto bueno.
    var needsApproval: Bool {
        guard let creator = createdById else { return false }
        return !isAssignee(creator)
    }

    var isDone: Bool { status == "DONE" }
    var isPendingApproval: Bool { status == "PENDING_APPROVAL" }
    var isEventClosed: Bool { event?.status == "CLOSED" || event?.status == "CANCELLED" }
    var evidenceList: [TaskEvidence] { evidences ?? [] }
    var activityList: [TaskActivity] { activities ?? [] }
}

struct CreateTaskBody: Encodable {
    var title: String
    var detail: String? = nil
    var module: String? = nil
    var assigneeIds: [String] = []
    var eventId: String? = nil
    var dueAt: String? = nil
    /// Solo sin evento (con evento, el API copia la del evento): la entidad activa.
    var entity: String? = nil
}

/// `PATCH tasks/:id`. Lo que va en `nil` no se manda; `dueAt = .some(nil)` manda `null` (quita la fecha).
struct UpdateTaskBody: Encodable {
    var title: String? = nil
    var detail: String? = nil
    var module: String? = nil
    var assigneeIds: [String]? = nil
    var status: String? = nil
    var dueAt: String?? = nil

    enum CodingKeys: String, CodingKey {
        case title, detail, module, assigneeIds, status, dueAt
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encodeIfPresent(title, forKey: .title)
        try c.encodeIfPresent(detail, forKey: .detail)
        try c.encodeIfPresent(module, forKey: .module)
        try c.encodeIfPresent(assigneeIds, forKey: .assigneeIds)
        try c.encodeIfPresent(status, forKey: .status)
        if let due = dueAt {
            if let value = due {
                try c.encode(value, forKey: .dueAt)
            } else {
                try c.encodeNil(forKey: .dueAt)
            }
        }
    }
}

struct SubmitTaskBody: Encodable {
    let completionNote: String
}

struct RejectTaskBody: Encodable {
    let note: String
}

struct TaskCommentBody: Encodable {
    let body: String
}

// MARK: - Eventos

/// Fila de `GET events`.
struct ArtaEvent: Codable, Equatable, Hashable, Identifiable {
    let id: String
    var name: String
    var artist: String?
    var promoter: String?
    var venue: String?
    var city: String?
    var status: String?
    var entity: String?
    var startsAt: String?
    var endsAt: String?
    var schedule: String?
    var functions: Int?
    var updatedAt: String?
    /// Solo el modo de muestra la trae (`fixtures/posters/…` dentro del bundle). El API real no manda imagen de evento.
    var posterUrl: String?
}

struct EventChecklistRef: Codable, Equatable, Identifiable {
    let id: String
    var title: String?
    var progressPct: Double?
    var status: String?
    /// Responsable del formato (`GET events/:id`, 21-11-2026). Falta en el API viejo.
    var owner: PersonRef?
    var dueAt: String?

    /// «Responsable: Ana · vence hoy» (ronda 7: «Lo debe» sonaba a deuda en una app con dinero).
    func assignmentLine(now: Date = artaNow()) -> String {
        // Adam (12-12-2026): sin la leyenda «Sin responsable»; sin dueño solo queda la fecha (o nada).
        var parts: [String] = []
        if let name = owner?.fullName?.trimmingCharacters(in: .whitespacesAndNewlines), !name.isEmpty {
            parts.append("Responsable: \(name)")
        }
        if let due = MDate.dueText(dueAt) { parts.append(due) }
        return parts.joined(separator: " · ")
    }
}

struct EventPurchaseOrderRef: Codable, Equatable, Identifiable {
    let id: String
    var status: String?
    var amount: FlexDouble?
    var vendorName: String?
    var rubro: String?
    var paymentMethod: String?
    var createdAt: String?
    /// Forma de pago ADENDUM: a quién, a qué cuenta y su archivo. Faltan en el API viejo.
    var adendumPerson: String?
    /// Cómo se paga el addendum (EFECTIVO, TRANSFERENCIA o DEPOSITO); los de antes no lo traen y eran transferencia.
    var adendumMethod: String?
    var adendumAccount: String?
    var adendumFileUrl: String?
    var adendumFileName: String?
    var description: String?
    /// Con qué se paga una orden: CLABE o número de cuenta, banco y concepto.
    var payAccount: String?
    var payBank: String?
    var payReference: String?

    var isAdendum: Bool { paymentMethod == "ADENDUM" }
}

/// Campaña publicitaria del evento (`campaign` de `GET events/:id`, junta 11-09-2026). Se lee a la medida y sin tumbar el evento: un
/// dato raro (número como texto, campo vacío) se ignora.
struct EventCampaignRef: Codable, Equatable {
    struct Concept: Codable, Equatable, Identifiable {
        var id: String { "\(concept)|\(from ?? "")|\(to ?? "")|\(qty)" }
        var concept: String
        var qty: Double
        var from: String?
        var to: String?
        var precioInterno: Double?
        var precioExterno: Double?
        var description: String?
    }
    struct FinalNote: Codable, Equatable, Identifiable {
        var id: String { "\(from ?? "")|\(to ?? "")|\(text)" }
        var from: String?
        var to: String?
        var text: String
    }
    struct Zone: Codable, Equatable, Identifiable {
        var id: String { zona }
        var zona: String
        var qty: Double
        var price: Double?
    }

    var status: String?
    var convenioStatus: String?
    var submittedAt: String?
    var authorizedAt: String?
    var paidAt: String?
    var concepts: [Concept] = []
    var finalNotes: [FinalNote] = []
    var convenios: [Zone] = []

    private enum Keys: String, CodingKey {
        case status, convenioStatus, submittedAt, authorizedAt, paidAt, dataJson
    }
    private enum DataKeys: String, CodingKey { case concepts, finalNotes, convenios }
    private struct AnyKey: CodingKey {
        var stringValue: String
        var intValue: Int? { nil }
        init(_ s: String) { stringValue = s }
        init?(stringValue: String) { self.stringValue = stringValue }
        init?(intValue: Int) { nil }
    }

    init(status: String? = nil, concepts: [Concept] = [], finalNotes: [FinalNote] = [], convenios: [Zone] = []) {
        self.status = status
        self.concepts = concepts
        self.finalNotes = finalNotes
        self.convenios = convenios
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        status = try? c.decodeIfPresent(String.self, forKey: .status)
        convenioStatus = try? c.decodeIfPresent(String.self, forKey: .convenioStatus)
        submittedAt = try? c.decodeIfPresent(String.self, forKey: .submittedAt)
        authorizedAt = try? c.decodeIfPresent(String.self, forKey: .authorizedAt)
        paidAt = try? c.decodeIfPresent(String.self, forKey: .paidAt)
        guard let data = try? c.nestedContainer(keyedBy: DataKeys.self, forKey: .dataJson) else { return }
        func rows(_ key: DataKeys) -> [KeyedDecodingContainer<AnyKey>] {
            guard var list = try? data.nestedUnkeyedContainer(forKey: key) else { return [] }
            var out: [KeyedDecodingContainer<AnyKey>] = []
            while !list.isAtEnd {
                if let row = try? list.nestedContainer(keyedBy: AnyKey.self) { out.append(row) } else { _ = try? list.decode(FlexDouble.self) }
            }
            return out
        }
        func text(_ row: KeyedDecodingContainer<AnyKey>, _ k: String) -> String? {
            (try? row.decodeIfPresent(String.self, forKey: AnyKey(k)))?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty
        }
        func number(_ row: KeyedDecodingContainer<AnyKey>, _ k: String) -> Double? {
            guard row.contains(AnyKey(k)), (try? row.decodeNil(forKey: AnyKey(k))) != true else { return nil }
            return (try? row.decode(FlexDouble.self, forKey: AnyKey(k)))?.value
        }
        concepts = rows(.concepts).compactMap { r in
            guard let name = text(r, "concept") else { return nil }
            if (try? r.decodeIfPresent(Bool.self, forKey: AnyKey("included"))) == false { return nil }
            return Concept(concept: name, qty: number(r, "qty") ?? 1, from: text(r, "from"), to: text(r, "to"),
                           precioInterno: number(r, "precioInterno"), precioExterno: number(r, "precioExterno"),
                           description: text(r, "description"))
        }
        finalNotes = rows(.finalNotes).compactMap { r in
            guard let t = text(r, "text") else { return nil }
            return FinalNote(from: text(r, "from"), to: text(r, "to"), text: t)
        }
        convenios = rows(.convenios).compactMap { r in
            guard let zona = text(r, "zona") else { return nil }
            return Zone(zona: zona, qty: number(r, "qty") ?? 0, price: number(r, "price"))
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Keys.self)
        try c.encodeIfPresent(status, forKey: .status)
    }
}

struct EventFileRef: Codable, Equatable, Identifiable {
    let id: String
    var fileName: String?
    var url: String?
    var module: String?
}

/// `GET events/:id` (solo lo que pintan Resumen y Tareas; el resto se ignora).
struct ArtaEventDetail: Codable, Equatable, Identifiable {
    let id: String
    var name: String
    var artist: String?
    var promoter: String?
    var venue: String?
    var city: String?
    var status: String?
    var entity: String?
    var startsAt: String?
    var endsAt: String?
    var notes: String?
    var description: String?
    var schedule: String?
    var functions: Int?
    var createdBy: PersonRef?
    var checklists: [EventChecklistRef]?
    var purchaseOrders: [EventPurchaseOrderRef]?
    var tasks: [ArtaTask]?
    var files: [EventFileRef]?
    /// Liga de la boletera en línea (solo `https://`). Falta en el API viejo.
    var boleteraUrl: String?
    /// Póster de la demo (ver `ArtaEvent.posterUrl`).
    var posterUrl: String?
    /// Campaña publicitaria (sección nativa desde el 12-12-2026). Falta si no hay o si el rol no la ve.
    var campaign: EventCampaignRef?

    var isClosed: Bool { status == "CLOSED" || status == "CANCELLED" }
}

/// Fila de `GET testigos/event/:eventId` (`PublicityProof`): la prueba de que un anuncio salió.
struct EventWitness: Codable, Equatable, Identifiable {
    let id: String
    var medium: String?
    var title: String?
    var note: String?
    var link: String?
    var fileUrl: String?
    var fileName: String?
    var mimeType: String?
    var publishedAt: String?
    var isPublic: Bool?
    var createdBy: NameRef?

    /// Medios del API (`TESTIGO_MEDIA`).
    private static let mediumLabels: [String: String] = [
        "ESPECTACULAR": "Espectaculares",
        "PENDON": "Pendones",
        "PRENSA": "Prensa",
        "RADIO": "Radio",
        "TV": "Televisión",
        "REDES": "Redes sociales",
        "WEB": "Web",
        "OTRO": "Otros",
    ]

    var mediumLabel: String {
        guard let medium else { return "Otros" }
        return Self.mediumLabels[medium] ?? medium
    }

    var isImage: Bool {
        guard let fileUrl, !fileUrl.isEmpty else { return false }
        return (mimeType ?? "").hasPrefix("image/")
    }
}

/// `POST chat/event/:eventId` devuelve el canal completo; aquí solo hace falta el id.
struct EventChannelRef: Codable {
    let id: String
}

// MARK: - Notas del calendario

struct CalendarNote: Codable, Equatable, Identifiable {
    let id: String
    /// `AAAA-MM-DD`, sin hora.
    var date: String
    var text: String
    var entity: String?
    var createdBy: PersonRef?
    var updatedBy: PersonRef?
    var createdAt: String?
    var updatedAt: String?
}

struct CalendarNoteBody: Encodable {
    let entity: String
    let date: String
    let text: String
}

struct CalendarNoteTextBody: Encodable {
    let text: String
}

// MARK: - Órdenes de compra

/// Fila de `GET analytics/purchase-orders` → `orders[]`.
struct PurchaseOrderRow: Codable, Equatable, Identifiable {
    let id: String
    var eventId: String?
    var eventName: String?
    var eventStatus: String?
    var rubro: String?
    var vendorName: String?
    var paymentMethod: String?
    var payeeType: String?
    var withIva: Bool?
    var proofCount: Int?
    var status: String
    var amount: FlexDouble?
    var ageDays: Double?
    var createdAt: String?
    /// Aquí es el nombre (texto), no un objeto.
    var createdBy: String?
    var authorizedBy: String?
    /// La pone la app: de qué entidad se pidió la lista.
    var entity: String? = nil

    /// DRAFT es una orden regresada a borrador: no espera autorización.
    var isPending: Bool { status == "PENDING_AUTH" }
    /// Autorizada: le toca a quien marca pagado.
    var isAwaitingPayment: Bool { status == "AUTHORIZED" }
    var isEventClosed: Bool { eventStatus == "CLOSED" || eventStatus == "CANCELLED" }
}

struct PurchaseOrderAnalytics: Codable {
    var orders: [PurchaseOrderRow]?
}

/// `GET purchase-orders/window`: días de cobro. Solo importa si hoy se pueden registrar pagos.
struct PurchaseOrderWindow: Codable {
    var canPayNow: Bool?
}

struct PurchaseOrderLine: Codable, Equatable, Identifiable {
    let id: String
    var concept: String?
    var qty: FlexDouble?
    var unitPrice: FlexDouble?
    var total: FlexDouble?
}

struct PurchaseOrderProof: Codable, Equatable, Identifiable {
    let id: String
    var fileUrl: String
    var label: String?
    var amount: FlexDouble?
    var createdAt: String?
}

/// `GET purchase-orders/:id`.
struct PurchaseOrderDetail: Codable, Equatable, Identifiable {
    let id: String
    var eventId: String?
    var rubro: String?
    var vendorName: String?
    var description: String?
    var status: String?
    var paymentMethod: String?
    var payeeType: String?
    var withIva: Bool?
    var amount: FlexDouble?
    var createdAt: String?
    var authorizedAt: String?
    var paidAt: String?
    var event: TaskEventRef?
    var createdBy: NameRef?
    var authorizedBy: NameRef?
    var lines: [PurchaseOrderLine]?
    var proofs: [PurchaseOrderProof]?
    /// Forma de pago ADENDUM: a quién, a qué cuenta y su archivo. Faltan en el API viejo.
    var adendumPerson: String?
    /// Cómo se paga el addendum (EFECTIVO, TRANSFERENCIA o DEPOSITO); los de antes no lo traen y eran transferencia.
    var adendumMethod: String?
    var adendumAccount: String?
    var adendumFileUrl: String?
    var adendumFileName: String?

    var payAccount: String?
    var payBank: String?
    var payReference: String?
    /// La firma de entregado de quien pidió la orden.
    var signature: PurchaseOrderSignature?

    var isAdendum: Bool { paymentMethod == "ADENDUM" }
    var isPending: Bool { status == "PENDING_AUTH" }
    var isAwaitingPayment: Bool { status == "AUTHORIZED" }
    var isEventClosed: Bool { event?.status == "CLOSED" || event?.status == "CANCELLED" }
}

struct PurchaseOrderSignature: Codable, Equatable {
    var signerName: String
    var signedAt: String?
}

struct PurchaseOrderStatusBody: Encodable {
    let status: String
}

// MARK: - Anticipos (docs/ANTICIPOS-CONTRATO.md)

/// Fila de `GET finance/advances/pending`: un `PaymentProof` sin orden de compra.
/// `event` trae `{ id, name, entity }` (sin `status`).
struct AdvanceRow: Codable, Equatable, Identifiable {
    let id: String
    var eventId: String?
    var label: String?
    var amount: FlexDouble?
    var fileUrl: String?
    var note: String?
    /// PENDING | APPROVED | REJECTED | PAID (null en comprobantes de OC).
    var advanceStatus: String?
    var createdAt: String?
    var decidedAt: String?
    var rejectReason: String?
    var paidAt: String?
    var paidProofUrl: String?
    var uploadedBy: PersonRef?
    var decidedBy: PersonRef?
    var paidBy: PersonRef?
    var event: TaskEventRef?
    /// ARTA | EXPLANADA (con evento, la del evento). Falta en el API viejo.
    var entity: String?

    var isPending: Bool { advanceStatus == "PENDING" }
    var isApproved: Bool { advanceStatus == "APPROVED" }
}

struct AdvanceRejectBody: Encodable {
    let reason: String
}

// MARK: - Inicio (`GET analytics/overview`)

/// Lo mismo que lee el Inicio del panel web: el héroe, «Te toca a ti» y «Comprometido sin pagar».
/// Quien no ve OC recibe `poStates` vacío.
struct HomeOverview: Decodable {
    var kpis: Kpis?
    var poStates: [PoState]?
    var upcoming: [OverviewEvent]?
    var eventHealth: [OverviewEvent]?

    struct Kpis: Decodable {
        var pendingAuthorized: Int?
        var openTasks: Int?
        var overdueTasks: Int?
    }

    /// Un grupo de OC por lo que le falta: unauthorized, no_proof, unpaid, off_pay_day, paid_no_proof.
    struct PoState: Decodable {
        let key: String
        var count: Int?
        var amount: FlexDouble?
        var over7: Int?
    }

    struct OverviewEvent: Decodable, Identifiable {
        let id: String
        var name: String?
        var artist: String?
        var startsAt: String?
        var avgProgress: FlexDouble?
        var reviewChecklists: Int?
        /// Cuántos formatos tiene el evento (`checklistCount` del API; falta en el API viejo). Con 0, «Sin formatos todavía».
        var checklistCount: Int?
        /// Formatos listos (sellados o autorizados): «Formatos 3 de 8». Falta en el API viejo.
        var checklistsDone: Int?
        /// Póster de la demo (ver `ArtaEvent.posterUrl`).
        var posterUrl: String?
    }
}
