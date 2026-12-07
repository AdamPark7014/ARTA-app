package com.artaproducciones.ops.ui.web

import org.json.JSONArray
import org.json.JSONObject
import java.net.URLDecoder
import java.util.Base64
import java.util.Locale

/*
 * Reglas puras de las descargas y de «Compartir» de la vista web dentro de la app (ronda 11, pedido de Adam 07-12-2026: «que todo eso
 * ya quede perfecto en las aplicaciones»; «le puse descargar pdf y no se descargó»). Sin Android: se prueban en la JVM
 * (`WebFileRulesTest`). Lo que toca el WebView, el sistema de archivos o las actividades vive en `WebFiles.kt` y `ArtaWebScreen.kt`.
 *
 * De punta a punta, para un PDF de la web (órdenes de compra, Boletera, Campaña, Convenios):
 *  1. La web detecta la app por `ArtaApp/` en el agente de usuario (`apps/web/lib/platform.ts › isArtaApp`), sube el PDF ya hecho a
 *     `POST /api/files/handoff` y navega a `/api/files/handoff/<token>/<nombre>.pdf` (`apps/web/lib/pdf-kit.ts › downloadBlob`).
 *  2. Esa navegación pasa por `shouldOverrideUrlLoading`: es del mismo origen y parece archivo ([looksLikeFile]), así que no se
 *     carga: se baja con la sesión nativa, se guarda en Descargas (Android 10+) y se abre en el visor del teléfono o, si no hay,
 *     en la hoja de compartir.
 *  3. Lo que la página arme con `blob:` o `data:` (enlaces `<a download>`, `window.open(blob)`) se lee dentro de la página y llega a
 *     la app como base64 (`ArtaWebBridge`), y `navigator.share` se reemplaza por la hoja de compartir del sistema.
 */

/** Marca que la web busca en el agente de usuario para saber que corre dentro de la app (`isArtaApp()` en `apps/web/lib/platform.ts`). */
internal const val APP_AGENT_MARKER = "ArtaApp/"

/**
 * Agente de usuario del WebView: el del sistema (Chrome) y, al final, el de la app (`ArtaApp/1.0.7 (Android 14; samsung SM-A536B)`).
 * Al final y no al inicio: es la convención de los WebView que envuelven una app y no rompe a quien lee el agente esperando
 * `Mozilla/5.0` primero. La web solo busca la marca con `includes`, así que el sitio no cambia.
 */
internal fun webViewUserAgent(systemAgent: String?, appAgent: String): String {
    val app = if (appAgent.contains(APP_AGENT_MARKER)) appAgent.trim() else APP_AGENT_MARKER + appAgent.trim()
    val system = systemAgent?.trim().orEmpty()
    return when {
        system.contains(APP_AGENT_MARKER) -> system
        system.isEmpty() -> app
        else -> "$system $app"
    }
}

/** Ruta de entrega de los PDF que la web arma en el navegador (`apps/api/src/files/file-handoff.controller.ts`). */
internal const val HANDOFF_PATH_PREFIX = "/api/files/handoff/"

private val FILE_EXTENSIONS = setOf("pdf", "xlsx", "xls", "docx", "doc", "pptx", "csv", "zip", "png", "jpg", "jpeg", "ics")

/** ¿La ruta de una navegación del mismo origen es un archivo y no una página? Se baja en vez de cargarse. */
internal fun looksLikeFile(path: String?): Boolean {
    val clean = path.orEmpty()
    if (clean.startsWith("/uploads/") || clean.startsWith(HANDOFF_PATH_PREFIX)) return true
    return clean.substringAfterLast('/').substringAfterLast('.', "").lowercase(Locale.ROOT) in FILE_EXTENSIONS
}

/**
 * ¿Lo que contestó el servidor a una petición de archivo es una página y no el archivo? (R12, defecto 9a.) Con la sesión vencida el servidor
 * suele contestar 200 con la página de entrada (o redirigir a ella) en vez de un 401, y guardarla con nombre `.pdf` dejaba un archivo que
 * ningún visor abre. Es una página si el tipo declarado es HTML y se pidió algo que parece archivo (`/uploads/…`, la entrega de PDF o una
 * extensión de archivo); un `.html` que la persona sí pidió ([name] termina en `.html`) se baja normal.
 */
internal fun isPageInsteadOfFile(url: String, declaredMime: String?, name: String): Boolean {
    val type = declaredMime?.substringBefore(';')?.trim()?.lowercase(Locale.ROOT).orEmpty()
    if (type != "text/html" && type != "application/xhtml+xml") return false
    val extension = name.substringAfterLast('.', "").lowercase(Locale.ROOT)
    if (extension == "html" || extension == "htm") return false
    val path = runCatching { java.net.URI(url).rawPath }.getOrNull()
    return looksLikeFile(path) || extension in FILE_EXTENSIONS
}

/** ¿El `share` del puente viene del script que la app inyectó en el marco principal? (Mismo [expected] que el del [received].) */
internal fun isShareAllowed(expected: String, received: String): Boolean = expected.isNotEmpty() && expected == received

// ─── Nombres y tipos ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

private val MIME_BY_EXTENSION = mapOf(
    "pdf" to "application/pdf",
    "csv" to "text/csv",
    "txt" to "text/plain",
    "ics" to "text/calendar",
    "zip" to "application/zip",
    "png" to "image/png",
    "jpg" to "image/jpeg",
    "jpeg" to "image/jpeg",
    "webp" to "image/webp",
    "gif" to "image/gif",
    "xls" to "application/vnd.ms-excel",
    "xlsx" to "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "doc" to "application/msword",
    "docx" to "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "ppt" to "application/vnd.ms-powerpoint",
    "pptx" to "application/vnd.openxmlformats-officedocument.presentationml.presentation",
)

/** Tipo de un archivo por su extensión, o null si no se conoce. */
internal fun mimeForName(name: String): String? = MIME_BY_EXTENSION[name.substringAfterLast('.', "").lowercase(Locale.ROOT)]

/** Extensión (sin punto) de un tipo, o null si no se conoce. */
internal fun extensionForMime(mime: String?): String? {
    val clean = mime?.substringBefore(';')?.trim()?.lowercase(Locale.ROOT).orEmpty()
    if (clean.isEmpty()) return null
    return when (clean) {
        "image/jpg" -> "jpg"
        else -> MIME_BY_EXTENSION.entries.firstOrNull { it.value == clean }?.key
    }
}

private val UNSAFE_NAME_CHARS = Regex("""[\\/:*?"<>|\u0000-\u001f]""")
private const val MAX_NAME_LENGTH = 120
internal const val DEFAULT_FILE_NAME = "documento"

/**
 * Nombre seguro para guardar y compartir: sin separadores de carpeta ni caracteres que Android rechaza, de largo razonable, y con
 * la extensión de su tipo cuando no la trae (el visor decide qué es por la extensión).
 */
internal fun safeFileName(raw: String?, mime: String? = null): String {
    var base = raw.orEmpty().replace(UNSAFE_NAME_CHARS, "_").trim().trim('.').trim()
    if (base.isEmpty()) base = DEFAULT_FILE_NAME
    if (base.length > MAX_NAME_LENGTH) {
        val ext = base.substringAfterLast('.', "").takeIf { it.length in 1..8 }
        base = if (ext != null) base.take(MAX_NAME_LENGTH - ext.length - 1) + "." + ext else base.take(MAX_NAME_LENGTH)
    }
    // «Orden v1.2» no tiene extensión (la cola «2» es solo números): sin letra no cuenta.
    val hasExtension = base.substringAfterLast('.', "").let { it.length in 1..8 && it.all(Char::isLetterOrDigit) && it.any(Char::isLetter) }
    if (!hasExtension) extensionForMime(mime)?.let { base = "$base.$it" }
    return base
}

private val NAME_EXTENDED = Regex("""filename\*\s*=\s*([^';]*)'[^']*'([^;]+)""", RegexOption.IGNORE_CASE)
private val NAME_QUOTED = Regex("""filename\s*=\s*"([^"]*)"""", RegexOption.IGNORE_CASE)
private val NAME_PLAIN = Regex("""filename\s*=\s*([^;]+)""", RegexOption.IGNORE_CASE)

/**
 * Nombre del archivo que baja la vista web: el de `Content-Disposition` (con acentos en `filename*=UTF-8''…` o entre comillas), el
 * último tramo de la URL y, si nada sirve, «documento» con la extensión del tipo.
 */
internal fun fileNameFor(url: String, contentDisposition: String?, mime: String?): String {
    val disposition = contentDisposition.orEmpty()
    val fromHeader = NAME_EXTENDED.find(disposition)?.let { m ->
        runCatching { URLDecoder.decode(m.groupValues[2].trim().replace("+", "%2B"), m.groupValues[1].ifBlank { "UTF-8" }) }.getOrNull()
    } ?: NAME_QUOTED.find(disposition)?.groupValues?.get(1)
        ?: NAME_PLAIN.find(disposition)?.groupValues?.get(1)?.trim()
    val fromUrl by lazy {
        val last = url.substringBefore('#').substringBefore('?').trimEnd('/').substringAfterLast('/')
        runCatching { URLDecoder.decode(last.replace("+", "%2B"), "UTF-8") }.getOrDefault(last)
    }
    val raw = fromHeader?.takeIf { it.isNotBlank() } ?: fromUrl.takeIf { !url.startsWith("blob:") && !url.startsWith("data:") && it.isNotBlank() }
    return safeFileName(raw, mime)
}

// ─── data: ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Tope de lo que se lee de una página (`data:` o `blob:`): más de esto no cabe en memoria con comodidad. */
internal const val MAX_INLINE_BYTES = 25 * 1024 * 1024

internal class InlineFile(val mime: String, val bytes: ByteArray)

/** Contenido de una URL `data:` (con o sin base64). Null si no es `data:`, está mal formada o pasa de [maxBytes]. */
internal fun parseDataUrl(url: String, maxBytes: Int = MAX_INLINE_BYTES): InlineFile? {
    if (!url.startsWith("data:", ignoreCase = true)) return null
    val comma = url.indexOf(',')
    if (comma < 0) return null
    val parts = url.substring(5, comma).split(';')
    val mime = parts.first().trim().lowercase(Locale.ROOT).ifEmpty { "text/plain" }
    val isBase64 = parts.drop(1).any { it.trim().equals("base64", ignoreCase = true) }
    val payload = url.substring(comma + 1)
    return runCatching {
        val bytes = if (isBase64) {
            decodeBase64(URLDecoder.decode(payload.replace("+", "%2B"), "UTF-8"), maxBytes)
        } else {
            URLDecoder.decode(payload.replace("+", "%2B"), "UTF-8").toByteArray(Charsets.UTF_8)
        }
        if (bytes == null || bytes.size > maxBytes) null else InlineFile(mime, bytes)
    }.getOrNull()
}

/** Base64 tolerante a saltos de línea y a espacios; null si pasaría de [maxBytes] o no es base64. */
internal fun decodeBase64(text: String, maxBytes: Int = MAX_INLINE_BYTES): ByteArray? {
    if (text.length / 4 * 3 > maxBytes + 3) return null
    return runCatching { Base64.getMimeDecoder().decode(text) }.getOrNull()?.takeIf { it.size <= maxBytes }
}

// ─── Errores ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Aviso en palabras cuando el servidor no entrega el archivo (el de la entrega de PDF vence a los pocos minutos). */
internal fun downloadFailureMessage(code: Int): String = when (code) {
    404, 410 -> "Este archivo ya venció. Vuelve a generarlo."
    401 -> "Tu sesión terminó. Entra otra vez para bajar el archivo."
    403 -> "No tienes permiso para bajar este archivo."
    in 500..599 -> "El servidor tuvo un problema. Intenta de nuevo."
    else -> "No se pudo bajar el archivo ($code)."
}

/** El servidor respondió con error; [message] ya está en palabras (no es «sin conexión»). */
internal class DownloadFailedException(val code: Int) : Exception(downloadFailureMessage(code))

// ─── Compartir (navigator.share) ───────────────────────────────────────────────────────────────────────────────────────────────────

internal class SharedFileData(val name: String, val mime: String, val bytes: ByteArray)

/** Lo que la página pide compartir con `navigator.share({ title, text, url, files })`. */
internal class SharePayload(val title: String, val text: String, val url: String, val files: List<SharedFileData>) {
    /** El texto del mensaje: el texto, el título si no hay y la liga, sin repetir lo que ya está. */
    fun message(): String {
        val lines = mutableListOf<String>()
        val body = text.ifBlank { if (files.isEmpty()) title else "" }
        if (body.isNotBlank()) lines += body.trim()
        if (url.isNotBlank() && lines.none { it.contains(url) }) lines += url.trim()
        return lines.joinToString("\n")
    }

    val isEmpty: Boolean get() = title.isBlank() && text.isBlank() && url.isBlank() && files.isEmpty()
}

/**
 * Lee el JSON que arma el script de la página: `{ title, text, url, files: [{ name, type, data }] }` con `data` en base64. Null si no
 * es JSON, no trae nada que compartir o los archivos pasan de [MAX_INLINE_BYTES] en total.
 */
internal fun parseSharePayload(json: String): SharePayload? = runCatching {
    val o = JSONObject(json)
    val files = mutableListOf<SharedFileData>()
    var total = 0L
    val array: JSONArray? = o.optJSONArray("files")
    if (array != null) {
        for (i in 0 until array.length()) {
            val f = array.optJSONObject(i) ?: continue
            val mime = f.optString("type").ifBlank { mimeForName(f.optString("name")) ?: "application/octet-stream" }
            val bytes = decodeBase64(f.optString("data")) ?: return@runCatching null
            total += bytes.size
            if (total > MAX_INLINE_BYTES) return@runCatching null
            files += SharedFileData(safeFileName(f.optString("name"), mime), mime, bytes)
        }
    }
    SharePayload(o.optString("title"), o.optString("text"), o.optString("url"), files).takeUnless { it.isEmpty }
}.getOrNull()
