import { useEffect, useState } from 'react'
import { tokensAPI } from '../services/api'
import { useLanguage } from '../contexts/LanguageContext'
import { toast } from '../utils/toast'

const FALLBACK_SCOPES = [
  'posts:read',
  'posts:write',
  'posts:delete',
  'tags:read',
  'tags:write',
  'media:read',
  'media:write',
  'comments:read',
  'comments:moderate',
  'settings:read',
  'settings:write',
]

const FALLBACK_DEFAULT_SCOPES = [
  'posts:read',
  'posts:write',
  'tags:read',
  'media:read',
  'media:write',
  'comments:read',
  'settings:read',
]

export default function ApiTokensCard() {
  const { lang } = useLanguage()
  const [tokens, setTokens] = useState([])
  const [availableScopes, setAvailableScopes] = useState(FALLBACK_SCOPES)
  const [selectedScopes, setSelectedScopes] = useState(FALLBACK_DEFAULT_SCOPES)
  const [name, setName] = useState('')
  const [expiresDays, setExpiresDays] = useState('90')
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [revokingId, setRevokingId] = useState(null)
  const [createdToken, setCreatedToken] = useState(null)

  const loadTokens = async () => {
    setLoading(true)
    try {
      const res = await tokensAPI.getList()
      if (res.success && res.data) {
        setTokens(res.data.tokens || [])
        if (Array.isArray(res.data.available_scopes) && res.data.available_scopes.length > 0) {
          setAvailableScopes(res.data.available_scopes)
        }
        if (Array.isArray(res.data.default_scopes) && res.data.default_scopes.length > 0) {
          setSelectedScopes(prev => (prev.length > 0 ? prev : res.data.default_scopes))
        }
      }
    } catch (err) {
      console.error('Failed to load API tokens:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadTokens()
  }, [])

  const toggleScope = (scope) => {
    setSelectedScopes(prev =>
      prev.includes(scope) ? prev.filter(s => s !== scope) : [...prev, scope]
    )
  }

  const handleCreate = async (e) => {
    e.preventDefault()
    const cleanName = name.trim()
    if (!cleanName) {
      toast(lang('required'), 'error')
      return
    }
    if (selectedScopes.length === 0) {
      toast(lang('apiTokenScopeRequired'), 'error')
      return
    }
    setCreating(true)
    try {
      const res = await tokensAPI.create({
        name: cleanName,
        scopes: selectedScopes,
        expires_days: Number(expiresDays) || 0,
      })
      if (res.success && res.data) {
        setCreatedToken(res.data)
        setName('')
        toast(lang('apiTokenCreated'), 'success')
        loadTokens()
      }
    } catch (err) {
      toast(err.message || lang('error'), 'error')
    } finally {
      setCreating(false)
    }
  }

  const handleCopy = async () => {
    if (!createdToken?.token) return
    try {
      await navigator.clipboard.writeText(createdToken.token)
      toast(lang('apiTokenCopied'), 'success')
    } catch {
      toast(lang('error'), 'error')
    }
  }

  const handleRevoke = async (id) => {
    if (!window.confirm(lang('apiTokenRevokeConfirm'))) return
    setRevokingId(id)
    try {
      await tokensAPI.revoke(id)
      toast(lang('apiTokenRevoked'), 'success')
      loadTokens()
    } catch (err) {
      toast(err.message || lang('error'), 'error')
    } finally {
      setRevokingId(null)
    }
  }

  const renderStatusBadge = (status) => {
    if (status === 'active') {
      return <span className="badge bg-success">{lang('apiTokenStatusActive')}</span>
    }
    if (status === 'expired') {
      return <span className="badge bg-warning">{lang('apiTokenStatusExpired')}</span>
    }
    return <span className="badge bg-secondary">{lang('apiTokenStatusRevoked')}</span>
  }

  return (
    <div className="card shadow-sm mt-4">
      <div className="card-header bg-white">
        <h5 className="mb-0">
          <i className="bi bi-key me-2"></i>
          {lang('apiTokensTitle')}
        </h5>
      </div>
      <div className="card-body">
        <p className="text-muted small mb-3">{lang('apiTokensHelp')}</p>

        {createdToken?.token && (
          <div className="alert alert-success mb-4" role="alert">
            <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
              <div className="fw-semibold">
                <i className="bi bi-shield-check me-1"></i>
                {lang('apiTokenOnceWarning')}
              </div>
              <button
                type="button"
                className="btn-close btn-sm"
                aria-label="Close"
                onClick={() => setCreatedToken(null)}
              ></button>
            </div>
            <div className="input-group input-group-sm">
              <input
                type="text"
                className="form-control font-monospace bg-white"
                value={createdToken.token}
                readOnly
                onFocus={(e) => e.target.select()}
              />
              <button type="button" className="btn btn-primary" onClick={handleCopy}>
                <i className="bi bi-clipboard me-1"></i>
                {lang('apiTokenCopy')}
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleCreate} className="mb-4">
          <div className="row g-3 align-items-end mb-3">
            <div className="col-md-5">
              <label className="form-label">{lang('apiTokenName')}</label>
              <input
                type="text"
                className="form-control"
                placeholder={lang('apiTokenNamePlaceholder')}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
              />
            </div>
            <div className="col-md-4">
              <label className="form-label">{lang('apiTokenExpires')}</label>
              <select
                className="form-select"
                value={expiresDays}
                onChange={(e) => setExpiresDays(e.target.value)}
              >
                <option value="30">30 {lang('apiTokenDays')}</option>
                <option value="90">90 {lang('apiTokenDays')}</option>
                <option value="365">365 {lang('apiTokenDays')}</option>
                <option value="0">{lang('apiTokenNeverExpires')}</option>
              </select>
            </div>
            <div className="col-md-3">
              <button type="submit" className="btn btn-primary w-100" disabled={creating}>
                <i className="bi bi-plus-lg me-1"></i>
                {creating ? lang('saving') : lang('apiTokenCreate')}
              </button>
            </div>
          </div>

          <div>
            <div className="form-label small mb-2">{lang('apiTokenScopes')}</div>
            <div className="d-flex flex-wrap gap-3">
              {availableScopes.map((scope) => (
                <div className="form-check" key={scope}>
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id={`scope-${scope}`}
                    checked={selectedScopes.includes(scope)}
                    onChange={() => toggleScope(scope)}
                  />
                  <label className="form-check-label small font-monospace" htmlFor={`scope-${scope}`}>
                    {scope}
                  </label>
                </div>
              ))}
            </div>
          </div>
        </form>

        {loading ? (
          <div className="text-muted small py-2">{lang('loading')}</div>
        ) : tokens.length === 0 ? (
          <div className="text-muted small text-center py-3 border rounded bg-light">
            {lang('apiTokenEmpty')}
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table table-hover table-sm mb-0">
              <thead className="table-light">
                <tr>
                  <th>{lang('apiTokenName')}</th>
                  <th>{lang('apiTokenPrefix')}</th>
                  <th>{lang('apiTokenScopes')}</th>
                  <th>{lang('status')}</th>
                  <th>{lang('apiTokenLastUsed')}</th>
                  <th style={{ width: '100px' }} className="text-center">{lang('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {tokens.map((t) => (
                  <tr key={t.id}>
                    <td className="align-middle fw-medium">{t.name}</td>
                    <td className="align-middle"><code>{t.token_prefix}...</code></td>
                    <td className="align-middle">
                      <div className="d-flex flex-wrap gap-1">
                        {(t.scopes || []).map((s) => (
                          <span key={s} className="badge bg-secondary font-monospace">{s}</span>
                        ))}
                      </div>
                    </td>
                    <td className="align-middle">{renderStatusBadge(t.status)}</td>
                    <td className="align-middle text-muted small">
                      <div>{t.last_used_at || '-'}</div>
                      {t.expires_at && (
                        <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                          {lang('apiTokenExpires')}: {t.expires_at.split(' ')[0]}
                        </div>
                      )}
                    </td>
                    <td className="align-middle text-center">
                      {t.status !== 'revoked' ? (
                        <button
                          type="button"
                          className="btn btn-outline-danger btn-sm"
                          disabled={revokingId === t.id}
                          onClick={() => handleRevoke(t.id)}
                        >
                          {lang('apiTokenRevoke')}
                        </button>
                      ) : (
                        <span className="text-muted small">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
