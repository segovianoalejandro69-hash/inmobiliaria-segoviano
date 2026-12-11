'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as api from './api';
import { DEMO_USER } from './mock';
import type {
  AutomationDTO,
  AutomationMode,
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
  error: string | null;
  clearError: () => void;
  conversations: ConversationDTO[];
  messages: Record<string, MessageDTO[]>;
  contacts: ContactDTO[];
  users: UserDTO[];
  labels: LabelDTO[];
  macros: MacroDTO[];
  notes: NoteDTO[];
  teams: TeamDTO[];
  automations: AutomationDTO[];
  integrations: IntegrationState[];
  selectedId: string | null;
  typingIn: Record<string, string>;
  /** Resultado del acceso: ok (API), demo (explícito) o error. */
  login: (email: string, password: string) => Promise<'ok' | 'demo' | 'error'>;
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
  setAutomationMode: (id: string, mode: AutomationMode) => Promise<void>;
  addNote: (contactId: string, body: string, conversationId?: string) => Promise<void>;
  updateContact: (id: string, patch: Partial<ContactDTO>) => Promise<void>;
  createContact: (payload: Partial<ContactDTO>) => Promise<ContactDTO | null>;
  deleteContact: (id: string) => Promise<void>;
  saveIntegration: (channel: Channel, enabled: boolean, credentials: Record<string, string>) => Promise<void>;
  testIntegration: (channel: Channel) => Promise<TestResultDTO>;
  addTeam: (name: string, description?: string) => Promise<void>;
  toggleAutomation: (id: string, enabled: boolean) => Promise<void>;
  setTyping: (conversationId: string, active: boolean) => void;
  aiSuggest: (action: api.CopilotAction, text: string) => Promise<string>;
  summarizeConversation: (conversationId: string) => Promise<string>;
  refresh: () => Promise<void>;
}

const StoreContext = createContext<StoreValue | null>(null);

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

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
  const [error, setError] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [messages, setMessages] = useState<Record<string, MessageDTO[]>>({});
  const [contacts, setContacts] = useState<ContactDTO[]>([]);
  const [users, setUsers] = useState<UserDTO[]>([]);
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

  /* Sesión y disponibilidad real de la API -------------------------------- */
  useEffect(() => {
    const stored = readSession();
    if (stored) setSession(stored);
    setReady(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    fetch(`${api.API_BASE.replace(/\/api\/v1\/?$/, '')}/health`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('health no ok');
        setApiOnline(true);
      })
      .catch(() => setApiOnline(false))
      .finally(() => clearTimeout(timer));
  }, []);

  /* Carga desde la API. Sin mocks salvo modo demo explícito. -------------- */
  const refresh = useCallback(async () => {
    try {
      const [conversationPage, contactPage, labelList, macroList, automationList, teamList, userList, integrationList] =
        await Promise.all([
          api.listConversations(),
          api.listContacts(),
          api.listLabels(),
          api.listMacros(),
          api.listAutomations(),
          api.listTeams().catch(() => []),
          api.listUsers().catch(() => []),
          api.listIntegrations().catch(() => []),
        ]);
      setConversations(conversationPage.items);
      setContacts(contactPage.items);
      setLabels(labelList);
      setMacros(macroList);
      setAutomations(automationList);
      setTeams(teamList);
      setUsers(userList);
      setIntegrations(integrationList);

      const details = await Promise.all(
        conversationPage.items.map(async (conversation) => {
          const detail = await api.getConversation(conversation.id).catch(() => null);
          return { id: conversation.id, items: detail?.messages ?? [] };
        }),
      );
      const nextMessages: Record<string, MessageDTO[]> = {};
      details.forEach((detail) => { nextMessages[detail.id] = detail.items; });
      setMessages(nextMessages);

      const noteLists = await Promise.all(
        contactPage.items.map((contact) => api.listNotes(contact.id).catch(() => [])),
      );
      setNotes(noteLists.flat());
      setError(null);
    } catch (cause) {
      setError(message(cause));
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    void refresh();
  }, [ready, refresh]);

  /* Tiempo real con polling de respaldo ----------------------------------- */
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
      pollTimer = setInterval(() => { void refresh(); }, 20_000);
    };

    void import('socket.io-client')
      .then(({ io }) => {
        if (cancelled) return;
        const socket = io(`${api.SOCKET_URL}/inbox`, { transports: ['websocket', 'polling'], timeout: 5000 });
        socketRef.current = socket;
        const fallbackTimer = setTimeout(() => { if (!socket.connected) startPolling(); }, 6000);
        socket.on('connect', () => { clearTimeout(fallbackTimer); if (!cancelled) setRealtime('socket'); });
        socket.on('connect_error', startPolling);
        socket.on('conversation:new', (conversation: ConversationDTO) => {
          setConversations((current) => current.some((item) => item.id === conversation.id) ? current : [conversation, ...current]);
        });
        socket.on('conversation:updated', (conversation: ConversationDTO) => {
          setConversations((current) => current.map((item) => (item.id === conversation.id ? conversation : item)));
        });
        socket.on('message:new', (incoming: MessageDTO) => {
          setMessages((current) => ({
            ...current,
            [incoming.conversationId]: [...(current[incoming.conversationId] ?? []), incoming],
          }));
        });
        socket.on('typing', (payload: { conversationId: string; name: string }) => {
          setTypingIn((current) => ({ ...current, [payload.conversationId]: payload.name }));
          setTimeout(() => setTypingIn((current) => {
            const next = { ...current };
            delete next[payload.conversationId];
            return next;
          }), 3000);
        });
      })
      .catch(startPolling);

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [ready, apiOnline, refresh]);

  /* Acciones -------------------------------------------------------------- */
  const patchLocal = useCallback((id: string, patch: Partial<ConversationDTO>) => {
    setConversations((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const fail = useCallback((cause: unknown) => {
    setError(message(cause));
    void refresh();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string): Promise<'ok' | 'demo' | 'error'> => {
    try {
      const response = await api.login(email, password);
      api.setToken(response.token);
      const next = { user: response.user, demo: false };
      setSession(next);
      writeSession(next);
      setError(null);
      await refresh();
      return 'ok';
    } catch (cause) {
      if (api.DEMO_MODE) {
        const next = { user: { ...DEMO_USER, email: email || DEMO_USER.email }, demo: true };
        setSession(next);
        writeSession(next);
        return 'demo';
      }
      setError(`No se pudo iniciar sesión: ${message(cause)}`);
      return 'error';
    }
  }, [refresh]);

  const enterDemo = useCallback(() => {
    if (!api.DEMO_MODE) {
      setError('El modo demo está desactivado. Configura la API y las credenciales reales.');
      return;
    }
    setSession({ user: DEMO_USER, demo: true });
    writeSession({ user: DEMO_USER, demo: true });
  }, []);

  const logout = useCallback(() => {
    api.clearToken();
    setSession(null);
    writeSession(null);
    setSelectedId(null);
    setConversations([]);
    setMessages({});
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
    setMessages((current) => ({ ...current, [conversationId]: [...(current[conversationId] ?? []), optimistic] }));
    patchLocal(conversationId, { lastMessage: optimistic, lastActivityAt: optimistic.createdAt });
    try {
      const saved = await api.postMessage(conversationId, body, attachments);
      setMessages((current) => ({
        ...current,
        [conversationId]: (current[conversationId] ?? []).map((item) => (item.id === temporaryId ? saved : item)),
      }));
      patchLocal(conversationId, { lastMessage: saved });
      setError(null);
    } catch (cause) {
      fail(cause);
    }
  }, [patchLocal, session?.user.id, fail]);

  const resolveConversation = useCallback(async (id: string) => {
    patchLocal(id, { status: 'RESOLVED', snoozedUntil: null });
    try { await api.postResolve(id); } catch (cause) { fail(cause); }
  }, [patchLocal, fail]);

  const snoozeConversation = useCallback(async (id: string, minutes = 180) => {
    const until = new Date(Date.now() + minutes * 60_000).toISOString();
    patchLocal(id, { status: 'SNOOZED', snoozedUntil: until });
    try { await api.patchConversation(id, { status: 'SNOOZED', snoozedUntil: until }); } catch (cause) { fail(cause); }
  }, [patchLocal, fail]);

  const reopenConversation = useCallback(async (id: string) => {
    patchLocal(id, { status: 'OPEN', snoozedUntil: null });
    try { await api.patchConversation(id, { status: 'OPEN', snoozedUntil: null }); } catch (cause) { fail(cause); }
  }, [patchLocal, fail]);

  const setPriority = useCallback(async (id: string, priority: Priority) => {
    patchLocal(id, { priority });
    try { await api.patchConversation(id, { priority }); } catch (cause) { fail(cause); }
  }, [patchLocal, fail]);

  const assignConversation = useCallback(async (id: string, assigneeId: string | null, teamId?: string | null) => {
    patchLocal(id, { assigneeId, ...(teamId !== undefined ? { teamId } : {}) });
    try { await api.postAssign(id, assigneeId, teamId); } catch (cause) { fail(cause); }
  }, [patchLocal, fail]);

  const toggleLabel = useCallback(async (id: string, label: string) => {
    const current = conversations.find((item) => item.id === id);
    if (!current) return;
    const nextLabels = current.labels.includes(label)
      ? current.labels.filter((value) => value !== label)
      : [...current.labels, label];
    patchLocal(id, { labels: nextLabels });
    try { await api.postLabels(id, nextLabels); } catch (cause) { fail(cause); }
  }, [conversations, patchLocal, fail]);

  const setAutomationMode = useCallback(async (id: string, mode: AutomationMode) => {
    patchLocal(id, { automationMode: mode });
    try {
      await api.setAutomationMode(id, mode);
      setError(null);
    } catch (cause) { fail(cause); }
  }, [patchLocal, fail]);

  const addNote = useCallback(async (contactId: string, body: string, conversationId?: string) => {
    if (!body.trim()) return;
    const optimistic: NoteDTO = {
      id: `local-${Date.now()}`,
      contactId,
      conversationId: conversationId ?? null,
      body: body.trim(),
      authorId: session?.user.id ?? null,
      createdAt: new Date().toISOString(),
    };
    setNotes((current) => [optimistic, ...current]);
    try {
      const saved = await api.addNote(contactId, body.trim(), conversationId);
      setNotes((current) => current.map((item) => (item.id === optimistic.id ? saved : item)));
    } catch (cause) { fail(cause); }
  }, [session?.user.id, fail]);

  const aiSuggest = useCallback(async (action: api.CopilotAction, text: string): Promise<string> => {
    if (!text.trim()) return '';
    try {
      const result = await api.copilot(action, text);
      setError(null);
      return result.content;
    } catch (cause) {
      fail(cause);
      return '';
    }
  }, [fail]);

  const summarizeConversation = useCallback(async (conversationId: string): Promise<string> => {
    const conversation = conversations.find((item) => item.id === conversationId);
    const history = messages[conversationId] ?? [];
    if (!conversation || history.length === 0) return '';
    const transcript = history
      .map((item) => `${item.senderType === 'CONTACT' ? conversation.contact.name ?? 'Cliente' : item.senderType === 'BOT' ? 'Asistente IA' : 'Equipo'}: ${item.body}`)
      .join('\n')
      .slice(0, 12_000);
    try {
      const result = await api.copilot('summarize', transcript);
      setError(null);
      if (result.content && result.provider !== 'none') {
        await addNote(conversation.contactId, `Resumen IA: ${result.content}`, conversationId);
      }
      return result.content;
    } catch (cause) {
      fail(cause);
      return '';
    }
  }, [conversations, messages, addNote, fail]);

  const updateContact = useCallback(async (id: string, patch: Partial<ContactDTO>) => {
    setContacts((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
    setConversations((current) => current.map((item) => (item.contactId === id ? { ...item, contact: { ...item.contact, ...patch } } : item)));
    try { await api.patchContact(id, patch); } catch (cause) { fail(cause); }
  }, [fail]);

  const createContact = useCallback(async (payload: Partial<ContactDTO>) => {
    try {
      const created = await api.createContact(payload);
      setContacts((current) => [created, ...current]);
      setError(null);
      return created;
    } catch (cause) { fail(cause); return null; }
  }, [fail]);

  const deleteContact = useCallback(async (id: string) => {
    try {
      await api.deleteContact(id);
      setContacts((current) => current.filter((item) => item.id !== id));
      setNotes((current) => current.filter((item) => item.contactId !== id));
    } catch (cause) { fail(cause); }
  }, [fail]);

  const saveIntegration = useCallback(async (channel: Channel, enabled: boolean, credentials: Record<string, string>) => {
    try {
      await api.saveIntegration(channel, { enabled, credentials });
      await refresh();
    } catch (cause) { fail(cause); }
  }, [refresh, fail]);

  const testIntegration = useCallback(async (channel: Channel): Promise<TestResultDTO> => {
    try { return await api.testIntegration(channel); }
    catch (cause) {
      const detail = message(cause);
      setError(detail);
      return { ok: false, message: detail };
    }
  }, []);

  const addTeam = useCallback(async (name: string, description?: string) => {
    try {
      const created = await api.createTeam({ name, description });
      setTeams((current) => [...current, created]);
    } catch (cause) { fail(cause); }
  }, [fail]);

  const toggleAutomation = useCallback(async (id: string, enabled: boolean) => {
    setAutomations((current) => current.map((item) => (item.id === id ? { ...item, enabled } : item)));
    try { await api.toggleAutomation(id, enabled); }
    catch (cause) { fail(cause); }
  }, [fail]);

  const setTyping = useCallback((conversationId: string, active: boolean) => {
    socketRef.current?.emit(active ? 'typing:start' : 'typing:stop', { conversationId });
    const existing = typingTimers.current[conversationId];
    if (existing) clearTimeout(existing);
    if (!active) {
      setTypingIn((current) => { const next = { ...current }; delete next[conversationId]; return next; });
      return;
    }
    const conversation = conversations.find((item) => item.id === conversationId);
    typingTimers.current[conversationId] = setTimeout(() => {
      setTypingIn((current) => ({ ...current, [conversationId]: conversation?.contact.name ?? 'El contacto' }));
    }, 900);
  }, [conversations]);

  const value = useMemo<StoreValue>(() => ({
    ready, session, apiOnline, realtime, error,
    clearError: () => setError(null),
    conversations, messages, contacts, users, labels, macros, notes, teams, automations,
    integrations, selectedId, typingIn,
    login, enterDemo, logout, selectConversation, sendMessage, resolveConversation,
    snoozeConversation, reopenConversation, setPriority, assignConversation, toggleLabel,
    setAutomationMode, addNote, updateContact, createContact, deleteContact,
    saveIntegration, testIntegration, addTeam, toggleAutomation, setTyping, aiSuggest, summarizeConversation, refresh,
  }), [
    ready, session, apiOnline, realtime, error,
    conversations, messages, contacts, users, labels, macros, notes, teams, automations,
    integrations, selectedId, typingIn,
    login, enterDemo, logout, selectConversation, sendMessage, resolveConversation,
    snoozeConversation, reopenConversation, setPriority, assignConversation, toggleLabel,
    setAutomationMode, addNote, updateContact, createContact, deleteContact,
    saveIntegration, testIntegration, addTeam, toggleAutomation, setTyping, aiSuggest, summarizeConversation, refresh,
  ]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const context = useContext(StoreContext);
  if (!context) throw new Error('useStore debe usarse dentro de StoreProvider');
  return context;
}
