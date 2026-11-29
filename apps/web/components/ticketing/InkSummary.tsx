import type { ReactNode } from 'react';
import { REVIEW_STEPS, type ReviewStep } from '@/lib/review-flow';

/**
 * Mosaico de tinta de un módulo del evento (megapasada 15): el dato que manda a 40 px, su detalle, a la
 * derecha las cifras que lo acompañan y, al pie, el paso del recorrido como barra partida y la acción que
 * toca ahora (un solo botón claro). Es el único mosaico de tinta de la pantalla. Estilos en `_mp-campana.scss`.
 *
 *   <InkSummary label="Costo interno" value="$306,060" sub="8 conceptos"
 *     aside={[{ label: 'Se cobra al cliente', value: '$329,500' }]}
 *     steps={reviewSteps('campaign', step)} actions={<ReviewActions … />} />
 */

export type InkFigure = { label: string; value: ReactNode };

export type InkSteps = { labels: string[]; now: number };

/** Etiquetas del recorrido según el objeto: la campaña (femenino) o los convenios (plural). */
const LABELS: Record<'campaign' | 'convenios', Record<ReviewStep, string>> = {
  campaign: { DRAFT: 'Borrador', REVIEW: 'Por autorizar', AUTHORIZED: 'Autorizada', PAID: 'Pagada' },
  convenios: { DRAFT: 'Borrador', REVIEW: 'Por autorizar', AUTHORIZED: 'Autorizados', PAID: 'Pagados' },
};

export function reviewSteps(kind: 'campaign' | 'convenios', step: ReviewStep): InkSteps {
  return { labels: REVIEW_STEPS.map((s) => LABELS[kind][s]), now: REVIEW_STEPS.indexOf(step) };
}

/** Barra partida de pasos: tramos hechos en tinta clara, el actual marcado, una sola etiqueta. */
export function StepBar({ labels, now }: InkSteps) {
  const n = labels.length;
  return (
    <div className="ink-steps">
      <span className="ink-steps__bar" aria-hidden>
        {labels.map((l, i) => (
          <i key={l} className={i < now ? 'is-done' : i === now ? 'is-now' : undefined} />
        ))}
      </span>
      <span className="ink-steps__text">
        <strong>{labels[now]}</strong> · paso {now + 1} de {n}
      </span>
    </div>
  );
}

export function InkSummary({
  label,
  value,
  sub,
  aside,
  steps,
  actions,
  children,
  className = '',
}: {
  label: string;
  /** `null` = sin dato: «—», nunca $0. */
  value: ReactNode | null;
  sub?: ReactNode;
  aside?: InkFigure[];
  steps?: InkSteps;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const empty = value === null || value === undefined;
  return (
    <section className={`ink-sum ${className}`.trim()} aria-label={label}>
      <div className="ink-sum__top">
        <div className="ink-sum__main">
          <p className="ink-sum__label">{label}</p>
          <p className={`ink-sum__value ${empty ? 'is-nodata' : ''}`.trim()}>{empty ? '—' : value}</p>
          {sub ? <p className="ink-sum__sub">{sub}</p> : null}
        </div>
        {aside?.length ? (
          <dl className="ink-sum__aside">
            {aside.map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
      {children}
      {steps || actions ? (
        <div className="ink-sum__foot">
          {steps ? <StepBar {...steps} /> : <span />}
          {actions ? <div className="ink-sum__actions">{actions}</div> : null}
        </div>
      ) : null}
    </section>
  );
}
