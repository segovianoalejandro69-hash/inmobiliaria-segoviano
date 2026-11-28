'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icons';
import { Avatar, Badge, Button, Card, EmptyState, inputClass, SectionTitle } from '@/components/ui';
import { useStore } from '@/lib/store';
import { CHANNEL_BADGE, CHANNEL_LABEL, cx, fullDate, relativeTime, STATUS_LABEL } from '@/lib/utils';
import type { ContactDTO } from '@/lib/types';

export default function ContactosPage() {
  const { contacts, conversations, notes, labels, updateContact, selectConversation } = useStore();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Partial<ContactDTO>>({});

  useEffect(() => {
    if (contacts.length > 0 && !selectedId) setSelectedId(contacts[0].id);
  }, [contacts, selectedId]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return contacts;
    return contacts.filter((contact) =>
      [contact.name, contact.email, contact.phone, contact.externalId, ...Object.values(contact.attributes)]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)),
    );
  }, [contacts, search]);

  const selected = contacts.find((item) => item.id === selectedId) ?? null;
  const selectedConversations = conversations.filter((item) => item.contactId === selectedId);

  const startEdit = () => {
    if (!selected) return;
    setDraft({ name: selected.name, email: selected.email, phone: selected.phone });
    setEditing(true);
  };

  const save = async () => {
    if (!selected) return;
    await updateContact(selected.id, draft);
    setEditing(false);
  };

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle
        icon="users"
        title="Contactos"
        subtitle={`${contacts.length} contactos en tu espacio de trabajo`}
        action={<Button variant="secondary" icon="download" onClick={() => window.print()}>Exportar</Button>}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
            <div className="relative min-w-[220px] flex-1">
              <Icon name="search" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nombre, email, teléfono o ID…" className={`${inputClass} pl-9`} />
            </div>
            <Badge tone="primary">{filtered.length} resultados</Badge>
          </div>

          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead className="bg-raised/60 text-[10px] font-bold uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3">Contacto</th>
                  <th className="px-4 py-3">Correo</th>
                  <th className="px-4 py-3">Canal de origen</th>
                  <th className="px-4 py-3">Conversaciones</th>
                  <th className="px-4 py-3">Última visita</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((contact) => {
                  const source = conversations.find((item) => item.contactId === contact.id);
                  const count = conversations.filter((item) => item.contactId === contact.id).length;
                  return (
                    <tr key={contact.id} onClick={() => setSelectedId(contact.id)} className={cx('cursor-pointer transition hover:bg-raised/60', selectedId === contact.id && 'bg-primary-soft/50')}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={contact.name} size={34} />
                          <div>
                            <p className="text-xs font-bold text-ink">{contact.name}</p>
                            <p className="text-[10px] text-muted">{String(contact.attributes['Empresa'] ?? '—')}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-muted">{contact.email}</td>
                      <td className="px-4 py-3">
                        {source ? <span className={cx('rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ring-1', CHANNEL_BADGE[source.channel])}>{CHANNEL_LABEL[source.channel]}</span> : <span className="text-[11px] text-muted">—</span>}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-ink">{count}</td>
                      <td className="px-4 py-3 text-[11px] text-muted" suppressHydrationWarning>{contact.lastSeenAt ? relativeTime(contact.lastSeenAt) : '—'}</td>
                      <td className="px-4 py-3"><Icon name="chevronRight" size={15} className="text-muted" /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length === 0 && <EmptyState icon="search" title="No encontramos contactos" description="Prueba con otro término de búsqueda." />}
          </div>
        </Card>

        {/* Detalle lateral */}
        <Card className="h-fit">
          {selected ? (
            <>
              <div className="flex flex-col items-center border-b border-line px-5 py-6 text-center">
                <Avatar name={selected.name} size={64} online />
                {editing ? (
                  <div className="mt-4 w-full space-y-2">
                    <input className={inputClass} value={draft.name ?? ''} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} />
                    <input className={inputClass} value={draft.email ?? ''} onChange={(event) => setDraft((current) => ({ ...current, email: event.target.value }))} />
                    <input className={inputClass} value={draft.phone ?? ''} onChange={(event) => setDraft((current) => ({ ...current, phone: event.target.value }))} />
                    <div className="flex gap-2">
                      <Button variant="primary" size="sm" className="flex-1" onClick={() => void save()}>Guardar</Button>
                      <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>Cancelar</Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <h3 className="mt-3 text-base font-bold text-ink">{selected.name}</h3>
                    <p className="text-[11px] text-muted">Alta el {fullDate(selected.createdAt).split(',')[0]}</p>
                    <Button variant="secondary" size="sm" icon="pencil" className="mt-3" onClick={startEdit}>Editar</Button>
                  </>
                )}
              </div>

              <div className="space-y-2 px-5 py-4 text-xs">
                <div className="flex justify-between gap-3"><span className="text-muted">Correo</span><span className="truncate font-semibold text-ink">{selected.email}</span></div>
                <div className="flex justify-between gap-3"><span className="text-muted">Teléfono</span><span className="font-semibold text-ink">{selected.phone}</span></div>
                <div className="flex justify-between gap-3"><span className="text-muted">ID externo</span><span className="font-mono text-[11px] text-ink">{selected.externalId}</span></div>
              </div>

              <div className="border-t border-line px-5 py-4">
                <h4 className="mb-2 text-[10px] font-bold uppercase tracking-wide text-muted">Atributos</h4>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(selected.attributes).map(([key, value]) => (
                    <span key={key} className="rounded-lg bg-raised px-2 py-1 text-[10px] font-semibold text-ink">{key}: {String(value)}</span>
                  ))}
                </div>
              </div>

              <div className="border-t border-line px-5 py-4">
                <h4 className="mb-2 text-[10px] font-bold uppercase tracking-wide text-muted">Notas ({notes.filter((item) => item.contactId === selected.id).length})</h4>
                <div className="space-y-2">
                  {notes.filter((item) => item.contactId === selected.id).map((item) => (
                    <p key={item.id} className="rounded-lg bg-raised px-2.5 py-2 text-[11px] leading-relaxed text-ink">{item.body}</p>
                  ))}
                  {notes.filter((item) => item.contactId === selected.id).length === 0 && <p className="text-[11px] text-muted">Sin notas.</p>}
                </div>
              </div>

              <div className="border-t border-line px-5 py-4">
                <h4 className="mb-2 text-[10px] font-bold uppercase tracking-wide text-muted">Conversaciones</h4>
                <div className="space-y-2">
                  {selectedConversations.map((item) => (
                    <button key={item.id} onClick={() => selectConversation(item.id)} className="flex w-full items-center justify-between gap-2 rounded-lg border border-line px-2.5 py-2 text-left hover:border-primary/40">
                      <span className="truncate text-[11px] font-semibold text-ink">{item.lastMessage?.body ?? 'Sin mensajes'}</span>
                      <span className="shrink-0 text-[9px] text-muted">{STATUS_LABEL[item.status]}</span>
                    </button>
                  ))}
                  {selectedConversations.length === 0 && <p className="text-[11px] text-muted">Sin conversaciones registradas.</p>}
                </div>
              </div>
              <div className="border-t border-line px-5 py-3">
                <Button variant="secondary" size="sm" icon="inbox" className="w-full" onClick={() => { if (selectedConversations[0]) { selectConversation(selectedConversations[0].id); router.push('/inbox'); } }}>
                  Abrir en la bandeja
                </Button>
              </div>
            </>
          ) : (
            <EmptyState icon="user" title="Selecciona un contacto" />
          )}
        </Card>
      </div>
      <p className="mt-4 text-[11px] text-muted">Etiquetas disponibles: {labels.map((label) => label.name).join(', ')}</p>
    </div>
  );
}
