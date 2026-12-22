import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store/StoreContext.jsx'
import { formatRupiah } from '../lib/money.js'
import { isGoalDeposit, isGoalWithdraw, withdrawalWalletCredit } from '../lib/calc.js'
import { formatDate, labelOf, todayISO } from '../lib/dates.js'
import { haptic } from '../lib/haptics.js'
import Confirm from './Confirm.jsx'
import Modal from './Modal.jsx'
import { DateRangePicker } from './ui/DateRangePicker.jsx'
import { btn } from '../lib/buttons.js'
import { parseTransactionCSV, sanitizeCSVCell } from '../lib/csv.js'

function downloadCSV(filename, rows) {
  const csv = rows
    .map((r) => r.map((v) => `"${sanitizeCSVCell(v).replace(/"/g, '""')}"`).join(','))
    .join('\n')
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export default function TransactionList({ onEditTx }) {
  const { months, currentMonthId, switchMonth, removeTransaction, addTransaction, notify, wallets } = useStore()

  const monthIds = Object.keys(months).sort().reverse()
  const [searchScope, setSearchScope] = useState('month') // 'month' | 'all'
  const month = months[currentMonthId] || { id: currentMonthId }

  const [search, setSearch] = useState('')
  const [filterCategory, setFilterCategory] = useState('all')
  const [filterWallet, setFilterWallet] = useState('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  // Sub-dialog state machine:
  // null | { type: 'DELETE_CONFIRM', mId, id }
  //      | { type: 'CSV_IMPORT', stage: 'preview' | 'importing', rows: any[], errors: string[] }
  const [subDialog, setSubDialog] = useState(null)
  const importRef = useRef(null)
  const [visibleCount, setVisibleCount] = useState(30)
  const sentinelRef = useRef(null)

  useEffect(() => {
    setFromDate('')
    setToDate('')
  }, [currentMonthId])

  useEffect(() => {
    setVisibleCount(30)
  }, [currentMonthId, search, filterCategory, filterWallet, fromDate, toDate])


  const txs = month.transactions || []
  const categories = month.categories || []

  const catName = (t, monthCats = categories) =>
    t.type === 'transfer'
      ? 'Transfer Dompet'
      : t.type === 'income'
        ? 'Pemasukan'
        : t.categoryId == null
          ? 'Uang Bebas'
          : monthCats.find((c) => c.id === t.categoryId)?.name || '-'
  const catColor = (t, monthCats = categories) =>
    t.type === 'transfer'
      ? '#0ea5e9'
      : t.type === 'income'
        ? '#55db9c'
        : t.categoryId == null
          ? '#64748b'
          : monthCats.find((c) => c.id === t.categoryId)?.color || '#64748b'
  const walletName = (id) => (id ? wallets.find((w) => w.id === id)?.name || '-' : null)

  const hasFilter =
    filterCategory !== 'all' ||
    filterWallet !== 'all' ||
    !!fromDate ||
    !!toDate ||
    search.trim() !== ''

  const resetFilters = () => {
    setSearch('')
    setFilterCategory('all')
    setFilterWallet('all')
    setFromDate('')
    setToDate('')
  }

  const openImport = async (file) => {
    if (!file) return
    try {
      const result = parseTransactionCSV(await file.text())
      setSubDialog({
        type: 'CSV_IMPORT',
        stage: 'preview',
        rows: result.rows,
        errors: result.errors,
      })
    } catch (e) {
      notify(e?.message || 'CSV tidak dapat dibaca')
    }
  }

  const findByName = (items, name) => {
    const q = String(name || '').trim().toLowerCase()
    return q ? items.find((item) => item.name?.trim().toLowerCase() === q) : null
  }

  const importTransactions = async () => {
    if (!subDialog || subDialog.type !== 'CSV_IMPORT') return
    const { rows } = subDialog
    setSubDialog((prev) => (prev ? { ...prev, stage: 'importing' } : null))
    let imported = 0
    let skipped = 0
    let failed = 0
    const seen = new Set()
    try {
      for (const row of rows) {
        const targetId = row.date.slice(0, 7)
        const targetMonth = months[targetId]
        const targetCategories = targetMonth?.categories || []
        const category = findByName(targetCategories, row.categoryName)
        const wallet = findByName(wallets, row.walletName)
        const toWallet = findByName(wallets, row.toWalletName)
        const key = `${targetId}|${row.date}|${row.type}|${row.amount}|${row.description.trim().toLowerCase()}`
        const existing = (targetMonth?.transactions || []).some(
          (tx) => `${targetId}|${tx.date}|${tx.type}|${tx.amount}|${(tx.description || '').trim().toLowerCase()}` === key,
        )
        if (existing || seen.has(key)) {
          skipped += 1
          continue
        }
        if (row.type === 'transfer' && (!wallet || !toWallet || wallet.id === toWallet.id)) {
          failed += 1
          continue
        }
        seen.add(key)
        const ok = await addTransaction(currentMonthId, {
          date: row.date,
          type: row.type,
          amount: row.amount,
          categoryId: row.type === 'transfer' ? null : category?.id || null,
          walletId: wallet?.id || wallets[0]?.id || null,
          toWalletId: row.type === 'transfer' ? toWallet?.id || null : null,
          description: row.description,
        })
        if (ok) imported += 1
        else failed += 1
      }
      setSubDialog(null)
      notify(`${imported} transaksi diimpor${skipped ? `, ${skipped} duplikat dilewati` : ''}${failed ? `, ${failed} gagal` : ''}`, failed ? 'error' : 'success')
    } finally {
      setSubDialog((prev) => (prev && prev.type === 'CSV_IMPORT' && prev.stage === 'importing' ? { ...prev, stage: 'preview' } : prev))
    }
  }

  const isGlobal = searchScope === 'all' && search.trim() !== ''

  // pencarian lintas bulan jika mode Semua Bulan aktif
  const globalResults = useMemo(() => {
    if (!isGlobal) return []
    const q = search.trim().toLowerCase()
    const out = []
    for (const mId of Object.keys(months)) {
      for (const t of months[mId]?.transactions || []) {
        if ((t.description || '').toLowerCase().includes(q)) out.push({ mId, tx: t })
      }
    }
    return out.sort((a, b) => (a.tx.date === b.tx.date ? b.tx.createdAt - a.tx.createdAt : a.tx.date < b.tx.date ? 1 : -1))
  }, [isGlobal, search, months])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return txs
      .filter((t) => {
        if (filterCategory === 'free') {
          if (t.categoryId != null || t.type === 'transfer' || t.type === 'income') return false
        } else if (filterCategory === 'income') {
          if (t.type !== 'income') return false
        } else if (filterCategory === 'tabungan') {
          if (!isGoalDeposit(t) && !isGoalWithdraw(t)) return false
        } else if (filterCategory !== 'all' && t.categoryId !== filterCategory) {
          return false
        }
        if (
          filterWallet === ''
            ? t.walletId != null
            : filterWallet !== 'all' && t.walletId !== filterWallet && t.toWalletId !== filterWallet
        )
          return false
        if (fromDate && t.date < fromDate) return false
        if (toDate && t.date > toDate) return false
        if (q && !(t.description || '').toLowerCase().includes(q)) return false
        return true
      })
      .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1))
  }, [txs, filterCategory, filterWallet, fromDate, toDate, search])

  const spent = filtered
    .filter((t) => t.type === 'expense' && !isGoalWithdraw(t))
    .reduce((a, t) => a + t.amount, 0)
  const refunded = filtered
    .filter((t) => t.type === 'refund' || isGoalWithdraw(t))
    .reduce((a, t) => a + (isGoalWithdraw(t) ? withdrawalWalletCredit(t) : t.amount), 0)

  const input =
    'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-tactile-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'

  const displayedTxs = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount])

  const group = useMemo(() => {
    const grp = {}
    for (const t of displayedTxs) {
      ;(grp[t.date] = grp[t.date] || []).push(t)
    }
    return grp
  }, [displayedTxs])

  useEffect(() => {
    if (visibleCount >= filtered.length) return
    const el = sentinelRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + 30, filtered.length))
        }
      },
      { rootMargin: '200px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [visibleCount, filtered.length])

  return (
    <>
    <div className="space-y-4">
      {/* Filters */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-tactile-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Bulan:</label>
            <select
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 shadow-tactile-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              value={currentMonthId}
              onChange={(e) => switchMonth(e.target.value)}
              aria-label="Bulan transaksi"
            >
              {monthIds.map((m) => (
                <option key={m} value={m}>
                  {labelOf(m)}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                haptic.selection()
                setSearchScope('month')
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-[transform,background-color,color] duration-120 ease-out-expo active:scale-[0.97] ${
                searchScope === 'month'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Bulan Ini
            </button>
            <button
              type="button"
              onClick={() => {
                haptic.selection()
                setSearchScope('all')
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-[transform,background-color,color] duration-120 ease-out-expo active:scale-[0.97] ${
                searchScope === 'all'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Semua Bulan
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <input
            className={input}
            placeholder={searchScope === 'all' ? 'Cari keterangan di semua bulan…' : 'Cari keterangan…'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className={input} value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
            <option value="all">Semua kategori</option>
            <option value="free">Uang Bebas</option>
            <option value="income">Pemasukan</option>
            <option value="tabungan">Tabungan</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select className={input} value={filterWallet} onChange={(e) => setFilterWallet(e.target.value)}>
            <option value="all">Semua dompet</option>
            <option value="">Tanpa dompet</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <DateRangePicker
            from={fromDate}
            to={toDate}
            onChange={({ from, to }) => {
              setFromDate(from)
              setToDate(to)
            }}
            defaultMonth={currentMonthId}
          />
        </div>

        <div className="mt-3.5 flex flex-wrap items-center gap-3 text-xs">
          <span className="rounded-xl bg-rose-50 px-2.5 py-1 text-slate-600 dark:bg-rose-950/30 dark:text-slate-300">
            <span className="font-sans font-bold tabular-nums text-rose-600 dark:text-rose-400">{formatRupiah(spent)}</span> keluar
          </span>
          <span className="rounded-xl bg-teal-50 px-2.5 py-1 text-slate-600 dark:bg-teal-950/30 dark:text-slate-300">
            <span className="font-sans font-bold tabular-nums text-teal-600 dark:text-teal-400">{formatRupiah(refunded)}</span> dana kembali
          </span>
          <span className="rounded-xl bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <span className="font-sans font-bold tabular-nums text-slate-900 dark:text-white">{filtered.length}</span> transaksi
          </span>
          <button
            onClick={() => importRef.current?.click()}
            className={btn.ghost}
          >
            Import CSV
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              openImport(file)
            }}
          />
          <button
            onClick={() => {
              const rows = [['Tanggal', 'Tipe', 'Kategori', 'Dompet', 'Keterangan', 'Nominal']]
              for (const t of filtered) {
                rows.push([
                  t.date,
                  t.type === 'transfer' ? 'Transfer' : isGoalWithdraw(t) ? 'Tarik Tabungan' : isGoalDeposit(t) ? 'Setor Tabungan' : t.type === 'refund' ? 'Refund' : t.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
                  catName(t),
                  t.type === 'transfer'
                    ? `${walletName(t.walletId) || '-'} → ${walletName(t.toWalletId) || '-'}`
                    : walletName(t.walletId) || '-',
                  t.description || '',
                  String(t.amount || 0),
                ])
              }
              downloadCSV(`transaksi-${month?.label || 'bulan'}.csv`, rows)
            }}
            className={btn.ghost}
          >
            Export CSV
          </button>
        </div>
      </section>

      {/* Cari global — hasil dari semua bulan */}
      {isGlobal && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-tactile-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-sans text-base font-bold text-slate-900 dark:text-white">Hasil pencarian "{search.trim()}" (Semua Bulan)</h3>
          {globalResults.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">Tidak ditemukan.</p>
          ) : (
            <div className="mt-3.5 space-y-2">
              {globalResults.map(({ mId, tx }) => {
                const isTransfer = tx.type === 'transfer'
                const isInflow = tx.type === 'refund' || tx.type === 'income' || isGoalWithdraw(tx)
                const monthCats = months[mId]?.categories || []
                return (
                  <div key={tx.id} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 shadow-tactile-sm dark:border-slate-800/80 dark:bg-slate-800/40">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: catColor(tx, monthCats) }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-sans text-sm font-semibold text-slate-900 dark:text-white">{catName(tx, monthCats)}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {formatDate(tx.date)} ({labelOf(mId)})
                        {isTransfer
                          ? ` • ${walletName(tx.walletId) || '-'} → ${walletName(tx.toWalletId) || '-'}`
                          : ` • ${tx.description || '-'}${walletName(tx.walletId) ? ` • ${walletName(tx.walletId)}` : ''}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={`font-sans text-sm font-bold tabular-nums ${isTransfer ? 'text-indigo-600 dark:text-indigo-400' : isInflow ? 'text-teal-600 dark:text-teal-400' : 'text-slate-900 dark:text-white'}`}>
                        {isTransfer ? '⇄ ' : isInflow ? '+' : '−'}{formatRupiah(isGoalWithdraw(tx) ? withdrawalWalletCredit(tx) : tx.amount)}
                      </p>
                      {isGoalWithdraw(tx) && withdrawalWalletCredit(tx) !== tx.amount && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">Tarik {formatRupiah(tx.amount)} · budget {formatRupiah(tx.amount - withdrawalWalletCredit(tx))}</p>
                      )}
                      <div className="mt-1 flex justify-end gap-1">
                        {!isGoalDeposit(tx) && !isGoalWithdraw(tx) && <button onClick={() => onEditTx(mId, tx)} className={btn.subtle}>Ubah</button>}
                        {!isGoalDeposit(tx) && !isGoalWithdraw(tx) && !tx.id.startsWith('recur-') && <button onClick={() => setSubDialog({ type: 'DELETE_CONFIRM', mId, id: tx.id })} className={btn.subtleDanger}>Hapus</button>}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white/50 p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {hasFilter ? 'Tidak ada transaksi yang cocok dengan filter.' : 'Belum ada transaksi di bulan ini.'}
          </p>
          {hasFilter && (
            <button
              onClick={resetFilters}
              className={`${btn.ghost} mt-3`}
            >
              Reset filter
            </button>
          )}
        </div>
      ) : (
        Object.entries(group).map(([date, items]) => (
          <section key={date}>
            <p className="mb-2 px-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              {formatDate(date)}
            </p>
            <div className="space-y-2">
              {items.map((t) => {
                const isTransfer = t.type === 'transfer'
                const isInflow = t.type === 'refund' || t.type === 'income' || isGoalWithdraw(t)
                return (
                  <div
                    key={t.id}
                    className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white p-3.5 transition hover:bg-slate-50/80 dark:border-slate-800/80 dark:bg-slate-900/50 dark:hover:bg-slate-800/50"
                  >
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: catColor(t) }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-sans text-sm font-semibold text-slate-900 dark:text-white">{catName(t)}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {isTransfer
                          ? `${walletName(t.walletId) || '-'} → ${walletName(t.toWalletId) || '-'}${t.description ? ` • ${t.description}` : ''}`
                          : `${t.description || '-'}${walletName(t.walletId) ? ` • ${walletName(t.walletId)}` : ''}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={`font-sans text-sm font-bold tabular-nums ${isTransfer ? 'text-indigo-600 dark:text-indigo-400' : isInflow ? 'text-teal-600 dark:text-teal-400' : 'text-slate-900 dark:text-white'}`}>
                        {isTransfer ? '⇄ ' : isInflow ? '+' : '−'}{formatRupiah(isGoalWithdraw(t) ? withdrawalWalletCredit(t) : t.amount)}
                      </p>
                      {isGoalWithdraw(t) && withdrawalWalletCredit(t) !== t.amount && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">Tarik {formatRupiah(t.amount)} · budget {formatRupiah(t.amount - withdrawalWalletCredit(t))}</p>
                      )}
                      <div className="mt-1 flex justify-end gap-1">
                        {!isGoalDeposit(t) && !isGoalWithdraw(t) && <button
                          onClick={() => onEditTx(currentMonthId || t.date?.slice(0, 7), t)}
                          className={`${btn.subtle} min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 px-2.5 py-1.5`}
                          aria-label={`Ubah transaksi ${t.description || catName(t)}`}
                        >
                          Ubah
                        </button>}
                        {!isGoalDeposit(t) && !isGoalWithdraw(t) && !t.id.startsWith('recur-') && <button
                          onClick={() => setSubDialog({ type: 'DELETE_CONFIRM', mId: currentMonthId || t.date?.slice(0, 7), id: t.id })}
                          className={`${btn.subtleDanger} min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 px-2.5 py-1.5`}
                          aria-label={`Hapus transaksi ${t.description || catName(t)}`}
                        >
                          Hapus
                        </button>}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        ))
      )}

      {filtered.length > visibleCount && (
        <div ref={sentinelRef} className="pt-2 text-center">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => Math.min(prev + 30, filtered.length))}
            className={`${btn.neutral} w-full py-2.5 text-xs font-semibold`}
          >
            Tampilkan lebih banyak ({filtered.length - visibleCount} transaksi tersisa)
          </button>
        </div>
      )}

      {subDialog?.type === 'DELETE_CONFIRM' && (
        <Confirm
          title="Hapus transaksi"
          message="Transaksi ini akan dihapus permanen. Lanjutkan?"
          onCancel={() => setSubDialog(null)}
          onConfirm={async () => {
            haptic.warning()
            if (await removeTransaction(subDialog.mId, subDialog.id)) {
              notify('Transaksi berhasil dihapus')
              setSubDialog(null)
            }
          }}
        />
      )}
    </div>
    {subDialog?.type === 'CSV_IMPORT' && (
      <Modal
        title="Import CSV"
        onClose={() => subDialog.stage !== 'importing' && setSubDialog(null)}
        wide
        footer={
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setSubDialog(null)}
              disabled={subDialog.stage === 'importing'}
              className={btn.neutral}
            >
              Batal
            </button>
            <button
              onClick={importTransactions}
              disabled={subDialog.stage === 'importing' || subDialog.rows.length === 0}
              className={btn.primary}
            >
              {subDialog.stage === 'importing' ? 'Mengimpor…' : 'Impor Transaksi'}
            </button>
          </div>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {subDialog.rows.length} transaksi siap diimpor. Kategori dan dompet dicocokkan berdasarkan nama.
        </p>
        {subDialog.errors.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="font-semibold">{subDialog.errors.length} baris dilewati</p>
            <ul className="mt-1 list-inside list-disc">
              {subDialog.errors.slice(0, 5).map((error) => <li key={error}>{error}</li>)}
            </ul>
          </div>
        )}
        <div className="mt-3 max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700">
          {subDialog.rows.slice(0, 20).map((row, index) => (
            <div key={`${row.date}-${row.description}-${index}`} className="flex items-center justify-between gap-3 border-b border-slate-100 px-3.5 py-2.5 text-xs last:border-0 dark:border-slate-800">
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900 dark:text-white">{row.description}</p>
                <p className="text-slate-500 dark:text-slate-400">{row.date} · {row.categoryName || 'Uang Bebas'}</p>
              </div>
              <p className="shrink-0 font-sans font-bold text-slate-900 dark:text-white">{formatRupiah(row.amount)}</p>
            </div>
          ))}
          {subDialog.rows.length > 20 && <p className="px-3.5 py-2 text-xs text-slate-500 dark:text-slate-400">Menampilkan 20 transaksi pertama.</p>}
        </div>
      </Modal>
    )}
    </>
  )
}
