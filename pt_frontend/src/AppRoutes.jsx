import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { ThemeProvider } from './contexts/ThemeContext'
import { LanguageProvider } from './contexts/LanguageContext'
import { AuthProvider } from './contexts/AuthContext'

// Public homepage loads eagerly; post detail & entire admin panel lazy-load on demand
import Home from './pages/Home'
const PostDetail = lazy(() => import('./pages/PostDetail'))
const AdminEntry = lazy(() => import('./pages/admin/AdminEntry'))

function RouteFallback() {
  return (
    <div style={{ textAlign: 'center', padding: '50px', color: '#6c757d' }}>
      Loading...
    </div>
  )
}

export function AppProviders({ children }) {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>{children}</AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  )
}

export function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/post/:identifier" element={<PostDetail />} />
        <Route path="/admin/*" element={<AdminEntry />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
