import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatOutput } from '../utils/calculation'

async function addBengaliFont(doc) {
  try {
    const response = await fetch('/NotoSansBengali.ttf')
    if (!response.ok) return
    const bytes = new Uint8Array(await response.arrayBuffer())
    let binary = ''
    const chunkSize = 0x8000
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
    }
    const base64 = btoa(binary)
    doc.addFileToVFS('NotoSansBengali.ttf', base64)
    doc.addFont('NotoSansBengali.ttf', 'NotoSansBengali', 'normal')
    doc.addFont('NotoSansBengali.ttf', 'NotoSansBengali', 'bold')
    doc.setFont('NotoSansBengali', 'normal')
  } catch {
    // The PDF remains usable with the jsPDF built-in fonts if the font asset is unavailable.
  }
}

function addHeader(doc, title) {
  doc.setFillColor(20, 83, 45)
  doc.rect(0, 0, 210, 24, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFontSize(16)
  doc.text('Log Calculator', 14, 15)
  doc.setFontSize(9)
  doc.text(title, 196, 15, { align: 'right' })
  doc.setTextColor(30, 41, 59)
}

function addFooter(doc) {
  const pageCount = doc.getNumberOfPages()
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page)
    doc.setFontSize(8)
    doc.setTextColor(100, 116, 139)
    doc.text(`Page ${page} of ${pageCount}`, 196, 290, { align: 'right' })
  }
}

export async function exportIndividualPdf(record, sheet) {
  const doc = new jsPDF()
  await addBengaliFont(doc)
  addHeader(doc, 'Individual Sheet Report')
  doc.setFontSize(11)
  doc.text(`Dealer: ${record.dealerName}`, 14, 34)
  doc.text(`Date: ${record.date}`, 14, 41)
  doc.text(`Tree type: ${sheet.treeTypeName}`, 14, 48)

  autoTable(doc, {
    startY: 55,
    head: [['Length', 'Girth', 'Feet', 'Inches', 'Status']],
    body: sheet.logs.map((row) => [
      row.length,
      row.girth,
      row.feet,
      row.inches,
      row.isEdited ? 'EDITED' : '',
    ]),
    styles: { fontSize: 9, halign: 'center' },
    headStyles: { fillColor: [20, 83, 45] },
  })
  const y = (doc.lastAutoTable?.finalY || 55) + 10
  doc.setFont(undefined, 'bold')
  doc.text(`Total logs: ${sheet.totalLogs}`, 14, y)
  doc.text(`Total output: ${formatOutput(sheet.totalFeet, sheet.totalInches)}`, 14, y + 7)
  doc.setFont(undefined, 'normal')
  addFooter(doc)
  doc.save(`log-${record.date}-${sheet.treeTypeName}.pdf`)
}

export async function exportDailyPdf(record) {
  const doc = new jsPDF()
  await addBengaliFont(doc)
  addHeader(doc, 'Complete Daily Report')
  doc.setFontSize(11)
  doc.text(`Dealer: ${record.dealerName}`, 14, 34)
  doc.text(`Date: ${record.date}`, 14, 41)
  let y = 49

  record.sheets.forEach((sheet) => {
    if (y > 250) {
      doc.addPage()
      y = 20
    }
    doc.setFont(undefined, 'bold')
    doc.text(sheet.treeTypeName, 14, y)
    doc.setFont(undefined, 'normal')
    autoTable(doc, {
      startY: y + 4,
      head: [['Length', 'Girth', 'Feet', 'Inches', 'Status']],
      body: sheet.logs.map((row) => [
        row.length, row.girth, row.feet, row.inches, row.isEdited ? 'EDITED' : '',
      ]),
      styles: { fontSize: 8, halign: 'center' },
      headStyles: { fillColor: [20, 83, 45] },
    })
    y = (doc.lastAutoTable?.finalY || y) + 12
    doc.setFont(undefined, 'bold')
    doc.text(`Sheet total: ${sheet.totalLogs} logs / ${formatOutput(sheet.totalFeet, sheet.totalInches)}`, 14, y)
    doc.setFont(undefined, 'normal')
    y += 14
  })
  doc.setFillColor(240, 253, 244)
  doc.rect(14, y, 182, 16, 'F')
  doc.setFont(undefined, 'bold')
  doc.text(`Grand total: ${record.grandTotal.totalLogs} logs / ${formatOutput(record.grandTotal.totalFeet, record.grandTotal.totalInches)}`, 18, y + 10)
  doc.setFont(undefined, 'normal')
  addFooter(doc)
  doc.save(`daily-report-${record.dealerName}-${record.date}.pdf`)
}

