import { uid, slugify } from './id.js'
import { goalSaved, isSavingCategory } from './calc.js'

const key = c => c.key || c.name

export function rolloverCategories(month, options = null) {
  const old = month?.categories || []
  const txs = month?.transactions || []
  const template = options?.categories?.length ? options.categories : null
  const copyBudgets = options?.copyBudgets !== false
  const cats = (template || old).map((c, order) => {
    const previous = template ? old.find(o => key(o) === key(c)) : c
    return { ...c, id: uid(), key: c.key || slugify(c.name), order,
      budgetAmount: copyBudgets ? c.budgetAmount || 0 : 0,
      goalAmount: c.goalAmount || 0,
      savedAmount: isSavingCategory(previous) ? goalSaved(previous, txs).saved : 0,
      walletId: previous?.walletId || c.walletId || null,
      pocketType: previous?.pocketType || c.pocketType || null,
    }
  })
  if (template) for (const c of old) {
    if (isSavingCategory(c) && !cats.some(target => key(target) === key(c))) cats.push({ ...c, id: uid(), savedAmount: goalSaved(c, txs).saved, budgetAmount: 0, order: cats.length })
  }
  return cats
}
