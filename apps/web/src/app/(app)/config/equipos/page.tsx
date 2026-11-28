'use client';

import React, { useState } from 'react';
import { Icon } from '@/components/icons';
import { Badge, Button, Card, Field, inputClass, Modal, SectionTitle, Toggle } from '@/components/ui';
import { DEMO_USERS } from '@/lib/mock';
import { useStore } from '@/lib/store';
import { cx } from '@/lib/utils';
import type { TeamDTO } from '@/lib/types';

const RULE_LABEL: Record<TeamDTO['rule'], string> = {
  ROUND_ROBIN: 'Round robin', BY_CHANNEL: 'Por canal', BY_LOAD: 'Por carga',
};

export default function EquiposPage() {
  const { teams, automations, addTeam, toggleTeam, toggleAutomation } = useStore();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [from, setFrom] = useState('09:00');
  const [to, setTo] = useState('18:00');
  const [days, setDays] = useState('Lun – Vie');
  const [rule, setRule] = useState<TeamDTO['rule']>('ROUND_ROBIN');
  const [members, setMembers] = useState<string[]>(['u1']);

  const create = () => {
    if (!name.trim()) return;
    addTeam({
      name: name.trim(),
      description: description.trim() || 'Equipo sin descripción',
      members,
      schedule: { days, from, to, timezone: 'Europe/Madrid' },
      rule,
      active: true,
    });
    setName('');
    setDescription('');
    setOpen(false);
  };

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle
        icon="building"
        title="Equipos y horarios"
        subtitle="Organiza quién atiende cada conversación y cuándo."
        action={<Button variant="primary" icon="plus" onClick={() => setOpen(true)}>Nuevo equipo</Button>}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          {teams.map((team) => (
            <Card key={team.id} className="p-5">
              <div className="flex flex-wrap items-start gap-3">
                <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', team.active ? 'bg-primary-soft text-primary' : 'bg-raised text-muted')}>
                  <Icon name="users" size={19} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-ink">{team.name}</h3>
                    <Badge tone={team.active ? 'accent' : 'neutral'}>{team.active ? 'activo' : 'pausado'}</Badge>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted">{team.description}</p>
                </div>
                <Toggle checked={team.active} onChange={() => toggleTeam(team.id)} label={`Activar ${team.name}`} />
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-raised px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Horario</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-ink"><Icon name="calendar" size={13} className="text-primary" /> {team.schedule.days} · {team.schedule.from}–{team.schedule.to}</p>
                  <p className="text-[10px] text-muted">{team.schedule.timezone}</p>
                </div>
                <div className="rounded-xl bg-raised px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Regla de reparto</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-ink"><Icon name="bolt" size={13} className="text-primary" /> {RULE_LABEL[team.rule]}</p>
                  <p className="text-[10px] text-muted">Se aplica a conversaciones nuevas</p>
                </div>
                <div className="rounded-xl bg-raised px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Miembros</p>
                  <div className="mt-1 flex -space-x-2">
                    {team.members.map((memberId) => {
                      const user = DEMO_USERS.find((item) => item.id === memberId);
                      return <span key={memberId} title={user?.name ?? memberId} className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-strong text-[10px] font-bold text-white ring-2 ring-raised">{user?.name?.split(' ').map((part) => part[0]).join('') ?? '?'}</span>;
                    })}
                  </div>
                  <p className="mt-1 text-[10px] text-muted">{team.members.length} agentes</p>
                </div>
              </div>
            </Card>
          ))}
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink"><Icon name="bolt" size={17} className="text-primary" /> Automatizaciones</h3>
            <p className="mt-1 text-[11px] text-muted">Reglas simples que se ejecutan solas.</p>
            <div className="mt-4 space-y-3">
              {automations.map((automation) => (
                <div key={automation.id} className="flex items-start gap-3 rounded-xl border border-line p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-ink">{automation.name}</p>
                    <p className="mt-1 text-[10px] text-muted"><code className="rounded bg-raised px-1">{automation.trigger}</code> → {automation.action}</p>
                  </div>
                  <Toggle checked={automation.enabled} onChange={() => toggleAutomation(automation.id)} label={automation.name} />
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink"><Icon name="info" size={17} className="text-primary" /> Cómo funciona</h3>
            <ul className="mt-3 space-y-2 text-[11px] leading-relaxed text-muted">
              <li>• <strong>Round robin:</strong> reparte por turno entre los miembros activos.</li>
              <li>• <strong>Por carga:</strong> asigna al agente con menos conversaciones abiertas.</li>
              <li>• <strong>Por canal:</strong> usa la regla configurada para cada canal.</li>
              <li>• Fuera del horario, las conversaciones pasan a pendientes.</li>
            </ul>
          </Card>
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Nuevo equipo" width="max-w-xl">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nombre" className="sm:col-span-2"><input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ej. Atención VIP" /></Field>
          <Field label="Descripción" className="sm:col-span-2"><input className={inputClass} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Equipo encargado de…" /></Field>
          <Field label="Días"><input className={inputClass} value={days} onChange={(event) => setDays(event.target.value)} /></Field>
          <Field label="Zona horaria"><input className={inputClass} value="Europe/Madrid" readOnly /></Field>
          <Field label="Desde"><input type="time" className={inputClass} value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="Hasta"><input type="time" className={inputClass} value={to} onChange={(event) => setTo(event.target.value)} /></Field>
          <Field label="Regla de reparto" className="sm:col-span-2">
            <select className={inputClass} value={rule} onChange={(event) => setRule(event.target.value as TeamDTO['rule'])}>
              <option value="ROUND_ROBIN">Round robin</option>
              <option value="BY_LOAD">Por carga</option>
              <option value="BY_CHANNEL">Por canal</option>
            </select>
          </Field>
          <div className="sm:col-span-2">
            <p className="mb-1.5 text-xs font-semibold text-ink">Miembros</p>
            <div className="flex flex-wrap gap-2">
              {DEMO_USERS.map((user) => (
                <button key={user.id} onClick={() => setMembers((current) => current.includes(user.id) ? current.filter((id) => id !== user.id) : [...current, user.id])} className={cx('rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ring-1 transition', members.includes(user.id) ? 'bg-primary-soft text-primary ring-primary/20' : 'bg-raised text-muted ring-line')}>
                  {user.name}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          <Button variant="primary" icon="check" onClick={create}>Crear equipo</Button>
        </div>
      </Modal>
    </div>
  );
}
