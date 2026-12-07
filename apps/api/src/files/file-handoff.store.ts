import { randomBytes } from 'crypto';

/**
 * PDF generados en el navegador que la vista web de la app no puede bajar.
 *
 * La web arma algunos PDF en el cliente (OC, boletera, campaña, convenios) y
 * los baja con un enlace `blob:`. Safari, Chrome y Edge lo bajan; la vista web
 * de las apps no: WKWebView (iPhone) no tiene a dónde mandar una descarga
 * `blob:` y el WebView de Android no puede pedirle a su gestor de descargas una
 * URL que solo existe dentro de la página. Dentro de la app la web sube aquí el
 * archivo ya hecho y navega a una URL normal del mismo dominio, que las dos
 * apps ya saben abrir (vista previa con «Compartir» en iPhone, visor del
 * sistema en Android).
 *
 * Vive en memoria y unos minutos: el API corre en un solo contenedor y el
 * archivo es una copia de algo que la persona ya está viendo. Cada archivo solo
 * lo baja quien lo subió.
 */
export const HANDOFF_TTL_MS = 10 * 60_000;
export const HANDOFF_MAX_BYTES = 20 * 1024 * 1024;
/** Por persona: si alguien toca «Descargar» muchas veces, se van los más viejos. */
export const HANDOFF_MAX_PER_USER = 5;
/** Tope de todo el proceso, para que la memoria no crezca sin límite. */
export const HANDOFF_MAX_TOTAL_BYTES = 200 * 1024 * 1024;

export type HandoffFile = {
  token: string;
  userId: string;
  fileName: string;
  mimeType: string;
  bytes: Buffer;
  expiresAt: number;
};

export class FileHandoffStore {
  private files = new Map<string, HandoffFile>();

  constructor(private now: () => number = Date.now) {}

  put(input: { userId: string; fileName: string; mimeType: string; bytes: Buffer }): HandoffFile {
    this.prune();
    const file: HandoffFile = {
      ...input,
      token: randomBytes(24).toString('base64url'),
      expiresAt: this.now() + HANDOFF_TTL_MS,
    };
    this.files.set(file.token, file);
    this.trim(input.userId);
    return file;
  }

  /** null si no existe, ya venció o es de otra persona (no se distingue a propósito). */
  get(token: string, userId: string): HandoffFile | null {
    const file = this.files.get(token);
    if (!file) return null;
    if (file.expiresAt <= this.now()) {
      this.files.delete(token);
      return null;
    }
    return file.userId === userId ? file : null;
  }

  get size(): number {
    return this.files.size;
  }

  private prune() {
    const now = this.now();
    for (const [token, file] of this.files) {
      if (file.expiresAt <= now) this.files.delete(token);
    }
  }

  /** El Map conserva el orden de llegada: lo primero que se recorre es lo más viejo. */
  private trim(userId: string) {
    const mine = [...this.files.values()].filter((f) => f.userId === userId);
    for (const old of mine.slice(0, Math.max(0, mine.length - HANDOFF_MAX_PER_USER))) {
      this.files.delete(old.token);
    }
    let total = 0;
    for (const f of this.files.values()) total += f.bytes.length;
    for (const [token, f] of this.files) {
      if (total <= HANDOFF_MAX_TOTAL_BYTES || this.files.size <= 1) break;
      total -= f.bytes.length;
      this.files.delete(token);
    }
  }
}

/** Nombre seguro para la URL y para `Content-Disposition`; siempre termina en `.pdf`. */
export function handoffFileName(raw: string | undefined | null): string {
  const base = String(raw || '')
    .normalize('NFC')
    .replace(/\.pdf$/i, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return `${base || 'documento'}.pdf`;
}

/** Los PDF empiezan con `%PDF-` (se toleran unos bytes basura antes, como hacen los lectores). */
export function looksLikePdf(bytes: Buffer): boolean {
  return bytes.subarray(0, 1024).includes('%PDF-');
}
