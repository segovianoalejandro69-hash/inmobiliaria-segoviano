'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Icon, type IconName } from '@/components/icons';
import { BarChart } from '@/components/charts';
import { Badge, Button, Card, EmptyState, ProgressBar, SectionTitle } from '@/components/ui';
import { getReport } from '@/lib/api';
import { CHANNEL_LABEL, cx, relativeTime } from '@/lib/utils';

function Kpi({ icon, label, value, detail, tone = 'primary' }: {
  icon: IconName; label: string; value: string | number; detail?: string;
  tone?: 'primary' | 'accent' | 'warn' | 'info';
}) {
  const tones = {
    primary: 'bg-primary-soft text-primary',
    accent: 'bg-accent-soft text-accent',
    warn: 'bg-warn/10 text-warn',
    info: 'bg-raised text-muted',
  };
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <span className={cx('flex h-9 w-9 items-center justify-center rounded-lg', tones[tone])}><Icon name={icon} size={18} /></span>
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</span>
      </div>
      <p className="mt-3 text-2xl font-bold tracking-tight text-ink">{value}</p>
      {detail && <p className="mt-1 text-[11px] text-muted">{detail}</p>}
    </Card>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { data: report, isFetching, isError, refetch } = useQuery({ queryKey: ['report'], queryFn: getReport });

  if (isError) {
    return <div className="p-6"><EmptyState icon="alert" title="No se pudo cargar el dashboard" description="Revisa la conexión con la API y vuelve a intentarlo." /></div>;
  }
  if (!report) {
    return <div className="p-6"><div className="h-64 animate-pulse rounded-xl bg-raised" /></div>;
  }

  const channelData = report.byChannel.map((item) => ({
    label: CHANNEL_LABEL[item.channel], value: item.count, secondary: item.resolved,
  }));
  const resolutionRate = report.total ? Math.round((report.resolved / report.total) * 100) : 0;

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle
        icon="home"
        title="Resumen de operación"
        subtitle="Cifras calculadas desde la base de datos del CRM"
        action={
          <div className="flex items-center gap-2">
            {isFetching && <span className="text-[11px] text-muted">Actualizando…</span>}
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => void refetch()}>Actualizar</Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon="users" label="Contactos" value={report.contactCount} detail={`${report.newLeads} nuevos en 7 días`} />
        <Kpi icon="inbox" label="Conversaciones" value={report.total} detail={`${report.open} abiertas · ${report.pending} pendientes`} tone="info" />
        <Kpi icon="circleCheck" label="Resueltas" value={report.resolved} detail={`${resolutionRate}% del total`} tone="accent" />
        <Kpi icon="mail" label="Mensajes recibidos" value={report.messagesReceived} detail="Registrados en la base de datos" tone="warn" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <h3 className="text-sm font-bold text-ink">Actividad reciente</h3>
          <p className="mb-4 text-[11px] text-muted">Últimos movimientos reales registrados</p>
          {report.activity.length === 0 ? (
            <EmptyState icon="activity" title="Sin actividad todavía" description="Cuando llegue el primer mensaje aparecerá aquí." />
          ) : (
            <ul className="divide-y divide-line">
              {report.activity.map((item) => (
                <li key={`${item.type}-${item.id}`} className="flex items-center gap-3 py-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                    <Icon name={item.type === 'message' ? 'mail' : 'inbox'} size={14} />
                  </span>
                  <p className="min-w-0 flex-1 truncate text-xs font-medium text-ink">{item.label}</p>
                  <span className="shrink-0 text-[11px] text-muted" suppressHydrationWarning>{relativeTime(item.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="text-sm font-bold text-ink">Tiempos y satisfacción</h3>
          <p className="mb-4 text-[11px] text-muted">Datos reales, sin estimaciones</p>
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-lg bg-raised px-3 py-2.5">
              <span className="text-xs font-medium text-muted">Primera respuesta</span>
              <span className="text-sm font-bold text-ink">{report.avgFirstResponseMins} min</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-raised px-3 py-2.5">
              <span className="text-xs font-medium text-muted">Resolución media</span>
              <span className="text-sm font-bold text-ink">{report.avgResolutionMins} min</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-raised px-3 py-2.5">
              <span className="text-xs font-medium text-muted">CSAT</span>
              <span className="text-sm font-bold text-ink">{report.csatCount ? `${report.csat}/5` : 'Sin datos'}</span>
            </div>
          </div>
          <Badge tone={report.csatCount ? 'primary' : 'neutral'} className="mt-3">
            {report.csatCount ? `${report.csatCount} valoraciones` : 'Sin valoraciones registradas'}
          </Badge>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <h3 className="text-sm font-bold text-ink">Conversaciones por canal</h3>
          <p className="mb-4 text-[11px] text-muted">Entrantes y resueltas</p>
          {channelData.length === 0 ? <EmptyState icon="globe" title="Sin canales con actividad" /> : <BarChart data={channelData} />}
        </Card>
        <Card className="p-5">
          <h3 className="text-sm font-bold text-ink">Carga del equipo</h3>
          <p className="mb-4 text-[11px] text-muted">Conversaciones asignadas por agente</p>
          {report.byAgent.length === 0 ? (
            <EmptyState icon="users" title="Sin agentes asignados" />
          ) : (
            <div className="space-y-3">
              {report.byAgent.map((agent) => (
                <div key={agent.agentId}>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="font-bold text-ink">{agent.name}</span>
                    <span className="text-muted">{agent.resolved} · {agent.avgResponseMins} min</span>
                  </div>
                  <ProgressBar value={report.total ? Math.round((agent.resolved / report.total) * 100) : 0} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="mt-4 flex justify-end">
        <Button variant="secondary" icon="inbox" onClick={() => router.push('/inbox')}>Abrir bandeja</Button>
      </div>
    </div>
  );
}
