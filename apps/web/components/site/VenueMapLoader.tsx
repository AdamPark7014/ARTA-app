'use client';

import { useState } from 'react';

/**
 * Mapa por dirección, sin llave de API. Se carga al pedirlo: hasta entonces la página no llama a Google
 * (más rápida y sin rastreo de terceros), y la tarjeta ya dice dónde es y cómo llegar.
 */
export function VenueMap({ address, point }: { address: string; point?: string }) {
  const [open, setOpen] = useState(false);
  // Con coordenadas, Google clava el punto sin abrir la ficha de otro negocio que comparta la dirección.
  const query = point?.trim() || address;
  return (
    <div className={`sa-map ${open ? 'is-open' : ''}`}>
      {open ? (
        <iframe
          title={`Mapa: ${address}`}
          src={`https://www.google.com/maps?q=${encodeURIComponent(query)}&hl=es&z=16&output=embed`}
          referrerPolicy="no-referrer-when-downgrade"
        />
      ) : (
        <button type="button" className="sa-map__load" onClick={() => setOpen(true)}>
          <svg className="sa-map__pin" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"
            />
          </svg>
          <span className="sa-map__addr">{address}</span>
          <span className="sa-map__cta">Ver el mapa</span>
        </button>
      )}
    </div>
  );
}

