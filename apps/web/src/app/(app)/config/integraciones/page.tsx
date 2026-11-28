'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon, type IconName } from '@/components/icons';
import { Badge, Button, Card, Field, inputClass, SectionTitle, Toggle } from '@/components/ui';
import { CHANNEL_DEFINITIONS, isConfigured, isSecretKey, maskSecret } from '@/lib/integrations';
import { useStore } from '@/lib/store';
import { cx } from '@/lib/utils';
import type { Channel, IntegrationState, TestResultDTO } from '@/lib/types';

function IntegrationCard({ integration }: { integration: IntegrationState }) {
  const definition = CHANNEL_DEFINITIONS.find((item) => item.id === integration.channel)!;
  const { saveIntegration, testIntegration } = useStore();
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>(integration.credentials);
  const [enabled, setEnabled] = useState(integration.enabled);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [result, setResult] = useState<TestResultDTO | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDraft(integration.credentials);
    setEnabled(integration.enabled);
  }, [integration.credentials, integration.enabled]);

  const configured = isConfigured(integration.channel, draft);
  const active = enabled && configured;
  const missing = definition.requiredKeys.filter((key) => !draft[key]?.trim());

  const save = async () => {
    setBusy(true);
    setResult(null);
    await saveIntegration(integration.channel, enabled, draft);
    setBusy(false);
  };

  const test = async () => {
    setBusy(true);
    setResult(await testIntegration(integration.channel));
    setBusy(false);
  };

  return (
    <Card className="flex flex-col overflow-hidden">
      <div className="flex items-start gap-3 border-b border-line p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white" style={{ backgroundColor: definition.accent }}>
          <Icon name={definition.icon as IconName} size={21} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-ink">{definition.name}</h3>
            <Badge tone={active ? 'accent' : 'neutral'} icon={active ? 'circleCheck' : 'info'}>
              {active ? 'activo' : 'sin_configurar'}
            </Badge>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">{definition.description}</p>
        </div>
        <Toggle checked={enabled} onChange={setEnabled} label={`Activar ${definition.name}`} />
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center gap-2 rounded-lg bg-raised px-2.5 py-2">
          <Icon name="link" size={13} className="shrink-0 text-muted" />
          <code className="min-w-0 flex-1 truncate font-mono text-[10px] text-muted">{definition.webhookPath}</code>
          <button onClick={() => void navigator.clipboard?.writeText(`${window.location.origin}${definition.webhookPath}`)} title="Copiar ruta" className="text-muted hover:text-primary"><Icon name="copy" size={13} /></button>
        </div>

        {definition.envKeys.length > 0 ? (
          <>
            <button onClick={() => setExpanded((value) => !value)} className="flex items-center justify-between rounded-lg px-1 py-1 text-[11px] font-bold text-primary hover:underline">
              {expanded ? 'Ocultar credenciales' : `Configurar ${definition.envKeys.length} campos`}
              <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={14} />
            </button>
            {expanded && (
              <div className="grid gap-3 animate-fade-up sm:grid-cols-2">
                {definition.envKeys.map((key) => {
                  const secret = isSecretKey(key);
                  const show = revealed[key] ?? false;
                  return (
                    <Field key={key} label={key} className={definition.envKeys.length === 1 ? 'sm:col-span-2' : ''}>
                      <div className="relative">
                        <input
                          type={secret && !show ? 'password' : 'text'}
                          value={draft[key] ?? ''}
                          onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))}
                          placeholder={secret ? '••••••••••••' : 'Introduce el valor'}
                          className={`${inputClass} font-mono text-[11px] ${secret ? 'pr-9' : ''}`}
                          autoComplete="off"
                        />
                        {secret && (
                          <button type="button" onClick={() => setRevealed((current) => ({ ...current, [key]: !show }))} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink" aria-label={show ? 'Ocultar' : 'Mostrar'}>
                            <Icon name={show ? 'eyeOff' : 'eye'} size={14} />
                          </button>
                        )}
                      </div>
                    </Field>
                  );
                })}
                <p className="sm:col-span-2 rounded-lg bg-primary-soft/60 px-2.5 py-2 text-[10px] leading-relaxed text-muted">
                  <Icon name="shield" size={12} className="mr-1 inline text-primary" />{definition.hint}
                </p>
              </div>
            )}
          </>
        ) : (
          <p className="rounded-lg bg-raised px-2.5 py-2 text-[11px] leading-relaxed text-muted">
            <Icon name="info" size={13} className="mr-1 inline" />{definition.hint}
          </p>
        )}

        {result && (
          <div className={cx('rounded-lg px-2.5 py-2 text-[11px] font-medium leading-relaxed', result.ok ? 'bg-primary-soft text-primary' : 'bg-accent-soft text-accent')}>
            <Icon name={result.ok ? 'circleCheck' : 'alert'} size={13} className="mr-1.5 inline" />{result.message}
          </div>
        )}

        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          <Button size="sm" variant="primary" icon="check" onClick={() => void save()} disabled={busy}>Guardar</Button>
          <Button size="sm" variant="secondary" icon="bolt" onClick={() => void test()} disabled={busy}>Probar conexión</Button>
          <Link href={definition.docsUrl} className="ml-auto inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-muted hover:text-primary">
            Documentación <Icon name="external" size={12} />
          </Link>
        </div>
        {!configured && missing.length > 0 && (
          <p className="text-[10px] text-muted">Faltan: {missing.join(', ')}</p>
        )}
      </div>
    </Card>
  );
}

export default function IntegracionesPage() {
  const { integrations } = useStore();
  const active = integrations.filter((item) => item.enabled).length;

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle
        icon="settings"
        title="Integraciones de canales"
        subtitle="Cada canal es una conexión configurable con sus propias credenciales."
        action={<Badge tone="accent" icon="activity">{active} activos</Badge>}
      />

      <div className="mb-6 flex flex-wrap items-start gap-3 rounded-xl border border-line bg-primary-soft/50 p-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface text-primary"><Icon name="sparkles" size={20} /></span>
        <div className="min-w-[240px] flex-1">
          <h2 className="text-sm font-bold text-ink">Apartado preparado para conectar las APIs y los IDs de cada canal</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Introduce los identificadores y credenciales exactos de tu entorno (mismos nombres que en <code className="rounded bg-surface px-1 font-mono text-[10px]">.env.example</code>).
            Puedes guardar desde esta interfaz o definir las variables de entorno en el servidor. Los secretos se muestran enmascarados y nunca se devuelven en claro.
          </p>
        </div>
        <Link href="/ayuda" className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">Ver guías <Icon name="chevronRight" size={14} /></Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {integrations.map((integration) => <IntegrationCard key={integration.channel} integration={integration} />)}
      </div>

      <div className="mt-6 rounded-xl border border-line bg-surface p-4 text-[11px] leading-relaxed text-muted">
        <h3 className="mb-2 flex items-center gap-2 text-xs font-bold text-ink"><Icon name="shield" size={15} className="text-primary" /> Buenas prácticas</h3>
        <ul className="list-inside list-disc space-y-1">
          <li>Las credenciales se almacenan cifradas en el servidor; la API solo devuelve una máscara como <code className="font-mono">••••••••abcd</code>.</li>
          <li>Los canales sin credenciales quedan en <strong>sin_configurar</strong> y no rompen el arranque ni generan mensajes falsos.</li>
          <li>Los webhooks entrantes verifican siempre la firma HMAC SHA-256 o el token de verificación antes de procesar.</li>
        </ul>
      </div>
    </div>
  );
}
