'use client';

import { askConfirm } from '@/components/ui/AskDialog';
import { FormEvent, useEffect, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { Field } from '@/components/ui/Field';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { Modal } from '@/components/ui/Modal';
import { FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { fullDateTime, shortDateTime } from '@/lib/format';
import { api, userMessage } from '@/lib/api';
import { useUser } from '@/lib/user-context';

type Session = {
  id: string;
  deviceLabel?: string | null;
  userAgent?: string | null;
  ip?: string | null;
  createdAt: string;
  lastSeenAt: string;
};

type Setup = { secret: string; qrDataUrl: string; otpauth: string };

/** Fila de `GET /devices`: teléfonos y navegadores dados de alta para avisos push. */
type PushDevice = {
  id: string;
  platform: 'android' | 'ios' | 'web' | string;
  deviceName?: string | null;
  appVersion?: string | null;
  lastSeenAt: string;
};

type Part<T> = { status: 'loading' | 'ok' | 'error'; data: T; error: string };
type Note = { text: string; tone: 'success' | 'error' };

const PLATFORM_LABEL: Record<string, string> = { ios: 'iOS', android: 'Android', web: 'Web' };
const platformLabel = (p: string) => PLATFORM_LABEL[p] || p;

/** La API no marca cuál es la sesión de este navegador: la más reciente con el mismo navegador lo es. */
function currentSessionId(list: Session[]): string | null {
  if (typeof navigator === 'undefined') return null;
  const mine =
    list.find((s) => /esta sesi[oó]n/i.test(s.deviceLabel || '')) ||
    list.find((s) => s.userAgent && s.userAgent === navigator.userAgent);
  return mine?.id ?? null;
}

export default function SecurityPage() {
  const { user, refresh } = useUser();
  // Sesiones y dispositivos se cargan por separado: si uno falla, el otro sigue y nada se queda cargando.
  const [sessions, setSessions] = useState<Part<Session[]>>({ status: 'loading', data: [], error: '' });
  const [devices, setDevices] = useState<Part<PushDevice[]>>({ status: 'loading', data: [], error: '' });
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [password, setPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [disableOpen, setDisableOpen] = useState(false);
  const [busy, setBusy] = useState<'' | 'setup' | 'enable' | 'disable' | 'revoke' | 'all'>('');
  const [note, setNote] = useState<Note | null>(null);

  async function loadSessions() {
    try {
      const s = await api<Session[]>('/auth/sessions');
      setSessions({ status: 'ok', data: Array.isArray(s) ? s : [], error: '' });
    } catch (e) {
      setSessions((p) => ({ ...p, status: 'error', error: userMessage(e) }));
    }
  }

  async function loadDevices() {
    try {
      const d = await api<PushDevice[]>('/devices');
      setDevices({ status: 'ok', data: Array.isArray(d) ? d : [], error: '' });
    } catch (e) {
      setDevices((p) => ({ ...p, status: 'error', error: userMessage(e) }));
    }
  }

  useEffect(() => {
    void loadSessions();
    void loadDevices();
  }, []);

  async function startSetup() {
    setNote(null);
    setBusy('setup');
    try {
      setSetup(await api<Setup>('/auth/2fa/setup', { method: 'POST' }));
    } catch (e) {
      setNote({ text: userMessage(e, 'preparar la verificación'), tone: 'error' });
    } finally {
      setBusy('');
    }
  }

  async function enable(e: FormEvent) {
    e.preventDefault();
    const clean = code.replace(/\s/g, '');
    if (!/^\d{6}$/.test(clean)) {
      setCodeError('Escribe los 6 números que muestra tu app ahora.');
      return;
    }
    setCodeError('');
    setBusy('enable');
    try {
      await api('/auth/2fa/enable', { method: 'POST', body: JSON.stringify({ code: clean }) });
      setSetup(null);
      setCode('');
      await refresh();
      setNote({ text: 'Listo: la verificación en dos pasos quedó activa.', tone: 'success' });
    } catch (err) {
      setCodeError(
        (err as { status?: number }).status === 400 || (err as { status?: number }).status === 401
          ? 'El código no coincide. Escribe el que muestra tu app ahora.'
          : userMessage(err, 'activar la verificación'),
      );
    } finally {
      setBusy('');
    }
  }

  async function disable(e: FormEvent) {
    e.preventDefault();
    if (!password) {
      setPwError('Escribe tu contraseña para confirmar.');
      return;
    }
    setPwError('');
    setBusy('disable');
    try {
      await api('/auth/2fa/disable', { method: 'POST', body: JSON.stringify({ password }) });
      setPassword('');
      setDisableOpen(false);
      await refresh();
      setNote({ text: 'Desactivaste la verificación en dos pasos. Ahora solo te pedimos la contraseña.', tone: 'success' });
    } catch (err) {
      setPwError(
        (err as { status?: number }).status === 400 || (err as { status?: number }).status === 401
          ? 'La contraseña no coincide. Vuelve a escribirla.'
          : userMessage(err, 'desactivar la verificación'),
      );
    } finally {
      setBusy('');
    }
  }

  async function revoke(s: Session) {
    const name = s.deviceLabel || 'este dispositivo';
    if (!(await askConfirm({ title: `¿Cerrar la sesión de ${name}?`, body: 'Tendrá que volver a entrar con tu contraseña.', confirmLabel: 'Cerrar sesión', danger: true })))
      return;
    setBusy('revoke');
    try {
      await api(`/auth/sessions/${s.id}/revoke`, { method: 'POST' });
      setNote({ text: `Cerramos la sesión de ${name}.`, tone: 'success' });
      await loadSessions();
    } catch (e) {
      setNote({ text: userMessage(e, 'cerrar la sesión'), tone: 'error' });
    } finally {
      setBusy('');
    }
  }

  async function revokeAll() {
    if (
      !(await askConfirm({
        title: '¿Cerrar todas las sesiones?',
        body: 'Se cierran en todos tus dispositivos, también en este. Tendrás que volver a entrar.',
        confirmLabel: 'Cerrar todas las sesiones',
        danger: true,
      }))
    ) {
      return;
    }
    setBusy('all');
    try {
      await api('/auth/sessions/revoke-all', { method: 'POST' });
      window.location.href = '/login';
    } catch (e) {
      setNote({ text: userMessage(e, 'cerrar las sesiones'), tone: 'error' });
      setBusy('');
    }
  }

  const on = !!user?.totpEnabled;
  const current = currentSessionId(sessions.data);

  return (
    <AppShell title="Seguridad">
      <div className="stack page-workspace eq-account">
        <PageHeader title="Seguridad" description="Cómo entras a tu cuenta y dónde la tienes abierta." />

        {note ? (
          <FlashMessage variant={note.tone} onDismiss={() => setNote(null)}>
            {note.text}
          </FlashMessage>
        ) : null}

        <div className="eq-grid">
          <div className="eq-grid__side">
            {/* El dato que manda: si la cuenta pide el segundo paso. Un solo mosaico de tinta. */}
            <section className="eq-ink" aria-labelledby="sec-2fa">
              <p className="eq-ink__label" id="sec-2fa">
                Verificación en dos pasos
              </p>
              <p className="eq-ink__value">{user ? (on ? 'Activa' : 'Inactiva') : '—'}</p>
              <p className="eq-ink__sub">
                {on
                  ? 'Al entrar te pedimos tu contraseña y un código de tu app autenticadora.'
                  : 'Hoy basta con tu contraseña. Con un código de tu app, nadie entra aunque la sepa.'}
              </p>
              {user ? (
                <div className="eq-ink__act">
                  {on ? (
                    <button className="btn-quiet" type="button" onClick={() => setDisableOpen(true)}>
                      Desactivar
                    </button>
                  ) : !setup ? (
                    <button className="btn" type="button" onClick={() => void startSetup()} disabled={busy === 'setup'} aria-busy={busy === 'setup' || undefined}>
                      {busy === 'setup' ? 'Preparando…' : 'Activar'}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </section>

            {setup && !on ? (
              <section className="eq-card" aria-labelledby="sec-setup">
                <header className="eq-card__head">
                  <h2 className="eq-card__title" id="sec-setup">
                    Escanea el código
                  </h2>
                  <p className="eq-card__desc">Ábrelo con Google Authenticator, 1Password o una app similar y escribe el código que te muestre.</p>
                </header>
                <form className="eq-setup" onSubmit={enable} noValidate>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={setup.qrDataUrl} alt="Código QR para la verificación en dos pasos" width={168} height={168} />
                  <p className="eq-setup__key">
                    ¿No puedes escanear? Escribe esta clave: <code>{setup.secret}</code>
                  </p>
                  <Field label="Código de 6 números" error={codeError}>
                    <input
                      className="field"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="000000"
                      maxLength={7}
                    />
                  </Field>
                  <div className="eq-card__foot">
                    <button className="btn ghost" type="button" onClick={() => setSetup(null)} disabled={busy === 'enable'}>
                      Cancelar
                    </button>
                    <button className="btn" type="submit" disabled={busy === 'enable'} aria-busy={busy === 'enable' || undefined}>
                      {busy === 'enable' ? 'Activando…' : 'Activar'}
                    </button>
                  </div>
                </form>
              </section>
            ) : null}

            <section className="eq-card" aria-labelledby="sec-devices">
              <header className="eq-card__head">
                <h2 className="eq-card__title" id="sec-devices">
                  Dónde te llegan los avisos
                </h2>
                <p className="eq-card__desc">Se agregan al abrir la app o activar los avisos del navegador.</p>
              </header>
              {devices.status === 'loading' ? (
                <Skeleton shape="list" count={2} label="Cargando dispositivos" />
              ) : devices.status === 'error' ? (
                <ErrorState compact title="No pudimos leer tus dispositivos" detail={devices.error} onRetry={loadDevices} />
              ) : !devices.data.length ? (
                <EmptyLite icon="✦" title="Aún no te llegan avisos" text="Abre la app en tu teléfono o activa los avisos en Configuración." />
              ) : (
                <ul className="eq-list" aria-label="Dispositivos que reciben avisos">
                  {devices.data.map((d) => (
                    <li key={d.id} className="eq-item">
                      <span className="eq-item__icon" aria-hidden>
                        <DeviceIcon label={d.platform === 'web' ? 'navegador' : 'móvil'} />
                      </span>
                      <span className="eq-item__main">
                        <span className="eq-item__title">{d.deviceName || `Dispositivo ${platformLabel(d.platform)}`}</span>
                        <span className="eq-item__meta">
                          {platformLabel(d.platform)}
                          {d.appVersion ? ` · app v${d.appVersion}` : ''} ·{' '}
                          <time dateTime={d.lastSeenAt} title={fullDateTime(d.lastSeenAt)}>
                            visto {shortDateTime(d.lastSeenAt)}
                          </time>
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="eq-card eq-grid__main" aria-labelledby="sec-sessions">
            <header className="eq-card__head eq-card__head--row">
              <div>
                <h2 className="eq-card__title" id="sec-sessions">
                  Sesiones abiertas
                  {sessions.status === 'ok' ? <span className="eq-card__count">{sessions.data.length}</span> : null}
                </h2>
                <p className="eq-card__desc">Si no reconoces alguna, ciérrala y cambia tu contraseña.</p>
              </div>
              {sessions.status === 'ok' && sessions.data.length > 1 ? (
                <button className="btn ghost" type="button" onClick={() => void revokeAll()} disabled={!!busy} aria-busy={busy === 'all' || undefined}>
                  {busy === 'all' ? 'Cerrando…' : 'Cerrar todas las sesiones'}
                </button>
              ) : null}
            </header>
            {sessions.status === 'loading' ? (
              <Skeleton shape="list" count={4} label="Cargando sesiones" />
            ) : sessions.status === 'error' ? (
              <ErrorState compact title="No pudimos leer tus sesiones" detail={sessions.error} onRetry={loadSessions} />
            ) : !sessions.data.length ? (
              <EmptyLite icon="✓" title="No hay otras sesiones abiertas" text="Solo tienes abierta la cuenta en este navegador." />
            ) : (
              <ul className="eq-list" aria-label="Sesiones abiertas">
                {sessions.data.map((s) => (
                  <li key={s.id} className="eq-item">
                    <span className="eq-item__icon" aria-hidden>
                      <DeviceIcon label={s.deviceLabel} />
                    </span>
                    <span className="eq-item__main">
                      <span className="eq-item__title">{(s.deviceLabel || '').replace(/\s*[—-]\s*esta sesi[oó]n\s*$/i, '') || 'Dispositivo sin nombre'}</span>
                      <span className="eq-item__meta">
                        {s.ip ? `${s.ip} · ` : ''}
                        <time dateTime={s.lastSeenAt} title={fullDateTime(s.lastSeenAt)}>
                          último uso {shortDateTime(s.lastSeenAt)}
                        </time>
                      </span>
                    </span>
                    {s.id === current ? (
                      <span className="eq-item__tag">Esta sesión</span>
                    ) : (
                      <button className="btn-quiet" type="button" disabled={!!busy} onClick={() => void revoke(s)}>
                        Cerrar sesión
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <Modal
          open={disableOpen}
          title="¿Desactivar la verificación en dos pasos?"
          description="Solo te pediremos la contraseña para entrar. Confírmala para seguir."
          onClose={() => {
            setDisableOpen(false);
            setPassword('');
            setPwError('');
          }}
          busy={busy === 'disable'}
          size="sm"
          footer={
            <>
              <button className="btn ghost" type="button" onClick={() => setDisableOpen(false)} disabled={busy === 'disable'}>
                Cancelar
              </button>
              <button className="btn btn-danger" type="submit" form="sec-disable" disabled={busy === 'disable'} aria-busy={busy === 'disable' || undefined}>
                {busy === 'disable' ? 'Desactivando…' : 'Desactivar'}
              </button>
            </>
          }
        >
          <form id="sec-disable" onSubmit={disable} noValidate>
            <Field label="Tu contraseña" error={pwError}>
              <input className="field" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </Field>
          </form>
        </Modal>
      </div>
    </AppShell>
  );
}

/** Teléfono para las apps y los navegadores de móvil; laptop para lo demás. */
function DeviceIcon({ label }: { label?: string | null }) {
  const phone = /iphone|android|ipad|app arta|móvil|movil/i.test(label || '');
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      {phone ? (
        <path
          d="M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3zM11 18h2"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M5 6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5V15H5V6.5zM3 18h18"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
