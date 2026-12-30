import { redirect } from 'next/navigation';

/** Finanzas pasó a Administración (30-12-2026): las ligas viejas siguen abriendo. */
export default function FinanzasPage() {
  redirect('/administracion?vista=comprobantes');
}
