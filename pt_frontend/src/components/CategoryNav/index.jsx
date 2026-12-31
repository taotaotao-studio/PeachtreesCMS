import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { tagsAPI } from '../../services/api'
import { useTheme } from '../../contexts/ThemeContext'
import { publicUrl } from '../../utils/path'

function normalizeNavUrl(url) {
  const raw = String(url || '').trim()
  if (!raw) return ''
  const cleaned = raw.replace(/[\x00-\x20\x7F]/g, '')
  const lower = cleaned.toLowerCase()
  if (/^(javascript|vbscript|data):/.test(lower) || lower.startsWith('//')) return ''
  // Normalize legacy #/post/about -> /post/about for BrowserRouter internal links
  if (cleaned.startsWith('#/')) return cleaned.slice(1)
  if (lower.startsWith('http://') || lower.startsWith('https://') || cleaned.startsWith('/')) {
    return cleaned
  }
  return ''
}

export default function CategoryNav({ className = '' }) {
  const [tags, setTags] = useState([])
  const location = useLocation()
  const { siteOptions } = useTheme()

  useEffect(() => {
    loadTags()
  }, [])

  const loadTags = async () => {
    try {
      const res = await tagsAPI.getList()
      if (res.success) {
        setTags(res.data)
      }
    } catch (err) {
      console.error('Failed to load tags:', err)
    }
  }

  const navLinks = (Array.isArray(siteOptions?.nav_links) ? siteOptions.nav_links : [])
    .map((item) => ({
      ...item,
      label: String(item?.label || '').trim(),
      url: normalizeNavUrl(item?.url)
    }))
    .filter((item) => item.label && item.url)

  const currentTag = new URLSearchParams(location.search).get('tag')

  return (
    <nav className={className}>
      <ul>
        {tags.map(tag => (
          <li key={tag.id}>
            <NavLink
              to={`/?tag=${tag.tag}`}
              className={() => (location.pathname === '/' && currentTag === tag.tag ? 'active' : '')}
            >
              {tag.display_name}
            </NavLink>
          </li>
        ))}
        {navLinks.map((item, idx) => {
          const isInternal = item.url.startsWith('/')
          if (isInternal && !item.open_new_tab) {
            return (
              <li key={item.id || `nav-${idx}`} className="nav-custom-link">
                <NavLink
                  to={item.url}
                  end
                  className={({ isActive }) => (isActive ? 'active' : '')}
                >
                  {item.label}
                </NavLink>
              </li>
            )
          }
          const href = isInternal ? publicUrl(item.url) : item.url
          return (
            <li key={item.id || `nav-${idx}`} className="nav-custom-link">
              <a
                href={href}
                target={item.open_new_tab ? '_blank' : undefined}
                rel={item.open_new_tab ? 'noopener noreferrer' : undefined}
              >
                {item.label}
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
