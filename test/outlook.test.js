import { expect, it } from 'vitest'
import { financeOutlook, savingMonths } from '../src/lib/outlook.js'

it('projects the free balance and excludes paid bills and internal savings', () => {
  const now = new Date(2026, 11, 20)
  const month = { id: '2026-12', carryOver: 0, categories: [], transactions: [
    { id: 'salary', date: '2026-12-01', type: 'income', amount: 1000000 },
    { id: 'spend', date: '2026-12-10', type: 'expense', amount: 200000 },
    { id: 'saving', date: '2026-12-15', type: 'expense', amount: 100000, goalType: 'deposit' },
    { id: 'paid', date: '2026-12-15', type: 'expense', amount: 100000, recurringTemplateId: 'paid' },
  ] }
  const result = financeOutlook({ [month.id]: month }, [
    { id: 'paid', type: 'bill', amount: 100000, dayOfMonth: 15 },
    { id: 'unpaid', type: 'bill', amount: 50000, dayOfMonth: 25 },
  ], [], now)
  expect(result.bills.map(b => b.id)).toEqual(['unpaid'])
  expect(result.daily).toBe(10000)
  expect(result.projected).toBe(440000)
  expect(savingMonths(1000000, 250000, 200000)).toBe(4)
  expect(savingMonths(1000000, 250000, 0)).toBeNull()
})
