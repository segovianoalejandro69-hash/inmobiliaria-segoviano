'use client';

import React, { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { Badge, Button, Card, Field, inputClass, SectionTitle } from '@/components/ui';
import { ApiError, getAssistantConfig, saveAssistantConfig } from '@/lib/api';
import { useStore } from '@/lib/store';

const PERSONALITIES = ['profesional cercano', 'formal y directo', 'cálido y empático', 'conciso y eficiente'];
const MAX_INSTRUCTIONS = 4000;
const MAX_KNOWLEDGE = 20_000;
const KNOWLEDGE_PROMPT_LIMIT = 6000;

export default function AsistentePage() {
  const { session } = useStore();
  const role = session?.user.role;
  const canEdit = role === 'ADMIN' || role === 'SUPERVISOR';

  const [instructions, setInstructions] = useState('');
  const [personality, setPersonality] = useState(PERSONALITIES[0]);
  const [knowledgeText, setKnowledgeText] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const config = await getAssistantConfig();
      setInstructions(config.instructions ?? '');
      setPersonality(config.personality?.trim() ? config.personality : PERSONALITIES[0]);
      setKnowledgeText(config.knowledgeText ?? '');
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 403
          ? 'No tienes permiso para ver la configuración del asistente (se requiere ADMIN o SUPERVISOR).'
          : cause instanceof Error
            ? cause.message
            : 'No se pudo cargar la configuración del asistente.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await saveAssistantConfig({ instructions, personality, knowledgeText, modelFreeOnly: true });
      setSuccess('Configuración del asistente guardada. El chatbot interno y el copiloto ya la usarán en su próximo prompt.');
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 403
          ? 'Sin permiso para guardar: solo ADMIN o SUPERVISOR pueden modificar la configuración del asistente.'
          : cause instanceof Error
            ? cause.message
            : 'No se pudo guardar la configuración del asistente.',
      );
    } finally {
      setBusy(false);
    }
  };

  const personalityOptions = PERSONALITIES.includes(personality) ? PERSONALITIES : [personality, ...PERSONALITIES];
  const disabled = loading || busy || !canEdit;

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle icon="bot" title="Asistente IA" subtitle="Instrucciones, tono y base de conocimiento que usa el chatbot y el copiloto" />

      {!canEdit && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-line bg-primary-soft/50 p-4" role="status">
          <Icon name="shield" size={17} className="mt-0.5 shrink-0 text-primary" />
          <p className="text-[11px] leading-relaxed text-muted">
            Estás conectado como <strong className="text-ink">{role ?? 'usuario'}</strong>. Solo <strong className="text-ink">ADMIN</strong> o{' '}
            <strong className="text-ink">SUPERVISOR</strong> pueden guardar esta configuración; puedes consultar los valores actuales.
          </p>
        </div>
      )}

      {error && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 p-4" role="alert">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-danger" />
          <p className="min-w-0 flex-1 text-xs font-medium leading-relaxed text-ink">{error}</p>
          <button onClick={() => void load()} className="shrink-0 rounded-md px-2 py-1 text-[11px] font-bold text-primary hover:bg-primary-soft">
            Reintentar
          </button>
        </div>
      )}

      {success && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-line bg-primary-soft/50 p-4" role="status">
          <Icon name="circleCheck" size={16} className="mt-0.5 shrink-0 text-primary" />
          <p className="text-xs font-medium leading-relaxed text-ink">{success}</p>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="p-5">
          <div className="space-y-4">
            <Field
              label="Instrucciones del negocio"
              hint={`Qué debe saber y cómo debe responder el asistente (máx. ${MAX_INSTRUCTIONS} caracteres). ${instructions.length}/${MAX_INSTRUCTIONS}`}
            >
              <textarea
                className={`${inputClass} min-h-32 resize-y leading-relaxed`}
                value={instructions}
                maxLength={MAX_INSTRUCTIONS}
                disabled={disabled}
                onChange={(event) => setInstructions(event.target.value)}
                placeholder="Ej. Somos Inmobiliaria Segoviano; vendemos y alquilamos en… Ante precios o disponibilidad concretos, deriva al equipo."
              />
            </Field>

            <Field label="Tono y personalidad" hint="Se incorpora a las instrucciones del asistente en cada respuesta.">
              <select className={inputClass} value={personality} disabled={disabled} onChange={(event) => setPersonality(event.target.value)}>
                {personalityOptions.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label="Base de conocimiento"
              hint={`Texto plano con preguntas frecuentes, servicios y políticas. Se incorporan los primeros ${KNOWLEDGE_PROMPT_LIMIT} caracteres al prompt. ${knowledgeText.length}/${MAX_KNOWLEDGE}`}
            >
              <textarea
                className={`${inputClass} min-h-56 resize-y leading-relaxed`}
                value={knowledgeText}
                maxLength={MAX_KNOWLEDGE}
                disabled={disabled}
                onChange={(event) => setKnowledgeText(event.target.value)}
                placeholder={'Ej.\nHorario: lunes a viernes 9–18.\nComisión de alquiler: …\nDocumentos para rentar: …'}
              />
            </Field>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button variant="primary" icon="check" disabled={disabled} onClick={() => void save()}>
              {busy ? 'Guardando…' : 'Guardar configuración'}
            </Button>
            {loading && <span className="text-[11px] text-muted">Cargando configuración guardada…</span>}
          </div>
        </Card>

        <Card className="h-fit p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            <Icon name="sparkles" size={17} className="text-primary" /> Cómo se usa
          </h3>
          <ol className="mt-3 space-y-2 text-[11px] leading-relaxed text-muted">
            <li>1. El chatbot interno (<code className="rounded bg-raised px-1">/ai/chat</code>) añade instrucciones, tono y conocimiento a su prompt, además del RAG de artículos de ayuda.</li>
            <li>2. El copiloto (redactar, mejorar, resumir, traducir el mensaje del cliente) recibe el mismo contexto.</li>
            <li>3. Sin configuración guardada se usan los prompts actuales por defecto; sin IA configurada no se inventan respuestas.</li>
          </ol>
          <label className="mt-4 flex items-start gap-2.5 rounded-lg border border-line p-3">
            <input type="checkbox" checked disabled className="mt-0.5 h-4 w-4 accent-[rgb(var(--c-primary-strong))]" />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-bold text-ink">Solo modelos gratuitos</span>
              <span className="mt-1 block text-[11px] leading-relaxed text-muted">
                Fijo por servidor (OpenRouter free, clave solo en el API). No se puede cambiar desde aquí.
              </span>
            </span>
            <Badge tone="primary">fijo</Badge>
          </label>
          <p className="mt-4 flex items-start gap-1.5 text-[10px] leading-relaxed text-muted">
            <Icon name="info" size={12} className="shrink-0 text-primary" /> Los cambios se guardan en la base de datos y aplican a partir de la siguiente respuesta del asistente.
          </p>
        </Card>
      </div>
    </div>
  );
}
