import { useMemo, useState } from 'react'
import { useStore } from '../store/StoreContext.jsx'
import { financeOutlook, savingMonths } from '../lib/outlook.js'
import { savingsSummary } from '../lib/calc.js'
import { formatRupiah, formatNumberInput, toInt } from '../lib/money.js'

export default function FinanceOutlook() {
  const { months, templates, wallets } = useStore()
  const outlook = useMemo(() => financeOutlook(months, templates, wallets), [months, templates, wallets])
  const [selected, setSelected] = useState('')
  const [monthly, setMonthly] = useState('')
  if (!outlook) return null
  const goals = savingsSummary(months, outlook.id).goals.filter(g => g.goal > 0)
  const goal = goals.find(g => g.id === selected) || goals[0]
  const duration = goal ? savingMonths(goal.goal, goal.saved, toInt(monthly)) : null
  const section = 'rounded-2xl border border-slate-200/80 bg-white p-5 shadow-tactile-sm dark:border-slate-800 dark:bg-slate-900'
  return <div className="space-y-3">
    <section className={section}>
      <h3 className="font-bold">Proyeksi uang bebas akhir bulan</h3>
      <p className={`mt-2 text-2xl font-bold tabular-nums ${outlook.projected < 0 ? 'text-rose-600' : 'text-teal-700 dark:text-teal-400'}`}>{formatRupiah(outlook.projected)}</p>
      <dl className="mt-3 space-y-2 text-sm">
        <div className="flex justify-between gap-3"><dt>Perkiraan belanja bebas / hari</dt><dd>{formatRupiah(outlook.daily)}</dd></div>
        <div className="flex justify-between gap-3"><dt>Pemasukan terjadwal belum tercatat</dt><dd>{formatRupiah(outlook.futureIncome)}</dd></div>
        <div className="flex justify-between gap-3"><dt>Kewajiban uang bebas tersisa</dt><dd>{formatRupiah(outlook.obligations)}</dd></div>
      </dl>
      <p className="mt-3 text-xs text-slate-500">Estimasi berdasarkan transaksi bulan berjalan dan jadwal aktif; bukan saldo rekening bank.</p>
    </section>
    <section className={section}>
      <h3 className="font-bold">Kalender tagihan belum dibayar</h3>
      {outlook.bills.length ? <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">{outlook.bills.map(b => <li key={b.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span><strong>{String(b.day).padStart(2,'0')}</strong> · {b.description || 'Tagihan'}</span><span className="tabular-nums">{formatRupiah(b.amount)}</span></li>)}</ul> : <p className="mt-2 text-sm text-slate-500">Tidak ada tagihan aktif yang belum dibayar.</p>}
    </section>
    {!!outlook.anomalies.length && <section className={section}>
      <h3 className="font-bold">Pengeluaran tidak biasa</h3>
      <p className="mt-1 text-xs text-slate-500">Minimal dua kali median transaksi kategori yang sama pada tiga bulan sebelumnya.</p>
      {outlook.anomalies.map(t => <div key={t.id} className="mt-3 flex justify-between gap-2 text-sm"><span>{t.description || t.date}</span><span className="tabular-nums">{formatRupiah(t.amount)}</span></div>)}
    </section>}
    {goal && <section className={section}>
      <h3 className="font-bold">Simulasi target tabungan</h3>
      <label className="mt-3 block text-sm">Target<select className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-700" value={goal.id} onChange={e => setSelected(e.target.value)}>{goals.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
      <label className="mt-3 block text-sm">Setoran per bulan (Rp)<input inputMode="numeric" className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-700" value={monthly} onChange={e=>setMonthly(formatNumberInput(e.target.value))} placeholder="0" /></label>
      <p className="mt-3 text-sm">Kekurangan: <strong>{formatRupiah(Math.max(0, goal.goal-goal.saved))}</strong></p>
      <p className="mt-1 text-sm text-slate-500">{duration === 0 ? 'Target tercapai.' : duration == null ? 'Masukkan setoran bulanan untuk simulasi.' : `Estimasi tercapai dalam ${duration} bulan, dengan setoran yang sama.`}</p>
    </section>}
  </div>
}
