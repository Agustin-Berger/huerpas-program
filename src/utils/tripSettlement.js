import { normalizeText } from './catalog.js'

export const billDenominations = [100, 200, 500, 1000, 2000, 10000, 20000]

export function cashCount(count = {}) {
  return billDenominations.map((denomination) => {
    const quantity = Number(count[denomination] ?? 0)
    return { denomination, quantity, subtotal: denomination * 100 * quantity }
  })
}

export function settlement(trip) {
  const customers = new Map()
  for (const row of trip.filas) {
    const checks = (row.cheques ?? []).filter(({ importe }) => importe > 0)
    const cash = row.efectivo > 0 ? row.efectivo : 0
    const transfer = row.transferencia > 0 ? row.transferencia : 0
    if (!cash && !transfer && !checks.length) continue
    const key = row.clienteId != null ? JSON.stringify(['id', row.clienteId])
      : JSON.stringify(['nombre', normalizeText(row.cliente).replace(/\s+/g, ' '), normalizeText(row.localidad)])
    const detail = customers.get(key) ?? { name: row.cliente, cash: 0, transfer: 0, checks: [] }
    detail.cash += cash
    detail.transfer += transfer
    detail.checks.push(...checks)
    customers.set(key, detail)
  }
  const rows = [...customers.values()].map((row) => {
    const checkTotal = row.checks.reduce((total, check) => total + check.importe, 0)
    return { ...row, checkTotal, paid: row.cash + row.transfer + checkTotal }
  })
  const totals = { cash: 0, checks: 0, transfer: 0, paid: 0, cashIncome: 0, cashExpenses: 0, income: 0, expenses: 0 }
  for (const row of rows) {
    totals.cash += row.cash
    totals.checks += row.checkTotal
    totals.transfer += row.transfer
    totals.paid += row.paid
  }
  for (const movement of trip.movimientos) {
    if (movement.tipo === 'Ingreso de caja') {
      totals.income += movement.importe
      if (movement.medio === 'Efectivo') totals.cashIncome += movement.importe
    } else if (movement.tipo === 'Gasto') {
      totals.expenses += movement.importe
      if (movement.medio === 'Efectivo') totals.cashExpenses += movement.importe
    }
  }
  const cashDue = totals.cash + totals.cashIncome - totals.cashExpenses
  return { rows, ...totals, cashDue, physicalCollection: totals.cash + totals.checks, physicalDue: cashDue + totals.checks }
}
