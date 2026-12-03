import { normalizeCode, unitPriceCents } from './catalog.js'

const pesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 0 })

export function orderEstimate(items, products) {
  const byId = new Map()
  const byCode = new Map()
  for (const product of products) {
    byId.set(product.id, product)
    const code = normalizeCode(product.codigo)
    if (code) byCode.set(code, byCode.has(code) ? null : product)
  }
  let known = 0
  let cents = 0
  for (const item of items) {
    const product = byId.get(item.productId) ?? byCode.get(normalizeCode(item.codigo))
    const price = unitPriceCents(product?.precioUnitarioCentavos)
    const quantity = Number(item.cantidad)
    if (price === null || !Number.isSafeInteger(quantity) || quantity <= 0) continue
    const subtotal = price * quantity
    if (!Number.isSafeInteger(subtotal) || !Number.isSafeInteger(cents + subtotal)) {
      return { cents: null, partial: false }
    }
    cents += subtotal
    known++
  }
  return { cents: known ? cents : null, partial: known > 0 && known < items.length }
}

export function orderEstimateLabel({ cents, partial }) {
  if (cents === null) return 'Total estimado: no disponible'
  return `Total estimado: ${pesos.format(cents / 100)}${partial ? ' (parcial)' : ''}`
}
