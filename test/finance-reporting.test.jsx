import React from 'react'
import { cleanup, render, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('../src/store/StoreContext.jsx', () => {
  const december = {
    id:'2026-12', carryOver:0,
    categories:[{id:'transport',name:'Transport',budgetAmount:15000},{id:'goal',name:'Tabungan',budgetAmount:7000,goalAmount:50000,savedAmount:0,virtualSavedAmount:0}],
    transactions:[
      {id:'i',date:'2026-12-22',type:'income',amount:100000,walletId:'w1'},
      {id:'e',date:'2026-12-22',type:'expense',amount:3000,categoryId:'transport',walletId:'w1'},
      {id:'d',date:'2026-12-22',type:'expense',amount:4000,goalType:'deposit',categoryId:'goal',walletId:'w1'},
      {id:'w',date:'2026-12-22',type:'expense',amount:7000,goalType:'withdraw',categoryId:'goal',walletId:'w1',fromSavedAmount:4000,description:'QA withdrawal'},
    ],
  }
  const january = {id:'2027-01',carryOver:90000,categories:[{id:'j-goal',name:'Tabungan',budgetAmount:7000,savedAmount:7000,virtualSavedAmount:7000,goalAmount:50000}],transactions:[]}
  return {useStore:()=>({months:{'2026-12':december,'2027-01':january},currentMonth:december,wallets:[{id:'w1',name:'QA',openingBalance:0}]})}
})
vi.mock('../src/theme.js',()=>({useTheme:()=>({theme:'light'})}))
vi.mock('../src/hooks/useCountUp.js',()=>({useCountUp:value=>value}))
vi.mock('../src/components/FinanceOutlook.jsx',()=>({default:()=>null}))
vi.mock('../src/components/DonutChart.jsx',()=>({default:()=>null}))
vi.mock('recharts',()=>({LineChart:()=>null,Line:()=>null,XAxis:()=>null,YAxis:()=>null,Tooltip:()=>null,ResponsiveContainer:()=>null,CartesianGrid:()=>null}))

import Stats from '../src/components/Stats.jsx'
import Report from '../src/components/Report.jsx'
afterEach(cleanup)

it('shows spending without savings movements, actual income without carry-over and the latest closing balance',()=>{
  const view=render(<Stats />)
  expect(view.getByText('Total Belanja (net)').parentElement).toHaveTextContent('Rp 3.000')
  expect(view.getByText('Total Pemasukan').parentElement).toHaveTextContent('Rp 100.000')
  expect(view.getByText('Sisa Akhir Bulan').parentElement).toHaveTextContent('Rp 97.000')
})

it('reports only consumption and shows the cash and budget portions of a savings withdrawal',()=>{
  const view=render(<Report />)
  expect(view.getByText('Belanja',{exact:true}).parentElement).toHaveTextContent('Rp 3.000')
  const withdrawal=view.getByRole('row',{name:/QA withdrawal/})
  expect(within(withdrawal).getByText('+Rp 4.000')).toBeInTheDocument()
  expect(within(withdrawal).getByText(/Tarik Rp 7.000 · budget Rp 3.000/)).toBeInTheDocument()
})
