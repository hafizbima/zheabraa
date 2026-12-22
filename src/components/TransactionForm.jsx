import { useState, useEffect, useRef } from 'react'
import Modal from './Modal.jsx'
import DatePicker from './DatePicker.jsx'
import { useStore } from '../store/StoreContext.jsx'
import { formatRupiah, toInt, formatNumberInput } from '../lib/money.js'
import { todayISO } from '../lib/dates.js'
import { categoryLeft, isSavingCategory } from '../lib/calc.js'
import { haptic } from '../lib/haptics.js'
import { btn } from '../lib/buttons.js'

export default function TransactionForm({ monthId, transaction, prefill, onClose }) {
  const { currentMonth: month, months, wallets, addTransaction, updateTransaction } = useStore()

  const [date, setDate] = useState(transaction?.date || prefill?.date || todayISO())
  const [type, setType] = useState(transaction?.type || prefill?.type || 'expense')
  const [amount, setAmount] = useState(
    transaction ? formatNumberInput(transaction.amount) : prefill?.amount ? formatNumberInput(prefill.amount) : '',
  )
  const [categoryId, setCategoryId] = useState(
    transaction ? transaction.categoryId || 'free' : prefill?.categoryId || 'free',
  )
  const [walletId, setWalletId] = useState(transaction?.walletId || prefill?.walletId || '')
  const [toWalletId, setToWalletId] = useState(transaction?.toWalletId || '')
  const [description, setDescription] = useState(transaction?.description || prefill?.description || '')
  const [error, setError] = useState('')
  const [formStatus, setFormStatus] = useState('idle') // 'idle' | 'submitting' | 'error'
  const submittingRef = useRef(false)
  const isSingle = wallets.length === 1
  const primary = wallets[0] || null

  useEffect(() => {
    if (isSingle && primary && !walletId) setWalletId(primary.id)
  }, [isSingle, primary, walletId])

  const isTransfer = transaction?.type === 'transfer' || type === 'transfer'
  const isIncome = transaction?.type === 'income' || type === 'income'
  const isFree = !isTransfer && !isIncome && categoryId === 'free'
  const targetMonth = date ? date.slice(0, 7) : monthId
  const monthMismatch = targetMonth !== monthId
  const categorySourceMonth = months[targetMonth] || month
  // sisa dana pocket yang dipilih (di bulan tujuan):
  // pocket tabungan (bertarget) → saldo tabungan; pocket biasa → sisa budget
  const selectedCat = !isTransfer && !isIncome && !isFree
    ? (categorySourceMonth?.categories || []).find((c) => c.id === categoryId)
    : null
  const catSisa = selectedCat
    ? categoryLeft(selectedCat, categorySourceMonth?.transactions || [])
    : null
  const amt = toInt(amount)
  const overPocket = selectedCat && amt > 0 && amt > catSisa
  const input =
    'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-sans text-sm text-slate-900 shadow-tactile-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'

  const clearError = () => {
    if (error || formStatus === 'error') {
      setError('')
      setFormStatus('idle')
    }
  }

  const showError = (msg) => {
    haptic.error()
    setFormStatus('error')
    setError(msg)
  }

  const handleTypeSelect = (nextType) => {
    haptic.selection()
    clearError()
    setType(nextType)
    if (nextType !== 'transfer') {
      setToWalletId('')
    }
  }

  const submit = async (e) => {
    e?.preventDefault?.()
    if (submittingRef.current || formStatus === 'submitting') return
    const amt = toInt(amount)
    if (amt <= 0) return showError('Nominal harus lebih dari 0')
    if (!date) return showError('Tanggal wajib diisi')
    if (wallets.length === 0) {
      return showError('Belum ada dompet. Tambahkan dompet terlebih dahulu di menu Dompet.')
    }

    const activeWalletId = isTransfer ? walletId : walletId || (isSingle ? primary?.id : '')

    if (isTransfer) {
      if (!walletId) return showError('Pilih dompet asal')
      if (!toWalletId) return showError('Pilih dompet tujuan')
      if (walletId === toWalletId) return showError('Dompet asal dan tujuan tidak boleh sama')
    } else {
      if (!activeWalletId) {
        return showError(isIncome ? 'Pilih dompet penerima' : 'Pilih dompet')
      }
      if (isFree && !description.trim()) {
        return showError('Keterangan wajib diisi untuk Uang Bebas')
      }
    }

    submittingRef.current = true
    setFormStatus('submitting')
    try {
      const payload = {
        date,
        type,
        amount: amt,
        categoryId: isTransfer || isIncome ? null : isFree ? null : categoryId,
        walletId: activeWalletId,
        toWalletId: isTransfer ? toWalletId : null,
        recurringTemplateId: transaction?.recurringTemplateId || prefill?.recurringTemplateId || null,
        description: description.trim() || (isIncome ? 'Pemasukan' : isFree ? 'Uang Bebas' : ''),
      }

      const ok = transaction ? await updateTransaction(monthId, transaction.id, payload) : await addTransaction(monthId, payload)
      if (!ok) {
        showError('Transaksi belum tersimpan. Coba lagi.')
        return
      }
      haptic.success()
      onClose()
    } finally {
      submittingRef.current = false
    }
  }

  const typeButton = (key, label, active) => (
    <button
      type="button"
      onClick={() => handleTypeSelect(key)}
      className={`flex min-h-[38px] items-center justify-center rounded-lg py-2 px-2 text-xs font-semibold transition-[transform,background-color,color] duration-120 ease-out-expo active:scale-[0.97] select-none ${
        active
          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
      }`}
    >
      {label}
    </button>
  )

  return (
    <Modal
      title={transaction ? (isIncome ? 'Edit Pemasukan' : 'Edit Transaksi') : (isIncome ? 'Tambah Pemasukan' : 'Tambah Transaksi')}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={btn.neutral}>
            Batal
          </button>
          <button
            type="submit"
            form="tx-form"
            disabled={formStatus === 'submitting'}
            className={btn.primary}
          >
            {formStatus === 'submitting' ? 'Menyimpan…' : transaction ? 'Simpan Perubahan' : 'Simpan'}
          </button>
        </div>
      }
    >
      <form id="tx-form" onSubmit={submit} className="space-y-4">
        {error && (
          <div className="animate-shake rounded-xl border border-rose-500/30 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-600 dark:bg-rose-950/40 dark:text-rose-400">
            {error}
          </div>
        )}
        <div>
          <DatePicker value={date} onChange={(d) => { clearError(); setDate(d) }} />
          {monthMismatch && (
            <p className="mt-1 text-xs text-amber-600 dark:text-amber-300">
              Tanggal ini akan tercatat di <strong>{targetMonth}</strong>, bukan di bulan yang sedang dibuka. Pocket yang kepotong adalah pocket bulan {targetMonth}.
            </p>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Tipe</label>
          {isTransfer ? (
            <p className="rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
              Ini transaksi transfer antar dompet. Edit dari sini tidak disarankan, gunakan menu "Transfer".&nbsp; Nominal tidak mengubah pocket/uang bebas.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                {typeButton('expense', 'Pengeluaran', type === 'expense')}
                {typeButton('income', 'Pemasukan', type === 'income')}
                {typeButton('refund', 'Refund', type === 'refund')}
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {type === 'income'
                  ? 'Pemasukan menambah saldo dompet dan total uang bebas bulan ini.'
                  : type === 'refund'
                    ? 'Refund menambah sisa (uang kembali ke pocket/uang bebas).'
                    : 'Pengeluaran mengurangi sisa pocket/uang bebas.'}
              </p>
            </>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Nominal (Rp)</label>
          <input
            type="text"
            inputMode="numeric"
            className={input + ' tabular-nums'}
            placeholder="0"
            value={amount}
            onChange={(e) => {
              clearError()
              setAmount(formatNumberInput(e.target.value))
            }}
            autoFocus
          />
          {amount && toInt(amount) > 0 && (
            <p className="mt-1 text-xs font-semibold tabular-nums text-teal-600 dark:text-teal-400">{formatRupiah(toInt(amount))}</p>
          )}
        </div>

        {isTransfer ? (
          <>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Dompet asal</label>
              <select className={input} value={walletId} onChange={(e) => { clearError(); setWalletId(e.target.value) }}>
                <option value="">(Pilih dompet)</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Dompet tujuan</label>
              <select className={input} value={toWalletId} onChange={(e) => { clearError(); setToWalletId(e.target.value) }}>
                <option value="">(Pilih dompet)</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : isIncome ? (
          <div>
            <p className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
              Pemasukan tidak memerlukan pocket. Dana akan langsung menambah saldo dompet dan total Uang Bebas bulan ini.
            </p>
          </div>
        ) : (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Kategori / Pocket {monthMismatch && `(pocket bulan ${targetMonth})`}</label>
            <select className={input} value={categoryId} onChange={(e) => { clearError(); setCategoryId(e.target.value) }}>
              <option value="free">Uang Bebas (tidak dari pocket)</option>
              {(categorySourceMonth?.categories || []).map((c) => {
                const sisa = categoryLeft(c, categorySourceMonth?.transactions || [])
                return (
                  <option key={c.id} value={c.id}>
                    {c.name}: {isSavingCategory(c) ? `budget ${formatRupiah(sisa)}` : `sisa ${formatRupiah(sisa)}`}
                  </option>
                )
              })}
            </select>
            {isFree ? (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Pengeluaran ini langsung memotong sisa Uang Bebas bulan ini.
              </p>
            ) : selectedCat && (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {isSavingCategory(selectedCat)
                  ? <>Pocket tabungan: pengeluaran biasa hanya memakai budget bulan ini (sisa <strong>{formatRupiah(catSisa)}</strong>). Untuk memakai saldo tabungan tersimpan, gunakan menu Tabungan.</>
                  : <>Pengeluaran dipotong dari pocket ini. Sisa: <strong>{formatRupiah(catSisa)}</strong>.</>}
              </p>
            )}
            {overPocket && (
              <p className="mt-1 rounded-xl border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-800 dark:border-amber-700/50 dark:bg-amber-950/30 dark:text-amber-300">
                Nominal melebihi sisa pocket ({formatRupiah(catSisa)}), masih bisa disimpan, sisa pocket akan minus.
              </p>
            )}
          </div>
        )}

        {!isTransfer && (
          wallets.length === 0 ? (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              Belum ada dompet tersimpan. Tambahkan dompet terlebih dahulu sebelum mencatat transaksi.
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                {isIncome ? 'Dompet Penerima' : 'Dompet'} <span className="text-rose-500">*</span>
              </label>
              <select
                className={input}
                value={walletId}
                onChange={(e) => { clearError(); setWalletId(e.target.value) }}
                aria-label={isIncome ? 'Dompet Penerima' : 'Dompet'}
              >
                {wallets.length > 1 && <option value="">(Pilih dompet)</option>}
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              {isSingle && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {isIncome ? 'Saldo dompet ini akan bertambah.' : 'Pocket adalah sekat virtual dari dompet ini.'}
                </p>
              )}
            </div>
          )
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
            {isIncome ? 'Keterangan Pemasukan' : 'Keterangan'} {isFree && <span className="text-rose-500">*</span>}
          </label>
          <input
            className={input}
            placeholder={
              isTransfer
                ? 'Opsional, mis. pindah saldo ke rekening'
                : isIncome
                  ? 'Contoh: Gaji, Bonus, Freelance'
                  : isFree
                    ? 'Wajib diisi untuk uang bebas'
                    : 'Contoh: bensin, makan siang'
            }
            value={description}
            onChange={(e) => {
              setDescription(e.target.value)
              if (error) setError('')
            }}
          />
        </div>
      </form>
    </Modal>
  )
}
