'use client';

import React, { useState } from 'react';
import { Icon } from '@/components/icons';
import { Avatar, Badge, Button, inputClass } from '@/components/ui';
import { CHANNEL_BADGE, CHANNEL_LABEL, cx, fullDate, relativeTime, STATUS_LABEL } from '@/lib/utils';
import type { ContactDTO, ConversationDTO, LabelDTO, NoteDTO, UserDTO } from '@/lib/types';

interface Props {
  contact: ContactDTO;
  conversations: ConversationDTO[];
  notes: NoteDTO[];
  labels: LabelDTO[];
  users: UserDTO[];
  onAddNote: (body: string) => void;
  onUpdateContact: (patch: Partial<ContactDTO>) => void;
  onToggleLabel: (label: string) => void;
  onSelectConversation: (id: string) => void;
  onClose: () => void;
}

function InfoRow({ icon, label, value }: { icon: 'mail' | 'phone' | 'code' | 'calendar'; label: string; value?: string }) {
  return (
    <div className="flex items-start gap-2.5 py-2">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-raised text-muted"><Icon name={icon} size={14} /></span>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</p>
        <p className="truncate text-xs font-medium text-ink">{value || '—'}</p>
      </div>
    </div>
  );
}

export function ContactPanel({
  contact, conversations, notes, labels, users,
  onAddNote, onUpdateContact, onToggleLabel, onSelectConversation, onClose,
}: Props) {
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(contact.name ?? '');
  const [email, setEmail] = useState(contact.email ?? '');
  const [phone, setPhone] = useState(contact.phone ?? '');
  const [labelPicker, setLabelPicker] = useState(false);

  React.useEffect(() => {
    setName(contact.name ?? '');
    setEmail(contact.email ?? '');
    setPhone(contact.phone ?? '');
  }, [contact.id, contact.name, contact.email, contact.phone]);

  const history = conversations.filter((item) => item.contactId === contact.id);
  const contactNotes = notes.filter((item) => item.contactId === contact.id);

  const saveProfile = () => {
    onUpdateContact({ name, email, phone });
    setEditing(false);
  };

  return (
    <aside className="scroll-thin flex h-full w-[300px] shrink-0 flex-col overflow-y-auto border-l border-line bg-surface">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-ink"><Icon name="user" size={15} className="text-primary" /> Perfil</h3>
        <button onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-raised hover:text-ink" aria-label="Cerrar perfil"><Icon name="close" size={16} /></button>
      </div>

      <div className="border-b border-line px-4 py-5 text-center">
        <Avatar name={contact.name} size={64} online />
        {editing ? (
          <div className="mt-3 space-y-2 text-left">
            <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} placeholder="Nombre" />
            <input className={inputClass} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Correo" />
            <input className={inputClass} value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Teléfono" />
            <div className="flex gap-2">
              <Button size="sm" variant="primary" className="flex-1" onClick={saveProfile}>Guardar</Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button>
            </div>
          </div>
        ) : (
          <>
            <h4 className="mt-3 text-sm font-bold text-ink">{contact.name}</h4>
            <p className="mt-0.5 text-[11px] text-muted">Cliente desde {fullDate(contact.createdAt).split(',')[0]}</p>
            <Button size="sm" variant="secondary" icon="pencil" className="mt-3" onClick={() => setEditing(true)}>Editar perfil</Button>
          </>
        )}
      </div>

      <div className="border-b border-line px-4 py-3">
        <InfoRow icon="mail" label="Correo" value={contact.email} />
        <InfoRow icon="phone" label="Teléfono" value={contact.phone} />
        <InfoRow icon="code" label="ID externo" value={contact.externalId} />
        <InfoRow icon="calendar" label="Última visita" value={contact.lastSeenAt ? relativeTime(contact.lastSeenAt) : undefined} />
      </div>

      <div className="border-b border-line px-4 py-4">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-[11px] font-bold uppercase tracking-wide text-muted">Atributos</h4>
          <Badge tone="primary">{Object.keys(contact.attributes).length}</Badge>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(contact.attributes).map(([key, value]) => (
            <div key={key} className="rounded-lg bg-raised px-2.5 py-2">
              <p className="text-[9px] font-bold uppercase tracking-wide text-muted">{key}</p>
              <p className="mt-0.5 truncate text-[11px] font-semibold text-ink">{String(value)}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="border-b border-line px-4 py-4">
        <div className="relative mb-2 flex items-center justify-between">
          <h4 className="text-[11px] font-bold uppercase tracking-wide text-muted">Etiquetas</h4>
          <button onClick={() => setLabelPicker((open) => !open)} className="rounded-lg p-1 text-muted hover:bg-raised hover:text-primary"><Icon name="plus" size={15} /></button>
          {labelPicker && (
            <div className="absolute right-2 top-8 z-30 w-44 rounded-xl border border-line bg-surface p-1.5 shadow-pop">
              {labels.map((label) => (
                <button key={label.id} onClick={() => onToggleLabel(label.name)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-ink hover:bg-raised">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: label.color }} /> {label.name}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {contact.attributes['dealStage'] ? <Badge tone="primary">{String(contact.attributes['dealStage'])}</Badge> : <Badge tone="neutral">Sin etapa comercial</Badge>}
          {history[0] && <Badge tone="info">{CHANNEL_LABEL[history[0].channel]}</Badge>}
          {history[0]?.assigneeId && (
            <Badge tone="neutral">Responsable: {users.find((user) => user.id === history[0].assigneeId)?.name ?? '—'}</Badge>
          )}
        </div>
      </div>

      <div className="border-b border-line px-4 py-4">
        <h4 className="mb-3 text-[11px] font-bold uppercase tracking-wide text-muted">Notas internas ({contactNotes.length})</h4>
        <div className="space-y-2">
          {contactNotes.length === 0 && <p className="text-[11px] text-muted">Sin notas todavía.</p>}
          {contactNotes.map((item) => (
            <div key={item.id} className="rounded-lg bg-raised px-3 py-2">
              <p className="text-[11px] leading-relaxed text-ink">{item.body}</p>
              <p className="mt-1.5 text-[9px] font-semibold text-muted">
                {users.find((user) => user.id === item.authorId)?.name ?? 'Equipo'} · {relativeTime(item.createdAt)}
              </p>
            </div>
          ))}
        </div>
        <div className="mt-3">
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={2}
            placeholder="Añadir una nota interna…"
            className="w-full resize-none rounded-lg border border-line bg-surface px-2.5 py-2 text-[11px] text-ink outline-none placeholder:text-muted/70 focus:border-primary focus:ring-1 focus:ring-primary/15"
          />
          <Button size="sm" variant="secondary" icon="plus" className="mt-2 w-full" disabled={!note.trim()} onClick={() => { onAddNote(note); setNote(''); }}>Añadir nota</Button>
        </div>
      </div>

      <div className="px-4 py-4">
        <h4 className="mb-3 text-[11px] font-bold uppercase tracking-wide text-muted">Historial ({history.length})</h4>
        <div className="space-y-2">
          {history.map((item) => (
            <button key={item.id} onClick={() => onSelectConversation(item.id)} className="block w-full rounded-lg border border-line px-3 py-2 text-left transition hover:border-primary/40 hover:bg-primary-soft/50">
              <div className="flex items-center justify-between gap-2">
                <span className={cx('rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ring-1', CHANNEL_BADGE[item.channel])}>{CHANNEL_LABEL[item.channel]}</span>
                <span className="text-[9px] text-muted" suppressHydrationWarning>{relativeTime(item.lastActivityAt)}</span>
              </div>
              <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-ink">{item.lastMessage?.body ?? 'Sin mensajes'}</p>
              <p className="mt-1 text-[9px] font-semibold text-muted">{STATUS_LABEL[item.status]}</p>
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
