import { describe, it, expect, beforeEach } from 'vitest'
import * as local from '../src/store/backends/local.js'
import {
  allTransactions,
  carryOverAmount,
  freeLeft,
  goalSaved,
  isSavingCategory,
  monthLeftTotal,
  walletBalance,
  singleWalletBalance,
} from '../src/lib/calc.js'
import { rolloverCategories } from '../src/lib/rollover.js'
import { formatNumberInput, toInt } from '../src/lib/money.js'
import { validateBackup } from '../src/lib/backup.js'
import { recurringTransactions } from '../src/lib/recurring.js'
import { addMonths } from '../src/lib/dates.js'

function physicalSaved(cat) {
  return Math.max(0, (cat.savedAmount || 0) - (cat.virtualSavedAmount || 0))
}

function totalWealthFromWallets(wallets, months, currentMonth) {
  const txAll = allTransactions(months)
  const walSum = wallets.reduce(
    (s, w) => s + (wallets.length === 1 ? singleWalletBalance(w, months) : walletBalance(w, txAll)),
    0,
  )
  const physSum = (currentMonth.categories || [])
    .filter(isSavingCategory)
    .reduce((s, c) => s + physicalSaved(c), 0)
  return walSum + physSum
}

// Deterministic Mulberry32 PRNG so property-based tests are 100% reproducible.
function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('Section 7 PENDING scenario: carried virtual savings withdrawal across rollover', () => {
  beforeEach(() => {
    local.reset()
  })

  it('reproduces Dec 2026 -> Jan 2027 rollover and executes mixed withdrawal with exact wealth conservation', async () => {
    const uid = 'qa-rollover@example.invalid'
    await local.signIn(uid, '123456')

    const decId = '2026-12'
    const janId = '2027-01'
    const walletId = 'w-qa'

    await local.restoreAll(uid, {
      wallets: [{ id: walletId, name: 'BCA QA', color: '#0ea5e9', openingBalance: 0, order: 0 }],
      months: {
        [decId]: {
          id: decId,
          label: 'Desember 2026',
          carryOver: 0,
          carryOverWalletId: walletId,
          carryOvers: [],
          incomes: [],
          note: '',
          createdAt: 1,
          categories: [
            {
              id: 'cat-transport-dec',
              name: 'Transport',
              key: 'transport',
              budgetAmount: 15000,
              goalAmount: 0,
              savedAmount: 0,
              virtualSavedAmount: 0,
              color: '#0d9488',
              order: 0,
            },
            {
              id: 'cat-saving-dec',
              name: 'Savings',
              key: 'savings',
              budgetAmount: 7000,
              goalAmount: 50000,
              savedAmount: 0,
              virtualSavedAmount: 0,
              walletId,
              pocketType: 'saving',
              color: '#6366f1',
              order: 1,
            },
          ],
          transactions: [
            { id: 'tx-inc', date: '2026-12-01', type: 'income', amount: 100000, categoryId: null, walletId, description: 'QA Income', createdAt: 1 },
            { id: 'tx-tr-exp', date: '2026-12-05', type: 'expense', amount: 3000, categoryId: 'cat-transport-dec', walletId, description: 'Bus', createdAt: 2 },
          ],
        },
      },
      templates: [],
      budgetTemplates: [],
    })

    // Physical savings deposit Rp 2,000
    await local.saveGoalTransaction(uid, decId, {
      id: 'tx-dep',
      date: '2026-12-06',
      type: 'expense',
      goalType: 'deposit',
      amount: 2000,
      categoryId: 'cat-saving-dec',
      walletId,
      description: 'Menabung ke Savings',
      createdAt: 3,
    })

    const decData = await local.loadAll(uid)
    const dec = decData.months[decId]
    const decSaving = dec.categories.find((c) => c.id === 'cat-saving-dec')
    expect(walletBalance(decData.wallets[0], allTransactions(decData.months))).toBe(95000)
    expect(physicalSaved(decSaving)).toBe(2000)
    expect(goalSaved(decSaving, dec.transactions).saved).toBe(9000)
    expect(freeLeft(dec)).toBe(76000)
    expect(carryOverAmount(dec)).toBe(88000)
    expect(monthLeftTotal(dec)).toBe(97000)
    expect(totalWealthFromWallets(decData.wallets, decData.months, dec)).toBe(97000)

    // Rollover to January 2027
    const janCats = rolloverCategories(dec)
    await local.createNextMonth(uid, janId, carryOverAmount(dec), janCats, walletId, [{ walletId, amount: carryOverAmount(dec) }])

    const janBefore = await local.loadAll(uid)
    const jan = janBefore.months[janId]
    const janSavingBefore = jan.categories.find((c) => c.key === 'savings')
    expect(jan.carryOver).toBe(88000)
    expect(physicalSaved(janSavingBefore)).toBe(2000)
    expect(janSavingBefore.savedAmount).toBe(9000)
    expect(janSavingBefore.virtualSavedAmount).toBe(7000)
    expect(janSavingBefore.budgetAmount).toBe(7000)
    expect(goalSaved(janSavingBefore, jan.transactions).saved).toBe(16000)
    expect(freeLeft(jan)).toBe(66000)
    expect(monthLeftTotal(jan)).toBe(97000)
    expect(totalWealthFromWallets(janBefore.wallets, janBefore.months, jan)).toBe(97000)

    // Execute Rp 9,000 mixed withdrawal (Rp 2,000 physical + Rp 7,000 carried virtual)
    await local.saveGoalTransaction(uid, janId, {
      id: 'tx-wdr-9k',
      date: '2027-01-10',
      type: 'expense',
      goalType: 'withdraw',
      amount: 9000,
      categoryId: janSavingBefore.id,
      walletId,
      description: 'Pakai tabungan Savings',
      createdAt: 10,
    })

    const janAfter = await local.loadAll(uid)
    const janM = janAfter.months[janId]
    const wdrTx = janM.transactions.find((t) => t.id === 'tx-wdr-9k')
    const janSavingAfter = janM.categories.find((c) => c.key === 'savings')

    expect(wdrTx).toMatchObject({ fromSavedAmount: 2000, fromVirtualSavedAmount: 7000 })
    expect(walletBalance(janAfter.wallets[0], allTransactions(janAfter.months))).toBe(97000)
    expect(physicalSaved(janSavingAfter)).toBe(0)
    expect(janSavingAfter.virtualSavedAmount).toBe(0)
    expect(janSavingAfter.budgetAmount).toBe(7000)
    expect(goalSaved(janSavingAfter, janM.transactions).saved).toBe(7000)
    expect(freeLeft(janM)).toBe(75000)
    expect(monthLeftTotal(janM)).toBe(97000)
    expect(totalWealthFromWallets(janAfter.wallets, janAfter.months, janM)).toBe(97000)

    // Additional Rp 3,000 withdrawal from current-month virtual budget (0 cash credited!)
    await local.saveGoalTransaction(uid, janId, {
      id: 'tx-wdr-3k',
      date: '2027-01-12',
      type: 'expense',
      goalType: 'withdraw',
      amount: 3000,
      categoryId: janSavingAfter.id,
      walletId,
      description: 'Pakai tabungan Savings',
      createdAt: 11,
    })

    const janFinal = await local.loadAll(uid)
    const janFM = janFinal.months[janId]
    const wdr3k = janFM.transactions.find((t) => t.id === 'tx-wdr-3k')
    const janSavingFinal = janFM.categories.find((c) => c.key === 'savings')

    expect(wdr3k).toMatchObject({ fromSavedAmount: 0, fromVirtualSavedAmount: 0 })
    expect(walletBalance(janFinal.wallets[0], allTransactions(janFinal.months))).toBe(97000)
    expect(janSavingFinal.budgetAmount).toBe(4000)
    expect(goalSaved(janSavingFinal, janFM.transactions).saved).toBe(4000)
    expect(freeLeft(janFM)).toBe(78000)
    expect(monthLeftTotal(janFM)).toBe(97000)
    expect(totalWealthFromWallets(janFinal.wallets, janFinal.months, janFM)).toBe(97000)
  })
})

describe('Property-based accounting conservation across randomized sequences', () => {
  beforeEach(() => {
    local.reset()
  })

  it('preserves monthLeftTotal === sum(wallets) + sum(physicalSavings) across 60 seeded multi-month runs', async () => {
    for (let seed = 1; seed <= 60; seed++) {
      local.reset()
      const rand = mulberry32(seed * 7919)
      const uid = `prop-${seed}@example.invalid`
      await local.signIn(uid, '123456')

      let mId = seed % 2 === 0 ? '2027-12' : '2028-01' // tests year boundary & leap-year Feb 2028
      const w1 = 'w-1'
      const w2 = 'w-2'
      const init1 = Math.floor(rand() * 200000)
      const init2 = Math.floor(rand() * 100000)

      await local.restoreAll(uid, {
        wallets: [
          { id: w1, name: 'Main', color: '#0ea5e9', openingBalance: init1, order: 0 },
          { id: w2, name: 'Cash', color: '#10b981', openingBalance: init2, order: 1 },
        ],
        months: {
          [mId]: {
            id: mId,
            label: mId,
            carryOver: init1 + init2,
            carryOverWalletId: w1,
            carryOvers: [{ walletId: w1, amount: init1 }, { walletId: w2, amount: init2 }],
            incomes: [],
            note: '',
            createdAt: 1,
            categories: [
              { id: `ord-${mId}`, name: 'Makan', key: 'makan', budgetAmount: 50000, goalAmount: 0, savedAmount: 0, virtualSavedAmount: 0, color: '#0d9488', order: 0 },
              { id: `sav-${mId}`, name: 'Darurat', key: 'darurat', budgetAmount: 20000, goalAmount: 300000, savedAmount: 0, virtualSavedAmount: 0, walletId: w1, pocketType: 'saving', color: '#6366f1', order: 1 },
            ],
            transactions: [],
          },
        },
        templates: [],
        budgetTemplates: [],
      })

      let seq = 0
      for (let monthStep = 0; monthStep < 3; monthStep++) {
        for (let step = 0; step < 12; step++) {
          const snap = await local.loadAll(uid)
          const cur = snap.months[mId]
          const ordCat = cur.categories.find((c) => c.key === 'makan')
          const savCat = cur.categories.find((c) => c.key === 'darurat')
          const op = Math.floor(rand() * 8)
          const amt = 1000 * (1 + Math.floor(rand() * 35))
          const wid = rand() < 0.5 ? w1 : w2
          const txId = `tx-${seed}-${monthStep}-${++seq}`
          const date = `${mId}-${String(1 + Math.floor(rand() * 28)).padStart(2, '0')}`

          if (op === 0) {
            await local.setTransaction(uid, mId, { id: txId, date, type: 'income', amount: amt, categoryId: null, walletId: wid, description: 'Inc', createdAt: seq })
          } else if (op === 1) {
            const targetCat = rand() < 0.35 ? savCat.id : rand() < 0.7 ? ordCat.id : null
            await local.setTransaction(uid, mId, { id: txId, date, type: 'expense', amount: amt, categoryId: targetCat, walletId: wid, description: 'Exp', createdAt: seq })
          } else if (op === 2) {
            const targetCat = rand() < 0.35 ? savCat.id : rand() < 0.7 ? ordCat.id : null
            await local.setTransaction(uid, mId, { id: txId, date, type: 'refund', amount: amt, categoryId: targetCat, walletId: wid, description: 'Ref', createdAt: seq })
          } else if (op === 3) {
            await local.setTransaction(uid, mId, { id: txId, date, type: 'transfer', amount: amt, categoryId: null, walletId: w1, toWalletId: w2, description: 'Tr', createdAt: seq })
          } else if (op === 4) {
            await local.saveGoalTransaction(uid, mId, { id: txId, date, type: 'expense', goalType: 'deposit', amount: amt, categoryId: savCat.id, walletId: wid, description: 'Menabung ke Darurat', createdAt: seq })
          } else if (op === 5) {
            const available = goalSaved(savCat, cur.transactions).saved
            if (available >= 1000) {
              const wAmt = Math.min(available, 1000 * (1 + Math.floor(rand() * Math.floor(available / 1000))))
              await local.saveGoalTransaction(uid, mId, { id: txId, date, type: 'expense', goalType: 'withdraw', amount: wAmt, categoryId: savCat.id, walletId: wid, description: 'Pakai tabungan Darurat', createdAt: seq })
            }
          } else if (op === 6) {
            const ordLeft = ordCat.budgetAmount - cur.transactions.filter((t) => t.categoryId === ordCat.id).reduce((s, t) => s + (t.type === 'expense' ? t.amount : t.type === 'refund' ? -t.amount : 0), 0)
            if (ordLeft >= 5000) {
              await local.reallocateBudget(uid, mId, ordCat.id, savCat.id, 5000)
            }
          } else {
            // Reallocate back or skip
            const savUsed = cur.transactions.filter((t) => t.categoryId === savCat.id && !t.goalType).reduce((s, t) => s + (t.type === 'expense' ? t.amount : t.type === 'refund' ? -t.amount : 0), 0)
            if (savCat.budgetAmount - Math.max(0, savUsed) >= 5000) {
              await local.reallocateBudget(uid, mId, savCat.id, ordCat.id, 5000)
            }
          }

          const after = await local.loadAll(uid)
          const curAfter = after.months[mId]
          const leftTotal = monthLeftTotal(curAfter)
          const wealthTotal = totalWealthFromWallets(after.wallets, after.months, curAfter)
          expect(leftTotal).toBe(wealthTotal)
        }

        if (monthStep < 2) {
          const preRoll = await local.loadAll(uid)
          const curPre = preRoll.months[mId]
          const nextId = addMonths(mId, 1)
          const carry = carryOverAmount(curPre)
          const nextCats = rolloverCategories(curPre)
          await local.createNextMonth(uid, nextId, carry, nextCats, w1, [{ walletId: w1, amount: carry }])
          mId = nextId

          const postRoll = await local.loadAll(uid)
          const curPost = postRoll.months[mId]
          expect(monthLeftTotal(curPost)).toBe(totalWealthFromWallets(postRoll.wallets, postRoll.months, curPost))
        }
      }
    }
  })
})

describe('Financial & helper edge-case regressions', () => {
  it('handles negative opening balances and messy minus signs in money helpers', () => {
    expect(formatNumberInput('-50000', { allowNegative: true })).toBe('-50.000')
    expect(formatNumberInput('-50000')).toBe('50.000')
    expect(formatNumberInput('-', { allowNegative: true })).toBe('-')
    expect(formatNumberInput(0, { allowNegative: true })).toBe('0')
    expect(toInt('-50.000')).toBe(-50000)
    expect(toInt('12-34')).toBe(1234)
    expect(toInt('1.250.000')).toBe(1250000)
    expect(toInt(NaN)).toBe(0)
  })

  it('matches legacy categories without key to template slug keys and preserves goal metadata', () => {
    const prev = {
      categories: [
        { id: 'c1', name: 'Dana Darurat', savedAmount: 10000, virtualSavedAmount: 4000, budgetAmount: 5000, goalAmount: 100000, goalDeadline: '2027-12-31', walletId: 'w1', pocketType: 'saving' },
      ],
      transactions: [],
    }
    const next = rolloverCategories(prev, {
      categories: [
        { key: 'dana-darurat', name: 'Dana Darurat', budgetAmount: 8000, goalAmount: 0, goalDeadline: '' },
      ],
    })
    expect(next).toHaveLength(1)
    expect(next[0]).toMatchObject({
      key: 'dana-darurat',
      budgetAmount: 8000,
      savedAmount: 15000,
      virtualSavedAmount: 9000,
      goalAmount: 100000,
      goalDeadline: '2027-12-31',
      walletId: 'w1',
      pocketType: 'saving',
    })
  })

  it('validates fromSavedAmount and recurring template fields in backup.validateBackup', () => {
    const base = {
      version: 1,
      wallets: [{ id: 'w1', name: 'Main', openingBalance: 0 }],
      months: {
        '2026-12': {
          carryOver: 0,
          categories: [{ id: 'c1', name: 'Save', budgetAmount: 0, savedAmount: 5000, virtualSavedAmount: 0, goalAmount: 10000 }],
          transactions: [],
        },
      },
      templates: [],
      budgetTemplates: [],
    }
    expect(() => validateBackup(base)).not.toThrow()
    expect(() => validateBackup({
      ...base,
      months: {
        '2026-12': {
          ...base.months['2026-12'],
          transactions: [{ id: 't1', date: '2026-12-01', type: 'expense', amount: 5000, fromSavedAmount: 6000, goalType: 'withdraw' }],
        },
      },
    })).toThrow()
    expect(() => validateBackup({
      ...base,
      months: {
        '2026-12': {
          ...base.months['2026-12'],
          transactions: [{ id: 't1', date: '2026-12-01', type: 'expense', amount: 5000, fromSavedAmount: 1000, goalType: 'deposit' }],
        },
      },
    })).toThrow()
    expect(() => validateBackup({
      ...base,
      templates: [{ id: 'tpl1', amount: 10000, dayOfMonth: 35, type: 'expense' }],
    })).toThrow()
    expect(() => validateBackup({
      ...base,
      templates: [{ id: 'tpl1', amount: 10000, dayOfMonth: 10, type: 'invalid' }],
    })).toThrow()
  })

  it('skips invalid recurring transfer templates with missing or identical wallets', () => {
    const month = { id: '2027-01', categories: [], transactions: [] }
    const wallets = [{ id: 'w1', name: 'Main' }, { id: 'w2', name: 'Cash' }]
    const now = new Date(2027, 0, 15)
    expect(recurringTransactions(month, [{ id: 't1', type: 'transfer', dayOfMonth: 10, amount: 5000, walletId: 'w1', toWalletId: null, active: true }], wallets, { '2027-01': month }, now)).toEqual([])
    expect(recurringTransactions(month, [{ id: 't2', type: 'transfer', dayOfMonth: 10, amount: 5000, walletId: 'w1', toWalletId: 'w1', active: true }], wallets, { '2027-01': month }, now)).toEqual([])
    const valid = recurringTransactions(month, [{ id: 't3', type: 'transfer', dayOfMonth: 10, amount: 5000, walletId: 'w1', toWalletId: 'w2', active: true }], wallets, { '2027-01': month }, now)
    expect(valid).toHaveLength(1)
    expect(valid[0]).toMatchObject({ type: 'transfer', walletId: 'w1', toWalletId: 'w2', amount: 5000 })
  })
})
