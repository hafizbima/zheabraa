import { daysRemainingInMonth, freeLeft, isGoalDeposit, isGoalWithdraw, isRecurringBillPaid } from './calc.js'
import { monthIdOf } from './dates.js'
import { recurringTransactions } from './recurring.js'

const ordinaryExpense = (t) => t.type === 'expense' && !isGoalDeposit(t) && !isGoalWithdraw(t)

export function financeOutlook(months, templates, wallets, now = new Date()) {
  const id = monthIdOf(now)
  const month = months[id]
  if (!month) return null
  const today = now.getDate()
  const date = `${id}-${String(today).padStart(2, '0')}`
  const active = templates.filter(t => t.active !== false && !(t.skipMonths || []).includes(id))
  const bills = active.filter(t => t.type === 'bill' && !isRecurringBillPaid(month, t)).map(t => ({ ...t, day: Math.min(28, Math.max(1, t.dayOfMonth || 1)) })).sort((a,b) => a.day - b.day)
  // Estimate the month-end free pool using only free-pocket expenses and future scheduled items.
  const posted = month.transactions || []
  const freeExpenses = posted.filter(t => ordinaryExpense(t) && !t.categoryId && t.date <= date && !t.recurringTemplateId).reduce((sum,t) => sum + t.amount, 0)
  const days = daysRemainingInMonth(id, now) - 1
  const pending = recurringTransactions(month, active.filter(t => t.dayOfMonth > today), wallets, months, new Date(now.getFullYear(), now.getMonth() + 1, 0))
  const futureIncome = pending.filter(t => t.type === 'income').reduce((sum,t) => sum + t.amount, 0)
  const obligations = bills.filter(t => !t.categoryId).reduce((sum,t) => sum + t.amount, 0) + pending.filter(t => t.type === 'expense' && !t.categoryId).reduce((sum,t) => sum + t.amount, 0)
  const daily = Math.round(freeExpenses / Math.max(1,today))
  const projected = freeLeft(month) + futureIncome - obligations - daily * Math.max(0,days)

  const categoryKey = (m, t) => (m.categories || []).find(c => c.id === t.categoryId)?.key || (m.categories || []).find(c => c.id === t.categoryId)?.name || 'free'
  const prior = Object.values(months).filter(m => m.id < id).sort((a,b) => b.id.localeCompare(a.id)).slice(0,3)
  const samples = new Map()
  for (const m of prior) for (const t of m.transactions || []) if (ordinaryExpense(t)) {
    const key = categoryKey(m,t)
    const list = samples.get(key) || []
    list.push(t.amount); samples.set(key,list)
  }
  const anomalies = posted.filter(ordinaryExpense).flatMap(t => {
    const values = [...(samples.get(categoryKey(month,t)) || [])].sort((a,b) => a-b)
    if (values.length < 3) return []
    const mid = Math.floor(values.length / 2)
    const median = values.length % 2 ? values[mid] : (values[mid-1] + values[mid]) / 2
    return median > 0 && t.amount >= median * 2 ? [{ ...t, median }] : []
  }).sort((a,b) => b.amount / b.median - a.amount / a.median).slice(0,3)
  return { id, bills, daily, futureIncome, obligations, projected, anomalies }
}

export function savingMonths(target, saved, monthly) {
  const remaining = Math.max(0, target - saved)
  return remaining === 0 ? 0 : monthly > 0 ? Math.ceil(remaining / monthly) : null
}
