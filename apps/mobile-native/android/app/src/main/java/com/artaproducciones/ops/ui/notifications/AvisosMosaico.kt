package com.artaproducciones.ops.ui.notifications

import androidx.compose.foundation.background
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
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.data.NoticeKinds
import com.artaproducciones.ops.data.api.NotificationDto
import com.artaproducciones.ops.ui.DeepLink
import com.artaproducciones.ops.ui.more.moduleColor
import com.artaproducciones.ops.ui.theme.ArtaActionButton
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaIconTile
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.asText
import java.time.Instant
import java.util.Locale

/*
 * Revisión 05-12-2026 (maqueta de Android aprobada por Adam): cada aviso en tarjeta blanca (ya no una losa negra), con el
 * ícono del color de su módulo, título, detalle, tiempo y botones con verbo claro («Autorizar», «Aprobar», «Abrir tarea»,
 * «Pagar») en el color del módulo más «Ver». La misma forma de tarjeta en todos los filtros.
 */

private val TASK_TO_DELIVER = setOf(
    "task.assigned", "task.reassigned", "task.rejected", "task.reopened", "task.due_soon", "task.overdue", "chat.ref.task",
)

private val ACTION_VERB = mapOf(
    "po.requested" to "Autorizar",
    "po.updated" to "Autorizar",
    "po.authorized" to "Pagar",
    "po.to_pay" to "Pagar",
    "advance.requested" to "Aprobar",
    "advance.to_pay" to "Pagar",
    "advance.approved" to "Pagar",
    "checklist.assigned" to "Llenar",
    "checklist.signature_needed" to "Firmar",
)

/** `noticeAction` de la web con los verbos de la maqueta; lo que solo informa no lleva botón principal. */
internal fun noticeVerb(n: NotificationDto): String? {
    if (n.readAt != null) return null
    val t = n.type.lowercase(Locale.ROOT)
    val link = n.linkUrl.orEmpty()
    val task = Regex("[?&]task=([^&#]+)").find(link) != null
    if (task && t in TASK_TO_DELIVER) return "Abrir tarea"
    if (task && t == "task.submitted") return "Revisar"
    if (link.isNotEmpty()) ACTION_VERB[t]?.let { return it }
    if (link.isNotEmpty() && NoticeKinds.channelOf(t).key == "approvals" && !t.startsWith("campaign.") && !t.startsWith("convenios.")) return "Revisar"
    return null
}

/** Color del módulo al que pertenece el aviso: Órdenes, Finanzas, Tareas, Chat, Eventos, Carpetas… */
internal fun noticeTint(type: String?): Color {
    val t = type.orEmpty().lowercase(Locale.ROOT)
    return when {
        t.startsWith("po.") -> ModuleTint.Ordenes
        t.startsWith("advance.") || t.startsWith("finance.") || t.endsWith(".paid") -> ModuleTint.Finanzas
        t.startsWith("task.") || t == "chat.ref.task" -> ModuleTint.Tareas
        t.startsWith("chat.") -> ModuleTint.Chat
        t.startsWith("event.") || t.startsWith("ticketing.") || t.startsWith("checklist.") -> ModuleTint.Eventos
        t.startsWith("campaign.") || t.startsWith("convenios.") -> moduleColor("/campaigns")
        t.startsWith("document.") || t.startsWith("file.") || t.startsWith("folder.") || t.startsWith("slot.") -> ModuleTint.Carpetas
        else -> ModuleTint.Inicio
    }
}

private fun noticeIcon(n: NotificationDto): ImageVector = when {
    NoticeKinds.isSeenReceipt(n.type) -> Icons.Outlined.Visibility
    n.type.lowercase(Locale.ROOT).startsWith("po.") -> Icons.Outlined.Description
    else -> NoticeKinds.channelOf(n.type).icon()
}

/**
 * La tarjeta blanca de un grupo de avisos hecha de rebanadas: la primera redondea arriba y la última abajo. Cada aviso
 * sigue siendo su propio renglón de la lista (así se reporta como visto el que está a la vista).
 */
@Composable
internal fun Modifier.noticeCardSlice(first: Boolean, last: Boolean): Modifier {
    val r = 16.dp
    val shape = RoundedCornerShape(topStart = if (first) r else 0.dp, topEnd = if (first) r else 0.dp, bottomStart = if (last) r else 0.dp, bottomEnd = if (last) r else 0.dp)
    return this.padding(horizontal = 16.dp).clip(shape).background(LocalArtaTokens.current.surface)
}

/**
 * Un aviso en la tarjeta de la maqueta: ícono de color (30), título, detalle y tiempo; debajo el verbo en el color del
 * módulo, «Ver» (si lleva a otro lado que el verbo) y «Leído» para quitarlo de lo pendiente.
 * [onSee]: null si «Ver» llevaría al mismo lugar que el verbo.
 */
@Composable
internal fun NoticeCard(
    n: NotificationDto,
    now: Instant,
    onOpen: () -> Unit,
    onSee: (() -> Unit)?,
    onMarkRead: () -> Unit,
    divider: Boolean,
    modifier: Modifier = Modifier,
) {
    val t = LocalArtaTokens.current
    val unread = n.readAt == null
    val verb = noticeVerb(n)
    val tint = noticeTint(n.type)
    Column(
        modifier.semantics { if (unread) customActions = listOf(CustomAccessibilityAction("Marcar como leído") { onMarkRead(); true }) },
    ) {
        if (divider) HorizontalDivider(color = t.line, modifier = Modifier.padding(horizontal = 16.dp))
        Row(
            Modifier
                .fillMaxWidth()
                .clickable(onClickLabel = "Abrir aviso", onClick = onOpen)
                .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = if (verb != null || unread) 4.dp else 12.dp),
            verticalAlignment = Alignment.Top,
        ) {
            ArtaIconTile(noticeIcon(n), tint, size = 30.dp, corner = 8.dp, iconSize = 17.dp)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(verticalAlignment = Alignment.Top) {
                    Text(
                        n.title,
                        color = ArtaColors.Text,
                        style = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = if (unread) FontWeight.SemiBold else FontWeight.Medium),
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (unread) {
                        Box(Modifier.padding(start = 8.dp, top = 6.dp).size(8.dp).background(tint.asText(), CircleShape))
                    }
                }
                n.body?.takeIf { it.isNotBlank() }?.let {
                    Text(it, color = t.secondary, style = TextStyle(fontSize = 13.5.sp, lineHeight = 19.sp), maxLines = 3, overflow = TextOverflow.Ellipsis)
                }
                Text(
                    NoticeKinds.age(n.createdAt, now),
                    color = t.tertiary,
                    style = TextStyle(fontSize = 12.5.sp, lineHeight = 16.sp),
                    maxLines = 1,
                    modifier = Modifier.padding(top = 2.dp),
                )
            }
        }
        if (verb != null || unread) {
            Row(
                Modifier.padding(start = 58.dp, end = 16.dp, top = 4.dp, bottom = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (verb != null) {
                    ArtaActionButton(verb, onClick = onOpen, color = tint)
                    if (onSee != null) ArtaActionButton("Ver", onClick = onSee)
                }
                if (unread) {
                    // Con texto (revisión 05-12-2026): la palomita sola no decía si aprobaba o marcaba leído.
                    Box(
                        Modifier
                            .heightIn(min = 40.dp)
                            .clip(CircleShape)
                            .clickable(role = Role.Button, onClickLabel = "Marcar como leído", onClick = onMarkRead)
                            .padding(horizontal = 12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("Leído", color = t.secondary, style = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium))
                    }
                }
            }
        }
    }
}

/** Si «Ver» lleva a otro lugar que el verbo (la OC en su página web y no en Aprobaciones), la liga de «Ver»; si no, null. */
internal fun noticeSeeLink(n: NotificationDto): DeepLink? {
    val doLink = DeepLink.from(null, null, n.linkUrl, type = n.type)
    val seeLink = DeepLink.from(null, null, n.linkUrl, type = null)
    return seeLink?.takeIf { it != doLink }
}
