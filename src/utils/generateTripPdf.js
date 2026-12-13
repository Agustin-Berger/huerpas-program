import { jsPDF } from 'jspdf'
import { formatMoney, tripTotals } from './trips.js'
import { cashCount, settlement } from './tripSettlement.js'

export function createTripPdf(trip, logo) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' })
  const left = 10
  const width = 277
  const bottom = 195
  const green = '#2f6b43'
  const lineHeight = 3.6
  const rowPadding = 1.8
  const sectionHeadingHeight = 6
  const rowHeight = (lines) => lines * lineHeight + rowPadding
  const logoSize = logo ? doc.getImageProperties(logo) : null
  const logoHeight = 24
  const bodyTop = logoSize ? 27 : 24
  const logoWidth = logoSize ? logoHeight * logoSize.width / logoSize.height : 0
  const titleX = logoSize ? left + logoWidth + 4 : left
  const titleWidth = left + width - titleX
  let y = 0

  function pageHeading() {
    doc.setTextColor(green).setFont('helvetica', 'bold').setFontSize(9)
    if (logoSize) doc.addImage(logo, 'PNG', left - 4, 2, logoWidth, logoHeight, 'huerpas-logo')
    else doc.text('HUERPAS Program', left, 12)
    doc.text(trip.fecha, left + width, 12, { align: 'right' })
    doc.setTextColor(25).setFontSize(13)
    doc.text(doc.splitTextToSize('Rendición · ' + trip.destino, titleWidth)[0], titleX, 19)
    y = bodyTop
  }

  function newPage() {
    doc.addPage()
    pageHeading()
  }

  function write(text) {
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(25)
    const lines = doc.splitTextToSize(text, width)
    for (const line of lines) {
      if (y + lineHeight > bottom) newPage()
      doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(25)
      doc.text(line, left, y + 3)
      y += lineHeight
    }
  }

  function table(title, columns, rows, { tableWidth = width, tableX = left, keepTail = 0 } = {}) {
    const widths = columns.map((column) => column.width)
    const headings = columns.map((column) => column.label)

    function draw(cells, { header = false, bold = false, alternate = false } = {}) {
      const height = rowHeight(Math.max(...cells.map((lines) => lines.length)))
      doc.setFillColor(header ? green : alternate ? '#eff6f0' : '#ffffff')
      doc.rect(tableX, y, tableWidth, height, 'F')
      doc.setDrawColor('#d6e4d9').setLineWidth(0.15)
      doc.line(tableX, y + height, tableX + tableWidth, y + height)
      doc.setTextColor(header ? '#ffffff' : '#192d20').setFont('helvetica', header || bold ? 'bold' : 'normal').setFontSize(8)
      let x = tableX
      cells.forEach((lines, index) => {
        const right = columns[index].right
        for (let line = 0; line < lines.length; line++) {
          doc.text(lines[line], right ? x + widths[index] - 2 : x + 2, y + 3.7 + line * lineHeight,
            { align: right ? 'right' : 'left' })
        }
        x += widths[index]
      })
      y += height
    }

    function heading() {
      doc.setTextColor(green).setFont('helvetica', 'bold').setFontSize(10)
      doc.text(title, tableX, y + 4)
      y += sectionHeadingHeight
      draw(headings.map((value) => [value]), { header: true })
    }

    const cells = rows.map(({ values, bold }) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(8)
      return values.map((value, column) => doc.splitTextToSize(String(value ?? ''), widths[column] - 4))
    })
    const linesIn = (row) => Math.max(1, ...row.map((lines) => lines.length))
    const headerHeight = sectionHeadingHeight + rowHeight(1)
    const pageBody = bottom - bodyTop - headerHeight
    const firstHeight = rowHeight(linesIn(cells[0] ?? []))
    if (y + headerHeight + Math.min(firstHeight, pageBody) > bottom) newPage()
    heading()
    rows.forEach(({ bold }, index) => {
      const wrapped = cells[index]
      const longest = linesIn(wrapped)
      const available = () => Math.floor((bottom - y - rowPadding) / lineHeight)
      if (keepTail && index === rows.length - keepTail) {
        const tailHeight = cells.slice(index).reduce((sum, row) => sum + rowHeight(linesIn(row)), 0)
        if (y + tailHeight > bottom && tailHeight <= pageBody) { newPage(); heading() }
      }
      if (longest > available() && (rowHeight(longest) <= pageBody || available() < 1)) { newPage(); heading() }
      let start = 0
      while (start < longest) {
        const take = Math.min(available(), longest - start)
        draw(wrapped.map((lines) => lines.slice(start, start + take)), { bold, alternate: index % 2 === 0 })
        start += take
        if (start < longest) { newPage(); heading() }
      }
    })
    y += 2
  }

  pageHeading()
  const report = settlement(trip)
  const totals = tripTotals(trip)
  if (doc.splitTextToSize('Rendición · ' + trip.destino, titleWidth).length > 1) write(trip.destino)
  write(`Clientes: ${totals.clientes}   |   ${totals.bultosConDetalle ? 'Bultos numéricos' : 'Bultos'}: ${totals.bultos}   |   Facturado: ${formatMoney(totals.facturado)}   |   Total cobrado: ${formatMoney(report.paid)}`)
  if (trip.detalleCarga) write('Carga del viaje: ' + trip.detalleCarga)
  y += 3
  const amount = (value) => value ? formatMoney(value) : '—'
  const moneyColumn = (label, size) => ({ label, width: size, right: true })
  if (report.rows.length) {
    table('Detalle de cobranzas', [
      { label: 'Cliente', width: 64 }, moneyColumn('Efectivo', 35), moneyColumn('Cheques', 34),
      { label: 'N.º de cheque y detalle', width: 66 }, moneyColumn('Transferencia', 39), moneyColumn('Total abonado', 39),
    ], [
      ...report.rows.map((row) => ({ values: [
        row.name, amount(row.cash), amount(row.checkTotal),
        row.checks.map((check) => `${String(check.numero ?? '').trim() || 'Sin número'}: ${formatMoney(check.importe)}`).join('\n') || '—',
        amount(row.transfer), formatMoney(row.paid),
      ] })),
      { bold: true, values: ['Totales', ...[report.cash, report.checks].map(formatMoney), '', formatMoney(report.transfer), formatMoney(report.paid)] },
    ])
  } else {
    write('Sin cobranzas registradas.')
    y += 4
  }

  if (trip.movimientos.length) {
    table('Movimientos de caja', [
      { label: 'Fecha', width: 30 }, { label: 'Tipo', width: 36 }, { label: 'Concepto', width: 68 },
      { label: 'Medio', width: 30 }, { label: 'Observación', width: 73 }, moneyColumn('Importe', 40),
    ], trip.movimientos.map((entry) => ({ values: [
      entry.fecha, entry.tipo, entry.concepto, entry.medio || 'Sin medio informado', entry.observacion, formatMoney(entry.importe),
    ] })))
  }

  const closingPage = doc.getNumberOfPages()
  const closingTop = y
  table('Rendición a la empresa', [{ label: 'Concepto', width: 108 }, moneyColumn('Importe', 46)], [
    ['Cobranzas en efectivo', report.cash], ['Cobranzas en cheques', report.checks],
    ['Cobranzas por transferencia', report.transfer], ['Total cobrado', report.paid, true],
    ['Cobranza física (efectivo + cheques)', report.physicalCollection],
    ['Ingresos de caja (todos los medios)', report.income], ['Gastos (todos los medios)', report.expenses],
    ['Ingresos de caja en efectivo', report.cashIncome], ['Gastos pagados en efectivo', -report.cashExpenses],
    ['Efectivo a rendir', report.cashDue, true], ['Cheques a rendir', report.checks, true],
    ['Total a rendir a la empresa', report.physicalDue, true],
  ].map(([label, value, bold]) => ({ bold, values: [label, formatMoney(value)] })), { tableWidth: 154, keepTail: 3 })

  if (trip.arqueoEfectivo != null) {
    const counted = cashCount(trip.arqueoEfectivo)
    const closingEnd = y
    const sideBySide = doc.getNumberOfPages() === closingPage &&
      closingTop + sectionHeadingHeight + rowHeight(1) * (counted.length + 2) <= bottom
    if (sideBySide) y = closingTop
    table('Arqueo de efectivo', [
      { label: 'Denominación', width: 48 }, moneyColumn('Cantidad', 22), moneyColumn('Subtotal', 47),
    ], [
      ...counted.map(({ denomination, quantity, subtotal }) => ({
        values: [formatMoney(denomination * 100), quantity, formatMoney(subtotal)],
      })),
      { bold: true, values: ['Efectivo contado', '', formatMoney(counted.reduce((sum, row) => sum + row.subtotal, 0))] },
    ], { tableWidth: 117, tableX: sideBySide ? left + 160 : left })
    if (sideBySide) y = Math.max(y, closingEnd)
  }

  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page).setTextColor(50).setFont('helvetica', 'normal').setFontSize(7)
    doc.text(`Página ${page} de ${pages}`, left + width, 204, { align: 'right' })
  }
  return doc
}

export async function exportTripPdf(trip, share = false, logo) {
  const doc = createTripPdf(trip, logo)
  const filename = `Viaje_Huerpas_${trip.fecha}.pdf`
  if (share && navigator.canShare) {
    const file = new File([doc.output('blob')], filename, { type: 'application/pdf' })
    if (navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: trip.destino })
      return
    }
  }
  doc.save(filename)
}
