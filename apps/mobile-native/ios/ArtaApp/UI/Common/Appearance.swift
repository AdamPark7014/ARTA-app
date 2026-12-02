import UIKit

/// Lo que SwiftUI no alcanza con modificadores: barras de navegación y de pestañas,
/// segmentados y buscador (UIKit). Se aplica al arrancar y en cada cambio de entidad
/// ANTES de que la app se rehaga (`ActiveEntity.apply`): las barras nuevas toman estos
/// valores al crearse. Mismos colores y letra (SF Pro) que el panel web.
@MainActor
enum ArtaAppearance {
    static func apply(_ entity: ArtaEntity) {
        let light = entity == .arta
        let text = UIColor(hex: light ? 0x1D1D1F : 0xF5F5F7)
        let secondary = UIColor(hex: light ? 0x515154 : 0xC2C2C8)
        // Los mismos de `ArtaColor.tertiary` (AA sobre las barras).
        let tertiary = UIColor(hex: light ? 0x6E6E73 : 0xA8A8B0)
        let line = light ? UIColor(white: 0, alpha: 0.08) : UIColor(white: 1, alpha: 0.08)
        // Azul del sistema, el del panel web: acción, pestaña activa y avisos.
        let accent = UIColor(hex: light ? 0x0071E3 : 0x0A84FF)
        let onAccent = UIColor.white
        let selectedTab = accent

        // Barra de navegación: el título grande de iOS (34, seminegritas) y el chico de 17.
        let title: [NSAttributedString.Key: Any] = [.font: rounded(17, .semibold), .foregroundColor: text]
        let largeTitle: [NSAttributedString.Key: Any] = [.font: rounded(34, .semibold), .foregroundColor: text, .kern: 0.2]
        let nav = UINavigationBar.appearance()
        nav.tintColor = accent
        if #available(iOS 26.0, *) {
            // Liquid Glass: el fondo y el borde los pone el sistema; solo la letra.
            nav.titleTextAttributes = title
            nav.largeTitleTextAttributes = largeTitle
        } else {
            let standard = UINavigationBarAppearance()
            standard.configureWithDefaultBackground()
            standard.backgroundEffect = UIBlurEffect(style: light ? .systemChromeMaterialLight : .systemChromeMaterialDark)
            standard.backgroundColor = light ? UIColor(hex: 0xF5F5F7, alpha: 0.86) : UIColor(hex: 0x1C1C1E, alpha: 0.86)
            standard.shadowColor = line
            standard.titleTextAttributes = title
            standard.largeTitleTextAttributes = largeTitle
            let edge = UINavigationBarAppearance()
            edge.configureWithTransparentBackground()
            edge.titleTextAttributes = title
            edge.largeTitleTextAttributes = largeTitle
            nav.standardAppearance = standard
            nav.compactAppearance = standard
            nav.scrollEdgeAppearance = edge
            nav.compactScrollEdgeAppearance = edge
        }

        // Barra de pestañas: línea fina arriba, activo en azul (como la barra de abajo del panel en el teléfono).
        let tabs = UITabBarAppearance()
        tabs.configureWithDefaultBackground()
        if #unavailable(iOS 26.0) {
            tabs.backgroundEffect = UIBlurEffect(style: light ? .systemChromeMaterialLight : .systemChromeMaterialDark)
            tabs.backgroundColor = light ? UIColor(white: 1, alpha: 0.9) : UIColor(hex: 0x1C1C1E, alpha: 0.9)
            tabs.shadowColor = line
        }
        for item in [tabs.stackedLayoutAppearance, tabs.inlineLayoutAppearance, tabs.compactInlineLayoutAppearance] {
            item.normal.iconColor = tertiary
            item.normal.titleTextAttributes = [.font: rounded(11, .medium), .foregroundColor: tertiary]
            item.selected.iconColor = selectedTab
            item.selected.titleTextAttributes = [.font: rounded(11, .semibold), .foregroundColor: selectedTab]
            item.normal.badgeBackgroundColor = UIColor(hex: 0xD70015)
            item.normal.badgeTextAttributes = [.font: rounded(11, .bold), .foregroundColor: onAccent]
        }
        let tabBar = UITabBar.appearance()
        tabBar.standardAppearance = tabs
        tabBar.scrollEdgeAppearance = tabs
        tabBar.tintColor = selectedTab
        tabBar.unselectedItemTintColor = tertiary

        // Segmentado de iOS: riel gris con la opción activa blanca (en oscuro, gris claro), como el panel.
        let segmented = UISegmentedControl.appearance()
        segmented.backgroundColor = light ? UIColor(white: 0, alpha: 0.06) : UIColor(white: 1, alpha: 0.07)
        segmented.selectedSegmentTintColor = light ? .white : UIColor(white: 1, alpha: 0.18)
        segmented.setTitleTextAttributes([.font: rounded(13, .semibold), .foregroundColor: secondary], for: .normal)
        segmented.setTitleTextAttributes(
            [.font: rounded(13, .semibold), .foregroundColor: text],
            for: .selected
        )

        // Buscador y campos de UIKit.
        UITextField.appearance(whenContainedInInstancesOf: [UISearchBar.self]).font = rounded(17, .regular)
        UISwitch.appearance().onTintColor = accent
        UIRefreshControl.appearance().tintColor = tertiary
    }

    /// SF Pro en el peso pedido. Se llamaba «rounded» cuando la app usaba SF Pro Rounded; ahora es la letra del
    /// sistema, la misma del panel web en Mac y iPhone.
    static func rounded(_ size: CGFloat, _ weight: UIFont.Weight) -> UIFont {
        UIFont.systemFont(ofSize: size, weight: weight)
    }
}
