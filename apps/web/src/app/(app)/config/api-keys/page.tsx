'use client';

import React, { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { Badge, Button, Card, Field, SectionTitle, inputClass } from '@/components/ui';
import { ApiError, createApiKey, listApiKeys, revokeApiKey, type ApiKeyDTO, type CreatedApiKeyDTO } from '@/lib/api';
import { useStore } from '@/lib/store';
import { cx } from '@/lib/utils';

const MUSE_SCOPES = [
  'conversations:read', 'conversations:write', 'conversations:reply',
  'contacts:read', 'contacts:write',
  'properties:read', 'properties:write',
  'reports:read', 'ai:use', 'integrations:read', 'assistant:read', 'catalogs:read',
];

type Preset = 'muse' | 'n8n';

export default function ApiKeysPage() {
  const { session } = useStore();
  const isAdmin = session?.user.role === 'ADMIN';

  const [keys, setKeys] = useState<ApiKeyDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preset, setPreset] = useState<Preset>('muse');
  const [name, setName] = useState('Muse for Meta');
  const [expires, setExpires] = useState('90');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<CreatedApiKeyDTO | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setKeys(await listApiKeys());
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 403
          ? 'Solo un ADMIN puede ver y gestionar las claves API.'
          : cause instanceof Error ? cause.message : 'No se pudieron cargar las claves API.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const create = async () => {
    setBusy(true);
    setError(null);
    setCreated(null);
    try {
      const payload =
        preset === 'muse'
          ? { name: name.trim() || 'Muse for Meta', role: 'ADMIN', scopes: MUSE_SCOPES, ...(expires !== '0' ? { expiresInDays: Number(expires) } : {}) }
          : { name: name.trim() || 'n8n', role: 'AGENT', scopes: ['n8n:reply'] };
      const result = await createApiKey(payload);
      setCreated(result);
      await load();
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 403
          ? 'Sin permiso: solo un ADMIN con sesión puede crear claves API.'
          : cause instanceof Error ? cause.message : 'No se pudo crear la clave API.',
      );
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await revokeApiKey(id);
      setConfirmRevoke(null);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo revocar la clave.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle icon="shield" title="Claves API" subtitle="Acceso de sistema para agentes externos: Muse for Meta y n8n" />

      {!isAdmin && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-line bg-primary-soft/50 p-4" role="status">
          <Icon name="shield" size={17} className="mt-0.5 shrink-0 text-primary" />
          <p className="text-[11px] leading-relaxed text-muted">
            Estás conectado como <strong className="text-ink">{session?.user.role ?? 'usuario'}</strong>. Solo un{' '}
            <strong className="text-ink">ADMIN</strong> puede crear, ver y revocar claves API.
          </p>
        </div>
      )}

      {error && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-danger/25 bg-danger/5 p-4" role="alert">
          <Icon name="alert" size={17} className="mt-0.5 shrink-0 text-danger" />
          <p className="text-xs font-medium text-danger">{error}</p>
        </div>
      )}

      {created && (
        <Card className="mb-4 border-accent/30 bg-accent-soft/40 p-4">
          <p className="flex items-center gap-2 text-xs font-bold text-ink">
            <Icon name="check" size={15} className="text-accent" /> Clave creada para «{created.name}» — cópiala AHORA
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            Este es el único momento en que verás el secreto completo. Guárdalo en el almacén de credenciales de
            Muse o en la credencial Header Auth de n8n y úsala como cabecera <code className="font-mono">X-Api-Key</code> (o{' '}
            <code className="font-mono">Authorization: Bearer</code>).
          </p>
          <code className="mt-3 block select-all break-all rounded-lg bg-surface px-3 py-2 font-mono text-[12px] leading-relaxed text-ink ring-1 ring-line">
            {created.apiKey}
          </code>
          <p className="mt-2 text-[11px] text-muted">Prefijo público: <span className="font-mono">nx_live_{created.prefix}_…</span> · Rol {created.role} · Permisos: {created.scopes.join(', ')}</p>
        </Card>
      )}

      <Card className="mb-4 p-5">
        <h3 className="text-sm font-bold text-ink">Nueva clave API</h3>
        <p className="mb-4 text-[11px] leading-relaxed text-muted">
          Las claves dan acceso de sistema a la API (https://inmobiliaria-api-acme-cc70.vercel.app/api/v1). Solo se guarda un hash: nunca verás el secreto al listarlas.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Tipo de integración">
            <select
              value={preset}
              onChange={(event) => {
                const next = event.target.value as Preset;
                setPreset(next);
                setName(next === 'muse' ? 'Muse for Meta' : 'n8n');
              }}
              className={inputClass}
              disabled={busy || !isAdmin}
            >
              <option value="muse">Muse for Meta (Admin)</option>
              <option value="n8n">n8n (solo responder)</option>
            </select>
          </Field>
          <Field label="Nombre">
            <input value={name} onChange={(event) => setName(event.target.value)} className={inputClass} maxLength={80} disabled={busy || !isAdmin} placeholder="Nombre de la clave" />
          </Field>
          <Field label="Caducidad">
            <select value={expires} onChange={(event) => setExpires(event.target.value)} className={inputClass} disabled={busy || !isAdmin || preset === 'n8n'}>
              <option value="30">30 días</option>
              <option value="90">90 días</option>
              <option value="365">1 año</option>
              <option value="0">Sin caducidad</option>
            </select>
          </Field>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-muted">
          {preset === 'muse'
            ? 'Muse (Admin acotado): puede leer conversaciones/contactos/propiedades/informes, responder a clientes (salvo en modo HUMAN), usar la IA y consultar integraciones. Al conectarse, puede leer GET /agent/manifest para auto-configurar sus herramientas. No puede crear claves, cambiar credenciales de canales ni borrar contactos/propiedades.'
            : 'n8n: solo puede autenticarse en POST /integrations/n8n/reply (responder a un delivery real). No lee ni modifica el resto del CRM.'}
        </p>
        <div className="mt-4 flex justify-end">
          <Button variant="primary" icon="plus" disabled={busy || !isAdmin || !name.trim()} onClick={() => void create()}>
            Crear clave
          </Button>
        </div>
      </Card>

      <Card className="p-5">
        <h3 className="text-sm font-bold text-ink">Claves existentes</h3>
        <p className="mb-4 text-[11px] text-muted">Revocar una clave la invalida al instante en todas las llamadas siguientes.</p>
        {loading ? (
          <p className="text-xs text-muted">Cargando claves…</p>
        ) : keys.length === 0 ? (
          <p className="text-xs text-muted">Aún no hay claves API. Crea la primera con el formulario superior.</p>
        ) : (
          <ul className="divide-y divide-line">
            {keys.map((key) => (
              <li key={key.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className={cx('flex h-8 w-8 items-center justify-center rounded-lg', key.active ? 'bg-primary-soft text-primary' : 'bg-raised text-muted')}>
                  <Icon name="shield" size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-ink">
                    {key.name} <span className="font-mono font-medium text-muted">nx_live_{key.prefix}_…</span>
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    {key.role} · {key.scopes.join(', ') || 'sin permisos'}
                  </p>
                  <p className="mt-0.5 text-[10px] text-muted">
                    Creada {new Date(key.createdAt).toLocaleDateString('es-ES')} · Último uso {key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleString('es-ES') : 'nunca'}
                    {key.expiresAt ? ` · Caduca ${new Date(key.expiresAt).toLocaleDateString('es-ES')}` : ' · Sin caducidad'}
                  </p>
                </div>
                {key.active ? <Badge tone="primary">Activa</Badge> : <Badge tone="warn">Inactiva</Badge>}
                {key.active && (
                  confirmRevoke === key.id ? (
                    <span className="flex items-center gap-2">
                      <Button variant="danger" size="sm" disabled={busy} onClick={() => void revoke(key.id)}>Sí, revocar</Button>
                      <Button variant="secondary" size="sm" disabled={busy} onClick={() => setConfirmRevoke(null)}>Cancelar</Button>
                    </span>
                  ) : (
                    <Button variant="secondary" size="sm" icon="close" disabled={busy || !isAdmin} onClick={() => setConfirmRevoke(key.id)}>Revocar</Button>
                  )
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
