/**
 * Pure-CSS horizontal scrollable media strip for Tweet posts.
 * Clicking any image opens the shared ImageLightbox at that index.
 */
export default function TweetMediaStrip({ images = [], onImageClick }) {
  if (!Array.isArray(images) || images.length === 0) return null

  return (
    <div
      className={`tweet-media-strip ${images.length === 1 ? 'is-single' : ''}`}
      role="list"
    >
      {images.map((img, idx) => (
        <button
          key={`${img.src}-${idx}`}
          type="button"
          className="tweet-media-item"
          role="listitem"
          onClick={() => onImageClick?.(images, idx)}
          aria-label={img.alt || `Image ${idx + 1}`}
        >
          <img
            src={img.src}
            alt={img.alt || ''}
            loading="lazy"
            decoding="async"
          />
        </button>
      ))}
    </div>
  )
}
