package com.artaproducciones.ops.ui

import android.net.Uri
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.draw.drawWithContent
import com.artaproducciones.ops.data.BizEntity
import com.artaproducciones.ops.ui.theme.ArtaTokens
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ScaffoldDefaults
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableIntState
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.navigation.NamedNavArgument
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.Session
import com.artaproducciones.ops.data.api.ApiClient
import com.artaproducciones.ops.data.api.UserDto
import com.artaproducciones.ops.data.realtime.RealtimeClient
import com.artaproducciones.ops.demo.DemoMode
import com.artaproducciones.ops.ui.chat.ChannelInfoScreen
import com.artaproducciones.ops.ui.chat.ChatListScreen
import com.artaproducciones.ops.ui.chat.ChatSearchScreen
import com.artaproducciones.ops.ui.chat.ConversationScreen
import com.artaproducciones.ops.ui.chat.NewConversationScreen
import com.artaproducciones.ops.ui.chat.SavedMessagesScreen
import com.artaproducciones.ops.data.api.ModulesSession
import com.artaproducciones.ops.ui.common.CONTENT_MAX_WIDTH_DP
import com.artaproducciones.ops.ui.common.PersonTones
import com.artaproducciones.ops.ui.common.NavLayout
import com.artaproducciones.ops.ui.common.cappedSp
import com.artaproducciones.ops.ui.common.entitySwitchedMessage
import com.artaproducciones.ops.ui.common.fixedSp
import com.artaproducciones.ops.ui.common.navLayoutFor
import com.artaproducciones.ops.ui.common.toggleEntity
import com.artaproducciones.ops.ui.demo.DemoBanner
import com.artaproducciones.ops.ui.demo.DemoWebUnavailableScreen
import com.artaproducciones.ops.ui.cartelera.CarteleraScreen
import com.artaproducciones.ops.ui.login.LoginScreen
import com.artaproducciones.ops.ui.modules.AdministracionScreen
import com.artaproducciones.ops.ui.modules.ApprovalsScreen
import com.artaproducciones.ops.ui.modules.EventDetailScreen
import com.artaproducciones.ops.ui.modules.EventsScreen
import com.artaproducciones.ops.ui.modules.InicioScreen
import com.artaproducciones.ops.ui.modules.LocationConsentHost
import com.artaproducciones.ops.ui.modules.ModuleNav
import com.artaproducciones.ops.ui.modules.ModulesStore
import com.artaproducciones.ops.ui.modules.TaskDetailScreen
import com.artaproducciones.ops.ui.modules.TasksLaunch
import com.artaproducciones.ops.ui.modules.TasksScreen
import com.artaproducciones.ops.ui.modules.rememberHaptics
import com.artaproducciones.ops.ui.more.BlockedUsersScreen
import com.artaproducciones.ops.ui.more.MoreScreen
import com.artaproducciones.ops.ui.more.ProfileScreen
import com.artaproducciones.ops.ui.notifications.NotificationPrefsScreen
import com.artaproducciones.ops.ui.notifications.NotificationsScreen
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.EntitySwitchBanner
import com.artaproducciones.ops.ui.theme.ArtaIcons
import com.artaproducciones.ops.ui.theme.ModuleAccentScope
import com.artaproducciones.ops.ui.theme.ModuleTint
import androidx.compose.ui.graphics.compositeOver
import com.artaproducciones.ops.ui.theme.LocalActiveEntity
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.TABULAR
import com.artaproducciones.ops.ui.theme.screenBackground
import com.artaproducciones.ops.ui.web.ArtaWebScreen
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.drop

/** `navigate("approvals")` sigue valiendo: el argumento es opcional. */
private const val APPROVALS_ROUTE = "approvals?advance={advance}&po={po}"

/** Administración; `vista` es la sección con la que abre y `evento`, el filtro. */
private const val ADMINISTRACION_ROUTE = "administracion?vista={vista}&evento={evento}"

/** El hub del evento; `tab` es la pestaña nativa con la que abre (`/events/<id>?tab=tasks`). */
private const val EVENT_ROUTE = "event/{id}?tab={tab}"

/** La cartelera; con `show` abre ese show de una vez (los pósters de Inicio). */
private const val CARTELERA_ROUTE = "cartelera?show={show}"

/** Más › Usuarios bloqueados (chat). */
private const val BLOCKED_USERS_ROUTE = "blocked-users"

/** La vista web del panel en [path]; [title] va en la barra si la página no trae uno. */
private fun webRoute(path: String, title: String?): String = "web?path=${Uri.encode(path)}&title=${Uri.encode(title.orEmpty())}"

/** Preferencias de avisos (Más y barra de Avisos). */
private const val NOTIFICATION_PREFS_ROUTE = "notification-prefs"
private const val NOTIFICATIONS_ROUTE = "notifications"

/** Al abrir una pantalla entra poco desde la derecha; sin el fundido lento de 700 ms por omisión. */
private const val NAV_ENTER_MS = 240
private const val NAV_EXIT_MS = 150
private const val NAV_SLIDE_DIVISOR = 14

/**
 * Dos toques en Inicio más juntos que esto (entre que se suelta el dedo una vez y la otra)
 * cambian Arta ⇄ Auditorio, como el doble toque de Facebook. Algo más holgado que el
 * doubleTapTimeout del sistema (300 ms).
 */
private const val HOME_DOUBLE_TAP_MS = 400L

/** Un globo del socket trae el total de todas mis entidades; un híbrido lo vuelve a pedir de la activa. */
private const val BADGE_REFRESH_DELAY_MS = 300L

/** Pestañas del cascarón, en el orden del contrato de paridad. */
/**
 * Pestañas de abajo: las mismas de la barra del panel en teléfono (`BottomNav.tsx`) y en el mismo
 * orden que iOS. Avisos no es pestaña: como en la web, es la campana de Inicio ([DeepLink.Notices]).
 */
enum class Tab { Inicio, Eventos, Tareas, Chats, Mas }

/**
 * A dónde lleva un enlace interno del panel (`url` de avisos push y campana, enlaces
 * de la vista web). Reglas en `docs/PARIDAD-MOVIL-CONTRATO.md` §4.
 */
sealed interface DeepLink {
    /** [parentId]: raíz del hilo cuando el aviso es de una respuesta; se abre ese hilo. */
    data class Chat(val channelId: String, val messageId: String?, val parentId: String? = null) : DeepLink
    data class Task(val taskId: String) : DeepLink

    /** [tab]: pestaña nativa del hub (`tasks`, `adendum`, `testigos`, `team`); null = Resumen. */
    data class Event(val eventId: String, val tab: String? = null) : DeepLink

    /**
     * La pestaña Tareas con algo pedido: [filter] y [view] son las llaves de la web
     * (`/tasks?filtro=vencidas&vista=equipo`) y [compose] abre el alta (`/tasks/new`).
     */
    data class Tasks(val filter: String? = null, val view: String? = null, val compose: Boolean = false) : DeepLink
    data object Approvals : DeepLink
    /** Aprobaciones con la tarjeta de ese anticipo enfocada (`/advances?advance=<id>`). */
    data class Advance(val advanceId: String) : DeepLink
    /** Aprobaciones con el detalle de esa OC abierto (`/purchase-orders?po=<id>`). */
    data class Po(val poId: String) : DeepLink
    /** Administración (`/administracion?vista=&evento=`, y `/finanzas`, que ahora vive ahí en Comprobantes). */
    data class Administracion(val view: String? = null, val eventId: String? = null) : DeepLink
    data object Events : DeepLink
    data class Section(val tab: Tab) : DeepLink

    /** Perfil de una persona (`/perfil/<id>`; `/perfil` es el propio). */
    data class Profile(val userId: String?) : DeepLink

    /** La bandeja de avisos (`/notifications`): se apila encima de lo que se esté viendo; atrás regresa. */
    data object Notices : DeepLink

    /** Avisos › Enviados (`/notifications?tab=enviados`): el acuse de varios avisos lleva aquí. */
    data object SentNotices : DeepLink
    data class Web(val path: String, val title: String? = null) : DeepLink

    val isNative: Boolean get() = this !is Web

    companion object {
        /**
         * Pestañas del hub del evento con versión nativa ([com.artaproducciones.ops.ui.modules.EventDetailScreen]);
         * las demás (corrida, formatos, OC, documentos…) abren la web con su `?tab=` completo.
         */
        private val SUMMARY_TABS = setOf("", "overview", "summary", "resumen")
        private val NATIVE_EVENT_TABS = SUMMARY_TABS + setOf("tasks", "tareas", "adendum", "testigos", "team", "equipo")
        private val CHECKLIST_TABS = setOf("checklists", "checklist", "formatos")

        /** `arta://…`, `https://…`, `mailto:…`: cualquier cosa con esquema. */
        private val HAS_SCHEME = Regex("^[A-Za-z][A-Za-z0-9+.-]*:")

        fun from(
            channelId: String?,
            messageId: String?,
            url: String?,
            type: String? = null,
            forceApprovals: Boolean = false,
            parentId: String? = null,
        ): DeepLink? {
            if (!channelId.isNullOrBlank()) {
                return Chat(channelId, messageId?.takeIf { it.isNotBlank() }, parentId?.takeIf { it.isNotBlank() })
            }
            val link = url?.takeIf { it.isNotBlank() }?.let { parse(it, type) }
            if (forceApprovals) return link as? Task ?: link as? Advance ?: link as? Po ?: Approvals
            return link
        }

        /**
         * `/ruta?query` (o URL absoluta del mismo panel) → destino. [type] es el `type`
         * del aviso: una OC o anticipo con acción pendiente abre aprobaciones nativas.
         * Devuelve null para hosts ajenos.
         */
        fun parse(url: String, type: String? = null): DeepLink? {
            val raw = url.trim()
            if (!HAS_SCHEME.containsMatchIn(raw)) return resolve(raw, type)
            val uri = Uri.parse(raw)
            val origin = Uri.parse(ApiClient.origin)
            if (!uri.host.equals(origin.host, ignoreCase = true)) return null
            return resolve((uri.encodedPath ?: "/").ifBlank { "/" } + (uri.encodedQuery?.let { "?$it" } ?: ""), type)
        }

        /**
         * La ruta ya relativa al panel → destino. Sin Android (se prueba en la JVM): [parse] le quita el
         * origen a las URL absolutas y todo lo demás pasa por aquí.
         */
        internal fun resolve(relative: String, type: String? = null): DeepLink {
            val clean = relative.trim().substringBefore('#').let { if (it.startsWith("/")) it else "/$it" }
            val segments = clean.substringBefore('?').split('/').map(::decode).filter { it.isNotBlank() }
            val params = clean.substringAfter('?', "").split('&').filter { it.isNotBlank() }
                .associate { decode(it.substringBefore('=')) to decode(it.substringAfter('=', "")) }
            fun q(name: String) = params[name]?.takeIf { it.isNotBlank() }

            return when (segments.firstOrNull()) {
                null, "dashboard" -> Section(Tab.Inicio)
                "perfil" -> Profile(segments.getOrNull(1))
                "todo" -> Section(Tab.Mas)
                "notifications" -> if (q("tab") == "enviados") SentNotices else Notices
                "chat" -> q("channel")?.let { Chat(it, q("msg"), q("thread")) } ?: Section(Tab.Chats)
                "tasks" -> when (val id = segments.getOrNull(1)) {
                    // `/tasks/new` es el alta, no una tarea con id «new».
                    "new" -> Tasks(compose = true)
                    null -> q("task")?.let(::Task)
                        ?: if (q("filtro") != null || q("vista") != null) Tasks(filter = q("filtro"), view = q("vista")) else Section(Tab.Tareas)
                    else -> Task(id)
                }
                // El calendario (con `?date=` del aviso de una nota) vive en la web.
                "calendar" -> Web(clean)
                "events" -> {
                    val id = segments.getOrNull(1)
                    val tab = (q("tab") ?: "").lowercase()
                    when {
                        id == null -> if (q("scope") == "past") Web(clean) else Section(Tab.Eventos)
                        id == "new" -> Web(clean)
                        q("task") != null -> Task(q("task")!!)
                        segments.size > 2 -> Web(clean)
                        // Resumen y sus alias viajan sin pestaña: es la misma pantalla de siempre.
                        tab in NATIVE_EVENT_TABS -> Event(id, tab.takeIf { it !in SUMMARY_TABS })
                        // 13-12-2026: Checklist, Campaña y Órdenes también son nativas. Solo la liga «pelona» abre la sección;
                        // con un formato, una orden, «nueva», «agregar» o «editar» sigue en la web (ahí se llena).
                        tab in CHECKLIST_TABS && q("checklist") == null && q("ver") == null -> Event(id, "checklists")
                        tab == "campaign" && q("editar") == null -> Event(id, "campaign")
                        tab == "ocs" && q("po") == null && q("nueva") == null -> Event(id, "ocs")
                        else -> Web(clean)
                    }
                }
                "administracion" -> Administracion(q("vista"), q("evento"))
                "finanzas" -> Administracion("comprobantes")
                "purchase-orders", "advances" -> when {
                    !isPendingApproval(type) -> Web(clean)
                    segments.first() == "advances" -> q("advance")?.let(::Advance) ?: Approvals
                    else -> q("po")?.let(::Po) ?: Approvals
                }
                else -> Web(clean)
            }
        }

        private fun decode(part: String): String =
            runCatching { java.net.URLDecoder.decode(part.replace("+", "%2B"), "UTF-8") }.getOrDefault(part)

        /**
         * Lo que se decide en Aprobaciones (mismo criterio que `AppRouter.approvalTypes` en iOS). `po.aging`
         * es la misma OC que sigue esperando: abre su detalle. `po.to_pay` y `po.to_transfer` no entran:
         * su destino es la orden, en la vista web. Sin `type` (p. ej. Avisos › Enviados) nada es pendiente.
         */
        private fun isPendingApproval(type: String?): Boolean {
            val t = type?.trim()?.lowercase().orEmpty()
            return t == "po.requested" || t == "po.updated" || t == "po.aging" || t == "advance.to_pay" ||
                t.endsWith(".review") || t.endsWith(".requested")
        }
    }
}

@Composable
fun ArtaApp(pendingLink: StateFlow<DeepLink?>, onLinkConsumed: () -> Unit) {
    val state by Session.state.collectAsState()
    // Un solo fondo para toda la app (papel en ARTA; negro con reflector en Auditorio): las
    // pantallas van transparentes encima y el cambio de entidad lo repinta todo de una vez.
    // Borde a borde (Android 15): el fondo y el velo cubren toda la ventana; el contenido libra el recorte de pantalla (cámara) de los lados
    // en horizontal. Las barras de estado y de navegación las libra cada pantalla con sus insets; `windowInsetsPadding` ya consume estos.
    Box(
        Modifier
            .fillMaxSize()
            .screenBackground(LocalArtaTokens.current)
            .entitySwitchVeil(LocalActiveEntity.current)
            .windowInsetsPadding(WindowInsets.displayCutout.only(WindowInsetsSides.Horizontal)),
    ) {
        when (val s = state) {
            Session.State.Loading -> Box(Modifier.fillMaxSize())
            Session.State.SignedOut -> {
                // Lo que quedó en memoria de la sesión anterior (o del demo) no se asoma en la siguiente.
                LaunchedEffect(Unit) {
                    ModulesStore.clear()
                    PersonTones.clear()
                }
                LoginScreen()
            }
            is Session.State.SignedIn -> {
                DemoFrame { SignedInNav(s.user, pendingLink, onLinkConsumed) }
                // Encima de todo y sin bloquear nada: ubicación del equipo (docs/UBICACION.md).
                LocationConsentHost()
            }
        }
    }
}

/**
 * Explorando con datos de muestra desde la entrada: pastilla fija arriba con «Salir» y la app
 * debajo (no encima: no tapa barras, botones ni el campo del chat). Con los extras de las capturas
 * de tienda no se enseña.
 */
@Composable
private fun DemoFrame(content: @Composable () -> Unit) {
    if (!DemoMode.enteredFromLogin) {
        content()
        return
    }
    Column(Modifier.fillMaxSize()) {
        DemoBanner(onExit = Session::exitDemo, modifier = Modifier.statusBarsPadding())
        // La pastilla ya libra la barra de estado: las pantallas de abajo no la vuelven a sumar.
        Box(Modifier.weight(1f).consumeWindowInsets(WindowInsets.statusBars)) { content() }
    }
}

/**
 * Transición del cambio de entidad: el primer cuadro con el tema nuevo sale tapado con el fondo de
 * la entidad anterior y ese velo se desvanece, así ARTA ⇄ Auditorio se funde en vez de saltar.
 * No recompone nada: el estado de las pantallas (pestaña, scroll, filtros) sigue igual.
 */
@Composable
private fun Modifier.entitySwitchVeil(entity: BizEntity): Modifier {
    val shown = remember { mutableStateOf(entity) }
    val veil = remember { Animatable(0f) }
    // Fondo de la entidad que se deja (se fija en el cuadro del cambio, antes de que `shown` avance).
    val from = remember(entity) { ArtaTokens.of(shown.value).bg }
    // En ese mismo cuadro, tapado del todo hasta que arranca la animación (sin destello).
    val switching = shown.value != entity
    LaunchedEffect(entity) {
        if (shown.value != entity) {
            veil.snapTo(1f)
            shown.value = entity
            veil.animateTo(0f, tween(durationMillis = 420, easing = FastOutSlowInEasing))
        }
    }
    return drawWithContent {
        drawContent()
        val a = if (switching) 1f else veil.value
        if (a > 0f) drawRect(from, alpha = a)
    }
}

/**
 * Una pantalla de la pila (todo lo que no es el cascarón de pestañas) con el contenido centrado a [CONTENT_MAX_WIDTH_DP]: en un teléfono
 * acostado o una tableta la conversación, el evento o el perfil dejan de estirarse a todo el ancho (R9, defecto 2).
 */
private fun NavGraphBuilder.screen(
    route: String,
    arguments: List<NamedNavArgument> = emptyList(),
    /**
     * R10 (defecto 6): `false` = la pantalla pone ella misma el ancho máximo solo al cuerpo, y su barra superior va de borde a borde
     * (la barra de Material 3 no se encoge a 640 dp: en horizontal la flecha de atrás quedaba a 164 dp del borde).
     */
    readableWidth: Boolean = true,
    content: @Composable (NavBackStackEntry) -> Unit,
) {
    composable(route = route, arguments = arguments) { entry ->
        if (readableWidth) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
                Box(Modifier.widthIn(max = CONTENT_MAX_WIDTH_DP.dp).fillMaxSize()) { content(entry) }
            }
        } else {
            Box(Modifier.fillMaxSize()) { content(entry) }
        }
    }
}


@Composable
private fun SignedInNav(user: UserDto, pendingLink: StateFlow<DeepLink?>, onLinkConsumed: () -> Unit) {
    val nav = rememberNavController()
    var tab by rememberSaveable { mutableStateOf(Tab.Inicio) }
    // Una liga pidió Avisos › Enviados; la pantalla lo apaga en cuanto la abre.
    var showSentNotices by remember { mutableStateOf(false) }
    // El globo de la campana: lo cuenta Inicio y lo baja la bandeja al leer.
    val noticeUnreadState = remember { mutableIntStateOf(0) }
    // Adam, 12-12-2026: el perfil también lleva la barra de pestañas; el globo de Chat vive aquí, no en Inicio, para que no se quede viejo al salir de ella.
    val chatUnreadState = remember { mutableIntStateOf(0) }
    UnreadBadgesSync(chatUnreadState, noticeUnreadState)
    val link by pendingLink.collectAsState()

    // Solo capturas (extra `arta_demo_entity` de la demo, variante debug): la sesión arranca en esa entidad (tema oscuro de Auditorio).
    LaunchedEffect(Unit) {
        DemoMode.launchEntity?.let { wanted ->
            ActiveEntity.select(wanted)
            DemoMode.launchEntity = null
        }
    }

    // R9 (defecto 10): el color de cada persona se reparte una vez sobre el directorio del equipo y es el mismo en todas las pantallas.
    LaunchedEffect(user.id) {
        runCatching { ModulesSession.directory() }.onSuccess { people -> PersonTones.load(people.map { it.id to it.fullName }) }
    }

    fun go(target: DeepLink) {
        when (target) {
            is DeepLink.Chat -> {
                // Una respuesta en hilo: la conversación en la raíz y encima el hilo.
                val root = target.parentId
                nav.navigate("chat/${target.channelId}" + ((root ?: target.messageId)?.let { "?msg=$it" } ?: ""))
                if (root != null) nav.navigate("thread/${target.channelId}/$root")
            }
            is DeepLink.Task -> nav.navigate("task/${Uri.encode(target.taskId)}")
            is DeepLink.Event -> {
                val route = "event/${Uri.encode(target.eventId)}" + (target.tab?.let { "?tab=${Uri.encode(it)}" } ?: "")
                // El mismo evento ya en la pila (Evento → chat → info → «Abrir evento»): se vuelve a él con la
                // pestaña pedida, sin apilar una segunda copia. Otro evento sí se apila: atrás regresa al anterior.
                val previous = runCatching { nav.getBackStackEntry(EVENT_ROUTE) }.getOrNull()
                if (previous?.arguments?.getString("id") == target.eventId) {
                    nav.navigate(route) { popUpTo(EVENT_ROUTE) { inclusive = true } }
                } else {
                    nav.navigate(route)
                }
            }
            is DeepLink.Tasks -> {
                // La pestaña lo lee al verse: el filtro, la vista y, si se pidió, el alta abierta.
                TasksLaunch.request(filter = target.filter, view = target.view, compose = target.compose)
                nav.popBackStack("home", inclusive = false)
                tab = Tab.Tareas
            }
            DeepLink.Approvals -> nav.navigate("approvals") { launchSingleTop = true }
            is DeepLink.Advance -> nav.navigate("approvals?advance=${Uri.encode(target.advanceId)}")
            is DeepLink.Po -> nav.navigate("approvals?po=${Uri.encode(target.poId)}")
            is DeepLink.Administracion -> {
                val query = listOfNotNull(target.view?.let { "vista=${Uri.encode(it)}" }, target.eventId?.let { "evento=${Uri.encode(it)}" })
                nav.navigate("administracion" + if (query.isEmpty()) "" else query.joinToString("&", prefix = "?"))
            }
            DeepLink.Events -> nav.navigate("events") { launchSingleTop = true }
            is DeepLink.Section -> {
                nav.popBackStack("home", inclusive = false)
                tab = target.tab
            }
            DeepLink.Notices -> nav.navigate(NOTIFICATIONS_ROUTE) { launchSingleTop = true }
            DeepLink.SentNotices -> {
                showSentNotices = true
                nav.navigate(NOTIFICATIONS_ROUTE) { launchSingleTop = true }
            }
            is DeepLink.Profile -> nav.navigate("perfil/${Uri.encode(target.userId ?: user.id)}")
            is DeepLink.Web -> nav.navigate(webRoute(target.path, target.title))
        }
    }

    /** ¿[target] es justo la pantalla nativa de arriba? Entonces se pide su versión web, no la misma. */
    fun isCurrent(target: DeepLink): Boolean {
        val entry = nav.currentBackStackEntry ?: return false
        val args = entry.arguments
        return when (target) {
            is DeepLink.Task -> entry.destination.route == "task/{id}" && args?.getString("id") == target.taskId
            // La pestaña también cuenta: desde Resumen, `?tab=tasks` cambia de pestaña en vez de abrir la web.
            is DeepLink.Event -> entry.destination.route == EVENT_ROUTE && args?.getString("id") == target.eventId && args?.getString("tab") == target.tab
            DeepLink.Approvals -> entry.destination.route == APPROVALS_ROUTE
            is DeepLink.Advance -> entry.destination.route == APPROVALS_ROUTE && args?.getString("advance") == target.advanceId
            is DeepLink.Po -> entry.destination.route == APPROVALS_ROUTE && args?.getString("po") == target.poId
            is DeepLink.Administracion -> entry.destination.route == ADMINISTRACION_ROUTE
            DeepLink.Events -> entry.destination.route == "events"
            else -> false
        }
    }

    val moduleNav = remember(nav) {
        object : ModuleNav {
            override fun openTask(id: String) = go(DeepLink.Task(id))
            override fun openEvent(id: String) = go(DeepLink.Event(id))
            override fun openApprovals() = go(DeepLink.Approvals)
            override fun openApproval(poId: String?, advanceId: String?) = go(
                when {
                    !poId.isNullOrBlank() -> DeepLink.Po(poId)
                    !advanceId.isNullOrBlank() -> DeepLink.Advance(advanceId)
                    else -> DeepLink.Approvals
                },
            )
            override fun openTasks(filter: String?) = go(if (filter == null) DeepLink.Section(Tab.Tareas) else DeepLink.Tasks(filter = filter))
            override fun openChat(channelId: String) = go(DeepLink.Chat(channelId, null))
            override fun openBlockedUsers() {
                nav.navigate(BLOCKED_USERS_ROUTE) { launchSingleTop = true }
            }
            override fun openNotificationPrefs() {
                nav.navigate(NOTIFICATION_PREFS_ROUTE) { launchSingleTop = true }
            }
            override fun openProfile(userId: String) = go(DeepLink.Profile(userId))
            override fun openCartelera(showId: String?) {
                nav.navigate("cartelera" + (showId?.takeIf { it.isNotBlank() }?.let { "?show=${Uri.encode(it)}" } ?: "")) { launchSingleTop = true }
            }
            override fun back() {
                if (nav.previousBackStackEntry != null) nav.popBackStack() else tab = Tab.Inicio
            }

            // Lo que tiene pantalla nativa se abre nativo aunque lo pidan como web.
            override fun openWeb(path: String, title: String?) {
                val target = DeepLink.parse(path)
                if (target != null && target.isNative && !isCurrent(target)) go(target) else go(DeepLink.Web(path, title))
            }

            override fun replaceWithWeb(path: String, title: String?) {
                val top = nav.currentBackStackEntry?.destination?.id
                nav.navigate(webRoute(path, title)) { if (top != null) popUpTo(top) { inclusive = true } }
            }
        }
    }

    LaunchedEffect(link) {
        val l = link ?: return@LaunchedEffect
        nav.popBackStack("home", inclusive = false)
        go(l)
        onLinkConsumed()
    }

    NavHost(
        navController = nav,
        startDestination = "home",
        enterTransition = { fadeIn(tween(NAV_ENTER_MS)) + slideInHorizontally(tween(NAV_ENTER_MS)) { it / NAV_SLIDE_DIVISOR } },
        exitTransition = { fadeOut(tween(NAV_EXIT_MS)) },
        popEnterTransition = { fadeIn(tween(NAV_ENTER_MS)) },
        popExitTransition = { fadeOut(tween(NAV_EXIT_MS)) + slideOutHorizontally(tween(NAV_ENTER_MS)) { it / NAV_SLIDE_DIVISOR } },
    ) {
        composable("home") {
            HomeScreen(
                user = user,
                tab = tab,
                onTab = { tab = it },
                openChat = { id -> nav.navigate("chat/$id") },
                moduleNav = moduleNav,
                chatUnreadState = chatUnreadState,
                noticeUnreadState = noticeUnreadState,
                openNotices = { go(DeepLink.Notices) },
            )
        }
        screen(NOTIFICATIONS_ROUTE, readableWidth = false) {
            NotificationsScreen(
                openLink = ::go,
                onUnreadChange = { noticeUnreadState.intValue = it },
                openPrefs = moduleNav::openNotificationPrefs,
                showSent = showSentNotices,
                onSentShown = { showSentNotices = false },
                onBack = { nav.popBackStack() },
            )
        }
        screen(
            route = "task/{id}",
            arguments = listOf(navArgument("id") { type = NavType.StringType }),
        ) { entry ->
            TaskDetailScreen(taskId = entry.arguments?.getString("id").orEmpty(), nav = moduleNav)
        }
        // R12 (defecto 2): el héroe del Evento va de borde a borde (los íconos claros de la barra de estado ocupan todo el ancho y deben
        // quedar sobre la foto, también en horizontal); la pantalla pone ella misma el ancho máximo solo al cuerpo, como Avisos.
        screen(
            route = EVENT_ROUTE,
            arguments = listOf(
                navArgument("id") { type = NavType.StringType },
                navArgument("tab") { type = NavType.StringType; nullable = true; defaultValue = null },
            ),
            readableWidth = false,
        ) { entry ->
            EventDetailScreen(
                eventId = entry.arguments?.getString("id").orEmpty(),
                nav = moduleNav,
                initialTab = entry.arguments?.getString("tab"),
            )
        }
        screen(
            route = APPROVALS_ROUTE,
            arguments = listOf(
                navArgument("advance") { type = NavType.StringType; nullable = true; defaultValue = null },
                navArgument("po") { type = NavType.StringType; nullable = true; defaultValue = null },
            ),
        ) { entry ->
            ApprovalsScreen(
                nav = moduleNav,
                focusAdvanceId = entry.arguments?.getString("advance"),
                focusPoId = entry.arguments?.getString("po"),
            )
        }
        screen(
            route = ADMINISTRACION_ROUTE,
            arguments = listOf(
                navArgument("vista") { type = NavType.StringType; nullable = true; defaultValue = null },
                navArgument("evento") { type = NavType.StringType; nullable = true; defaultValue = null },
            ),
        ) { entry ->
            AdministracionScreen(
                nav = moduleNav,
                initialView = entry.arguments?.getString("vista"),
                initialEventId = entry.arguments?.getString("evento"),
            )
        }
        screen("events") { EventsScreen(nav = moduleNav) }
        screen(BLOCKED_USERS_ROUTE) { BlockedUsersScreen(onBack = { nav.popBackStack() }) }
        screen(
            route = CARTELERA_ROUTE,
            arguments = listOf(navArgument("show") { type = NavType.StringType; nullable = true; defaultValue = null }),
        ) { entry ->
            CarteleraScreen(onBack = { nav.popBackStack() }, initialShowId = entry.arguments?.getString("show"))
        }
        screen(NOTIFICATION_PREFS_ROUTE) { NotificationPrefsScreen(onBack = { nav.popBackStack() }) }
        // Adam, 12-12-2026: el perfil (el propio y el de cualquiera) lleva la barra de pestañas de siempre, con la pestaña de donde se
        // llegó marcada; tocar otra regresa al cascarón y la abre. Sin ancho máximo en la pantalla: la portada va de borde a borde y el
        // cuerpo se centra aquí a 640 dp, como en el Evento. Sin el doble toque de Inicio (el cambio de entidad es del cascarón).
        screen(
            route = "perfil/{id}",
            arguments = listOf(navArgument("id") { type = NavType.StringType }),
            readableWidth = false,
        ) { entry ->
            TabsScaffold(
                tab = tab,
                onTab = { picked ->
                    nav.popBackStack("home", inclusive = false)
                    tab = picked
                },
                chatUnread = chatUnreadState.intValue,
                // La portada llega hasta arriba (bajo la barra de estado): el Scaffold no reserva ese borde, solo el de la barra.
                contentWindowInsets = WindowInsets(0, 0, 0, 0),
            ) { padding ->
                Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.TopCenter) {
                    Box(Modifier.widthIn(max = CONTENT_MAX_WIDTH_DP.dp).fillMaxSize()) {
                        ProfileScreen(
                            userId = entry.arguments?.getString("id").orEmpty(),
                            meId = user.id,
                            onBack = { nav.popBackStack() },
                            openTask = moduleNav::openTask,
                            openTasks = { moduleNav.openTasks() },
                            openChat = { id -> nav.navigate("chat/$id") },
                            openNotificationPrefs = moduleNav::openNotificationPrefs,
                            openNotices = { go(DeepLink.Notices) },
                            openSecurity = { moduleNav.openWeb("/security", "Seguridad") },
                            hasTabBar = true,
                        )
                    }
                }
            }
        }
        screen(
            route = "web?path={path}&title={title}",
            arguments = listOf(
                navArgument("path") { type = NavType.StringType; defaultValue = "/dashboard" },
                navArgument("title") { type = NavType.StringType; defaultValue = "" },
            ),
        ) { entry ->
            val title = entry.arguments?.getString("title")?.takeIf { it.isNotBlank() }
            // Modo demo: no hay sesión que compartir con el panel web; se explica en vez de cargarlo.
            if (DemoMode.isActive) {
                DemoWebUnavailableScreen(title = title, onBack = moduleNav::back)
            } else {
                ArtaWebScreen(
                    path = entry.arguments?.getString("path").orEmpty().ifBlank { "/dashboard" },
                    title = title,
                    nav = moduleNav,
                    resolveNative = { path ->
                        DeepLink.parse(path)?.takeIf { it.isNative }?.let { target -> { go(target) } }
                    },
                )
            }
        }
        // Rutas literales de chat: van antes de "chat/{channelId}" y la coincidencia exacta gana.
        screen(
            route = "chat/buscar?q={q}",
            arguments = listOf(navArgument("q") { type = NavType.StringType; defaultValue = "" }),
        ) { entry ->
            ModuleAccentScope(ModuleTint.Chat) {
                ChatSearchScreen(
                    onBack = { nav.popBackStack() },
                    openMessage = { c, m -> nav.navigate("chat/$c?msg=$m") },
                    initialQuery = entry.arguments?.getString("q").orEmpty(),
                )
            }
        }
        screen("chat/guardados") {
            ModuleAccentScope(ModuleTint.Chat) {
                SavedMessagesScreen(onBack = { nav.popBackStack() }, openMessage = { c, m -> nav.navigate("chat/$c?msg=$m") })
            }
        }
        screen("chat/nueva") {
            ModuleAccentScope(ModuleTint.Chat) {
                NewConversationScreen(
                    onBack = { nav.popBackStack() },
                    openChat = { id ->
                        nav.popBackStack()
                        nav.navigate("chat/$id")
                    },
                )
            }
        }
        screen(
            route = "chat/{channelId}/info",
            arguments = listOf(navArgument("channelId") { type = NavType.StringType }),
        ) { entry ->
            ModuleAccentScope(ModuleTint.Chat) {
                ChannelInfoScreen(
                    channelId = entry.arguments?.getString("channelId").orEmpty(),
                    onBack = { nav.popBackStack() },
                    openChat = { id -> nav.navigate("chat/$id") },
                    openMessage = { c, m -> nav.navigate("chat/$c?msg=$m") },
                    openThread = { c, root -> nav.navigate("thread/$c/$root") },
                    openEvent = moduleNav::openEvent,
                    onLeft = { nav.popBackStack("home", inclusive = false) },
                )
            }
        }
        screen(
            route = "chat/{channelId}?msg={msg}",
            arguments = listOf(
                navArgument("channelId") { type = NavType.StringType },
                navArgument("msg") { type = NavType.StringType; nullable = true; defaultValue = null },
            ),
        ) { entry ->
            val channelId = entry.arguments?.getString("channelId").orEmpty()
            ModuleAccentScope(ModuleTint.Chat) {
                ConversationScreen(
                    channelId = channelId,
                    parentId = null,
                    focusMessageId = entry.arguments?.getString("msg"),
                    onBack = { nav.popBackStack() },
                    openThread = { rootId -> nav.navigate("thread/$channelId/$rootId") },
                    openChat = { id -> nav.navigate("chat/$id") },
                    openLink = { href -> moduleNav.openWeb(href) },
                )
            }
        }
        screen(
            route = "thread/{channelId}/{rootId}",
            arguments = listOf(
                navArgument("channelId") { type = NavType.StringType },
                navArgument("rootId") { type = NavType.StringType },
            ),
        ) { entry ->
            ModuleAccentScope(ModuleTint.Chat) {
                ConversationScreen(
                    channelId = entry.arguments?.getString("channelId").orEmpty(),
                    parentId = entry.arguments?.getString("rootId"),
                    focusMessageId = null,
                    onBack = { nav.popBackStack() },
                    openThread = {},
                    openChat = { id -> nav.navigate("chat/$id") },
                    openLink = { href -> moduleNav.openWeb(href) },
                )
            }
        }
    }
}

/**
 * Los globos de la barra (Chat) y de la campana (Avisos) cuentan solo la entidad activa: se piden de nuevo al cambiarla y se mueven
 * con lo que llega en vivo. Antes vivían en Inicio y se detenían al abrir cualquier pantalla de la pila; ahora corren todo el tiempo
 * que hay sesión, así la barra del perfil muestra el número bueno.
 */
@Composable
private fun UnreadBadgesSync(chatUnreadState: MutableIntState, noticeUnreadState: MutableIntState) {
    var chatUnread by chatUnreadState
    var noticeUnread by noticeUnreadState
    val entity = LocalActiveEntity.current

    // Los globos cuentan solo la entidad activa: se piden de nuevo al cambiarla.
    LaunchedEffect(entity) {
        runCatching { chatUnread = ApiClient.api.chatUnread(ActiveEntity.param).total }
        runCatching { noticeUnread = ApiClient.api.notificationsUnread(ActiveEntity.param).count }
    }
    LaunchedEffect(Unit) {
        RealtimeClient.chatUnread.collectLatest { total ->
            if (!ActiveEntity.isHybrid) {
                chatUnread = total
            } else {
                delay(BADGE_REFRESH_DELAY_MS)
                runCatching { chatUnread = ApiClient.api.chatUnread(ActiveEntity.param).total }
            }
        }
    }
    LaunchedEffect(Unit) {
        RealtimeClient.notificationsUnread.collectLatest { unread ->
            if (!ActiveEntity.isHybrid) {
                noticeUnread = unread
            } else {
                delay(BADGE_REFRESH_DELAY_MS)
                runCatching { noticeUnread = ApiClient.api.notificationsUnread(ActiveEntity.param).count }
            }
        }
    }
    // Leído en otro lado: el globo baja sin esperar a volver a abrir la app.
    LaunchedEffect(entity) {
        RealtimeClient.notificationRead.collectLatest {
            delay(BADGE_REFRESH_DELAY_MS)
            runCatching { noticeUnread = ApiClient.api.notificationsUnread(ActiveEntity.param).count }
        }
    }
}

@Composable
private fun HomeScreen(
    user: UserDto,
    tab: Tab,
    onTab: (Tab) -> Unit,
    openChat: (String) -> Unit,
    moduleNav: ModuleNav,
    chatUnreadState: MutableIntState,
    noticeUnreadState: MutableIntState,
    openNotices: () -> Unit,
) {
    val chatUnread by chatUnreadState
    var noticeUnread by noticeUnreadState
    // Hora (del evento, no del clic) en que se soltaron los dos últimos toques sobre Inicio: el
    // clic puede procesarse tarde si la pantalla está ocupada recomponiendo, el evento no.
    val homeUps = remember { LongArray(2) }
    val entity = LocalActiveEntity.current
    val hybrid = ActiveEntity.isHybrid
    val haptics = rememberHaptics()
    val snackbar = remember { SnackbarHostState() }

    // Aviso breve con cada cambio (doble toque, chip de Inicio o selector de Más).
    LaunchedEffect(Unit) {
        ActiveEntity.changes.drop(1).collectLatest { now ->
            snackbar.currentSnackbarData?.dismiss()
            snackbar.showSnackbar(entitySwitchedMessage(now), duration = SnackbarDuration.Short)
        }
    }

    fun onHomeTap() {
        val gap = homeUps[1] - homeUps[0]
        if (hybrid && homeUps[0] > 0L && gap in 0L..HOME_DOUBLE_TAP_MS) {
            // Un tercer toque seguido no vuelve a cambiar: empieza otra cuenta.
            homeUps.fill(0L)
            if (toggleEntity() != null) haptics.confirm()
        }
        onTab(Tab.Inicio)
    }

    // Cada pestaña conserva su scroll y sus filtros al volver a ella.
    val tabStates = rememberSaveableStateHolder()
    // Solo mira (pase inicial, sin consumir): el clic de la pestaña sigue igual. Con lector de pantalla el doble toque es
    // «activar»: el cambio va como acción propia.
    val homeModifier = Modifier
        .pointerInput(Unit) {
            awaitEachGesture {
                awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                val up = waitForUpOrCancellation(PointerEventPass.Initial) ?: return@awaitEachGesture
                homeUps[0] = homeUps[1]
                homeUps[1] = up.uptimeMillis
            }
        }
        .then(
            if (!hybrid) Modifier else Modifier.semantics {
                customActions = listOf(
                    CustomAccessibilityAction("Cambiar a ${entity.other.short}") {
                        if (toggleEntity() != null) haptics.confirm()
                        true
                    },
                )
            },
        )
    val onTabClick: (Tab) -> Unit = { if (it == Tab.Inicio) onHomeTap() else onTab(it) }
    TabsScaffold(tab, onTabClick, chatUnread, homeModifier) { padding ->
        // R10 (defecto 6): `fillMaxSize` para que el Box ocupe todo el espacio junto al riel y centre de verdad el contenido de 640 dp
        // (antes medía lo que su hijo y se quedaba pegado al riel con 194 dp en blanco a la derecha).
        Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            Box(Modifier.widthIn(max = CONTENT_MAX_WIDTH_DP.dp).fillMaxSize()) {
                AnimatedContent(
                    targetState = tab,
                    modifier = Modifier.fillMaxSize(),
                    transitionSpec = { fadeIn(tween(200, delayMillis = 40)) togetherWith fadeOut(tween(90)) },
                    label = "tab",
                ) { current ->
                    tabStates.SaveableStateProvider(current.name) {
                        when (current) {
                            Tab.Inicio -> InicioScreen(user = user, nav = moduleNav, noticeUnread = noticeUnread, openNotices = openNotices, chatUnread = chatUnread)
                            Tab.Eventos -> EventsScreen(nav = moduleNav, showBack = false)
                            Tab.Tareas -> TasksScreen(nav = moduleNav)
                            Tab.Chats -> ChatListScreen(openChat = openChat)
                            Tab.Mas -> MoreScreen(user = user, nav = moduleNav, chatUnread = chatUnread)
                        }
                    }
                }
                // Aviso «Ahora en …» arriba, como en la propuesta: tinta en ARTA, plata en Auditorio.
                SnackbarHost(snackbar, Modifier.align(Alignment.TopCenter).padding(horizontal = 14.dp, vertical = 10.dp)) { data ->
                    EntitySwitchBanner(data.visuals.message)
                }
            }
        }
    }
}

/**
 * El cascarón de pestañas: la barra de abajo (o el riel lateral en un teléfono acostado y en tabletas) más el espacio del contenido.
 * Lo usa Inicio y también el perfil (12-12-2026), así que la barra es la misma en los dos. [contentWindowInsets] decide qué bordes
 * reserva el cuerpo: por omisión los del sistema; el perfil pasa cero para que su portada llegue hasta arriba.
 */
@Composable
private fun TabsScaffold(
    tab: Tab,
    onTab: (Tab) -> Unit,
    chatUnread: Int,
    homeModifier: Modifier = Modifier,
    contentWindowInsets: WindowInsets = ScaffoldDefaults.contentWindowInsets,
    content: @Composable (PaddingValues) -> Unit,
) {
    // R9 (defecto 2): en un teléfono acostado (alto compacto) o una tableta las pestañas pasan a un riel lateral y el contenido
    // se centra con ancho máximo; la barra de abajo se comía el 25 % de la altura y la lista iba a todo el ancho.
    val config = LocalConfiguration.current
    val rail = navLayoutFor(config.screenWidthDp, config.screenHeightDp) == NavLayout.Rail
    Row(Modifier.fillMaxSize()) {
        if (rail) TabRail(tab, onTab, chatUnread, homeModifier)
        Scaffold(
            // En el riel lateral el Scaffold ya no pinta el borde de ese lado (lo pintó el riel).
            modifier = Modifier.weight(1f).then(if (rail) Modifier.consumeWindowInsets(WindowInsets.systemBars.only(WindowInsetsSides.Start)) else Modifier),
            containerColor = Color.Transparent,
            contentWindowInsets = contentWindowInsets,
            bottomBar = { if (!rail) TabBar(tab, onTab, chatUnread, homeModifier) },
            content = content,
        )
    }
}

/** Una pestaña del cascarón: la misma lista alimenta la barra de abajo y el riel lateral. */
private class TabSpec(val tab: Tab, val label: String, val icon: ImageVector)

private val TAB_SPECS = listOf(
    TabSpec(Tab.Inicio, "Inicio", Icons.Outlined.Home),
    TabSpec(Tab.Eventos, "Eventos", Icons.Outlined.StarOutline),
    TabSpec(Tab.Tareas, "Tareas", Icons.Outlined.CheckBox),
    TabSpec(Tab.Chats, "Chat", Icons.Outlined.ChatBubbleOutline),
    // Cuatro cuadros de contorno, como los demás íconos de la barra.
    TabSpec(Tab.Mas, "Todo", ArtaIcons.GridLine),
)

/** El color del módulo de la pestaña activa: tinta la píldora del indicador y vela el fondo de la barra. */
private fun tabColorOf(tab: Tab): Color = when (tab) {
    Tab.Inicio -> ModuleTint.Inicio
    Tab.Eventos -> ModuleTint.Eventos
    Tab.Tareas -> ModuleTint.Tareas
    Tab.Chats -> ModuleTint.Chat
    Tab.Mas -> ModuleTint.Todo
}

private fun tabContainerColor(tokens: ArtaTokens, tabColor: Color): Color =
    if (tokens.isDark) Color(0xFF232326) else tabColor.copy(alpha = 0.05f).compositeOver(Color(0xFFF3F1F4))

private fun tabIndicatorColor(tokens: ArtaTokens, tabColor: Color): Color =
    if (tokens.isDark) tabColor.copy(alpha = 0.38f).compositeOver(Color(0xFF232326)) else tabColor.copy(alpha = 0.20f).compositeOver(Color.White)

/**
 * Revisión 05-12-2026 (maqueta de Android aprobada): NavigationBar de Material 3 con la píldora del indicador tintada del color
 * del módulo activo (Inicio azul, Eventos morado, Tareas naranja, Chat verde azulado, Todo grafito); el fondo de la barra toma
 * un velo del mismo color.
 */
@Composable
private fun TabBar(tab: Tab, onTab: (Tab) -> Unit, chatUnread: Int, homeModifier: Modifier) {
    val tokens = LocalArtaTokens.current
    val tabColor = tabColorOf(tab)
    NavigationBar(containerColor = tabContainerColor(tokens, tabColor), tonalElevation = 0.dp) {
        val colors = NavigationBarItemDefaults.colors(
            selectedIconColor = ArtaColors.Text,
            selectedTextColor = ArtaColors.Text,
            indicatorColor = tabIndicatorColor(tokens, tabColor),
            unselectedIconColor = ArtaColors.Muted,
            unselectedTextColor = ArtaColors.Muted,
        )
        TAB_SPECS.forEach { spec ->
            NavigationBarItem(
                selected = tab == spec.tab,
                onClick = { onTab(spec.tab) },
                icon = { Counted(if (spec.tab == Tab.Chats) chatUnread else 0) { TabIcon(spec.icon) } },
                label = { TabLabel(spec.label, tab == spec.tab) },
                colors = colors,
                modifier = if (spec.tab == Tab.Inicio) homeModifier else Modifier,
            )
        }
    }
}

/** El mismo juego de pestañas como riel lateral de Material 3 (teléfono horizontal y tableta, R9 defecto 2). */
@Composable
private fun TabRail(tab: Tab, onTab: (Tab) -> Unit, chatUnread: Int, homeModifier: Modifier) {
    val tokens = LocalArtaTokens.current
    val tabColor = tabColorOf(tab)
    NavigationRail(containerColor = tabContainerColor(tokens, tabColor)) {
        val colors = NavigationRailItemDefaults.colors(
            selectedIconColor = ArtaColors.Text,
            selectedTextColor = ArtaColors.Text,
            indicatorColor = tabIndicatorColor(tokens, tabColor),
            unselectedIconColor = ArtaColors.Muted,
            unselectedTextColor = ArtaColors.Muted,
        )
        TAB_SPECS.forEach { spec ->
            NavigationRailItem(
                selected = tab == spec.tab,
                onClick = { onTab(spec.tab) },
                icon = { Counted(if (spec.tab == Tab.Chats) chatUnread else 0) { TabIcon(spec.icon) } },
                label = { TabLabel(spec.label, tab == spec.tab) },
                colors = colors,
                modifier = if (spec.tab == Tab.Inicio) homeModifier else Modifier,
            )
        }
    }
}

@Composable
private fun TabIcon(icon: ImageVector) {
    // Siempre de contorno, como los iconos de la barra del panel web: el color marca la activa.
    Icon(icon, contentDescription = null)
}

/**
 * La etiqueta de la pestaña: una línea, a 12 sp y como máximo 1.3 veces con la letra grande del sistema (Material no recomienda más
 * en la barra). R9 (defecto 1): con letra al 200 % «Eventos» (24 sp) no cabía en su tercio de la barra y se cortaba a «Evento».
 */
@Composable
private fun TabLabel(text: String, selected: Boolean) {
    Text(
        text,
        fontSize = cappedSp(12f),
        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
        maxLines = 1,
        softWrap = false,
        overflow = TextOverflow.Ellipsis,
    )
}

@Composable
private fun Counted(count: Int, icon: @Composable () -> Unit) {
    if (count <= 0) {
        icon()
    } else {
        BadgedBox(
            badge = {
                Badge(modifier = Modifier.sizeIn(minWidth = 16.dp, minHeight = 16.dp), containerColor = ArtaColors.Badge, contentColor = Color.White) {
                    // R9 (defecto 1): el número del globo va en 11 dp fijos; con letra al 200 % crecía y tapaba casi todo el ícono. R10 (defecto 11):
                    // el interlineado también es fijo, para que la pastilla siga redonda.
                    Text(
                        if (count > 99) "99+" else "$count",
                        style = LocalTextStyle.current.copy(fontSize = fixedSp(11f), lineHeight = fixedSp(16f), fontFeatureSettings = TABULAR),
                        maxLines = 1,
                    )
                }
            },
        ) { icon() }
    }
}
