import { cashCount } from '../utils/tripSettlement'
import { formatMoney } from '../utils/trips'

export default function TripCashCount({ counts, onChange }) {
  const rows = cashCount(counts)
  return <>
    <table className="cash-count-table">
      <thead><tr><th>Billete</th><th>Cantidad</th><th>Subtotal</th></tr></thead>
      <tbody>{rows.map(({ denomination, quantity, subtotal }) => <tr key={denomination}>
        <th scope="row">{formatMoney(denomination * 100)}</th>
        <td><input type="text" inputMode="numeric" aria-label={`Billetes de ${denomination} pesos`}
          value={counts[denomination] ?? quantity} onChange={({ target }) => {
            if (/^\d*$/.test(target.value) && Number.isSafeInteger(Number(target.value) * denomination * 100)) {
              onChange(denomination, target.value)
            }
          }} /></td>
        <td>{formatMoney(subtotal)}</td>
      </tr>)}</tbody>
    </table>
    <p aria-live="polite"><strong>Efectivo contado {formatMoney(rows.reduce((sum, row) => sum + row.subtotal, 0))}</strong></p>
  </>
}
