import { formatRupiah } from '../lib/money.js'
import { walletBalance, allTransactions } from '../lib/calc.js'
import { btn } from '../lib/buttons.js'

export default function DashboardWallets({ wallets, months, primary, primaryBalance, allocated, pool, onTransfer }) {
  const transactions = allTransactions(months)
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-tactile-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h3 className="font-sans text-base font-bold text-slate-900 dark:text-white">{wallets.length === 1 ? 'Rekening Utama' : 'Dompet'}</h3>
          {wallets.length > 1 && (
            <button onClick={onTransfer} className={btn.subtle}>
              Transfer
            </button>
          )}
        </div>
        {wallets.length === 1 && primary ? (
          <div className="mt-3.5 rounded-2xl border border-teal-500/20 bg-gradient-to-br from-teal-500/10 via-slate-50 to-white p-5 dark:border-teal-500/20 dark:from-teal-950/30 dark:via-slate-900 dark:to-slate-900">
            <div className="flex flex-wrap items-center gap-2">
              <span className="h-3 w-3 rounded-full" style={{ backgroundColor: primary.color }} />
              <span className="text-sm font-semibold text-slate-900 dark:text-white">{primary.name}</span>
              <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">sekat virtual</span>
            </div>
            <p className="mt-3 font-sans text-3xl font-extrabold tracking-tight tabular-nums text-slate-900 dark:text-white">{formatRupiah(primaryBalance)}</p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Saldo operasional di rekening (di luar tabungan yang disisihkan)</p>
            <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-slate-200/60 bg-white/80 p-3 shadow-tactile-sm dark:border-slate-700/60 dark:bg-slate-800/60">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Teralokasi</p>
                <p className="mt-0.5 font-sans text-sm font-bold tabular-nums text-slate-900 dark:text-white">{formatRupiah(allocated)}</p>
              </div>
              <div className="rounded-xl border border-slate-200/60 bg-white/80 p-3 shadow-tactile-sm dark:border-slate-700/60 dark:bg-slate-800/60">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Uang Bebas</p>
                <p className="mt-0.5 font-sans text-sm font-bold tabular-nums text-slate-900 dark:text-white">{formatRupiah(pool)}</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {wallets.map((w) => (
              <div key={w.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 shadow-tactile-sm transition hover:shadow-tactile dark:border-slate-800/80 dark:bg-slate-800/40">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: w.color }} />
                  <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">{w.name}</span>
                </div>
                <p className="mt-2 font-sans text-base font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatRupiah(walletBalance(w, transactions))}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">saldo saat ini</p>
              </div>
            ))}
            {wallets.length === 0 && <p className="col-span-full text-sm text-slate-500 dark:text-slate-400">Belum ada dompet.</p>}
          </div>
        )}
      </section>
  )
}
