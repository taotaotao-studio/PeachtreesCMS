import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { themesAPI, optionsAPI } from '../services/api'
import { publicUrl } from '../utils/path'

const THEME_LINK_ID = 'pt-theme-style'

const defaultLayout = {
  home: {
    template: 'single-column',
    columns: { sidebar: 'left' }
  },
  post: {
    template: 'single-column',
    columns: { sidebar: 'left' }
  }
}

const layoutForTheme = (theme) => {
  if (theme?.layout === 'two-column' || theme?.slug === 'peachtrees-two-column') {
    return {
      home: { template: 'two-column', columns: { sidebar: 'left' } },
      post: { template: 'two-column', columns: { sidebar: 'left' } }
    }
  }
  return defaultLayout
}

function parseJsonArray(raw) {
  if (Array.isArray(raw)) return raw
  if (typeof raw !== 'string' || !raw.trim()) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function normalizeSiteOptions(data = {}) {
  return {
    site_title: data.site_title || '',
    footer_text: data.footer_text || '',
    default_lang: data.default_lang || 'zh-CN',
    show_logo: data.show_logo === '1' || data.show_logo === true,
    show_rss: data.show_rss !== '0' && data.show_rss !== false,
    nav_links: parseJsonArray(data.nav_links),
    friend_links: parseJsonArray(data.friend_links),
    show_archives: data.show_archives !== '0' && data.show_archives !== false,
    show_friend_links: data.show_friend_links !== '0' && data.show_friend_links !== false
  }
}

const ThemeContext = createContext(null)

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(null)
  const [siteOptions, setSiteOptions] = useState(() => normalizeSiteOptions())
  const [loading, setLoading] = useState(true)
  const [isAdminRoute, setIsAdminRoute] = useState(() => window.location.hash.startsWith('#/admin'))

  useEffect(() => {
    let cancelled = false

    const loadData = async () => {
      setLoading(true)
      try {
        const [themeRes, optionsRes] = await Promise.all([
          themesAPI.getActive(),
          optionsAPI.get().catch(() => ({ success: false }))
        ])

        if (cancelled) return

        if (themeRes.success && themeRes.data) {
          setTheme({ ...themeRes.data })
        }

        if (optionsRes.success && optionsRes.data) {
          setSiteOptions(normalizeSiteOptions(optionsRes.data))
        }
      } catch (err) {
        console.error('Failed to load site data:', err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadData()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const handleHashChange = () => {
      setIsAdminRoute(window.location.hash.startsWith('#/admin'))
    }

    window.addEventListener('hashchange', handleHashChange)
    handleHashChange()

    return () => {
      window.removeEventListener('hashchange', handleHashChange)
    }
  }, [])

  useEffect(() => {
    const link = document.getElementById(THEME_LINK_ID)

    if (isAdminRoute) {
      if (link) link.remove()
      return
    }

    if (theme?.css_url) {
      let nextLink = link
      if (!nextLink) {
        nextLink = document.createElement('link')
        nextLink.id = THEME_LINK_ID
        nextLink.rel = 'stylesheet'
        document.head.appendChild(nextLink)
      }
      nextLink.href = publicUrl(theme.css_url)
    }
  }, [isAdminRoute, theme])

  useEffect(() => {
    if (siteOptions.site_title) {
      document.title = isAdminRoute ? `${siteOptions.site_title} - admin` : siteOptions.site_title
    }
  }, [siteOptions.site_title, isAdminRoute])

  const refetchSettings = async () => {
    try {
      const res = await optionsAPI.get()
      if (res.success && res.data) {
        setSiteOptions(normalizeSiteOptions(res.data))
      }
    } catch (err) {
      console.error('Failed to refetch site settings:', err)
    }
  }

  const value = useMemo(() => ({
    theme,
    loading,
    layout: layoutForTheme(theme),
    siteOptions,
    refetchSettings
  }), [theme, loading, siteOptions])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return ctx
}
