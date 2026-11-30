'use client';

/**
 * Carga del marco con la misma forma que el marco ya cargado (rendimiento-08): menú lateral
 * de noche con renglones, barra con el buscador y los botones redondos; abajo, mosaicos. Nada
 * salta al llegar la sesión y no se nombra la entidad, que aún no se sabe.
 */
export function ShellSkeleton() {
  return (
    <div className="shell shell--loading shell--skel-side" aria-busy="true" aria-label="Cargando el panel">
      <div className="skel-side" aria-hidden>
        <span className="skel-side__logo" />
        <span className="skel-side__seg" />
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className="skel-side__row" />
        ))}
      </div>
      <div className="main">
        <header className="topbar">
          <div className="topbar-left">
            <span className="skel-shell skel-shell--brand" />
          </div>
          <div className="topbar-actions">
            <span className="skel-shell skel-shell--search" />
            <span className="skel-shell skel-shell--dot" />
            <span className="skel-shell skel-shell--dot" />
            <span className="skel-shell skel-shell--dot" />
          </div>
        </header>
        <div className="content">
          <p className="sr-only" role="status">
            Cargando…
          </p>
          <div className="skel-shell__grid" aria-hidden>
            <span className="skel-shell skel-shell--tile skel-shell--wide" />
            <span className="skel-shell skel-shell--tile" />
            <span className="skel-shell skel-shell--tile" />
            <span className="skel-shell skel-shell--tile" />
            <span className="skel-shell skel-shell--tile" />
          </div>
        </div>
      </div>
    </div>
  );
}
