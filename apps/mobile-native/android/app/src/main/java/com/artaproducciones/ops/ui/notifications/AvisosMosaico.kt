package com.artaproducciones.ops.ui.notifications

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.NoticeKinds
import com.artaproducciones.ops.data.api.NotificationDto
import com.artaproducciones.ops.ui.theme.ArtaColors
import java.time.Instant
import java.util.Locale

/*
 * Avisos homologados con el panel web en el teléfono (notifications/page.tsx y NoticeRow): arriba, en
 * el mosaico de tinta, lo que espera tu decisión con su botón («Resolver», «Entregar», «Revisar»…);
 * abajo el historial por día en un mosaico blanco. Mismos tamaños (16/15/13) y palabras que la web.
 */

// En oscuro (Auditorio) la tinta sube a #2C2C2E: igual al fondo se perdía (revisión 05-12-2026).
private val NoticeInk: Color @androidx.compose.runtime.Composable get() = com.artaproducciones.ops.ui.theme.artaInk()
private val NoticeInkMuted = Color(0xFFB7B7BC)
private val NoticeInkLine = Color(0x29FFFFFF)
private val NoticeBlue = Color(0xFF006AD6)
private val NoticeGroup = Color(0xFF515154)

/** Cuántos caben en el mosaico de tinta antes de «Ver los N» (`INK_MAX` de la web). */
internal const val NOTICE_INK_MAX = 3

private val TASK_TO_DELIVER = setOf(
    "task.assigned", "task.reassigned", "task.rejected", "task.reopened", "task.due_soon", "task.overdue", "chat.ref.task",
)

private val ACTION_VERB = mapOf(
    "po.authorized" to "Pagar",
    "po.to_pay" to "Pagar",
    "advance.requested" to "Revisar",
    "advance.approved" to "Pagar",
    "checklist.assigned" to "Llenar",
    "checklist.signature_needed" to "Firmar",
)

/** `noticeAction` de la web: el verbo del siguiente paso; lo que solo informa no lleva botón. */
internal fun noticeVerb(n: NotificationDto): String? {
    if (n.readAt != null) return null
    val t = n.type.lowercase(Locale.ROOT)
    val link = n.linkUrl.orEmpty()
    val task = Regex("[?&]task=([^&#]+)").find(link) != null
    if (task && t in TASK_TO_DELIVER) return "Entregar"
    if (task && t == "task.submitted") return "Revisar"
    if (link.isNotEmpty()) ACTION_VERB[t]?.let { return it }
    if (link.isNotEmpty() && NoticeKinds.channelOf(t).key == "approvals" && !t.startsWith("campaign.") && !t.startsWith("convenios.")) return "Revisar"
    return null
}

/** «Lo que pasó en tus eventos…», «Marcar todo leído» y «Preferencias de avisos», como el encabezado web. */
@Composable
internal fun NoticesHeaderActions(sent: Boolean, canMarkAll: Boolean, onMarkAll: () -> Unit, onPrefs: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            if (sent) "Lo que mandaste y quién ya lo vio." else "Lo que pasó en tus eventos y lo que espera tu decisión.",
            color = ArtaColors.Muted,
            style = TextStyle(fontSize = 17.sp, lineHeight = 24.sp),
        )
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            if (canMarkAll) {
                Box(
                    Modifier
                        .clip(CircleShape)
                        .background(ArtaColors.BgElev)
                        .border(1.dp, ArtaColors.Line, CircleShape)
                        .clickable(role = Role.Button, onClick = onMarkAll)
                        .heightIn(min = 44.dp)
                        .padding(horizontal = 20.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("Marcar todo leído", color = ArtaColors.Text, style = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold))
                }
            }
            Box(
                Modifier
                    .clip(CircleShape)
                    .clickable(role = Role.Button, onClick = onPrefs)
                    .heightIn(min = 44.dp)
                    .padding(horizontal = 12.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text("Preferencias de avisos", color = ArtaColors.Muted, style = TextStyle(fontSize = 16.sp))
            }
        }
    }
}

/** El mosaico de tinta (`.nt-ink`): «3 esperan tu decisión» y hasta tres renglones con su botón. */
@Composable
internal fun NoticesInk(
    rows: List<NotificationDto>,
    total: Int,
    now: Instant,
    modifier: Modifier = Modifier,
    onOpen: (NotificationDto) -> Unit,
    onMarkRead: (NotificationDto) -> Unit,
    onSeeAll: () -> Unit,
) {
    Column(
        modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(NoticeInk)
            .padding(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("$total", color = Color.White, style = TextStyle(fontSize = 28.sp, lineHeight = 32.sp, fontWeight = FontWeight.SemiBold))
            Spacer(Modifier.width(10.dp))
            Text(
                if (total == 1) "espera tu decisión" else "esperan tu decisión",
                color = NoticeInkMuted,
                style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
                modifier = Modifier.semantics { heading() },
            )
        }
        if (rows.isEmpty()) {
            Text("Nada espera tu visto bueno ahora.", color = NoticeInkMuted, style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp), modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))
        }
        rows.forEach { n -> NoticeWebRow(n, now, onInk = true, onOpen = { onOpen(n) }, onMarkRead = { onMarkRead(n) }) }
        if (total > rows.size) {
            Box(
                Modifier
                    .clip(CircleShape)
                    .clickable(role = Role.Button, onClick = onSeeAll)
                    .heightIn(min = 44.dp)
                    .padding(horizontal = 8.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                Text("Ver los $total", color = Color.White, style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold))
            }
        }
    }
}

/** Un trozo del mosaico blanco del historial: el primero redondea arriba y el último abajo. */
internal fun noticeSliceShape(first: Boolean, last: Boolean): Shape =
    RoundedCornerShape(topStart = if (first) 14.dp else 0.dp, topEnd = if (first) 14.dp else 0.dp, bottomStart = if (last) 14.dp else 0.dp, bottomEnd = if (last) 14.dp else 0.dp)

@Composable
internal fun Modifier.noticeSlice(first: Boolean, last: Boolean): Modifier {
    val shape = noticeSliceShape(first, last)
    return this
        .padding(start = 16.dp, end = 16.dp, top = if (first) 6.dp else 0.dp, bottom = if (last) 6.dp else 0.dp)
        .clip(shape)
        .background(ArtaColors.BgElev)
        .padding(horizontal = 16.dp)
        .padding(top = if (first) 4.dp else 0.dp, bottom = if (last) 4.dp else 0.dp)
}

/** «Hoy», «Ayer», «Antes» (`.nt-group`). */
@Composable
internal fun NoticeGroupLabel(label: String, modifier: Modifier = Modifier) {
    Text(
        label,
        color = NoticeGroup,
        style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
        modifier = modifier.fillMaxWidth().padding(top = 12.dp, bottom = 4.dp).semantics { heading() },
    )
}

/**
 * El renglón de la web: círculo con el ícono del tema (lleno si espera algo de ti), punto y título,
 * cuerpo, «Tema · hace 3 h», y debajo el botón del siguiente paso con la palomita de leído.
 */
@Composable
internal fun NoticeWebRow(
    n: NotificationDto,
    now: Instant,
    onInk: Boolean,
    onOpen: () -> Unit,
    onMarkRead: () -> Unit,
    divider: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val unread = n.readAt == null
    val channel = NoticeKinds.channelOf(n.type)
    val action = NoticeKinds.needsAction(n.type)
    val verb = noticeVerb(n)
    val title = if (onInk) Color.White else ArtaColors.Text
    val body = if (onInk) NoticeInkMuted else ArtaColors.Muted
    val meta = if (onInk) NoticeInkMuted else ArtaColors.Muted
    Column(
        modifier
            .fillMaxWidth()
            .semantics { if (unread) customActions = listOf(CustomAccessibilityAction("Marcar como leído") { onMarkRead(); true }) },
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable(onClickLabel = "Abrir aviso", onClick = onOpen)
                .padding(vertical = 12.dp),
            verticalAlignment = Alignment.Top,
        ) {
            val circle = Modifier.padding(top = 1.dp).size(24.dp).clip(CircleShape)
            Box(
                when {
                    onInk -> circle.border(1.5.dp, Color.White, CircleShape)
                    action -> circle.background(NoticeBlue)
                    else -> circle.border(1.5.dp, ArtaColors.Tertiary, CircleShape)
                },
                contentAlignment = Alignment.Center,
            ) {
                Icon(channel.icon(), contentDescription = null, tint = if (onInk || action) Color.White else ArtaColors.Muted, modifier = Modifier.size(14.dp))
            }
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(verticalAlignment = Alignment.Top) {
                    if (unread) {
                        Box(Modifier.padding(top = 8.dp, end = 8.dp).size(7.dp).background(if (onInk) Color.White else NoticeBlue, CircleShape))
                    }
                    Text(n.title, color = title, style = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold), maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                n.body?.takeIf { it.isNotBlank() }?.let {
                    Text(it, color = body, style = TextStyle(fontSize = 15.sp, lineHeight = 21.sp), maxLines = 3, overflow = TextOverflow.Ellipsis)
                }
                Text("${channel.label} · ${NoticeKinds.age(n.createdAt, now)}", color = meta, style = TextStyle(fontSize = 13.sp, lineHeight = 18.sp), maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        if (verb != null || unread) {
            Row(Modifier.padding(start = 40.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (verb != null) {
                    Box(
                        Modifier
                            .clip(CircleShape)
                            .then(if (onInk) Modifier.background(Color.White) else Modifier.border(1.dp, ArtaColors.LineStrong, CircleShape))
                            .clickable(role = Role.Button, onClick = onOpen)
                            .heightIn(min = 44.dp)
                            .padding(horizontal = 18.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(verb, color = if (onInk) NoticeInk else ArtaColors.Text, style = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold))
                    }
                }
                if (unread) {
                    // Con texto (revisión 05-12-2026): la palomita sola no decía si aprobaba o marcaba leído.
                    Box(
                        Modifier
                            .clip(CircleShape)
                            .clickable(role = Role.Button, onClickLabel = "Marcar como leído", onClick = onMarkRead)
                            .heightIn(min = 44.dp)
                            .padding(horizontal = 12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("Leído", color = if (onInk) NoticeInkMuted else ArtaColors.Muted, style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Medium))
                    }
                }
            }
        }
        if (divider) HorizontalDivider(color = if (onInk) NoticeInkLine else ArtaColors.Line, thickness = 0.5.dp, modifier = Modifier.padding(start = 40.dp))
    }
}
