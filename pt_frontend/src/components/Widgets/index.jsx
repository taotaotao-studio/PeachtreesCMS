import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { postsAPI } from '../../services/api'
import { useTheme } from '../../contexts/ThemeContext'
import { useLanguage } from '../../contexts/LanguageContext'

function isSafeLinkUrl(url) {
  if (typeof url !== 'string') return false
  const cleaned = url.trim().replace(/[\x00-\x20\x7F]/g, '')
  if (!cleaned) return false
  const lower = cleaned.toLowerCase()
  if (/^(javascript|vbscript|data):/.test(lower) || lower.startsWith('//')) return false
  return lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('/')
}

export default function Widgets() {
  const { siteOptions } = useTheme()
  const { lang } = useLanguage()
  const location = useLocation()
  const [archives, setArchives] = useState([])

  const showArchives = siteOptions.show_archives !== false
  const showFriendLinks = siteOptions.show_friend_links !== false
  const friendLinks = (Array.isArray(siteOptions.friend_links) ? siteOptions.friend_links : [])
    .filter(item => item && item.name && isSafeLinkUrl(item.url))

  useEffect(() => {
    if (!showArchives) {
      setArchives([])
      return
    }
    let cancelled = false
    postsAPI.getArchives()
      .then((res) => {
        if (!cancelled && res.success && Array.isArray(res.data)) {
          setArchives(res.data)
        }
      })
      .catch((err) => {
        console.error('Failed to load archives:', err)
      })
    return () => {
      cancelled = true
    }
  }, [showArchives])

  const hasArchives = showArchives && archives.length > 0
  const hasFriendLinks = showFriendLinks && friendLinks.length > 0

  if (!hasArchives && !hasFriendLinks) {
    return null
  }

  const currentYear = new URLSearchParams(location.search).get('year')

  return (
    <aside className="widgets">
      {hasArchives && (
        <section className="widget widget-archives">
          <h3 className="widget-title">{lang('widgetArchives')}</h3>
          <ul className="widget-list">
            {archives.map((item) => (
              <li key={item.year}>
                <NavLink
                  to={`/?year=${item.year}`}
                  className={() => (location.pathname === '/' && currentYear === String(item.year) ? 'active' : '')}
                >
                  <span className="widget-label">{item.year}</span>
                  <span className="widget-count">{item.count}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </section>
      )}

      {hasFriendLinks && (
        <section className="widget widget-links">
          <h3 className="widget-title">{lang('widgetFriendLinks')}</h3>
          <ul className="widget-list">
            {friendLinks.map((link, idx) => (
              <li key={link.id || `${link.url}-${idx}`}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={link.description || link.name}
                >
                  <span className="widget-label">{link.name}</span>
                  {link.description && (
                    <span className="widget-link-desc">{link.description}</span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  )
}
