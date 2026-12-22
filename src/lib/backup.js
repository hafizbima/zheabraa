import backend from '../store/backend.js'

export function exportBackup({ wallets, months, templates, budgetTemplates }) {
  const data = { version: 1, exportedAt: Date.now(), wallets, months, templates, budgetTemplates: budgetTemplates || [] }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `zheabraa-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export async function importBackup(file, uid) {
  let data
  try {
    data = JSON.parse(await file.text())
  } catch {
    throw new Error('File backup tidak valid')
  }
  validateBackup(data)
  await backend.restoreAll(uid, data)
}

export function validateBackup(data) {
  const fail = () => { throw new Error('File backup tidak valid') }
  const validId = (x) => typeof x === 'string' && x.length > 0
  const money = (x) => Number.isInteger(x) && x >= -2147483648 && x <= 2147483647
  const array = (x) => Array.isArray(x)
  if (!data || data.version !== 1 || !array(data.wallets) || !data.months || typeof data.months !== 'object' || array(data.months)) fail()
  if (![data.templates || [], data.budgetTemplates || []].every(array)) fail()
  if (data.wallets.some(w => !w || !validId(w.id) || !validId(w.name) || !money(w.openingBalance ?? 0))) fail()
  for (const [id, m] of Object.entries(data.months)) {
    if (!m || !/^\d{4}-(0[1-9]|1[0-2])$/.test(id) || !money(m.carryOver ?? 0) || !array(m.categories || []) || !array(m.transactions || [])) fail()
    if ((m.categories || []).some(c => !c || !validId(c.id) || !validId(c.name) || ![c.budgetAmount ?? 0, c.savedAmount ?? 0, c.goalAmount ?? 0].every(x => money(x) && x >= 0))) fail()
    if ((m.categories || []).some(c => c.virtualSavedAmount != null && (!money(c.virtualSavedAmount) || c.virtualSavedAmount < 0 || c.virtualSavedAmount > (c.savedAmount || 0)))) fail()
    for (const t of m.transactions || []) {
      if (!t || !validId(t.id) || !money(t.amount) || t.amount < 0 || !['expense','income','refund','transfer'].includes(t.type) || typeof t.date !== 'string' || t.date.slice(0,7) !== id) fail()
      const date = new Date(t.date + 'T00:00:00Z')
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== t.date) fail()
      if (t.type === 'transfer' && (!t.walletId || !t.toWalletId || t.walletId === t.toWalletId)) fail()
      if (t.fromSavedAmount != null && (t.goalType !== 'withdraw' || !money(t.fromSavedAmount) || t.fromSavedAmount < 0 || t.fromSavedAmount > t.amount)) fail()
      if (t.fromVirtualSavedAmount != null && (t.goalType !== 'withdraw' || !money(t.fromVirtualSavedAmount) || t.fromVirtualSavedAmount < 0 || !money(t.fromSavedAmount) || t.fromSavedAmount < 0 || t.fromSavedAmount + t.fromVirtualSavedAmount > t.amount)) fail()
    }
  }
  if ((data.templates || []).some(t => {
    if (!t || !validId(t.id) || !money(t.amount) || t.amount <= 0) return true
    if (t.dayOfMonth !== undefined && (!Number.isInteger(t.dayOfMonth) || t.dayOfMonth < 1 || t.dayOfMonth > 31)) return true
    if (t.type !== undefined && !['expense', 'income', 'bill', 'transfer'].includes(t.type)) return true
    return false
  })) fail()
  if ((data.budgetTemplates || []).some(t => !t || !validId(t.id) || !validId(t.name) || !array(t.categories))) fail()
}
