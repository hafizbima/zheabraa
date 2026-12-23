import { describe, it, expect, vi, beforeEach } from 'vitest'

const rpcMock = vi.fn()
const eqMock = vi.fn()

vi.mock('../src/supabase/init.js', () => ({
  supabase: {
    rpc: (...args) => rpcMock(...args),
    from: () => ({
      select: () => ({
        eq: (...args) => eqMock(...args),
      }),
    }),
  },
}))

const { channelName, fetchPages, resetAll } = await import('../src/store/backends/supabase.js')

beforeEach(() => {
  rpcMock.mockReset()
  eqMock.mockReset()
})

it('resetAll calls zheabraa_reset_all RPC and propagates errors before re-seeding', async () => {
  rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'rpc failed' } })
  await expect(resetAll('u1')).rejects.toEqual({ message: 'rpc failed' })
  expect(rpcMock).toHaveBeenCalledWith('zheabraa_reset_all')
  expect(eqMock).not.toHaveBeenCalled()

  rpcMock.mockResolvedValueOnce({ data: null, error: null })
  eqMock.mockResolvedValueOnce({ count: 1, error: null })
  eqMock.mockResolvedValueOnce({ count: 1, error: null })
  await resetAll('u1')
  expect(rpcMock).toHaveBeenCalledTimes(2)
  expect(eqMock).toHaveBeenCalledTimes(2)
})

it('fetches all result pages without dropping transactions', async () => {
  const rows = Array.from({ length: 1201 }, (_, id) => ({ id }))
  expect(await fetchPages(() => ({ range: async (start, end) => ({ data: rows.slice(start, end + 1) }) }))).toEqual(rows)
  expect(await fetchPages(() => ({ range: async (start, end) => ({ data: rows.slice(start, Math.min(start + 200, end + 1)), count: rows.length }) }))).toEqual(rows)
})

describe('supabase channel names', () => {
  const uid = 'u123'

  it('are unique per table and uid', () => {
    expect(channelName('wallets', uid)).toBe('gmm-wallets-u123')
    expect(channelName('months', uid)).toBe('gmm-months-u123')
    expect(channelName('categories', uid)).toBe('gmm-categories-u123')
    expect(channelName('transactions', uid)).toBe('gmm-transactions-u123')
  })

  it('include the month scope so two months never collide', () => {
    expect(channelName('categories', uid, '2026-08')).toBe('gmm-categories-u123-2026-08')
    expect(channelName('categories', uid, '2026-09')).toBe('gmm-categories-u123-2026-09')
    expect(channelName('transactions', uid, '2026-08')).toBe('gmm-transactions-u123-2026-08')
  })

  it('scope-less and scoped channels for the same table never collide', () => {
    const names = new Set([
      channelName('months', uid),
      channelName('categories', uid, '2026-08'),
      channelName('categories', uid, '2026-09'),
    ])
    expect(names.size).toBe(3)
  })
})
