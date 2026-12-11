'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { aiChat, aiStatus, type AiChatSource } from '@/lib/api';
import { cx } from '@/lib/utils';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  sources?: AiChatSource[];
}

const SUGGESTIONS = [
  '¿Cómo respondo a un cliente interesado en una vivienda de alquiler?',
  'Dame una plantilla breve para confirmar una visita.',
  'Resume qué debería revisar antes de publicar una propiedad.',
];

/**
 * Chatbot interno de IA del CRM (estilo Chatwoot): visible en todas las
 * pantallas autenticadas. Solo consulta conocimiento y redacta textos;
 * nunca envía mensajes ni modifica datos. La llamada va al servidor
 * (POST /ai/chat), nunca directamente al proveedor de IA.
 */
export function AiChat() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [model, setModel] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || configured !== null) return;
    aiStatus()
      .then((status) => {
        setConfigured(status.configured);
        setModel(status.model);
      })
      .catch(() => setConfigured(false));
  }, [open, configured]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [turns, busy, open]);

  const send = useCallback(
    async (raw: string) => {
      const message = raw.trim();
      if (!message || busy) return;
      const history = turns.slice(-10).map((turn) => ({ role: turn.role, content: turn.content }));
      setTurns((prev) => [...prev, { role: 'user', content: message }]);
      setInput('');
      setBusy(true);
      try {
        const result = await aiChat(message, history);
        const content =
          result.content?.trim() ||
          'La IA no generó respuesta en esta ocasión. Prueba reformular la pregunta.';
        setTurns((prev) => [...prev, { role: 'assistant', content, sources: result.sources }]);
      } catch {
        setTurns((prev) => [
          ...prev,
          {
            role: 'assistant',
            content:
              'Ahora mismo el asistente IA no está disponible. Revisa en Integraciones/IA que el proveedor esté configurado en el servidor e inténtalo de nuevo.',
          },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [busy, turns],
  );

  return (
    <>
      {open && (
        <section
          aria-label="Asistente IA"
          className="fixed bottom-24 right-4 z-50 flex h-[min(560px,calc(100vh-8rem))] w-[min(384px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop animate-fade-up"
        >
          <header className="flex shrink-0 items-center gap-3 border-b border-line bg-primary-soft px-4 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-strong text-white">
              <Icon name="bot" size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink">Asistente IA</p>
              <p className="truncate text-[11px] text-muted">
                {configured === null
                  ? 'Conectando…'
                  : configured
                    ? `Modelo free · ${model || 'OpenRouter'}`
                    : 'IA no configurada en el servidor'}
              </p>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink"
              aria-label="Cerrar asistente IA"
            >
              <Icon name="close" size={16} />
            </button>
          </header>

          <div ref={scrollRef} className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
            {turns.length === 0 && (
              <div className="space-y-3">
                <div className="rounded-xl bg-raised px-3 py-2.5 text-xs leading-relaxed text-ink">
                  Hola, soy el asistente de Inmobiliaria Segoviano. Te ayudo a redactar respuestas, resumir
                  conversaciones y resolver dudas del CRM.
                </div>
                <div className="space-y-1.5">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => void send(suggestion)}
                      disabled={busy}
                      className="w-full rounded-xl border border-line px-3 py-2 text-left text-[11px] font-medium text-muted transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {turns.map((turn, index) =>
              turn.role === 'user' ? (
                <div key={index} className="flex justify-end">
                  <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary-strong px-3 py-2 text-xs leading-relaxed text-white">
                    {turn.content}
                  </p>
                </div>
              ) : (
                <div key={index} className="flex gap-2">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <Icon name="sparkles" size={13} />
                  </span>
                  <div className="min-w-0 max-w-[85%]">
                    <p className="whitespace-pre-wrap rounded-2xl rounded-bl-md bg-raised px-3 py-2 text-xs leading-relaxed text-ink">
                      {turn.content}
                    </p>
                    {turn.sources && turn.sources.length > 0 && (
                      <p className="mt-1 px-1 text-[10px] text-muted">
                        Fuentes: {turn.sources.map((source) => source.source).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
              ),
            )}

            {busy && (
              <div className="flex items-center gap-2 px-1 text-[11px] text-muted">
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary-strong/25 border-t-primary-strong" />
                La IA está escribiendo…
              </div>
            )}
          </div>

          <form
            className="flex shrink-0 items-center gap-2 border-t border-line px-3 py-2.5"
            onSubmit={(event) => {
              event.preventDefault();
              void send(input);
            }}
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Pregunta al asistente IA…"
              className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2 text-xs text-ink outline-none placeholder:text-muted focus:border-primary"
              maxLength={4000}
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className={cx(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-strong text-white transition-opacity',
                (busy || !input.trim()) && 'opacity-40',
              )}
              aria-label="Enviar mensaje a la IA"
            >
              <Icon name="send" size={16} />
            </button>
          </form>
        </section>
      )}

      <button
        onClick={() => setOpen((value) => !value)}
        className="fixed bottom-5 right-4 z-50 flex h-12 items-center gap-2 rounded-full bg-primary-strong px-4 text-white shadow-pop transition-transform hover:scale-[1.03]"
        aria-label={open ? 'Cerrar asistente IA' : 'Abrir asistente IA'}
      >
        <Icon name={open ? 'close' : 'bot'} size={20} />
        {!open && <span className="text-xs font-bold">IA</span>}
      </button>
    </>
  );
}
