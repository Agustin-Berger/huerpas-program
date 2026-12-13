import test from 'node:test'
import assert from 'node:assert/strict'
import { previewCatalog } from '../src/utils/catalog.js'
import { orderEstimate, orderEstimateLabel } from '../src/utils/orderEstimate.js'
import { createOrdersPdf } from '../src/utils/generateOrdersPdf.js'
import { readCatalog } from '../src/database/catalog.js'

const products = [
  { id: 'a', codigo: '001', descripcion: 'Maceta', precioUnitarioCentavos: 1000000 },
  { id: 'b', codigo: '002', descripcion: 'Plato', precioUnitarioCentavos: 500000 },
]
const items = [
  { productId: 'a', codigo: '001', cantidad: 1, aclaracion: 'Rojo' },
  { productId: 'a', codigo: '001', cantidad: 1, aclaracion: 'Azul' },
  { productId: 'b', codigo: '002', cantidad: 3 },
]

test('estimate sums separate lines, follows quantity edits and deletion, and formats Argentine currency', () => {
  assert.equal(orderEstimate(items, products).cents, 3500000)
  assert.match(orderEstimateLabel(orderEstimate(items, products)), /35\.000/)
  assert.equal(orderEstimate([...items.slice(0, 2), { ...items[2], cantidad: 2 }], products).cents, 3000000)
  assert.equal(orderEstimate(items.slice(0, 2), products).cents, 2000000)
  assert.equal(orderEstimate([], products).cents, null)
})

test('absent, invalid and ambiguous prices stay unknown, and legacy lines fall back to unique codes', () => {
  assert.deepEqual(orderEstimate(items, products.slice(0, 1)), { cents: 2000000, partial: true })
  assert.match(orderEstimateLabel(orderEstimate(items, products.slice(0, 1))), /parcial/)
  assert.equal(orderEstimate(items, [{ ...products[0], precioUnitarioCentavos: '100' }]).cents, null)
  const legacy = [{ codigo: '001', cantidad: 1 }]
  assert.equal(orderEstimate(legacy, products).cents, 1000000)
  assert.equal(orderEstimate(legacy, [...products, { ...products[0], id: 'dup', precioUnitarioCentavos: 1 }]).cents, null)
})

test('old drafts resolve a price saved on another record with the same code', () => {
  const old = { id: 'old', codigo: '001', descripcion: 'Maceta' }
  const catalog = [old, ...products]
  const draft = [{ productId: old.id, codigo: '001', cantidad: 2 }, { productId: 'b', codigo: '002', cantidad: 3 }]
  const verified = catalog.map((item) => item.id === 'a' ? { ...item, precioUnitarioCentavos: 150000 }
    : item.id === 'b' ? { ...item, precioUnitarioCentavos: 200000 } : item)
  assert.equal(orderEstimate(draft, verified).cents, 900000)
  const edited = { ...draft[0], cantidad: 4 }
  assert.equal(orderEstimate([edited, draft[1]], verified).cents, 1200000)
  assert.equal(orderEstimate([edited], verified).cents, 600000)
  assert.equal(orderEstimate([{ ...draft[0], productId: 'b' }], verified).cents, 300000)
  assert.equal(orderEstimate([edited], [...verified, { ...old, id: 'conflict', precioUnitarioCentavos: 140000 }]).cents, null)
})

test('old catalog imports preserve known prices, and price updates match by code without changing IDs', () => {
  const previous = [{ ...products[0], extra: true }]
  const old = previewCatalog(previous, [{ codigo: '001', descripcion: 'Nueva' }]).changes[0]
  assert.equal(old.precioUnitarioCentavos, 1000000)
  const updated = previewCatalog([old], [{ codigo: '001', precioUnitarioCentavos: 12345 }]).changes[0]
  assert.deepEqual(updated, { ...old, precioUnitarioCentavos: 12345 })
  assert.equal(previewCatalog([old], [{ codigo: '001', precioUnitarioCentavos: -1 }]).changes[0].precioUnitarioCentavos, null)
  assert.equal(previewCatalog([updated], [{ codigo: '001', precioUnitarioCentavos: 12345 }]).changes.length, 0)
})

test('order PDF leaves catalog prices and totals out', () => {
  const order = {
    fecha: '2026-12-03', clienteNombre: 'Cliente',
    productos: [{ ...products[0], cantidad: 2 }], totalEstimadoCentavos: 2000000,
  }
  const pdf = createOrdersPdf([order]).output()
  assert.ok(pdf.includes('Maceta'))
  assert.doesNotMatch(pdf, /Total estimado|10\.000|20\.000/)
})

test('native catalog JSON prices in pesos update by code and already imported prices work', async () => {
  const legacy = { id: 'local-12', codigo: '12', descripcion: 'Hormix', precio: 3568.68 }
  const file = new Blob([JSON.stringify({
    version: 2, data: { productos: [{ ...legacy, id: 'remote-12' }], pedidos: [{ id: 'ignore' }] },
  })])
  const rows = await readCatalog(file)
  const line = { productId: legacy.id, codigo: legacy.codigo, cantidad: 2 }
  assert.equal(orderEstimate([line], [legacy]).cents, 713736)
  const result = previewCatalog([legacy], rows)
  assert.deepEqual(result.conflicts, [])
  const [updated] = result.changes
  assert.equal(updated.id, legacy.id)
  assert.equal(updated.precioUnitarioCentavos, 356868)
  assert.equal(previewCatalog([updated], rows).changes.length, 0)
  assert.equal(previewCatalog([updated], [{ codigo: '12', precio: null }]).changes.length, 0)
  assert.equal(previewCatalog([], [{ ...legacy, precio: 1.005 }]).changes[0].precioUnitarioCentavos, null)
  assert.equal(orderEstimate([line], [{ ...legacy, precioUnitarioCentavos: null }]).cents, null)
  assert.equal(orderEstimate([line], [{ ...legacy, precioUnitarioCentavos: 123 }]).cents, 246)
})
