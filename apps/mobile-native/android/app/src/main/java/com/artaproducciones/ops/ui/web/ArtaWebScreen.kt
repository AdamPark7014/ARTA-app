package com.artaproducciones.ops.ui.web

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.provider.MediaStore
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.FileProvider
import androidx.core.net.toUri
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import com.artaproducciones.ops.data.Session
import com.artaproducciones.ops.data.api.ApiClient
import com.artaproducciones.ops.data.api.WebSessionBridge
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.ui.modules.ModuleNav
import com.artaproducciones.ops.ui.more.WebModules
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.Button
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import retrofit2.HttpException
import java.io.File
import java.io.IOException
import java.util.UUID

/** Cuánto se espera a que la página entregue un `blob:` antes de avisar que no se pudo leer. */
private const val BLOB_TIMEOUT_MS = 30_000L

/** Cuánto vive una ventana nueva (`window.open`) que no llega a ninguna dirección antes de descartarla. */
private const val POPUP_TIMEOUT_MS = 60_000L

/** Un `blob:` que se le pidió leer a la página; la respuesta llega por [ArtaWebBridge] con el mismo `nonce`. */
private class BlobRequest(val name: String, val mime: String?)

/** Estado que no debe provocar recomposición (callbacks del WebView, banderas de reintento). */
private class WebHost {
    var webView: WebView? = null
    var swipe: SwipeRefreshLayout? = null
    var fileCallback: ValueCallback<Array<Uri>>? = null
    var cameraFile: File? = null
    var cameraUri: Uri? = null
    var verifying = false
    var retriedWithCookies = false
    var lastInterceptAt = 0L

    /** Valor al azar que el script de `navigator.share` manda al puente (ver [ArtaWebBridge]): solo lo conoce el marco principal. */
    val bridgeToken: String = UUID.randomUUID().toString()

    /** `blob:` pendientes por `nonce` (solo se toca en el hilo principal). */
    val blobRequests = mutableMapOf<String, BlobRequest>()
}

/**
 * Vista web del panel con la misma sesión de la app. Lo que tiene pantalla nativa
 * ([resolveNative] devuelve la acción) sale de aquí; lo externo va al navegador.
 */
@SuppressLint("SetJavaScriptEnabled")
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ArtaWebScreen(
    path: String,
    title: String?,
    nav: ModuleNav,
    resolveNative: (String) -> (() -> Unit)?,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val host = remember { WebHost() }
    val currentNav by rememberUpdatedState(nav)
    val currentResolve by rememberUpdatedState(resolveNative)

    var currentPath by rememberSaveable { mutableStateOf(WebSessionBridge.normalizePath(path)) }
    var pageTitle by remember { mutableStateOf(title.orEmpty()) }
    var progress by remember { mutableIntStateOf(0) }
    var error by remember { mutableStateOf<String?>(null) }
    var canGoBack by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    var downloading by remember { mutableStateOf(false) }
    var loaded by remember { mutableStateOf(false) }

    val chooser = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val callback = host.fileCallback
        host.fileCallback = null
        callback?.onReceiveValue(pickedUris(result.resultCode, result.data, host.cameraFile, host.cameraUri))
        host.cameraFile = null
        host.cameraUri = null
    }

    fun publicUrl(): String = ApiClient.origin + currentPath

    fun load() {
        val wv = host.webView ?: return
        error = null
        scope.launch {
            val entity = WebModules.entityFor(Session.currentUser)
            wv.loadUrl(WebSessionBridge.entryUrl(currentPath, entity))
        }
    }

    /** `/login` o 401: si el API también rechaza la sesión nativa, se cierra la sesión de la app. */
    fun verifySession(fromLogin: Boolean) {
        if (host.verifying) return
        host.verifying = true
        scope.launch {
            val result = runCatching { ApiClient.api.me() }
            val failure = result.exceptionOrNull()
            when {
                failure is HttpException && failure.code() == 401 -> Session.logout(sessionRejected = true)
                result.isSuccess && fromLogin && !host.retriedWithCookies -> {
                    host.retriedWithCookies = true
                    WebSessionBridge.copyNativeToWeb()
                    host.webView?.loadUrl(publicUrl())
                }
                result.isSuccess && fromLogin -> error = "No se pudo abrir tu sesión en esta vista."
                failure != null && fromLogin -> error = failure.userMessage()
            }
            host.verifying = false
        }
    }

    /** Corre una descarga con la barra de progreso: al terminar guarda, avisa y abre el archivo; si falla, lo dice en palabras. */
    fun runDownload(block: suspend () -> SavedFile) {
        downloading = true
        scope.launch {
            runCatching { block() }
                .onSuccess { WebFiles.finish(context, it) }
                .onFailure { failure ->
                    if (failure is CancellationException) throw failure
                    WebFiles.toast(context, if (failure is DownloadFailedException) failure.message.orEmpty() else failure.userMessage())
                }
            downloading = false
        }
    }

    /** El `blob:` solo existe dentro de la página: se le pide que lo lea y lo entregue por [ArtaWebBridge] (ver `handleBlob`). */
    fun readBlob(url: String, contentDisposition: String?, mime: String?) {
        val wv = host.webView ?: return
        val nonce = UUID.randomUUID().toString()
        host.blobRequests[nonce] = BlobRequest(fileNameFor(url, contentDisposition, mime), mime)
        downloading = true
        wv.evaluateJavascript(ArtaWebBridge.readBlobScript(nonce, url, mime), null)
        scope.launch {
            delay(BLOB_TIMEOUT_MS)
            if (host.blobRequests.remove(nonce) != null) {
                downloading = false
                WebFiles.toast(context, "No se pudo leer el archivo. Vuelve a intentarlo.")
            }
        }
    }

    /** La página entregó el `blob:` pedido (base64): se guarda y se abre como cualquier descarga. */
    fun handleBlob(nonce: String, mime: String, base64: String) {
        val request = host.blobRequests.remove(nonce) ?: return
        runDownload {
            val bytes = withContext(Dispatchers.Default) { decodeBase64(base64) } ?: throw IOException("El archivo es demasiado grande para bajarlo aquí.")
            WebFiles.saveInline(context, request.name, mime.ifBlank { request.mime }, bytes)
        }
    }

    fun handleBlobError(nonce: String) {
        if (host.blobRequests.remove(nonce) == null) return
        downloading = false
        WebFiles.toast(context, "No se pudo leer el archivo. Vuelve a intentarlo.")
    }

    /**
     * `navigator.share`: solo lo que pide el marco principal cuando es una página de la propia web (el puente ya descartó lo que no trae el
     * token del script de la app, o sea, lo de un `iframe` ajeno); se ignora lo que llegue de otra.
     */
    fun handleShare(json: String) {
        val page = host.webView?.url?.toUri()
        if (page == null || !isSameOrigin(page)) return
        val payload = parseSharePayload(json)
        if (payload == null) {
            WebFiles.toast(context, "No se pudo compartir.")
            return
        }
        scope.launch {
            runCatching { WebFiles.share(context, payload) }
                .onFailure { failure ->
                    if (failure is CancellationException) throw failure
                    WebFiles.toast(context, "No se pudo compartir.")
                }
        }
    }

    /**
     * Lo que la vista web pide bajar: `blob:` y `data:` se leen en la página; el mismo origen se baja con la sesión nativa (así entra
     * la entrega de PDF `/api/files/handoff/…`); lo de otro sitio va al navegador.
     */
    fun download(url: String, contentDisposition: String?, mime: String?) {
        val clean = url.trim()
        when {
            clean.startsWith("blob:", ignoreCase = true) -> readBlob(clean, contentDisposition, mime)
            clean.startsWith("data:", ignoreCase = true) -> {
                val inline = parseDataUrl(clean)
                if (inline == null) {
                    WebFiles.toast(context, "No se pudo leer el archivo.")
                } else {
                    runDownload { WebFiles.saveInline(context, fileNameFor(clean, contentDisposition, inline.mime), inline.mime, inline.bytes) }
                }
            }
            else -> {
                val uri = clean.toUri()
                if (!isSameOrigin(uri)) openExternal(context, uri) else runDownload { WebFiles.fetch(context, clean, contentDisposition, mime) }
            }
        }
    }

    /** true = la vista web no carga la URL (se abrió nativo, externo o como archivo). */
    fun handleNavigation(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase().orEmpty()
        if (scheme in setOf("blob", "data", "about", "javascript")) return false
        if (scheme != "http" && scheme != "https") {
            openExternal(context, uri)
            return true
        }
        if (!isSameOrigin(uri)) {
            openExternal(context, uri)
            return true
        }
        if (isLoginPath(uri.path)) {
            verifySession(fromLogin = true)
            return true
        }
        if (looksLikeFile(uri.path)) {
            download(uri.toString(), null, null)
            return true
        }
        val action = currentResolve(relativeOf(uri)) ?: return false
        host.lastInterceptAt = System.currentTimeMillis()
        action()
        return true
    }

    /** Navegación interna de la web (pushState) que no pasa por shouldOverrideUrlLoading. */
    fun onUrlChanged(view: WebView, url: String?) {
        val uri = url?.toUri() ?: return
        if (!isSameOrigin(uri)) return
        if (isLoginPath(uri.path)) {
            verifySession(fromLogin = true)
            return
        }
        val rel = relativeOf(uri)
        val action = currentResolve(rel)
        if (action == null) {
            currentPath = rel
            return
        }
        val now = System.currentTimeMillis()
        if (now - host.lastInterceptAt < 1_000) return
        host.lastInterceptAt = now
        if (view.canGoBack()) view.goBack() else currentNav.back()
        action()
    }

    /** Una ventana que la página quiso abrir (`window.open`, `target="_blank"`): la misma regla que una navegación, sin dejar la página. */
    fun openFromPopup(url: String) {
        val uri = url.toUri()
        when (uri.scheme?.lowercase().orEmpty()) {
            "about", "javascript", "" -> Unit
            "blob", "data" -> download(url, null, null)
            else -> if (!handleNavigation(uri)) host.webView?.loadUrl(url)
        }
    }

    BackHandler {
        val wv = host.webView
        if (wv != null && wv.canGoBack()) wv.goBack() else currentNav.back()
    }

    DisposableEffect(Unit) {
        onDispose {
            host.fileCallback?.onReceiveValue(null)
            host.fileCallback = null
            host.blobRequests.clear()
            host.webView?.apply {
                stopLoading()
                removeJavascriptInterface(ArtaWebBridge.NAME)
                destroy()
            }
            host.webView = null
        }
    }

    Scaffold(
        containerColor = Color.Transparent,
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        pageTitle.ifBlank { "ARTA" },
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        style = MaterialTheme.typography.titleMedium,
                    )
                },
                navigationIcon = {
                    IconButton(onClick = {
                        val wv = host.webView
                        if (wv != null && wv.canGoBack()) wv.goBack() else currentNav.back()
                    }) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Atrás") }
                },
                actions = {
                    Box {
                        IconButton(onClick = { menuOpen = true }) {
                            Icon(Icons.Outlined.MoreVert, contentDescription = "Más opciones")
                        }
                        DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                            DropdownMenuItem(
                                text = { Text("Recargar") },
                                leadingIcon = { Icon(Icons.Outlined.Refresh, null) },
                                onClick = {
                                    menuOpen = false
                                    error = null
                                    host.webView?.reload()
                                },
                            )
                            DropdownMenuItem(
                                text = { Text("Abrir en el navegador") },
                                leadingIcon = { Icon(Icons.AutoMirrored.Outlined.OpenInNew, null) },
                                onClick = {
                                    menuOpen = false
                                    openExternal(context, publicUrl().toUri())
                                },
                            )
                            DropdownMenuItem(
                                text = { Text("Compartir enlace") },
                                leadingIcon = { Icon(Icons.Outlined.Share, null) },
                                onClick = {
                                    menuOpen = false
                                    shareLink(context, publicUrl(), pageTitle)
                                },
                            )
                        }
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = ArtaColors.BgElev,
                    titleContentColor = ArtaColors.Text,
                    navigationIconContentColor = ArtaColors.Text,
                    actionIconContentColor = ArtaColors.Text,
                ),
            )
        },
    ) { padding ->
        // Borde a borde: el teclado ya no redimensiona la ventana; la web (formularios) sube con él.
        Column(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding).imePadding()) {
            when {
                downloading -> LinearProgressIndicator(Modifier.fillMaxWidth(), color = ArtaColors.Gold, trackColor = ArtaColors.Surface2)
                progress in 1..99 -> LinearProgressIndicator(
                    progress = { progress / 100f },
                    modifier = Modifier.fillMaxWidth(),
                    color = ArtaColors.Gold,
                    trackColor = ArtaColors.Surface2,
                )
                !loaded && error == null -> LinearProgressIndicator(Modifier.fillMaxWidth(), color = ArtaColors.Gold, trackColor = ArtaColors.Surface2)
            }
            val webBg = ArtaColors.Bg.toArgb()
            val spinner = ArtaColors.Gold.toArgb()
            val spinnerBg = ArtaColors.BgElev.toArgb()
            Box(Modifier.fillMaxSize()) {
                AndroidView(
                    modifier = Modifier.fillMaxSize(),
                    factory = { ctx ->
                        val wv = WebView(ctx)
                        configure(wv, webBg)
                        // Compartir y `blob:` (ver ArtaWebBridge): los métodos llegan en otro hilo; todo pasa al principal.
                        val main = Handler(Looper.getMainLooper())
                        wv.addJavascriptInterface(
                            ArtaWebBridge(
                                token = host.bridgeToken,
                                onShare = { json -> main.post { handleShare(json) } },
                                onBlob = { nonce, type, data -> main.post { handleBlob(nonce, type, data) } },
                                onBlobError = { nonce -> main.post { handleBlobError(nonce) } },
                            ),
                            ArtaWebBridge.NAME,
                        )
                        wv.setDownloadListener { url, _, contentDisposition, mimeType, _ ->
                            download(url, contentDisposition, mimeType)
                        }
                        wv.webViewClient = object : WebViewClient() {
                            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                                request.isForMainFrame && handleNavigation(request.url)

                            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                                error = null
                            }

                            /** `navigator.share` para la web de la app: en cuanto el documento nuevo se ve y otra vez al terminar. */
                            private fun installShim(view: WebView, url: String?) {
                                if (url != null && isSameOrigin(url.toUri())) view.evaluateJavascript(ArtaWebBridge.shim(host.bridgeToken), null)
                            }

                            override fun onPageCommitVisible(view: WebView, url: String?) {
                                installShim(view, url)
                            }

                            override fun onPageFinished(view: WebView, url: String?) {
                                installShim(view, url)
                                loaded = true
                                host.swipe?.isRefreshing = false
                                canGoBack = view.canGoBack()
                                WebSessionBridge.syncBack()
                            }

                            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                                canGoBack = view.canGoBack()
                                onUrlChanged(view, url)
                            }

                            override fun onReceivedError(view: WebView, request: WebResourceRequest, err: WebResourceError) {
                                if (!request.isForMainFrame) return
                                host.swipe?.isRefreshing = false
                                error = "No se pudo cargar la página. Revisa tu conexión."
                            }

                            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                                if (!isSameOrigin(request.url)) return
                                when {
                                    response.statusCode == 401 -> verifySession(fromLogin = false)
                                    request.isForMainFrame && response.statusCode >= 500 -> {
                                        host.swipe?.isRefreshing = false
                                        error = "El servidor tuvo un problema. Intenta de nuevo."
                                    }
                                }
                            }
                        }
                        wv.webChromeClient = object : WebChromeClient() {
                            override fun onProgressChanged(view: WebView, newProgress: Int) {
                                progress = newProgress
                            }

                            override fun onReceivedTitle(view: WebView, t: String?) {
                                if (!title.isNullOrBlank()) return
                                val clean = t?.trim().orEmpty()
                                if (clean.isNotBlank() && !clean.startsWith("http")) pageTitle = clean
                            }

                            /**
                             * `window.open` y `target="_blank"`: la ventana nueva solo sirve para saber a dónde iba. Se descarta y esa
                             * dirección pasa por las mismas reglas de siempre (archivo → se baja, otro sitio → navegador, panel → aquí).
                             */
                            override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
                                val transport = resultMsg.obj as? WebView.WebViewTransport ?: return false
                                val popup = WebView(ctx)
                                val handler = Handler(Looper.getMainLooper())
                                var routed = false
                                fun route(url: String?) {
                                    if (routed || url.isNullOrBlank() || url == "about:blank") return
                                    routed = true
                                    popup.stopLoading()
                                    openFromPopup(url)
                                    handler.post { popup.destroy() }
                                }
                                // `window.open('')` que nunca navega a nada: la ventana vacía no se queda viva.
                                handler.postDelayed({ if (!routed) popup.destroy() }, POPUP_TIMEOUT_MS)
                                popup.webViewClient = object : WebViewClient() {
                                    override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean {
                                        route(request.url.toString())
                                        return true
                                    }

                                    override fun onPageStarted(v: WebView, url: String?, favicon: Bitmap?) {
                                        route(url)
                                    }
                                }
                                transport.webView = popup
                                resultMsg.sendToTarget()
                                return true
                            }

                            override fun onShowFileChooser(
                                view: WebView,
                                callback: ValueCallback<Array<Uri>>,
                                params: FileChooserParams,
                            ): Boolean {
                                host.fileCallback?.onReceiveValue(null)
                                host.fileCallback = callback
                                val (intent, file, uri) = chooserIntent(ctx, params)
                                host.cameraFile = file
                                host.cameraUri = uri
                                return try {
                                    chooser.launch(intent)
                                    true
                                } catch (e: ActivityNotFoundException) {
                                    host.fileCallback = null
                                    callback.onReceiveValue(null)
                                    toast(ctx, "No hay una app para elegir archivos.")
                                    false
                                }
                            }
                        }
                        host.webView = wv
                        SwipeRefreshLayout(ctx).apply {
                            setColorSchemeColors(spinner)
                            setProgressBackgroundColorSchemeColor(spinnerBg)
                            // Solo con la página arriba del todo: si no, el gesto es scroll de la web.
                            setOnChildScrollUpCallback { _, _ -> wv.scrollY > 0 }
                            setOnRefreshListener {
                                error = null
                                wv.reload()
                            }
                            addView(wv, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
                            host.swipe = this
                        }
                    },
                )
                error?.let { message ->
                    ErrorState(message) {
                        error = null
                        if (host.webView?.url.isNullOrBlank()) load() else host.webView?.reload()
                    }
                }
            }
        }
    }

    LaunchedEffect(Unit) {
        while (host.webView == null) delay(16)
        load()
    }
}

@Composable
private fun ErrorState(message: String, onRetry: () -> Unit) {
    Column(
        Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
    ) {
        Icon(Icons.Outlined.CloudOff, contentDescription = null, tint = ArtaColors.Muted, modifier = Modifier.size(48.dp))
        Text("No se pudo abrir", style = MaterialTheme.typography.titleMedium)
        Text(message, color = ArtaColors.Muted, textAlign = TextAlign.Center, style = MaterialTheme.typography.bodyMedium)
        Button(onClick = onRetry) { Text("Reintentar") }
    }
}

@SuppressLint("SetJavaScriptEnabled")
private fun configure(wv: WebView, background: Int) {
    wv.setBackgroundColor(background)
    wv.settings.apply {
        javaScriptEnabled = true
        domStorageEnabled = true
        allowFileAccess = false
        allowContentAccess = true
        loadWithOverviewMode = true
        useWideViewPort = true
        // `window.open` y `target="_blank"` llegan a `onCreateWindow`, que los manda por las reglas de navegación (sin esto, con
        // `false`, la página cargaba el destino encima de sí misma y un `window.open` tras un `await` se perdía en silencio).
        setSupportMultipleWindows(true)
        javaScriptCanOpenWindowsAutomatically = true
        // La web detecta la app por `ArtaApp/` en el agente (`isArtaApp()`): así sube el PDF al API en vez de un enlace `blob:`.
        userAgentString = webViewUserAgent(userAgentString, ApiClient.userAgent)
    }
    CookieManager.getInstance().apply {
        setAcceptCookie(true)
        setAcceptThirdPartyCookies(wv, false)
    }
}

private fun isSameOrigin(uri: Uri): Boolean {
    val origin = ApiClient.originUrl
    if (!uri.scheme.equals(origin.scheme, ignoreCase = true)) return false
    if (!uri.host.equals(origin.host, ignoreCase = true)) return false
    val port = if (uri.port == -1) (if (origin.isHttps) 443 else 80) else uri.port
    return port == origin.port
}

private fun isLoginPath(path: String?): Boolean = path == "/login" || path?.startsWith("/login/") == true

/** `/ruta?query` sin el código de un solo uso. */
private fun relativeOf(uri: Uri): String {
    val query = uri.encodedQuery
        ?.split('&')
        ?.filterNot { it.startsWith(WebSessionBridge.HANDOFF_PARAM + "=") }
        ?.joinToString("&")
        ?.takeIf { it.isNotBlank() }
    return uri.encodedPath.orEmpty().ifBlank { "/" } + (query?.let { "?$it" } ?: "")
}

private fun chooserIntent(context: Context, params: WebChromeClient.FileChooserParams): Triple<Intent, File?, Uri?> {
    val content = runCatching { params.createIntent() }.getOrNull()
        ?: Intent(Intent.ACTION_GET_CONTENT).setType("*/*")
    content.addCategory(Intent.CATEGORY_OPENABLE)
    if (params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
        content.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
    }
    val accepts = params.acceptTypes.orEmpty().map { it.trim().lowercase() }.filter { it.isNotBlank() }
    val wantsImages = accepts.isEmpty() || accepts.any { it.startsWith("image") || it == "*/*" || it.startsWith(".jp") || it == ".png" }
    val extras = mutableListOf<Intent>()
    var file: File? = null
    var uri: Uri? = null
    if (wantsImages) {
        runCatching {
            val dir = File(context.cacheDir, "chat-capture").apply { mkdirs() }
            val f = File(dir, "web-${System.currentTimeMillis()}.jpg")
            val u = FileProvider.getUriForFile(context, "${context.packageName}.files", f)
            extras += Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, u)
                clipData = ClipData.newRawUri("", u)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            extras += Intent(Intent.ACTION_PICK, MediaStore.Images.Media.EXTERNAL_CONTENT_URI)
            file = f
            uri = u
        }
    }
    val chooser = Intent.createChooser(content, "Adjuntar archivo")
    if (extras.isNotEmpty()) chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, extras.toTypedArray())
    return Triple(chooser, file, uri)
}

private fun pickedUris(resultCode: Int, data: Intent?, cameraFile: File?, cameraUri: Uri?): Array<Uri>? {
    if (resultCode != Activity.RESULT_OK) return null
    data?.clipData?.let { clip ->
        if (clip.itemCount > 0) return Array(clip.itemCount) { clip.getItemAt(it).uri }
    }
    data?.data?.let { return arrayOf(it) }
    if (cameraFile != null && cameraUri != null && cameraFile.length() > 0) return arrayOf(cameraUri)
    return null
}

private fun openExternal(context: Context, uri: Uri) {
    val intent = if (uri.scheme == "intent") {
        runCatching { Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME) }.getOrNull()
    } else {
        Intent(Intent.ACTION_VIEW, uri)
    } ?: return
    try {
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (e: ActivityNotFoundException) {
        toast(context, "No hay una app para abrir este enlace.")
    }
}

private fun shareLink(context: Context, url: String, title: String) {
    val send = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, url)
        if (title.isNotBlank()) putExtra(Intent.EXTRA_SUBJECT, title)
    }
    context.startActivity(Intent.createChooser(send, "Compartir enlace").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}

private fun toast(context: Context, message: String) {
    Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
}
