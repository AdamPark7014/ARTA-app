/**
 * Vocabulario de riesgo de los formatos, uno solo en todo el panel (textos-36):
 * Crítico (vencido o a punto, sin terminar) · Por revisar (avanza, pero falta) · Al día.
 */
export type RiskLevel = 'critical' | 'watch' | 'healthy';

export const RISK_LABEL: Record<RiskLevel, string> = {
  critical: 'Crítico',
  watch: 'Por revisar',
  healthy: 'Al día',
};

/** En plural y minúscula, para frases: «3 críticos, 2 por revisar y 5 al día». */
export const RISK_PLURAL: Record<RiskLevel, string> = {
  critical: 'críticos',
  watch: 'por revisar',
  healthy: 'al día',
};

export const RISK_LEVELS: RiskLevel[] = ['critical', 'watch', 'healthy'];
