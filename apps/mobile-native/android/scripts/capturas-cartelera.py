#!/usr/bin/env python3
"""
Capturas de la entrada y la cartelera en Android, para mirarlas antes de subir a la tienda.

Corre en el emulador de `android-capturas.yml`: sin cuenta ni contraseña, abre la app, entra a la
cartelera pública (datos reales de producción) y al detalle de un show. Luego recorre la app con datos de muestra.

El emulador queda en America/Mexico_City con la hora a las 09:41 y la barra de estado en modo demo de SystemUI
(09:41, batería 100, sin avisos), para que las capturas se vean como la maqueta y no dependan de la hora del flujo.

Partes (cada una en su emulador nuevo, ver android-capturas.yml): `a` entrada, cartelera e Inicio; `b` pestañas y Avisos; `c` ficha del
evento, conversación y perfil; `d` (R8b, defecto 9) matriz del capataz como capturas de apoyo: Auditorio (el tema oscuro de la app),
letra 1.3 y 2.0, 360 dp, horizontal y los estados vacío, cargando y con error de Eventos, Tareas, Chat y Avisos; `e` (R9, defecto 12) la
misma matriz en las demás pantallas (Avisos, Evento, Conversación y Perfil) y los estados en oscuro.

R8b: la corrida FALLA (sale con código 2, después de dejar todas las capturas) si alguna captura de 1080 x 2400 trae más de un ícono
de red en la barra de estado (defecto 2) o si una captura que debe terminar limpia deja contenido bajo la píldora de gestos (defecto 7).
R9: también falla si el reloj de la barra de estado no está donde va (defecto 5) o si 15b / 20 dejan contenido partido bajo la barra de
arriba o 18b una rebanada sobre el campo de escribir (defecto 9).
R12 (revisión R11): las cinco pestañas «oscuras» se abren con `arta_demo_entity auditorio` (no tocando el selector de Todo) y, antes de
cada captura, se mide que el fondo sea oscuro; si no, la corrida falla (defecto 1). Las capturas horizontales de Evento, Conversación y
Perfil se reintentan hasta que de verdad abre la pantalla pedida y, si no abre, no se guardan (defecto 5). 10b, 14b, 15b, 17 y 20 buscan su
corte limpio con una medida de huecos del cuadro (`alinear_franja_medida`) y, si no queda limpio, la corrida falla (defecto 6); 19 se
captura sin desplazar.
R11 (revisión R10): 11 y 13 ya no se desplazan y exigen ver «Próximos 7 días» y «Noche de Boleros» (defecto 2); 10b, 14b, 15b, 17, 19 y 20
exigen una franja limpia bajo la barra de arriba (y 19 la píldora de gestos sobre fondo liso) y, si no se logra, la corrida falla
(defecto 5); las capturas horizontales comprueban que la pantalla de verdad quedó horizontal y reintentan el giro (defecto 6); la
matriz oscura abre el evento, el canal y la persona de Auditorio y comprueba la cabecera (defecto 7); un `tocar` que no encuentra su
botón también cuenta como fallo, y el reloj de la barra de estado se mide además con íconos claros sobre una foto.
"""
import hashlib
import os
import re
import struct
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

APP = 'com.artaproducciones.ops'
APK = sys.argv[1]
SALIDA = sys.argv[2]
# R8: el emulador del runner moría (3 de 5 corridas) al abrir la ficha del evento, ya con ~25 min de uso. La corrida se parte en tres
# emuladores nuevos: `a` (entrada, cartelera e Inicio), `b` (pestañas y Avisos) y `c` (pantallas de adentro); sin argumento corre todo.
PARTE = sys.argv[3] if len(sys.argv) > 3 else 'todo'
os.makedirs(SALIDA, exist_ok=True)


def adb(*args, check=True):
    return subprocess.run(['adb', *args], check=check, capture_output=True, text=True).stdout


def shell(*args, check=True):
    return adb('shell', *args, check=check)


# ── Barra de estado igual en todas las capturas (R8b, defecto 2) ─────────────────────────────────────────────────
# El modo demo de SystemUI se pedía una sola vez al arrancar; en los emuladores nuevos de las partes b y c el ícono de señal móvil
# volvía a pintarse (dos abanicos seguidos junto al Wi-Fi en 7 de 18 capturas). Ahora se pide limpia antes de CADA captura y se
# comprueba: en una captura de 1080 x 2400 la zona x 860-980, y 35-95 debe traer un solo ícono (el abanico del Wi-Fi, en x ≈ 931-969;
# el de señal móvil caía en x ≈ 885-923; la batería empieza en x ≈ 986). Medido contra las 18 capturas de R8b: acierta las 11 buenas
# y las 7 malas.
# R9 (run 47686836296): en las partes a y d salían DOS abanicos de Wi-Fi idénticos (no el de señal móvil): un `enter` sobre un modo
# demo ya activo (SystemUI recargado al cambiar de tema o al arrancar la app) suma un segundo ícono de Wi-Fi de demo. Se sale del
# modo demo y se vuelve a entrar en limpio antes de pintar cada barra.
ORDENES_BARRA = (
    ('exit',),
    ('enter',),
    ('clock', '-e', 'hhmm', '0941'),
    ('battery', '-e', 'level', '100', '-e', 'plugged', 'false'),
    ('network', '-e', 'airplane', 'hide'),
    ('network', '-e', 'wifi', 'show', '-e', 'level', '4', '-e', 'fully', 'true', '-e', 'mobile', 'hide', '-e', 'nosim', 'hide'),
    ('notifications', '-e', 'visible', 'false'),
)
BARRAS = []  # capturas que quedaron con un ícono de red de más en la barra de estado
FALLOS = []  # lo que la corrida exige y no se logró: sale con código 2 al final


def barra_demo():
    """Barra de estado limpia (modo demo de SystemUI): 09:41, batería llena y sin cargar, solo Wi-Fi completo, sin avisos."""
    for orden, *extras in ORDENES_BARRA:
        shell('am', 'broadcast', '-a', 'com.android.systemui.demo', '-e', 'command', orden, *extras, check=False)
        if orden == 'exit':
            time.sleep(0.6)  # que SystemUI quite los íconos de demo antes de volver a entrar


def iconos_de_red(datos, ancho, x0=860, x1=980, y0=35, y1=95, tolerancia=60, hueco=6):
    """Cuántos íconos separados hay en la zona de la barra de estado donde va el de red: una columna es «tinta» si algún píxel
    difiere del de arriba (el fondo de esa columna) en más de `tolerancia` (suma de canales). Sirve con íconos oscuros sobre papel
    y con íconos blancos sobre la portada del perfil."""
    grupos, ultimo = 0, -99
    for x in range(x0, x1):
        ref = (y0 * ancho + x) * 4
        r0, g0, b0 = datos[ref], datos[ref + 1], datos[ref + 2]
        for y in range(y0, y1, 2):
            i = (y * ancho + x) * 4
            if abs(datos[i] - r0) + abs(datos[i + 1] - g0) + abs(datos[i + 2] - b0) > tolerancia:
                if x - ultimo > hueco:
                    grupos += 1
                ultimo = x
                break
    return grupos


# R9 (defecto 5): en las capturas 11 a 15b del run 47686836296 la barra de estado salió a otra altura (el reloj en x = 23-84, y = 14-46 en
# vez de x = 52-113, y = 47-79) y toda la pantalla subió ~65 px: dos teléfonos distintos en la ficha de Play. No era el ícono de red de
# más (traían uno solo, bien): `barra_lista` solo contaba íconos y nada comparaba dónde estaba el reloj. Ahora mide la tinta del reloj
# (izquierda y centro vertical) y, si no está donde va, vuelve a pedir la barra (`exit` + `enter`) y después reinicia SystemUI, que es lo
# que vuelve a leer el recorte de la cámara y el margen de las esquinas. Si aun así no coincide, la captura queda y la corrida sale con 2.
RELOJ_X = 52      # izquierda de la tinta del reloj, en px, con la barra bien puesta (Pixel 6, 1080 x 2400)
RELOJ_CY = 65     # centro vertical de esa tinta
RELOJ_TOL = 14    # tolerancia en px (la letra grande del sistema agranda el reloj, no lo mueve)


def reloj_de_barra(datos, ancho, x1=300, y1=110):
    """(izquierda, centro vertical) en px de la tinta del reloj en la esquina de arriba a la izquierda, o None si no se puede medir: el
    fondo no es liso (la portada de un perfil o el póster de un evento llegan hasta arriba) o no hay tinta suficiente. Tinta es lo que
    difiere del color más común de la zona; sirve igual con letras oscuras sobre papel que con blancas sobre una portada de color."""
    cuenta = {}
    for y in range(0, y1, 3):
        base = y * ancho * 4
        for x in range(0, x1, 3):
            k = bytes(datos[base + x * 4:base + x * 4 + 3])
            cuenta[k] = cuenta.get(k, 0) + 1
    fondo = max(cuenta, key=cuenta.get)
    fr, fg, fb = fondo
    tinta = 0
    izq, ymin, ymax = None, None, None
    for y in range(y1):
        base = y * ancho * 4
        for x in range(x1):
            i = base + x * 4
            if abs(datos[i] - fr) + abs(datos[i + 1] - fg) + abs(datos[i + 2] - fb) > 120:
                tinta += 1
                if izq is None or x < izq:
                    izq = x
                ymin = y if ymin is None else ymin
                ymax = y
    total = x1 * y1
    if tinta < 25 or tinta > total * 0.30:
        return None
    return izq, (ymin + ymax) / 2


def reloj_claro(datos, ancho, x1=300, y0=30, y1=100, umbral=225):
    """R11: (izquierda, centro vertical) en px de la tinta BLANCA del reloj, para cuando `reloj_de_barra` no puede medir (el héroe del
    evento llega hasta arriba y el fondo no es liso). En el Evento claro los íconos del sistema van blancos sobre la foto con velo; antes
    iban negros sobre la foto oscura y no había contraste que medir (en 16-evento el reloj salió cortado en x = 0 y nadie lo vio). Solo
    cuenta píxeles casi blancos de la franja de la barra (el velo del póster nunca llega a tanto), o None si no hay tinta suficiente."""
    tinta = 0
    izq, ymin, ymax = None, None, None
    for y in range(y0, y1):
        base = y * ancho * 4
        for x in range(x1):
            i = base + x * 4
            if datos[i] >= umbral and datos[i + 1] >= umbral and datos[i + 2] >= umbral:
                tinta += 1
                if izq is None or x < izq:
                    izq = x
                ymin = y if ymin is None else ymin
                ymax = y
    if tinta < 25 or tinta > x1 * (y1 - y0) * 0.30:
        return None
    return izq, (ymin + ymax) / 2


def reloj_bien(reloj):
    """True si el reloj medido está donde va (o no se pudo medir)."""
    return reloj is None or (abs(reloj[0] - RELOJ_X) <= RELOJ_TOL and abs(reloj[1] - RELOJ_CY) <= RELOJ_TOL)


def reiniciar_systemui():
    """SystemUI vuelve a leer el recorte de la cámara y los márgenes de las esquinas al arrancar; el modo demo se pide de nuevo después."""
    shell('pkill', '-f', 'com.android.systemui', check=False)
    time.sleep(15)
    shell('settings', 'put', 'global', 'sysui_demo_allowed', '1', check=False)
    barra_demo()
    time.sleep(2)


def diagnostico_barra(nombre):
    """Lo que el sistema dice de la barra de estado y del recorte, al log: para saber la causa si el reloj sigue mal puesto."""
    try:
        texto = shell('dumpsys', 'window', check=False)
        lineas = [l.strip() for l in texto.splitlines() if 'statusBars' in l or 'DisplayCutout' in l or 'mStatusBarHeight' in l]
        print(f'[{nombre}] diagnóstico de la barra:', ' | '.join(lineas[:6])[:900], flush=True)
        print(f'[{nombre}] tamaño:', ' / '.join(shell('wm', 'size', check=False).split()), flush=True)
    except Exception as e:  # el diagnóstico nunca tumba la corrida
        print('sin diagnóstico de la barra:', e, flush=True)


def barra_lista(nombre):
    """Pide la barra limpia y la comprueba (hasta 4 veces): un solo ícono de red y el reloj donde va. Solo mide cuadros de 1080 x 2400 (la
    geometría de arriba)."""
    barra_demo()
    for intento in range(4):
        ancho, alto, datos = pixeles()
        if (ancho, alto) != (1080, 2400):
            return True
        n = iconos_de_red(datos, ancho)
        reloj = reloj_de_barra(datos, ancho)
        if reloj is None:
            # R11: sobre una foto (héroe del Evento) no hay contraste que medir con letras oscuras; con íconos claros sí se mide el reloj.
            reloj = reloj_claro(datos, ancho)
        if n == 1 and reloj_bien(reloj):
            return True
        print(f'[{nombre}] barra de estado con {n} íconos de red (debe ser 1) y reloj en {reloj} (debe ser ({RELOJ_X}, {RELOJ_CY})); '
              f'se pide limpia otra vez (intento {intento + 1})', flush=True)
        if not reloj_bien(reloj):
            diagnostico_barra(nombre)
            if intento >= 1:
                reiniciar_systemui()
                continue
        time.sleep(2)
        barra_demo()
        time.sleep(1)
    BARRAS.append(nombre)
    FALLOS.append(f'{nombre}: barra de estado con más de un ícono de red o con el reloj fuera de su sitio')
    return False


def captura(nombre):
    barra_lista(nombre)
    with open(os.path.join(SALIDA, f'{nombre}.png'), 'wb') as f:
        subprocess.run(['adb', 'exec-out', 'screencap', '-p'], check=True, stdout=f)
    print('captura:', nombre, flush=True)


def pantalla():
    shell('uiautomator', 'dump', '/sdcard/ui.xml', check=False)
    # Mientras la app no dibuja su primer cuadro, el volcado sale vacío o con un error.
    try:
        return ET.fromstring(adb('exec-out', 'cat', '/sdcard/ui.xml', check=False))
    except ET.ParseError:
        return ET.Element('vacio')


def buscar(condicion):
    arbol = pantalla()
    # En un runner lento el emulador lanza «… isn't responding» (el Pixel Launcher casi siempre) y el diálogo tapa la app:
    # se pulsa «Wait» y se sigue, en vez de perder la corrida entera.
    if any("isn't responding" in n.get('text', '') or 'no responde' in n.get('text', '') for n in arbol.iter('node')):
        for n in arbol.iter('node'):
            if n.get('text', '') in ('Wait', 'Esperar'):
                m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', n.get('bounds', ''))
                if m:
                    x1, y1, x2, y2 = map(int, m.groups())
                    shell('input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2), check=False)
                    print('cerró un aviso de «no responde»', flush=True)
                    time.sleep(2)
                    arbol = pantalla()
                break
    for node in arbol.iter('node'):
        if condicion(node):
            m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
            if m:
                x1, y1, x2, y2 = map(int, m.groups())
                return (x1 + x2) // 2, (y1 + y2) // 2
    return None


def tocar(condicion, que, intentos=30):
    for _ in range(intentos):
        punto = buscar(condicion)
        if punto:
            shell('input', 'tap', str(punto[0]), str(punto[1]))
            print('tocó:', que, punto, flush=True)
            return
        time.sleep(1)
    captura('error-' + re.sub(r'\W+', '-', que))
    # R11: casi todos los llamadores atrapan este SystemExit y siguen con la siguiente captura; sin esta nota la corrida salía con 0
    # aunque faltara una pestaña entera.
    FALLOS.append(f'No apareció: {que}')
    raise SystemExit(f'No apareció: {que}')


def por_texto(parte):
    return lambda n: parte in n.get('text', '') or parte in n.get('content-desc', '')


# ── Pie de pantalla sin contenido cortado (R7, defecto 8) ─────────────────────────────────────────────────────────
# Las capturas son cuadros reales del teléfono, del tamaño exacto de la pantalla (para la ficha de la tienda): no se recortan
# ni se arman. Lo que se elige es la posición del scroll. Una fila es «hueco» si es de un solo color de lado a lado (el fondo
# entre tarjetas); en los últimos píxeles solo se miran los costados, para no contar la píldora de gestos. Se mide la captura
# cruda (RGBA, sin PIL) y se sube el scroll lo justo para que el borde de abajo caiga dentro de un hueco entre tarjetas.
HUECO_MIN = 20  # px: lo que debe medir el hueco que queda pegado al borde de abajo (un hueco entre tarjetas ≈ 31–42 px)
# R8b (defecto 7): si la lista llega hasta el borde de la pantalla (sin barra de pestañas), la píldora de gestos (≈ y 2366-2374 en
# 2400) se dibuja sobre ese borde: el hueco debe cubrir sus filas (de alto-50 a alto-20), no solo los últimos 20 px.
HUECO_PILDORA = 48
CORTES = []  # capturas que terminaron con contenido partido; se listan al final del log


def pixeles():
    """Captura cruda: (ancho, alto, bytes RGBA). El encabezado de `screencap` mide 12 o 16 bytes según la versión."""
    crudo = subprocess.run(['adb', 'exec-out', 'screencap'], check=True, capture_output=True).stdout
    ancho, alto = struct.unpack('<II', crudo[:8])
    return ancho, alto, crudo[len(crudo) - ancho * alto * 4:]


MARGEN_INTERIOR = 64  # px: de aquí hacia adentro es el interior de una tarjeta (las tarjetas empiezan a ≈ 42 px del borde)


def _colores(tramo):
    return len(set(memoryview(tramo[:len(tramo) // 4 * 4]).cast('I')))


def _pocos_colores(tramo):
    """True si el tramo de píxeles RGBA tiene a lo más 2 colores: fondo liso, o fondo y una línea divisoria."""
    return _colores(tramo) <= 2


def fila_limpia(datos, ancho, alto, y, interior=False):
    base = y * ancho * 4
    if interior:
        # Corte dentro de una tarjeta (R8, defecto 5): vale una fila del interior sin contenido, aunque sea una línea divisoria entre
        # filas. Así el borde de abajo puede caer entre dos filas de una misma tarjeta, que es el único corte posible en una lista
        # larga dentro de una sola tarjeta.
        ini, fin = base + MARGEN_INTERIOR * 4, base + (ancho - MARGEN_INTERIOR) * 4
        if y >= alto - 64:
            # Zona de la píldora de gestos (R8b, defecto 7): el centro es de la píldora; a cada lado debe haber UN solo color. Antes
            # bastaban dos colores, y la barra de avance del formato «Seguridad» (relleno y pista) pasaba por una línea divisoria.
            pildora_ini, pildora_fin = ancho * 380 // 1080, ancho * 700 // 1080
            return _colores(datos[ini:base + pildora_ini * 4]) <= 1 and _colores(datos[base + pildora_fin * 4:fin]) <= 1
        n = _colores(datos[ini:fin])
        if n <= 1:
            return True
        if n > 2:
            return False
        # Dos colores: solo vale una línea fina (la divisoria no llega al margen de la tarjeta); 4 px arriba y abajo el fondo es liso.
        # Una barra de avance (≥ 8 px de alto, con relleno y pista) sigue con dos colores en esas filas y no vale.
        for dy in (-4, 4):
            yy = y + dy
            if not 0 <= yy < alto:
                return False
            b2 = yy * ancho * 4
            if _colores(datos[b2 + MARGEN_INTERIOR * 4:b2 + (ancho - MARGEN_INTERIOR) * 4]) > 1:
                return False
        return True
    if y >= alto - 64:  # zona de la píldora de gestos: solo los costados
        cuarto = (ancho // 4) * 4
        izq = datos[base:base + cuarto]
        der = datos[base + ancho * 4 - cuarto:base + ancho * 4]
        n = cuarto // 4
        return izq == izq[:4] * n and der == izq[:4] * n
    fila = datos[base:base + ancho * 4]
    return fila == fila[:4] * ancho


def pildora_limpia(datos, ancho, alto):
    """True si bajo la píldora de gestos (las filas alto-50 a alto-20, de margen a margen) solo hay fondo y la propia píldora: en las
    capturas limpias de R8b son 11 colores (fondo y antialiasing de la píldora); con una barra de avance, texto o una tarjeta debajo
    son 21 a más de 4000. Solo mide cuadros de 1080 x 2400."""
    if (ancho, alto) != (1080, 2400):
        return True
    colores = set()
    for y in range(alto - 50, alto - 20):
        base = y * ancho * 4
        colores |= set(memoryview(datos[base + 64 * 4:base + (ancho - 64) * 4]).cast('I'))
    return len(colores) <= 16


def pie_util(datos, ancho, alto):
    """Borde de abajo del área que se desplaza: la parte alta de la barra de pestañas si hay (su fondo es de otro color que
    la página); si no hay barra distinta, el borde de la pantalla."""
    def px(y):
        i = (y * ancho + 3) * 4
        return datos[i:i + 4]
    barra = px(alto - 90)
    y = alto - 90
    while y > alto * 0.6 and px(y) == barra:
        y -= 1
    return y + 1 if y > alto * 0.6 else alto


def tramos_limpios(datos, ancho, alto, pie, minimo=16, interior=False):
    """Rangos [a, b) de filas limpias, de arriba abajo, de al menos `minimo` px."""
    tramos, ini = [], None
    for y in range(pie):
        if fila_limpia(datos, ancho, alto, y, interior):
            if ini is None:
                ini = y
        elif ini is not None:
            if y - ini >= minimo:
                tramos.append((ini, y))
            ini = None
    if ini is not None and pie - ini >= minimo:
        tramos.append((ini, pie))
    return tramos


def hueco_minimo(pie, alto):
    """Lo que debe medir el hueco pegado al borde de abajo: con la lista hasta el borde de la pantalla, cubre la píldora de gestos."""
    return HUECO_PILDORA if pie >= alto - 10 else HUECO_MIN


def pie_ya_limpio(pie, tramos, minimo=HUECO_MIN):
    return any(b >= pie - 2 and b - a >= minimo for a, b in tramos)


def analizar(interior=False, pie_fijo=None):
    ancho, alto, datos = pixeles()
    pie = pie_fijo or pie_util(datos, ancho, alto)
    # Se descartan los huecos de la parte de arriba (barra de estado y encabezado): solo importa el borde de abajo.
    tramos = [t for t in tramos_limpios(datos, ancho, alto, pie, interior=interior) if t[0] >= pie * 0.3]
    return pie, tramos, hueco_minimo(pie, alto)


PANT = [1080, 2400]  # ancho y alto en px de la pantalla de ahora: los gestos se piden en proporción (en horizontal son 2400 x 1080)


def tamano_pantalla():
    """Ancho y alto en px de la pantalla (el primer nodo del volcado abarca todo)."""
    for n in pantalla().iter('node'):
        m = re.match(r'\[0,0\]\[(\d+),(\d+)\]', n.get('bounds', ''))
        if m:
            return int(m.group(1)), int(m.group(2))
    return 1080, 2400


def medir_pantalla():
    """Guarda el tamaño de la pantalla de ahora (tras girarla o cambiarle el tamaño) para los gestos."""
    PANT[0], PANT[1] = tamano_pantalla()


def poner_horizontal(que, intentos=4):
    """R11 (defecto 6): comprueba que la pantalla de ahora SÍ es horizontal (el cuadro de `screencap` es más ancho que alto) y, si no,
    vuelve a pedir el giro (`user_rotation 1` con el giro automático apagado y, desde el segundo intento, `wm user-rotation lock 1`).
    En R10 cinco de las once capturas `34-horizontal` salieron de 1080 x 2400: la rotación se perdía al abrir la pantalla con `am start -S`
    y nadie lo comprobaba. Se llama DESPUÉS de lanzar la pantalla (el lanzador del emulador sí puede quedarse en vertical). Si tras los
    intentos sigue vertical, la corrida sale con código 2. Deja `PANT` con el tamaño real. True si quedó horizontal."""
    reaplicado = False
    for i in range(intentos):
        ancho, alto, _ = pixeles()
        if ancho > alto:
            PANT[0], PANT[1] = ancho, alto
            if reaplicado:
                time.sleep(3)  # la actividad se recrea al girar: que termine de pintar
            return True
        print(f'[{que}] la pantalla sigue vertical ({ancho} x {alto}); se pide el giro otra vez (intento {i + 1})', flush=True)
        shell('settings', 'put', 'system', 'accelerometer_rotation', '0', check=False)
        shell('settings', 'put', 'system', 'user_rotation', '1', check=False)
        if i >= 1:
            shell('wm', 'user-rotation', 'lock', '1', check=False)
        reaplicado = True
        time.sleep(5)
    FALLOS.append(f'{que}: la captura horizontal salió vertical (no giró)')
    return False


def deslizar(dy):
    """Mueve el contenido `dy` px (dy > 0: hacia arriba, como un dedo que sube). Un arrastre lento (≈ 125 px/s) para que no
    salga un fling: en el emulador el contenido se mueve lo pedido con unos 3 px de error. Los primeros ~21 px los gasta el
    umbral de arrastre del toque. R9: los puntos del gesto van en proporción a la pantalla (1080 x 2400: x 540, y 2000 / 400)."""
    ancho, alto = PANT
    # 13-12-2026: al bajar el contenido el dedo empezaba en y = alto/6 (400 px), justo sobre los chips de Avisos (una fila que se
    # desplaza de lado): el gesto no movía la lista y 15b repetía la misma medida 14 veces. Ahora baja desde el 30 % de la pantalla.
    dist = min(abs(dy) + 21, int(alto * 0.77) if dy > 0 else int(alto * 0.62))
    y0 = int(alto * 5 / 6) if dy > 0 else int(alto * 0.30)
    y1 = y0 - dist if dy > 0 else y0 + dist
    shell('input', 'swipe', str(ancho // 2), str(y0), str(ancho // 2), str(y1), str(max(600, dist * 8)), check=False)
    time.sleep(1.5)


def alinear_pie(que, intentos=10, tope=None, interior=False, pie_fijo=None):
    """Sube el scroll lo mínimo para que el borde de abajo caiga en un hueco entre tarjetas. Se sube de a trozos grandes (se
    ven los huecos que hay más abajo) y se baja lo justo hasta el hueco más alto que aún se puede traer al borde sin pasar del
    principio de la pantalla: así el scroll total es el menor posible. Si no se logra, se vuelve al principio y se acepta el
    corte natural. Devuelve True si el pie quedó limpio.

    `tope` (R8): lo más que puede subir el contenido en total, en px. Sirve para que lo que se ve primero (el héroe del evento, el
    nombre del perfil) no se salga de la captura: los pasos se achican (≈ 60 px) y nunca pasan del tope. Con tope, si no se logra,
    se vuelve al principio. `interior`: también vale un corte entre dos filas de una misma tarjeta. `pie_fijo`: borde de abajo de la
    lista cuando no es el de la pantalla (la conversación termina donde empieza el campo de escribir)."""
    subido = 0  # cuánto subió el contenido desde el principio (se pide y se mueve lo mismo, ±3 px)
    anterior, subio = None, False
    for i in range(intentos):
        pie, tramos, minimo = analizar(interior, pie_fijo)
        print(f'[{que}] ajuste {i}: subido {subido}, pie {pie}, huecos {tramos[-5:]}', flush=True)
        if pie_ya_limpio(pie, tramos, minimo):
            return True
        if subio and tramos == anterior:
            # Subir no movió nada: la pantalla no se desplaza, todo su contenido cabe (lo de abajo es un botón flotante).
            print(f'[{que}] no se desplaza: el contenido cabe entero', flush=True)
            return True
        anterior, subio = tramos, False
        tocando = [t for t in tramos if t[1] >= pie - 2]
        if tocando:
            # Un hueco que asoma por el borde de abajo: se sube un poco más para que se vea entero.
            a, b = tocando[-1]
            paso = minimo - (b - a) + 6
            if tope is not None and subido + paso > tope:
                break
            deslizar(paso)
            subido += paso
            subio = True
            continue
        # Hueco entero dentro de la pantalla que se puede traer al borde (con la mitad de su holgura pasando el borde).
        factibles = []
        for a, b in tramos:
            if b - a >= minimo + 4:
                falta = pie + (b - a - minimo) // 2 - b
                if 0 < falta <= subido - 25:
                    factibles.append(falta)
        if factibles:
            falta = max(factibles)
            deslizar(-falta)
            subido -= falta
            continue
        if subido > pie * 1.2:
            break
        paso = int(pie * 0.25) if tope is None else min(60, tope - subido)
        if paso <= 0:
            break
        deslizar(paso)
        subido += paso
        subio = True
    al_inicio()
    return False


def alinear_cabecera(que, intentos=8):
    """Para una lista anclada abajo (la conversación): que la primera fila de abajo de la barra de arriba no quede a medias (la
    píldora «Ayer» recortada). Se baja el contenido de a 24 px hasta que debajo de la barra haya un hueco de fondo; el espacio
    de abajo de la lista absorbe lo que se baja."""
    for i in range(intentos):
        ancho, alto, datos = pixeles()
        ref = datos[(60 * ancho + 3) * 4:(60 * ancho + 3) * 4 + 4]
        y = 60
        while y < alto // 4 and datos[(y * ancho + 3) * 4:(y * ancho + 3) * 4 + 4] == ref:
            y += 1
        limpias = all(fila_limpia(datos, ancho, alto, k) for k in range(y + 2, y + 12))
        print(f'[{que}] cabecera termina en y={y}; hueco debajo: {limpias}', flush=True)
        if limpias:
            return True
        deslizar(-24)
    return False


# ── Cabecera y pie sin contenido partido (R9, defecto 9) ──────────────────────────────────────────────────────────
# `alinear_pie` solo cuidaba el borde de abajo. Medido en el run 47686836296: en 15b una rebanada de 20 px de la tarjeta anterior (su barra
# de color y su filete) colgaba bajo los chips; en 20 las píldoras «Arta / Auditorio / En línea» quedaban partidas por la raya de la barra
# de arriba; en 18b asomaba 12 px de «Mensajes nuevos» sobre el campo de escribir (el borde de la lista se estimaba y estaba 7 px más
# abajo); en 19 la píldora de gestos caía justo en el borde de la tarjeta «Contacto».


def caja_de(condicion):
    """(x1, y1, x2, y2) del primer nodo del volcado que cumple la condición, o None. Sirve de ancla: la barra de arriba no se desplaza."""
    for n in pantalla().iter('node'):
        if condicion(n):
            m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', n.get('bounds', ''))
            if m:
                return tuple(map(int, m.groups()))
    return None


def limites_lista(alto_pantalla=2400):
    """(arriba, abajo) en px del área que se desplaza (el nodo `scrollable` más grande del volcado), o None. Su borde de abajo es donde
    termina la lista y empieza el campo de escribir de la conversación: mejor que estimarlo desde el texto del campo."""
    mejor = None
    for n in pantalla().iter('node'):
        if n.get('scrollable') != 'true':
            continue
        m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', n.get('bounds', ''))
        if not m:
            continue
        x1, y1, x2, y2 = map(int, m.groups())
        area = (x2 - x1) * (y2 - y1)
        if mejor is None or area > mejor[0]:
            mejor = (area, y1, y2)
    # Una lista que llega al borde de la pantalla no dice dónde empieza el campo: no sirve.
    return (mejor[1], mejor[2]) if mejor and mejor[2] < alto_pantalla - 100 else None


def franja_limpia(datos, ancho, alto, y0, minimo, interior=False):
    """True si las `minimo` filas desde `y0` son de un solo color de lado a lado (nada partido bajo la barra de arriba). Con `interior`
    (R11) también vale la línea fina que divide dos filas de una misma tarjeta: en Avisos «Hoy» es una sola tarjeta con divisores y
    nunca hay un hueco de fondo entre sus filas."""
    return all(fila_limpia(datos, ancho, alto, y, interior) for y in range(y0, min(y0 + minimo, alto)))


# R11 (defecto 5): cuánto debe medir la franja limpia bajo la barra de arriba. Entre tarjetas hay ≈ 33 px de fondo (un hueco de 24 dp = 63 px
# no existe en esas listas y la corrida fallaría siempre); 24 px caben en un hueco de 33 con 9 px de holgura para el paso del dedo (6 px).
FRANJA_MIN = 24         # px: Inicio (10b), Todo (14b) y Evento (17)
FRANJA_PERFIL = 30      # px: Perfil abajo (20); entre sus tarjetas hay ≈ 42 px


def techo_de(arbol):
    """Borde de arriba (px) del área que se desplaza: el `y1` del nodo `scrollable` más grande del volcado, o None. El contenido de la
    lista se recorta ahí, así que es el borde de abajo de la barra de arriba aunque la barra no tenga un nodo propio (Inicio y Todo)."""
    mejor = None
    for n in arbol.iter('node'):
        if n.get('scrollable') != 'true':
            continue
        m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', n.get('bounds', ''))
        if not m:
            continue
        x1, y1, x2, y2 = map(int, m.groups())
        area = (x2 - x1) * (y2 - y1)
        if mejor is None or area > mejor[0]:
            mejor = (area, y1)
    return mejor[1] if mejor else None


# ── R12 (defecto 6): el corte limpio se mide, no se tantea ───────────────────────────────────────────────────────────────────────
# `alinear_franja_arriba` bajaba el contenido de 6 en 6 px hasta 240 px: en Inicio y Todo las tarjetas miden más de 500 px y el hueco entre dos
# solo pasa por la franja una vez cada tanto, así que 10b, 14b y 15b seguían saliendo con la orilla de una tarjeta bajo la barra (y = 297-330,
# 295-310 y 440-480). Aquí se mide el cuadro: se buscan los huecos limpios que ya se ven, se calcula cuánto mover para centrar el más cercano
# en la franja y se mueve de una vez; si el contenido no puede subir (ya está al final de la lista) se baja de a 120 px para traer huecos
# nuevos y se vuelve a medir.
HOLGURA_HUECO = 6  # px que debe sobrarle a un hueco sobre la franja para contarlo (el dedo se equivoca ± 3 px)


def y0_franja(ancla, desde):
    """Fila donde empieza la franja: bajo el nodo `ancla` (la barra de arriba) o bajo el borde de arriba de la lista si `ancla == 'lista'`;
    None si no se encuentra."""
    if ancla == 'lista':
        techo = techo_de(pantalla())
        return None if techo is None else techo + desde
    caja = caja_de(ancla)
    return None if caja is None else caja[3] + desde


def pie_limpio_ahora(datos, ancho, alto, interior=False):
    """True si el borde de abajo del cuadro no corta nada: sin barra de pestañas, un hueco de 48 px que cubra la píldora de gestos (y ella
    sobre fondo limpio); con barra, un hueco de 20 px pegado a ella."""
    pie = pie_util(datos, ancho, alto)
    tramos = tramos_limpios(datos, ancho, alto, pie, interior=interior)
    if not pie_ya_limpio(pie, tramos, hueco_minimo(pie, alto)):
        return False
    return pie < alto - 10 or pildora_limpia(datos, ancho, alto)


def alinear_franja_medida(que, ancla, desde, minimo, interior=False, con_pie=False, rondas=14, barrido=120, holgura=HOLGURA_HUECO):
    """Mueve el contenido hasta que las `minimo` filas desde `y0_franja` sean de un solo color (nada partido bajo la barra de arriba) y, con
    `con_pie`, también el borde de abajo quede limpio (`pie_limpio_ahora`). Devuelve 'ambos', 'arriba' (la franja quedó limpia pero el pie no)
    o None (no se logró). `interior`: vale también la línea fina que divide dos filas de una misma tarjeta. Con `rondas` mediciones como
    tope."""
    try:
        y0 = y0_franja(ancla, desde)
        if y0 is None:
            print(f'[{que}] sin ancla para medir la franja de arriba: se deja como está', flush=True)
            return 'ambos'
        # Cuánto puede subir todavía el contenido (px): None = no se sabe; 0 = está al final de la lista. Se aprende al probar y al bajarlo.
        subir_max = None
        ultimo = 'ninguno'
        for i in range(rondas):
            ancho, alto, datos = pixeles()
            arriba = franja_limpia(datos, ancho, alto, y0, minimo, interior)
            pie = (not con_pie) or pie_limpio_ahora(datos, ancho, alto, interior)
            ultimo = 'ambos' if arriba and pie else ('arriba' if arriba else 'ninguno')
            print(f'[{que}] medida {i}: franja de arriba {"limpia" if arriba else "con contenido"} (y {y0}-{y0 + minimo}), '
                  f'pie {"limpio" if pie else "con contenido"}', flush=True)
            if arriba and pie:
                return 'ambos'
            huella = hashlib.md5(datos).hexdigest()
            huecos = tramos_limpios(datos, ancho, alto, int(alto * 0.9), minimo=minimo + holgura, interior=interior)
            # Huecos enteros a la vista bajo la franja (hay que subirlos) y el que ya la cubre a medias (hay que bajar el contenido).
            visibles = [(a, b) for a, b in huecos if a > y0 + 1]
            cubre = [(a, b) for a, b in tramos_limpios(datos, ancho, alto, int(alto * 0.9), minimo=8, interior=interior) if a <= y0 + 1 < b]
            mover = None
            # El hueco entero más cercano que el contenido todavía puede subir hasta la franja (centrado en ella).
            alcanzables = [((a - y0) + (b - y0 - minimo)) // 2 for a, b in visibles]
            alcanzables = [d for d in alcanzables if subir_max is None or d <= subir_max]
            if alcanzables:
                mover = alcanzables[0]                       # > 0: sube el contenido
            elif cubre:
                a, b = cubre[0]
                if b - y0 < minimo:
                    mover = -(y0 + minimo + 3 - b)           # < 0: baja el contenido
            if mover is not None and abs(mover) < 4:
                mover = 4 if mover >= 0 else -4
            if mover is None:
                print(f'[{que}] sin hueco que traer: se baja el contenido {barrido} px', flush=True)
                deslizar(-barrido)
                if subir_max is not None:
                    subir_max += barrido
                continue
            print(f'[{que}] se mueve el contenido {mover:+d} px', flush=True)
            deslizar(mover)
            if mover > 0:
                _, _, despues = pixeles()
                if hashlib.md5(despues).hexdigest() == huella:
                    print(f'[{que}] el contenido no sube más (final de la lista)', flush=True)
                    subir_max = 0
                elif subir_max is not None:
                    subir_max = max(0, subir_max - mover)
            elif subir_max is not None:
                subir_max -= mover
        return None if ultimo == 'ninguno' else ultimo
    except Exception as e:  # una medición fallida no debe tumbar el resto
        print('no se pudo medir la franja de arriba', que, e, flush=True)
        return 'ambos'


def franja_medida_o_fallo(que, ancla, desde, minimo=FRANJA_MIN, **kw):
    """`alinear_franja_medida` y, si la franja de arriba no quedó limpia o (con `con_pie`) el pie sigue cortado, la corrida lo anota como
    fallo (sale con código 2 al final; la captura se deja igual para poder mirarla). Devuelve lo mismo que `alinear_franja_medida`."""
    res = alinear_franja_medida(que, ancla, desde, minimo, **kw)
    if res is None:
        FALLOS.append(f'{que}: contenido partido bajo la barra de arriba')
    elif res == 'arriba':
        FALLOS.append(f'{que}: el borde de abajo corta contenido (la píldora de gestos o la barra de pestañas)')
    return res


# R11 (defecto 5, captura 19): la píldora de gestos (≈ y 2366-2374 de 2400) no puede caer sobre el filo de una tarjeta ni sobre un renglón.
# `fila_limpia` en la zona de la píldora solo mira los costados y cuenta como limpio el borde de una tarjeta; aquí se exige que el rectángulo
# de la píldora (de alto-50 a alto-20) tenga UN solo color a cada lado de ella.
def pildora_lisa(datos, ancho, alto):
    """True si bajo la píldora de gestos (filas alto-50 a alto-20) hay un solo color a cada lado de ella y el mismo en los dos: ni el
    filo de una tarjeta ni texto asoman. Solo mide cuadros de 1080 x 2400."""
    if (ancho, alto) != (1080, 2400):
        return True
    colores = set()
    ini, fin = ancho * 380 // 1080, ancho * 700 // 1080
    for y in range(alto - 50, alto - 20):
        base = y * ancho * 4
        colores |= set(memoryview(datos[base + 64 * 4:base + ini * 4]).cast('I'))
        colores |= set(memoryview(datos[base + fin * 4:base + (ancho - 64) * 4]).cast('I'))
    return len(colores) <= 1


def alinear_pildora_lisa(que, pasos=4, paso=26):
    """Sube el contenido de a `paso` px (hasta `pasos` veces) hasta que la píldora de gestos caiga sobre un fondo liso (`pildora_lisa`)
    y limpio (`pildora_limpia`). True si se logró."""
    try:
        for i in range(pasos + 1):
            ancho, alto, datos = pixeles()
            lisa = pildora_lisa(datos, ancho, alto) and pildora_limpia(datos, ancho, alto)
            print(f'[{que}] píldora de gestos {"sobre fondo liso" if lisa else "sobre un filo o contenido"}, subido {i * paso} px extra', flush=True)
            if lisa:
                return True
            if i < pasos:
                deslizar(paso)
        return False
    except Exception as e:  # una medición fallida no debe tumbar el resto
        print('no se pudo medir la píldora', que, e, flush=True)
        return True


def textos_a_la_vista(partes):
    """Los textos de `partes` que NO se ven enteros en la pantalla de ahora: un texto cuenta si su nodo está en el volcado y no queda
    por encima del borde de arriba del área que se desplaza (si lo cortara la barra o los chips, su `y1` sería menor). Para comprobar
    que una captura salió desde arriba, sin desplazar."""
    arbol = pantalla()
    techo = techo_de(arbol) or 0
    faltan = []
    for parte in partes:
        ok = False
        for n in arbol.iter('node'):
            if parte in n.get('text', '') or parte in n.get('content-desc', ''):
                m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', n.get('bounds', ''))
                if m and int(m.group(2)) >= techo - 2:
                    ok = True
                    break
        if not ok:
            faltan.append(parte)
    return faltan


def al_final(maximo=14):
    """Desplaza hasta el final de la lista (la pantalla deja de cambiar): la última tarjeta termina entera."""
    _, _, anterior = pixeles()
    anterior = hashlib.md5(anterior).hexdigest()
    for i in range(maximo):
        shell('input', 'swipe', str(PANT[0] // 2), str(int(PANT[1] * 0.75)), str(PANT[0] // 2), str(int(PANT[1] / 6)), '350', check=False)
        time.sleep(2.2)
        _, _, d = pixeles()
        d = hashlib.md5(d).hexdigest()
        if d == anterior:
            print(f'al final tras {i} deslizamientos', flush=True)
            return
        anterior = d


def al_inicio(maximo=14):
    """Regresa al principio de la lista (para seguir con la captura de arriba)."""
    _, _, anterior = pixeles()
    anterior = hashlib.md5(anterior).hexdigest()
    for i in range(maximo):
        shell('input', 'swipe', str(PANT[0] // 2), str(int(PANT[1] * 5 / 24)), str(PANT[0] // 2), str(int(PANT[1] * 19 / 24)), '350', check=False)
        time.sleep(2.2)
        _, _, d = pixeles()
        d = hashlib.md5(d).hexdigest()
        if d == anterior:
            time.sleep(3)  # el jalón de «actualizar» al llegar arriba termina de plegarse
            return
        anterior = d


def captura_ajustada(nombre, alinear=True, tope=None, interior=False, pie_fijo=None, exigir_pildora=False, lisa=False, visibles=(),
                     exigir_limpio=False):
    """Una captura real, sin contenido partido abajo cuando se puede: antes de tomarla se alinea el scroll (`alinear_pie`). Si no
    hay posición que lo logre, queda el corte natural y se anota en el log. Con `alinear=False` (final de lista) solo se mide.

    `exigir_pildora` (R8b, defecto 7): la captura debe terminar sin contenido bajo la píldora de gestos (`pildora_limpia`); si no se
    logra, la corrida deja la captura de todos modos y sale con código 2 al final.
    `lisa` (R11, captura 19): además la píldora debe caer sobre un fondo liso, no sobre el filo de una tarjeta (`alinear_pildora_lisa`).
    `exigir_limpio` (R12, defecto 6): el borde de abajo debe quedar sin contenido partido; si no, la corrida sale con código 2 (antes solo
    avisaba en `CORTES`). Para las capturas que no son «natural» (10b, 14b, 15b, 17 y 20 de la ficha de tienda).
    `visibles` (R11, defecto 2): textos que deben verse en la captura (la primera tarjeta y su rótulo); con `tope=0` la lista no se
    desplaza y, si aun así falta alguno, se vuelve al principio una vez y, si sigue faltando, la corrida sale con código 2."""
    limpio = True
    try:
        if alinear:
            # `tope` puede ser una lista de topes de menor a mayor (px): se prueba con el primero y, si no hay corte limpio, con el
            # siguiente (R8b: primero se cuida que el héroe del evento siga a la vista; si no alcanza, vale más un pie limpio).
            for t in (tope if isinstance(tope, (list, tuple)) else [tope]):
                limpio = alinear_pie(nombre, tope=t, pie_fijo=pie_fijo)
                if not limpio and interior:
                    print(f'[{nombre}] sin hueco entre tarjetas: se busca un corte entre dos filas de una tarjeta', flush=True)
                    limpio = alinear_pie(nombre, tope=t, interior=True, pie_fijo=pie_fijo)
                if limpio:
                    break
        else:
            pie, tramos, minimo = analizar(interior)
            limpio = pie_ya_limpio(pie, tramos, minimo)
    except Exception as e:  # una medición fallida no debe tumbar el resto
        print('no se pudo alinear', nombre, e, flush=True)
        limpio = False
    if exigir_pildora and pie_fijo is None:
        ancho, alto, datos = pixeles()
        if not pildora_limpia(datos, ancho, alto):
            limpio = False
            FALLOS.append(f'{nombre}: contenido bajo la píldora de gestos')
    if lisa and not alinear_pildora_lisa(nombre):
        FALLOS.append(f'{nombre}: la píldora de gestos cae sobre el filo de una tarjeta o sobre contenido')
    if visibles:
        faltan = textos_a_la_vista(visibles)
        if faltan:
            print(f'[{nombre}] no se ve {faltan}: se vuelve al principio y se mide otra vez', flush=True)
            al_inicio()
            time.sleep(2)
            faltan = textos_a_la_vista(visibles)
        if faltan:
            FALLOS.append(f'{nombre}: no se ve {", ".join("«" + t + "»" for t in faltan)} (la captura salió desplazada)')
    captura(nombre)
    if not limpio:
        CORTES.append(nombre)
        print(f'AVISO pie con contenido cortado (corte natural): {nombre}', flush=True)
        if exigir_limpio:
            FALLOS.append(f'{nombre}: el borde de abajo corta contenido')
    else:
        print(f'pie limpio: {nombre}', flush=True)


adb('install', '-r', APK)
# Zona y hora del emulador (R6, defectos 1 y 13). Las capturas de ARTA se leen con la hora de México, como el equipo y la
# web: el emulador arranca en UTC y las horas salían corridas (jue 10 dic 09:30 en vez de mié 9 dic 20:30). Ya no se
# inventa una zona `Etc/GMT±N`: es America/Mexico_City de verdad (el flujo también la pasa con `-timezone` al emulador).
import datetime as _dt
from zoneinfo import ZoneInfo

ZONA = 'America/Mexico_City'
adb('root', check=False)
adb('wait-for-device', check=False)
time.sleep(2)
# Sin diálogos de «no responde» encima de la app (el emulador sin GPU es lento en el runner).
shell('settings', 'put', 'global', 'hide_error_dialogs', '1', check=False)
shell('settings', 'put', 'global', 'auto_time_zone', '0', check=False)
shell('settings', 'put', 'global', 'auto_time', '0', check=False)
shell('service', 'call', 'alarm', '3', 's16', ZONA, check=False)
shell('setprop', 'persist.sys.timezone', ZONA, check=False)
# Hora fija a media mañana en México (09:41, la de la barra de estado de la maqueta): así «vence hoy 23:00» sigue por venir
# aunque el flujo corra de noche, y el reloj de la app coincide con el de la barra. Mismo día de México, solo la hora.
_mx = _dt.datetime.now(ZoneInfo(ZONA)).replace(hour=9, minute=41, second=0, microsecond=0)
_utc = _mx.astimezone(_dt.timezone.utc)
shell('date', '-u', _utc.strftime('%m%d%H%M%Y.%S'), check=False)
print('emulador:', shell('date', '+%Z %H:%M', check=False).strip(), '| zona', shell('getprop', 'persist.sys.timezone', check=False).strip(), flush=True)

# Barra de estado limpia (modo demo de SystemUI): 09:41, batería llena y sin cargar, solo Wi-Fi completo, sin avisos.
# R7 (defecto 4): el Wi-Fi salía con «!» (conectado sin internet validado) en todas las capturas. `fully true` lo pinta como
# validado y, por si acaso, se apaga la detección de portal cautivo del emulador (no hay internet validado en el runner).
# R8b (defecto 2): ver `barra_demo`: se vuelve a pedir antes de cada captura y se comprueba que no haya un ícono de red de más.
shell('settings', 'put', 'global', 'captive_portal_mode', '0', check=False)
shell('settings', 'put', 'global', 'captive_portal_detection_enabled', '0', check=False)
shell('settings', 'put', 'global', 'sysui_demo_allowed', '1', check=False)
barra_demo()
shell('pm', 'grant', APP, 'android.permission.POST_NOTIFICATIONS')


def iniciar_demo_home():
    """Abre la app en modo demo (sin cuenta) en Inicio y espera a que se dibuje el saludo (el emulador sin GPU tarda)."""
    shell('am', 'start', '-S', '-n', f'{APP}/.MainActivity', '--ez', 'arta_demo', 'true', '--es', 'arta_demo_tab', 'home', check=False)
    barra_demo()
    for _ in range(60):
        if buscar(por_texto('Buenos días')):
            break
        time.sleep(1)
    time.sleep(20)


if PARTE in ('todo', 'a'):
    shell('am', 'start', '-n', f'{APP}/.MainActivity')

    # Puede tardar en dibujarse el primer cuadro en el emulador.
    for _ in range(60):
        if buscar(por_texto('Ver la cartelera')):
            break
        time.sleep(1)
    time.sleep(4)
    captura('01-entrada')

    tocar(por_texto('Ver la cartelera'), 'ver la cartelera')
    time.sleep(10)
    # R8 (defecto 6): la cartelera se captura desde arriba (la primera fila de pósters completa y el principio de la pantalla); no se
    # alinea el scroll. La barra de abajo cae donde caiga: es el corte natural del teléfono.
    captura_ajustada('02-cartelera', alinear=False)

    # R7 (defecto 8): abajo de todo, con «Ya pasaron por aquí» y su última fila enteras.
    al_final()
    time.sleep(2)
    captura_ajustada('03-cartelera-baja', alinear=False)
    if not buscar(por_texto('Ya pasaron por aquí')):
        print('AVISO: 03-cartelera-baja no muestra «Ya pasaron por aquí»', flush=True)
        CORTES.append('03-cartelera-baja (sin «Ya pasaron por aquí»)')

    al_inicio()


    def primer_show(n):
        """La primera tarjeta de la cartelera: algo que se toca, ancho y alto, debajo del encabezado."""
        if n.get('clickable') != 'true':
            return False
        m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', n.get('bounds', ''))
        if not m:
            return False
        x1, y1, x2, y2 = map(int, m.groups())
        return y1 >= 300 and (x2 - x1) >= 500 and (y2 - y1) >= 250


    # La cartelera cambia con los shows a la venta: se abre el primero que haya, no uno por nombre.
    punto = None
    for _ in range(15):
        punto = buscar(primer_show)
        if punto:
            break
        time.sleep(1)
    if punto:
        shell('input', 'tap', str(punto[0]), str(punto[1]))
        print('tocó: abrir un show', punto, flush=True)
        time.sleep(6)
        captura('04-show')
    else:
        # Sin shows a la venta no hay detalle que capturar; la entrada y la cartelera ya salieron.
        print('sin shows en la cartelera: se omite 04-show', flush=True)

    # App por dentro con datos de muestra (modo demo, sin cuenta): cada pestaña de abajo y la campana,
    # para revisarlas junto al panel web en teléfono (capataz §2d). Se abre una vez y se tocan las pestañas
    # (el emulador sin GPU tarda en pintar: esperas largas).
    # R8 (defecto 1): Inicio se captura desde arriba, sin tocar el scroll, y el script FALLA si no empieza con el saludo («Buenos
    # días, Daniela»): la maqueta presenta lo urgente arriba y una ficha de tienda que arranca a media pantalla no se puede vender.
    iniciar_demo_home()


    def exigir_saludo(nombre):
        """El saludo debe verse justo bajo la barra de estado (y < 520 px). Si Inicio quedó desplazado, se vuelve al principio una vez;
        si aun así no empieza con el saludo, se guarda una captura de error y se detiene la corrida."""
        for intento in range(2):
            punto = buscar(por_texto('Buenos días'))
            if punto and punto[1] < 520:
                print(f'{nombre} empieza con el saludo (y={punto[1]})', flush=True)
                return
            print(f'{nombre}: el saludo no está arriba ({punto}); intento {intento}', flush=True)
            al_inicio()
            time.sleep(2)
        captura('error-' + nombre + '-sin-saludo')
        FALLOS.append(f'{nombre}: no empieza con el saludo «Buenos días»')
        raise SystemExit(f'{nombre} no empieza con el saludo «Buenos días»: se capturó desplazado o aún sin cargar')


    exigir_saludo('10-inicio')
    captura_ajustada('10-inicio', alinear=False)
    # La parte de abajo de Inicio (mosaicos y «Comprometido sin pagar») en su propia captura, desde el final de la lista.
    al_final()
    # R11 (defecto 5): un filete de tarjeta asomaba bajo la barra (y ≈ 297). Se baja el contenido hasta que haya una franja limpia bajo
    # ella; el relleno de abajo de la lista (32 dp) absorbe lo que se baja y el pie sigue limpio.
    # R12 (defecto 6): seguía asomando (las tarjetas miden más de 500 px y el tanteo de R11 solo llegaba a 240): ahora se mide el hueco y se
    # mueve de una vez. El pie queda sobre la barra de pestañas, como cualquier lista.
    franja_medida_o_fallo('10b-inicio-baja', 'lista', desde=2)
    captura_ajustada('10b-inicio-baja', alinear=False)
    al_inicio()


if PARTE in ('todo', 'b'):
    if PARTE == 'b':
        iniciar_demo_home()
    def pestana(n):
        """Una pestaña de la barra de abajo (las etiquetas están en el último quinto de la pantalla)."""
        if n.get('text', '') != PESTANA:
            return False
        m = re.match(r'\[(\d+),(\d+)\]', n.get('bounds', ''))
        return bool(m) and int(m.group(2)) > 1800


    # R11 (defecto 2): lo que debe verse en la captura desde arriba (Eventos: el rótulo de la semana y la primera tarjeta; Chat: la
    # primera conversación, la del evento, con su globo de 1 sin leer).
    VISIBLES_AL_INICIO = {
        '11-eventos': ('Próximos 7 días', 'Noche de Boleros'),
        '13-chat': ('Noche de Boleros',),
    }
    for nombre, etiqueta in [('11-eventos', 'Eventos'), ('12-tareas', 'Tareas'), ('13-chat', 'Chat'), ('14-mas', 'Todo')]:
        PESTANA = etiqueta
        try:
            tocar(pestana, 'pestaña ' + etiqueta, intentos=10)
            time.sleep(14)
            # R8 (defecto 11): Todo se ve desde arriba con su perfil y el rótulo «Productora»; el scroll solo puede subir lo justo
            # (300 px) para que el borde de abajo caiga entre mosaicos.
            # R11 (defecto 2): Eventos y Chat NO se desplazan (tope 0): con 5 eventos y 8 chats `alinear_pie` subía la lista hasta el
            # final para limpiar el pie y escondía lo primero (la tarjeta de Noche de Boleros, el rótulo «Próximos 7 días», la primera
            # conversación). El pie queda bajo la barra de pestañas, que es como se ve una lista de Material 3, y la captura exige ver
            # lo que debe verse al principio; si no, la corrida sale con código 2.
            captura_ajustada(
                nombre,
                tope=0 if nombre in ('11-eventos', '13-chat') else (300 if nombre == '14-mas' else None),
                visibles=VISIBLES_AL_INICIO.get(nombre, ()),
            )
        except SystemExit as e:
            print(e, flush=True)
    def traer_arriba(parte, y_objetivo=500, pasos=10):
        """Desplaza la lista hasta que el texto `parte` esté cerca de `y_objetivo` (las filas fuera de pantalla no se componen: no salen
        en el volcado hasta que se ven). Devuelve su punto o None."""
        for _ in range(pasos):
            punto = buscar(por_texto(parte))
            if punto:
                if punto[1] > y_objetivo + 80:
                    deslizar(punto[1] - y_objetivo)
                    punto = buscar(por_texto(parte)) or punto
                return punto
            deslizar(600)
        return None


    # El acordeón «Más herramientas» abierto, en una segunda captura de Todo (R8, defecto 11).
    try:
        al_inicio()
        punto = traer_arriba('Más herramientas')
        if not punto:
            # Adam (12-12-2026): Todo ya no lleva «Más herramientas» (MoreScreen.kt); sin acordeón no hay segunda captura.
            raise SystemExit('Sin «Más herramientas» en Todo (quitado el 12-12-2026): no hay 14b')
        shell('input', 'tap', str(punto[0]), str(punto[1]))
        print('tocó: abrir «Más herramientas»', punto, flush=True)
        time.sleep(3)
        # R11 (defecto 5): `traer_arriba` deja «Sitio web» y «Seguridad» a medias bajo el título «Todo»; se baja el contenido hasta que bajo
        # la barra haya una franja limpia (el área que se desplaza empieza justo debajo de ella).
        # R12 (defecto 6): el subtítulo de «Ajustes de avisos» seguía a medias (y = 295-310); misma medida del hueco que en 10b.
        franja_medida_o_fallo('14b-mas-herramientas', 'lista', desde=2)
        captura_ajustada('14b-mas-herramientas', alinear=False)
        al_inicio()
    except SystemExit as e:
        print(e, flush=True)
    try:
        PESTANA = 'Inicio'
        tocar(pestana, 'pestaña Inicio', intentos=10)
        time.sleep(6)
        tocar(lambda n: n.get('content-desc', '').startswith('Avisos'), 'campana de avisos', intentos=10)
        time.sleep(14)
        captura_ajustada('15-avisos')
        # R8 (defecto 2): con «Todos» salen también las ya leídas, con su grupo «Ayer» (la mención de ayer 14:08, del fixture de iOS).
        tocar(lambda n: n.get('text', '') == 'Todos' and n.get('clickable', '') == 'true' or n.get('text', '').startswith('Todos'), 'filtro «Todos»', intentos=6)
        time.sleep(4)
        # R8b (defecto 7): hasta el final de la lista, donde la tarjeta «Ayer» (con la mención de las 14:08) termina entera y debajo de ella
        # no hay nada bajo la píldora de gestos. Antes se subía a lo más 500 px y la tarjeta quedaba atravesada por la píldora.
        al_final()
        time.sleep(2)
        if not buscar(por_texto('Ayer')):
            print('AVISO: 15b-avisos-todos no muestra el grupo «Ayer»', flush=True)
            CORTES.append('15b-avisos-todos (sin «Ayer»)')
        # R9 (defecto 9): bajo los chips no puede colgar un trozo de la tarjeta anterior. Se baja el contenido hasta que haya una franja
        # limpia y, si se puede, el pie también quede limpio.
        # R11 (defecto 5): «Hoy» es UNA tarjeta con divisores entre sus filas: nunca hay 64 px de fondo entre filas y la búsqueda de R9
        # siempre fallaba, dejando la fila de Lucía partida bajo los chips (y 440-480). Ahora el divisor de fila cuenta como corte limpio
        # (`interior`) y la franja es de 40 px (el relleno de abajo de una fila, el divisor y el de arriba de la siguiente); la revisión
        # midió que con ≈ 60 px más abajo el divisor Valeria/Lucía queda bajo los chips, la fila de Lucía entera y el pie limpio.
        # R12 (defecto 6): la fila de Lucía seguía partida (y = 440-480); con la medida del hueco entre filas (el divisor cuenta, `interior`) y el
        # pie limpio a la vez. Si no se logra, la corrida falla (antes solo anotaba el corte).
        franja_medida_o_fallo('15b-avisos-todos', lambda n: n.get('text', '').startswith('Todos'), desde=2, minimo=40, interior=True,
                              con_pie=True, holgura=2)
        captura_ajustada('15b-avisos-todos', alinear=False, interior=True, exigir_pildora=True, exigir_limpio=True)
    except SystemExit as e:
        print(e, flush=True)
if PARTE in ('todo', 'c'):
    # Pantallas de adentro abiertas directo con los extras del modo demo (DemoLaunch): ficha del evento, la conversación
    # del evento (con la OC citada) y el perfil de otra persona. Así no dependen de tocar botones que cambian de lugar.
    def abrir_demo(extra, valor, nombre, esperar, espera=8, modo='pie', tope=None, interior=False, exigir_pildora=False, lisa=False):
        """`pie`: scroll alineado a un hueco entre tarjetas; `tope`: igual pero sin subir más de `tope` px (lo que se ve primero, como
        el héroe del evento, no se esconde por alinear); `natural`: arriba del todo, solo se mide; `cabecera`: la conversación, sin la
        primera fila a medias."""
        shell('am', 'start', '-S', '-n', f'{APP}/.MainActivity', '--ez', 'arta_demo', 'true', '--es', extra, valor, check=False)
        barra_demo()
        time.sleep(espera)
        # Hasta que la pantalla pedida esté dibujada (en un emulador lento Inicio puede seguir en esqueleto): se espera su texto.
        for _ in range(60):
            if buscar(por_texto(esperar)):
                break
            time.sleep(1)
        time.sleep(3)
        if modo == 'cabecera':
            alinear_cabecera(nombre)
            captura(nombre)
        else:
            captura_ajustada(nombre, alinear=(modo in ('pie', 'tope')), tope=tope if modo == 'tope' else None, interior=interior,
                             exigir_pildora=exigir_pildora, lisa=lisa)


    # R8 (defecto 5): el evento sube lo mínimo (hasta 300 px, el héroe y «Lo siguiente» siguen a la vista) para que la última fila no
    # quede atravesada por la barra de gestos. Entre tarjetas no hay hueco en ese tramo (los formatos son una sola tarjeta larga): se
    # busca un corte entre dos filas de esa tarjeta (`interior`). R8b (defecto 7): la píldora de gestos no puede caer sobre la barra de
    # avance de un formato; si con 300 px no hay corte limpio se prueba con 480 (el héroe se ve a medias, pero el pie queda limpio), y
    # si ni así la corrida sale con código 2.
    abrir_demo('arta_demo_event', 'cbf9b2784b0797342c1629b09', '16-evento', 'Resumen', modo='tope', tope=(300, 480), interior=True,
               exigir_pildora=True)
    al_final()
    # R11 (defecto 5): «Responsable: Lucía Méndez Arriaga · vence en 3 días» salía a medias bajo la barra (y ≈ 272-300). La barra del evento
    # lleva la flecha «Atrás»; su borde de abajo está ≈ 10 px más abajo que el de la flecha, igual que en el perfil (20).
    # R12 (defecto 6): quedaba el filo de una barra de avance bajo la barra (y = 275-285): misma medida del hueco, con el pie limpio.
    franja_medida_o_fallo('17-evento-baja', lambda n: n.get('content-desc', '') == 'Atrás', desde=14, interior=True, con_pie=True)
    captura_ajustada('17-evento-baja', alinear=False, interior=True, exigir_limpio=True)
    # 12-12-2026 (Adam: «todo debe ser nativo»): Checklist, Campaña y Órdenes del mismo evento ya son paneles nativos. Cada una se abre con el
    # texto de su pestaña (Checklist, Campaña, Órdenes); son de revisión: si algo no aparece, se anota y la corrida sigue.
    for pestana, captura_nombre in (('Checklist', '16e-evento-checklist'), ('Campaña', '16f-evento-campana'), ('Órdenes', '16g-evento-ordenes')):
        try:
            al_inicio()
            tocar(lambda n, t=pestana: n.get('text', '') == t, f'pestaña {pestana} del evento', intentos=10)
            time.sleep(2)
            captura(captura_nombre)
        except SystemExit as e:
            print(f'{pestana}:', e, flush=True)
            if FALLOS and str(e) in FALLOS[-1]:
                FALLOS.pop()
    # 12-12-2026 (Adam: «si adendums enséñamelo»): la sección Adendums del mismo evento (tres adendums de la demo con sus barras
    # «A quién le paga la boletera») y la hoja «Nuevo adendum». Son de revisión: si algo no aparece, se anota y la corrida sigue.
    try:
        al_inicio()
        tocar(lambda n: n.get('text', '') == 'Addendums', 'pestaña Addendums del evento', intentos=10)
        time.sleep(2)
        captura('16c-evento-adendums')
        tocar(por_texto('Nuevo addendum'), 'botón Nuevo addendum', intentos=10)
        time.sleep(2)
        captura('16d-nuevo-adendum')
        shell('input', 'keyevent', 'KEYCODE_BACK', check=False)
        time.sleep(1)
    except SystemExit as e:
        print('adendums:', e, flush=True)
        if FALLOS and str(e) in FALLOS[-1]:
            FALLOS.pop()
    # La conversación abre en lo más reciente. R8 (defecto 12): arriba flota la píldora del día de lo que se ve («Ayer») y, en una
    # segunda captura, se sube hasta el principio para ver el separador «Ayer» de verdad con los primeros mensajes de ayer.
    abrir_demo('arta_demo_channel', 'c65090e75d0dc02ce58fd8254', '18-conversacion', 'Escribe un mensaje', modo='natural')
    al_inicio()
    # La lista de la conversación termina donde empieza el campo de escribir (≈ 84 px arriba del centro de su texto): se baja a lo
    # más 300 px para que el último mensaje que se ve no quede cortado por el campo; «Ayer» y los primeros mensajes siguen a la vista.
    campo = buscar(por_texto('Escribe un mensaje'))
    # R9 (defecto 9): el borde de abajo de la lista se lee del volcado (el área que se desplaza); estimarlo desde el texto del campo lo dejaba
    # 7 px arriba del real y una rebanada de «Mensajes nuevos» asomaba sobre el campo. Si el volcado no lo trae, la estimación de siempre.
    lim = limites_lista(PANT[1])
    pie_conv = lim[1] if lim else ((campo[1] - 84) if campo else None)
    print(f'18b: borde de abajo de la lista {pie_conv} ({"del volcado" if lim else "estimado"})', flush=True)
    # Se puede subir 300 px y, si con eso no hay corte limpio, 460 (el divisor «Mensajes nuevos» queda entero o fuera).
    captura_ajustada('18b-conversacion-ayer', tope=(300, 460), pie_fijo=pie_conv)
    # R9 (defecto 9): la píldora de gestos no puede caer en el borde de la tarjeta «Contacto». Se sube lo justo (150 px; si no alcanza, 300) para
    # que el pie caiga entre dos tarjetas o dos filas; el nombre y la portada siguen a la vista.
    # R11: aun con el pie «limpio» la píldora caía sobre el filo de la tarjeta «Contacto» (y ≈ 2368): `fila_limpia` solo mira los costados en
    # esa zona y el borde de una tarjeta es una fila lisa. `lisa=True` sube 26 px a la vez (hasta 4 veces) hasta que la píldora quede sobre
    # un fondo de un solo color; si no se logra, la corrida sale con código 2.
    # R12 (defecto 4): sin desplazar. R11 bajaba la lista ~95 px para esquivar la píldora y con eso la flecha de atrás (que entonces subía con la
    # portada) quedaba pegada a la hora; la píldora sobre «Contacto» cae al lado del texto y no lo tapa. La flecha ahora es fija.
    abrir_demo('arta_demo_path', '/perfil/c56ea4d06e6e4b57237532cd4', '19-perfil', 'Lo que le toca', modo='natural')
    # R8b (defecto 4): al desplazar el perfil, la portada sale y una barra superior (flecha y, cuando el nombre del cuerpo sube bajo ella, el
    # nombre) cubre hasta 56 dp bajo la barra de estado. Antes la franja solo medía la barra de estado y media foto verde colgaba bajo ella.
    # La captura va hasta el final de la lista: la foto ya salió, el contacto se ve entero y debajo no queda nada bajo la píldora de gestos.
    NOMBRE_PERFIL = 'Lucía Méndez Arriaga'
    al_final()
    time.sleep(2)
    en_barra = buscar(por_texto(NOMBRE_PERFIL))
    if not en_barra or en_barra[1] > 230:
        print('AVISO: 20-perfil-baja no muestra el nombre en la barra superior', flush=True)
        CORTES.append('20-perfil-baja (sin el nombre en la barra)')
    # R9 (defecto 9): las píldoras «Arta / Auditorio / En línea» no pueden quedar partidas por la raya de la barra de arriba: se baja el
    # contenido hasta que haya una franja limpia de 26 px bajo ella (las píldoras salen enteras o ya no están).
    # R11 (defecto 5): seguían cortadas ~12 px (y 275-325). La franja ahora es de 30 px y se busca de 6 en 6 px (hasta 240): con pasos de
    # 14 px y 26 de franja se saltaba el hueco de ≈ 42 px entre tarjetas. Sin franja limpia, la corrida sale con código 2 (ya sucedía).
    # R12 (defecto 6): bajar el contenido hasta 240 px dejó la píldora de gestos sobre «0142» del teléfono: ahora la franja y el pie (píldora sobre fondo
    # limpio) se miden juntos y, si no se logran los dos, la corrida falla.
    franja_medida_o_fallo('20-perfil-baja', lambda n: n.get('content-desc', '') == 'Atrás', desde=14, minimo=FRANJA_PERFIL, interior=True,
                          con_pie=True)
    captura_ajustada('20-perfil-baja', alinear=False, interior=True, exigir_pildora=True, exigir_limpio=True)
    # (R8) Sin «20b-perfil-final»: ya no hace falta, el final de la lista es 20-perfil-baja.

# ── Lanzadores del modo demo y comprobación del tema (partes d y e) ───────────────────────────────────────────────────
def lanzar_e(extra, valor, estado=None, entidad=None):
    """Abre la app en modo demo con `-S` (proceso nuevo) en la pantalla pedida; `entidad='auditorio'` arranca en el tema oscuro."""
    args = ['--ez', 'arta_demo', 'true', '--es', extra, valor]
    if estado:
        args += ['--es', 'arta_demo_state', estado]
    if entidad:
        args += ['--es', 'arta_demo_entity', entidad]
    shell('am', 'start', '-S', '-n', f'{APP}/.MainActivity', *args, check=False)
    barra_demo()


def esperar_texto(texto, maximo=60):
    for _ in range(maximo):
        if buscar(por_texto(texto)):
            return True
        time.sleep(1)
    print(f'AVISO: no apareció «{texto}»', flush=True)
    return False


def hay_texto(arbol, parte):
    return any(parte in n.get('text', '') or parte in n.get('content-desc', '') for n in arbol.iter('node'))


def luminancia(r, g, b):
    """Luminancia relativa WCAG (0 negro, 1 blanco) de un color sRGB de 0-255."""
    def lin(c):
        c /= 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)


# R12 (defecto 1): el fondo de una pantalla de Auditorio es casi negro (`#1C1C1E` más el reflector) y el de Arta `#F5F5F7`. Se mide en tres puntos del
# margen de la página (a 8 px del borde: fuera de las tarjetas, que empiezan a ≈ 42 px) y deben ser oscuros los tres.
FONDO_OSCURO_MAX = 0.06


def fondo_oscuro(datos, ancho, alto):
    """True si el fondo de la página es oscuro (luminancia < `FONDO_OSCURO_MAX` en los tres puntos de medida del margen)."""
    puntos = ((8, int(alto * 0.40)), (8, int(alto * 0.55)), (ancho - 9, int(alto * 0.55)))
    for x, y in puntos:
        i = (y * ancho + x) * 4
        if luminancia(datos[i], datos[i + 1], datos[i + 2]) >= FONDO_OSCURO_MAX:
            return False
    return True


def exigir_oscuro(clave, intentos=1):
    """Antes de capturar una pantalla de Auditorio: el fondo debe ser oscuro. Devuelve True si lo es; si no, anota el fallo (la captura se
    deja igual para poder mirarla) y la corrida sale con código 2. En R11 las cinco pestañas «oscuras» salieron claras y de Arta, con los íconos de
    la barra de estado blancos sobre claro (1.09:1), y nadie lo comprobó."""
    for i in range(intentos):
        ancho, alto, datos = pixeles()
        if fondo_oscuro(datos, ancho, alto):
            return True
        print(f'[{clave}] el fondo NO es oscuro (intento {i + 1}/{intentos})', flush=True)
        time.sleep(3)
    FALLOS.append(f'{clave}: la pantalla de Auditorio salió clara (el fondo no es oscuro)')
    return False


if PARTE in ('todo', 'd'):
    # ── Matriz del capataz como capturas de apoyo (R8b, defecto 9) ───────────────────────────────────────────────────
    # Las 18 capturas de la ficha son un teléfono, tema claro, español y letra normal; el capataz exige además lo de abajo. No van a la
    # tienda: sirven para revisar que nada se encime, se corte o se amontone. Cada pasada cambia UNA variable del sistema, abre la
    # app en modo demo, recorre las cinco pestañas y deja todo como estaba. «Oscuro» es el tema de Auditorio (la app no sigue el
    # modo oscuro del sistema: su tema oscuro es el de la entidad Auditorio, con el selector de Todo).
    PANTALLAS = [('inicio', 'Inicio'), ('eventos', 'Eventos'), ('tareas', 'Tareas'), ('chat', 'Chat'), ('todo', 'Todo')]
    # Pantallas con estado forzado (extra `arta_demo_state` del modo demo, solo en la variante debug): pestaña de DemoLaunch por pantalla.
    LISTAS = [('eventos', 'events'), ('tareas', 'tasks'), ('chat', 'chats'), ('avisos', 'notifications')]

    def tocar_pestana(etiqueta, intentos=10):
        """La pestaña de la barra de abajo (o del riel de la izquierda si la pantalla es ancha) con ese texto."""
        ancho, alto = tamano_pantalla()

        def cond(n):
            if n.get('text', '') != etiqueta:
                return False
            m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', n.get('bounds', ''))
            if not m:
                return False
            x1, y1, x2, y2 = map(int, m.groups())
            return (y1 + y2) / 2 > alto * 0.75 or (x1 + x2) / 2 < ancho * 0.12
        tocar(cond, 'pestaña ' + etiqueta, intentos=intentos)

    def lanzar(tab, estado=None):
        extras = ['--es', 'arta_demo_tab', tab] + (['--es', 'arta_demo_state', estado] if estado else [])
        shell('am', 'start', '-S', '-n', f'{APP}/.MainActivity', '--ez', 'arta_demo', 'true', *extras, check=False)
        barra_demo()

    def esperar_inicio():
        for _ in range(60):
            if buscar(por_texto('Buenos')):
                break
            time.sleep(1)
        time.sleep(15)

    def recorrer(clave, saltar_inicio_si_ya=False):
        """Las cinco pestañas con su captura `clave-pantalla` (Inicio ya está a la vista tras `lanzar` + `esperar_inicio`)."""
        for nombre, etiqueta in PANTALLAS:
            try:
                if nombre != 'inicio':
                    tocar_pestana(etiqueta)
                    time.sleep(10)
                captura(f'{clave}-{nombre}')
            except SystemExit as e:
                print(e, flush=True)

    def pasada(clave, ajustar, restaurar, horizontal=False):
        print(f'── matriz: {clave}', flush=True)
        try:
            ajustar()
            time.sleep(3)
            lanzar('home')
            esperar_inicio()
            if horizontal:
                poner_horizontal(clave)  # R11 (defecto 6): que de verdad esté horizontal antes de recorrer las pestañas
            recorrer(clave)
        except SystemExit as e:
            print(e, flush=True)
        finally:
            restaurar()
            time.sleep(3)

    def sin_cambio():
        pass

    def fijar_letra(escala):
        shell('settings', 'put', 'system', 'font_scale', str(escala), check=False)

    # Auditorio (tema oscuro): cada pestaña se abre con su propio proceso (`-S`) y `arta_demo_entity auditorio`, el mismo camino de Avisos, Evento,
    # Conversación y Perfil. R12 (defecto 1): en R11 se abría Todo y se tocaba «Auditorio» en el selector; las cinco pestañas salieron en Arta
    # claro con las barras del sistema en estilo oscuro (1.09:1) y la corrida no lo notó. Ahora, antes de capturar, se mide el fondo (debe ser
    # oscuro; hasta 3 aperturas) y, en Todo, también que «Auditorio» esté en el selector; si no, la corrida falla.
    print('── matriz: oscuro (Auditorio)', flush=True)
    TABS_DEMO = {'inicio': 'home', 'eventos': 'events', 'tareas': 'tasks', 'chat': 'chats', 'todo': 'more'}
    for nombre, etiqueta in PANTALLAS:
        clave = f'30-oscuro-{nombre}'
        try:
            for intento in range(3):
                lanzar_e('arta_demo_tab', TABS_DEMO[nombre], entidad='auditorio')
                esperar_texto(etiqueta, maximo=60)  # la pestaña de la barra de abajo (o del riel) ya dibujada
                time.sleep(14)
                ancho, alto, datos = pixeles()
                if fondo_oscuro(datos, ancho, alto):
                    break
                print(f'[{clave}] la pantalla abrió clara; se vuelve a abrir (intento {intento + 1}/3)', flush=True)
            if nombre == 'todo' and not hay_texto(pantalla(), 'Auditorio'):
                FALLOS.append(f'{clave}: el selector de Todo no trae «Auditorio»')
            exigir_oscuro(clave)
            captura(clave)
        except SystemExit as e:
            print(e, flush=True)

    pasada('31-letra13', lambda: fijar_letra(1.3), lambda: fijar_letra(1.0))
    pasada('32-letra20', lambda: fijar_letra(2.0), lambda: fijar_letra(1.0))
    # 360 dp: 1080 px a 480 dpi (3.0) son 360 dp, el teléfono chico de la matriz.
    pasada('33-360dp', lambda: (shell('wm', 'size', '1080x1920', check=False), shell('wm', 'density', '480', check=False)),
           lambda: (shell('wm', 'size', 'reset', check=False), shell('wm', 'density', 'reset', check=False)))
    # Horizontal: sin giro automático y rotación fija a 90°.
    pasada('34-horizontal', lambda: (shell('settings', 'put', 'system', 'accelerometer_rotation', '0', check=False),
                                      shell('settings', 'put', 'system', 'user_rotation', '1', check=False)),
           lambda: (shell('settings', 'put', 'system', 'user_rotation', '0', check=False),
                    shell('settings', 'put', 'system', 'accelerometer_rotation', '1', check=False)),
           horizontal=True)

    # Vacío, cargando y con error de las listas principales (extra `arta_demo_state`; el proceso se reinicia en cada una porque las
    # listas se guardan en memoria al abrirse).
    for clave, estado in (('35-vacio', 'empty'), ('36-carga', 'loading'), ('37-error', 'error')):
        print(f'── matriz: {clave}', flush=True)
        for nombre, tab in LISTAS:
            try:
                lanzar(tab, estado)
                time.sleep(22 if estado != 'loading' else 12)
                captura(f'{clave}-{nombre}')
            except SystemExit as e:
                print(e, flush=True)
    # Administración con la persona de contabilidad (01-01-2027): el arte de todos los eventos, lo que no es de uno solo y lo de un evento.
    EVENTO_ADM = 'cbf9b2784b0797342c1629b09'
    for nombre, ruta, entidad in (('40-adm-eventos', '/administracion', None),
                                  ('41-adm-pagos', '/administracion?vista=pagos', None),
                                  ('42-adm-evento', f'/administracion?evento={EVENTO_ADM}', None),
                                  ('43-adm-evento-adendums', f'/administracion?evento={EVENTO_ADM}&vista=adendums', None),
                                  ('44-oscuro-adm-eventos', '/administracion', 'auditorio')):
        print(f'── administración: {nombre}', flush=True)
        try:
            args = ['--ez', 'arta_demo', 'true', '--es', 'arta_demo_role', 'contabilidad', '--es', 'arta_demo_path', f"'{ruta}'"]
            if entidad:
                args += ['--es', 'arta_demo_entity', entidad]
            shell('am', 'start', '-S', '-n', f'{APP}/.MainActivity', *args, check=False)
            barra_demo()
            time.sleep(22)
            if entidad:
                exigir_oscuro(nombre)
            captura(nombre)
        except SystemExit as e:
            print(e, flush=True)
if PARTE in ('todo', 'e'):
    # ── Matriz del capataz en las demás pantallas (R9, defecto 12) ───────────────────────────────────────────────────
    # La parte d solo cubre las cinco pestañas. Aquí, en las mismas variables (oscuro, letra 1.3 y 2.0, 360 dp, horizontal), van Avisos, el
    # Evento (resumen y abajo), la Conversación y el Perfil, y los estados vacío, cargando y con error de las listas en oscuro. Va en su propio
    # emulador (como las demás partes) para que ninguno pase de ~25 min de uso seguido. Cada pantalla se abre con los extras del modo demo
    # (`arta_demo_tab`, `arta_demo_event`…) y `-S`; el oscuro lo pide el extra `arta_demo_entity` (el tema oscuro es el de Auditorio).
    EVENTO_ID = 'cbf9b2784b0797342c1629b09'
    CANAL_ID = 'c65090e75d0dc02ce58fd8254'
    PERFIL = '/perfil/c56ea4d06e6e4b57237532cd4'
    # R11 (defecto 7): el oscuro es el tema de Auditorio y todas sus pantallas deben ser de Auditorio. En R10 `30-oscuro-evento`,
    # `-conversacion` y `-perfil` abrían el evento, el canal y la persona de ARTA («Noche de Boleros», «Trío Luna de Plata», Lucía) con el
    # tema oscuro de Auditorio: parecía un producto con dos identidades. Ids del fixture de Auditorio (EXPLANADA, `apps/mobile-native/demo/
    # fixtures`): el evento «Eco de Volcanes · Gira 2026», su canal público (mismo nombre) y Valeria Ortega Luna (con presencia en
    # Auditorio y su directo `cf3c9e5f…`; Lucía y los demás solo traen tareas pendientes de eventos de ARTA).
    EVENTO_AUD = 'c159b2f535555db3effcb05ba'
    CANAL_AUD = 'cf2b8d4e6f0c3157b9d2f4a61'
    PERFIL_AUD = '/perfil/ce08d1dd4a18c703877519be3'
    # (nombre, extra, valor, texto que debe verse para darla por abierta, ¿también «abajo»?, nombre que debe traer la cabecera)
    OTRAS_ARTA = [
        ('avisos', 'arta_demo_tab', 'notifications', 'Avisos', False, None),
        ('evento', 'arta_demo_event', EVENTO_ID, 'Resumen', True, 'Noche de Boleros'),
        # R12b: el texto de ayuda cambia con la letra y el canal («Escribe un mensaje», «Mensaje en #…» o «Mensaje», ver
        # `ConversationScreen.composerHint`); en R12 32-letra20 (que dice «Mensaje») y 30-oscuro no se dieron por abiertas. «ensaje» casa
        # con los tres; la cabecera (nombre del canal) sigue comprobándose aparte.
        ('conversacion', 'arta_demo_channel', CANAL_ID, 'ensaje', False, 'Trío Luna de Plata'),
        ('perfil', 'arta_demo_path', PERFIL, 'Lo que le toca', True, 'Lucía Méndez Arriaga'),
    ]
    OTRAS_AUDITORIO = [
        ('avisos', 'arta_demo_tab', 'notifications', 'Avisos', False, None),
        ('evento', 'arta_demo_event', EVENTO_AUD, 'Resumen', True, 'Eco de Volcanes'),
        ('conversacion', 'arta_demo_channel', CANAL_AUD, 'ensaje', False, 'Eco de Volcanes'),
        ('perfil', 'arta_demo_path', PERFIL_AUD, 'Lo que le toca', True, 'Valeria Ortega Luna'),
    ]
    # Lo que no puede verse en una pantalla de Auditorio: el evento y el canal de ARTA.
    AJENO_A_AUDITORIO = ('Noche de Boleros', 'Trío Luna de Plata')
    LISTAS_E = [('eventos', 'events'), ('tareas', 'tasks'), ('chat', 'chats'), ('avisos', 'notifications')]

    def comprobar_cabecera(clave, nombre, cabecera, entidad):
        """R11 (defecto 7): antes de capturar, la pantalla trae el nombre esperado en su cabecera y, en Auditorio, nada de ARTA. Si no, la
        captura queda (se puede mirar) y la corrida sale con código 2."""
        if cabecera:
            if not esperar_texto(cabecera, maximo=20):
                FALLOS.append(f'{clave}-{nombre}: la cabecera no trae «{cabecera}»')
        if entidad == 'auditorio' and nombre != 'avisos':
            arbol = pantalla()
            for ajeno in AJENO_A_AUDITORIO:
                if hay_texto(arbol, ajeno):
                    FALLOS.append(f'{clave}-{nombre}: la pantalla de Auditorio muestra «{ajeno}» (es de ARTA)')

    def otras_pantallas(clave, entidad=None, horizontal=False):
        """Avisos, Evento (y su parte de abajo), Conversación y Perfil (y su parte de abajo) con la variable que esté puesta. En oscuro
        (`entidad='auditorio'`) abre el evento, el canal y la persona de Auditorio. `horizontal`: comprueba el giro tras abrir cada una."""
        for nombre, extra, valor, texto, abajo, cabecera in (OTRAS_AUDITORIO if entidad == 'auditorio' else OTRAS_ARTA):
            try:
                # R12 (defecto 5): en R11 `34-horizontal-perfil` (y `-baja`) salió con la Entrada («Entra a tu cuenta»): la pantalla no abrió y la captura se
                # guardó igual. Ahora se reintenta hasta 3 veces mientras no aparezca el texto de la pantalla pedida y, si sigue sin aparecer, la captura NO
                # se guarda y la corrida sale con código 2.
                # R12b: en horizontal «Lo que le toca» queda bajo el pliegue (el árbol solo trae lo visible); ahí la señal de que abrió el
                # perfil es el nombre de la persona en la cabecera.
                if horizontal and nombre == 'perfil' and cabecera:
                    texto = cabecera
                abierta = False
                for intento in range(3):
                    lanzar_e(extra, valor, entidad=entidad)
                    abierta = esperar_texto(texto)
                    time.sleep(8)
                    if horizontal:
                        # R11 (defecto 6): la rotación se perdía al abrir estas pantallas; se mide y se vuelve a pedir hasta que sea horizontal.
                        poner_horizontal(f'{clave}-{nombre}')
                    medir_pantalla()
                    abierta = abierta and bool(buscar(por_texto(texto)))
                    if abierta:
                        break
                    print(f'[{clave}-{nombre}] no abrió «{texto}»; se vuelve a lanzar (intento {intento + 1}/3)', flush=True)
                if not abierta:
                    FALLOS.append(f'{clave}-{nombre}: no abrió «{texto}» tras 3 intentos; la captura no se guardó')
                    continue
                comprobar_cabecera(clave, nombre, cabecera, entidad)
                if entidad == 'auditorio':
                    exigir_oscuro(f'{clave}-{nombre}')
                captura(f'{clave}-{nombre}')
                if abajo:
                    al_final()
                    time.sleep(2)
                    if horizontal:
                        poner_horizontal(f'{clave}-{nombre}-baja')
                    if hay_texto(pantalla(), 'Entra a tu cuenta'):
                        # R12 (defecto 5): al girar la actividad se recrea; si la sesión de muestra se pierde, la pantalla vuelve a la Entrada.
                        FALLOS.append(f'{clave}-{nombre}-baja: salió la Entrada («Entra a tu cuenta»); la captura no se guardó')
                        continue
                    captura(f'{clave}-{nombre}-baja')
            except SystemExit as e:
                print(e, flush=True)

    def pasada_e(clave, ajustar, restaurar, entidad=None, horizontal=False):
        print(f'── matriz e: {clave}', flush=True)
        try:
            ajustar()
            time.sleep(3)
            otras_pantallas(clave, entidad, horizontal)
        except SystemExit as e:
            print(e, flush=True)
        finally:
            restaurar()
            time.sleep(3)
            medir_pantalla()

    def letra(escala):
        shell('settings', 'put', 'system', 'font_scale', str(escala), check=False)

    pasada_e('30-oscuro', lambda: None, lambda: None, entidad='auditorio')
    pasada_e('31-letra13', lambda: letra(1.3), lambda: letra(1.0))
    pasada_e('32-letra20', lambda: letra(2.0), lambda: letra(1.0))
    pasada_e('33-360dp', lambda: (shell('wm', 'size', '1080x1920', check=False), shell('wm', 'density', '480', check=False)),
             lambda: (shell('wm', 'size', 'reset', check=False), shell('wm', 'density', 'reset', check=False)))
    pasada_e('34-horizontal', lambda: (shell('settings', 'put', 'system', 'accelerometer_rotation', '0', check=False),
                                        shell('settings', 'put', 'system', 'user_rotation', '1', check=False)),
             lambda: (shell('settings', 'put', 'system', 'user_rotation', '0', check=False),
                      shell('settings', 'put', 'system', 'accelerometer_rotation', '1', check=False)),
             horizontal=True)

    # Vacío, cargando y con error de las listas, esta vez en oscuro (en d están en claro).
    for clave, estado in (('38-oscuro-vacio', 'empty'), ('38-oscuro-carga', 'loading'), ('38-oscuro-error', 'error')):
        print(f'── matriz e: {clave}', flush=True)
        for nombre, tab in LISTAS_E:
            try:
                lanzar_e('arta_demo_tab', tab, estado=estado, entidad='auditorio')
                time.sleep(22 if estado != 'loading' else 12)
                exigir_oscuro(f'{clave}-{nombre}')  # R12 (defecto 1): una pantalla de Auditorio clara no se da por buena
                captura(f'{clave}-{nombre}')
            except SystemExit as e:
                print(e, flush=True)
if CORTES:
    print('AVISO capturas con contenido cortado abajo:', ', '.join(CORTES), flush=True)
print('listo', SALIDA, flush=True)
if FALLOS:
    # R8b: las capturas quedaron (el flujo las sube de todos modos), pero la corrida no se da por buena.
    print('FALLO: capturas que no cumplen lo exigido:\n  ' + '\n  '.join(FALLOS), flush=True)
    sys.exit(2)
