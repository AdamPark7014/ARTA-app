import Foundation
import UniformTypeIdentifiers

// Descargas y «Compartir» de la vista web dentro de la app (ronda 12, pedido de Adam 07-12-2026: «que todo eso ya quede perfecto en
// las aplicaciones»; «le puse descargar pdf y no se descargó»).
//
// Este archivo NO depende de nada de la app (solo Foundation): lo compila también el paquete de pruebas `ArtaAppWebTests`
// (`project.yml`), que lo ejercita sin simulador de pantalla. Lo que toca WebKit, la sesión o la interfaz vive en `ArtaWebView.swift`.
//
// Qué resuelve, de punta a punta:
//  1. La web (`apps/web/lib/pdf-kit.ts`) detecta la app por la cadena `ArtaApp/` del agente de usuario (`WebAgent`), sube el PDF
//     ya hecho a `POST /api/files/handoff` y navega a `/api/files/handoff/<token>/<nombre>.pdf`. Esa respuesta trae
//     `Content-Disposition: attachment`: `WebFileRouting.shouldOpenAsFile` la reconoce y `ArtaWebView` la baja con la cookie de
//     sesión y la abre en Vista Rápida (que trae «Compartir» y «Guardar en Archivos»).
//  2. Lo que la página arma con `blob:` o `data:` (enlaces `<a download>`, `window.open(blob)`, `location = blob:`) WKWebView no
//     lo puede bajar: el script de abajo lo lee dentro de la página y se lo manda a la app como base64 (`Message.file`).
//  3. `navigator.share` (y `canShare`) se reemplazan por la hoja de «Compartir» del sistema (`Message.share`), con archivos.
//  4. Los `<a download>` de archivos normales (`https:`) avisan a la app con el nombre que la página pidió (`Message.download`):
//     sin él se perdía el nombre y Vista Rápida no sabía qué tipo de archivo era.

// MARK: - Agente de usuario

/// Nombre de aplicación que la vista web declara en su agente de usuario. La web (`isArtaApp()` en `apps/web/lib/platform.ts`)
/// busca `ArtaApp/` para entrar en modo app.
enum WebAgent {
    static let marker = "ArtaApp/"

    /// Reemplaza el `Mobile/15E148` de Safari: `Mobile/15E148 ArtaApp/1.0.6 (iOS 26.2; iPhone)`.
    static func applicationName(version: String, systemVersion: String, model: String) -> String {
        "Mobile/15E148 \(marker)\(version) (iOS \(systemVersion); \(model))"
    }

    /// El mismo criterio de la web.
    static func isArtaApp(userAgent: String) -> Bool {
        userAgent.contains(marker)
    }
}

// MARK: - Qué hacer con cada navegación

enum WebFileRouting {
    /// `blob:` y `data:` de un documento: WKWebView no los baja (no hay a dónde mandarlos), así que se leen desde la página.
    /// Un `data:` de HTML, texto plano o imagen se deja pasar: es contenido de la propia página, no un archivo.
    static func isPageLocalFile(_ url: URL) -> Bool {
        let scheme = (url.scheme ?? "").lowercased()
        if scheme == "blob" { return true }
        guard scheme == "data" else { return false }
        let media = String(url.absoluteString.dropFirst(5).prefix { $0 != "," && $0 != ";" }).lowercased()
        if media.isEmpty || media.hasPrefix("text/html") || media.hasPrefix("text/plain") || media.hasPrefix("image/") {
            return false
        }
        return true
    }

    /// La respuesta de la ventana principal es un archivo (PDF, adjunto, tipo que WebKit no muestra): se baja y se abre en Vista Rápida
    /// en vez de navegar a ella. Es el caso de `/api/files/handoff/<token>/<nombre>.pdf`.
    static func shouldOpenAsFile(mimeType: String?, contentDisposition: String?, canShowMIMEType: Bool) -> Bool {
        let mime = (mimeType ?? "").lowercased()
        let disposition = (contentDisposition ?? "").lowercased().trimmingCharacters(in: .whitespaces)
        return !canShowMIMEType || disposition.hasPrefix("attachment") || mime == "application/pdf"
    }

    /// Ruta de entrega de los PDF que la web arma en el navegador (`apps/api/src/files/file-handoff.controller.ts`).
    static func isHandoffPath(_ path: String) -> Bool {
        path.hasPrefix("/api/files/handoff/")
    }
}

// MARK: - Nombres y carpeta de los archivos

enum WebFileNaming {
    /// Nombre seguro para guardar en la carpeta temporal: sin separadores ni caracteres de control, de largo razonable y con
    /// extensión (la de su tipo si no la trae), porque Vista Rápida decide qué es por la extensión.
    static func safeName(_ raw: String?, mime: String?, fallback: String = "archivo") -> String {
        let forbidden = CharacterSet(charactersIn: "/\\:*?\"<>|").union(.controlCharacters)
        var base = (raw ?? "").components(separatedBy: forbidden).joined(separator: "-")
        var edge = CharacterSet.whitespacesAndNewlines
        edge.insert(charactersIn: ".")
        base = base.trimmingCharacters(in: edge)
        if base.isEmpty { base = fallback }
        let ext = (base as NSString).pathExtension
        if base.count > 120 {
            let stem = String(base.dropLast(ext.isEmpty ? 0 : ext.count + 1).prefix(110))
            base = ext.isEmpty ? stem : stem + "." + ext
        }
        if (base as NSString).pathExtension.isEmpty, let added = fileExtension(forMime: mime) {
            base += "." + added
        }
        return base
    }

    /// `application/pdf` → `pdf`. Sin tipo, o con el genérico `application/octet-stream`, `nil`.
    static func fileExtension(forMime mime: String?) -> String? {
        guard let head = mime?.split(separator: ";").first else { return nil }
        let clean = head.trimmingCharacters(in: .whitespaces).lowercased()
        guard !clean.isEmpty, clean != "application/octet-stream", let type = UTType(mimeType: clean) else { return nil }
        return type.preferredFilenameExtension
    }
}

enum WebFileStore {
    /// Carpeta temporal compartida con los adjuntos del chat (`ApiClient.download`): el sistema la limpia solo.
    static var directory: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("chat-files", isDirectory: true)
    }

    /// Guarda lo que mandó la página y devuelve el archivo (sobrescribe uno con el mismo nombre).
    static func save(_ data: Data, name: String?, mime: String?, in folder: URL = WebFileStore.directory) throws -> URL {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let dest = folder.appendingPathComponent(WebFileNaming.safeName(name, mime: mime))
        try? FileManager.default.removeItem(at: dest)
        try data.write(to: dest, options: .atomic)
        return dest
    }
}

// MARK: - Mensajes de la página a la app

struct WebFilePart: Equatable {
    let name: String
    let mime: String
    let data: Data
}

struct WebSharePayload: Equatable {
    let title: String
    let text: String
    let url: URL?
    let files: [WebFilePart]

    var isEmpty: Bool {
        title.isEmpty && text.isEmpty && url == nil && files.isEmpty
    }
}

enum WebFileBridge {
    /// Lo que la página le dice a la app por `window.webkit.messageHandlers.artaNative`.
    enum Message: Equatable {
        /// Un enlace del panel que tiene pantalla nativa (texto, el formato de siempre del script de enlaces).
        case path(String)
        /// Un archivo que solo existe dentro de la página (`blob:`, `data:`).
        case file(WebFilePart)
        /// `navigator.share(...)`.
        case share(WebSharePayload)
        /// `<a download href="https://…">`: la app lo baja con la sesión nativa, con el nombre que pidió la página.
        case download(url: URL, name: String?)
        /// La página no pudo preparar el archivo: se le dice a la persona.
        case failure(String)
    }

    static let genericFailure = "No se pudo abrir el archivo. Intenta de nuevo."

    /// Ronda 13 (defecto 8): `navigator.share` con archivos que pasan del tope de 60 MB (el mismo de `sendBlob`): un video de 300 MB
    /// se volvía un texto base64 de ≈ 400 MB dentro de la página y podía cerrar la app.
    static let shareTooLargeFailure = "El archivo es demasiado grande para compartirlo desde aquí."

    /// Ronda 13 (defecto 8): la app no pudo guardar alguno de los archivos que la página quiso compartir.
    static let shareFilesFailure = "No se pudo preparar el archivo para compartirlo. Intenta de nuevo."

    static func parse(_ body: Any) -> Message? {
        if let path = body as? String {
            return path.hasPrefix("/") ? .path(path) : nil
        }
        guard let dict = body as? [String: Any], let kind = dict["t"] as? String else { return nil }
        switch kind {
        case "file":
            guard let part = filePart(dict) else { return .failure(genericFailure) }
            return .file(part)
        case "share":
            let rawFiles: [[String: Any]] = (dict["files"] as? [[String: Any]]) ?? []
            let files: [WebFilePart] = rawFiles.compactMap { filePart($0) }
            let link: URL? = (dict["url"] as? String).flatMap { $0.isEmpty ? nil : URL(string: $0) }
            let payload = WebSharePayload(
                title: (dict["title"] as? String) ?? "",
                text: (dict["text"] as? String) ?? "",
                url: link,
                files: files
            )
            return payload.isEmpty ? nil : .share(payload)
        case "download":
            guard let raw = dict["url"] as? String, let url = URL(string: raw),
                  let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https"
            else { return nil }
            let name: String? = (dict["name"] as? String).flatMap { $0.isEmpty ? nil : $0 }
            return .download(url: url, name: name)
        case "error":
            return .failure((dict["message"] as? String) ?? genericFailure)
        default:
            return nil
        }
    }

    private static func filePart(_ dict: [String: Any]) -> WebFilePart? {
        guard let encoded = dict["data"] as? String, let data = Data(base64Encoded: encoded), !data.isEmpty else { return nil }
        return WebFilePart(name: (dict["name"] as? String) ?? "", mime: (dict["mime"] as? String) ?? "", data: data)
    }

    /// Texto de JavaScript entre comillas (con sus escapes) para pasar una URL a `evaluateJavaScript`.
    static func jsStringLiteral(_ value: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed, .withoutEscapingSlashes]),
              let text = String(data: data, encoding: .utf8)
        else { return "\"\"" }
        return text
    }

    /// Pide a la página que lea una URL `blob:`/`data:` y la mande como archivo (la app no puede leerla por su cuenta).
    static func readFileScript(url: String, name: String?) -> String {
        let nameLiteral = name.map { jsStringLiteral($0) } ?? "null"
        return "window.__artaSendFile && window.__artaSendFile(\(jsStringLiteral(url)), \(nameLiteral));"
    }

    /// Script que se inyecta al empezar cada documento (solo la ventana principal). Sin barras invertidas a propósito: va en un
    /// literal de Swift y así se lee igual que en la página.
    static func script(messageName: String) -> String {
        return #"""
        (function () {
          if (window.__artaFileBridge) { return; }
          window.__artaFileBridge = true;
          var bridge = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.\#(messageName);
          if (!bridge) { return; }
          var MAX_BYTES = 60 * 1024 * 1024;
          var LOCAL = /^(blob|data):/i;
          var REMOTE = /^https?:/i;

          function post(message) {
            try { bridge.postMessage(message); } catch (err) { /* sin puente: no hay a quién avisar */ }
          }
          function fail(text) { post({ t: 'error', message: text }); }

          function toBase64(blob) {
            return new Promise(function (resolve, reject) {
              var reader = new FileReader();
              reader.onload = function () {
                var text = String(reader.result || '');
                var comma = text.indexOf(',');
                resolve(comma >= 0 ? text.slice(comma + 1) : '');
              };
              reader.onerror = function () { reject(reader.error); };
              reader.readAsDataURL(blob);
            });
          }

          function sendBlob(blob, name) {
            if (blob.size > MAX_BYTES) {
              fail('El archivo es demasiado grande para abrirlo aquí.');
              return Promise.resolve();
            }
            return toBase64(blob).then(function (data) {
              post({ t: 'file', name: name || '', mime: blob.type || '', data: data });
            });
          }

          // Lee una URL de la propia página (blob: o data:) y la manda a la app.
          function sendUrl(href, name) {
            return fetch(href)
              .then(function (res) { return res.blob(); })
              .then(function (blob) { return sendBlob(blob, name); })
              .catch(function () { fail('No se pudo preparar el archivo. Intenta de nuevo.'); });
          }
          window.__artaSendFile = sendUrl;

          // Enlaces de archivo: blob:/data: se leen aquí; un <a download> normal lo baja la app con la sesión nativa.
          function handleAnchor(anchor) {
            var href = anchor.href || '';
            var name = anchor.getAttribute('download');
            if (LOCAL.test(href)) { sendUrl(href, name); return true; }
            if (name !== null && REMOTE.test(href)) { post({ t: 'download', url: href, name: name }); return true; }
            return false;
          }
          document.addEventListener('click', function (e) {
            if (e.defaultPrevented || e.button !== 0) { return; }
            var el = e.target;
            var anchor = el && el.closest ? el.closest('a[href]') : null;
            if (anchor && handleAnchor(anchor)) { e.preventDefault(); e.stopPropagation(); }
          }, true);

          // Un enlace suelto (sin colgar del documento) no pasa por el escucha de arriba: se atiende al llamar a click().
          var nativeClick = HTMLAnchorElement.prototype.click;
          HTMLAnchorElement.prototype.click = function () {
            if (!this.isConnected && handleAnchor(this)) { return; }
            return nativeClick.apply(this, arguments);
          };

          // window.open(blob:) no tiene ventana a dónde ir: se abre como archivo.
          var nativeOpen = window.open;
          window.open = function (url) {
            var text = url === undefined || url === null ? '' : String(url);
            if (LOCAL.test(text)) { sendUrl(text, null); return null; }
            return nativeOpen.apply(window, arguments);
          };

          // navigator.share / canShare: la hoja de Compartir del sistema, con archivos.
          function sharedFile(file) {
            return toBase64(file).then(function (data) {
              return { name: file.name || '', mime: file.type || '', data: data };
            });
          }
          function canShare(data) {
            if (!data) { return false; }
            var count = data.files ? data.files.length : 0;
            return !!(data.title || data.text || data.url || count);
          }
          function share(data) {
            if (!canShare(data)) { return Promise.reject(new TypeError('No hay nada que compartir.')); }
            var list = data.files ? Array.prototype.slice.call(data.files) : [];
            // Mismo tope que sendBlob (ronda 13): se mide ANTES de pasar nada a base64. El aviso lo da la app; a la página se le
            // rechaza la promesa como una cancelación (AbortError) para que no muestre además su propio error.
            var total = 0;
            for (var i = 0; i < list.length; i++) { total += list[i].size || 0; }
            if (total > MAX_BYTES) {
              fail(\#(jsStringLiteral(shareTooLargeFailure)));
              return Promise.reject(new DOMException('Archivo demasiado grande para compartirlo.', 'AbortError'));
            }
            var link = '';
            if (data.url) {
              try { link = new URL(String(data.url), window.location.href).href; } catch (err) { link = String(data.url); }
            }
            return Promise.all(list.map(sharedFile)).then(function (files) {
              post({
                t: 'share',
                title: data.title ? String(data.title) : '',
                text: data.text ? String(data.text) : '',
                url: link,
                files: files
              });
            }, function (err) {
              fail('No se pudo preparar el archivo. Intenta de nuevo.');
              throw err;
            });
          }
          try {
            Object.defineProperty(navigator, 'share', { value: share, configurable: true, writable: true });
            Object.defineProperty(navigator, 'canShare', { value: canShare, configurable: true, writable: true });
          } catch (err) { /* si el motor no lo permite, queda el de WebKit */ }
        })();
        """#
    }
}
