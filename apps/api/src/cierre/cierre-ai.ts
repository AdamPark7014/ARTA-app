import Anthropic from '@anthropic-ai/sdk';
import { ServiceUnavailableException } from '@nestjs/common';
import type { CierreRow, Concentrado } from './cierre-math';

/**
 * La IA del cierre (minuta 09-12-2026, BORRADOR). Usa la API de Claude con la clave `ANTHROPIC_API_KEY` del
 * servidor; sin clave, la plataforma dice que la IA no está configurada y todo lo demás sigue funcionando.
 * Si Claude declina una petición, el servidor la reintenta con el modelo de respaldo (`fallbacks: "default"`).
 */
export const CIERRE_MODEL = 'claude-opus-5-5';

const SYSTEM = `Eres el analista de ARTA Producciones, una empresa que produce conciertos y eventos en México.
Escribes en español sencillo, para la dirección, sin tecnicismos. Usa solo los datos que se te dan; si falta un dato,
dilo en una línea en lugar de suponerlo. Cifras en pesos mexicanos con separador de miles. Sin tablas Markdown.`;

export function aiConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY?.trim();
}

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!aiConfigured()) {
    throw new ServiceUnavailableException(
      'La IA todavía no está configurada: falta la clave de la API de Claude en el servidor.',
    );
  }
  client ??= new Anthropic();
  return client;
}

async function ask(prompt: string): Promise<{ text: string; model: string }> {
  const response = await anthropic().beta.messages.create({
    model: CIERRE_MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium' },
    system: SYSTEM,
    messages: [{ role: 'user', content: prompt }],
  });
  if (response.stop_reason === 'refusal') {
    throw new ServiceUnavailableException('La IA no pudo redactar este cierre. Inténtalo más tarde.');
  }
  const text = response.content
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('')
    .trim();
  return { text, model: response.model };
}

type ClosingExtra = {
  notes?: string | null;
  artist?: string | null;
  capacity?: number | null;
  partners?: string | null;
  adendums?: { to: string; amount: number }[];
};

export function eventPrompt(row: CierreRow, extra: ClosingExtra): string {
  return `Redacta el cierre del evento en 4 partes cortas: «Resumen», «Números» (incluye ocupación = asistentes / aforo, el reparto entre socios si viene y cuánto se pidió pagar a la boletera y a quién), «Qué salió bien / qué cuidar» y «Pendientes».
Máximo 220 palabras.

Datos del evento:
${JSON.stringify(
  {
    ...row,
    artista: extra.artist ?? null,
    aforo: extra.capacity ?? null,
    sociosYPorcentajes: extra.partners ?? null,
    pedidoALaBoleteraPorPersona: extra.adendums ?? [],
    notasDeQuienCierra: extra.notes ?? null,
  },
  null,
  2,
)}

Reglas de la empresa: inversión = órdenes de compra autorizadas o pagadas; adendums = lo que paga la boletera a terceros;
resultado = venta − inversión; nivel alta/media/baja = ganancia ≥ 10 %, en medio, pérdida ≥ 10 % sobre la inversión.`;
}

export function yearPrompt(c: Concentrado, entity: string): string {
  return `Haz el concentrado anual ${c.year} de ${entity} para la dirección: «Resumen del año» (3-4 líneas), «Lo mejor»,
«Lo que más costó», «Por ciudad y auditorio» y «Recomendaciones» (máximo 3). Máximo 350 palabras.
Si hay eventos realizados sin venta capturada, dilo al inicio.

Datos:
${JSON.stringify(c, null, 2)}`;
}

export const writeEventClosing = (row: CierreRow, extra: ClosingExtra) =>
  ask(eventPrompt(row, extra));
export const writeYearReport = (c: Concentrado, entity: string) => ask(yearPrompt(c, entity));
