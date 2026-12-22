import React from 'react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('../src/store/StoreContext.jsx', () => ({
  useStore: () => ({
    wallets: [{ id: 'w1', name: 'Rekening Utama', openingBalance: 93000 }],
    currentMonthId: '2026-12',
    months: {
      '2026-12': {
        categories: [{ id: 'goal', name: 'Tabungan', budgetAmount: 10000, savedAmount: 4000, virtualSavedAmount: 0, goalAmount: 50000 }],
        transactions: [],
      },
    },
  }),
}))

import SaveGoalModal from '../src/components/SaveGoalModal.jsx'
afterEach(cleanup)

it('previews only cash returned to the wallet when a withdrawal also releases budget', () => {
  const view = render(<SaveGoalModal cat={{ id: 'goal' }} mode="pakai" available={14000} onSubmit={vi.fn()} onClose={vi.fn()} />)
  fireEvent.change(view.getByPlaceholderText('0'), { target: { value: '7000' } })
  expect(view.getByRole('combobox', { name: 'Dompet Tabungan' })).toHaveTextContent('Rp 97.000')
  expect(view.getByRole('combobox', { name: 'Dompet Tabungan' })).not.toHaveTextContent('Rp 100.000')
  expect(view.getByText(/Rp 4.000 kembali ke dompet; Rp 3.000 dilepas dari budget/)).toBeInTheDocument()
})
