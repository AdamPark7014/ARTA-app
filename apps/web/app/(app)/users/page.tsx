'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { askConfirm } from '@/components/ui/AskDialog';
import { FigureStrip, type Figure } from '@/components/ui/FigureStrip';
import { NoAccess } from '@/components/ui/EmptyState';
import { Field, focusFirstInvalid } from '@/components/ui/Field';
import { EmptyLite, Pill, Seg } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { Modal } from '@/components/ui/Modal';
import { FieldCheck, FieldSearch, FieldSelect, FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { Menu as TaskMenu, type MenuItem as TaskMenuItem } from '@/components/ui/Menu';
import { api, userMessage } from '@/lib/api';
import { fullDateTime, shortDate, shortDateTime } from '@/lib/format';
import { toneFor } from '@/lib/person-tone';
import { useUser } from '@/lib/user-context';
import { userHasPermission } from '@/lib/access-matrix';
import { panelLoginUrl } from '@/lib/domains';
import { RoleAccessPreview, RolePicker } from '@/components/users/RolePicker';
import { ROLE_DEFAULT_ENTITIES, ROLE_PERMISSIONS, roleLabel, type RoleKey } from '@arta/rbac';

type UserRow = {
  id: string;
  email: string;
  fullName: string;
  title?: string | null;
  roleKey: string;
  roleLabel?: string;
  entities: string[];
  permissions: string[];
  active: boolean;
  lastLoginAt?: string | null;
};

type GovUser = UserRow & {
  activity30d: number;
  checklistEdits30d: number;
  activeSessions?: number;
  inactive30: boolean;
  locked: boolean;
  risk: 'high' | 'medium' | 'low';
  riskScore: number;
  failedLoginCount: number;
};

type UsersGov = {
  kpis: {
    total: number;
    active: number;
    inactive: number;
    neverLoggedIn: number;
    inactive30d: number;
    lockedNow: number;
    highRisk: number;
    loggedIn7d: number;
  };
  byRole: Record<string, number>;
  users: GovUser[];
};

type RoleOpt = {
  key: string;
  label: string;
  hint?: string;
  defaultEntities?: string[];
  permissions?: string[];
};
type PermOpt = { key: string; label: string };

type InviteRow = {
  id: string;
  email: string;
  roleKey: string;
  entities: string[];
  expiresAt: string;
  acceptedAt?: string | null;
  revokedAt?: string | null;
};

type EditDraft = {
  id: string;
  email: string;
  fullName: string;
  title: string;
  roleKey: string;
  entities: string[];
  permissions: string[];
  active: boolean;
  password: string;
};

type CreateForm = {
  email: string;
  fullName: string;
  title: string;
  /** Vacío hasta que alguien lo elige: nunca se da un rol que nadie escogió (flujos-37). */
  roleKey: string;
  entities: string[];
  password: string;
  permissions: string[];
};

/** Lo que queda en la ventana al terminar el alta: la confirmación y el siguiente paso. */
type Done =
  | { kind: 'created'; id?: string; email: string; password: string; fullName: string; reactivated?: boolean }
  | { kind: 'invited'; email: string; url: string };

type Note = { text: string; tone: 'success' | 'error' | 'warn' };
type Status = 'loading' | 'ok' | 'error';
type Quick = 'none' | 'attention';
type FormErrors = Partial<Record<'fullName' | 'email' | 'roleKey' | 'entities' | 'password', string>>;

const EMPTY: CreateForm = {
  email: '',
  fullName: '',
  title: '',
  roleKey: '',
  entities: [],
  password: '',
  permissions: [],
};

function genPassword(len = 10): string {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint32Array(len);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < len; i++) buf[i] = Math.floor(Math.random() * 1e9);
  }
  let out = '';
  for (let i = 0; i < len; i++) out += chars[buf[i]! % chars.length];
  return out;
}

function entityLabel(e: string) {
  return e === 'ARTA' ? 'Arta' : e === 'EXPLANADA' ? 'Auditorio' : e;
}

const ALL_ENTITIES = ['ARTA', 'EXPLANADA'] as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Roles que solo reparte dirección general (el API tampoco los ofrece a quien solo da de alta). */
const MANAGER_ONLY_ROLES = new Set(['dir_general', 'super_admin']);

/** `GET /users` (lo que ve quien solo da de alta) no trae métricas de acceso: valores neutros. */
function asGovUser(u: UserRow): GovUser {
  return {
    ...u,
    activity30d: 0,
    checklistEdits30d: 0,
    inactive30: false,
    locked: false,
    risk: 'low',
    riskScore: 0,
    failedLoginCount: 0,
  };
}

/**
 * Permisos que la persona tiene además de los de su rol. Al asignar rol se
 * guardan también los del rol, así que contarlos todos («13 permisos extra»)
 * no decía nada.
 */
function extraPermissions(u: { roleKey: string; permissions: string[] }) {
  const fromRole: string[] = ROLE_PERMISSIONS[u.roleKey as RoleKey] ?? [];
  if (fromRole.includes('everything')) return 0;
  return u.permissions.filter((p) => !fromRole.includes(p)).length;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '·';
}

/** Necesita que alguien la vea: bloqueada, con riesgo alto o sin entrar en 30 días (solo cuentas activas). */
function needsAttention(u: GovUser) {
  return u.active && (u.locked || u.risk === 'high' || u.inactive30);
}

/** Estado solo cuando no es lo normal: una etiqueta, nunca dos apiladas (critica-4-23, tipografia-13). */
function stateOf(u: GovUser): { label: string; tone: string } | null {
  if (!u.active) return { label: 'Sin acceso', tone: 'quiet' };
  if (u.locked) return { label: 'Bloqueado', tone: 'danger' };
  if (u.risk === 'high') return { label: 'Riesgo alto', tone: 'warn' };
  if (u.inactive30) return { label: 'Sin entrar en 30 días', tone: 'warn' };
  return null;
}

/** Por qué piden revisión, con los mismos datos que cuenta el mosaico (no se suman motivos de una misma persona). */
function attentionSub(list: GovUser[]): string {
  if (!list.length) return 'Todo en orden';
  const reasons = (u: GovUser) =>
    [u.locked ? 'acceso bloqueado' : '', u.risk === 'high' ? 'riesgo alto' : '', u.inactive30 ? 'sin entrar en 30 días' : ''].filter(Boolean);
  if (list.length === 1) {
    const r = reasons(list[0]!);
    const last = r.pop();
    return `${list[0]!.fullName}: ${r.length ? `${r.join(', ')} y ${last}` : last}`;
  }
  const locked = list.filter((u) => u.locked).length;
  const risk = list.filter((u) => u.risk === 'high').length;
  const idle = list.filter((u) => u.inactive30).length;
  return [locked ? `${locked} con acceso bloqueado` : '', risk ? `${risk} con riesgo alto` : '', idle ? `${idle} sin entrar en 30 días` : '']
    .filter(Boolean)
    .join(', ');
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

export default function UsersPage() {
  const { user: me } = useUser();
  /** Editar, cambiar rol, dar de baja o reactivar a alguien que ya existe: solo dirección general. */
  const canManage = userHasPermission(me?.roleKey || '', me?.permissions || [], ['users.manage']);
  /** Dar de alta gente nueva: también dirección adjunta (11-10-2026, docs/entidades-arta-auditorio.md). */
  const canCreate = canManage || userHasPermission(me?.roleKey || '', me?.permissions || [], ['users.create']);
  /** Entidades que puede repartir: dirección general las dos; quien solo da de alta, las suyas. */
  const grantableKey = !me
    ? ''
    : canManage || me.roleKey === 'dir_general' || me.roleKey === 'super_admin'
      ? ALL_ENTITIES.join('|')
      : ALL_ENTITIES.filter((e) => me.entities.includes(e)).join('|');
  const grantable = useMemo(() => (grantableKey ? grantableKey.split('|') : []), [grantableKey]);

  const [gov, setGov] = useState<UsersGov | null>(null);
  /** Equipo sin métricas, para quien solo da de alta (no lee `/analytics/users`). */
  const [team, setTeam] = useState<GovUser[]>([]);
  const [roles, setRoles] = useState<RoleOpt[]>([]);
  const [permCatalog, setPermCatalog] = useState<PermOpt[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [loadError, setLoadError] = useState('');
  const [note, setNote] = useState<Note | null>(null);
  const [form, setForm] = useState<CreateForm>(() => ({ ...EMPTY, password: genPassword() }));
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [createError, setCreateError] = useState('');
  const [inviteMode, setInviteMode] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [orgId, setOrgId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [edit, setEdit] = useState<EditDraft | null>(null);
  const [editError, setEditError] = useState('');
  const [riskFilter, setRiskFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [q, setQ] = useState('');
  /** Filtro rápido desde el mosaico de tinta: quienes piden atención. */
  const [quick, setQuick] = useState<Quick>('none');
  const [formOpen, setFormOpen] = useState(false);
  /** Correo de la persona recién dada de alta: su fila se resalta unos segundos (flujos-38). */
  const [fresh, setFresh] = useState('');
  const createFormRef = useRef<HTMLFormElement | null>(null);

  async function load() {
    if (!canManage) {
      // Quien solo da de alta: equipo de sus entidades, roles y permisos. Sin métricas ni invitaciones.
      const [list, r, p] = await Promise.all([
        api<UserRow[]>('/users'),
        api<RoleOpt[]>('/users/roles'),
        api<PermOpt[]>('/users/permissions/catalog'),
      ]);
      setTeam(list.filter((u) => !u.entities.length || u.entities.some((e) => grantable.includes(e))).map(asGovUser));
      setRoles(r.filter((x) => !MANAGER_ONLY_ROLES.has(x.key)));
      setPermCatalog(p);
      return;
    }
    // Las invitaciones son un grupo al final de la lista: no detienen el resto de la pantalla.
    const invitesP = api<{ id: string }>('/organizations/me')
      .then(async (meOrg) => {
        if (!meOrg?.id) return;
        setOrgId(meOrg.id);
        setInvites(await api<InviteRow[]>(`/organizations/${meOrg.id}/invites`));
      })
      .catch(() => setInvites([]));
    const [g, r, p] = await Promise.all([
      api<UsersGov>('/analytics/users'),
      api<RoleOpt[]>('/users/roles'),
      api<PermOpt[]>('/users/permissions/catalog'),
    ]);
    setGov(g);
    setRoles(r);
    setPermCatalog(p);
    await invitesP;
  }

  async function reload() {
    try {
      await load();
      setStatus('ok');
      setLoadError('');
    } catch (e) {
      setStatus('error');
      setLoadError(userMessage(e));
    }
  }

  useEffect(() => {
    if (!canCreate) return;
    setStatus('loading');
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage, canCreate, grantableKey]);

  useEffect(() => {
    if (!fresh) return;
    const t = window.setTimeout(() => setFresh(''), 3000);
    return () => window.clearTimeout(t);
  }, [fresh]);

  const users = canManage ? gov?.users || [] : team;

  /**
   * `?user=<id>`: la ficha de una persona tiene su liga (auditoría, avisos de invitación, compartir).
   * Se abre en cuanto llega la lista y la URL sigue a la ficha abierta, así «atrás» y copiar la liga funcionan.
   */
  const linkedUser = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    linkedUser.current = new URLSearchParams(window.location.search).get('user');
  }, []);
  useEffect(() => {
    const want = linkedUser.current;
    if (!want || !canManage || !users.length) return;
    linkedUser.current = null;
    const u = users.find((x) => x.id === want);
    if (u) openEdit(u);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users, canManage]);
  const editId = edit?.id ?? null;
  useEffect(() => {
    if (typeof window === 'undefined' || linkedUser.current) return;
    const url = new URL(window.location.href);
    if ((url.searchParams.get('user') || null) === editId) return;
    if (editId) url.searchParams.set('user', editId);
    else url.searchParams.delete('user');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, [editId]);
  const pendingInvites = useMemo(
    () => invites.filter((i) => !i.acceptedAt && !i.revokedAt && new Date(i.expiresAt) > new Date()),
    [invites],
  );
  const attention = useMemo(() => users.filter(needsAttention), [users]);

  const filtersOn = quick !== 'none' || riskFilter !== 'all' || roleFilter !== 'all' || q.trim() !== '';
  const filtered = useMemo(() => {
    let list = users;
    if (quick === 'attention') list = list.filter(needsAttention);
    if (riskFilter !== 'all') list = list.filter((u) => u.risk === riskFilter);
    if (roleFilter !== 'all') list = list.filter((u) => u.roleKey === roleFilter);
    if (q.trim()) {
      const n = q.toLowerCase();
      list = list.filter(
        (u) =>
          u.fullName.toLowerCase().includes(n) ||
          u.email.toLowerCase().includes(n) ||
          (u.title || '').toLowerCase().includes(n) ||
          roleLabel(u.roleKey).toLowerCase().includes(n),
      );
    }
    return list;
  }, [users, riskFilter, roleFilter, q, quick]);
  const activeRows = filtered.filter((u) => u.active);
  const inactiveRows = filtered.filter((u) => !u.active);
  const shownInvites = filtersOn ? [] : pendingInvites;

  function clearFilters() {
    setQuick('none');
    setRiskFilter('all');
    setRoleFilter('all');
    setQ('');
  }

  function openCreate() {
    setDone(null);
    setFormErrors({});
    setCreateError('');
    setForm((f) => ({
      ...EMPTY,
      entities: f.entities.length ? f.entities : grantable.length === 1 ? [...grantable] : [],
      password: genPassword(),
    }));
    setFormOpen(true);
  }

  function applyRole(roleKey: string) {
    const meta = roles.find((r) => r.key === roleKey);
    const defaults = meta?.defaultEntities || ROLE_DEFAULT_ENTITIES[roleKey as RoleKey] || (['ARTA'] as string[]);
    const allowed = defaults.filter((e) => grantable.includes(e));
    setForm((f) => ({
      ...f,
      roleKey,
      entities: allowed.length ? allowed : [...grantable],
      title: f.title.trim() ? f.title : meta?.label || f.title,
    }));
    setFormErrors((e) => ({ ...e, roleKey: undefined, entities: undefined }));
  }

  function toggleEntityCreate(ent: string) {
    if (!grantable.includes(ent)) return;
    setForm((f) => ({
      ...f,
      entities: f.entities.includes(ent) ? f.entities.filter((e) => e !== ent) : [...f.entities, ent],
    }));
  }

  function toggleCreatePerm(key: string) {
    setForm((f) => ({
      ...f,
      permissions: f.permissions.includes(key) ? f.permissions.filter((p) => p !== key) : [...f.permissions, key],
    }));
  }

  function openEdit(u: GovUser) {
    setEdit({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      title: u.title || '',
      roleKey: u.roleKey,
      entities: [...u.entities],
      permissions: [...u.permissions],
      active: u.active,
      password: '',
    });
    setEditError('');
  }

  async function copyText(text: string, okMsg: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNote({ text: okMsg, tone: 'success' });
    } catch {
      setNote({ text: 'No se pudo copiar: selecciónalo y cópialo a mano.', tone: 'warn' });
    }
  }

  function validateCreate(): FormErrors {
    const errs: FormErrors = {};
    if (!inviteMode && !form.fullName.trim()) errs.fullName = 'Escribe su nombre completo.';
    if (!form.email.trim()) errs.email = 'Escribe su correo.';
    else if (!EMAIL_RE.test(form.email.trim())) errs.email = 'Revisa el correo: le falta algo (ej. nombre@correo.com).';
    if (!form.roleKey) errs.roleKey = 'Elige qué hace en el equipo.';
    if (!form.entities.length) errs.entities = 'Elige al menos Arta o Auditorio.';
    if (!inviteMode && form.password.trim().length < 6) errs.password = 'La contraseña lleva mínimo 6 caracteres.';
    return errs;
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    const errs = validateCreate();
    setFormErrors(errs);
    setCreateError('');
    if (Object.values(errs).some(Boolean)) {
      requestAnimationFrame(() => {
        const root = createFormRef.current;
        if (errs.roleKey && !errs.fullName && !errs.email) {
          root?.querySelector<HTMLElement>('.role-picker input')?.focus();
        } else focusFirstInvalid(root);
      });
      return;
    }
    setSaving(true);
    try {
      if (inviteMode) {
        if (!orgId) throw new Error('No encontramos tu organización. Recarga la página y vuelve a intentar.');
        const created = await api<{ acceptUrl: string }>(`/organizations/${orgId}/invites`, {
          method: 'POST',
          body: JSON.stringify({
            email: form.email.trim(),
            roleKey: form.roleKey,
            entities: form.entities,
            permissions: form.permissions,
          }),
        });
        setDone({ kind: 'invited', email: form.email.trim(), url: created.acceptUrl });
      } else {
        const created = await api<{ id?: string; email: string; fullName: string; reactivated?: boolean }>('/users', {
          method: 'POST',
          body: JSON.stringify({
            email: form.email.trim(),
            fullName: form.fullName.trim(),
            title: form.title || undefined,
            roleKey: form.roleKey,
            entities: form.entities,
            password: form.password,
            permissions: form.permissions,
          }),
        });
        setDone({
          kind: 'created',
          id: created.id,
          email: created.email,
          password: form.password,
          fullName: created.fullName,
          reactivated: created.reactivated,
        });
        setFresh(created.email);
      }
      setForm((f) => ({ ...EMPTY, entities: f.entities, password: genPassword() }));
      await reload();
    } catch (err) {
      setCreateError(userMessage(err, 'dar de alta a la persona'));
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!edit) return;
    if (!edit.fullName.trim() || !EMAIL_RE.test(edit.email.trim())) {
      setEditError('Revisa el nombre y el correo antes de guardar.');
      return;
    }
    if (!edit.entities.length) {
      setEditError('Elige al menos Arta o Auditorio.');
      return;
    }
    setSaving(true);
    setEditError('');
    try {
      const body: Record<string, unknown> = {
        email: edit.email.trim(),
        fullName: edit.fullName.trim(),
        title: edit.title || null,
        roleKey: edit.roleKey,
        entities: edit.entities,
        permissions: edit.permissions,
        active: edit.active,
      };
      if (edit.password.trim().length >= 6) body.password = edit.password.trim();
      await api(`/users/${edit.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      setNote({ text: `Guardamos los cambios de ${edit.fullName}.`, tone: 'success' });
      setEdit(null);
      await reload();
    } catch (err) {
      setEditError(userMessage(err, 'guardar'));
    } finally {
      setSaving(false);
    }
  }

  async function deleteUser(u: GovUser) {
    if (u.id === me?.id) {
      setNote({ text: 'No puedes quitarte el acceso a ti mismo.', tone: 'warn' });
      return;
    }
    if (
      !(await askConfirm({
        title: `¿Quitar el acceso de ${u.fullName}?`,
        body: 'Se desactiva su cuenta y se cierran sus sesiones. Su historial se conserva y puedes reactivarla después.',
        confirmLabel: 'Quitar acceso',
        danger: true,
      }))
    ) {
      return;
    }
    setSaving(true);
    try {
      await api(`/users/${u.id}`, { method: 'DELETE' });
      setNote({ text: `${u.fullName} ya no tiene acceso.`, tone: 'success' });
      if (edit?.id === u.id) setEdit(null);
      await reload();
    } catch (err) {
      setNote({ text: userMessage(err, 'quitar el acceso'), tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function patchUser(u: GovUser, body: Record<string, unknown>, ok: string, action: string) {
    setSaving(true);
    try {
      await api(`/users/${u.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      setNote({ text: ok, tone: 'success' });
      await reload();
    } catch (err) {
      setNote({ text: userMessage(err, action), tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function revokeInvite(inv: InviteRow) {
    if (!orgId) return;
    if (
      !(await askConfirm({
        title: `¿Cancelar la invitación de ${inv.email}?`,
        body: 'El enlace que le enviaste deja de funcionar.',
        confirmLabel: 'Cancelar invitación',
        danger: true,
      }))
    )
      return;
    setSaving(true);
    try {
      await api(`/organizations/${orgId}/invites/${inv.id}`, { method: 'DELETE' });
      setNote({ text: `Cancelamos la invitación de ${inv.email}.`, tone: 'success' });
      await reload();
    } catch (err) {
      setNote({ text: userMessage(err, 'cancelar la invitación'), tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  function toggleEditPerm(key: string) {
    if (!edit) return;
    setEdit({
      ...edit,
      permissions: edit.permissions.includes(key) ? edit.permissions.filter((p) => p !== key) : [...edit.permissions, key],
    });
  }

  const k = gov?.kpis;
  const loginUrl = panelLoginUrl('ARTA');

  if (!canCreate) {
    return (
      <AppShell title="Usuarios">
        <div className="page-workspace">
          <NoAccess what="Usuarios" ask="Las altas, roles y bajas del equipo las maneja dirección general." />
        </div>
      </AppShell>
    );
  }

  function rowMenu(u: GovUser): TaskMenuItem[] {
    const items: TaskMenuItem[] = [{ label: 'Editar', onSelect: () => openEdit(u) }];
    // En el teléfono el botón de la fila se esconde: la acción que toca también vive aquí.
    if (u.locked && u.active)
      items.push({ label: 'Desbloquear', onSelect: () => void patchUser(u, { unlock: true }, `${u.fullName} ya puede volver a entrar.`, 'desbloquear') });
    if (!u.active)
      items.push({
        label: 'Reactivar',
        onSelect: () => void patchUser(u, { active: true, unlock: true }, `${u.fullName} tiene acceso otra vez.`, 'reactivar'),
      });
    if (u.active && u.id !== me?.id) items.push({ label: 'Quitar acceso', onSelect: () => void deleteUser(u), danger: true });
    return items;
  }

  function renderUser(u: GovUser) {
    const st = stateOf(u);
    const extra = extraPermissions(u);
    const detail = [u.title ? roleLabel(u.roleKey) : '', extra ? (extra === 1 ? '+1 permiso' : `+${extra} permisos`) : '']
      .filter(Boolean)
      .join(' · ');
    return (
      <tr
        key={u.id}
        className={`eq-row ${!u.active ? 'is-muted' : ''} ${fresh && fresh === u.email ? 'is-fresh' : ''} ${canManage ? 'is-action' : ''}`}
        onClick={
          canManage
            ? (e) => {
                if ((e.target as HTMLElement).closest('button, a, input, [role="menu"]')) return;
                openEdit(u);
              }
            : undefined
        }
      >
        <td className="eq-row__who">
          <span className="eq-who">
          <Link className="eq-av" href={`/perfil/${u.id}`} aria-label={`Perfil de ${u.fullName}`} data-tone={toneFor(u.fullName)}>
            {initials(u.fullName)}
          </Link>
          <span className="eq-row__copy">
            {canManage ? (
              <button type="button" className="eq-row__name" onClick={() => openEdit(u)} title={u.fullName}>
                {u.fullName}
              </button>
            ) : (
              <Link className="eq-row__name" href={`/perfil/${u.id}`} title={u.fullName}>
                {u.fullName}
              </Link>
            )}
            <span className="eq-row__mail" title={u.email}>
              {u.email}
            </span>
            {st ? (
              <span className={`eq-state eq-state--${st.tone} eq-only-phone`}>
                <i aria-hidden />
                {st.label}
              </span>
            ) : null}
          </span>
          </span>
        </td>
        <td className="eq-row__job">
          <span className="eq-row__title" title={u.title || roleLabel(u.roleKey)}>
            {u.title || roleLabel(u.roleKey)}
          </span>
          {detail ? <span className="eq-row__sub">{detail}</span> : null}
        </td>
        <td className="eq-row__ent eq-hide-phone">{u.entities.map(entityLabel).join(' y ') || '—'}</td>
        <td className="eq-row__when eq-hide-phone">
          {u.lastLoginAt ? (
            <time dateTime={u.lastLoginAt} title={fullDateTime(u.lastLoginAt)}>
              {shortDateTime(u.lastLoginAt)}
            </time>
          ) : (
            'Nunca'
          )}
        </td>
        <td className="eq-row__state eq-hide-phone">
          {st ? (
            <span className={`eq-state eq-state--${st.tone}`}>
              <i aria-hidden />
              {st.label}
            </span>
          ) : null}
        </td>
        {canManage ? (
          <td className="eq-row__act">
            <span className="eq-row__acts">
              {u.locked && u.active ? (
                <button
                  className="btn ghost btn-sm"
                  type="button"
                  disabled={saving}
                  onClick={() => void patchUser(u, { unlock: true }, `${u.fullName} ya puede volver a entrar.`, 'desbloquear')}
                >
                  Desbloquear
                </button>
              ) : null}
              {!u.active ? (
                <button
                  className="btn ghost btn-sm"
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void patchUser(u, { active: true, unlock: true }, `${u.fullName} tiene acceso otra vez.`, 'reactivar')
                  }
                >
                  Reactivar
                </button>
              ) : null}
              <TaskMenu items={rowMenu(u)} label={`Más acciones para ${u.fullName}`} />
            </span>
          </td>
        ) : null}
      </tr>
    );
  }

  const cols = canManage ? 6 : 5;
  const lead =
    canManage && k ? (
      <>
        <strong>{plural(k.active, 'persona activa', 'personas activas')}.</strong>
        {attention.length ? ` ${plural(attention.length, 'pide', 'piden')} que la revises.` : ' Nadie pide revisión.'}
      </>
    ) : (
      `Das de alta a gente nueva en ${grantable.map(entityLabel).join(' y ') || 'tus entidades'}: le entregas su correo y contraseña.`
    );

  const roleOptions = roles.filter((r) => canManage || !MANAGER_ONLY_ROLES.has(r.key));
  const createTitle = done
    ? done.kind === 'created'
      ? done.reactivated
        ? `${done.fullName} tiene acceso otra vez`
        : `${done.fullName} ya tiene acceso`
      : 'Invitación lista'
    : 'Nueva persona';

  return (
    <AppShell title="Usuarios">
      <div className="page-workspace stack eq-page">
        <PageHeader title="Usuarios" lead={lead} pending={canManage && status === 'loading'}>
          <button className="btn" type="button" onClick={openCreate} disabled={status === 'loading'}>
            Nueva persona
          </button>
        </PageHeader>

        {canManage ? null : (
          /* `.page-intro__hint` está oculto en todo el panel: este aviso tiene que verse. */
          <FlashMessage variant="info">
            Puedes dar de alta gente nueva; para editar o dar de baja a alguien, pídeselo a dirección general.
          </FlashMessage>
        )}

        {note ? (
          <FlashMessage variant={note.tone} onDismiss={() => setNote(null)}>
            {note.text}
          </FlashMessage>
        ) : null}

        {status === 'error' ? (
          <ErrorState title="No pudimos cargar el equipo" detail={loadError || undefined} onRetry={reload} />
        ) : status === 'loading' ? (
          <>
            {canManage ? <Skeleton shape="figs" count={3} label="Cargando cifras del equipo" /> : null}
            <Skeleton shape="list" count={6} label="Cargando el equipo" />
          </>
        ) : (
          <>
            {canManage && k ? (
              <FigureStrip
                label="Cifras del equipo"
                items={
                  [
                    {
                      label: 'Por atender',
                      value: attention.length,
                      ink: true,
                      sub:
                        quick === 'attention'
                          ? 'Mostrando solo a quienes revisar · toca para ver a todos'
                          : attentionSub(attention),
                      onClick: attention.length || quick === 'attention' ? () => setQuick((c) => (c === 'attention' ? 'none' : 'attention')) : undefined,
                      pressed: quick === 'attention',
                    },
                    {
                      label: 'Personas activas',
                      value: k.active,
                      sub: `de ${k.total}`,
                      meter: k.total ? (k.active / k.total) * 100 : undefined,
                    },
                    { label: 'Entraron esta semana', value: k.loggedIn7d, sub: 'en los últimos 7 días' },
                  ] satisfies Figure[]
                }
              />
            ) : null}

            <section className="eq-dir" aria-label="Equipo">
              {users.length ? (
                <div className="eq-tools" role="search">
                  <FieldSearch value={q} onChange={setQ} placeholder="Buscar por nombre, correo o puesto" label="Buscar persona" maxWidth={360} />
                  <FieldSelect
                    value={roleFilter}
                    onChange={setRoleFilter}
                    label="Rol"
                    options={[{ value: 'all', label: 'Todos los roles' }, ...roles.map((r) => ({ value: r.key, label: r.label }))]}
                  />
                  {canManage ? (
                    <FieldSelect
                      value={riskFilter}
                      onChange={(v) => setRiskFilter(v as typeof riskFilter)}
                      label="Riesgo"
                      options={[
                        { value: 'all', label: 'Cualquier riesgo' },
                        { value: 'high', label: 'Riesgo alto' },
                        { value: 'medium', label: 'Riesgo medio' },
                        { value: 'low', label: 'Riesgo bajo' },
                      ]}
                    />
                  ) : null}
                  {filtersOn ? (
                    <span className="eq-tools__meta">
                      {filtered.length} de {users.length}
                      <button className="btn-quiet" type="button" onClick={clearFilters}>
                        Quitar filtros
                      </button>
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className="eq-tile">
                {!users.length ? (
                  <EmptyLite icon="+" title="Aún no hay nadie en tu equipo" text="Da de alta a la primera persona y entrégale su correo y contraseña.">
                    <button className="btn ghost" type="button" onClick={openCreate}>
                      Nueva persona
                    </button>
                  </EmptyLite>
                ) : !filtered.length ? (
                  <EmptyLite icon="≡" title="Nadie coincide con estos filtros" text="Prueba con otro nombre o quita los filtros.">
                    <button className="btn ghost" type="button" onClick={clearFilters}>
                      Quitar filtros
                    </button>
                  </EmptyLite>
                ) : (
                  <table className="eq-table">
                    <thead>
                      <tr>
                        <th scope="col">Persona</th>
                        <th scope="col">Puesto</th>
                        <th scope="col" className="eq-hide-phone">
                          Acceso
                        </th>
                        <th scope="col" className="eq-hide-phone">
                          Última entrada
                        </th>
                        <th scope="col" className="eq-hide-phone">
                          <span className="sr-only">Estado</span>
                        </th>
                        {canManage ? (
                          <th scope="col" className="eq-row__act">
                            <span className="sr-only">Acciones</span>
                          </th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>{activeRows.map(renderUser)}</tbody>
                    {shownInvites.length ? (
                      <tbody>
                        <tr className="eq-grp">
                          <th colSpan={cols} scope="rowgroup">
                            Invitaciones pendientes <span>{shownInvites.length}</span>
                          </th>
                        </tr>
                        {shownInvites.map((inv) => (
                          <tr key={inv.id} className="eq-row eq-row--invite">
                            <td className="eq-row__who">
                              <span className="eq-who">
                              <span className="eq-av eq-av--ghost" aria-hidden>
                                @
                              </span>
                              <span className="eq-row__copy">
                                <span className="eq-row__name" title={inv.email}>
                                  {inv.email}
                                </span>
                                <span className="eq-row__mail eq-hide-phone">Invitación por correo</span>
                                <span className="eq-row__mail eq-only-phone">
                                  {roleLabel(inv.roleKey)} · vence el{' '}
                                  <time dateTime={inv.expiresAt} title={fullDateTime(inv.expiresAt)}>
                                    {shortDate(inv.expiresAt)}
                                  </time>
                                </span>
                              </span>
                              </span>
                            </td>
                            <td className="eq-row__job eq-hide-phone">
                              <span className="eq-row__title">{roleLabel(inv.roleKey)}</span>
                              <span className="eq-row__sub">Aún no abre el enlace</span>
                            </td>
                            <td className="eq-row__ent eq-hide-phone">{(inv.entities || []).map(entityLabel).join(' y ')}</td>
                            <td className="eq-row__when eq-hide-phone">
                              Vence el{' '}
                              <time dateTime={inv.expiresAt} title={fullDateTime(inv.expiresAt)}>
                                {shortDate(inv.expiresAt)}
                              </time>
                            </td>
                            <td className="eq-hide-phone" />
                            <td className="eq-row__act">
                              <span className="eq-row__acts">
                                <TaskMenu
                                  items={[{ label: 'Cancelar invitación', danger: true, onSelect: () => void revokeInvite(inv) }]}
                                  label={`Más acciones para la invitación de ${inv.email}`}
                                />
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    ) : null}
                    {inactiveRows.length ? (
                      <tbody>
                        <tr className="eq-grp">
                          <th colSpan={cols} scope="rowgroup">
                            Sin acceso <span>{inactiveRows.length}</span>
                          </th>
                        </tr>
                        {inactiveRows.map(renderUser)}
                      </tbody>
                    ) : null}
                  </table>
                )}
              </div>
            </section>
          </>
        )}

        <Modal
          open={formOpen}
          title={createTitle}
          description={
            done
              ? undefined
              : inviteMode
                ? 'Le llega un enlace; ella pone su nombre y contraseña al abrirlo.'
                : 'Le das su correo y una contraseña temporal; la cambia al entrar.'
          }
          onClose={() => setFormOpen(false)}
          busy={saving}
          size="lg"
          className="eq-sheet"
          footer={
            done ? (
              <>
                <button className="btn ghost" type="button" onClick={openCreate}>
                  Dar de alta a otra persona
                </button>
                {done.kind === 'created' ? (
                  <button
                    className="btn"
                    type="button"
                    onClick={() =>
                      void copyText(
                        `Panel: ${loginUrl}\nCorreo: ${done.email}\nContraseña: ${done.password}`,
                        'Copiamos el acceso: pégalo en un mensaje para la persona.',
                      )
                    }
                  >
                    Copiar acceso
                  </button>
                ) : (
                  <button className="btn" type="button" onClick={() => void copyText(done.url, 'Copiamos el enlace de invitación.')}>
                    Copiar enlace
                  </button>
                )}
              </>
            ) : (
              <>
                <button className="btn ghost" type="button" onClick={() => setFormOpen(false)} disabled={saving}>
                  Cancelar
                </button>
                <button className="btn" type="submit" form="eq-create" disabled={saving} aria-busy={saving || undefined}>
                  {saving ? (inviteMode ? 'Creando invitación…' : 'Creando…') : inviteMode ? 'Crear invitación' : 'Crear usuario'}
                </button>
              </>
            )
          }
        >
          {done ? (
            <div className="eq-done" role="status">
              {done.kind === 'created' ? (
                <>
                  <p className="eq-done__lead">Entrégale su correo y contraseña. Puedes copiarlo todo junto.</p>
                  <dl className="eq-creds">
                    <div>
                      <dt>Panel</dt>
                      <dd>{loginUrl}</dd>
                    </div>
                    <div>
                      <dt>Correo</dt>
                      <dd>{done.email}</dd>
                    </div>
                    <div>
                      <dt>Contraseña</dt>
                      <dd className="eq-creds__pw">{done.password}</dd>
                    </div>
                  </dl>
                  {done.id ? (
                    <p className="eq-done__next">
                      <Link className="btn-quiet" href={`/chat?with=dm:${done.id}`}>
                        Mandarle un mensaje
                      </Link>
                    </p>
                  ) : null}
                </>
              ) : (
                <>
                  <p className="eq-done__lead">
                    Envíale este enlace a <strong>{done.email}</strong>. Dura 7 días.
                  </p>
                  <Field label="Enlace de invitación">
                    <input className="field" readOnly value={done.url} onFocus={(e) => e.currentTarget.select()} />
                  </Field>
                </>
              )}
            </div>
          ) : (
            <form id="eq-create" ref={createFormRef} className="eq-form" onSubmit={onCreate} noValidate>
              {/* Las invitaciones por correo son de dirección general (el API las pide con users.manage). */}
              {canManage ? (
                <Seg<'now' | 'invite'>
                  label="Cómo darle acceso"
                  value={inviteMode ? 'invite' : 'now'}
                  onChange={(v) => {
                    setInviteMode(v === 'invite');
                    setFormErrors({});
                    if (v === 'now' && !form.password) setForm((f) => ({ ...f, password: genPassword() }));
                  }}
                  options={[
                    { key: 'now', label: 'Alta inmediata' },
                    { key: 'invite', label: 'Invitar por correo' },
                  ]}
                />
              ) : null}

              <div className="eq-form__grid">
                {!inviteMode ? (
                  <Field label="Nombre completo" error={formErrors.fullName}>
                    <input
                      className="field"
                      value={form.fullName}
                      onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                      placeholder="Ej. Ana López"
                      autoComplete="off"
                    />
                  </Field>
                ) : null}
                <Field label="Correo" error={formErrors.email}>
                  <input
                    className="field"
                    type="email"
                    inputMode="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="nombre@correo.com"
                    autoComplete="off"
                  />
                </Field>
              </div>

              <fieldset className={`eq-form__set ${formErrors.roleKey ? 'is-invalid' : ''}`}>
                <legend>¿Qué hace en el equipo?</legend>
                <RolePicker roles={roleOptions} value={form.roleKey} onChange={applyRole} />
                {formErrors.roleKey ? (
                  <p className="fieldx__error" role="alert">
                    {formErrors.roleKey}
                  </p>
                ) : null}
              </fieldset>

              {!inviteMode ? (
                <Field label="Puesto" optional hint="Lo que verán los demás junto a su nombre. Se sugiere según el rol.">
                  <input className="field" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
                </Field>
              ) : null}

              <fieldset className={`eq-form__set ${formErrors.entities ? 'is-invalid' : ''}`}>
                <legend>Acceso a</legend>
                <div className="eq-form__checks">
                  {grantable.map((ent) => (
                    <FieldCheck key={ent} checked={form.entities.includes(ent)} onChange={() => toggleEntityCreate(ent)} label={entityLabel(ent)} />
                  ))}
                </div>
                {formErrors.entities ? (
                  <p className="fieldx__error" role="alert">
                    {formErrors.entities}
                  </p>
                ) : null}
              </fieldset>

              {form.roleKey ? (
                <details className="eq-fold">
                  <summary>Ver qué podrá hacer</summary>
                  <RoleAccessPreview roleKey={form.roleKey} entities={form.entities} permissions={form.permissions} />
                </details>
              ) : null}

              {!inviteMode ? (
                <Field label="Contraseña temporal" error={formErrors.password} hint="Se la entregas al terminar; la puede cambiar al entrar.">
                  <span className="eq-pw">
                    <input
                      className="field"
                      type={showPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                    />
                    <button className="btn-quiet" type="button" onClick={() => setShowPw((v) => !v)} aria-pressed={showPw}>
                      {showPw ? 'Ocultar' : 'Ver'}
                    </button>
                    <button className="btn-quiet" type="button" onClick={() => setForm((f) => ({ ...f, password: genPassword() }))}>
                      Generar otra
                    </button>
                  </span>
                </Field>
              ) : null}

              {permCatalog.length ? (
                <details className="eq-fold">
                  <summary>
                    Permisos extra
                    {form.permissions.length ? <span className="eq-fold__count">{form.permissions.length}</span> : null}
                    <span className="eq-fold__hint"> · opcional, se suman al rol</span>
                  </summary>
                  <div className="eq-perms">
                    {permCatalog.map((p) => (
                      <FieldCheck key={p.key} checked={form.permissions.includes(p.key)} onChange={() => toggleCreatePerm(p.key)} label={p.label || p.key} />
                    ))}
                  </div>
                </details>
              ) : null}

              {createError ? (
                <p className="eq-form__error" role="alert">
                  {createError}
                </p>
              ) : null}
            </form>
          )}
        </Modal>

        <Modal
          open={!!edit && canManage}
          title={edit ? edit.fullName : ''}
          description={edit ? edit.email : undefined}
          onClose={() => setEdit(null)}
          busy={saving}
          size="lg"
          className="eq-sheet"
          footer={
            edit ? (
              <>
                {edit.active && edit.id !== me?.id ? (
                  <button
                    className="btn-quiet btn-quiet--danger eq-sheet__danger"
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      const u = users.find((x) => x.id === edit.id);
                      if (u) void deleteUser(u);
                    }}
                  >
                    Quitar acceso
                  </button>
                ) : null}
                <button className="btn ghost" type="button" onClick={() => setEdit(null)} disabled={saving}>
                  Cancelar
                </button>
                <button className="btn" type="submit" form="eq-edit" disabled={saving} aria-busy={saving || undefined}>
                  {saving ? 'Guardando…' : 'Guardar cambios'}
                </button>
              </>
            ) : null
          }
        >
          {edit ? (
            <form id="eq-edit" className="eq-form" onSubmit={saveEdit} noValidate>
              <div className="eq-form__grid">
                <Field label="Nombre completo">
                  <input className="field" value={edit.fullName} onChange={(e) => setEdit({ ...edit, fullName: e.target.value })} />
                </Field>
                <Field label="Correo">
                  <input className="field" type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
                </Field>
              </div>
              <Field label="Puesto" optional>
                <input className="field" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
              </Field>

              <fieldset className="eq-form__set">
                <legend>¿Qué hace en el equipo?</legend>
                <RolePicker
                  roles={roles}
                  value={edit.roleKey}
                  onChange={(v) => {
                    const meta = roles.find((r) => r.key === v);
                    const defaults = meta?.defaultEntities || ROLE_DEFAULT_ENTITIES[v as RoleKey] || edit.entities;
                    setEdit({ ...edit, roleKey: v, entities: [...defaults] });
                  }}
                />
              </fieldset>

              <fieldset className="eq-form__set">
                <legend>Acceso a</legend>
                <div className="eq-form__checks">
                  {ALL_ENTITIES.map((ent) => (
                    <FieldCheck
                      key={ent}
                      checked={edit.entities.includes(ent)}
                      onChange={() =>
                        setEdit({
                          ...edit,
                          entities: edit.entities.includes(ent) ? edit.entities.filter((x) => x !== ent) : [...edit.entities, ent],
                        })
                      }
                      label={entityLabel(ent)}
                    />
                  ))}
                </div>
              </fieldset>

              <details className="eq-fold">
                <summary>Ver qué puede hacer</summary>
                <RoleAccessPreview roleKey={edit.roleKey} entities={edit.entities} permissions={edit.permissions} />
              </details>

              <FieldCheck checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label="Puede entrar al panel" />

              <Field label="Nueva contraseña" optional hint="Déjala vacía para no cambiarla.">
                <span className="eq-pw">
                  <input
                    className="field"
                    type="text"
                    autoComplete="new-password"
                    value={edit.password}
                    onChange={(e) => setEdit({ ...edit, password: e.target.value })}
                  />
                  <button className="btn-quiet" type="button" onClick={() => setEdit({ ...edit, password: genPassword() })}>
                    Generar
                  </button>
                </span>
              </Field>

              {permCatalog.length ? (
                <details className="eq-fold">
                  <summary>
                    Permisos extra
                    {extraPermissions(edit) ? <span className="eq-fold__count">{extraPermissions(edit)}</span> : null}
                    <span className="eq-fold__hint"> · se suman al rol</span>
                  </summary>
                  <div className="eq-perms">
                    {permCatalog.map((p) => (
                      <FieldCheck key={p.key} checked={edit.permissions.includes(p.key)} onChange={() => toggleEditPerm(p.key)} label={p.label || p.key} />
                    ))}
                  </div>
                </details>
              ) : null}

              {editError ? (
                <p className="eq-form__error" role="alert">
                  {editError}
                </p>
              ) : null}
            </form>
          ) : null}
        </Modal>
      </div>
    </AppShell>
  );
}
