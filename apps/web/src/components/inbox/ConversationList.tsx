'use client';

import React, { useMemo } from 'react';
import { Icon } from '@/components/icons';
import { Avatar, EmptyState } from '@/components/ui';
import { ALL_CHANNELS } from '@/lib/integrations';
import { CHANNEL_BADGE, CHANNEL_LABEL, cx, PRIORITY_BADGE, PRIORITY_LABEL, relativeTime, STATUS_DOT, STATUS_LABEL } from '@/lib/utils';
import type { Channel, ConversationDTO, ConversationIntent, LabelDTO, LeadType, Urgency } from '@/lib/types';
import type { InboxFilter } from '@/lib/store';

/** Filtro por intención: valor de `Conversation.intent`, etiqueta `intent-*` o sin clasificar. */
export type IntentFilter = ConversationIntent | 'UNCLASSIFIED' | 'ALL';

/** Segmento IA del backend (leadType/urgency/wantsVisit o etiquetas de segmento). */
export type SegmentFilter = 'ALL' | 'HOT' | 'BUYER' | 'RENTER' | 'SELLER' | 'VISIT' | 'FOLLOWUP_AI';

interface Props {
  conversations: ConversationDTO[];
  labels: LabelDTO[];
  currentUserId: string;
  selectedId: string | null;
  filter: InboxFilter;
  search: string;
  channelFilter: Channel | 'ALL';
  /** Filtros CRM 3.0 (opcionales: si no se pasa el callback, el control no se muestra). */
  intentFilter?: IntentFilter;
  labelFilter?: string;
  followUpOnly?: boolean;
  segmentFilter?: SegmentFilter;
  onFilter: (filter: InboxFilter) => void;
  onSearch: (value: string) => void;
  onChannel: (channel: Channel | 'ALL') => void;
  onIntent?: (value: IntentFilter) => void;
  onLabel?: (value: string) => void;
  onFollowUp?: (value: boolean) => void;
  onSegment?: (value: SegmentFilter) => void;
  onSelect: (id: string) => void;
}

export const INTENT_LABEL: Record<ConversationIntent, string> = {
  SALES: 'Ventas',
  SUPPORT: 'Soporte',
  COMPLAINT: 'Quejas',
  HUMAN_REQUEST: 'Pide humano',
  OTHER: 'Otros',
};

const INTENT_KEYS: ConversationIntent[] = ['SALES', 'SUPPORT', 'COMPLAINT', 'HUMAN_REQUEST', 'OTHER'];

/** Etiquetas automáticas de intención -> intención (fallback si la API aún no expone `intent`). */
const INTENT_FROM_LABEL: Record<string, ConversationIntent> = {
  'intent-ventas': 'SALES',
  'intent-soporte': 'SUPPORT',
  'intent-queja': 'COMPLAINT',
  'intent-humano': 'HUMAN_REQUEST',
  'intent-otro': 'OTHER',
};

/**
 * Intención efectiva de una conversación: primero el campo `intent` si la API
 * lo trae; si falta o es null, se deriva de las etiquetas `intent-*` (gana la
 * primera de INTENT_KEYS si hubiera varias). Sin ninguna de las dos: sin clasificar.
 */
export function resolveConversationIntent(
  conversation: Pick<ConversationDTO, 'labels'> & { intent?: ConversationIntent | null },
): ConversationIntent | 'UNCLASSIFIED' {
  const direct = (conversation as { intent?: unknown }).intent;
  if (typeof direct === 'string' && (INTENT_KEYS as string[]).includes(direct)) {
    return direct as ConversationIntent;
  }
  for (const key of INTENT_KEYS) {
    const label = Object.keys(INTENT_FROM_LABEL).find((name) => INTENT_FROM_LABEL[name] === key);
    if (label && conversation.labels.includes(label)) return key;
  }
  return 'UNCLASSIFIED';
}

const LEAD_FROM_LABEL: Record<string, LeadType> = {
  'seg-comprador': 'BUYER',
  'seg-inquilino': 'RENTER',
  'seg-vendedor': 'SELLER',
};

/** Tipo de cliente IA efectivo: campo `leadType` o etiquetas seg-*. */
export function resolveLeadType(conversation: Pick<ConversationDTO, 'labels'> & { leadType?: LeadType | null }): LeadType | null {
  const direct = (conversation as { leadType?: unknown }).leadType;
  if (direct === 'BUYER' || direct === 'RENTER' || direct === 'SELLER' || direct === 'OTHER') return direct;
  for (const label of conversation.labels) if (label in LEAD_FROM_LABEL) return LEAD_FROM_LABEL[label];
  return null;
}

/** Urgencia IA efectiva: campo `urgency` o etiquetas urgencia-*. */
export function resolveUrgency(conversation: Pick<ConversationDTO, 'labels'> & { urgency?: Urgency | null }): Urgency | null {
  const direct = (conversation as { urgency?: unknown }).urgency;
  if (direct === 'HIGH' || direct === 'MEDIUM' || direct === 'LOW') return direct;
  if (conversation.labels.includes('urgencia-alta')) return 'HIGH';
  if (conversation.labels.includes('urgencia-media')) return 'MEDIUM';
  return null;
}

/** ¿Quiere visita? Campo `wantsVisit` o etiqueta seg-visita. */
export function resolveWantsVisit(conversation: Pick<ConversationDTO, 'labels'> & { wantsVisit?: boolean }): boolean {
  return Boolean((conversation as { wantsVisit?: unknown }).wantsVisit) || conversation.labels.includes('seg-visita');
}

/** Pertenencia a un segmento IA (misma definición que el informe del backend). */
export function matchesSegment(
  conversation: ConversationDTO,
  segment: SegmentFilter,
): boolean {
  if (segment === 'ALL') return true;
  const intent = resolveConversationIntent(conversation);
  const leadType = resolveLeadType(conversation);
  const urgency = resolveUrgency(conversation);
  switch (segment) {
    case 'HOT': return intent === 'SALES' && urgency === 'HIGH';
    case 'BUYER': return leadType === 'BUYER';
    case 'RENTER': return leadType === 'RENTER';
    case 'SELLER': return leadType === 'SELLER';
    case 'VISIT': return resolveWantsVisit(conversation);
    case 'FOLLOWUP_AI': return conversation.status === 'OPEN' && intent !== 'OTHER' && intent !== 'UNCLASSIFIED' && (urgency === 'HIGH' || urgency === 'MEDIUM') && !conversation.assigneeId;
  }
}

/** Pendientes de seguimiento: OPEN sin asignar o con mensajes sin leer (misma definición que /reports/overview). */
export function isPendingFollowUp(conversation: Pick<ConversationDTO, 'status' | 'assigneeId' | 'unreadCount'>): boolean {
  return conversation.status === 'OPEN' && (!conversation.assigneeId || conversation.unreadCount > 0);
}

const INTENT_BADGE: Record<ConversationIntent, string> = {
  SALES: 'bg-primary-soft text-primary ring-primary/15',
  SUPPORT: 'bg-primary-soft/60 text-primary ring-primary/10',
  COMPLAINT: 'bg-warn/10 text-warn ring-warn/15',
  HUMAN_REQUEST: 'bg-accent-soft text-accent ring-accent/20',
  OTHER: 'bg-raised text-muted ring-line',
};

function FilterSelect({
  value, onChange, ariaLabel, children,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 w-full appearance-none rounded-lg border border-line bg-surface pl-3 pr-8 text-[11px] font-semibold text-muted outline-none focus:border-primary"
        aria-label={ariaLabel}
      >
        {children}
      </select>
      <Icon name="chevronDown" size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted" />
    </div>
  );
}

const FILTERS: Array<{ id: InboxFilter; label: string }> = [
  { id: 'unattended', label: 'Sin atender' },
  { id: 'mine', label: 'Mías' },
  { id: 'all', label: 'Todas' },
];

export function ConversationList({
  conversations, labels, currentUserId, selectedId, filter, search, channelFilter,
  intentFilter = 'ALL', labelFilter = 'ALL', followUpOnly = false, segmentFilter = 'ALL',
  onFilter, onSearch, onChannel, onIntent, onLabel, onFollowUp, onSegment, onSelect,
}: Props) {
  const labelOptions = useMemo(() => {
    const names = new Set<string>(labels.map((label) => label.name));
    conversations.forEach((conversation) => conversation.labels.forEach((label) => names.add(label)));
    return [...names].sort((a, b) => a.localeCompare(b, 'es'));
  }, [conversations, labels]);

  // Si la etiqueta elegida ya no existe en ninguna conversación, se ignora el filtro.
  const effectiveLabelFilter = labelFilter === 'ALL' || labelOptions.includes(labelFilter) ? labelFilter : 'ALL';

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return conversations
      .filter((conversation) => {
        if (filter === 'unattended' && !(conversation.status === 'OPEN' && !conversation.assigneeId)) return false;
        if (filter === 'mine' && !(conversation.assigneeId === currentUserId && conversation.status !== 'RESOLVED')) return false;
        if (channelFilter !== 'ALL' && conversation.channel !== channelFilter) return false;
        if (followUpOnly && !isPendingFollowUp(conversation)) return false;
        if (!matchesSegment(conversation, segmentFilter)) return false;
        if (intentFilter !== 'ALL' && resolveConversationIntent(conversation) !== intentFilter) return false;
        if (effectiveLabelFilter !== 'ALL' && !conversation.labels.includes(effectiveLabelFilter)) return false;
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
  }, [conversations, filter, search, channelFilter, currentUserId, followUpOnly, intentFilter, effectiveLabelFilter, segmentFilter]);

  const counts = useMemo(() => ({
    unattended: conversations.filter((item) => item.status === 'OPEN' && !item.assigneeId).length,
    mine: conversations.filter((item) => item.assigneeId === currentUserId && item.status !== 'RESOLVED').length,
    all: conversations.length,
    followUp: conversations.filter((item) => isPendingFollowUp(item)).length,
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

        <div className="mt-2.5 space-y-2">
          <FilterSelect value={channelFilter} onChange={(value) => onChannel(value as Channel | 'ALL')} ariaLabel="Filtrar por canal">
            <option value="ALL">Todos los canales</option>
            {ALL_CHANNELS.map((channel) => <option key={channel} value={channel}>{CHANNEL_LABEL[channel]}</option>)}
          </FilterSelect>
          {onIntent && (
            <FilterSelect value={intentFilter} onChange={(value) => onIntent(value as IntentFilter)} ariaLabel="Filtrar por intención">
              <option value="ALL">Todas las intenciones</option>
              {INTENT_KEYS.map((key) => <option key={key} value={key}>{INTENT_LABEL[key]}</option>)}
              <option value="UNCLASSIFIED">Sin clasificar</option>
            </FilterSelect>
          )}
          {onSegment && (
            <FilterSelect value={segmentFilter} onChange={(value) => onSegment(value as SegmentFilter)} ariaLabel="Filtrar por segmento IA">
              <option value="ALL">Todos los segmentos IA</option>
              <option value="HOT">Leads calientes</option>
              <option value="BUYER">Compradores</option>
              <option value="RENTER">Inquilinos</option>
              <option value="SELLER">Vendedores</option>
              <option value="VISIT">Quieren visita</option>
              <option value="FOLLOWUP_AI">Seguimiento prioritario IA</option>
            </FilterSelect>
          )}
          {onLabel && (
            <FilterSelect value={effectiveLabelFilter} onChange={onLabel} ariaLabel="Filtrar por etiqueta">
              <option value="ALL">Todas las etiquetas</option>
              {labelOptions.map((label) => <option key={label} value={label}>{label}</option>)}
            </FilterSelect>
          )}
          {onFollowUp && (
            <button
              type="button"
              aria-pressed={followUpOnly}
              onClick={() => onFollowUp(!followUpOnly)}
              className={cx(
                'flex h-8 w-full items-center justify-center gap-1.5 rounded-lg px-3 text-[11px] font-bold ring-1 transition',
                followUpOnly
                  ? 'bg-accent-soft text-accent ring-accent/20'
                  : 'bg-raised text-muted ring-line hover:text-ink',
              )}
            >
              <Icon name="flag" size={12} /> Pendientes de seguimiento
              <span className="opacity-60">{counts.followUp}</span>
            </button>
          )}
        </div>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <EmptyState icon="search" title="Sin conversaciones" description="Prueba con otro filtro o término de búsqueda." />
        ) : (
          visible.map((conversation) => {
            const active = conversation.id === selectedId;
            const snippet = conversation.lastMessage?.body ?? 'Sin mensajes todavía';
            const intent = resolveConversationIntent(conversation);
            const urgencyAi = resolveUrgency(conversation);
            const wantsVisitAi = resolveWantsVisit(conversation);
            const visibleLabels = conversation.labels.filter(
              (label) => !(label in INTENT_FROM_LABEL) && !(label in LEAD_FROM_LABEL) && label !== 'seg-visita' && !label.startsWith('urgencia-'),
            );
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
                      {intent !== 'UNCLASSIFIED' && (
                        <span className={cx('rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ring-1', INTENT_BADGE[intent])}>
                          {INTENT_LABEL[intent]}
                        </span>
                      )}
                      {urgencyAi === 'HIGH' && (
                        <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-accent ring-1 ring-accent/20">
                          Urgente IA
                        </span>
                      )}
                      {wantsVisitAi && (
                        <span className="rounded bg-primary-soft px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-primary ring-1 ring-primary/15">
                          Quiere visita
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <p className="min-w-0 flex-1 truncate text-[11px] text-muted">{snippet}</p>
                      {conversation.unreadCount > 0 && (
                        <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary-strong px-1 text-[9px] font-bold text-white">{conversation.unreadCount}</span>
                      )}
                    </div>
                    {visibleLabels.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {visibleLabels.slice(0, 3).map((label) => {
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
