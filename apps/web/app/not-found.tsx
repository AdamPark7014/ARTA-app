import Link from 'next/link';
import { AccessCard } from '@/app/(auth)/_components/AccessCard';
import { AuthEntityTheme } from '@/components/app-shell/AuthEntityTheme';
import { PANEL_THEME_SCRIPT } from '@/lib/entity-theme';

/**
 * Una dirección que no existe: se dice claro, con la marca y la letra del panel (no la del sitio
 * público), y se ofrece la salida. Sin «404» a la vista: el código no le dice nada a nadie.
 */
export default function NotFound() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: PANEL_THEME_SCRIPT }} />
      <AuthEntityTheme panel />
      <AccessCard label="Página no encontrada">
        <h1 className="acc__title">Esta página no existe</h1>
        <p className="acc__text">El enlace puede ser viejo o lo que buscabas se movió. Desde Inicio lo encuentras.</p>
        <div className="acc__actions">
          <Link className="btn" href="/dashboard">
            Ir a Inicio
          </Link>
          <Link className="btn-quiet" href="/events">
            Ver eventos
          </Link>
        </div>
      </AccessCard>
    </>
  );
}
