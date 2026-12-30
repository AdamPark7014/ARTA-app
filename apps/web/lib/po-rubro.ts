/** Rubros conocidos de OC. «Otro» se especifica escribiendo el nombre. */

export const PO_RUBRO_KEYS = [
  'audio',
  'luces',
  'planta_luz',
  'hospedaje',
  'transporte',
  'catering',
  'artes',
  'publicidad',
  'otro',
] as const;

export type PoRubroKey = (typeof PO_RUBRO_KEYS)[number];

export const PO_RUBRO_LABELS: Record<PoRubroKey, string> = {
  audio: 'Audio',
  luces: 'Luces',
  planta_luz: 'Planta de luz',
  hospedaje: 'Hospedaje',
  transporte: 'Transporte',
  catering: 'Catering',
  artes: 'Artes',
  publicidad: 'Publicidad / campaña',
  otro: 'Otro (especificar)',
};

const KNOWN = new Set<string>(PO_RUBRO_KEYS.filter((k) => k !== 'otro'));

export function isKnownPoRubro(v: string): boolean {
  return KNOWN.has(v);
}

/** Etiqueta legible: catálogo o el texto libre que guardaron. */
export function poRubroLabel(rubro?: string | null): string {
  if (!rubro) return 'Sin rubro';
  if (rubro === 'otro') return 'Otro';
  if ((PO_RUBRO_KEYS as readonly string[]).includes(rubro)) {
    return PO_RUBRO_LABELS[rubro as PoRubroKey];
  }
  return rubro;
}

/** Cómo rellenar el select + campo libre a partir del valor guardado. */
export function parsePoRubro(rubro?: string | null): { key: PoRubroKey; other: string } {
  if (!rubro) return { key: 'audio', other: '' };
  if (isKnownPoRubro(rubro)) return { key: rubro as PoRubroKey, other: '' };
  return { key: 'otro', other: rubro === 'otro' ? '' : rubro };
}

/**
 * Valor que se manda al API. Si eligieron «Otro», tiene que venir el texto;
 * si no, se guarda la clave del catálogo.
 */
export function resolvePoRubro(key: string, other: string): string | null {
  if (key !== 'otro') return key;
  const t = other.trim();
  if (!t || t.toLowerCase() === 'otro') return null;
  return t;
}

/** El cierre agrupa por rubro: sale del concepto del pago para no preguntarlo dos veces. */
const RUBRO_BY_WORD: Array<[RegExp, PoRubroKey]> = [
  [/transport|flete|vuelo|avion|camioneta|gasolina|casetas/, 'transporte'],
  [/hospedaje|hotel/, 'hospedaje'],
  [/planta/, 'planta_luz'],
  [/audio|sonido|bocina|microfon/, 'audio'],
  [/\bluz\b|luces|ilumina/, 'luces'],
  [/catering|comida|aliment|camerino/, 'catering'],
  [/public|campan|espectacular|radio|redes|volante|pendon/, 'publicidad'],
  [/artista|honorario|liquidacion|musico/, 'artes'],
];

export function rubroOfConcept(concept: string): string {
  const text = concept.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const hit = RUBRO_BY_WORD.find(([re]) => re.test(text));
  if (hit) return hit[1];
  return /\brider\b/.test(text) ? 'Rider' : 'Varios';
}
