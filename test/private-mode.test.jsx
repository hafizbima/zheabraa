import React from 'react'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'

vi.mock('../src/lib/config.js', () => ({ privateMode: true, localMode: false, configurationError: false }))
vi.mock('../src/store/backend.js', () => ({ default: { mode: 'supabase', onAuthChange(cb) { cb(null); return () => {} } } }))
const { default: App } = await import('../src/App.jsx')
window.scrollTo = vi.fn()
afterEach(cleanup)

it('redirects a private registration URL to login and hides account creation', async () => {
  window.history.replaceState({}, '', '/register')
  render(<App />)
  await waitFor(() => expect(window.location.pathname).toBe('/login'))
  await screen.findByRole('heading', { name: 'Masuk' })
  expect(screen.queryByRole('button', { name: 'Buat akun' })).toBeNull()
})
