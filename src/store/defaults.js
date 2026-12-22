import { uid, slugify } from '../lib/id.js'
import { labelOf } from '../lib/dates.js'
import { CATEGORY_COLORS, WALLET_COLORS } from '../lib/palette.js'

export const DEFAULT_CATEGORY_NAMES = [
  'Transport',
  'Makan & Belanja',
  'Tagihan & Utilitas',
  'Sedekah & Donasi',
  'Tabungan',
  'Hiburan',
]

export function defaultCategories() {
  return DEFAULT_CATEGORY_NAMES.map((name, i) => ({
    id: uid(),
    name,
    key: slugify(name),
    budgetAmount: 0,
    goalAmount: 0,
    savedAmount: 0,
    virtualSavedAmount: 0,
    color: CATEGORY_COLORS[i % CATEGORY_COLORS.length],
    order: i,
  }))
}

export function defaultWallets() {
  return [{ id: uid(), name: 'Rekening Utama', color: WALLET_COLORS[1], openingBalance: 0, order: 0 }]
}

export const getPrimaryWallet = (wallets) => wallets?.[0] || null

export function createBlankMonth(mId) {
  return {
    id: mId,
    label: labelOf(mId),
    carryOver: 0,
    carryOverWalletId: null,
    carryOvers: [],
    incomes: [{ id: uid(), label: 'Gaji', amount: 0 }],
    categories: defaultCategories(),
    transactions: [],
    createdAt: Date.now(),
  }
}
