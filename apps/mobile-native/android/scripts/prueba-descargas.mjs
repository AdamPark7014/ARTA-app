#!/usr/bin/env node
/**
 * Descargas de PDF dentro de la app de Android, de punta a punta (07-12-2026).
 *
 * Adam: «le puse descargar pdf y no se descargó… checa que todo eso ya quede
 * perfecto en las aplicaciones». Corre en el emulador de
 * `.github/workflows/apps-descargas.yml`, con el API y la web de verdad en el
 * runner (`adb reverse` 3100 → la app ve `http://localhost:3100`). Entra con la
 * cuenta de prueba, abre la vista web de la app y toca los botones como una
 * persona (Playwright se conecta a la vista web por su depurador, que solo
 * existe en el build debug). Cuenta como bajado solo si el PDF llegó a la
 * carpeta de la app y empieza con `%PDF-`.
 *
 *   1. OC › «Descargar PDF» (el PDF se arma en el navegador: el caso de Adam).
 *   2. Evento › Órdenes › «⋯» › «Descargar PDF» (el PDF lo arma el servidor).
 *
 * Uso: node prueba-descargas.mjs <apk> <carpeta-salida>
 * Entorno: E2E_EMAIL, E2E_PASSWORD, PO_ID, EVENT_ID, PO_VENDOR.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const PKG = 'com.artaproducciones.ops';
const [apk, out] = process.argv.slice(2);
const { E2E_EMAIL, E2E_PASSWORD, PO_ID, EVENT_ID, PO_VENDOR } = process.env;
mkdirSync(out, { recursive: true });

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const sh = (cmd) => adb('shell', cmd);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fallas = [];

/** Toques nativos con `uiautomator dump` + `input tap` (el driver de Playwright falla con este uiautomator). */
let ultimoVolcado = '';
function nodos() {
  sh('rm -f /sdcard/ui.xml');
  ultimoVolcado = sh('uiautomator dump /sdcard/ui.xml 2>&1 || true').trim();
  const xml = sh('cat /sdcard/ui.xml 2>/dev/null || true');
  return [...xml.matchAll(/<node [^>]*>/g)].map((m) => {
    const attr = (k) => (m[0].match(new RegExp(` ${k}="([^"]*)"`)) || [])[1] || '';
    const b = attr('bounds').match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    return { text: attr('text'), desc: attr('content-desc'), cls: attr('class'), x: b ? (+b[1] + +b[3]) / 2 : 0, y: b ? (+b[2] + +b[4]) / 2 : 0 };
  });
}

async function esperarNodo(prueba, que, ms = 90_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const todos = nodos();
    // En un runner lento el emulador avisa «Pixel Launcher isn't responding» y tapa la app: «Wait» y se sigue.
    const esperarBoton = todos.some((n) => /isn't responding|no responde/.test(n.text)) && todos.find((n) => ['Wait', 'Esperar'].includes(n.text));
    if (esperarBoton) {
      sh(`input tap ${Math.round(esperarBoton.x)} ${Math.round(esperarBoton.y)}`);
      console.log('cerró un aviso de «no responde»');
      await sleep(2000);
      continue;
    }
    const n = todos.find(prueba);
    if (n) return n;
    await sleep(1000);
  }
  const vistos = nodos().map((n) => n.text || n.desc).filter(Boolean);
  writeFileSync(join(out, `error-${que.replace(/\W+/g, '-')}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 }));
  throw new Error(`No apareció: ${que}. uiautomator: «${ultimoVolcado}». En pantalla: ${JSON.stringify(vistos.slice(0, 40))}`);
}

async function tocarNodo(prueba, que) {
  const n = await esperarNodo(prueba, que);
  sh(`input tap ${Math.round(n.x)} ${Math.round(n.y)}`);
  console.log('tocó:', que, n.x, n.y);
}

const conTexto = (t) => (n) => n.text === t || n.desc === t;
const contiene = (t) => (n) => n.text.includes(t) || n.desc.includes(t);
const escribir = (t) => sh(`input text '${t.replace(/'/g, `'\\''`).replace(/ /g, '%s')}'`);

function notice(title, text) {
  console.log(`::notice title=${title}::${text.replace(/\n/g, ' ')}`);
}

async function shot(device, name) {
  const file = join(out, `${name}.png`);
  writeFileSync(file, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 }));
  console.log('captura:', file);
}

/** PDF en la carpeta de la app: [{ nombre, bytes, cabecera }]. */
function pdfsBajados() {
  const list = sh(`run-as ${PKG} ls cache/chat-files 2>/dev/null || true`)
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s.toLowerCase().endsWith('.pdf'));
  return list.map((nombre) => {
    const q = `'cache/chat-files/${nombre.replace(/'/g, `'\\''`)}'`;
    const bytes = Number(sh(`run-as ${PKG} stat -c %s ${q}`).trim());
    const cabecera = sh(`run-as ${PKG} head -c 5 ${q}`);
    return { nombre, bytes, cabecera };
  });
}

function limpiarBajados() {
  sh(`run-as ${PKG} rm -rf cache/chat-files || true`);
}

async function esperarPdf(antes, ms = 45_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const nuevos = pdfsBajados().filter((f) => !antes.includes(f.nombre) && f.bytes > 0);
    if (nuevos.length) return nuevos[0];
    await sleep(1000);
  }
  return null;
}

/** La app abre el PDF con el visor del sistema (o avisa que no hay uno, en un emulador pelón). */
function intentoDeAbrir(desde) {
  const log = adb('logcat', '-d', '-T', desde, '-v', 'brief');
  const vista = /act=android\.intent\.action\.VIEW[^}]*typ=application\/pdf/.test(log) || /START u0 \{[^}]*application\/pdf/.test(log);
  const sinVisor = log.includes('ActivityNotFoundException') && log.includes('application/pdf');
  return vista ? 'abrió el visor de PDF del sistema' : sinVisor ? 'pidió el visor; este emulador no trae uno' : 'sin rastro en logcat';
}

const logcatAhora = () => sh('date "+%m-%d %H:%M:%S.000"').trim();

/**
 * La vista web de la app por su depurador (solo build debug): `adb forward` al socket
 * `webview_devtools_remote_<pid>` y Playwright por CDP. Sin el driver de Playwright para Android.
 */
let navegador = null;
async function vistaWeb(device, contiene) {
  const t0 = Date.now();
  let ultimo = '';
  while (Date.now() - t0 < 60_000) {
    try {
      if (!navegador || !navegador.isConnected()) {
        const pid = sh(`pidof ${PKG} || true`).trim().split(/\s+/)[0];
        if (!pid) throw new Error('la app no está corriendo');
        const sockets = sh('cat /proc/net/unix | grep -a devtools_remote || true');
        const m = sockets.match(new RegExp(`@(webview_devtools_remote_${pid})\\b`));
        if (!m) throw new Error(`sin depurador de la vista web (pid ${pid})`);
        adb('forward', 'tcp:9333', `localabstract:${m[1]}`);
        navegador = await chromium.connectOverCDP('http://127.0.0.1:9333', { timeout: 10_000 });
      }
      const pages = navegador.contexts().flatMap((c) => c.pages());
      ultimo = `páginas: ${pages.map((p) => p.url()).join(', ')}`;
      const page = pages.find((p) => p.url().includes(contiene));
      if (page) return page;
    } catch (e) {
      ultimo = String(e?.message || e).slice(0, 300);
      if (navegador) await navegador.close().catch(() => {});
      navegador = null;
    }
    await sleep(1500);
  }
  writeFileSync(join(out, `error-vista-web.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 }));
  const vistas = sh(`pidof ${PKG} || true`).trim() || 'app sin proceso';
  const enPantalla = nodos().map((n) => n.text || n.desc).filter(Boolean).slice(0, 40);
  const sockets = sh('cat /proc/net/unix | grep -a devtools_remote || true').trim();
  const todo = adb('logcat', '-d', '-b', 'all', '-v', 'brief');
  const fallo = todo
    .split('\n')
    .filter((l) => !/aware_available|SemanticLocation|AppsFilter|libcore\.io/.test(l))
    .filter((l) => /artaproducciones|chromium|cr_|[Rr]ender|crash|signal|tombstone|DEBUG|has died|Killing|lowmemorykiller|ActivityManager|ActivityTaskManager|WindowManager|FATAL|ANR/.test(l))
    .slice(-150)
    .join('\n');
  console.log('── logcat (fallas)\n' + fallo.split('\n').slice(-150).join('\n'));
  throw new Error(`La vista web no llegó a ${contiene}. Último: ${ultimo}. Vistas: ${vistas}. Sockets: ${sockets}. En pantalla: ${JSON.stringify(enPantalla)}`);
}

async function caso(device, nombre, abrir, tocar, debeQuedarEn) {
  console.log(`\n── ${nombre}`);
  limpiarBajados();
  const desde = logcatAhora();
  const page = await abrir();
  await shot(device, `${nombre}-antes`);
  await tocar(page);
  const pdf = await esperarPdf([]);
  await sleep(2500);
  await shot(device, `${nombre}-despues`);
  const url = page.isClosed() ? '(cerrada)' : page.url();
  const ok = Boolean(pdf && pdf.cabecera.startsWith('%PDF-'));
  const enSuLugar = url.includes(debeQuedarEn);
  const visor = intentoDeAbrir(desde);
  const texto = ok
    ? `bajó ${pdf.nombre} (${pdf.bytes} bytes, empieza con %PDF-); ${visor}; la vista web sigue en ${url}`
    : `NO bajó el PDF (${pdf ? `${pdf.nombre}: cabecera «${pdf.cabecera}»` : 'nada en la carpeta de la app'}); vista web en ${url}`;
  console.log(texto);
  notice(`Android · ${nombre}`, texto);
  if (!ok) fallas.push(`${nombre}: no bajó el PDF`);
  if (!enSuLugar) fallas.push(`${nombre}: la página se fue a ${url}`);
}

async function main() {
  const device = null; // todo por adb: el driver de Playwright para Android fallaba con este uiautomator
  console.log('dispositivo:', adb('devices').trim());
  adb('install', '-r', '-g', apk);
  for (const p of ['android.permission.POST_NOTIFICATIONS']) sh(`pm grant ${PKG} ${p} || true`);
  adb('reverse', 'tcp:3100', 'tcp:3100');
  adb('logcat', '-c');

  sh(`am start -W -n ${PKG}/.MainActivity`);
  // Entrada: correo, contraseña, «Entrar».
  await esperarNodo(contiene('Correo'), 'la entrada');
  await shot(device, '00-entrada');
  // Los dos campos de texto de la entrada, en orden: correo y contraseña.
  await esperarNodo(contiene('Contraseña'), 'el campo de contraseña');
  let campos = [];
  for (let i = 0; i < 30 && campos.length < 2; i += 1) {
    campos = nodos().filter((n) => n.cls.includes('EditText'));
    if (campos.length < 2) await sleep(1000);
  }
  console.log('campos:', JSON.stringify(campos));
  if (campos.length < 2) throw new Error('La entrada no trae los dos campos');
  sh(`input tap ${Math.round(campos[0].x)} ${Math.round(campos[0].y)}`);
  await sleep(500);
  escribir(E2E_EMAIL);
  // El teclado mueve la pantalla: se cierra y se vuelve a ubicar el campo de contraseña antes de tocarlo.
  sh('input keyevent 111');
  await sleep(800);
  const clave = nodos().filter((n) => n.cls.includes('EditText'))[1];
  sh(`input tap ${Math.round(clave.x)} ${Math.round(clave.y)}`);
  await sleep(800);
  escribir(E2E_PASSWORD);
  sh('input keyevent 111'); // cierra el teclado (ESC) para que «Entrar» quede a la vista
  await sleep(800);
  await tocarNodo(conTexto('Entrar'), 'Entrar');
  await esperarNodo(conTexto('Inicio'), 'Inicio');
  await sleep(3000);
  await shot(device, '01-inicio');

  await caso(
    device,
    '1-oc-detalle',
    async () => {
      // Como una persona: Inicio › Órdenes › la orden.
      // Los accesos van debajo de «Te toca a ti»: se baja hasta verlos.
      const esOrdenes = (n) => n.text === 'Órdenes' || n.text === 'Órdenes de compra' || n.desc.startsWith('Órdenes');
      for (let i = 0; i < 8 && !nodos().some(esOrdenes); i += 1) {
        sh('input swipe 540 1700 540 700 400');
        await sleep(1200);
      }
      await tocarNodo(esOrdenes, 'Órdenes en Inicio');
      const lista = await vistaWeb(device, '/purchase-orders');
      await lista.getByText(PO_VENDOR, { exact: true }).first().click();
      await lista.waitForURL(/\/purchase-orders\/[^/?]+/, { timeout: 30_000 });
      const page = lista;
      await page.getByRole('button', { name: 'Descargar PDF' }).waitFor({ timeout: 60_000 });
      return page;
    },
    (page) => page.getByRole('button', { name: 'Descargar PDF' }).click(),
    '/purchase-orders/',
  );

  // Si el sistema abrió un visor de PDF encima, se vuelve a la app.
  if (!sh('dumpsys activity activities | grep -m1 mResumedActivity || true').includes(PKG)) sh('input keyevent 4');
  await sleep(1500);

  await caso(
    device,
    '2-evento-ordenes',
    async () => {
      // Como una persona: desde la OC, «Editar en el evento» (la vista web sigue siendo la misma).
      const oc = await vistaWeb(device, '/purchase-orders/');
      await oc.getByRole('link', { name: /(Editar|Ver) en el evento/ }).click();
      const page = await vistaWeb(device, '/events/');
      await page.getByRole('button', { name: `Más acciones de la orden de ${PO_VENDOR}` }).first().waitFor({ timeout: 60_000 });
      return page;
    },
    async (page) => {
      await page.getByRole('button', { name: `Más acciones de la orden de ${PO_VENDOR}` }).first().click();
      await page.getByRole('menuitem', { name: 'Descargar PDF' }).click();
    },
    '/events/',
  );

  if (navegador) await navegador.close().catch(() => {});
  if (fallas.length) {
    console.log(`::error title=Descargas en Android::${fallas.join(' · ')}`);
    process.exit(1);
  }
  notice('Descargas en Android', 'Los dos PDF bajaron dentro de la app.');
}

main().catch((e) => {
  console.log(`::error title=Descargas en Android::${String(e?.stack || e).replace(/\n/g, ' ')}`);
  process.exit(1);
});
