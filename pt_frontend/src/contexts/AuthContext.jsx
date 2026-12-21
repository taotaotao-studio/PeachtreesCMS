import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { authAPI } from '../services/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [installPhpExists, setInstallPhpExists] = useState(false)
  const [loading, setLoading] = useState(true)

  const checkAuth = useCallback(async () => {
    try {
      const res = await authAPI.check()
      if (res.success && res.data.loggedIn) {
        setUser(res.data.user)
      } else {
        setUser(null)
      }
      setInstallPhpExists(Boolean(res?.data?.installPhpExists))
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    checkAuth()
  }, [checkAuth])

  const login = useCallback(async (username, password) => {
    const res = await authAPI.login(username, password)
    if (res.success) {
      setUser(res.data)
    }
    return res
  }, [])

  const logout = useCallback(async () => {
    await authAPI.logout()
    setUser(null)
  }, [])

  const value = useMemo(() => ({
    user,
    installPhpExists,
    loading,
    login,
    logout,
    checkAuth
  }), [user, installPhpExists, loading, login, logout, checkAuth])

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
