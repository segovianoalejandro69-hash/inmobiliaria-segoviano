'use client';

import React, { useMemo, useState } from 'react';
import { Badge, Button, Card } from '@/components/ui';
import { BarChart } from '@/components/charts';
import { Icon } from '@/components/icons';
import {
  MOVEMENT_LABEL,
  PERIODS,
  compactMoney,
  dateTime,
  inPeriod,
  money,
  topProducts,
  trendData,
  type Metrics,
  type Movement,
  type MovementType,
  type Period,
  type PeriodRange,
  type Product,
} from '@/lib/mercancia';
import { cx } from '@/lib/utils';

type TypeFilter = 'ALL' | MovementType;

const FILTERS: Array<{ key: TypeFilter; label: string }> = [
  { key: 'ALL', label: 'Todos' },
  { key: 'SALE', label: 'Ventas' },
  { key: 'PURCHASE', label: 'Compras' },
  { key: 'LOSS', label: 'Pérdidas' },
];

interface Props {
  products: Product[];
  movements: Movement[];
  range: PeriodRange;
  metrics: Metrics;
  period: Period;
  onPeriodChange: (period: Period) => void;
  onExport: () => void;
}

export function ReportesView({ products, movements, range, metrics, period, onPeriodChange, onExport }: Props) {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [query, setQuery] = useState('');

  const names = useMemo(() => new Map(products.map((product) => [product.id, product.name])), [products]);
  const periodMovements = useMemo(() => movements.filter((movement) => inPeriod(movement, range)), [movements, range]);
  const trend = useMemo(() => trendData(movements, range), [movements, range]);
  const tops = useMemo(() => topProducts(products, movements, range, 8), [products, movements, range]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return periodMovements
      .filter((movement) => typeFilter === 'ALL' || movement.type === typeFilter)
      .filter((movement) => !term || (names.get(movement.productId) ?? '').toLowerCase().includes(term))
      .slice(0, 120);
  }, [periodMovements, typeFilter, query, names]);

  const periodLabel = PERIODS.find((item) => item.key === period)?.label ?? '';

  return (
    <div className="space-y-4" data-print-area>
      <Card className="p-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-ink">Informes de mercancía</h3>
            <p className="text-[11px] text-muted">Resumen del periodo seleccionado: {periodLabel.toLowerCase()}.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg bg-raised p-1">
              {PERIODS.map((item) => (
                <button
                  key={item.key}
                  onClick={() => onPeriodChange(item.key)}
                  className={cx(
                    'rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors',
                    period === item.key ? 'bg-surface text-primary ring-1 ring-line' : 'text-muted hover:text-ink',
                  )}
                >
                  {item.short}
                </button>
              ))}
            </div>
            <Button size="sm" variant="secondary" icon="download" onClick={onExport}>Exportar</Button>
            <Button size="sm" variant="ghost" icon="book" onClick={() => window.print()}>Imprimir</Button>
          </div>
        </div>
      </Card>

      <div className="print-heading hidden">
        <h1 className="text-xl font-bold text-ink">Informe de mercancía — {periodLabel}</h1>
        <p className="text-xs text-muted">
          {range.from.toLocaleDateString('es-MX')} al {range.to.toLocaleDateString('es-MX')}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Ventas', value: money(metrics.revenue), detail: `${metrics.salesCount} operaciones`, tone: 'text-primary', icon: 'bolt' as const },
          { label: 'Utilidad neta', value: money(metrics.netProfit), detail: `Margen ${metrics.margin.toFixed(1)}%`, tone: 'text-primary', icon: 'chart' as const },
          { label: 'Compras', value: money(metrics.purchases), detail: 'Reposición de inventario', tone: 'text-warn', icon: 'archive' as const },
          { label: 'Pérdidas', value: money(metrics.losses), detail: 'Mermas y faltantes', tone: 'text-accent', icon: 'alert' as const },
        ].map((item) => (
          <Card key={item.label} className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">{item.label}</span>
              <Icon name={item.icon} size={16} className={item.tone} />
            </div>
            <p className={cx('mt-2 text-xl font-bold tracking-tight', item.tone)}>{item.value}</p>
            <p className="mt-1 text-[10px] text-muted">{item.detail}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-ink">Ventas vs. compras</h3>
              <p className="text-[11px] text-muted">Flujo de efectivo del periodo</p>
            </div>
            <div className="flex gap-3 text-[10px] font-semibold text-muted">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-primary-strong" /> Ventas</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-accent-strong/60" /> Compras</span>
            </div>
          </div>
          <BarChart
            data={trend.sales.map((value, index) => ({
              label: range.formatBucket(index),
              value: Math.round(value),
              secondary: Math.round(trend.purchases[index]),
            }))}
          />
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center">
            <div><p className="text-xs font-bold text-ink">{compactMoney(metrics.revenue)}</p><p className="text-[10px] text-muted">Ingresos</p></div>
            <div><p className="text-xs font-bold text-ink">{compactMoney(metrics.cogs)}</p><p className="text-[10px] text-muted">Costo de ventas</p></div>
            <div><p className="text-xs font-bold text-accent">{compactMoney(metrics.losses)}</p><p className="text-[10px] text-muted">Pérdidas</p></div>
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="text-sm font-bold text-ink">Productos más vendidos</h3>
          <p className="mb-4 text-[11px] text-muted">Ingresos generados en el periodo</p>
          <div className="space-y-3">
            {tops.length === 0 && <p className="py-8 text-center text-xs text-muted">Sin ventas en este periodo.</p>}
            {tops.map((item, index) => (
              <div key={item.product?.id ?? index}>
                <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate font-semibold text-ink">{item.product?.name}</span>
                  <span className="shrink-0 font-bold text-muted">{money(item.revenue)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
                    <div className="h-full rounded-full bg-primary-strong" style={{ width: `${(item.revenue / (tops[0]?.revenue || 1)) * 100}%` }} />
                  </div>
                  <span className="w-10 text-right text-[10px] text-muted">{item.units} uds</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <div>
            <h3 className="text-sm font-bold text-ink">Detalle de movimientos</h3>
            <p className="text-[11px] text-muted">
              {periodMovements.length} movimientos en el periodo · se muestran los {filtered.length} más recientes
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            <div className="flex rounded-lg bg-raised p-1">
              {FILTERS.map((filter) => (
                <button
                  key={filter.key}
                  onClick={() => setTypeFilter(filter.key)}
                  className={cx('rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors', typeFilter === filter.key ? 'bg-surface text-primary ring-1 ring-line' : 'text-muted hover:text-ink')}
                >
                  {filter.label}
                </button>
              ))}
            </div>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar producto…"
              className="h-8 w-44 rounded-lg border border-line bg-surface px-2.5 text-xs text-ink outline-none focus:border-primary"
            />
          </div>
        </div>
        <div className="scroll-thin max-h-[420px] overflow-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="sticky top-0 z-10 bg-raised">
              <tr className="text-[10px] font-bold uppercase tracking-wide text-muted">
                <th className="px-4 py-2.5">Fecha</th>
                <th className="px-4 py-2.5">Tipo</th>
                <th className="px-4 py-2.5">Producto</th>
                <th className="px-4 py-2.5 text-right">Cant.</th>
                <th className="px-4 py-2.5 text-right">Costo unit.</th>
                <th className="px-4 py-2.5 text-right">Precio unit.</th>
                <th className="px-4 py-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-10 text-center text-xs text-muted">No hay movimientos con estos filtros.</td></tr>
              )}
              {filtered.map((movement) => {
                const sign = movement.type === 'SALE' ? '+' : '-';
                const amount = movement.qty * (movement.type === 'SALE' ? movement.unitPrice : movement.unitCost);
                const tone = movement.type === 'SALE' ? 'text-primary' : movement.type === 'PURCHASE' ? 'text-warn' : 'text-accent';
                return (
                  <tr key={movement.id} className="border-t border-line hover:bg-raised/50">
                    <td className="whitespace-nowrap px-4 py-2.5 text-muted">{dateTime(movement.date)}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone={movement.type === 'SALE' ? 'primary' : movement.type === 'PURCHASE' ? 'warn' : 'danger'}>
                        {MOVEMENT_LABEL[movement.type]}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-ink">{names.get(movement.productId) ?? 'Producto eliminado'}</td>
                    <td className="px-4 py-2.5 text-right text-muted">{movement.qty}</td>
                    <td className="px-4 py-2.5 text-right text-muted">{money(movement.unitCost)}</td>
                    <td className="px-4 py-2.5 text-right text-muted">{movement.type === 'SALE' ? money(movement.unitPrice) : '—'}</td>
                    <td className={cx('px-4 py-2.5 text-right font-bold', tone)}>{sign}{money(amount)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
