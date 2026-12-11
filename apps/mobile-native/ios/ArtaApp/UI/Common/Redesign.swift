import SwiftUI
import UIKit

// Revisión 05-12-2026 (maqueta aprobada por Adam: `datos/proyectos-claude/arta-producciones/rediseno-apps-2026-12-05`).
// Piezas compartidas del rediseño de iOS: color por módulo, encabezado de pestaña, botones redondos, segmentado,
// buscador, etiquetas, póster de evento, esqueleto y las dos llaves de entorno que usa `HomeView`.
// El mapa de color por módulo es uno solo: `ModuleTint.hex(for:)` (UI/More/MoreView.swift).

// MARK: - Color por módulo

/// Un módulo con los cuatro usos de su color, siempre legibles en la entidad activa (clara u oscura):
/// - `color`: marca, cuadro de ícono, barra de avance (el color pleno de la maqueta).
/// - `fill` / `onFill`: relleno de botones y chips seleccionados con su texto (≥ 4.5:1 en las dos entidades).
/// - `ink`: texto e íconos sueltos sobre el fondo de la pantalla o de una tarjeta (≥ 4.5:1).
/// - `soft`: fondo suave del mismo color (pestaña activa, etiquetas).
struct ModuleStyle {
    let base: UInt32

    var color: Color { Color(hex: base) }

    var fill: Color {
        ArtaTheme.isLight ? ModuleTint.mix(base, 0x000000, 0.08) : ModuleTint.mix(base, 0xFFFFFF, 0.45)
    }

    var onFill: Color { ArtaTheme.isLight ? Color.white : Color(hex: 0x0A0A0B) }

    var ink: Color {
        // Ronda 6 (defecto 19): el verde azulado, el azul y el naranja de las pestañas seleccionadas quedaban en 4.3–4.6:1
        // sobre su pastilla suave; estos tonos más hondos pasan 4.5:1 con margen.
        if ArtaTheme.isLight {
            switch base {
            case 0x00897B: return Color(hex: 0x00695C)
            case 0x1A73E8: return Color(hex: 0x1458B8)
            case 0xC2510A: return Color(hex: 0x9A3F06)
            default: return ModuleTint.mix(base, 0x000000, 0.12)
            }
        }
        // Ronda 8 (defecto 18): «Todo» (grafito) en oscuro quedaba más apagada que las pestañas sin seleccionar y su píldora a 1.07:1
        // de la barra; ahora etiqueta clara y píldora un escalón más clara que la barra.
        if base == Self.graphiteBase { return Color(hex: 0xF2F2F7) }
        return ModuleTint.mix(base, 0xFFFFFF, 0.45)
    }

    /// El grafito de la pestaña «Todo».
    private static let graphiteBase: UInt32 = 0x3C4043

    var soft: Color {
        if !ArtaTheme.isLight && base == Self.graphiteBase { return Color(hex: 0x48484C) }
        return Color(hex: base, opacity: ArtaTheme.isLight ? 0.12 : 0.24)
    }
}

extension ModuleTint {
    /// Mezcla dos colores `#RRGGBB` (`t` = 0 → `a`, 1 → `b`).
    static func mix(_ a: UInt32, _ b: UInt32, _ t: Double) -> Color {
        func channel(_ shift: UInt32) -> Double {
            let from = Double((a >> shift) & 0xFF)
            let to = Double((b >> shift) & 0xFF)
            return (from + (to - from) * t) / 255
        }
        return Color(.sRGB, red: channel(16), green: channel(8), blue: channel(0), opacity: 1)
    }

    static func style(for path: String) -> ModuleStyle { ModuleStyle(base: hex(for: path)) }

    /// El color de cada pestaña de la barra: Inicio azul, Eventos morado, Tareas naranja, Chat verde azulado; «Todo», grafito.
    static func style(tab: AppTab) -> ModuleStyle {
        switch tab {
        case .inicio: return style(for: "/dashboard")
        case .eventos: return style(for: "/events")
        case .tareas: return style(for: "/tasks")
        case .chats: return style(for: "/chat")
        case .mas: return ModuleStyle(base: 0x3C4043)
        }
    }
}

extension ArtaColor {
    /// Ronda 7 (defecto 7): el color del módulo Chat (verde azulado) para lo que antes heredaba el azul del sistema dentro de
    /// una conversación: «Mensajes nuevos», autor citado, marcador, reacciones, botón «…».
    static var chatInk: Color { ModuleTint.style(tab: .chats).ink }
    static var chatSoft: Color { ModuleTint.style(tab: .chats).soft }
    static var chatFill: AnyShapeStyle { AnyShapeStyle(ModuleTint.style(tab: .chats).fill) }
    static var chatOnFill: Color { ModuleTint.style(tab: .chats).onFill }

    /// Fondo de la conversación: el papel cálido de la maqueta en ARTA; el fondo de siempre en Auditorio.
    static var chatBackground: Color { ArtaTheme.isLight ? Color(hex: 0xECE9E2) : Color(hex: 0x1C1C1E) }
}

/// «Vence hoy», no «vence hoy».
func capFirst(_ text: String) -> String { text.prefix(1).uppercased() + text.dropFirst() }

// MARK: - Llaves de entorno

private struct ArtaTabActiveKey: EnvironmentKey { static let defaultValue = true }
private struct ArtaBarReservedKey: EnvironmentKey { static let defaultValue: CGFloat = 0 }

extension EnvironmentValues {
    /// La pestaña de esta pantalla es la que se ve. Las demás siguen vivas (con su pila y su desplazamiento) pero
    /// invisibles: recargan al volver a ser la activa con `.task(id:)`.
    var artaTabActive: Bool {
        get { self[ArtaTabActiveKey.self] }
        set { self[ArtaTabActiveKey.self] = newValue }
    }

    /// Lo que ocupa la barra de pestañas flotante abajo (0 si está oculta o sube el teclado).
    var artaBarReserved: CGFloat {
        get { self[ArtaBarReservedKey.self] }
        set { self[ArtaBarReservedKey.self] = newValue }
    }
}

/// Deja libre abajo el espacio de la barra flotante: el contenido (y su desplazamiento) termina arriba de ella.
private struct ArtaBarInset: ViewModifier {
    @Environment(\.artaBarReserved) private var reserved

    func body(content: Content) -> some View {
        content.safeAreaInset(edge: .bottom, spacing: 0) {
            Color.clear.frame(height: reserved)
        }
    }
}

extension View {
    func artaBarInset() -> some View { modifier(ArtaBarInset()) }

    /// Columna de una pantalla con desplazamiento: ocupa exactamente el ancho del `ScrollView` menos los márgenes. Si un
    /// hijo pide más (letra de accesibilidad), se recorta él en vez de ensanchar toda la columna y sacarla de la
    /// pantalla (ronda 7, defecto 2: Tareas en AX2 arrancaba en x = 0 y se cortaba a la derecha).
    func artaScreenColumn(margin: CGFloat) -> some View {
        containerRelativeFrame(.horizontal, alignment: .leading) { width, _ in max(width - 2 * margin, 0) }
            .frame(maxWidth: .infinity, alignment: .center)
    }

    /// Tarjeta de la maqueta aprobada: radio 18, sin relleno interior (cada fila trae el suyo).
    func moduleCard() -> some View {
        self
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(ArtaCardBackground(radius: 18))
    }
}

// MARK: - Encabezado de pestaña

/// Encabezado igual en todas las pestañas: botones redondos a la derecha, la rayita del color del módulo y el título
/// grande, siempre a la misma altura (sin franja vacía entre la hora y el título). Va dentro del desplazamiento.
struct ArtaScreenHeader<Trailing: View>: View {
    let title: String
    var subtitle: String?
    let module: ModuleStyle
    var titleIdentifier: String?
    let trailing: Trailing

    @ScaledMetric(relativeTo: .largeTitle) private var titleSize: CGFloat = 32

    init(
        _ title: String,
        subtitle: String? = nil,
        module: ModuleStyle,
        titleIdentifier: String? = nil,
        @ViewBuilder trailing: () -> Trailing
    ) {
        self.title = title
        self.subtitle = subtitle
        self.module = module
        self.titleIdentifier = titleIdentifier
        self.trailing = trailing()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Spacer(minLength: 0)
                trailing
            }
            // Sin botones a la derecha (Todo) la franja no ocupa 44 pt de aire vacío sobre el título (ronda 6).
            .frame(minHeight: Trailing.self == EmptyView.self ? 8 : 44)
            Capsule()
                .fill(module.color)
                .frame(width: 44, height: 4)
                .padding(.top, 2)
                .accessibilityHidden(true)
            Text(title)
                .font(.system(size: titleSize, weight: .bold))
                .tracking(-0.8)
                .foregroundStyle(ArtaColor.text)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .padding(.top, 8)
                .accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier(titleIdentifier ?? "")
            if let subtitle, !subtitle.isEmpty {
                Text(subtitle)
                    .font(.arta(15, .regular))
                    .foregroundStyle(ArtaColor.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 2)
            }
        }
        .padding(.bottom, 12)
    }
}

extension ArtaScreenHeader where Trailing == EmptyView {
    init(_ title: String, subtitle: String? = nil, module: ModuleStyle, titleIdentifier: String? = nil) {
        self.init(title, subtitle: subtitle, module: module, titleIdentifier: titleIdentifier) { EmptyView() }
    }
}

// MARK: - Botones redondos

/// Globo rojo de pendientes (campana, pestaña Chat).
struct ArtaBadge: View {
    let count: Int

    var body: some View {
        Text(count > 99 ? "99+" : "\(count)")
            .font(.arta(11, .bold))
            .monospacedDigit()
            .foregroundStyle(Color.white)
            .padding(.horizontal, 5)
            .frame(minWidth: 18, minHeight: 18)
            .background(Capsule().fill(Color(hex: 0xD70015)))
            .overlay(Capsule().strokeBorder(ArtaColor.bg, lineWidth: 2))
            .accessibilityHidden(true)
    }
}

/// La cara de un botón redondo de 44: relleno tonal suave (ronda 5, sin contorno), o relleno del color del módulo.
struct ArtaRoundLabel: View {
    let systemImage: String
    var fill: Color? = nil
    var glyph: Color? = nil
    var badge = 0

    var body: some View {
        Image(systemName: systemImage)
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(glyph ?? ArtaColor.text)
            // Ronda 6 (05-12-2026): el círculo mide 44 pt (HIG), no 40 con el toque de 44 por fuera.
            .frame(width: 44, height: 44)
            .background(Circle().fill(fill ?? ArtaColor.surface2))
            .overlay(alignment: .topTrailing) {
                // Ronda 6: la insignia sigue el tamaño de letra hasta «xxxLarge»; con accesibilidad grande tapaba la campana.
                if badge > 0 { ArtaBadge(count: badge).dynamicTypeSize(...DynamicTypeSize.xxxLarge).offset(x: 5, y: -4) }
            }
            .contentShape(Rectangle())
    }
}

struct ArtaRoundButton: View {
    let systemImage: String
    let label: String
    var fill: Color? = nil
    var glyph: Color? = nil
    var badge = 0
    var identifier: String? = nil
    let action: () -> Void

    var body: some View {
        Button {
            Haptics.tap()
            action()
        } label: {
            ArtaRoundLabel(systemImage: systemImage, fill: fill, glyph: glyph, badge: badge)
        }
        .buttonStyle(ArtaPressStyle(scale: 0.94))
        .accessibilityLabel(badge > 0 ? "\(label), \(badge) sin leer" : label)
        .accessibilityIdentifier(identifier ?? "")
    }
}

/// Botón en cápsula del color del módulo («Autorizar», «Aprobar», «Abrir tarea») o con borde («Ver»).
struct ModuleCapsuleButton: View {
    let title: String
    let module: ModuleStyle
    var filled = true
    /// Ronda 9 (defecto 12): lo que lee VoiceOver. Sin él, el rotor lista cuatro «Ver, botón» idénticos; con él dice qué se ve o se
    /// autoriza («Ver orden de compra Sonido Quetzal Pro»).
    var spokenLabel: String? = nil
    let action: () -> Void

    var body: some View {
        Button {
            Haptics.tap()
            action()
        } label: {
            Text(title)
                .font(.arta(14, .semibold))
                .foregroundStyle(filled ? module.onFill : ArtaColor.text)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                // Ronda 7: la cápsula misma mide 44 pt como mínimo y crece con la letra (no es un alto fijo).
                .frame(minHeight: 44)
                .background(Capsule().fill(filled ? module.fill : ArtaColor.surface2))
                .contentShape(Capsule())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.96))
        .accessibilityLabel(spokenLabel ?? title)
    }
}

/// Botón principal a todo el ancho en el color del módulo (el naranja de Tareas en su detalle), con su texto legible.
struct ModulePrimaryButtonStyle: ButtonStyle {
    let module: ModuleStyle
    var fullWidth = true
    var compact = false

    func makeBody(configuration: Configuration) -> some View {
        ModulePrimaryBody(configuration: configuration, module: module, fullWidth: fullWidth, compact: compact)
    }
}

private struct ModulePrimaryBody: View {
    let configuration: ButtonStyleConfiguration
    let module: ModuleStyle
    let fullWidth: Bool
    let compact: Bool
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        configuration.label
            .font(.system(compact ? .footnote : .subheadline).weight(.semibold))
            .foregroundStyle(isEnabled ? module.onFill : ArtaColor.tertiary)
            .lineLimit(1)
            .padding(.horizontal, compact ? 14 : 18)
            .padding(.vertical, compact ? 10 : 13)
            .frame(minHeight: 44)
            .frame(maxWidth: fullWidth ? .infinity : nil)
            .background(Capsule().fill(isEnabled ? module.fill : ArtaColor.surface2))
            .contentShape(Capsule())
            .opacity(configuration.isPressed ? 0.82 : 1)
            .scaleEffect(configuration.isPressed ? 0.985 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

/// Chip de filtro: seleccionado, relleno del color del módulo; los demás, con relleno tonal suave (sin contorno).
struct ArtaChip: View {
    let title: String
    let isOn: Bool
    let module: ModuleStyle
    var count: String? = nil
    var countColor: Color? = nil
    /// Relleno a los lados del texto (16 pt de siempre). Ronda 13 (defecto 9): la fila de chips de Chat usa 13 para que sus cuatro
    /// chips quepan en un iPhone ancho con 20 pt de margen a cada lado (antes el último terminaba a 7 pt del borde).
    var horizontalPadding: CGFloat = 16
    let action: () -> Void

    var body: some View {
        Button {
            Haptics.selection()
            action()
        } label: {
            HStack(spacing: 6) {
                Text(title)
                if let count {
                    Text(count)
                        .monospacedDigit()
                        .foregroundStyle(isOn ? module.onFill : (countColor ?? ArtaColor.muted))
                }
            }
            .font(.arta(14, .semibold))
            .foregroundStyle(isOn ? module.onFill : ArtaColor.text)
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, horizontalPadding)
            .padding(.vertical, 10)
            // Ronda 7: el chip mide 44 pt de verdad (antes 36 con 4 de aire) y crece con la letra.
            .frame(minHeight: 44)
            .background(Capsule().fill(isOn ? module.fill : ArtaColor.surface2))
            .contentShape(Capsule())
        }
        .buttonStyle(ArtaPressStyle(scale: 0.96))
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }
}

/// Cuadro de color con el ícono blanco (módulos, avisos, tipo de pendiente).
struct ModuleGlyph: View {
    let symbol: String
    let module: ModuleStyle
    var size: CGFloat = 40

    var body: some View {
        // Ronda 13 (defecto 9): el volcado de accesibilidad de Avisos listaba el ícono como `Image 'Seleccionado', Selected`
        // (`checkmark.square`), «banknote», «Documento De Texto Sin Formato»: la descripción automática del símbolo. Como en la
        // pestaña de Tareas (ronda 11, defecto 10), se oculta el propio `Image` además del cuadro: el rótulo lo da el botón o el
        // texto de la fila, nunca el glifo.
        Image(systemName: symbol)
            .font(.system(size: size * 0.5, weight: .semibold))
            .foregroundStyle(Color.white)
            .accessibilityHidden(true)
            .frame(width: size, height: size)
            .background(module.color, in: RoundedRectangle(cornerRadius: size * 0.28, style: .continuous))
            .accessibilityHidden(true)
    }
}

// MARK: - Segmentado y buscador

/// Segmentado de la maqueta: riel gris con la opción activa blanca. Cada opción es un botón con su identificador.
struct ArtaSegmented<Option: Hashable>: View {
    let options: [Option]
    @Binding var selection: Option
    let title: (Option) -> String
    var identifier: ((Option) -> String)? = nil

    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        // Ronda 7 (revisión 2): con letra de accesibilidad tres opciones en un renglón partían las palabras
        // («Envia-dos»); ahí las opciones se apilan, una por renglón y a todo el ancho.
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: 2))
            : AnyLayout(HStackLayout(spacing: 0))
        layout {
            ForEach(options, id: \.self) { option in
                segment(option)
            }
        }
        .padding(3)
        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(track))
        // Ronda 11 (defecto 9): VoiceOver lo oye como un grupo («Vista») con sus opciones dentro, una seleccionada, no como botones sueltos.
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Vista")
    }

    private var track: Color { ArtaTheme.isLight ? Color(hex: 0xE7E5E0) : ArtaColor.surface2 }

    private func segment(_ option: Option) -> some View {
        let on = option == selection
        return Button {
            guard !on else { return }
            Haptics.selection()
            withAnimation(.snappy(duration: 0.2)) { selection = option }
        } label: {
            Text(title(option))
                .font(.arta(14, .semibold))
                .foregroundStyle(on ? ArtaColor.text : ArtaColor.muted)
                // Ronda 7: con letra grande la opción baja a un segundo renglón en vez de cortarse o ensanchar la pantalla.
                .lineLimit(2)
                .multilineTextAlignment(.center)
                .minimumScaleFactor(0.85)
                .padding(.vertical, 4)
                // Ronda 11 (defecto 9): 44 pt (antes 38) para el dedo; el riel pasa de 44 a 50 pt.
                .frame(maxWidth: .infinity, minHeight: 44)
                .background {
                    if on {
                        RoundedRectangle(cornerRadius: 8, style: .continuous)
                            .fill(ArtaTheme.isLight ? Color.white : Color(hex: 0x636366))
                            .shadow(color: Color.black.opacity(ArtaTheme.isLight ? 0.10 : 0), radius: 2, x: 0, y: 1)
                    }
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
        .accessibilityIdentifier(identifier?(option) ?? "")
    }
}

/// Buscador redondo («Buscar chats y mensajes»). Con `autofocus`, abre el teclado al aparecer.
struct ArtaSearchField: View {
    let prompt: String
    @Binding var text: String
    var autofocus = false

    @FocusState private var focused: Bool

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass")
                .font(.system(size: 16, weight: .medium))
                .foregroundStyle(ArtaColor.tertiary)
                .accessibilityHidden(true)
            TextField("", text: $text, prompt: Text(prompt).foregroundColor(ArtaColor.tertiary))
                .font(.arta(16, .regular))
                .foregroundStyle(ArtaColor.text)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
                .focused($focused)
            if !text.isEmpty {
                Button {
                    text = ""
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .foregroundStyle(ArtaColor.tertiary)
                        .frame(width: 32, height: 32)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Borrar búsqueda")
            }
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 48)
        .background(Capsule().fill(ArtaColor.surface2))
        .onAppear {
            if autofocus { focused = true }
        }
    }
}

// MARK: - Etiquetas

enum ArtaTagTone { case danger, warn, neutral }

/// Etiqueta de estado de la maqueta: roja («Vence hoy 23:00»), ámbar («Entregada · espera visto bueno») o gris (fecha).
/// Texto ≥ 4.5:1 sobre su fondo, en las dos entidades.
struct ArtaTag: View {
    let text: String
    var tone: ArtaTagTone = .neutral

    private var foreground: Color {
        switch tone {
        case .danger: return ArtaTheme.isLight ? Color(hex: 0xC62828) : Color(hex: 0xFF8A80)
        case .warn: return ArtaTheme.isLight ? Color(hex: 0x9A4A00) : Color(hex: 0xFFB74D)
        case .neutral: return ArtaTheme.isLight ? Color(hex: 0x3C4A5E) : Color(hex: 0xC2C2C8)
        }
    }

    private var background: Color {
        switch tone {
        case .danger: return ArtaTheme.isLight ? Color(hex: 0xFDECEA) : Color(hex: 0xFF8A80, opacity: 0.16)
        case .warn: return ArtaTheme.isLight ? Color(hex: 0xFFF4E5) : Color(hex: 0xFFB74D, opacity: 0.16)
        case .neutral: return ArtaTheme.isLight ? Color(hex: 0xEEF1F6) : Color(hex: 0xFFFFFF, opacity: 0.10)
        }
    }

    var body: some View {
        Text(text)
            .font(.arta(12, .semibold))
            .foregroundStyle(foreground)
            .padding(.horizontal, 8)
            .padding(.vertical, 2)
            .background(background, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
            // Ronda 7 (defecto 2): con letra de accesibilidad la etiqueta baja de renglón en vez de ensanchar la pantalla.
            .lineLimit(3)
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
    }
}

// MARK: - Metadatos con separador «·»

struct MetaTag: Identifiable {
    let text: String
    let tone: ArtaTagTone

    var id: String { text }
}

/// Etiquetas (roja «Vence hoy 23:00», gris con la fecha…) y, después, los demás metadatos de una fila separados por «·»
/// («Sin evento · Sin avance»). El separador va pegado a sus dos vecinos con espacios duros: al partir el renglón nunca
/// queda un «·» huérfano ni al final ni al principio (ronda 5, 05-12-2026). Si todo no cabe en un renglón, las
/// etiquetas van arriba y los metadatos debajo.
struct TaskMetaLine: View {
    let tags: [MetaTag]
    let parts: [String]

    private var joined: String {
        parts
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .joined(separator: "\u{00A0}·\u{00A0}")
    }

    private var tagRow: some View {
        HStack(spacing: 6) {
            ForEach(tags) { tag in
                ArtaTag(text: tag.text, tone: tag.tone)
            }
        }
    }

    private func plain(_ text: String) -> some View {
        Text(text)
            .font(.arta(13, .regular))
            .foregroundStyle(ArtaColor.muted)
            .multilineTextAlignment(.leading)
    }

    @ViewBuilder
    var body: some View {
        let text = joined
        if tags.isEmpty {
            if !text.isEmpty { plain(text).lineLimit(2) }
        } else if text.isEmpty {
            tagRow
        } else {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .center, spacing: 8) {
                    tagRow
                    plain(text).lineLimit(1).fixedSize(horizontal: true, vertical: false)
                }
                VStack(alignment: .leading, spacing: 4) {
                    tagRow
                    plain(text).lineLimit(2)
                }
            }
        }
    }
}

// MARK: - Póster y avance de un evento

/// Póster del evento. El API de eventos no manda imagen: queda un bloque de color con el nombre (el color sale del
/// nombre, siempre el mismo para el mismo evento). Si llega `imagePath` se enseña la imagen: en la demo, un JPEG de
/// `fixtures/posters` (ronda 6: pósters reales de los tres eventos de muestra).
struct EventPoster: View {
    let name: String
    var width: CGFloat = 58
    var height: CGFloat = 76
    var imagePath: String? = nil

    private struct Palette {
        let from: UInt32
        let to: UInt32
        let text: UInt32
    }

    private static let palettes: [Palette] = [
        Palette(from: 0x5B2C0E, to: 0x1A0F08, text: 0xF6D8A8),
        Palette(from: 0x0F3A2A, to: 0x06140F, text: 0xBFE8CF),
        Palette(from: 0x1D2B5B, to: 0x090D1D, text: 0xC5D0FF),
        Palette(from: 0x4A1A5E, to: 0x150820, text: 0xECC9F7),
        Palette(from: 0x5E1A2B, to: 0x1A080D, text: 0xF7C9D3),
    ]

    private var palette: Palette { Self.palettes[toneFor(name) % Self.palettes.count] }

    var body: some View {
        Group {
            if let imagePath, !imagePath.isEmpty {
                if let local = DemoPosters.image(imagePath) {
                    // Póster de la demo: JPEG del bundle (`fixtures/posters`), recortado a 3:4 sin deformarlo.
                    Image(uiImage: local)
                        .resizable()
                        .scaledToFill()
                        .frame(width: width, height: height)
                        .clipped()
                } else {
                    ShowPosterImage(path: imagePath)
                        .frame(width: width, height: height)
                        .clipped()
                }
            } else {
                ZStack(alignment: .bottomLeading) {
                    LinearGradient(
                        colors: [Color(hex: palette.from), Color(hex: palette.to)],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                    Text(name)
                        .font(.system(size: max(10, width * 0.16), weight: .bold))
                        .foregroundStyle(Color(hex: palette.text))
                        .lineLimit(3)
                        .minimumScaleFactor(0.8)
                        .multilineTextAlignment(.leading)
                        .padding(width * 0.12)
                    // Minuta del 09-12-2026: sin arte todavía, el nombre con un signo de interrogación.
                    Text("?")
                        .font(.system(size: max(14, width * 0.42), weight: .heavy))
                        .foregroundStyle(Color(hex: palette.text).opacity(0.75))
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                        .padding(.top, height * 0.08)
                }
                .frame(width: width, height: height)
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .accessibilityHidden(true)
    }
}

/// «8 formatos · 38 %» con su barra morada; sin formatos, «Sin formatos todavía» y sin barra.
/// `formats` y `progress` salen de `analytics/overview` (`checklistCount` y `avgProgress`, 0–100).
struct EventFormatsLine: View {
    let formats: Int?
    let progress: Double?
    /// Formatos listos (`checklistsDone`); con él se lee «Formatos 3 de 8» como en la maqueta.
    var done: Int? = nil

    var body: some View {
        let count = formats ?? ((progress ?? 0) > 0 ? 1 : 0)
        let pct: Double = {
            if let done, let formats, formats > 0 { return min(100, Double(done) * 100 / Double(formats)) }
            return min(100, max(0, progress ?? 0))
        }()
        let noun = count == 1 ? "1 formato" : "\(count) formatos"
        let label: String = {
            if let done, let formats { return "Formatos \(done) de \(formats)" }
            return (formats == nil ? "Formatos" : noun) + " · " + String(Int(pct.rounded())) + " %"
        }()
        if count > 0 {
            HStack(spacing: 8) {
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(ArtaColor.surface2)
                        if pct > 0 {
                            Capsule()
                                .fill(ModuleTint.style(for: "/events").color)
                                .frame(width: max(6, geo.size.width * CGFloat(pct / 100)))
                        }
                    }
                }
                .frame(height: 6)
                .accessibilityHidden(true)
                Text(label)
                    .font(.arta(12.5, .regular))
                    .monospacedDigit()
                    .foregroundStyle(ArtaColor.muted)
                    .lineLimit(1)
                    .fixedSize()
            }
        } else {
            Text("Sin formatos todavía")
                .font(.arta(12.5, .regular))
                .foregroundStyle(ArtaColor.muted)
        }
    }
}

// MARK: - Esqueleto

/// Esqueleto de la maqueta: tarjetas con marcador de ícono y dos barras, con brillo. Va dentro de la pantalla, debajo
/// del encabezado, para que nunca quede una pantalla vacía (tampoco al cambiar de entidad).
struct ArtaSkeletonRows: View {
    enum Leading { case tile, circle, poster }

    var rows = 4
    var leading: Leading = .tile

    var body: some View {
        VStack(spacing: ArtaSpace.m) {
            ForEach(0..<rows, id: \.self) { i in
                HStack(spacing: ArtaSpace.m) {
                    marker
                    VStack(alignment: .leading, spacing: ArtaSpace.s) {
                        SkeletonBar(width: CGFloat(150 + (i * 41) % 90), height: 12)
                        SkeletonBar(width: CGFloat(90 + (i * 29) % 70), height: 8)
                    }
                    Spacer(minLength: 0)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(ArtaSpace.m)
                .background(ArtaCardBackground(radius: 18))
            }
        }
        .artaShimmer()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando")
    }

    @ViewBuilder
    private var marker: some View {
        switch leading {
        case .tile:
            RoundedRectangle(cornerRadius: 12, style: .continuous).fill(ArtaColor.surface2).frame(width: 44, height: 44)
        case .circle:
            Circle().fill(ArtaColor.surface2).frame(width: 24, height: 24)
        case .poster:
            RoundedRectangle(cornerRadius: 10, style: .continuous).fill(ArtaColor.surface2).frame(width: 58, height: 76)
        }
    }
}

/// Pósters de los eventos de la demo: JPEG dentro de la carpeta `fixtures/posters` del bundle (la misma carpeta que
/// lee Android como asset). Una ruta que no empieza con `fixtures/` no es de la demo y se pide por red como siempre.
enum DemoPosters {
    private static let lock = NSLock()
    private static var cache: [String: UIImage] = [:]

    static func image(_ path: String) -> UIImage? {
        guard path.hasPrefix("fixtures/"), let root = Bundle.main.resourceURL else { return nil }
        lock.lock()
        defer { lock.unlock() }
        if let cached = cache[path] { return cached }
        guard let image = UIImage(contentsOfFile: root.appendingPathComponent(path).path) else { return nil }
        cache[path] = image
        return image
    }
}
