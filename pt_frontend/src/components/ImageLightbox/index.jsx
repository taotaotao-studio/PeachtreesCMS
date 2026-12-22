import { useEffect } from 'react'

const LIGHTBOX_STYLE_ID = 'pt-lightbox-style'
const LIGHTBOX_CSS = `
.pt-lightbox-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99990;
  background: rgba(10, 12, 16, 0.92);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 2.5rem 3.5rem;
  box-sizing: border-box;
  animation: pt-lb-fade 0.16s ease-out;
}
@keyframes pt-lb-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
.pt-lightbox-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  max-width: 92vw;
  max-height: 82vh;
}
.pt-lightbox-img {
  display: block;
  max-width: 90vw;
  max-height: 80vh;
  width: auto;
  height: auto;
  object-fit: contain;
  border-radius: 6px;
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.5);
  user-select: none;
}
.pt-lightbox-btn {
  position: fixed;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(24, 24, 28, 0.65);
  color: #ffffff;
  cursor: pointer;
  transition: background-color 0.18s ease, transform 0.18s ease;
  padding: 0;
  line-height: 1;
}
.pt-lightbox-btn:hover {
  background: rgba(255, 255, 255, 0.22);
}
.pt-lightbox-close {
  top: 18px;
  right: 20px;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  font-size: 24px;
}
.pt-lightbox-prev,
.pt-lightbox-next {
  top: 50%;
  transform: translateY(-50%);
  width: 44px;
  height: 44px;
  border-radius: 50%;
  font-size: 24px;
}
.pt-lightbox-prev { left: 18px; }
.pt-lightbox-next { right: 18px; }
.pt-lightbox-prev:hover,
.pt-lightbox-next:hover {
  transform: translateY(-50%) scale(1.06);
}
.pt-lightbox-footer {
  margin-top: 0.9rem;
  text-align: center;
  color: rgba(255, 255, 255, 0.86);
  font-size: 0.9rem;
  max-width: min(760px, 90vw);
  line-height: 1.5;
}
.pt-lightbox-counter {
  position: fixed;
  top: 22px;
  left: 22px;
  color: rgba(255, 255, 255, 0.85);
  background: rgba(24, 24, 28, 0.6);
  border: 1px solid rgba(255, 255, 255, 0.16);
  padding: 0.25rem 0.7rem;
  border-radius: 999px;
  font-size: 0.82rem;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 640px) {
  .pt-lightbox-backdrop {
    padding: 3rem 0.75rem 1.5rem;
  }
  .pt-lightbox-prev { left: 10px; width: 38px; height: 38px; }
  .pt-lightbox-next { right: 10px; width: 38px; height: 38px; }
}
`

function ensureLightboxStyle() {
  if (typeof document === 'undefined') return
  if (document.getElementById(LIGHTBOX_STYLE_ID)) return
  const style = document.createElement('style')
  style.id = LIGHTBOX_STYLE_ID
  style.textContent = LIGHTBOX_CSS
  document.head.appendChild(style)
}

export default function ImageLightbox({ images = [], currentIndex = 0, onClose, onChangeIndex }) {
  const isOpen = Array.isArray(images) && images.length > 0 && currentIndex >= 0 && currentIndex < images.length
  const total = images.length

  useEffect(() => {
    if (!isOpen) return
    ensureLightboxStyle()
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.()
      } else if (e.key === 'ArrowLeft' && total > 1) {
        onChangeIndex?.((currentIndex - 1 + total) % total)
      } else if (e.key === 'ArrowRight' && total > 1) {
        onChangeIndex?.((currentIndex + 1) % total)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, currentIndex, total, onClose, onChangeIndex])

  if (!isOpen) return null

  const current = images[currentIndex]
  const handlePrev = (e) => {
    e.stopPropagation()
    onChangeIndex?.((currentIndex - 1 + total) % total)
  }
  const handleNext = (e) => {
    e.stopPropagation()
    onChangeIndex?.((currentIndex + 1) % total)
  }

  return (
    <div
      className="pt-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={() => onClose?.()}
    >
      {total > 1 && (
        <div className="pt-lightbox-counter">
          {currentIndex + 1} / {total}
        </div>
      )}

      <button
        type="button"
        className="pt-lightbox-btn pt-lightbox-close"
        aria-label="Close"
        onClick={(e) => {
          e.stopPropagation()
          onClose?.()
        }}
      >
        &times;
      </button>

      {total > 1 && (
        <button
          type="button"
          className="pt-lightbox-btn pt-lightbox-prev"
          aria-label="Previous image"
          onClick={handlePrev}
        >
          &#8249;
        </button>
      )}

      <div className="pt-lightbox-stage" onClick={(e) => e.stopPropagation()}>
        <img
          src={current.src}
          alt={current.alt || current.caption || ''}
          className="pt-lightbox-img"
        />
      </div>

      {total > 1 && (
        <button
          type="button"
          className="pt-lightbox-btn pt-lightbox-next"
          aria-label="Next image"
          onClick={handleNext}
        >
          &#8250;
        </button>
      )}

      {current.caption && (
        <div className="pt-lightbox-footer" onClick={(e) => e.stopPropagation()}>
          {current.caption}
        </div>
      )}
    </div>
  )
}
