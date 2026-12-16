'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '@/components/icons';
import { BarChart } from '@/components/charts';
import { Badge, Card, EmptyState, ProgressBar, SectionTitle } from '@/components/ui';
import { getReport } from '@/lib/api';
import { CHANNEL_LABEL } from '@/lib/utils';

export default function InformesPage() {
  const { data: report, isFetching, isError, refetch } = useQuery({ queryKey: ['report'], queryFn: getReport });

  if (isError) return <div className="p-6"><EmptyState icon="alert" title="No se pudo cargar el informe" description="Revisa la conexión con la API." /></div>;
  if (!report) return <div className="p-6"><div className="h-64 animate-pulse rounded-xl bg-raised" /></div>;

  const channelData = report.byChannel.map((item) => ({
    label: CHANNEL_LABEL[item.channel], value: item.count, secondary: item.resolved,
  }));
  const totalAgents = Math.max(1, ...report.byAgent.map((item) => item.resolved));
  const intentRows = report.intentDistribution
    ? [
        { key: 'SALES', label: 'Ventas', count: report.intentDistribution.SALES },
        { key: 'SUPPORT', label: 'Soporte', count: report.intentDistribution.SUPPORT },
        { key: 'COMPLAINT', label: 'Quejas', count: report.intentDistribution.COMPLAINT },
        { key: 'HUMAN_REQUEST', label: 'Pide humano', count: report.intentDistribution.HUMAN_REQUEST },
        { key: 'OTHER', label: 'Otros', count: report.intentDistribution.OTHER },
        { key: 'unclassified', label: 'Sin clasificar', count: report.intentDistribution.unclassified },
      ]
    : null;
  const distributionTotal = intentRows?.reduce((sum, row) => sum + row.count, 0) ?? 0;
  const classifiedTotal = intentRows
    ? intentRows.filter((row) => row.key !== 'unclassified').reduce((sum, row) => sum + row.count, 0)
    : 0;

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle
        icon="chart"
        title="Informes"
        subtitle="Todas las cifras provienen de la base de datos; sin proyecciones ni datos de ejemplo"
        action={
          <div className="flex items-center gap-2">
            {isFetching && <span className="text-[11px] text-muted">Actualizando…</span>}
            <button onClick={() => void refetch()} className="rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-primary hover:bg-primary-soft">Actualizar</button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Conversaciones</p>
          <p className="mt-2 text-2xl font-bold text-ink">{report.total}</p>
          <p className="mt-1 text-[11px] text-muted">{report.open} abiertas · {report.pending} pendientes</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Resueltas</p>
          <p className="mt-2 text-2xl font-bold text-ink">{report.resolved}</p>
          <p className="mt-1 text-[11px] text-muted">{report.total ? Math.round((report.resolved / report.total) * 100) : 0}% del total</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Primera respuesta</p>
          <p className="mt-2 text-2xl font-bold text-ink">{report.total ? `${report.avgFirstResponseMins} min` : '—'}</p>
          <p className="mt-1 text-[11px] text-muted">Media real de respuestas</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Resolución</p>
          <p className="mt-2 text-2xl font-bold text-ink">{report.avgResolutionMins} min</p>
          <p className="mt-1 text-[11px] text-muted">Desde apertura hasta cierre</p>
        </Card>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Resueltas por IA</p>
          <p className="mt-2 text-2xl font-bold text-ink">{report.resolvedByAi ?? '—'}</p>
          <p className="mt-1 text-[11px] text-muted">{report.resolvedByAi === undefined ? 'No disponible en esta versión de la API' : 'Resueltas con al menos un mensaje del bot'}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Transferidas a humanos</p>
          <p className="mt-2 text-2xl font-bold text-ink">{report.transferredToHuman ?? '—'}</p>
          <p className="mt-1 text-[11px] text-muted">{report.transferredToHuman === undefined ? 'No disponible en esta versión de la API' : 'Etiqueta requiere-humano o registro AI_HANDOFF'}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Pendientes de seguimiento</p>
          <p className="mt-2 text-2xl font-bold text-ink">{report.pendingConversations ?? '—'}</p>
          <p className="mt-1 text-[11px] text-muted">{report.pendingConversations === undefined ? 'No disponible en esta versión de la API' : 'Abiertas sin asignar o con mensajes sin leer'}</p>
        </Card>
      </div>

      <Card className="mt-4 p-5">
        <h3 className="text-sm font-bold text-ink">Distribución de intenciones</h3>
        <p className="mb-4 text-[11px] text-muted">Conversaciones por intención clasificada (campo intent o etiquetas intent-*)</p>
        {!intentRows ? (
          <p className="text-sm text-muted">— <span className="text-[11px]">La respuesta actual de /reports/overview no incluye la distribución de intenciones.</span></p>
        ) : classifiedTotal === 0 ? (
          <EmptyState
            icon="chart"
            title="Sin datos suficientes todavía"
            description={distributionTotal > 0
              ? `Hay ${distributionTotal} conversaciones registradas, pero ninguna está clasificada todavía (${report.intentDistribution?.unclassified ?? 0} sin clasificar).`
              : 'Aún no hay conversaciones registradas para clasificar.'}
          />
        ) : (
          <div className="space-y-3">
            {intentRows.map((row) => {
              const pct = distributionTotal ? Math.round((row.count / distributionTotal) * 100) : 0;
              return (
                <div key={row.key}>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="font-bold text-ink">{row.label}</span>
                    <span className="text-muted">{row.count} · {pct}%</span>
                  </div>
                  <ProgressBar value={pct} tone={row.key === 'HUMAN_REQUEST' ? 'accent' : row.key === 'COMPLAINT' ? 'warn' : 'primary'} />
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <h3 className="text-sm font-bold text-ink">Volumen por canal</h3>
          <p className="mb-4 text-[11px] text-muted">Conversaciones entrantes y resueltas</p>
          {channelData.length === 0 ? <EmptyState icon="globe" title="Sin datos por canal" /> : <BarChart data={channelData} />}
        </Card>
        <Card className="p-5">
          <h3 className="text-sm font-bold text-ink">Satisfacción</h3>
          <p className="mb-4 text-[11px] text-muted">CSAT sobre valoraciones registradas</p>
          <p className="text-3xl font-bold text-ink">{report.csatCount ? `${report.csat}/5` : '—'}</p>
          <Badge tone={report.csatCount ? 'primary' : 'neutral'} className="mt-2">
            {report.csatCount ? `${report.csatCount} valoraciones` : 'Sin valoraciones'}
          </Badge>
        </Card>
      </div>

      <Card className="mt-4 p-5">
        <h3 className="text-sm font-bold text-ink">Rendimiento por agente</h3>
        <p className="mb-4 text-[11px] text-muted">Conversaciones asignadas y tiempo medio de primera respuesta</p>
        {report.byAgent.length === 0 ? (
          <EmptyState icon="users" title="Sin datos de agentes" />
        ) : (
          <div className="space-y-3">
            {report.byAgent.map((agent) => (
              <div key={agent.agentId}>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-bold text-ink">{agent.name}</span>
                  <span className="text-muted">{agent.resolved} conversaciones · {agent.avgResponseMins} min</span>
                </div>
                <ProgressBar value={Math.round((agent.resolved / totalAgents) * 100)} />
              </div>
            ))}
          </div>
        )}
      </Card>

      <p className="mt-4 flex items-center gap-1.5 text-[11px] text-muted">
        <Icon name="info" size={13} /> Los periodos y tendencias se incorporarán cuando exista suficiente historial real.
      </p>
    </div>
  );
}
