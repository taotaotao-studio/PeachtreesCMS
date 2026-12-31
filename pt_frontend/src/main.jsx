import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AppProviders, AppRoutes } from './AppRoutes'
import { getRouterBasename, getSiteBase } from './utils/path'

// 兼容旧版 HashRouter 书签/外链（例如 /#/post/hello -> /post/hello）
if (typeof window !== 'undefined' && window.location.hash.startsWith('#/')) {
  const hashTarget = window.location.hash.slice(1)
  const base = getSiteBase().replace(/\/+$/, '')
  window.history.replaceState(null, '', `${base}${hashTarget}`)
}

const rootContainer = document.getElementById('root')
const appRoot = ReactDOM.createRoot(rootContainer)

// Vite HMR — entry module should NOT self-accept; full reload on change is correct
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    appRoot.unmount()
  })
}

appRoot.render(
  <React.StrictMode>
    <BrowserRouter basename={getRouterBasename()}>
      <AppProviders>
        <AppRoutes />
      </AppProviders>
    </BrowserRouter>
  </React.StrictMode>
)
