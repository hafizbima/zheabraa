import { useState, useRef } from 'react'
import Modal from './Modal.jsx'
import { useStore } from '../store/StoreContext.jsx'
import { formatRupiah, toInt, formatNumberInput } from '../lib/money.js'
import { categoryLeft } from '../lib/calc.js'
import { btn } from '../lib/buttons.js'

export default function ReallocateForm({ onClose }) {
  const { currentMonth: month, currentMonthId, reallocateBudget } = useStore()
  const cats = month?.categories || []
  const txs = month?.transactions || []

  const [fromId, setFromId] = useState('')
  const [toId, setToId] = useState('')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const submittingRef = useRef(false)

  const fromCat = cats.find((c) => c.id === fromId)
  const toCat = cats.find((c) => c.id === toId)
  const fromLeft = fromCat ? categoryLeft(fromCat, txs) : 0
  const amt = toInt(amount)

  const input =
    'w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-sans text-sm text-slate-900 shadow-tactile-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'

  const submit = async (e) => {
    e?.preventDefault?.()
    if (submittingRef.current || saving) return
    if (amt <= 0) return setError('Nominal harus lebih dari 0')
    if (!fromId) return setError('Pilih pocket sumber')
    if (!toId) return setError('Pilih pocket tujuan')
    if (fromId === toId) return setError('Pocket sumber dan tujuan tidak boleh sama')

    if (amt > fromLeft) return setError('Budget sumber tidak mencukupi')
    submittingRef.current = true
    setSaving(true)
    try { if (await reallocateBudget(currentMonthId, fromId, toId, amt)) onClose() }
    finally {
      submittingRef.current = false
      setSaving(false)
    }
  }

  const targetCats = cats.filter((c) => c.id !== fromId)

  return (
    <Modal
      title="Re-alokasi Budget"
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={btn.neutral}>Batal</button>
          <button type="submit" form="realloc-form" disabled={saving} className={btn.primary}>Pindahkan</button>
        </div>
      }
    >
      <form id="realloc-form" onSubmit={submit} className="space-y-4">
        <p className="rounded-xl border border-teal-200/80 bg-teal-50/60 px-3.5 py-2 text-xs text-teal-800 dark:border-teal-800/80 dark:bg-teal-950/40 dark:text-teal-200">
          Geser sebagian budget dari satu pocket ke pocket lain dalam satu langkah.
        </p>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Dari pocket</label>
          <select className={input} value={fromId} onChange={(e) => { setFromId(e.target.value); if (e.target.value === toId) setToId('') }}>
            <option value="">(Pilih pocket)</option>
            {cats.map((c) => {
              const left = categoryLeft(c, txs)
              return (
                <option key={c.id} value={c.id}>
                  {c.name}: sisa {formatRupiah(left)}
                </option>
              )
            })}
          </select>
          {fromCat && (
            <p className={`mt-1 text-xs tabular-nums ${fromLeft < 0 ? 'text-rose-600 dark:text-rose-400 font-medium' : 'text-slate-500 dark:text-slate-400'}`}>
              Budget saat ini {formatRupiah(fromCat.budgetAmount || 0)} → setelah re-alokasi {formatRupiah((fromCat.budgetAmount || 0) - amt)}
            </p>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Nominal (Rp)</label>
          <input type="text" inputMode="numeric" className={`${input} tabular-nums`} placeholder="0" value={amount} onChange={(e) => setAmount(formatNumberInput(e.target.value))} autoFocus />
          {amt > 0 && <p className="mt-1 text-xs font-semibold tabular-nums text-teal-600 dark:text-teal-400">{formatRupiah(amt)}</p>}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Ke pocket</label>
          <select className={input} value={toId} onChange={(e) => setToId(e.target.value)}>
            <option value="">(Pilih pocket)</option>
            {targetCats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}: budget {formatRupiah(c.budgetAmount || 0)}
              </option>
            ))}
          </select>
          {toCat && (
            <p className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
              Budget saat ini {formatRupiah(toCat.budgetAmount || 0)} → setelah {formatRupiah((toCat.budgetAmount || 0) + amt)}
            </p>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-50 px-3 py-2 text-sm text-rose-600 dark:bg-rose-950/40 dark:text-rose-400">{error}</div>
        )}
      </form>
    </Modal>
  )
}
