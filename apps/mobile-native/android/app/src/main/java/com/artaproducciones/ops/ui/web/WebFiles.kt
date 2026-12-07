package com.artaproducciones.ops.ui.web

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.JavascriptInterface
import android.widget.Toast
import androidx.annotation.RequiresApi
import androidx.core.content.FileProvider
import com.artaproducciones.ops.data.api.ApiClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.io.IOException

/**
 * Un archivo ya bajado a la caché de la app ([file], visible a otras apps solo por `FileProvider`). [inDownloads]: además quedó
 * una copia en la carpeta Descargas del teléfono (Android 10 en adelante).
 */
internal class SavedFile(val file: File, val name: String, val mime: String, val inDownloads: Boolean = false, val alreadyThere: Boolean = false)

/**
 * Descargas y «Compartir» de la vista web (ver `WebFileRules.kt`): baja con la sesión nativa, guarda, abre y comparte. Las funciones
 * `suspend` trabajan en IO y se pueden llamar desde el hilo principal.
 */
internal object WebFiles {
    /** Misma carpeta que los adjuntos del chat: ya está en `res/xml/file_paths.xml` como `chat_files`. */
    private const val CACHE_DIR = "chat-files"

    /** Subcarpeta de Descargas donde quedan los archivos de la app. */
    private const val DOWNLOADS_SUBDIR = "ARTA"

    /** Baja [url] (del mismo origen) con la cookie de sesión de la app. Lanza [DownloadFailedException] si el servidor lo rechaza. */
    suspend fun fetch(context: Context, url: String, contentDisposition: String?, mime: String?): SavedFile =
        withContext(Dispatchers.IO) {
            ApiClient.http.newCall(Request.Builder().url(url).build()).execute().use { res ->
                if (!res.isSuccessful) throw DownloadFailedException(res.code)
                val body = res.body ?: throw IOException("El archivo llegó vacío.")
                val declared = body.contentType()?.let { "${it.type}/${it.subtype}" } ?: mime?.takeIf { it.isNotBlank() }
                val name = fileNameFor(url, res.header("Content-Disposition") ?: contentDisposition, declared)
                // R12 (defecto 9a): con la sesión vencida el servidor suele contestar 200 con la página de entrada (o el redirect a ella)
                // en lugar de un 401: eso no es el archivo. Se trata como sesión terminada y no se guarda HTML con nombre `.pdf`.
                if (isPageInsteadOfFile(url, declared, name)) throw DownloadFailedException(401)
                val type = resolveMime(declared, name)
                val file = cacheFile(context, name)
                body.byteStream().use { input -> file.outputStream().use { input.copyTo(it) } }
                if (file.length() == 0L) throw IOException("El archivo llegó vacío.")
                saveCopy(context, file, name, type)
            }
        }

    /** Guarda lo que la página armó en memoria (`data:` o `blob:`). */
    suspend fun saveInline(context: Context, name: String, mime: String?, bytes: ByteArray): SavedFile =
        withContext(Dispatchers.IO) {
            if (bytes.isEmpty()) throw IOException("El archivo llegó vacío.")
            val safe = safeFileName(name, mime)
            val type = resolveMime(mime, safe)
            val file = cacheFile(context, safe)
            file.writeBytes(bytes)
            saveCopy(context, file, safe, type)
        }

    /** Lo que se hace con un archivo recién bajado: aviso de dónde quedó y a abrirlo (o a compartirlo si no hay visor). */
    fun finish(context: Context, saved: SavedFile) {
        toast(
            context,
            when {
                saved.alreadyThere -> "Ya estaba en Descargas/$DOWNLOADS_SUBDIR: ${saved.name}"
                saved.inDownloads -> "Guardado en Descargas/$DOWNLOADS_SUBDIR: ${saved.name}"
                else -> "Descargado: ${saved.name}"
            },
        )
        open(context, saved)
    }

    /** Abre el archivo con el visor del teléfono; sin visor para ese tipo, abre la hoja de compartir para mandarlo a otra app. */
    fun open(context: Context, saved: SavedFile) {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", saved.file)
        val view = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, saved.mime)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(view)
        } catch (e: ActivityNotFoundException) {
            startShare(context, listOf(saved), text = null, subject = saved.name)
        }
    }

    /** `navigator.share`: texto, liga y archivos en la hoja de compartir del sistema. */
    suspend fun share(context: Context, payload: SharePayload) {
        val files = withContext(Dispatchers.IO) {
            payload.files.map { f ->
                val type = resolveMime(f.mime, f.name)
                val file = cacheFile(context, f.name)
                file.writeBytes(f.bytes)
                SavedFile(file, f.name, type)
            }
        }
        startShare(context, files, text = payload.message().ifBlank { null }, subject = payload.title.ifBlank { null })
    }

    private fun startShare(context: Context, files: List<SavedFile>, text: String?, subject: String?) {
        val uris = files.map { FileProvider.getUriForFile(context, "${context.packageName}.files", it.file) }
        val send = when (uris.size) {
            0 -> Intent(Intent.ACTION_SEND).setType("text/plain")
            1 -> Intent(Intent.ACTION_SEND).setType(files.first().mime).putExtra(Intent.EXTRA_STREAM, uris.first())
            else -> Intent(Intent.ACTION_SEND_MULTIPLE)
                .setType(files.map { it.mime }.distinct().singleOrNull() ?: "*/*")
                .putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(uris))
        }
        text?.let { send.putExtra(Intent.EXTRA_TEXT, it) }
        subject?.let { send.putExtra(Intent.EXTRA_SUBJECT, it) }
        if (uris.isNotEmpty()) {
            // Sin `clipData` el permiso de lectura no llega al destino que escoja la hoja de compartir.
            send.clipData = ClipData.newRawUri("", uris.first()).also { clip -> uris.drop(1).forEach { clip.addItem(ClipData.Item(it)) } }
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        try {
            context.startActivity(Intent.createChooser(send, "Compartir").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: ActivityNotFoundException) {
            toast(context, "No hay una app para compartir.")
        }
    }

    /** El tipo que el visor entiende: el declarado, salvo que sea genérico y la extensión diga más. */
    private fun resolveMime(declared: String?, name: String): String {
        val clean = declared?.substringBefore(';')?.trim()?.lowercase().orEmpty()
        val byName = mimeForName(name)
        return when {
            clean.isEmpty() || clean == "application/octet-stream" || clean == "binary/octet-stream" -> byName ?: "application/octet-stream"
            else -> clean
        }
    }

    private fun cacheFile(context: Context, name: String): File = File(File(context.cacheDir, CACHE_DIR).apply { mkdirs() }, name)

    /** El archivo ya en la caché, más su copia en Descargas si hace falta (ver [copyToDownloads]). */
    private fun saveCopy(context: Context, file: File, name: String, mime: String): SavedFile {
        val copy = copyToDownloads(context, file, name, mime)
        return SavedFile(file, name, mime, inDownloads = copy != DownloadsCopy.NONE, alreadyThere = copy == DownloadsCopy.ALREADY)
    }

    private enum class DownloadsCopy { NONE, SAVED, ALREADY }

    /**
     * Copia a Descargas/ARTA con MediaStore (sin permisos, Android 10+). En versiones anteriores solo se abre desde la caché.
     *
     * R12 (defecto 9b): antes cada toque en «Descargar PDF» insertaba otra copia (`orden.pdf`, `orden (1).pdf`, `orden (2).pdf`). Si en
     * Descargas/ARTA ya hay un archivo de la app con el mismo nombre y el mismo tamaño no se vuelve a copiar: se avisa «Ya estaba».
     */
    private fun copyToDownloads(context: Context, file: File, name: String, mime: String): DownloadsCopy {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return DownloadsCopy.NONE
        val resolver = context.contentResolver
        if (existsInDownloads(resolver, name, file.length())) return DownloadsCopy.ALREADY
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, name)
            put(MediaStore.Downloads.MIME_TYPE, mime)
            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + DOWNLOADS_SUBDIR)
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val target = runCatching { resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) }.getOrNull() ?: return DownloadsCopy.NONE
        return try {
            val out = resolver.openOutputStream(target) ?: throw IOException("Sin destino en Descargas.")
            out.use { stream -> file.inputStream().use { it.copyTo(stream) } }
            resolver.update(target, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
            DownloadsCopy.SAVED
        } catch (e: Exception) {
            runCatching { resolver.delete(target, null, null) }
            DownloadsCopy.NONE
        }
    }

    /** ¿Ya hay en Descargas/ARTA un archivo de la app con este nombre y este tamaño? (La app solo ve los que ella misma guardó.) */
    @RequiresApi(Build.VERSION_CODES.Q)
    private fun existsInDownloads(resolver: android.content.ContentResolver, name: String, size: Long): Boolean = runCatching {
        val selection = "${MediaStore.Downloads.DISPLAY_NAME} = ? AND ${MediaStore.Downloads.RELATIVE_PATH} = ? AND ${MediaStore.Downloads.SIZE} = ?"
        val args = arrayOf(name, Environment.DIRECTORY_DOWNLOADS + "/" + DOWNLOADS_SUBDIR + "/", size.toString())
        resolver.query(MediaStore.Downloads.EXTERNAL_CONTENT_URI, arrayOf(MediaStore.Downloads._ID), selection, args, null)?.use { it.count > 0 } ?: false
    }.getOrDefault(false)

    fun toast(context: Context, message: String) {
        Toast.makeText(context, message, Toast.LENGTH_LONG).show()
    }
}

/**
 * Lo que la página puede pedirle a la app (`window.ArtaNative`): compartir (`navigator.share`) y entregar un `blob:` que solo ella
 * puede leer. Los métodos llegan en un hilo del puente, no en el principal: los lambdas de quien lo crea deben pasarse a él.
 */
internal class ArtaWebBridge(
    /**
     * R12 (defecto 9c): `addJavascriptInterface` expone el puente a TODOS los marcos, también a un `iframe` de otro sitio dentro de una
     * página propia. Solo el marco principal recibe el script de [shim], que lleva este [token] (un valor al azar por vista web) y lo
     * manda con cada `share`: lo que llegue sin él (un `iframe` ajeno llamando a `ArtaNative.share` directo) se descarta.
     */
    private val token: String,
    private val onShare: (json: String) -> Unit,
    private val onBlob: (nonce: String, mime: String, base64: String) -> Unit,
    private val onBlobError: (nonce: String) -> Unit,
) {
    @JavascriptInterface
    fun share(token: String, json: String) {
        if (isShareAllowed(this.token, token)) onShare(json)
    }

    @JavascriptInterface
    fun blob(nonce: String, mime: String, base64: String) = onBlob(nonce, mime, base64)

    @JavascriptInterface
    fun blobError(nonce: String) = onBlobError(nonce)

    companion object {
        const val NAME = "ArtaNative"

        /**
         * Reemplaza `navigator.share` y `navigator.canShare` (el WebView de Android no los trae) por la hoja de compartir del sistema,
         * con archivos. Se inyecta en cada documento del mismo origen; la app descarta lo que llegue de otra página.
         */
        fun shim(token: String): String = """
            (function () {
              var B = window.$NAME;
              var T = ${JSONObject.quote(token)};
              if (!B || window.__artaShim) return;
              window.__artaShim = true;
              function toBase64(file) {
                return new Promise(function (ok, fail) {
                  var r = new FileReader();
                  r.onload = function () { var s = String(r.result || ''); ok(s.slice(s.indexOf(',') + 1)); };
                  r.onerror = function () { fail(r.error); };
                  r.readAsDataURL(file);
                });
              }
              function hasContent(data) {
                return !!data && !!(data.title || data.text || data.url || (data.files && data.files.length));
              }
              navigator.canShare = function (data) { return hasContent(data); };
              navigator.share = function (data) {
                if (!hasContent(data)) return Promise.reject(new TypeError('Nada que compartir'));
                var files = Array.prototype.slice.call(data.files || []);
                return Promise.all(files.map(function (f) {
                  return toBase64(f).then(function (d) { return { name: f.name, type: f.type, data: d }; });
                })).then(function (list) {
                  B.share(T, JSON.stringify({ title: data.title || '', text: data.text || '', url: data.url || '', files: list }));
                });
              };
            })();
        """.trimIndent()

        /** Lee en la página el `blob:` [url] (solo ella puede) y se lo entrega a [NAME] junto con el [nonce] que la app espera. */
        fun readBlobScript(nonce: String, url: String, fallbackMime: String?): String = """
            (function (nonce, url, fallbackMime) {
              var B = window.$NAME;
              if (!B) return;
              var x = new XMLHttpRequest();
              x.open('GET', url);
              x.responseType = 'blob';
              x.onload = function () {
                var blob = x.response;
                if (!blob) { B.blobError(nonce); return; }
                var r = new FileReader();
                r.onload = function () {
                  var s = String(r.result || '');
                  B.blob(nonce, blob.type || fallbackMime || '', s.slice(s.indexOf(',') + 1));
                };
                r.onerror = function () { B.blobError(nonce); };
                r.readAsDataURL(blob);
              };
              x.onerror = function () { B.blobError(nonce); };
              x.send();
            })(${JSONObject.quote(nonce)}, ${JSONObject.quote(url)}, ${JSONObject.quote(fallbackMime.orEmpty())});
        """.trimIndent()
    }
}
