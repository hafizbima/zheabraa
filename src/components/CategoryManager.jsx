import { useEffect, useMemo, useState } from 'react'
import Modal from './Modal.jsx'
import Confirm from './Confirm.jsx'
import DatePicker from './DatePicker.jsx'
import { useStore } from '../store/StoreContext.jsx'
import { CATEGORY_COLORS } from '../lib/palette.js'
import { formatRupiah, toInt, formatNumberInput } from '../lib/money.js'
import { categoryStatus } from '../lib/calc.js'
import { btn } from '../lib/buttons.js'
import EmptyState from './EmptyState.jsx'

function ColorPicker({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {CATEGORY_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={`h-7 w-7 rounded-full transition active:scale-95 ${value === c ? 'ring-2 ring-slate-700 ring-offset-2 dark:ring-white dark:ring-offset-slate-900 scale-105' : 'hover:scale-105'}`}
          style={{ backgroundColor: c }}
          aria-label={`Warna ${c}`}
        />
      ))}
    </div>
  )
}

export default function CategoryManager({ onClose }) {
  const { currentMonth: month, currentMonthId, addCategory, updateCategory, removeCategory } = useStore()
  const [name, setName] = useState('')
  const [budget, setBudget] = useState('')
  const [goal, setGoal] = useState('')
  const [deadline, setDeadline] = useState('')
  const [color, setColor] = useState(CATEGORY_COLORS[0])
  const [drafts, setDrafts] = useState({})
  const [orderIds, setOrderIds] = useState(null)
  const [savedOrderIds, setSavedOrderIds] = useState(null)
  const [dragId, setDragId] = useState(null)
  const [overId, setOverId] = useState(null)
  // Save lifecycle: 'idle' | 'saving' | 'saved_flash'
  const [saveStatus, setSaveStatus] = useState('idle')
  // Sub-dialog state machine: null | { type: 'DELETE', id } | { type: 'DISCARD' }
  const [subDialog, setSubDialog] = useState(null)

  const saving = saveStatus === 'saving'
  const justSaved = saveStatus === 'saved_flash'

  const handleClose = () => {
    if (dirtyCount > 0) setSubDialog({ type: 'DISCARD' })
    else onClose()
  }

  const cats = month?.categories || []
  const txs = month?.transactions || []
  const input =
    'w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-tactile-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'

  useEffect(() => {
    setDrafts((prev) => {
      const next = {}
      for (const cat of cats) {
        next[cat.id] =
          prev[cat.id] ||
           { id: cat.id, name: cat.name, budgetAmount: cat.budgetAmount ? formatNumberInput(cat.budgetAmount) : '', color: cat.color, goalAmount: cat.goalAmount ? formatNumberInput(cat.goalAmount) : '', goalDeadline: cat.goalDeadline || '' }
      }
      return next
    })
  }, [cats])

  useEffect(() => {
    setOrderIds((prev) => {
      const ids = cats.map((c) => c.id)
      if (!prev) return ids
      const next = prev.filter((id) => ids.includes(id))
      for (const id of ids) if (!next.includes(id)) next.push(id)
      return next
    })
  }, [cats])

  const baseOrder = cats.map((c) => c.id)
  const orderDirty = !!orderIds && orderIds.join() !== baseOrder.join()
  const list = (orderIds || baseOrder)
    .map((id) => cats.find((c) => c.id === id))
    .filter(Boolean)

  const dirtyCount = useMemo(() => {
    let n = 0
    for (const cat of cats) {
      const d = drafts[cat.id]
      if (
        d &&
        (d.name !== cat.name ||
          toInt(d.budgetAmount) !== cat.budgetAmount ||
          d.color !== cat.color ||
          toInt(d.goalAmount) !== (cat.goalAmount || 0) ||
          (d.goalDeadline || '') !== (cat.goalDeadline || ''))
      )
        n += 1
    }
    return n + (orderIds && savedOrderIds && orderIds.join() !== savedOrderIds.join() ? 1 : 0)
  }, [cats, drafts, orderIds, savedOrderIds])

  const updateDraft = (id, patch) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }))
    if (saveStatus === 'saved_flash') setSaveStatus('idle')
  }

  const move = (targetId) => {
    if (!dragId || dragId === targetId) return
    setOrderIds((prev) => {
      const arr = (prev || baseOrder).filter((id) => id !== dragId)
      arr.splice(arr.indexOf(targetId), 0, dragId)
      return arr
    })
  }

  // fallback drag untuk layar sentuh
  const moveBy = (id, dir) => {
    setOrderIds((prev) => {
      const arr = [...(prev || baseOrder)]
      const i = arr.indexOf(id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= arr.length) return arr
      ;[arr[i], arr[j]] = [arr[j], arr[i]]
      return arr
    })
  }

  const saveAll = async () => {
    setSaveStatus('saving')
    try {
      for (const cat of cats) {
        const d = drafts[cat.id]
        if (d && (d.name !== cat.name || toInt(d.budgetAmount) !== cat.budgetAmount || d.color !== cat.color || toInt(d.goalAmount) !== (cat.goalAmount || 0) || (d.goalDeadline || '') !== (cat.goalDeadline || ''))) {
          const patch = {
            name: d.name,
            budgetAmount: toInt(d.budgetAmount),
            color: d.color,
            goalAmount: toInt(d.goalAmount),
          }
          if ((d.goalDeadline || '') !== (cat.goalDeadline || '') || cat.goalDeadline) {
            patch.goalDeadline = d.goalDeadline || null
          }
          if (!await updateCategory(currentMonthId, cat.id, patch)) { setSaveStatus('idle'); return }
        }
      }
      if (orderDirty) {
        for (const cat of cats) {
          const newIdx = orderIds.indexOf(cat.id)
          if (newIdx !== baseOrder.indexOf(cat.id)) {
            if (!await updateCategory(currentMonthId, cat.id, { order: newIdx })) { setSaveStatus('idle'); return }
          }
        }
      }
      setSaveStatus('saved_flash')
      setSavedOrderIds(orderIds)
    } finally {
      if (saveStatus === 'saving') setSaveStatus('idle')
    }
  }

  const submitNew = (e) => {
    e.preventDefault()
    if (!name.trim()) return
    addCategory(currentMonthId, {
      name: name.trim(),
      budgetAmount: toInt(budget),
      color,
      goalAmount: toInt(goal),
      goalDeadline: deadline || null,
    })
    setName('')
    setBudget('')
    setGoal('')
    setDeadline('')
  }

  return (
    <Modal
      title="Kelola Pocket"
      onClose={handleClose}
      wide
      footer={
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Perubahan nama/budget tersimpan saat menekan "Simpan Perubahan". Seret ⋮⋮ untuk mengurutkan.
          </p>
          <button
            onClick={saveAll}
            disabled={saving || dirtyCount === 0}
            className={btn.primary}
          >
            {saving ? 'Menyimpan…' : dirtyCount > 0 ? `Simpan Perubahan (${dirtyCount})` : justSaved ? 'Tersimpan' : 'Simpan Perubahan'}
          </button>
        </div>
      }
    >
      <form onSubmit={submitNew} className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 sm:p-5 shadow-tactile-sm dark:border-slate-800 dark:bg-slate-900">
        <h4 className="mb-3 font-sans text-sm font-bold text-slate-900 dark:text-white">Tambah Pocket Baru</h4>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <p className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-400">Nama Pocket</p>
            <input className={input} placeholder="mis. Belanja Bulanan, Transport, Tabungan Liburan" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-400">Budget / bulan (Rp)</p>
            <input className={`${input} tabular-nums`} type="text" min="0" placeholder="Berapa yang dialokasikan tiap bulan" value={budget} onChange={(e) => setBudget(formatNumberInput(e.target.value))} />
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-400">Target tabungan (Rp)</p>
            <input className={`${input} tabular-nums`} type="text" min="0" placeholder="Jumlah yang ingin dikumpulkan" value={goal} onChange={(e) => setGoal(formatNumberInput(e.target.value))} />
          </div>
          <div>
            <DatePicker
              label="Target tercapai pada"
              value={deadline}
              onChange={setDeadline}
              presetType="future"
              placeholder="Pilih batas target (opsional)"
            />
          </div>
          <div className="sm:col-span-2">
            <ColorPicker value={color} onChange={setColor} />
          </div>
        </div>
        <div className="mt-3.5 flex justify-end">
          <button
            type="submit"
            className={`${btn.primary} active:scale-[0.96] transition-[transform,background-color] duration-120 ease-out-expo`}
          >
            + Tambah Pocket
          </button>
        </div>
      </form>

      <div className="mt-4 space-y-2.5">
        {list.map((cat) => {
          const d = drafts[cat.id] || cat
          const { used } = categoryStatus(cat, txs)
          return (
            <div
              key={cat.id}
              onDragOver={(e) => { e.preventDefault(); setOverId(cat.id) }}
              onDragLeave={() => setOverId(null)}
              onDrop={() => { setOverId(null); move(cat.id) }}
              className={`flex flex-wrap items-end gap-x-3 gap-y-2.5 rounded-2xl border border-slate-100 bg-white p-3.5 shadow-tactile-sm transition hover:shadow-tactile animate-in fade-in slide-in-from-top-2 duration-200 ease-out-expo dark:border-slate-800/80 dark:bg-slate-800/40 ${overId === cat.id ? 'ring-2 ring-teal-500' : ''}`}
            >
              <div className="flex h-9 shrink-0 flex-col items-center justify-center">
                <span
                  draggable
                  onDragStart={(e) => { setDragId(cat.id); e.dataTransfer.effectAllowed = 'move' }}
                  onDragEnd={() => setDragId(null)}
                  className="cursor-grab select-none text-lg leading-none text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  title="Seret untuk mengurutkan (atau pakai tombol ↑↓)"
                  aria-label="Seret untuk mengurutkan"
                >
                  ⋮⋮
                </span>
                <span className="mt-0.5 flex gap-1">
                  <button type="button" onClick={() => moveBy(cat.id, -1)} aria-label="Naikkan urutan" className="flex h-7 w-7 sm:h-6 sm:w-6 items-center justify-center rounded-lg text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700">▲</button>
                  <button type="button" onClick={() => moveBy(cat.id, 1)} aria-label="Turunkan urutan" className="flex h-7 w-7 sm:h-6 sm:w-6 items-center justify-center rounded-lg text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700">▼</button>
                </span>
              </div>
              <div className="w-8 shrink-0">
                <p className="mb-1 text-xs text-slate-500 dark:text-slate-400">Warna</p>
                <input
                  type="color"
                  value={d.color}
                  onChange={(e) => updateDraft(cat.id, { color: e.target.value })}
                  className="h-8 w-8 cursor-pointer rounded-lg border-0 bg-transparent p-0"
                  aria-label="Warna"
                />
              </div>
              <div className="min-w-36 flex-1 basis-40">
                <p className="mb-1 text-xs text-slate-500 dark:text-slate-400">Nama Pocket</p>
                <input
                  className={input + ' w-full'}
                  value={d.name}
                  onChange={(e) => updateDraft(cat.id, { name: e.target.value })}
                />
              </div>
              <div className="w-32 shrink-0 sm:w-28">
                <p className="mb-1 text-xs text-slate-500 dark:text-slate-400">Budget/bulan</p>
                <input
                  className={`${input} tabular-nums text-right`}
                  type="text"
                  inputMode="numeric"
                  value={d.budgetAmount ?? ''}
                  onChange={(e) => updateDraft(cat.id, { budgetAmount: formatNumberInput(e.target.value) })}
                  aria-label="Budget"
                />
              </div>
              <div className="w-36 shrink-0">
                <p className="mb-1 text-xs text-slate-500 dark:text-slate-400">Deadline</p>
                <input
                  className={`${input} tabular-nums w-full`}
                  type="date"
                  value={d.goalDeadline || ''}
                  onChange={(e) => updateDraft(cat.id, { goalDeadline: e.target.value })}
                  aria-label="Deadline target tabungan"
                />
              </div>
              <div className="w-32 shrink-0 sm:w-28">
                <p className="mb-1 text-xs text-slate-500 dark:text-slate-400">Target</p>
                <input
                  className={`${input} tabular-nums text-right`}
                  type="text"
                  inputMode="numeric"
                  value={d.goalAmount ?? ''}
                  onChange={(e) => updateDraft(cat.id, { goalAmount: formatNumberInput(e.target.value) })}
                  aria-label="Target tabungan"
                  placeholder="Target"
                />
              </div>
              <div className="w-28 shrink-0 text-right">
                <p className="mb-1 text-xs text-slate-500 dark:text-slate-400">terkumpul</p>
                <p className="text-sm font-medium tabular-nums text-indigo-600 dark:text-indigo-300">{formatRupiah(d.savedAmount || 0)}</p>
              </div>
              <div className="w-24 shrink-0 text-right">
                <p className="mb-1 text-xs text-slate-500 dark:text-slate-400">terpakai</p>
                <p className="text-sm font-medium tabular-nums text-slate-900 dark:text-white">{formatRupiah(used)}</p>
              </div>
              <div className="shrink-0">
                <p className="mb-1 text-xs text-slate-400">&nbsp;</p>
                <button
                  onClick={() => setSubDialog({ type: 'DELETE', id: cat.id })}
                  className={btn.subtleDanger}
                  aria-label={`Hapus pocket ${cat.name}`}
                >
                  Hapus
                </button>
              </div>
            </div>
          )
        })}
        {cats.length === 0 && (
          <EmptyState title="Belum ada pocket" sub="Tambahkan pocket untuk membagi uang jadi pos pengeluaran & tabungan." />
        )}
      </div>

      {subDialog?.type === 'DISCARD' && (
        <Confirm
          title="Perubahan Belum Disimpan"
          message={`Ada ${dirtyCount} perubahan pocket yang belum disimpan. Yakin ingin membuang perubahan dan menutup?`}
          confirmText="Buang Perubahan"
          danger={true}
          onCancel={() => setSubDialog(null)}
          onConfirm={() => {
            setSubDialog(null)
            onClose()
          }}
        />
      )}

      {subDialog?.type === 'DELETE' && (
        <Confirm
          title="Hapus Pocket"
          message="Transaksi pada pocket ini akan dipindah ke Uang Bebas agar catatan keuangan kamu tetap aman. Lanjutkan?"
          onCancel={() => setSubDialog(null)}
          onConfirm={() => {
            const idToRemove = subDialog.id
            removeCategory(currentMonthId, idToRemove)
            setDrafts((prev) => {
              const next = { ...prev }
              delete next[idToRemove]
              return next
            })
            setOrderIds((prev) => (prev ? prev.filter((id) => id !== idToRemove) : null))
            setSubDialog(null)
          }}
        />
      )}
    </Modal>
  )
}
