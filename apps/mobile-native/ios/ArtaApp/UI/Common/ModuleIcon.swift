import SwiftUI

/// Íconos 3D de los módulos (Adam, 01-01-2027: «que sean premium como de las otras apps»). Los mismos que la web y Android; ARTA
/// lleva la versión clara y el Auditorio la oscura. Fuentes y cómo regenerarlos: docs/ICONOS.md.
enum ModuleIcons {
    private static let byRoute: [(route: String, id: String)] = [
        ("/events/new", "crear"),
        ("/studio/practicantes", "practicantes"),
        ("/maintenance/inventario-limpieza", "inventario"),
        ("/dashboard", "inicio"),
        ("/administracion", "administracion"),
        ("/finanzas", "administracion"),
        ("/events", "eventos"),
        ("/calendar", "calendario"),
        ("/chat", "chat"),
        ("/tasks", "tareas"),
        ("/purchase-orders", "ordenes"),
        ("/ubicacion", "ubicacion"),
        ("/campaigns", "campanas"),
        ("/ticketing", "boletera"),
        ("/studio", "studio"),
        ("/testigos", "testigos"),
        ("/site", "sitio"),
        ("/users", "usuarios"),
        ("/perfil", "usuarios"),
        ("/settings", "ajustes"),
        ("/organizations", "organizaciones"),
        ("/security", "seguridad"),
        ("/audit", "auditoria"),
        ("/webhooks", "integraciones"),
        ("/digests", "resumenes"),
        ("/checklists", "formatos"),
        ("/folders", "carpetas"),
        ("/finance", "finanzas"),
        ("/advances", "anticipos"),
        ("/hospitality", "hospedaje"),
        ("/transport", "transporte"),
        ("/catering", "catering"),
        ("/press", "prensa"),
        ("/arts", "artes"),
        ("/pendones", "pendones"),
        ("/risk", "riesgos"),
        ("/maintenance", "mantenimiento"),
        ("/vendor", "proveedores"),
        ("/notifications", "avisos"),
    ]

    /// El ícono del módulo de una ruta; sin uno propio, el de «Todo».
    static func id(for path: String) -> String {
        if path.hasPrefix("/events"), path.contains("scope=past") { return "pasados" }
        let base = path.split(separator: "?").first.map(String.init) ?? path
        return byRoute.first { base == $0.route || base.hasPrefix($0.route + "/") }?.id ?? "todo"
    }
}

/// Un ícono 3D por su nombre (`ordenes`, `acc_crear`…). Es adorno: el rótulo lo da el botón o el texto de la fila.
struct ModuleIcon: View {
    let id: String
    var size: CGFloat = 40

    var body: some View {
        Image(decorative: "ico_\(id)\(ArtaTheme.isLight ? "" : "_osc")")
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}
