#!/usr/bin/env python3
"""
Capturas de la entrada y la cartelera en Android, para mirarlas antes de subir a la tienda.

Corre en el emulador de `android-capturas.yml`: sin cuenta ni contraseña, abre la app, entra a la
cartelera pública (datos reales de producción) y al detalle de un show.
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
    for node in pantalla().iter('node'):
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
# Hora de México, como el equipo y la web (el emulador arranca en UTC y las horas salían corridas).
# Zona donde ahora sea cerca de la 1 de la tarde: las capturas se ven de día aunque el flujo corra de noche (revisión
# 05-12-2026). El demo mueve sus fechas a «ahora». `Etc/GMT±N` va con el signo al revés (POSIX).
import datetime as _dt
_off = 13 - _dt.datetime.utcnow().hour
if _off > 14: _off -= 24
if _off < -12: _off += 24
ZONA = f'Etc/GMT-{_off}' if _off >= 0 else f'Etc/GMT+{-_off}'
shell('service', 'call', 'alarm', '3', 's16', ZONA, check=False)
shell('setprop', 'persist.sys.timezone', ZONA, check=False)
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
