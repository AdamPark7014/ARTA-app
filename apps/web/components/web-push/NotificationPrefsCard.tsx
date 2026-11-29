'use client';

import { useEffect, useState } from 'react';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { SaveStatus } from '@/components/ui/SaveStatus';
import { SwitchRow } from '@/components/users/SwitchRow';
import { api, userMessage } from '@/lib/api';
import type { AutosaveStatus } from '@/lib/use-autosave';
import { CHANNEL_HINTS, CHANNEL_LABELS, type NoticeChannel } from '@/lib/notification-kinds';

type Prefs = {
  muted: NoticeChannel[];
  quietHours: { enabled: boolean; start: string; end: string };
};

const CHANNELS = Object.keys(CHANNEL_LABELS) as NoticeChannel[];

/** Horas en formato de 24 h, cada media hora (el selector nativo de hora sale en AM/PM y se recorta). */
const HOURS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

/** Lo que conteste el API, siempre con la forma completa. */
function normalized(raw: Partial<Prefs> | null | undefined): Prefs {
  return {
    muted: Array.isArray(raw?.muted) ? raw.muted : [],
    quietHours: {
      enabled: raw?.quietHours?.enabled === true,
      start: raw?.quietHours?.start || '22:00',
      end: raw?.quietHours?.end || '07:00',
    },
  };
}

/** Si el API guardó una hora fuera de la media hora, se ofrece tal cual para no perderla. */
function hourOptions(value: string) {
  return HOURS.includes(value) ? HOURS : [...HOURS, value].sort();
}

/**
 * Qué llega al teléfono y al navegador. Se guarda por persona al tocar cada interruptor (lo dice el
 * «Guardado» junto al título): vale en todos sus dispositivos. La campana recibe todo, siempre.
 */
export function NotificationPrefsCard() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [loadError, setLoadError] = useState('');
  const [status, setStatus] = useState<AutosaveStatus>('clean');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [saveError, setSaveError] = useState('');

  async function load() {
    setLoadError('');
    try {
      setPrefs(normalized(await api<Prefs>('/notifications/preferences')));
    } catch (e) {
      setLoadError(userMessage(e));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function save(next: Prefs) {
    const before = prefs;
    setPrefs(next);
    setSaveError('');
    setStatus('saving');
    try {
      setPrefs(normalized(await api<Prefs>('/notifications/preferences', { method: 'PATCH', body: JSON.stringify(next) })));
      setStatus('saved');
      setSavedAt(new Date());
    } catch (e) {
      setPrefs(before);
      setStatus('error');
      setSaveError(userMessage(e, 'guardar el cambio'));
    }
  }

  return (
    <section id="avisos" className="eq-card" aria-labelledby="avisos-title">
      <header className="eq-card__head eq-card__head--row">
        <div>
          <h2 className="eq-card__title" id="avisos-title">
            Qué te avisamos
          </h2>
          <p className="eq-card__desc">Lo que llega a tu teléfono y a este navegador. La campana siempre lo guarda todo.</p>
        </div>
        {prefs && status !== 'clean' ? <SaveStatus status={status} savedAt={savedAt} error={saveError} /> : null}
      </header>
      {loadError ? (
        <ErrorState compact title="No pudimos leer tus avisos" detail={loadError} onRetry={load} />
      ) : !prefs ? (
        <Skeleton shape="text" count={4} label="Cargando tus avisos" />
      ) : (
        <div className="eq-switches">
          {CHANNELS.map((channel) => (
            <SwitchRow
              key={channel}
              title={CHANNEL_LABELS[channel]}
              hint={CHANNEL_HINTS[channel]}
              label={`Avisos de ${CHANNEL_LABELS[channel]}`}
              on={!prefs.muted.includes(channel)}
              onChange={(on) =>
                void save({
                  ...prefs,
                  muted: on ? prefs.muted.filter((c) => c !== channel) : [...prefs.muted, channel],
                })
              }
            />
          ))}
          <SwitchRow
            title="Horario silencioso"
            hint="De noche solo llega lo urgente; el chat y lo demás te esperan a la mañana."
            label="Horario silencioso"
            on={prefs.quietHours.enabled}
            onChange={(enabled) => void save({ ...prefs, quietHours: { ...prefs.quietHours, enabled } })}
          >
            {prefs.quietHours.enabled ? (
              <div className="eq-hours">
                <label className="eq-hours__field">
                  <span aria-hidden>De</span>
                  <select
                    className="field field--select"
                    aria-label="De"
                    value={prefs.quietHours.start}
                    onChange={(e) => void save({ ...prefs, quietHours: { ...prefs.quietHours, start: e.target.value } })}
                  >
                    {hourOptions(prefs.quietHours.start).map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="eq-hours__field">
                  <span aria-hidden>a</span>
                  <select
                    className="field field--select"
                    aria-label="Hasta"
                    value={prefs.quietHours.end}
                    onChange={(e) => void save({ ...prefs, quietHours: { ...prefs.quietHours, end: e.target.value } })}
                  >
                    {hourOptions(prefs.quietHours.end).map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}
          </SwitchRow>
        </div>
      )}
    </section>
  );
}
