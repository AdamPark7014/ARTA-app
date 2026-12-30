export type SigPayload = {
  signerName?: string;
  imageDataUrl?: string;
  signedAt?: string;
};

export type ChecklistVersion = {
  id: string;
  createdAt: string;
  note?: string | null;
  editedBy?: { fullName: string } | null;
};

export type DocStatus = 'DRAFT' | 'REVIEW' | 'APPROVED' | 'SEALED';

export type Checklist = {
  id: string;
  title: string;
  progressPct: number;
  /** Contador de revisiones y token de bloqueo optimista. */
  revision?: number;
  status?: DocStatus;
  sealedAt?: string | null;
  sealedBy?: { fullName: string } | null;
  approvedAt?: string | null;
  submittedAt?: string | null;
  lastEditedAt?: string | null;
  lastEditedBy?: { fullName: string } | null;
  /** En `GET /checklists/:id` llega el template completo; en la lista del evento viene solo { key }. */
  template?: { id?: string; key: string; name?: string };
  pdfUrl?: string | null;
  pdfGeneratedAt?: string | null;
  /** Dónde quedó cada dato dentro del PDF, para escribir encima del documento */
  pdfFieldsJson?: {
    pageWidth: number;
    pageHeight: number;
    fields: Array<{
      sectionId: string;
      itemId: string;
      type: 'check' | 'value';
      page: number;
      x: number;
      y: number;
      w: number;
      h: number;
    }>;
  } | null;
  /** Quién debe llenarlo y para cuándo (21-11-2026). */
  ownerId?: string | null;
  owner?: { id: string; fullName: string } | null;
  dueAt?: string | null;
  deliveredAt?: string | null;
  deliveredBy?: { fullName: string } | null;
  deliveredSignature?: SigPayload | null;
  authorizedAt?: string | null;
  authorizedBy?: { fullName: string } | null;
  authorizedSignature?: SigPayload | null;
  versions?: ChecklistVersion[];
  /**
   * Solo viene en `GET /checklists/:id`. La LISTA del evento no lo trae: era
   * el 72 % del payload y se volvía a bajar en cada guardado.
   */
  dataJson?: ChecklistData;
  
};

/**
 * Tipos de campo de un formato (espejo de `apps/api/src/common/format-schema.ts`):
 * check · text · longtext · number · date · time · yesno · select · table ·
 * attachment · signature · paragraph (texto fijo del documento: el texto es
 * `label`, no se captura ni cuenta para el avance).
 */
export type ChecklistColumn = {
  id: string;
  label: string;
  type?: 'text' | 'number' | 'money' | 'time' | 'date';
  width?: number;
  /** Se suma en el pie de la tabla. */
  total?: boolean;
  /** Viene escrita desde la plantilla (actividad, concepto): no cuenta como captura. */
  prefilled?: boolean;
};

export type ChecklistRow = Record<string, string | number | null>;

/**
 * Un archivo de una galería (adjunto con `multiple`): foto, video o link a un
 * álbum. Espejo de `FormatAttachmentFile` del API (junta 23-10-2026: fotos y
 * videos de los recorridos de seguridad).
 */
export type ChecklistAttachmentFile = {
  fileId?: string | null;
  name?: string | null;
  url?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
  /** Cuándo se agregó (ISO). */
  at?: string | null;
};

export type MediaKind = 'image' | 'video' | 'link' | 'file';

export type ChecklistItem = {
  id: string;
  label: string;
  type?: string;
  done?: boolean;
  /** Nota corta junto a una casilla (proveedor, quién, cuándo…). */
  note?: string | null;
  value?: string | number | null;
  options?: string[];
  /** Tabla. */
  columns?: ChecklistColumn[];
  rows?: ChecklistRow[];
  minRows?: number;
  totalLabel?: string;
  /** Adjunto del formato (EventFile.id); el nombre o link queda en `value`. */
  fileId?: string | null;
  /** Adjunto que admite varios archivos (galería de fotos y videos). */
  multiple?: boolean;
  /** Archivos de la galería, en el orden en que se agregaron. */
  files?: ChecklistAttachmentFile[];
  /** `media` = el selector ofrece fotos y videos (cámara del teléfono). */
  accept?: 'media' | 'any';
  /** No cuenta para el avance si está vacío. */
  optional?: boolean;
  /** Se rellenó desde el evento al crear el formato. */
  bind?: string;
  /** Ancho en el encabezado (de 12 columnas). */
  cols?: number;
  placeholder?: string;
};

export type ChecklistSection = {
  id: string;
  title: string;
  items: ChecklistItem[];
  /** `header`: datos del show en rejilla · `columns`: casillas a dos columnas. */
  layout?: 'list' | 'columns' | 'header';
};

export const YES_LABEL = 'SÍ';
export const NO_LABEL = 'NO';

export function isCheckItem(it: Pick<ChecklistItem, 'type'>): boolean {
  return it.type === 'check' || !it.type;
}

function hasText(value: unknown): boolean {
  return value !== null && value !== undefined && String(value).trim() !== '';
}

/** Renglones de una tabla con algo escrito. */
export function tableRowsWithContent(rows?: ChecklistRow[] | null): ChecklistRow[] {
  return (Array.isArray(rows) ? rows : []).filter((r) => !!r && Object.values(r).some(hasText));
}

/** Texto fijo del documento (condiciones, aceptación): se lee, no se captura. */
export function isParagraphItem(it: Pick<ChecklistItem, 'type'>): boolean {
  return it.type === 'paragraph';
}

/** Renglones con algo capturado: lo que trae escrito la plantilla (columnas `prefilled`) no cuenta. */
export function capturedRows(it: Pick<ChecklistItem, 'rows' | 'columns'>): ChecklistRow[] {
  const fixed = new Set((it.columns || []).filter((c) => c.prefilled).map((c) => c.id));
  return tableRowsWithContent(it.rows).filter(
    (row) => !fixed.size || Object.entries(row).some(([key, value]) => !fixed.has(key) && hasText(value)),
  );
}

const IMAGE_EXT = /\.(jpe?g|png|gif|webp|heic|heif)$/i;
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|3gp)$/i;
const isHttpUrl = (value: unknown) => typeof value === 'string' && /^https?:\/\/\S+$/i.test(value.trim());

/** Foto, video, link o archivo (espejo de `mediaKind` del API). */
export function mediaKind(file: Pick<ChecklistAttachmentFile, 'mimeType' | 'name' | 'url' | 'fileId'>): MediaKind {
  const mime = String(file.mimeType ?? '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  const name = String(file.name ?? '');
  const path = String(file.url ?? '').split(/[?#]/)[0];
  if (IMAGE_EXT.test(name) || IMAGE_EXT.test(path)) return 'image';
  if (VIDEO_EXT.test(name) || VIDEO_EXT.test(path)) return 'video';
  if (!file.fileId && isHttpUrl(file.url)) return 'link';
  return 'file';
}

/** Los archivos de un adjunto: el de uno (`value` + `fileId`) primero y luego la galería, sin repetir. */
export function attachmentFiles(it: Pick<ChecklistItem, 'value' | 'fileId' | 'files'>): ChecklistAttachmentFile[] {
  const out: ChecklistAttachmentFile[] = [];
  const seen = new Set<string>();
  const push = (f: ChecklistAttachmentFile) => {
    const key = f.fileId ? `id:${f.fileId}` : f.url ? `url:${String(f.url).trim()}` : '';
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(f);
  };
  if (hasText(it.fileId)) push({ fileId: String(it.fileId), name: hasText(it.value) ? String(it.value).trim() : null });
  else if (isHttpUrl(it.value)) push({ url: String(it.value).trim(), name: String(it.value).trim() });
  for (const f of Array.isArray(it.files) ? it.files : []) {
    if (!f || typeof f !== 'object') continue;
    push({ ...f, fileId: hasText(f.fileId) ? String(f.fileId) : null, url: hasText(f.url) ? String(f.url).trim() : null });
  }
  return out;
}

/** «4 fotos · 1 video». */
export function gallerySummary(files: Array<Pick<ChecklistAttachmentFile, 'mimeType' | 'name' | 'url' | 'fileId'>>): string {
  const n = { image: 0, video: 0, link: 0, file: 0 };
  for (const f of files) n[mediaKind(f)] += 1;
  const parts: string[] = [];
  if (n.image) parts.push(`${n.image} ${n.image === 1 ? 'foto' : 'fotos'}`);
  if (n.video) parts.push(`${n.video} ${n.video === 1 ? 'video' : 'videos'}`);
  if (n.link) parts.push(`${n.link} ${n.link === 1 ? 'link' : 'links'}`);
  if (n.file) parts.push(`${n.file} ${n.file === 1 ? 'archivo' : 'archivos'}`);
  return parts.join(' · ');
}

/** Misma regla que el servidor (`isFormatItemComplete`). */
export function isItemDone(it: ChecklistItem): boolean {
  if (isCheckItem(it)) return !!it.done;
  if (it.type === 'table') return capturedRows(it).length > 0;
  if (it.type === 'attachment') return hasText(it.value) || hasText(it.fileId) || attachmentFiles(it).length > 0;
  if (it.type === 'signature' || isParagraphItem(it)) return true;
  return hasText(it.value);
}

/** Un ítem opcional vacío no cuenta para el avance; firmas y texto fijo, nunca. */
export function isScoringItem(it: ChecklistItem): boolean {
  if (it.type === 'signature' || isParagraphItem(it)) return false;
  return !it.optional || isItemDone(it);
}

/** Cómo se llama cada pad de firma en este formato (espejo de `signatureLabels` del API). */
export function signatureLabels(data?: ChecklistData | null): { delivered: string; authorized: string } {
  const firmas = (data?.sections || []).find((s) => s.id === 'firmas');
  const label = (id: string, fallback: string) =>
    firmas?.items?.find((i) => i.id === id && i.type === 'signature')?.label?.trim() || fallback;
  return { delivered: label('firma_entregado', 'Entregado'), authorized: label('firma_autorizado', 'Autorizado') };
}

/** El contenido del formato. Llega con el formato abierto, no con la lista. */
export type ChecklistData = { sections: ChecklistSection[] };

/**
 * Partida de OC. `unitPrice` puede venir vacío mientras se captura: el «0»
 * pintado en el campo era una de las correcciones de la junta 11-09-2026.
 */
export type PoLine = {
  id?: string;
  concept: string;
  qty: number | null;
  unitPrice: number | null;
  total?: number;
};

export type Po = {
  id: string;
  rubro: string;
  vendorName?: string | null;
  description?: string | null;
  amount: string | number;
  status: string;
  /** EFECTIVO | TRANSFERENCIA | DEPOSITO; ADENDUM marca un addendum. Cheque, tarjeta y otro, solo en órdenes viejas. */
  paymentMethod?: string | null;
  /** CLABE o número de cuenta, banco y concepto de la transferencia. */
  payAccount?: string | null;
  payBank?: string | null;
  payReference?: string | null;
  /** Firma de entregado; la imagen solo viene al abrir una orden. */
  signature?: { signerName: string; signedAt: string; imageDataUrl?: string } | null;
  /** Addendum: cómo se paga, a quién, a qué cuenta y su imagen o PDF. El monto es el total de la orden. */
  adendumMethod?: string | null;
  adendumPerson?: string | null;
  adendumAccount?: string | null;
  adendumFileUrl?: string | null;
  adendumFileName?: string | null;
  /** Machote: PROVEEDOR u OTRO. */
  payeeType?: string | null;
  /** El total lleva IVA encima del subtotal de partidas. */
  withIva?: boolean | null;
  lines?: PoLine[];
  proofs?: Array<{ id: string; fileUrl: string; label?: string | null; amount?: number | string | null }>;
  createdAt?: string;
  authorizedAt?: string | null;
  paidAt?: string | null;
  /** Quién la pidió: con él, «Orden rechazada» ofrece escribirle por el chat. */
  createdById?: string | null;
  createdBy?: { fullName: string } | null;
  authorizedBy?: { fullName: string } | null;
};

/** DRAFT → REVIEW → AUTHORIZED → PAID (campaña y campaña de convenios). */
export type ReviewStatus = 'DRAFT' | 'REVIEW' | 'AUTHORIZED' | 'PAID';

export type CampaignData = {
  channels?: string;
  budget?: number;
  mediaPlan?: string;
  creatives?: string;
  timeline?: string;
  /** Conceptos de la campaña: cantidad, fechas y precio interno / externo. */
  concepts?: CampaignConceptRow[];
  /**
   * Notas finales con fecha, opcionales (junta 23-10-2026): «Válida del … al
   * …», fecha límite de pago… Salen al pie de los PDFs interna y externa.
   */
  finalNotes?: CampaignFinalNote[];
  /** Campaña de convenios: zonas con cantidad, precio y total. */
  convenios?: ConvenioRow[];
};

/** Nota final de la campaña: una fecha, un rango o ninguna, y el texto. */
export type CampaignFinalNote = {
  from?: string | null;
  to?: string | null;
  text: string;
};

/** Fila de la campaña publicitaria. */
export type CampaignConceptRow = {
  concept: string;
  /** Cantidad de piezas / periodos. Default 1. */
  qty?: number | null;
  /** Cuándo corre el concepto (YYYY-MM-DD) — alimenta el calendario. */
  from?: string | null;
  to?: string | null;
  precioInterno?: number | null;
  precioExterno?: number | null;
  /** Legado: filas de convenio que vivían en la misma tabla. */
  convenio?: boolean;
  description?: string;
  /** Legado: si false, no entraba a la hoja. */
  included?: boolean;
};

/** Zona de un convenio: cortesías de esa zona, con su precio. */
export type ConvenioZone = {
  zona: string;
  qty?: number | null;
  price?: number | null;
};

/**
 * Convenio de la campaña de convenios: se paga en especie, sin precio
 * interno/externo. Desde el 23-10-2026 lleva varias zonas (`zonas`).
 */
export type ConvenioRow = {
  concept: string;
  description?: string;
  zonas?: ConvenioZone[];
  /** Formato anterior: una sola zona en el renglón. Se lee como `zonas: [{…}]`. */
  zona?: string;
  qty?: number | null;
  price?: number | null;
};

export type TicketZoneRow = { zona: string; aforo: number; precio: number; sold?: number };

export type TicketingSetup = {
  id: string;
  boletera: string;
  logoUrl?: string | null;
  holdUntil?: string | null;
  artist?: string | null;
  promoter?: string | null;
  venue?: string | null;
  notes?: string | null;
  zonesJson: TicketZoneRow[];
  /** Junta 11-09-2026 — «Creación de boletera». */
  artsUrl?: string | null;
  dateLabel?: string | null;
  functions?: number | null;
  schedule?: string | null;
  description?: string | null;
  holdArtist?: number | null;
  holdPromoter?: number | null;
  holdVenue?: number | null;
  createdAt?: string;
  updatedAt?: string;
};

export type FinanceRow = { concept: string; type: 'income' | 'expense'; amount: number };
export type FinanceData = { rows: FinanceRow[]; totalIncome?: number; totalExpense?: number };

export type Task = {
  id: string;
  title: string;
  module?: string | null;
  detail?: string | null;
  status: string;
  dueAt?: string | null;
  seenAt?: string | null;
  submittedAt?: string | null;
  completionNote?: string | null;
  rejectionNote?: string | null;
  assigneeId?: string | null;
  assignee?: { id: string; fullName: string } | null;
  /** Todos los responsables, el principal primero (correcciones 30-09-2026). */
  assigneeIds?: string[];
  assignees?: Array<{ id: string; fullName: string }>;
  createdById?: string | null;
  createdBy?: { id: string; fullName: string } | null;
  approvedBy?: { id: string; fullName: string } | null;
  rejectedBy?: { id: string; fullName: string } | null;
  evidences?: Array<{ id: string; fileUrl: string; label?: string | null }>;
  activities?: Array<{
    id: string;
    action: string;
    detail?: string | null;
    createdAt: string;
    actor?: { id: string; fullName: string } | null;
  }>;
};

/** Etiqueta de `EventFile.module` — reexport desde file-modules. */
export {
  CAMPAIGN_FILE_MODULE,
  FINANCE_FILE_MODULE,
  CHECKLIST_FILE_MODULE,
  GENERAL_FILE_MODULE,
  OC_PROOF_FILE_MODULE,
  SPONSORS_FILE_MODULE,
  fileModuleLabel,
  fileKindLabel,
} from '@/lib/file-modules';

export type EventFile = EventDetail['files'][number];

export type Sponsor = {
  id: string;
  name: string;
  tier?: string | null;
  status?: string | null;
  contact?: string | null;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  contribution?: string | null;
  amount?: string | number | null;
  benefits?: string | null;
  deliverables?: string | null;
  paymentTerms?: string | null;
  validFrom?: string | null;
  validUntil?: string | null;
  notes?: string | null;
};

export type DirUser = { id: string; fullName: string; email: string };

export type EventCampaign = {
  id?: string;
  authorized: boolean;
  type: string;
  notes?: string | null;
  dataJson?: CampaignData | null;
  status?: ReviewStatus | string;
  submittedAt?: string | null;
  authorizedAt?: string | null;
  paidAt?: string | null;
  convenioStatus?: ReviewStatus | string;
  convenioSubmittedAt?: string | null;
  updatedAt?: string;
};

export type EventSlot = {
  id: string;
  kind: 'CHECKLIST' | 'CAMPAIGN' | 'CORRIDA' | 'PENDONES' | 'OC' | 'BOLETERA';
  checklistTemplateId?: string | null;
  status: 'INTERNAL' | 'REPLACED';
  replacedByFileId?: string | null;
  replacedAt?: string | null;
  note?: string | null;
};

export type EventDetail = {
  id: string;
  name: string;
  artist?: string | null;
  promoter?: string | null;
  venue?: string | null;
  city?: string | null;
  status: string;
  entity: string;
  campaignType: string;
  startsAt?: string | null;
  /** El API ya lo devolvía y lo aceptaba; el panel nunca lo miró. */
  endsAt?: string | null;
  /** Liga de la boletera externa; en Resumen se enseña embebida si la página lo permite. */
  boleteraUrl?: string | null;
  /** Arte del evento para la cartelera (minuta 09-12-2026); lo calcula el API. */
  posterUrl?: string | null;
  notes?: string | null;
  /** Junta 11-09-2026: descripción, horario y funciones del show. */
  description?: string | null;
  schedule?: string | null;
  functions?: number | null;
  createdBy?: { id: string; fullName: string } | null;
  checklists: Checklist[];
  purchaseOrders: Po[];
  financeRuns: Array<{ id: string; title: string; locked: boolean; dataJson: FinanceData | unknown }>;
  campaign?: EventCampaign | null;
  ticketingSetups?: TicketingSetup[];
  slots?: EventSlot[];
  files: Array<{
    id: string;
    fileName: string;
    url: string;
    kind?: string | null;
    /** Sección: campaign | finance | checklist | general | oc … */
    module?: string | null;
    mimeType?: string | null;
    sizeBytes?: number | null;
    /** Si cuelga de un formato concreto del evento. */
    checklistId?: string | null;
    /** `false` si el libro trae gráficas o tablas dinámicas: se ve, no se edita. */
    panelEditable?: boolean;
    panelBlockReason?: string | null;
    createdAt?: string;
    updatedAt?: string;
    version?: number;
  }>;
  tasks?: Task[];
  sponsors?: Sponsor[];
};

export type Tab =
  | 'overview'
  | 'checklists'
  | 'ocs'
  | 'finance'
  | 'campaign'
  | 'ticketing'
  | 'tasks'
  | 'sponsors'
  | 'files'
  | 'adendum'
  | 'testigos';

/**
 * Lo que todo panel autónomo del evento recibe.
 *
 * Cada panel guarda por su cuenta y avisa con `onChanged` para que la página
 * recargue el evento; los mensajes van por `flash` a la barra común.
 */
export type EventPanelProps = {
  event: EventDetail;
  /** Evento cerrado o cancelado: todo en solo lectura. */
  closed: boolean;
  onChanged: () => Promise<void> | void;
  /** `action`: un enlace o una acción dentro del aviso («Escribirle», «Abrir el siguiente»). */
  flash: (text: string, variant?: 'success' | 'error' | 'info' | 'warn', action?: FlashAction) => void;
};

/** Enlace o acción que acompaña un aviso del evento. */
export type FlashAction = { label: string; href?: string; run?: () => void };

export const emptyFinance = (): FinanceData => ({
  rows: [
    { concept: 'Taquilla estimada', type: 'income', amount: 0 },
    { concept: 'Patrocinios', type: 'income', amount: 0 },
    { concept: 'Producción', type: 'expense', amount: 0 },
  ],
  totalIncome: 0,
  totalExpense: 0,
});

export function asFinance(data: unknown): FinanceData {
  const d = data as FinanceData | null;
  if (d?.rows?.length) return { rows: d.rows.map((r) => ({ ...r, amount: Number(r.amount || 0) })), totalIncome: d.totalIncome, totalExpense: d.totalExpense };
  return emptyFinance();
}
