'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icons';
import { Avatar, Badge, Button, Card, EmptyState, Field, inputClass, Modal, SectionTitle } from '@/components/ui';
import { useStore } from '@/lib/store';
import { CHANNEL_BADGE, CHANNEL_LABEL, cx, fullDate, relativeTime, STATUS_LABEL } from '@/lib/utils';
import type { ContactDTO } from '@/lib/types';

const DEAL_STAGES = [
  'Nuevo lead', 'Contactado', 'Interesado', 'Cotización enviada', 'Negociación', 'Cliente ganado', 'Cliente perdido',
] as const;

export default function ContactosPage() {
  const {
    contacts, conversations, notes, updateContact, createContact, deleteContact, selectConversation,
  } = useStore();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Partial<ContactDTO>>({});
  const [creating, setCreating] = useState(false);
  const [newContact, setNewContact] = useState({ name: '', email: '', phone: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (contacts.length > 0 && !selectedId) setSelectedId(contacts[0].id);
  }, [contacts, selectedId]);

  const duplicateIds = useMemo(() => {
    const seen = new Map<string, string[]>();
    contacts.forEach((contact) => {
      [contact.email?.trim().toLowerCase(), contact.phone?.replace(/[^\d]/g, '')].filter(Boolean).forEach((key) => {
        seen.set(key!, [...(seen.get(key!) ?? []), contact.id]);
      });
    });
    return new Set([...seen.values()].filter((ids) => ids.length > 1).flat());
  }, [contacts]);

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

  const create = async () => {
    if (!newContact.name.trim() && !newContact.email.trim()) return;
    const created = await createContact(newContact);
    if (created) {
      setSelectedId(created.id);
      setNewContact({ name: '', email: '', phone: '' });
      setCreating(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle
        icon="users"
        title="Contactos"
        subtitle={`${contacts.length} contactos registrados en la base de datos`}
        action={<Button variant="primary" icon="plus" onClick={() => setCreating(true)}>Nuevo contacto</Button>}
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
            <table className="w-full min-w-[680px] text-left">
              <thead className="bg-raised/60 text-[10px] font-bold uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3">Contacto</th>
                  <th className="px-4 py-3">Correo</th>
                  <th className="px-4 py-3">Etapa</th>
                  <th className="px-4 py-3">Canal</th>
                  <th className="px-4 py-3">Última visita</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((contact) => {
                  const source = conversations.find((item) => item.contactId === contact.id);
                  const stage = String(contact.attributes['dealStage'] ?? '');
                  return (
                    <tr key={contact.id} onClick={() => setSelectedId(contact.id)} className={cx('cursor-pointer transition hover:bg-raised/60', selectedId === contact.id && 'bg-primary-soft/50')}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={contact.name} size={34} />
                          <div>
                            <p className="text-xs font-bold text-ink">{contact.name ?? 'Sin nombre'}</p>
                            <p className="text-[10px] text-muted">{String(contact.attributes['Empresa'] ?? '—')}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-muted">
                        <span className="flex items-center gap-1.5">{contact.email}{duplicateIds.has(contact.id) && <Badge tone="warn">Posible duplicado</Badge>}</span>
                      </td>
                      <td className="px-4 py-3">{stage ? <Badge tone="info">{stage}</Badge> : <span className="text-[11px] text-muted">—</span>}</td>
                      <td className="px-4 py-3">
                        {source ? <span className={cx('rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ring-1', CHANNEL_BADGE[source.channel])}>{CHANNEL_LABEL[source.channel]}</span> : <span className="text-[11px] text-muted">—</span>}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-muted" suppressHydrationWarning>{contact.lastSeenAt ? relativeTime(contact.lastSeenAt) : '—'}</td>
                      <td className="px-4 py-3"><Icon name="chevronRight" size={15} className="text-muted" /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length === 0 && <EmptyState icon="search" title="No hay contactos" description="Crea el primero con el botón «Nuevo contacto»." />}
          </div>
        </Card>

        <Card className="h-fit">
          {selected ? (
            <>
              <div className="flex flex-col items-center border-b border-line px-5 py-6 text-center">
                <Avatar name={selected.name} size={64} online />
                {editing ? (
                  <div className="mt-4 w-full space-y-2">
                    <input className={inputClass} value={draft.name ?? ''} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} placeholder="Nombre" />
                    <input className={inputClass} value={draft.email ?? ''} onChange={(event) => setDraft((current) => ({ ...current, email: event.target.value }))} placeholder="Correo" />
                    <input className={inputClass} value={draft.phone ?? ''} onChange={(event) => setDraft((current) => ({ ...current, phone: event.target.value }))} placeholder="Teléfono" />
                    <div className="flex gap-2">
                      <Button variant="primary" size="sm" className="flex-1" onClick={() => void save()}>Guardar</Button>
                      <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>Cancelar</Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <h3 className="mt-3 text-base font-bold text-ink">{selected.name}</h3>
                    <p className="text-[11px] text-muted">Alta el {fullDate(selected.createdAt).split(',')[0]}</p>
                    <div className="mt-3 flex gap-2">
                      <Button variant="secondary" size="sm" icon="pencil" onClick={startEdit}>Editar</Button>
                      <Button variant="danger" size="sm" icon="trash" onClick={() => setConfirmDelete(true)}>Eliminar</Button>
                    </div>
                  </>
                )}
              </div>

              <div className="space-y-2 px-5 py-4 text-xs">
                <div className="flex justify-between gap-3"><span className="text-muted">Correo</span><span className="truncate font-semibold text-ink">{selected.email ?? '—'}</span></div>
                <div className="flex justify-between gap-3"><span className="text-muted">Teléfono</span><span className="font-semibold text-ink">{selected.phone ?? '—'}</span></div>
                <div className="flex justify-between gap-3"><span className="text-muted">ID externo</span><span className="font-mono text-[11px] text-ink">{selected.externalId ?? '—'}</span></div>
              </div>

              <div className="border-t border-line px-5 py-4">
                <Field label="Etapa comercial" hint="Se guarda en la base de datos">
                  <select
                    className={inputClass}
                    value={String(selected.attributes['dealStage'] ?? '')}
                    onChange={(event) => void updateContact(selected.id, { attributes: { ...selected.attributes, dealStage: event.target.value } })}
                  >
                    <option value="">Sin etapa</option>
                    {DEAL_STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
                  </select>
                </Field>
              </div>

              <div className="border-t border-line px-5 py-4">
                <h4 className="mb-2 text-[10px] font-bold uppercase tracking-wide text-muted">Notas internas</h4>
                {notes.filter((item) => item.contactId === selected.id).length === 0 && <p className="text-[11px] text-muted">Sin notas registradas.</p>}
                {notes.filter((item) => item.contactId === selected.id).map((item) => (
                  <p key={item.id} className="mb-1.5 rounded-lg bg-raised px-2.5 py-2 text-[11px] leading-relaxed text-ink">{item.body}</p>
                ))}
              </div>

              <div className="border-t border-line px-5 py-4">
                <h4 className="mb-2 text-[10px] font-bold uppercase tracking-wide text-muted">Conversaciones</h4>
                {selectedConversations.length === 0 && <p className="text-[11px] text-muted">Sin conversaciones registradas.</p>}
                {selectedConversations.map((item) => (
                  <button key={item.id} onClick={() => { selectConversation(item.id); router.push('/inbox'); }} className="mb-1.5 flex w-full items-center justify-between gap-2 rounded-lg border border-line px-2.5 py-2 text-left hover:border-primary/40">
                    <span className="truncate text-[11px] font-semibold text-ink">{item.lastMessage?.body ?? 'Sin mensajes'}</span>
                    <span className="shrink-0 text-[9px] text-muted">{STATUS_LABEL[item.status]}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <EmptyState icon="user" title="Selecciona un contacto" />
          )}
        </Card>
      </div>

      <Modal open={creating} onClose={() => setCreating(false)} title="Nuevo contacto (datos ficticios)">
        <div className="space-y-3">
          <Field label="Nombre"><input className={inputClass} value={newContact.name} onChange={(event) => setNewContact((current) => ({ ...current, name: event.target.value }))} placeholder="Ej. Cliente de prueba" /></Field>
          <Field label="Correo"><input className={inputClass} value={newContact.email} onChange={(event) => setNewContact((current) => ({ ...current, email: event.target.value }))} placeholder="nombre@ejemplo.es" /></Field>
          <Field label="Teléfono"><input className={inputClass} value={newContact.phone} onChange={(event) => setNewContact((current) => ({ ...current, phone: event.target.value }))} placeholder="+34 600 000 000" /></Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setCreating(false)}>Cancelar</Button>
          <Button variant="primary" icon="check" onClick={() => void create()}>Crear contacto</Button>
        </div>
      </Modal>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Eliminar contacto">
        <p className="text-xs leading-relaxed text-muted">Se eliminarán también sus conversaciones, mensajes y notas. Esta acción no se puede deshacer.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmDelete(false)}>Cancelar</Button>
          <Button variant="danger" icon="trash" onClick={() => { if (selected) void deleteContact(selected.id); setConfirmDelete(false); }}>Eliminar definitivamente</Button>
        </div>
      </Modal>
    </div>
  );
}
