import { Skeleton } from '@/components/ui/LoadState';

/**
 * Cuerpo del evento mientras llega (sin marco: la página siempre pone el mismo `AppShell`, así el marco
 * no se desmonta al terminar de cargar — rendimiento-03). Tiene la forma de lo que viene: cabecera
 * (título y un renglón), la tira de pestañas en píldora, el mosaico de tinta de «Lo siguiente» y las
 * cifras. Sin «Cargando evento…» a la vista: el texto va para el lector de pantalla (estados-35).
 */
export function EventDetailSkeleton() {
  return (
    <div className="stack page-workspace ev-detail ev-skel" aria-busy="true" role="status" aria-label="Cargando evento">
      <div className="ev-skel__head" aria-hidden>
        <span className="skel ev-skel__title" />
        <span className="skel ev-skel__meta" />
      </div>
      <div className="ev-skel__tabs" aria-hidden>
        {[72, 96, 72, 64].map((w, i) => (
          <span key={i} className="skel ev-skel__tab" style={{ width: w }} />
        ))}
      </div>
      <div className="ev-skel__ink" aria-hidden>
        <span className="skel ev-skel__ink-label" />
        <span className="skel ev-skel__ink-figure" />
        <span className="skel ev-skel__ink-line" />
      </div>
      <Skeleton shape="figs" count={3} label="Cargando evento" />
    </div>
  );
}
