import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export interface McpConfig {
  apiUrl: string
  apiToken: string
  timeoutMs: number
  transport: 'stdio' | 'http'
  httpHost: string
  httpPort: number
}

/**
 * Minimal .env loader (does not overwrite variables already set in process.env).
 */
function loadDotEnvIfPresent(): void {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(here, '..', '.env'),
  ]

  for (const file of candidates) {
    if (!fs.existsSync(file)) continue
    try {
      const content = fs.readFileSync(file, 'utf8')
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim()
        if (!line || line.startsWith('#')) continue
        const eqIdx = line.indexOf('=')
        if (eqIdx <= 0) continue
        const key = line.slice(0, eqIdx).trim()
        let value = line.slice(eqIdx + 1).trim()
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1)
        }
        if (process.env[key] === undefined) {
          process.env[key] = value
        }
      }
      break
    } catch {
      // Ignore unreadable .env
    }
  }
}

export function loadConfig(argv: string[] = process.argv.slice(2)): McpConfig {
  loadDotEnvIfPresent()

  const apiUrl = (process.env.PEACHTREES_API_URL || '').trim().replace(/\/+$/, '')
  const apiToken = (process.env.PEACHTREES_API_TOKEN || '').trim()
  const timeoutRaw = Number(process.env.PEACHTREES_TIMEOUT_MS || '30000')
  const timeoutMs = Number.isFinite(timeoutRaw) && timeoutRaw >= 1000 ? Math.min(timeoutRaw, 120000) : 30000

  const cliHttp = argv.includes('--http')
  const envTransport = (process.env.MCP_TRANSPORT || '').trim().toLowerCase()
  const transport: 'stdio' | 'http' = cliHttp || envTransport === 'http' ? 'http' : 'stdio'

  const httpHost = (process.env.MCP_HTTP_HOST || '127.0.0.1').trim()
  const portRaw = Number(process.env.MCP_HTTP_PORT || '3100')
  const httpPort = Number.isInteger(portRaw) && portRaw > 0 && portRaw <= 65535 ? portRaw : 3100

  return {
    apiUrl,
    apiToken,
    timeoutMs,
    transport,
    httpHost,
    httpPort,
  }
}
