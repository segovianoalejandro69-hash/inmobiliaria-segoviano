'use client';

import React, { useMemo } from 'react';
import { Icon } from '@/components/icons';
import { Avatar, EmptyState } from '@/components/ui';
import { ALL_CHANNELS } from '@/lib/integrations';
import { CHANNEL_BADGE, CHANNEL_LABEL, cx, PRIORITY_BADGE, PRIORITY_LABEL, relativeTime, STATUS_DOT, STATUS_LABEL } from '@/lib/utils';
import type { Channel, ConversationDTO, LabelDTO } from '@/lib/types';
import type { InboxFilter } from '@/lib/store';

interface Props {
  conversations: ConversationDTO[];
  labels: LabelDTO[];
  currentUserId: string;
  selectedId: string | null;
  filter: InboxFilter;
  search: string;
  channelFilter: Channel | 'ALL';
  onFilter: (filter: InboxFilter) => void;
  onSearch: (value: string) => void;
  onChannel: (channel: Channel | 'ALL') => void;
  onSelect: (id: string) => void;
}

const FILTERS: Array<{ id: InboxFilter; label: string }> = [
  { id: 'unattended', label: 'Sin atender' },
  { id: 'mine', label: 'Mías' },
  { id: 'all', label: 'Todas' },
];

export function ConversationList({
  conversations, labels, currentUserId, selectedId, filter, search, channelFilter,
  onFilter, onSearch, onChannel, onSelect,
}: Props) {
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return conversations
      .filter((conversation) => {
        if (filter === 'unattended' && !(conversation.status === 'OPEN' && !conversation.assigneeId)) return false;
        if (filter === 'mine' && !(conversation.assigneeId === currentUserId && conversation.status !== 'RESOLVED')) return false;
        if (channelFilter !== 'ALL' && conversation.channel !== channelFilter) return false;
        if (!term) return true;
        return [
          conversation.contact.name,
          conversation.contact.email,
          conversation.contact.phone,
          conversation.contact.externalId,
          conversation.lastMessage?.body,
          ...conversation.labels,
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));
      })
      .sort((a, b) => new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime());
  }, [conversations, filter, search, channelFilter, currentUserId]);

  const counts = useMemo(() => ({
    unattended: conversations.filter((item) => item.status === 'OPEN' && !item.assigneeId).length,
    mine: conversations.filter((item) => item.assigneeId === currentUserId && item.status !== 'RESOLVED').length,
    all: conversations.length,
  }), [conversations, currentUserId]);

  return (
    <section className="flex h-full min-w-0 flex-col border-r border-line bg-surface">
      <div className="shrink-0 border-b border-line px-4 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
            <Icon name="inbox" size={17} className="text-primary" /> Conversaciones
          </h2>
          <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] font-bold text-muted">{visible.length}</span>
        </div>

        <div className="relative mt-3">
          <Icon name="search" size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Buscar nombre, correo o mensaje…"
            className="h-9 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-xs text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-primary focus:ring-1 focus:ring-primary/15"
          />
        </div>

        <div className="mt-3 flex gap-1 rounded-lg bg-raised p-1">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              onClick={() => onFilter(item.id)}
              className={cx(
                'flex-1 rounded-md px-1 py-1.5 text-[11px] font-bold transition',
                filter === item.id ? 'bg-surface text-primary ring-1 ring-line' : 'text-muted hover:text-ink',
              )}
            >
              {item.label}
              <span className="ml-1 opacity-60">{counts[item.id]}</span>
            </button>
          ))}
        </div>

        <div className="relative mt-2.5">
          <select
            value={channelFilter}
            onChange={(event) => onChannel(event.target.value as Channel | 'ALL')}
            className="h-8 w-full appearance-none rounded-lg border border-line bg-surface pl-3 pr-8 text-[11px] font-semibold text-muted outline-none focus:border-primary"
            aria-label="Filtrar por canal"
          >
            <option value="ALL">Todos los canales</option>
            {ALL_CHANNELS.map((channel) => <option key={channel} value={channel}>{CHANNEL_LABEL[channel]}</option>)}
          </select>
          <Icon name="chevronDown" size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted" />
        </div>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <EmptyState icon="search" title="Sin conversaciones" description="Prueba con otro filtro o término de búsqueda." />
        ) : (
          visible.map((conversation) => {
            const active = conversation.id === selectedId;
            const snippet = conversation.lastMessage?.body ?? 'Sin mensajes todavía';
            return (
              <button
                key={conversation.id}
                onClick={() => onSelect(conversation.id)}
                className={cx(
                  'relative block w-full border-b border-line px-4 py-3 text-left transition',
                  active ? 'bg-primary-soft/70' : 'hover:bg-raised/70',
                )}
              >
                {active && <span className="absolute inset-y-0 left-0 w-[3px] bg-primary-strong" />}
                <div className="flex items-start gap-3">
                  <Avatar name={conversation.contact.name} size={38} online={conversation.status === 'OPEN'} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-ink">{conversation.contact.name}</span>
                      <span className="shrink-0 text-[10px] font-medium text-muted" suppressHydrationWarning>{relativeTime(conversation.lastActivityAt)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className={cx('rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ring-1', CHANNEL_BADGE[conversation.channel])}>
                        {CHANNEL_LABEL[conversation.channel]}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-muted">
                        <span className={cx('h-1.5 w-1.5 rounded-full', STATUS_DOT[conversation.status])} />
                        {STATUS_LABEL[conversation.status]}
                      </span>
                      {conversation.priority === 'HIGH' || conversation.priority === 'URGENT' ? (
                        <span className={cx('inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-bold', PRIORITY_BADGE[conversation.priority])}>
                          <Icon name="flag" size={9} /> {PRIORITY_LABEL[conversation.priority]}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <p className="min-w-0 flex-1 truncate text-[11px] text-muted">{snippet}</p>
                      {conversation.unreadCount > 0 && (
                        <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary-strong px-1 text-[9px] font-bold text-white">{conversation.unreadCount}</span>
                      )}
                    </div>
                    {conversation.labels.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {conversation.labels.slice(0, 3).map((label) => {
                          const color = labels.find((item) => item.name === label)?.color ?? '#748394';
                          return (
                            <span key={label} className="rounded px-1.5 py-0.5 text-[9px] font-bold" style={{ color, backgroundColor: `${color}18` }}>
                              {label}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}
