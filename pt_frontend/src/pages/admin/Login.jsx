import { useState } from 'react'
import { useNavigate, Navigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { useTheme } from '../../contexts/ThemeContext'
import { publicUrl } from '../../utils/path'
import AdminBrandMark from '../../components/AdminBrandMark'

export default function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const { lang } = useLanguage()
  const { siteOptions } = useTheme()

  if (user) {
    return <Navigate to="/admin/posts" replace />
  }

  const siteTitle = siteOptions?.site_title?.trim() || 'PeachtreesCMS'

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      await login(username, password)
      navigate('/admin/posts')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="admin-login-page">
      <div className="admin-login-shell">
        <div className="admin-login-card">
          <div className="admin-login-header">
            <div className="admin-login-mark">
              <AdminBrandMark size={24} />
            </div>
            <h1 className="admin-login-title">{siteTitle}</h1>
            <p className="admin-login-subtitle">{lang('admin')}</p>
          </div>

          {error && (
            <div className="admin-login-error" role="alert">
              <i className="bi bi-exclamation-circle"></i>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="admin-login-form">
            <div className="admin-login-field">
              <label className="admin-login-label" htmlFor="login-username">
                {lang('username')}
              </label>
              <div className="admin-login-input-wrap">
                <i className="bi bi-person admin-login-input-icon" aria-hidden="true"></i>
                <input
                  id="login-username"
                  type="text"
                  className="admin-login-input"
                  placeholder={lang('username')}
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoFocus
                />
              </div>
            </div>

            <div className="admin-login-field">
              <label className="admin-login-label" htmlFor="login-password">
                {lang('password')}
              </label>
              <div className="admin-login-input-wrap">
                <i className="bi bi-lock admin-login-input-icon" aria-hidden="true"></i>
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  className="admin-login-input admin-login-input-password"
                  placeholder={lang('password')}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="admin-login-eye"
                  onClick={() => setShowPassword(prev => !prev)}
                  tabIndex={-1}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  <i className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'}`}></i>
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="admin-login-submit"
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="spinner-border spinner-border-sm" role="status"></span>
                  <span>{lang('loading')}</span>
                </>
              ) : (
                <>
                  <span>{lang('loginButton')}</span>
                  <i className="bi bi-arrow-right admin-login-submit-arrow" aria-hidden="true"></i>
                </>
              )}
            </button>
          </form>
        </div>

        <div className="admin-login-footer">
          <a href={publicUrl('/')} className="admin-login-back">
            <i className="bi bi-arrow-left me-1"></i>
            {lang('home')}
          </a>
          <span className="admin-login-copy">© {new Date().getFullYear()} PeachtreesCMS</span>
        </div>
      </div>
    </div>
  )
}