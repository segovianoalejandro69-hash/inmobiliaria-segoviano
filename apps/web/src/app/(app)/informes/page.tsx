'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon, type IconName } from '@/components/icons';
import { Badge, Button, Card, ProgressBar, SectionTitle } from '@/components/ui';
import { BarChart, DonutChart, LineChart } from '@/components/charts';
import { getReport } from '@/lib/api';
import { CHANNEL_LABEL, cx } from '@/lib/utils';

const PERIODS = ['7 días', '30 días', '90 días'] as const;

function Kpi({ icon, label, value, detail, tone }: {
  icon: IconName; label: string; value: string; detail: string; tone: 'primary' | 'accent' | 'warn' | 'info';
}) {
  const tones = {
    primary: 'bg-primary-soft text-primary', accent: 'bg-accent-soft text-accent',
    warn: 'bg-warn/10 text-warn', info: 'bg-primary-soft/60 text-primary',
  };
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <span className={cx('flex h-9 w-9 items-center justify-center rounded-lg', tones[tone])}><Icon name={icon} size={18} /></span>
        <Badge tone="accent">+12%</Badge>
      </div>
      <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-0.5 text-2xl font-bold tracking-tight text-ink">{value}</p>
      <p className="mt-1 text-[10px] text-muted">{detail}</p>
    </Card>
  );
}

export default function InformesPage() {
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>('30 días');
  const { data: report, isFetching } = useQuery({ queryKey: ['report'], queryFn: getReport });
  if (!report) return null;

  const factor = period === '7 días' ? 0.25 : period === '90 días' ? 2.7 : 1;
  const channelData = report.byChannel.map((item) => ({
    label: CHANNEL_LABEL[item.channel], value: Math.round(item.count * factor), secondary: Math.round(item.resolved * factor),
  }));
  const totalResponse = Math.round(report.byAgent.reduce((sum, item) => sum + item.avgResponseMins, 0) / Math.max(1, report.byAgent.length) * 10) / 10;

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle
        icon="chart"
        title="Informes"
        subtitle="Volumen, tiempos de respuesta y satisfacción en un solo vistazo."
        action={
          <div className="flex items-center gap-2">
            {isFetching && <span className="text-[11px] text-muted">Actualizando…</span>}
            <div className="flex rounded-lg bg-raised p-1">
              {PERIODS.map((item) => (
                <button key={item} onClick={() => setPeriod(item)} className={cx('rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors', period === item ? 'bg-surface text-primary ring-1 ring-line' : 'text-muted hover:text-ink')}>{item}</button>
              ))}
            </div>
            <Button variant="secondary" size="sm" icon="download">Exportar</Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon="inbox" label="Conversaciones" value={Math.round(report.total * factor).toLocaleString('es-ES')} detail={`${Math.round(report.open * factor)} abiertas ahora`} tone="primary" />
        <Kpi icon="circleCheck" label="Resueltas" value={Math.round(report.resolved * factor).toLocaleString('es-ES')} detail={`${Math.round((report.resolved / report.total) * 100)}% del total`} tone="accent" />
        <Kpi icon="clock" label="Primera respuesta" value={`${report.avgFirstResponseMins} min`} detail="Media de todo el equipo" tone="info" />
        <Kpi icon="activity" label="Resolución media" value={`${report.avgResolutionMins} min`} detail="Desde apertura hasta cierre" tone="warn" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-ink">Volumen por canal</h3>
              <p className="text-[11px] text-muted">Conversaciones entrantes y resueltas</p>
            </div>
            <div className="flex items-center gap-3 text-[10px] font-semibold text-muted">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-primary-strong" /> Entrantes</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-accent-strong/50" /> Resueltas</span>
            </div>
          </div>
          <BarChart data={channelData} />
        </Card>

        <Card className="p-5">
          <h3 className="text-sm font-bold text-ink">Satisfacción del cliente</h3>
          <p className="mb-2 text-[11px] text-muted">CSAT medio sobre valoraciones recibidas</p>
          <DonutChart value={report.csat} sublabel={`${Math.round(report.csatCount * factor)} valoraciones`} label="Valoración media" />
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[{ label: '5 ★', value: 74 }, { label: '4 ★', value: 19 }, { label: '1-3 ★', value: 7 }].map((item) => (
              <div key={item.label} className="rounded-lg bg-raised px-2 py-2">
                <p className="text-xs font-bold text-ink">{item.value}%</p>
                <p className="text-[10px] text-muted">{item.label}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-ink">Tiempo de primera respuesta</h3>
              <p className="text-[11px] text-muted">Minutos por día · media {totalResponse} min</p>
            </div>
            <Badge tone="accent" icon="activity">Dentro de objetivo</Badge>
          </div>
          <LineChart
            points={[5.2, 4.4, 4.8, 3.6, 3.1, 3.8, totalResponse]}
            labels={['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']}
          />
        </Card>

        <Card className="p-5">
          <h3 className="text-sm font-bold text-ink">Rendimiento por agente</h3>
          <p className="mb-4 text-[11px] text-muted">Conversaciones resueltas y respuesta media</p>
          <div className="space-y-4">
            {report.byAgent.map((agent) => {
              const max = Math.max(...report.byAgent.map((item) => item.resolved));
              return (
                <div key={agent.agentId}>
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="font-bold text-ink">{agent.name}</span>
                    <span className="text-muted">{Math.round(agent.resolved * factor)} · {agent.avgResponseMins} min</span>
                  </div>
                  <ProgressBar value={(agent.resolved / max) * 100} />
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
