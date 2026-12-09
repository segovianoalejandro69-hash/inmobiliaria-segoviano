'use client';

import React, { useMemo } from 'react';
import { Avatar, Badge, Card, EmptyState, inputClass, SectionTitle } from '@/components/ui';
import { useStore } from '@/lib/store';

const STAGES = [
  'Nuevo lead', 'Contactado', 'Interesado', 'Cotización enviada', 'Negociación', 'Cliente ganado', 'Cliente perdido',
] as const;

export default function PipelinePage() {
  const { contacts, updateContact } = useStore();

  const grouped = useMemo(() => {
    const map = new Map<string, typeof contacts>();
    STAGES.forEach((stage) => map.set(stage, []));
    for (const contact of contacts) {
      const stage = String(contact.attributes['dealStage'] ?? 'Nuevo lead');
      map.set(STAGES.includes(stage as typeof STAGES[number]) ? stage : 'Nuevo lead', [
        ...(map.get(stage) ?? []),
        contact,
      ]);
    }
    return map;
  }, [contacts]);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 p-4 pb-3 sm:px-6">
        <SectionTitle icon="chart" title="Pipeline comercial" subtitle={`${contacts.length} contactos distribuidos en etapas reales guardadas en la base de datos`} />
      </div>

      {contacts.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-6">
          <EmptyState icon="users" title="Sin contactos" description="Crea contactos desde la sección Contactos para iniciar el pipeline." />
        </div>
      ) : (
        <div className="scroll-thin flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-5 sm:px-6">
          {STAGES.map((stage) => {
            const items = grouped.get(stage) ?? [];
            return (
              <div key={stage} className="flex w-[260px] shrink-0 flex-col rounded-xl border border-line bg-bg">
                <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
                  <h3 className="text-xs font-bold text-ink">{stage}</h3>
                  <Badge tone="neutral">{items.length}</Badge>
                </div>
                <div className="scroll-thin flex-1 space-y-2 overflow-y-auto p-2">
                  {items.length === 0 && <p className="px-1 py-3 text-[11px] text-muted">Sin contactos en esta etapa.</p>}
                  {items.map((contact) => (
                    <Card key={contact.id} className="p-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={contact.name} size={30} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-ink">{contact.name ?? 'Sin nombre'}</p>
                          <p className="truncate text-[10px] text-muted">{contact.email ?? contact.phone ?? 'Sin datos'}</p>
                        </div>
                      </div>
                      <select
                        className={`${inputClass} mt-3 h-8 text-[11px]`}
                        value={stage}
                        onChange={(event) => void updateContact(contact.id, { attributes: { ...contact.attributes, dealStage: event.target.value } })}
                      >
                        {STAGES.map((value) => <option key={value} value={value}>{value}</option>)}
                      </select>
                    </Card>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
