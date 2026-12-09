/** Importación y exportación de productos/movimientos en archivos .xlsx reales. */
import * as XLSX from 'xlsx';
import {
  MOVEMENT_LABEL,
  uid,
  type Movement,
  type MovementType,
  type Product,
} from './mercancia';

type Row = Record<string, unknown>;

const PRODUCT_COLUMNS: Array<{ key: keyof Product; header: string; width: number; aliases: string[] }> = [
  { key: 'sku', header: 'SKU', width: 16, aliases: ['sku', 'codigo', 'code'] },
  { key: 'name', header: 'Producto', width: 30, aliases: ['producto', 'nombre', 'name', 'descripcion'] },
  { key: 'category', header: 'Categoría', width: 22, aliases: ['categoria', 'category'] },
  { key: 'brand', header: 'Marca', width: 16, aliases: ['marca', 'brand'] },
  { key: 'supplier', header: 'Proveedor', width: 24, aliases: ['proveedor', 'supplier', 'distribuidor'] },
  { key: 'stock', header: 'Stock', width: 10, aliases: ['stock', 'existencia', 'inventario', 'cantidad'] },
  { key: 'minStock', header: 'Stock mínimo', width: 13, aliases: ['stockminimo', 'minimo', 'minstock', 'stockcritico'] },
  { key: 'cost', header: 'Costo unitario', width: 15, aliases: ['costo', 'costo unitario', 'costounitario', 'cost', 'preciocompra'] },
  { key: 'price', header: 'Precio venta', width: 15, aliases: ['precio', 'precio venta', 'precioventa', 'price', 'precioventa'] },
  { key: 'leadTimeDays', header: 'Días de abastecimiento', width: 22, aliases: ['dias', 'dias de abastecimiento', 'diasdeabastecimiento', 'leadtime', 'leadtimedays', 'plazo'] },
  { key: 'location', header: 'Ubicación', width: 12, aliases: ['ubicacion', 'location', 'pasillo'] },
];

function normalize(value: string): string {
  return String(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function findHeader(row: Row, aliases: string[]): string | undefined {
  const keys = Object.keys(row);
  for (const alias of aliases) {
    const target = normalize(alias);
    const found = keys.find((key) => normalize(key) === target);
    if (found) return found;
  }
  return undefined;
}

function numeric(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Number(String(value ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function text(value: unknown): string {
  return String(value ?? '').trim();
}

function excelDate(value: unknown, fallback = new Date()): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  if (typeof value === 'number') {
    const parts = XLSX.SSF.parse_date_code(value);
    if (parts) return new Date(Date.UTC(parts.y, parts.m - 1, parts.d, parts.H, parts.M, parts.S)).toISOString();
  }
  const parsed = new Date(String(value ?? ''));
  return Number.isNaN(parsed.getTime()) ? fallback.toISOString() : parsed.toISOString();
}

function productRows(products: Product[]): Row[] {
  return products.map((product) => ({
    SKU: product.sku,
    Producto: product.name,
    Categoría: product.category,
    Marca: product.brand,
    Proveedor: product.supplier,
    Stock: product.stock,
    'Stock mínimo': product.minStock,
    'Costo unitario': product.cost,
    'Precio venta': product.price,
    'Días de abastecimiento': product.leadTimeDays,
    Ubicación: product.location,
  }));
}

function movementRows(movements: Movement[], products: Product[]): Row[] {
  const names = new Map(products.map((product) => [product.id, product.name]));
  return movements.map((movement) => ({
    Fecha: new Date(movement.date).toLocaleString('es-MX'),
    Tipo: MOVEMENT_LABEL[movement.type],
    Producto: names.get(movement.productId) ?? movement.productId,
    Cantidad: movement.qty,
    'Costo unitario': movement.unitCost,
    'Precio unitario': movement.unitPrice,
    Total: movement.qty * (movement.type === 'SALE' ? movement.unitPrice : movement.unitCost),
    Nota: movement.note ?? '',
  }));
}

function sizeSheet(ws: XLSX.WorkSheet, widths: number[]): void {
  ws['!cols'] = widths.map((width) => ({ wch: width }));
}

export function exportMercanciaExcel(
  state: { products: Product[]; movements: Movement[] },
  summary: Array<{ indicador: string; valor: string | number }>,
  filename = `mercancia_${new Date().toISOString().slice(0, 10)}.xlsx`,
): void {
  const workbook = XLSX.utils.book_new();

  const productSheet = XLSX.utils.json_to_sheet(productRows(state.products));
  sizeSheet(productSheet, PRODUCT_COLUMNS.map((column) => column.width));
  XLSX.utils.book_append_sheet(workbook, productSheet, 'Productos');

  const movementSheet = XLSX.utils.json_to_sheet(movementRows(state.movements, state.products));
  sizeSheet(movementSheet, [20, 12, 30, 11, 15, 15, 14, 26]);
  XLSX.utils.book_append_sheet(workbook, movementSheet, 'Movimientos');

  const summarySheet = XLSX.utils.json_to_sheet(summary);
  sizeSheet(summarySheet, [28, 22]);
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Resumen');

  XLSX.writeFile(workbook, filename);
}

export function downloadExcelTemplate(): void {
  const workbook = XLSX.utils.book_new();
  const example: Product = {
    id: 'ejemplo', sku: 'US-EJ-001', name: 'Producto de ejemplo', category: 'Electrónica',
    brand: 'Marca', supplier: 'Proveedor', stock: 20, minStock: 10, cost: 100,
    price: 199, leadTimeDays: 15, location: 'A-01',
  };
  const sheet = XLSX.utils.json_to_sheet(productRows([example]));
  sizeSheet(sheet, PRODUCT_COLUMNS.map((column) => column.width));
  XLSX.utils.book_append_sheet(workbook, sheet, 'Productos');
  XLSX.writeFile(workbook, 'plantilla_productos.xlsx');
}

export interface ExcelImportResult {
  products: Product[];
  movements: Movement[];
  warnings: string[];
}

export async function parseMercanciaExcel(file: File): Promise<ExcelImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const warnings: string[] = [];

  const productSheetName = workbook.SheetNames.find((name) => normalize(name).includes('producto')) ?? workbook.SheetNames[0];
  const products: Product[] = [];
  if (productSheetName) {
    const rows = XLSX.utils.sheet_to_json<Row>(workbook.Sheets[productSheetName], { defval: '' });
    for (const row of rows) {
      const get = (key: keyof Product) => {
        const column = PRODUCT_COLUMNS.find((item) => item.key === key);
        const header = column ? findHeader(row, column.aliases) : undefined;
        return header ? row[header] : '';
      };
      const name = text(get('name'));
      if (!name) continue;
      products.push({
        id: uid('prod'),
        sku: text(get('sku')) || `US-${String(products.length + 1).padStart(3, '0')}`,
        name,
        category: text(get('category')) || 'Sin categoría',
        brand: text(get('brand')),
        supplier: text(get('supplier')),
        stock: Math.max(0, Math.round(numeric(get('stock')))),
        minStock: Math.max(0, Math.round(numeric(get('minStock')))),
        cost: Math.max(0, numeric(get('cost'))),
        price: Math.max(0, numeric(get('price'))),
        leadTimeDays: Math.max(0, Math.round(numeric(get('leadTimeDays')))),
        location: text(get('location')),
      });
    }
  }
  if (products.length === 0) warnings.push('No se encontraron productos válidos en la hoja "Productos".');

  const movements: Movement[] = [];
  const movementSheetName = workbook.SheetNames.find((name) => normalize(name).includes('movimiento'));
  if (movementSheetName) {
    const rows = XLSX.utils.sheet_to_json<Row>(workbook.Sheets[movementSheetName], { defval: '' });
    const pick = (row: Row, aliases: string[]): unknown => {
      const header = findHeader(row, aliases);
      return header ? row[header] : undefined;
    };
    for (const row of rows) {
      const typeLabel = normalize(text(pick(row, ['tipo', 'type'])));
      let type: MovementType = 'SALE';
      if (typeLabel.startsWith('comp')) type = 'PURCHASE';
      else if (typeLabel.startsWith('pérd') || typeLabel.startsWith('perd') || typeLabel.startsWith('merm')) type = 'LOSS';
      const productName = text(pick(row, ['producto', 'product', 'nombre']));
      const matched = products.find((product) => normalize(product.name) === normalize(productName));
      const qty = Math.max(0, Math.round(numeric(pick(row, ['cantidad', 'qty', 'unidades']))));
      if (!matched || qty <= 0) continue;
      movements.push({
        id: uid('mov'),
        type,
        productId: matched.id,
        qty,
        unitCost: Math.max(0, numeric(pick(row, ['costo unitario', 'costounitario', 'costo']) || matched.cost)),
        unitPrice: Math.max(0, numeric(pick(row, ['precio unitario', 'preciounitario', 'precio']) || matched.price)),
        date: excelDate(pick(row, ['fecha', 'date'])),
        note: text(pick(row, ['nota', 'note'])),
      });
    }
    if (movements.length > 0) warnings.push(`Se importaron ${movements.length} movimientos de la hoja "Movimientos".`);
  }

  return { products, movements, warnings };
}
