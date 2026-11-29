'use client';

import type { NextAction, NextSteps } from './next-steps';

type Props = {
  steps: NextSteps;
  onAction: (a: NextAction) => void;
};

/**
 * «Lo siguiente»: el único mosaico de tinta del evento (megapasada 10). Rótulo en tipo oración, la cifra
 * que manda a 40 con lo que cuenta a su lado, una línea de apoyo y un solo botón (blanco sobre tinta).
 * Los atajos van debajo como renglones planos separados por una línea, con el verbo subrayado y sin
 * flechas (critica-1-16, componentes-53, textos-22).
 */
export function NextStepsStrip({ steps, onAction }: Props) {
  const hasFigure = typeof steps.figure === 'number';
  return (
    <section className={`next-steps next-steps--${steps.tone}`} aria-label="Lo siguiente">
      <div className="next-steps__main">
        <div className="next-steps__copy">
          <span className="next-steps__eyebrow">Lo siguiente</span>
          {hasFigure ? (
            <p className="next-steps__figure">
              <strong className="next-steps__num">{steps.figure}</strong>
              <span className="next-steps__what">{steps.figureLabel}</span>
              <span className="sr-only">. {steps.headline}</span>
            </p>
          ) : (
            <strong className="next-steps__headline">{steps.headline}</strong>
          )}
          {steps.detail ? <span className="next-steps__detail">{steps.detail}</span> : null}
        </div>
        {steps.action ? (
          <button type="button" className="btn next-steps__cta" onClick={() => onAction(steps.action!)}>
            {steps.action.label}
          </button>
        ) : null}
      </div>
      {steps.extras.length ? (
        <ul className="next-steps__extras">
          {steps.extras.map((x) => (
            <li key={x.label}>
              <button type="button" className="next-steps__extra" onClick={() => onAction(x)}>
                <span className="next-steps__extra-text">{x.label}</span>
                <span className="next-steps__extra-cta">{x.cta}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
