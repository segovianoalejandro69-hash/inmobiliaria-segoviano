'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as api from './api';
import { initialIntegrations, isConfigured } from './integrations';
import {
  DEMO_USER,
  MOCK_AUTOMATIONS,
  MOCK_CONTACTS,
  MOCK_LABELS,
  MOCK_MACROS,
  MOCK_MESSAGES_BY_CONVERSATION,
  MOCK_NOTES,
  MOCK_TEAMS,
} from './mock';
import type {
  AutomationDTO,
  Channel,
  ContactDTO,
  ConversationDTO,
  IntegrationState,
  LabelDTO,
  MacroDTO,
  MessageAttachmentDTO,
  MessageDTO,
  NoteDTO,
  Priority,
  TeamDTO,
  TestResultDTO,
  UserDTO,
} from './types';

interface Session {
  user: UserDTO;
  demo: boolean;
}

const SESSION_KEY = 'nexo.session';

export type InboxFilter = 'unattended' | 'mine' | 'all';
export type RealtimeMode = 'socket' | 'polling' | 'offline';

interface StoreValue {
  ready: boolean;
  session: Session | null;
  apiOnline: boolean;
  realtime: RealtimeMode;
  conversations: ConversationDTO[];
  messages: Record<string, MessageDTO[]>;
  contacts: ContactDTO[];
  labels: LabelDTO[];
  macros: MacroDTO[];
  notes: NoteDTO[];
  teams: TeamDTO[];
  automations: AutomationDTO[];
  integrations: IntegrationState[];
  selectedId: string | null;
  typingIn: Record<string, string>;
  login: (email: string, password: string) => Promise<boolean>; // true = sesión demo
  enterDemo: () => void;
  logout: () => void;
  selectConversation: (id: string | null) => void;
  sendMessage: (conversationId: string, body: string, attachments?: MessageAttachmentDTO[]) => Promise<void>;
  resolveConversation: (id: string) => Promise<void>;
  snoozeConversation: (id: string, minutes?: number) => Promise<void>;
  reopenConversation: (id: string) => Promise<void>;
  setPriority: (id: string, priority: Priority) => Promise<void>;
  assignConversation: (id: string, assigneeId: string | null, teamId?: string | null) => Promise<void>;
  toggleLabel: (id: string, label: string) => Promise<void>;
  addNote: (contactId: string, body: string) => void;
  updateContact: (id: string, patch: Partial<ContactDTO>) => Promise<void>;
  saveIntegration: (channel: Channel, enabled: boolean, credentials: Record<string, string>) => Promise<void>;
  testIntegration: (channel: Channel) => Promise<TestResultDTO>;
  addTeam: (team: Omit<TeamDTO, 'id'>) => void;
  toggleTeam: (id: string) => void;
  toggleAutomation: (id: string) => void;
  setTyping: (conversationId: string, active: boolean) => void;
  refresh: () => Promise<void>;
}

const StoreContext = createContext<StoreValue | null>(null);

function readSession(): Session | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed.user?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeSession(session: Session | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (session) window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else window.localStorage.removeItem(SESSION_KEY);
  } catch {
    /* almacenamiento no disponible */
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [apiOnline, setApiOnline] = useState(false);
  const [realtime, setRealtime] = useState<RealtimeMode>('offline');
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [messages, setMessages] = useState<Record<string, MessageDTO[]>>({});
  const [contacts, setContacts] = useState<ContactDTO[]>([]);
  const [labels, setLabels] = useState<LabelDTO[]>([]);
  const [macros, setMacros] = useState<MacroDTO[]>([]);
  const [notes, setNotes] = useState<NoteDTO[]>([]);
  const [teams, setTeams] = useState<TeamDTO[]>([]);
  const [automations, setAutomations] = useState<AutomationDTO[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationState[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [typingIn, setTypingIn] = useState<Record<string, string>>({});

  const typingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const socketRef = useRef<{ disconnect: () => void; emit: (event: string, payload?: unknown) => void } | null>(null);

  /* Sesión y disponibilidad de la API --------------------------------- */
  useEffect(() => {
    const stored = readSession();
    if (stored) setSession(stored);
    setReady(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2200);
    fetch(`${api.API_BASE.replace(/\/api\/v1\/?$/, '')}/health`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('health no ok');
        setApiOnline(true);
      })
      .catch(() => setApiOnline(false))
      .finally(() => clearTimeout(timer));
  }, []);

  /* Carga inicial (lecturas con fallback a mocks) ---------------------- */
  const refresh = useCallback(async () => {
    const [conversationPage, contactPage, labelList, macroList, automationList] = await Promise.all([
      api.listConversations(),
      api.listContacts(),
      api.listLabels(),
      api.listMacros(),
      api.listAutomations(),
    ]);
    setConversations(conversationPage.items);
    setContacts(contactPage.items);
    setLabels(labelList);
    setMacros(macroList);
    setAutomations(automationList);

    const details = await Promise.all(
      conversationPage.items.map(async (conversation) => {
        const detail = await api.getConversation(conversation.id);
        return { id: conversation.id, items: detail?.messages ?? MOCK_MESSAGES_BY_CONVERSATION[conversation.id] ?? [] };
      }),
    );
    const nextMessages: Record<string, MessageDTO[]> = {};
    details.forEach((detail) => {
      nextMessages[detail.id] = detail.items;
    });
    setMessages(nextMessages);
  }, []);

  useEffect(() => {
    if (!ready) return;
    void refresh();
    setNotes(MOCK_NOTES);
    setTeams(MOCK_TEAMS);
    setIntegrations(initialIntegrations());
  }, [ready, refresh]);

  /* Realtime con fallback a polling ------------------------------------ */
  useEffect(() => {
    if (!ready || !apiOnline) {
      setRealtime('offline');
      return;
    }
    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | undefined;

    const startPolling = () => {
      if (cancelled || pollTimer) return;
      setRealtime('polling');
      pollTimer = setInterval(() => {
        void api.listConversations().then((page) => setConversations(page.items));
      }, 20_000);
    };

    void import('socket.io-client')
      .then(({ io }) => {
        if (cancelled) return;
        const socket = io(`${api.SOCKET_URL}/inbox`, { transports: ['websocket', 'polling'], timeout: 5000 });
        socketRef.current = socket;
        const fallbackTimer = setTimeout(() => {
          if (!socket.connected) startPolling();
        }, 6000);
        socket.on('connect', () => {
          clearTimeout(fallbackTimer);
          if (!cancelled) setRealtime('socket');
        });
        socket.on('connect_error', startPolling);
        socket.on('conversation:new', (conversation: ConversationDTO) => {
          setConversations((current) =>
            current.some((item) => item.id === conversation.id) ? current : [conversation, ...current],
          );
        });
        socket.on('conversation:updated', (conversation: ConversationDTO) => {
          setConversations((current) => current.map((item) => (item.id === conversation.id ? conversation : item)));
        });
        socket.on('message:new', (message: MessageDTO) => {
          setMessages((current) => ({
            ...current,
            [message.conversationId]: [...(current[message.conversationId] ?? []), message],
          }));
        });
        socket.on('typing', (payload: { conversationId: string; name: string }) => {
          setTypingIn((current) => ({ ...current, [payload.conversationId]: payload.name }));
          setTimeout(() => {
            setTypingIn((current) => {
              const next = { ...current };
              delete next[payload.conversationId];
              return next;
            });
          }, 3000);
        });
      })
      .catch(startPolling);

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [ready, apiOnline]);

  /* Acciones ----------------------------------------------------------- */
  const patchLocal = useCallback((id: string, patch: Partial<ConversationDTO>) => {
    setConversations((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<boolean> => {
    try {
      const response = await api.login(email, password);
      api.setToken(response.token);
      const next = { user: response.user, demo: false };
      setSession(next);
      writeSession(next);
      return false;
    } catch {
      const next = { user: { ...DEMO_USER, email: email || DEMO_USER.email }, demo: true };
      setSession(next);
      writeSession(next);
      setApiOnline(false);
      return true;
    }
  }, []);

  const enterDemo = useCallback(() => {
    const next = { user: DEMO_USER, demo: true };
    setSession(next);
    writeSession(next);
  }, []);

  const logout = useCallback(() => {
    api.clearToken();
    setSession(null);
    writeSession(null);
    setSelectedId(null);
  }, []);

  const selectConversation = useCallback((id: string | null) => {
    setSelectedId(id);
    if (id) {
      patchLocal(id, { unreadCount: 0 });
      socketRef.current?.emit('conversation:open', { conversationId: id });
    }
  }, [patchLocal]);

  const sendMessage = useCallback(async (conversationId: string, body: string, attachments?: MessageAttachmentDTO[]) => {
    const temporaryId = `local-${Date.now()}`;
    const optimistic: MessageDTO = {
      id: temporaryId,
      conversationId,
      senderType: 'AGENT',
      senderId: session?.user.id ?? 'u1',
      direction: 'OUTBOUND',
      body,
      contentType: attachments?.length ? 'ATTACHMENT' : 'TEXT',
      ...(attachments?.length ? { attachments } : {}),
      createdAt: new Date().toISOString(),
    };
    setMessages((current) => ({
      ...current,
      [conversationId]: [...(current[conversationId] ?? []), optimistic],
    }));
    patchLocal(conversationId, { lastMessage: optimistic, lastActivityAt: optimistic.createdAt, status: 'OPEN' });
    const saved = await api.postMessage(conversationId, body, attachments);
    if (saved) {
      setMessages((current) => ({
        ...current,
        [conversationId]: (current[conversationId] ?? []).map((item) => (item.id === temporaryId ? saved : item)),
      }));
      patchLocal(conversationId, { lastMessage: saved });
    }
  }, [patchLocal, session?.user.id]);

  const resolveConversation = useCallback(async (id: string) => {
    patchLocal(id, { status: 'RESOLVED', snoozedUntil: null });
    await api.postResolve(id);
  }, [patchLocal]);

  const snoozeConversation = useCallback(async (id: string, minutes = 180) => {
    const until = new Date(Date.now() + minutes * 60_000).toISOString();
    patchLocal(id, { status: 'SNOOZED', snoozedUntil: until });
    await api.patchConversation(id, { status: 'SNOOZED', snoozedUntil: until });
  }, [patchLocal]);

  const reopenConversation = useCallback(async (id: string) => {
    patchLocal(id, { status: 'OPEN', snoozedUntil: null });
    await api.patchConversation(id, { status: 'OPEN', snoozedUntil: null });
  }, [patchLocal]);

  const setPriority = useCallback(async (id: string, priority: Priority) => {
    patchLocal(id, { priority });
    await api.patchConversation(id, { priority });
  }, [patchLocal]);

  const assignConversation = useCallback(async (id: string, assigneeId: string | null, teamId?: string | null) => {
    patchLocal(id, {
      assigneeId,
      ...(teamId !== undefined ? { teamId } : {}),
    });
    await api.postAssign(id, assigneeId, teamId);
  }, [patchLocal]);

  const toggleLabel = useCallback(async (id: string, label: string) => {
    const current = conversations.find((item) => item.id === id);
    if (!current) return;
    const nextLabels = current.labels.includes(label)
      ? current.labels.filter((value) => value !== label)
      : [...current.labels, label];
    patchLocal(id, { labels: nextLabels });
    await api.postLabels(id, nextLabels);
  }, [conversations, patchLocal]);

  const addNote = useCallback((contactId: string, body: string) => {
    if (!body.trim()) return;
    setNotes((current) => [
      {
        id: `note-${Date.now()}`,
        contactId,
        body: body.trim(),
        authorId: session?.user.id ?? 'u1',
        createdAt: new Date().toISOString(),
      },
      ...current,
    ]);
  }, [session?.user.id]);

  const updateContact = useCallback(async (id: string, patch: Partial<ContactDTO>) => {
    setContacts((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
    setConversations((current) =>
      current.map((item) => (item.contactId === id ? { ...item, contact: { ...item.contact, ...patch } } : item)),
    );
    await api.patchContact(id, patch);
  }, []);

  const saveIntegration = useCallback(async (channel: Channel, enabled: boolean, credentials: Record<string, string>) => {
    setIntegrations((current) =>
      current.map((item) =>
        item.channel === channel
          ? { ...item, enabled, credentials, updatedAt: new Date().toISOString() }
          : item,
      ),
    );
    await api.saveIntegration(channel, { enabled, credentials });
  }, []);

  const testIntegration = useCallback(async (channel: Channel): Promise<TestResultDTO> => {
    const remoteResult = await api.testIntegration(channel);
    if (!apiOnline || session?.demo) {
      const state = integrations.find((item) => item.channel === channel);
      const configured = isConfigured(channel, state?.credentials ?? {});
      return configured
        ? { ok: true, message: 'Modo demo: credenciales completas. La conexión real se validará con la API.' }
        : { ok: false, message: 'Faltan credenciales obligatorias. Completa los campos marcados.' };
    }
    return remoteResult;
  }, [apiOnline, integrations, session?.demo]);

  const addTeam = useCallback((team: Omit<TeamDTO, 'id'>) => {
    setTeams((current) => [...current, { ...team, id: `t-${Date.now()}` }]);
  }, []);

  const toggleTeam = useCallback((id: string) => {
    setTeams((current) => current.map((team) => (team.id === id ? { ...team, active: !team.active } : team)));
  }, []);

  const toggleAutomation = useCallback((id: string) => {
    setAutomations((current) =>
      current.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item)),
    );
  }, []);

  const setTyping = useCallback((conversationId: string, active: boolean) => {
    socketRef.current?.emit(active ? 'typing:start' : 'typing:stop', { conversationId });
    const existing = typingTimers.current[conversationId];
    if (existing) clearTimeout(existing);
    if (!active) {
      setTypingIn((current) => {
        const next = { ...current };
        delete next[conversationId];
        return next;
      });
      return;
    }
    const conversation = conversations.find((item) => item.id === conversationId);
    typingTimers.current[conversationId] = setTimeout(() => {
      setTypingIn((current) => ({
        ...current,
        [conversationId]: conversation?.contact.name ?? 'El contacto',
      }));
    }, 900);
  }, [conversations]);

  const value = useMemo<StoreValue>(
    () => ({
      ready, session, apiOnline, realtime, conversations, messages, contacts, labels, macros,
      notes, teams, automations, integrations, selectedId, typingIn,
      login, enterDemo, logout, selectConversation, sendMessage, resolveConversation,
      snoozeConversation, reopenConversation, setPriority, assignConversation, toggleLabel,
      addNote, updateContact, saveIntegration, testIntegration, addTeam, toggleTeam,
      toggleAutomation, setTyping, refresh,
    }),
    [
      ready, session, apiOnline, realtime, conversations, messages, contacts, labels, macros,
      notes, teams, automations, integrations, selectedId, typingIn,
      login, enterDemo, logout, selectConversation, sendMessage, resolveConversation,
      snoozeConversation, reopenConversation, setPriority, assignConversation, toggleLabel,
      addNote, updateContact, saveIntegration, testIntegration, addTeam, toggleTeam,
      toggleAutomation, setTyping, refresh,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const context = useContext(StoreContext);
  if (!context) throw new Error('useStore debe usarse dentro de StoreProvider');
  return context;
}
