import { supabase } from '../../supabase/init.js'
import { monthIdOf } from '../../lib/dates.js'
import { recurringTransactions } from '../../lib/recurring.js'
import { isGoalDeposit, isGoalWithdraw } from '../../lib/calc.js'
import { createBlankMonth, defaultWallets } from '../defaults.js'

function needClient() {
  if (!supabase) throw new Error('Konfigurasi Supabase belum diisi. Set VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY di .env')
}

// --- row <-> shape mapping ---
const WALLET_FIELDS = { name: 'name', color: 'color', openingBalance: 'opening_balance', order: 'sort_order', deleted: 'deleted' }
const MONTH_FIELDS = { label: 'label', carryOver: 'carry_over', incomes: 'incomes', note: 'note', createdAt: 'created_at', carryOverWalletId: 'carry_over_wallet_id' }
const CAT_FIELDS = { name: 'name', budgetAmount: 'budget_amount', goalAmount: 'goal_amount', savedAmount: 'saved_amount', virtualSavedAmount: 'virtual_saved_amount', goalDeadline: 'goal_deadline', color: 'color', key: 'key', order: 'sort_order', walletId: 'wallet_id', pocketType: 'pocket_type' }
const TX_FIELDS = { date: 'date', amount: 'amount', type: 'type', categoryId: 'category_id', walletId: 'wallet_id', toWalletId: 'to_wallet_id', recurringTemplateId: 'recurring_template_id', description: 'description', createdAt: 'created_at', goalType: 'goal_type', fromSavedAmount: 'from_saved_amount', fromVirtualSavedAmount: 'from_virtual_saved_amount' }
const TEMPLATE_FIELDS = { dayOfMonth: 'day_of_month', type: 'type', amount: 'amount', categoryId: 'category_id', walletId: 'wallet_id', toWalletId: 'to_wallet_id', description: 'description', active: 'active', skipMonths: 'skip_months', createdAt: 'created_at' }

function mapWallet(r) {
  return { id: r.id, name: r.name, color: r.color, openingBalance: r.opening_balance, order: r.sort_order }
}
function mapMonth(r) {
  const metaWalletId = Array.isArray(r.incomes) ? r.incomes.find((x) => x && x._carryOverWalletId)?._carryOverWalletId : null
  const metaCarryOvers = Array.isArray(r.incomes) ? r.incomes.find((x) => x && x._carryOvers)?._carryOvers : null
  const carryOver = r.carry_over || 0
  const carryOverWalletId = r.carry_over_wallet_id || metaWalletId || null
  const carryOvers = Array.isArray(metaCarryOvers) && metaCarryOvers.length > 0
    ? metaCarryOvers
    : (carryOver ? [{ walletId: carryOverWalletId, amount: carryOver }] : [])
  return {
    id: r.id,
    label: r.label,
    carryOver: carryOver,
    carryOverWalletId: carryOverWalletId,
    carryOvers: carryOvers,
    incomes: Array.isArray(r.incomes) ? r.incomes.filter((x) => !x?._carryOverWalletId && !x?._carryOvers) : [],
    note: r.note || '',
    createdAt: Number(r.created_at) || Date.now(),
  }
}
function mapCategory(r) {
  return { id: r.id, name: r.name, budgetAmount: r.budget_amount, goalAmount: Number(r.goal_amount) || 0, savedAmount: Number(r.saved_amount) || 0, virtualSavedAmount: r.virtual_saved_amount ?? null, goalDeadline: r.goal_deadline || '', color: r.color, key: r.key || null, order: r.sort_order, walletId: r.wallet_id || null, pocketType: r.pocket_type || null }
}
function mapTransaction(r) {
  let goalType = r.goal_type || undefined
  if (!goalType && r.description) {
    if (
      r.description.includes('[goal-deposit]') ||
      r.description.startsWith('Menabung ke ') ||
      r.description.startsWith('Setor ke ')
    ) {
      goalType = 'deposit'
    } else if (
      r.description.includes('[goal-withdraw]') ||
      r.description.startsWith('Pakai tabungan ') ||
      r.description.startsWith('Tarik tabungan ')
    ) {
      goalType = 'withdraw'
    }
  }
  return {
    id: r.id,
    date: r.date,
    amount: r.amount,
    type: r.type,
    categoryId: r.category_id,
    walletId: r.wallet_id,
    toWalletId: r.to_wallet_id,
    recurringTemplateId: r.recurring_template_id || null,
    description: r.description,
    goalType,
    fromSavedAmount: r.from_saved_amount ?? undefined,
    fromVirtualSavedAmount: r.from_virtual_saved_amount ?? undefined,
    createdAt: Number(r.created_at) || 0,
  }
}

function toSnake(fields) {
  return (row) => {
    const out = {}
    for (const [k, col] of Object.entries(fields)) {
      if (row[k] !== undefined) out[col] = row[k]
    }
    return out
  }
}
const walletRow = toSnake(WALLET_FIELDS)
const monthRow = toSnake(MONTH_FIELDS)
const categoryRow = toSnake(CAT_FIELDS)
const txRow = toSnake(TX_FIELDS)
const templateRow = toSnake(TEMPLATE_FIELDS)

function throwIfError(r) {
  if (r.error) throw r.error
  return r.data
}

function isMissingTable(err) {
  return !!err && (err.code === 'PGRST205' || /Could not find the table/i.test(err.message || ''))
}

function mapTemplate(r) {
  return {
    id: r.id,
    dayOfMonth: r.day_of_month,
    type: r.type || 'expense',
    amount: r.amount,
    categoryId: r.category_id,
    walletId: r.wallet_id,
    toWalletId: r.to_wallet_id,
    description: r.description,
    active: r.active !== false,
    skipMonths: Array.isArray(r.skip_months) ? r.skip_months : [],
    createdAt: Number(r.created_at) || 0,
  }
}

function mapBudgetTemplate(r) {
  return {
    id: r.id,
    name: r.name,
    categories: Array.isArray(r.categories) ? r.categories : [],
    createdAt: Number(r.created_at) || 0,
  }
}

// Fetch every row in bounded pages, with deterministic order.
export async function fetchPages(query, pageSize = 500) {
  const rows = []
  while (true) {
    const result = await query().range(rows.length, rows.length + pageSize - 1)
    if (result.error) throw result.error
    const page = result.data || []
    rows.push(...page)
    if (!page.length || (Number.isInteger(result.count) ? rows.length >= result.count : page.length < pageSize)) return rows
  }
}

export async function loadAll(uid, _attempt = 0) {
  needClient()
  const read = (table) => fetchPages(() => supabase.from(table).select('*', { count: 'exact' }).eq('user_id', uid).order('id'))
  const [w, m, c, t, tpl, bt] = await Promise.all(['wallets', 'months', 'categories', 'transactions', 'recurring_templates', 'budget_templates'].map(read))
  if (!w.length || !m.length) {
    if (_attempt >= 1) throw new Error('Gagal menyiapkan data awal akun di Supabase.')
    await ensureSeeded(uid)
    return loadAll(uid, _attempt + 1)
  }
  const wallets = w.filter((x) => !x.deleted).map(mapWallet).sort((a,b) => a.order - b.order)
  const months = Object.fromEntries(m.map((r) => [r.id, { ...mapMonth(r), categories: [], transactions: [] }]))
  for (const r of c) if (months[r.month_id]) months[r.month_id].categories.push(mapCategory(r))
  for (const r of t) if (months[r.month_id]) months[r.month_id].transactions.push(mapTransaction(r))
  const templates = tpl.map(mapTemplate).sort((a,b) => a.dayOfMonth - b.dayOfMonth)
  const budgetTemplates = bt.map(mapBudgetTemplate).sort((a,b) => a.createdAt - b.createdAt)
  const pending = Object.values(months).flatMap(month => recurringTransactions(month, templates, wallets, months).map(tx => ({ id: tx.id, user_id: uid, month_id: month.id, ...txRow(tx) })))
  if (pending.length) {
    throwIfError(await supabase.from('transactions').upsert(pending, { onConflict: 'id,user_id', ignoreDuplicates: true }))
    // Reload committed rows, including a concurrent client's entries.
    for (const m of Object.values(months)) m.transactions = []
    for (const r of await read('transactions')) if (months[r.month_id]) months[r.month_id].transactions.push(mapTransaction(r))
  }
  for (const month of Object.values(months)) {
    month.categories.sort((a,b) => a.order - b.order)
    month.transactions.sort((a,b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id))
  }
  return { wallets, months, templates, budgetTemplates }
}

export async function applyRecurring(uid) { await loadAll(uid) }

// --- auth ---
function mapUser(u) {
  return {
    uid: u.id,
    email: u.email || '',
    displayName: u.user_metadata?.display_name || (u.email || '').split('@')[0] || 'User',
  }
}

export function onAuthChange(cb) {
  needClient()
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    const u = session?.user || null
    cb(u ? mapUser(u) : null)
  })
  return data?.subscription?.unsubscribe
}

export async function signIn(email, password) {
  needClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  return mapUser(data.user)
}

export async function signUp(email, password, displayName) {
  needClient()
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName || '' } },
  })
  if (error) throw error
  if (!data.session) throw new Error('Akun dibuat. Silakan cek email untuk konfirmasi, lalu masuk.')
  return mapUser(data.user)
}

export async function signOut() {
  needClient()
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i)
        if (key && (key.startsWith('gmm_cache_') || key.startsWith('gmm:notification'))) {
          localStorage.removeItem(key)
        }
      }
    } catch {}
  }
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

export async function resetPassword(email) {
  needClient()
  const { error } = await supabase.auth.resetPasswordForEmail(email)
  if (error) throw error
}

export async function ensureSeeded(uid) {
  needClient()
  const mId = monthIdOf(new Date())

  const { count: walletCount, error: wErr } = await supabase
    .from('wallets')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', uid)
  if (wErr) throw wErr

  const { count: monthCount, error: mErr } = await supabase
    .from('months')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', uid)
  if (mErr) throw mErr

  if (walletCount === 0) {
    const wallets = defaultWallets().map((w) => ({
      id: w.id,
      user_id: uid,
      name: w.name,
      color: w.color,
      opening_balance: w.openingBalance,
      sort_order: w.order,
      deleted: false,
    }))
    const res = await supabase.from('wallets').upsert(wallets).select()
    if (res.error) throw res.error
  }

  if (monthCount === 0) await ensureMonth(uid, mId)
}

// --- subscriptions ---
export function channelName(table, uid, scope = '') {
  return `gmm-${table}-${uid}${scope ? '-' + scope : ''}`
}

// --- wallets ---
export async function setWallet(uid, w) {
  needClient()
  return throwIfError(
    await supabase.from('wallets').upsert({ id: w.id, user_id: uid, ...walletRow(w) }),
  )
}
export async function updateWallet(uid, id, patch) {
  needClient()
  return throwIfError(
    await supabase.from('wallets').update(walletRow(patch)).eq('id', id).eq('user_id', uid).select('id').single(),
  )
}
export async function removeWallet(uid, id) {
  needClient()
  return throwIfError(
    await supabase.from('wallets').update({ deleted: true }).eq('id', id).eq('user_id', uid),
  )
}

// --- months ---
export async function setMonth(uid, month) {
  needClient()
  const incomesToSave = [
    ...(Array.isArray(month.incomes) ? month.incomes.filter((x) => !x?._carryOverWalletId && !x?._carryOvers) : []),
    ...(month.carryOverWalletId ? [{ _carryOverWalletId: month.carryOverWalletId }] : []),
    ...(Array.isArray(month.carryOvers) && month.carryOvers.length > 0 ? [{ _carryOvers: month.carryOvers }] : []),
  ]
  const row = monthRow({ ...month, incomes: incomesToSave })
  return throwIfError(await supabase.from('months').upsert({ id: month.id, user_id: uid, ...row }))
}
export async function ensureMonth(uid, mId) {
  needClient()
  const blank = createBlankMonth(mId)
  return createNextMonth(uid, mId, 0, blank.categories, null, [])
}
export async function createNextMonth(uid, mId, carryOver, cats, carryOverWalletId, carryOvers) {
  needClient()
  const blank = createBlankMonth(mId)
  const finalWalletId = carryOverWalletId || null
  const finalCarryOvers = Array.isArray(carryOvers) && carryOvers.length ? carryOvers : (carryOver ? [{ walletId: finalWalletId, amount: carryOver }] : [])
  const incomes = [
    ...(finalWalletId ? [{ _carryOverWalletId: finalWalletId }] : []),
    ...(finalCarryOvers.length ? [{ _carryOvers: finalCarryOvers }] : []),
  ]
  throwIfError(await supabase.rpc('zheabraa_create_month', {
    p_month: { id: mId, label: blank.label, carry_over: carryOver || 0, carry_over_wallet_id: finalWalletId, incomes, created_at: blank.createdAt },
    p_categories: (cats?.length ? cats : blank.categories).map(c => ({ id: c.id, ...categoryRow(c) })),
  }))
}

// --- recurring templates ---
export async function addTemplate(uid, t) {
  needClient()
  const res = await supabase.from('recurring_templates').upsert({ id: t.id, user_id: uid, ...templateRow(t) })
  if (res.error) throw res.error
  return res.data
}
export async function updateTemplate(uid, id, patch) {
  needClient()
  const res = await supabase
    .from('recurring_templates')
    .update(templateRow(patch))
    .eq('id', id)
    .eq('user_id', uid)
  if (res.error) throw res.error
  return res.data
}
export async function removeTemplate(uid, id) {
  needClient()
  const res = await supabase.from('recurring_templates').delete().eq('id', id).eq('user_id', uid)
  if (res.error) throw res.error
  return res.data
}

// --- monthly budget templates ---
export async function addBudgetTemplate(uid, template) {
  needClient()
  const res = await supabase.from('budget_templates').upsert({
    id: template.id,
    user_id: uid,
    name: template.name,
    categories: template.categories || [],
    created_at: template.createdAt || Date.now(),
  })
  if (res.error) throw res.error
  return res.data
}
export async function removeBudgetTemplate(uid, id) {
  needClient()
  const res = await supabase.from('budget_templates').delete().eq('id', id).eq('user_id', uid)
  if (res.error) throw res.error
  return res.data
}

// --- categories ---
export async function setCategory(uid, mId, cat) {
  needClient()
  return throwIfError(await supabase.from('categories').upsert({ id: cat.id, user_id: uid, month_id: mId, ...categoryRow(cat) }))
}
export async function updateCategory(uid, mId, id, patch) {
  needClient()
  const row = categoryRow(patch)
  if (!Object.keys(row).length) return
  return throwIfError(await supabase.from('categories').update(row).eq('id', id).eq('user_id', uid).eq('month_id', mId).select('id').single())
}
export async function removeCategory(uid, mId, id) {
  needClient()
  const moved = await supabase
    .from('transactions')
    .update({ category_id: null })
    .eq('category_id', id)
    .eq('user_id', uid)
    .eq('month_id', mId)
  if (moved.error) throw moved.error

  const movedTpl = await supabase
    .from('recurring_templates')
    .update({ category_id: null })
    .eq('category_id', id)
    .eq('user_id', uid)
  if (movedTpl.error) throw movedTpl.error

  return throwIfError(
    await supabase
      .from('categories')
      .delete()
      .eq('id', id)
      .eq('user_id', uid)
      .eq('month_id', mId),
  )
}

// --- transactions ---
export async function setTransaction(uid, mId, tx) {
  needClient()
  return throwIfError(
    await supabase.from('transactions').upsert({
      id: tx.id,
      user_id: uid,
      month_id: mId,
      created_at: tx.createdAt || Date.now(),
      ...txRow(tx),
    }),
  )
}
export async function updateTransaction(uid, mId, id, patch) {
  needClient()
  return throwIfError(
    await supabase
      .from('transactions')
      .update(txRow(patch))
      .eq('id', id)
      .eq('user_id', uid)
        .eq('month_id', mId).select('id').single(),
  )
}
export async function removeTransaction(uid, mId, id) {
  needClient()
  return throwIfError(
    await supabase
      .from('transactions')
      .delete()
      .eq('id', id)
      .eq('user_id', uid)
        .eq('month_id', mId).select('id').single(),
  )
}

export async function moveTransaction(uid, mId, id, targetId, newTx) {
  needClient()
  await ensureMonth(uid, targetId)
  return throwIfError(await supabase.from('transactions')
    .update({ month_id: targetId, ...txRow(newTx) })
    .eq('id', id).eq('user_id', uid).eq('month_id', mId).select('id').single())
}

export async function saveGoalTransaction(uid, mId, tx) {
  needClient()
  return throwIfError(await supabase.rpc('zheabraa_save_goal', { p_month: mId, p_id: tx.id, p_category: tx.categoryId, p_wallet: tx.walletId, p_amount: tx.amount, p_kind: tx.goalType, p_date: tx.date, p_description: tx.description, p_created_at: tx.createdAt }))
}

export async function reallocateBudget(uid, mId, fromId, toId, amount) {
  needClient()
  return throwIfError(await supabase.rpc('zheabraa_reallocate_budget', { p_month: mId, p_from: fromId, p_to: toId, p_amount: amount }))
}

export async function resetAll(uid) {
  needClient()
  const t1 = await supabase.from('transactions').delete().eq('user_id', uid)
  if (t1.error && !isMissingTable(t1.error)) throw t1.error

  const t2 = await supabase.from('categories').delete().eq('user_id', uid)
  if (t2.error && !isMissingTable(t2.error)) throw t2.error

  const t3 = await supabase.from('recurring_templates').delete().eq('user_id', uid)
  if (t3.error && !isMissingTable(t3.error)) throw t3.error

  const t4 = await supabase.from('budget_templates').delete().eq('user_id', uid)
  if (t4.error && !isMissingTable(t4.error)) throw t4.error

  const t5 = await supabase.from('months').delete().eq('user_id', uid)
  if (t5.error && !isMissingTable(t5.error)) throw t5.error

  const t6 = await supabase.from('wallets').delete().eq('user_id', uid)
  if (t6.error && !isMissingTable(t6.error)) throw t6.error

  await ensureSeeded(uid)
}

export async function restoreAll(uid, data) {
  needClient()
  const payload = { wallets: data.wallets.map(w => ({ id: w.id, ...walletRow({ name: 'Dompet', color: '#3B82F6', openingBalance: 0, order: 0, ...w }) })), months: [], categories: [], transactions: [], templates: [], budgetTemplates: [] }
  for (const [id, m] of Object.entries(data.months)) {
    payload.months.push({ id, label: m.label || id, carry_over: m.carryOver || 0, carry_over_wallet_id: m.carryOverWalletId || null, note: m.note || '', created_at: m.createdAt || Date.now(), incomes: [...(m.incomes || []).filter(x => !x?._carryOverWalletId && !x?._carryOvers), ...(m.carryOvers?.length ? [{ _carryOvers: m.carryOvers }] : [])] })
    for (const c of m.categories || []) payload.categories.push({ id: c.id, month_id: id, ...categoryRow({ budgetAmount: 0, goalAmount: 0, savedAmount: 0, color: '#8B5CF6', order: 0, ...c }) })
    for (const t of m.transactions || []) payload.transactions.push({ id: t.id, month_id: id, ...txRow({ createdAt: Date.now(), description: '', ...t, goalType: t.goalType || (isGoalDeposit(t) ? 'deposit' : isGoalWithdraw(t) ? 'withdraw' : null) }) })
  }
  payload.templates = (data.templates || []).map(t => ({ id: t.id, ...templateRow({ dayOfMonth: 1, type: 'expense', active: true, skipMonths: [], description: '', createdAt: Date.now(), ...t }) }))
  payload.budgetTemplates = (data.budgetTemplates || []).map(t => ({ id: t.id, name: t.name, categories: t.categories || [], created_at: t.createdAt || Date.now() }))
  return throwIfError(await supabase.rpc('zheabraa_restore_backup', { p_data: payload }))
}

export default {
  mode: 'supabase',
  onAuthChange,
  signIn,
  signUp,
  signOut,
  ensureSeeded,
  resetAll,
  restoreAll,
  loadAll,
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
  addTemplate,
  updateTemplate,
  removeTemplate,
  addBudgetTemplate,
  removeBudgetTemplate,
  applyRecurring,
  resetPassword,
}
