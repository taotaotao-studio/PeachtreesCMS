import { publicUrl } from './path'

/**
 * 安全 HTML 消毒函数（前端唯一消毒入口）
 * 仅保留白名单标签/属性，并对 href/src 做协议过滤，防止 XSS。
 *
 * 实现说明：
 * - 使用 DOMParser 解析（与挂到文档树的 innerHTML 不同，它不会执行脚本、
 *   不会预加载 img/video 资源）；
 * - URL 协议判断前先剥离控制字符与空白：浏览器会把 "\x01javascript:..."
 *   规范化后执行，直接前缀匹配会被绕过。
 * - BrowserRouter 下文章页路径为 /post/<slug>，正文里的站点相对媒体路径
 *   （content/uploads/... 等）需通过 publicUrl() 规范化为根路径，避免 404。
 */

// TipTap 富文本编辑器可能输出的标签
const ALLOWED_TAGS = [
  // 基础排版
  'div', 'p', 'span', 'strong', 'em', 's', 'u', 'br', 'hr',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li',
  'blockquote', 'pre', 'code',
  'figure', 'figcaption',
  // 链接 / 图片 / 媒体
  'a', 'img', 'video', 'audio', 'source',
  // 表格
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col'
]

const ALLOWED_ATTRIBUTES = {
  a: ['href', 'title'],
  img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
  video: ['src', 'controls', 'poster', 'width', 'height', 'autoplay', 'muted', 'loop', 'playsinline'],
  audio: ['src', 'controls', 'autoplay', 'muted', 'loop'],
  source: ['src', 'type'],
  th: ['colspan', 'rowspan', 'scope'],
  td: ['colspan', 'rowspan'],
  ol: ['start'],
  li: ['value']
}

// 允许的 URL 协议/前缀（用于 href / src）
// 站点相对路径前缀（content/ 为 CMS 用户内容目录；upload/theme/pattern 为
// 1.0 前旧目录名，仅为存量数据渲染兼容而保留）+ 常见协议/锚点
const SAFE_URL_PREFIXES = ['http://', 'https://', '/', './', '../', '#', 'mailto:', 'content/', 'upload/', 'theme/', 'pattern/']

// 需要连同内部文本/子树一并彻底移除的危险标签（避免 script/style 内容变成可见文本）
const DROP_CONTENT_TAGS = ['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'textarea', 'title', 'svg', 'math']

function isSafeUrl(value) {
  if (typeof value !== 'string') return false
  // 剥离控制字符与空白（含换行），防止 "java\nscript:" / "\x01javascript:" 绕过
  const cleaned = value.replace(/[\x00-\x20\x7F]/g, '')
  if (!cleaned) return true
  const lower = cleaned.toLowerCase()
  // 显式拒绝危险协议及协议相对外链 (//evil.com)
  if (/^(javascript|vbscript|data):/.test(lower) || lower.startsWith('//')) return false
  return SAFE_URL_PREFIXES.some((prefix) => lower.startsWith(prefix))
}

/**
 * 过滤 HTML，仅保留安全标签和属性
 * @param {string} html - 原始 HTML 字符串
 * @returns {string} - 消毒后的 HTML 字符串
 */
export function sanitizeHtml(html) {
  if (!html || typeof html !== 'string') {
    return ''
  }

  const doc = new DOMParser().parseFromString(html, 'text/html')

  function cleanElement(element) {
    if (element.nodeType === Node.ELEMENT_NODE) {
      const tagName = element.tagName.toLowerCase()

      if (!ALLOWED_TAGS.includes(tagName)) {
        if (DROP_CONTENT_TAGS.includes(tagName)) {
          element.parentNode.removeChild(element)
          return
        }
        // 移除非白名单容器标签，但递归消毒其所有提升出来的子节点，防止嵌套 XSS 绕过
        const promotedChildren = Array.from(element.childNodes)
        promotedChildren.forEach((child) => {
          element.parentNode.insertBefore(child, element)
          cleanElement(child)
        })
        element.parentNode.removeChild(element)
        return
      }

      // 清理属性
      const allowedAttrs = ALLOWED_ATTRIBUTES[tagName] || []
      const attrsToRemove = []
      for (let i = 0; i < element.attributes.length; i++) {
        const attr = element.attributes[i]
        const name = attr.name.toLowerCase()
        if (!allowedAttrs.includes(name)) {
          attrsToRemove.push(attr.name)
          continue
        }
        // 对 href / src / poster 做协议过滤
        if ((name === 'href' || name === 'src' || name === 'poster') && !isSafeUrl(attr.value)) {
          attrsToRemove.push(attr.name)
        }
      }
      attrsToRemove.forEach((attrName) => {
        element.removeAttribute(attrName)
      })

      // 将正文中站点相对媒体路径规范化为以站点根前缀开头的 URL（适配 BrowserRouter 嵌套路径）
      if (tagName === 'img' || tagName === 'video' || tagName === 'audio' || tagName === 'source') {
        for (const mediaAttr of ['src', 'poster']) {
          const val = element.getAttribute(mediaAttr)
          if (val && /^(?:\.\/)?(?:content|upload|theme|pattern)\//i.test(val.trim())) {
            const stripped = val.trim().replace(/^\.\//, '')
            element.setAttribute(mediaAttr, publicUrl(stripped))
          }
        }
      }

      // 链接安全属性
      if (tagName === 'a') {
        const href = element.getAttribute('href')
        if (href && !href.startsWith('#')) {
          element.setAttribute('rel', 'noopener noreferrer')
          element.setAttribute('target', '_blank')
        }
      }
    }

    // 递归处理子节点
    const children = Array.from(element.childNodes)
    children.forEach((child) => cleanElement(child))
  }

  // 从 body 开始清理
  Array.from(doc.body.childNodes).forEach((child) => cleanElement(child))

  return doc.body.innerHTML
}
