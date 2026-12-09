/** Genera la plantilla de Excel para cargar productos al dashboard de mercancía. */
const path = require('path');
const XLSX = require(path.join(__dirname, '..', 'apps', 'web', 'node_modules', 'xlsx'));

const headers = [
  'SKU',
  'Producto',
  'Categoría',
  'Marca',
  'Proveedor',
  'Stock',
  'Stock mínimo',
  'Costo unitario',
  'Precio venta',
  'Días de abastecimiento',
  'Ubicación',
];

const example = [
  'US-EJ-001', 'Producto de ejemplo', 'Electrónica', 'Marca', 'Proveedor',
  20, 10, 100, 199, 15, 'A-01',
];

const movementHeaders = [
  'Fecha', 'Tipo', 'Producto', 'Cantidad', 'Costo unitario', 'Precio unitario', 'Total', 'Nota',
];

const instructions = [
  ['PLANTILLA DE MERCANCÍA'],
  [],
  ['Cómo usarla'],
  ['1. Llena la hoja "Productos" con tu mercancía. Una fila = un producto.'],
  ['2. No cambies los nombres de las columnas: el dashboard los reconoce automáticamente.'],
  ['3. "Stock" y "Stock mínimo" son números enteros; "Costo unitario" y "Precio venta" van en MXN.'],
  ['4. "Días de abastecimiento" es el plazo en días que tarda tu proveedor en entregar.'],
  ['5. La hoja "Ejemplo" muestra una fila lista para copiar. Bórrala cuando termines.'],
  ['6. Guarda el archivo y en el dashboard ve a Hoja de Excel → Importar Excel.'],
  [],
  ['Opcional: hoja "Movimientos"'],
  ['Si quieres importar ventas/compras/pérdidas, llena esa hoja con el nombre exacto del producto.'],
  ['Tipo aceptado: Venta, Compra, Pérdida. Fecha en formato dd/mm/aaaa.'],
  [],
  ['Nota'],
  ['Los productos con el mismo SKU que ya existan se actualizan; los nuevos se agregan.'],
];

const wb = XLSX.utils.book_new();

const productSheet = XLSX.utils.aoa_to_sheet([headers]);
productSheet['!cols'] = [
  { wch: 16 }, { wch: 30 }, { wch: 22 }, { wch: 16 }, { wch: 24 },
  { wch: 10 }, { wch: 14 }, { wch: 16 }, { wch: 14 }, { wch: 24 }, { wch: 12 },
];
XLSX.utils.book_append_sheet(wb, productSheet, 'Productos');

const exampleSheet = XLSX.utils.aoa_to_sheet([headers, example]);
exampleSheet['!cols'] = productSheet['!cols'];
XLSX.utils.book_append_sheet(wb, exampleSheet, 'Ejemplo');

const movementSheet = XLSX.utils.aoa_to_sheet([
  movementHeaders,
  ['01/12/2026', 'Venta', 'Producto de ejemplo', 2, 100, 199, 398, 'Ejemplo - borrar'],
]);
movementSheet['!cols'] = [
  { wch: 14 }, { wch: 12 }, { wch: 30 }, { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 24 },
];
XLSX.utils.book_append_sheet(wb, movementSheet, 'Movimientos');

const instructionSheet = XLSX.utils.aoa_to_sheet(instructions);
instructionSheet['!cols'] = [{ wch: 110 }];
XLSX.utils.book_append_sheet(wb, instructionSheet, 'Instrucciones');

const output = path.join(__dirname, '..', 'plantilla_mercancia.xlsx');
XLSX.writeFile(wb, output);
console.log(`Plantilla generada: ${output}`);
