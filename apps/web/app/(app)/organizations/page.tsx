'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { NoAccess } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { FieldSelect, FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';
import { userHasPermission } from '@/lib/access-matrix';
import { useUser } from '@/lib/user-context';

type Org = {
  id: string;
  slug: string;
  name: string;
  plan: string;
  active: boolean;
  settingsJson?: { require2fa?: boolean; riesgo?: Partial<RiskRules> } | null;
  _count?: { users: number; events: number };
};

type RiskRule = { dias: number; minimo: number };
type RiskRules = { urgente: RiskRule; revisar: RiskRule };

/** Los mismos de `apps/api/src/common/event-risk.ts`. */
const DEFAULT_RISK: RiskRules = { urgente: { dias: 7, minimo: 80 }, revisar: { dias: 14, minimo: 60 } };

type MeOrg = Org & { _count?: { users: number; events: number; memberships: number } };

/** Planes en lenguaje de negocio (los valores del API siguen siendo TRIAL / OPS / ENTERPRISE). */
const PLAN_LIMITS: Record<
  string,
  { label: string; users: number | '∞'; events: number | '∞'; features: string[] }
> = {
  TRIAL: {
    label: 'Prueba',
    users: 10,
    events: 5,
    features: ['Operación de eventos básica', 'Pocas conexiones con otros sistemas', 'Resumen diario por correo'],
  },
  OPS: {
    label: 'Operación',
    users: 50,
    events: 40,
    features: ['Arta y Auditorio en un mismo panel', 'Acceso de proveedores con PIN', 'Reportes completos'],
  },
  ENTERPRISE: {
    label: 'Empresa',
    users: '∞',
    events: '∞',
    features: ['Inicio de sesión corporativo', 'Boletera sincronizada con prioridad', 'Soporte dedicado'],
  },
};

const BILLING_LABEL: Record<string, string> = {
  active: 'Pagos al corriente',
  trialing: 'En periodo de prueba',
  past_due: 'Pago pendiente',
  unpaid: 'Pago pendiente',
  canceled: 'Suscripción cancelada',
  incomplete: 'Pago por completar',
};

type Billing = {
  configured: boolean;
  plan: string;
  billingStatus: string;
  stripeCustomerId?: string | null;
};
type Stats = { users?: number; events?: number; activeEvents?: number };
type Note = { text: string; tone: 'success' | 'error' | 'warn' };

/**
 * Tu organización (critica-4-26): el plan y el uso que más aprieta en tinta, lo que incluye, la regla de
 * «eventos en riesgo» y, solo para la plataforma, el directorio de organizaciones. Las personas y sus
 * invitaciones se manejan en Usuarios (antes se repetían aquí).
 */
export default function OrganizationsPage() {
  const { user } = useUser();
  const isPlatform = user?.roleKey === 'super_admin';
  const canSee = user ? userHasPermission(user.roleKey, user.permissions, ['users.manage', 'everything']) : true;
  const [me, setMe] = useState<MeOrg | null>(null);
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  const [loadError, setLoadError] = useState('');
  const [stats, setStats] = useState<Stats | null>(null);
  const [billing, setBilling] = useState<Billing | null>(null);
  const [billingFailed, setBillingFailed] = useState(false);
  const [rows, setRows] = useState<Org[]>([]);
  const [rowsStatus, setRowsStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  const [form, setForm] = useState({ name: '', slug: '' });
  const [formError, setFormError] = useState('');
  const [creating, setCreating] = useState(false);
  const [note, setNote] = useState<Note | null>(null);

  async function loadBilling() {
    setBillingFailed(false);
    try {
      setBilling(await api<Billing>('/billing/status'));
    } catch {
      setBillingFailed(true);
    }
  }

  async function loadRows() {
    setRowsStatus('loading');
    try {
      setRows(await api<Org[]>('/organizations'));
      setRowsStatus('ok');
    } catch {
      setRowsStatus('error');
    }
  }

  async function load() {
    setLoadError('');
    // Una sola tanda: la organización pinta la pantalla; uso, plan y directorio llegan a la par.
    void loadBilling();
    if (isPlatform) void loadRows();
    try {
      const m = await api<MeOrg>('/organizations/me');
      setMe(m);
      setStatus('ok');
      if (m?.id) {
        api<Stats>(`/organizations/${m.id}/stats`)
          .then(setStats)
          .catch(() => setStats(null));
      }
    } catch (e) {
      setStatus('error');
      setLoadError(userMessage(e));
    }
  }

  useEffect(() => {
    if (!canSee) return;
    void load();
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search);
      if (q.get('billing') === 'success') setNote({ text: 'Listo: tu suscripción quedó actualizada.', tone: 'success' });
      if (q.get('billing') === 'cancel') setNote({ text: 'Cancelaste el pago; tu plan sigue igual.', tone: 'warn' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlatform, canSee]);

  async function startCheckout(plan: 'OPS' | 'ENTERPRISE') {
    setNote(null);
    try {
      const res = await api<{ url: string }>('/billing/checkout', { method: 'POST', body: JSON.stringify({ plan }) });
      if (res.url) window.location.href = res.url;
    } catch (err) {
      setNote({ text: userMessage(err, 'abrir el pago'), tone: 'error' });
    }
  }

  async function openPortal() {
    setNote(null);
    try {
      const res = await api<{ url: string }>('/billing/portal', { method: 'POST' });
      if (res.url) window.location.href = res.url;
    } catch (err) {
      setNote({ text: userMessage(err, 'abrir la facturación'), tone: 'error' });
    }
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim() || !form.slug.trim()) {
      setFormError('Escribe el nombre y la dirección corta.');
      return;
    }
    if (!/^[a-z0-9-]+$/.test(form.slug.trim())) {
      setFormError('La dirección corta lleva solo minúsculas, números y guiones (ej. arta-producciones).');
      return;
    }
    setFormError('');
    setCreating(true);
    try {
      await api('/organizations', { method: 'POST', body: JSON.stringify({ name: form.name.trim(), slug: form.slug.trim() }) });
      setNote({ text: `Creamos ${form.name.trim()} con 14 días de prueba.`, tone: 'success' });
      setForm({ name: '', slug: '' });
      await loadRows();
    } catch (err) {
      setFormError(userMessage(err, 'crear la organización'));
    } finally {
      setCreating(false);
    }
  }

  async function patchOrg(o: Org, body: Record<string, unknown>, ok: string, action: string) {
    try {
      await api(`/organizations/${o.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      setNote({ text: ok, tone: 'success' });
      await loadRows();
    } catch (err) {
      setNote({ text: userMessage(err, action), tone: 'error' });
    }
  }

  if (!canSee) {
    return (
      <AppShell title="Organización">
        <div className="page-workspace">
          <NoAccess what="Organización" />
        </div>
      </AppShell>
    );
  }

  const plan = me?.plan || 'OPS';
  const limits = PLAN_LIMITS[plan] || PLAN_LIMITS.OPS;
  const usersNow = stats?.users ?? me?._count?.users ?? null;
  const eventsNow = stats?.events ?? me?._count?.events ?? null;
  const uses = [
    { key: 'users', label: 'Personas', now: usersNow, max: limits.users },
    { key: 'events', label: 'Eventos', now: eventsNow, max: limits.events },
  ].map((u) => ({ ...u, pct: u.max === '∞' || u.now === null ? 0 : Math.min(100, Math.round((u.now / Number(u.max)) * 100)) }));
  // En tinta, el uso que más aprieta: es lo que puede obligar a cambiar de plan.
  const [tight, other] = uses[1]!.pct > uses[0]!.pct ? [uses[1]!, uses[0]!] : [uses[0]!, uses[1]!];
  const billingLabel = billing?.billingStatus ? BILLING_LABEL[billing.billingStatus] || '' : '';
  const upgrade: 'OPS' | 'ENTERPRISE' | null = billing?.configured ? (plan === 'TRIAL' ? 'OPS' : plan === 'OPS' ? 'ENTERPRISE' : null) : null;

  return (
    <AppShell title="Organización">
      <div className="stack page-workspace eq-account eq-org">
        <PageHeader
          title="Organización"
          pending={status === 'loading'}
          description={me ? `${me.name} · plan ${limits.label}${billingLabel ? ` · ${billingLabel.toLowerCase()}` : ''}` : undefined}
        >
          <Link className="btn ghost" href="/users">
            Personas del equipo
          </Link>
        </PageHeader>

        {note ? (
          <FlashMessage variant={note.tone} onDismiss={() => setNote(null)}>
            {note.text}
          </FlashMessage>
        ) : null}

        {status === 'error' ? (
          <ErrorState title="No pudimos cargar tu organización" detail={loadError || undefined} onRetry={load} />
        ) : status === 'loading' ? (
          <>
            <Skeleton shape="figs" count={3} label="Cargando tu organización" />
            <Skeleton shape="text" count={3} label="Cargando reglas" />
          </>
        ) : me ? (
          <>
            <div className="eq-org__figs">
              <section className="eq-ink" aria-labelledby="org-tight">
                <p className="eq-ink__label" id="org-tight">
                  {tight.label} en el plan {limits.label}
                </p>
                <p className="eq-ink__value">
                  {tight.now ?? '—'}
                  <small>{tight.max === '∞' ? 'sin tope' : `de ${tight.max}`}</small>
                </p>
                {tight.max !== '∞' && tight.now !== null ? (
                  <span className="eq-ink__meter" aria-hidden>
                    <i style={{ width: `${tight.pct}%` }} />
                  </span>
                ) : null}
                <p className="eq-ink__sub">
                  {tight.max === '∞'
                    ? 'Tu plan no tiene tope.'
                    : tight.pct >= 80
                      ? `Te quedan ${Number(tight.max) - (tight.now ?? 0)}: estás cerca del tope del plan.`
                      : `Te quedan ${Number(tight.max) - (tight.now ?? 0)} antes del tope.`}
                </p>
                {upgrade ? (
                  <div className="eq-ink__act">
                    <button className="btn" type="button" onClick={() => void startCheckout(upgrade)}>
                      Contratar {PLAN_LIMITS[upgrade]!.label}
                    </button>
                  </div>
                ) : null}
              </section>

              <section className="eq-card eq-fig" aria-labelledby="org-other">
                <p className="eq-fig__label" id="org-other">
                  {other.label}
                </p>
                <p className="eq-fig__value">
                  {other.now ?? '—'}
                  <small>{other.max === '∞' ? 'sin tope' : `de ${other.max}`}</small>
                </p>
                {other.max !== '∞' && other.now !== null ? (
                  <span className="eq-fig__meter" aria-hidden>
                    <i style={{ width: `${other.pct}%` }} />
                  </span>
                ) : null}
                <p className="eq-fig__sub">
                  {typeof stats?.activeEvents === 'number' && other.key === 'events'
                    ? `${stats.activeEvents} ${stats.activeEvents === 1 ? 'activo ahora' : 'activos ahora'}`
                    : other.now === null
                      ? 'Sin datos'
                      : 'en uso'}
                </p>
              </section>

              <section className="eq-card eq-fig" aria-labelledby="org-incl">
                <p className="eq-fig__label" id="org-incl">
                  El plan {limits.label} incluye
                </p>
                <ul className="eq-features">
                  {limits.features.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
                {billingFailed ? (
                  <ErrorState compact title="No pudimos leer tu facturación" onRetry={loadBilling} />
                ) : billing?.stripeCustomerId ? (
                  <button className="btn-quiet eq-fig__link" type="button" onClick={() => void openPortal()}>
                    Facturas y forma de pago
                  </button>
                ) : null}
              </section>
            </div>

            {me.id ? (
              <RiskSettings
                key={JSON.stringify(me.settingsJson?.riesgo ?? null)}
                orgId={me.id}
                saved={me.settingsJson?.riesgo}
                onSaved={async () => {
                  setNote({ text: 'Guardamos cuándo un evento sale en riesgo.', tone: 'success' });
                  try {
                    setMe(await api<MeOrg>('/organizations/me'));
                  } catch {
                    /* La regla ya se guardó; la recarga es solo para refrescar. */
                  }
                }}
              />
            ) : null}
          </>
        ) : null}

        {isPlatform ? (
          <section className="eq-card eq-orgs" aria-labelledby="org-dir">
            <header className="eq-card__head">
              <h2 className="eq-card__title" id="org-dir">
                Organizaciones de la plataforma
                {rowsStatus === 'ok' ? <span className="eq-card__count">{rows.length}</span> : null}
              </h2>
              <p className="eq-card__desc">Solo tú las ves. Cada una tiene su propio equipo y sus eventos.</p>
            </header>
            {rowsStatus === 'loading' ? (
              <Skeleton shape="table" count={3} label="Cargando organizaciones" />
            ) : rowsStatus === 'error' ? (
              <ErrorState compact title="No pudimos cargar las organizaciones" onRetry={loadRows} />
            ) : !rows.length ? (
              <EmptyLite icon="+" title="Aún no hay otras organizaciones" text="Crea la primera abajo; empieza con 14 días de prueba." />
            ) : (
              <table className="eq-table eq-orgs__table">
                <thead>
                  <tr>
                    <th scope="col">Organización</th>
                    <th scope="col">Plan</th>
                    <th scope="col">Verificación en dos pasos</th>
                    <th scope="col" className="num">
                      Personas
                    </th>
                    <th scope="col" className="num">
                      Eventos
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((o) => (
                    <tr key={o.id} className={`eq-row ${!o.active ? 'is-muted' : ''}`}>
                      <td className="eq-orgs__name">
                        <span className="eq-row__name" title={o.name}>
                          {o.name}
                        </span>
                        {!o.active ? <span className="eq-row__sub">Desactivada</span> : null}
                      </td>
                      <td className="eq-orgs__plan" data-label="Plan">
                        <FieldSelect
                          value={o.plan}
                          onChange={(v) => void patchOrg(o, { plan: v }, `${o.name} quedó en el plan ${(PLAN_LIMITS[v] || PLAN_LIMITS.OPS).label}.`, 'cambiar el plan')}
                          label={`Plan de ${o.name}`}
                          options={Object.entries(PLAN_LIMITS).map(([value, p]) => ({ value, label: p.label }))}
                        />
                      </td>
                      <td className="eq-orgs__twofa">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={!!o.settingsJson?.require2fa}
                          aria-label={`Verificación en dos pasos obligatoria en ${o.name}`}
                          className={`eq-mini-switch ${o.settingsJson?.require2fa ? 'is-on' : ''}`}
                          onClick={() =>
                            void patchOrg(
                              o,
                              { require2fa: !o.settingsJson?.require2fa },
                              o.settingsJson?.require2fa ? `${o.name}: la verificación ya es opcional.` : `${o.name}: la verificación ahora es obligatoria.`,
                              'cambiar la verificación',
                            )
                          }
                        >
                          <span className="eq-switch" aria-hidden>
                            <span className="eq-switch__knob" />
                          </span>
                          <span>{o.settingsJson?.require2fa ? 'Obligatoria' : 'Opcional'}</span>
                        </button>
                      </td>
                      <td className="num" data-label="Personas">
                        {o._count?.users ?? '—'}
                      </td>
                      <td className="num" data-label="Eventos">
                        {o._count?.events ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {rowsStatus === 'ok' ? (
              <form className="eq-org-new" onSubmit={onCreate} noValidate>
                <p className="eq-org-new__title">Nueva organización</p>
                <Field label="Nombre">
                  <input className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ej. Arta Producciones" />
                </Field>
                <Field label="Dirección corta" hint="Se usa en el enlace de la organización.">
                  <input
                    className="field"
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })}
                    placeholder="arta-producciones"
                    autoCapitalize="none"
                  />
                </Field>
                <button className="btn ghost" type="submit" disabled={creating} aria-busy={creating || undefined}>
                  {creating ? 'Creando…' : 'Crear organización'}
                </button>
                {formError ? (
                  <p className="eq-form__error" role="alert">
                    {formError}
                  </p>
                ) : (
                  <p className="eq-org-new__hint">Empieza con 14 días de prueba; el plan se cambia arriba.</p>
                )}
              </form>
            ) : null}
          </section>
        ) : null}
      </div>
    </AppShell>
  );
}

/**
 * Cuándo un evento sale en riesgo (Adam, 07-11-2026): solo cerca de la fecha y si el avance no
 * alcanza. Lejos del evento, o ya cerrado o pasado, no avisa. Lo leen el inicio, Eventos y los avisos.
 */
function RiskSettings({
  orgId,
  saved,
  onSaved,
}: {
  orgId: string;
  saved?: Partial<RiskRules> | null;
  onSaved: () => Promise<void> | void;
}) {
  const initial: RiskRules = {
    urgente: { ...DEFAULT_RISK.urgente, ...(saved?.urgente || {}) },
    revisar: { ...DEFAULT_RISK.revisar, ...(saved?.revisar || {}) },
  };
  const [rules, setRules] = useState<RiskRules>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dirty = JSON.stringify(rules) !== JSON.stringify(initial);

  const set = (level: keyof RiskRules, key: keyof RiskRule, value: string) => {
    setError('');
    setRules((r) => ({ ...r, [level]: { ...r[level], [key]: Number(value) } }));
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const bad = (['urgente', 'revisar'] as const).some(
      (l) => !(rules[l].dias >= 1 && rules[l].dias <= 90 && rules[l].minimo >= 1 && rules[l].minimo <= 100),
    );
    if (bad) {
      setError('Los días van de 1 a 90 y el avance de 1 a 100 %.');
      return;
    }
    setBusy(true);
    try {
      await api(`/organizations/${orgId}`, { method: 'PATCH', body: JSON.stringify({ riesgo: rules }) });
      await onSaved();
    } catch (err) {
      setError(userMessage(err, 'guardar la regla de riesgo'));
    } finally {
      setBusy(false);
    }
  };

  const row = (level: keyof RiskRules, label: string, hint: string) => (
    <div className="eq-rule">
      <div className="eq-rule__head">
        <span className="eq-rule__level">{label}</span>
        <span className="eq-rule__hint">{hint}</span>
      </div>
      <div className="eq-rule__line">
        <span>a</span>
        <input
          className="field"
          type="number"
          min={1}
          max={90}
          inputMode="numeric"
          aria-label={`${label}: días o menos para el evento`}
          value={rules[level].dias}
          onChange={(e) => set(level, 'dias', e.target.value)}
        />
        <span>días o menos, con menos de</span>
        <input
          className="field"
          type="number"
          min={1}
          max={100}
          inputMode="numeric"
          aria-label={`${label}: avance mínimo en porcentaje`}
          value={rules[level].minimo}
          onChange={(e) => set(level, 'minimo', e.target.value)}
        />
        <span>% de avance</span>
      </div>
    </div>
  );

  return (
    <form className="eq-card org-risk eq-risk" onSubmit={save} noValidate aria-labelledby="org-risk-title">
      <header className="eq-card__head">
        <h2 className="eq-card__title" id="org-risk-title">
          Cuándo un evento sale en riesgo
        </h2>
        <p className="eq-card__desc">
          Solo cerca de su fecha y con poco avance. Lejos de la fecha, cerrado o ya pasado, no avisa. Lo usan Inicio, Eventos y los avisos.
        </p>
      </header>
      {row('urgente', 'En riesgo', 'Avisa a dirección y a la gerencia.')}
      {row('revisar', 'Por revisar', 'Un aviso para enterarse, sin urgencia.')}
      {error ? (
        <p className="eq-form__error" role="alert">
          {error}
        </p>
      ) : null}
      {/* El pie aparece solo con cambios: la regla no se guarda sola. */}
      {dirty || busy ? (
        <div className="eq-card__foot">
          <button className="btn ghost" type="button" disabled={busy} onClick={() => setRules(initial)}>
            Descartar
          </button>
          <button className="btn" type="submit" disabled={busy} aria-busy={busy || undefined}>
            {busy ? 'Guardando…' : 'Guardar regla'}
          </button>
        </div>
      ) : null}
    </form>
  );
}
