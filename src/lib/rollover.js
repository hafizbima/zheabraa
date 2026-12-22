import { uid, slugify } from './id.js'
import { goalSaved, isSavingCategory, savingsNeedsReview } from './calc.js'

const key = c => c?.key || slugify(c?.name || '')

export function rolloverCategories(month, options = null) {
  const old = month?.categories || []
  const txs = month?.transactions || []
  const template = options?.categories?.length ? options.categories : null
  const copyBudgets = options?.copyBudgets !== false
  if (old.some(savingsNeedsReview)) throw new Error('Klasifikasi saldo tabungan lama perlu ditinjau sebelum membuat bulan baru.')
  const carriedSavings = (c) => {
    if (!isSavingCategory(c)) return { savedAmount: 0, virtualSavedAmount: 0 }
    const savedAmount = goalSaved(c, txs).saved
    return { savedAmount, virtualSavedAmount: (c.virtualSavedAmount || 0) + savedAmount - (c.savedAmount || 0) }
  }
  const cats = (template || old).map((c, order) => {
    const previous = template ? old.find(o => key(o) === key(c)) : c
    return { ...c, id: uid(), key: c.key || slugify(c.name), order,
      budgetAmount: copyBudgets ? c.budgetAmount || 0 : 0,
      goalAmount: c.goalAmount || previous?.goalAmount || 0,
      goalDeadline: c.goalDeadline || previous?.goalDeadline || '',
      ...carriedSavings(previous),
      walletId: previous?.walletId || c.walletId || null,
      pocketType: previous?.pocketType || c.pocketType || null,
    }
  })
  if (template) for (const c of old) {
    if (isSavingCategory(c) && !cats.some(target => key(target) === key(c))) cats.push({ ...c, id: uid(), ...carriedSavings(c), budgetAmount: 0, order: cats.length })
  }
  return cats
}
