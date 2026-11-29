'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ROLE_LABELS } from '@arta/rbac';
import { AccessCard } from '../../_components/AccessCard';
import { Field, focusFirstInvalid } from '@/components/ui/Field';
import { Pill } from '@/components/ui/Lite';
import { Skeleton } from '@/components/ui/LoadState';
import { FlashMessage } from '@/components/ui/PageChrome';
import { ApiError, NETWORK_MESSAGE, messageForStatus, userMessage } from '@/lib/api';
import { fullDateTime } from '@/lib/format';

type Preview = {
  email: string;
  roleKey: string;
  entities: string[];
  expiresAt: string;
  organization: { id: string; name: string; slug: string; plan: string };
  existingAccount: boolean;
};

type Errors = { fullName?: string; password?: string; password2?: string };

const ENTITY_LABELS: Record<string, string> = {
  ARTA: 'Arta Producciones',
  EXPLANADA: 'Auditorio Arema · Explanada',
};

function roleLabel(key: string) {
  return ROLE_LABELS[key as keyof typeof ROLE_LABELS] || 'Equipo';
}

function entityLabel(key: string) {
  return ENTITY_LABELS[key] || key;
}

/** Igual que `api()` pero sin sesión: el mensaje sale de `messageForStatus`, nunca «Error 500». */
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError(NETWORK_MESSAGE, 0, null);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(messageForStatus(res.status, data, init?.method ?? 'GET'), res.status, data);
  return data as T;
}

/**
 * Invitación al panel: quién te invita, con qué rol y en qué unidades, y el formulario para crear
 * tu acceso. Los errores se dicen junto al campo (sin burbujas del navegador) y la falla del
 * servidor en una línea que dice qué hacer.
 */
export default function AcceptInvitePage() {
  const params = useParams();
  const token = params.token as string;
  const router = useRouter();
  const formRef = useRef<HTMLFormElement | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [form, setForm] = useState({ fullName: '', password: '', password2: '', title: '' });

  useEffect(() => {
    setLoading(true);
    call<Preview>(`/invites/${encodeURIComponent(token)}`)
      .then(setPreview)
      .catch((e) => {
        const status = e instanceof ApiError ? e.status : -1;
        setLoadError(
          status === 404 || status === 410 || status === 400
            ? 'El enlace venció o ya se usó. Pide a quien te invitó que te mande uno nuevo.'
            : userMessage(e, 'abrir la invitación'),
        );
      })
      .finally(() => setLoading(false));
  }, [token]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    if (form.fullName.trim().length < 2) next.fullName = 'Escribe tu nombre completo.';
    if (form.password.length < 8) next.password = 'Usa al menos 8 caracteres.';
    if (!next.password && form.password !== form.password2) next.password2 = 'Las contraseñas no coinciden.';
    setErrors(next);
    setError('');
    if (Object.keys(next).length) {
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      return;
    }
    setSaving(true);
    try {
      await call(`/invites/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ fullName: form.fullName.trim(), password: form.password, title: form.title.trim() }),
      });
      router.replace('/dashboard');
    } catch (err) {
      setError(userMessage(err, 'crear tu acceso'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <AccessCard wide label="Invitación al panel">
        <Skeleton shape="text" count={4} label="Revisando la invitación" />
      </AccessCard>
    );
  }

  if (!preview) {
    return (
      <AccessCard label="Invitación al panel">
        <h1 className="acc__title">Esta invitación ya no sirve</h1>
        <p className="acc__text">{loadError}</p>
        <div className="acc__actions">
          <Link className="btn" href="/login">
            Ir a entrar
          </Link>
        </div>
      </AccessCard>
    );
  }

  return (
    <AccessCard wide label="Invitación al panel">
      <h1 className="acc__title">Únete a {preview.organization.name}</h1>
      <p className="acc__text">
        Tu acceso será con <strong>{preview.email}</strong>.
      </p>
      <div className="acc__meta">
        <Pill tone="quiet">{roleLabel(preview.roleKey)}</Pill>
        <span>{preview.entities.map(entityLabel).join(' · ')}</span>
      </div>
      {preview.expiresAt ? <p className="acc__ref">El enlace vale hasta el {fullDateTime(preview.expiresAt)}.</p> : null}
      {preview.existingAccount ? (
        <FlashMessage variant="info">Ya tienes cuenta con este correo: al aceptar cambias tu organización y tu contraseña.</FlashMessage>
      ) : null}

      <form ref={formRef} className="acc__form" onSubmit={onSubmit} noValidate>
        <Field label="Nombre completo" error={errors.fullName}>
          <input
            className="field"
            autoComplete="name"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            autoFocus
          />
        </Field>
        <Field label="Puesto" optional hint="Así te verá el equipo en tareas y formatos.">
          <input
            className="field"
            autoComplete="organization-title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Ej. Coordinación de producción"
          />
        </Field>
        <div className="acc__pair">
          <div className={`fieldx ${errors.password ? 'is-invalid' : ''}`.trim()}>
            <label className="fieldx__label" htmlFor="inv-password">
              Contraseña
            </label>
            <div className="pass-field">
              <input
                id="inv-password"
                className="field"
                type={showPass ? 'text' : 'password'}
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? 'inv-password-err' : 'inv-password-hint'}
              />
              <button
                type="button"
                className="pass-toggle"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-controls="inv-password"
                aria-pressed={showPass}
              >
                {showPass ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
            {errors.password ? (
              <p className="fieldx__error" id="inv-password-err" role="alert">
                {errors.password}
              </p>
            ) : (
              <p className="fieldx__hint" id="inv-password-hint">
                Al menos 8 caracteres.
              </p>
            )}
          </div>
          <Field label="Confirma la contraseña" error={errors.password2}>
            <input
              className="field"
              type={showPass ? 'text' : 'password'}
              autoComplete="new-password"
              value={form.password2}
              onChange={(e) => setForm({ ...form, password2: e.target.value })}
            />
          </Field>
        </div>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button className="btn btn-login" type="submit" disabled={saving} aria-busy={saving || undefined}>
          {saving ? 'Creando tu acceso…' : 'Aceptar e ingresar'}
        </button>
      </form>
      <p className="acc__foot">
        <Link href="/login">¿Ya tienes acceso? Entra aquí</Link>
      </p>
    </AccessCard>
  );
}
