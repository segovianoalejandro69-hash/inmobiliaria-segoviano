'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Badge, Button, Card, Field, Modal, ProgressBar, SectionTitle, inputClass } from '@/components/ui';
import { BarChart, DonutChart } from '@/components/charts';
import { SheetView } from './SheetView';
import { ReportesView } from './ReportesView';
import {
  CATEGORIES,
  MOVEMENT_LABEL,
  PERIODS,
  compactMoney,
  computeMetrics,
  emptyState,
  inputDate,
  loadMercancia,
  money,
  periodRange,
  productStat,
  saveMercancia,
  shortDate,
  topProducts,
  trendData,
  uid,
  type MercanciaState,
  type Movement,
  type MovementType,
  type Period,
  type Product,
  type ProductStat,
} from '@/lib/mercancia';
import { downloadExcelTemplate, exportMercanciaExcel, parseMercanciaExcel } from '@/lib/mercanciaExcel';
import { cx } from '@/lib/utils';

type Tab = 'RESUMEN' | 'PRODUCTOS' | 'HOJA' | 'REPORTES';

const TABS: Array<{ key: Tab; label: string; icon: IconName }> = [
  { key: 'RESUMEN', label: 'Resumen', icon: 'home' },
  { key: 'PRODUCTOS', label: 'Productos', icon: 'archive' },
  { key: 'HOJA', label: 'Hoja de Excel', icon: 'copy' },
  { key: 'REPORTES', label: 'Reportes', icon: 'chart' },
];

const STATUS: Record<ProductStat['status'], { label: string; tone: 'danger' | 'warn' | 'primary' | 'neutral' }> = {
  CRITICO: { label: 'Crítico', tone: 'danger' },
  BAJO: { label: 'Stock bajo', tone: 'warn' },
  SALUDABLE: { label: 'Saludable', tone: 'primary' },
  SOBRANTE: { label: 'Sobrante', tone: 'neutral' },
};

function Kpi({ icon, label, value, detail, tone }: {
  icon: IconName; label: string; value: string; detail: string; tone: 'primary' | 'accent' | 'warn' | 'info';
}) {
  const tones = {
    primary: 'bg-primary-soft text-primary',
    accent: 'bg-accent-soft text-accent',
    warn: 'bg-warn/10 text-warn',
    info: 'bg-raised text-muted',
  };
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <span className={cx('flex h-9 w-9 items-center justify-center rounded-lg', tones[tone])}><Icon name={icon} size={18} /></span>
        <span className="h-1.5 w-1.5 rounded-full bg-primary/40" />
      </div>
      <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-0.5 truncate text-2xl font-bold tracking-tight text-ink">{value}</p>
      <p className="mt-1 text-[10px] text-muted">{detail}</p>
    </Card>
  );
}

function ProductForm({ initial, onSave, onCancel }: {
  initial?: Product;
  onSave: (product: Product) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<Product>(initial ?? {
    id: uid('prod'), sku: '', name: '', category: CATEGORIES[0], brand: '', supplier: '',
    stock: 0, minStock: 5, cost: 0, price: 0, leadTimeDays: 15, location: '',
  });
  const set = <K extends keyof Product>(key: K, value: Product[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!form.name.trim()) return;
        onSave({ ...form, name: form.name.trim(), sku: form.sku.trim() || uid('SKU').toUpperCase() });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="SKU / código" hint="Identificador único del producto"><input className={inputClass} value={form.sku} onChange={(e) => set('sku', e.target.value)} placeholder="US-NKE-001" /></Field>
        <Field label="Nombre del producto"><input className={inputClass} required value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Ej. Nike Air Max 90" /></Field>
        <Field label="Categoría">
          <select className={inputClass} value={form.category} onChange={(e) => set('category', e.target.value)}>
            {CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
          </select>
        </Field>
        <Field label="Marca"><input className={inputClass} value={form.brand} onChange={(e) => set('brand', e.target.value)} placeholder="Nike" /></Field>
        <Field label="Proveedor"><input className={inputClass} value={form.supplier} onChange={(e) => set('supplier', e.target.value)} placeholder="Distribuidor" /></Field>
        <Field label="Ubicación"><input className={inputClass} value={form.location} onChange={(e) => set('location', e.target.value)} placeholder="A-01" /></Field>
        <Field label="Stock actual"><input className={inputClass} type="number" min={0} value={form.stock} onChange={(e) => set('stock', Math.max(0, Number(e.target.value) || 0))} /></Field>
        <Field label="Stock mínimo"><input className={inputClass} type="number" min={0} value={form.minStock} onChange={(e) => set('minStock', Math.max(0, Number(e.target.value) || 0))} /></Field>
        <Field label="Costo unitario (MXN)"><input className={inputClass} type="number" min={0} step="0.01" value={form.cost} onChange={(e) => set('cost', Math.max(0, Number(e.target.value) || 0))} /></Field>
        <Field label="Precio de venta (MXN)"><input className={inputClass} type="number" min={0} step="0.01" value={form.price} onChange={(e) => set('price', Math.max(0, Number(e.target.value) || 0))} /></Field>
        <Field label="Días para abastecer" hint="Plazo de entrega del proveedor"><input className={inputClass} type="number" min={0} value={form.leadTimeDays} onChange={(e) => set('leadTimeDays', Math.max(0, Number(e.target.value) || 0))} /></Field>
        <div className="flex items-end pb-1">
          <div className="rounded-lg bg-raised px-3 py-2 text-xs text-muted">
            Margen estimado: <span className="font-bold text-primary">{form.price > 0 ? (((form.price - form.cost) / form.price) * 100).toFixed(1) : '0.0'}%</span>
          </div>
        </div>
      </div>
      <div className="mt-5 flex justify-end gap-2 border-t border-line pt-4">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>
        <Button type="submit" variant="primary" icon="check">{initial ? 'Guardar cambios' : 'Agregar producto'}</Button>
      </div>
    </form>
  );
}

function MovementForm({ products, initialType, initialProductId, onSave, onCancel }: {
  products: Product[];
  initialType: MovementType;
  initialProductId?: string;
  onSave: (movement: Movement) => void;
  onCancel: () => void;
}) {
  const firstProduct = products.find((product) => product.id === initialProductId) ?? products[0];
  const [type, setType] = useState<MovementType>(initialType);
  const [productId, setProductId] = useState(firstProduct?.id ?? '');
  const [qty, setQty] = useState(1);
  const [unitCost, setUnitCost] = useState(firstProduct?.cost ?? 0);
  const [unitPrice, setUnitPrice] = useState(firstProduct?.price ?? 0);
  const [date, setDate] = useState(inputDate(new Date()));
  const [note, setNote] = useState('');

  const changeProduct = (id: string) => {
    const product = products.find((item) => item.id === id);
    setProductId(id);
    if (product) { setUnitCost(product.cost); setUnitPrice(product.price); }
  };

  if (products.length === 0) {
    return (
      <div className="py-8 text-center">
        <p className="text-sm font-bold text-ink">Aún no hay productos</p>
        <p className="mt-1 text-xs text-muted">Primero agrega un producto desde “Nuevo producto” o importa tu Excel.</p>
        <Button variant="primary" className="mt-4" onClick={onCancel}>Entendido</Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!productId || qty <= 0) return;
        onSave({
          id: uid('mov'), type, productId, qty,
          unitCost, unitPrice: type === 'SALE' ? unitPrice : unitCost,
          date: new Date(`${date}T12:00:00`).toISOString(),
          note: note.trim(),
        });
      }}
    >
      <div className="mb-4 flex rounded-lg bg-raised p-1">
        {(['SALE', 'PURCHASE', 'LOSS'] as MovementType[]).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setType(item)}
            className={cx('flex-1 rounded-md px-2 py-2 text-xs font-bold transition-colors', type === item ? 'bg-surface text-primary ring-1 ring-line' : 'text-muted hover:text-ink')}
          >
            {MOVEMENT_LABEL[item]}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Producto" className="sm:col-span-2">
          <select className={inputClass} value={productId} onChange={(e) => changeProduct(e.target.value)} required>
            {products.map((product) => <option key={product.id} value={product.id}>{product.name} — {product.sku}</option>)}
          </select>
        </Field>
        <Field label="Cantidad"><input className={inputClass} type="number" min={1} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} /></Field>
        <Field label="Fecha"><input className={inputClass} type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        <Field label="Costo unitario (MXN)"><input className={inputClass} type="number" min={0} step="0.01" value={unitCost} onChange={(e) => setUnitCost(Math.max(0, Number(e.target.value) || 0))} /></Field>
        {type === 'SALE' && <Field label="Precio de venta (MXN)"><input className={inputClass} type="number" min={0} step="0.01" value={unitPrice} onChange={(e) => setUnitPrice(Math.max(0, Number(e.target.value) || 0))} /></Field>}
        <Field label="Nota (opcional)" className="sm:col-span-2"><input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder={type === 'LOSS' ? 'Merma, daño, faltante…' : 'Detalle de la operación'} /></Field>
      </div>
      <div className="mt-5 flex items-center justify-between gap-2 border-t border-line pt-4">
        <p className="text-[11px] text-muted">
          {type === 'PURCHASE' ? `Se sumarán ${qty} unidades al inventario.` : type === 'LOSS' ? `Se descontarán ${qty} unidades del inventario.` : `Se descontarán ${qty} unidades y se registrará el ingreso.`}
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>
          <Button type="submit" variant="primary" icon="check">Registrar {MOVEMENT_LABEL[type].toLowerCase()}</Button>
        </div>
      </div>
    </form>
  );
}

export function MercanciaDashboard() {
  const [mounted, setMounted] = useState(false);
  const [state, setState] = useState<MercanciaState>({ products: [], movements: [], updatedAt: new Date().toISOString() });
  const [period, setPeriod] = useState<Period>('MES');
  const [tab, setTab] = useState<Tab>('RESUMEN');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Todas');
  const [sort, setSort] = useState('name');
  const [productModal, setProductModal] = useState<{ open: boolean; product?: Product }>({ open: false });
  const [movementModal, setMovementModal] = useState<{ open: boolean; type: MovementType; productId?: string }>({ open: false, type: 'SALE' });
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setState(loadMercancia());
    setMounted(true);
  }, []);

  useEffect(() => {
    if (mounted) saveMercancia(state);
  }, [state, mounted]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const range = useMemo(() => periodRange(period), [period, mounted]);
  const metrics = useMemo(() => computeMetrics(state.products, state.movements, range), [state.products, state.movements, range]);
  const stats = useMemo(() => new Map(state.products.map((product) => [product.id, productStat(product, state.movements)])), [state.products, state.movements]);
  const trend = useMemo(() => trendData(state.movements, range), [state.movements, range]);
  const tops = useMemo(() => topProducts(state.products, state.movements, range, 5), [state.products, state.movements, range]);

  const filteredProducts = useMemo(() => {
    const term = query.trim().toLowerCase();
    const list = state.products.filter((product) =>
      (category === 'Todas' || product.category === category) &&
      (!term || [product.name, product.sku, product.brand, product.supplier].some((value) => value.toLowerCase().includes(term))),
    );
    if (sort === 'stock') return [...list].sort((a, b) => a.stock - b.stock);
    if (sort === 'revenue') return [...list].sort((a, b) => (stats.get(b.id)?.revenue30d ?? 0) - (stats.get(a.id)?.revenue30d ?? 0));
    if (sort === 'margin') return [...list].sort((a, b) => ((b.price - b.cost) / Math.max(1, b.price)) - ((a.price - a.cost) / Math.max(1, a.price)));
    return [...list].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [state.products, query, category, sort, stats]);

  const notify = (message: string) => setToast(message);
  const openMovement = (type: MovementType, productId?: string) => setMovementModal({ open: true, type, productId });

  const handleSaveProduct = (product: Product) => {
    const exists = state.products.some((item) => item.id === product.id);
    setState((prev) => ({
      ...prev,
      products: exists ? prev.products.map((item) => (item.id === product.id ? product : item)) : [...prev.products, product],
    }));
    setProductModal({ open: false });
    notify(exists ? 'Producto actualizado correctamente' : 'Producto agregado al inventario');
  };

  const handleDeleteProduct = (product: Product) => {
    if (!window.confirm(`¿Eliminar "${product.name}" y todo su historial de movimientos?`)) return;
    setState((prev) => ({
      ...prev,
      products: prev.products.filter((item) => item.id !== product.id),
      movements: prev.movements.filter((movement) => movement.productId !== product.id),
    }));
    notify('Producto eliminado');
  };

  const handleAddMovement = (movement: Movement) => {
    setState((prev) => ({
      ...prev,
      products: prev.products.map((product) => product.id === movement.productId
        ? { ...product, stock: Math.max(0, product.stock + (movement.type === 'PURCHASE' ? movement.qty : -movement.qty)) }
        : product),
      movements: [movement, ...prev.movements],
    }));
    setMovementModal((prev) => ({ ...prev, open: false }));
    notify(`${MOVEMENT_LABEL[movement.type]} registrada correctamente`);
  };

  const handleExport = () => {
    const periodLabel = PERIODS.find((item) => item.key === period)?.label ?? '';
    exportMercanciaExcel(state, [
      { indicador: 'Periodo', valor: periodLabel },
      { indicador: 'Ventas', valor: Math.round(metrics.revenue) },
      { indicador: 'Utilidad neta', valor: Math.round(metrics.netProfit) },
      { indicador: 'Compras', valor: Math.round(metrics.purchases) },
      { indicador: 'Pérdidas', valor: Math.round(metrics.losses) },
      { indicador: 'Valor de inventario', valor: Math.round(metrics.inventoryValue) },
      { indicador: 'Productos', valor: state.products.length },
      { indicador: 'Productos con stock bajo', valor: metrics.lowStockCount },
    ]);
    notify('Archivo Excel descargado');
  };

  const handleImport = async (file: File) => {
    setBusy(true);
    try {
      const result = await parseMercanciaExcel(file);
      if (result.products.length === 0) {
        notify('No se encontraron productos válidos. Revisa la hoja "Productos" del archivo.');
        return;
      }
      const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
      setState((prev) => {
        const bySku = new Map(prev.products.map((product) => [normalize(product.sku), product]));
        const idToName = new Map(result.products.map((product) => [product.id, product.name]));
        const products = [...prev.products];
        result.products.forEach((product) => {
          const existing = bySku.get(normalize(product.sku));
          if (existing) Object.assign(existing, { ...product, id: existing.id });
          else products.push(product);
        });
        const nameToId = new Map(products.map((product) => [normalize(product.name), product.id]));
        const movements = result.movements.map((movement) => ({
          ...movement,
          productId: nameToId.get(normalize(idToName.get(movement.productId) ?? '')) ?? movement.productId,
        }));
        return {
          ...prev,
          products,
          movements: [...movements, ...prev.movements].sort((a, b) => b.date.localeCompare(a.date)),
        };
      });
      notify(`${result.products.length} productos importados${result.warnings.length ? ` · ${result.warnings[0]}` : ''}`);
    } catch {
      notify('No se pudo leer el archivo. Usa un archivo .xlsx o .csv válido.');
    } finally {
      setBusy(false);
    }
  };

  const handleClear = () => {
    if (!window.confirm('¿Borrar todos los productos y movimientos? El dashboard quedará vacío para que cargues tu propia mercancía.')) return;
    setState(emptyState());
    setTab('HOJA');
    notify('Datos borrados: empieza cargando tus productos');
  };

  if (!mounted) {
    return (
      <div className="flex h-full items-center justify-center">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-primary-strong/20 border-t-primary-strong" />
      </div>
    );
  }

  const lowStock = [...state.products]
    .filter((product) => product.stock <= product.minStock)
    .sort((a, b) => a.stock - b.stock)
    .slice(0, 6);
  const longLead = [...state.products].sort((a, b) => b.leadTimeDays - a.leadTimeDays).slice(0, 5);

  return (
    <div className="h-full overflow-y-auto scroll-thin p-4 sm:p-6">
      <SectionTitle
        icon="archive"
        title="Dashboard de mercancía"
        subtitle="Mercancía americana: existencias, ventas, compras, utilidad, pérdidas y reposición."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg bg-raised p-1">
              {PERIODS.map((item) => (
                <button
                  key={item.key}
                  onClick={() => setPeriod(item.key)}
                  className={cx('rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors', period === item.key ? 'bg-surface text-primary ring-1 ring-line' : 'text-muted hover:text-ink')}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <Button variant="primary" icon="plus" onClick={() => setProductModal({ open: true })}>Nuevo producto</Button>
            <Button variant="secondary" icon="download" onClick={handleExport}>Excel</Button>
          </div>
        }
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-line">
        <div className="flex gap-1 overflow-x-auto">
          {TABS.map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={cx(
                'flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-xs font-bold transition-colors',
                tab === item.key ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink',
              )}
            >
              <Icon name={item.icon} size={15} /> {item.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 pb-2">
          <Button size="sm" variant="secondary" icon="bolt" onClick={() => openMovement('SALE')}>Registrar venta</Button>
          <Button size="sm" variant="secondary" icon="archive" onClick={() => openMovement('PURCHASE')}>Registrar compra</Button>
          <Button size="sm" variant="ghost" icon="alert" onClick={() => openMovement('LOSS')}>Registrar pérdida</Button>
          <Button size="sm" variant="ghost" icon="copy" onClick={() => importRef.current?.click()} disabled={busy}>Importar Excel</Button>
          <input ref={importRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void handleImport(file);
            event.target.value = '';
          }} />
        </div>
      </div>

      {tab === 'RESUMEN' && (
        <div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon="bolt" label="Ventas del periodo" value={money(metrics.revenue)} detail={`${metrics.unitsSold} unidades · ${metrics.salesCount} operaciones`} tone="primary" />
            <Kpi icon="chart" label="Utilidad neta" value={money(metrics.netProfit)} detail={`Margen bruto ${metrics.margin.toFixed(1)}%`} tone="accent" />
            <Kpi icon="archive" label="Compras" value={money(metrics.purchases)} detail="Reposición de mercancía" tone="warn" />
            <Kpi icon="alert" label="Pérdidas" value={money(metrics.losses)} detail="Mermas, daños y faltantes" tone="accent" />
            <Kpi icon="building" label="Valor en inventario" value={money(metrics.inventoryValue)} detail={`${state.products.length} productos en catálogo`} tone="info" />
            <Kpi icon="tag" label="Costo de ventas" value={money(metrics.cogs)} detail="Costo de lo vendido" tone="info" />
            <Kpi icon="flag" label="Stock bajo" value={String(metrics.lowStockCount)} detail={`${metrics.outOfStockCount} productos agotados`} tone="warn" />
            <Kpi icon="refresh" label="Reinversión sugerida" value={compactMoney(metrics.reorderInvestment)} detail={`Abastecimiento promedio: ${Math.round(metrics.avgLeadTime)} días`} tone="primary" />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-ink">Flujo de ventas y compras</h3>
                  <p className="text-[11px] text-muted">Periodo seleccionado · valores en MXN</p>
                </div>
                <div className="flex gap-3 text-[10px] font-semibold text-muted">
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-primary-strong" /> Ventas</span>
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-accent-strong/60" /> Compras</span>
                </div>
              </div>
              <BarChart data={trend.sales.map((value, index) => ({
                label: range.formatBucket(index), value: Math.round(value), secondary: Math.round(trend.purchases[index]),
              }))} />
            </Card>

            <Card className="p-5">
              <h3 className="text-sm font-bold text-ink">Rentabilidad</h3>
              <p className="mb-1 text-[11px] text-muted">Utilidad bruta sobre ventas</p>
              <DonutChart value={metrics.margin} max={100} label="Margen bruto" sublabel="% sobre ventas del periodo" />
              <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                <div className="rounded-lg bg-raised px-2 py-2"><p className="text-xs font-bold text-primary">{money(metrics.grossProfit)}</p><p className="text-[10px] text-muted">Utilidad bruta</p></div>
                <div className="rounded-lg bg-raised px-2 py-2"><p className="text-xs font-bold text-accent">{money(metrics.netProfit)}</p><p className="text-[10px] text-muted">Utilidad neta</p></div>
              </div>
            </Card>
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-line p-4">
                <div>
                  <h3 className="text-sm font-bold text-ink">Alertas de reposición</h3>
                  <p className="text-[11px] text-muted">Productos que necesitan abastecimiento</p>
                </div>
                <Badge tone="warn" icon="alert">{metrics.lowStockCount} productos</Badge>
              </div>
              {lowStock.length === 0 ? (
                <p className="px-4 py-10 text-center text-xs text-muted">Todos los productos tienen stock suficiente.</p>
              ) : (
                <div className="divide-y divide-line">
                  {lowStock.map((product) => {
                    const stat = stats.get(product.id);
                    return (
                      <div key={product.id} className="flex items-center gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-ink">{product.name}</p>
                          <p className="text-[10px] text-muted">
                            {product.stock} / {product.minStock} uds · {stat?.reorderQty ?? 0} por pedir
                            {stat?.daysCover !== null && stat?.daysCover !== undefined ? ` · ${Math.round(stat.daysCover)} días de cobertura` : ''}
                          </p>
                        </div>
                        <div className="w-20 shrink-0">
                          <ProgressBar value={(product.stock / Math.max(1, product.minStock)) * 100} tone={product.stock <= 0 ? 'warn' : 'primary'} />
                        </div>
                        <span className="w-20 shrink-0 text-right text-xs font-bold text-ink">{money(stat?.reorderCost ?? 0)}</span>
                        <Button size="sm" variant="secondary" icon="plus" onClick={() => openMovement('PURCHASE', product.id)}>Comprar</Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-line p-4">
                <div>
                  <h3 className="text-sm font-bold text-ink">Tiempos de abastecimiento</h3>
                  <p className="text-[11px] text-muted">Plazos de entrega y cobertura de stock</p>
                </div>
                <Badge tone="primary" icon="clock">{Math.round(metrics.avgLeadTime)} días promedio</Badge>
              </div>
              <div className="divide-y divide-line">
                {longLead.map((product) => {
                  const stat = stats.get(product.id);
                  return (
                    <div key={product.id} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-ink">{product.name}</p>
                        <p className="text-[10px] text-muted">{product.supplier || 'Proveedor sin definir'}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-bold text-warn">{product.leadTimeDays} días</p>
                        <p className="text-[10px] text-muted">{stat?.daysCover === null || stat?.daysCover === undefined ? 'Sin ventas 30d' : `${Math.round(stat.daysCover)} días de stock`}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>

          <Card className="mt-4 overflow-hidden">
            <div className="border-b border-line p-4">
              <h3 className="text-sm font-bold text-ink">Productos más vendidos</h3>
              <p className="text-[11px] text-muted">Ingresos generados en el periodo</p>
            </div>
            {tops.length === 0 ? (
              <p className="px-4 py-10 text-center text-xs text-muted">Sin ventas en el periodo seleccionado.</p>
            ) : (
              <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-5">
                {tops.map((item, index) => (
                  <div key={item.product?.id ?? index} className="rounded-lg border border-line p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted">#{index + 1}</span>
                      <Badge tone="primary">{item.units} uds</Badge>
                    </div>
                    <p className="mt-2 truncate text-xs font-bold text-ink">{item.product?.name}</p>
                    <p className="mt-1 text-sm font-bold text-primary">{money(item.revenue)}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'PRODUCTOS' && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
            <div className="relative min-w-[200px] flex-1">
              <Icon name="search" size={15} className="absolute left-3 top-2.5 text-muted" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar por producto, SKU, marca o proveedor…"
                className="h-9 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-xs text-ink outline-none focus:border-primary"
              />
            </div>
            <select value={category} onChange={(event) => setCategory(event.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-primary">
              <option value="Todas">Todas las categorías</option>
              {CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <select value={sort} onChange={(event) => setSort(event.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-primary">
              <option value="name">Ordenar: nombre</option>
              <option value="stock">Ordenar: stock bajo</option>
              <option value="revenue">Ordenar: ventas 30 días</option>
              <option value="margin">Ordenar: margen</option>
            </select>
            <Button size="sm" variant="primary" icon="plus" onClick={() => setProductModal({ open: true })}>Nuevo producto</Button>
          </div>
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[1040px] text-left text-xs">
              <thead className="bg-raised">
                <tr className="text-[10px] font-bold uppercase tracking-wide text-muted">
                  <th className="px-4 py-2.5">Producto</th>
                  <th className="px-4 py-2.5">Categoría</th>
                  <th className="px-4 py-2.5">Stock</th>
                  <th className="px-4 py-2.5 text-right">Costo</th>
                  <th className="px-4 py-2.5 text-right">Precio</th>
                  <th className="px-4 py-2.5 text-right">Margen</th>
                  <th className="px-4 py-2.5 text-right">Cobertura</th>
                  <th className="px-4 py-2.5">Estado</th>
                  <th className="px-4 py-2.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.length === 0 && (
                  <tr><td colSpan={9} className="px-4 py-12 text-center text-xs text-muted">No hay productos con estos filtros.</td></tr>
                )}
                {filteredProducts.map((product) => {
                  const stat = stats.get(product.id);
                  const status = STATUS[stat?.status ?? 'SALUDABLE'];
                  const margin = product.price > 0 ? ((product.price - product.cost) / product.price) * 100 : 0;
                  return (
                    <tr key={product.id} className="border-t border-line hover:bg-raised/50">
                      <td className="px-4 py-2.5">
                        <p className="font-bold text-ink">{product.name}</p>
                        <p className="text-[10px] text-muted">{product.sku} · {product.brand}</p>
                      </td>
                      <td className="px-4 py-2.5 text-muted">{product.category}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="w-16"><ProgressBar value={(product.stock / Math.max(1, product.minStock * 2)) * 100} tone={product.stock <= product.minStock ? 'warn' : 'primary'} /></div>
                          <span className="whitespace-nowrap text-[11px] font-semibold text-ink">{product.stock} / {product.minStock}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right text-muted">{money(product.cost)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-ink">{money(product.price)}</td>
                      <td className="px-4 py-2.5 text-right text-primary">{margin.toFixed(1)}%</td>
                      <td className="px-4 py-2.5 text-right text-muted">
                        {stat?.daysCover === null || stat?.daysCover === undefined ? '—' : `${Math.round(stat.daysCover)} d`}
                      </td>
                      <td className="px-4 py-2.5"><Badge tone={status.tone}>{status.label}</Badge></td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-0.5">
                          <button onClick={() => openMovement('SALE', product.id)} title="Registrar venta" className="rounded p-1.5 text-muted hover:bg-primary-soft hover:text-primary"><Icon name="bolt" size={14} /></button>
                          <button onClick={() => openMovement('PURCHASE', product.id)} title="Registrar compra" className="rounded p-1.5 text-muted hover:bg-primary-soft hover:text-primary"><Icon name="plus" size={14} /></button>
                          <button onClick={() => setProductModal({ open: true, product })} title="Editar producto" className="rounded p-1.5 text-muted hover:bg-raised hover:text-ink"><Icon name="pencil" size={14} /></button>
                          <button onClick={() => handleDeleteProduct(product)} title="Eliminar producto" className="rounded p-1.5 text-muted hover:bg-accent-soft hover:text-accent"><Icon name="trash" size={14} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-[11px] text-muted">
            <span>{filteredProducts.length} de {state.products.length} productos</span>
            <span>Última actualización: {new Date(state.updatedAt).toLocaleString('es-MX')} · {shortDate(state.updatedAt)}</span>
          </div>
        </Card>
      )}

      {tab === 'HOJA' && (
        <SheetView
          products={state.products}
          onChange={(products) => setState((prev) => ({ ...prev, products }))}
          onExport={handleExport}
          onImport={handleImport}
          onTemplate={downloadExcelTemplate}
          onClear={handleClear}
          busy={busy}
        />
      )}

      {tab === 'REPORTES' && (
        <ReportesView
          products={state.products}
          movements={state.movements}
          range={range}
          metrics={metrics}
          period={period}
          onPeriodChange={setPeriod}
          onExport={handleExport}
        />
      )}

      <Modal open={productModal.open} onClose={() => setProductModal({ open: false })} title={productModal.product ? 'Editar producto' : 'Nuevo producto'} width="max-w-2xl">
        <ProductForm key={productModal.product?.id ?? 'new'} initial={productModal.product} onSave={handleSaveProduct} onCancel={() => setProductModal({ open: false })} />
      </Modal>

      <Modal open={movementModal.open} onClose={() => setMovementModal((prev) => ({ ...prev, open: false }))} title={`Registrar ${MOVEMENT_LABEL[movementModal.type].toLowerCase()}`} width="max-w-xl">
        <MovementForm
          key={`${movementModal.type}-${movementModal.productId ?? 'any'}`}
          products={state.products}
          initialType={movementModal.type}
          initialProductId={movementModal.productId}
          onSave={handleAddMovement}
          onCancel={() => setMovementModal((prev) => ({ ...prev, open: false }))}
        />
      </Modal>

      {toast && (
        <div className="fixed bottom-5 right-5 z-[60] flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-3 text-xs font-semibold text-ink shadow-pop animate-fade-up">
          <Icon name="circleCheck" size={16} className="text-primary" /> {toast}
        </div>
      )}
    </div>
  );
}
