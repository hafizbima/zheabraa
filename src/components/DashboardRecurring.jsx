import { formatRupiah } from '../lib/money.js'
import { btn } from '../lib/buttons.js'

export default function DashboardRecurring({ templates, wallets, month, onManageRecurring }) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-tactile-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h3 className="font-sans text-base font-bold text-slate-900 dark:text-white">Transaksi Berulang</h3>
          <button onClick={onManageRecurring} className={btn.subtle}>
            Kelola
          </button>
        </div>
        <div className="mt-3.5 space-y-2.5">
          {templates.length === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400">Belum ada template. Tambahkan via "Kelola" agar otomatis tercatat tiap bulan.</p>
          )}
          {templates.map((t) => {
            const isIncome = t.type === 'income'
            const isBill = t.type === 'bill'
            const isTransfer = t.type === 'transfer'
            const cat = isIncome ? null : (month.categories || []).find((c) => c.id === t.categoryId)
            const wal = isIncome ? null : wallets.find((w) => w.id === t.walletId)
            const walTo = isTransfer ? wallets.find((w) => w.id === t.toWalletId) : null
            return (
              <div key={t.id} className={`flex items-center justify-between gap-3 rounded-xl border border-slate-100 px-3.5 py-2.5 ${t.active !== false ? 'bg-slate-50/70 dark:bg-slate-800/40' : 'bg-slate-50/30 opacity-60 dark:bg-slate-800/20'}`}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    Hari {Math.min(28, Math.max(1, t.dayOfMonth || 1))}: {t.description || 'Transaksi berulang'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isIncome ? 'Pemasukan' : isBill ? 'Tagihan' : isTransfer ? 'Transfer' : cat ? cat.name : 'Uang Bebas'}
                    {isTransfer ? ` · ${wal?.name || '-'} → ${walTo?.name || '-'}` : wal ? ` · ${wal.name}` : ''}
                  </p>
                </div>
                <p className="shrink-0 font-sans text-sm font-bold tabular-nums text-slate-900 dark:text-white">{formatRupiah(t.amount)}</p>
              </div>
            )
          })}
        </div>
      </section>
  )
}
