import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { useTheme } from './ThemeContext'
import { languageUrl } from '../utils/path'

const LanguageContext = createContext(null)

const SUPPORTED_LANGS = ['zh-CN', 'en-US', 'ja-JP', 'ko-KR', 'de-DE', 'fr-FR', 'es-ES']

// <html lang> 映射：ja-JP -> ja 等，与文档描述一致（此前非中文一律写 'en'）
const HTML_LANG_MAP = {
  'zh-CN': 'zh-CN',
  'en-US': 'en',
  'ja-JP': 'ja',
  'ko-KR': 'ko',
  'de-DE': 'de',
  'fr-FR': 'fr',
  'es-ES': 'es'
}

export function LanguageProvider({ children }) {
  const { siteOptions, loading: themeLoading } = useTheme()

  // Default to Simplified Chinese
  const [language, setLanguage] = useState('zh-CN')
  const [translations, setTranslations] = useState({})
  const [loading, setLoading] = useState(true)

  const loadLanguage = useCallback(async (langCode) => {
    try {
      // no-cache：每次都向服务器校验语言包，避免浏览器缓存旧翻译导致改了语言包不生效
      const response = await fetch(languageUrl(langCode), { cache: 'no-cache' })
      if (!response.ok) throw new Error(`Failed to load ${langCode}`)
      const data = await response.json()
      setTranslations(prev => ({ ...prev, [langCode]: data }))
    } catch (err) {
      console.error(`Error loading language file:`, err)
    }
  }, [])

  // 清理旧版本遗留的手动语言偏好，避免与新逻辑（完全由站点默认语言决定）混淆
  useEffect(() => {
    try { localStorage.removeItem('pt_language') } catch { /* private mode */ }
  }, [])

  // 语言完全由系统设置 default_lang 决定（后台左栏语言下拉框已移除，
  // 不再读取 localStorage 或浏览器语言，避免覆盖站点默认语言）
  useEffect(() => {
    if (themeLoading) return

    const siteLang = siteOptions?.default_lang || 'zh-CN'
    const targetLang = SUPPORTED_LANGS.includes(siteLang) ? siteLang : 'zh-CN'

    const applyLanguage = async () => {
      // 并行加载目标语言 + 回退语言（减少首屏等待）
      const otherLang = targetLang === 'zh-CN' ? 'en-US' : 'zh-CN'
      await Promise.all([loadLanguage(targetLang), loadLanguage(otherLang)])

      setLanguage(targetLang)
      setLoading(false)
    }

    applyLanguage()
  }, [themeLoading, siteOptions?.default_lang, loadLanguage])

  useEffect(() => {
    document.documentElement.lang = HTML_LANG_MAP[language] || language.split('-')[0]
  }, [language])

  const lang = (key) => {
    const current = translations[language] || {}
    const fallback = translations['zh-CN'] || translations['en-US'] || {}

    return current[key] || fallback[key] || key
  }

  if (loading) {
    return <div style={{ padding: '20px', textAlign: 'center' }}>Loading Language...</div>
  }

  return (
    <LanguageContext.Provider value={{ language, lang, loading }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLanguage() {
  const context = useContext(LanguageContext)
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider')
  }
  return context
}
