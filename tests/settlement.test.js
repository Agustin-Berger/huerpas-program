import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cashCount, settlement } from '../src/utils/tripSettlement.js'
import { createTripPdf } from '../src/utils/generateTripPdf.js'
import { createOrdersPdf } from '../src/utils/generateOrdersPdf.js'
import { mergeOrderItems } from '../src/utils/orders.js'

const payment = (cliente, efectivo = 0, transferencia = 0, cheques = []) => ({
  cliente, efectivo: efectivo * 100, transferencia: transferencia * 100,
  cheques: cheques.map(([numero, importe]) => ({ numero, importe: importe * 100 })),
  facturado: 9950000, bultos: 1,
})
const trip = {
  destino: 'Viaje de prueba', fecha: '2026-12-03', efectivoInicial: 12300,
  filas: [
    payment('Cliente A', 85000), payment('Cliente B', 0, 0, [['003245', 120000]]),
    payment('Cliente C', 60000), payment('Cliente D', 0, 0, [['003246', 45000]]),
    payment('Cliente E', 70000), payment('cliente e', 0, 150000),
    payment('Cliente F', 0, 0, [['003247', 170000], [null, 30000]]), payment('Sin pago real'),
  ],
  movimientos: [
    { tipo: 'Ingreso de caja', medio: 'Efectivo', importe: 10000000 },
    { tipo: 'Gasto', medio: 'Efectivo', importe: 15000000 },
    { tipo: 'Gasto', medio: 'Transferencia', importe: 20000000 },
    { tipo: 'Retiro', medio: 'Efectivo', importe: 30000 },
  ],
  arqueoEfectivo: { 1000: 30, 2000: 20, 10000: 10, 20000: 2 },
}

test('settlement consolidates paying customers, excludes noncash movements and preserves negative results', () => {
  const detail = settlement(trip)
  assert.equal(detail.rows.length, 6)
  assert.equal(detail.rows.find(({ name }) => name === 'Cliente E').paid, 22000000)
  assert.equal(detail.paid, 73000000)
  assert.equal(detail.cashDue, 16500000)
  assert.equal(detail.checks, 36500000)
  assert.equal(detail.physicalDue, 53000000)
  assert.equal(settlement({ ...trip, filas: [] }).cashDue, -5000000)
  assert.equal(cashCount(trip.arqueoEfectivo).reduce((sum, row) => sum + row.subtotal, 0), 21000000)
  assert.equal(settlement({ ...trip, arqueoEfectivo: {} }).physicalDue, detail.physicalDue)
})

test('trip PDF paginates with repeated columns and includes check references and independent cash count', () => {
  const filas = [...trip.filas, ...Array.from({ length: 70 }, (_, index) => payment('Otro ' + index, 30))]
  const logo = readFileSync(new URL('../src/assets/huerpas-logo.png', import.meta.url))
  const pdf = createTripPdf({ ...trip, filas }, 'data:image/png;base64,' + logo.toString('base64'))
  const output = pdf.output()
  assert.ok(pdf.getNumberOfPages() > 2)
  for (const text of ['003245', 'Sin número', 'Arqueo de efectivo', '210.000,00', 'Otro 69']) assert.ok(output.includes(text), text)
  assert.ok(!output.includes('Sin pago real'))
  assert.ok(output.split('Total abonado').length > 2)
  assert.match(output, /\/Subtype \/Image/)
  assert.equal((output.match(/\/I0 Do/g) ?? []).length, pdf.getNumberOfPages())
  const empty = createTripPdf({ ...trip, filas: [], arqueoEfectivo: undefined }).output()
  assert.ok(empty.includes('Sin cobranzas registradas.'))
  assert.ok(!empty.includes('Arqueo de efectivo'))
})

test('a typical trip shares pages across sections and an oversized row keeps every check', () => {
  const logo = readFileSync(new URL('../src/assets/huerpas-logo.png', import.meta.url))
  const logoUrl = 'data:image/png;base64,' + logo.toString('base64')
  const typical = createTripPdf(trip, logoUrl)
  assert.ok(typical.getNumberOfPages() <= 2)
  const firstPage = typical.internal.pages[1].join('\n')
  assert.match(firstPage, /Detalle de cobranzas/)
  assert.match(firstPage, /Movimientos de caja/)
  assert.match(firstPage, /Rendici.n a la empresa/)
  const checks = Array.from({ length: 90 }, (_, index) => ['CHEQUE-' + index, 30])
  const long = createTripPdf({ ...trip, filas: [payment('Cliente largo', 0, 0, checks)] }, logoUrl)
  assert.ok(long.getNumberOfPages() >= 3)
  for (const [check] of checks) assert.equal(long.output().split(check + ':').length, 2)
})

test('distinct notes stay on distinct lines and identical notes merge without losing order PDF detail', () => {
  const product = { id: 'p', codigo: '3', descripcion: 'Maceta', cantidad: 2 }
  const choices = ['Color rojo', 'Color azul', 'Color rojo', ''].map((aclaracion) => ({ ...product, aclaracion }))
  let nextId = 0
  const lines = mergeOrderItems([], choices, null, () => ++nextId)
  assert.deepEqual(lines.map(({ cantidad, aclaracion }) => [cantidad, aclaracion]), [[4, 'Color rojo'], [2, 'Color azul'], [2, '']])
  const pdf = createOrdersPdf([{ clienteNombre: 'Cliente', fecha: '2026-12-03', productos: lines }]).output()
  assert.ok(pdf.includes('Color rojo') && pdf.includes('Color azul'))
})
