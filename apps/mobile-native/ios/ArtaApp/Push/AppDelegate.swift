import UIKit

/// APNs/FCM. La entrada SwiftUI sigue siendo `ArtaApp.swift`.
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        ArtaClock.configure()
        // Modo demo: también `URLSession.shared` pasa por las fixtures (solo actúa con el demo activo).
        DemoMode.bootstrap()
        // Barras de UIKit con el tema de la entidad (al arrancar, Arta: claro).
        MainActor.assumeIsolated { ArtaAppearance.apply(EntityContext.entity) }
        // El delegado de UNUserNotificationCenter debe quedar puesto antes de que
        // termine el arranque para recibir el toque que abrió la app.
        PushManager.shared.configure()
        // Demo activo desde el arranque: no se registra el teléfono para push.
        if DemoMode.isActive { return true }
        if ApiClient.shared.hasSession() {
            application.registerForRemoteNotifications()
        }
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        PushManager.shared.didRegister(deviceToken: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        print("APNs: fallo de registro - \(error.localizedDescription)")
    }

    /// Push silencioso (`content-available`): `chat.read` y globo.
    func application(
        _ application: UIApplication,
        didReceiveRemoteNotification userInfo: [AnyHashable: Any],
        fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
    ) {
        PushManager.shared.handleSilent(userInfo)
        completionHandler(.noData)
    }
}
