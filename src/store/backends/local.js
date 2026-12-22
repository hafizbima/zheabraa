import { monthIdOf } from '../../lib/dates.js'
import { createBlankMonth, defaultWallets } from '../defaults.js'
import { categoryUsed, savingsNeedsReview, savingsWithdrawalSplit } from '../../lib/calc.js'
import { recurringTransactions } from '../../lib/recurring.js'

const AUTH_KEY = 'gmm:auth'
const PREFIX = 'gmm:v1'

const store = {
  user: null, // { uid, email, displayName }
  wallets: [],
  months: {}, // id -> { id, label, carryOver, incomes, createdAt }
  categories: {}, // id -> []
  transactions: {}, // id -> []
  templates: [], // recurring templates
  budgetTemplates: [],
  subs: { auth: [], wallets: [], months: [], detail: {} },
}

function loadJSON(k) {
  try {
    const r = localStorage.getItem(k)
    return r ? JSON.parse(r) : null
  } catch {
    return null
  }
}
function saveJSON(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* storage unavailable */
  }
}

function migrate(raw) {
  const months = {}
  const categories = {}
  const transactions = {}
  for (const [id, m] of Object.entries(raw.months || {})) {
    months[id] = {
      id: m.id || id,
      label: m.label || id,
      carryOver: m.carryOver || 0,
      carryOverWalletId: m.carryOverWalletId || null,
      carryOvers: Array.isArray(m.carryOvers)
        ? m.carryOvers
        : (m.carryOver ? [{ walletId: m.carryOverWalletId || null, amount: m.carryOver }] : []),
      incomes: m.incomes || [],
      note: m.note || '',
      createdAt: m.createdAt || Date.now(),
    }
    categories[id] = Array.isArray(raw.categories?.[id]) ? raw.categories[id] : (Array.isArray(m.categories) ? m.categories : [])
    // migrasi incomes jsonb → transaksi type='income' (sekali jalan, idempoten)
    const txs = Array.isArray(raw.transactions?.[id]) ? [...raw.transactions[id]] : (Array.isArray(m.transactions) ? [...m.transactions] : [])
    if (Array.isArray(m.incomes)) {
      for (const inc of m.incomes) {
        if (!inc?.id || !(inc.amount > 0) || txs.some((t) => t.id === inc.id)) continue
        txs.push({
          id: inc.id,
          date: `${id}-01`,
          type: 'income',
          amount: inc.amount || 0,
          categoryId: null,
          walletId: raw.wallets?.[0]?.id || null,
          toWalletId: null,
          description: inc.label || 'Pemasukan',
          createdAt: Date.now(),
        })
      }
    }
    transactions[id] = txs
  }
  return { wallets: raw.wallets || [], months, categories, transactions, templates: raw.templates || [], budgetTemplates: raw.budgetTemplates || [] }
}

function persist() {
  if (!store.user) return
  try {
    localStorage.setItem(`${PREFIX}:${store.user.uid}`, JSON.stringify({
      wallets: store.wallets, months: store.months, categories: store.categories,
      transactions: store.transactions, templates: store.templates, budgetTemplates: store.budgetTemplates,
    }))
  } catch {
    load(store.user.uid)
    throw new Error('Penyimpanan lokal gagal. Periksa ruang penyimpanan perangkat.')
  }
}

function seed() {
  store.wallets = defaultWallets()
  store.templates = []
  store.budgetTemplates = []
  const mId = monthIdOf(new Date())
  const blank = createBlankMonth(mId)
  store.months = {
    [mId]: { id: blank.id, label: blank.label, carryOver: 0, incomes: blank.incomes, createdAt: blank.createdAt },
  }
  store.categories = { [mId]: blank.categories }
  store.transactions = { [mId]: [] }
}

function load(uid) {
  const raw = loadJSON(`${PREFIX}:${uid}`)
  if (raw) {
    const migrated = migrate(raw)
    store.wallets = migrated.wallets
    store.months = migrated.months
    store.categories = migrated.categories
    store.transactions = migrated.transactions
    store.templates = migrated.templates
    store.budgetTemplates = migrated.budgetTemplates
  } else {
    seed()
  }
}

function emitAuth() {
  store.subs.auth.forEach((cb) => cb(store.user))
}
function emitWallets() {
  store.subs.wallets.forEach((cb) => cb([...store.wallets]))
}
function emitMonths() {
  store.subs.months.forEach((cb) => cb(Object.values(store.months)))
}
function emitDetail(mId) {
  store.subs.detail[mId]?.forEach((cb) =>
    cb({ categories: store.categories[mId] || [], transactions: store.transactions[mId] || [] }),
  )
}
function emitAll() {
  emitAuth()
  emitWallets()
  emitMonths()
  Object.keys(store.months).forEach(emitDetail)
}

function init() {
  const saved = loadJSON(AUTH_KEY)
  if (saved) {
    store.user = saved
    load(saved.uid)
  }
}

export function reset() {
  store.user = null
  store.wallets = []
  store.months = {}
  store.categories = {}
  store.transactions = {}
  store.templates = []
  store.budgetTemplates = []
  store.subs = { auth: [], wallets: [], months: [], detail: {} }
  saveJSON(AUTH_KEY, null)
}

// --- auth ---
export function onAuthChange(cb) {
  cb(store.user)
  store.subs.auth.push(cb)
  return () => {
    store.subs.auth = store.subs.auth.filter((f) => f !== cb)
  }
}

export async function signIn(email, password, displayName) {
  const e = (email || '').trim().toLowerCase()
  if (!e) throw new Error('Email wajib diisi')
  if (!password || password.length < 6) throw new Error('Password minimal 6 karakter')
  const existing = loadJSON(`${PREFIX}:${e}`)
  const user = { uid: e, email: e, displayName: (displayName || '').trim() || e.split('@')[0] }
  store.user = user
  if (existing) load(e)
  else seed()
  saveJSON(AUTH_KEY, user)
  persist()
  emitAll()
  return user
}

export const signUp = signIn

export async function signOut() {
  store.user = null
  saveJSON(AUTH_KEY, null)
  emitAuth()
}

export async function ensureSeeded() {
  /* local backend seed otomatis saat signIn */
}

// --- subscriptions ---
export function subscribeWallets(uid, cb) {
  cb([...store.wallets])
  store.subs.wallets.push(cb)
  return () => {
    store.subs.wallets = store.subs.wallets.filter((f) => f !== cb)
  }
}

export function subscribeMonths(uid, cb) {
  cb(Object.values(store.months))
  store.subs.months.push(cb)
  return () => {
    store.subs.months = store.subs.months.filter((f) => f !== cb)
  }
}

export function subscribeMonthDetail(uid, mId, cb) {
  store.subs.detail[mId] = store.subs.detail[mId] || []
  store.subs.detail[mId].push(cb)
  generateRecurring(uid, mId)
  emitDetail(mId)
  return () => {
    store.subs.detail[mId] = store.subs.detail[mId].filter((f) => f !== cb)
  }
}

// --- wallets ---
export async function setWallet(uid, w) {
  const i = store.wallets.findIndex((x) => x.id === w.id)
  if (i >= 0) store.wallets[i] = { ...store.wallets[i], ...w }
  else store.wallets.push(w)
  persist()
  emitWallets()
  return Promise.resolve()
}
export async function updateWallet(uid, id, patch) {
  const i = store.wallets.findIndex((x) => x.id === id)
  if (i >= 0) {
    store.wallets[i] = { ...store.wallets[i], ...patch }
    persist()
    emitWallets()
  }
  return Promise.resolve()
}
export async function removeWallet(uid, id) {
  store.wallets = store.wallets.filter((x) => x.id !== id)
  persist()
  emitWallets()
  return Promise.resolve()
}

// --- months ---
function generateRecurring(uid, mId) {
  const month = store.months[mId]
  if (!month) return
  const months = Object.fromEntries(Object.entries(store.months).map(([id, m]) => [id, { ...m, categories: store.categories[id] || [], transactions: store.transactions[id] || [] }]))
  const pending = recurringTransactions(months[mId], store.templates, store.wallets, months)
  if (!pending.length) return
  store.transactions[mId] = [...pending, ...(store.transactions[mId] || [])]
  persist()
  emitDetail(mId)
  emitMonths()
}

export async function setMonth(uid, month) {
  const existing = store.months[month.id] || {}
  store.months[month.id] = {
    ...existing,
    ...month,
    carryOverWalletId: month.carryOverWalletId !== undefined ? month.carryOverWalletId : existing.carryOverWalletId || null,
    carryOvers: month.carryOvers !== undefined ? month.carryOvers : existing.carryOvers || [],
  }
  persist()
  emitMonths()
  return Promise.resolve()
}
export async function ensureMonth(uid, mId) {
  if (store.months[mId]) return Promise.resolve()
  const blank = createBlankMonth(mId)
  store.months[mId] = {
    id: blank.id,
    label: blank.label,
    carryOver: 0,
    carryOverWalletId: null,
    incomes: blank.incomes,
    note: '',
    createdAt: blank.createdAt,
  }
  store.categories[mId] = blank.categories
  store.transactions[mId] = []
  generateRecurring(uid, mId)
  if (!store.transactions[mId]) store.transactions[mId] = []
  persist()
  emitMonths()
  emitDetail(mId)
  return Promise.resolve()
}
export async function createNextMonth(uid, mId, carryOver, cats, carryOverWalletId, carryOvers) {
  if (store.months[mId]) return Promise.resolve()
  const blank = createBlankMonth(mId)
  const finalWalletId = carryOverWalletId || store.wallets[0]?.id || null
  const finalCarryOvers = Array.isArray(carryOvers) && carryOvers.length > 0
    ? carryOvers
    : (carryOver ? [{ walletId: finalWalletId, amount: carryOver }] : [])
  store.months[mId] = {
    id: blank.id,
    label: blank.label,
    carryOver: carryOver || 0,
    carryOverWalletId: finalWalletId,
    carryOvers: finalCarryOvers,
    incomes: blank.incomes,
    note: '',
    createdAt: blank.createdAt,
  }
  store.categories[mId] = cats && cats.length ? cats.map((c) => ({ ...c })) : blank.categories
  store.transactions[mId] = []
  generateRecurring(uid, mId)
  if (!store.transactions[mId]) store.transactions[mId] = []
  persist()
  emitMonths()
  emitDetail(mId)
  return Promise.resolve()
}

// --- categories ---
export async function setCategory(uid, mId, cat) {
  store.categories[mId] = store.categories[mId] || []
  const i = store.categories[mId].findIndex((c) => c.id === cat.id)
  if (i >= 0) store.categories[mId][i] = { ...store.categories[mId][i], ...cat }
  else store.categories[mId].push(cat)
  persist()
  emitDetail(mId)
  return Promise.resolve()
}
export async function updateCategory(uid, mId, id, patch) {
  const list = store.categories[mId] || []
  const i = list.findIndex((c) => c.id === id)
  if (i >= 0) {
    list[i] = { ...list[i], ...patch }
    persist()
    emitDetail(mId)
  }
  return Promise.resolve()
}
export async function removeCategory(uid, mId, id) {
  store.categories[mId] = (store.categories[mId] || []).filter((c) => c.id !== id)
  store.transactions[mId] = (store.transactions[mId] || []).map((t) =>
    t.categoryId === id ? { ...t, categoryId: null } : t,
  )
  store.templates = (store.templates || []).map((t) =>
    t.categoryId === id ? { ...t, categoryId: null } : t,
  )
  persist()
  emitDetail(mId)
  return Promise.resolve()
}

// --- transactions ---
export async function setTransaction(uid, mId, tx) {
  store.transactions[mId] = store.transactions[mId] || []
  const i = store.transactions[mId].findIndex((t) => t.id === tx.id)
  if (i >= 0) store.transactions[mId][i] = { ...store.transactions[mId][i], ...tx }
  else store.transactions[mId].unshift(tx)
  persist()
  emitDetail(mId)
  return Promise.resolve()
}

// A savings entry and its category balance are persisted together.
export async function saveGoalTransaction(uid, mId, tx) {
  const cats = store.categories[mId] || []
  const i = cats.findIndex((c) => c.id === tx.categoryId)
  const cat = cats[i]
  const list = store.transactions[mId] || []
  if (list.some((t) => t.id === tx.id)) return
  if (!cat || !Number.isSafeInteger(tx.amount) || tx.amount <= 0 || !['deposit', 'withdraw'].includes(tx.goalType) || tx.date.slice(0, 7) !== mId) throw new Error('Transaksi tabungan tidak valid')
  const saved = cat.savedAmount || 0
  const budget = cat.budgetAmount || 0
  if (savingsNeedsReview(cat)) throw new Error('Saldo tabungan lama perlu diklasifikasikan')
  const availableBudget = Math.max(0, budget - Math.max(0, categoryUsed(cat.id, list)))
  const {fromSaved,fromVirtual,fromBudget} = tx.goalType === 'withdraw' ? savingsWithdrawalSplit(cat, tx.amount) : {fromSaved:0,fromVirtual:0,fromBudget:0}
  if (fromBudget > availableBudget) throw new Error('Saldo tabungan tidak mencukupi')
  cats[i] = { ...cat, pocketType: 'saving', walletId: cat.walletId || tx.walletId, savedAmount: saved + (tx.goalType === 'deposit' ? tx.amount : -(fromSaved + fromVirtual)), virtualSavedAmount: (cat.virtualSavedAmount || 0) - fromVirtual, budgetAmount: budget - fromBudget }
  store.transactions[mId] = [{ ...tx, fromSavedAmount: tx.goalType === 'withdraw' ? fromSaved : null, fromVirtualSavedAmount: tx.goalType === 'withdraw' ? fromVirtual : null }, ...list]
  persist()
  emitDetail(mId)
}

export async function reallocateBudget(uid, mId, fromId, toId, amount) {
  const cats = store.categories[mId] || []
  const from = cats.find(c => c.id === fromId), to = cats.find(c => c.id === toId)
  if (!from || !to || fromId === toId || !Number.isSafeInteger(amount) || amount <= 0 || amount > (from.budgetAmount || 0) - Math.max(0, categoryUsed(fromId, store.transactions[mId] || []))) throw new Error('Budget sumber tidak mencukupi')
  store.categories[mId] = cats.map(c => c.id === fromId ? { ...c, budgetAmount: (c.budgetAmount || 0) - amount } : c.id === toId ? { ...c, budgetAmount: (c.budgetAmount || 0) + amount } : c)
  persist()
  emitDetail(mId)
}
export async function updateTransaction(uid, mId, id, patch) {
  const list = store.transactions[mId] || []
  const i = list.findIndex((t) => t.id === id)
  if (i >= 0) {
    list[i] = { ...list[i], ...patch }
    persist()
    emitDetail(mId)
  }
  return Promise.resolve()
}
export async function removeTransaction(uid, mId, id) {
  store.transactions[mId] = (store.transactions[mId] || []).filter((t) => t.id !== id)
  persist()
  emitDetail(mId)
  return Promise.resolve()
}

export async function moveTransaction(uid, mId, id, targetId, newTx) {
  // local-fsafe: hilangkan dari lama, pastikan bulan target ada, lalu set
  store.transactions[mId] = (store.transactions[mId] || []).filter((t) => t.id !== id)
  if (!store.months[targetId]) {
    const blank = createBlankMonth(targetId)
    store.months[targetId] = { id: blank.id, label: blank.label, carryOver: 0, incomes: blank.incomes, createdAt: blank.createdAt }
    store.categories[targetId] = blank.categories
    store.transactions[targetId] = []
  }
  store.transactions[targetId] = store.transactions[targetId] || []
  const i = store.transactions[targetId].findIndex((t) => t.id === newTx.id)
  if (i >= 0) store.transactions[targetId][i] = { ...store.transactions[targetId][i], ...newTx }
  else store.transactions[targetId].unshift(newTx)
  persist()
  emitDetail(mId)
  emitDetail(targetId)
}

// --- recurring templates ---
export function listTemplates(uid) {
  return Promise.resolve([...store.templates])
}
export async function addTemplate(uid, t) {
  const i = store.templates.findIndex((x) => x.id === t.id)
  if (i >= 0) store.templates[i] = { ...store.templates[i], ...t }
  else store.templates.push(t)
  persist()
  return Promise.resolve()
}
export async function updateTemplate(uid, id, patch) {
  const i = store.templates.findIndex((x) => x.id === id)
  if (i >= 0) {
    store.templates[i] = { ...store.templates[i], ...patch }
    persist()
  }
  return Promise.resolve()
}
export async function removeTemplate(uid, id) {
  store.templates = store.templates.filter((x) => x.id !== id)
  persist()
  return Promise.resolve()
}

// --- budget templates ---
export function listBudgetTemplates(uid) {
  return Promise.resolve(store.budgetTemplates.map((t) => ({ ...t, categories: (t.categories || []).map((c) => ({ ...c })) })))
}
export async function addBudgetTemplate(uid, template) {
  const i = store.budgetTemplates.findIndex((x) => x.id === template.id)
  if (i >= 0) store.budgetTemplates[i] = { ...store.budgetTemplates[i], ...template }
  else store.budgetTemplates.push(template)
  persist()
  return Promise.resolve()
}
export async function removeBudgetTemplate(uid, id) {
  store.budgetTemplates = store.budgetTemplates.filter((t) => t.id !== id)
  persist()
  return Promise.resolve()
}
export async function applyRecurring(uid, mId) {
  generateRecurring(uid, mId)
  return Promise.resolve()
}

export async function resetPassword() {
  // Not applicable in local mode
}

export async function loadAll(uid) {
  for (const id of Object.keys(store.months)) generateRecurring(uid, id)
  const months = {}
  for (const id of Object.keys(store.months)) {
    months[id] = {
      ...store.months[id],
      categories: store.categories[id] || [],
      transactions: store.transactions[id] || [],
    }
  }
  return { wallets: [...store.wallets], months, templates: [...store.templates], budgetTemplates: [...store.budgetTemplates] }
}

export async function resetAll(uid) {
  if (!store.user && uid) store.user = { uid }
  seed()
  persist()
  emitAll()
}

export async function restoreAll(uid, data) {  const migrated = migrate({
    wallets: data.wallets || [],
    months: data.months || {},
    templates: data.templates || [],
    budgetTemplates: data.budgetTemplates || [],
  })
  store.wallets = migrated.wallets
  store.months = migrated.months
  store.categories = migrated.categories
  store.transactions = migrated.transactions
  store.templates = migrated.templates
  store.budgetTemplates = migrated.budgetTemplates
  store.budgetTemplates = migrated.budgetTemplates
  persist()
  emitAll()
}

init()

export default {
  mode: 'local',
  reset,
  resetAll,
  onAuthChange,
  signIn,
  signUp,
  signOut,
  ensureSeeded,
  subscribeWallets,
  subscribeMonths,
  subscribeMonthDetail,
  setWallet,
  updateWallet,
  removeWallet,
  setMonth,
  ensureMonth,
  createNextMonth,
  setCategory,
  updateCategory,
  removeCategory,
  setTransaction,
  saveGoalTransaction,
  reallocateBudget,
  updateTransaction,
  removeTransaction,
  moveTransaction,
  listTemplates,
  addTemplate,
  updateTemplate,
  removeTemplate,
  applyRecurring,
  listBudgetTemplates,
  addBudgetTemplate,
  removeBudgetTemplate,
  loadAll,
  restoreAll,
  resetPassword,
}
