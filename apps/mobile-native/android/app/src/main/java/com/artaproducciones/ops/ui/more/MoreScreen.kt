package com.artaproducciones.ops.ui.more

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.clickable
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Home
import androidx.compose.ui.unit.sp
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import com.artaproducciones.ops.ui.theme.ChatTeal
import com.artaproducciones.ops.ui.theme.ArtaBlue
import com.artaproducciones.ops.ui.theme.fadingEdges
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.FactCheck
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.ConfirmationNumber
import androidx.compose.material.icons.outlined.AccountBalance
import androidx.compose.material.icons.outlined.AddCircleOutline
import androidx.compose.material.icons.outlined.Badge
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.Brush
import androidx.compose.material.icons.outlined.Build
import androidx.compose.material.icons.outlined.Business
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Campaign
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.ConfirmationNumber
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.DirectionsBus
import androidx.compose.material.icons.outlined.DoNotDisturbOn
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Hotel
import androidx.compose.material.icons.outlined.Key
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.PersonRemove
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.outlined.PrivacyTip
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.Receipt
import androidx.compose.material.icons.outlined.ReportProblem
import androidx.compose.material.icons.outlined.RequestQuote
import androidx.compose.material.icons.outlined.Restaurant
import androidx.compose.material.icons.outlined.Security
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Summarize
import androidx.compose.material.icons.outlined.SupportAgent
import androidx.compose.material.icons.outlined.TableChart
import androidx.compose.material.icons.outlined.Webhook
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import com.artaproducciones.ops.data.api.ModulesSession
import com.artaproducciones.ops.ui.modules.ModulesPerms
import com.artaproducciones.ops.ui.modules.loadApprovals
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.offset
import androidx.compose.ui.unit.dp
import com.artaproducciones.ops.BuildConfig
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.Rbac
import com.artaproducciones.ops.data.Session
import com.artaproducciones.ops.data.api.ApiClient
import com.artaproducciones.ops.data.api.UserDto
import com.artaproducciones.ops.data.api.WebSessionBridge
import com.artaproducciones.ops.demo.DemoMode
import com.artaproducciones.ops.push.PushRegistration
import com.artaproducciones.ops.ui.chat.ModerationText
import com.artaproducciones.ops.ui.common.ArtaZone
import com.artaproducciones.ops.ui.common.Avatar
import com.artaproducciones.ops.ui.common.EntitySelector
import com.artaproducciones.ops.ui.common.LegalLinks
import com.artaproducciones.ops.ui.common.dateTimeShort
import com.artaproducciones.ops.ui.common.launcherColumns
import com.artaproducciones.ops.ui.common.timeShort
import com.artaproducciones.ops.ui.common.todayInArta
import com.artaproducciones.ops.ui.demo.DEMO_WEB_DETAIL
import com.artaproducciones.ops.ui.demo.DEMO_WEB_TITLE
import com.artaproducciones.ops.ui.modules.ModuleNav
import com.artaproducciones.ops.ui.modules.toast
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaSectionLabel
import com.artaproducciones.ops.ui.theme.ArtaTopBar
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.ConceptIcon
import com.artaproducciones.ops.ui.theme.FlatCard
import com.artaproducciones.ops.ui.modules.ModulesStore
import androidx.compose.ui.semantics.contentDescription
import com.artaproducciones.ops.ui.theme.LocalActiveEntity
import com.artaproducciones.ops.ui.theme.TextButton
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.time.LocalDate
import java.time.LocalTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Módulo del panel web que se abre en la vista web de la app. */
data class WebModule(
    val path: String,
    val label: String,
    val group: String,
    val icon: ImageVector,
    val hidden: Boolean,
)

/**
 * Espejo de `apps/web/lib/access-matrix.ts` (`NAV_ITEMS` + `canSeeNavItem` + `visibleNavItems`); los
 * permisos salen de `data/Rbac.kt`. Si cambia el menú lateral de la web, cambia aquí: la regla es
 * «mismo menú, mismos permisos».
 */
object WebModules {
    private const val HIDDEN_GROUP = "Vistas de portafolio"
    private const val ARTA = "ARTA"
    private const val EXPLANADA = "EXPLANADA"

    /** Lo que ya es pestaña nativa no se repite en «Más». */
    private val NATIVE_TABS = setOf("/dashboard", "/chat", "/tasks")

    private val FOLDER_CENTRIC_ROLES = setOf("convenios", "enlace_gobierno", "solo_carpetas")

    /** `ROLE_SURFACED`: vistas de portafolio que para un rol son su trabajo diario y salen a «Control». */
    private val ROLE_SURFACED = mapOf(
        "contabilidad" to setOf("/advances"),
        "practicante" to setOf("/testigos"),
    )

    private val ROLE_DEFAULT_ENTITIES: Map<String, List<String>> = mapOf(
        "gerente_arta" to listOf(ARTA),
        "dir_auditorio" to listOf(EXPLANADA, ARTA),
    )

    private val ROLE_LABELS = mapOf(
        "super_admin" to "Administración de plataforma",
        "dir_general" to "Dirección general",
        "dir_adjunta" to "Dirección adjunta",
        "gerente_arta" to "Gerencia Arta",
        "dir_auditorio" to "Dirección Auditorio",
        "logistica" to "Logística y producción",
        "convenios" to "Convenios y patrocinios",
        "enlace_gobierno" to "Enlace gobierno y pagos",
        "solo_carpetas" to "Solo carpetas",
        "contabilidad" to "Contabilidad y comercial",
        "practicante" to "Practicante (sitio y testigos)",
        "compras" to "Compras",
        "produccion" to "Producción",
        "contenido" to "Contenido e imágenes",
        "catering" to "Catering",
    )

    private val EVERYONE_BUT_FOLDERS = listOf(
        "super_admin", "dir_general", "dir_adjunta", "gerente_arta", "dir_auditorio", "logistica", "convenios", "enlace_gobierno",
        "contabilidad", "compras", "produccion",
    )
    private val ADMINS = listOf("dir_general", "super_admin")
    private val DIRECTION = listOf("dir_general", "dir_adjunta", "super_admin")
    private val OPS = listOf("checklist.edit", "event.create", "everything")

    private class Rule(
        val href: String,
        val label: String,
        val group: String,
        val icon: ImageVector,
        val query: String? = null,
        val permissions: List<String> = emptyList(),
        val roles: List<String> = emptyList(),
        val entities: List<String> = emptyList(),
        val requiresEventOps: Boolean = false,
        val requiresCalendar: Boolean = false,
        val hidden: Boolean = false,
        /** Minuta 09-12-2026: sale del menú (ni en «Más herramientas»); sus datos y rutas siguen. */
        val retired: Boolean = false,
    ) {
        val path: String get() = if (query != null) "$href?$query" else href
    }

    private val RULES = listOf(
        Rule("/dashboard", "Inicio", "Hoy", Icons.Outlined.Home),
        Rule("/finanzas", "Finanzas", "Hoy", Icons.Outlined.AccountBalance, permissions = listOf("finanzas.view", "everything"), retired = true),
        Rule("/chat", "Chat", "Hoy", Icons.Outlined.ChatBubbleOutline, retired = true),
        Rule("/ubicacion", "Ubicación", "Equipo", Icons.Outlined.LocationOn, roles = ADMINS),
        Rule("/events/new", "Nuevo evento", "Eventos", Icons.Outlined.Add, permissions = listOf("event.create", "everything"), requiresEventOps = true, retired = true),
        Rule("/events", "Eventos", "Eventos", Icons.Outlined.StarOutline, query = "scope=active", requiresEventOps = true, retired = true),
        Rule("/events", "Eventos pasados", "Eventos", Icons.Outlined.History, query = "scope=past", requiresEventOps = true, retired = true),
        Rule("/calendar", "Calendario", "Hoy", ConceptIcon.Evento, requiresCalendar = true),
        Rule("/tasks", "Tareas", "Hoy", ConceptIcon.Tarea, roles = EVERYONE_BUT_FOLDERS),
        Rule("/purchase-orders", "Órdenes de compra", "Dinero", ConceptIcon.Orden, permissions = listOf("po.view", "po.edit", "po.authorize", "po.mark_paid", "everything"), requiresEventOps = true, retired = true),
        Rule("/studio", "Studio web", "Sitio web", Icons.Outlined.Brush, permissions = listOf("studio.edit", "everything"), entities = listOf(ARTA)),
        Rule("/testigos", "Testigos de publicidad", "Sitio web", Icons.Outlined.PhotoLibrary, permissions = listOf("testigos.edit", "everything"), hidden = true),
        Rule("/studio/practicantes", "Perfiles de practicante", "Sitio web", Icons.Outlined.Badge, permissions = listOf("practicantes.manage", "everything"), hidden = true),
        Rule("/site", "Ver sitio Arta", "Sitio web", Icons.Outlined.Public, entities = listOf(ARTA)),
        Rule("/users", "Usuarios", "Admin", Icons.Outlined.Group, permissions = listOf("users.manage", "users.create"), roles = ADMINS),
        Rule("/settings", "Notificaciones", "Admin", Icons.Outlined.Settings, permissions = listOf("users.manage", "everything"), roles = DIRECTION),
        Rule("/organizations", "Organización", "Admin", Icons.Outlined.Business, permissions = listOf("users.manage", "everything"), roles = ADMINS),
        Rule("/security", "Sesiones", "Admin", Icons.Outlined.Security),
        Rule("/audit", "Auditoría", "Admin", Icons.AutoMirrored.Outlined.FactCheck, permissions = listOf("users.manage", "everything"), roles = DIRECTION),
        Rule("/webhooks", "Conexiones", "Admin", Icons.Outlined.Webhook, permissions = listOf("users.manage", "everything"), roles = DIRECTION, retired = true),
        Rule("/digests", "Resúmenes", "Admin", Icons.Outlined.Summarize, permissions = listOf("users.manage", "everything"), roles = DIRECTION, retired = true),
        Rule("/checklists", "Plantillas", HIDDEN_GROUP, Icons.Outlined.Checklist, permissions = listOf("checklist.edit", "everything"), requiresEventOps = true, hidden = true),
        Rule("/folders", "Carpetas generales", HIDDEN_GROUP, Icons.Outlined.Folder, permissions = listOf("folders.edit", "checklist.edit", "everything"), hidden = true),
        Rule("/finance", "Corridas", HIDDEN_GROUP, Icons.Outlined.TableChart, permissions = listOf("corrida.view", "everything"), entities = listOf(ARTA), requiresEventOps = true, hidden = true, retired = true),
        Rule("/campaigns", "Campañas", "Eventos", Icons.Outlined.Campaign, permissions = listOf("campaign.view", "campaign.edit", "everything"), entities = listOf(ARTA), requiresEventOps = true, retired = true),
        Rule("/ticketing", "Boletera", "Eventos", Icons.Outlined.ConfirmationNumber, permissions = listOf("ticketing.view", "ticketing.edit", "everything"), requiresEventOps = true, retired = true),
        Rule("/advances", "Anticipos", HIDDEN_GROUP, ConceptIcon.Anticipo, permissions = listOf("checklist.edit", "finance.view", "finance.edit", "everything"), requiresEventOps = true, hidden = true, retired = true),
        Rule("/hospitality", "Hospedaje", HIDDEN_GROUP, Icons.Outlined.Hotel, permissions = OPS, requiresEventOps = true, hidden = true),
        Rule("/transport", "Transportación", HIDDEN_GROUP, Icons.Outlined.DirectionsBus, permissions = OPS, requiresEventOps = true, hidden = true),
        Rule("/catering", "Catering", HIDDEN_GROUP, Icons.Outlined.Restaurant, permissions = OPS, requiresEventOps = true, hidden = true),
        Rule("/press", "Rueda de prensa", HIDDEN_GROUP, Icons.Outlined.Mic, permissions = OPS, requiresEventOps = true, hidden = true),
        Rule("/arts", "Artes", HIDDEN_GROUP, Icons.Outlined.Palette, permissions = OPS, requiresEventOps = true, hidden = true),
        Rule("/pendones", "Pendones", HIDDEN_GROUP, Icons.Outlined.Flag, permissions = OPS, requiresEventOps = true, hidden = true),
        Rule("/risk", "Riesgo", HIDDEN_GROUP, Icons.Outlined.ReportProblem, permissions = OPS, requiresEventOps = true, hidden = true),
        Rule("/maintenance", "Mantenimiento", HIDDEN_GROUP, Icons.Outlined.Build, permissions = OPS, entities = listOf(EXPLANADA), requiresEventOps = true, hidden = true),
        Rule("/vendor", "PIN proveedores", HIDDEN_GROUP, Icons.Outlined.Key, permissions = listOf("vendor.pin", "everything"), requiresEventOps = true, hidden = true, retired = true),
    )

    /** Orden de los grupos del menú de la web. */
    val GROUP_ORDER = listOf("Hoy", "Eventos", "Dinero", "Equipo", "Sitio web", "Admin")

    fun roleLabel(roleKey: String?): String {
        if (roleKey.isNullOrBlank()) return ""
        ROLE_LABELS[roleKey]?.let { return it }
        val plain = roleKey.replace(Regex("[._-]+"), " ").trim()
        return plain.replaceFirstChar { it.uppercase() }
    }

    private fun isTop(role: String) = role == "super_admin" || role == "dir_general"

    private fun userEntities(user: UserDto?): List<String> {
        val role = user?.roleKey.orEmpty()
        return user?.entities?.takeIf { it.isNotEmpty() } ?: ROLE_DEFAULT_ENTITIES[role] ?: listOf(ARTA, EXPLANADA)
    }

    /** Entidad con la que trabaja la web: la del dominio del panel si la persona la tiene (igual que `user-context`). */
    fun entityFor(user: UserDto?): String {
        val host = ApiClient.originUrl.host.lowercase()
        val hostEntity = if (host.startsWith("auditorio.")) EXPLANADA else ARTA
        val role = user?.roleKey.orEmpty()
        val entities = userEntities(user)
        return if (isTop(role) || hostEntity in entities) hostEntity else entities.firstOrNull() ?: ARTA
    }

    private fun userHasPermission(role: String, extra: List<String>, needed: List<String>): Boolean {
        if (needed.isEmpty() || isTop(role) || "everything" in extra) return true
        return needed.any { Rbac.hasPermission(role, extra, it) }
    }

    /** `canAccessEventOps` de access-matrix: el menú solo mira el rol en esta entidad. */
    private fun canAccessEventOps(role: String, entity: String): Boolean = Rbac.canAccessEventOps(listOf(entity), role, entity)

    private fun canSee(role: String, extra: List<String>, rule: Rule, entity: String): Boolean {
        if (rule.entities.isNotEmpty() && entity !in rule.entities) return false
        if (rule.href == "/folders" && !Rbac.canSeeGeneralFolders(role)) return false
        if (rule.href == "/ubicacion" && !Rbac.canSeeTeamLocation(role)) return false
        if (rule.requiresEventOps && !canAccessEventOps(role, entity)) return false
        if (rule.requiresCalendar && !Rbac.canSeeEventCalendar(listOf(entity), role, entity)) return false
        if (rule.roles.isNotEmpty() && role !in rule.roles && !isTop(role)) return false
        return userHasPermission(role, extra, rule.permissions)
    }

    /**
     * Módulos que la barra lateral web le muestra a [user] en [entity] (el negocio activo), sin los que
     * ya son pestaña nativa salvo con [includeNative] («Todo» e Inicio los muestran como la web).
     */
    fun launcherFor(user: UserDto, entity: String): List<WebModule> =
        // Como Inicio de la web en el teléfono: los de todos los días, sin Inicio, «Nuevo evento» ni «Eventos pasados».
        visibleFor(user, entity, includeNative = true)
            .filter { !it.hidden && it.path != "/dashboard" && !it.path.startsWith("/events/new") && !it.path.contains("scope=past") }
            .take(8)

    fun visibleFor(user: UserDto, entity: String, includeNative: Boolean = false): List<WebModule> {
        val role = user.roleKey.orEmpty()
        val surfaced = ROLE_SURFACED[role].orEmpty()
        // El practicante no trabaja con carpetas generales: su menú es Studio, testigos y calendario.
        val needsFolders = role != "practicante" && (!canAccessEventOps(role, entity) || role in FOLDER_CENTRIC_ROLES)
        return RULES
            .filter { !it.retired && (includeNative || it.href !in NATIVE_TABS) && canSee(role, user.permissions, it, entity) }
            .map { rule ->
                when {
                    needsFolders && rule.href == "/folders" -> WebModule(rule.path, rule.label, "Equipo", rule.icon, hidden = false)
                    rule.href in surfaced -> WebModule(rule.path, rule.label, "Eventos", rule.icon, hidden = false)
                    else -> WebModule(rule.path, rule.label, rule.group, rule.icon, rule.hidden)
                }
            }
    }
}

/** Pestaña «Más»: perfil, todos los módulos web de mi rol y ajustes de la app. */
@Composable
fun MoreScreen(user: UserDto, nav: ModuleNav, chatUnread: Int = 0) {
    val context = LocalContext.current
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    // Campañas y Corridas solo en Arta: manda el negocio en el que se está trabajando.
    val entity = ActiveEntity.current.key
    val modules = remember(user, entity) { WebModules.visibleFor(user, entity, includeNative = true) }
    val hiddenModules = remember(modules) { modules.filter { it.hidden } }
    var showMore by rememberSaveable { mutableStateOf(false) }
    var confirmLogout by remember { mutableStateOf(false) }
    var loggingOut by remember { mutableStateOf(false) }
    var dndUntil by remember { mutableStateOf<OffsetDateTime?>(null) }
    var dndDialog by remember { mutableStateOf(false) }
    var demoWebNotice by remember { mutableStateOf(false) }
    var openingBrowser by remember { mutableStateOf(false) }
    val demo = DemoMode.isActive

    LaunchedEffect(Unit) {
        runCatching { chatPrefs(null) }.getOrNull()?.let { dndUntil = it }
    }

    fun setDnd(until: OffsetDateTime?) {
        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
        val previous = dndUntil
        dndUntil = until
        scope.launch {
            val body = JSONObject().put("dndUntil", until?.toString() ?: JSONObject.NULL).toString()
            runCatching { chatPrefs(body) }
                .onSuccess { dndUntil = it }
                .onFailure { dndUntil = previous }
        }
    }

    // Revisión 05-12-2026 (maqueta de Android aprobada): barra superior de Material 3 con «Todo», tu perfil en una fila y las
    // secciones Dinero / Eventos / Equipo y sitio con mosaicos de color. Sin Inicio, Eventos, Tareas ni Chat: ya están en la barra.
    val listState = rememberLazyListState()
    // Lo que espera mi autorización (lo último cargado por Inicio o Aprobaciones): el globo rojo de Órdenes.
    // Ronda 5: el mismo número que en Inicio. Si Inicio aún no cargó lo que espera mi autorización, se pide aquí.
    // R8 (defecto 4): el globo de Órdenes sale de `ApprovalsData.ordersBadge`, el mismo cálculo que usa Inicio.
    var poBadge by remember {
        mutableIntStateOf(ModulesStore.approvals?.let { a -> ModulesStore.perms?.let { p -> a.ordersBadge(p) } } ?: 0)
    }
    LaunchedEffect(user.id, entity) {
        val p = ModulesStore.perms ?: runCatching { ModulesPerms(ModulesSession.me(expectedId = user.id)) }.getOrNull()?.also { ModulesStore.perms = it }
        if (p != null && (p.canAuthorizePo || p.canMarkPaid)) {
            val a = ModulesStore.approvals ?: runCatching { loadApprovals(p) }.getOrNull()?.also { ModulesStore.approvals = it }
            poBadge = a?.ordersBadge(p) ?: 0
        }
    }
    // R6 (defecto 6): siempre en tres grupos con su encabezado (Dinero, Eventos, Equipo y sitio), con todo a la vista y cuatro
    // por renglón, como la maqueta. La tarjeta única «Módulos» de la ronda 5 dejaba a «Carpetas» huérfano en una segunda fila.
    val todoGroups = remember(modules) {
        todoOrdered(modules.filter { !it.hidden && !isInTabBar(it) })
            .groupBy(::todoGroupOf).toList()
    }
    Column(Modifier.fillMaxSize()) {
    ArtaTopBar("Todo")
    // El contenido se desvanece al pasar bajo la barra de estado en vez de cortarse en seco.
    LazyColumn(Modifier.weight(1f).fadingEdges(listState, start = 20.dp, end = 28.dp), state = listState, contentPadding = PaddingValues(bottom = 32.dp)) {
        item(key = "profile") { ProfileHeader(user, onClick = { nav.openProfile(user.id) }) }

        // Solo híbridos: un segmentado neutro con palomita (R6: nada de azul primario en una pantalla neutra). R7 (defectos 9 y 11):
        // aquí vive el cambio de productora (salió del Inicio) y sin el rótulo «Entidad», que es jerga: los nombres se explican solos.
        if (ActiveEntity.isHybrid) {
            // R8 (defecto 11): sin rótulo la persona no sabe qué elige; «Productora» es lo que son Arta y Auditorio. El rótulo va a la
            // izquierda del selector (en el mismo renglón) para no robarle una fila a «Todo».
            item(key = "entity") {
                Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Productora", color = ArtaColors.Muted, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(start = 4.dp, end = 12.dp))
                    EntitySelector(Modifier.weight(1f))
                }
            }
        }

        // «Todo» (Adam, 04-12-2026: «entrar a ver todos los demás módulos genera mucha fricción… hay que buscar las
        // cosas»): cada módulo a un toque, con su color, en rejilla de cuatro como la pantalla de inicio del teléfono.
        todoGroups.forEach { (group, items) ->
            item(key = "h-$group") { SectionLabel(group) }
            item(key = "g-$group") {
                MoreCard {
                    Box(Modifier.padding(vertical = 12.dp)) {
                        LauncherGrid(items, badges = mapOf("/purchase-orders" to poBadge)) { module -> nav.openWeb(module.path, module.label) }
                    }
                }
            }
        }

        if (hiddenModules.isNotEmpty()) {
            item(key = "more-tools") {
                Column(Modifier.padding(top = 16.dp)) {
                    MoreCard {
                        MoreToolsToggle(open = showMore, count = hiddenModules.size, onClick = { showMore = !showMore })
                        if (showMore) {
                            hiddenModules.forEach { module ->
                                MoreRow(icon = module.icon, label = module.label, tile = moduleColor(module.path), divider = true, onClick = { nav.openWeb(module.path, module.label) })
                            }
                        }
                    }
                }
            }
        }

        item(key = "h-app") { SectionLabel("App") }
        item(key = "app") {
            MoreCard {
                MoreRow(
                    icon = Icons.Outlined.NotificationsActive,
                    label = "Ajustes de avisos",
                    tile = SysRed,
                    supporting = if (PushRegistration.available) "Qué te llega, horario silencioso y permisos" else "Esta compilación no tiene Firebase: no llegarán avisos push",
                    onClick = { nav.openNotificationPrefs() },
                )
                MoreRow(
                    icon = Icons.Outlined.DoNotDisturbOn,
                    label = "No molestar",
                    tile = SysIndigo,
                    divider = true,
                    supporting = dndLabel(dndUntil),
                    onClick = { dndDialog = true },
                )
                MoreRow(
                    icon = Icons.Outlined.Block,
                    label = ModerationText.BLOCKED_USERS,
                    tile = SysGray,
                    divider = true,
                    supporting = "Personas cuyos mensajes no ves en el chat",
                    onClick = { nav.openBlockedUsers() },
                )
                MoreRow(
                    icon = Icons.Outlined.ConfirmationNumber,
                    label = "Cartelera",
                    tile = SysPurple,
                    divider = true,
                    supporting = "Lo que viene y la temporada",
                    onClick = { nav.openCartelera() },
                )
                MoreRow(
                    icon = Icons.AutoMirrored.Outlined.OpenInNew,
                    tile = SysBlue,
                    divider = true,
                label = if (openingBrowser) "Abriendo…" else "Abrir en el navegador",
                supporting = "Con tu sesión, sin volver a entrar",
                onClick = {
                    // Modo demo: el panel pediría iniciar sesión; se explica en vez de abrirlo.
                    when {
                        demo -> demoWebNotice = true
                        openingBrowser -> Unit
                        else -> {
                            openingBrowser = true
                            scope.launch {
                                // Firmada con el acceso de un solo uso (como «Abrir en Safari» en iOS): el
                                // navegador entra con la sesión de la app en vez de pedir contraseña.
                                val url = WebSessionBridge.signedUrl("/dashboard", WebModules.entityFor(user))
                                // Sin firma (sin red, o un API sin handoff) el panel va a pedir entrar: se avisa.
                                if (!url.contains("${WebSessionBridge.HANDOFF_PARAM}=")) toast(context, "Sin conexión: el panel pedirá entrar.")
                                runCatching {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                                }.onFailure { toast(context, "No hay navegador para abrir el panel.") }
                                openingBrowser = false
                            }
                        }
                    }
                },
                )
            }
        }
        item(key = "logout") {
            Column(Modifier.padding(top = 16.dp)) { MoreCard {
            if (demo) {
                // Sin sesión que cerrar: sale del modo demo de una vez, como «Salir» de la pastilla.
                MoreRow(
                    icon = Icons.AutoMirrored.Outlined.Logout,
                    label = "Salir del modo demo",
                    supporting = "Vuelve a la pantalla de entrada",
                    chevron = false,
                    onClick = Session::exitDemo,
                )
            } else {
                MoreRow(
                    icon = Icons.AutoMirrored.Outlined.Logout,
                    label = if (loggingOut) "Cerrando sesión…" else "Cerrar sesión",
                    tile = SysRed,
                    textColor = ArtaColors.Danger,
                    chevron = false,
                    onClick = { if (!loggingOut) confirmLogout = true },
                )
            }
            } }
        }

        // Política de datos de Play: privacidad, términos y borrado de cuenta a
        // la vista. Se abren en el navegador (son páginas públicas).
        item(key = "h-legal") { SectionLabel("Legal y soporte") }
        item(key = "legal") { MoreCard {
            MoreRow(
                icon = Icons.Outlined.PrivacyTip,
                label = "Aviso de privacidad",
                tile = SysGray,
                onClick = { LegalLinks.open(context, LegalLinks.PRIVACY) },
            )
            MoreRow(
                icon = Icons.Outlined.Description,
                label = "Términos de uso",
                tile = SysGray,
                divider = true,
                onClick = { LegalLinks.open(context, LegalLinks.TERMS) },
            )
            MoreRow(
                icon = Icons.Outlined.SupportAgent,
                label = "Soporte",
                tile = SysBlue,
                divider = true,
                onClick = { LegalLinks.open(context, LegalLinks.SUPPORT) },
            )
            // No hay alta desde la app: las cuentas las crea el administrador de
            // la organización, así que la baja también se solicita, no se ejecuta aquí.
            // Baja = cuenta desactivada; lo que creó se queda en la organización.
            MoreRow(
                icon = Icons.Outlined.PersonRemove,
                label = "Eliminar mi cuenta",
                tile = SysRed,
                divider = true,
                supporting = "Solicita la baja; lo que creaste se queda en tu equipo",
                onClick = { LegalLinks.open(context, LegalLinks.DELETE_ACCOUNT) },
            )
        } }
        item(key = "version") {
            Text(
                "ARTA · versión ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",
                color = ArtaColors.Tertiary,
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 24.dp),
            )
        }
    }
    }

    if (confirmLogout) {
        AlertDialog(
            onDismissRequest = { confirmLogout = false },
            title = { Text("¿Cerrar sesión?") },
            text = { Text("Dejarás de recibir avisos en este teléfono hasta que vuelvas a entrar.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmLogout = false
                    loggingOut = true
                    haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                    scope.launch { Session.logout() }
                }) { Text("Cerrar sesión", color = ArtaColors.Danger) }
            },
            dismissButton = { TextButton(onClick = { confirmLogout = false }) { Text("Cancelar") } },
            containerColor = ArtaColors.BgElev,
        )
    }

    if (demoWebNotice) {
        AlertDialog(
            onDismissRequest = { demoWebNotice = false },
            title = { Text(DEMO_WEB_TITLE) },
            text = { Text(DEMO_WEB_DETAIL) },
            confirmButton = { TextButton(onClick = { demoWebNotice = false }) { Text("Entendido") } },
            dismissButton = {
                TextButton(onClick = {
                    demoWebNotice = false
                    LegalLinks.open(context, LegalLinks.CONTRACT)
                }) { Text("Cómo contratar ARTA") }
            },
            containerColor = ArtaColors.BgElev,
        )
    }

    if (dndDialog) {
        val zone = ZoneId.systemDefault()
        val now = ZonedDateTime.now(zone)
        val tomorrow8 = ZonedDateTime.of(LocalDate.now(zone).plusDays(1), LocalTime.of(8, 0), zone)
        val options = listOf(
            "1 hora" to now.plusHours(1),
            "8 horas" to now.plusHours(8),
            "Hasta mañana 08:00" to tomorrow8,
        )
        AlertDialog(
            onDismissRequest = { dndDialog = false },
            title = { Text("No molestar") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Los mensajes del chat llegan sin sonido.", color = ArtaColors.Muted, style = MaterialTheme.typography.bodyMedium)
                    options.forEach { (label, until) ->
                        TextButton(onClick = {
                            dndDialog = false
                            setDnd(until.toOffsetDateTime())
                        }, modifier = Modifier.fillMaxWidth()) { Text(label, modifier = Modifier.fillMaxWidth()) }
                    }
                }
            },
            confirmButton = {
                if (dndUntil != null) {
                    TextButton(onClick = {
                        dndDialog = false
                        setDnd(null)
                    }) { Text("Apagar") }
                }
            },
            dismissButton = { TextButton(onClick = { dndDialog = false }) { Text("Cancelar") } },
            containerColor = ArtaColors.BgElev,
        )
    }
}

/** Secciones de «Todo» (maqueta aprobada): Dinero, Eventos y Equipo y sitio. */
private val TODO_GROUP_ORDER = listOf("Dinero", "Eventos", "Equipo y sitio")

/** Lo que ya es pestaña de la barra inferior (Inicio, Eventos, Tareas, Chat) no se repite en «Todo» ni en Inicio. */
internal fun isInTabBar(m: WebModule): Boolean {
    val base = m.path.substringBefore('?')
    return base == "/dashboard" || base == "/chat" || base == "/tasks" || base == "/events" || base == "/events/new"
}

/** Cuántos mosaicos lleva Inicio: cuatro, como la maqueta (los demás viven en «Todo»). */
internal const val INICIO_TILES = 4

/**
 * Los módulos de Inicio (maqueta): los primeros [INICIO_TILES] de «Todo», con el mismo orden y las mismas etiquetas (R8,
 * defecto 18: antes eran 8 en otro orden). Sin Inicio, «Nuevo evento», «Eventos pasados» ni lo que ya es pestaña de la barra
 * inferior (Chat, Eventos y Tareas): el tope se cuenta después de quitarlos.
 */
internal fun inicioLauncherFor(user: UserDto, entity: String): List<WebModule> =
    todoOrdered(
        WebModules.visibleFor(user, entity, includeNative = true)
            .filter { !it.hidden && it.path != "/dashboard" && !it.path.startsWith("/events/new") && !it.path.contains("scope=past") && !isInTabBar(it) },
    ).take(INICIO_TILES)

internal fun todoGroupOf(m: WebModule): String {
    val base = m.path.substringBefore('?')
    return when {
        base == "/finanzas" || base == "/purchase-orders" || m.group == "Dinero" -> "Dinero"
        base == "/calendar" || base == "/folders" || m.group == "Eventos" -> "Eventos"
        else -> "Equipo y sitio"
    }
}

/**
 * Orden de los mosaicos dentro de cada sección de «Todo», el de la maqueta aprobada (R8, defecto 11): Dinero → Finanzas,
 * Órdenes; Eventos → Calendario, Campañas, Boletera, Carpetas; Equipo y sitio → Ubicación, Studio, Sitio web, Seguridad.
 * Lo que no está en la lista va al final de su sección, en el orden de la web.
 */
private val TODO_TILE_ORDER = listOf(
    "/finanzas", "/purchase-orders",
    "/calendar", "/campaigns", "/ticketing", "/folders",
    "/ubicacion", "/studio", "/site", "/security",
)

/** Las secciones en su orden y, dentro de cada una, los mosaicos en el de la maqueta. Lo usan «Todo» e Inicio. */
internal fun todoOrdered(modules: List<WebModule>): List<WebModule> =
    modules.sortedWith(
        compareBy<WebModule>(
            { TODO_GROUP_ORDER.indexOf(todoGroupOf(it)) },
            { TODO_TILE_ORDER.indexOf(it.path.substringBefore('?')).let { i -> if (i < 0) TODO_TILE_ORDER.size else i } },
        ),
    )

/** Etiqueta corta para la rejilla (cabe en dos renglones de 12), como `SHORT` de `ModuleLauncher.tsx`. */
private val SHORT_LABEL = mapOf(
    "Órdenes de compra" to "Órdenes",
    "Eventos pasados" to "Pasados",
    "Ver sitio Arta" to "Sitio web",
    "Studio web" to "Studio",
    "Carpetas generales" to "Carpetas",
)

/** El nombre de un mosaico en Inicio y en «Todo»: el mismo en las dos pantallas. */
internal fun tileLabel(m: WebModule): String = SHORT_LABEL[m.label] ?: m.label

/**
 * Rejilla de módulos: cuadro de color de 60 con ícono blanco y nombre abajo, cuatro por renglón, con su número en rojo
 * (`ModuleLauncher.tsx` de la web). La usan «Todo» e Inicio.
 */
@Composable
fun LauncherGrid(items: List<WebModule>, badges: Map<String, Int> = emptyMap(), open: (WebModule) -> Unit) {
    val haptics = LocalHapticFeedback.current
    // R9 (defecto 1): con letra grande del sistema la rejilla baja de columnas (4 → 3 → 2) para que «Calendario» o «Campañas» no se partan a media palabra.
    val cols = launcherColumns(LocalDensity.current.fontScale)
    Column(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        items.chunked(cols).forEach { row ->
            Row(Modifier.fillMaxWidth()) {
                row.forEach { module ->
                    val tile = moduleColor(module.path)
                    Column(
                        Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(14.dp))
                            .clickable(role = Role.Button, onClickLabel = module.label) {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                open(module)
                            }
                            .padding(vertical = 6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        val n = badges[module.path.substringBefore('?')] ?: 0
                        Box {
                            // Revisión 05-12-2026 (maqueta de Android): cuadro plano de 56 con esquinas de 18 y el color
                            // pleno del módulo (antes 60 con degradado estilo iOS).
                            Box(
                                Modifier
                                    .size(56.dp)
                                    .clip(RoundedCornerShape(18.dp))
                                    .background(tile),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(module.icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(28.dp))
                            }
                            if (n > 0) {
                                Text(
                                    if (n > 99) "99+" else n.toString(),
                                    color = Color.White,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    textAlign = TextAlign.Center,
                                    modifier = Modifier
                                        .align(Alignment.TopEnd)
                                        .offset(x = 6.dp, y = (-5).dp)
                                        .clip(RoundedCornerShape(50))
                                        .background(Color(0xFFD70015))
                                        .padding(horizontal = 6.dp, vertical = 1.dp),
                                )
                            }
                        }
                        Text(
                            tileLabel(module),
                            color = ArtaColors.Text,
                            fontSize = 12.sp,
                            lineHeight = 15.sp,
                            maxLines = 2,
                            textAlign = TextAlign.Center,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(horizontal = 2.dp),
                        )
                    }
                }
                repeat(cols - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
private fun ProfileHeader(user: UserDto, onClick: () -> Unit) {
    // Tu perfil arriba en una fila (maqueta de Android aprobada): foto de color, nombre y «puesto · entidad».
    val role = user.title?.takeIf { it.isNotBlank() } ?: WebModules.roleLabel(user.roleKey)
    FlatCardRow(onClick = onClick) {
        Row(
            Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 12.dp, bottom = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Avatar(user.fullName, size = 44.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(user.fullName.ifBlank { "ARTA" }, style = MaterialTheme.typography.titleMedium, color = ArtaColors.Text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    // La entidad no se repite aquí (ronda 5): vive en la píldora de Inicio y en el segmentado de abajo.
                    role,
                    color = ArtaColors.Muted,
                    fontSize = 13.sp,
                    lineHeight = 18.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = ArtaColors.Tertiary, modifier = Modifier.size(22.dp))
        }
    }
}

/** Tarjeta plana de una fila que se toca entera (tu perfil). */
@Composable
private fun FlatCardRow(onClick: () -> Unit, content: @Composable () -> Unit) {
    Box(Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
        FlatCard(modifier = Modifier.semantics { contentDescription = "Ver mi perfil" }, onClick = onClick) { content() }
    }
}

@Composable
private fun SectionLabel(text: String) {
    // El rótulo de sección de la maqueta (14 sp, color secundario), a la altura de la tarjeta.
    ArtaSectionLabel(text, Modifier.padding(top = 6.dp))
}

/** La tarjeta blanca de esquinas de 16 que agrupa renglones o mosaicos. */
@Composable
private fun MoreCard(content: @Composable () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(ArtaColors.BgElev),
    ) { content() }
}

/** Colores del sistema de Apple, los mismos del mapa `$mods` de la web. */
// R10 (defecto 9): el rojo claro de iOS (#FF3B30) daba 2.65:1 con el ícono blanco; este llega a 4.8:1.
private val SysRed = Color(0xFFD93025)
private val SysOrange = Color(0xFFFF9500)
private val SysGreen = Color(0xFF34C759)
private val SysMint = Color(0xFF00C7BE)
private val SysTeal = Color(0xFF30B0C7)
private val SysCyan = Color(0xFF32ADE6)
private val SysBlue = Color(0xFF007AFF)
private val SysIndigo = Color(0xFF5856D6)
private val SysPurple = Color(0xFFAF52DE)
private val SysPink = Color(0xFFFF2D55)
private val SysBrown = Color(0xFFA2845E)
private val SysGray = Color(0xFF8E8E93)
private val SysGraphite = Color(0xFF636366)

/**
 * Color del módulo por su ruta. Revisión rigurosa del 05-12-2026: cada módulo con un tono propio (antes Calendario =
 * Seguridad, Sitio = Carpetas = Inicio, Órdenes «lodo», Pasados gris) y lo bastante hondo para que el ícono blanco pase
 * 3:1. El mismo mapa en iOS (`ModuleTint`).
 */
internal fun moduleColor(path: String): Color {
    if (path.startsWith("/events/new")) return Color(0xFF5E35B1)
    if (path.contains("scope=past")) return Color(0xFF6D4C41)
    if (path.startsWith("/studio/practicantes")) return Color(0xFF00796B)
    return when (path.removePrefix("/").substringBefore('/').substringBefore('?')) {
        "dashboard" -> ArtaBlue
        "finanzas" -> Color(0xFF1E8E3E)
        "finance" -> Color(0xFF1E8E3E)
        // R12 (igual que iOS, ronda 13): Anticipos pasa de #2E7D32 (a 9.5 de Finanzas #1E8E3E, en la misma tarjeta «Dinero») a un verde bosque
        // propio, #157548 (blanco 5.7:1; R12b igual que iOS R14). Sus avisos, su fila de Inicio y sus referencias del chat usan este mismo color.
        "advances" -> Color(0xFF157548)
        "tasks" -> Color(0xFFC2510A)
        "checklists" -> Color(0xFF5D4037)
        "digests" -> Color(0xFF5D4037)
        "risk" -> Color(0xFFBF360C)
        "calendar" -> Color(0xFFD93025)
        "chat" -> ChatTeal
        "ubicacion" -> Color(0xFF00838F)
        "vendor" -> Color(0xFF00838F)
        "events" -> Color(0xFF8E24AA)
        "webhooks" -> Color(0xFF6A1B9A)
        "arts" -> Color(0xFF8E24AA)
        "purchase-orders" -> Color(0xFFC2185B)
        "organizations" -> Color(0xFFAD1457)
        "campaigns" -> Color(0xFF6A1B9A)
        "press" -> Color(0xFFC2185B)
        "testigos" -> Color(0xFFAD1457)
        "ticketing" -> Color(0xFF5E35B1)
        // R9 (igual que iOS): Hospedaje era un morado casi igual a Boletera (#5E35B1) y Carpetas un azul casi igual a Sitio web / Seguridad.
        "hospitality" -> Color(0xFF8B5E3C)
        "studio" -> Color(0xFF00838F)
        "transport" -> Color(0xFF006064)
        "site" -> ArtaBlue
        "users" -> Color(0xFF5C4DB1)
        "folders" -> Color(0xFF9A7B00)
        "security" -> Color(0xFF3949AB)
        "pendones" -> Color(0xFFC62828)
        "notifications" -> Color(0xFFC62828)
        "catering" -> Color(0xFFB45309) // R10 (defecto 9): 5.0:1 con el ícono blanco (el naranja anterior daba 2.3:1)
        "audit" -> Color(0xFF455A64)
        "settings" -> Color(0xFF546E7A)
        "maintenance" -> Color(0xFF546E7A)
        else -> Color(0xFF546E7A)
    }
}

/**
 * Fila del acordeón «Más herramientas». R8 (defecto 11): sin el cuadro gris con flecha blanca (2.8:1); la flecha va en el
 * texto secundario (#515154, 7.9:1 sobre blanco) y el estado se anuncia como «Abierto» o «Cerrado».
 */
@Composable
private fun MoreToolsToggle(open: Boolean, count: Int, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { stateDescription = if (open) "Abierto" else "Cerrado" }
            .heightIn(min = 52.dp)
            .padding(start = 16.dp, end = 12.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(
            if (open) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
            contentDescription = null,
            tint = ArtaColors.Muted,
            modifier = Modifier.size(24.dp),
        )
        Text(if (open) "Ocultar herramientas" else "Más herramientas ($count)", color = ArtaColors.Text, fontSize = 17.sp, lineHeight = 22.sp, modifier = Modifier.weight(1f))
    }
}

@Composable
private fun MoreRow(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
    supporting: String? = null,
    tile: Color = SysGray,
    textColor: Color = ArtaColors.Text,
    chevron: Boolean = true,
    divider: Boolean = false,
    @Suppress("UNUSED_PARAMETER") tint: Color = Color.Unspecified,
) {
    val line = ArtaColors.Line
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
            // Filete interior desde el texto (52), como `.nav-group__items > a + a::before`.
            .then(if (divider) Modifier.drawBehind { drawLine(line, Offset(16.dp.toPx(), 0f), Offset(size.width - 16.dp.toPx(), 0f), 1.dp.toPx()) } else Modifier)
            .heightIn(min = 52.dp)
            .padding(start = 16.dp, end = 12.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Icono blanco en cuadro de color con brillo, como Ajustes del Sistema.
        Box(
            Modifier
                .size(24.dp)
                .clip(RoundedCornerShape(6.dp))
                .background(Brush.verticalGradient(listOf(lerp(tile, Color.White, 0.28f), tile))),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(label, color = textColor, fontSize = 17.sp, lineHeight = 22.sp)
            supporting?.let { Text(it, color = ArtaColors.Tertiary, fontSize = 13.sp, lineHeight = 18.sp) }
        }
        if (chevron) Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = ArtaColors.Tertiary, modifier = Modifier.size(20.dp))
    }
}

/**
 * «No molestar» del chat (`GET`/`PATCH /api/chat/prefs`). JSON crudo: `dndUntil: null`
 * tiene que viajar explícito para apagarlo.
 */
private suspend fun chatPrefs(patchBody: String?): OffsetDateTime? = withContext(Dispatchers.IO) {
    val builder = Request.Builder().url(ApiClient.baseUrl + "chat/prefs")
    if (patchBody != null) builder.patch(patchBody.toRequestBody("application/json; charset=utf-8".toMediaType()))
    ApiClient.http.newCall(builder.build()).execute().use { res ->
        if (!res.isSuccessful) throw IOException("chat/prefs ${res.code}")
        val raw = JSONObject(res.body?.string().orEmpty()).optString("dndUntil").takeIf { it.isNotBlank() && it != "null" }
        parseDnd(raw)
    }
}

private fun parseDnd(raw: String?): OffsetDateTime? =
    raw?.let { runCatching { OffsetDateTime.parse(it) }.getOrNull() }?.takeIf { it.isAfter(OffsetDateTime.now()) }

private fun dndLabel(until: OffsetDateTime?): String {
    if (until == null) return "Apagado"
    // 24 h y la zona de ARTA, como todo lo demás (R6, defecto 15).
    val local = until.atZoneSameInstant(ArtaZone)
    val time = timeShort(local)
    val today = todayInArta()
    return when (local.toLocalDate()) {
        today -> "Activo hasta hoy $time"
        today.plusDays(1) -> "Activo hasta mañana $time"
        else -> "Activo hasta " + dateTimeShort(local, today)
    }
}
