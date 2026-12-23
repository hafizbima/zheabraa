import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { cleanup, render, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('../src/store/backend.js', async () => {
  const local = await import('../src/store/backends/local.js')
  return { default: local.default }
})
vi.mock('../src/lib/config.js', () => ({ privateMode: false, localMode: true, configurationError: false }))
vi.mock('../src/hooks/useCountUp.js', () => ({ useCountUp: (v) => v }))
vi.mock('recharts', () => ({
  LineChart: () => null,
  Line: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  ResponsiveContainer: () => null,
  CartesianGrid: () => null,
  PieChart: () => null,
  Pie: () => null,
  Cell: () => null,
}))

const localBackend = await import('../src/store/backends/local.js')
const { StoreProvider } = await import('../src/store/StoreContext.jsx')
const { default: WalletManager } = await import('../src/components/WalletManager.jsx')
const { default: CategoryManager } = await import('../src/components/CategoryManager.jsx')
const { default: Report } = await import('../src/components/Report.jsx')
const { default: Stats } = await import('../src/components/Stats.jsx')
const { default: TransactionList } = await import('../src/components/TransactionList.jsx')
const { default: Header } = await import('../src/components/Header.jsx')
const backupMod = await import('../src/lib/backup.js')

function wrap(ui) {
  return render(<StoreProvider>{ui}</StoreProvider>)
}

describe('Audit UI regressions', () => {
  beforeEach(() => {
    localStorage.clear()
    localBackend.reset()
  })

  afterEach(() => {
    cleanup()
  })

  it('WalletManager computes formatted/negative openingBalance accurately and adjusts without string corruption', async () => {
    const user = userEvent.setup()
    const { uid } = await localBackend.signIn('wallet-reg@example.invalid', '123456')
    await localBackend.restoreAll(uid, {
      wallets: [
        { id: 'w1', name: 'Utama', color: '#0ea5e9', openingBalance: 1000000, order: 0 },
        { id: 'w2', name: 'Minus', color: '#f43f5e', openingBalance: -50000, order: 1 },
      ],
      months: {
        '2026-12': {
          id: '2026-12',
          label: 'Desember 2026',
          carryOver: 0,
          categories: [],
          transactions: [{ id: 't1', date: '2026-12-01', type: 'income', amount: 250000, walletId: 'w1', description: 'Gaji', createdAt: 1 }],
        },
      },
      templates: [],
      budgetTemplates: [],
    })

    const { getAllByText, getByPlaceholderText, getByRole, getByText } = wrap(<WalletManager onClose={() => {}} />)
    await waitFor(() => expect(getByText('Rp 1.250.000')).toBeInTheDocument())
    expect(getByText('-Rp 50.000')).toBeInTheDocument()

    // Adjust balance of Utama from 1.250.000 -> 1.500.000 (delta +250.000 -> openingBalance 1.250.000)
    await user.click(getAllByText('Sesuaikan')[0])
    const adjustDialog = getByRole('dialog', { name: /Sesuaikan Saldo/ })
    const adjustInput = within(adjustDialog).getByPlaceholderText('mis. 1250000')
    await user.clear(adjustInput)
    await user.type(adjustInput, '1500000')
    await user.click(within(adjustDialog).getByRole('button', { name: 'Sesuaikan' }))

    await waitFor(async () => {
      const data = await localBackend.loadAll(uid)
      expect(data.wallets.find((w) => w.id === 'w1').openingBalance).toBe(1250000)
    })

    // Reorder wallet enables Simpan Perubahan
    const saveBtn = getByRole('button', { name: /Simpan Perubahan/ })
    expect(saveBtn).toBeDisabled()
    await user.click(getAllByText('▼')[0])
    await waitFor(() => expect(getByRole('button', { name: /Simpan Perubahan \(1\)/ })).toBeEnabled())
  })

  it('Header backup restore does not throw ReferenceError: setBusy is not defined', async () => {
    const spy = vi.spyOn(backupMod, 'importBackup').mockRejectedValueOnce(new Error('File backup tidak valid'))
    await localBackend.signIn('header-reg@example.invalid', '123456')

    const { container, getByRole } = wrap(<Header view="dashboard" onViewChange={() => {}} onOpenWallets={() => {}} />)
    await waitFor(() => expect(getByRole('button', { name: 'Pengaturan' })).toBeInTheDocument())
    await userEvent.setup().click(getByRole('button', { name: 'Pengaturan' }))
    const fileInput = container.querySelector('input[type="file"]')
    const badFile = new File(['{bad'], 'backup.json', { type: 'application/json' })
    fireEvent.change(fileInput, { target: { files: [badFile] } })

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1))
    spy.mockRestore()
  })

  it('Report includes saving pocket without goalAmount and CategoryManager shows computed goalSaved', async () => {
    const { uid } = await localBackend.signIn('rep-reg@example.invalid', '123456')
    await localBackend.restoreAll(uid, {
      wallets: [{ id: 'w1', name: 'Utama', color: '#0ea5e9', openingBalance: 0, order: 0 }],
      months: {
        '2026-12': {
          id: '2026-12',
          label: 'Desember 2026',
          carryOver: 0,
          categories: [
            { id: 'c-save', name: 'Cadangan', key: 'cadangan', budgetAmount: 7000, goalAmount: 0, savedAmount: 10000, virtualSavedAmount: 3000, pocketType: 'saving', color: '#6366f1', order: 0 },
          ],
          transactions: [],
        },
      },
      templates: [],
      budgetTemplates: [],
    })

    const rep = wrap(<Report />)
    await waitFor(() => expect(rep.getAllByText('Rp 17.000').length).toBeGreaterThanOrEqual(2))
    rep.unmount()

    const cm = wrap(<CategoryManager onClose={() => {}} />)
    await waitFor(() => expect(cm.getByText('Rp 17.000')).toBeInTheDocument())
  })

  it('Stats merges rolled-over categories by stable key and colors higher Pemasukan positively', async () => {
    const { uid } = await localBackend.signIn('stats-reg@example.invalid', '123456')
    await localBackend.restoreAll(uid, {
      wallets: [{ id: 'w1', name: 'Utama', color: '#0ea5e9', openingBalance: 0, order: 0 }],
      months: {
        '2026-11': {
          id: '2026-11',
          label: 'November 2026',
          carryOver: 0,
          categories: [{ id: 'food-nov', name: 'Makan', key: 'makan', budgetAmount: 100000, goalAmount: 0, savedAmount: 0, color: '#0d9488', order: 0 }],
          transactions: [
            { id: 'i1', date: '2026-11-01', type: 'income', amount: 100000, walletId: 'w1', description: 'Gaji', createdAt: 1 },
            { id: 'e1', date: '2026-11-02', type: 'expense', amount: 20000, categoryId: 'food-nov', walletId: 'w1', description: 'Lunch', createdAt: 2 },
          ],
        },
        '2026-12': {
          id: '2026-12',
          label: 'Desember 2026',
          carryOver: 80000,
          categories: [{ id: 'food-dec', name: 'Makan', key: 'makan', budgetAmount: 100000, goalAmount: 0, savedAmount: 0, color: '#0d9488', order: 0 }],
          transactions: [
            { id: 'i2', date: '2026-12-01', type: 'income', amount: 150000, walletId: 'w1', description: 'Gaji', createdAt: 1 },
            { id: 'e2', date: '2026-12-02', type: 'expense', amount: 30000, categoryId: 'food-dec', walletId: 'w1', description: 'Dinner', createdAt: 2 },
          ],
        },
      },
      templates: [],
      budgetTemplates: [],
    })

    const { getAllByText, getByText } = wrap(<Stats />)
    await waitFor(() => expect(getAllByText('Rp 50.000').length).toBeGreaterThanOrEqual(1))
    const incDiff = getByText('▲ Rp 50.000')
    expect(incDiff.className).toContain('text-teal-700')
  })

  it('TransactionList Tabungan filter matches custom-description goal transactions and global search resolves per-month category names', async () => {
    const user = userEvent.setup()
    const { uid } = await localBackend.signIn('txlist-reg@example.invalid', '123456')
    await localBackend.restoreAll(uid, {
      wallets: [{ id: 'w1', name: 'Utama', color: '#0ea5e9', openingBalance: 0, order: 0 }],
      months: {
        '2026-11': {
          id: '2026-11',
          label: 'November 2026',
          carryOver: 0,
          categories: [{ id: 'old-cat', name: 'Belanja Nov', key: 'belanja-nov', budgetAmount: 50000, goalAmount: 0, savedAmount: 0, color: '#0ea5e9', order: 0 }],
          transactions: [{ id: 't-nov', date: '2026-11-05', type: 'expense', amount: 12000, categoryId: 'old-cat', walletId: 'w1', description: 'CariAku', createdAt: 1 }],
        },
        '2026-12': {
          id: '2026-12',
          label: 'Desember 2026',
          carryOver: 0,
          categories: [{ id: 'sav-cat', name: 'Liburan', key: 'liburan', budgetAmount: 0, goalAmount: 100000, savedAmount: 50000, virtualSavedAmount: 0, color: '#6366f1', order: 0 }],
          transactions: [{ id: 't-sav', date: '2026-12-02', type: 'expense', amount: 15000, categoryId: 'sav-cat', walletId: 'w1', goalType: 'deposit', description: 'Bonus akhir tahun [goal-deposit]', createdAt: 2 }],
        },
      },
      templates: [],
      budgetTemplates: [],
    })

    const { getByDisplayValue, getByText, getByRole, getByPlaceholderText } = wrap(<TransactionList onEditTx={() => {}} />)
    await waitFor(() => expect(getByText(/Bonus akhir tahun/)).toBeInTheDocument())

    await user.selectOptions(getByDisplayValue('Semua kategori'), 'tabungan')
    expect(getByText(/Bonus akhir tahun/)).toBeInTheDocument()

    await user.click(getByRole('button', { name: 'Semua Bulan' }))
    await user.type(getByPlaceholderText(/Cari keterangan di semua bulan/), 'CariAku')
    await waitFor(() => expect(getByText('Belanja Nov')).toBeInTheDocument())
  })
})
