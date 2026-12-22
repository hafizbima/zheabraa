export function sanitizeCSVCell(v) {
  const s = String(v ?? '')
  // Netralkan karakter pemicu formula Excel/Calc (=, +, -, @, \t, \r)
  if (/^[=+\-@\t\r]/.test(s)) {
    return "'" + s
  }
  return s
}

function cleanHeader(value) {
  return String(value || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '')
}

export function parseCSV(text) {
  const rows = []
  let row = []
  let value = ''
  let quoted = false
  const source = String(text || '').replace(/^\uFEFF/, '')

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i]
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        value += '"'
        i += 1
      } else if (ch === '"') {
        quoted = false
      } else {
        value += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === ',') {
      row.push(value)
      value = ''
    } else if (ch === '\n') {
      row.push(value)
      if (row.some((cell) => String(cell).trim() !== '')) rows.push(row)
      row = []
      value = ''
    } else if (ch !== '\r') {
      value += ch
    }
  }
  if (quoted) throw new Error('CSV memiliki kutipan yang tidak ditutup')
  row.push(value)
  if (row.some((cell) => String(cell).trim() !== '')) rows.push(row)
  return rows
}

function columnIndex(headers, aliases) {
  const names = aliases.map(cleanHeader)
  return headers.findIndex((header) => names.includes(header))
}

function cell(row, index) {
  return index >= 0 ? String(row[index] || '').trim() : ''
}

function parseAmount(value) {
  const raw = String(value || '').trim().replace(/^Rp\s*/i, '')
  const negative = /^-/.test(raw)
  const unsigned = raw.replace(/^-/, '')
  // Whole-rupiah values only: plain integers or Indonesian thousand grouping.
  const valid = /^\d+$/.test(unsigned) || /^\d{1,3}(\.\d{3})+$/.test(unsigned)
  const amount = valid ? Number(unsigned.replace(/\./g, '')) : NaN
  return { amount: Number.isSafeInteger(amount) && amount <= 2147483647 ? amount : 0, negative }
}

function parseDate(value) {
  const raw = String(value || '').trim()
  const match = raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/)
  const iso = match ? `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}` : raw
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return ''
  const d = new Date(`${iso}T00:00:00Z`)
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : ''
}

function normalizeType(value, amount) {
  const type = String(value || '').trim().toLowerCase()
  if (type.includes('income') || type.includes('pemasukan') || type.includes('credit') || type.includes('kredit')) return 'income'
  if (type.includes('refund') || type.includes('koreksi')) return 'refund'
  if (type.includes('transfer')) return 'transfer'
  return 'expense'
}

export function parseTransactionCSV(text) {
  const rows = parseCSV(text)
  if (rows.length < 2) throw new Error('CSV tidak memiliki data transaksi')

  const headers = rows[0].map(cleanHeader)
  const dateCol = columnIndex(headers, ['tanggal', 'date', 'transactiondate', 'transdate'])
  const typeCol = columnIndex(headers, ['tipe', 'type', 'transactiontype', 'kind'])
  const categoryCol = columnIndex(headers, ['kategori', 'category', 'pocket'])
  const walletCol = columnIndex(headers, ['dompet', 'wallet', 'account', 'rekening'])
  const descriptionCol = columnIndex(headers, ['keterangan', 'description', 'deskripsi', 'merchant', 'name', 'detail'])
  const amountCol = columnIndex(headers, ['nominal', 'amount', 'jumlah', 'value', 'total'])
  const debitCol = columnIndex(headers, ['debit', 'keluar', 'withdrawal'])
  const creditCol = columnIndex(headers, ['credit', 'kredit', 'masuk', 'deposit'])

  if (dateCol < 0) throw new Error('Kolom tanggal tidak ditemukan')
  if (amountCol < 0 && debitCol < 0 && creditCol < 0) throw new Error('Kolom nominal tidak ditemukan')

  const valid = []
  const errors = []
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i]
    const date = parseDate(cell(row, dateCol))
    const rawAmount = amountCol >= 0 ? cell(row, amountCol) : ''
    const debit = debitCol >= 0 ? parseAmount(cell(row, debitCol)) : { amount: 0, negative: false }
    const credit = creditCol >= 0 ? parseAmount(cell(row, creditCol)) : { amount: 0, negative: false }
    const parsedAmount = amountCol >= 0 ? parseAmount(rawAmount) : debit.amount > 0 ? debit : credit
    const type = amountCol >= 0 ? normalizeType(cell(row, typeCol), parsedAmount) : credit.amount > 0 ? 'income' : 'expense'
    const amount = parsedAmount.amount
    if (!date || amount <= 0) {
      errors.push(`Baris ${i + 1}: tanggal atau nominal tidak valid`)
      continue
    }

    let categoryName = cell(row, categoryCol)
    if (/^(uang bebas|free money|free)$/i.test(categoryName)) categoryName = ''
    const walletValue = cell(row, walletCol)
    const [walletName, toWalletName] = walletValue.split(/\s*(?:→|->)\s*/)
    valid.push({
      date,
      type,
      amount,
      categoryName,
      walletName: walletName || '',
      toWalletName: toWalletName || '',
      description: cell(row, descriptionCol) || categoryName || 'Import CSV',
    })
  }

  return { rows: valid, errors }
}
