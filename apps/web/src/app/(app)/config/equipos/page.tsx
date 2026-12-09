'use client';

import React, { useState } from 'react';
import { Icon } from '@/components/icons';
import { Badge, Button, Card, EmptyState, Field, inputClass, Modal, SectionTitle } from '@/components/ui';
import { useStore } from '@/lib/store';
import { fullDate } from '@/lib/utils';

export default function EquiposPage() {
  const { teams, automations, addTeam, toggleAutomation } = useStore();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const create = async () => {
    if (!name.trim()) return;
    await addTeam(name.trim(), description.trim() || undefined);
    setName('');
    setDescription('');
    setOpen(false);
  };

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle
        icon="building"
        title="Equipos"
        subtitle="Equipos reales persistidos en la base de datos"
        action={<Button variant="primary" icon="plus" onClick={() => setOpen(true)}>Nuevo equipo</Button>}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-3">
          {teams.length === 0 && <Card className="p-5"><EmptyState icon="building" title="Sin equipos" description="Crea el primero para organizar la atención." /></Card>}
          {teams.map((team) => (
            <Card key={team.id} className="p-5">
              <div className="flex flex-wrap items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><Icon name="users" size={19} /></span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-bold text-ink">{team.name}</h3>
                  <p className="mt-0.5 text-[11px] text-muted">{team.description ?? 'Sin descripción'}</p>
                  <p className="mt-1 text-[10px] text-muted">Creado el {fullDate(team.createdAt).split(',')[0]}</p>
                </div>
                <Badge tone="neutral">{team.memberCount} miembros</Badge>
                <Badge tone="info">{team.conversationCount} conversaciones</Badge>
              </div>
            </Card>
          ))}
        </div>

        <Card className="h-fit p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink"><Icon name="bolt" size={17} className="text-primary" /> Automatizaciones</h3>
          <p className="mt-1 text-[11px] text-muted">Reglas activas del servidor (se omiten en modo humano).</p>
          <div className="mt-4 space-y-3">
            {automations.length === 0 && <p className="text-[11px] text-muted">Sin reglas configuradas.</p>}
            {automations.map((automation) => (
              <div key={automation.id} className="flex items-start gap-3 rounded-lg border border-line p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-ink">{automation.name}</p>
                  <p className="mt-1 text-[10px] text-muted"><code className="rounded bg-raised px-1">{automation.trigger}</code></p>
                </div>
                <label className="flex items-center gap-1.5 text-[10px] font-semibold text-muted">
                  <input type="checkbox" checked={automation.enabled} onChange={(event) => void toggleAutomation(automation.id, event.target.checked)} className="h-4 w-4 accent-[rgb(var(--c-primary-strong))]" />
                  {automation.enabled ? 'Activa' : 'Pausada'}
                </label>
              </div>
            ))}
          </div>
          <p className="mt-4 rounded-lg bg-raised p-2.5 text-[10px] leading-relaxed text-muted">
            El reparto automático por horarios y carga está previsto como ampliación (P2). La asignación manual funciona desde la bandeja.
          </p>
        </Card>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Nuevo equipo">
        <div className="space-y-3">
          <Field label="Nombre"><input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ej. Atención VIP" /></Field>
          <Field label="Descripción"><input className={inputClass} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Equipo encargado de…" /></Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          <Button variant="primary" icon="check" onClick={() => void create()}>Crear equipo</Button>
        </div>
      </Modal>
    </div>
  );
}
