'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon, type IconName } from '@/components/icons';
import { ConversationList, type IntentFilter, type SegmentFilter } from '@/components/inbox/ConversationList';
import { Thread } from '@/components/inbox/Thread';
import { ContactPanel } from '@/components/inbox/ContactPanel';
import { getReport } from '@/lib/api';
import { useStore, type InboxFilter } from '@/lib/store';
import { cx } from '@/lib/utils';
import type { Channel, Priority } from '@/lib/types';

function Metric({ icon, label, value, tone = 'primary', hint }: {
  icon: IconName; label: string; value: string | number; tone?: 'primary' | 'accent' | 'warn' | 'info' | 'neutral'; hint?: string;
}) {
  const tones = {
    primary: 'bg-primary-soft text-primary', accent: 'bg-accent-soft text-accent',
    warn: 'bg-warn/10 text-warn', info: 'bg-primary-soft/60 text-primary', neutral: 'bg-raised text-muted',
  };
  return (
    <div className="flex min-w-[152px] items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2.5">
      <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', tones[tone])}><Icon name={icon} size={17} /></span>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</p>
        <p className="text-lg font-bold leading-tight text-ink">{value}</p>
        {hint && <p className="truncate text-[9px] text-muted">{hint}</p>}
      </div>
    </div>
  );
}

export default function InboxPage() {
  const store = useStore();
  const {
    conversations, messages, contacts, users, labels, macros, notes, teams, integrations,
    session, selectedId, typingIn, selectConversation, sendMessage, resolveConversation,
    snoozeConversation, reopenConversation, setPriority, assignConversation,
    toggleLabel, setAutomationMode, addNote, updateContact, setTyping,
    aiSuggest, summarizeConversation,
  } = store;
  const { data: report } = useQuery({ queryKey: ['report'], queryFn: getReport });

  const [filter, setFilter] = useState<InboxFilter>('unattended');
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<Channel | 'ALL'>('ALL');
  const [intentFilter, setIntentFilter] = useState<IntentFilter>('ALL');
  const [labelFilter, setLabelFilter] = useState('ALL');
  const [followUpOnly, setFollowUpOnly] = useState(false);
  const [segmentFilter, setSegmentFilter] = useState<SegmentFilter>('ALL');
  const [showContact, setShowContact] = useState(true);
  const [mobileView, setMobileView] = useState<'list' | 'thread'>('list');

  useEffect(() => {
    if (!selectedId && conversations.length > 0) selectConversation(conversations[0].id);
  }, [selectedId, conversations, selectConversation]);

  const selected = useMemo(
    () => conversations.find((item) => item.id === selectedId) ?? null,
    [conversations, selectedId],
  );

  const metrics = useMemo(() => ({
    open: conversations.filter((item) => item.status === 'OPEN').length,
    unattended: conversations.filter((item) => item.status === 'OPEN' && !item.assigneeId).length,
    mine: conversations.filter((item) => item.assigneeId === (session?.user.id ?? 'u1') && item.status !== 'RESOLVED').length,
    resolved: conversations.filter((item) => item.status === 'RESOLVED').length,
    activeChannels: integrations.filter((item) => item.enabled).length,
  }), [conversations, integrations, session?.user.id]);

  return (
    <div className="flex h-full flex-col">
      {/* Métricas rápidas */}
      <div className="scroll-thin flex shrink-0 gap-2.5 overflow-x-auto border-b border-line bg-bg px-4 py-3 sm:px-6">
        <Metric icon="inbox" label="Abiertas" value={metrics.open} tone="primary" />
        <Metric icon="bolt" label="Sin atender" value={metrics.unattended} tone="accent" />
        <Metric icon="user" label="Mías" value={metrics.mine} tone="info" />
        <Metric icon="circleCheck" label="Resueltas" value={metrics.resolved} tone="neutral" />
        <Metric icon="clock" label="1ª respuesta" value={report ? `${report.avgFirstResponseMins} min` : '—'} tone="primary" />
        <Metric icon="smile" label="CSAT" value={report?.csatCount ? `${report.csat}/5` : '—'} tone="accent" hint={report?.csatCount ? `${report.csatCount} valoraciones` : 'Sin valoraciones'} />
        <Metric icon="settings" label="Canales activos" value={metrics.activeChannels} tone="info" />
      </div>

      {/* Tres columnas */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className={cx('h-full w-full shrink-0 md:w-[330px]', mobileView === 'thread' ? 'hidden md:block' : 'block')}>
          <ConversationList
            conversations={conversations}
            labels={labels}
            currentUserId={session?.user.id ?? 'u1'}
            selectedId={selectedId}
            filter={filter}
            search={search}
            channelFilter={channelFilter}
            intentFilter={intentFilter}
            labelFilter={labelFilter}
            followUpOnly={followUpOnly}
            segmentFilter={segmentFilter}
            onFilter={setFilter}
            onSearch={setSearch}
            onChannel={setChannelFilter}
            onIntent={setIntentFilter}
            onLabel={setLabelFilter}
            onFollowUp={setFollowUpOnly}
            onSegment={setSegmentFilter}
            onSelect={(id) => { selectConversation(id); setMobileView('thread'); }}
          />
        </div>

        <div className={cx('h-full min-w-0 flex-1', mobileView === 'list' ? 'hidden md:flex' : 'flex')}>
          {selected ? (
            <Thread
              conversation={selected}
              messages={messages[selected.id] ?? []}
              typingName={typingIn[selected.id]}
              users={users}
              teams={teams}
              labels={labels}
              macros={macros}
              showContactPanel={showContact}
              onToggleContactPanel={() => setShowContact((value) => !value)}
              onSend={(body, attachments) => sendMessage(selected.id, body, attachments)}
              onResolve={() => void resolveConversation(selected.id)}
              onSnooze={() => void snoozeConversation(selected.id, 180)}
              onReopen={() => void reopenConversation(selected.id)}
              onPriority={(priority: Priority) => void setPriority(selected.id, priority)}
              onAssign={(assigneeId, teamId) => void assignConversation(selected.id, assigneeId, teamId)}
              onToggleLabel={(label) => void toggleLabel(selected.id, label)}
              onAutomationMode={(mode) => void setAutomationMode(selected.id, mode)}
              onAiSuggest={(action, text) => aiSuggest(action, text)}
              onAiSummarize={() => summarizeConversation(selected.id)}
              onTyping={(active) => setTyping(selected.id, active)}
            />
          ) : (
            <div className="flex h-full flex-1 items-center justify-center bg-bg px-6 text-center">
              <div>
                <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-xl bg-primary-soft text-primary"><Icon name="inbox" size={26} /></span>
                <h2 className="text-sm font-bold text-ink">Selecciona una conversación</h2>
                <p className="mt-1 text-xs text-muted">Todas tus conversaciones están en la columna izquierda.</p>
              </div>
            </div>
          )}
        </div>

        {showContact && selected && (
          <>
            <button className="fixed inset-0 z-20 bg-ink/30 lg:hidden" onClick={() => setShowContact(false)} aria-label="Cerrar perfil" />
            <div className="fixed inset-y-0 right-0 z-30 shadow-pop lg:static lg:z-auto lg:shadow-none">
              <ContactPanel
                contact={contacts.find((item) => item.id === selected.contactId) ?? selected.contact}
                conversations={conversations}
                notes={notes}
                labels={labels}
                users={users}
                onAddNote={(body) => void addNote(selected.contactId, body, selected.id)}
                onUpdateContact={(patch) => void updateContact(selected.contactId, patch)}
                onToggleLabel={(label) => void toggleLabel(selected.id, label)}
                onSelectConversation={(id) => { selectConversation(id); setMobileView('thread'); }}
                onClose={() => setShowContact(false)}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
