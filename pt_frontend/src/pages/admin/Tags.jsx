import { useState, useEffect } from 'react'
import { tagsAPI, stylesAPI, optionsAPI, postsAPI } from '../../services/api'
import { useLanguage } from '../../contexts/LanguageContext'
import { useTheme } from '../../contexts/ThemeContext'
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

export default function Tags() {
  const [tags, setTags] = useState([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState(null)
  const [reordering, setReordering] = useState(false)
  const [form, setForm] = useState({ tag: '', display_name: '', display_mode: 'list', page_style: '' })
  const [patterns, setPatterns] = useState([])

  // Custom navigation links (stored in pt_options.nav_links)
  const [navLinks, setNavLinks] = useState([])
  const [navForm, setNavForm] = useState({ label: '', url: '', open_new_tab: false })
  const [savingNav, setSavingNav] = useState(false)
  const [availablePosts, setAvailablePosts] = useState([])

  const { lang } = useLanguage()
  const { refetchSettings } = useTheme()

  useEffect(() => {
    loadTags()
    loadPatterns()
    loadNavLinks()
    loadPostsForPicker()
  }, [])

  const loadPatterns = async () => {
    try {
      const res = await stylesAPI.getList()
      if (res.success) {
        setPatterns(res.data.styles || [])
      }
    } catch (err) {
      console.error('Failed to load patterns:', err)
    }
  }

  const loadTags = async () => {
    setLoading(true)
    try {
      const res = await tagsAPI.getList()
      if (res.success) {
        setTags(res.data)
      }
    } catch (err) {
      console.error('Failed to load tags:', err)
    } finally {
      setLoading(false)
    }
  }

  const loadNavLinks = async () => {
    try {
      const res = await optionsAPI.get()
      if (res.success && res.data) {
        setNavLinks(parseJsonArray(res.data.nav_links))
      }
    } catch (err) {
      console.error('Failed to load nav links:', err)
    }
  }

  const loadPostsForPicker = async () => {
    try {
      const res = await postsAPI.getList({ page: 1, perPage: 100 })
      if (res.success && Array.isArray(res.data?.posts)) {
        setAvailablePosts(res.data.posts)
      }
    } catch (err) {
      console.error('Failed to load posts for nav picker:', err)
    }
  }

  const saveNavLinks = async (nextLinks) => {
    setSavingNav(true)
    try {
      await optionsAPI.update({ nav_links: JSON.stringify(nextLinks) })
      setNavLinks(nextLinks)
      if (refetchSettings) {
        await refetchSettings()
      }
      toast(lang('saveSuccess'), 'success')
    } catch (err) {
      toast(err.message || lang('error'), 'error')
    } finally {
      setSavingNav(false)
    }
  }

  const handlePickPost = (e) => {
    const postId = e.target.value
    if (!postId) return
    const found = availablePosts.find(p => String(p.id) === String(postId))
    if (!found) return
    const targetUrl = `/post/${found.slug || found.id}`
    const targetLabel = found.title || found.display_title || `#${found.id}`
    setNavForm(prev => ({
      ...prev,
      label: targetLabel,
      url: targetUrl,
      open_new_tab: false
    }))
  }

  const handleAddNavLink = async (e) => {
    e.preventDefault()
    const label = navForm.label.trim()
    const url = navForm.url.trim()
    if (!label || !url) {
      toast(lang('required'), 'error')
      return
    }
    if (!/^(https?:\/\/|\/|#\/)/i.test(url)) {
      toast(lang('navLinkUrlInvalid'), 'error')
      return
    }
    const nextLinks = [
      ...navLinks,
      {
        id: `nav-${Date.now()}`,
        label,
        url,
        open_new_tab: Boolean(navForm.open_new_tab)
      }
    ]
    await saveNavLinks(nextLinks)
    setNavForm({ label: '', url: '', open_new_tab: false })
  }

  const handleMoveNavLink = async (index, direction) => {
    const target = index + direction
    if (target < 0 || target >= navLinks.length) return
    const next = [...navLinks]
    const tmp = next[index]
    next[index] = next[target]
    next[target] = tmp
    await saveNavLinks(next)
  }

  const handleDeleteNavLink = async (index) => {
    if (!window.confirm(lang('deleteConfirm'))) return
    const next = navLinks.filter((_, i) => i !== index)
    await saveNavLinks(next)
  }

  const handleAdd = async (e) => {
    e.preventDefault()
    if (!form.tag || !form.display_name) {
      toast(lang('required'), 'error')
      return
    }

    try {
      await tagsAPI.create(form)
      setForm({ tag: '', display_name: '', display_mode: 'list', page_style: '' })
      loadTags()
    } catch (err) {
      toast(err.message, 'error')
    }
  }

  const handleUpdate = async (id) => {
    const tag = tags.find(t => t.id === id)
    if (!tag) return

    try {
      await tagsAPI.update({
        id,
        tag: tag.tag,
        display_name: tag.display_name,
        display_mode: tag.display_mode || 'list',
        page_style: tag.page_style
      })
      setEditingId(null)
      loadTags()
    } catch (err) {
      toast(err.message, 'error')
    }
  }

  const handleMoveTag = async (index, direction) => {
    const target = index + direction
    if (target < 0 || target >= tags.length || reordering) return
    const next = [...tags]
    const tmp = next[index]
    next[index] = next[target]
    next[target] = tmp
    setTags(next)
    setReordering(true)
    try {
      await tagsAPI.reorder(next.map(t => t.id))
    } catch (err) {
      toast(err.message || lang('error'), 'error')
      loadTags()
    } finally {
      setReordering(false)
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm(lang('deleteConfirm'))) return
    
    try {
      await tagsAPI.delete(id)
      loadTags()
    } catch (err) {
      toast(err.message, 'error')
    }
  }

  const handleTagChange = (id, field, value) => {
    setTags(tags.map(t => 
      t.id === id ? { ...t, [field]: value } : t
    ))
  }

  return (
    <div>
      <h4 className="mb-4">
        <i className="bi bi-tags me-2"></i>
        {lang('tagList')}
      </h4>

      {/* Add tag form */}
      <div className="card shadow-sm mb-4">
        <div className="card-header bg-white">
          <h5 className="mb-0">
            <i className="bi bi-plus-circle me-2"></i>
            {lang('addTag')}
          </h5>
        </div>
        <div className="card-body">
          <form onSubmit={handleAdd}>
            <div className="row g-3 align-items-end">
              <div className="col-md-3">
                <label className="form-label">{lang('tagName')}</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder={lang('tagName')}
                  value={form.display_name}
                  onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                />
              </div>
              <div className="col-md-2">
                <label className="form-label">{lang('tagSlug')}</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder={lang('tagSlug')}
                  value={form.tag}
                  onChange={(e) => setForm({ ...form, tag: e.target.value })}
                />
              </div>
              <div className="col-md-3">
                <label className="form-label">{lang('tagDisplayMode')}</label>
                <select
                  className="form-select"
                  value={form.display_mode}
                  onChange={(e) => setForm({ ...form, display_mode: e.target.value })}
                >
                  <option value="list">{lang('tagModeList')}</option>
                  <option value="works">{lang('tagModeWorks')}</option>
                </select>
              </div>
              {patterns.length > 0 && (
                <div className="col-md-2">
                  <label className="form-label">{lang('tagPageStyle')}</label>
                  <select
                    className="form-select"
                    value={form.page_style}
                    onChange={(e) => setForm({ ...form, page_style: e.target.value })}
                  >
                    <option value="">{lang('tagPageStyleDefault')}</option>
                    {patterns.map(pattern => (
                      <option key={pattern.id} value={pattern.name}>
                        {pattern.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className={`col-md-${patterns.length > 0 ? 2 : 4}`}>
                <button type="submit" className="btn btn-primary w-100">
                  <i className="bi bi-plus-lg me-1"></i>
                  {lang('add')}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Tag list */}
      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">{lang('loading')}</span>
          </div>
        </div>
      ) : tags.length === 0 ? (
        <div className="alert alert-info text-center">
          <i className="bi bi-info-circle me-2"></i>
          {lang('noTags')}
        </div>
      ) : (
        <div className="card shadow-sm mb-4">
          <div className="table-responsive">
            <table className="table table-hover mb-0">
              <thead className="table-light">
                <tr>
                  <th style={{ width: '90px' }} className="text-center">#</th>
                  <th style={{ width: '70px' }} className="text-center">{lang('tagCount')}</th>
                  <th>{lang('tagName')}</th>
                  <th>{lang('tagSlug')}</th>
                  <th>{lang('tagDisplayMode')}</th>
                  <th>{lang('tagPageStyle')}</th>
                  <th style={{ width: '140px' }} className="text-center">{lang('edit')}</th>
                </tr>
              </thead>
              <tbody>
                {tags.map((tag, idx) => (
                  <tr key={tag.id}>
                    <td className="text-center align-middle">
                      <div className="btn-group btn-group-sm">
                        <button
                          type="button"
                          className="btn btn-outline-secondary"
                          disabled={idx === 0 || reordering || editingId !== null}
                          onClick={() => handleMoveTag(idx, -1)}
                          title={lang('moveUp')}
                        >
                          <i className="bi bi-chevron-up"></i>
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-secondary"
                          disabled={idx === tags.length - 1 || reordering || editingId !== null}
                          onClick={() => handleMoveTag(idx, 1)}
                          title={lang('moveDown')}
                        >
                          <i className="bi bi-chevron-down"></i>
                        </button>
                      </div>
                    </td>
                    <td className="text-center align-middle">
                      <span className="badge bg-primary rounded-pill">{tag.post_count}</span>
                    </td>
                    <td className="align-middle">
                      {editingId === tag.id ? (
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          value={tag.display_name}
                          onChange={(e) => handleTagChange(tag.id, 'display_name', e.target.value)}
                        />
                      ) : (
                        <span className="fw-medium">{tag.display_name}</span>
                      )}
                    </td>
                    <td className="align-middle">
                      {editingId === tag.id ? (
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          value={tag.tag}
                          onChange={(e) => handleTagChange(tag.id, 'tag', e.target.value)}
                        />
                      ) : (
                        <code>{tag.tag}</code>
                      )}
                    </td>
                    <td className="align-middle">
                      {editingId === tag.id ? (
                        <select
                          className="form-select form-select-sm"
                          value={tag.display_mode || 'list'}
                          disabled={Number(tag.post_count) > 0}
                          title={Number(tag.post_count) > 0 ? lang('tagModeLockedHasPosts') : ''}
                          onChange={(e) => handleTagChange(tag.id, 'display_mode', e.target.value)}
                        >
                          <option value="list">{lang('tagModeList')}</option>
                          <option value="works">{lang('tagModeWorks')}</option>
                        </select>
                      ) : tag.display_mode === 'works' ? (
                        <span className="badge bg-success">{lang('tagModeWorks')}</span>
                      ) : (
                        <span className="badge bg-secondary-subtle text-secondary">{lang('tagModeList')}</span>
                      )}
                    </td>
                    <td className="align-middle">
                      {editingId === tag.id && patterns.length > 0 ? (
                        <select
                          className="form-select form-select-sm"
                          value={tag.page_style || ''}
                          onChange={(e) => handleTagChange(tag.id, 'page_style', e.target.value)}
                        >
                          <option value="">{lang('tagPageStyleDefault')}</option>
                          {patterns.map(pattern => (
                            <option key={pattern.id} value={pattern.name}>
                              {pattern.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-muted small">
                          {patterns.find(p => p.name === tag.page_style)?.name || tag.page_style || '-'}
                        </span>
                      )}
                    </td>
                    <td className="text-center align-middle">
                      {editingId === tag.id ? (
                        <div className="btn-group btn-group-sm">
                          <button 
                            className="btn btn-success"
                            onClick={() => handleUpdate(tag.id)}
                            title={lang('save')}
                          >
                            <i className="bi bi-check-lg"></i>
                          </button>
                          <button 
                            className="btn btn-outline-secondary"
                            onClick={() => { setEditingId(null); loadTags() }}
                            title={lang('cancel')}
                          >
                            <i className="bi bi-x-lg"></i>
                          </button>
                        </div>
                      ) : (
                        <div className="btn-group btn-group-sm">
                          <button 
                            className="btn btn-outline-primary"
                            onClick={() => setEditingId(tag.id)}
                            title={lang('edit')}
                          >
                            <i className="bi bi-pencil"></i>
                          </button>
                          <button 
                            className="btn btn-outline-danger"
                            onClick={() => handleDelete(tag.id)}
                            title={lang('delete')}
                          >
                            <i className="bi bi-trash"></i>
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Navigation Link Menu Management */}
      <div className="card shadow-sm mt-4">
        <div className="card-header bg-white">
          <h5 className="mb-0">
            <i className="bi bi-link-45deg me-2"></i>
            {lang('navLinkMenu')}
          </h5>
        </div>
        <div className="card-body">
          <p className="text-muted small mb-3">{lang('navLinkMenuHelp')}</p>

          <form onSubmit={handleAddNavLink} className="mb-4">
            <div className="row g-3 align-items-end">
              {availablePosts.length > 0 && (
                <div className="col-md-12">
                  <label className="form-label small text-muted">{lang('navPickPost')}</label>
                  <select className="form-select form-select-sm" defaultValue="" onChange={handlePickPost}>
                    <option value="">{lang('navPickPostPlaceholder')}</option>
                    {availablePosts.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.display_title || p.title || `#${p.id}`} (/post/{p.slug || p.id})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="col-md-3">
                <label className="form-label">{lang('navLinkLabel')}</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder={lang('navLinkLabelPlaceholder')}
                  value={navForm.label}
                  onChange={(e) => setNavForm({ ...navForm, label: e.target.value })}
                />
              </div>
              <div className="col-md-5">
                <label className="form-label">{lang('navLinkUrl')}</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="/post/about"
                  value={navForm.url}
                  onChange={(e) => setNavForm({ ...navForm, url: e.target.value })}
                />
              </div>
              <div className="col-md-2">
                <div className="form-check mb-2">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="navOpenNewTab"
                    checked={navForm.open_new_tab}
                    onChange={(e) => setNavForm({ ...navForm, open_new_tab: e.target.checked })}
                  />
                  <label className="form-check-label small" htmlFor="navOpenNewTab">
                    {lang('navOpenNewTab')}
                  </label>
                </div>
              </div>
              <div className="col-md-2">
                <button type="submit" className="btn btn-primary w-100" disabled={savingNav}>
                  <i className="bi bi-plus-lg me-1"></i>
                  {lang('addNavLink')}
                </button>
              </div>
            </div>
          </form>

          {navLinks.length === 0 ? (
            <div className="text-muted small text-center py-3 border rounded bg-light">
              {lang('noNavLinks')}
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover table-sm mb-0">
                <thead className="table-light">
                  <tr>
                    <th>{lang('navLinkLabel')}</th>
                    <th>{lang('navLinkUrl')}</th>
                    <th style={{ width: '110px' }} className="text-center">{lang('navOpenNewTab')}</th>
                    <th style={{ width: '150px' }} className="text-center">{lang('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {navLinks.map((item, idx) => (
                    <tr key={item.id || `${item.url}-${idx}`}>
                      <td className="align-middle fw-medium">{item.label}</td>
                      <td className="align-middle"><code>{item.url}</code></td>
                      <td className="align-middle text-center">
                        {item.open_new_tab ? lang('yes') : lang('no')}
                      </td>
                      <td className="align-middle text-center">
                        <div className="btn-group btn-group-sm">
                          <button
                            type="button"
                            className="btn btn-outline-secondary"
                            disabled={idx === 0 || savingNav}
                            onClick={() => handleMoveNavLink(idx, -1)}
                            title={lang('moveUp')}
                          >
                            <i className="bi bi-chevron-up"></i>
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-secondary"
                            disabled={idx === navLinks.length - 1 || savingNav}
                            onClick={() => handleMoveNavLink(idx, 1)}
                            title={lang('moveDown')}
                          >
                            <i className="bi bi-chevron-down"></i>
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-danger"
                            disabled={savingNav}
                            onClick={() => handleDeleteNavLink(idx)}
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
    </div>
  )
}
