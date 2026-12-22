import { describe, it, expect, beforeEach } from 'vitest'
import * as local from '../src/store/backends/local.js'
import { monthIdOf, addMonths } from '../src/lib/dates.js'
import { allTransactions, freeLeft, goalSaved, monthLeftTotal, walletBalance } from '../src/lib/calc.js'

function getDetail(mId) {
  let data = null
  const unsub = local.subscribeMonthDetail('u1', mId, (d) => {
    data = d
  })
  unsub()
  return data || { categories: [], transactions: [] }
}

// pakai bulan berjalan & bulan depan supaya tidak bergantung tanggal
const now = new Date()
const curMonth = monthIdOf(now)
const nextMonth = addMonths(curMonth, 1)
const todayDay = now.getDate()
const curYear = now.getFullYear()

beforeEach(() => {
  local.reset()
})

describe('financial persistence', () => {
  it('preserves categories, transactions and budget templates after signing in again', async () => {
    const user = 'persist@example.invalid'
    await local.signIn(user, '123456')
    const initial = await local.loadAll(user)
    await local.setTransaction(user, curMonth, { id: 'persist-tx', date: `${curMonth}-01`, type: 'income', amount: 50000 })
    await local.addBudgetTemplate(user, { id: 'persist-template', name: 'Budget' })
    await local.signOut()
    await local.signIn(user, '123456')
    const data = await local.loadAll(user)
    expect(data.months[curMonth].categories).toEqual(initial.months[curMonth].categories)
    expect(data.months[curMonth].transactions.some((t) => t.id === 'persist-tx')).toBe(true)
    expect(data.budgetTemplates.some((t) => t.id === 'persist-template')).toBe(true)
  })

  it('withdraws from saved funds and unused budget exactly once, rejecting an overdraw', async () => {
    const user = 'goals@example.invalid'
    await local.signIn(user, '123456')
    const data = await local.loadAll(user)
    const cat = { id: 'goal-a', name: 'Goal', savedAmount: 40000, virtualSavedAmount: 0, budgetAmount: 60000, goalAmount: 200000 }
    await local.setCategory(user, curMonth, cat)
    const tx = { id: 'withdraw-a', date: `${curMonth}-01`, type: 'expense', goalType: 'withdraw', amount: 100000, categoryId: cat.id, walletId: data.wallets[0].id }
    await local.saveGoalTransaction(user, curMonth, tx)
    await local.saveGoalTransaction(user, curMonth, tx)
    await expect(local.saveGoalTransaction(user, curMonth, { ...tx, id: 'overdraw', amount: 1 })).rejects.toThrow('Saldo tabungan')
    const month = (await local.loadAll(user)).months[curMonth]
    expect(month.categories.find((c) => c.id === cat.id)).toMatchObject({ savedAmount: 0, budgetAmount: 0 })
    expect(month.transactions.filter((t) => t.id === tx.id)).toEqual([expect.objectContaining({ fromSavedAmount: 40000 })])
  })
  it('reallocates a budget without losing money on an invalid operation', async () => {
    await local.signIn('budget@example.invalid', '123456')
    await local.setCategory('u', curMonth, { id: 'source', name: 'Source', budgetAmount: 100 })
    await local.setCategory('u', curMonth, { id: 'destination', name: 'Destination', budgetAmount: 20 })
    await local.reallocateBudget('u', curMonth, 'source', 'destination', 40)
    await expect(local.reallocateBudget('u', curMonth, 'source', 'destination', 100)).rejects.toThrow()
    const categories = (await local.loadAll('u')).months[curMonth].categories
    expect(categories.find(c=>c.id==='source').budgetAmount).toBe(60)
    expect(categories.find(c=>c.id==='destination').budgetAmount).toBe(60)
  })

  it('releases carried virtual savings without crediting a wallet or changing total assets', async () => {
    await local.signIn('rollover@example.invalid', '123456')
    const data = await local.loadAll('u')
    const wallet = data.wallets[0]
    const cat = { id:'virtual', name:'Virtual savings', savedAmount:7000, virtualSavedAmount:7000, budgetAmount:7000, goalAmount:50000 }
    await local.setCategory('u', curMonth, cat)
    const before = structuredClone(await local.loadAll('u'))
    const tx = {id:'virtual-withdraw',categoryId:cat.id,walletId:wallet.id,date:`${curMonth}-01`,type:'expense',goalType:'withdraw',amount:7000}
    await local.saveGoalTransaction('u',curMonth,tx)
    const after = await local.loadAll('u'), month = after.months[curMonth]
    expect(month.transactions.find(t => t.id === tx.id)).toMatchObject({fromSavedAmount:0,fromVirtualSavedAmount:7000})
    expect(goalSaved(month.categories.find(c => c.id === cat.id),month.transactions).saved).toBe(7000)
    expect(freeLeft(month)).toBe(freeLeft(before.months[curMonth]) + 7000)
    expect(monthLeftTotal(month)).toBe(monthLeftTotal(before.months[curMonth]))
    expect(walletBalance(wallet,allTransactions(after.months))).toBe(walletBalance(wallet,allTransactions(before.months)))
  })

  it('refuses transactions against an unresolved legacy savings balance', async () => {
    await local.signIn('legacy@example.invalid','123456')
    await local.setCategory('u',curMonth,{id:'legacy',name:'Legacy',savedAmount:7000,budgetAmount:0})
    await expect(local.saveGoalTransaction('u',curMonth,{id:'legacy-withdraw',categoryId:'legacy',date:`${curMonth}-01`,type:'expense',goalType:'withdraw',amount:1000})).rejects.toThrow('diklasifikasikan')
  })
})

describe('recurring templates (local backend)', () => {
  it('generates recurring expense transactions for current and future months', async () => {
    const day = Math.min(28, Math.max(1, todayDay))
    local.ensureMonth('u1', curMonth)
    await local.addTemplate('u1', {
      id: 't1',
      dayOfMonth: day,
      amount: 50000,
      categoryId: null,
      walletId: null,
      description: 'Bayar Kos',
      active: true,
      createdAt: Date.now(),
    })
    await local.applyRecurring('u1', curMonth)
    local.ensureMonth('u1', nextMonth)

    const cur = getDetail(curMonth).transactions
    const next = getDetail(nextMonth).transactions
    const a = cur.find((t) => t.id === `recur-t1-${curMonth}`)
    const s = next.find((t) => t.id === `recur-t1-${nextMonth}`)
    expect(a).toBeTruthy()
    expect(a.amount).toBe(50000)
    expect(a.type).toBe('expense')
    expect(a.description).toBe('Bayar Kos')
    expect(s).toBeTruthy()
    expect(s.date).toBe(`${nextMonth}-${String(day).padStart(2, '0')}`)
  })

  it('skips inactive templates and clamps day to 1..28', async () => {
    local.ensureMonth('u1', nextMonth)
    await local.addTemplate('u1', {
      id: 't-off',
      dayOfMonth: 31,
      amount: 10000,
      description: 'Nonaktif',
      active: false,
      createdAt: Date.now(),
    })
    await local.addTemplate('u1', {
      id: 't-on',
      dayOfMonth: 31,
      amount: 20000,
      description: 'Clamp',
      active: true,
      createdAt: Date.now(),
    })
    await local.applyRecurring('u1', nextMonth)

    const txs = getDetail(nextMonth).transactions
    expect(txs.find((t) => t.id.includes('t-off'))).toBeUndefined()
    const clamped = txs.find((t) => t.id.includes('t-on'))
    expect(clamped).toBeTruthy()
    expect(clamped.date).toBe(`${nextMonth}-28`)
  })

  it('applyRecurring is idempotent (does not duplicate)', async () => {
    local.ensureMonth('u1', nextMonth)
    await local.addTemplate('u1', {
      id: 't1',
      dayOfMonth: 10,
      amount: 30000,
      description: 'Tagihan',
      active: true,
      createdAt: Date.now(),
    })
    await local.applyRecurring('u1', nextMonth)
    await local.applyRecurring('u1', nextMonth)

    const txs = getDetail(nextMonth).transactions
    expect(txs.filter((t) => t.id === `recur-t1-${nextMonth}`)).toHaveLength(1)
  })

  it('generates recurring for existing months when subscribed (not only at creation)', async () => {
    const day = Math.min(28, Math.max(1, todayDay))
    local.ensureMonth('u1', curMonth)
    await local.addTemplate('u1', {
      id: 't1',
      dayOfMonth: day,
      amount: 40000,
      description: 'Sewa',
      active: true,
      createdAt: Date.now(),
    })

    let detail = null
    const unsub = local.subscribeMonthDetail('u1', curMonth, (d) => {
      detail = d
    })
    unsub()

    const rec = detail.transactions.find((t) => t.id === `recur-t1-${curMonth}`)
    expect(rec).toBeTruthy()
    expect(rec.amount).toBe(40000)
  })

  it('generates recurring income as income transactions, idempotently', async () => {
    local.ensureMonth('u1', nextMonth)
    await local.addTemplate('u1', {
      id: 't-inc',
      type: 'income',
      dayOfMonth: 1,
      amount: 15000000,
      categoryId: null,
      walletId: null,
      description: 'Gaji',
      active: true,
      createdAt: Date.now(),
    })
    await local.applyRecurring('u1', nextMonth)
    await local.applyRecurring('u1', nextMonth)

    const txs = getDetail(nextMonth).transactions
    const incs = txs.filter((t) => t.id === `recur-t-inc-${nextMonth}`)
    expect(incs).toHaveLength(1)
    expect(incs[0].type).toBe('income')
    expect(incs[0].amount).toBe(15000000)
    expect(incs[0].description).toBe('Gaji')
  })

  it('keeps recurring bills planned until the user pays them', async () => {
    local.ensureMonth('u1', nextMonth)
    await local.addTemplate('u1', {
      id: 't-bill',
      type: 'bill',
      dayOfMonth: 10,
      amount: 100000,
      categoryId: null,
      description: 'Internet',
      active: true,
      createdAt: Date.now(),
    })
    await local.applyRecurring('u1', nextMonth)

    expect(getDetail(nextMonth).transactions.find((t) => t.recurringTemplateId === 't-bill')).toBeUndefined()

    await local.setTransaction('u1', nextMonth, {
      id: 'paid-bill',
      date: `${nextMonth}`,
      type: 'expense',
      amount: 100000,
      categoryId: null,
      walletId: null,
      recurringTemplateId: 't-bill',
      description: 'Internet',
      createdAt: Date.now(),
    })
    expect(getDetail(nextMonth).transactions.find((t) => t.recurringTemplateId === 't-bill')).toBeTruthy()
  })

  it('generates recurring transfer transactions with from/to wallets', async () => {
    local.ensureMonth('u1', nextMonth)
    await local.addTemplate('u1', {
      id: 't-tr',
      type: 'transfer',
      dayOfMonth: 10,
      amount: 200000,
      categoryId: null,
      walletId: 'w1',
      toWalletId: 'w2',
      description: 'Tabungan',
      active: true,
      createdAt: Date.now(),
    })
    await local.applyRecurring('u1', nextMonth)
    const txs = getDetail(nextMonth).transactions
    const t = txs.find((x) => x.id === `recur-t-tr-${nextMonth}`)
    expect(t).toBeTruthy()
    expect(t.type).toBe('transfer')
    expect(t.walletId).toBe('w1')
    expect(t.toWalletId).toBe('w2')
    expect(t.amount).toBe(200000)
  })

  it('resetAll resets all user data back to blank state with default wallets', async () => {
    local.ensureMonth('u1', curMonth)
    await local.setTransaction('u1', curMonth, {
      id: 'tx-123',
      date: `${curMonth}-05`,
      amount: 100000,
      type: 'expense',
      description: 'Makan',
    })
    expect(getDetail(curMonth).transactions.length).toBe(1)

    await local.resetAll('u1')
    expect(getDetail(curMonth).transactions.length).toBe(0)
    const all = await local.loadAll('u1')
    expect(all.wallets.length).toBeGreaterThan(0)
    expect(all.templates.length).toBe(0)
  })
})
