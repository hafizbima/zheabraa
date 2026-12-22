import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react'
import backend from './backend.js'
import { friendlyAuthError } from '../lib/auth.js'
import { privateMode } from '../lib/config.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [authReady, setAuthReady] = useState(false)

  useEffect(() => {
    let resolved = false
    const unsub = backend.onAuthChange((u) => {
      resolved = true
      setUser(u)
      setAuthReady(true)
    })
    const timer = setTimeout(() => {
      if (!resolved) setAuthReady(true)
    }, 4000)
    return () => {
      clearTimeout(timer)
      if (typeof unsub === 'function') unsub()
    }
  }, [])

  // --- auth actions ---
  const login = useCallback(async (email, password) => {
    try {
      await backend.signIn(email, password)
      return { ok: true }
    } catch (e) {
      return { error: friendlyAuthError(e) }
    }
  }, [])

  const signup = useCallback(async (email, password, displayName) => {
    if (privateMode) return { error: 'Pendaftaran akun baru ditutup.' }
    try {
      await backend.signUp(email, password, displayName)
      return { ok: true }
    } catch (e) {
      return { error: friendlyAuthError(e) }
    }
  }, [])

  const logout = useCallback(() => {
    backend.signOut().catch(console.error)
  }, [])

  const resetPassword = useCallback(async (email) => {
    try {
      await backend.resetPassword(email)
      return { ok: true }
    } catch (e) {
      return { error: friendlyAuthError(e) }
    }
  }, [])

  const value = useMemo(
    () => ({
      backendMode: backend.mode,
      user,
      authReady,
      login,
      signup,
      logout,
      resetPassword,
    }),
    [user, authReady, login, signup, logout, resetPassword],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
