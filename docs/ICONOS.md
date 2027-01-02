# Íconos 3D de los módulos

Adam, 01-01-2027: «mejora los iconos de todo… Los puros iconos. Que sean premium como de las otras apps».

Un solo juego para web, iPhone y Android. ARTA lleva la versión clara (porcelana y tinta negra) y el Auditorio la oscura
(cuadro negro con filo). Cada módulo conserva su color.

| Plataforma | Archivos | Se pintan con |
| --- | --- | --- |
| Web | `apps/web/public/iconos/<id>[_osc]-{64,192}.webp` | `components/app-shell/ModuleIcon.tsx` |
| Android | `res/drawable-{xxhdpi,xxxhdpi}/ico_<id>[_osc].webp` | `ui/theme/ModuleIcons.kt` |
| iPhone | `Assets.xcassets/Iconos/ico_<id>[_osc].imageset` | `UI/Common/ModuleIcon.swift` |

- Los tres archivos llevan el mismo mapa de ruta a ícono. Módulo nuevo: se agrega en los tres; sin ícono propio sale el de «Todo».
- `acc_*` son los accesos grandes de Inicio, con el logo de ARTA en relieve (minuta del 09-12-2026) o la «E» del Auditorio.
- `bloqueados`, `nomolestar`, `salir`, `soporte` y `terminos` solo existen en las apps (sus ajustes).
- La barra de pestañas de abajo sigue con los íconos de trazo del sistema («todo debe ser nativo», 12-12-2026).

## Regenerarlos

Se dibujan en Blender 5.3. Las fuentes y los PNG finales están fuera del repo, en
`C:\dev\datos\proyectos-claude\arta-producciones\iconos-2027-01\`:

```powershell
cd C:\dev\datos\proyectos-claude\arta-producciones\iconos-2027-01\fuentes
pwsh -File correr2.ps1 -Guion arta.py -Nombre prueba -Espera 300 -Parametros "512|64|<carpeta 16bit>|claro,oscuro|<id>|<id>"
python exportar_arta.py
```

`arta.py` tiene el color y el modelo de cada uno; `hoja.py` arma la hoja de contacto para revisarlos; `exportar_arta.py` los
recorta y los escribe en las tres plataformas.
