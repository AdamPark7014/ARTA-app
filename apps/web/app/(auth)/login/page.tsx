'use client';

import { FormEvent, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { focusFirstInvalid } from '@/components/ui/Field';
import { LoadingBlock } from '@/components/ui/LoadingBlock';
import { ApiError, userMessage } from '@/lib/api';
import { useUser } from '@/lib/user-context';
import {
  ROOT_DOMAIN,
  entityFromHost,
  hostForEntity,
  panelLoginUrl,
  publicSiteUrl,
  safePanelPath,
} from '@/lib/domains';

type Step = 'password' | 'challenge' | 'enroll';
type Errors = { email?: string; password?: string; code?: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const noopSubscribe = () => () => {};

/**
 * El subdominio (arta.* / auditorio.*) solo se conoce en el navegador. En el servidor y en la
 * hidratación vale null y la pantalla pinta lo neutro; justo después, lo de la entidad. Antes se
 * calculaba con `typeof window` dentro del render y React rehacía el árbol (formularios-50).
 */
function useClientHost(): string | null {
  return useSyncExternalStore(
    noopSubscribe,
    () => window.location.hostname,
    () => null,
  );
}

/** Lo que pasó, en una línea que dice qué hacer. Nunca «contraseña incorrecta» si fue la red. */
function loginError(e: unknown, step: Step): { text: string; credentials: boolean } {
  const status = e instanceof ApiError ? e.status : e instanceof TypeError ? 0 : -1;
  if (status === 0 || status >= 500 || status === 408) {
    return { text: 'No pudimos conectar con el panel. Revisa tu internet e inténtalo otra vez.', credentials: false };
  }
  if (status === 429 || status === 423) {
    return { text: 'Demasiados intentos. Espera un minuto y vuelve a intentar.', credentials: false };
  }
  if (status === 401 || status === 400 || status === 422) {
    if (step === 'password') {
      return {
        text: 'El correo o la contraseña no coinciden. Si no la recuerdas, pide a dirección una nueva.',
        credentials: true,
      };
    }
    return {
      text: 'El código no coincide. Revisa que la hora de tu teléfono esté bien y escribe el código nuevo.',
      credentials: true,
    };
  }
  return { text: userMessage(e, step === 'password' ? 'entrar' : 'verificar el código'), credentials: false };
}

function LoginForm() {
  const { login, verify2fa, setupEnrollmentTotp, completeEnrollment, user, loading } = useUser();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safePanelPath(searchParams.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [enrollToken, setEnrollToken] = useState<string | null>(null);
  const [enrollQr, setEnrollQr] = useState<string | null>(null);
  const [enrollSecret, setEnrollSecret] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const host = useClientHost();

  useEffect(() => {
    if (!loading && user) router.replace(nextPath);
  }, [loading, user, router, nextPath]);

  const step: Step = enrollToken ? 'enroll' : challengeId ? 'challenge' : 'password';

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Safari (Llavero, códigos de verificación de Contraseñas/Mensajes) puede
    // rellenar los campos sin que React se entere: manda lo que de verdad está
    // escrito en el formulario, no solo lo que quedó en el estado.
    const fd = new FormData(e.currentTarget);
    const typedEmail = String(fd.get('email') ?? email);
    const typedPassword = String(fd.get('password') ?? password);
    // El código TOTP son solo dígitos; el autollenado puede traer «123 456» o «123-456».
    const typedCode = String(fd.get('code') ?? totpCode).replace(/\D/g, '');
    setEmail(typedEmail);
    setPassword(typedPassword);
    setTotpCode(typedCode);
    setError('');

    // Validación propia (sin burbujas del navegador, que salen en su idioma y tapan «Entrar»).
    const next: Errors = {};
    if (step === 'password') {
      if (!typedEmail.trim()) next.email = 'Escribe tu correo.';
      else if (!EMAIL_RE.test(typedEmail.trim())) next.email = 'Revisa el correo: le falta la @ o el dominio.';
      if (!typedPassword) next.password = 'Escribe tu contraseña.';
      else if (typedPassword.length < 6) next.password = 'La contraseña tiene al menos 6 caracteres.';
    } else if (typedCode.length !== 6) {
      next.code = 'Escribe los 6 dígitos del código.';
    }
    setErrors(next);
    if (Object.keys(next).length) {
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      return;
    }

    setBusy(true);
    try {
      if (enrollToken) {
        await completeEnrollment(enrollToken, typedCode);
        router.replace(nextPath);
        return;
      }
      if (challengeId) {
        await verify2fa(challengeId, typedCode);
        router.replace(nextPath);
        return;
      }
      const result = await login(typedEmail.trim().toLowerCase(), typedPassword);
      if ('requires2fa' in result && result.requires2fa) {
        setChallengeId(result.challengeId);
        return;
      }
      if ('requiresTotpEnrollment' in result && result.requiresTotpEnrollment) {
        const setup = await setupEnrollmentTotp(result.enrollToken);
        setEnrollToken(result.enrollToken);
        setEnrollQr(setup.qrDataUrl);
        setEnrollSecret(setup.secret);
        return;
      }
      router.replace(nextPath);
    } catch (err) {
      const { text, credentials } = loginError(err, step);
      setError(text);
      if (credentials) setErrors(step === 'password' ? { email: '', password: '' } : { code: '' });
    } finally {
      setBusy(false);
    }
  }

  function back() {
    setChallengeId(null);
    setEnrollToken(null);
    setEnrollQr(null);
    setEnrollSecret(null);
    setTotpCode('');
    setError('');
    setErrors({});
  }

  const hostEntity = host ? entityFromHost(host) : null;
  const isAudi = hostEntity === 'EXPLANADA';
  const title =
    step === 'enroll'
      ? 'Activa la verificación en dos pasos'
      : step === 'challenge'
        ? 'Verificación en dos pasos'
        : hostEntity === 'EXPLANADA'
          ? 'Panel Auditorio Arema'
          : hostEntity === 'ARTA'
            ? 'Panel Arta Producciones'
            : 'Acceso al panel';
  const sub =
    step === 'enroll'
      ? 'Tu organización pide verificación en dos pasos. Escanea el código con tu app autenticadora y escribe el código que te muestre.'
      : step === 'challenge'
        ? 'Escribe el código de seis dígitos que aparece ahora en tu app autenticadora.'
        : host && !hostEntity
          ? 'Entra desde el panel de Arta o del Auditorio con tu correo de trabajo.'
          : 'Entra con tu correo de trabajo.';
  // En el servidor no hay `window`: las ligas se arman igual en los dos lados hasta conocer el host.
  const links = host
    ? { arta: panelLoginUrl('ARTA'), audi: panelLoginUrl('EXPLANADA'), site: publicSiteUrl() }
    : {
        arta: `https://${hostForEntity('ARTA')}/login`,
        audi: `https://${hostForEntity('EXPLANADA')}/login`,
        site: `https://${ROOT_DOMAIN}/p/arta`,
      };
  const invalid = (k: keyof Errors) => (errors[k] !== undefined ? true : undefined);
  const describe = (k: keyof Errors) => (errors[k] ? `lg-${k}-err` : error ? 'lg-form-err' : undefined);

  return (
    <div className={`lg ${isAudi ? 'lg--audi' : 'lg--arta'}`}>
      <aside className="lg-brand">
        <div className="lg-brand__glow" aria-hidden />
        {isAudi ? null : <div className="lg-brand__photo" aria-hidden />}
        <div className="lg-brand__top">
          {isAudi ? (
            <div className="login-wordmark lg-wordmark" role="img" aria-label="Explanada · Auditorio Arema">
              <span className="lg-wordmark__mark" aria-hidden>
                Explanada
              </span>
              <span className="lg-wordmark__sub" aria-hidden>
                Auditorio Arema
              </span>
            </div>
          ) : (
            <Image
              src="/brand/arta-logo.png"
              alt="arta producciones — La experiencia del Show"
              width={176}
              height={96}
              priority
              className="lg-brand__logo"
            />
          )}
        </div>
        <div className="lg-brand__copy">
          <p className="lg-brand__tagline">La experiencia del Show</p>
          <p className="lg-brand__text">
            Eventos, formatos, órdenes de compra, boletera y sitio web: todo el trabajo del equipo en un solo lugar.
          </p>
        </div>
        <nav className="lg-brand__links" aria-label="Otros sitios">
          <Link href="/p/arta">Sitio web Arta</Link>
          <a href={links.arta}>Panel Arta</a>
          <a href={links.audi}>Panel Auditorio</a>
        </nav>
      </aside>

      <main className="lg-main">
        <div className="lg-card">
          <h1 className="lg-card__title">{title}</h1>
          <p className="lg-card__sub">{sub}</p>
          <form ref={formRef} className="form lg-form" onSubmit={onSubmit} autoComplete="on" noValidate>
            {step === 'password' ? (
              <>
                <div className={`fieldx ${errors.email !== undefined ? 'is-invalid' : ''}`.trim()}>
                  <label className="fieldx__label" htmlFor="lg-email">
                    Correo
                  </label>
                  <input
                    id="lg-email"
                    className="field"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    type="email"
                    name="email"
                    autoComplete="username"
                    inputMode="email"
                    placeholder="tu@correo.com"
                    autoFocus
                    aria-invalid={invalid('email')}
                    aria-describedby={describe('email')}
                  />
                  {errors.email ? (
                    <p className="fieldx__error" id="lg-email-err">
                      {errors.email}
                    </p>
                  ) : null}
                </div>
                <div className={`fieldx ${errors.password !== undefined ? 'is-invalid' : ''}`.trim()}>
                  <label className="fieldx__label" htmlFor="lg-password">
                    Contraseña
                  </label>
                  {/* El botón va junto al campo, fuera de la etiqueta: «Contraseña» no se llama «Contraseña Mostrar». */}
                  <div className="pass-field">
                    <input
                      id="lg-password"
                      className="field"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      type={showPass ? 'text' : 'password'}
                      name="password"
                      autoComplete="current-password"
                      placeholder="Tu contraseña"
                      aria-invalid={invalid('password')}
                      aria-describedby={describe('password')}
                    />
                    <button
                      type="button"
                      className="pass-toggle"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      aria-controls="lg-password"
                      aria-pressed={showPass}
                    >
                      {showPass ? 'Ocultar' : 'Mostrar'}
                    </button>
                  </div>
                  {errors.password ? (
                    <p className="fieldx__error" id="lg-password-err">
                      {errors.password}
                    </p>
                  ) : null}
                </div>
              </>
            ) : (
              <>
                {step === 'enroll' && enrollQr ? (
                  <div className="totp-enroll-qr">
                    {/* eslint-disable-next-line @next/next/no-img-element -- data: URL, no next/image benefit */}
                    <img src={enrollQr} alt="Código QR para activar la verificación en dos pasos" width={180} height={180} />
                    {enrollSecret ? (
                      <p className="totp-enroll-secret">
                        ¿No puedes escanear? Escribe esta clave en tu app: <code>{enrollSecret}</code>
                      </p>
                    ) : null}
                  </div>
                ) : null}
                <div className={`fieldx ${errors.code !== undefined ? 'is-invalid' : ''}`.trim()}>
                  <label className="fieldx__label" htmlFor="lg-code">
                    Código de verificación
                  </label>
                  <input
                    id="lg-code"
                    className="field lg-code"
                    name="code"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={9}
                    aria-invalid={invalid('code')}
                    aria-describedby={errors.code ? 'lg-code-err' : error ? 'lg-form-err' : 'lg-code-hint'}
                  />
                  {errors.code ? (
                    <p className="fieldx__error" id="lg-code-err">
                      {errors.code}
                    </p>
                  ) : (
                    <p className="fieldx__hint" id="lg-code-hint">
                      6 dígitos. Cambia cada 30 segundos.
                    </p>
                  )}
                </div>
              </>
            )}
            {error ? (
              <div className="form-error" id="lg-form-err" role="alert">
                {error}
              </div>
            ) : null}
            {/* Sin «deshabilitado si está vacío»: si Safari autollenó sin avisar a
                React, el botón se quedaba gris aunque los campos tuvieran datos. */}
            <button className="btn btn-login" type="submit" disabled={busy} aria-busy={busy || undefined}>
              {busy ? 'Verificando…' : step === 'enroll' ? 'Activar y entrar' : step === 'challenge' ? 'Confirmar' : 'Entrar'}
            </button>
            {step !== 'password' ? (
              <button type="button" className="btn-quiet lg-back" onClick={back}>
                Volver al correo y contraseña
              </button>
            ) : null}
          </form>
          <p className="lg-card__foot">
            <a href={links.site}>Ir al sitio público</a>
          </p>
        </div>
      </main>
    </div>
  );
}

function LoginFallback() {
  return (
    <div className="lg lg--arta">
      <aside className="lg-brand" aria-hidden>
        <div className="lg-brand__glow" />
        <div className="lg-brand__photo" />
      </aside>
      <main className="lg-main">
        <div className="lg-card">
          <LoadingBlock rows={4} label="Preparando acceso…" />
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginForm />
    </Suspense>
  );
}
