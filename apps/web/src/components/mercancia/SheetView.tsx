'use client';

import React, { useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import { Button, Card } from '@/components/ui';
import { uid, type Product } from '@/lib/mercancia';
import { cx } from '@/lib/utils';

type Column = { key: keyof Product; label: string; type: 'text' | 'number'; width: number };

const COLUMNS: Column[] = [
  { key: 'sku', label: 'SKU', type: 'text', width: 150 },
  { key: 'name', label: 'Producto', type: 'text', width: 220 },
  { key: 'category', label: 'Categoría', type: 'text', width: 170 },
  { key: 'brand', label: 'Marca', type: 'text', width: 130 },
  { key: 'supplier', label: 'Proveedor', type: 'text', width: 180 },
  { key: 'stock', label: 'Stock', type: 'number', width: 90 },
  { key: 'minStock', label: 'Mínimo', type: 'number', width: 90 },
  { key: 'cost', label: 'Costo', type: 'number', width: 110 },
  { key: 'price', label: 'Precio', type: 'number', width: 110 },
  { key: 'leadTimeDays', label: 'Días abast.', type: 'number', width: 110 },
  { key: 'location', label: 'Ubicación', type: 'text', width: 110 },
];

const cellClass =
  'h-9 w-full rounded border border-transparent bg-transparent px-2 text-[12px] text-ink outline-none transition-colors hover:border-line focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary/15';

const LETTERS = 'ABCDEFGHIJK'.split('');

interface Props {
  products: Product[];
  onChange: (products: Product[]) => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onTemplate: () => void;
  onClear: () => void;
  busy?: boolean;
}

export function SheetView({ products, onChange, onExport, onImport, onTemplate, onClear, busy }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState<{ row: number; col: number }>({ row: 0, col: 0 });

  const setCell = (rowIndex: number, key: keyof Product, value: string) => {
    onChange(products.map((product, index) => {
      if (index !== rowIndex) return product;
      const column = COLUMNS.find((item) => item.key === key);
      const next = column?.type === 'number'
        ? Math.max(0, Number(value.replace(/[^0-9.-]/g, '')) || 0)
        : value;
      return { ...product, [key]: next };
    }));
  };

  const addRow = () => {
    const row: Product = {
      id: uid('prod'),
      sku: `US-NEW-${String(products.length + 1).padStart(3, '0')}`,
      name: 'Nuevo producto',
      category: 'Electrónica',
      brand: '',
      supplier: '',
      stock: 0,
      minStock: 5,
      cost: 0,
      price: 0,
      leadTimeDays: 15,
      location: '',
    };
    onChange([...products, row]);
    setActive({ row: products.length, col: 1 });
  };

  const duplicateRow = (rowIndex: number) => {
    const source = products[rowIndex];
    const copy = { ...source, id: uid('prod'), sku: `${source.sku}-C`, name: `${source.name} (copia)` };
    const next = [...products];
    next.splice(rowIndex + 1, 0, copy);
    onChange(next);
  };

  const removeRow = (rowIndex: number) => onChange(products.filter((_, index) => index !== rowIndex));

  /** Permite pegar directamente desde Excel: el portapapeles llega como filas separadas por salto de línea y columnas por tabulador. */
  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const text = event.clipboardData.getData('text/plain');
    if (!text.includes('\t') && !text.includes('\n')) return;
    event.preventDefault();
    const rows = text.replace(/\r/g, '').split('\n').filter((row) => row.trim().length > 0);
    const values = rows.map((row) => row.split('\t'));
    const next = [...products];
    values.forEach((rowValues, rowOffset) => {
      const rowIndex = active.row + rowOffset;
      while (next.length <= rowIndex) {
        next.push({
          id: uid('prod'), sku: '', name: '', category: '', brand: '', supplier: '',
          stock: 0, minStock: 0, cost: 0, price: 0, leadTimeDays: 0, location: '',
        });
      }
      rowValues.forEach((value, colOffset) => {
        const colIndex = active.col + colOffset;
        const column = COLUMNS[colIndex];
        if (!column) return;
        next[rowIndex] = {
          ...next[rowIndex],
          [column.key]: column.type === 'number'
            ? Math.max(0, Number(value.replace(/[^0-9.-]/g, '')) || 0)
            : value.trim(),
        };
      });
    });
    onChange(next);
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-ink">Hoja de cálculo de productos</h3>
            <p className="text-[11px] text-muted">
              Edita cualquier celda, agrega filas o pega datos copiados desde Excel. Los cambios se guardan automáticamente.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" icon="plus" onClick={addRow}>Agregar fila</Button>
            <Button size="sm" variant="secondary" icon="download" onClick={onExport}>Descargar Excel</Button>
            <Button size="sm" variant="secondary" icon="copy" onClick={() => fileRef.current?.click()} disabled={busy}>
              {busy ? 'Importando…' : 'Importar Excel'}
            </Button>
            <Button size="sm" variant="ghost" icon="book" onClick={onTemplate}>Plantilla</Button>
            <Button size="sm" variant="ghost" icon="trash" onClick={onClear}>Empezar de cero</Button>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onImport(file);
                event.target.value = '';
              }}
            />
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="scroll-thin overflow-x-auto" onPaste={handlePaste}>
          <table className="w-full min-w-[1280px] border-collapse text-left">
            <thead>
              <tr className="bg-raised">
                <th className="w-10 border-b border-r border-line px-2 py-2 text-center text-[10px] font-bold text-muted">#</th>
                {COLUMNS.map((column, index) => (
                  <th key={column.key} className="border-b border-r border-line px-2 py-1.5" style={{ minWidth: column.width }}>
                    <span className="block text-[9px] font-bold uppercase tracking-widest text-muted/60">{LETTERS[index]}</span>
                    <span className="block text-[11px] font-bold text-ink">{column.label}</span>
                  </th>
                ))}
                <th className="w-16 border-b border-line px-2 py-2 text-center text-[10px] font-bold text-muted">—</th>
              </tr>
            </thead>
            <tbody>
              {products.length === 0 && (
                <tr>
                  <td colSpan={COLUMNS.length + 2} className="px-4 py-14 text-center">
                    <p className="text-sm font-bold text-ink">Tu inventario está vacío</p>
                    <p className="mt-1 text-xs text-muted">Haz clic en “Agregar fila”, pega desde Excel o importa tu archivo para empezar.</p>
                  </td>
                </tr>
              )}
              {products.map((product, rowIndex) => (
                <tr key={product.id} className={cx('group', rowIndex % 2 === 1 && 'bg-raised/40')}>
                  <td className="border-b border-r border-line px-2 py-1 text-center text-[10px] font-semibold text-muted">{rowIndex + 1}</td>
                  {COLUMNS.map((column, colIndex) => (
                    <td key={column.key} className="border-b border-r border-line p-0">
                      <input
                        className={cellClass}
                        type={column.type === 'number' ? 'number' : 'text'}
                        min={column.type === 'number' ? 0 : undefined}
                        value={product[column.key]}
                        onFocus={() => setActive({ row: rowIndex, col: colIndex })}
                        onChange={(event) => setCell(rowIndex, column.key, event.target.value)}
                        aria-label={`${column.label} fila ${rowIndex + 1}`}
                      />
                    </td>
                  ))}
                  <td className="border-b border-line px-1.5 py-1 text-center">
                    <div className="flex items-center justify-center gap-0.5 opacity-40 transition-opacity group-hover:opacity-100">
                      <button onClick={() => duplicateRow(rowIndex)} title="Duplicar fila" className="rounded p-1 text-muted hover:bg-primary-soft hover:text-primary"><Icon name="copy" size={13} /></button>
                      <button onClick={() => removeRow(rowIndex)} title="Eliminar fila" className="rounded p-1 text-muted hover:bg-accent-soft hover:text-accent"><Icon name="trash" size={13} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-raised/40 px-4 py-2.5">
          <p className="text-[11px] text-muted">
            <Icon name="info" size={12} className="mr-1 inline" />
            Selecciona una celda y pega desde Excel para cargar varias filas a la vez.
          </p>
          <span className="text-[11px] font-bold text-ink">{products.length} filas</span>
        </div>
      </Card>
    </div>
  );
}
