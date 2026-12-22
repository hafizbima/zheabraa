import { it, expect } from 'vitest'
import { recurringTransactions } from '../src/lib/recurring.js'

it('preserves an edited historical recurring entry even if its template day and amount change', () => {
  const month = { id: '2026-12', transactions: [{ id: 'recur-r-2026-12-01', amount: 25 }], categories: [] }
  expect(recurringTransactions(month, [{ id: 'r', amount: 40, dayOfMonth: 2, active: true }], [], { [month.id]: month }, new Date(2026,11,15))).toEqual([])
})

it('maps a recurring expense to the new month category key', () => {
  const month = { id: '2026-12', transactions: [], categories: [{ id: 'new', key: 'rent' }] }
  const months = { [month.id]: month, '2026-11': { categories: [{ id: 'old', key: 'rent' }] } }
  expect(recurringTransactions(month, [{ id: 'r', amount: 40, dayOfMonth: 2, categoryId: 'old' }], [], months, new Date(2026,11,15))[0]).toMatchObject({ categoryId: 'new', id: 'recur-r-2026-12', date: '2026-12-02' })
})
