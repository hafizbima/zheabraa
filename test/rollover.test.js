import { it, expect } from 'vitest'
import { rolloverCategories } from '../src/lib/rollover.js'

it('creates new month category IDs and brings savings forward without mutating history', () => {
  const month = { categories: [{ id: 'old', name: 'Laptop', key: 'laptop', savedAmount: 100, virtualSavedAmount: 40, budgetAmount: 50, goalAmount: 1000, walletId: 'w1' }], transactions: [{ categoryId: 'old', type: 'expense', amount: 20 }] }
  const [next] = rolloverCategories(month)
  expect(next.id).not.toBe('old')
  expect(next).toMatchObject({ key: 'laptop', savedAmount: 130, virtualSavedAmount: 70, goalAmount: 1000, walletId: 'w1' })
  expect(month.categories[0].savedAmount).toBe(100)
  const template = rolloverCategories(month, { categories: [{ key: 'food', name: 'Food', budgetAmount: 100 }] })
  expect(template.find(c => c.key === 'laptop').savedAmount).toBe(130)
  expect(template.find(c => c.key === 'laptop').virtualSavedAmount).toBe(70)
})

it('refuses to infer the physical portion of a legacy saved balance', () => {
  expect(() => rolloverCategories({ categories: [{ id:'old',name:'Legacy',savedAmount:7000,budgetAmount:7000 }] })).toThrow(/klasifikasi/i)
})
