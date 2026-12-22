import { it, expect } from 'vitest'
import { rolloverCategories } from '../src/lib/rollover.js'

it('creates new month category IDs and brings savings forward without mutating history', () => {
  const month = { categories: [{ id: 'old', name: 'Laptop', key: 'laptop', savedAmount: 100, budgetAmount: 50, goalAmount: 1000, walletId: 'w1' }], transactions: [{ categoryId: 'old', type: 'expense', amount: 20 }] }
  const [next] = rolloverCategories(month)
  expect(next.id).not.toBe('old')
  expect(next).toMatchObject({ key: 'laptop', savedAmount: 130, goalAmount: 1000, walletId: 'w1' })
  expect(month.categories[0].savedAmount).toBe(100)
  const template = rolloverCategories(month, { categories: [{ key: 'food', name: 'Food', budgetAmount: 100 }] })
  expect(template.find(c => c.key === 'laptop').savedAmount).toBe(130)
})
