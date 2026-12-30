import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { AppProviders, AppRoutes } from './AppRoutes'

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
    <HashRouter>
      <AppProviders>
        <AppRoutes />
      </AppProviders>
    </HashRouter>
  </React.StrictMode>
)
