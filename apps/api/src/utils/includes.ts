/** Inclusión estándar para serializar conversaciones (último mensaje primero). */
export const conversationInclude = {
  contact: true,
  labels: true,
  messages: { orderBy: { createdAt: 'desc' as const }, take: 1 },
} as const;
