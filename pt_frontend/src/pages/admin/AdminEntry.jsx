import { useEffect, lazy } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'

// Admin-only stylesheets — bundled exclusively into this lazy chunk so public
// frontend pages never download or apply Bootstrap CSS.
import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap-icons/font/bootstrap-icons.css'
import '../../admin.css'

const AdminLayout = lazy(() => import('./Layout'))
const Login = lazy(() => import('./Login'))
const PostList = lazy(() => import('./PostList'))
const PostEdit = lazy(() => import('./PostEdit'))
const Tags = lazy(() => import('./Tags'))
const Users = lazy(() => import('./Users'))
const Comments = lazy(() => import('./Comments'))
const CommentWhitelist = lazy(() => import('./CommentWhitelist'))
const Themes = lazy(() => import('./Themes'))
const Patterns = lazy(() => import('./Patterns'))
const Settings = lazy(() => import('./Settings'))
const Media = lazy(() => import('./Media'))
const Data = lazy(() => import('./Data'))
const Plugins = lazy(() => import('./Plugins'))
const PluginDetail = lazy(() => import('./PluginDetail'))
const MailPublish = lazy(() => import('./MailPublish'))

function isAdminStylesheet(sheet) {
  const href = sheet.href || ''
  if (/AdminEntry|bootstrap|admin\.css/i.test(href)) return true
  const owner = sheet.ownerNode
  const devId = owner?.getAttribute?.('data-vite-dev-id') || ''
  if (/bootstrap|admin\.css/i.test(devId)) return true
  return false
}

function setAdminStylesDisabled(disabled) {
  for (const sheet of Array.from(document.styleSheets)) {
    if (isAdminStylesheet(sheet)) {
      sheet.disabled = disabled
    }
  }
}

function AdminRouteFallback() {
  return (
    <div style={{ textAlign: 'center', padding: '50px', color: '#6c757d' }}>
      <div className="spinner-border text-primary" role="status"></div>
    </div>
  )
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <AdminRouteFallback />
  if (!user) return <Navigate to="/admin/login" replace />
  return children
}

function AdminOnlyRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <AdminRouteFallback />
  if (!user) return <Navigate to="/admin/login" replace />
  if (user.role !== 1) return <Navigate to="/admin/posts" replace />
  return children
}

export default function AdminEntry() {
  // Enable admin/Bootstrap styles while mounted on /admin/*, and disable them
  // immediately if the user navigates back to a public frontend route in the same tab.
  useEffect(() => {
    setAdminStylesDisabled(false)
    return () => {
      setAdminStylesDisabled(true)
    }
  }, [])

  return (
    <Routes>
      <Route path="login" element={<Login />} />
      <Route
        path="*"
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/admin/posts" replace />} />
        <Route path="posts" element={<PostList />} />
        <Route path="posts/new" element={<PostEdit />} />
        <Route path="posts/edit/:id" element={<PostEdit />} />
        <Route path="users" element={<Users />} />

        {/* Admin-only pages */}
        <Route path="media" element={<AdminOnlyRoute><Media /></AdminOnlyRoute>} />
        <Route path="tags" element={<AdminOnlyRoute><Tags /></AdminOnlyRoute>} />
        <Route path="comments" element={<AdminOnlyRoute><Comments /></AdminOnlyRoute>} />
        <Route path="comment-whitelist" element={<AdminOnlyRoute><CommentWhitelist /></AdminOnlyRoute>} />
        <Route path="themes" element={<AdminOnlyRoute><Themes /></AdminOnlyRoute>} />
        <Route path="patterns" element={<AdminOnlyRoute><Patterns /></AdminOnlyRoute>} />
        <Route path="settings" element={<AdminOnlyRoute><Settings /></AdminOnlyRoute>} />
        <Route path="data" element={<AdminOnlyRoute><Data /></AdminOnlyRoute>} />
        <Route path="plugins" element={<AdminOnlyRoute><Plugins /></AdminOnlyRoute>} />
        <Route path="plugins/mail-publish" element={<AdminOnlyRoute><MailPublish /></AdminOnlyRoute>} />
        <Route path="plugins/:slug" element={<AdminOnlyRoute><PluginDetail /></AdminOnlyRoute>} />

        <Route path="*" element={<Navigate to="/admin/posts" replace />} />
      </Route>
    </Routes>
  )
}
