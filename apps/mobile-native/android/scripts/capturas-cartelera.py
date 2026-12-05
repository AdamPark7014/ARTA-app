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
# Una captura de tienda no debe terminar con una tarjeta o una línea de texto partida por la barra de abajo. Se mide sobre
# la captura cruda (RGBA, sin PIL): una fila es «limpia» si el cuarto izquierdo y el derecho son de un solo color (el fondo
# entre tarjetas; el centro se ignora para no contar la píldora de gestos). El scroll se ajusta hasta que el borde de abajo
# cae en un hueco de esos.
HUECO_MIN = 20  # px: lo que debe medir el hueco que queda pegado al borde de abajo (un hueco entre tarjetas ≈ 31–42 px)
CORTES = []  # capturas que terminaron con contenido partido; se listan al final del log


def pixeles():
    """Captura cruda: (ancho, alto, bytes RGBA). El encabezado de `screencap` mide 12 o 16 bytes según la versión."""
    crudo = subprocess.run(['adb', 'exec-out', 'screencap'], check=True, capture_output=True).stdout
    ancho, alto = struct.unpack('<II', crudo[:8])
    return ancho, alto, crudo[len(crudo) - ancho * alto * 4:]


def fila_limpia(datos, ancho, y):
    base = y * ancho * 4
    cuarto = (ancho // 4) * 4
    izq = datos[base:base + cuarto]
    der = datos[base + ancho * 4 - cuarto:base + ancho * 4]
    n = cuarto // 4
    return izq == izq[:4] * n and der == izq[:4] * n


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


def tramos_limpios(datos, ancho, pie, minimo=12):
    """Rangos [a, b) de filas limpias, de arriba abajo, de al menos `minimo` px."""
    tramos, ini = [], None
    for y in range(pie):
        if fila_limpia(datos, ancho, y):
            if ini is None:
                ini = y
        elif ini is not None:
            if y - ini >= minimo:
                tramos.append((ini, y))
            ini = None
    if ini is not None and pie - ini >= minimo:
        tramos.append((ini, pie))
    return tramos


def analizar():
    ancho, alto, datos = pixeles()
    pie = pie_util(datos, ancho, alto)
    # Se descartan los huecos de la parte de arriba (barra de estado y encabezado): solo importa el borde de abajo.
    tramos = [t for t in tramos_limpios(datos, ancho, pie, minimo=3) if t[0] >= pie * 0.3]
    return pie, tramos


def pie_ya_limpio(pie, tramos):
    return any(b >= pie - 2 and b - a >= HUECO_MIN for a, b in tramos)


def deslizar(dy):
    """Mueve el contenido `dy` px (dy > 0: hacia arriba, como un dedo que sube). Un arrastre lento (≈ 125 px/s) para que
    casi no salga un fling; los primeros ~21 px los gasta el umbral de arrastre del toque. Lo que sobre o falte lo corrige
    la siguiente medición."""
    dist = min(abs(dy) + 21, 1850)
    y0 = 2000 if dy > 0 else 400
    y1 = y0 - dist if dy > 0 else y0 + dist
    shell('input', 'swipe', '540', str(y0), '540', str(y1), str(max(600, dist * 8)), check=False)
    time.sleep(1.5)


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


def alinear_pie(que, intentos=8):
    """Sube el scroll lo justo para que el borde de abajo caiga en un hueco entre tarjetas (nada partido). Si no lo logra
    deja la pantalla al principio, como estaba. Devuelve True si el pie quedó limpio."""
    subido = 0  # cuánto subió el contenido desde el principio (estimado): solo se baja si hay de dónde
    for i in range(intentos):
        pie, tramos = analizar()
        print(f'[{que}] ajuste {i}: pie {pie}, huecos {tramos[-4:]}', flush=True)
        if pie_ya_limpio(pie, tramos):
            return True
        tocando = [t for t in tramos if t[1] >= pie - 2]
        dentro = [t for t in tramos if t[1] < pie - 2 and t[1] - t[0] >= 12]
        if tocando:
            # Un hueco que asoma por el borde de abajo: basta subir un poco más para que se vea entero.
            a, b = tocando[-1]
            paso = max(HUECO_MIN - (b - a) + 8, 14)
        elif dentro:
            a, b = dentro[-1]
            falta_bajar = pie - 2 - b
            if subido >= falta_bajar:
                deslizar(-falta_bajar)
                subido -= falta_bajar
                continue
            # Se predice el siguiente hueco con la distancia entre los dos últimos y se sube hasta ahí.
            paso_tarjeta = (b - dentro[-2][1]) if len(dentro) > 1 else int(pie * 0.4)
            paso = max(b + paso_tarjeta - (pie - 2), 40)
        else:
            paso = int(pie * 0.25)
        paso = min(paso, int(pie * 0.8))
        deslizar(paso)
        subido += paso
    al_inicio()
    return False


def revisar_pie(nombre):
    """Aviso en el log si la captura quedó con contenido partido abajo (no tumba la corrida: se corrige y se vuelve a lanzar)."""
    try:
        pie, tramos = analizar()
    except Exception as e:  # una captura cruda fallida no debe tumbar el resto
        print('no se pudo medir el pie de', nombre, e, flush=True)
        return
    if pie_ya_limpio(pie, tramos):
        print(f'pie limpio: {nombre}', flush=True)
    else:
        CORTES.append(nombre)
        print(f'AVISO pie con contenido cortado: {nombre}', flush=True)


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
alinear_pie('02-cartelera')
captura('02-cartelera')
revisar_pie('02-cartelera')

# R7 (defecto 8): abajo de todo, con «Ya pasaron por aquí» y su última fila enteras.
al_final()
time.sleep(2)
captura('03-cartelera-baja')
revisar_pie('03-cartelera-baja')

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
shell('am', 'start', '-S', '-n', f'{APP}/.MainActivity', '--ez', 'arta_demo', 'true', '--es', 'arta_demo_tab', 'home', check=False)
for _ in range(60):
    if buscar(por_texto('Hola')):
        break
    time.sleep(1)
time.sleep(20)
alinear_pie('10-inicio')
captura('10-inicio')
revisar_pie('10-inicio')
al_inicio()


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
        if nombre == '14-mas':
            alinear_pie(nombre)
        captura(nombre)
        revisar_pie(nombre)
    except SystemExit as e:
        print(e, flush=True)
try:
    PESTANA = 'Inicio'
    tocar(pestana, 'pestaña Inicio', intentos=10)
    time.sleep(6)
    tocar(lambda n: n.get('content-desc', '').startswith('Avisos'), 'campana de avisos', intentos=10)
    time.sleep(14)
    captura('15-avisos')
except SystemExit as e:
    print(e, flush=True)
# Pantallas de adentro abiertas directo con los extras del modo demo (DemoLaunch): ficha del evento, la conversación
# del evento (con la OC citada) y el perfil de otra persona. Así no dependen de tocar botones que cambian de lugar.
def abrir_demo(extra, valor, nombre, espera=16, ajustar=False, al_fondo=False):
    shell('am', 'start', '-S', '-n', f'{APP}/.MainActivity', '--ez', 'arta_demo', 'true', '--es', extra, valor, check=False)
    time.sleep(espera)
    if ajustar:
        alinear_pie(nombre)
    if al_fondo:
        al_final()
    captura(nombre)
    revisar_pie(nombre)


abrir_demo('arta_demo_event', 'cbf9b2784b0797342c1629b09', '16-evento', ajustar=True)
al_final()
captura('17-evento-baja')
revisar_pie('17-evento-baja')
abrir_demo('arta_demo_channel', 'c65090e75d0dc02ce58fd8254', '18-conversacion')
abrir_demo('arta_demo_path', '/perfil/c56ea4d06e6e4b57237532cd4', '19-perfil', al_fondo=True)
if CORTES:
    print('AVISO capturas con contenido cortado abajo:', ', '.join(CORTES), flush=True)
print('listo', SALIDA, flush=True)
