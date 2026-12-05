#!/usr/bin/env python3
"""
Capturas de la entrada y la cartelera en Android, para mirarlas antes de subir a la tienda.

Corre en el emulador de `android-capturas.yml`: sin cuenta ni contraseña, abre la app, entra a la
cartelera pública (datos reales de producción) y al detalle de un show. Luego recorre la app con datos de muestra.

El emulador queda en America/Mexico_City con la hora a las 09:41 y la barra de estado en modo demo de SystemUI
(09:41, batería 100, sin avisos), para que las capturas se vean como la maqueta y no dependan de la hora del flujo.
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


def captura(nombre):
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
    raise SystemExit(f'No apareció: {que}')


def por_texto(parte):
    return lambda n: parte in n.get('text', '') or parte in n.get('content-desc', '')


# ── Pie de pantalla sin contenido cortado (R7, defecto 8) ─────────────────────────────────────────────────────────
# Las capturas son cuadros reales del teléfono, del tamaño exacto de la pantalla (para la ficha de la tienda): no se recortan
# ni se arman. Lo que se elige es la posición del scroll. Una fila es «hueco» si es de un solo color de lado a lado (el fondo
# entre tarjetas); en los últimos píxeles solo se miran los costados, para no contar la píldora de gestos. Se mide la captura
# cruda (RGBA, sin PIL) y se sube el scroll lo justo para que el borde de abajo caiga dentro de un hueco entre tarjetas.
HUECO_MIN = 20  # px: lo que debe medir el hueco que queda pegado al borde de abajo (un hueco entre tarjetas ≈ 31–42 px)
CORTES = []  # capturas que terminaron con contenido partido; se listan al final del log


def pixeles():
    """Captura cruda: (ancho, alto, bytes RGBA). El encabezado de `screencap` mide 12 o 16 bytes según la versión."""
    crudo = subprocess.run(['adb', 'exec-out', 'screencap'], check=True, capture_output=True).stdout
    ancho, alto = struct.unpack('<II', crudo[:8])
    return ancho, alto, crudo[len(crudo) - ancho * alto * 4:]


MARGEN_INTERIOR = 64  # px: de aquí hacia adentro es el interior de una tarjeta (las tarjetas empiezan a ≈ 42 px del borde)


def _pocos_colores(tramo):
    """True si el tramo de píldoras RGBA tiene a lo más 2 colores: fondo liso, o fondo y una línea divisoria. Un texto, un botón o
    una barra de avance siempre traen más (suavizado de bordes, relleno y pista)."""
    return len(set(memoryview(tramo[:len(tramo) // 4 * 4]).cast('I'))) <= 2


def fila_limpia(datos, ancho, alto, y, interior=False):
    base = y * ancho * 4
    if interior:
        # Corte dentro de una tarjeta (R8, defecto 5): vale una fila del interior sin contenido, aunque sea una línea divisoria entre
        # filas. Así el borde de abajo puede caer entre dos filas de una misma tarjeta, que es el único corte posible en una lista
        # larga dentro de una sola tarjeta.
        ini, fin = base + MARGEN_INTERIOR * 4, base + (ancho - MARGEN_INTERIOR) * 4
        if y >= alto - 64:  # zona de la píldora de gestos: solo los costados del interior
            lado = 216 * 4
            return _pocos_colores(datos[ini:ini + lado]) and _pocos_colores(datos[fin - lado:fin])
        return _pocos_colores(datos[ini:fin])
    if y >= alto - 64:  # zona de la píldora de gestos: solo los costados
        cuarto = (ancho // 4) * 4
        izq = datos[base:base + cuarto]
        der = datos[base + ancho * 4 - cuarto:base + ancho * 4]
        n = cuarto // 4
        return izq == izq[:4] * n and der == izq[:4] * n
    fila = datos[base:base + ancho * 4]
    return fila == fila[:4] * ancho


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


def pie_ya_limpio(pie, tramos):
    return any(b >= pie - 2 and b - a >= HUECO_MIN for a, b in tramos)


def analizar(interior=False, pie_fijo=None):
    ancho, alto, datos = pixeles()
    pie = pie_fijo or pie_util(datos, ancho, alto)
    # Se descartan los huecos de la parte de arriba (barra de estado y encabezado): solo importa el borde de abajo.
    return pie, [t for t in tramos_limpios(datos, ancho, alto, pie, interior=interior) if t[0] >= pie * 0.3]


def deslizar(dy):
    """Mueve el contenido `dy` px (dy > 0: hacia arriba, como un dedo que sube). Un arrastre lento (≈ 125 px/s) para que no
    salga un fling: en el emulador el contenido se mueve lo pedido con unos 3 px de error. Los primeros ~21 px los gasta el
    umbral de arrastre del toque."""
    dist = min(abs(dy) + 21, 1850)
    y0 = 2000 if dy > 0 else 400
    y1 = y0 - dist if dy > 0 else y0 + dist
    shell('input', 'swipe', '540', str(y0), '540', str(y1), str(max(600, dist * 8)), check=False)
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
        pie, tramos = analizar(interior, pie_fijo)
        print(f'[{que}] ajuste {i}: subido {subido}, pie {pie}, huecos {tramos[-5:]}', flush=True)
        if pie_ya_limpio(pie, tramos):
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
            paso = HUECO_MIN - (b - a) + 6
            if tope is not None and subido + paso > tope:
                break
            deslizar(paso)
            subido += paso
            subio = True
            continue
        # Hueco entero dentro de la pantalla que se puede traer al borde (con la mitad de su holgura pasando el borde).
        factibles = []
        for a, b in tramos:
            if b - a >= 24:
                falta = pie + (b - a - HUECO_MIN) // 2 - b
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


def al_final(maximo=14):
    """Desplaza hasta el final de la lista (la pantalla deja de cambiar): la última tarjeta termina entera."""
    _, _, anterior = pixeles()
    anterior = hashlib.md5(anterior).hexdigest()
    for i in range(maximo):
        shell('input', 'swipe', '540', '1800', '540', '400', '350', check=False)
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
        shell('input', 'swipe', '540', '500', '540', '1900', '350', check=False)
        time.sleep(2.2)
        _, _, d = pixeles()
        d = hashlib.md5(d).hexdigest()
        if d == anterior:
            time.sleep(3)  # el jalón de «actualizar» al llegar arriba termina de plegarse
            return
        anterior = d


def captura_ajustada(nombre, alinear=True, tope=None, interior=False, pie_fijo=None):
    """Una captura real, sin contenido partido abajo cuando se puede: antes de tomarla se alinea el scroll (`alinear_pie`). Si no
    hay posición que lo logre, queda el corte natural y se anota en el log. Con `alinear=False` (final de lista) solo se mide."""
    limpio = True
    try:
        if alinear:
            limpio = alinear_pie(nombre, tope=tope, pie_fijo=pie_fijo)
            if not limpio and interior:
                print(f'[{nombre}] sin hueco entre tarjetas: se busca un corte entre dos filas de una tarjeta', flush=True)
                limpio = alinear_pie(nombre, tope=tope, interior=True, pie_fijo=pie_fijo)
        else:
            pie, tramos = analizar()
            limpio = pie_ya_limpio(pie, tramos)
    except Exception as e:  # una medición fallida no debe tumbar el resto
        print('no se pudo alinear', nombre, e, flush=True)
        limpio = False
    captura(nombre)
    if not limpio:
        CORTES.append(nombre)
        print(f'AVISO pie con contenido cortado (corte natural): {nombre}', flush=True)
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

# Barra de estado limpia (modo demo de SystemUI): 09:41, batería llena y sin cargar, wifi completo, sin avisos.
# R7 (defecto 4): el Wi-Fi salía con «!» (conectado sin internet validado) en todas las capturas. `fully true` lo pinta como
# validado y, por si acaso, se apaga la detección de portal cautivo del emulador (no hay internet validado en el runner).
shell('settings', 'put', 'global', 'captive_portal_mode', '0', check=False)
shell('settings', 'put', 'global', 'captive_portal_detection_enabled', '0', check=False)
shell('settings', 'put', 'global', 'sysui_demo_allowed', '1', check=False)
for _orden, *_extras in (
    ('enter',),
    ('clock', '-e', 'hhmm', '0941'),
    ('battery', '-e', 'level', '100', '-e', 'plugged', 'false'),
    ('network', '-e', 'wifi', 'show', '-e', 'level', '4', '-e', 'fully', 'true', '-e', 'mobile', 'hide'),
    ('notifications', '-e', 'visible', 'false'),
):
    shell('am', 'broadcast', '-a', 'com.android.systemui.demo', '-e', 'command', _orden, *_extras, check=False)
shell('pm', 'grant', APP, 'android.permission.POST_NOTIFICATIONS')


def iniciar_demo_home():
    """Abre la app en modo demo (sin cuenta) en Inicio y espera a que se dibuje el saludo (el emulador sin GPU tarda)."""
    shell('am', 'start', '-S', '-n', f'{APP}/.MainActivity', '--ez', 'arta_demo', 'true', '--es', 'arta_demo_tab', 'home', check=False)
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
        raise SystemExit(f'{nombre} no empieza con el saludo «Buenos días»: se capturó desplazado o aún sin cargar')


    exigir_saludo('10-inicio')
    captura_ajustada('10-inicio', alinear=False)
    # La parte de abajo de Inicio (mosaicos y «Comprometido sin pagar») en su propia captura, desde el final de la lista.
    al_final()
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


    for nombre, etiqueta in [('11-eventos', 'Eventos'), ('12-tareas', 'Tareas'), ('13-chat', 'Chat'), ('14-mas', 'Todo')]:
        PESTANA = etiqueta
        try:
            tocar(pestana, 'pestaña ' + etiqueta, intentos=10)
            time.sleep(14)
            # R8 (defecto 11): Todo se ve desde arriba con su perfil y el rótulo «Productora»; el scroll solo puede subir lo justo
            # (300 px) para que el borde de abajo caiga entre mosaicos.
            captura_ajustada(nombre, tope=300 if nombre == '14-mas' else None)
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
            raise SystemExit('No apareció: «Más herramientas»')
        shell('input', 'tap', str(punto[0]), str(punto[1]))
        print('tocó: abrir «Más herramientas»', punto, flush=True)
        time.sleep(3)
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
        # Se sube a lo más 500 px para que el borde de abajo no atraviese la mención de ayer; el grupo «Ayer» sigue a la vista.
        captura_ajustada('15b-avisos-todos', tope=500, interior=True)
    except SystemExit as e:
        print(e, flush=True)
if PARTE in ('todo', 'c'):
    # Pantallas de adentro abiertas directo con los extras del modo demo (DemoLaunch): ficha del evento, la conversación
    # del evento (con la OC citada) y el perfil de otra persona. Así no dependen de tocar botones que cambian de lugar.
    def abrir_demo(extra, valor, nombre, esperar, espera=8, modo='pie', tope=None, interior=False):
        """`pie`: scroll alineado a un hueco entre tarjetas; `tope`: igual pero sin subir más de `tope` px (lo que se ve primero, como
        el héroe del evento, no se esconde por alinear); `natural`: arriba del todo, solo se mide; `cabecera`: la conversación, sin la
        primera fila a medias."""
        shell('am', 'start', '-S', '-n', f'{APP}/.MainActivity', '--ez', 'arta_demo', 'true', '--es', extra, valor, check=False)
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
            captura_ajustada(nombre, alinear=(modo in ('pie', 'tope')), tope=tope if modo == 'tope' else None, interior=interior)


    # R8 (defecto 5): el evento sube lo mínimo (hasta 300 px, el héroe y «Lo siguiente» siguen a la vista) para que la última fila no
    # quede atravesada por la barra de gestos. Entre tarjetas no hay hueco en ese tramo (los formatos son una sola tarjeta larga): se
    # busca un corte entre dos filas de esa tarjeta (`interior`); si tampoco hay, queda arriba del todo con el corte natural.
    abrir_demo('arta_demo_event', 'cbf9b2784b0797342c1629b09', '16-evento', 'Resumen', modo='tope', tope=300, interior=True)
    al_final()
    captura_ajustada('17-evento-baja', alinear=False)
    # La conversación abre en lo más reciente. R8 (defecto 12): arriba flota la píldora del día de lo que se ve («Ayer») y, en una
    # segunda captura, se sube hasta el principio para ver el separador «Ayer» de verdad con los primeros mensajes de ayer.
    abrir_demo('arta_demo_channel', 'c65090e75d0dc02ce58fd8254', '18-conversacion', 'Escribe un mensaje', modo='natural')
    al_inicio()
    # La lista de la conversación termina donde empieza el campo de escribir (≈ 84 px arriba del centro de su texto): se baja a lo
    # más 300 px para que el último mensaje que se ve no quede cortado por el campo; «Ayer» y los primeros mensajes siguen a la vista.
    campo = buscar(por_texto('Escribe un mensaje'))
    captura_ajustada('18b-conversacion-ayer', tope=300, pie_fijo=(campo[1] - 84) if campo else None)
    abrir_demo('arta_demo_path', '/perfil/c56ea4d06e6e4b57237532cd4', '19-perfil', 'Lo que le toca', modo='natural')
    # R8 (defecto 3): al desplazar el perfil, la franja de la barra de estado tapa lo que sube; el nombre debe verse debajo de ella.
    # Se baja hasta donde el nombre queda completo bajo la franja (≈ 110 px de la parte alta) y de ahí, hasta 60 px menos, se busca
    # un hueco entre tarjetas para el borde de abajo.
    NOMBRE_PERFIL = 'Lucía Méndez Arriaga'
    punto_nombre = buscar(por_texto(NOMBRE_PERFIL))
    if punto_nombre:
        tope_perfil = max(0, punto_nombre[1] - 160)
        print('20-perfil-baja: el nombre está en y=%d; tope de scroll %d' % (punto_nombre[1], tope_perfil), flush=True)
        captura_ajustada('20-perfil-baja', tope=tope_perfil)
        nombre_final = buscar(por_texto(NOMBRE_PERFIL))
        if not nombre_final or nombre_final[1] < 100:
            print('AVISO: 20-perfil-baja no deja el nombre visible bajo la barra de estado', flush=True)
            CORTES.append('20-perfil-baja (nombre bajo la barra)')
    else:
        print('AVISO: no se encontró el nombre del perfil; 20-perfil-baja se toma al final', flush=True)
        al_final()
        captura_ajustada('20-perfil-baja', alinear=False)
    # (R8) Sin «20b-perfil-final»: al final del scroll el nombre queda cortado bajo la franja de la barra de estado y el contacto ya se ve
    # completo en 20-perfil-baja.
if CORTES:
    print('AVISO capturas con contenido cortado abajo:', ', '.join(CORTES), flush=True)
print('listo', SALIDA, flush=True)
