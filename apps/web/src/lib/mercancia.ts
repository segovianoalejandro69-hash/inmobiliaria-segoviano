/** Dominio del dashboard de mercancía: productos, movimientos, métricas y persistencia local. */

export type MovementType = 'SALE' | 'PURCHASE' | 'LOSS';
export type Period = 'DIA' | 'SEMANA' | 'MES' | 'ANO';

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  brand: string;
  supplier: string;
  stock: number;
  minStock: number;
  cost: number;
  price: number;
  leadTimeDays: number;
  location: string;
}

export interface Movement {
  id: string;
  type: MovementType;
  productId: string;
  qty: number;
  unitCost: number;
  unitPrice: number;
  date: string;
  note?: string;
}

export interface MercanciaState {
  products: Product[];
  movements: Movement[];
  updatedAt: string;
}

/** Cambiar de versión fuerza un arranque limpio: el navegador ignora los datos guardados antes. */
export const STORAGE_KEY = 'nexo.mercancia.v2';

export function emptyState(): MercanciaState {
  return { products: [], movements: [], updatedAt: new Date().toISOString() };
}

export const CATEGORIES = [
  'Deportes & Calzado',
  'Electrónica',
  'Hogar & Cocina',
  'Ropa & Accesorios',
  'Snacks & Bebidas',
  'Belleza',
  'Juguetes',
] as const;

export const MOVEMENT_LABEL: Record<MovementType, string> = {
  SALE: 'Venta',
  PURCHASE: 'Compra',
  LOSS: 'Pérdida',
};

export const PERIODS: Array<{ key: Period; label: string; short: string }> = [
  { key: 'DIA', label: 'Hoy', short: 'Día' },
  { key: 'SEMANA', label: '7 días', short: 'Semana' },
  { key: 'MES', label: '30 días', short: 'Mes' },
  { key: 'ANO', label: '12 meses', short: 'Año' },
];

const moneyFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  maximumFractionDigits: 0,
});

export function money(value: number): string {
  return moneyFormatter.format(Number.isFinite(value) ? value : 0);
}

export function compactMoney(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}k`;
  return money(value);
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString('es-MX', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export function inputDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function loadMercancia(): MercanciaState {
  if (typeof window === 'undefined') return emptyState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as MercanciaState;
    if (!Array.isArray(parsed.products) || !Array.isArray(parsed.movements)) return emptyState();
    return parsed;
  } catch {
    return emptyState();
  }
}

export function saveMercancia(state: MercanciaState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, updatedAt: new Date().toISOString() }));
  } catch {
    /* almacenamiento no disponible: los datos siguen vivos en memoria */
  }
}

export interface PeriodRange {
  from: Date;
  to: Date;
  labels: string[];
  bucket: (date: Date) => number;
  formatBucket: (index: number) => string;
}

export function periodRange(period: Period, now = new Date()): PeriodRange {
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const from = new Date(to);

  if (period === 'DIA') {
    from.setHours(0, 0, 0, 0);
    return {
      from, to,
      labels: ['00–04', '04–08', '08–12', '12–16', '16–20', '20–24'],
      bucket: (date) => Math.min(5, Math.floor(date.getHours() / 4)),
      formatBucket: (index) => ['00–04', '04–08', '08–12', '12–16', '16–20', '20–24'][index] ?? '',
    };
  }

  if (period === 'SEMANA') {
    from.setDate(to.getDate() - 6);
    from.setHours(0, 0, 0, 0);
    const days = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    return {
      from, to,
      labels: Array.from({ length: 7 }, (_, i) => days[new Date(from.getTime() + i * 86_400_000).getDay()]),
      bucket: (date) => Math.min(6, Math.max(0, Math.floor((date.getTime() - from.getTime()) / 86_400_000))),
      formatBucket: (index) => days[new Date(from.getTime() + index * 86_400_000).getDay()] ?? '',
    };
  }

  if (period === 'MES') {
    from.setDate(to.getDate() - 29);
    from.setHours(0, 0, 0, 0);
    const labels = ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4', 'Sem 5'];
    return {
      from, to,
      labels,
      bucket: (date) => Math.min(4, Math.max(0, Math.floor((date.getTime() - from.getTime()) / (7 * 86_400_000)))),
      formatBucket: (index) => labels[index] ?? '',
    };
  }

  from.setFullYear(to.getFullYear() - 1);
  from.setDate(to.getDate() + 1);
  from.setHours(0, 0, 0, 0);
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  return {
    from, to,
    labels: months,
    bucket: (date) => date.getMonth(),
    formatBucket: (index) => months[index] ?? '',
  };
}

export function inPeriod(movement: Movement, range: PeriodRange): boolean {
  const time = new Date(movement.date).getTime();
  return time >= range.from.getTime() && time <= range.to.getTime();
}

export interface Metrics {
  revenue: number;
  purchases: number;
  losses: number;
  cogs: number;
  grossProfit: number;
  netProfit: number;
  margin: number;
  inventoryValue: number;
  unitsSold: number;
  movements: number;
  salesCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  reorderInvestment: number;
  avgLeadTime: number;
}

export function computeMetrics(products: Product[], movements: Movement[], range: PeriodRange): Metrics {
  const list = movements.filter((movement) => inPeriod(movement, range));
  let revenue = 0;
  let purchases = 0;
  let losses = 0;
  let cogs = 0;
  let unitsSold = 0;
  let salesCount = 0;

  for (const movement of list) {
    if (movement.type === 'SALE') {
      revenue += movement.qty * movement.unitPrice;
      cogs += movement.qty * movement.unitCost;
      unitsSold += movement.qty;
      salesCount += 1;
    } else if (movement.type === 'PURCHASE') {
      purchases += movement.qty * movement.unitCost;
    } else {
      losses += movement.qty * movement.unitCost;
    }
  }

  const grossProfit = revenue - cogs;
  const inventoryValue = products.reduce((sum, product) => sum + product.stock * product.cost, 0);
  const lowStock = products.filter((product) => product.stock <= product.minStock && product.stock > 0);
  const outOfStock = products.filter((product) => product.stock <= 0);
  const reorderInvestment =
    lowStock.reduce((sum, product) => sum + Math.max(0, product.minStock * 2 - product.stock) * product.cost, 0) +
    outOfStock.reduce((sum, product) => sum + product.minStock * 2 * product.cost, 0);

  return {
    revenue,
    purchases,
    losses,
    cogs,
    grossProfit,
    netProfit: grossProfit - losses,
    margin: revenue > 0 ? (grossProfit / revenue) * 100 : 0,
    inventoryValue,
    unitsSold,
    movements: list.length,
    salesCount,
    lowStockCount: lowStock.length + outOfStock.length,
    outOfStockCount: outOfStock.length,
    reorderInvestment,
    avgLeadTime: products.length
      ? products.reduce((sum, product) => sum + product.leadTimeDays, 0) / products.length
      : 0,
  };
}

export interface ProductStat {
  units30d: number;
  revenue30d: number;
  daysCover: number | null;
  reorderQty: number;
  reorderCost: number;
  status: 'CRITICO' | 'BAJO' | 'SALUDABLE' | 'SOBRANTE';
}

export function productStat(product: Product, movements: Movement[], now = new Date()): ProductStat {
  const from = new Date(now.getTime() - 30 * 86_400_000);
  let units30d = 0;
  let revenue30d = 0;
  for (const movement of movements) {
    if (movement.productId !== product.id || movement.type !== 'SALE') continue;
    if (new Date(movement.date).getTime() < from.getTime()) continue;
    units30d += movement.qty;
    revenue30d += movement.qty * movement.unitPrice;
  }
  const daily = units30d / 30;
  const daysCover = daily > 0 ? product.stock / daily : null;
  const reorderQty = Math.max(0, product.minStock * 2 - product.stock);
  let status: ProductStat['status'] = 'SALUDABLE';
  if (product.stock <= 0) status = 'CRITICO';
  else if (product.stock <= product.minStock) status = 'BAJO';
  else if (daysCover !== null && daysCover > 90) status = 'SOBRANTE';

  return {
    units30d,
    revenue30d,
    daysCover,
    reorderQty,
    reorderCost: reorderQty * product.cost,
    status,
  };
}

export function trendData(movements: Movement[], range: PeriodRange) {
  const list = movements.filter((movement) => inPeriod(movement, range));
  const sales = range.labels.map(() => 0);
  const purchases = range.labels.map(() => 0);
  const losses = range.labels.map(() => 0);

  for (const movement of list) {
    const index = range.bucket(new Date(movement.date));
    const amount = movement.type === 'SALE'
      ? movement.qty * movement.unitPrice
      : movement.qty * movement.unitCost;
    if (movement.type === 'SALE') sales[index] += amount;
    else if (movement.type === 'PURCHASE') purchases[index] += amount;
    else losses[index] += amount;
  }

  return { sales, purchases, losses };
}

export function topProducts(products: Product[], movements: Movement[], range: PeriodRange, limit = 6) {
  const byId = new Map(products.map((product) => [product.id, product]));
  const revenue = new Map<string, number>();
  const units = new Map<string, number>();
  for (const movement of movements) {
    if (movement.type !== 'SALE' || !inPeriod(movement, range)) continue;
    revenue.set(movement.productId, (revenue.get(movement.productId) ?? 0) + movement.qty * movement.unitPrice);
    units.set(movement.productId, (units.get(movement.productId) ?? 0) + movement.qty);
  }
  return Array.from(revenue.entries())
    .map(([id, value]) => ({
      product: byId.get(id),
      revenue: value,
      units: units.get(id) ?? 0,
    }))
    .filter((item) => Boolean(item.product))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);
}
