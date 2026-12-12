import SwiftUI
import UIKit

extension Color {
    init(hex: UInt32, opacity: Double = 1) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: opacity
        )
    }
}

extension UIColor {
    convenience init(hex: UInt32, alpha: CGFloat = 1) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: alpha
        )
    }
}

// MARK: - Tema por entidad

/// Sistema visual del panel web (capataz de diseño, 12-2026): grises de Apple con acabado de macOS e iOS.
/// ARTA = claro (#f5f5f7 y tarjetas blancas); Auditorio = oscuro (#1c1c1e y tarjetas #2a2a2d).
/// Las dos con las mismas esquinas, la misma letra y el azul del sistema solo para acción y estado.
///
/// Todo se lee de la entidad activa (`EntityContext`) al pintar: al cambiar de
/// entidad la app entera se rehace (`SignedInView`) y la raíz fija el esquema de
/// color (`preferredColorScheme`) para que hojas, alertas y teclados coincidan.
enum ArtaTheme {
    /// ARTA (y el login, que es ARTA neutro) es claro; Auditorio es oscuro.
    static var isLight: Bool { EntityContext.entity == .arta }

    static func colorScheme(for entity: ArtaEntity) -> ColorScheme { entity == .arta ? .light : .dark }
}

/// Tokens de color (mismos valores que la web y Android). Los nombres viejos se
/// conservan: `bg` = fondo, `bgElev` = superficie de tarjeta, `muted` = texto secundario.
enum ArtaColor {
    private static var light: Bool { ArtaTheme.isLight }

    /// Fondo de pantalla. En Auditorio lleva además el brillo de `ArtaScreenBackground`.
    static var bg: Color { light ? Color(hex: 0xF5F5F7) : Color(hex: 0x1C1C1E) }
    /// Superficie de tarjetas, filas de lista y barras.
    static var bgElev: Color { light ? Color(hex: 0xFFFFFF) : Color(hex: 0x2A2A2D) }
    static var surface: Color { bgElev }
    /// Superficie suave: campos, menús y la barra para escribir.
    static var surfaceSoft: Color { light ? Color(hex: 0xFAFAFC) : Color(hex: 0x2C2C30) }
    /// Relleno neutro: segmentado, chips apagados, esqueletos, botones redondos secundarios.
    static var surface2: Color { light ? Color(hex: 0xE8E8ED) : Color(hex: 0x3A3A3C) }
    /// Bloques dentro de una tarjeta o burbuja (código, citas, archivos).
    static var inset: Color { light ? Color(hex: 0x000000, opacity: 0.05) : Color(hex: 0xFFFFFF, opacity: 0.06) }

    static var text: Color { light ? Color(hex: 0x1D1D1F) : Color(hex: 0xF5F5F7) }
    /// Texto secundario.
    static var muted: Color { light ? Color(hex: 0x515154) : Color(hex: 0xC2C2C8) }
    static var secondary: Color { muted }
    /// Texto terciario: etiquetas, horas, detalle de tarjetas. Los mismos que la web tras la
    /// revisión de contraste AA (`#8b8b92` daba 3.4:1 sobre blanco; `#85858e`, 4.4:1 bajo el reflector).
    /// Ronda 6: #636366 (antes #6E6E73, 4.15:1 sobre el buscador gris #E8E8ED); pasa 4.5:1 sobre todos los fondos claros.
    static var tertiary: Color { light ? Color(hex: 0x636366) : Color(hex: 0xA8A8B0) }

    static var line: Color { light ? Color(hex: 0x000000, opacity: 0.08) : Color(hex: 0xFFFFFF, opacity: 0.08) }
    static var lineStrong: Color { light ? Color(hex: 0x000000, opacity: 0.42) : Color(hex: 0xFFFFFF, opacity: 0.44) } // 3:1 en bordes de controles (revisión 05-12-2026)

    /// Acento (acción principal) en color sólido: tinta en ARTA, plata en Auditorio.
    /// Para rellenos de botones y estados se usa `accentFill` (en Auditorio, el degradado plata).
    static var accent: Color { EntityContext.entity.accent }
    /// Fondo tenue del acento (menciones, reacciones propias, avisos).
    static var accentSoft: Color { light ? Color(hex: 0x006AD6, opacity: 0.10) : Color(hex: 0x0A84FF, opacity: 0.18) }
    /// Texto e íconos sobre el acento.
    // Blanco sobre #0a84ff (Auditorio, oscuro) da 3.7:1: ahí el texto de los botones va casi negro (5.4:1), igual que en Android.
    static var onAccent: Color { light ? Color(hex: 0xFFFFFF) : Color(hex: 0x0A0A0B) }
    /// Tono profundo del acento (bordes).
    static var accentDeep: Color { EntityContext.entity.accentDeep }

    /// Plata metálica de Auditorio (`linear-gradient(135deg, #f1f3f6, #c7ccd4 55%, #9aa1ac)`).
    static var silver: LinearGradient {
        LinearGradient(
            stops: [
                .init(color: Color(hex: 0xF1F3F6), location: 0),
                .init(color: Color(hex: 0xC7CCD4), location: 0.55),
                .init(color: Color(hex: 0x9AA1AC), location: 1),
            ],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
    }

    /// Relleno de la acción principal y de los estados «lleno»: tinta o plata.
    static var accentFill: AnyShapeStyle { AnyShapeStyle(accent) }

    /// Cifras y marca en Auditorio: plata; en ARTA, el texto.
    static var figureStyle: AnyShapeStyle { AnyShapeStyle(text) }

    // Semánticos: solo para errores y alertas reales, nunca de decoración.
    static var danger: Color { light ? Color(hex: 0xD70015) : Color(hex: 0xFF6961) }
    static var ok: Color { light ? Color(hex: 0x248A3D) : Color(hex: 0x30D158) }
    static var warn: Color { light ? Color(hex: 0xC93400) : Color(hex: 0xFF9F0A) }

    /// Enlaces, palomitas de leído e información: monocromo (tinta o plata clara).
    static var read: Color { accent }

    /// Burbuja de mis mensajes.
    static var mine: Color { EntityContext.entity.mineBubble }

    /// Sombra de tarjetas en ARTA (en Auditorio no hay sombra, hay línea).
    static var shadow: Color { light ? Color(hex: 0x000000, opacity: 0.05) : .clear }
}

/// Radios: los del panel web en las dos entidades (tarjetas 14, bloques 10, renglones 8, controles píldora).
enum ArtaRadius {
    private static var light: Bool { ArtaTheme.isLight }

    /// Tarjetas y paneles.
    static var card: CGFloat { 14 }
    /// Bloques dentro de tarjetas, campos y botones anchos.
    static var inner: CGFloat { 10 }
    /// Ítems de menú, celdas del calendario, archivos.
    static var item: CGFloat { 8 }
    /// Detalles chicos (miniaturas, código).
    static var small: CGFloat { 6 }
    /// Controles: botones, chips, estados (píldora en ARTA; `RoundedRectangle` la recorta a la mitad del alto).
    static var control: CGFloat { 999 }
    /// Etiquetas de estado y contadores.
    static var pill: CGFloat { 999 }
    /// Burbujas del chat.
    static var bubble: CGFloat { 18 }
    /// Campo para escribir del chat (crece con el texto: no puede ser píldora).
    static var composer: CGFloat { 20 }

    static var buttonShape: ButtonBorderShape { .capsule }
}

/// Forma de los controles: píldora en ARTA, rectángulo de 4 px (3 en estados y
/// contadores: `squareRadius`) en Auditorio.
struct ArtaControlShape: InsettableShape {
    var squareRadius: CGFloat = 4
    var insetAmount: CGFloat = 0

    func path(in rect: CGRect) -> Path {
        let r = rect.insetBy(dx: insetAmount, dy: insetAmount)
        // Píldora en las dos entidades, como los controles del panel web.
        return Capsule(style: .continuous).path(in: r)
    }

    func inset(by amount: CGFloat) -> ArtaControlShape {
        var copy = self
        copy.insetAmount += amount
        return copy
    }
}

// MARK: - Tipografía (SF Pro, la de Apple: lo más cercano a la Inter del sitio y del panel)

enum ArtaFont {
    /// Etiqueta: se lee como frase, sin mayúsculas forzadas.
    static let cap = Font.arta(13, .regular)
    /// Estado («Revisar», «En curso»): chico, pero en frase, como en la web y en Android.
    static let status = Font.arta(12, .medium)
    /// Título de panel (600).
    static let panelTitle = Font.arta(15, .semibold)
    /// Título de pantalla y saludo.
    static func display(_ size: CGFloat, weight: Font.Weight = .semibold) -> Font {
        .arta(size, weight)
    }
    /// Cifra de tarjeta: con peso y tabular.
    static func figure(_ size: CGFloat) -> Font {
        Font.arta(size, .semibold).monospacedDigit()
    }
}

extension Font {
    /// Letra que crece con el tamaño de texto del sistema (Dynamic Type; revisión de la ronda 6, 05-12-2026: el cuerpo
    /// no escalaba porque todo era `.system(size:)` fijo). El tamaño de diseño (el de la maqueta) elige el estilo de
    /// texto de iOS más cercano, de modo que en el tamaño estándar se ve igual que antes y en XXL o accesibilidad
    /// crece con él. Menos de 10 pt (insignias en círculos fijos) queda fijo.
    static func arta(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        if size < 10 { return .system(size: size, weight: weight) }
        return .system(ArtaTextStyle.style(for: size), design: .default, weight: weight)
    }
}

enum ArtaTextStyle {
    static func style(for size: CGFloat) -> Font.TextStyle {
        switch size {
        case ..<11.5: return .caption2
        case ..<12.8: return .caption
        case ..<14: return .footnote
        case ..<15.8: return .subheadline
        case ..<16.5: return .callout
        case ..<18.5: return .body
        case ..<21: return .title3
        case ..<26: return .title2
        case ..<30: return .title
        default: return .largeTitle
        }
    }
}

/// Etiqueta «cap»: chica y en frase, en terciario.
struct CapLabel: View {
    let text: String
    var color: Color?
    var lines: Int

    init(_ text: String, color: Color? = nil, lines: Int = 1) {
        self.text = text
        self.color = color
        self.lines = lines
    }

    var body: some View {
        Text(text.prefix(1).uppercased() + text.dropFirst())
            .font(ArtaFont.cap)
            .foregroundStyle(color ?? ArtaColor.tertiary)
            .lineLimit(lines)
            .fixedSize(horizontal: false, vertical: lines > 1)
    }
}

/// Encabezado de sección, el mismo en listas, hojas y tarjetas: etiqueta «cap» y, si aplica,
/// el contador en una insignia discreta. `alert` solo para alertas reales (vencidas).
struct ArtaSectionHeader: View {
    let title: String
    var count: Int?
    var alert: Bool

    init(_ title: String, count: Int? = nil, alert: Bool = false) {
        self.title = title
        self.count = count
        self.alert = alert
    }

    var body: some View {
        HStack(alignment: .center, spacing: ArtaSpace.s) {
            CapLabel(title, color: alert ? ArtaColor.danger : nil, lines: 2)
            if let count { QuietCount(count: count) }
            Spacer(minLength: 0)
        }
        .textCase(nil)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

/// Contador discreto (encabezados, filas de menú): relleno neutro y texto secundario, para no
/// competir con los estados «llenos», que sí piden acción.
struct QuietCount: View {
    let count: Int

    var body: some View {
        Text(count > 99 ? "99+" : "\(count)")
            .font(.arta(11, .semibold))
            .monospacedDigit()
            .foregroundStyle(ArtaColor.muted)
            .padding(.horizontal, 6)
            .frame(minWidth: 18, minHeight: 18)
            .background(ArtaControlShape(squareRadius: 3).fill(ArtaColor.surface2))
    }
}

// MARK: - Fondos y tarjetas

/// Fondo de pantalla: el gris agrupado del panel web (#f5f5f7 claro, #1c1c1e oscuro), liso.
struct ArtaScreenBackground: View {
    /// Se conserva por compatibilidad: ya no hay reflector en ninguna entidad.
    var glow = true

    var body: some View {
        ArtaColor.bg.ignoresSafeArea()
    }
}

/// Tarjeta: la del panel web. Blanca con filo de 0.5 y sombra corta en claro; #2a2a2d con filo claro en oscuro.
struct ArtaCardBackground: View {
    var radius: CGFloat?

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: radius ?? ArtaRadius.card, style: .continuous)
        if ArtaTheme.isLight {
            shape
                .fill(ArtaColor.surface)
                .overlay(shape.strokeBorder(Color.black.opacity(0.07), lineWidth: 0.5))
                .shadow(color: Color.black.opacity(0.04), radius: 1, x: 0, y: 1)
                .shadow(color: Color.black.opacity(0.035), radius: 7, x: 0, y: 4)
        } else {
            shape
                .fill(ArtaColor.surface)
                .overlay(shape.strokeBorder(Color.white.opacity(0.07), lineWidth: 0.5))
        }
    }
}

extension View {
    /// Tarjeta del sistema con su relleno interior.
    func artaCard(padding: CGFloat = 16, radius: CGFloat? = nil) -> some View {
        self
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(ArtaCardBackground(radius: radius))
    }

    /// Fondo de pantalla de la entidad (con el brillo en Auditorio).
    func artaScreenBackground(glow: Bool = true) -> some View {
        background(ArtaScreenBackground(glow: glow))
    }
}

// MARK: - Botones

/// Acción principal: tinta con texto blanco (píldora) o plata con texto negro (4 px).
/// `compact`: la versión chica de las filas (aprobar, corregir).
struct ArtaPrimaryButtonStyle: ButtonStyle {
    var fullWidth = true
    var compact = false

    func makeBody(configuration: Configuration) -> some View {
        ArtaButtonBody(configuration: configuration, kind: .primary, fullWidth: fullWidth, compact: compact)
    }
}

/// Acción secundaria: superficie con borde de línea fuerte.
struct ArtaSecondaryButtonStyle: ButtonStyle {
    var fullWidth = true
    var compact = false

    func makeBody(configuration: Configuration) -> some View {
        ArtaButtonBody(configuration: configuration, kind: .secondary, fullWidth: fullWidth, compact: compact)
    }
}

/// Acción destructiva (rechazar, pedir corrección): discreta, igual que la secundaria pero con
/// el texto en el color de peligro; nunca un relleno teñido. Siempre pasa por una confirmación.
struct ArtaDestructiveButtonStyle: ButtonStyle {
    var fullWidth = true
    var compact = false

    func makeBody(configuration: Configuration) -> some View {
        ArtaButtonBody(configuration: configuration, kind: .destructive, fullWidth: fullWidth, compact: compact)
    }
}

private enum ArtaButtonKind { case primary, secondary, destructive }

private struct ArtaButtonBody: View {
    let configuration: ButtonStyleConfiguration
    let kind: ArtaButtonKind
    let fullWidth: Bool
    let compact: Bool
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        let shape = ArtaControlShape()
        configuration.label
            .font(.system(textStyle).weight(.semibold))
            .foregroundStyle(foreground)
            .lineLimit(1)
            .padding(.horizontal, compact ? 14 : 18)
            .padding(.vertical, compact ? 8 : 13)
            // Ronda 8 (defecto 6): los compactos (Foto, Archivo…) median 32-34 pt; ahora se dibujan de 44 pt, no solo con el área
            // de toque ampliada.
            .frame(minHeight: compact ? 44 : nil)
            .frame(maxWidth: fullWidth ? .infinity : nil)
            .background(shape.fill(fill))
            .overlay(shape.strokeBorder(border, lineWidth: 1))
            .contentShape(shape)
            .opacity(configuration.isPressed ? 0.82 : 1)
            .scaleEffect(configuration.isPressed ? 0.985 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
            .animation(.easeOut(duration: 0.18), value: isEnabled)
    }

    private var textStyle: Font.TextStyle { compact ? .footnote : .subheadline }

    /// Apagado a propósito, no un negro deslavado: relleno neutro, texto terciario y sin sombra.
    private var foreground: Color {
        guard isEnabled else { return ArtaColor.tertiary }
        switch kind {
        case .primary: return ArtaColor.onAccent
        case .secondary: return ArtaColor.text
        case .destructive: return ArtaColor.danger
        }
    }

    private var fill: AnyShapeStyle {
        if kind == .primary { return isEnabled ? ArtaColor.accentFill : AnyShapeStyle(ArtaColor.surface2) }
        // Ronda 5 (05-12-2026): botones secundarios con relleno tonal suave, sin contorno gris de 1 pt.
        return AnyShapeStyle(ArtaColor.surface2)
    }

    private var border: Color { .clear }
}

// MARK: - Piezas comunes

struct Avatar: View {
    let name: String
    var size: CGFloat = 44
    var channel = false
    /// Se redibuja cuando se reparten de nuevo los tonos de persona (ronda 9).
    @ObservedObject private var tones = PersonTone.store

    var body: some View {
        ZStack {
            if channel {
                Circle().fill(ArtaColor.surface2)
                Circle().strokeBorder(ArtaColor.line, lineWidth: 1)
            } else {
                // Foto de color por persona (Adam, 04-12-2026: «el chat como WhatsApp»), igual que la web y Android.
                Circle().fill(PersonTone.color(for: name))
            }
            Text(channel ? "#" : initials(of: name))
                .font(.system(size: size * 0.38, weight: .semibold))
                .foregroundStyle(channel ? ArtaColor.text : Color.white)
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// Ocho tonos de persona, ya oscuros (iniciales blancas a ≥ 4.5:1).
/// Ronda 9 (05-12-2026, defecto 8): ningún tono es el de un módulo. El índice 4 ya no es el verde de Dinero (`#207B37`: Finanzas,
/// Anticipos, «Aprobar»), que hacía que Lucía y Valeria se leyeran como un módulo de dinero, ni la pizarra de Plantillas: es un
/// café. El resto sigue el orden de la web (`$person-tones`), así que el mismo nombre parte del mismo índice.
///
/// Dos personas del equipo no pueden verse iguales (en la demo Lucía y Valeria caían las dos en el índice 4): `register` reparte
/// los tonos cuando se conoce a la gente (directorio, chat, perfil). No lleva `@MainActor`: se llama desde cualquier contexto
/// (vistas, tareas, utilidades) y el estado va protegido con un cerrojo.
///
/// Ronda 14 (defecto 3): el índice 1 pasa de la pizarra apagada #4A5F6B (S 18 %, casi la de «Plantillas») al azul vaquero #1D65A5
/// (H 208°, S 70 %, L 38 %; blanco 6.1:1): 39 de distancia CIELAB al índigo de Lucía (#4F46B8) y ≥ 28 a cualquier módulo. Android
/// (`PersonTone`): índice 1 → #1D65A5. La web (`$person-tones`) conserva el suyo hasta que se decida igualarlo.
enum PersonTone {
    private static let tones: [UInt32] = [0x6D338A, 0x1D65A5, 0x4F46B8, 0x9A5B00, 0x7B5A36, 0x4D7C0F, 0x00738A, 0x66680A]

    /// Ronda 12 (defecto 5): tonos fijos de las personas del modo de muestra (las cuatro de `demo/fixtures`), para que la captura de
    /// tienda no dependa del azar del nombre. Lucía pasa del café (#7B5A36, café sobre el banner café de su perfil) al índigo vivo;
    /// Daniela, que en «Todo» era morada como el mosaico de Campañas (3° de matiz), al ámbar; Mateo (pizarra) y Valeria (verde)
    /// conservan el que ya tenían. Solo rige con el demo activo: las personas reales siguen con el reparto por nombre.
    private static let demoTones: [String: Int] = [
        "Lucía Méndez Arriaga": 2,
        "Daniela Reyes Montes": 3,
        "Mateo Ríos Calderón": 1,
        "Valeria Ortega Luna": 5,
    ]

    /// El tono fijo de la demo para esa persona, o `nil` fuera de ella.
    private static func demoTone(_ name: String) -> Int? {
        DemoMode.isActive ? demoTones[name] : nil
    }

    /// Avisa a quien dibuja avatares cuando se reparten de nuevo los tonos (`Avatar` lo observa).
    final class Store: ObservableObject {
        @Published fileprivate(set) var revision = 0
    }

    static let store = Store()

    private static let lock = NSLock()
    /// nombre → tono repartido. Una vez dado, la persona lo conserva toda la sesión (no cambia al llegar gente nueva).
    private static var assigned: [String: Int] = [:]

    /// Ronda 9 (defecto 8): un color por persona, sin repetir. En una primera pasada cada quien conserva el tono que le sale de su
    /// nombre (`toneFor`) si nadie lo tiene; a quien choca se le da el tono libre más lejano en matiz de los ya repartidos. Las
    /// personas nuevas se reparten en orden de id (no depende de qué pantalla cargó primero). Con más de 8 personas se reciclan.
    static func register(_ people: [(id: String, name: String)]) {
        lock.lock()
        var changed = false
        // Demo: los tonos fijos van primero, así nadie más los toma ni se mueven por la llegada de otra persona.
        if DemoMode.isActive {
            for (name, tone) in demoTones where assigned[name] == nil {
                assigned[name] = tone
                changed = true
            }
        }
        var used = Set(assigned.values)
        var chocan: [String] = []
        for person in people.sorted(by: { $0.id < $1.id }) where !person.name.isEmpty && assigned[person.name] == nil {
            let own = toneFor(person.name)
            if used.contains(own) {
                if !chocan.contains(person.name) { chocan.append(person.name) }
            } else {
                assigned[person.name] = own
                used.insert(own)
                changed = true
            }
        }
        for name in chocan where assigned[name] == nil {
            let libres = tones.indices.filter { !used.contains($0) }
            let tone: Int
            if libres.isEmpty {
                tone = toneFor(name)
            } else {
                func holgura(_ candidato: Int) -> Double {
                    used.map { hueGap(hue(of: tones[candidato]), hue(of: tones[$0])) }.min() ?? 360
                }
                tone = libres.max(by: { holgura($0) < holgura($1) }) ?? toneFor(name)
            }
            assigned[name] = tone
            used.insert(tone)
            changed = true
        }
        lock.unlock()
        guard changed else { return }
        if Thread.isMainThread {
            store.revision += 1
        } else {
            DispatchQueue.main.async { store.revision += 1 }
        }
    }

    private static func hue(of rgb: UInt32) -> Double {
        let r = Double((rgb >> 16) & 0xFF) / 255
        let g = Double((rgb >> 8) & 0xFF) / 255
        let b = Double(rgb & 0xFF) / 255
        let hi = max(r, g, b)
        let d = hi - min(r, g, b)
        if d == 0 { return 0 }
        let h: Double
        if hi == r { h = ((g - b) / d).truncatingRemainder(dividingBy: 6) }
        else if hi == g { h = (b - r) / d + 2 }
        else { h = (r - g) / d + 4 }
        return (h * 60 + 360).truncatingRemainder(dividingBy: 360)
    }

    private static func hueGap(_ a: Double, _ b: Double) -> Double {
        let d = abs(a - b)
        return min(d, 360 - d)
    }

    /// El tono de una persona: el repartido o, si aún no se la conoce, el estable por nombre.
    private static func rgbOf(_ name: String) -> UInt32 {
        lock.lock()
        defer { lock.unlock() }
        return tones[assigned[name] ?? demoTone(name) ?? toneFor(name)]
    }

    static func color(for name: String) -> Color {
        let rgb = rgbOf(name)
        return Color(
            red: Double((rgb >> 16) & 0xFF) / 255,
            green: Double((rgb >> 8) & 0xFF) / 255,
            blue: Double(rgb & 0xFF) / 255
        )
    }

    /// Revisión 05-12-2026 (maqueta aprobada): el tono más hondo de la persona, para el final del degradado de su portada.
    static func deep(for name: String) -> Color {
        let rgb = rgbOf(name)
        let k = 0.61
        return Color(
            red: Double((rgb >> 16) & 0xFF) * k / 255,
            green: Double((rgb >> 8) & 0xFF) * k / 255,
            blue: Double(rgb & 0xFF) * k / 255
        )
    }

    /// Ronda 5 (05-12-2026): los dos extremos del degradado de la portada: el tono de la persona y el mismo tono un poco más hondo
    /// (se baja el brillo en HSB, sin mezclar con negro, para que no caiga en café ni caqui).
    static func coverColors(for name: String) -> [Color] {
        let rgb = rgbOf(name)
        var hue: CGFloat = 0
        var sat: CGFloat = 0
        var bri: CGFloat = 0
        var alpha: CGFloat = 0
        UIColor(hex: rgb).getHue(&hue, saturation: &sat, brightness: &bri, alpha: &alpha)
        let top = UIColor(hue: hue, saturation: min(1, sat + 0.04), brightness: min(1, bri * 1.06), alpha: 1)
        let bottom = UIColor(hue: hue, saturation: min(1, sat + 0.10), brightness: bri * 0.74, alpha: 1)
        return [Color(top), Color(bottom)]
    }

    /// Portada del perfil: el degradado y si la hora de la barra de estado que queda encima va en BLANCO (`whiteTime`).
    ///
    /// Ronda 14 (defecto 3): el ámbar de Daniela (#9A5B00) con 10 % y 30 % de negro daba #8B5200 a #6C4000, que se lee café: un ámbar
    /// que deja pasar texto blanco a ≥ 4.5:1 es, por física, un naranja oscuro (con S 100 %, a 4.6:1 el más claro es #A96500). Por eso
    /// los tonos cálidos (matiz 20° a 60°) llevan una portada de ámbar VIVO (#F5960C a #CC6E00) y la hora va OSCURA encima (7.5:1);
    /// el disco de las iniciales conserva el tono de la persona (#9A5B00, iniciales blancas) y su aro blanco lo separa de la portada.
    /// Solo con el tema claro (ARTA) y con tonos de ámbar o naranja saturados (S ≥ 85 %: el café #7B5A36 no entra): el Auditorio
    /// oscuro lleva la hora blanca de siempre y el degradado de antes. Los demás tonos no cambian (el índigo de Lucía ya se leía vivo).
    /// Android: mismo criterio (ámbar #F5960C → #CC6E00, iconos de estado oscuros).
    static func cover(for name: String) -> (colors: [Color], whiteTime: Bool) {
        let rgb = rgbOf(name)
        let r: Double = Double((rgb >> 16) & 0xFF) / 255
        let g: Double = Double((rgb >> 8) & 0xFF) / 255
        let b: Double = Double(rgb & 0xFF) / 255
        let hi: Double = max(r, g, b)
        let lo: Double = min(r, g, b)
        let saturacion: Double = hi == 0 ? 0 : (hi - lo) / hi
        let matiz: Double = hue(of: rgb)
        if ArtaTheme.isLight, saturacion >= 0.85, matiz >= 20, matiz <= 60 {
            let cima = Color(hue: matiz / 360, saturation: 0.95, brightness: 0.96)
            let fondo = Color(hue: max(matiz - 3, 0) / 360, saturation: 1.0, brightness: 0.80)
            return ([cima, fondo], false)
        }
        // Como hasta la ronda 13: el tono de la persona con 10 % y 30 % de negro.
        func conNegro(_ k: Double) -> Color {
            Color(red: r * (1 - k), green: g * (1 - k), blue: b * (1 - k))
        }
        return ([conNegro(0.10), conNegro(0.30)], true)
    }

    /// Revisión 05-12-2026: el nombre de quien escribe, en su color y legible sobre la burbuja. En claro es el mismo tono de
    /// `color(for:)` (≥ 4.5:1 sobre blanco); en oscuro, el tono aclarado hacia blanco.
    static func ink(for name: String) -> Color {
        if ArtaTheme.isLight { return color(for: name) }
        let rgb = rgbOf(name)
        func channel(_ shift: UInt32) -> Double {
            let value = Double((rgb >> shift) & 0xFF)
            return (value + (255 - value) * 0.55) / 255
        }
        return Color(red: channel(16), green: channel(8), blue: channel(0))
    }
}

struct CountBadge: View {
    let count: Int
    var muted = false

    var body: some View {
        Text(count > 99 ? "99+" : "\(count)")
            .font(.arta(11, .bold))
            .monospacedDigit()
            .foregroundStyle(muted ? ArtaColor.muted : ArtaColor.onAccent)
            .padding(.horizontal, 6)
            .frame(minWidth: 20, minHeight: 20)
            .background(
                ArtaControlShape(squareRadius: 3)
                    .fill(muted ? AnyShapeStyle(ArtaColor.surface2) : ArtaColor.accentFill)
            )
    }
}

/// Vacío, error o «sin resultados»: el mismo estilo en toda la app (ícono en un círculo
/// de superficie con línea fina, título 600, mensaje secundario y, si aplica, una acción).
struct EmptyState: View {
    let icon: String
    let title: String
    var message: String?
    var actionTitle: String?
    var action: (() -> Void)?
    /// Ronda 11 (defecto 6): el módulo dueño de la pantalla. Con él, la acción («Reintentar», «Nueva conversación») va en el
    /// color de su módulo (naranja en Tareas, verde azulado en Chat, morado en Eventos) y no en el azul del sistema.
    var module: ModuleStyle?

    var body: some View {
        VStack(spacing: ArtaSpace.m) {
            ZStack {
                Circle().fill(ArtaColor.surface2)
                Circle().strokeBorder(ArtaColor.line, lineWidth: 1)
                Image(systemName: icon)
                    .font(.system(size: 22, weight: .regular))
                    .foregroundStyle(ArtaColor.muted)
            }
            .frame(width: 60, height: 60)
            .padding(.bottom, ArtaSpace.xs)
            .accessibilityHidden(true)
            Text(title)
                .font(.headline)
                .foregroundStyle(ArtaColor.text)
                .multilineTextAlignment(.center)
            if let message, !message.isEmpty {
                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(ArtaColor.muted)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: 300)
            }
            if let actionTitle, let action {
                if let module {
                    Button(actionTitle, action: action)
                        .buttonStyle(ModulePrimaryButtonStyle(module: module, fullWidth: false))
                        .padding(.top, ArtaSpace.xs)
                } else {
                    Button(actionTitle, action: action)
                        .buttonStyle(ArtaPrimaryButtonStyle(fullWidth: false))
                        .padding(.top, ArtaSpace.xs)
                }
            }
        }
        .padding(ArtaSpace.xxxl)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityElement(children: .contain)
    }
}

// MARK: - Espaciado y márgenes (grilla de 4 pt)

enum ArtaSpace {
    static let xxs: CGFloat = 2
    static let xs: CGFloat = 4
    static let s: CGFloat = 8
    static let m: CGFloat = 12
    static let l: CGFloat = 16
    static let xl: CGFloat = 20
    static let xxl: CGFloat = 24
    static let xxxl: CGFloat = 32
}

enum ArtaLayout {
    /// Margen lateral de pantalla: el mismo que usa el sistema en listas, buscador y
    /// barras (20 pt en los iPhone anchos —Plus y Pro Max—, 16 en los demás). Así las
    /// pantallas propias y las listas del sistema quedan alineadas al mismo borde.
    @MainActor static var gutter: CGFloat {
        UIScreen.main.bounds.width >= 414 ? 20 : 16
    }

    /// Lo que se desvanece arriba de la barra de pestañas (y el aire extra que deja el
    /// contenido para que lo último nunca quede bajo el desvanecido).
    static let bottomFade: CGFloat = 28

    /// Aire al final de las pantallas con pestañas. Explorando con datos de muestra, además, lo
    /// que ocupa la pastilla de `DemoBanner`: lo último nunca se queda debajo de ella.
    static var scrollBottomMargin: CGFloat {
        bottomFade + (DemoMode.enteredFromLogin ? 52 : 0)
    }
}

// MARK: - Área de toque

/// Área de toque más grande que lo que se dibuja: el dedo pide 44 pt aunque el control mida menos.
struct ArtaHitArea: Shape {
    var dx: CGFloat = 0
    var dy: CGFloat = 0

    func path(in rect: CGRect) -> Path {
        Path(rect.insetBy(dx: -dx, dy: -dy))
    }
}

extension View {
    /// En la etiqueta del botón (no en el botón): amplía el toque sin mover el diseño.
    /// Solo dentro de un desplazamiento vertical: un `ScrollView` horizontal recorta los toques a su alto.
    func artaHitArea(dx: CGFloat = 0, dy: CGFloat = 0) -> some View {
        contentShape(ArtaHitArea(dx: dx, dy: dy))
    }
}

// MARK: - Bordes de desplazamiento

/// Desvanecido del fondo bajo la barra de pestañas flotante: lo que se desplaza se funde
/// con el papel (o el negro) antes de llegar a la barra y no asoma cortado alrededor de
/// ella. No intercepta toques.
/// Fondo opaco bajo la barra de pestañas flotante (ronda 7): sólido desde el borde de la pantalla hasta el borde de
/// arriba de la barra y un desvanecido corto encima, de modo que nada del contenido asome a los lados ni sobre la barra.
struct ArtaBarBackdrop: View {
    /// Alto del desvanecido sobre la barra.
    static let fade: CGFloat = 24

    var body: some View {
        GeometryReader { proxy in
            let inset = proxy.safeAreaInsets.bottom
            VStack(spacing: 0) {
                Spacer(minLength: 0)
                LinearGradient(
                    colors: [ArtaColor.bg.opacity(0), ArtaColor.bg],
                    startPoint: .top,
                    endPoint: .bottom
                )
                .frame(height: Self.fade)
                ArtaColor.bg.frame(height: ArtaFloatingTabBar.reserved + inset)
            }
            .ignoresSafeArea(.container, edges: .bottom)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

struct ArtaBottomScrim: View {
    var fade: CGFloat = ArtaLayout.bottomFade
    /// Con la barra de pestañas a la vista (`artaBarReserved` > 0) el fondo lo pone `ArtaBarBackdrop`.
    @Environment(\.artaBarReserved) private var barReserved

    var body: some View {
        if barReserved > 0 {
            Color.clear.allowsHitTesting(false).accessibilityHidden(true)
        } else {
            scrim
        }
    }

    private var scrim: some View {
        GeometryReader { proxy in
            let inset = proxy.safeAreaInsets.bottom
            // Parte del degradado entra bajo la barra; el resto, sólido hasta el borde.
            let overlap = min(inset, 22)
            VStack(spacing: 0) {
                Spacer(minLength: 0)
                LinearGradient(
                    stops: [
                        .init(color: ArtaColor.bg.opacity(0), location: 0),
                        // Más corto y más opaco: el texto ya no se lee «fantasma» sobre la barra (revisión 05-12-2026).
                        .init(color: ArtaColor.bg.opacity(0.94), location: 0.4),
                        .init(color: ArtaColor.bg, location: 1),
                    ],
                    startPoint: .top,
                    endPoint: .bottom
                )
                .frame(height: fade + overlap)
                ArtaColor.bg.frame(height: max(inset - overlap, 0))
            }
            .ignoresSafeArea(.container, edges: .bottom)
        }
        // Con el teclado arriba, el desvanecido se queda abajo (tapado), no sube con él.
        .ignoresSafeArea(.keyboard, edges: .bottom)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// Franja bajo la barra de estado: lo que sube al desplazarse se desvanece antes de la hora y
/// las señales, en vez de quedar encimado a ellas. Usa el mismo fondo de la pantalla (con el
/// brillo del Auditorio) para que no se note la orilla. No intercepta toques.
struct ArtaStatusBarScrim: View {
    /// Igual que el fondo de la pantalla: con o sin el brillo del Auditorio.
    var glow = true
    /// Ronda 5 (05-12-2026): el color del fondo de la pantalla si no es el de siempre (la conversación, de un solo tono).
    var tint: Color? = nil

    var body: some View {
        // Sólido hasta el borde de la barra de estado y luego un desvanecido corto: antes el desvanecido empezaba a
        // media barra y se leía texto fantasma junto a la hora (revisión 05-12-2026).
        Group {
            if let tint {
                tint.ignoresSafeArea()
            } else {
                ArtaScreenBackground(glow: glow)
            }
        }
            .mask(alignment: .top) {
                LinearGradient(
                    stops: [
                        .init(color: .black, location: 0),
                        .init(color: .black, location: Self.solidFraction),
                        .init(color: .clear, location: 1),
                    ],
                    startPoint: .top,
                    endPoint: .bottom
                )
                .frame(height: Self.height)
            }
            .ignoresSafeArea()
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }

    /// Alto de la franja: la barra de estado y nada más (59-62 pt en los iPhone con isla). Ronda 8 (defecto 4): el desvanecido de
    /// 18 pt por debajo de la barra lavaba el cuarto de arriba de los botones «+» y de la portada, que empiezan justo ahí; ahora
    /// el velo termina en el borde de la barra de estado.
    @MainActor private static var height: CGFloat { Self.status }

    @MainActor private static var status: CGFloat {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let status = scene?.statusBarManager?.statusBarFrame.height ?? 0
        return status > 0 ? status : 54
    }

    /// Sólido hasta 12 pt antes del borde (donde acaban la hora y las señales) y desvanecido en esos 12 pt.
    @MainActor private static var solidFraction: CGFloat { max(status - 12, 1) / status }
}

extension View {
    /// Pantallas con la barra de pestañas visible: desvanecido abajo y aire para que el
    /// último bloque se pueda leer completo al final del desplazamiento; arriba, nada se
    /// encima a la barra de estado.
    ///
    /// Ronda 12 (defecto 1): `top: false` para la lista que NO empieza en el borde de la pantalla (Enviados: el `ScrollView`
    /// arranca bajo el segmentado). El velo de la barra de estado se pinta pegado al borde SUPERIOR DE LA LISTA, así que ahí
    /// tapaba (≈ 50 pt) la primera tarjeta y el «Hoy». Las listas que sí llegan al borde de la pantalla lo dejan en `true`.
    func artaTabBarScrim(glow: Bool = true, top: Bool = true) -> some View {
        self
            .contentMargins(.bottom, ArtaLayout.scrollBottomMargin, for: .scrollContent)
            // 12-12-2026: con la barra de pestañas del sistema el fondo de abajo lo pone su material; sin desvanecido propio.
            .overlay(alignment: .top) {
                if top { ArtaStatusBarScrim(glow: glow) }
            }
    }

    /// Filas horizontales (chips): los bordes se desvanecen en vez de cortar una etiqueta
    /// a la mitad contra el borde de la pantalla.
    func artaHorizontalEdgeFade(_ width: CGFloat = ArtaSpace.l) -> some View {
        mask {
            HStack(spacing: 0) {
                LinearGradient(colors: [.clear, .black], startPoint: .leading, endPoint: .trailing)
                    .frame(width: width)
                Rectangle().fill(.black)
                LinearGradient(colors: [.black, .clear], startPoint: .leading, endPoint: .trailing)
                    .frame(width: width)
            }
        }
    }
}

// MARK: - Línea fina

/// Separador de 1 pt en el color de línea, con sangría para no cruzar la tarjeta de lado a lado.
struct ArtaDivider: View {
    var leading: CGFloat = 0

    var body: some View {
        Rectangle()
            .fill(ArtaColor.line)
            .frame(height: 1)
            .padding(.leading, leading)
            .accessibilityHidden(true)
    }
}

// MARK: - Estado presionado

/// Tarjetas, mosaicos y filas tocables: se hunden apenas (escala y tono) con un resorte corto.
struct ArtaPressStyle: ButtonStyle {
    var scale: CGFloat = 0.98

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? scale : 1)
            .opacity(configuration.isPressed ? 0.86 : 1)
            .animation(.spring(response: 0.26, dampingFraction: 0.72), value: configuration.isPressed)
    }
}

// MARK: - Esqueleto con brillo

/// Brillo que recorre los marcadores de carga: blanco suave sobre papel en ARTA, reflejo
/// plata tenue en Auditorio. Con «Reducir movimiento», queda quieto.
struct ArtaShimmer: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var phase: CGFloat = 0

    func body(content: Content) -> some View {
        content
            .overlay {
                if !reduceMotion {
                    GeometryReader { geo in
                        let width = geo.size.width
                        let band = max(width * 0.45, 120)
                        LinearGradient(
                            colors: [.clear, highlight, .clear],
                            startPoint: .leading,
                            endPoint: .trailing
                        )
                        .frame(width: band)
                        .offset(x: -band + phase * (width + band))
                    }
                    .mask { content }
                    .allowsHitTesting(false)
                }
            }
            .onAppear {
                guard !reduceMotion else { return }
                withAnimation(.linear(duration: 1.35).repeatForever(autoreverses: false)) { phase = 1 }
            }
    }

    private var highlight: Color {
        ArtaTheme.isLight ? Color.white.opacity(0.75) : Color(hex: 0xC7CCD4, opacity: 0.1)
    }
}

extension View {
    func artaShimmer() -> some View { modifier(ArtaShimmer()) }
}

/// Marcador de carga (barra redondeada en el relleno neutro).
struct SkeletonBar: View {
    var width: CGFloat?
    var height: CGFloat = 10

    var body: some View {
        RoundedRectangle(cornerRadius: min(height / 2, ArtaRadius.small), style: .continuous)
            .fill(ArtaColor.surface2)
            .frame(width: width, height: height)
    }
}

// MARK: - Texto

/// «1 pendiente» / «3 pendientes».
func pluralized(_ count: Int, _ one: String, _ many: String) -> String {
    "\(count) \(count == 1 ? one : many)"
}
