'use client';

import React, { useState } from 'react';
import { Icon } from '@/components/icons';
import { Badge, Button, Card, EmptyState, Field, inputClass, SectionTitle, Toggle } from '@/components/ui';
import { createAutomation } from '@/lib/api';
import { useStore } from '@/lib/store';

const TRIGGERS = ['CONVERSATION_CREATED', 'MESSAGE_INBOUND', 'STATUS_CHANGED', 'LABEL_ADDED'];
const ACTIONS = ['ADD_LABEL', 'SET_PRIORITY', 'SET_STATUS', 'ASSIGN_TEAM', 'NOTIFY'];

export default function AutomatizacionesPage() {
  const { automations, toggleAutomation, refresh } = useStore();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', trigger: TRIGGERS[1], action: ACTIONS[0], value: '' });
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!form.name.trim() || !form.value.trim()) return;
    setBusy(true);
    try {
      await createAutomation({
        name: form.name.trim(),
        trigger: form.trigger,
        conditions: form.trigger === 'MESSAGE_INBOUND' ? { bodyContains: form.value.trim() } : {},
        actions: [{ type: form.action, value: form.value.trim() }],
        enabled: true,
      });
      setOpen(false);
      setForm({ name: '', trigger: TRIGGERS[1], action: ACTIONS[0], value: '' });
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle
        icon="bolt"
        title="Automatizaciones"
        subtitle="Reglas ejecutadas por el servidor sobre conversaciones en modo automático"
        action={<Button variant="primary" icon="plus" onClick={() => setOpen(true)}>Nueva regla</Button>}
      />

      <div className="mb-4 flex items-start gap-3 rounded-xl border border-line bg-primary-soft/50 p-4">
        <Icon name="shield" size={17} className="mt-0.5 shrink-0 text-primary" />
        <p className="text-[11px] leading-relaxed text-muted">
          Una conversación en <strong className="text-ink">modo humano</strong> omite todas estas reglas. El control se comprueba en el servidor en el momento de ejecutar la automatización y antes de aceptar una respuesta de n8n.
        </p>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="p-5">
          {automations.length === 0 ? (
            <EmptyState icon="bolt" title="Sin reglas activas" description="Crea una regla o usa la API para definir automatizaciones." />
          ) : (
            <div className="divide-y divide-line">
              {automations.map((item) => (
                <div key={item.id} className="flex items-start gap-3 py-3.5 first:pt-0">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary"><Icon name="bolt" size={16} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-ink">{item.name}</p>
                      <Badge tone={item.enabled ? 'primary' : 'neutral'}>{item.enabled ? 'activa' : 'pausada'}</Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">
                      <code className="rounded bg-raised px-1 font-mono">{item.trigger}</code> → {item.actions.map((action) => `${action.type}(${action.value})`).join(', ') || 'sin acciones'}
                    </p>
                  </div>
                  <Toggle checked={item.enabled} onChange={(next) => void toggleAutomation(item.id, next)} label={item.name} />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="h-fit p-5">
          <h3 className="text-sm font-bold text-ink">Cómo interactúa con n8n</h3>
          <ol className="mt-3 space-y-2 text-[11px] leading-relaxed text-muted">
            <li>1. Llega un mensaje entrante y se guarda en la base de datos.</li>
            <li>2. Si la conversación está en automático, se ejecutan las reglas activas.</li>
            <li>3. El CRM envía <code className="font-mono">message.created</code> a n8n.</li>
            <li>4. n8n responde al callback firmado; el CRM verifica el modo humano y entrega por el canal.</li>
          </ol>
        </Card>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4" onClick={() => setOpen(false)}>
          <div className="w-full max-w-lg" onClick={(event: React.MouseEvent) => event.stopPropagation()}>
          <Card className="p-5">
            <h3 className="text-sm font-bold text-ink">Nueva automatización</h3>
            <div className="mt-4 space-y-3">
              <Field label="Nombre"><input className={inputClass} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Ej. Etiquetar consultas de precio" /></Field>
              <Field label="Disparador">
                <select className={inputClass} value={form.trigger} onChange={(event) => setForm((current) => ({ ...current, trigger: event.target.value }))}>
                  {TRIGGERS.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </Field>
              <Field label="Acción">
                <select className={inputClass} value={form.action} onChange={(event) => setForm((current) => ({ ...current, action: event.target.value }))}>
                  {ACTIONS.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </Field>
              <Field label="Valor" hint="Texto a buscar si el disparador es MESSAGE_INBOUND">
                <input className={inputClass} value={form.value} onChange={(event) => setForm((current) => ({ ...current, value: event.target.value }))} placeholder="Ej. cotización" />
              </Field>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button variant="primary" icon="check" disabled={busy || !form.name.trim() || !form.value.trim()} onClick={() => void create()}>Crear regla</Button>
            </div>
          </Card>
          </div>
        </div>
      )}
    </div>
  );
}
