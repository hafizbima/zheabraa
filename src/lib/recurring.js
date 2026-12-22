import { monthIdOf } from './dates.js'

// A posted recurring transaction is history, not a mutable copy of its template.
export function recurringTransactions(month, templates, wallets, months, now = new Date()) {
  if (!month || month.id < monthIdOf(now)) return []
  const allCats = Object.values(months).flatMap((m) => m.categories || [])
  return templates.flatMap((t) => {
    const day = Math.min(28, Math.max(1, t.dayOfMonth || 1))
    const id = `recur-${t.id}-${month.id}`
    if (t.active === false || t.type === 'bill' || !(t.amount > 0) || (t.skipMonths || []).includes(month.id) || (month.id === monthIdOf(now) && day > now.getDate())) return []
    if ((month.transactions || []).some((x) => x.recurringTemplateId === t.id || x.id === id || x.id?.startsWith(`${id}-`))) return []
    const sourceCat = allCats.find((c) => c.id === t.categoryId)
    const category = sourceCat && (month.categories || []).find((c) => c.id === sourceCat.id || (c.key || c.name) === (sourceCat.key || sourceCat.name))
    const type = ['income', 'transfer'].includes(t.type) ? t.type : 'expense'
    const walletId = t.walletId || wallets[0]?.id || null
    if (type === 'transfer' && (!walletId || !t.toWalletId || walletId === t.toWalletId)) return []
    return [{ id, date: `${month.id}-${String(day).padStart(2, '0')}`, type, amount: t.amount, categoryId: type === 'expense' ? category?.id || null : null, walletId, toWalletId: type === 'transfer' ? t.toWalletId : null, recurringTemplateId: t.id, description: t.description || 'Transaksi berulang', createdAt: now.getTime() }]
  })
}
