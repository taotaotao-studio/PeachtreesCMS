import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { useTheme } from '../../contexts/ThemeContext'
import { pluginsAPI } from '../../services/api'
import { useEffect, useMemo, useState } from 'react'
import { publicUrl } from '../../utils/path'
import AdminBrandMark from '../../components/AdminBrandMark'

export default function AdminLayout() {
  const { user, installPhpExists, logout } = useAuth()
  const { lang, language, setLanguage } = useLanguage()
  const { siteOptions } = useTheme()
  const [plugins, setPlugins] = useState([])

  const isAdmin = user?.role === 1
  const siteTitle = siteOptions?.site_title?.trim() || 'PeachtreesCMS'
  const displayName = user?.nickname || user?.username || 'U'
  const avatarInitial = displayName.trim().charAt(0).toUpperCase()

  const langNames = {
    'zh-CN': lang('chineseSimplified'),
    'en-US': lang('english'),
    'ja-JP': lang('japanese'),
    'ko-KR': lang('korean'),
    'de-DE': lang('german'),
    'fr-FR': lang('french'),
    'es-ES': lang('spanish')
  }

  useEffect(() => {
    // Only load plugins list if the user is an administrator
    if (!isAdmin) return

    const loadPlugins = async () => {
      try {
        const res = await pluginsAPI.getList()
        if (res.success) {
          setPlugins(res.data)
        }
      } catch (err) {
        console.error('Failed to load plugins:', err)
      }
    }

    loadPlugins()
  }, [isAdmin])

  const pluginItems = useMemo(() => {
    if (!isAdmin) return []
    return plugins.filter((plugin) => plugin.enabled !== false).map((plugin) => {
      const label = language === 'en-US'
        ? plugin.name_en || plugin.name
        : plugin.name
      return {
        slug: plugin.slug,
        label,
        path: plugin.admin_path || `/admin/plugins/${plugin.slug}`
      }
    })
  }, [plugins, language, isAdmin])

  const navClass = ({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`

  return (
    <>
      {isAdmin && installPhpExists && (
        <div className="admin-sec-banner text-center">
          <i className="bi bi-exclamation-triangle-fill me-2"></i>
          {lang('secBannerInstall')}
        </div>
      )}
      <div className="admin-shell d-flex min-vh-100">
        {/* Sidebar */}
        <aside className="admin-sidebar d-flex flex-column flex-shrink-0">
          <div className="admin-sidebar-brand">
            <div className="admin-sidebar-mark">
              <AdminBrandMark size={20} />
            </div>
            <div className="admin-sidebar-brand-text">
              <div className="admin-sidebar-title" title={siteTitle}>{siteTitle}</div>
              <div className="admin-sidebar-subtitle">{lang('admin')}</div>
            </div>
          </div>

          <nav className="admin-sidebar-nav flex-grow-1">
            <ul className="nav flex-column">
              {/* Post List - Accessible to all (Admins and Authors) */}
              <li className="nav-item">
                <NavLink to="/admin/posts" end className={navClass}>
                  <i className="bi bi-file-text"></i>
                  <span>{lang('postList')}</span>
                </NavLink>
              </li>

              {/* Add Post - Accessible to all (Admins and Authors) */}
              <li className="nav-item">
                <NavLink to="/admin/posts/new" className={navClass}>
                  <i className="bi bi-plus-circle"></i>
                  <span>{lang('addPost')}</span>
                </NavLink>
              </li>

              {/* Profile / User edit - Accessible to all (Self Profile, Admin can see list too) */}
              <li className="nav-item">
                <NavLink to="/admin/users" className={navClass}>
                  <i className="bi bi-person-badge"></i>
                  <span>{isAdmin ? lang('users') : lang('editProfile')}</span>
                </NavLink>
              </li>

              {/* ADMIN-ONLY SIDEBAR OPTIONS */}
              {isAdmin && (
                <>
                  <li className="admin-sidebar-divider"></li>
                  <li className="nav-item">
                    <NavLink to="/admin/media" className={navClass}>
                      <i className="bi bi-folder2-open"></i>
                      <span>{lang('mediaManagement')}</span>
                    </NavLink>
                  </li>
                  <li className="nav-item">
                    <NavLink to="/admin/tags" className={navClass}>
                      <i className="bi bi-tags"></i>
                      <span>{lang('tags')}</span>
                    </NavLink>
                  </li>
                  <li className="nav-item">
                    <NavLink to="/admin/comments" className={navClass}>
                      <i className="bi bi-chat-dots"></i>
                      <span>{lang('comments')}</span>
                    </NavLink>
                  </li>
                  <li className="nav-item">
                    <NavLink to="/admin/comment-whitelist" className={navClass}>
                      <i className="bi bi-shield-check"></i>
                      <span>{lang('commentWhitelist')}</span>
                    </NavLink>
                  </li>

                  <li className="admin-sidebar-divider"></li>
                  <li className="nav-item">
                    <NavLink to="/admin/themes" className={navClass}>
                      <i className="bi bi-palette"></i>
                      <span>{lang('themeManagement')}</span>
                    </NavLink>
                  </li>
                  <li className="nav-item">
                    <NavLink to="/admin/patterns" className={navClass}>
                      <i className="bi bi-brush"></i>
                      <span>{lang('patternManagement')}</span>
                    </NavLink>
                  </li>
                  <li className="nav-item">
                    <NavLink to="/admin/settings" className={navClass}>
                      <i className="bi bi-gear"></i>
                      <span>{lang('settings')}</span>
                    </NavLink>
                  </li>
                  <li className="nav-item">
                    <NavLink to="/admin/data" className={navClass}>
                      <i className="bi bi-arrow-left-right"></i>
                      <span>{lang('dataManagement')}</span>
                    </NavLink>
                  </li>
                </>
              )}

              {/* Admin Plugins List */}
              {isAdmin && (pluginItems.length > 0 || plugins.length > 0) && (
                <>
                  <li className="admin-sidebar-section">{lang('plugins')}</li>
                  <li className="nav-item">
                    <NavLink to="/admin/plugins" className={navClass}>
                      <i className="bi bi-sliders"></i>
                      <span>{lang('pluginManagement')}</span>
                    </NavLink>
                  </li>
                  {pluginItems.map((plugin) => (
                    <li className="nav-item" key={plugin.slug}>
                      <NavLink to={plugin.path} className={navClass}>
                        <i className="bi bi-plug"></i>
                        <span>{plugin.label}</span>
                      </NavLink>
                    </li>
                  ))}
                </>
              )}
            </ul>
          </nav>

          {/* Sidebar footer: language selector */}
          <div className="admin-sidebar-footer">
            <div className="admin-lang-wrap">
              <i className="bi bi-globe2 admin-lang-icon" aria-hidden="true"></i>
              <select
                className="admin-lang-select"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                title="Language"
              >
                {Object.entries(langNames).map(([code, name]) => (
                  <option key={code} value={code}>{name}</option>
                ))}
              </select>
            </div>
          </div>
        </aside>

        {/* Main content */}
        <div className="admin-workspace flex-grow-1 d-flex flex-column min-w-0">
          {/* Top bar */}
          <header className="admin-topbar">
            <div className="admin-topbar-actions">
              <div className="admin-user-pill">
                <span className="admin-user-avatar" aria-hidden="true">{avatarInitial}</span>
                <span className="admin-user-name">{displayName}</span>
                <span className="admin-user-role">{isAdmin ? 'Admin' : 'Author'}</span>
              </div>
              <a
                href={publicUrl('/')}
                target="_blank"
                rel="noopener noreferrer"
                className="admin-topbar-btn"
              >
                <i className="bi bi-box-arrow-up-right"></i>
                <span>{lang('home')}</span>
              </a>
              <button
                type="button"
                className="admin-topbar-btn admin-topbar-logout"
                onClick={logout}
              >
                <i className="bi bi-box-arrow-right"></i>
                <span>{lang('logout')}</span>
              </button>
            </div>
          </header>

          {/* Page content */}
          <main className="admin-main flex-grow-1 p-4">
            <Outlet />
          </main>
        </div>
      </div>
    </>
  )
}
