#!/usr/bin/env python3
"""
Capturas de la entrada y la cartelera en Android, para mirarlas antes de subir a la tienda.

Corre en el emulador de `android-capturas.yml`: sin cuenta ni contraseña, abre la app, entra a la
cartelera pública (datos reales de producción) y al detalle de un show. Luego recorre la app con datos de muestra.

El emulador queda en America/Mexico_City con la hora a las 09:41 y la barra de estado en modo demo de SystemUI
(09:41, batería 100, sin avisos), para que las capturas se vean como la maqueta y no dependan de la hora del flujo.
"""
import os
import re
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
shell('settings', 'put', 'global', 'sysui_demo_allowed', '1', check=False)
for _orden, *_extras in (
    ('enter',),
    ('clock', '-e', 'hhmm', '0941'),
    ('battery', '-e', 'level', '100', '-e', 'plugged', 'false'),
    ('network', '-e', 'wifi', 'show', '-e', 'level', '4', '-e', 'mobile', 'hide'),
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
captura('02-cartelera')

shell('input', 'swipe', '540', '1700', '540', '500', '500')
time.sleep(4)
captura('03-cartelera-baja')

shell('input', 'swipe', '540', '500', '540', '1700', '500')
time.sleep(2)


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
captura('10-inicio')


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
        captura(nombre)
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
def abrir_demo(extra, valor, nombre, espera=16):
    shell('am', 'start', '-S', '-n', f'{APP}/.MainActivity', '--ez', 'arta_demo', 'true', '--es', extra, valor, check=False)
    time.sleep(espera)
    captura(nombre)


abrir_demo('arta_demo_event', 'cbf9b2784b0797342c1629b09', '16-evento')
shell('input', 'swipe', '540', '1700', '540', '700', '600', check=False)
time.sleep(4)
captura('17-evento-baja')
abrir_demo('arta_demo_channel', 'c65090e75d0dc02ce58fd8254', '18-conversacion')
abrir_demo('arta_demo_path', '/perfil/c56ea4d06e6e4b57237532cd4', '19-perfil')
print('listo', SALIDA, flush=True)
