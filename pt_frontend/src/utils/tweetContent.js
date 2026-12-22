import { sanitizeHtml } from './sanitizeHtml'

/**
 * Parse a Tweet post's HTML content into:
 *   - textHtml: sanitized HTML with all <img> nodes (and empty wrappers) removed
 *   - images:   ordered list of { src, alt, caption } extracted from <img> nodes
 */
export function extractTweetParts(rawHtml) {
  const safeHtml = sanitizeHtml(rawHtml || '')
  if (!safeHtml) {
    return { textHtml: '', images: [] }
  }

  const doc = new DOMParser().parseFromString(safeHtml, 'text/html')
  const imgNodes = Array.from(doc.body.querySelectorAll('img'))
  const images = []

  for (const img of imgNodes) {
    const src = (img.getAttribute('src') || '').trim()
    if (src) {
      const alt = (img.getAttribute('alt') || '').trim()
      const title = (img.getAttribute('title') || '').trim()
      images.push({
        src,
        alt,
        caption: title || alt
      })
    }
    const parent = img.parentElement
    img.remove()

    // Remove wrapper paragraphs/figures that became empty after extracting <img>
    if (
      parent &&
      parent !== doc.body &&
      (parent.tagName === 'P' || parent.tagName === 'FIGURE') &&
      !parent.textContent.trim() &&
      !parent.querySelector('img, video, audio, table, hr')
    ) {
      parent.remove()
    }
  }

  return {
    textHtml: doc.body.innerHTML.trim(),
    images
  }
}
