import React from 'react';
import { cx } from '@/lib/utils';

export interface ChartDatum { label: string; value: number; secondary?: number }

export function BarChart({ data, tone = 'primary' }: { data: ChartDatum[]; tone?: 'primary' | 'accent' }) {
  const max = Math.max(1, ...data.map((item) => Math.max(item.value, item.secondary ?? 0)));
  return (
    <div className="space-y-3">
      {data.map((item) => (
        <div key={item.label}>
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-ink">{item.label}</span>
            <span className="font-bold text-muted">{item.value.toLocaleString('es-ES')}</span>
          </div>
          <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-raised">
            <div
              className={cx('transition-all', tone === 'primary' ? 'bg-primary-strong' : 'bg-accent-strong')}
              style={{ width: `${(item.value / max) * 100}%` }}
            />
            {item.secondary !== undefined && (
              <div className="bg-accent-strong/50 transition-all" style={{ width: `${(item.secondary / max) * 100}%` }} />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function LineChart({ points, labels, color = 'rgb(var(--c-primary))' }: { points: number[]; labels: string[]; color?: string }) {
  const width = 600;
  const height = 180;
  const padding = 16;
  const max = Math.max(...points, 1) * 1.15;
  const min = 0;
  const x = (index: number) => padding + (index * (width - padding * 2)) / Math.max(1, points.length - 1);
  const y = (value: number) => height - padding - ((value - min) / (max - min)) * (height - padding * 2);
  const line = points.map((value, index) => `${x(index)},${y(value)}`).join(' ');
  const area = `${padding},${height - padding} ${line} ${x(points.length - 1)},${height - padding}`;

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full" preserveAspectRatio="none" role="img" aria-label="Evolución de los tiempos de respuesta">
        {[0.25, 0.5, 0.75, 1].map((ratio) => (
          <line key={ratio} x1={padding} x2={width - padding} y1={padding + ratio * (height - padding * 2)} y2={padding + ratio * (height - padding * 2)} stroke="rgb(var(--c-line))" strokeWidth="1" strokeDasharray="4 5" />
        ))}
        <polygon points={area} fill="rgb(var(--c-primary) / .07)" />
        <polyline points={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {points.map((value, index) => (
          <circle key={index} cx={x(index)} cy={y(value)} r="3" fill="rgb(var(--c-surface))" stroke={color} strokeWidth="1.5" />
        ))}
      </svg>
      <div className="mt-1 flex justify-between px-2 text-[10px] font-medium text-muted">
        {labels.map((label) => <span key={label}>{label}</span>)}
      </div>
    </div>
  );
}

export function DonutChart({ value, max = 5, label, sublabel }: { value: number; max?: number; label: string; sublabel: string }) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(1, value / max);
  return (
    <div className="flex flex-col items-center">
      <div className="relative h-40 w-40">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" role="img" aria-label={`${label}: ${value}`}>
          <circle cx="70" cy="70" r={radius} fill="none" stroke="rgb(var(--c-raised))" strokeWidth="14" />
          <circle cx="70" cy="70" r={radius} fill="none" stroke="rgb(var(--c-accent-strong))" strokeWidth="14" strokeLinecap="round" strokeDasharray={`${circumference * progress} ${circumference}`} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-bold text-ink">{value.toFixed(1)}</span>
          <span className="text-[10px] font-semibold text-muted">de {max}</span>
        </div>
      </div>
      <p className="mt-2 text-xs font-bold text-ink">{label}</p>
      <p className="text-[10px] text-muted">{sublabel}</p>
    </div>
  );
}
