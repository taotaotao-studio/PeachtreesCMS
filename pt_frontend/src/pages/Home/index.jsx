import { useState, useEffect } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { postsAPI } from '../../services/api'
import { useLanguage } from '../../contexts/LanguageContext'
import { useTheme } from '../../contexts/ThemeContext'
import Header from '../../components/Header'
import CategoryNav from '../../components/CategoryNav'
import Footer from '../../components/Footer'
import Pager from '../../components/Pager'
import Widgets from '../../components/Widgets'
import TweetMediaStrip from '../../components/TweetMediaStrip'
import ImageLightbox from '../../components/ImageLightbox'
import { getLayoutComponent } from '../../layouts'
import { patternUrl, uploadUrl } from '../../utils/path'
import { extractTweetParts } from '../../utils/tweetContent'

function normalizeCoverMedia(list) {
  if (!Array.isArray(list)) return []
  return list.map(item => (typeof item === 'string' ? { path: item, caption: '' } : item)).filter(item => item?.path)
}

function isMp4(path) {
  return /\.mp4($|\?)/i.test(path || '')
}

export default function Home() {
  const [posts, setPosts] = useState([])
  const [tagInfo, setTagInfo] = useState(null)
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [lightbox, setLightbox] = useState({ images: [], index: -1 })
  const [worksCols, setWorksCols] = useState(() => (typeof window !== 'undefined' ? (window.innerWidth <= 560 ? 1 : window.innerWidth <= 900 ? 2 : 3) : 3))
  const [searchParams, setSearchParams] = useSearchParams()
  const { lang } = useLanguage()
  const { layout } = useTheme()

  const page = parseInt(searchParams.get('page') || '1')
  const tag = searchParams.get('tag')
  const year = searchParams.get('year')
  const layoutTemplate = layout?.home?.template || 'single-column'
  const sidebarPosition = layout?.home?.columns?.sidebar || 'left'
  const Layout = getLayoutComponent(layoutTemplate)

  useEffect(() => {
    loadPosts()
  }, [page, tag, year])

  useEffect(() => {
    const updateCols = () => {
      const width = window.innerWidth
      setWorksCols(width <= 560 ? 1 : width <= 900 ? 2 : 3)
    }
    window.addEventListener('resize', updateCols)
    return () => window.removeEventListener('resize', updateCols)
  }, [])

  // Dynamically load category page pattern CSS
  useEffect(() => {
    const existing = document.getElementById('tag-pattern-css')
    if (existing) existing.remove()

    const tagPageStyle = tagInfo?.page_style || posts[0]?.tag_page_style
    if (tag && tagPageStyle) {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = patternUrl(tagPageStyle, 'style.css')
      link.id = 'tag-pattern-css'
      document.head.appendChild(link)
    }

    return () => {
      const el = document.getElementById('tag-pattern-css')
      if (el) el.remove()
    }
  }, [tag, tagInfo, posts])

  const loadPosts = async () => {
    setLoading(true)
    setError(null)
    try {
      const params = { page }
      if (tag) {
        params.tag = tag
      } else {
        params.perPage = 10
      }
      if (year) params.year = year

      const res = await postsAPI.getList(params)
      if (res.success) {
        setPosts(res.data.posts)
        setTagInfo(res.data.tag_info || null)
        setPagination(res.data.pagination)
      }
    } catch (err) {
      console.error('Failed to load posts:', err)
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handlePageChange = (newPage) => {
    const params = new URLSearchParams(searchParams)
    params.set('page', newPage)
    setSearchParams(params)
    window.scrollTo(0, 0)
  }

  const openLightbox = (images, index) => {
    setLightbox({ images, index })
  }

  const closeLightbox = () => {
    setLightbox({ images: [], index: -1 })
  }

  const isWorksView =
    tagInfo?.display_mode === 'works' ||
    (Boolean(tag) && posts.length > 0 && posts.every(p => p.post_type === 'works'))

  const renderWorkCard = (post) => {
    const media = normalizeCoverMedia(post.cover_media)
    const cover = media[0]
    const coverSrc = cover ? uploadUrl(cover.path) : ''
    return (
      <article key={post.id} className="work-card">
        <Link to={`/post/${post.slug || post.id}`} className="work-card-link">
          <div className="work-card-media">
            {cover ? (
              isMp4(cover.path) ? (
                <video src={coverSrc} muted playsInline preload="metadata" />
              ) : (
                <img src={coverSrc} alt={post.title || ''} loading="lazy" decoding="async" />
              )
            ) : (
              <div className="work-card-placeholder" />
            )}
            {media.length > 1 && (
              <span className="work-card-count">{media.length}</span>
            )}
          </div>
          <div className="work-card-info">
            {post.title && <h2>{post.title}</h2>}
            <small>{post.created_at?.split(' ')[0]}</small>
          </div>
        </Link>
      </article>
    )
  }

  const renderWorksMasonry = () => {
    const columns = Array.from({ length: worksCols }, () => [])
    posts.forEach((post, index) => {
      columns[index % worksCols].push(post)
    })
    return (
      <div className="works-masonry" style={{ '--works-cols': worksCols }}>
        {columns.map((column, columnIndex) => (
          <div className="works-masonry-col" key={columnIndex}>
            {column.map(renderWorkCard)}
          </div>
        ))}
      </div>
    )
  }

  const renderTweetCard = (post) => {
    const { textHtml, images } = extractTweetParts(post.content)
    const detailPath = `/post/${post.slug || post.id}`

    return (
      <article key={post.id} className="post-item-tweet">
        {textHtml && (
          <div
            className="tweet-body"
            dangerouslySetInnerHTML={{ __html: textHtml }}
          />
        )}
        <TweetMediaStrip images={images} onImageClick={openLightbox} />
        <div className="article-meta">
          <Link to={detailPath} className="tweet-time-link">
            <small>{post.created_at?.split(' ')[0]}</small>
          </Link>
          {post.display_name && (
            <Link to={`/?tag=${post.tag}`}>
              {post.display_name}
            </Link>
          )}
        </div>
      </article>
    )
  }

  const renderPostList = () => {
    if (loading) {
      return (
        <div className="post-list-state">
          {lang('loading')}
        </div>
      )
    }

    if (error) {
      return (
        <div className="post-list-state error">
          {lang('error')}
        </div>
      )
    }

    if (posts.length === 0) {
      return (
        <div className="post-list-state empty">
          {lang('noPosts')}
        </div>
      )
    }

    if (isWorksView) {
      return renderWorksMasonry()
    }

    return (
      <div className="post-list">
        {posts.map(post => {
          if (post.post_type === 'tweet') {
            return renderTweetCard(post)
          }

          return (
            <article key={post.id}>
              <h2>
                <Link to={`/post/${post.slug || post.id}`}>
                  {post.title}
                </Link>
                {post.post_type === 'big-picture' && (
                  <span className="label-big-picture">big-picture</span>
                )}
              </h2>
              <p className="article-excerpt">{post.excerpt}</p>
              <div className="article-meta">
                <small>{post.created_at?.split(' ')[0]}</small>
                {post.display_name && (
                  <Link to={`/?tag=${post.tag}`}>
                    {post.display_name}
                  </Link>
                )}
              </div>
            </article>
          )
        })}
      </div>
    )
  }

  const header = <Header />
  const tagsSection = (
    <section className="tags">
      <CategoryNav className="li-horizontal" />
    </section>
  )
  const mainContent = (
    <>
      {renderPostList()}
      <div className="main-pager">
        <Pager
          page={pagination.page}
          totalPages={pagination.totalPages}
          onPageChange={handlePageChange}
        />
      </div>
      <ImageLightbox
        images={lightbox.images}
        currentIndex={lightbox.index}
        onClose={closeLightbox}
        onChangeIndex={(index) => setLightbox(prev => ({ ...prev, index }))}
      />
    </>
  )
  const footer = <Footer />
  const widgets = <Widgets />

  return (
    <Layout
      header={header}
      tags={tagsSection}
      main={mainContent}
      widgets={widgets}
      footer={footer}
      sidebarPosition={sidebarPosition}
    />
  )
}
