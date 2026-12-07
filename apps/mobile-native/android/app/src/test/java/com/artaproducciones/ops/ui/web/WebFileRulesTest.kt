package com.artaproducciones.ops.ui.web

import java.util.Base64
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Descargas y «Compartir» de la vista web dentro de la app (ronda 11, pedido de Adam 07-12-2026): las reglas que no necesitan
 * Android. El camino del PDF (órdenes de compra, Boletera, Campaña y Convenios) es: agente `ArtaApp/` → la web sube el PDF a
 * `/api/files/handoff` → navega a `/api/files/handoff/<token>/<nombre>.pdf` → la app lo baja con su sesión y lo abre.
 */
class WebFileRulesTest {
    private fun b64(text: String) = Base64.getEncoder().encodeToString(text.toByteArray())

    // ─── Agente de usuario ───────────────────────────────────────────────────────────────────────────────────────────────────────

    private val chrome = "Mozilla/5.0 (Linux; Android 14; SM-A536B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36"
    private val app = "ArtaApp/1.0.7 (Android 14; samsung SM-A536B)"

    @Test
    fun theWebViewAgentCarriesTheMarkerTheWebLooksFor() {
        val agent = webViewUserAgent(chrome, app)
        // La web usa `includes('ArtaApp/')` (`apps/web/lib/platform.ts` y `apps/web/app/(app)/layout.tsx`).
        assertTrue(agent.contains(APP_AGENT_MARKER))
        assertTrue(agent.startsWith("Mozilla/5.0"))
        assertTrue(agent.endsWith(app))
        // Sigue pareciendo un Android móvil para quien lee el agente (el API lo marca «Móvil» con /Mobile|Android|iPhone/).
        assertTrue(Regex("Mobile|Android|iPhone", RegexOption.IGNORE_CASE).containsMatchIn(agent))
    }

    @Test
    fun theMarkerIsNeverDuplicatedAndAlwaysThere() {
        assertEquals(1, Regex("ArtaApp/").findAll(webViewUserAgent(webViewUserAgent(chrome, app), app)).count())
        assertTrue(webViewUserAgent(null, app).contains("ArtaApp/"))
        assertTrue(webViewUserAgent(chrome, "1.0.7 (Android 14)").contains("ArtaApp/1.0.7"))
        assertEquals(app, webViewUserAgent("  ", app))
    }

    // ─── Qué es un archivo ───────────────────────────────────────────────────────────────────────────────────────────────────────

    @Test
    fun theHandoffUrlAndUploadsAreFiles() {
        assertTrue(looksLikeFile("/api/files/handoff/3f9a/Orden%20de%20compra.pdf"))
        // Aunque el nombre perdiera la extensión, la ruta de entrega es siempre un archivo.
        assertTrue(looksLikeFile("/api/files/handoff/3f9a/documento"))
        assertTrue(looksLikeFile("/uploads/evento/cartel"))
        assertTrue(looksLikeFile("/exports/Reporte.XLSX"))
        assertTrue(looksLikeFile("/calendar/evento.ics"))
    }

    @Test
    fun pagesAreNotFiles() {
        assertFalse(looksLikeFile("/purchase-orders/abc"))
        assertFalse(looksLikeFile("/events/123/boletera"))
        assertFalse(looksLikeFile("/"))
        assertFalse(looksLikeFile(null))
    }

    // ─── Nombres ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    @Test
    fun theNameComesFromTheHandoffHeaderWithAccents() {
        // Lo que manda `file-handoff.controller.ts`: ASCII entre comillas y el real en `filename*`.
        val header = "attachment; filename=\"Cotizacion.pdf\"; filename*=UTF-8''Cotizaci%C3%B3n%20Noche%20de%20Boleros.pdf"
        assertEquals(
            "Cotización Noche de Boleros.pdf",
            fileNameFor("https://arta.artaproducciones.com/api/files/handoff/t0k3n/Cotizaci%C3%B3n.pdf", header, "application/pdf"),
        )
    }

    @Test
    fun theNameFallsBackToTheQuotedFilenameThenToTheUrl() {
        assertEquals("OC-0042.pdf", fileNameFor("https://x.mx/api/files/handoff/t/algo.pdf", "attachment; filename=\"OC-0042.pdf\"", "application/pdf"))
        assertEquals("OC 0042.pdf", fileNameFor("https://x.mx/api/files/handoff/t/OC%200042.pdf?x=1#y", null, "application/pdf"))
        assertEquals("plano.pdf", fileNameFor("https://x.mx/uploads/plano.pdf", "attachment; filename=plano.pdf; size=3", null))
    }

    @Test
    fun aBlobWithoutNameGetsADocumentNameWithItsExtension() {
        assertEquals("documento.pdf", fileNameFor("blob:https://arta.artaproducciones.com/9d2e", null, "application/pdf"))
        assertEquals("Boletera.pdf", fileNameFor("blob:https://arta.artaproducciones.com/9d2e", "attachment; filename=\"Boletera\"", "application/pdf"))
        assertEquals("documento", fileNameFor("blob:https://arta.artaproducciones.com/9d2e", null, null))
    }

    @Test
    fun unsafeNamesCannotLeaveTheFolder() {
        assertEquals("_.._etc_passwd.pdf", safeFileName("/../etc/passwd", "application/pdf"))
        assertFalse(safeFileName("../../secreto.pdf").contains('/'))
        assertFalse(safeFileName("a\\b:c*d?e\"f<g>h|i.pdf").any { it in "\\/:*?\"<>|" })
        assertEquals("documento.pdf", safeFileName("..", "application/pdf"))
        assertEquals("documento", safeFileName("   "))
    }

    @Test
    fun aNameWithoutExtensionGetsTheOneOfItsType() {
        assertEquals("Reporte.pdf", safeFileName("Reporte", "application/pdf"))
        assertEquals("Reporte.pdf", safeFileName("Reporte", "application/pdf; charset=binary"))
        assertEquals("Orden v1.2.pdf", safeFileName("Orden v1.2", "application/pdf"))
        assertEquals("Reporte.xlsx", safeFileName("Reporte.xlsx", "application/pdf"))
    }

    @Test
    fun aVeryLongNameKeepsItsExtension() {
        val long = "a".repeat(300) + ".pdf"
        val name = safeFileName(long, "application/pdf")
        assertTrue(name.length <= 120)
        assertTrue(name.endsWith(".pdf"))
    }

    @Test
    fun typesAndExtensionsAgree() {
        assertEquals("application/pdf", mimeForName("Orden.PDF"))
        assertEquals("pdf", extensionForMime("application/pdf"))
        assertEquals("jpg", extensionForMime("image/jpeg"))
        assertEquals("xlsx", extensionForMime("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
        assertNull(extensionForMime("application/x-desconocido"))
        assertNull(extensionForMime(null))
        assertNull(mimeForName("sin-extension"))
    }

    // ─── data: ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    @Test
    fun aBase64DataUrlIsDecoded() {
        val file = parseDataUrl("data:application/pdf;base64," + b64("%PDF-1.4 hola"))
        assertNotNull(file)
        assertEquals("application/pdf", file!!.mime)
        assertEquals("%PDF-1.4 hola", String(file.bytes))
    }

    @Test
    fun aPlainDataUrlIsPercentDecodedAndKeepsPlusSigns() {
        val file = parseDataUrl("data:text/csv;charset=utf-8,a%2Cb%0A1+1,2")
        assertNotNull(file)
        assertEquals("text/csv", file!!.mime)
        assertEquals("a,b\n1+1,2", String(file.bytes))
    }

    @Test
    fun brokenOrHugeDataUrlsAreRejected() {
        assertNull(parseDataUrl("https://x.mx/a.pdf"))
        assertNull(parseDataUrl("data:application/pdf;base64"))
        assertNull(parseDataUrl("data:application/pdf;base64," + b64("x".repeat(100)), maxBytes = 10))
    }

    @Test
    fun base64ToleratesLineBreaks() {
        val text = b64("Orden de compra de prueba con varias palabras para partir")
        val wrapped = text.chunked(16).joinToString("\r\n")
        assertEquals("Orden de compra de prueba con varias palabras para partir", String(decodeBase64(wrapped)!!))
        assertNull(decodeBase64(text, maxBytes = 4))
    }

    // ─── Errores ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    @Test
    fun anExpiredHandoffExplainsWhatToDo() {
        // `file-handoff.controller.ts` responde 404 cuando el PDF ya venció: la persona debe saber que vuelva a generarlo.
        assertEquals("Este archivo ya venció. Vuelve a generarlo.", DownloadFailedException(404).message)
        assertEquals(downloadFailureMessage(404), downloadFailureMessage(410))
        assertTrue(downloadFailureMessage(503).contains("servidor"))
        assertTrue(downloadFailureMessage(403).contains("permiso"))
        assertEquals("No se pudo bajar el archivo (418).", downloadFailureMessage(418))
    }

    // ─── Compartir ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

    @Test
    fun aLinkShareReadsTitleTextAndUrl() {
        val p = parseSharePayload("""{"title":"Noche de Boleros","text":"","url":"https://arta.artaproducciones.com/shows/noche","files":[]}""")
        assertNotNull(p)
        assertEquals("Noche de Boleros\nhttps://arta.artaproducciones.com/shows/noche", p!!.message())
        assertEquals("Noche de Boleros", p.title)
        assertTrue(p.files.isEmpty())
    }

    @Test
    fun theUrlIsNotRepeatedWhenTheTextAlreadyHasIt() {
        val p = parseSharePayload("""{"title":"t","text":"Mira https://x.mx/a","url":"https://x.mx/a"}""")!!
        assertEquals("Mira https://x.mx/a", p.message())
    }

    @Test
    fun aFileShareDecodesTheAttachment() {
        val json = """{"title":"","text":"Aquí va","url":"","files":[{"name":"Orden de compra.pdf","type":"application/pdf","data":"${b64("%PDF-1.4")}"}]}"""
        val p = parseSharePayload(json)
        assertNotNull(p)
        assertEquals(1, p!!.files.size)
        assertEquals("Orden de compra.pdf", p.files[0].name)
        assertEquals("application/pdf", p.files[0].mime)
        assertEquals("%PDF-1.4", String(p.files[0].bytes))
        // Con archivo, el título no se repite como texto del mensaje.
        assertEquals("Aquí va", p.message())
    }

    @Test
    fun aShareWithNothingOrWithBrokenDataIsRejected() {
        assertNull(parseSharePayload("""{"title":"","text":"","url":"","files":[]}"""))
        assertNull(parseSharePayload("no es json"))
        assertEquals("documento.pdf", parseSharePayload("""{"files":[{"name":"","type":"application/pdf","data":"${b64("x")}"}]}""")!!.files[0].name)
    }

    // ─── Scripts que se inyectan ─────────────────────────────────────────────────────────────────────────────────────────────────

    @Test
    fun theShimReplacesShareAndCanShareAndTalksToTheBridge() {
        val shim = ArtaWebBridge.shim("tok-1")
        assertTrue(shim.contains("navigator.share ="))
        assertTrue(shim.contains("navigator.canShare ="))
        assertTrue(shim.contains("window.${ArtaWebBridge.NAME}"))
        // R12: el puente solo atiende el `share` que trae el token del marco principal.
        assertTrue(shim.contains("B.share(T,"))
        assertTrue(shim.contains("var T = \"tok-1\";"))
        // No se reinyecta dos veces en el mismo documento.
        assertTrue(shim.contains("__artaShim"))
    }

    @Test
    fun theTokenIsQuotedSoAPageCannotBreakOutOfTheScript() {
        val shim = ArtaWebBridge.shim("a\"; alert(1); \"")
        assertTrue(shim.contains("\\\"; alert(1); \\\""))
    }

    @Test
    fun onlyTheMainFrameTokenCanShare() {
        assertTrue(isShareAllowed("tok-1", "tok-1"))
        // Un `iframe` ajeno llama a `ArtaNative.share` sin el token (o con otro).
        assertFalse(isShareAllowed("tok-1", ""))
        assertFalse(isShareAllowed("tok-1", "tok-2"))
        assertFalse(isShareAllowed("", ""))
    }

    // ─── Sesión vencida: HTML en vez del archivo (R12, defecto 9a) ──────────────────────────────────────────────────────────────

    @Test
    fun aLoginPageInsteadOfAPdfIsNotAFile() {
        val handoff = "https://app.arta.mx/api/files/handoff/abc/orden.pdf"
        assertTrue(isPageInsteadOfFile(handoff, "text/html; charset=utf-8", "orden.pdf"))
        assertTrue(isPageInsteadOfFile("https://app.arta.mx/uploads/x/aviso", "text/html", "aviso"))
        assertTrue(isPageInsteadOfFile("https://app.arta.mx/reportes/cierre.xlsx?x=1", "text/html", "cierre.xlsx"))
        // El PDF de verdad y un .html que la persona sí pidió se bajan.
        assertFalse(isPageInsteadOfFile(handoff, "application/pdf", "orden.pdf"))
        assertFalse(isPageInsteadOfFile("https://app.arta.mx/uploads/x/reporte.html", "text/html", "reporte.html"))
        // Sin tipo declarado no se adivina, y una página que no parece archivo no cuenta.
        assertFalse(isPageInsteadOfFile(handoff, null, "orden.pdf"))
        assertFalse(isPageInsteadOfFile("https://app.arta.mx/api/export/7", "text/html", "7"))
    }

    @Test
    fun theBlobScriptQuotesItsArguments() {
        val script = ArtaWebBridge.readBlobScript("n-1", "blob:https://x.mx/\"; alert(1); \"", "application/pdf")
        // Las comillas de la URL quedan escapadas: la página no puede salirse del literal.
        assertTrue(script.contains("\\\"; alert(1); \\\""))
        assertTrue(script.contains("\"n-1\""))
        assertTrue(script.contains("responseType = 'blob'"))
        assertTrue(script.contains("B.blob(nonce"))
    }
}
