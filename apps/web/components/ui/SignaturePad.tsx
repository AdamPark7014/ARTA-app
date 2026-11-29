'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { userMessage } from '@/lib/api';
import { shortDateTime } from '@/lib/format';

type Props = {
  label: string;
  signerName: string;
  onSign: (payload: { imageDataUrl: string; signerName: string }) => Promise<void> | void;
  disabled?: boolean;
  existing?: { signerName?: string; imageDataUrl?: string; signedAt?: string } | null;
  /** Cerrar sin firmar (el lienzo abierto dentro del renglón de firmas del formato). */
  onCancel?: () => void;
};

export function SignaturePad({ label, signerName, onSign, disabled, existing, onCancel }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const helpId = useId();
  const drawing = useRef(false);
  const [name, setName] = useState(signerName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Hay trazo (o firma escrita) en el lienzo: sin eso no se manda una firma en blanco. */
  const [inked, setInked] = useState(false);

  useEffect(() => {
    setName(signerName);
  }, [signerName]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const ratio = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#111';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
  }, [existing?.imageDataUrl]);

  function pos(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    drawing.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || disabled) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    if (!inked) setInked(true);
  }

  function onPointerUp() {
    drawing.current = false;
  }

  function clear() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    setInked(false);
  }

  /**
   * Firma escrita con el nombre, para quien no puede dibujar (teclado, lector de
   * pantalla, pulso): el nombre en letra cursiva sobre la línea.
   */
  function typeName() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const text = (name.trim() || signerName).trim();
    if (!canvas || !ctx || !text) {
      setError('Escribe tu nombre para firmar con él.');
      return;
    }
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    let size = Math.min(40, h * 0.5);
    ctx.fillStyle = '#111';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    do {
      ctx.font = `italic 500 ${size}px "Brush Script MT", "Segoe Script", "Snell Roundhand", cursive`;
      size -= 2;
    } while (ctx.measureText(text).width > w - 24 && size > 12);
    ctx.fillText(text, w / 2, h / 2);
    setInked(true);
    setError('');
  }

  async function submit() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!inked) {
      setError('Dibuja tu firma en el recuadro o usa «Firmar con mi nombre».');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const imageDataUrl = canvas.toDataURL('image/png');
      await onSign({ imageDataUrl, signerName: name.trim() || signerName });
    } catch (e) {
      setError(userMessage(e, 'guardar la firma'));
    } finally {
      setBusy(false);
    }
  }

  if (existing?.imageDataUrl) {
    return (
      <div className="sig-card">
        <div className="sig-label">{label}, firmado</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={existing.imageDataUrl} alt={`Firma: ${label}`} className="sig-preview" />
        <div className="sig-meta">
          {existing.signerName}
          {existing.signedAt ? `, ${shortDateTime(existing.signedAt)}` : ''}
        </div>
      </div>
    );
  }

  return (
    <div className="sig-card">
      <div className="sig-label">{label}</div>
      <label className="sig-name">
        <span>Nombre de quien firma</span>
        <input value={name} onChange={(e) => setName(e.target.value)} disabled={disabled || busy} />
      </label>
      <canvas
        ref={canvasRef}
        className="sig-canvas"
        role="img"
        aria-label={`Recuadro de firma para ${label}: dibuja con el dedo o el ratón`}
        aria-describedby={helpId}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
        // iPhone cancela el trazo si un gesto del sistema toma el dedo; sin esto
        // el siguiente toque seguía la línea desde donde se quedó.
        onPointerCancel={onPointerUp}
      />
      <p className="sig-help" id={helpId}>
        Dibuja tu firma con el dedo o el ratón. Si no puedes dibujarla, firma con tu nombre.
      </p>
      <div className="sig-actions">
        {onCancel ? (
          <button type="button" className="btn-quiet" onClick={onCancel} disabled={busy}>
            Cancelar
          </button>
        ) : null}
        <button type="button" className="btn-quiet" onClick={clear} disabled={disabled || busy || !inked}>
          Limpiar
        </button>
        <button type="button" className="btn ghost" onClick={typeName} disabled={disabled || busy}>
          Firmar con mi nombre
        </button>
        <button type="button" className="btn" onClick={submit} disabled={disabled || busy} aria-busy={busy || undefined}>
          {busy ? 'Guardando…' : `Firmar ${label.toLowerCase()}`}
        </button>
      </div>
      {error ? (
        <p className="form-error sig-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
