package com.artaproducciones.ops.ui.chat

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.LocalTextStyle
import com.artaproducciones.ops.ui.theme.CountBadge
import com.artaproducciones.ops.ui.theme.SearchField
import com.artaproducciones.ops.ui.theme.TABULAR
import com.artaproducciones.ops.ui.theme.fadingEdges
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.VolumeOff
import androidx.compose.material.icons.outlined.Bedtime
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.Campaign
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.FilterList
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Badge
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.artaproducciones.ops.ui.common.initialsOf
import com.artaproducciones.ops.ui.common.personColor
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Add
import androidx.compose.ui.unit.sp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.border
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.api.ApiClient
import com.artaproducciones.ops.data.api.ChannelSummary
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.data.realtime.ChatBlocks
import com.artaproducciones.ops.data.realtime.RealtimeClient
import com.artaproducciones.ops.ui.common.messageTime
import com.artaproducciones.ops.ui.common.parseInstant
import com.artaproducciones.ops.ui.common.plainText
import com.artaproducciones.ops.ui.common.relativeTime
import com.artaproducciones.ops.ui.modules.ModulesStore
import com.artaproducciones.ops.ui.modules.PhaseSwap
import com.artaproducciones.ops.ui.modules.rememberHaptics
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.LocalActiveEntity
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.TextButton
import com.artaproducciones.ops.ui.theme.artaFilterChipBorder
import com.artaproducciones.ops.ui.theme.artaFilterChipColors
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
import java.util.Locale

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
    val prefix = if (day == LocalDate.now(zone)) "hoy" else if (day == LocalDate.now(zone).plusDays(1)) "mañana" else day.toString()
    return "No molestar hasta $prefix a las ${messageTime(untilIso)}"
}

private fun dndOptions(): List<Pair<String, Instant?>> {
    val now = Instant.now()
    val tomorrow = LocalDate.now().plusDays(1).atTime(LocalTime.of(8, 0)).atZone(ZoneId.systemDefault()).toInstant()
    return listOf(
        "Por 1 hora" to now.plus(1, ChronoUnit.HOURS),
        "Por 8 horas" to now.plus(8, ChronoUnit.HOURS),
        "Hasta mañana (8:00)" to tomorrow,
    )
}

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
    var unreadOnly by rememberSaveable { mutableStateOf(false) }
    var collapsed by rememberSaveable { mutableStateOf(setOf(Section.Browse.key)) }
    var reloadTick by remember { mutableIntStateOf(0) }
    var menu by remember { mutableStateOf(false) }
    var dndUntil by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { ChatPresence.ensureStarted() }
    // Al entrar al chat: quién está bloqueado (pudo cambiar desde la web), para ignorar lo suyo en tiempo real.
    LaunchedEffect(Unit) { ChatBlocks.ensureLoaded(refresh = true) }
    val online by ChatPresence.online.collectAsState()
    val entity = LocalActiveEntity.current
    val haptics = rememberHaptics()
    var shownEntity by remember { mutableStateOf(entity) }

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

    val visible = channels.filter { c ->
        val matchesQuery = query.isBlank() || c.name.contains(query, ignoreCase = true) ||
            (c.peer?.fullName?.contains(query, ignoreCase = true) == true)
        matchesQuery && (!unreadOnly || c.unreadCount > 0)
    }
    val grouped = visible.groupBy(::sectionOf)
    val filtering = query.isNotBlank() || unreadOnly
    val listState = rememberLazyListState()

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(start = Space.L + Space.XS, end = Space.XS, top = Space.L, bottom = Space.XS),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Chat", style = ArtaType.ScreenTitle, color = ArtaColors.Text, modifier = Modifier.weight(1f).semantics { heading() })
            }
            // Como la web en el teléfono: «Buscar» con la luna de No molestar y el lápiz al lado.
            Row(
                Modifier.fillMaxWidth().padding(start = Space.L, end = Space.XS, top = Space.XS, bottom = Space.XS),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SearchField(
                    value = query,
                    onValueChange = { query = it },
                    // Un solo buscador arriba (revisión 05-12-2026: había lupa y campo); dentro de los mensajes va en la
                    // píldora «En mensajes».
                    placeholder = "Buscar chats",
                    compactPlaceholder = "Buscar",
                    leadingIcon = Icons.Outlined.Search,
                    modifier = Modifier.weight(1f),
                )
                Box {
                    IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.Bedtime, "No molestar", tint = ArtaColors.Text) }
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
                                text = { Text("Desactivar No molestar", color = ArtaColors.Gold) },
                                leadingIcon = { Icon(Icons.Outlined.Close, null, tint = ArtaColors.Gold) },
                                onClick = { setDnd(null) },
                            )
                        }
                    }
                }
                IconButton(onClick = { openChat(ChatRoutes.NEW) }) { Icon(Icons.Outlined.Edit, "Nueva conversación", tint = ArtaColors.Text) }
            }
            Row(
                Modifier.fillMaxWidth().padding(horizontal = Space.L, vertical = Space.XS),
                horizontalArrangement = Arrangement.spacedBy(Space.S),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                ChatPill("Guardados", Icons.Outlined.BookmarkBorder) { openChat(ChatRoutes.SAVED) }
                ChatPill("En mensajes", Icons.Outlined.Search) { openChat(ChatRoutes.SEARCH) }
            }
            dndLabel(dndUntil)?.let { label ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = Space.L, vertical = Space.XS)
                        .background(ArtaColors.GoldSoft, LocalArtaTokens.current.controlShape)
                        .padding(start = Space.M),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.Bedtime, null, tint = ArtaColors.Gold, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(Space.S))
                    Text(label, color = ArtaColors.Gold, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                    TextButton(onClick = { setDnd(null) }) { Text("Desactivar", color = ArtaColors.Gold) }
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
                    visible.isEmpty() -> "empty"
                    else -> "list"
                }
                PhaseSwap(view) { phase ->
                    when (phase) {
                        "loading" -> ListSkeleton(9)
                        "error" -> ErrorState(error, onRetry = {
                            error = null
                            reloadTick++
                        })
                        "empty" -> EmptyState(
                            Icons.Outlined.Forum,
                            if (filtering) "Nada por aquí" else "Aún no hay conversaciones",
                            when {
                                query.isNotBlank() -> "Nada coincide con «$query»."
                                unreadOnly -> "Estás al día."
                                else -> "Toca el lápiz para escribirle a alguien o crear un canal."
                            },
                            Modifier.padding(top = Space.XL),
                        )
                        else -> LazyColumn(
                            Modifier.fillMaxSize().fadingEdges(listState, start = 16.dp, end = 28.dp),
                            state = listState,
                            contentPadding = PaddingValues(bottom = 24.dp),
                        ) {
                            error?.let { msg ->
                                item {
                                    Row(Modifier.fillMaxWidth().padding(start = Space.L), verticalAlignment = Alignment.CenterVertically) {
                                        Text(msg, color = ArtaColors.Danger, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                                        TextButton(onClick = { reloadTick++ }) { Text("Reintentar", color = ArtaColors.Gold) }
                                    }
                                }
                            }
                            Section.entries.forEach { section ->
                                val rows = grouped[section].orEmpty()
                                if (rows.isEmpty()) return@forEach
                                val open = true
                                item(key = "h-" + section.key) {
                                    SectionHeader(
                                        title = section.title,
                                        onAdd = if (section == Section.Events) null else ({ openChat(ChatRoutes.NEW) }),
                                    )
                                }
                                if (open) {
                                    items(rows, key = { it.id }) { c ->
                                        ChannelRow(c, online = c.peer?.id in online, modifier = Modifier.animateItem()) { openChat(c.id) }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/** «Guardados» y la búsqueda en mensajes: píldoras blancas de 44 con ícono, como la web. */
@Composable
private fun ChatPill(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, onClick: () -> Unit) {
    Row(
        Modifier
            .clip(CircleShape)
            .background(ArtaColors.BgElev)
            .border(1.dp, ArtaColors.Line, CircleShape)
            .clickable(role = Role.Button, onClick = onClick)
            .heightIn(min = 44.dp)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, tint = ArtaColors.Text, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(label, color = ArtaColors.Text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
    }
}

/** «Canales», «Eventos», «Mensajes directos» en 15 y gris, con el + de la web donde se puede crear. */
@Composable
private fun SectionHeader(title: String, onAdd: (() -> Unit)?) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(start = Space.L, end = Space.XS, top = Space.M),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, color = ArtaColors.Muted, fontSize = 15.sp, modifier = Modifier.weight(1f).semantics { heading() })
        if (onAdd != null) {
            IconButton(onClick = onAdd) { Icon(Icons.Outlined.Add, "Nueva conversación en $title", tint = ArtaColors.Muted, modifier = Modifier.size(20.dp)) }
        }
    }
}

/**
 * Conversación de la lista como la web: cuadro de 32 con # (canal) o calendario (evento), cara gris
 * de iniciales en directos; nombre en 16, hora a la derecha, una línea de vista previa y el globo azul.
 */
@Composable
private fun ChannelRow(c: ChannelSummary, online: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val unread = c.unreadCount > 0
    val direct = c.kind == "DIRECT" || c.isGroupDm
    val isEvent = !direct && c.eventId != null
    val name = EventChannelName(c.name, isEvent = isEvent)
    Row(
        modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .heightIn(min = 56.dp)
            .padding(horizontal = Space.L, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        when {
            c.isGroupDm -> ConversationAvatar(c.name, c.kind, true, online = online, size = 40.dp)
            direct -> Box {
                // Foto de color por persona, como WhatsApp y la web (04-12-2026).
                Box(Modifier.size(40.dp).clip(CircleShape).background(personColor(c.name)), contentAlignment = Alignment.Center) {
                    Text(initialsOf(c.name), color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                }
                Box(
                    Modifier.align(Alignment.BottomEnd).size(10.dp).clip(CircleShape).background(ArtaColors.Bg).padding(2.dp)
                        .clip(CircleShape).then(if (online) Modifier.background(Color(0xFF34C759)) else Modifier.border(1.dp, ArtaColors.Muted, CircleShape)),
                )
            }
            // Canal en verde con #, evento en morado con calendario (los colores de módulo de la web, oscurecidos para 4.5:1).
            else -> Box(
                Modifier.size(40.dp).clip(RoundedCornerShape(10.dp)).background(if (isEvent) Color(0xFF6C3289) else if (c.postingRestricted) Color(0xFFC2510A) else Color(0xFF207B37)),
                contentAlignment = Alignment.Center,
            ) {
                if (isEvent) Icon(Icons.Outlined.CalendarToday, null, tint = Color.White, modifier = Modifier.size(18.dp))
                else if (c.postingRestricted) Icon(Icons.Outlined.Campaign, null, tint = Color.White, modifier = Modifier.size(20.dp))
                else Text("#", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            }
        }
        Spacer(Modifier.width(Space.M))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (c.kind == "PRIVATE" && !c.isGroupDm) Icon(Icons.Outlined.Lock, null, tint = ArtaColors.Muted, modifier = Modifier.padding(end = 4.dp).size(14.dp))
                if (c.postingRestricted) Icon(Icons.Outlined.Campaign, null, tint = ArtaColors.Muted, modifier = Modifier.padding(end = 4.dp).size(16.dp))
                Text(
                    name.title,
                    fontSize = 16.sp,
                    lineHeight = 22.sp,
                    fontWeight = if (unread && !c.muted) FontWeight.Bold else FontWeight.SemiBold,
                    color = if (c.muted && !unread) ArtaColors.Muted else ArtaColors.Text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Spacer(Modifier.width(Space.S))
                Text(
                    relativeTime(c.lastMessageAt),
                    color = ArtaColors.Muted,
                    fontSize = 13.sp,
                    style = LocalTextStyle.current.copy(fontFeatureSettings = TABULAR),
                    maxLines = 1,
                )
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    plainText(c.lastMessagePreview ?: c.topic ?: if (!c.isMember) "Toca para ver el canal" else ""),
                    color = ArtaColors.Muted,
                    fontSize = 15.sp,
                    lineHeight = 20.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (c.muted) Icon(Icons.AutoMirrored.Outlined.VolumeOff, "Silenciado", tint = ArtaColors.Muted, modifier = Modifier.size(16.dp))
                if (unread) {
                    Spacer(Modifier.width(Space.S))
                    Box(
                        Modifier.defaultMinSize(minWidth = 22.dp, minHeight = 20.dp).clip(CircleShape)
                            .background(if (c.muted) ArtaColors.Tertiary else Color(0xFF006AD6)).padding(horizontal = 6.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(if (c.unreadCount > 99) "99+" else "${c.unreadCount}", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, style = LocalTextStyle.current.copy(fontFeatureSettings = TABULAR))
                    }
                }
            }
        }
    }
}
