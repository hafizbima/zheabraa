import { useState, useEffect, lazy, Suspense } from 'react'
import { StoreProvider, useStore } from './store/StoreContext.jsx'
import { RouterProvider, useRouter } from './lib/router.jsx'
import { haptic } from './lib/haptics.js'
import { useMachine, modalMachine, MODAL_TYPES } from './lib/stateMachines.js'
import Header from './components/Header.jsx'
import Dashboard from './components/Dashboard.jsx'
import TransactionList from './components/TransactionList.jsx'
import TransactionForm from './components/TransactionForm.jsx'
import Login from './components/Login.jsx'
import LandingPage from './components/LandingPage.jsx'
import LegalPage from './components/LegalPage.jsx'
import NotFound from './components/NotFound.jsx'
import { privateMode, configurationError } from './lib/config.js'

// Lazy load non-critical routes and modals to minimize initial bundle size
const SavingsView = lazy(() => import('./components/SavingsView.jsx'))
const Stats = lazy(() => import('./components/Stats.jsx'))
const Report = lazy(() => import('./components/Report.jsx'))
const CategoryManager = lazy(() => import('./components/CategoryManager.jsx'))
const BudgetTemplateManager = lazy(() => import('./components/BudgetTemplateManager.jsx'))
const WalletManager = lazy(() => import('./components/WalletManager.jsx'))
const RecurringManager = lazy(() => import('./components/RecurringManager.jsx'))
const TransferForm = lazy(() => import('./components/TransferForm.jsx'))
const IosInstallPrompt = lazy(() => import('./components/IosInstallPrompt.jsx'))

export default function App() {
  if (configurationError) return <main className="mx-auto max-w-md p-6"><h1 className="text-xl font-semibold">Konfigurasi Zheabraa belum valid</h1><p className="mt-2">Atur backend Supabase dan kredensial publik sebelum menggunakan aplikasi private.</p></main>
  return (
    <RouterProvider>
      <StoreProvider>
        <Root />
      </StoreProvider>
    </RouterProvider>
  )
}

function Root() {
  const { user, ready } = useStore()
  const { pathname, navigate } = useRouter()

  // Guard routing terproteksi dan redirect otomatis
  useEffect(() => {
    if (!ready) return

    if (privateMode && (pathname === '/' || pathname === '/register')) {
      navigate(user ? '/dashboard' : '/login', { replace: true })
    } else if (pathname === '/dashboard' && !user) {
      navigate('/login', { replace: true })
    } else if (
      (pathname === '/login' || pathname === '/register' || pathname === '/forgot-password') &&
      user
    ) {
      navigate('/dashboard', { replace: true })
    }
  }, [ready, pathname, user, navigate])

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] dark:bg-[#0D1117]">
        <div className="text-center text-slate-900 dark:text-white">
          <img
            src="/logo.png"
            alt="Logo Zheabraa"
            className="mx-auto mb-4 h-14 w-14 rounded-2xl border border-slate-200/80 object-cover shadow-tactile-sm dark:border-slate-800"
          />
          <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-slate-800 dark:border-slate-800 dark:border-t-teal-400" />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Memuat data…</p>
        </div>
      </div>
    )
  }

  // Routing Pages
  if (privateMode && (pathname === '/' || pathname === '/register')) return null
  if (pathname === '/') {
    return <LandingPage />
  }

  if (pathname === '/privasi') {
    return <LegalPage type="privasi" />
  }

  if (pathname === '/syarat') {
    return <LegalPage type="syarat" />
  }

  if (pathname === '/login' || pathname === '/register' || pathname === '/forgot-password') {
    if (user) return null
    return <Login />
  }

  if (pathname === '/dashboard') {
    if (!user) return null
    return <Shell />
  }

  // Rute tidak dikenal -> Halaman 404
  return <NotFound />
}

function Shell() {
  const { currentMonthId, notice, notify } = useStore()
  const [view, setView] = useState('dashboard')
  const [modalState, sendModal] = useMachine(modalMachine)

  const openNewTx = (prefillData) => {
    sendModal('OPEN_TRANSACTION', { prefill: prefillData || null })
  }

  const openEditTx = (monthId, tx) => {
    sendModal('OPEN_TRANSACTION', { monthId, tx })
  }

  const closeModal = () => sendModal('CLOSE')

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-slate-900 transition-colors duration-200 dark:bg-[#0D1117] dark:text-slate-100">
      <Header
        view={view}
        onViewChange={setView}
        onOpenWallets={() => sendModal('OPEN_WALLET')}
        onOpenInstallPrompt={() => sendModal('OPEN_INSTALL_PROMPT')}
      />

      <main className="mx-auto max-w-3xl px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-5">
        <Suspense
          fallback={
            <div className="flex h-64 items-center justify-center">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-teal-600 dark:border-slate-800 dark:border-t-teal-400" />
            </div>
          }
        >
          {view === 'dashboard' ? (
            <Dashboard
              onNewTx={openNewTx}
              onEditTx={openEditTx}
              onManageCategories={() => sendModal('OPEN_CATEGORY')}
              onManageBudgetTemplates={() => sendModal('OPEN_BUDGET_TEMPLATE')}
              onManageRecurring={() => sendModal('OPEN_RECURRING')}
              onTransfer={() => sendModal('OPEN_TRANSFER')}
            />
          ) : view === 'savings' ? (
            <SavingsView />
          ) : view === 'stats' ? (
            <Stats />
          ) : view === 'report' ? (
            <Report />
          ) : (
            <TransactionList onEditTx={openEditTx} />
          )}
        </Suspense>
      </main>

      {/* FAB */}
      <button
        onClick={() => { haptic.tap(); openNewTx(null) }}
        className="no-print fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] right-6 z-40 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-tactile-md transition-[transform,background-color,box-shadow] duration-120 ease-out-expo hover:-translate-y-0.5 hover:bg-slate-800 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400"
        aria-label="Tambah transaksi"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      </button>

      {modalState.status === MODAL_TYPES.TRANSACTION && (
        <TransactionForm
          monthId={modalState.payload?.monthId || currentMonthId}
          transaction={modalState.payload?.tx}
          prefill={modalState.payload?.prefill}
          onClose={closeModal}
        />
      )}
      <Suspense fallback={null}>
        {modalState.status === MODAL_TYPES.CATEGORY && <CategoryManager onClose={closeModal} />}
        {modalState.status === MODAL_TYPES.BUDGET_TEMPLATE && <BudgetTemplateManager onClose={closeModal} />}
        {modalState.status === MODAL_TYPES.WALLET && <WalletManager onClose={closeModal} />}
        {modalState.status === MODAL_TYPES.RECURRING && <RecurringManager onClose={closeModal} />}
        {modalState.status === MODAL_TYPES.TRANSFER && <TransferForm monthId={currentMonthId} onClose={closeModal} />}

        <IosInstallPrompt
          open={modalState.status === MODAL_TYPES.INSTALL_PROMPT ? true : undefined}
          onClose={closeModal}
        />
      </Suspense>

      {notice && (
        <div
          role="alert"
          onClick={() => notify('')}
          className={`animate-fade-up fixed left-1/2 top-4 z-[70] flex w-max max-w-[90vw] -translate-x-1/2 cursor-pointer items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium shadow-tactile-lg transition-[transform,opacity] duration-120 active:scale-95 ${
            (typeof notice === 'object' ? notice.type : 'error') === 'error'
              ? 'border-rose-500/80 bg-white text-rose-600 dark:border-rose-500/60 dark:bg-slate-900 dark:text-rose-400'
              : 'border-teal-500/80 bg-white text-teal-700 dark:border-teal-500/60 dark:bg-slate-900 dark:text-teal-300'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              (typeof notice === 'object' ? notice.type : 'error') === 'error' ? 'bg-rose-500' : 'bg-teal-500'
            }`}
          />
          <span>{typeof notice === 'object' ? notice.text : notice}</span>
        </div>
      )}
    </div>
  )
}
