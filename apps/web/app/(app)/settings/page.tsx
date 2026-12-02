'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { Field } from '@/components/ui/Field';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { SwitchRow } from '@/components/users/SwitchRow';
import { userMessage } from '@/lib/api';
import { NotificationPrefsCard } from '@/components/web-push/NotificationPrefsCard';
import { WebPushCard } from '@/components/web-push/WebPushCard';
import { useUser } from '@/lib/user-context';
import { userHasPermission } from '@/lib/access-matrix';
import {
  DAY_NAMES,
  fetchPoWindow,
  savePoWindow,
  type PoWindowConfig,
  type PoWindowState,
} from '@/lib/po-window';

/** Lunes primero, como se lee la semana en la oficina. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

/**
 * Configuración de la organización: días de cobro de órdenes de compra.
 *
 * Revisión 11-09-2026 — «La orden de compra se puede crear el día que sea.
 * SOLO SE DEJARÁ LOS DÍAS DE COBRO». Ya no hay horario ni zona que elegir.
 */
export default function SettingsPage() {
  const { user } = useUser();
  const [state, setState] = useState<PoWindowState | null>(null);
  const [form, setForm] = useState<PoWindowConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);

  const canEdit = user
    ? userHasPermission(user.roleKey, user.permissions, ['users.manage', 'everything'])
    : false;

  const [loadError, setLoadError] = useState('');

  async function load() {
    setLoading(true);
    setLoadError('');
    try {
      const st = await fetchPoWindow();
      setState(st);
      setForm(st.config);
    } catch (e) {
      setLoadError(userMessage(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function edit(next: PoWindowConfig) {
    setForm(next);
    setMsg(null);
  }

  function toggleDay(day: number) {
    if (!form) return;
    const on = form.days.includes(day);
    // Siempre queda al menos un día de cobro.
    if (on && form.days.length === 1) return;
    const days = on ? form.days.filter((d) => d !== day) : [...form.days, day].sort((a, b) => a - b);
    edit({ ...form, days });
  }

  async function save() {
    if (!form) return;
    setSaving(true);
    setMsg(null);
    try {
      const next = await savePoWindow(form);
      setState(next);
      setForm(next.config);
      setMsg({ text: 'Guardamos los días de cobro.', tone: 'ok' });
    } catch (e) {
      setMsg({ text: userMessage(e, 'guardar los días de cobro'), tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  const dirty =
    !!form &&
    !!state &&
    (form.enabled !== state.config.enabled ||
      form.days.join() !== state.config.days.join() ||
      (form.note || '') !== (state.config.note || ''));

  const savedDays = state ? WEEK.filter((d) => state.config.days.includes(d)) : [];
  const daysValue = !state
    ? null
    : !state.config.enabled
      ? 'Cualquier día'
      : savedDays.length === 7
        ? 'Todos los días'
        : listJoin(savedDays.map((d) => DAY_NAMES[d].slice(0, 3)));
  const todayLine = !state
    ? ''
    : !state.config.enabled
      ? 'Los pagos de órdenes de compra se registran cualquier día.'
      : state.open
        ? 'Hoy es día de cobro: se pueden registrar pagos.'
        : `Hoy no se registran pagos${state.nextOpenLabel ? `; el próximo día es ${state.nextOpenLabel}` : ''}.`;

  return (
    <AppShell title="Configuración">
      <div className="stack page-workspace eq-account oc-settings">
        <PageHeader title="Configuración" description="Tus avisos y las reglas de pago de la organización." />

        <div className="eq-grid">
          <div className="eq-grid__side">
            {/* El dato que manda: si hoy se puede pagar. Un solo mosaico de tinta. */}
            <div className="eq-ink">
              <p className="eq-ink__label" id="cobro-hoy">
                Días de cobro
              </p>
              <p className="eq-ink__value">{daysValue ?? '—'}</p>
              <p className="eq-ink__sub">{state ? todayLine : loading ? 'Cargando…' : 'Sin datos'}</p>
              {canEdit && form ? (
                <div className="eq-ink__act">
                  <a className="btn-quiet" href="#dias-de-cobro">
                    Cambiar días
                  </a>
                </div>
              ) : null}
            </div>
            <WebPushCard />
            {/* `#dias-de-cobro`: destino de los avisos de OC fuera de día de cobro; el margen deja la tarjeta bajo la barra. */}
            <section id="dias-de-cobro" className="anchor-top eq-card" aria-labelledby="dias-title">
              <header className="eq-card__head">
                <h2 className="eq-card__title" id="dias-title">
                  Días de cobro
                </h2>
                <p className="eq-card__desc">
                  Las órdenes de compra se crean cualquier día; los pagos se registran solo en los días que marques.
                  {canEdit ? '' : ' Solo dirección cambia esta regla.'}
                </p>
              </header>

              {loading ? <Skeleton shape="text" count={3} label="Cargando días de cobro" /> : null}

              {!loading && !form ? (
                <ErrorState compact title="No pudimos leer los días de cobro" detail={loadError || undefined} onRetry={load} />
              ) : null}

              {form && !canEdit ? (
                /* Quien no edita lee la regla, no ve controles apagados. */
                <dl className="eq-readonly">
                  <div>
                    <dt>Limitar pagos</dt>
                    <dd>{form.enabled ? 'Sí, solo en los días marcados' : 'No, cualquier día'}</dd>
                  </div>
                  {form.enabled ? (
                    <div>
                      <dt>Días</dt>
                      <dd>{daysValue}</dd>
                    </div>
                  ) : null}
                  {form.note ? (
                    <div>
                      <dt>Nota para el equipo</dt>
                      <dd>{form.note}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}

              {form && canEdit ? (
                <div className="eq-paydays">
                  <div className="eq-switches">
                    <SwitchRow
                      title="Limitar pagos a estos días"
                      hint={form.enabled ? 'Fuera de estos días no se puede marcar una orden como pagada.' : 'Hoy los pagos se registran cualquier día.'}
                      on={form.enabled}
                      onChange={(enabled) => edit({ ...form, enabled })}
                    />
                  </div>

                  {/* Como en Ajustes del Mac: los días aparecen al encender la regla. */}
                  {form.enabled ? (
                    <fieldset className="eq-form__set">
                      <legend>Días</legend>
                      <div className="eq-days" role="group" aria-label="Días de cobro">
                        {WEEK.map((day) => {
                          const on = form.days.includes(day);
                          return (
                            <button
                              key={day}
                              type="button"
                              aria-pressed={on}
                              aria-label={DAY_NAMES[day]}
                              className={`eq-day ${on ? 'is-on' : ''}`}
                              onClick={() => toggleDay(day)}
                            >
                              {DAY_NAMES[day].slice(0, 3)}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>
                  ) : null}

                  <Field label="Nota para el equipo" optional hint="Se añade al aviso cuando hoy no es día de cobro.">
                    <input
                      className="field"
                      value={form.note || ''}
                      maxLength={300}
                      onChange={(e) => edit({ ...form, note: e.target.value })}
                      placeholder="Ej. Los pagos urgentes, con Chacho"
                    />
                  </Field>

                  {msg?.tone === 'error' ? (
                    <p className="eq-form__error" role="alert">
                      {msg.text}
                    </p>
                  ) : null}

                  {/* El pie aparece solo con cambios: así se ve que esta sección, a diferencia de los avisos, pide guardar. */}
                  {canEdit && dirty ? (
                    <div className="eq-card__foot eq-paydays__foot">
                      <span className="eq-paydays__dirty">Cambios sin guardar</span>
                      <button type="button" className="btn ghost" disabled={saving} onClick={() => state && setForm(state.config)}>
                        Descartar
                      </button>
                      <button type="button" className="btn" disabled={saving} aria-busy={saving || undefined} onClick={save}>
                        {saving ? 'Guardando…' : 'Guardar días de cobro'}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          </div>
          <div className="eq-grid__col">
            <NotificationPrefsCard />
          </div>
        </div>


        {msg?.tone === 'ok' ? (
          <FlashMessage variant="success" onDismiss={() => setMsg(null)}>
            {msg.text}
          </FlashMessage>
        ) : null}
      </div>
    </AppShell>
  );
}

function listJoin(items: string[]) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}
