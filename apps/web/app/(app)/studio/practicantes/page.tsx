'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { askConfirm } from '@/components/ui/AskDialog';
import { NoAccess } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { Modal } from '@/components/ui/Modal';
import { FieldCheck, FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { Menu as TaskMenu, type MenuItem as TaskMenuItem } from '@/components/ui/Menu';
import { userHasPermission } from '@/lib/access-matrix';
import { api, userMessage } from '@/lib/api';
import { useUser } from '@/lib/user-context';

type Profile = {
  id: string;
  email: string;
  fullName: string;
  active: boolean;
  accessExpiresAt?: string | null;
  accessLabel?: string | null;
  createdAt: string;
  canPublish: boolean;
  lastSeenAt?: string | null;
  expired: boolean;
};

/** Lo que dura una temporada si nadie dice otra cosa. */
const SEASON_DAYS = 90;

function isoDay(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function daysFromNow(days: number) {
  return isoDay(new Date(Date.now() + days * 86_400_000));
}

function dayLabel(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).replace('.', '');
}

/** Hasta el final del día que se eligió. */
function endOfDay(day: string) {
  return new Date(`${day}T23:59:59`).toISOString();
}

const emptyForm = () => ({ fullName: '', email: '', label: '', expiresAt: daysFromNow(SEASON_DAYS), canPublish: true });

/** Estado solo cuando no es lo normal; el rojo es solo para lo vencido. */
function stateOf(p: Profile): { label: string; tone: string } | null {
  if (!p.active) return { label: 'Desactivado', tone: 'quiet' };
  if (p.expired) return { label: 'Venció', tone: 'danger' };
  return null;
}

/**
 * Perfiles de practicante por temporada: se generan desde Studio, vencen solos y se renuevan. Editan
 * el sitio y suben testigos de publicidad; nada más del sistema. La contraseña se ve una sola vez.
 */
export default function PracticantesPage() {
  const { user } = useUser();
  const allowed = userHasPermission(user?.roleKey || '', user?.permissions || [], ['practicantes.manage', 'everything']);
  const [rows, setRows] = useState<Profile[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; variant: 'success' | 'error' } | null>(null);
  /** Acceso recién generado: se enseña una vez y no se vuelve a poder leer. */
  const [access, setAccess] = useState<{ name: string; email: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [renewing, setRenewing] = useState<Profile | null>(null);
  const [renewDay, setRenewDay] = useState('');

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setRows(await api<Profile[]>('/practicantes'));
    } catch (e) {
      setLoadError(userMessage(e));
    }
  }, []);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  function openAdd() {
    setForm(emptyForm());
    setFormError('');
    setAccess(null);
    setAdding(true);
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (form.fullName.trim().length < 2) {
      setFormError('Escribe su nombre (mínimo 2 letras).');
      return;
    }
    if (!form.expiresAt) {
      setFormError('Elige hasta qué día tiene acceso.');
      return;
    }
    setFormError('');
    setBusy(true);
    try {
      const created = await api<Profile & { password: string }>('/practicantes', {
        method: 'POST',
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          ...(form.email.trim() ? { email: form.email.trim() } : {}),
          ...(form.label.trim() ? { label: form.label.trim() } : {}),
          expiresAt: endOfDay(form.expiresAt),
          canPublish: form.canPublish,
        }),
      });
      setAccess({ name: created.fullName, email: created.email, password: created.password });
      setCopied(false);
      setForm(emptyForm());
      await load();
    } catch (err) {
      setFormError(userMessage(err, 'generar el perfil'));
    } finally {
      setBusy(false);
    }
  }

  async function patch(p: Profile, body: Record<string, unknown>, done: string, action: string) {
    try {
      await api(`/practicantes/${p.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      setMsg({ text: done, variant: 'success' });
      await load();
      return true;
    } catch (err) {
      setMsg({ text: userMessage(err, action), variant: 'error' });
      return false;
    }
  }

  function openRenew(p: Profile) {
    setRenewDay(daysFromNow(SEASON_DAYS));
    setRenewing(p);
  }

  async function renew(e: FormEvent) {
    e.preventDefault();
    if (!renewing || !renewDay) return;
    setBusy(true);
    const ok = await patch(
      renewing,
      { expiresAt: endOfDay(renewDay), active: true },
      `Acceso de ${renewing.fullName} renovado hasta el ${dayLabel(endOfDay(renewDay))}.`,
      'renovar el acceso',
    );
    setBusy(false);
    if (ok) setRenewing(null);
  }

  async function toggleActive(p: Profile) {
    if (p.active) {
      const ok = await askConfirm({
        title: `¿Desactivar a ${p.fullName}?`,
        body: 'Se cierra su sesión y deja de entrar. Lo que subió se queda.',
        confirmLabel: 'Desactivar',
        danger: true,
      });
      if (!ok) return;
    }
    await patch(p, { active: !p.active }, p.active ? `${p.fullName} ya no puede entrar.` : `${p.fullName} puede entrar otra vez.`, p.active ? 'desactivar' : 'activar');
  }

  async function newPassword(p: Profile) {
    const ok = await askConfirm({
      title: `¿Nueva contraseña para ${p.fullName}?`,
      body: 'La anterior deja de servir y se cierra su sesión.',
      confirmLabel: 'Generar contraseña',
    });
    if (!ok) return;
    try {
      const { password } = await api<{ password: string }>(`/practicantes/${p.id}/password`, { method: 'POST', body: '{}' });
      setAccess({ name: p.fullName, email: p.email, password });
      setCopied(false);
      setAdding(true);
    } catch (err) {
      setMsg({ text: userMessage(err, 'cambiar la contraseña'), variant: 'error' });
    }
  }

  async function copyAccess() {
    if (!access) return;
    try {
      await navigator.clipboard.writeText(`Correo: ${access.email}\nContraseña: ${access.password}`);
      setCopied(true);
    } catch {
      setMsg({ text: 'No se pudo copiar: selecciónalo y cópialo a mano.', variant: 'error' });
    }
  }

  function menu(p: Profile): TaskMenuItem[] {
    const items: TaskMenuItem[] = [];
    if (p.active) items.push({ label: 'Renovar acceso', onSelect: () => openRenew(p) });
    items.push({ label: 'Nueva contraseña', onSelect: () => void newPassword(p) });
    items.push({
      label: p.canPublish ? 'Solo dejar borradores' : 'Dejar publicar en el sitio',
      onSelect: () =>
        void patch(
          p,
          { canPublish: !p.canPublish },
          p.canPublish ? `${p.fullName} ya solo deja borradores.` : `${p.fullName} ya puede publicar.`,
          'cambiar el permiso',
        ),
    });
    if (p.active) items.push({ label: 'Desactivar', danger: true, onSelect: () => void toggleActive(p) });
    return items;
  }

  const list = rows ?? [];
  const live = list.filter((p) => p.active && !p.expired).length;
  const expired = list.filter((p) => p.active && p.expired);
  const lead = rows ? (
    <>
      <strong>
        {live} {live === 1 ? 'activo' : 'activos'}
      </strong>{' '}
      de {list.length}.
      {expired.length === 1 ? ` ${expired[0]!.fullName} venció el ${dayLabel(expired[0]!.accessExpiresAt)}.` : ''}
      {expired.length > 1 ? ` ${expired.length} vencieron y esperan renovación.` : ''}
    </>
  ) : undefined;

  if (!allowed) {
    return (
      <AppShell title="Perfiles de practicante">
        <div className="page-workspace">
          <NoAccess what="Perfiles de practicante" />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Perfiles de practicante">
      <div className="stack page-workspace eq-page">
        <PageHeader
          title="Perfiles de practicante"
          description="Accesos por temporada para editar el sitio y subir testigos de publicidad."
          lead={list.length ? lead : undefined}
          pending={rows === null && !loadError}
        >
          <button className="btn" type="button" onClick={openAdd}>
            Generar perfil
          </button>
        </PageHeader>

        {msg ? (
          <FlashMessage variant={msg.variant} onDismiss={() => setMsg(null)}>
            {msg.text}
          </FlashMessage>
        ) : null}

        {loadError ? (
          <ErrorState title="No pudimos cargar los perfiles" detail={loadError} onRetry={load} />
        ) : rows === null ? (
          <Skeleton shape="list" count={3} label="Cargando perfiles" />
        ) : !rows.length ? (
          <div className="eq-tile">
            <EmptyLite icon="+" title="Aún no hay perfiles" text="Genera el primero para esta temporada; vence solo el día que elijas.">
              <button className="btn ghost" type="button" onClick={openAdd}>
                Generar perfil
              </button>
            </EmptyLite>
          </div>
        ) : (
          <div className="eq-tile">
            <table className="eq-table eq-interns">
              <thead>
                <tr>
                  <th scope="col">Practicante</th>
                  <th scope="col" className="eq-hide-phone">
                    Temporada
                  </th>
                  <th scope="col">Vence</th>
                  <th scope="col" className="eq-hide-phone">
                    En el sitio
                  </th>
                  <th scope="col" className="eq-row__act">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const state = stateOf(p);
                  return (
                    <tr key={p.id} className={`eq-row ${!p.active ? 'is-muted' : ''}`}>
                      <td className="eq-row__who">
                        <span className="eq-row__copy">
                          <span className="eq-row__name" title={p.fullName}>
                            {p.fullName}
                          </span>
                          <span className="eq-row__mail" title={p.email}>
                            {p.email}
                          </span>
                          <span className="eq-row__sub eq-only-phone">
                            {p.canPublish ? 'Publica en el sitio' : 'Solo deja borradores'}
                            {p.accessLabel ? ` · ${p.accessLabel}` : ''}
                          </span>
                        </span>
                      </td>
                      <td className="eq-row__ent eq-hide-phone">{p.accessLabel || '—'}</td>
                      <td className="eq-interns__due">
                        {state ? (
                          <span className={`eq-state eq-state--${state.tone}`}>
                            <i aria-hidden />
                            {state.tone === 'danger' ? `Venció el ${dayLabel(p.accessExpiresAt)}` : state.label}
                          </span>
                        ) : (
                          <span>{dayLabel(p.accessExpiresAt)}</span>
                        )}
                      </td>
                      <td className="eq-row__ent eq-hide-phone">{p.canPublish ? 'Publica' : 'Solo borradores'}</td>
                      <td className="eq-row__act">
                        <span className="eq-row__acts">
                          {p.active && p.expired ? (
                            <button className="btn ghost btn-sm" type="button" onClick={() => openRenew(p)}>
                              Renovar
                            </button>
                          ) : null}
                          {!p.active ? (
                            <button className="btn ghost btn-sm" type="button" onClick={() => void toggleActive(p)}>
                              Activar
                            </button>
                          ) : null}
                          <TaskMenu items={menu(p)} label={`Más acciones para ${p.fullName}`} />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <Modal
          open={adding}
          title={access ? `Acceso de ${access.name}` : 'Generar perfil'}
          description={access ? undefined : 'Edita el sitio y sube testigos; nada más del sistema.'}
          onClose={() => {
            setAdding(false);
            setAccess(null);
          }}
          busy={busy}
          className="eq-sheet"
          footer={
            access ? (
              <>
                <button className="btn ghost" type="button" onClick={openAdd}>
                  Generar otro
                </button>
                <button className="btn" type="button" onClick={() => void copyAccess()}>
                  {copied ? 'Copiado' : 'Copiar acceso'}
                </button>
              </>
            ) : undefined
          }
        >
          {access ? (
            <div className="eq-done" role="status">
              <p className="eq-done__lead">Cópialo ahora: esta contraseña no se vuelve a mostrar.</p>
              <dl className="eq-creds">
                <div>
                  <dt>Correo</dt>
                  <dd>{access.email}</dd>
                </div>
                <div>
                  <dt>Contraseña</dt>
                  <dd className="eq-creds__pw">{access.password}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <form className="eq-form practicante-form" onSubmit={create} noValidate>
              <div className="eq-form__grid">
                <Field label="Nombre">
                  <input
                    className="field"
                    maxLength={120}
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  />
                </Field>
                <Field label="Correo" optional hint="Sin correo se le arma uno.">
                  <input className="field" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </Field>
                <Field label="Temporada" optional>
                  <input className="field" value={form.label} maxLength={60} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Otoño 2026" />
                </Field>
                <Field label="Activo hasta">
                  <input
                    className="field"
                    type="date"
                    min={isoDay(new Date())}
                    value={form.expiresAt}
                    onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                  />
                </Field>
              </div>
              <FieldCheck
                checked={form.canPublish}
                onChange={(v) => setForm({ ...form, canPublish: v })}
                label="Puede publicar en el sitio; si no, deja borradores para dirección"
              />
              {formError ? (
                <p className="eq-form__error" role="alert">
                  {formError}
                </p>
              ) : null}
              <div className="eq-card__foot">
                <button className="btn ghost" type="button" onClick={() => setAdding(false)} disabled={busy}>
                  Cancelar
                </button>
                <button className="btn" type="submit" disabled={busy} aria-busy={busy || undefined}>
                  {busy ? 'Generando…' : 'Generar perfil'}
                </button>
              </div>
            </form>
          )}
        </Modal>

        <Modal
          open={!!renewing}
          title={renewing ? `Renovar a ${renewing.fullName}` : ''}
          description="Sigue entrando hasta el final del día que elijas."
          onClose={() => setRenewing(null)}
          busy={busy}
          size="sm"
          footer={
            <>
              <button className="btn ghost" type="button" onClick={() => setRenewing(null)} disabled={busy}>
                Cancelar
              </button>
              <button className="btn" type="submit" form="renew-form" disabled={busy || !renewDay} aria-busy={busy || undefined}>
                {busy ? 'Renovando…' : 'Renovar acceso'}
              </button>
            </>
          }
        >
          <form id="renew-form" onSubmit={renew}>
            <Field label="Activo hasta">
              <input className="field" type="date" min={isoDay(new Date())} value={renewDay} onChange={(e) => setRenewDay(e.target.value)} />
            </Field>
          </form>
        </Modal>
      </div>
    </AppShell>
  );
}
