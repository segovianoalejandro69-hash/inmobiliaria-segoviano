import type { ConversationStatus } from '@nexo/shared';
import { DomainError } from './errors';

/**
 * Máquina de estados del inbox:
 *
 *   OPEN ──► PENDING ──► RESOLVED
 *     │         │            │
 *     ├──► SNOOZED◄────┘      └──► OPEN (reapertura)
 *     └──► RESOLVED
 *
 * SNOOZED puede volver a OPEN (o a PENDING) cuando vence `snoozedUntil`.
 * RESOLVED sólo puede reabrirse a OPEN/OPEN+PENDING, nunca saltar a SNOOZED.
 */
const ALLOWED: Record<ConversationStatus, readonly ConversationStatus[]> = {
  OPEN: ['OPEN', 'PENDING', 'RESOLVED', 'SNOOZED'],
  PENDING: ['OPEN', 'PENDING', 'RESOLVED', 'SNOOZED'],
  SNOOZED: ['OPEN', 'PENDING', 'RESOLVED'],
  RESOLVED: ['OPEN', 'PENDING'],
};

const LABELS: Record<ConversationStatus, string> = {
  OPEN: 'abierta',
  PENDING: 'pendiente',
  RESOLVED: 'resuelta',
  SNOOZED: 'pospuesta',
};

export function canTransition(from: ConversationStatus, to: ConversationStatus): boolean {
  return ALLOWED[from].includes(to);
}

export function assertTransition(from: ConversationStatus, to: ConversationStatus): void {
  if (!canTransition(from, to)) {
    throw new DomainError(
      `Transición no válida: de ${LABELS[from]} (${from}) a ${LABELS[to]} (${to}). ` +
        `Transiciones permitidas desde ${from}: ${ALLOWED[from].join(', ')}`,
      409,
      'INVALID_STATUS_TRANSITION',
    );
  }
}

/** Aplica un cambio de estado validando la transición. */
export function nextStatus(from: ConversationStatus, patch: ConversationStatus | undefined): ConversationStatus {
  if (!patch || patch === from) return from;
  assertTransition(from, patch);
  return patch;
}

/** Estado al que vuelve una conversación pospuesta cuando expira el temporizador. */
export function statusAfterSnooze(): ConversationStatus {
  return 'OPEN';
}
