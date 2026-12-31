import { useState, useEffect } from 'react'
import { optionsAPI } from '../../services/api'
import { useLanguage } from '../../contexts/LanguageContext'
import { useTheme } from '../../contexts/ThemeContext'
import TiptapSimpleEditor from '../../components/TiptapSimpleEditor'
import ApiTokensCard from '../../components/ApiTokensCard'
import SystemUpdateCard from '../../components/SystemUpdateCard'
import MediaModal from '../../components/MediaModal'
import { uploadUrl } from '../../utils/path'
import { toast } from '../../utils/toast'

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

export default function Settings() {
    const { lang } = useLanguage()
    const { refetchSettings } = useTheme()
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [settings, setSettings] = useState({
        site_title: '',
        footer_text: '',
        default_lang: 'zh-CN',
        show_logo: false,
        show_rss: true,
        show_archives: true,
        show_friend_links: true
    })

    // SEO & Social Sharing (X / Open Graph) settings
    const [sharing, setSharing] = useState({
        site_description: '',
        site_url: '',
        twitter_site: '',
        default_og_image: ''
    })
    const [savingSharing, setSavingSharing] = useState(false)
    const [ogMediaOpen, setOgMediaOpen] = useState(false)

    // Analytics settings (Google Analytics & Baidu Tongji)
    const [analytics, setAnalytics] = useState({
        google_analytics: '',
        baidu_analytics: ''
    })
    const [savingAnalytics, setSavingAnalytics] = useState(false)

    // Friend links widget items (stored in pt_options.friend_links)
    const [friendLinks, setFriendLinks] = useState([])
    const [linkForm, setLinkForm] = useState({ name: '', url: '', description: '' })
    const [savingLinks, setSavingLinks] = useState(false)

    useEffect(() => {
        loadSettings()
    }, [])

    const loadSettings = async () => {
        setLoading(true)
        try {
            const res = await optionsAPI.get()
            if (res.success) {
                setSettings({
                    site_title: res.data.site_title || '',
                    footer_text: res.data.footer_text || '',
                    default_lang: res.data.default_lang || 'zh-CN',
                    show_logo: res.data.show_logo === '1' || res.data.show_logo === true,
                    show_rss: res.data.show_rss !== '0' && res.data.show_rss !== false,
                    show_archives: res.data.show_archives !== '0' && res.data.show_archives !== false,
                    show_friend_links: res.data.show_friend_links !== '0' && res.data.show_friend_links !== false
                })
                setSharing({
                    site_description: res.data.site_description || '',
                    site_url: res.data.site_url || '',
                    twitter_site: res.data.twitter_site || '',
                    default_og_image: res.data.default_og_image || ''
                })
                setAnalytics({
                    google_analytics: res.data.google_analytics || '',
                    baidu_analytics: res.data.baidu_analytics || ''
                })
                setFriendLinks(parseJsonArray(res.data.friend_links))
            }
        } catch (err) {
            toast(lang('loadSettingsFailed') + ': ' + err.message, 'error')
        } finally {
            setLoading(false)
        }
    }

    const handleSaveSharing = async (e) => {
        e.preventDefault()
        const siteUrl = sharing.site_url.trim()
        if (siteUrl && !/^https?:\/\//i.test(siteUrl)) {
            toast(lang('siteUrlInvalid'), 'error')
            return
        }
        setSavingSharing(true)
        try {
            const payload = {
                site_description: sharing.site_description.trim(),
                site_url: siteUrl.replace(/\/+$/, ''),
                twitter_site: sharing.twitter_site.trim(),
                default_og_image: sharing.default_og_image.trim()
            }
            await optionsAPI.update(payload)
            setSharing(payload)
            if (refetchSettings) {
                await refetchSettings()
            }
            toast(lang('saveSuccess'), 'success')
        } catch (err) {
            toast(lang('error') + ': ' + err.message, 'error')
        } finally {
            setSavingSharing(false)
        }
    }

    const handleSaveAnalytics = async (e) => {
        e.preventDefault()
        setSavingAnalytics(true)
        try {
            const payload = {
                google_analytics: analytics.google_analytics.trim(),
                baidu_analytics: analytics.baidu_analytics.trim()
            }
            await optionsAPI.update(payload)
            setAnalytics(payload)
            toast(lang('saveSuccess'), 'success')
        } catch (err) {
            toast(lang('error') + ': ' + err.message, 'error')
        } finally {
            setSavingAnalytics(false)
        }
    }

    const handleSave = async (e) => {
        e.preventDefault()
        setSaving(true)
        try {
            const dataToSave = {
                ...settings,
                show_logo: settings.show_logo ? '1' : '0',
                show_rss: settings.show_rss ? '1' : '0',
                show_archives: settings.show_archives ? '1' : '0',
                show_friend_links: settings.show_friend_links ? '1' : '0'
            }
            await optionsAPI.update(dataToSave)
            if (refetchSettings) {
                await refetchSettings()
            }
            toast(lang('saveSuccess'), 'success')
        } catch (err) {
            toast(lang('error') + ': ' + err.message, 'error')
        } finally {
            setSaving(false)
        }
    }

    const saveFriendLinks = async (nextLinks) => {
        setSavingLinks(true)
        try {
            await optionsAPI.update({ friend_links: JSON.stringify(nextLinks) })
            setFriendLinks(nextLinks)
            if (refetchSettings) {
                await refetchSettings()
            }
            toast(lang('saveSuccess'), 'success')
        } catch (err) {
            toast(lang('error') + ': ' + err.message, 'error')
        } finally {
            setSavingLinks(false)
        }
    }

    const handleAddFriendLink = async (e) => {
        e.preventDefault()
        const name = linkForm.name.trim()
        const url = linkForm.url.trim()
        const description = linkForm.description.trim()
        if (!name || !url) {
            toast(lang('required'), 'error')
            return
        }
        if (!/^https?:\/\//i.test(url)) {
            toast(lang('friendLinkUrlInvalid'), 'error')
            return
        }
        const nextLinks = [
            ...friendLinks,
            {
                id: `fl-${Date.now()}`,
                name,
                url,
                description
            }
        ]
        await saveFriendLinks(nextLinks)
        setLinkForm({ name: '', url: '', description: '' })
    }

    const handleMoveFriendLink = async (index, direction) => {
        const target = index + direction
        if (target < 0 || target >= friendLinks.length) return
        const next = [...friendLinks]
        const tmp = next[index]
        next[index] = next[target]
        next[target] = tmp
        await saveFriendLinks(next)
    }

    const handleDeleteFriendLink = async (index) => {
        if (!window.confirm(lang('deleteConfirm'))) return
        const next = friendLinks.filter((_, i) => i !== index)
        await saveFriendLinks(next)
    }

    if (loading) {
        return (
            <div className="text-center py-5">
                <div className="spinner-border text-primary" role="status">
                    <span className="visually-hidden">{lang('loading')}</span>
                </div>
            </div>
        )
    }

    return (
        <div>
            <div className="d-flex justify-content-between align-items-center mb-4">
                <h2 className="mb-0">
                    <i className="bi bi-gear me-2"></i>
                    {lang('systemSettings')}
                </h2>
            </div>

            <div className="card shadow-sm">
                <div className="card-body">
                    <form onSubmit={handleSave}>
                        <div className="mb-4">
                            <label className="form-label fw-bold">{lang('siteTitle')}</label>
                            <input
                                type="text"
                                className="form-control"
                                value={settings.site_title}
                                onChange={(e) => setSettings({ ...settings, site_title: e.target.value })}
                                placeholder={lang('siteTitlePlaceholder')}
                                required
                            />
                            <div className="form-text">{lang('siteTitleHelp')}</div>
                        </div>

                        <div className="mb-4">
                            <label className="form-label fw-bold">{lang('showLogo')}</label>
                            <div>
                                <div className="form-check form-check-inline">
                                    <input
                                        className="form-check-input"
                                        type="radio"
                                        name="show_logo"
                                        id="show_logo_yes"
                                        value="1"
                                        checked={settings.show_logo === true}
                                        onChange={() => setSettings({ ...settings, show_logo: true })}
                                    />
                                    <label className="form-check-label" htmlFor="show_logo_yes">
                                        {lang('yes')}
                                    </label>
                                </div>
                                <div className="form-check form-check-inline">
                                    <input
                                        className="form-check-input"
                                        type="radio"
                                        name="show_logo"
                                        id="show_logo_no"
                                        value="0"
                                        checked={settings.show_logo === false}
                                        onChange={() => setSettings({ ...settings, show_logo: false })}
                                    />
                                    <label className="form-check-label" htmlFor="show_logo_no">
                                        {lang('no')}
                                    </label>
                                </div>
                            </div>
                            <div className="form-text">{lang('showLogoHelp')}</div>
                        </div>

                        <div className="mb-4">
                            <label className="form-label fw-bold">{lang('showRss')}</label>
                            <div>
                                <div className="form-check form-check-inline">
                                    <input
                                        className="form-check-input"
                                        type="radio"
                                        name="show_rss"
                                        id="show_rss_yes"
                                        value="1"
                                        checked={settings.show_rss === true}
                                        onChange={() => setSettings({ ...settings, show_rss: true })}
                                    />
                                    <label className="form-check-label" htmlFor="show_rss_yes">
                                        {lang('yes')}
                                    </label>
                                </div>
                                <div className="form-check form-check-inline">
                                    <input
                                        className="form-check-input"
                                        type="radio"
                                        name="show_rss"
                                        id="show_rss_no"
                                        value="0"
                                        checked={settings.show_rss === false}
                                        onChange={() => setSettings({ ...settings, show_rss: false })}
                                    />
                                    <label className="form-check-label" htmlFor="show_rss_no">
                                        {lang('no')}
                                    </label>
                                </div>
                            </div>
                            <div className="form-text">{lang('showRssHelp')}</div>
                        </div>

                        <div className="mb-4">
                            <label className="form-label fw-bold">{lang('showArchivesWidget')}</label>
                            <div>
                                <div className="form-check form-check-inline">
                                    <input
                                        className="form-check-input"
                                        type="radio"
                                        name="show_archives"
                                        id="show_archives_yes"
                                        value="1"
                                        checked={settings.show_archives === true}
                                        onChange={() => setSettings({ ...settings, show_archives: true })}
                                    />
                                    <label className="form-check-label" htmlFor="show_archives_yes">
                                        {lang('yes')}
                                    </label>
                                </div>
                                <div className="form-check form-check-inline">
                                    <input
                                        className="form-check-input"
                                        type="radio"
                                        name="show_archives"
                                        id="show_archives_no"
                                        value="0"
                                        checked={settings.show_archives === false}
                                        onChange={() => setSettings({ ...settings, show_archives: false })}
                                    />
                                    <label className="form-check-label" htmlFor="show_archives_no">
                                        {lang('no')}
                                    </label>
                                </div>
                            </div>
                            <div className="form-text">{lang('showArchivesWidgetHelp')}</div>
                        </div>

                        <div className="mb-4">
                            <label className="form-label fw-bold">{lang('showFriendLinksWidget')}</label>
                            <div>
                                <div className="form-check form-check-inline">
                                    <input
                                        className="form-check-input"
                                        type="radio"
                                        name="show_friend_links"
                                        id="show_friend_links_yes"
                                        value="1"
                                        checked={settings.show_friend_links === true}
                                        onChange={() => setSettings({ ...settings, show_friend_links: true })}
                                    />
                                    <label className="form-check-label" htmlFor="show_friend_links_yes">
                                        {lang('yes')}
                                    </label>
                                </div>
                                <div className="form-check form-check-inline">
                                    <input
                                        className="form-check-input"
                                        type="radio"
                                        name="show_friend_links"
                                        id="show_friend_links_no"
                                        value="0"
                                        checked={settings.show_friend_links === false}
                                        onChange={() => setSettings({ ...settings, show_friend_links: false })}
                                    />
                                    <label className="form-check-label" htmlFor="show_friend_links_no">
                                        {lang('no')}
                                    </label>
                                </div>
                            </div>
                            <div className="form-text">{lang('showFriendLinksWidgetHelp')}</div>
                        </div>

                        <div className="mb-4">
                            <label className="form-label fw-bold">{lang('defaultLanguage')}</label>
                            <select
                                className="form-select"
                                value={settings.default_lang}
                                onChange={(e) => setSettings({ ...settings, default_lang: e.target.value })}
                            >
                                <option value="zh-CN">{lang('chineseSimplified')}</option>
                                <option value="en-US">{lang('english')}</option>
                                <option value="ja-JP">{lang('japanese')}</option>
                                <option value="ko-KR">{lang('korean')}</option>
                                <option value="de-DE">{lang('german')}</option>
                                <option value="fr-FR">{lang('french')}</option>
                                <option value="es-ES">{lang('spanish')}</option>
                            </select>
                            <div className="form-text">{lang('defaultLanguageHelp')}</div>
                        </div>

                        <div className="mb-4">
                            <label className="form-label fw-bold">{lang('footerText')}</label>
                            <TiptapSimpleEditor
                                value={settings.footer_text}
                                onChange={(html) => setSettings({ ...settings, footer_text: html })}
                            />
                            <div className="form-text">{lang('footerTextHelp')}</div>
                        </div>

                        <div className="border-top pt-4">
                            <button
                                type="submit"
                                className="btn btn-primary"
                                disabled={saving}
                            >
                                {saving ? (
                                    <>
                                        <span className="spinner-border spinner-border-sm me-2"></span>
                                        {lang('saving')}
                                    </>
                                ) : (
                                    <>
                                        <i className="bi bi-check-lg me-1"></i>
                                        {lang('saveSettings')}
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                </div>
            </div>

            {/* SEO & Social Sharing (X / Open Graph) */}
            <div className="card shadow-sm mt-4">
                <div className="card-header bg-white">
                    <h5 className="mb-0">
                        <i className="bi bi-share me-2"></i>
                        {lang('seoSharingTitle')}
                    </h5>
                </div>
                <div className="card-body">
                    <p className="text-muted small mb-4">{lang('seoSharingHelp')}</p>
                    <form onSubmit={handleSaveSharing}>
                        <div className="mb-3">
                            <label className="form-label fw-bold">{lang('siteDescription')}</label>
                            <textarea
                                className="form-control"
                                rows="2"
                                value={sharing.site_description}
                                onChange={(e) => setSharing({ ...sharing, site_description: e.target.value })}
                                placeholder={lang('siteDescriptionPlaceholder')}
                            />
                            <div className="form-text">{lang('siteDescriptionHelp')}</div>
                        </div>

                        <div className="row g-3 mb-3">
                            <div className="col-md-7">
                                <label className="form-label fw-bold">{lang('siteUrl')}</label>
                                <input
                                    type="url"
                                    className="form-control"
                                    value={sharing.site_url}
                                    onChange={(e) => setSharing({ ...sharing, site_url: e.target.value })}
                                    placeholder="https://example.com"
                                />
                                <div className="form-text">{lang('siteUrlHelp')}</div>
                            </div>
                            <div className="col-md-5">
                                <label className="form-label fw-bold">{lang('twitterSite')}</label>
                                <input
                                    type="text"
                                    className="form-control"
                                    value={sharing.twitter_site}
                                    onChange={(e) => setSharing({ ...sharing, twitter_site: e.target.value })}
                                    placeholder="@yourhandle"
                                />
                                <div className="form-text">{lang('twitterSiteHelp')}</div>
                            </div>
                        </div>

                        <div className="mb-4">
                            <label className="form-label fw-bold">{lang('defaultOgImage')}</label>
                            <div className="input-group">
                                <input
                                    type="text"
                                    className="form-control"
                                    value={sharing.default_og_image}
                                    onChange={(e) => setSharing({ ...sharing, default_og_image: e.target.value })}
                                    placeholder="content/uploads/... or https://..."
                                />
                                <button
                                    type="button"
                                    className="btn btn-outline-secondary"
                                    onClick={() => setOgMediaOpen(true)}
                                >
                                    <i className="bi bi-images me-1"></i>
                                    {lang('selectFromMedia')}
                                </button>
                                {sharing.default_og_image && (
                                    <button
                                        type="button"
                                        className="btn btn-outline-danger"
                                        onClick={() => setSharing({ ...sharing, default_og_image: '' })}
                                        title={lang('clear')}
                                    >
                                        <i className="bi bi-x-lg"></i>
                                    </button>
                                )}
                            </div>
                            <div className="form-text">{lang('defaultOgImageHelp')}</div>
                            {sharing.default_og_image && (
                                <div className="mt-2">
                                    <img
                                        src={uploadUrl(sharing.default_og_image)}
                                        alt="OG preview"
                                        style={{ maxHeight: 120, maxWidth: 240, objectFit: 'cover', borderRadius: 6, border: '1px solid #dee2e6' }}
                                    />
                                </div>
                            )}
                        </div>

                        <button type="submit" className="btn btn-primary" disabled={savingSharing}>
                            {savingSharing ? (
                                <>
                                    <span className="spinner-border spinner-border-sm me-2"></span>
                                    {lang('saving')}
                                </>
                            ) : (
                                <>
                                    <i className="bi bi-check-lg me-1"></i>
                                    {lang('saveSettings')}
                                </>
                            )}
                        </button>
                    </form>
                </div>
            </div>

            {/* Website Analytics (Google Analytics & Baidu Tongji) */}
            <div className="card shadow-sm mt-4">
                <div className="card-header bg-white">
                    <h5 className="mb-0">
                        <i className="bi bi-graph-up me-2"></i>
                        {lang('analyticsTitle')}
                    </h5>
                </div>
                <div className="card-body">
                    <p className="text-muted small mb-4">{lang('analyticsHelp')}</p>
                    <form onSubmit={handleSaveAnalytics}>
                        <div className="mb-3">
                            <label className="form-label fw-bold">{lang('googleAnalytics')}</label>
                            <textarea
                                className="form-control font-monospace small"
                                rows="4"
                                value={analytics.google_analytics}
                                onChange={(e) => setAnalytics({ ...analytics, google_analytics: e.target.value })}
                                placeholder={lang('googleAnalyticsPlaceholder')}
                            />
                            <div className="form-text">{lang('googleAnalyticsHelp')}</div>
                        </div>

                        <div className="mb-4">
                            <label className="form-label fw-bold">{lang('baiduAnalytics')}</label>
                            <textarea
                                className="form-control font-monospace small"
                                rows="4"
                                value={analytics.baidu_analytics}
                                onChange={(e) => setAnalytics({ ...analytics, baidu_analytics: e.target.value })}
                                placeholder={lang('baiduAnalyticsPlaceholder')}
                            />
                            <div className="form-text">{lang('baiduAnalyticsHelp')}</div>
                        </div>

                        <button type="submit" className="btn btn-primary" disabled={savingAnalytics}>
                            {savingAnalytics ? (
                                <>
                                    <span className="spinner-border spinner-border-sm me-2"></span>
                                    {lang('saving')}
                                </>
                            ) : (
                                <>
                                    <i className="bi bi-check-lg me-1"></i>
                                    {lang('saveSettings')}
                                </>
                            )}
                        </button>
                    </form>
                </div>
            </div>

            <MediaModal
                isOpen={ogMediaOpen}
                onClose={() => setOgMediaOpen(false)}
                onSelect={(paths) => {
                    const picked = (paths || []).find((p) => !/\.(mp4|webm|mov|svg)($|\?)/i.test(p))
                    if (picked) {
                        setSharing((prev) => ({ ...prev, default_og_image: picked }))
                    }
                }}
            />

            {/* Friend Links Manager */}
            <div className="card shadow-sm mt-4">
                <div className="card-header bg-white">
                    <h5 className="mb-0">
                        <i className="bi bi-people me-2"></i>
                        {lang('widgetFriendLinks')}
                    </h5>
                </div>
                <div className="card-body">
                    <form onSubmit={handleAddFriendLink} className="mb-4">
                        <div className="row g-3 align-items-end">
                            <div className="col-md-3">
                                <label className="form-label">{lang('friendLinkName')}</label>
                                <input
                                    type="text"
                                    className="form-control"
                                    placeholder={lang('friendLinkName')}
                                    value={linkForm.name}
                                    onChange={(e) => setLinkForm({ ...linkForm, name: e.target.value })}
                                />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{lang('friendLinkUrl')}</label>
                                <input
                                    type="url"
                                    className="form-control"
                                    placeholder="https://example.com"
                                    value={linkForm.url}
                                    onChange={(e) => setLinkForm({ ...linkForm, url: e.target.value })}
                                />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{lang('friendLinkDesc')}</label>
                                <input
                                    type="text"
                                    className="form-control"
                                    placeholder={lang('friendLinkDescPlaceholder')}
                                    value={linkForm.description}
                                    onChange={(e) => setLinkForm({ ...linkForm, description: e.target.value })}
                                />
                            </div>
                            <div className="col-md-2">
                                <button type="submit" className="btn btn-primary w-100" disabled={savingLinks}>
                                    <i className="bi bi-plus-lg me-1"></i>
                                    {lang('add')}
                                </button>
                            </div>
                        </div>
                    </form>

                    {friendLinks.length === 0 ? (
                        <div className="text-muted small text-center py-3 border rounded bg-light">
                            {lang('noFriendLinks')}
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover table-sm mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{lang('friendLinkName')}</th>
                                        <th>{lang('friendLinkUrl')}</th>
                                        <th>{lang('friendLinkDesc')}</th>
                                        <th style={{ width: '150px' }} className="text-center">{lang('actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {friendLinks.map((item, idx) => (
                                        <tr key={item.id || `${item.url}-${idx}`}>
                                            <td className="align-middle fw-medium">{item.name}</td>
                                            <td className="align-middle">
                                                <a href={item.url} target="_blank" rel="noopener noreferrer">{item.url}</a>
                                            </td>
                                            <td className="align-middle text-muted small">{item.description || '-'}</td>
                                            <td className="align-middle text-center">
                                                <div className="btn-group btn-group-sm">
                                                    <button
                                                        type="button"
                                                        className="btn btn-outline-secondary"
                                                        disabled={idx === 0 || savingLinks}
                                                        onClick={() => handleMoveFriendLink(idx, -1)}
                                                        title={lang('moveUp')}
                                                    >
                                                        <i className="bi bi-chevron-up"></i>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-outline-secondary"
                                                        disabled={idx === friendLinks.length - 1 || savingLinks}
                                                        onClick={() => handleMoveFriendLink(idx, 1)}
                                                        title={lang('moveDown')}
                                                    >
                                                        <i className="bi bi-chevron-down"></i>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-outline-danger"
                                                        disabled={savingLinks}
                                                        onClick={() => handleDeleteFriendLink(idx)}
                                                        title={lang('delete')}
                                                    >
                                                        <i className="bi bi-trash"></i>
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>

            <ApiTokensCard />

            <SystemUpdateCard />
        </div>
    )
}
