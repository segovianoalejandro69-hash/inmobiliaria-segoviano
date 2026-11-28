import type { Server as HttpServer } from 'node:http';
import { Server, type Namespace, type Socket } from 'socket.io';
import { decodeToken } from '../security/auth';
import { env } from '../config/env';

interface ClientEvents {
  'conversation:open': (conversationId: string) => void;
  'typing:start': (conversationId: string) => void;
  'typing:stop': (conversationId: string) => void;
  'presence:update': (status: 'online' | 'away') => void;
}

interface ServerEvents {
  'conversation:new': (payload: unknown) => void;
  'conversation:updated': (payload: unknown) => void;
  'message:new': (payload: unknown) => void;
  typing: (payload: { conversationId: string; userId: string; typing: boolean }) => void;
  'presence:update': (payload: { userId: string; status: 'online' | 'away' }) => void;
  'integration:updated': (payload: unknown) => void;
}

export const INBOX_ROOM = 'inbox:global';
export const conversationRoom = (id: string): string => `conversation:${id}`;

let io: Server<ClientEvents, ServerEvents> | null = null;
let inbox: Namespace<ClientEvents, ServerEvents> | null = null;
const presence = new Map<string, 'online' | 'away'>();

export function initRealtime(httpServer: HttpServer): Server<ClientEvents, ServerEvents> {
  io = new Server<ClientEvents, ServerEvents>(httpServer, {
    cors: { origin: env.CORS_ORIGIN.split(',').map((item) => item.trim()), credentials: true },
    path: '/socket.io',
  });
  inbox = io.of('/inbox');

  inbox.use((socket, next) => {
    const authToken = (socket.handshake.auth as { token?: string } | undefined)?.token;
    const queryToken =
      typeof socket.handshake.query.token === 'string' ? socket.handshake.query.token : undefined;
    const claims = decodeToken(authToken ?? queryToken ?? '');
    if (!claims) {
      next(new Error('No autorizado: se requiere un JWT válido'));
      return;
    }
    socket.data.userId = claims.sub;
    socket.data.role = claims.role;
    next();
  });

  inbox.on('connection', (socket: Socket<ClientEvents, ServerEvents>) => {
    const userId = String(socket.data.userId ?? 'desconocido');
    socket.join(INBOX_ROOM);
    presence.set(userId, 'online');
    inbox?.emit('presence:update', { userId, status: 'online' });

    socket.on('conversation:open', (conversationId: string) => {
      if (typeof conversationId === 'string') socket.join(conversationRoom(conversationId));
    });
    socket.on('typing:start', (conversationId: string) => {
      if (typeof conversationId === 'string') {
        socket.to(conversationRoom(conversationId)).emit('typing', { conversationId, userId, typing: true });
      }
    });
    socket.on('typing:stop', (conversationId: string) => {
      if (typeof conversationId === 'string') {
        socket.to(conversationRoom(conversationId)).emit('typing', { conversationId, userId, typing: false });
      }
    });
    socket.on('presence:update', (status: 'online' | 'away') => {
      presence.set(userId, status);
      inbox?.emit('presence:update', { userId, status });
    });
    socket.on('disconnect', () => {
      if (![...(inbox?.sockets.values() ?? [])].some((item) => item.data.userId === userId)) {
        presence.set(userId, 'away');
        inbox?.emit('presence:update', { userId, status: 'away' });
      }
    });
  });

  return io;
}

export function emitInbox(event: 'conversation:new' | 'conversation:updated' | 'message:new' | 'integration:updated', payload: unknown): void {
  inbox?.to(INBOX_ROOM).emit(event, payload);
}

export function emitConversation(event: 'conversation:updated' | 'message:new', conversationId: string, payload: unknown): void {
  inbox?.to(conversationRoom(conversationId)).emit(event, payload);
}

export function onlineAgents(): Array<{ userId: string; status: 'online' | 'away' }> {
  return [...presence.entries()].map(([userId, status]) => ({ userId, status }));
}

export async function closeRealtime(): Promise<void> {
  if (io) await io.close();
  io = null;
  inbox = null;
}
