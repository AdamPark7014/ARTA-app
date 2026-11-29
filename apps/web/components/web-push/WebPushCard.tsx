'use client';

import { useEffect, useState } from 'react';
import { disableWebPush, enableWebPush, getWebPushStatus, type WebPushStatus } from '@/lib/web-push';
import { userMessage } from '@/lib/api';

const STATUS_TEXT: Record<Exclude<WebPushStatus, 'hidden'>, string> = {
  enabled: 'Activados: te llegan aunque cierres la pestaña.',
  disabled: 'Apagados en este navegador.',
  denied: 'El navegador los bloqueó. Permítelos desde el candado junto a la dirección y vuelve aquí.',
  unsupported: 'Este navegador no puede recibir avisos.',
  'needs-install':
    'En iPhone o iPad: toca Compartir, luego «Agregar a pantalla de inicio», abre ARTA desde ese ícono y actívalos ahí.',
};

/** Avisos push en este navegador (no aparece en la app nativa). */
export function WebPushCard() {
  const [status, setStatus] = useState<WebPushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getWebPushStatus()
      .then(setStatus)
      .catch(() => setStatus('unsupported'));
  }, []);

  if (!status || status === 'hidden') return null;

  async function run(action: () => Promise<WebPushStatus>, verb: string) {
    setBusy(true);
    setError(null);
    try {
      setStatus(await action());
    } catch (e) {
      setError(userMessage(e, verb));
      setStatus(await getWebPushStatus().catch(() => 'unsupported' as const));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="eq-card" aria-labelledby="webpush-title">
      <header className="eq-card__head eq-card__head--row">
        <div>
          <h2 className="eq-card__title" id="webpush-title">
            Avisos en este navegador
          </h2>
          <p className="eq-card__desc">
            <span className={`eq-dot ${status === 'enabled' ? 'is-on' : ''}`} aria-hidden />
            {STATUS_TEXT[status]}
          </p>
        </div>
        {status === 'enabled' ? (
          <button type="button" className="btn ghost" disabled={busy} aria-busy={busy || undefined} onClick={() => run(disableWebPush, 'apagar los avisos')}>
            {busy ? 'Apagando…' : 'Apagar'}
          </button>
        ) : status === 'disabled' ? (
          <button type="button" className="btn ghost" disabled={busy} aria-busy={busy || undefined} onClick={() => run(enableWebPush, 'activar los avisos')}>
            {busy ? 'Activando…' : 'Activar'}
          </button>
        ) : null}
      </header>
      {error ? (
        <p className="eq-form__error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
