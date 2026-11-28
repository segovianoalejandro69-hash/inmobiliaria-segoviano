import type { Channel, ConversationStatus, Priority, SenderType } from './types';

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export function initials(name?: string): string {
  if (!name) return '?';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

/** Sólo azul, guinda y neutros: el color de los avatares no compite con la interfaz. */
const AVATAR_COLORS = [
  'bg-primary', 'bg-accent', 'bg-primary/80', 'bg-accent/80',
  'bg-muted', 'bg-primary-strong', 'bg-accent-strong', 'bg-muted/80',
];

export function avatarColor(seed: string): string {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export function relativeTime(iso: string): string {
  const diffMinutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMinutes < 1) return 'ahora';
  if (diffMinutes < 60) return `${diffMinutes} min`;
  const hours = Math.floor(diffMinutes / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d`;
  return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

export function fullDate(iso: string): string {
  return new Date(iso).toLocaleString('es-ES', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export function timeOnly(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

export const CHANNEL_LABEL: Record<Channel, string> = {
  WEB: 'WEB', EMAIL: 'EMAIL', WHATSAPP: 'WHATSAPP', TELEGRAM: 'TELEGRAM',
  INSTAGRAM: 'INSTAGRAM', MESSENGER: 'MESSENGER', VOICE: 'VOZ', API: 'API',
};

export const STATUS_LABEL: Record<ConversationStatus, string> = {
  OPEN: 'Abierta', PENDING: 'Pendiente', RESOLVED: 'Resuelta', SNOOZED: 'Pospuesta',
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  LOW: 'Baja', NORMAL: 'Normal', HIGH: 'Alta', URGENT: 'Urgente',
};

export const SENDER_LABEL: Record<SenderType, string> = {
  CONTACT: 'Contacto', AGENT: 'Agente', BOT: 'Bot', SYSTEM: 'Sistema',
};

/** Canal = jerarquía, no arcoíris: azul, guinda y neutro con matices muy tenues. */
export const CHANNEL_BADGE: Record<Channel, string> = {
  WEB: 'bg-primary-soft text-primary ring-primary/15',
  WHATSAPP: 'bg-accent-soft text-accent ring-accent/15',
  EMAIL: 'bg-primary-soft/60 text-primary ring-primary/10',
  TELEGRAM: 'bg-raised text-muted ring-line',
  INSTAGRAM: 'bg-accent-soft/60 text-accent ring-accent/10',
  MESSENGER: 'bg-primary-soft text-primary ring-primary/15',
  VOICE: 'bg-raised text-muted ring-line',
  API: 'bg-raised text-muted ring-line',
};

export const STATUS_DOT: Record<ConversationStatus, string> = {
  OPEN: 'bg-primary', PENDING: 'bg-warn', RESOLVED: 'bg-muted', SNOOZED: 'bg-primary/40',
};

export const PRIORITY_BADGE: Record<Priority, string> = {
  LOW: 'bg-raised text-muted ring-line',
  NORMAL: 'bg-raised text-muted ring-line',
  HIGH: 'bg-primary-soft text-primary ring-primary/15',
  URGENT: 'bg-accent-soft text-accent ring-accent/20',
};

export function labelColor(name: string, labels: Array<{ name: string; color: string }>): string {
  return labels.find((label) => label.name === name)?.color ?? '#64748B';
}

export function debounce<T extends (value: string) => void>(fn: T, delay: number): (value: string) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (value: string) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn(value), delay);
  };
}
