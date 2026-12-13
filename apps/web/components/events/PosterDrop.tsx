'use client';

import { useEffect, useId, useRef, useState } from 'react';

/** Hasta 15 MB: un cartel en buena resolución pesa 1 a 5 MB. */
export const POSTER_MAX_BYTES = 15 * 1024 * 1024;
// Sin HEIC: Chrome y Android no lo pintan, y el cartel saldría en blanco en Eventos actuales. Sin pedirlo,
// el iPhone convierte la foto a JPG al elegirla.
const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function posterProblem(file: File): string | null {
  if (!OK_TYPES.includes(file.type)) {
    return 'El arte va en imagen: JPG, PNG o WebP.';
  }
  if (file.size > POSTER_MAX_BYTES) return 'La imagen pesa más de 15 MB. Usa una versión más ligera.';
  return null;
}

/**
 * Arte del evento al crearlo (Adam, 13-12-2026): arrastrar y soltar en escritorio, o tocar para elegir
 * de Fotos o Archivos en el teléfono (sin abrir la cámara). Enseña la vista previa en vertical, como
 * sale en Eventos actuales y en la cartelera. El archivo se sube cuando el evento ya existe.
 */
export function PosterDrop({ file, onChange }: { file: File | null; onChange: (file: File | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function take(f: File | undefined | null) {
    if (!f) return;
    const p = posterProblem(f);
    setProblem(p);
    if (!p) onChange(f);
  }

  return (
    <div
      className={`poster-drop${over ? ' is-over' : ''}${file ? ' has-file' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files?.[0]);
      }}
    >
      <button
        type="button"
        className="poster-drop__thumb"
        onClick={() => input.current?.click()}
        aria-describedby={hintId}
        aria-label={file ? 'Cambiar el arte del evento' : 'Elegir el arte del evento'}
      >
        {preview ? (
          <img src={preview} alt="Vista previa del arte" />
        ) : (
          <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden>
            <path
              fill="currentColor"
              d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Zm0 16H5V5h14v14Zm-5.04-6.71-2.75 3.54-1.96-2.36L6.5 17h11l-3.54-4.71ZM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z"
            />
          </svg>
        )}
      </button>
      <div className="poster-drop__text">
        <strong>Arte del evento</strong>
        <p id={hintId}>
          {file ? (
            <>
              {file.name} · {file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`}
            </>
          ) : (
            <>
              <span className="poster-drop__desk">Arrastra aquí el cartel o elígelo de tus archivos.</span>
              <span className="poster-drop__phone">Elígelo de tus fotos o archivos.</span> Vertical, JPG o PNG, hasta 15 MB.
            </>
          )}
        </p>
        <p className="poster-drop__note">Es la imagen que se ve en Eventos actuales y en el Calendario. Opcional.</p>
        {problem ? (
          <p className="fx-problem" role="alert">
            {problem}
          </p>
        ) : null}
        <div className="poster-drop__actions">
          <button type="button" className="btn ghost btn-sm" onClick={() => input.current?.click()}>
            {file ? 'Cambiar imagen' : 'Elegir imagen'}
          </button>
          {file ? (
            <button
              type="button"
              className="btn-quiet btn-sm"
              onClick={() => {
                setProblem(null);
                onChange(null);
              }}
            >
              Quitar
            </button>
          ) : null}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        aria-label="Arte del evento"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          take(f);
        }}
      />
    </div>
  );
}
