import Foundation

/// Modo demostración: la app entera con datos ficticios, sin cuenta y sin red.
///
/// Existe en todas las compilaciones, también la de App Store: Apple revisa la app
/// sin depender de credenciales (guía 2.1) y cualquier persona puede explorarla desde
/// la ficha (guía 3.2) con el botón «Explorar ARTA con datos de muestra» de la
/// pantalla de entrada. También lo usan las capturas de tienda
/// (`.github/workflows/ios-screenshots.yml` + `ArtaAppUITests`), que arrancan con el
/// argumento `-ArtaDemo YES` (dominio de argumentos de `UserDefaults`) o con la
/// variable de entorno `ARTA_DEMO=1`.
///
/// Con el demo activo:
///  - la app entra como la persona de `fixtures/auth__me.json`, solo en memoria: ni
///    cookie, ni `UserDefaults`, ni llavero (`Session.restore` / `Session.enterDemo`);
///  - cada petición HTTP la contesta `DemoURLProtocol` con las respuestas grabadas
///    por `apps/mobile-native/demo/grabar-fixtures.mjs` (organización ficticia);
///    lo que no es del API (fotos de `/uploads`, otros hosts) responde 404;
///  - no se abre el socket, no se pide permiso de avisos ni se registra push;
///  - la hoja y el permiso de ubicación se pueden ver, pero no se mide ni se manda nada (`LocationTracker`);
///  - las secciones que abren el panel web enseñan un aviso (`DemoWebUnavailableView`).
enum DemoMode {
    static let argumentKey = "ArtaDemo"
    static let environmentKey = "ARTA_DEMO"

    private static let lock = NSLock()
    private static var active = launchRequested
    private static var fromLogin = false

    /// `-ArtaDemo YES` (o 1) por el dominio de argumentos de `UserDefaults`, o
    /// `ARTA_DEMO=1`. Se decide una vez por proceso: así arrancan las pruebas de interfaz.
    static let launchRequested: Bool = {
        if UserDefaults.standard.bool(forKey: DemoMode.argumentKey) { return true }
        let raw = (ProcessInfo.processInfo.environment[DemoMode.environmentKey] ?? "").lowercased()
        return ["1", "yes", "true", "on"].contains(raw)
    }()

    /// `-ArtaDemoUbicacion YES`: solo para la captura de la hoja de ubicación. Con `-ArtaDemo YES` a secas la
    /// hoja no sale, para no tapar las demás capturas; desde el botón de la entrada sí sale (Apple la puede ver).
    static let locationSheetRequested = UserDefaults.standard.bool(forKey: "ArtaDemoUbicacion")

    /// `-ArtaDemoRol contabilidad`: la persona de la demo con ese rol, para capturar Administración (como `arta_demo_role` en Android).
    static let launchRole: String? = {
        let role = UserDefaults.standard.string(forKey: "ArtaDemoRol") ?? ""
        return ["contabilidad", "dir_general"].contains(role) ? role : nil
    }()

    /// Seguro de leer desde cualquier hilo (`DemoURLProtocol.canInit` corre en los de URLSession).
    static var isActive: Bool {
        lock.lock()
        defer { lock.unlock() }
        return active
    }

    /// Entró con el botón de la pantalla de entrada (no por argumento de arranque):
    /// se enseña la pastilla «Modo demostración» con «Salir».
    static var enteredFromLogin: Bool {
        lock.lock()
        defer { lock.unlock() }
        return fromLogin
    }

    /// Botón «Explorar ARTA con datos de muestra».
    static func activateFromLogin() {
        lock.lock()
        active = true
        fromLogin = true
        lock.unlock()
    }

    /// «Salir» de la pastilla o «Cerrar sesión» en Más.
    static func deactivate() {
        lock.lock()
        active = false
        fromLogin = false
        lock.unlock()
    }

    /// Al arrancar (`AppDelegate`): `URLSession.shared` (la usa `AsyncImage`) también
    /// pasa por el interceptor. Se registra siempre: con el demo apagado,
    /// `DemoURLProtocol.canInit` devuelve `false` y no interviene.
    static func bootstrap() {
        _ = sharedRegistration
    }

    /// Se evalúa una sola vez (propiedad estática perezosa).
    private static let sharedRegistration: Bool = URLProtocol.registerClass(DemoURLProtocol.self)

    /// Antepone el interceptor a una configuración de `ApiClient`. Hay que llamarlo
    /// ANTES de crear la `URLSession`: la sesión copia la configuración al nacer. Por
    /// eso va siempre, y es el estado del demo quien decide en cada petición.
    static func install(on config: URLSessionConfiguration) {
        var classes: [AnyClass] = [DemoURLProtocol.self]
        classes.append(contentsOf: config.protocolClasses ?? [])
        config.protocolClasses = classes
    }

    /// `auth/me` de la demo, con el rol pedido al arrancar y sin permisos extra.
    static func meData() -> Data? {
        guard let data = DemoFixtures.data(forKey: "auth/me") else { return nil }
        guard let launchRole, var root = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              var user = root["user"] as? [String: Any] else { return data }
        user["roleKey"] = launchRole
        user["permissions"] = [String]()
        root["user"] = user
        return try? JSONSerialization.data(withJSONObject: root)
    }

    /// La persona en sesión (`fixtures/auth__me.json`, forma `{ "user": {...} }`).
    static func sessionUser() -> UserDto? {
        guard let data = meData() else { return nil }
        return (try? JSONDecoder().decode(MeResponse.self, from: data))?.user
    }
}
/// Estados de pantalla del modo de muestra (ronda 9, defecto 17): `-ArtaDemoEstado vacio|error|lento` hace que el «servidor» de la
/// demo conteste lo que ninguna fixture graba, para revisar y capturar las pantallas sin datos, con error y cargando. Solo lo
/// pide la prueba de capturas (`StoreScreenshotsUITests.recorrerEstados`); sin el argumento no cambia nada.
///  - `vacio`: tareas, avisos, enviados y chats llegan sin una sola fila.
///  - `error`: todo GET del API (menos `auth/`) responde 503, para ver el error con su botón «Reintentar».
///  - `lento`: todo GET del API (menos `auth/`) tarda 25 s en responder, para ver el esqueleto de carga.
enum DemoState {
    enum Kind: String {
        case ninguno, vacio, error, lento
    }

    static let current: Kind = Kind(rawValue: (UserDefaults.standard.string(forKey: "ArtaDemoEstado") ?? "").lowercased()) ?? .ninguno

    /// Lo que tarda en contestar una petición (0 salvo en `lento`).
    static func delay(path: String, method: String) -> TimeInterval {
        guard current == .lento, method == "GET", !path.hasPrefix("auth") else { return 0 }
        return 25
    }

    /// Respuesta forzada por el estado, o `nil` para seguir con la lógica normal.
    static func reply(path: String, method: String) -> DemoBackend.Reply? {
        guard method == "GET" || method == "HEAD", !path.hasPrefix("auth") else { return nil }
        switch current {
        case .error:
            return DemoBackend.Reply(
                status: 503,
                data: Data(#"{"statusCode":503,"message":"No pudimos conectar con el servidor. Revisa tu señal e inténtalo de nuevo."}"#.utf8)
            )
        case .vacio:
            switch path {
            case "tasks/mine", "tasks/requested", "notifications", "notifications/sent", "chat/channels":
                return DemoBackend.Reply(status: 200, data: Data("[]".utf8))
            case "notifications/unread-count":
                return DemoBackend.Reply(status: 200, data: Data(#"{"count":0}"#.utf8))
            case "chat/unread":
                // Ronda 11 (defecto 6): sin conversaciones tampoco hay «4» en la pestaña Chat.
                return DemoBackend.Reply(status: 200, data: Data(#"{"total":0}"#.utf8))
            default:
                return nil
            }
        case .ninguno, .lento:
            return nil
        }
    }
}

/// Respuestas grabadas: carpeta `fixtures` en la raíz del bundle (referencia de
/// carpeta en `project.yml`), con `index.json` que lleva de clave a archivo.
enum DemoFixtures {
    private static let directory: URL? = {
        guard let root = Bundle.main.resourceURL else { return nil }
        let dir = root.appendingPathComponent("fixtures", isDirectory: true)
        return FileManager.default.fileExists(atPath: dir.path) ? dir : nil
    }()

    private static let files: [String: String] = {
        guard let dir = DemoFixtures.directory,
              let data = try? Data(contentsOf: dir.appendingPathComponent("index.json")),
              let map = try? JSONDecoder().decode([String: String].self, from: data) else { return [:] }
        return map
    }()

    /// Cuerpo grabado para una clave (`chat/channels`, `events?entity=ARTA&scope=current`…).
    static func data(forKey key: String) -> Data? {
        guard let dir = directory, let file = files[key] else { return nil }
        return try? Data(contentsOf: dir.appendingPathComponent(file))
    }

    /// Misma clave que `grabar-fixtures.mjs`: ruta bajo `/api/` más SOLO `entity` y
    /// `scope`, en orden alfabético (`before`, `limit`, `take`, `from`, `to`… no cuentan).
    static func key(path: String, queryItems: [URLQueryItem]) -> String {
        let kept = queryItems
            .filter { ($0.name == "entity" || $0.name == "scope") && !($0.value ?? "").isEmpty }
            .sorted { $0.name < $1.name }
            .map { "\($0.name)=\($0.value ?? "")" }
        return kept.isEmpty ? path : path + "?" + kept.joined(separator: "&")
    }
}

/// El reloj del modo de muestra (ronda 6, 05-12-2026): UN solo «hoy», congelado, para que Inicio, Avisos, Chat y Tareas
/// cuenten la misma historia en cualquier día y a cualquier hora: sábado 5 de diciembre de 2026, 09:41 en
/// America/Mexico_City (15:41 UTC). Las fixtures están escritas en ese mundo (la hora de México que dicen las capturas
/// sale directo de la hora UTC del archivo); la única corrección es de semanas enteras (la fecha real de hoy menos
/// ese sábado), así el día de la semana y la hora de cada cosa se conservan y la demo no queda años atrás.
enum DemoClock {
    /// Sáb 5 dic 2026 09:41 (hora de México).
    static let baseNow = Date(timeIntervalSince1970: 1_796_485_260)

    private static let week: TimeInterval = 7 * 86_400

    /// Semanas enteras entre el sábado de las fixtures y hoy (nunca negativas).
    static let weekOffset: Int = {
        let elapsed = Date().timeIntervalSince(baseNow)
        return elapsed <= 0 ? 0 : Int((elapsed / week).rounded(.down))
    }()

    /// «Ahora» de la demo: congelado a las 09:41 del sábado (más las semanas enteras).
    static var now: Date { baseNow.addingTimeInterval(TimeInterval(weekOffset) * week) }

    /// `2026-10-05T01:08:40.463Z` (con o sin fracción de segundo).
    private static let isoPattern = try? NSRegularExpression(
        pattern: #"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z"#
    )

    /// Una fecha sola como valor JSON: `"2026-10-29"`.
    private static let dayPattern = try? NSRegularExpression(
        pattern: #"(?<=")\d{4}-\d{2}-\d{2}(?=")"#
    )

    private static let fractional: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static let plain: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    private static let utc: Calendar = {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(secondsFromGMT: 0) ?? TimeZone.current
        return cal
    }()

    private static let dayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(secondsFromGMT: 0)
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    /// Mueve todas las fechas del cuerpo las semanas enteras que haya (casi siempre cero: no toca nada).
    static func shift(_ data: Data) -> Data {
        let weeks = weekOffset
        guard weeks != 0, let text = String(data: data, encoding: .utf8) else { return data }
        let seconds = TimeInterval(weeks) * week
        var out = replace(isoPattern, in: text) { iso in
            let formatter = iso.contains(".") ? DemoClock.fractional : DemoClock.plain
            guard let date = formatter.date(from: iso) else { return nil }
            return formatter.string(from: date.addingTimeInterval(seconds))
        }
        out = replace(dayPattern, in: out) { day in
            guard let date = DemoClock.dayFormatter.date(from: day),
                  let moved = DemoClock.utc.date(byAdding: .day, value: weeks * 7, to: date) else { return nil }
            return DemoClock.dayFormatter.string(from: moved)
        }
        return Data(out.utf8)
    }

    private static func replace(_ regex: NSRegularExpression?, in text: String, _ transform: (String) -> String?) -> String {
        guard let regex else { return text }
        let source = text as NSString
        let out = NSMutableString(string: text)
        let found = regex.matches(in: text, options: [], range: NSRange(location: 0, length: source.length))
        // De atrás hacia delante: los rangos que quedan por cambiar siguen siendo válidos.
        for match in found.reversed() {
            if let replacement = transform(source.substring(with: match.range)) {
                out.replaceCharacters(in: match.range, with: replacement)
            }
        }
        let result: NSString = out
        return result as String
    }
}
