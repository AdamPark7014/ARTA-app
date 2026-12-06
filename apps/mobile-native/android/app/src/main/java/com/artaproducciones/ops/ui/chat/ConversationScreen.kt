package com.artaproducciones.ops.ui.chat

import com.artaproducciones.ops.ui.common.artaNow
import com.artaproducciones.ops.ui.theme.ConceptIcon
import android.Manifest
import android.app.Application
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.automirrored.outlined.Reply
import androidx.compose.material.icons.automirrored.outlined.VolumeOff
import androidx.compose.material.icons.outlined.AddReaction
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.Bookmark
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.BookmarkRemove
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Done
import androidx.compose.material.icons.outlined.DoneAll
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.EmojiEmotions
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.ui.semantics.Role
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import coil.compose.AsyncImage
import com.artaproducciones.ops.data.ChatRefs
import com.artaproducciones.ops.data.api.ChannelMember
import com.artaproducciones.ops.data.api.ChatAttachment
import com.artaproducciones.ops.data.api.ChatMessage
import com.artaproducciones.ops.data.api.ChatReaction
import com.artaproducciones.ops.data.api.ChatRefDto
import com.artaproducciones.ops.data.api.ChatReplyRef
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.data.realtime.ChatBlocks
import com.artaproducciones.ops.data.realtime.withoutBlocked
import com.artaproducciones.ops.ui.common.Avatar
import com.artaproducciones.ops.ui.common.dayKey
import com.artaproducciones.ops.ui.common.dayLabel
import com.artaproducciones.ops.ui.common.mentionToken
import com.artaproducciones.ops.ui.common.messageTime
import com.artaproducciones.ops.ui.common.parseInstant
import com.artaproducciones.ops.ui.common.plainText
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.asText
import com.artaproducciones.ops.ui.theme.chatTealText
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.ModuleTint
import com.artaproducciones.ops.ui.theme.solid
import com.artaproducciones.ops.ui.common.PersonTones
import com.artaproducciones.ops.ui.common.assignPersonTones
import com.artaproducciones.ops.ui.common.personColor
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.TABULAR
import com.artaproducciones.ops.ui.theme.TextButton
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant
import java.util.Locale
import kotlin.math.roundToInt

private const val GROUP_WINDOW_MS = 5 * 60 * 1000L

/** Personas en el selector del `@` cuando también hay referencias (los mismos topes de la web). */
private const val MENTION_PEOPLE_IDLE = 3
private const val MENTION_PEOPLE_WITH_REFS = 5

/**
 * Subrutas del chat. La pestaña de chats y la conversación solo reciben `openChat`,
 * que navega a `chat/<arg>`; estas rutas literales ganan a `chat/{channelId}`.
 */
object ChatRoutes {
    const val SEARCH = "buscar"

    /** La búsqueda en mensajes con lo que ya se escribió en el buscador de la lista (revisión 05-12-2026). */
    fun search(query: String) = "$SEARCH?q=" + android.net.Uri.encode(query.take(100))
    const val SAVED = "guardados"
    const val NEW = "nueva"
    fun info(channelId: String) = "$channelId/info"
    fun message(channelId: String, messageId: String) = "$channelId?msg=$messageId"
}

private enum class Ticks { None, Pending, Failed, Sent, ReadSome, ReadAll }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ConversationScreen(
    channelId: String,
    parentId: String?,
    focusMessageId: String?,
    onBack: () -> Unit,
    openThread: (String) -> Unit,
    openChat: (String) -> Unit,
    /** Ruta del panel (`href` de una referencia): la traduce el enrutador de ligas de los avisos. */
    openLink: (String) -> Unit,
) {
    val context = LocalContext.current
    val app = context.applicationContext as Application
    val vm: ConversationViewModel = viewModel(
        key = "conv:$channelId:${parentId.orEmpty()}",
        factory = viewModelFactory { initializer { ConversationViewModel(app, channelId, parentId, focusMessageId) } },
    )
    val state by vm.state.collectAsState()
    val online by ChatPresence.online.collectAsState()
    LaunchedEffect(Unit) { ChatPresence.ensureStarted() }
    val snackbar = remember { SnackbarHostState() }
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    val maxBubble = (LocalConfiguration.current.screenWidthDp * 0.78f).dp

    val draftKey = remember { ChatDrafts.key(channelId, parentId) }
    val mentions = remember { mutableStateMapOf<String, String>() }
    // Lo elegido en el selector del `@`; al enviar viajan las que sigan escritas en el texto.
    val pickedRefs = remember {
        mutableStateMapOf<String, ChatRefDto>().apply { ChatDrafts.refs(context, draftKey).forEach { put(it.key, it) } }
    }
    fun bodyOf(text: String) = ChatRefs.protectingLabels(text, pickedRefs.values.map { it.label }) { resolveMentions(it, mentions) }
    var draft by remember {
        val text = plainTextKeepingMentions(ChatDrafts.get(context, draftKey), mentions)
        mutableStateOf(TextFieldValue(text, TextRange(text.length)))
    }
    var editing by remember { mutableStateOf<ChatMessage?>(null) }
    var replyTo by remember { mutableStateOf<ChatMessage?>(null) }
    var actionsFor by remember { mutableStateOf<ChatMessage?>(null) }
    var tappedId by remember { mutableStateOf<String?>(null) }
    var reactPickerFor by remember { mutableStateOf<ChatMessage?>(null) }
    var composerEmoji by remember { mutableStateOf(false) }
    var whoReacted by remember { mutableStateOf<ChatMessage?>(null) }
    var gallery by remember { mutableStateOf<Pair<List<ChatAttachment>, Int>?>(null) }
    var videoViewer by remember { mutableStateOf<ChatAttachment?>(null) }
    var menuOpen by remember { mutableStateOf(false) }
    var pinsOpen by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf<ChatMessage?>(null) }
    var reportFor by remember { mutableStateOf<ChatMessage?>(null) }
    var confirmBlock by remember { mutableStateOf<BlockTarget?>(null) }
    var taskFrom by remember { mutableStateOf<ChatMessage?>(null) }
    var deliverRef by remember { mutableStateOf<ChatRefDto?>(null) }
    val focusRequester = remember { FocusRequester() }

    // Personas que bloqueé: sus mensajes no se pintan aunque ya estuvieran cargados.
    val blockedUsers by ChatBlocks.users.collectAsState()
    val blockedIds = remember(blockedUsers) { blockedUsers.mapTo(HashSet()) { it.id } }
    val messages = remember(state.messages, blockedIds) { state.messages.withoutBlocked(blockedIds) }
    // La lista de chats dice «Tú:» o «Nombre:» en la vista previa: se aprende de lo último que se vio aquí.
    val lastRoot = messages.lastOrNull { it.parentId == null && it.kind != "SYSTEM" && !it.deleted && !it.pending && !it.failed }
    LaunchedEffect(lastRoot?.id) { lastRoot?.let(ChatLastSenders::record) }

    // Borrador por conversación: se guarda al escribir (con pausa) y al salir.
    LaunchedEffect(draft.text, editing) {
        if (editing != null) return@LaunchedEffect
        delay(400)
        ChatDrafts.put(context, draftKey, bodyOf(draft.text))
        ChatDrafts.putRefs(context, draftKey, ChatRefs.inText(draft.text, pickedRefs.values))
    }
    val latestDraft by rememberUpdatedState(draft.text)
    val latestEditing by rememberUpdatedState(editing)
    DisposableEffect(Unit) {
        onDispose {
            if (latestEditing == null) {
                ChatDrafts.put(context, draftKey, bodyOf(latestDraft))
                ChatDrafts.putRefs(context, draftKey, ChatRefs.inText(latestDraft, pickedRefs.values))
            }
        }
    }

    // El `@` bajo el cursor; lo que ya se eligió no se vuelve a sugerir («@Luces hola»).
    val mentionQ = remember(draft.text, draft.selection, mentions.size, pickedRefs.size) {
        mentionQuery(draft)?.takeUnless { ChatRefs.alreadyWritten(it, mentions.keys + pickedRefs.values.map { r -> r.label }) }
    }
    var refResults by remember { mutableStateOf<List<ChatRefDto>>(emptyList()) }
    LaunchedEffect(mentionQ) {
        val q = mentionQ
        if (q == null) {
            refResults = emptyList()
            return@LaunchedEffect
        }
        delay(180)
        refResults = vm.searchRefs(q.trim())
    }

    // Visible = pantalla al frente: marca leído y calla los pushes de esta conversación.
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle) {
        val obs = LifecycleEventObserver { _, e ->
            when (e) {
                Lifecycle.Event.ON_RESUME -> vm.onVisible(true)
                Lifecycle.Event.ON_PAUSE -> vm.onVisible(false)
                else -> Unit
            }
        }
        lifecycle.addObserver(obs)
        if (lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) vm.onVisible(true)
        onDispose {
            lifecycle.removeObserver(obs)
            vm.onVisible(false)
        }
    }

    LaunchedEffect(state.error) {
        state.error?.let {
            snackbar.showSnackbar(it)
            vm.clearError()
        }
    }

    var attachOpen by remember { mutableStateOf(false) }
    val recorder = remember { VoiceRecorder(context) }
    var recording by remember { mutableStateOf(false) }
    // Sobrevive a que Android mate la app mientras la cámara está abierta.
    var captureUri by rememberSaveable { mutableStateOf<String?>(null) }
    DisposableEffect(Unit) {
        onDispose {
            recorder.cancel()
            ChatAudio.stop()
        }
    }

    fun clearComposer() {
        draft = TextFieldValue("")
        mentions.clear()
        pickedRefs.clear()
        replyTo = null
    }

    fun sendUris(uris: List<Uri>) {
        if (uris.isEmpty()) return
        vm.sendFiles(uris, bodyOf(draft.text), replyTo, ChatRefs.inText(draft.text, pickedRefs.values))
        clearComposer()
    }

    /** Toque en un chip o una tarjeta: lo que no tiene liga no hace nada. */
    fun openRef(r: ChatRefDto) {
        r.href?.takeIf { it.isNotBlank() }?.let(openLink)
    }

    fun runRefAction(r: ChatRefDto, action: String) {
        if (action == ChatRefs.ACTION_DELIVER) {
            deliverRef = r
            return
        }
        scope.launch {
            vm.refAction(r, action)
                .onSuccess {
                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    snackbar.showSnackbar(it)
                }
                .onFailure { snackbar.showSnackbar(it.userMessage()) }
        }
    }

    val cameraLauncher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        captureUri?.let { if (ok) sendUris(listOf(Uri.parse(it))) }
        captureUri = null
    }
    val videoLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CaptureVideo()) { ok ->
        captureUri?.let { if (ok) sendUris(listOf(Uri.parse(it))) }
        captureUri = null
    }
    val galleryLauncher = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(10)) { sendUris(it) }
    val documentLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { sendUris(it) }

    fun startRecording() {
        try {
            ChatAudio.stop()
            recorder.start()
            recording = true
        } catch (e: Exception) {
            Toast.makeText(context, "No se pudo usar el micrófono", Toast.LENGTH_LONG).show()
        }
    }
    val micPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) startRecording()
        else Toast.makeText(context, "Activa el micrófono en Ajustes para mandar notas de voz", Toast.LENGTH_LONG).show()
    }

    fun onAttachSource(source: AttachSource) {
        attachOpen = false
        try {
            when (source) {
                AttachSource.Camera -> ChatMedia.captureUri(context, "jpg").also { captureUri = it.toString(); cameraLauncher.launch(it) }
                AttachSource.Video -> ChatMedia.captureUri(context, "mp4").also { captureUri = it.toString(); videoLauncher.launch(it) }
                AttachSource.Gallery -> galleryLauncher.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))
                AttachSource.Document -> documentLauncher.launch(arrayOf("*/*"))
            }
        } catch (_: android.content.ActivityNotFoundException) {
            captureUri = null
            Toast.makeText(context, "No hay una app para esto en el teléfono", Toast.LENGTH_LONG).show()
        }
    }

    fun onMic() {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) startRecording()
        else micPermission.launch(Manifest.permission.RECORD_AUDIO)
    }

    fun startReply(m: ChatMessage) {
        editing = null
        replyTo = m
        tappedId = null
        focusRequester.runCatching { requestFocus() }
    }

    fun react(m: ChatMessage, emoji: String) {
        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        vm.react(m, emoji)
    }

    fun openAttachment(a: ChatAttachment) {
        when {
            a.isImage -> {
                val images = messages.mapNotNull { it.attachment?.takeIf { att -> att.isImage && !it.deleted } }
                gallery = images to images.indexOfFirst { it.url == a.url }.coerceAtLeast(0)
            }
            a.isVideo -> videoViewer = a
            else -> scope.launch {
                runCatching { openAttachment(context, a) }
                    .onFailure { Toast.makeText(context, it.userMessage(), Toast.LENGTH_LONG).show() }
            }
        }
    }

    // Lista invertida: índice 0 = mensaje más nuevo, así el teclado y lo nuevo quedan abajo.
    val rows = remember(messages, state.firstUnreadId) { buildRows(messages, parentId, state.firstUnreadId) }
    // Un color por persona que no se repite entre quienes escriben aquí (R6, defecto 10).
    val localTones = remember(messages) { assignPersonTones(messages.map { it.author.id to it.author.fullName }) }
    // R9 (defecto 10): el color del directorio (el mismo de la lista, el perfil y el equipo) gana sobre el reparto local del hilo.
    val tones = localTones.mapValues { (id, tone) -> PersonTones.forId(id) ?: tone }
    val newest = messages.lastOrNull()
    var unseen by remember { mutableIntStateOf(0) }
    var positioned by rememberSaveable { mutableStateOf(false) }
    val atBottom by remember { derivedStateOf { listState.firstVisibleItemIndex <= 1 } }

    LaunchedEffect(newest?.id) {
        val n = newest ?: return@LaunchedEffect
        if (state.focusMessageId != null) return@LaunchedEffect
        if (listState.firstVisibleItemIndex <= 2 || n.author.id == vm.myId) {
            listState.animateScrollToItem(0)
            unseen = 0
        } else if (positioned) {
            unseen++
        }
    }
    LaunchedEffect(atBottom) {
        if (atBottom) {
            unseen = 0
            vm.loadNewer()
        }
    }
    // Al abrir con muchos no leídos, el separador «Mensajes nuevos» queda arriba, como en Slack.
    LaunchedEffect(state.loading, rows.size) {
        if (positioned || state.loading || rows.isEmpty()) return@LaunchedEffect
        positioned = true
        if (state.focusMessageId != null) return@LaunchedEffect
        val idx = rows.indexOfFirst { it is ListRow.Unread }
        if (idx > 6) {
            listState.scrollToItem(idx)
            listState.scrollBy(-listState.layoutInfo.viewportSize.height * 0.7f)
        }
    }
    LaunchedEffect(state.focusMessageId, rows.size) {
        val focus = state.focusMessageId ?: return@LaunchedEffect
        val idx = rows.indexOfFirst { it is ListRow.Message && it.message.id == focus }
        if (idx >= 0) {
            listState.scrollToItem(idx)
            listState.scrollBy(-listState.layoutInfo.viewportSize.height * 0.35f)
            vm.clearFocus()
        }
    }
    // derivedStateOf: el desplazamiento cambia en cada cuadro; solo recompone cuando nearTop cambia de valor.
    val nearTop by remember(rows) {
        derivedStateOf { listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index?.let { it >= rows.size - 5 } == true }
    }
    LaunchedEffect(nearTop, rows.size) { if (nearTop && rows.isNotEmpty()) vm.loadOlder() }

    val channel = state.channel
    val isDirect = channel?.kind == "DIRECT"
    val isGroupDm = channel?.isGroupDm == true
    val peerOnline = channel?.peer?.id?.let { it in online } == true
    // Canal de evento: el evento de título y el artista de subtítulo (como iOS), no un título cortado.
    val channelName = channel?.let { EventChannelName(it.name, isEvent = !isDirect && !isGroupDm && it.eventId != null) }
    val title = when {
        parentId != null -> "Hilo"
        channel == null -> ""
        isDirect || isGroupDm -> channel.name
        // Revisión 05-12-2026 (maqueta): el chat del evento lleva su ícono de calendario y el nombre sin «#».
        channel.eventId != null -> channelName?.title ?: channel.name
        else -> "#${channelName?.title ?: channel.name}"
    }
    val subtitle = when {
        state.typing.isNotEmpty() -> typingText(state.typing)
        parentId != null && channel != null -> if (isDirect || isGroupDm) channel.name else "#${channelName?.title ?: channel.name}"
        isDirect -> if (peerOnline) "en línea" else channel?.peer?.title.orEmpty()
        isGroupDm -> "${channel?.memberCount ?: 0} personas"
        channelName?.context != null -> listOfNotNull(channelName.context, channel?.memberCount?.takeIf { it > 0 }?.let { "$it personas" }).joinToString(" · ")
        channel != null -> channel.topic?.takeIf { it.isNotBlank() } ?: "${channel.memberCount} miembros"
        else -> ""
    }
    // El texto de ayuda del composer solo si cabe completo; si no, uno corto (nunca «Mensaje en #Trío Luna de Pla…»).
    val fontScale = LocalDensity.current.fontScale
    val composerHint = when {
        parentId != null -> "Responder en el hilo"
        channel == null -> "Mensaje"
        isDirect -> "Mensaje para ${channel.name.trim().substringBefore(' ')}"
        isGroupDm -> "Mensaje al grupo"
        else -> "Mensaje en #${channelName?.title ?: channel.name}"
    }.let { hint -> if (hint.length <= (24 / fontScale).toInt()) hint else if ("Escribe un mensaje".length <= (24 / fontScale).toInt()) "Escribe un mensaje" else "Mensaje" }
    val lastMineId = messages.lastOrNull { it.author.id == vm.myId && !it.pending && !it.failed && !it.deleted }?.id
    fun openInfo() {
        if (parentId == null && channel != null) openChat(ChatRoutes.info(channelId))
    }

    // Hilo cuya raíz es de alguien que bloqueé: sin raíz no hay hilo, se vuelve al canal.
    val threadRootAuthor = if (parentId != null) state.messages.firstOrNull { it.id == parentId }?.author?.id else null
    LaunchedEffect(threadRootAuthor, blockedIds) {
        if (threadRootAuthor != null && threadRootAuthor in blockedIds) onBack()
    }

    fun block(target: BlockTarget) {
        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
        scope.launch {
            vm.block(target.id, target.name)
                .onSuccess { snackbar.showSnackbar(ModerationText.blocked(target.name)) }
                .onFailure { snackbar.showSnackbar(it.userMessage()) }
        }
    }

    fun unblock(target: BlockTarget) {
        scope.launch {
            vm.unblock(target.id)
                .onSuccess { snackbar.showSnackbar(ModerationText.unblocked(target.name)) }
                .onFailure { snackbar.showSnackbar(it.userMessage()) }
        }
    }

    Scaffold(
        containerColor = Color.Transparent,
        // Sin márgenes del sistema abajo: el composer pinta su fondo hasta el borde y libra la
        // barra de navegación por dentro (si no, quedaba una franja del fondo bajo el composer).
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(containerColor = ArtaColors.Bg),
                navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Atrás") } },
                title = {
                    Row(
                        Modifier.clip(RoundedCornerShape(Space.S)).clickable(enabled = parentId == null && channel != null) { openInfo() },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (channel != null && parentId == null) {
                            // Ícono del canal como en la lista (maqueta): calendario morado, «#» verde azulado, megáfono o foto.
                            ChannelIcon(
                                name = channel.name,
                                kind = channel.kind,
                                isGroupDm = isGroupDm,
                                hasEvent = !isDirect && !isGroupDm && channel.eventId != null,
                                restricted = channel.postingRestricted,
                                online = peerOnline,
                                size = 40.dp,
                            )
                            Spacer(Modifier.width(Space.M))
                        }
                        Column {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                // Hasta dos renglones (con el subtítulo cabe en la barra) antes de cortar.
                                Text(
                                    title,
                                    maxLines = if (subtitle.isNotBlank()) 1 else 2,
                                    overflow = TextOverflow.Ellipsis,
                                    style = MaterialTheme.typography.titleMedium.copy(fontSize = 16.sp, lineHeight = 20.sp),
                                    fontWeight = FontWeight.Medium,
                                    modifier = Modifier.weight(1f, fill = false),
                                )
                                if (channel?.muted == true) {
                                    Icon(
                                        Icons.AutoMirrored.Outlined.VolumeOff,
                                        "Silenciado",
                                        tint = ArtaColors.Muted,
                                        modifier = Modifier.padding(start = Space.XS).size(16.dp),
                                    )
                                }
                            }
                            if (subtitle.isNotBlank()) {
                                Text(
                                    subtitle,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = when {
                                        state.typing.isNotEmpty() -> ArtaColors.Gold
                                        isDirect && peerOnline -> ArtaColors.Ok
                                        else -> ArtaColors.Muted
                                    },
                                )
                            }
                        }
                    }
                },
                actions = {
                    if (parentId == null && channel != null) {
                        IconButton(onClick = { menuOpen = true }) { Icon(Icons.Outlined.MoreVert, "Opciones") }
                        DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                            DropdownMenuItem(
                                text = { Text("Información") },
                                leadingIcon = { Icon(Icons.Outlined.Info, null) },
                                onClick = { menuOpen = false; openInfo() },
                            )
                            DropdownMenuItem(
                                text = { Text("Mensajes fijados") },
                                leadingIcon = { Icon(Icons.Outlined.PushPin, null) },
                                onClick = { menuOpen = false; pinsOpen = true },
                            )
                            HorizontalDivider(color = ArtaColors.Line)
                            if (channel.muted) {
                                DropdownMenuItem(text = { Text("Quitar silencio") }, onClick = { menuOpen = false; vm.mute(false, null) })
                            } else {
                                DropdownMenuItem(text = { Text("Silenciar 8 horas") }, onClick = { menuOpen = false; vm.mute(true, 8) })
                                DropdownMenuItem(text = { Text("Silenciar 1 semana") }, onClick = { menuOpen = false; vm.mute(true, 24 * 7) })
                                DropdownMenuItem(text = { Text("Silenciar siempre") }, onClick = { menuOpen = false; vm.mute(true, null) })
                            }
                            // Directo uno a uno: bloquear o desbloquear a la otra persona.
                            val peer = channel.peer
                            if (isDirect && !isGroupDm && peer != null && peer.id.isNotBlank() && peer.id != vm.myId) {
                                val target = BlockTarget(peer.id, peer.fullName.ifBlank { channel.name })
                                HorizontalDivider(color = ArtaColors.Line)
                                if (peer.id in blockedIds) {
                                    DropdownMenuItem(
                                        text = { Text(ModerationText.UNBLOCK) },
                                        leadingIcon = { Icon(Icons.Outlined.Block, null) },
                                        onClick = { menuOpen = false; unblock(target) },
                                    )
                                } else {
                                    DropdownMenuItem(
                                        text = { Text(ModerationText.BLOCK, color = ArtaColors.Danger) },
                                        leadingIcon = { Icon(Icons.Outlined.Block, null, tint = ArtaColors.Danger) },
                                        onClick = { menuOpen = false; confirmBlock = target },
                                    )
                                }
                            }
                        }
                    }
                },
            )
        },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).imePadding()) {
            Box(Modifier.weight(1f).background(if (LocalArtaTokens.current.isDark) Color.Transparent else Color(0xFFEFEAE2))) {
                when {
                    state.loading && messages.isEmpty() -> ConversationSkeleton()
                    state.loadError != null && messages.isEmpty() ->
                        ErrorState(state.loadError, onRetry = vm::retry, modifier = Modifier.align(Alignment.Center))
                    messages.isEmpty() -> EmptyState(
                        Icons.Outlined.ChatBubbleOutline,
                        title = if (parentId != null) "Sin respuestas todavía" else "Aún no hay mensajes",
                        subtitle = when {
                            parentId != null -> "Responde para empezar el hilo."
                            isDirect -> "Escríbele a ${channel?.name.orEmpty()} para empezar la conversación."
                            else -> "Sé la primera persona en escribir aquí."
                        },
                        modifier = Modifier.align(Alignment.Center),
                    )
                    else -> LazyColumn(
                        state = listState,
                        reverseLayout = true,
                        modifier = Modifier.fillMaxSize(),
                        // R7 (defecto 13): 16 dp a cada lado (antes 8: las burbujas propias llegaban a 8 dp del borde y las ajenas
                        // empezaban a 16) y 8 dp arriba, para que la píldora del día no se esconda bajo la barra.
                        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = Space.S),
                    ) {
                        if (state.loadingNewer) {
                            item(key = "newer") { LoadingRow() }
                        }
                        items(rows, key = { it.key }) { row ->
                            when (row) {
                                is ListRow.Day -> DaySeparator(row.label)
                                is ListRow.Unread -> UnreadDivider()
                                is ListRow.ThreadHeader -> ThreadHeader(row.count)
                                is ListRow.Message -> {
                                    val m = row.message
                                    val mine = m.author.id == vm.myId
                                    val receipt = if (mine && parentId == null && !m.pending && !m.failed) vm.readReceipt(m) else null
                                    val ticks = when {
                                        !mine -> Ticks.None
                                        m.failed -> Ticks.Failed
                                        m.pending -> Ticks.Pending
                                        receipt == null || receipt.others == 0 || receipt.readers == 0 -> Ticks.Sent
                                        receipt.readers >= receipt.others -> Ticks.ReadAll
                                        else -> Ticks.ReadSome
                                    }
                                    val receiptLabel = if (m.id == lastMineId && receipt != null && receipt.readers > 0) {
                                        when {
                                            isDirect -> "Visto"
                                            receipt.readers >= receipt.others && receipt.others > 1 -> "Visto por todos"
                                            else -> "Visto por ${receipt.readers}"
                                        }
                                    } else null
                                    MessageBubble(
                                        m = m,
                                        mine = mine,
                                        showAuthor = row.showAuthor && !isDirect,
                                        authorTone = tones[m.author.id],
                                        ticks = ticks,
                                        receiptLabel = receiptLabel,
                                        myId = vm.myId,
                                        inThread = parentId != null,
                                        highlighted = state.highlightId == m.id,
                                        showActions = tappedId == m.id,
                                        maxWidth = maxBubble,
                                        onTap = { tappedId = if (tappedId == m.id) null else m.id },
                                        onLongPress = {
                                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                            tappedId = null
                                            actionsFor = m
                                        },
                                        onReply = { startReply(m) },
                                        onReact = { emoji -> react(m, emoji) },
                                        onMoreReactions = { tappedId = null; reactPickerFor = m },
                                        onMoreActions = { tappedId = null; actionsFor = m },
                                        onWhoReacted = {
                                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                            whoReacted = m
                                        },
                                        onOpenThread = { openThread(m.id) },
                                        onOpenAttachment = ::openAttachment,
                                        onJumpTo = vm::jumpTo,
                                        onRetry = { vm.retry(m) },
                                        onDiscard = { vm.discard(m) },
                                        refs = remember(m.refs, state.refCards) { ChatRefs.view(m.refs, state.refCards) },
                                        refBusy = state.refBusy,
                                        onOpenRef = ::openRef,
                                        onRefAction = ::runRefAction,
                                    )
                                }
                            }
                        }
                        if (state.loadingOlder) {
                            item(key = "older") { LoadingRow() }
                        }
                    }
                }
                // Píldora flotante con el día de lo de arriba mientras su separador no se ve (como WhatsApp).
                val rowIndexByKey = remember(rows) { rows.withIndex().associate { it.value.key to it.index } }
                val rowIsDay = remember(rows) { rows.map { it is ListRow.Day } }
                val floatingDay by remember(rows) {
                    derivedStateOf {
                        val info = listState.layoutInfo
                        val seen = info.visibleItemsInfo.mapNotNull { item ->
                            val idx = rowIndexByKey[item.key] ?: return@mapNotNull null
                            // Un separador cortado por un borde (de él solo asoma el aire, la píldora no se ve) no cuenta como visible:
                            // la píldora flotante lo repite. Las posiciones y el viewport comparten ejes aunque la lista vaya al revés.
                            val whole = item.offset >= info.viewportStartOffset && item.offset + item.size <= info.viewportEndOffset
                            if (rowIsDay[idx] && !whole) null else idx
                        }
                        hiddenDaySeparator(rowIsDay, seen)?.let { (rows[it] as ListRow.Day).label }
                    }
                }
                // R8b (defecto 5): como en WhatsApp, la píldora del día flota solo mientras la lista se mueve y 1.5 s después; con la
                // lista quieta se montaba sobre la primera burbuja que asoma bajo la barra (9 dp de choque en la captura 18).
                val scrolling by remember { derivedStateOf { listState.isScrollInProgress } }
                var recentlyScrolled by remember { mutableStateOf(false) }
                LaunchedEffect(scrolling) {
                    if (scrolling) recentlyScrolled = true else { delay(1500); recentlyScrolled = false }
                }
                val pillAlpha by animateFloatAsState(if (recentlyScrolled) 1f else 0f, label = "dayPill")
                if (messages.isNotEmpty() && pillAlpha > 0f) floatingDay?.let { label ->
                    DayPill(label, Modifier.align(Alignment.TopCenter).padding(top = 8.dp).alpha(pillAlpha))
                }
                val pastThird by remember { derivedStateOf { listState.firstVisibleItemIndex > 3 } }
                val showJump = messages.isNotEmpty() && (pastThird || state.hasNewer)
                if (showJump) {
                    Surface(
                        color = ArtaColors.Surface2,
                        contentColor = if (unseen > 0) ArtaColors.Gold else ArtaColors.Text,
                        shape = LocalArtaTokens.current.controlShape,
                        shadowElevation = 6.dp,
                        border = BorderStroke(1.dp, ArtaColors.Line),
                        modifier = Modifier
                            .align(Alignment.BottomEnd)
                            .padding(Space.L)
                            .clip(LocalArtaTokens.current.controlShape)
                            .clickable {
                                unseen = 0
                                vm.jumpToLatest()
                                scope.launch { listState.animateScrollToItem(0) }
                            },
                    ) {
                        Row(Modifier.padding(horizontal = Space.M, vertical = Space.S), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Outlined.KeyboardArrowDown, "Ir a lo más reciente", modifier = Modifier.size(20.dp))
                            if (unseen > 0) {
                                Text(
                                    if (unseen == 1) "1 nuevo" else "$unseen nuevos",
                                    style = MaterialTheme.typography.labelLarge,
                                    modifier = Modifier.padding(start = Space.XS),
                                )
                            }
                        }
                    }
                }
            }

            if (channel != null && !channel.canPost && parentId == null) {
                Text(
                    "Solo dirección publica en este canal.",
                    color = ArtaColors.Muted,
                    modifier = Modifier.fillMaxWidth().background(ArtaColors.BgElev).padding(Space.L).navigationBarsPadding(),
                )
            } else {
                MentionSuggestions(
                    query = mentionQ,
                    members = channel?.members.orEmpty().filter { it.id != vm.myId },
                    online = online,
                    allowChannel = channel != null && !isDirect,
                    refs = refResults,
                    onPick = { member ->
                        val (value, name) = insertMention(draft, member.fullName)
                        mentions[name] = member.id
                        draft = value
                    },
                    onPickChannel = { draft = insertMention(draft, "canal").first },
                    onPickRef = { r ->
                        pickedRefs[r.key] = r
                        draft = insertMention(draft, r.label).first
                    },
                )
                editing?.let { e ->
                    ComposerContextBar(
                        label = "Editando mensaje",
                        text = plainText(e.body),
                        onClose = {
                            editing = null
                            pickedRefs.clear()
                            draft = TextFieldValue("")
                        },
                    )
                }
                replyTo?.let { r ->
                    ComposerContextBar(
                        label = "Respondiendo a ${if (r.author.id == vm.myId) "ti" else r.author.fullName}",
                        text = plainText(r.body).ifBlank { r.attachment?.name ?: "Adjunto" },
                        onClose = { replyTo = null },
                    )
                }
                state.upload?.let { UploadBar(it) }
                if (draft.text.length > ChatDrafts.MAX_CHARS - 500) {
                    Text(
                        "${draft.text.length} / ${ChatDrafts.MAX_CHARS}",
                        color = if (draft.text.length >= ChatDrafts.MAX_CHARS) ArtaColors.Danger else ArtaColors.Muted,
                        style = MaterialTheme.typography.labelSmall,
                        textAlign = TextAlign.End,
                        modifier = Modifier.fillMaxWidth().background(ArtaColors.BgElev).padding(horizontal = Space.L, vertical = 2.dp),
                    )
                }
                if (recording) {
                    RecordingBar(
                        recorder = recorder,
                        onCancel = {
                            recorder.cancel()
                            recording = false
                        },
                        onSend = {
                            val file = recorder.stop()
                            recording = false
                            if (file != null) {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                vm.sendVoice(file, replyTo)
                                replyTo = null
                            } else {
                                Toast.makeText(context, "Mantén la grabación al menos un segundo", Toast.LENGTH_SHORT).show()
                            }
                        },
                    )
                } else {
                    Composer(
                        value = draft,
                        uploading = state.uploading,
                        placeholder = composerHint,
                        focusRequester = focusRequester,
                        onChange = {
                            draft = if (it.text.length > ChatDrafts.MAX_CHARS) it.copy(text = it.text.take(ChatDrafts.MAX_CHARS)) else it
                            if (it.text.isNotBlank()) vm.onTyping()
                        },
                        onAttach = { attachOpen = true },
                        onEmoji = { composerEmoji = true },
                        onMic = { onMic() },
                        onSend = {
                            val body = bodyOf(draft.text)
                            val refs = ChatRefs.inText(draft.text, pickedRefs.values)
                            val e = editing
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            if (e != null) {
                                // Solo si el mensaje tiene o gana referencias: el API viejo no conoce el campo.
                                vm.edit(e, body, refs.takeIf { pickedRefs.isNotEmpty() })
                            } else {
                                vm.send(body, replyTo = replyTo, refs = refs)
                            }
                            editing = null
                            clearComposer()
                            scope.launch { listState.animateScrollToItem(0) }
                        },
                        canAttach = editing == null,
                    )
                }
            }
        }
    }

    actionsFor?.let { m ->
        MessageActions(
            m = m,
            mine = m.author.id == vm.myId,
            canManage = channel?.canManage == true,
            inThread = parentId != null,
            canCreateTask = vm.canCreateTasks,
            onDismiss = { actionsFor = null },
            onReact = { react(m, it) },
            onMoreReactions = { reactPickerFor = m },
            onReply = { startReply(m) },
            onThread = { openThread(m.id) },
            onCopy = {
                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("mensaje", plainText(m.body)))
                Toast.makeText(context, "Copiado", Toast.LENGTH_SHORT).show()
            },
            onSave = {
                vm.toggleSave(m)
                Toast.makeText(context, if (m.saved) "Quitado de guardados" else "Guardado", Toast.LENGTH_SHORT).show()
            },
            onPin = { vm.togglePin(m) },
            onCreateTask = { taskFrom = m },
            onEdit = {
                replyTo = null
                editing = m
                mentions.clear()
                pickedRefs.clear()
                m.refs.orEmpty().forEach { pickedRefs[it.key] = it }
                val text = plainTextKeepingMentions(m.body, mentions)
                draft = TextFieldValue(text, TextRange(text.length))
                focusRequester.runCatching { requestFocus() }
            },
            onDelete = { confirmDelete = m },
            onShare = {
                val a = m.attachment ?: return@MessageActions
                scope.launch {
                    runCatching { shareAttachment(context, a) }
                        .onFailure { Toast.makeText(context, it.userMessage(), Toast.LENGTH_LONG).show() }
                }
            },
            onReport = { reportFor = m },
            onBlock = { confirmBlock = BlockTarget(m.author.id, m.author.fullName) },
        )
    }

    taskFrom?.let { m ->
        ChatTaskSheet(
            message = m,
            members = channel?.members.orEmpty(),
            myId = vm.myId,
            onDismiss = { taskFrom = null },
            onCreate = { title, assignees, due -> vm.createTaskFrom(m, title, assignees, due) },
            onCreated = {
                taskFrom = null
                scope.launch { snackbar.showSnackbar("Tarea creada") }
            },
        )
    }

    deliverRef?.let { r ->
        RefDeliverSheet(
            ref = r,
            onDismiss = { deliverRef = null },
            onOpenTask = {
                deliverRef = null
                openRef(r)
            },
            onSend = { note -> vm.refAction(r, ChatRefs.ACTION_DELIVER, note) },
            onSent = { text ->
                deliverRef = null
                scope.launch { snackbar.showSnackbar(text) }
            },
        )
    }

    reportFor?.let { m ->
        ReportMessageSheet(
            authorName = m.author.fullName,
            onSubmit = { reason, details -> vm.report(m, reason, details) },
            onSent = {
                reportFor = null
                scope.launch { snackbar.showSnackbar(ModerationText.REPORT_THANKS) }
            },
            onDismiss = { reportFor = null },
        )
    }

    confirmBlock?.let { t ->
        BlockUserDialog(
            target = t,
            onConfirm = {
                confirmBlock = null
                block(t)
            },
            onDismiss = { confirmBlock = null },
        )
    }

    reactPickerFor?.let { m ->
        EmojiPickerSheet(
            onPick = { e ->
                react(m, e)
                reactPickerFor = null
            },
            onDismiss = { reactPickerFor = null },
        )
    }

    if (composerEmoji) {
        EmojiPickerSheet(
            onPick = { e ->
                draft = insertText(draft, e)
                composerEmoji = false
            },
            onDismiss = { composerEmoji = false },
        )
    }

    whoReacted?.let { m -> WhoReactedSheet(m, vm.myId, onDismiss = { whoReacted = null }) }

    if (attachOpen) AttachSheet(onPick = ::onAttachSource, onDismiss = { attachOpen = false })

    confirmDelete?.let { m ->
        AlertDialog(
            onDismissRequest = { confirmDelete = null },
            title = { Text("¿Eliminar mensaje?") },
            text = { Text("Se quitará para todos en la conversación.") },
            confirmButton = { TextButton(onClick = { vm.delete(m); confirmDelete = null }) { Text("Eliminar", color = ArtaColors.Danger) } },
            dismissButton = { TextButton(onClick = { confirmDelete = null }) { Text("Cancelar") } },
        )
    }

    if (pinsOpen) PinsSheet(vm = vm, onJump = { vm.jumpTo(it) }, onDismiss = { pinsOpen = false })

    gallery?.let { (images, start) -> ImageGallery(images, start, onDismiss = { gallery = null }) }
    videoViewer?.let { a -> MediaViewer(a, onDismiss = { videoViewer = null }) }
}

// ─── Filas de la lista ───────────────────────────────────────────────────────

private sealed interface ListRow {
    val key: String

    data class Message(val message: ChatMessage, val showAuthor: Boolean) : ListRow {
        override val key get() = "m:" + (message.clientId ?: message.id)
    }

    data class Day(val label: String, override val key: String) : ListRow
    data object Unread : ListRow {
        override val key get() = "unread"
    }
    data class ThreadHeader(val count: Int) : ListRow {
        override val key get() = "thread-header"
    }
}

/** Filas en orden inverso (lo más nuevo primero) con separadores de día, «Mensajes nuevos» y agrupación por autor. */
private fun buildRows(messages: List<ChatMessage>, parentId: String?, firstUnreadId: String?): List<ListRow> {
    val out = ArrayList<ListRow>(messages.size + 8)
    var prev: ChatMessage? = null
    var prevDay: java.time.LocalDate? = null
    messages.forEachIndexed { i, m ->
        val day = dayKey(m.createdAt)
        if (day != null && day != prevDay) {
            out.add(ListRow.Day(dayLabel(day), "d:$day"))
            prevDay = day
            prev = null
        }
        if (m.id == firstUnreadId && parentId == null) {
            out.add(ListRow.Unread)
            prev = null
        }
        val p = prev
        val grouped = p != null && p.author.id == m.author.id && p.kind != "SYSTEM" && m.replyTo == null &&
            (parseInstant(m.createdAt)?.toEpochMilli() ?: 0L) - (parseInstant(p.createdAt)?.toEpochMilli() ?: 0L) < GROUP_WINDOW_MS
        out.add(ListRow.Message(m, showAuthor = !grouped))
        if (parentId != null && i == 0) out.add(ListRow.ThreadHeader(messages.size - 1))
        prev = m
    }
    return out.asReversed()
}

@Composable
private fun LoadingRow() {
    Box(Modifier.fillMaxWidth().padding(Space.M), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(Modifier.size(22.dp), color = ArtaColors.Gold, strokeWidth = 2.dp)
    }
}

@Composable
private fun DaySeparator(label: String) {
    Box(Modifier.fillMaxWidth().padding(vertical = Space.M), contentAlignment = Alignment.Center) { DayPill(label) }
}

@Composable
private fun DayPill(label: String, modifier: Modifier = Modifier) {
    Surface(color = ArtaColors.BgElev, shape = RoundedCornerShape(8.dp), modifier = modifier) {
        Text(label, color = ArtaColors.Muted, style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(horizontal = Space.M, vertical = Space.XS))
    }
}

/**
 * Posición del separador de día que hay que repetir arriba (R8, defecto 12: los mensajes de «Ayer» se leían como de hoy porque la
 * píldora quedaba fuera de vista). [isDay] marca las filas que son separador, de lo más nuevo a lo más viejo: el separador de un
 * día está después de sus mensajes, así que el del mensaje más alto que se ve es el primero desde su posición. Null si ese
 * separador ya se ve (no se repite) o si no hay ninguno.
 */
internal fun hiddenDaySeparator(isDay: List<Boolean>, visibleRowIndexes: List<Int>): Int? {
    val top = visibleRowIndexes.maxOrNull() ?: return null
    val dayIdx = (top until isDay.size).firstOrNull { isDay[it] } ?: return null
    return dayIdx.takeIf { it !in visibleRowIndexes }
}

@Composable
private fun UnreadDivider() {
    // Línea con aire a los lados: no corta de orilla a orilla.
    Row(Modifier.fillMaxWidth().padding(horizontal = Space.M, vertical = Space.S), verticalAlignment = Alignment.CenterVertically) {
        HorizontalDivider(Modifier.weight(1f), color = ArtaColors.Gold.copy(alpha = 0.6f))
        Text(
            "Mensajes nuevos",
            color = ArtaColors.Gold,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = Space.S),
        )
        HorizontalDivider(Modifier.weight(1f), color = ArtaColors.Gold.copy(alpha = 0.6f))
    }
}

@Composable
private fun ThreadHeader(count: Int) {
    Column(Modifier.fillMaxWidth().padding(vertical = Space.S)) {
        Text(
            if (count == 1) "1 respuesta" else "$count respuestas",
            color = ArtaColors.Muted,
            style = MaterialTheme.typography.labelMedium,
            modifier = Modifier.padding(horizontal = Space.S, vertical = Space.XS),
        )
        HorizontalDivider(color = ArtaColors.Line)
    }
}

@OptIn(ExperimentalFoundationApi::class, ExperimentalLayoutApi::class)
@Composable
private fun MessageBubble(
    m: ChatMessage,
    mine: Boolean,
    showAuthor: Boolean,
    authorTone: Color?,
    ticks: Ticks,
    receiptLabel: String?,
    myId: String,
    inThread: Boolean,
    highlighted: Boolean,
    showActions: Boolean,
    maxWidth: Dp,
    onTap: () -> Unit,
    onLongPress: () -> Unit,
    onReply: () -> Unit,
    onReact: (String) -> Unit,
    onMoreReactions: () -> Unit,
    onMoreActions: () -> Unit,
    onWhoReacted: () -> Unit,
    onOpenThread: () -> Unit,
    onOpenAttachment: (ChatAttachment) -> Unit,
    onJumpTo: (String) -> Unit,
    onRetry: () -> Unit,
    onDiscard: () -> Unit,
    refs: List<ChatRefDto>,
    refBusy: String?,
    onOpenRef: (ChatRefDto) -> Unit,
    onRefAction: (ChatRefDto, String) -> Unit,
) {
    if (m.kind == "SYSTEM") {
        Text(
            plainText(m.body),
            color = ArtaColors.Muted,
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.fillMaxWidth().padding(vertical = Space.S, horizontal = Space.L),
            textAlign = TextAlign.Center,
        )
        return
    }
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val offsetX = remember { Animatable(0f) }
    val threshold = with(LocalDensity.current) { 64.dp.toPx() }
    var armed by remember { mutableStateOf(false) }
    val canInteract = !m.pending && !m.failed && !m.deleted
    val replyAction by rememberUpdatedState(onReply)
    val avatarGap = if (mine) 0.dp else 38.dp

    Column(
        Modifier
            .fillMaxWidth()
            .background(if (highlighted) ArtaColors.GoldSoft else Color.Transparent, RoundedCornerShape(Space.S))
            .padding(top = if (showAuthor) Space.S else 2.dp),
        horizontalAlignment = if (mine) Alignment.End else Alignment.Start,
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .pointerInput(canInteract) {
                    if (!canInteract) return@pointerInput
                    // Deslizar a la derecha para responder citando (como WhatsApp).
                    detectHorizontalDragGestures(
                        onDragEnd = {
                            if (offsetX.value >= threshold) replyAction()
                            armed = false
                            scope.launch { offsetX.animateTo(0f) }
                        },
                        onDragCancel = {
                            armed = false
                            scope.launch { offsetX.animateTo(0f) }
                        },
                    ) { change, drag ->
                        val next = (offsetX.value + drag).coerceIn(0f, threshold * 1.4f)
                        if (next != offsetX.value) change.consume()
                        scope.launch { offsetX.snapTo(next) }
                        if (!armed && next >= threshold) {
                            armed = true
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        } else if (armed && next < threshold) {
                            armed = false
                        }
                    }
                },
        ) {
            if (offsetX.value > 4f) {
                Icon(
                    Icons.AutoMirrored.Outlined.Reply,
                    null,
                    tint = if (armed) ArtaColors.Gold else ArtaColors.Muted,
                    modifier = Modifier
                        .align(Alignment.CenterStart)
                        .padding(start = Space.S)
                        .alpha((offsetX.value / threshold).coerceIn(0f, 1f)),
                )
            }
            Row(
                Modifier
                    .align(if (mine) Alignment.CenterEnd else Alignment.CenterStart)
                    .offset { IntOffset(offsetX.value.roundToInt(), 0) },
                verticalAlignment = Alignment.Top,
            ) {
                if (!mine) {
                    if (showAuthor) Avatar(m.author.fullName, size = 32.dp, tone = authorTone) else Spacer(Modifier.width(32.dp))
                    Spacer(Modifier.width(6.dp))
                }
                Column(horizontalAlignment = if (mine) Alignment.End else Alignment.Start) {
                    val tokens = LocalArtaTokens.current
                    val big = if (tokens.isPill) 14.dp else 6.dp
                    val tail = if (tokens.isPill) 4.dp else 2.dp
                    Surface(
                        color = if (mine) ArtaColors.Mine else ArtaColors.BgElev,
                        contentColor = if (mine) ArtaColors.OnMine else ArtaColors.Text,
                        shape = RoundedCornerShape(
                            topStart = if (!mine && showAuthor) tail else big,
                            topEnd = if (mine && showAuthor) tail else big,
                            bottomStart = big,
                            bottomEnd = big,
                        ),
                        border = if (mine || !tokens.isDark) null else BorderStroke(1.dp, ArtaColors.Line),
                        shadowElevation = if (tokens.isDark) 0.dp else 0.5.dp,
                        modifier = Modifier
                            .widthIn(max = maxWidth)
                            .combinedClickable(
                                onClick = { if (canInteract) onTap() },
                                onLongClick = { if (canInteract) onLongPress() },
                            ),
                    ) {
                        // Dentro de mi burbuja todo toma los tokens de la burbuja (texto blanco sobre tinta en ARTA).
                        CompositionLocalProvider(LocalArtaTokens provides if (mine) tokens.inMine() else tokens) {
                            BubbleContent(m, mine, showAuthor, authorTone, ticks, refs, refBusy, onOpenRef, onRefAction, onOpenAttachment, onJumpTo)
                        }
                    }
                    if (m.reactions.isNotEmpty() && !m.deleted) {
                        // R6 (defecto 4): las reacciones van 8 dp debajo de la burbuja, nunca encima de la tarjeta.
                        // R7 (defecto 17): cada chip mide 28 dp a la vista y 48 dp de área de toque (`minimumInteractiveComponentSize`);
                        // el aire de arriba baja a 0 porque el área ya lo aporta.
                        FlowRow(
                            Modifier.widthIn(max = maxWidth).padding(top = 0.dp, start = Space.XS, end = Space.XS),
                            horizontalArrangement = Arrangement.spacedBy(0.dp),
                            verticalArrangement = Arrangement.spacedBy(0.dp),
                        ) {
                            m.reactions.forEach { r ->
                                ReactionChip(r, reacted = myId in r.userIds, onClick = { onReact(r.emoji) }, onLongClick = onWhoReacted)
                            }
                            // R8 (defecto 15): el toque va en la caja de 48 dp (`minimumInteractiveComponentSize` antes de `clickable`); el
                            // chip de 28 dp solo se dibuja dentro. Antes el `clickable` estaba en el chip y medía 27 dp.
                            Box(
                                Modifier
                                    .minimumInteractiveComponentSize()
                                    .clip(RoundedCornerShape(24.dp))
                                    .clickable(role = Role.Button, onClickLabel = "Agregar reacción", onClick = onMoreReactions),
                                contentAlignment = Alignment.Center,
                            ) {
                                Surface(
                                    color = ArtaColors.Surface2,
                                    shape = RoundedCornerShape(14.dp),
                                    border = BorderStroke(1.dp, ArtaColors.Line),
                                ) {
                                    Icon(
                                        Icons.Outlined.AddReaction,
                                        null,
                                        tint = ArtaColors.Muted,
                                        modifier = Modifier.padding(horizontal = Space.S, vertical = 6.dp).size(16.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
        if (showActions) {
            Row(Modifier.padding(start = avatarGap, top = 2.dp), horizontalArrangement = Arrangement.spacedBy(Space.XS)) {
                InlineAction(Icons.AutoMirrored.Outlined.Reply, "Responder", onReply)
                InlineAction(Icons.Outlined.AddReaction, "Reaccionar", onMoreReactions)
                InlineAction(Icons.Outlined.MoreHoriz, "Más acciones", onMoreActions)
            }
        }
        if (m.failed) {
            Row(Modifier.padding(top = 2.dp)) {
                TextButton(onClick = onRetry) { Text("Reintentar") }
                TextButton(onClick = onDiscard) { Text("Descartar", color = ArtaColors.Muted) }
            }
        }
        if (receiptLabel != null) {
            Text(
                receiptLabel,
                color = ArtaColors.Muted,
                style = MaterialTheme.typography.labelSmall,
                modifier = Modifier.padding(end = Space.XS, top = 2.dp),
            )
        }
        if (!inThread && m.replyCount > 0) {
            Text(
                if (m.replyCount == 1) "1 respuesta ›" else "${m.replyCount} respuestas ›",
                color = ArtaColors.Gold,
                style = MaterialTheme.typography.labelLarge,
                modifier = Modifier
                    .padding(start = avatarGap, top = 2.dp)
                    .clip(RoundedCornerShape(Space.S))
                    .clickable(onClick = onOpenThread)
                    .padding(Space.XS),
            )
        }
    }
}

@Composable
private fun BubbleContent(
    m: ChatMessage,
    mine: Boolean,
    showAuthor: Boolean,
    authorTone: Color?,
    ticks: Ticks,
    refs: List<ChatRefDto>,
    refBusy: String?,
    onOpenRef: (ChatRefDto) -> Unit,
    onRefAction: (ChatRefDto, String) -> Unit,
    onOpenAttachment: (ChatAttachment) -> Unit,
    onJumpTo: (String) -> Unit,
) {
    Column(Modifier.padding(horizontal = Space.M, vertical = Space.S)) {
        if (showAuthor && !mine) {
            // Cada persona con su color (el mismo de su foto), como en la maqueta.
            Text(m.author.fullName, color = (authorTone ?: personColor(m.author.fullName)).asText(), fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelLarge.copy(fontSize = 12.5.sp))
        }
        if (m.pinnedAt != null || m.saved) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.XS)) {
                if (m.pinnedAt != null) {
                    Icon(Icons.Outlined.PushPin, null, tint = ArtaColors.Gold, modifier = Modifier.size(12.dp))
                    Text("Fijado", color = ArtaColors.Gold, style = MaterialTheme.typography.labelSmall)
                }
                if (m.saved) {
                    Icon(Icons.Outlined.Bookmark, null, tint = ArtaColors.Gold, modifier = Modifier.size(12.dp))
                    Text("Guardado", color = ArtaColors.Gold, style = MaterialTheme.typography.labelSmall)
                }
            }
        }
        if (m.deleted) {
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    "Mensaje eliminado",
                    color = ArtaColors.Muted,
                    fontStyle = FontStyle.Italic,
                    style = MaterialTheme.typography.bodyMedium,
                )
                Spacer(Modifier.width(Space.S))
                MetaRow(m, Ticks.None)
            }
            return@Column
        }
        m.replyTo?.let { r -> QuotedBlock(r) { onJumpTo(r.id) } }
        m.attachment?.let { a -> AttachmentView(a, mine) { onOpenAttachment(a) } }
        if (m.attachment == null) firstUrl(m.body)?.let { LinkPreviewCard(it) }
        // R6 (defecto 4): lo mencionado con acceso va como UNA tarjeta dentro de la burbuja y su `@Etiqueta` sale del texto.
        val hasCards = ChatRefs.cards(refs).isNotEmpty()
        val shownBody = if (hasCards) ChatRefs.withoutCardTokens(m.body, refs) else m.body
        if (shownBody.isNotBlank()) {
            MarkdownText(shownBody, refs = refs, onRef = onOpenRef, meta = if (hasCards) null else ({ MetaRow(m, ticks) }))
        }
        if (hasCards) {
            RefCards(
                refs = refs,
                busyKey = refBusy,
                onOpen = onOpenRef,
                onAction = onRefAction,
                modifier = Modifier.padding(top = if (shownBody.isNotBlank()) 6.dp else 0.dp),
            )
        }
        if (shownBody.isBlank() || hasCards) Box(Modifier.align(Alignment.End).padding(top = 2.dp)) { MetaRow(m, ticks) }
    }
}

@Composable
private fun MetaRow(m: ChatMessage, ticks: Ticks) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        if (m.editedAt != null && !m.deleted) Text("editado", color = ArtaColors.Muted, style = MaterialTheme.typography.labelSmall)
        Text(messageTime(m.createdAt), color = ArtaColors.Muted, style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = TABULAR))
        when (ticks) {
            Ticks.None -> Unit
            Ticks.Failed -> Icon(Icons.Outlined.ErrorOutline, "No enviado", tint = ArtaColors.Danger, modifier = Modifier.size(14.dp))
            Ticks.Pending -> Icon(Icons.Outlined.Schedule, "Enviando", tint = ArtaColors.Muted, modifier = Modifier.size(14.dp))
            Ticks.Sent -> Icon(Icons.Outlined.Done, "Enviado", tint = ArtaColors.Muted, modifier = Modifier.size(15.dp))
            Ticks.ReadSome -> Icon(Icons.Outlined.DoneAll, "Visto por algunos", tint = ArtaColors.Muted, modifier = Modifier.size(15.dp))
            // R7 (defecto 6): las palomitas de «visto» van en el verde azulado del Chat, no en un azul ajeno al módulo.
            Ticks.ReadAll -> Icon(Icons.Outlined.DoneAll, "Visto", tint = chatTealText(), modifier = Modifier.size(15.dp))
        }
    }
}

@Composable
private fun QuotedBlock(r: ChatReplyRef, onClick: () -> Unit) {
    Row(
        Modifier
            .padding(bottom = Space.XS)
            .widthIn(min = 140.dp)
            .height(IntrinsicSize.Min)
            .clip(RoundedCornerShape(Space.S))
            .background(Color.Black.copy(alpha = 0.22f))
            .clickable(onClick = onClick),
    ) {
        Box(Modifier.width(3.dp).fillMaxHeight().background(ArtaColors.Gold))
        Column(Modifier.padding(horizontal = Space.S, vertical = 6.dp)) {
            Text(
                r.authorName ?: "Mensaje",
                color = ArtaColors.Gold,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                when {
                    r.deleted -> "Mensaje eliminado"
                    !r.excerpt.isNullOrBlank() -> r.excerpt
                    r.attachmentName != null -> "📎 ${r.attachmentName}"
                    else -> "Adjunto"
                },
                color = ArtaColors.Muted,
                style = MaterialTheme.typography.bodySmall,
                fontStyle = if (r.deleted) FontStyle.Italic else FontStyle.Normal,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun LinkPreviewCard(url: String) {
    val uriHandler = LocalUriHandler.current
    val preview by produceState(LinkPreviews.cached(url), url) {
        if (value == null && !LinkPreviews.known(url)) value = LinkPreviews.load(url)
    }
    val p = preview ?: return
    Column(
        Modifier
            .padding(bottom = Space.XS)
            .widthIn(max = 280.dp)
            .clip(RoundedCornerShape(Space.S))
            .background(Color.Black.copy(alpha = 0.22f))
            .clickable { runCatching { uriHandler.openUri(p.url.ifBlank { url }) } },
    ) {
        if (!p.image.isNullOrBlank()) {
            AsyncImage(
                model = p.image,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxWidth().aspectRatio(1.91f),
            )
        }
        Column(Modifier.padding(Space.S)) {
            p.siteName?.takeIf { it.isNotBlank() }?.let { Text(it, color = ArtaColors.Gold, style = MaterialTheme.typography.labelSmall, maxLines = 1) }
            p.title?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            p.description?.takeIf { it.isNotBlank() }?.let {
                Text(it, color = ArtaColors.Muted, style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun ReactionChip(r: ChatReaction, reacted: Boolean, onClick: () -> Unit, onLongClick: () -> Unit) {
    // R8 (defecto 15): el toque (y el toque largo) en la caja de 48 dp, no en el chip de 28.
    Box(
        Modifier
            .minimumInteractiveComponentSize()
            .clip(RoundedCornerShape(24.dp))
            .combinedClickable(role = Role.Button, onClick = onClick, onLongClick = onLongClick),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            color = if (reacted) ArtaColors.GoldSoft else ArtaColors.Surface2,
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, if (reacted) ArtaColors.Gold else ArtaColors.Line),
        ) {
            Text(
                "${r.emoji} ${r.count}",
                style = MaterialTheme.typography.labelMedium,
                color = if (reacted) ArtaColors.Gold else ArtaColors.Text,
                modifier = Modifier.padding(horizontal = Space.S, vertical = 6.dp),
            )
        }
    }
}

@Composable
private fun InlineAction(icon: ImageVector, label: String, onClick: () -> Unit) {
    Surface(
        color = ArtaColors.Surface2,
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier.clip(RoundedCornerShape(14.dp)).clickable(onClick = onClick),
    ) {
        Row(Modifier.padding(horizontal = Space.S, vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, tint = ArtaColors.Muted, modifier = Modifier.size(16.dp))
            Text(label, style = MaterialTheme.typography.labelMedium, color = ArtaColors.Muted, modifier = Modifier.padding(start = Space.XS))
        }
    }
}

@Composable
private fun ComposerContextBar(label: String, text: String, onClose: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().background(ArtaColors.Surface2).padding(start = Space.L, end = Space.XS, top = Space.S, bottom = Space.S),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.width(3.dp).height(36.dp).background(ArtaColors.Gold, RoundedCornerShape(2.dp)))
        Spacer(Modifier.width(Space.S))
        Column(Modifier.weight(1f)) {
            Text(label, color = ArtaColors.Gold, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
            Text(text, maxLines = 1, overflow = TextOverflow.Ellipsis, color = ArtaColors.Muted, style = MaterialTheme.typography.bodySmall)
        }
        IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, "Cancelar") }
    }
}

@Composable
private fun Composer(
    value: TextFieldValue,
    uploading: Boolean,
    placeholder: String,
    canAttach: Boolean,
    focusRequester: FocusRequester,
    onChange: (TextFieldValue) -> Unit,
    onAttach: () -> Unit,
    onEmoji: () -> Unit,
    onMic: () -> Unit,
    onSend: () -> Unit,
) {
    // Revisión 05-12-2026 (maqueta de Android): campo redondo de 44 con el clip adentro y, a la derecha, el botón circular del
    // color del Chat (micrófono si no hay texto, enviar si lo hay), sobre el papel del chat y no sobre una barra blanca.
    val t = LocalArtaTokens.current
    val hasText = value.text.isNotBlank()
    val chat = ModuleTint.Chat.solid()
    Row(
        Modifier
            .fillMaxWidth()
            .background(if (t.isDark) t.bg else Color(0xFFEFEAE2))
            // R8 (defecto 12): 16 dp a cada lado, el mismo margen de las burbujas (antes 10: el campo llegaba más afuera que ellas).
            .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 8.dp)
            .navigationBarsPadding(),
        verticalAlignment = Alignment.Bottom,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            Modifier
                .weight(1f)
                .heightIn(min = 44.dp)
                .clip(RoundedCornerShape(22.dp))
                .background(t.surface),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (canAttach) {
                // Se puede seguir adjuntando mientras sube lo anterior: entra a la cola.
                IconButton(onClick = onAttach, modifier = Modifier.size(44.dp)) {
                    Icon(Icons.Outlined.AttachFile, "Adjuntar foto, video o documento", tint = if (uploading) chat else ArtaColors.Muted)
                }
            } else {
                Spacer(Modifier.width(14.dp))
            }
            // Campo propio (no `TextField`, que no baja de 56): 44 de alto como la maqueta, con su ayuda dentro.
            BasicTextField(
                value = value,
                onValueChange = onChange,
                maxLines = 6,
                textStyle = MaterialTheme.typography.bodyLarge.copy(color = t.text),
                cursorBrush = SolidColor(chat),
                modifier = Modifier.weight(1f).padding(vertical = 10.dp).focusRequester(focusRequester),
                decorationBox = { inner ->
                    Box(contentAlignment = Alignment.CenterStart) {
                        if (value.text.isEmpty()) {
                            Text(placeholder, color = ArtaColors.Muted, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        inner()
                    }
                },
            )
            IconButton(onClick = onEmoji, modifier = Modifier.size(44.dp)) { Icon(Icons.Outlined.EmojiEmotions, "Emojis", tint = ArtaColors.Muted) }
        }
        if (canAttach && !hasText) {
            MicButton(onClick = onMic)
        } else {
            IconButton(
                onClick = onSend,
                enabled = hasText,
                modifier = Modifier
                    .size(44.dp)
                    .clip(CircleShape)
                    .background(if (hasText) chat else t.fill),
            ) { Icon(Icons.AutoMirrored.Filled.Send, "Enviar", tint = if (hasText) Color.White else ArtaColors.Muted) }
        }
    }
}

// ─── Menciones ───────────────────────────────────────────────────────────────

/** Palabra que empieza con @ justo antes del cursor, o null. */
private fun mentionQuery(v: TextFieldValue): String? {
    val upto = v.text.substring(0, v.selection.start.coerceIn(0, v.text.length))
    val at = upto.lastIndexOf('@')
    if (at < 0) return null
    if (at > 0 && !upto[at - 1].isWhitespace()) return null
    val q = upto.substring(at + 1)
    return if (q.length <= 30 && q.none { it == '\n' } && q.count { it == ' ' } <= 1) q else null
}

@Composable
private fun MentionSuggestions(
    query: String?,
    members: List<ChannelMember>,
    online: Set<String>,
    allowChannel: Boolean,
    refs: List<ChatRefDto>,
    onPick: (ChannelMember) -> Unit,
    onPickChannel: () -> Unit,
    onPickRef: (ChatRefDto) -> Unit,
) {
    val q = query ?: return
    // Con tareas, eventos y demás en la lista, las personas no se las llevan de la pantalla.
    val matches = remember(q, members, refs.isEmpty()) {
        val all = members.filter { it.fullName.contains(q.trim(), ignoreCase = true) }
        if (refs.isEmpty()) all else all.take(if (q.isBlank()) MENTION_PEOPLE_IDLE else MENTION_PEOPLE_WITH_REFS)
    }
    val groups = remember(refs) { ChatRefs.grouped(refs) }
    val channelMatch = allowChannel && "canal".startsWith(q.lowercase())
    if (matches.isEmpty() && !channelMatch && groups.isEmpty()) return
    Surface(
        color = ArtaColors.BgElev,
        shape = RoundedCornerShape(Space.M),
        shadowElevation = 8.dp,
        border = BorderStroke(1.dp, ArtaColors.Line),
        modifier = Modifier.fillMaxWidth().padding(horizontal = Space.S, vertical = Space.XS),
    ) {
        LazyColumn(Modifier.heightIn(max = 280.dp)) {
            if (channelMatch) {
                item(key = "@canal") {
                    Row(
                        Modifier.fillMaxWidth().clickable(onClick = onPickChannel).padding(horizontal = Space.L, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Avatar("canal", size = 32.dp, channel = true)
                        Spacer(Modifier.width(Space.M))
                        Column {
                            Text("@canal", fontWeight = FontWeight.Medium)
                            Text("Avisar a todos en la conversación", color = ArtaColors.Muted, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
            items(matches, key = { it.id }) { m ->
                Row(
                    Modifier.fillMaxWidth().clickable { onPick(m) }.padding(horizontal = Space.L, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    PresenceAvatar(m.fullName, size = 32.dp, online = m.id in online)
                    Spacer(Modifier.width(Space.M))
                    Column {
                        Text(m.fullName, fontWeight = FontWeight.Medium)
                        m.title?.takeIf { it.isNotBlank() }?.let {
                            Text(it, color = ArtaColors.Muted, style = MaterialTheme.typography.bodySmall, maxLines = 1)
                        }
                    }
                }
            }
            groups.forEach { group ->
                item(key = "g:${group.kind}") {
                    Text(
                        group.title,
                        style = ArtaType.Cap,
                        color = ArtaColors.Tertiary,
                        modifier = Modifier.padding(start = Space.L, end = Space.L, top = Space.M, bottom = Space.XS),
                    )
                }
                items(group.items, key = { "r:" + it.key }) { r -> RefSuggestionRow(r) { onPickRef(r) } }
            }
        }
    }
}

/** Sustituye la palabra «@…» bajo el cursor por «@[name] ». */
private fun insertMention(v: TextFieldValue, name: String): Pair<TextFieldValue, String> {
    val cursor = v.selection.start.coerceIn(0, v.text.length)
    val at = v.text.substring(0, cursor).lastIndexOf('@')
    val text = v.text.substring(0, at) + "@$name " + v.text.substring(cursor)
    val pos = at + name.length + 2
    return TextFieldValue(text, TextRange(pos)) to name
}

private fun insertText(v: TextFieldValue, insert: String): TextFieldValue {
    val start = v.selection.min.coerceIn(0, v.text.length)
    val end = v.selection.max.coerceIn(0, v.text.length)
    val text = (v.text.substring(0, start) + insert + v.text.substring(end)).take(ChatDrafts.MAX_CHARS)
    return TextFieldValue(text, TextRange((start + insert.length).coerceAtMost(text.length)))
}

/** «@Ana Ruiz» elegidos de la lista → tokens `[@Ana Ruiz](user:id)` que el API entiende. */
private fun resolveMentions(text: String, mentions: Map<String, String>): String {
    var out = text
    mentions.entries.sortedByDescending { it.key.length }.forEach { (name, id) ->
        out = out.replace("@$name", mentionToken(name, id))
    }
    return out
}

/** Al editar o restaurar un borrador: tokens → «@Nombre» visibles, recordando a quién apuntan. */
private fun plainTextKeepingMentions(body: String, mentions: MutableMap<String, String>): String =
    Regex("""\[@([^\]]{1,80})]\(user:([\w-]{1,64})\)""").replace(body) {
        mentions[it.groupValues[1]] = it.groupValues[2]
        "@" + it.groupValues[1]
    }

private fun typingText(names: List<String>): String = when (names.size) {
    1 -> "${names[0].substringBefore(' ')} está escribiendo…"
    2 -> "${names[0].substringBefore(' ')} y ${names[1].substringBefore(' ')} están escribiendo…"
    else -> "Varias personas están escribiendo…"
}

// ─── Hojas y acciones ────────────────────────────────────────────────────────

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MessageActions(
    m: ChatMessage,
    mine: Boolean,
    canManage: Boolean,
    inThread: Boolean,
    canCreateTask: Boolean,
    onDismiss: () -> Unit,
    onReact: (String) -> Unit,
    onMoreReactions: () -> Unit,
    onReply: () -> Unit,
    onThread: () -> Unit,
    onCopy: () -> Unit,
    onSave: () -> Unit,
    onPin: () -> Unit,
    onCreateTask: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
    onShare: () -> Unit,
    onReport: () -> Unit,
    onBlock: () -> Unit,
) {
    // Reportar y bloquear: solo en mensajes de otra persona (no de sistema ni sin autor).
    val moderable = !mine && m.kind != "SYSTEM" && m.author.id.isNotBlank()
    val editable = mine && m.attachment == null &&
        (parseInstant(m.createdAt)?.let { artaNow().toEpochMilli() - it.toEpochMilli() < ConversationViewModel.EDIT_WINDOW_MS } == true)
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = ArtaColors.BgElev) {
        QuickReactionRow(onReact = { onReact(it); onDismiss() }, onMore = { onMoreReactions(); onDismiss() })
        HorizontalDivider(color = ArtaColors.Line, modifier = Modifier.padding(top = Space.XS))
        SheetItem(Icons.AutoMirrored.Outlined.Reply, "Responder") { onReply(); onDismiss() }
        if (!inThread) SheetItem(Icons.Outlined.Forum, "Responder en hilo") { onThread(); onDismiss() }
        if (m.body.isNotBlank()) SheetItem(Icons.Outlined.ContentCopy, "Copiar texto") { onCopy(); onDismiss() }
        if (canCreateTask && m.body.isNotBlank()) SheetItem(ConceptIcon.Tarea, "Crear tarea") { onCreateTask(); onDismiss() }
        SheetItem(
            if (m.saved) Icons.Outlined.BookmarkRemove else Icons.Outlined.BookmarkBorder,
            if (m.saved) "Quitar de guardados" else "Guardar mensaje",
        ) { onSave(); onDismiss() }
        if (m.attachment != null) SheetItem(Icons.Outlined.Share, "Compartir o guardar archivo") { onShare(); onDismiss() }
        SheetItem(Icons.Outlined.PushPin, if (m.pinnedAt != null) "Desfijar" else "Fijar en la conversación") { onPin(); onDismiss() }
        if (editable) SheetItem(Icons.Outlined.Edit, "Editar") { onEdit(); onDismiss() }
        if (mine || canManage) SheetItem(Icons.Outlined.DeleteOutline, "Eliminar", danger = true) { onDelete(); onDismiss() }
        if (moderable) {
            HorizontalDivider(color = ArtaColors.Line, modifier = Modifier.padding(vertical = Space.XS))
            SheetItem(Icons.Outlined.Flag, ModerationText.REPORT, danger = true) { onReport(); onDismiss() }
            SheetItem(Icons.Outlined.Block, ModerationText.blockUser(m.author.fullName), danger = true) { onBlock(); onDismiss() }
        }
        Spacer(Modifier.navigationBarsPadding().padding(bottom = Space.M))
    }
}

@Composable
private fun SheetItem(icon: ImageVector, label: String, danger: Boolean = false, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = Space.XL, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, tint = if (danger) ArtaColors.Danger else ArtaColors.Muted, modifier = Modifier.size(22.dp))
        Spacer(Modifier.width(Space.L))
        Text(label, color = if (danger) ArtaColors.Danger else ArtaColors.Text, style = MaterialTheme.typography.bodyLarge)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun WhoReactedSheet(m: ChatMessage, myId: String, onDismiss: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = ArtaColors.BgElev) {
        Text("Reacciones", style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(horizontal = Space.XL, vertical = Space.S))
        LazyColumn(Modifier.heightIn(max = 460.dp)) {
            m.reactions.forEach { r ->
                item(key = "h:${r.emoji}") {
                    Row(Modifier.fillMaxWidth().padding(horizontal = Space.XL, vertical = Space.S), verticalAlignment = Alignment.CenterVertically) {
                        Text(r.emoji, fontSize = 22.sp)
                        Text(
                            if (r.count == 1) "1 persona" else "${r.count} personas",
                            color = ArtaColors.Muted,
                            style = MaterialTheme.typography.labelLarge,
                            modifier = Modifier.padding(start = Space.M),
                        )
                    }
                }
                items(r.users, key = { u -> "${r.emoji}:${u.id}" }) { u ->
                    Row(Modifier.fillMaxWidth().padding(start = 56.dp, end = Space.XL, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Avatar(u.fullName, size = 28.dp)
                        Text(if (u.id == myId) "Tú" else u.fullName, modifier = Modifier.padding(start = Space.M))
                    }
                }
            }
        }
        Spacer(Modifier.navigationBarsPadding().padding(bottom = Space.M))
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PinsSheet(vm: ConversationViewModel, onJump: (String) -> Unit, onDismiss: () -> Unit) {
    var pins by remember { mutableStateOf<List<ChatMessage>?>(null) }
    LaunchedEffect(Unit) { pins = vm.pins() }
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = ArtaColors.BgElev) {
        Text("Mensajes fijados", style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(horizontal = Space.XL, vertical = Space.S))
        val list = pins
        when {
            list == null -> CircularProgressIndicator(Modifier.padding(Space.XL), color = ArtaColors.Gold)
            list.isEmpty() -> Text("No hay mensajes fijados.", color = ArtaColors.Muted, modifier = Modifier.padding(Space.XL))
            else -> LazyColumn(Modifier.heightIn(max = 480.dp)) {
                items(list, key = { it.id }) { p ->
                    Column(
                        Modifier.fillMaxWidth().clickable { onJump(p.id); onDismiss() }.padding(horizontal = Space.XL, vertical = Space.M),
                    ) {
                        Text("${p.author.fullName} · ${messageTime(p.createdAt)}", color = ArtaColors.Gold, style = MaterialTheme.typography.labelMedium)
                        Text(plainText(p.body.ifBlank { p.attachment?.name ?: "" }), maxLines = 3, overflow = TextOverflow.Ellipsis)
                    }
                    HorizontalDivider(color = ArtaColors.Line)
                }
            }
        }
        Spacer(Modifier.navigationBarsPadding().padding(bottom = Space.M))
    }
}
