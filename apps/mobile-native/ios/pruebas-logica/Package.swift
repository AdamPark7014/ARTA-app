// swift-tools-version:5.9
import PackageDescription

// Las reglas sin pantalla de la app (dinero, Administración y permisos), probadas sin Mac ni Xcode: `sh pruebas-logica/correr.sh`.
let package = Package(
    name: "Logica",
    targets: [
        .target(name: "Logica", path: "Sources/Logica"),
        .testTarget(name: "LogicaTests", dependencies: ["Logica"], path: "Tests/LogicaTests"),
    ]
)
