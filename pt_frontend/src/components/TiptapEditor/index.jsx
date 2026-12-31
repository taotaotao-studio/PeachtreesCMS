import { useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { Node, mergeAttributes } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table'
import { useLanguage } from '../../contexts/LanguageContext'
import { mediaAPI } from '../../services/api'
import { uploadUrl, publicUrl } from '../../utils/path'
import { toast } from '../../utils/toast'

function resolveEditorMediaSrc(src) {
  if (!src) return ''
  const trimmed = String(src).trim()
  if (/^(?:\.\/)?(?:content|upload|theme|pattern)\//i.test(trimmed)) {
    return publicUrl(trimmed.replace(/^\.\//, ''))
  }
  return trimmed
}

const ResolvedImage = Image.extend({
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('img')
      const applyAttrs = (attrs) => {
        if (attrs.src) dom.setAttribute('src', resolveEditorMediaSrc(attrs.src))
        if (attrs.alt != null) dom.setAttribute('alt', attrs.alt)
        if (attrs.title != null) dom.setAttribute('title', attrs.title)
      }
      applyAttrs(node.attrs)
      return {
        dom,
        update(updatedNode) {
          if (updatedNode.type !== node.type) return false
          applyAttrs(updatedNode.attrs)
          return true
        },
      }
    }
  },
})

const Video = Node.create({
  name: 'video',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      src: { default: null },
      controls: { default: true },
    }
  },

  parseHTML() {
    return [{ tag: 'video' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['video', mergeAttributes({ controls: 'true', style: 'max-width: 100%; height: auto;' }, HTMLAttributes)]
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('video')
      dom.controls = true
      dom.style.maxWidth = '100%'
      dom.style.height = 'auto'
      if (node.attrs.src) dom.setAttribute('src', resolveEditorMediaSrc(node.attrs.src))
      return {
        dom,
        update(updatedNode) {
          if (updatedNode.type !== node.type) return false
          if (updatedNode.attrs.src) dom.setAttribute('src', resolveEditorMediaSrc(updatedNode.attrs.src))
          return true
        },
      }
    }
  },
})

const Audio = Node.create({
  name: 'audio',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      src: { default: null },
      controls: { default: true },
    }
  },

  parseHTML() {
    return [{ tag: 'audio' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['audio', mergeAttributes({ controls: 'true', style: 'width: 100%;' }, HTMLAttributes)]
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('audio')
      dom.controls = true
      dom.style.width = '100%'
      if (node.attrs.src) dom.setAttribute('src', resolveEditorMediaSrc(node.attrs.src))
      return {
        dom,
        update(updatedNode) {
          if (updatedNode.type !== node.type) return false
          if (updatedNode.attrs.src) dom.setAttribute('src', resolveEditorMediaSrc(updatedNode.attrs.src))
          return true
        },
      }
    }
  },
})

function ToolbarButton({ onClick, active = false, label, icon, disabled = false }) {
  return (
    <button
      type="button"
      className={`btn btn-sm ${active ? 'btn-dark' : 'btn-outline-secondary'}`}
      onClick={onClick}
      title={label}
      disabled={disabled}
    >
      <i className={`bi ${icon}`}></i>
    </button>
  )
}

export default function TiptapEditor({ value, onChange, onUploadImage, onUploadVideo, onUploadAudio }) {
  const modalFileInputRef = useRef(null)
  const [isDraggingModal, setIsDraggingModal] = useState(false)
  const [showSource, setShowSource] = useState(false)
  const [sourceCode, setSourceCode] = useState(value || '')
  const [showMediaModal, setShowMediaModal] = useState(false)
  const [mediaType, setMediaType] = useState('image')
  const [mediaFiles, setMediaFiles] = useState([])
  const [mediaLoading, setMediaLoading] = useState(false)
  const [mediaUploading, setMediaUploading] = useState(false)
  const [mediaPage, setMediaPage] = useState(1)
  const { lang } = useLanguage()

  const mediaPerPage = 50

  const editor = useEditor({
    // React 18 StrictMode 下立即渲染会在 effect 双调用中被 destroy，
    // 导致 editor.schema 变 null、getHTML() 报 "can't access property cached"。
    // 关闭首屏同步渲染，让编辑器在 effect 中异步创建（Tiptap 官方推荐）。
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        link: false
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          target: '_blank',
        },
      }),
      ResolvedImage,
      Video,
      Audio,
      Table.configure({
        resizable: true
      }),
      TableRow,
      TableHeader,
      TableCell
    ],
    content: value || '',
    editorProps: {
      attributes: {
        class: 'tiptap-editor-content'
      }
    },
    onUpdate: ({ editor: currentEditor }) => {
      onChange(currentEditor.getHTML())
    }
  })

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    const nextValue = value || ''
    if (editor.getHTML() !== nextValue) {
      editor.commands.setContent(nextValue, false)
    }
  }, [editor, value])

  useEffect(() => {
    if (showSource) {
      setSourceCode(value || '')
    }
  }, [showSource, value])

  useEffect(() => {
    if (!showMediaModal) return
    const loadMedia = async () => {
      setMediaLoading(true)
      try {
        const res = await mediaAPI.getList()
        if (res.success) {
          setMediaFiles(res.data.files || [])
        }
      } finally {
        setMediaLoading(false)
      }
    }
    loadMedia()
  }, [showMediaModal])

  useEffect(() => {
    if (showMediaModal) {
      setMediaPage(1)
    }
  }, [mediaType, showMediaModal])

  const modalFiles = useMemo(() => {
    const list = mediaFiles.filter((file) => file.type === mediaType)
    const start = (mediaPage - 1) * mediaPerPage
    return {
      total: list.length,
      items: list.slice(start, start + mediaPerPage)
    }
  }, [mediaFiles, mediaType, mediaPage])

  // 必须放在所有 hooks 之后：immediatelyRender:false 时首帧 editor 为 null，
  // 若提前 return 会跳过后续 hook 导致 React #310（hook 数量不一致）
  if (!editor) return null

  const handleSetLink = () => {
    const previousUrl = editor.getAttributes('link').href || ''
    const input = window.prompt(lang('enterLinkUrl'), previousUrl)

    if (input === null) return

    const url = input.trim()
    if (!url) {
      editor.chain().focus().unsetLink().run()
      return
    }

    editor
      .chain()
      .focus()
      .extendMarkRange('link')
      .setLink({ href: url, target: '_blank', rel: 'noopener noreferrer' })
      .run()
  }

  const handleSourceSave = () => {
    editor.commands.setContent(sourceCode, false)
    onChange(sourceCode)
    setShowSource(false)
  }

  const openMediaModal = (type) => {
    setMediaType(type)
    setShowMediaModal(true)
  }

  const insertMedia = (url) => {
    if (!url) return
    if (mediaType === 'image') {
      editor.chain().focus().setImage({ src: url }).run()
    } else if (mediaType === 'video') {
      editor.chain().focus().insertContent({ type: 'video', attrs: { src: url } }).run()
    } else if (mediaType === 'audio') {
      editor.chain().focus().insertContent({ type: 'audio', attrs: { src: url } }).run()
    }
    setShowMediaModal(false)
  }

  const uploadModalFiles = async (files) => {
    if (!files || files.length === 0) return
    setMediaUploading(true)
    try {
      const formData = new FormData()
      files.forEach((file) => formData.append('files[]', file))
      await mediaAPI.upload(formData)
      const res = await mediaAPI.getList()
      if (res.success) {
        setMediaFiles(res.data.files || [])
        setMediaPage(1)
      }
    } catch (err) {
      toast(err.message || lang('uploadFailed'), 'error')
    } finally {
      setMediaUploading(false)
      if (modalFileInputRef.current) modalFileInputRef.current.value = ''
    }
  }

  const handleModalUpload = (event) => {
    uploadModalFiles(Array.from(event.target.files || []))
  }

  const handleModalDrop = (event) => {
    event.preventDefault()
    event.stopPropagation()
    setIsDraggingModal(false)
    if (mediaUploading) return
    uploadModalFiles(Array.from(event.dataTransfer?.files || []))
  }

  const handleModalDragOver = (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (!mediaUploading && !isDraggingModal) setIsDraggingModal(true)
  }

  const handleModalDragLeave = (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setIsDraggingModal(false)
    }
  }

  const totalPages = Math.max(1, Math.ceil(modalFiles.total / mediaPerPage))

  return (
    <div className="tiptap-editor card border-0 shadow-sm">
      <div className="card-header bg-white d-flex flex-wrap gap-2">
        <ToolbarButton
          icon="bi-type-bold"
          label={lang('editorBold')}
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        />
        <ToolbarButton
          icon="bi-type-italic"
          label={lang('editorItalic')}
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        />
        <ToolbarButton
          icon="bi-type-underline"
          label={lang('editorStrike')}
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        />
        <ToolbarButton
          icon="bi-list-ul"
          label={lang('editorBulletList')}
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        />
        <ToolbarButton
          icon="bi-list-ol"
          label={lang('editorOrderedList')}
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        />
        <ToolbarButton
          icon="bi-code-slash"
          label={lang('editorCodeBlock')}
          active={editor.isActive('codeBlock')}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        />
        <ToolbarButton
          icon="bi-quote"
          label={lang('editorBlockquote')}
          active={editor.isActive('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        />
        <ToolbarButton
          icon="bi-link-45deg"
          label={lang('editorLink')}
          active={editor.isActive('link')}
          onClick={handleSetLink}
        />
        <ToolbarButton
          icon="bi-link"
          label={lang('editorUnlink')}
          onClick={() => editor.chain().focus().unsetLink().run()}
          disabled={!editor.isActive('link')}
        />
        <ToolbarButton
          icon="bi-table"
          label={lang('editorInsertTable')}
          onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        />
        <ToolbarButton
          icon="bi-plus-square"
          label={lang('editorAddRow')}
          onClick={() => editor.chain().focus().addRowAfter().run()}
          disabled={!editor.isActive('table')}
        />
        <ToolbarButton
          icon="bi-plus-square-dotted"
          label={lang('editorAddColumn')}
          onClick={() => editor.chain().focus().addColumnAfter().run()}
          disabled={!editor.isActive('table')}
        />
        <ToolbarButton
          icon="bi-trash"
          label={lang('editorDeleteTable')}
          onClick={() => editor.chain().focus().deleteTable().run()}
          disabled={!editor.isActive('table')}
        />
        <ToolbarButton
          icon="bi-image"
          label={lang('editorAddImage')}
          onClick={() => openMediaModal('image')}
          disabled={!onUploadImage}
        />
        <ToolbarButton
          icon="bi-film"
          label={lang('editorAddVideo')}
          onClick={() => openMediaModal('video')}
          disabled={!onUploadVideo}
        />
        <ToolbarButton
          icon="bi-music-note-beamed"
          label={lang('editorAddAudio')}
          onClick={() => openMediaModal('audio')}
          disabled={!onUploadAudio}
        />
        <ToolbarButton
          icon="bi-arrow-counterclockwise"
          label={lang('editorUndo')}
          onClick={() => editor.chain().focus().undo().run()}
        />
        <ToolbarButton
          icon="bi-arrow-clockwise"
          label={lang('editorRedo')}
          onClick={() => editor.chain().focus().redo().run()}
        />
        <ToolbarButton
          icon="bi-filetype-html"
          label={lang('editorSourceCode')}
          active={showSource}
          onClick={() => setShowSource(!showSource)}
        />
      </div>
      <div className="card-body p-0">
        {showSource ? (
          <div className="p-3">
            <textarea
              className="form-control font-monospace"
              rows="8"
              value={sourceCode}
              onChange={(e) => setSourceCode(e.target.value)}
            />
            <div className="mt-2 d-flex gap-2">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={handleSourceSave}
              >
                <i className="bi bi-check-lg me-1"></i>
                {lang('apply')}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setShowSource(false)}
              >
                <i className="bi bi-x-lg me-1"></i>
                {lang('cancel')}
              </button>
            </div>
          </div>
        ) : (
          <EditorContent editor={editor} />
        )}
      </div>
      {showMediaModal && (
        <div className="media-modal-backdrop">
          <div className="media-modal">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h5 className="mb-0">{lang('mediaSelect')}</h5>
              <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setShowMediaModal(false)}>
                <i className="bi bi-x-lg"></i>
              </button>
            </div>
            <div
              className={`pt-dropzone pt-dropzone-sm mb-3 ${isDraggingModal ? 'is-dragging' : ''}`}
              onDragOver={handleModalDragOver}
              onDragEnter={handleModalDragOver}
              onDragLeave={handleModalDragLeave}
              onDrop={handleModalDrop}
              onClick={mediaUploading ? undefined : () => modalFileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (mediaUploading) return
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  modalFileInputRef.current?.click()
                }
              }}
            >
              <input
                ref={modalFileInputRef}
                type="file"
                multiple
                accept={mediaType === 'image' ? 'image/*' : mediaType === 'video' ? 'video/*' : 'audio/*'}
                className="d-none"
                onChange={handleModalUpload}
                disabled={mediaUploading}
              />
              {mediaUploading ? (
                <span className="spinner-border spinner-border-sm text-primary mb-2" role="status"></span>
              ) : (
                <i className="bi bi-cloud-arrow-up pt-dropzone-icon"></i>
              )}
              <div className="fw-semibold small">
                {mediaUploading ? lang('uploading') : lang('mediaDropzoneTitle')}
              </div>
              <div className="small text-muted">{lang('mediaDropzoneHint')}</div>
            </div>

            {mediaLoading ? (
              <div className="text-muted">{lang('loading')}</div>
            ) : modalFiles.total === 0 ? (
              <div className="text-muted">{lang('mediaEmpty')}</div>
            ) : (
              <>
                <div className="media-grid">
                  {modalFiles.items.map((file) => (
                    <div className="card h-100 shadow-sm" key={file.path}>
                      <div className="media-preview">
                        {file.type === 'image' && <img src={uploadUrl(file.url || file.path)} alt={file.path} className="media-thumb" />}
                        {file.type === 'video' && <video className="media-thumb" controls src={uploadUrl(file.url || file.path)} />}
                        {file.type === 'audio' && <audio className="media-audio" controls src={uploadUrl(file.url || file.path)} />}
                      </div>
                      <div className="card-body">
                        <div className="text-break small mb-2">{file.path}</div>
                        <button className="btn btn-sm btn-outline-primary" onClick={() => insertMedia(file.url || file.path)}>
                          <i className="bi bi-check2 me-1"></i>
                          {lang('mediaInsert')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {totalPages > 1 && (
                  <nav className="mt-3">
                    <ul className="pagination pagination-sm mb-0">
                      <li className={`page-item ${mediaPage <= 1 ? 'disabled' : ''}`}>
                        <button className="page-link" onClick={() => setMediaPage(mediaPage - 1)} disabled={mediaPage <= 1}>
                          {lang('prev')}
                        </button>
                      </li>
                      {Array.from({ length: totalPages }).map((_, idx) => {
                        const pageNum = idx + 1
                        return (
                          <li className={`page-item ${pageNum === mediaPage ? 'active' : ''}`} key={pageNum}>
                            <button className="page-link" onClick={() => setMediaPage(pageNum)}>
                              {pageNum}
                            </button>
                          </li>
                        )
                      })}
                      <li className={`page-item ${mediaPage >= totalPages ? 'disabled' : ''}`}>
                        <button className="page-link" onClick={() => setMediaPage(mediaPage + 1)} disabled={mediaPage >= totalPages}>
                          {lang('next')}
                        </button>
                      </li>
                    </ul>
                  </nav>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
