package com.artaproducciones.ops.ui.chat

import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.VolumeOff
import androidx.compose.material.icons.outlined.Bedtime
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DoneAll
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.layout.defaultMinSize
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.Session
import com.artaproducciones.ops.data.api.ApiClient
import com.artaproducciones.ops.data.api.ChannelSummary
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.data.realtime.ChatBlocks
import com.artaproducciones.ops.data.realtime.RealtimeClient
import com.artaproducciones.ops.ui.common.dateShort
import com.artaproducciones.ops.ui.common.messageTime
import com.artaproducciones.ops.ui.common.parseInstant
import com.artaproducciones.ops.ui.common.plainText
import com.artaproducciones.ops.ui.common.relativeTime
import com.artaproducciones.ops.ui.modules.ModulesStore
import com.artaproducciones.ops.ui.modules.PhaseSwap
import com.artaproducciones.ops.ui.modules.firstName
import com.artaproducciones.ops.ui.modules.rememberHaptics
import com.artaproducciones.ops.ui.theme.ArtaCircleBadge
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaFab
import com.artaproducciones.ops.ui.theme.ArtaFilterChip
import com.artaproducciones.ops.ui.theme.ArtaSearchBar
import com.artaproducciones.ops.ui.theme.ArtaTopBar
import com.artaproducciones.ops.ui.theme.ChipRow
import com.artaproducciones.ops.ui.theme.LocalActiveEntity
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.TABULAR
import com.artaproducciones.ops.ui.theme.TextButton
import com.artaproducciones.ops.ui.theme.asText
import com.artaproducciones.ops.ui.theme.chatTealText
import com.artaproducciones.ops.ui.theme.fadingEdges
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.launch
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit

private enum class Section(val key: String, val title: String) {
    Channels("canales", "Canales"),
    Events("eventos", "Eventos"),
    Direct("directos", "Mensajes directos"),
    Browse("explorar", "Explorar canales"),
}

private fun sectionOf(c: ChannelSummary): Section = when {
    c.kind == "DIRECT" || c.isGroupDm -> Section.Direct
    !c.isMember -> Section.Browse
    c.eventId != null -> Section.Events
    else -> Section.Channels
}

fun dndLabel(untilIso: String?): String? {
    val until = parseInstant(untilIso)?.takeIf { it.isAfter(Instant.now()) } ?: return null
    val zone = ZoneId.systemDefault()
    val day = until.atZone(zone).toLocalDate()
    val prefix = if (day == LocalDate.now(zone)) "hoy" else if (day == LocalDate.now(zone).plusDays(1)) "mañana" else dateShort(day, LocalDate.now(zone))
    return "No molestar hasta $prefix a las ${messageTime(untilIso)}"
}

private fun dndOptions(): List<Pair<String, Instant?>> {
    val now = Instant.now()
    val tomorrow = LocalDate.now().plusDays(1).atTime(LocalTime.of(8, 0)).atZone(ZoneId.systemDefault()).toInstant()
    return listOf(
        "Por 1 hora" to now.plus(1, ChronoUnit.HOURS),
        "Por 8 horas" to now.plus(8, ChronoUnit.HOURS),
        "Hasta mañana (08:00)" to tomorrow,
    )
}

/** Los chips de la maqueta: Todos · No leídos · Eventos · Guardados (este último abre los mensajes guardados). */
private enum class ChatFilter(val label: String) { ALL("Todos"), UNREAD("No leídos"), EVENTS("Eventos"), SAVED("Guardados") }

private fun ChannelSummary.isDirect() = kind == "DIRECT" || isGroupDm
private fun ChannelSummary.isEventChannel() = !isDirect() && eventId != null

/**
 * Chat como la maqueta de Android (revisión 05-12-2026): barra superior con «Chat» y el menú de tres puntos (aquí vive
 * «No molestar»), un buscador redondo «Buscar chats y mensajes», chips con palomita, vista previa de dos renglones con
 * «Nombre:» o «Tú:», hora y no leídos en el verde azulado del Chat, y el botón flotante «Nuevo chat».
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatListScreen(openChat: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    // Lo último cargado se ve de inmediato al volver; se actualiza por detrás.
    var channels by remember { mutableStateOf(ModulesStore.channels.orEmpty()) }
    var refreshing by remember { mutableStateOf(false) }
    var loaded by remember { mutableStateOf(ModulesStore.channels != null) }
    var error by remember { mutableStateOf<String?>(null) }
    var query by rememberSaveable { mutableStateOf("") }
    var filterKey by rememberSaveable { mutableStateOf(ChatFilter.ALL.name) }
    val filter = ChatFilter.valueOf(filterKey)
    var reloadTick by remember { mutableIntStateOf(0) }
    var menu by remember { mutableStateOf(false) }
    var dndUntil by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { ChatPresence.ensureStarted() }
    LaunchedEffect(Unit) { ChatLastSenders.ensureStarted() }
    // Al entrar al chat: quién está bloqueado (pudo cambiar desde la web), para ignorar lo suyo en tiempo real.
    LaunchedEffect(Unit) { ChatBlocks.ensureLoaded(refresh = true) }
    val online by ChatPresence.online.collectAsState()
    val senders by ChatLastSenders.senders.collectAsState()
    val entity = LocalActiveEntity.current
    val haptics = rememberHaptics()
    var shownEntity by remember { mutableStateOf(entity) }
    val myId = Session.currentUser?.id.orEmpty()

    suspend fun load() {
        // Lo de la otra entidad no se queda mientras llega lo nuevo. Se lee la entidad del momento:
        // los colectores del socket se quedan con esta función desde la primera composición.
        val active = ActiveEntity.current
        if (shownEntity != active) {
            shownEntity = active
            channels = emptyList()
            loaded = false
        }
        try {
            // Canales de la entidad activa más los directos (los directos son personales).
            channels = ApiClient.api.channels(ActiveEntity.param)
            ModulesStore.channels = channels
            error = null
            loaded = true
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        } finally {
            refreshing = false
        }
    }

    LaunchedEffect(reloadTick, entity) { load() }
    LaunchedEffect(Unit) { dndUntil = runCatching { ApiClient.api.chatPrefs().dndUntil }.getOrNull() }
    // Ráfagas de actividad (varios mensajes seguidos) se juntan en una sola recarga.
    LaunchedEffect(Unit) {
        var pending = false
        merge(RealtimeClient.activity, RealtimeClient.channelsChanged, RealtimeClient.chatUnread).collect {
            if (pending) return@collect
            pending = true
            scope.launch {
                delay(400)
                pending = false
                load()
            }
        }
    }
    // Al volver a conectar el socket se recupera lo que llegó sin conexión.
    LaunchedEffect(Unit) { RealtimeClient.connected.collect { if (it) load() } }

    fun setDnd(until: Instant?) {
        menu = false
        haptics.confirm()
        scope.launch {
            val json = JSONObject().put("dndUntil", until?.toString() ?: JSONObject.NULL).toString()
            runCatching { ApiClient.api.setChatPrefs(json.toRequestBody("application/json".toMediaType())) }
                .onSuccess { dndUntil = it.dndUntil }
                .onFailure { error = it.userMessage() }
        }
    }

    val q = query.trim()
    val visible = remember(channels, q, filter) {
        channels
            .filter { c ->
                (q.isEmpty() || c.name.contains(q, ignoreCase = true) || c.peer?.fullName?.contains(q, ignoreCase = true) == true ||
                    plainText(c.lastMessagePreview.orEmpty()).contains(q, ignoreCase = true)) &&
                    (filter != ChatFilter.UNREAD || c.unreadCount > 0) &&
                    (filter != ChatFilter.EVENTS || c.isEventChannel())
            }
    }
    // La lista, como WhatsApp: lo más reciente arriba. Los canales que aún no son míos (explorar) van al final.
    val mine = remember(visible) { visible.filter { it.isMember }.sortedByDescending { it.lastMessageAt ?: "" } }
    val browse = remember(visible) { visible.filter { !it.isMember } }
    val filtering = q.isNotEmpty() || filter != ChatFilter.ALL
    val listState = rememberLazyListState()
    val atTop by remember { derivedStateOf { listState.firstVisibleItemIndex == 0 } }
    val accent = ModuleTint.Chat

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            ArtaTopBar(
                title = "Chat",
                actions = {
                    Box {
                        IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreVert, contentDescription = "Más opciones del chat") }
                        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }, containerColor = ArtaColors.BgElev) {
                            Text(
                                "No molestar",
                                color = ArtaColors.Muted,
                                style = MaterialTheme.typography.labelMedium,
                                modifier = Modifier.padding(horizontal = Space.L, vertical = Space.S),
                            )
                            dndOptions().forEach { (label, until) ->
                                DropdownMenuItem(
                                    text = { Text(label) },
                                    leadingIcon = { Icon(Icons.Outlined.Bedtime, null) },
                                    onClick = { setDnd(until) },
                                )
                            }
                            if (dndLabel(dndUntil) != null) {
                                DropdownMenuItem(
                                    text = { Text("Desactivar No molestar", color = accent.asText()) },
                                    leadingIcon = { Icon(Icons.Outlined.Close, null, tint = accent.asText()) },
                                    onClick = { setDnd(null) },
                                )
                            }
                        }
                    }
                },
            )
            // Un solo buscador (maqueta): filtra los chats y, escrito algo, ofrece buscarlo dentro de los mensajes.
            ArtaSearchBar(
                value = query,
                onValueChange = { query = it },
                placeholder = "Buscar chats y mensajes",
                color = accent,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 12.dp),
            )
            ChipRow(Modifier.padding(bottom = 6.dp)) {
                items(ChatFilter.entries.toList()) { f ->
                    ArtaFilterChip(
                        label = f.label,
                        selected = f == filter && f != ChatFilter.SAVED,
                        color = accent,
                        onClick = { if (f == ChatFilter.SAVED) openChat(ChatRoutes.SAVED) else filterKey = f.name },
                        // R12 (igual que iOS, ronda 13): 13 dp a los lados del texto (no 16) para que los cuatro quepan en un teléfono ancho.
                        horizontalPadding = 13.dp,
                    )
                }
            }
            dndLabel(dndUntil)?.let { label ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = Space.L, vertical = Space.XS)
                        .background(accent.copy(alpha = 0.12f), LocalArtaTokens.current.controlShape)
                        .padding(start = Space.M),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.Bedtime, null, tint = accent.asText(), modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(Space.S))
                    Text(label, color = ArtaColors.Text, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                    TextButton(onClick = { setDnd(null) }) { Text("Desactivar", color = accent.asText()) }
                }
            }
            PullToRefreshBox(
                isRefreshing = refreshing,
                onRefresh = {
                    refreshing = true
                    reloadTick++
                },
                modifier = Modifier.fillMaxSize(),
            ) {
                val view = when {
                    !loaded && error == null -> "loading"
                    !loaded -> "error"
                    visible.isEmpty() && q.isEmpty() -> "empty"
                    else -> "list"
                }
                PhaseSwap(view) { phase ->
                    when (phase) {
                        "loading" -> ListSkeleton(9)
                        "error" -> ErrorState(error, onRetry = {
                            error = null
                            reloadTick++
                        })
                        "empty" -> com.artaproducciones.ops.ui.modules.EmptyState(
                            title = if (filtering) "Nada por aquí" else "Aún no hay conversaciones",
                            text = when (filter) {
                                ChatFilter.UNREAD -> "Estás al día."
                                ChatFilter.EVENTS -> "Los chats de cada evento aparecen aquí."
                                else -> "Escríbele a alguien o crea un canal."
                            },
                            // R9 (defecto 4): en la lista sin filtro el botón flotante «Nuevo chat» ya está a la vista; no se repite aquí.
                            actionLabel = if (filter == ChatFilter.ALL) null else "Ver todos",
                            onAction = if (filter == ChatFilter.ALL) null else ({ filterKey = ChatFilter.ALL.name }),
                            icon = Icons.Outlined.Forum,
                            modifier = Modifier.padding(top = Space.XL),
                        )
                        else -> LazyColumn(
                            Modifier.fillMaxSize().fadingEdges(listState, start = 16.dp, end = 28.dp),
                            state = listState,
                            contentPadding = PaddingValues(bottom = 96.dp),
                        ) {
                            error?.let { msg ->
                                item {
                                    Row(Modifier.fillMaxWidth().padding(start = Space.L), verticalAlignment = Alignment.CenterVertically) {
                                        Text(msg, color = ArtaColors.Danger, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                                        TextButton(onClick = { reloadTick++ }) { Text("Reintentar") }
                                    }
                                }
                            }
                            // Escrito algo, primero la puerta a los mensajes (el buscador es uno solo, como la maqueta).
                            if (q.isNotEmpty()) {
                                item(key = "in-messages") {
                                    Row(
                                        Modifier
                                            .fillMaxWidth()
                                            .clickable { openChat(ChatRoutes.search(q)) }
                                            .heightIn(min = 56.dp)
                                            .padding(horizontal = Space.L, vertical = Space.S),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(Space.M),
                                    ) {
                                        Icon(Icons.Outlined.Search, null, tint = accent.asText(), modifier = Modifier.size(24.dp))
                                        Text(
                                            "Buscar «$q» en los mensajes",
                                            color = accent.asText(),
                                            style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium),
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                                if (visible.isEmpty()) {
                                    item(key = "nothing") {
                                        Text("Ningún chat se llama así.", color = ArtaColors.Muted, modifier = Modifier.padding(horizontal = Space.L, vertical = Space.S))
                                    }
                                }
                            }
                            items(mine, key = { it.id }) { c ->
                                ChannelRow(c, online = c.peer?.id in online, sender = senders[c.id], myId = myId, modifier = Modifier.animateItem()) { openChat(c.id) }
                            }
                            if (browse.isNotEmpty()) {
                                item(key = "h-browse") {
                                    Text(
                                        "Explorar canales",
                                        color = ArtaColors.Muted,
                                        style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium),
                                        modifier = Modifier.padding(start = Space.L, end = Space.L, top = Space.L, bottom = Space.S).semantics { heading() },
                                    )
                                }
                                items(browse, key = { it.id }) { c ->
                                    ChannelRow(c, online = false, sender = null, myId = myId, modifier = Modifier.animateItem()) { openChat(c.id) }
                                }
                            }
                        }
                    }
                }
            }
        }
        if (loaded && error == null) {
            ArtaFab(
                label = "Nuevo chat",
                color = accent,
                expanded = atTop,
                onClick = { openChat(ChatRoutes.NEW) },
                modifier = Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = 16.dp),
            )
        }
    }
}

/**
 * Conversación de la lista como la maqueta: ícono de 48 (cuadro morado con calendario para el evento, verde azulado con
 * «#» para el canal, naranja con megáfono para anuncios, foto de color para las personas), nombre, hora, vista previa de
 * dos renglones con «Nombre:» o «Tú: … ✓✓» y los no leídos en el color del Chat.
 */
@Composable
private fun ChannelRow(
    c: ChannelSummary,
    online: Boolean,
    sender: ChatLastSenders.Sender?,
    myId: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val unread = c.unreadCount > 0
    val direct = c.isDirect()
    val isEvent = c.isEventChannel()
    val name = EventChannelName(c.name, isEvent = isEvent)
    val accent = ModuleTint.Chat
    val loud = unread && !c.muted
    // Quién escribió lo último: lo que diga el API y, si aún no lo manda, lo aprendido en vivo (solo si no está viejo).
    val lastAt = parseInstant(c.lastMessageAt)
    val learned = sender?.takeIf { s -> lastAt == null || parseInstant(s.at)?.let { !it.isBefore(lastAt.minusSeconds(2)) } == true }
    val authorId = c.lastMessageAuthorId ?: learned?.userId
    val authorName = c.lastMessageAuthor ?: learned?.name
    val mineLast = authorId != null && authorId == myId
    // En un directo de dos no hace falta decir quién habla; en canales y grupos, sí.
    val prefix = when {
        mineLast -> "Tú: "
        authorName != null && (!direct || c.isGroupDm) -> firstName(authorName) + ": "
        else -> ""
    }
    val preview = plainText(c.lastMessagePreview ?: c.topic ?: if (!c.isMember) "Toca para ver el canal" else "")
    Row(
        modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .heightIn(min = 64.dp)
            .padding(horizontal = Space.L, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ChannelIcon(
            name = c.name,
            kind = c.kind,
            isGroupDm = c.isGroupDm,
            hasEvent = isEvent,
            restricted = c.postingRestricted,
            online = online,
        )
        Spacer(Modifier.width(Space.M))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (c.kind == "PRIVATE" && !c.isGroupDm) Icon(Icons.Outlined.Lock, null, tint = ArtaColors.Muted, modifier = Modifier.padding(end = 4.dp).size(14.dp))
                Text(
                    name.title,
                    style = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = if (loud) FontWeight.Bold else FontWeight.Medium),
                    color = if (c.muted && !unread) ArtaColors.Muted else ArtaColors.Text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                // R9 (defecto 1): 12 dp entre el nombre y la hora (eran 8); con letra al 200 % «Ayer» se leía pegada al nombre.
                Spacer(Modifier.width(12.dp))
                Text(
                    relativeTime(c.lastMessageAt),
                    // R8 (defecto 8): #00695C sobre el fondo de la lista (antes accent.asText() medía el contraste contra blanco: 4.34:1).
                    color = if (loud) chatTealText() else ArtaColors.Muted,
                    style = TextStyle(fontSize = 12.5.sp, lineHeight = 16.sp, fontFeatureSettings = TABULAR, fontWeight = if (loud) FontWeight.Bold else FontWeight.Normal),
                    maxLines = 1,
                )
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                val ticks = "ticks"
                val nameColor = ArtaColors.Text
                val text = buildAnnotatedString {
                    if (prefix.isNotEmpty()) withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = nameColor)) { append(prefix) }
                    append(preview)
                    if (mineLast && preview.isNotEmpty()) {
                        append(" ")
                        appendInlineContent(ticks, "✓✓")
                    }
                }
                // Con no leídos la vista previa va en negrita y en el color del texto (como WhatsApp); sin ellos, gris.
                Text(
                    text,
                    color = if (loud) ArtaColors.Text else ArtaColors.Muted,
                    style = TextStyle(fontSize = 14.sp, lineHeight = 19.sp, fontWeight = if (loud) FontWeight.SemiBold else FontWeight.Normal),
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    inlineContent = mapOf(
                        ticks to InlineTextContent(Placeholder(16.sp, 16.sp, PlaceholderVerticalAlign.TextCenter)) {
                            // R8 (defecto 17): las mismas palomitas que en el hilo (antes grises en la lista y de otro color dentro).
                            Icon(Icons.Outlined.DoneAll, contentDescription = "Entregado", tint = chatTealText(), modifier = Modifier.size(16.dp))
                        },
                    ),
                    modifier = Modifier.weight(1f),
                )
                if (c.muted) {
                    Spacer(Modifier.width(Space.XS))
                    Icon(Icons.AutoMirrored.Outlined.VolumeOff, "Silenciado", tint = ArtaColors.Muted, modifier = Modifier.size(16.dp))
                }
                if (unread) {
                    Spacer(Modifier.width(Space.S))
                    if (c.muted) {
                        Box(
                            Modifier.defaultMinSize(minWidth = 22.dp, minHeight = 22.dp).background(ArtaColors.Tertiary, androidx.compose.foundation.shape.CircleShape).padding(horizontal = 6.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(if (c.unreadCount > 99) "99+" else "${c.unreadCount}", color = androidx.compose.ui.graphics.Color.White, style = TextStyle(fontSize = 12.sp, lineHeight = 14.sp, fontWeight = FontWeight.Bold, fontFeatureSettings = TABULAR))
                        }
                    } else {
                        ArtaCircleBadge(if (c.unreadCount > 99) "99+" else "${c.unreadCount}", accent)
                    }
                }
            }
        }
    }
}
