export function formatRupiah(n) {
  const v = Math.round(Number(n) || 0)
  return (v < 0 ? '-Rp ' : 'Rp ') + Math.abs(v).toLocaleString('id-ID')
}

export function formatNumber(n) {
  return Math.round(Number(n) || 0).toLocaleString('id-ID')
}

export function formatNumberInput(val, { allowNegative = false } = {}) {
  if (val === null || val === undefined || val === '') return ''
  const str = String(val).trim()
  const neg = allowNegative && str.startsWith('-')
  const digits = str.replace(/\D/g, '')
  if (!digits) return neg ? '-' : ''
  const formatted = Number(digits).toLocaleString('id-ID')
  return neg ? `-${formatted}` : formatted
}

export function toInt(n) {
  if (typeof n === 'number') return Number.isFinite(n) ? Math.round(n) : 0
  const str = String(n || '').trim()
  if (!str) return 0
  const neg = str.startsWith('-')
  const digits = str.replace(/\D/g, '')
  if (!digits) return 0
  const v = Math.round(Number(neg ? `-${digits}` : digits))
  return Number.isFinite(v) ? v : 0
}
