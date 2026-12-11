'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import { Avatar, Button, EmptyState } from '@/components/ui';
import {
  CHANNEL_BADGE, CHANNEL_LABEL, cx, fullDate, labelColor, PRIORITY_LABEL,
  relativeTime, STATUS_LABEL, timeOnly,
} from '@/lib/utils';
import type {
  AutomationMode, ConversationDTO, LabelDTO, MacroDTO, MessageAttachmentDTO, MessageDTO, Priority, TeamDTO, UserDTO,
} from '@/lib/types';

interface Props {
  conversation: ConversationDTO;
  messages: MessageDTO[];
  typingName?: string;
  users: UserDTO[];
  teams: TeamDTO[];
  labels: LabelDTO[];
  macros: MacroDTO[];
  showContactPanel: boolean;
  onToggleContactPanel: () => void;
  onSend: (body: string, attachments?: MessageAttachmentDTO[]) => Promise<void>;
  onResolve: () => void;
  onSnooze: () => void;
  onReopen: () => void;
  onPriority: (priority: Priority) => void;
  onAssign: (assigneeId: string | null, teamId?: string | null) => void;
  onToggleLabel: (label: string) => void;
  onAutomationMode: (mode: AutomationMode) => void;
  onAiSuggest: (action: 'draft' | 'improve' | 'summarize', text: string) => Promise<string>;
  onAiSummarize: () => Promise<string>;
  onTyping: (active: boolean) => void;
}

type Menu = 'priority' | 'assign' | 'labels' | 'macros' | 'ai' | null;

function dayKey(iso: string): string {
  return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
}

function slaLabel(iso?: string | null): { text: string; urgent: boolean } | null {
  if (!iso) return null;
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  if (mins < 0) return { text: `SLA vencido ${Math.abs(mins)} min`, urgent: true };
  return { text: `SLA ${mins} min`, urgent: mins <= 15 };
}

export function Thread({
  conversation, messages, typingName, users, teams, labels, macros,
  showContactPanel, onToggleContactPanel, onSend, onResolve, onSnooze, onReopen,
  onPriority, onAssign, onToggleLabel, onAutomationMode, onAiSuggest, onAiSummarize, onTyping,
}: Props) {
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<MessageAttachmentDTO[]>([]);
  const [menu, setMenu] = useState<Menu>(null);
  const [sending, setSending] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft('');
    setAttachments([]);
  }, [conversation.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, conversation.id]);

  const sla = useMemo(() => (conversation.status === 'RESOLVED' ? null : slaLabel(conversation.slaDueAt)), [conversation]);

  const send = async () => {
    const body = draft.trim();
    if (!body && attachments.length === 0) return;
    setSending(true);
    await onSend(body || '(archivo adjunto)', attachments.length ? attachments : undefined);
    setDraft('');
    setAttachments([]);
    onTyping(false);
    setSending(false);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  };

  const onFiles = (files: FileList | null) => {
    if (!files) return;
    const next = Array.from(files).map((file) => ({
      url: '#',
      mimeType: file.type || 'application/octet-stream',
      name: file.name,
    }));
    setAttachments((current) => [...current, ...next]);
  };

  const lastIncoming = [...messages].reverse().find((item) => item.direction === 'INBOUND');

  const runAiDraft = async () => {
    setMenu(null);
    setAiBusy(true);
    const text = await onAiSuggest('draft', lastIncoming?.body ?? '');
    if (text) setDraft(text);
    setAiBusy(false);
  };

  const runAiImprove = async () => {
    setMenu(null);
    if (!draft.trim()) return;
    setAiBusy(true);
    const text = await onAiSuggest('improve', draft);
    if (text) setDraft(text);
    setAiBusy(false);
  };

  const runAiSummarize = async () => {
    setMenu(null);
    setAiBusy(true);
    const text = await onAiSummarize();
    setAiBusy(false);
    if (text) setAiNotice(text);
  };

  const assignee = users.find((user) => user.id === conversation.assigneeId);
  const team = teams.find((item) => item.id === conversation.teamId);

  return (
    <section className="flex h-full min-w-0 flex-1 flex-col bg-bg">
      {/* Cabecera del hilo */}
      <div className="shrink-0 border-b border-line bg-surface px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <button className="rounded-lg p-1.5 text-muted hover:bg-raised lg:hidden" onClick={onToggleContactPanel} aria-label="Ver contacto">
            <Icon name="user" size={18} />
          </button>
          <Avatar name={conversation.contact.name} size={40} online={conversation.status === 'OPEN'} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-sm font-bold text-ink">{conversation.contact.name}</h2>
              <span className={cx('rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ring-1', CHANNEL_BADGE[conversation.channel])}>
                {CHANNEL_LABEL[conversation.channel]}
              </span>
              <span className="rounded bg-raised px-1.5 py-0.5 text-[10px] font-semibold text-muted">{STATUS_LABEL[conversation.status]}</span>
              <button
                onClick={() => onAutomationMode(conversation.automationMode === 'HUMAN' ? 'AUTOMATIC' : 'HUMAN')}
                title="Alternar entre control automático y humano"
                className={cx(
                  'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ring-1 transition',
                  conversation.automationMode === 'HUMAN'
                    ? 'bg-accent-soft text-accent ring-accent/20'
                    : 'bg-primary-soft text-primary ring-primary/15',
                )}
              >
                <Icon name={conversation.automationMode === 'HUMAN' ? 'user' : 'bot'} size={12} />
                {conversation.automationMode === 'HUMAN' ? 'Modo humano' : 'Automático'}
              </button>
              {sla && (
                <span className={cx('rounded px-1.5 py-0.5 text-[10px] font-bold', sla.urgent ? 'bg-accent-soft text-accent' : 'bg-primary-soft text-primary')}>
                  {sla.text}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-muted">
              {assignee ? `Asignado a ${assignee.name}` : 'Sin asignar'}
              {team ? ` · ${team.name}` : ''}
              {typingName ? <span className="ml-2 font-semibold text-primary">· {typingName} está escribiendo…</span> : null}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <div className="relative">
              <Button size="sm" variant="secondary" icon="circleCheck" onClick={conversation.status === 'RESOLVED' ? onReopen : onResolve}>
                <span className="hidden sm:inline">{conversation.status === 'RESOLVED' ? 'Reabrir' : 'Resolver'}</span>
              </Button>
            </div>
            <Button size="sm" variant="ghost" icon="clock" onClick={onSnooze} title="Posponer 3 horas" className="hidden sm:inline-flex" />
            <div className="relative">
              <button onClick={() => setMenu(menu === 'priority' ? null : 'priority')} className="rounded-lg p-2 text-muted hover:bg-raised hover:text-ink" title="Prioridad">
                <Icon name="flag" size={17} />
              </button>
              {menu === 'priority' && (
                <div className="absolute right-0 top-10 z-30 w-40 rounded-xl border border-line bg-surface p-1.5 shadow-pop">
                  {(Object.keys(PRIORITY_LABEL) as Priority[]).map((priority) => (
                    <button key={priority} onClick={() => { onPriority(priority); setMenu(null); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-ink hover:bg-raised">
                      <Icon name="flag" size={13} className={priority === 'URGENT' ? 'text-accent' : priority === 'HIGH' ? 'text-primary' : 'text-muted'} />
                      {PRIORITY_LABEL[priority]}
                      {conversation.priority === priority && <Icon name="check" size={13} className="ml-auto text-primary" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="relative">
              <button onClick={() => setMenu(menu === 'assign' ? null : 'assign')} className="rounded-lg p-2 text-muted hover:bg-raised hover:text-ink" title="Asignar">
                <Icon name="user" size={17} />
              </button>
              {menu === 'assign' && (
                <div className="absolute right-0 top-10 z-30 w-52 rounded-xl border border-line bg-surface p-1.5 shadow-pop">
                  <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-muted">Agentes</p>
                  <button onClick={() => { onAssign(null); setMenu(null); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-muted hover:bg-raised">Sin asignar</button>
                  {users.map((user) => (
                    <button key={user.id} onClick={() => { onAssign(user.id); setMenu(null); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-ink hover:bg-raised">
                      <Avatar name={user.name} size={22} /> {user.name}
                      {conversation.assigneeId === user.id && <Icon name="check" size={13} className="ml-auto text-primary" />}
                    </button>
                  ))}
                  <p className="mt-1 border-t border-line px-2 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wide text-muted">Equipos</p>
                  {teams.map((item) => (
                    <button key={item.id} onClick={() => { onAssign(conversation.assigneeId ?? null, item.id); setMenu(null); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-ink hover:bg-raised">
                      <Icon name="users" size={14} /> {item.name}
                      {conversation.teamId === item.id && <Icon name="check" size={13} className="ml-auto text-primary" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="relative">
              <button onClick={() => setMenu(menu === 'labels' ? null : 'labels')} className="rounded-lg p-2 text-muted hover:bg-raised hover:text-ink" title="Etiquetas">
                <Icon name="tag" size={17} />
              </button>
              {menu === 'labels' && (
                <div className="absolute right-0 top-10 z-30 w-48 rounded-xl border border-line bg-surface p-1.5 shadow-pop">
                  {labels.map((label) => (
                    <button key={label.id} onClick={() => onToggleLabel(label.name)} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-ink hover:bg-raised">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: label.color }} />
                      {label.name}
                      {conversation.labels.includes(label.name) && <Icon name="check" size={13} className="ml-auto text-primary" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="relative">
              <button onClick={() => setMenu(menu === 'ai' ? null : 'ai')} className="rounded-lg p-2 text-primary hover:bg-primary-soft" title="Funciones de IA">
                <Icon name="sparkles" size={17} />
              </button>
              {menu === 'ai' && (
                <div className="absolute right-0 top-10 z-30 w-56 rounded-xl border border-line bg-surface p-1.5 shadow-pop">
                  <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-muted">Asistente IA</p>
                  <button onClick={() => void runAiDraft()} disabled={aiBusy || !lastIncoming} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-ink hover:bg-raised disabled:opacity-50">
                    <Icon name="pencil" size={13} className="text-primary" /> Redactar respuesta
                  </button>
                  <button onClick={() => void runAiImprove()} disabled={aiBusy || !draft.trim()} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-ink hover:bg-raised disabled:opacity-50">
                    <Icon name="sparkles" size={13} className="text-primary" /> Mejorar mi texto
                  </button>
                  <button onClick={() => void runAiSummarize()} disabled={aiBusy || messages.length === 0} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-ink hover:bg-raised disabled:opacity-50">
                    <Icon name="bolt" size={13} className="text-primary" /> Resumir conversación
                  </button>
                  {aiBusy && <p className="px-2 py-1 text-[10px] text-muted">La IA está trabajando…</p>}
                </div>
              )}
            </div>
            <button onClick={onToggleContactPanel} className="rounded-lg p-2 text-muted hover:bg-raised hover:text-ink" title="Perfil del contacto">
              <Icon name={showContactPanel ? 'chevronRight' : 'chevronLeft'} size={17} />
            </button>
          </div>
        </div>
        {conversation.labels.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5 pl-1">
            {conversation.labels.map((label) => {
              const color = labelColor(label, labels);
              return (
                <button key={label} onClick={() => onToggleLabel(label)} className="group inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold" style={{ color, backgroundColor: `${color}18` }}>
                  {label} <Icon name="close" size={10} className="opacity-0 group-hover:opacity-100" />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Mensajes */}
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        {messages.length === 0 ? (
          <EmptyState icon="mail" title="Aún no hay mensajes" description="Escribe el primer mensaje para empezar la conversación." />
        ) : (
          <div className="mx-auto max-w-3xl space-y-3">
            {messages.map((message, index) => {
              const previous = messages[index - 1];
              const showDay = !previous || dayKey(previous.createdAt) !== dayKey(message.createdAt);
              const isAgent = message.senderType === 'AGENT';
              const isSystem = message.senderType === 'SYSTEM';
              const isBot = message.senderType === 'BOT';
              return (
                <React.Fragment key={message.id}>
                  {showDay && (
                    <div className="flex items-center gap-3 py-2">
                      <span className="h-px flex-1 bg-line" />
                      <span className="rounded-full bg-raised px-3 py-1 text-[10px] font-semibold text-muted">{dayKey(message.createdAt)}</span>
                      <span className="h-px flex-1 bg-line" />
                    </div>
                  )}
                  {isSystem ? (
                    <div className="flex justify-center">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-raised px-3 py-1.5 text-[10px] font-medium text-muted ring-1 ring-line">
                        <Icon name="info" size={12} /> {message.body}
                      </span>
                    </div>
                  ) : (
                    <div className={cx('flex items-end gap-2', isAgent ? 'justify-end' : 'justify-start')}>
                      {!isAgent && (
                        isBot
                          ? <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"><Icon name="bot" size={15} /></span>
                          : <Avatar name={conversation.contact.name} size={28} />
                      )}
                      <div className={cx('max-w-[78%] sm:max-w-[70%]', isAgent && 'items-end text-right')}>
                        <div className={cx(
                          'mb-1 flex items-center gap-2 text-[10px] font-semibold text-muted',
                          isAgent && 'justify-end',
                        )}>
                          <span>{isAgent ? (users.find((user) => user.id === message.senderId)?.name ?? 'Tú') : isBot ? 'Asistente Segoviano' : conversation.contact.name}</span>
                          <span className="opacity-70" suppressHydrationWarning>{timeOnly(message.createdAt)}</span>
                        </div>
                        <div className={cx(
                          'rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed',
                          isAgent
                            ? 'rounded-tr-sm bg-primary-strong text-white'
                            : isBot
                              ? 'rounded-tl-sm bg-primary-soft text-ink ring-1 ring-primary/15'
                              : 'rounded-tl-sm bg-surface text-ink ring-1 ring-line',
                        )}>
                          {message.contentType === 'VOICE_NOTE' && <Icon name="play" size={14} className="mr-1.5 inline" />}
                          <span className="whitespace-pre-wrap break-words">{message.body}</span>
                          {message.attachments?.map((attachment) => (
                            <div key={attachment.name} className={cx('mt-2 flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] font-semibold', isAgent ? 'bg-white/15' : 'bg-raised')}>
                              <Icon name="paperclip" size={13} /> {attachment.name}
                            </div>
                          ))}
                        </div>
                      </div>
                      {isAgent && <Avatar name={users.find((user) => user.id === message.senderId)?.name ?? 'Tú'} size={28} />}
                    </div>
                  )}
                </React.Fragment>
              );
            })}
            {typingName && (
              <div className="flex items-center gap-2 text-[11px] font-medium text-muted">
                <Avatar name={typingName} size={24} />
                <span className="flex items-center gap-1 rounded-full bg-surface px-3 py-2 ring-1 ring-line">
                  {[0, 1, 2].map((dot) => (
                    <span key={dot} className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-primary-strong" style={{ animationDelay: `${dot * 180}ms` }} />
                  ))}
                  <span className="ml-1.5">{typingName} está escribiendo…</span>
                </span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Editor */}
      <div className="shrink-0 border-t border-line bg-surface px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-3xl">
          {aiNotice && (
            <div className="mb-2 flex items-start gap-2 rounded-lg bg-primary-soft px-3 py-2 text-[11px] leading-relaxed text-primary">
              <Icon name="sparkles" size={14} className="mt-0.5 shrink-0" />
              <p className="min-w-0 flex-1 whitespace-pre-wrap">{aiNotice}</p>
              <button onClick={() => setAiNotice(null)} className="shrink-0 rounded p-0.5 hover:bg-surface" aria-label="Cerrar resumen"><Icon name="close" size={12} /></button>
            </div>
          )}
          {conversation.automationMode === 'HUMAN' && (
            <div className="mb-2 flex items-center gap-2 rounded-lg bg-accent-soft px-3 py-2 text-[11px] font-semibold text-accent">
              <Icon name="shield" size={14} /> Modo humano activo: n8n no generará respuestas automáticas.
            </div>
          )}
          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {attachments.map((attachment, index) => (
                <span key={`${attachment.name}-${index}`} className="inline-flex items-center gap-1.5 rounded-lg bg-raised px-2 py-1 text-[11px] font-semibold text-ink">
                  <Icon name="paperclip" size={12} className="text-muted" /> {attachment.name}
                  <button onClick={() => setAttachments((current) => current.filter((_, position) => position !== index))} className="text-muted hover:text-danger" aria-label="Quitar adjunto"><Icon name="close" size={12} /></button>
                </span>
              ))}
            </div>
          )}
          <div className="relative rounded-lg border border-line bg-surface focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/15">
            <textarea
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                onTyping(Boolean(event.target.value));
              }}
              onKeyDown={onKeyDown}
              onBlur={() => onTyping(false)}
              rows={2}
              placeholder={`Responder a ${conversation.contact.name}…`}
              className="w-full resize-none bg-transparent px-3.5 pb-9 pt-3 text-[13px] leading-relaxed text-ink outline-none placeholder:text-muted/70"
            />
            <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center gap-1">
              <input ref={fileRef} type="file" multiple className="hidden" onChange={(event) => onFiles(event.target.files)} />
              <button onClick={() => fileRef.current?.click()} className="rounded-lg p-1.5 text-muted hover:bg-raised hover:text-ink" title="Adjuntar archivo"><Icon name="paperclip" size={16} /></button>
              <div className="relative">
                <button onClick={() => setMenu(menu === 'macros' ? null : 'macros')} className="rounded-lg p-1.5 text-muted hover:bg-raised hover:text-ink" title="Respuestas rápidas"><Icon name="bolt" size={16} /></button>
                {menu === 'macros' && (
                  <div className="absolute bottom-9 left-0 z-30 w-72 rounded-xl border border-line bg-surface p-1.5 shadow-pop">
                    <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-muted">Respuestas rápidas</p>
                    {macros.map((macro) => (
                      <button key={macro.id} onClick={() => { setDraft(macro.body); setMenu(null); }} className="block w-full rounded-lg px-2 py-2 text-left hover:bg-raised">
                        <span className="block text-xs font-bold text-ink">{macro.name} {macro.shortcut && <span className="ml-1 text-[10px] font-normal text-primary">{macro.shortcut}</span>}</span>
                        <span className="mt-0.5 block truncate text-[10px] text-muted">{macro.body}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button onClick={() => (draft.trim() ? void runAiImprove() : void runAiDraft())} disabled={aiBusy} className="rounded-lg p-1.5 text-primary hover:bg-primary-soft disabled:opacity-50" title="IA: redactar o mejorar el texto"><Icon name="sparkles" size={16} /></button>
              <button onClick={() => setDraft((current) => `${current}${current ? ' ' : ''}😊`)} className="rounded-lg p-1.5 text-muted hover:bg-raised hover:text-ink" title="Añadir emoji"><Icon name="smile" size={16} /></button>
              <span className="ml-auto hidden pr-2 text-[10px] text-muted sm:block">Enter para enviar · Shift+Enter para salto</span>
              <Button size="sm" variant="primary" icon="send" onClick={() => void send()} disabled={sending || (!draft.trim() && attachments.length === 0)}>
                {sending ? '…' : 'Enviar'}
              </Button>
            </div>
          </div>
          <p className="mt-1.5 flex items-center gap-1.5 text-[10px] text-muted">
            <Icon name="shield" size={11} /> La respuesta se envía por {CHANNEL_LABEL[conversation.channel]} y queda registrada en el hilo.
          </p>
        </div>
      </div>
    </section>
  );
}
