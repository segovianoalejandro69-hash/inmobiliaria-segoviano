'use client';

import React, { useState } from 'react';
import { Icon } from '@/components/icons';
import { Badge, Button, Card, EmptyState, Field, inputClass, SectionTitle } from '@/components/ui';
import { createLabel } from '@/lib/api';
import { useStore } from '@/lib/store';

const COLORS = ['#0866FF', '#0052CC', '#14233C', '#64748B', '#D92D40', '#0E9384'];

export default function EtiquetasPage() {
  const { labels, conversations, refresh } = useStore();
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const [busy, setBusy] = useState(false);

  const usage = (label: string) => conversations.filter((item) => item.labels.includes(label)).length;

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await createLabel({ name: name.trim(), color });
      setName('');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle icon="tag" title="Etiquetas" subtitle="Categorías persistidas y aplicables a las conversaciones" />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="p-5">
          {labels.length === 0 ? (
            <EmptyState icon="tag" title="Sin etiquetas" description="Crea la primera para clasificar tus conversaciones." />
          ) : (
            <div className="divide-y divide-line">
              {labels.map((label) => (
                <div key={label.id} className="flex items-center gap-3 py-3 first:pt-0">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: label.color }} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ink">{label.name}</p>
                    {label.description && <p className="text-[11px] text-muted">{label.description}</p>}
                  </div>
                  <Badge tone="neutral">{usage(label.name)} conversaciones</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="h-fit p-5">
          <h3 className="text-sm font-bold text-ink">Nueva etiqueta</h3>
          <p className="mb-4 mt-1 text-[11px] text-muted">Se guarda en la base de datos y queda disponible en la bandeja.</p>
          <div className="space-y-3">
            <Field label="Nombre"><input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ej. facturación" /></Field>
            <Field label="Color">
              <div className="flex flex-wrap gap-2">
                {COLORS.map((value) => (
                  <button key={value} onClick={() => setColor(value)} aria-label={`Color ${value}`} className="h-7 w-7 rounded-full ring-2 ring-offset-2 ring-offset-surface" style={{ backgroundColor: value, boxShadow: color === value ? `0 0 0 2px ${value}` : undefined }} />
                ))}
              </div>
            </Field>
            <Button variant="primary" icon="plus" className="w-full" disabled={busy || !name.trim()} onClick={() => void create()}>Crear etiqueta</Button>
          </div>
          <p className="mt-4 flex items-start gap-1.5 text-[10px] leading-relaxed text-muted">
            <Icon name="info" size={12} className="shrink-0 text-primary" /> Las etiquetas se aplican desde la bandeja (icono de etiqueta en el hilo).
          </p>
        </Card>
      </div>
    </div>
  );
}
