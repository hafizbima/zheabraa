import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react'
import backend from './backend.js'
import { useAuth } from './AuthContext.jsx'
import { useData } from './DataContext.jsx'
import { monthIdOf, addMonths, labelOf, todayISO } from '../lib/dates.js'
import { uid, slugify } from '../lib/id.js'
import { carryOverAmount, isGoalDeposit, isGoalWithdraw, savingsNeedsReview } from '../lib/calc.js'
import { rolloverCategories } from '../lib/rollover.js'
import { createBlankMonth } from './defaults.js'

const MonthContext = createContext(null)

// identitas kategori stabil antar bulan: key (slug) bila ada, fallback nama
const catKey = (c) => (c && (c.key || c.name)) || ''

export function MonthProvider({ children }) {
  const { user, authReady } = useAuth()
  const { wallets, walletsReceived, months, setMonths, mutate, notify } = useData()
  const [currentMonthId, setCurrentMonthId] = useState(() => monthIdOf(new Date()))

  const monthIds = Object.keys(months)
  // ponytail: fallback ke bulan terbaru bila bulan kalender belum ada; tinjau ulang bila pengguna perlu selalu membuka bulan kosong saat ini
  const activeMonthId = months[currentMonthId]
    ? currentMonthId
    : [...monthIds].sort().reverse()[0] || currentMonthId
  const currentMonth = months[activeMonthId]
  const ready =
    authReady &&
    (!user || (walletsReceived && (!monthIds.length || (!!currentMonth?.categories && !!currentMonth?.transactions))))

  useEffect(() => {
    if (!user || !walletsReceived) return
    const ids = Object.keys(months)
    if (ids.length === 0) {
      mutate(backend.ensureMonth(user.uid, currentMonthId), 'Gagal menyiapkan bulan')
    } else if (!months[currentMonthId]) {
      const latest = [...ids].sort().reverse()[0]
      if (latest && latest !== currentMonthId) setCurrentMonthId(latest)
    }
  }, [user, walletsReceived, months])

  // --- month meta helper ---
  const monthMeta = useCallback(
    (mId) => {
      const m = months[mId]
      return {
        id: mId,
        label: m?.label || labelOf(mId),
        carryOver: m?.carryOver || 0,
        carryOverWalletId: m?.carryOverWalletId || null,
        carryOvers: m?.carryOvers || (m?.carryOver ? [{ walletId: m?.carryOverWalletId || null, amount: m?.carryOver }] : []),
        incomes: m?.incomes || [],
        note: m?.note || '',
        createdAt: m?.createdAt || Date.now(),
      }
    },
    [months],
  )

  const switchMonth = useCallback(
    async (mId) => {
      if (!user) return
      if (months[mId] || await mutate(backend.ensureMonth(user.uid, mId), 'Gagal menyiapkan bulan')) setCurrentMonthId(mId)
    },
    [user, months, mutate],
  )

  const startNewMonth = useCallback(async (optionsOrTemplate = null) => {
    if (!user) return
    const cur = months[activeMonthId]
    const nextId = addMonths(activeMonthId, 1)
    const carry = cur ? carryOverAmount(cur) : 0
    const carryWalletId = cur?.carryOverWalletId || (wallets.length === 1 ? wallets[0]?.id : null)
    const carryOvers = carry ? [{ walletId: carryWalletId, amount: carry }] : []
    if (cur?.categories?.some(savingsNeedsReview)) {
      notify('Saldo tabungan lama perlu diklasifikasikan sebelum membuat bulan baru.', 'error')
      return false
    }
    const cats = rolloverCategories(cur, optionsOrTemplate)
    const ok = await mutate(backend.createNextMonth(user.uid, nextId, carry, cats, carryWalletId, carryOvers), 'Gagal membuat bulan baru')
    if (ok) setCurrentMonthId(nextId)
    return ok
  }, [user, months, activeMonthId, wallets, mutate, notify])

  const saveBudgetTemplate = useCallback(
    (name) => {
      if (!user || !name?.trim()) return Promise.resolve()
      const categories = (currentMonth?.categories || []).map((c, order) => ({
        key: c.key || slugify(c.name),
        name: c.name,
        budgetAmount: c.budgetAmount || 0,
        goalAmount: c.goalAmount || 0,
        goalDeadline: c.goalDeadline || '',
        pocketType: c.pocketType || null,
        walletId: c.walletId || null,
        color: c.color,
        order,
      }))
      return mutate(
        backend.addBudgetTemplate(user.uid, { id: uid(), name: name.trim(), categories, createdAt: Date.now() }),
        'Gagal menyimpan template budget',
      )
    },
    [user, currentMonth, mutate],
  )

  const removeBudgetTemplate = useCallback(
    (id) => {
      if (!user) return Promise.resolve()
      return mutate(backend.removeBudgetTemplate(user.uid, id), 'Gagal menghapus template budget')
    },
    [user, mutate],
  )

  // Incomes (transaksi type='income', satu sumber kebenaran, masuk Riwayat)
  const addIncome = useCallback(
    (mId, data) => {
      if (!user) return
      const tx = {
        id: uid(),
        createdAt: Date.now(),
        date: `${mId}-01`,
        type: 'income',
        amount: data.amount || 0,
        categoryId: null,
        walletId: data.walletId || wallets[0]?.id || null,
        toWalletId: null,
        description: data.label || 'Pemasukan',
      }
      // Optimistic update: langsung muncul seketika (0ms)
      setMonths((prev) => {
        const m = prev[mId] || { ...createBlankMonth(mId), categories: [] }
        return {
          ...prev,
          [mId]: {
            ...m,
            transactions: [tx, ...(m.transactions || [])],
          },
        }
      })
      return mutate(backend.setTransaction(user.uid, mId, tx), 'Gagal menyimpan pemasukan')
    },
    [user, wallets, setMonths, mutate],
  )

  const updateIncome = useCallback(
    (mId, incomeId, patch) => {
      if (!user) return
      setMonths((prev) => {
        const m = prev[mId]
        if (!m) return prev
        return {
          ...prev,
          [mId]: {
            ...m,
            transactions: (m.transactions || []).map((t) =>
              t.id === incomeId
                ? {
                    ...t,
                    ...(patch.label !== undefined ? { description: patch.label } : {}),
                    ...(patch.amount !== undefined ? { amount: patch.amount } : {}),
                    ...(patch.walletId !== undefined ? { walletId: patch.walletId } : {}),
                  }
                : t,
            ),
          },
        }
      })
      return mutate(
        backend.updateTransaction(user.uid, mId, incomeId, { description: patch.label, amount: patch.amount, ...(patch.walletId ? { walletId: patch.walletId } : {}) }),
        'Gagal mengubah pemasukan',
      )
    },
    [user, mutate, setMonths],
  )

  const removeIncome = useCallback(
    (mId, incomeId) => {
      if (!user) return
      // Optimistic remove
      setMonths((prev) => {
        const m = prev[mId]
        if (!m) return prev
        return {
          ...prev,
          [mId]: {
            ...m,
            transactions: (m.transactions || []).filter((t) => t.id !== incomeId),
          },
        }
      })
      return mutate(backend.removeTransaction(user.uid, mId, incomeId), 'Gagal menghapus pemasukan')
    },
    [user, setMonths, mutate],
  )

  const setCarryOver = useCallback(
    (mId, value, walletId, carryOvers) => {
      if (!user) return
      const currentMeta = monthMeta(mId)
      const targetWalletId =
        walletId !== undefined
          ? walletId
          : (currentMeta.carryOverWalletId || (wallets.length === 1 ? wallets[0]?.id : null))

      const targetCarryOvers = Array.isArray(carryOvers)
        ? carryOvers
        : (value ? [{ walletId: targetWalletId, amount: value }] : [])

      setMonths((prev) => {
        const m = prev[mId] || { ...createBlankMonth(mId), categories: [] }
        return {
          ...prev,
          [mId]: {
            ...m,
            carryOver: value,
            carryOverWalletId: targetWalletId,
            carryOvers: targetCarryOvers,
          },
        }
      })

      return mutate(
        backend.setMonth(user.uid, {
          ...currentMeta,
          carryOver: value,
          carryOverWalletId: targetWalletId,
          carryOvers: targetCarryOvers,
        }),
        'Gagal menyimpan carry-over',
      )
    },
    [user, monthMeta, wallets, setMonths, mutate],
  )

  const setMonthNote = useCallback(
    (mId, note) => {
      if (!user) return
      return mutate(backend.setMonth(user.uid, { ...monthMeta(mId), note: note || '' }), 'Gagal menyimpan catatan')
    },
    [user, monthMeta, mutate],
  )

  // --- wallets ---
  const addWallet = useCallback(
    (data) => {
      if (!user) return
      const w = {
        id: uid(),
        name: data.name || 'Dompet',
        color: data.color,
        openingBalance: data.openingBalance || 0,
        order: wallets.length,
      }
      return mutate(backend.setWallet(user.uid, w), 'Gagal menambah dompet')
    },
    [user, wallets, mutate],
  )

  const updateWallet = useCallback(
    (id, patch) => {
      if (!user) return
      return mutate(backend.updateWallet(user.uid, id, patch), 'Gagal mengubah dompet')
    },
    [user, mutate],
  )

  const deleteWallet = useCallback(
    (id) => {
      if (!user) return
      return mutate(backend.removeWallet(user.uid, id), 'Gagal menghapus dompet')
    },
    [user, mutate],
  )

  // --- categories ---
  const addCategory = useCallback(
    (mId, data) => {
      if (!user) return
      const cats = months[mId]?.categories || []
      const cat = {
        id: uid(),
        name: data.name,
        key: slugify(data.name),
        budgetAmount: data.budgetAmount || 0,
        goalAmount: data.goalAmount || 0,
        goalDeadline: data.goalDeadline || null,
        savedAmount: data.savedAmount || 0,
        virtualSavedAmount: data.virtualSavedAmount !== undefined ? data.virtualSavedAmount : (data.savedAmount > 0 ? null : 0),
        walletId: data.walletId || null,
        pocketType: data.pocketType || null,
        color: data.color,
        order: cats.length,
      }
      setMonths((prev) => {
        const m = prev[mId]
        if (!m) return prev
        return {
          ...prev,
          [mId]: {
            ...m,
            categories: [...(m.categories || []), cat],
          },
        }
      })
      return mutate(backend.setCategory(user.uid, mId, cat), 'Gagal menambah kategori')
    },
    [user, months, wallets, setMonths, mutate],
  )

  const updateCategory = useCallback(
    (mId, categoryId, patch) => {
      if (!user) return Promise.resolve()
      // Optimistic update kategori / budget
      setMonths((prev) => {
        const m = prev[mId]
        if (!m) return prev
        return {
          ...prev,
          [mId]: {
            ...m,
            categories: (m.categories || []).map((c) => (c.id === categoryId ? { ...c, ...patch } : c)),
          },
        }
      })
      return mutate(backend.updateCategory(user.uid, mId, categoryId, patch), 'Gagal mengubah kategori')
    },
    [user, setMonths, mutate],
  )

  const removeCategory = useCallback(
    (mId, categoryId) => {
      if (!user) return
      const current = months[mId]
      const cat = current?.categories?.find(c => c.id === categoryId)
      if (cat?.savedAmount > 0 || current?.transactions?.some(t => t.categoryId === categoryId && (isGoalDeposit(t) || isGoalWithdraw(t)))) {
        notify('Pocket dengan saldo atau riwayat tabungan tidak dapat dihapus.', 'error')
        return Promise.resolve(false)
      }
      setMonths((prev) => {
        const m = prev[mId]
        if (!m) return prev
        return {
          ...prev,
          [mId]: {
            ...m,
            categories: (m.categories || []).filter((c) => c.id !== categoryId),
            transactions: (m.transactions || []).map((t) => (t.categoryId === categoryId ? { ...t, categoryId: null } : t)),
          },
        }
      })
      return mutate(backend.removeCategory(user.uid, mId, categoryId), 'Gagal menghapus kategori')
    },
    [user, months, setMonths, mutate, notify],
  )

  // --- transactions ---
  const addTransaction = useCallback(
    (mId, data) => {
      if (!user) return
      if (isGoalDeposit(data) || isGoalWithdraw(data)) {
        notify('Gunakan fitur Tabungan untuk mencatat setoran atau penarikan.', 'error')
        return Promise.resolve(false)
      }
      const targetId = data.date ? data.date.slice(0, 7) : mId
      let resolvedCatId = data.categoryId
      if (resolvedCatId && targetId !== mId) {
        const sourceCat = Object.values(months)
          .flatMap((mm) => mm.categories || [])
          .find((c) => c.id === resolvedCatId)
        if (sourceCat) {
          const targetCats = months[targetId]?.categories || []
          const match = targetCats.find((c) => catKey(c) === catKey(sourceCat))
          resolvedCatId = match ? match.id : null
        }
      }
      const finalWalletId = data.walletId || wallets[0]?.id || null
      const tx = { id: uid(), createdAt: Date.now(), ...data, walletId: finalWalletId, categoryId: resolvedCatId }

      // Optimistic update: langsung terlihat di UI seketika
      setMonths((prev) => {
        const targetMonth = prev[targetId] || { ...createBlankMonth(targetId), categories: [] }
        return {
          ...prev,
          [targetId]: {
            ...targetMonth,
            transactions: [tx, ...(targetMonth.transactions || [])],
          },
        }
      })

      const save = targetId !== mId
        ? backend.ensureMonth(user.uid, targetId).then(() => backend.setTransaction(user.uid, targetId, tx))
        : backend.setTransaction(user.uid, targetId, tx)
      return mutate(save, 'Gagal menyimpan transaksi')
    },
    [user, months, wallets, setMonths, mutate, notify],
  )

  const updateTransaction = useCallback(
    (mId, txId, patch) => {
      if (!user) return
      const existing = months[mId]?.transactions?.find((t) => t.id === txId)
      if (isGoalDeposit(existing) || isGoalWithdraw(existing)) {
        notify('Transaksi tabungan tidak dapat diubah. Buat setoran atau penarikan koreksi.', 'error')
        return Promise.resolve(false)
      }
      if (isGoalDeposit(patch) || isGoalWithdraw(patch)) { notify('Gunakan fitur Tabungan untuk setoran atau penarikan.', 'error'); return Promise.resolve(false) }
      const targetId = patch.date ? patch.date.slice(0, 7) : mId
      if (targetId !== mId) {
        const oldTx = months[mId]?.transactions?.find((t) => t.id === txId)
        if (oldTx) {
          let resolvedCatId = patch.categoryId !== undefined ? patch.categoryId : oldTx.categoryId
          if (resolvedCatId) {
            const sourceCat = Object.values(months)
              .flatMap((mm) => mm.categories || [])
              .find((c) => c.id === resolvedCatId)
            const targetCats = months[targetId]?.categories || []
            const match = sourceCat ? targetCats.find((c) => catKey(c) === catKey(sourceCat)) : null
            if (sourceCat && !match) resolvedCatId = null
            else if (match) resolvedCatId = match.id
          }
          const newTx = { ...oldTx, ...patch, categoryId: resolvedCatId }
          // ponytail: move 2 langkah berurutan di client; upgrade ke RPC atomik bila ada insiden partial move di produksi
          return mutate(backend.moveTransaction(user.uid, mId, txId, targetId, newTx), 'Gagal menyimpan transaksi')
        }
      }
      // Optimistic update transaksi
      setMonths((prev) => {
        const m = prev[mId]
        if (!m) return prev
        return {
          ...prev,
          [mId]: {
            ...m,
            transactions: (m.transactions || []).map((t) => (t.id === txId ? { ...t, ...patch } : t)),
          },
        }
      })
      return mutate(backend.updateTransaction(user.uid, mId, txId, patch), 'Gagal menyimpan transaksi')
    },
    [user, months, setMonths, mutate, notify],
  )

  const removeTransaction = useCallback(
    (mId, txId) => {
      if (!user) return
      const existing = months[mId]?.transactions?.find((t) => t.id === txId)
      if (isGoalDeposit(existing) || isGoalWithdraw(existing)) {
        notify('Transaksi tabungan tidak dapat dihapus. Buat setoran atau penarikan koreksi.', 'error')
        return Promise.resolve(false)
      }
      if (existing?.id.startsWith('recur-')) { notify('Transaksi berulang otomatis tidak dapat dihapus; ubah nominal atau nonaktifkan template untuk jadwal berikutnya.', 'error'); return Promise.resolve(false) }
      // Optimistic remove
      setMonths((prev) => {
        const m = prev[mId]
        if (!m) return prev
        return {
          ...prev,
          [mId]: {
            ...m,
            transactions: (m.transactions || []).filter((t) => t.id !== txId),
          },
        }
      })
      return mutate(backend.removeTransaction(user.uid, mId, txId), 'Gagal menghapus transaksi')
    },
    [user, months, setMonths, mutate, notify],
  )

  const changeGoal = useCallback((mId, categoryId, amount, walletId, description, kind) => {
    const cat = months[mId]?.categories?.find((c) => c.id === categoryId)
    if (!user || !cat || !Number.isSafeInteger(amount) || amount <= 0) return Promise.resolve(false)
    if (mId !== monthIdOf(new Date())) {
      notify('Setoran dan penarikan tabungan hanya dapat dicatat pada bulan kalender saat ini.', 'error')
      return Promise.resolve(false)
    }
    const wallet = walletId || cat.walletId || wallets[0]?.id
    if (!wallet) { notify('Pilih dompet terlebih dahulu.', 'error'); return Promise.resolve(false) }
    const desc = description?.trim() ? `${description.trim()} [goal-${kind}]` : `${kind === 'deposit' ? 'Menabung ke' : 'Pakai tabungan'} ${cat.name}`
    return mutate(backend.saveGoalTransaction(user.uid, mId, {
      id: uid(), createdAt: Date.now(), date: todayISO(), type: 'expense', amount,
      categoryId, goalType: kind, walletId: wallet, description: desc,
    }), 'Gagal menyimpan transaksi tabungan')
  }, [user, months, wallets, mutate, notify])

  const saveToGoal = useCallback((mId, categoryId, amount, walletId, description) => changeGoal(mId, categoryId, amount, walletId, description, 'deposit'), [changeGoal])
  const useGoal = useCallback((mId, categoryId, amount, description, walletId) => changeGoal(mId, categoryId, amount, walletId, description, 'withdraw'), [changeGoal])
  const reallocateBudget = useCallback((mId, fromId, toId, amount) => user ? mutate(backend.reallocateBudget(user.uid, mId, fromId, toId, amount), 'Gagal memindahkan budget') : Promise.resolve(false), [user, mutate])

  // --- recurring templates ---
  const addTemplate = useCallback(
    (data) => {
      if (!user) return
      const t = {
        id: uid(),
        dayOfMonth: data.dayOfMonth || 1,
        type: data.type === 'income' || data.type === 'bill' || data.type === 'transfer' ? data.type : 'expense',
        amount: data.amount || 0,
        categoryId: data.categoryId || null,
        walletId: data.walletId || null,
        toWalletId: data.toWalletId || null,
        description: data.description || '',
        active: data.active !== false,
        skipMonths: Array.isArray(data.skipMonths) ? data.skipMonths : [],
        createdAt: Date.now(),
      }
      return mutate(
        backend.addTemplate(user.uid, t),
        'Gagal menyimpan template',
      )
    },
    [user, currentMonthId, mutate],
  )

  const updateTemplate = useCallback(
    (id, patch) => {
      if (!user) return
      return mutate(
        backend.updateTemplate(user.uid, id, patch),
        'Gagal menyimpan template',
      )
    },
    [user, currentMonthId, mutate],
  )

  const removeTemplate = useCallback(
    (id) => {
      if (!user) return
      return mutate(backend.removeTemplate(user.uid, id), 'Gagal menghapus template')
    },
    [user, mutate],
  )

  const value = useMemo(
    () => ({
      ready,
      currentMonthId: activeMonthId,
      currentMonth,
      switchMonth,
      startNewMonth,
      saveBudgetTemplate,
      removeBudgetTemplate,
      addWallet,
      updateWallet,
      deleteWallet,
      addIncome,
      updateIncome,
      removeIncome,
      setCarryOver,
      setMonthNote,
      addCategory,
      updateCategory,
      removeCategory,
      addTransaction,
      updateTransaction,
      removeTransaction,
      saveToGoal,
      useGoal,
      reallocateBudget,
      addTemplate,
      updateTemplate,
      removeTemplate,
    }),
    [
      ready, activeMonthId, currentMonth,
      switchMonth, startNewMonth, saveBudgetTemplate, removeBudgetTemplate,
      addWallet, updateWallet, deleteWallet,
      addIncome, updateIncome, removeIncome, setCarryOver, setMonthNote,
      addCategory, updateCategory, removeCategory,
      addTransaction, updateTransaction, removeTransaction, saveToGoal, useGoal, reallocateBudget,
      addTemplate, updateTemplate, removeTemplate,
    ],
  )

  return <MonthContext.Provider value={value}>{children}</MonthContext.Provider>
}

export function useMonth() {
  return useContext(MonthContext)
}
