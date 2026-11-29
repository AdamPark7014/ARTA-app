'use client';

import { useEffect, useState } from 'react';
import { renderAsync } from 'docx-preview';
import { PdfPages } from './PdfPages';
import { SheetEditor } from './SheetEditor';
import { ExpandBox } from '@/components/ui/ExpandBox';
import { api, userMessage } from '@/lib/api';
import { isMobileBrowser } from '@/lib/platform';
import { fixMojibake } from '@/lib/text';
import { useUser } from '@/lib/user-context';
import { isDirectionRole } from '@arta/rbac';

type Props = {
  url: string;
  fileName: string;
  kind?: string | null;
  /** Bust browser/CDN cache when the same URL is overwritten (e.g. pdfGeneratedAt). */
  cacheKey?: string | null;
  /** Prefer in-app inline endpoint for originals (.xlsx/.docx) */
  fileId?: string;
};

export function FileViewer({ url, fileName, kind, cacheKey, fileId }: Props) {
  const displayName = fixMojibake(fileName);
  const { user } = useUser();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // El original editable (EventFile) lo baja solo dirección, por `POST /files/:id/download-original`,
  // que deja constancia en la bitácora. Los demás siguen con el enlace directo.
  const canOriginal = !!fileId && !!user && isDirectionRole(user.roleKey);

  async function downloadOriginal() {
    if (!fileId) return;
    setDownloading(true);
    setError('');
    try {
      const r = await api<{ url: string; fileName?: string }>(`/files/${fileId}/download-original`, { method: 'POST' });
      const a = document.createElement('a');
      a.href = r.url;
      a.download = r.fileName || fileName;
      a.rel = 'noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      setError(userMessage(e, 'descargar el original'));
    } finally {
      setDownloading(false);
    }
  }

  const originalButton = canOriginal ? (
    <button className="btn ghost btn-sm" type="button" disabled={downloading} onClick={() => void downloadOriginal()}>
      {downloading ? 'Descargando…' : 'Descargar original'}
    </button>
  ) : null;
  const [pdfSrc, setPdfSrc] = useState('');
  const [pdfFailed, setPdfFailed] = useState(false);
  // En teléfono y tableta el iframe enseña solo la primera página, o nada.
  const [pdfOnCanvas, setPdfOnCanvas] = useState(false);
  useEffect(() => setPdfOnCanvas(isMobileBrowser()), []);

  const isPdf = kind === 'pdf' || /\.pdf$/i.test(fileName) || url.toLowerCase().includes('.pdf');
  const isExcel =
    kind === 'excel' || /\.(xlsx?|csv)$/i.test(fileName) || kind === 'sheet';
  const isDocx = kind === 'doc' || /\.docx$/i.test(fileName) || kind === 'word';
  const isImage = kind === 'image' || /\.(png|jpe?g|gif|webp)$/i.test(fileName);

  const fetchUrl = cacheKey
    ? `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(cacheKey)}`
    : url;
  const inlineUrl = fileId ? `/api/files/${fileId}/inline` : url;

  useEffect(() => {
    if (!isPdf) {
      setPdfSrc('');
      return;
    }
    let cancelled = false;
    let objectUrl = '';
    setPdfFailed(false);
    setPdfSrc('');
    setLoading(true);
    setError('');
    fetch(fetchUrl, { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => {
        if (!r.ok) throw new Error(`PDF ${r.status}`);
        return r.blob();
      })
      .then((blob) => {
        const pdfBlob =
          blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
        const next = URL.createObjectURL(pdfBlob);
        if (cancelled) {
          URL.revokeObjectURL(next);
          return;
        }
        objectUrl = next;
        setPdfSrc(next);
      })
      .catch((e) => {
        // El código va a la consola; en pantalla, un solo estado que dice qué hacer.
        if (!cancelled) {
          console.warn('[FileViewer] no se pudo cargar el PDF', e);
          setPdfFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fetchUrl, isPdf]);

  // DOCX render (in-app)
  const [docxHtmlId] = useState(() => `docx-${Math.random().toString(36).slice(2)}`);
  const [docxFailed, setDocxFailed] = useState(false);
  useEffect(() => {
    if (!isDocx) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    setDocxFailed(false);
    (async () => {
      try {
        const r = await fetch(inlineUrl, { credentials: 'same-origin', cache: 'no-store' });
        if (!r.ok) throw new Error(`DOCX ${r.status}`);
        const blob = await r.blob();
        if (cancelled) return;
        const container = document.getElementById(docxHtmlId);
        if (!container) return;
        container.innerHTML = '';
        await renderAsync(blob, container, undefined, {
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          className: 'docx-view',
          ignoreFonts: false,
        });
      } catch (e) {
        if (!cancelled) {
          console.warn('[FileViewer] no se pudo leer el Word', e);
          setDocxFailed(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [inlineUrl, isDocx, docxHtmlId]);

  if (isPdf) {
    return (
      <ExpandBox title={displayName} quietTitle>
        <div className="stack fv">
          {loading ? (
            <p className="fv-status" role="status">
              Abriendo el PDF…
            </p>
          ) : null}
          {pdfFailed && !loading ? (
            <ViewerFail
              what="este PDF"
              open={url}
              openLabel="Abrir PDF"
              download={url}
              downloadName={displayName}
              extra={originalButton}
            />
          ) : null}
          {!pdfFailed && pdfSrc ? (
            <div className="docview">
              {pdfOnCanvas ? (
                <PdfPages src={pdfSrc} title={displayName} onFail={() => setPdfFailed(true)} />
              ) : (
                <iframe
                  title={displayName}
                  src={`${pdfSrc}#toolbar=1&navpanes=0`}
                  className="docview__frame"
                  onError={() => setPdfFailed(true)}
                />
              )}
            </div>
          ) : null}
          {!pdfFailed ? (
            <div className="row fv-actions">
              <a className="btn-quiet" href={url} target="_blank" rel="noreferrer">
                Abrir PDF
              </a>
              <a className="btn-quiet" href={url} download={displayName}>
                Descargar
              </a>
              {originalButton}
            </div>
          ) : null}
          {error ? (
            <p className="fv-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </ExpandBox>
    );
  }

  if (isDocx) {
    return (
      <ExpandBox title={displayName} quietTitle>
        <div className="stack fv">
          {loading ? (
            <p className="fv-status" role="status">
              Abriendo el documento…
            </p>
          ) : null}
          {docxFailed ? (
            <ViewerFail
              what="este documento"
              open={url}
              openLabel="Descargar documento"
              download={url}
              downloadName={displayName}
              extra={originalButton}
            />
          ) : null}
          <div className="docview panel-body" hidden={docxFailed}>
            <div id={docxHtmlId} />
          </div>
          {!docxFailed ? (
            <div className="row fv-actions">
              <a className="btn-quiet" href={url} target="_blank" rel="noreferrer">
                Descargar {displayName}
              </a>
              {originalButton}
            </div>
          ) : null}
          {error ? (
            <p className="fv-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </ExpandBox>
    );
  }

  if (isImage) {
    return (
      <ExpandBox title={displayName} quietTitle>
        <div className="docview docview--image panel-body">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={displayName} />
        </div>
        {originalButton ? (
          <div className="row">
            {originalButton}
            {error ? (
              <span className="fv-error" role="alert">
                {error}
              </span>
            ) : null}
          </div>
        ) : null}
      </ExpandBox>
    );
  }

  if (isExcel) {
    // Usa el mismo renderizador que el editor, en modo solo lectura.
    return <SheetEditor url={inlineUrl} fileName={displayName} canEdit={false} onSave={async () => undefined} />;
  }

  return (
    <div className="row">
      <a className="btn ghost btn-sm" href={url} target="_blank" rel="noreferrer">
        Abrir {displayName}
      </a>
      {originalButton}
      {originalButton && error ? (
        <span className="fv-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Un solo estado cuando el visor no puede mostrar el archivo: qué pasó en una línea y las dos
 * salidas (abrir en otra pestaña como principal, descargar como contorno). Sin códigos.
 */
function ViewerFail({
  what,
  open,
  openLabel,
  download,
  downloadName,
  extra,
}: {
  extra?: React.ReactNode;
  what: string;
  open: string;
  openLabel: string;
  download: string;
  downloadName: string;
}) {
  return (
    <div className="fv-fail" role="alert">
      <p className="fv-fail__text">No pudimos mostrar {what} aquí. Ábrelo o descárgalo.</p>
      <div className="fv-fail__acts">
        <a className="btn btn-sm" href={open} target="_blank" rel="noreferrer">
          {openLabel}
        </a>
        {openLabel.startsWith('Descargar') ? null : (
          <a className="btn ghost btn-sm" href={download} download={downloadName}>
            Descargar
          </a>
        )}
        {extra}
      </div>
    </div>
  );
}
