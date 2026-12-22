import { useEffect, useMemo, useState } from 'react'
import Modal from './Modal.jsx'
import Confirm from './Confirm.jsx'
import { useStore } from '../store/StoreContext.jsx'
import { WALLET_COLORS } from '../lib/palette.js'
import { formatRupiah, toInt, formatNumberInput } from '../lib/money.js'
import { walletBalance, singleWalletBalance, allTransactions } from '../lib/calc.js'
import { btn } from '../lib/buttons.js'
import { useCountUp } from '../hooks/useCountUp.js'
import EmptyState from './EmptyState.jsx'

function WalletBalanceDisplay({ balance }) {
  const animated = useCountUp(balance)
  return (
    <p className={`text-sm font-semibold tabular-nums ${balance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
      {formatRupiah(animated)}
    </p>
  )
}

export default function WalletManager({ onClose }) {
  const { wallets, months, addWallet, updateWallet, deleteWallet, notify } = useStore()
  const [name, setName] = useState('')
  const [balance, setBalance] = useState('')
  const [color, setColor] = useState(WALLET_COLORS[0])
  const [drafts, setDrafts] = useState({})
  const [orderIds, setOrderIds] = useState(null)
  const [dragId, setDragId] = useState(null)
  const [overId, setOverId] = useState(null)
  // Save lifecycle state: 'idle' | 'saving' | 'saved_flash'
  const [saveStatus, setSaveStatus] = useState('idle')
  // Sub-dialog state machine: null | { type: 'DELETE', id } | { type: 'ADJUST', id } | { type: 'DISCARD' }
  const [subDialog, setSubDialog] = useState(null)
  const [adjustInput, setAdjustInput] = useState('')

  const saving = saveStatus === 'saving'
  const justSaved = saveStatus === 'saved_flash'

  const handleClose = () => {
    if (dirtyCount > 0) setSubDialog({ type: 'DISCARD' })
    else onClose()
  }

  const allTx = allTransactions(months)
  const input =
    'w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-tactile-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'

  useEffect(() => {
    setDrafts((prev) => {
      const next = {}
      for (const w of wallets) {
        next[w.id] = prev[w.id] || {
          id: w.id,
          name: w.name,
          color: w.color,
          openingBalance: w.openingBalance ? formatNumberInput(w.openingBalance, { allowNegative: true }) : '',
        }
      }
      return next
    })
  }, [wallets])

  useEffect(() => {
    setOrderIds((prev) => {
      const ids = wallets.map((w) => w.id)
      if (!prev) return ids
      const next = prev.filter((id) => ids.includes(id))
      for (const id of ids) if (!next.includes(id)) next.push(id)
      return next
    })
  }, [wallets])

  const baseOrder = wallets.map((w) => w.id)
  const orderDirty = !!orderIds && orderIds.join() !== baseOrder.join()
  const list = (orderIds || baseOrder)
    .map((id) => wallets.find((w) => w.id === id))
    .filter(Boolean)

  const dirtyCount = useMemo(() => {
    let n = 0
    for (const w of wallets) {
      const d = drafts[w.id]
      if (d && (d.name !== w.name || d.color !== w.color || toInt(d.openingBalance) !== w.openingBalance)) n += 1
    }
    return n + (orderDirty ? 1 : 0)
  }, [wallets, drafts, orderDirty])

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
    let completed = false
    try {
      for (const w of wallets) {
        const d = drafts[w.id]
        if (d && (d.name !== w.name || d.color !== w.color || toInt(d.openingBalance) !== w.openingBalance)) {
          if (!await updateWallet(w.id, { name: d.name, color: d.color, openingBalance: toInt(d.openingBalance) })) {
            return
          }
        }
      }
      if (orderDirty) {
        for (const w of wallets) {
          const newIdx = orderIds.indexOf(w.id)
          if (newIdx !== baseOrder.indexOf(w.id)) {
            if (!await updateWallet(w.id, { order: newIdx })) {
              return
            }
          }
        }
      }
      completed = true
      setSaveStatus('saved_flash')
    } finally {
      if (!completed) setSaveStatus('idle')
    }
  }

  const submitNew = (e) => {
    e.preventDefault()
    if (!name.trim()) return
    addWallet({ name: name.trim(), color, openingBalance: toInt(balance) })
    setName('')
    setBalance('')
  }

  const isSingle = wallets.length === 1

  return (
    <Modal
      title={isSingle ? 'Rekening Utama' : 'Kelola Dompet'}
      onClose={handleClose}
      wide
      footer={
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isSingle
              ? 'Pocket adalah sekat virtual dari 1 rekening, saldo pocket dihitung dari transaksi, bukan rekening terpisah.'
              : 'Saldo = saldo awal + refund − pengeluaran. Perubahan tersimpan saat menekan "Simpan Perubahan". Seret ⋮⋮ untuk mengurutkan.'}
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
      {isSingle ? (
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 sm:p-5 shadow-tactile-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="mb-3 font-sans text-xs text-slate-600 dark:text-slate-400">
            Saat ini pakai <strong className="font-semibold text-slate-900 dark:text-white">1 Rekening Utama</strong>. Tambah dompet jika butuh rekening fisik terpisah (mis. Cash, E-Wallet).
          </p>
          <form onSubmit={submitNew}>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <input className={input} placeholder="Nama (mis. GoPay)" value={name} onChange={(e) => setName(e.target.value)} required />
              <input className={`${input} tabular-nums`} type="text" inputMode="numeric" placeholder="Saldo awal (Rp)" value={balance} onChange={(e) => setBalance(formatNumberInput(e.target.value, { allowNegative: true }))} />
              <div className="flex flex-wrap items-center gap-1.5">
                {WALLET_COLORS.map((c) => (
                  <button key={c} type="button" onClick={() => setColor(c)} className={`h-7 w-7 rounded-full transition active:scale-95 ${color === c ? 'ring-2 ring-slate-700 ring-offset-2 dark:ring-white dark:ring-offset-slate-900 scale-105' : 'hover:scale-105'}`} style={{ backgroundColor: c }} aria-label={`Warna ${c}`} />
                ))}
              </div>
            </div>
            <div className="mt-3.5 flex justify-end">
              <button
                type="submit"
                className={`${btn.primary} active:scale-[0.96] transition-[transform,background-color] duration-120 ease-out-expo`}
              >
                + Tambah
              </button>
            </div>
          </form>
        </div>
      ) : (
        <form onSubmit={submitNew} className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 sm:p-5 shadow-tactile-sm dark:border-slate-800 dark:bg-slate-900">
          <h4 className="mb-3 font-sans text-sm font-bold text-slate-900 dark:text-white">Tambah dompet</h4>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <input className={input} placeholder="Nama (mis. GoPay)" value={name} onChange={(e) => setName(e.target.value)} required />
            <input className={`${input} tabular-nums`} type="text" inputMode="numeric" placeholder="Saldo awal (Rp)" value={balance} onChange={(e) => setBalance(formatNumberInput(e.target.value, { allowNegative: true }))} />
            <div className="flex flex-wrap items-center gap-1.5">
              {WALLET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-7 w-7 rounded-full transition active:scale-95 ${color === c ? 'ring-2 ring-slate-700 ring-offset-2 dark:ring-white dark:ring-offset-slate-900 scale-105' : 'hover:scale-105'}`}
                  style={{ backgroundColor: c }}
                  aria-label={`Warna ${c}`}
                />
              ))}
            </div>
          </div>
          <div className="mt-3.5 flex justify-end">
            <button
              type="submit"
              className={`${btn.primary} active:scale-[0.96] transition-[transform,background-color] duration-120 ease-out-expo`}
            >
              + Tambah
            </button>
          </div>
        </form>
      )}

      <div className="mt-4 space-y-2.5">
        {list.map((w) => {
          const d = drafts[w.id] || w
          const draftOpening = toInt(d.openingBalance)
          const bal =
            wallets.length === 1
              ? singleWalletBalance({ ...w, openingBalance: draftOpening }, months)
              : walletBalance({ ...w, openingBalance: draftOpening }, allTx)
          const dirty = d.name !== w.name || d.color !== w.color || draftOpening !== w.openingBalance
          return (
            <div
              key={w.id}
              onDragOver={(e) => { e.preventDefault(); setOverId(w.id) }}
              onDragLeave={() => setOverId(null)}
              onDrop={() => { setOverId(null); move(w.id) }}
              className={`flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-2xl border border-slate-100 bg-white p-3.5 shadow-tactile-sm transition hover:shadow-tactile animate-in fade-in slide-in-from-top-2 duration-200 ease-out-expo dark:border-slate-800/80 dark:bg-slate-800/40 ${overId === w.id ? 'ring-2 ring-teal-500' : ''}`}
            >
              <div className="flex h-9 shrink-0 flex-col items-center justify-center">
                <span
                  draggable
                  onDragStart={(e) => { setDragId(w.id); e.dataTransfer.effectAllowed = 'move' }}
                  onDragEnd={() => setDragId(null)}
                  className="cursor-grab select-none text-lg leading-none text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  title="Seret untuk mengurutkan (atau pakai tombol ↑↓)"
                  aria-label="Seret untuk mengurutkan"
                >
                  ⋮⋮
                </span>
                <span className="mt-0.5 flex gap-1">
                  <button type="button" onClick={() => moveBy(w.id, -1)} aria-label="Naikkan urutan" className="flex h-7 w-7 sm:h-6 sm:w-6 items-center justify-center rounded-lg text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700">▲</button>
                  <button type="button" onClick={() => moveBy(w.id, 1)} aria-label="Turunkan urutan" className="flex h-7 w-7 sm:h-6 sm:w-6 items-center justify-center rounded-lg text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700">▼</button>
                </span>
              </div>
              <input
                type="color"
                value={d.color}
                onChange={(e) => updateDraft(w.id, { color: e.target.value })}
                className="h-8 w-8 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-0"
                aria-label="Warna"
              />
              <input
                className={input + ' min-w-36 flex-1 basis-40'}
                value={d.name}
                onChange={(e) => updateDraft(w.id, { name: e.target.value })}
              />
              <div className="w-28 shrink-0 sm:w-32">
                <input
                  className={`${input} tabular-nums text-right`}
                  type="text"
                  inputMode="numeric"
                  value={d.openingBalance ?? ''}
                  onChange={(e) => updateDraft(w.id, { openingBalance: formatNumberInput(e.target.value, { allowNegative: true }) })}
                  aria-label="Saldo awal"
                  title="Saldo awal"
                />
              </div>
              <div className="ml-auto w-32 shrink-0 text-right sm:ml-0 sm:w-28">
                <p className="text-xs text-slate-500 dark:text-slate-400">saldo saat ini</p>
                <WalletBalanceDisplay balance={bal} />
                <button
                  onClick={() => {
                    setSubDialog({ type: 'ADJUST', id: w.id })
                    setAdjustInput(bal ? formatNumberInput(bal, { allowNegative: true }) : '')
                  }}
                  className="mt-1 text-[11px] font-medium text-teal-600 underline underline-offset-2 hover:text-teal-700 dark:text-teal-400"
                >
                  Sesuaikan
                </button>
              </div>
              <button
                onClick={() => setSubDialog({ type: 'DELETE', id: w.id })}
                className={btn.subtleDanger + ' shrink-0'}
              >
                Hapus
              </button>
              {dirty && (
                <span className="shrink-0 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-200">
                  belum disimpan
                </span>
              )}
            </div>
          )
        })}
        {wallets.length === 0 && (
          <EmptyState title="Belum ada dompet" sub="Tambahkan dompet untuk mulai melacak saldo." />
        )}
      </div>

      {subDialog?.type === 'DELETE' && (
        <Confirm
          title="Hapus dompet"
          message="Transaksi yang memakai dompet ini akan dipindah ke 'tidak dilacak'. Lanjutkan?"
          onCancel={() => setSubDialog(null)}
          onConfirm={() => {
            deleteWallet(subDialog.id)
            setSubDialog(null)
          }}
        />
      )}

      {subDialog?.type === 'DISCARD' && (
        <Confirm
          title="Perubahan Belum Disimpan"
          message={`Ada ${dirtyCount} perubahan dompet yang belum disimpan. Yakin ingin membuang perubahan dan menutup?`}
          confirmText="Buang Perubahan"
          danger={true}
          onCancel={() => setSubDialog(null)}
          onConfirm={() => {
            setSubDialog(null)
            onClose()
          }}
        />
      )}

      {subDialog?.type === 'ADJUST' &&
        (() => {
          const w = wallets.find((x) => x.id === subDialog.id)
          if (!w) return null
          const d = drafts[w.id] || w
          const draftOpening = toInt(d.openingBalance)
          const bal =
            wallets.length === 1
              ? singleWalletBalance({ ...w, openingBalance: draftOpening }, months)
              : walletBalance({ ...w, openingBalance: draftOpening }, allTx)
          const target = toInt(adjustInput)
          const delta = target - bal
          const hasDelta = adjustInput.trim() !== '' && delta !== 0
          return (
            <Modal
              title={`Sesuaikan Saldo (${w.name})`}
              onClose={() => setSubDialog(null)}
              footer={
                <div className="flex justify-end gap-2">
                  <button onClick={() => setSubDialog(null)} className={btn.neutral}>
                    Batal
                  </button>
                  <button
                    disabled={!hasDelta}
                    onClick={async () => {
                      const newOpening = draftOpening + delta
                      if (!await updateWallet(w.id, { openingBalance: newOpening })) return
                      updateDraft(w.id, { openingBalance: newOpening ? formatNumberInput(newOpening, { allowNegative: true }) : '' })
                      notify(`Saldo ${w.name} berhasil disesuaikan`)
                      setSubDialog(null)
                    }}
                    className={btn.primary}
                  >
                    Sesuaikan
                  </button>
                </div>
              }
            >
              <div className="space-y-3">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Tercatat</p>
                  <p className="text-base font-semibold tabular-nums text-slate-900 dark:text-white">{formatRupiah(bal)}</p>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Saldo Bank sebenarnya (Rp)</label>
                  <input
                    className={`${input} tabular-nums`}
                    type="text"
                    inputMode="numeric"
                    value={adjustInput}
                    onChange={(e) => setAdjustInput(formatNumberInput(e.target.value, { allowNegative: true }))}
                    placeholder="mis. 1250000"
                    autoFocus
                  />
                  {adjustInput.trim() !== '' && (
                    <p className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatRupiah(target)}</p>
                  )}
                </div>
                {hasDelta && (
                  <div className={`rounded-xl border px-3.5 py-2.5 text-sm ${delta > 0 ? 'border-teal-300 bg-teal-50 text-teal-800 dark:border-teal-800/40 dark:bg-teal-950/40 dark:text-teal-200' : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/40 dark:text-rose-300'}`}>
                    Selisih: <strong className="tabular-nums">{delta > 0 ? '+' : ''}{formatRupiah(delta)}</strong> {delta > 0 ? 'akan ditambahkan ke openingBalance' : 'akan dikurangi dari openingBalance'}
                  </div>
                )}
                {!hasDelta && adjustInput.trim() !== '' && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Tidak ada perubahan.</p>
                )}
                <p className="text-xs text-slate-500 dark:text-slate-400">Saldo langsung disesuaikan ke rekening/dompet. Tidak membuat transaksi baru; pocket & carry-over tidak berubah.</p>
              </div>
            </Modal>
          )
        })()}
    </Modal>
  )
}
