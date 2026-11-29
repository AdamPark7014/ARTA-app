'use client';

import { useEffect } from 'react';
import { PANEL_THEME_SCRIPT } from '@/lib/entity-theme';
import { reportClientError } from '@/lib/report-error';

/**
 * Falla de la aplicación entera: reemplaza el layout raíz, así que no hay hojas de estilo ni letra
 * del panel. Lleva su propio estilo en línea (mismo mosaico: fondo cálido o carbón según la entidad,
 * tarjeta de 24 px, una acción rellena) y no pide nada a terceros.
 */
const CSS = `
:root{--bg:#efeeea;--card:#fff;--text:#0c0c0d;--muted:#55555c;--btn:#0c0c0d;--btn-fg:#fff;--line:rgba(12,12,13,.16)}
[data-entity='EXPLANADA']{--bg:#08080a;--card:#111114;--text:#f2f2f4;--muted:#a1a1aa;--btn:#f2f2f4;--btn-fg:#0a0a0b;--line:rgba(255,255,255,.18)}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:16px;background:var(--bg);color:var(--text);
font-family:"Inter Tight","Inter",system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
.ge{width:min(480px,100%);padding:40px;border-radius:24px;background:var(--card)}
.ge__brand{margin:0 0 24px;font-size:20px;font-weight:600;letter-spacing:-.02em}
.ge h1{margin:0 0 8px;font-size:28px;font-weight:600;line-height:32px;letter-spacing:-.03em}
.ge p{margin:0;color:var(--muted);font-size:16px;line-height:24px}
.ge__actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:24px}
.ge__btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 20px;border:0;border-radius:999px;
background:var(--btn);color:var(--btn-fg);font:inherit;font-size:14px;font-weight:600;cursor:pointer;text-decoration:none}
.ge__link{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;color:var(--text);font-size:14px;font-weight:500;text-decoration:none}
.ge__link:hover{text-decoration:underline}
.ge__ref{margin-top:24px!important;font-size:12px!important;line-height:16px!important}
:focus-visible{outline:2px solid var(--text);outline-offset:2px}
@media (max-width:768px){.ge{padding:24px;border-radius:20px}.ge h1{font-size:24px;line-height:28px}}
`;

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error, { digest: error.digest, surface: 'app-error' });
  }, [error]);

  return (
    <html lang="es-MX">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>No pudimos abrir el panel</title>
        <script dangerouslySetInnerHTML={{ __html: PANEL_THEME_SCRIPT }} />
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
      </head>
      <body>
        <main className="ge">
          <p className="ge__brand">Panel de Arta y el Auditorio</p>
          <h1>No pudimos abrir el panel</h1>
          <p>Vuelve a intentarlo en un momento. Si sigue igual, recarga la página o entra de nuevo.</p>
          <div className="ge__actions">
            <button type="button" className="ge__btn" onClick={reset}>
              Reintentar
            </button>
            <a className="ge__link" href="/login">
              Entrar de nuevo
            </a>
          </div>
          {error.digest ? <p className="ge__ref">Referencia para soporte: {error.digest}</p> : null}
        </main>
      </body>
    </html>
  );
}
