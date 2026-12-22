import { useMemo, useState } from 'react'
import { useStore } from '../store/StoreContext.jsx'
import { useTheme } from '../theme.js'
import { formatRupiah } from '../lib/money.js'
import { useCountUp } from '../hooks/useCountUp.js'
import { labelOf } from '../lib/dates.js'
import {
  totalIncome,
  totalAllocated,
  categoryUsed,
  monthLeftTotal,
  walletBalance,
  singleWalletBalance,
  allTransactions,
  isGoalWithdraw,
  withdrawalWalletCredit,
  netSpendingAmount,
} from '../lib/calc.js'
import DonutChart from './DonutChart.jsx'
import EmptyState from './EmptyState.jsx'
import { btn } from '../lib/buttons.js'
import { buildSpendingInsights } from '../lib/insights.js'
import FinanceOutlook from './FinanceOutlook.jsx'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'

function compactNum(v) {
  if (v >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + ' jt'
  if (v >= 1e3) return 'Rp ' + (v / 1e3).toFixed(0) + ' rb'
  return String(v)
}

function weekStartISO(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  const dow = dt.getDay()
  const diff = dow === 0 ? -6 : 1 - dow
  dt.setDate(dt.getDate() + diff)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}
function fmtDayMonth(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

export default function Stats() {
  const { theme } = useTheme()
  const isDark = theme === 'dark'
  const { months, wallets } = useStore()
  const [rangeKey, setRangeKey] = useState('3')
  const [gran, setGran] = useState('bulanan')

  const ids = useMemo(() => Object.keys(months).sort(), [months])

  const ranged = useMemo(() => {
    if (rangeKey === 'all') return ids
    const n = Number(rangeKey)
    return ids.slice(-n)
  }, [ids, rangeKey])

  const data = useMemo(() => {
    let income = 0
    let allocated = 0
    let spent = 0
    let left = 0
    const catMap = {}
    const walMap = {}
    const isSingle = wallets.length === 1
    const primaryId = wallets[0]?.id
    const rows = ranged.map((mId) => {
      const m = months[mId]
      const txs = m.transactions || []
      let net = 0
      for (const t of txs) {
        if (t.type === 'transfer') {
          const from = t.walletId ?? (isSingle ? primaryId : null)
          const to = t.toWalletId ?? (isSingle ? primaryId : null)
          if (from) {
            walMap[from] ||= { in: 0, out: 0 }
            walMap[from].out += t.amount || 0
          }
          if (to) {
            walMap[to] ||= { in: 0, out: 0 }
            walMap[to].in += t.amount || 0
          }
          continue
        }
        net += netSpendingAmount(t)
        const wid = t.walletId ?? (isSingle ? primaryId : null)
        if (wid) {
          walMap[wid] ||= { in: 0, out: 0 }
          if (isGoalWithdraw(t)) walMap[wid].in += withdrawalWalletCredit(t)
          else if (t.type === 'refund' || t.type === 'income') walMap[wid].in += t.amount || 0
          else walMap[wid].out += t.amount || 0
        }
      }
      const inc = totalIncome(m)
      const aloc = totalAllocated(m)
      income += inc
      allocated += aloc
      spent += net
      left = monthLeftTotal(m)
      for (const cat of m.categories || []) {
        const used = categoryUsed(cat.id, txs)
        if (used <= 0) continue
        const key = cat.key || cat.name || cat.id
        if (!catMap[key]) catMap[key] = { name: cat.name, color: cat.color, value: 0 }
        catMap[key].value += used
      }
      return {
        mId,
        label: labelOf(mId),
        income: inc,
        allocated: aloc,
        spent: net,
        left: monthLeftTotal(m),
      }
    })
    const cats = Object.values(catMap).sort((a, b) => b.value - a.value)
    const all = allTransactions(months)
    const wals = wallets.map((w) => {
      const f = walMap[w.id] || { in: 0, out: 0 }
      const bal = wallets.length === 1 ? singleWalletBalance(w, months) : walletBalance(w, all)
      return {
        id: w.id,
        name: w.name,
        color: w.color,
        in: f.in,
        out: f.out,
        net: f.in - f.out,
        balance: bal,
      }
    })
    return { income, allocated, spent, left, rows, cats, wals }
  }, [ranged, months, wallets])

  // ponytail: hanya hari/minggu yang ada transaksi yang muncul (sparse), isi 0 untuk hari kosong kalau butuh garis kontinu
  const trend = useMemo(() => {
    if (gran === 'bulanan') return { key: 'bulanan', rows: data.rows }
    const bucket = {}
    for (const mId of ranged) {
      for (const t of months[mId]?.transactions || []) {
        const amount = netSpendingAmount(t)
        if (amount === 0) continue
        if (!t.date) continue
        const k = gran === 'harian' ? t.date : weekStartISO(t.date)
        bucket[k] ||= 0
        bucket[k] += amount
      }
    }
    const keys = Object.keys(bucket).sort()
    const rows = keys.map((k) => {
      if (gran === 'harian') return { label: fmtDayMonth(k), date: k, spent: bucket[k] }
      const [y, mo, d] = k.split('-').map(Number)
      const end = new Date(y, mo - 1, d + 6)
      const endISO = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`
      return { label: `${fmtDayMonth(k)}–${fmtDayMonth(endISO)}`, date: k, spent: bucket[k] }
    })
    return { key: gran, rows }
  }, [gran, ranged, months, data.rows])

  const input =
    'rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-tactile-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'

  // perbandingan bulan terakhir vs bulan sebelumnya (butuh minimal 2 bulan)
  const compare = (() => {
    const rows = data.rows
    if (rows.length < 2) return null
    const cur = rows[rows.length - 1]
    const prev = rows[rows.length - 2]
    return {
      label: cur.label,
      prevLabel: prev.label,
      items: [
        { label: 'Pemasukan', cur: cur.income, prev: prev.income, higherIsBetter: true },
        { label: 'Belanja', cur: cur.spent, prev: prev.spent, higherIsBetter: false },
        { label: 'Sisa', cur: cur.left, prev: prev.left, higherIsBetter: true },
      ],
    }
  })()

  const insights = useMemo(() => buildSpendingInsights(months, ranged), [months, ranged])

  const animIncome = useCountUp(data?.income || 0)
  const animAllocated = useCountUp(data?.allocated || 0)
  const animSpent = useCountUp(data?.spent || 0)
  const animLeft = useCountUp(data?.left || 0)

  const granBtn = (key, label) =>
    `rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-[transform,background-color,color] duration-120 ease-out-expo active:scale-[0.97] select-none ${
      gran === key
        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
    }`

  if (ids.length === 0) {
    return (
      <div className="space-y-5">
        <section className="space-y-3">
          <h2 className="font-sans text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">Statistik</h2>
        </section>
        <EmptyState
          title="Belum ada data statistik"
          sub="Statistik dan grafik tren akan muncul otomatis setelah Anda mencatat transaksi atau memiliki data bulan aktif."
        />
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-sans text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">Statistik</h2>
          <div className="flex items-center gap-2">
            <button onClick={() => window.print()} className={btn.ghost} aria-label="Cetak laporan">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M6 9V3h12v6" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                <rect x="6" y="14" width="12" height="8" rx="1" />
              </svg>
              Cetak
            </button>
            <select className={input} value={rangeKey} onChange={(e) => setRangeKey(e.target.value)} aria-label="Rentang bulan">
            <option value="3">3 bulan terakhir</option>
            <option value="6">6 bulan terakhir</option>
            <option value="12">12 bulan terakhir</option>
            <option value="all">Semua bulan</option>
          </select>
        </div>
        </div>
        <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          <button className={granBtn('harian', 'Harian')} onClick={() => setGran('harian')}>Harian</button>
          <button className={granBtn('mingguan', 'Mingguan')} onClick={() => setGran('mingguan')}>Mingguan</button>
          <button className={granBtn('bulanan', 'Bulanan')} onClick={() => setGran('bulanan')}>Bulanan</button>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3.5">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-tactile-sm transition hover:shadow-tactile dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Total Pemasukan</p>
          <p className="mt-1 font-sans text-lg font-bold tabular-nums text-teal-600 dark:text-teal-400">{formatRupiah(animIncome)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-tactile-sm transition hover:shadow-tactile dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Total Dialokasikan</p>
          <p className="mt-1 font-sans text-lg font-bold tabular-nums text-slate-900 dark:text-white">{formatRupiah(animAllocated)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-tactile-sm transition hover:shadow-tactile dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Total Belanja (net)</p>
          <p className="mt-1 font-sans text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">{formatRupiah(animSpent)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-tactile-sm transition hover:shadow-tactile dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Sisa Akhir Bulan</p>
          <p className={`mt-1 font-sans text-lg font-bold tabular-nums ${data.left < 0 ? 'text-rose-600' : 'text-slate-900 dark:text-white'}`}>
            {formatRupiah(animLeft)}
          </p>
        </div>
      </section>

      <FinanceOutlook />

      {/* Perbandingan bulan terakhir vs sebelumnya */}
      {compare && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-tactile-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-sans text-base font-bold text-slate-900 dark:text-white">Perbandingan Bulan</h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{compare.label} vs {compare.prevLabel}</p>
          <div className="mt-3.5 grid grid-cols-2 gap-3">
            {compare.items.map((it) => {
              const diff = it.cur - it.prev
              const up = diff > 0
              const good = it.higherIsBetter ? up : !up
              return (
                <div key={it.label} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800/80 dark:bg-slate-800/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{it.label}</span>
                    {diff !== 0 && (
                      <span className={`text-[10px] font-semibold tabular-nums ${good ? 'text-teal-600 dark:text-teal-400' : 'text-rose-500 dark:text-rose-400'}`}>
                        {up ? '▲' : '▼'} {formatRupiah(Math.abs(diff))}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-sans text-sm font-bold text-slate-900 dark:text-white">{formatRupiah(it.cur)}</p>
                  <p className="text-[10px] text-slate-400">bulan lalu: {formatRupiah(it.prev)}</p>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {insights.length > 0 && (
        <section className="rounded-2xl border border-indigo-200/70 bg-indigo-50/60 p-5 shadow-tactile-sm dark:border-indigo-900/60 dark:bg-indigo-950/20">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-sans text-base font-bold text-slate-900 dark:text-white">Insight Pengeluaran</h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Pola yang terlihat dari periode yang dipilih.</p>
            </div>
            <span className="rounded-full bg-indigo-500/10 px-2.5 py-1 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">Otomatis</span>
          </div>
          <div className="mt-3.5 space-y-2.5">
            {insights.map((insight) => {
              let title = ''
              let detail = ''
              if (insight.type === 'top-category') {
                title = `${insight.name} adalah pengeluaran terbesar`
                detail = `${formatRupiah(insight.amount)} selama periode ini.`
              } else if (insight.type === 'category-increase') {
                title = `${insight.name} meningkat dibanding bulan sebelumnya`
                detail = `Naik ${formatRupiah(insight.increase)} menjadi ${formatRupiah(insight.amount)}.`
              } else {
                title = 'Pengeluaran lebih sering terjadi di akhir pekan'
                detail = `${Math.round(insight.weekendShare * 100)}% dari total belanja terjadi pada Sabtu atau Minggu.`
              }
              return (
                <div key={`${insight.type}-${insight.name || 'weekend'}`} className="rounded-xl border border-indigo-100 bg-white/70 px-3.5 py-3 dark:border-indigo-900/60 dark:bg-slate-900/50">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{title}</p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{detail}</p>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {data.wals.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-tactile-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-sans text-base font-bold text-slate-900 dark:text-white">Per Dompet</h3>
          <div className="mt-3.5 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="pb-2.5 pr-3 font-semibold">Dompet</th>
                  <th className="pb-2.5 pr-3 text-right font-semibold">Masuk</th>
                  <th className="pb-2.5 pr-3 text-right font-semibold">Keluar</th>
                  <th className="pb-2.5 pr-3 text-right font-semibold">Net</th>
                  <th className="pb-2.5 text-right font-semibold">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {data.wals.map((w) => (
                  <tr key={w.id} className="border-t border-slate-100 dark:border-slate-800/80">
                    <td className="py-3 pr-3">
                      <span className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                        <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: w.color }} />
                        {w.name}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-right font-sans font-medium tabular-nums text-teal-600 dark:text-teal-400">{formatRupiah(w.in)}</td>
                    <td className="py-3 pr-3 text-right font-sans font-medium tabular-nums text-rose-500">{formatRupiah(w.out)}</td>
                    <td className={`py-3 pr-3 text-right font-sans font-medium tabular-nums ${w.net < 0 ? 'text-rose-500' : 'text-slate-900 dark:text-white'}`}>
                      {formatRupiah(w.net)}
                    </td>
                    <td className={`py-3 text-right font-sans font-bold tabular-nums ${w.balance < 0 ? 'text-rose-500' : 'text-slate-900 dark:text-white'}`}>
                      {formatRupiah(w.balance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Masuk/Keluar dalam rentang terpilih; Saldo = saldo saat ini dari seluruh bulan.
          </p>
        </section>
      )}

      {data.cats.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-tactile-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3">
            <h3 className="font-sans text-base font-bold text-slate-900 dark:text-white">Belanja per Kategori</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Ke mana saja pengeluaranmu dialokasikan selama periode ini?</p>
          </div>
          <DonutChart data={data.cats} totalLabel="Total Belanja" />
        </section>
      )}

      {trend.rows.length > 1 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-tactile-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3">
            <h3 className="font-sans text-base font-bold text-slate-900 dark:text-white">
              {gran === 'harian' ? 'Tren Harian' : gran === 'mingguan' ? 'Tren Mingguan' : 'Tren Bulanan'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Bagaimana pola arus kas pemasukan versus pengeluaran seiring waktu?</p>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={trend.rows} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={isDark ? 0.15 : 0.08} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: isDark ? '#cbd5e1' : '#64748b' }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 11, fill: isDark ? '#cbd5e1' : '#64748b' }} tickLine={false} axisLine={false} width={56} tickFormatter={compactNum} />
              <Tooltip
                formatter={(v) => formatRupiah(Number(v))}
                labelStyle={{ color: isDark ? '#f8fafc' : '#0f172a', fontWeight: 600 }}
                contentStyle={{
                  borderRadius: 16,
                  backgroundColor: isDark ? '#0f172a' : '#ffffff',
                  border: isDark ? '1px solid #1e293b' : '1px solid #e2e8f0',
                  color: isDark ? '#f8fafc' : '#0f172a',
                  boxShadow: '0 4px 20px -2px rgba(0,0,0,0.12)',
                }}
              />
              {gran === 'bulanan' && <Line type="monotone" dataKey="income" name="Pemasukan" stroke="#0d9488" strokeWidth={2.5} dot={false} />}
              <Line type="monotone" dataKey="spent" name="Belanja" stroke="#f43f5e" strokeWidth={2.5} dot={false} />
            </LineChart>
          </ResponsiveContainer>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            {gran === 'bulanan' && (
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                <span className="h-2.5 w-2.5 rounded-full bg-teal-600" />
                Pemasukan
              </span>
            )}
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
              Belanja
            </span>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-tactile-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 className="font-sans text-base font-bold text-slate-900 dark:text-white">Per Bulan</h3>
        <div className="mt-3.5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="pb-2.5 pr-3 font-semibold">Bulan</th>
                <th className="pb-2.5 pr-3 text-right font-semibold">Pemasukan</th>
                <th className="pb-2.5 pr-3 text-right font-semibold">Alokasi</th>
                <th className="pb-2.5 pr-3 text-right font-semibold">Belanja</th>
                <th className="pb-2.5 text-right font-semibold">Sisa</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.mId} className="border-t border-slate-100 dark:border-slate-800/80">
                  <td className="py-3 pr-3 font-medium text-slate-900 dark:text-white">{r.label}</td>
                  <td className="py-3 pr-3 text-right font-sans text-slate-900 dark:text-white">{formatRupiah(r.income)}</td>
                  <td className="py-3 pr-3 text-right font-sans text-teal-600 dark:text-teal-400">{formatRupiah(r.allocated)}</td>
                  <td className="py-3 pr-3 text-right font-sans text-slate-900 dark:text-white">{formatRupiah(r.spent)}</td>
                  <td className={`py-3 text-right font-sans font-bold ${r.left < 0 ? 'text-rose-500' : 'text-slate-900 dark:text-white'}`}>
                    {formatRupiah(r.left)}
                  </td>
                </tr>
              ))}
              {data.rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-slate-500 dark:text-slate-400">
                    Belum ada data bulan.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-slate-400">
          Pemasukan tidak termasuk carry-over. Sisa mencakup uang bebas, sisa pocket, dan tabungan; ringkasan menampilkan sisa bulan terakhir dalam rentang.
        </p>
      </section>

      <div className="h-4" />
    </div>
  )
}
