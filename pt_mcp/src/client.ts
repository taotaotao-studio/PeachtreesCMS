import fs from 'node:fs/promises'
import path from 'node:path'
import type { McpConfig } from './config.js'

export interface ApiEnvelope<T = unknown> {
  success: boolean
  message: string
  data: T
  code?: string
  details?: unknown
}

export class PeachtreesApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown

  constructor(message: string, status: number, code = 'API_ERROR', details?: unknown) {
    super(message)
    this.name = 'PeachtreesApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
}

function guessMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase()
  return EXT_TO_MIME[ext] || 'application/octet-stream'
}

export class PeachtreesClient {
  private readonly apiUrl: string
  private readonly apiToken: string
  private readonly timeoutMs: number

  constructor(config: McpConfig) {
    this.apiUrl = config.apiUrl
    this.apiToken = config.apiToken
    this.timeoutMs = config.timeoutMs
  }

  private assertConfigured(requireToken: boolean): void {
    if (!this.apiUrl) {
      throw new PeachtreesApiError(
        'PEACHTREES_API_URL is not configured. Set it to your PeachtreesCMS pt_api URL (e.g. https://example.com/pt_api).',
        0,
        'CONFIG_MISSING'
      )
    }
    if (requireToken && !this.apiToken) {
      throw new PeachtreesApiError(
        'PEACHTREES_API_TOKEN is not configured. Create a Bearer token in Admin -> Settings -> API Tokens.',
        401,
        'TOKEN_MISSING'
      )
    }
  }

  private buildUrl(endpoint: string, query?: Record<string, string | number | boolean | undefined | null>): string {
    const cleanEndpoint = endpoint.replace(/^\/+/, '')
    const url = new URL(`${this.apiUrl}/${cleanEndpoint}`)
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') {
          url.searchParams.set(k, String(v))
        }
      }
    }
    return url.toString()
  }

  async request<T = unknown>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    endpoint: string,
    options?: {
      query?: Record<string, string | number | boolean | undefined | null>
      body?: unknown
      requireToken?: boolean
    }
  ): Promise<ApiEnvelope<T>> {
    this.assertConfigured(options?.requireToken ?? true)

    const headers: Record<string, string> = {
      Accept: 'application/json',
    }
    if (this.apiToken) {
      headers.Authorization = `Bearer ${this.apiToken}`
    }
    if (options?.body !== undefined) {
      headers['Content-Type'] = 'application/json'
    }

    const url = this.buildUrl(endpoint, options?.query)
    let res: Response
    try {
      res = await fetch(url, {
        method,
        headers,
        body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      throw new PeachtreesApiError(`Network error calling ${endpoint}: ${msg}`, 0, 'NETWORK_ERROR')
    }

    const rawText = await res.text()
    let parsed: ApiEnvelope<T> | null = null
    try {
      parsed = JSON.parse(rawText) as ApiEnvelope<T>
    } catch {
      throw new PeachtreesApiError(
        `Invalid JSON response from ${endpoint} (HTTP ${res.status}): ${rawText.slice(0, 200)}`,
        res.status,
        'INVALID_RESPONSE'
      )
    }

    if (!res.ok || !parsed.success) {
      throw new PeachtreesApiError(
        parsed.message || `Request failed with HTTP ${res.status}`,
        res.status,
        parsed.code || `HTTP_${res.status}`,
        parsed.details
      )
    }

    return parsed
  }

  async uploadMedia(params: {
    target: 'media' | 'post_cover'
    filePath?: string
    base64?: string
    filename?: string
    mimeType?: string
  }): Promise<ApiEnvelope<unknown>> {
    this.assertConfigured(true)

    let buffer: Buffer
    let filename: string

    if (params.filePath) {
      const resolved = path.resolve(params.filePath)
      try {
        buffer = await fs.readFile(resolved)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        throw new PeachtreesApiError(`Failed to read local file "${resolved}": ${msg}`, 400, 'FILE_READ_ERROR')
      }
      filename = params.filename?.trim() || path.basename(resolved)
    } else if (params.base64) {
      const cleaned = params.base64.replace(/^data:[^;]+;base64,/i, '').trim()
      buffer = Buffer.from(cleaned, 'base64')
      if (buffer.length === 0) {
        throw new PeachtreesApiError('Decoded base64 payload is empty', 400, 'VALIDATION_ERROR')
      }
      filename = params.filename?.trim() || 'upload.bin'
    } else {
      throw new PeachtreesApiError('Either file_path or base64 must be provided', 400, 'VALIDATION_ERROR')
    }

    const mime = params.mimeType?.trim() || guessMimeType(filename)
    const blob = new Blob([new Uint8Array(buffer)], { type: mime })
    const formData = new FormData()

    const endpoint = params.target === 'post_cover' ? 'posts/upload-bigpicture.php' : 'posts/upload-media.php'
    const fieldName = params.target === 'post_cover' ? 'files[]' : 'file'
    formData.append(fieldName, blob, filename)

    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${this.apiToken}`,
    }

    const url = this.buildUrl(endpoint)
    let res: Response
    try {
      res = await fetch(url, {
        method: 'POST',
        headers,
        body: formData,
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      throw new PeachtreesApiError(`Network error uploading to ${endpoint}: ${msg}`, 0, 'NETWORK_ERROR')
    }

    const rawText = await res.text()
    let parsed: ApiEnvelope<unknown>
    try {
      parsed = JSON.parse(rawText) as ApiEnvelope<unknown>
    } catch {
      throw new PeachtreesApiError(
        `Invalid JSON response from ${endpoint} (HTTP ${res.status}): ${rawText.slice(0, 200)}`,
        res.status,
        'INVALID_RESPONSE'
      )
    }

    if (!res.ok || !parsed.success) {
      throw new PeachtreesApiError(
        parsed.message || `Upload failed with HTTP ${res.status}`,
        res.status,
        parsed.code || `HTTP_${res.status}`,
        parsed.details
      )
    }

    return parsed
  }
}
