package com.artaproducciones.ops.data.api

import com.squareup.moshi.Json
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import okhttp3.MultipartBody
import retrofit2.Retrofit
import retrofit2.converter.moshi.MoshiConverterFactory
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.HTTP
import retrofit2.http.Multipart
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

// ─── Cartelera pública: la misma del sitio y sin sesión (docs/SITIO-PUBLICO.md) ──────────

data class PublicShowDto(
    val id: String = "",
    val slug: String = "",
    val title: String = "",
    val excerpt: String? = null,
    val body: String? = null,
    val coverUrl: String? = null,
    val eventDate: String? = null,
    val eventTime: String? = null,
    val venue: String? = null,
    val city: String? = null,
    val ctaLabel: String? = null,
    val ctaHref: String? = null,
    val showStatus: String? = null,
)

data class PublicShowsDto(val upcoming: List<PublicShowDto> = emptyList(), val past: List<PublicShowDto> = emptyList())

// ─── Sesión con permisos (UserDto del chat no los trae) ─────────────────────

data class ModulesMe(
    val id: String,
    val fullName: String = "",
    val title: String? = null,
    val roleKey: String? = null,
    val entities: List<String> = emptyList(),
    val permissions: List<String> = emptyList(),
    val organizationId: String? = null,
)

data class ModulesMeResponse(val user: ModulesMe)

data class PersonRef(val id: String = "", val fullName: String = "", val email: String? = null)

data class DirUserDto(
    val id: String,
    val fullName: String = "",
    val email: String? = null,
    val title: String? = null,
    val roleKey: String? = null,
)

/** `GET /users/:id/profile` (perfil de una persona, igual que `/perfil/[id]` de la web). */
data class ProfileStatsDto(
    val openTasks: Int = 0,
    val overdueTasks: Int = 0,
    val doneTasks30: Int = 0,
    val authorizedThisMonth: Int = 0,
    val authorizedAmountThisMonth: Double? = null,
)

data class ProfilePendingDto(
    val id: String,
    val title: String = "",
    val status: String = "",
    val dueAt: String? = null,
    val event: TaskEventRef? = null,
)

data class ProfileDto(
    val id: String,
    val fullName: String = "",
    val title: String? = null,
    val email: String? = null,
    val phone: String? = null,
    val roleKey: String? = null,
    val roleLabel: String? = null,
    val entities: List<String> = emptyList(),
    val active: Boolean = true,
    val createdAt: String? = null,
    val stats: ProfileStatsDto = ProfileStatsDto(),
    /** Solo la persona misma y dirección; null para los demás. */
    val pending: List<ProfilePendingDto>? = null,
)

// ─── Tareas ─────────────────────────────────────────────────────────────────

data class TaskEventRef(val id: String, val name: String = "", val status: String? = null, val entity: String? = null)

data class TaskEvidenceDto(
    val id: String,
    val fileUrl: String,
    val label: String? = null,
    val note: String? = null,
    val createdAt: String? = null,
    val uploadedBy: PersonRef? = null,
)

data class TaskActivityDto(
    val id: String,
    val action: String,
    val detail: String? = null,
    val createdAt: String,
    val actor: PersonRef? = null,
)

data class TaskDto(
    val id: String,
    val title: String = "",
    val module: String? = null,
    val detail: String? = null,
    val status: String = "OPEN",
    val dueAt: String? = null,
    val seenAt: String? = null,
    val submittedAt: String? = null,
    val completionNote: String? = null,
    val rejectionNote: String? = null,
    val approvedAt: String? = null,
    val rejectedAt: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val eventId: String? = null,
    val assigneeId: String? = null,
    val assignee: PersonRef? = null,
    val assigneeIds: List<String> = emptyList(),
    val assignees: List<PersonRef> = emptyList(),
    val createdById: String? = null,
    val createdBy: PersonRef? = null,
    val approvedBy: PersonRef? = null,
    val rejectedBy: PersonRef? = null,
    val event: TaskEventRef? = null,
    val evidences: List<TaskEvidenceDto> = emptyList(),
    val activities: List<TaskActivityDto> = emptyList(),
)

// ─── Eventos y calendario ───────────────────────────────────────────────────

data class EventCounts(val checklists: Int = 0, val purchaseOrders: Int = 0, val tasks: Int = 0)

data class EventSummaryDto(
    val id: String,
    val name: String = "",
    val artist: String? = null,
    /** Póster del evento si el API lo trae (en el demo: `fixtures/posters/x.jpg`); si no, se busca por nombre en la cartelera. */
    val posterUrl: String? = null,
    val venue: String? = null,
    val city: String? = null,
    val status: String = "DRAFT",
    val entity: String? = null,
    val startsAt: String? = null,
    val endsAt: String? = null,
    val schedule: String? = null,
    val functions: Int? = null,
    val updatedAt: String? = null,
    @Json(name = "_count") val counts: EventCounts? = null,
)

data class EventChecklistRef(
    val id: String,
    val title: String? = null,
    val progressPct: Double? = null,
    val status: String? = null,
    val template: EventTemplateRef? = null,
    /** Responsable del formato (GET events/:id, 21-11-2026). Falta en el API viejo. */
    val owner: PersonRef? = null,
    val dueAt: String? = null,
)

data class EventTemplateRef(val key: String? = null, val name: String? = null)

data class EventPoRef(
    val id: String,
    val status: String = "",
    val amount: String? = null,
    val vendorName: String? = null,
    val paymentMethod: String? = null,
    val createdAt: String? = null,
    /** Forma de pago ADENDUM: a quién, a qué cuenta y su archivo. Faltan en el API viejo. */
    val adendumPerson: String? = null,
    val adendumAccount: String? = null,
    val adendumFileUrl: String? = null,
    val adendumFileName: String? = null,
    /** 30-12-2026: cómo se paga el addendum (null = de antes, transferencia) y los datos de pago de la orden. */
    val adendumMethod: String? = null,
    val payAccount: String? = null,
    val payBank: String? = null,
    val payReference: String? = null,
    /** Rubro, descripción y partidas de la orden (la lista de Órdenes del evento, 12-12-2026). Faltan en el API viejo. */
    val rubro: String? = null,
    val description: String? = null,
    val lines: List<EventPoLineRef> = emptyList(),
)

/** Una partida de la orden dentro de `GET events/:id`: solo se cuentan; el detalle completo lo da `PoLineDto`. */
data class EventPoLineRef(val id: String = "", val concept: String = "", val qty: String? = null, val unitPrice: String? = null, val total: String? = null)

/**
 * `campaign` de `GET events/:id` (la campaña publicitaria; null si el rol no la ve o no existe). `dataJson` es JSON libre
 * (`concepts`, `finalNotes`, `convenios`): llega como mapas y listas y se lee con tolerancia en [com.artaproducciones.ops.ui.modules.Campaigns].
 */
data class EventCampaignDto(
    val id: String? = null,
    val authorized: Boolean? = null,
    val type: String? = null,
    val status: String? = null,
    val submittedAt: String? = null,
    val authorizedAt: String? = null,
    val paidAt: String? = null,
    val convenioStatus: String? = null,
    val updatedAt: String? = null,
    val dataJson: Any? = null,
)

/** Lo que contesta `POST /uploads` (el `EventFile` creado): la ruta bajo `/uploads/` y el nombre original. */
data class UploadedFileDto(
    val url: String,
    val fileName: String? = null,
    val mimeType: String? = null,
)

/** Lo que contesta `POST /purchase-orders`: solo se usa el id y el estado con que nació (el resto se relee del evento). */
data class CreatedPoDto(
    val id: String,
    val status: String = "",
    val amount: String? = null,
)

/** Fila de `GET /testigos/event/:eventId` (`PublicityProof`): la prueba de que un anuncio salió. */
data class WitnessDto(
    val id: String,
    val medium: String = "OTRO",
    val title: String = "",
    val note: String? = null,
    val link: String? = null,
    val fileUrl: String? = null,
    val fileName: String? = null,
    val mimeType: String? = null,
    val publishedAt: String? = null,
    val isPublic: Boolean = false,
    val createdBy: PersonRef? = null,
)

data class IdRef(val id: String)

data class EventDetailDto(
    val id: String,
    val name: String = "",
    val artist: String? = null,
    /** Póster del evento si el API lo trae (en el demo: `fixtures/posters/x.jpg`); si no, se busca por nombre en la cartelera. */
    val posterUrl: String? = null,
    val promoter: String? = null,
    val venue: String? = null,
    val city: String? = null,
    val status: String = "DRAFT",
    val entity: String? = null,
    val startsAt: String? = null,
    val endsAt: String? = null,
    val notes: String? = null,
    val description: String? = null,
    val schedule: String? = null,
    val functions: Int? = null,
    val createdBy: PersonRef? = null,
    val tasks: List<TaskDto> = emptyList(),
    val checklists: List<EventChecklistRef> = emptyList(),
    val purchaseOrders: List<EventPoRef> = emptyList(),
    val files: List<IdRef> = emptyList(),
    val sponsors: List<IdRef> = emptyList(),
    val ticketingSetups: List<IdRef> = emptyList(),
    /** Liga de la boletera en línea (solo `https://`). Falta en el API viejo. */
    val boleteraUrl: String? = null,
    /** Campaña publicitaria del evento; null si no hay o el rol no la ve. */
    val campaign: EventCampaignDto? = null,
)

data class CalendarNoteDto(
    val id: String,
    val entity: String? = null,
    /** `AAAA-MM-DD`, sin hora. */
    val date: String,
    val text: String = "",
    val createdBy: PersonRef? = null,
    val updatedBy: PersonRef? = null,
)

// ─── Órdenes de compra ──────────────────────────────────────────────────────

/** Fila de `GET /analytics/purchase-orders` → `orders[]` (monto ya numérico). */
data class PoRowDto(
    val id: String,
    val eventId: String,
    val eventName: String = "",
    val eventStatus: String? = null,
    val rubro: String? = null,
    val vendorName: String? = null,
    val paymentMethod: String? = null,
    val payeeType: String? = null,
    val withIva: Boolean? = null,
    val proofCount: Int = 0,
    val status: String = "",
    val amount: Double = 0.0,
    val ageDays: Int = 0,
    val createdBy: String? = null,
    val authorizedBy: String? = null,
    val createdAt: String? = null,
    val authorizedAt: String? = null,
    val paidAt: String? = null,
)

data class PoAnalyticsDto(val orders: List<PoRowDto> = emptyList())

/**
 * `GET /analytics/overview`: lo mismo que lee el Inicio del panel web (héroe, «Te toca a ti» y
 * «Comprometido sin pagar»). Solo los campos que usa la app; quien no ve OC recibe `poStates` vacío.
 */
data class OverviewDto(
    val kpis: OverviewKpis = OverviewKpis(),
    val poStates: List<PoStateDto> = emptyList(),
    val upcoming: List<OverviewEventDto> = emptyList(),
    val eventHealth: List<OverviewEventDto> = emptyList(),
)

data class OverviewKpis(
    val pendingAuthorized: Int = 0,
    val openTasks: Int = 0,
    val overdueTasks: Int = 0,
    val poPipelineAmount: Double = 0.0,
)

/** Un grupo de OC por lo que le falta: unauthorized, no_proof, unpaid, off_pay_day, paid_no_proof. */
data class PoStateDto(val key: String, val count: Int = 0, val amount: Double = 0.0, val over7: Int = 0)

data class OverviewEventDto(
    val id: String,
    val name: String = "",
    val artist: String? = null,
    /** Póster del evento si el API lo trae (en el demo: `fixtures/posters/x.jpg`); si no, se busca por nombre en la cartelera. */
    val posterUrl: String? = null,
    val startsAt: String? = null,
    val avgProgress: Double = 0.0,
    val reviewChecklists: Int = 0,
    /**
     * Revisión 05-12-2026: formatos del evento y los que faltan (`todoChecklists`) o esperan revisión
     * (`reviewChecklists`); «Formatos 3 de 8» = total − faltan − en revisión. El API ya los manda
     * (`analytics.service.ts` › eventHealth); faltan en el API viejo y en `upcoming`.
     */
    val checklistCount: Int = 0,
    val todoChecklists: Int = 0,
    /** Formatos listos (sellados o autorizados) que ya calcula el API: «Formatos 3 de 8». Falta en el API viejo. */
    val checklistsDone: Int? = null,
)

data class NameRef(val fullName: String = "")

/** Los Decimal de Prisma llegan como texto; Moshi también acepta números en un String. */
data class PoLineDto(val id: String, val concept: String = "", val qty: String? = null, val unitPrice: String? = null, val total: String? = null)

data class PoProofDto(
    val id: String,
    val label: String? = null,
    val fileUrl: String,
    val amount: String? = null,
    val createdAt: String? = null,
)

data class PoDetailDto(
    val id: String,
    val eventId: String = "",
    val rubro: String? = null,
    val vendorName: String? = null,
    val description: String? = null,
    val amount: String? = null,
    val currency: String? = null,
    val status: String = "",
    val paymentMethod: String? = null,
    val payeeType: String? = null,
    val withIva: Boolean? = null,
    val createdAt: String? = null,
    val authorizedAt: String? = null,
    val paidAt: String? = null,
    val event: TaskEventRef? = null,
    val createdBy: NameRef? = null,
    val authorizedBy: NameRef? = null,
    val lines: List<PoLineDto> = emptyList(),
    val proofs: List<PoProofDto> = emptyList(),
    /** Forma de pago ADENDUM: a quién, a qué cuenta y su archivo. Faltan en el API viejo. */
    val adendumPerson: String? = null,
    val adendumAccount: String? = null,
    val adendumFileUrl: String? = null,
    val adendumFileName: String? = null,
    /** 30-12-2026: cómo se paga el addendum (null = de antes, transferencia), datos de pago y firma de entregado. */
    val adendumMethod: String? = null,
    val payAccount: String? = null,
    val payBank: String? = null,
    val payReference: String? = null,
    val signature: PoSignatureDto? = null,
)

/** Firma de entregado de la orden: quién y cuándo (la imagen, si viene, solo en el detalle). */
data class PoSignatureDto(val signerName: String = "", val signedAt: String? = null, val imageDataUrl: String? = null)

data class PoWindowDto(
    val open: Boolean = false,
    val canPayNow: Boolean = false,
    val bypass: Boolean = false,
)

// ─── Administración (30-12-2026; `finanzas/administracion.controller.ts`) ──

/** Un evento de Administración. En una fila solo vienen [id] y [name]; en la lista, también su fecha y su arte. */
data class AdminEventRef(
    val id: String,
    val name: String = "",
    val status: String = "",
    val startsAt: String? = null,
    val endsAt: String? = null,
    val posterUrl: String? = null,
)

/** Un pago: de un evento (`ORDEN` o `ADDENDUM`: concepto y monto vienen de ahí) o capturado aquí (`MANUAL`). */
data class AdminPaymentDto(
    val id: String,
    val source: String = "MANUAL",
    val purchaseOrderId: String? = null,
    val entity: String = "",
    val event: AdminEventRef? = null,
    val concept: String = "",
    val amount: Double = 0.0,
    val paymentMethod: String? = null,
    val paid: Boolean = false,
    val cashBox: String? = null,
    val owedTo: String? = null,
    val deliveredBy: String? = null,
    val deliveredAt: String? = null,
    val createdAt: String? = null,
)

data class AdminCashBox(val key: String, val label: String)

data class AdminPaymentsDto(
    val cashBoxes: List<AdminCashBox> = emptyList(),
    val events: List<AdminEventRef> = emptyList(),
    val rows: List<AdminPaymentDto> = emptyList(),
)

/** Un Excel de contabilidad: se baja, se trabaja y se vuelve a subir; el nuevo reemplaza al anterior. */
data class AdminFileDto(
    val id: String,
    val name: String = "",
    val sizeBytes: Long = 0,
    val updatedAt: String? = null,
    val updatedBy: NameRef? = null,
)

data class FinanceProofRef(val id: String, val fileUrl: String, val label: String? = null)

data class FinanceOrderDto(
    val id: String,
    val vendorName: String? = null,
    val rubro: String? = null,
    val amount: Double = 0.0,
    val status: String = "",
    val paymentMethod: String? = null,
    val paymentLabel: String = "",
    val authorizedAt: String? = null,
    val paidAt: String? = null,
    val requestedBy: String? = null,
    val event: AdminEventRef? = null,
    val proofs: List<FinanceProofRef> = emptyList(),
    val needsProof: Boolean = false,
)

data class FinanceAdvanceDto(
    val id: String,
    val label: String = "",
    val amount: Double = 0.0,
    val status: String = "",
    val event: AdminEventRef? = null,
    val requestedBy: String? = null,
    val paidAt: String? = null,
    val proofUrl: String? = null,
)

data class FinanceSummaryDto(
    val toPay: List<FinanceOrderDto> = emptyList(),
    val paid: List<FinanceOrderDto> = emptyList(),
    val advances: List<FinanceAdvanceDto> = emptyList(),
)

// ─── Anticipos (docs/ANTICIPOS-CONTRATO.md) ────────────────────────────────

data class AdvanceEventRef(val id: String = "", val name: String = "", val entity: String? = null)

/** `PaymentProof` sin OC. `amount` es un Decimal de Prisma (texto); `advanceStatus` null en los viejos. */
data class AdvanceDto(
    val id: String,
    val eventId: String? = null,
    val label: String? = null,
    val amount: String? = null,
    val fileUrl: String? = null,
    val note: String? = null,
    val advanceStatus: String? = null,
    val createdAt: String? = null,
    val decidedAt: String? = null,
    val rejectReason: String? = null,
    val paidAt: String? = null,
    val paidProofUrl: String? = null,
    val uploadedBy: PersonRef? = null,
    val decidedBy: PersonRef? = null,
    val paidBy: PersonRef? = null,
    val event: AdvanceEventRef? = null,
)

/** Cuerpo libre: solo viajan las llaves presentes (y `null` explícito para borrar, p. ej. `dueAt`). */
typealias JsonBody = Map<String, @JvmSuppressWildcards Any?>

interface ArtaModulesApi {
    @GET("studio/public/shows")
    suspend fun publicShows(): PublicShowsDto

    @GET("auth/me")
    suspend fun me(): ModulesMeResponse

    @GET("users/directory")
    suspend fun directory(): List<DirUserDto>

    @GET("users/{id}/profile")
    suspend fun profile(@Path("id") id: String): ProfileDto

    // Tareas. [entity] en los listados: solo esa entidad (null = todas las mías, apps 1.0.0).
    @GET("tasks/mine")
    suspend fun myTasks(@Query("entity") entity: String? = null): List<TaskDto>

    @GET("tasks/requested")
    suspend fun requestedTasks(@Query("entity") entity: String? = null): List<TaskDto>

    /** Solo dirección y convenios (403 para el resto). */
    @GET("tasks/workload")
    suspend fun workload(@Query("status") status: String? = null, @Query("entity") entity: String? = null): List<TaskDto>

    @GET("tasks/event/{eventId}")
    suspend fun eventTasks(@Path("eventId") eventId: String): List<TaskDto>

    @GET("tasks/{id}")
    suspend fun task(@Path("id") id: String): TaskDto

    @POST("tasks")
    suspend fun createTask(@Body body: JsonBody): TaskDto

    @PATCH("tasks/{id}")
    suspend fun updateTask(@Path("id") id: String, @Body body: JsonBody): TaskDto

    @HTTP(method = "DELETE", path = "tasks/{id}")
    suspend fun deleteTask(@Path("id") id: String)

    @Multipart
    @POST("tasks/{id}/evidence")
    suspend fun addEvidence(@Path("id") id: String, @Part file: MultipartBody.Part): TaskEvidenceDto

    /**
     * `POST /uploads`: sube un archivo a un evento (la carátula de un addendum: `module = oc`). Los campos de texto van antes del
     * archivo (el orden de los parámetros es el de las partes): el API los lee ya con el archivo en disco, pero así el servidor
     * no depende de que lleguen después. Pide `po.edit` y que el evento siga abierto.
     */
    @Multipart
    @POST("uploads")
    suspend fun uploadEventFile(
        @Part eventId: MultipartBody.Part,
        @Part module: MultipartBody.Part,
        @Part file: MultipartBody.Part,
    ): UploadedFileDto

    /** `POST /purchase-orders`: una orden nueva (un addendum es una con `paymentMethod = ADENDUM`); nace «Por autorizar». */
    @POST("purchase-orders")
    suspend fun createPurchaseOrder(@Body body: JsonBody): CreatedPoDto

    @POST("tasks/{id}/submit")
    suspend fun submitTask(@Path("id") id: String, @Body body: JsonBody): TaskDto

    @POST("tasks/{id}/approve")
    suspend fun approveTask(@Path("id") id: String, @Body body: JsonBody = emptyMap()): TaskDto

    @POST("tasks/{id}/reject")
    suspend fun rejectTask(@Path("id") id: String, @Body body: JsonBody): TaskDto

    /** `{ body }`, máximo 2000. Responde la tarea completa; queda en `activities` con `action: comment`. */
    @POST("tasks/{id}/comments")
    suspend fun commentTask(@Path("id") id: String, @Body body: JsonBody): TaskDto

    // Eventos
    @GET("events")
    suspend fun events(@Query("entity") entity: String? = null, @Query("scope") scope: String? = null): List<EventSummaryDto>

    @GET("events/{id}")
    suspend fun event(@Path("id") id: String): EventDetailDto

    /**
     * Testigos de publicidad (solo lectura: subirlos es del panel web). La ruta existe en el API
     * (`testigos.controller.ts` › `GET testigos/event/:eventId`); un 404 solo sería un servidor viejo.
     */
    @GET("testigos/event/{eventId}")
    suspend fun eventWitnesses(@Path("eventId") eventId: String): List<WitnessDto>

    @GET("calendar/notes")
    suspend fun calendarNotes(
        @Query("entity") entity: String,
        @Query("from") from: String? = null,
        @Query("to") to: String? = null,
    ): List<CalendarNoteDto>

    /** Inicio: el mismo resumen que el panel web (`analytics.controller.ts` › overview). */
    @GET("analytics/overview")
    suspend fun overview(@Query("entity") entity: String): OverviewDto

    // Órdenes de compra
    @GET("analytics/purchase-orders")
    suspend fun poAnalytics(@Query("entity") entity: String? = null): PoAnalyticsDto

    @GET("purchase-orders/window")
    suspend fun poWindow(): PoWindowDto

    @GET("purchase-orders/{id}")
    suspend fun purchaseOrder(@Path("id") id: String): PoDetailDto

    @PATCH("purchase-orders/{id}/status")
    suspend fun setPoStatus(@Path("id") id: String, @Body body: JsonBody)

    @GET("purchase-orders/event/{eventId}")
    suspend fun eventOrders(@Path("eventId") eventId: String): List<EventPoRef>

    /** `{ fileUrl, amount }`: el archivo se sube antes con [uploadEventFile]. */
    @POST("purchase-orders/{id}/proofs")
    suspend fun addPoProof(@Path("id") id: String, @Body body: JsonBody)

    // Administración: solo contabilidad y dirección general (el API responde 403 a los demás)
    @GET("administracion/pagos")
    suspend fun adminPayments(@Query("entity") entity: String): AdminPaymentsDto

    @PUT("administracion/pagos/orden/{orderId}")
    suspend fun saveOrderPayment(@Path("orderId") orderId: String, @Body body: JsonBody)

    @POST("administracion/pagos")
    suspend fun createPayment(@Body body: JsonBody)

    @PATCH("administracion/pagos/{id}")
    suspend fun updatePayment(@Path("id") id: String, @Body body: JsonBody)

    @DELETE("administracion/pagos/{id}")
    suspend fun deletePayment(@Path("id") id: String)

    @GET("administracion/archivos")
    suspend fun adminFiles(): List<AdminFileDto>

    @POST("administracion/archivos")
    suspend fun createAdminFile(@Body body: JsonBody): AdminFileDto

    @Multipart
    @POST("administracion/archivos/subir")
    suspend fun uploadAdminFile(@Part name: MultipartBody.Part, @Part file: MultipartBody.Part): AdminFileDto

    @Multipart
    @PUT("administracion/archivos/{id}/contenido")
    suspend fun replaceAdminFile(@Path("id") id: String, @Part file: MultipartBody.Part): AdminFileDto

    @PATCH("administracion/archivos/{id}")
    suspend fun renameAdminFile(@Path("id") id: String, @Body body: JsonBody)

    @DELETE("administracion/archivos/{id}")
    suspend fun deleteAdminFile(@Path("id") id: String)

    @GET("finanzas/resumen")
    suspend fun financeSummary(@Query("entity") entity: String, @Query("from") from: String, @Query("to") to: String): FinanceSummaryDto

    // Anticipos: lo que yo puedo resolver (PENDING si apruebo, APPROVED si pago)
    @GET("finance/advances/pending")
    suspend fun pendingAdvances(@Query("entity") entity: String? = null): List<AdvanceDto>

    @PATCH("finance/advances/{id}/approve")
    suspend fun approveAdvance(@Path("id") id: String)

    /** `{ reason }` obligatorio, ≥3 caracteres. */
    @PATCH("finance/advances/{id}/reject")
    suspend fun rejectAdvance(@Path("id") id: String, @Body body: JsonBody)

    @PATCH("finance/advances/{id}/paid")
    suspend fun markAdvancePaid(@Path("id") id: String, @Body body: JsonBody = emptyMap())

    // Chat del evento (crea el canal la primera vez)
    @POST("chat/event/{eventId}")
    suspend fun openEventChannel(@Path("eventId") eventId: String): ChannelDetail
}

/** Retrofit de los módulos con el mismo OkHttp (cookies, CSRF, 401) que `ApiClient`. */
object ModulesClient {
    val api: ArtaModulesApi by lazy {
        val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
        Retrofit.Builder()
            .baseUrl(ApiClient.baseUrl)
            .client(ApiClient.http)
            .addConverterFactory(MoshiConverterFactory.create(moshi).withNullSerialization())
            .build()
            .create(ArtaModulesApi::class.java)
    }
}

/** Usuario con rol, entidades y permisos; se pide una vez por sesión. */
object ModulesSession {
    private val lock = Mutex()
    @Volatile private var cached: ModulesMe? = null
    @Volatile private var people: List<DirUserDto>? = null

    suspend fun me(expectedId: String? = null, force: Boolean = false): ModulesMe = lock.withLock {
        val current = cached
        if (!force && current != null && (expectedId == null || current.id == expectedId)) return current
        ModulesClient.api.me().user.also {
            if (current?.id != it.id) people = null
            cached = it
        }
    }

    suspend fun directory(force: Boolean = false): List<DirUserDto> {
        people?.takeIf { !force }?.let { return it }
        return ModulesClient.api.directory().also { people = it }
    }

    fun clear() {
        cached = null
        people = null
    }
}
