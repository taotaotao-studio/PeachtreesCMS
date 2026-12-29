import { marked } from 'marked'

const DANGEROUS_BLOCK_TAGS = [
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'applet',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
  'svg',
  'math',
  'template',
  'noscript',
]

const DANGEROUS_VOID_TAGS = ['meta', 'link', 'base']

/**
 * Strip dangerous tags, inline event handlers, and unsafe URI schemes from HTML.
 * Uses iterative passes so nested/split-tag bypass attempts cannot survive.
 */
export function sanitizeHtml(rawHtml: string): string {
  let html = String(rawHtml || '')
  let prev = ''
  let guard = 0

  while (html !== prev && guard < 10) {
    prev = html
    guard += 1

    for (const tag of DANGEROUS_BLOCK_TAGS) {
      const pairRe = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi')
      const openRe = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'gi')
      html = html.replace(pairRe, '').replace(openRe, '')
    }

    for (const tag of DANGEROUS_VOID_TAGS) {
      const voidRe = new RegExp(`<${tag}\\b[^>]*>`, 'gi')
      html = html.replace(voidRe, '')
    }

    // Strip inline event handlers: onclick=..., onload=...
    html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')

    // Strip javascript: / vbscript: / data:text/html in href / src / poster / action
    html = html.replace(
      /(\s(?:href|src|poster|action)\s*=\s*)(["'])\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"']*\2/gi,
      '$1""'
    )
    html = html.replace(
      /(\s(?:href|src|poster|action)\s*=\s*)(?:javascript|vbscript):[^\s>]+/gi,
      '$1""'
    )
  }

  return html.trim()
}

/**
 * Convert Markdown or raw HTML into sanitized HTML ready for PeachtreesCMS.
 */
export function preparePostContent(content: string, format: 'markdown' | 'html' = 'markdown'): string {
  if (!content || !content.trim()) {
    return ''
  }
  if (format === 'html') {
    return sanitizeHtml(content)
  }
  const rendered = marked.parse(content, {
    gfm: true,
    breaks: false,
    async: false,
  })
  return sanitizeHtml(typeof rendered === 'string' ? rendered : '')
}
