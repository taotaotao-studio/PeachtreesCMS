import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { PeachtreesApiError, PeachtreesClient } from './client.js'
import { preparePostContent, sanitizeHtml } from './markdown.js'

const PostTypeSchema = z.enum(['normal', 'big-picture', 'tweet', 'works'])
const ContentFormatSchema = z.enum(['markdown', 'html'])
const SupportedLangSchema = z.enum(['zh-CN', 'en-US', 'ja-JP', 'ko-KR', 'de-DE', 'fr-FR', 'es-ES'])
const CoverMediaItemSchema = z.union([
  z.string().min(1),
  z.object({
    path: z.string().min(1),
    caption: z.string().optional().default(''),
  }),
])

function okResult(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  }
}

function errResult(err: unknown) {
  if (err instanceof PeachtreesApiError) {
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(
            {
              error: true,
              code: err.code,
              status: err.status,
              message: err.message,
              ...(err.details !== undefined ? { details: err.details } : {}),
            },
            null,
            2
          ),
        },
      ],
    }
  }
  const message = err instanceof Error ? err.message : String(err)
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ error: true, code: 'INTERNAL_ERROR', message }, null, 2),
      },
    ],
  }
}

export function createPeachtreesMcpServer(client: PeachtreesClient): McpServer {
  const server = new McpServer({
    name: 'peachtrees-cms',
    version: '0.1.0',
  })

  // -------------------------------------------------------------------------
  // 1. Auth & Site Discovery
  // -------------------------------------------------------------------------

  server.registerTool(
    'check_auth',
    {
      title: 'Check Authentication & Scopes',
      description:
        'Verify the configured PeachtreesCMS Bearer API token and return the authenticated user identity, role, and granted scopes.',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => {
      try {
        const res = await client.request('GET', 'auth/check.php', { requireToken: true })
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'get_site_info',
    {
      title: 'Get Site Info & Categories',
      description:
        'Retrieve PeachtreesCMS public site settings (title, default language, description) along with all categories and their display_mode ("list" for articles, "works" for portfolio galleries).',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => {
      try {
        const [optRes, tagRes] = await Promise.all([
          client.request('GET', 'options/index.php', { requireToken: false }),
          client.request('GET', 'tags/index.php', { requireToken: false }),
        ])
        return okResult({
          options: optRes.data,
          tags: tagRes.data,
        })
      } catch (err) {
        return errResult(err)
      }
    }
  )

  // -------------------------------------------------------------------------
  // 2. Posts (normal / big-picture / tweet / works)
  // -------------------------------------------------------------------------

  server.registerTool(
    'list_posts',
    {
      title: 'List Posts',
      description:
        'List posts from PeachtreesCMS with filtering by category slug (use "__uncategorized__" for uncategorized posts), post_type, publish status, year, or keyword search.',
      inputSchema: {
        page: z.number().int().min(1).optional().default(1),
        per_page: z.number().int().min(1).max(100).optional().default(20),
        tag: z.string().optional().describe('Category slug, or "__uncategorized__" for posts without a category'),
        post_type: PostTypeSchema.optional(),
        status: z.enum(['published', 'draft', 'scheduled']).optional(),
        year: z.number().int().min(1970).max(2100).optional(),
        search: z.string().optional().describe('Keyword matched against title and content'),
        include_drafts: z.boolean().optional().default(true).describe('Include unpublished drafts (requires posts:read scope)'),
        mine_only: z.boolean().optional().default(false),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => {
      try {
        const res = await client.request('GET', 'posts/index.php', {
          requireToken: args.include_drafts || args.mine_only || args.status === 'draft' || args.status === 'scheduled',
          query: {
            page: args.page,
            perPage: args.per_page,
            tag: args.tag,
            post_type: args.post_type,
            status: args.status,
            year: args.year,
            search: args.search,
            showInactive: args.include_drafts ? 'true' : undefined,
            mine: args.mine_only ? '1' : undefined,
          },
        })
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'get_post',
    {
      title: 'Get Post Detail',
      description: 'Fetch full details of a single post (including HTML content and cover_media) by numeric ID or custom URL slug.',
      inputSchema: {
        identifier: z.union([z.number().int().positive(), z.string().min(1)]).describe('Post ID or slug'),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ identifier }) => {
      try {
        const res = await client.request('GET', 'posts/view.php', {
          requireToken: false,
          query: { id: String(identifier) },
        })
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'create_post',
    {
      title: 'Create Post',
      description:
        'Create a new post (normal, big-picture, tweet, or works). Defaults to draft (active=false) and Markdown content conversion (sanitized to safe HTML) for safety. Set active=true to publish immediately. Works posts must use a works-mode category (or omit tag for uncategorized) and include cover_media.',
      inputSchema: {
        post_type: PostTypeSchema.optional().default('normal'),
        title: z.string().optional().default('').describe('Post title (required except for tweet mode, which is untitled)'),
        content: z.string().optional().default('').describe('Post body in Markdown (default) or HTML'),
        content_format: ContentFormatSchema.optional().default('markdown'),
        tag: z.string().optional().default('').describe('Optional category slug; omit or empty for uncategorized'),
        slug: z.string().optional().describe('Optional custom URL slug (letters, numbers, hyphens, underscores)'),
        summary: z.string().optional().default(''),
        cover_media: z
          .array(CoverMediaItemSchema)
          .optional()
          .default([])
          .describe('Required for big-picture and works posts; paths returned by upload_media'),
        page_style: z.string().optional().default(''),
        allow_comments: z.boolean().optional().default(true),
        created_at: z.string().optional().describe('Optional publish timestamp "YYYY-MM-DD HH:MM:SS" (future forces draft/scheduled)'),
        active: z.boolean().optional().default(false).describe('false = save as draft (default), true = publish immediately'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const htmlContent = preparePostContent(args.content, args.content_format)
        const payload = {
          post_type: args.post_type,
          title: args.post_type === 'tweet' ? '' : args.title,
          content: htmlContent,
          tag: args.tag,
          slug: args.slug || '',
          summary: args.summary,
          cover_media: args.cover_media,
          page_style: args.page_style,
          allow_comments: args.allow_comments ? 1 : 0,
          active: args.active ? 1 : 0,
          ...(args.created_at ? { created_at: args.created_at } : {}),
        }
        const res = await client.request('POST', 'posts/create.php', { body: payload })
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'update_post',
    {
      title: 'Update Post (Partial Patch)',
      description:
        'Update an existing post by ID. Only fields explicitly supplied are modified; omitted fields preserve their existing database values.',
      inputSchema: {
        id: z.number().int().positive(),
        post_type: PostTypeSchema.optional(),
        title: z.string().optional(),
        content: z.string().optional(),
        content_format: ContentFormatSchema.optional().default('markdown'),
        tag: z.string().optional().describe('Category slug, or "" to move to uncategorized'),
        slug: z.string().optional().describe('Custom URL slug, or "" to clear'),
        summary: z.string().optional(),
        cover_media: z.array(CoverMediaItemSchema).optional(),
        page_style: z.string().optional(),
        allow_comments: z.boolean().optional(),
        created_at: z.string().optional().describe('Publish timestamp "YYYY-MM-DD HH:MM:SS"'),
        active: z.boolean().optional().describe('Explicitly publish (true) or set to draft (false)'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async (args) => {
      try {
        const payload: Record<string, unknown> = { id: args.id }
        if (args.post_type !== undefined) payload.post_type = args.post_type
        if (args.title !== undefined) payload.title = args.title
        if (args.content !== undefined) {
          payload.content = preparePostContent(args.content, args.content_format)
        }
        if (args.tag !== undefined) payload.tag = args.tag
        if (args.slug !== undefined) payload.slug = args.slug
        if (args.summary !== undefined) payload.summary = args.summary
        if (args.cover_media !== undefined) payload.cover_media = args.cover_media
        if (args.page_style !== undefined) payload.page_style = args.page_style
        if (args.allow_comments !== undefined) payload.allow_comments = args.allow_comments ? 1 : 0
        if (args.created_at !== undefined) payload.created_at = args.created_at
        if (args.active !== undefined) payload.active = args.active ? 1 : 0

        const res = await client.request('PUT', 'posts/update.php', { body: payload })
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'set_post_status',
    {
      title: 'Publish or Unpublish Post',
      description: 'Idempotently set a post to published (active=true) or draft/unpublished (active=false).',
      inputSchema: {
        id: z.number().int().positive(),
        active: z.boolean().describe('true = published, false = draft/unpublished'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ id, active }) => {
      try {
        const res = await client.request('PUT', 'posts/toggle-active.php', {
          body: { id, active: active ? 1 : 0 },
        })
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'delete_post',
    {
      title: 'Delete Post Permanently',
      description:
        'Permanently delete a post by ID. Requires explicit "posts:delete" scope on the API token (disabled by default for safety). Prefer set_post_status(active=false) unless permanent deletion is intended.',
      inputSchema: {
        id: z.number().int().positive(),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async ({ id }) => {
      try {
        const res = await client.request('DELETE', 'posts/delete.php', { body: { id } })
        return okResult({ deleted: true, id, message: res.message })
      } catch (err) {
        return errResult(err)
      }
    }
  )

  // -------------------------------------------------------------------------
  // 3. Categories / Tags
  // -------------------------------------------------------------------------

  server.registerTool(
    'list_tags',
    {
      title: 'List Categories',
      description:
        'List all categories ordered by sort_order, including display_mode ("list" for standard articles, "works" for masonry portfolio galleries) and post_count.',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => {
      try {
        const res = await client.request('GET', 'tags/index.php', { requireToken: false })
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'create_tag',
    {
      title: 'Create Category',
      description: 'Create a new article list or works masonry category (requires admin token with "tags:write" scope).',
      inputSchema: {
        tag: z.string().min(1).regex(/^[a-zA-Z0-9_-]+$/).describe('URL slug (letters, numbers, hyphens, underscores)'),
        display_name: z.string().min(1).describe('Human-readable category name'),
        display_mode: z.enum(['list', 'works']).optional().default('list'),
        page_style: z.string().optional().default(''),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const res = await client.request('POST', 'tags/create.php', { body: args })
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'update_tag',
    {
      title: 'Update Category',
      description:
        'Update an existing category name, slug, display_mode ("list" | "works", only changeable when empty), or page_style (requires admin token with "tags:write" scope).',
      inputSchema: {
        id: z.number().int().positive(),
        tag: z.string().min(1).regex(/^[a-zA-Z0-9_-]+$/),
        display_name: z.string().min(1),
        display_mode: z.enum(['list', 'works']).optional(),
        page_style: z.string().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async (args) => {
      try {
        const res = await client.request('PUT', 'tags/update.php', { body: args })
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'reorder_tags',
    {
      title: 'Reorder Category Menu',
      description: 'Update the display order of categories in the site main menu by passing their numeric IDs in desired order (requires admin token with "tags:write" scope).',
      inputSchema: {
        ids: z.array(z.number().int().positive()).min(1).describe('Ordered list of category IDs'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ ids }) => {
      try {
        const res = await client.request('POST', 'tags/reorder.php', { body: { ids } })
        return okResult({ reordered: true, ids, message: res.message })
      } catch (err) {
        return errResult(err)
      }
    }
  )

  // -------------------------------------------------------------------------
  // 4. Media Library & Uploads
  // -------------------------------------------------------------------------

  server.registerTool(
    'list_media',
    {
      title: 'List Media Files',
      description: 'List uploaded media library files (requires admin token with "media:read" scope).',
      inputSchema: {
        type: z.enum(['all', 'image', 'video', 'audio']).optional().default('all'),
        limit: z.number().int().min(1).max(200).optional().default(30),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ type, limit }) => {
      try {
        const res = await client.request<{ files: Array<{ type: string }> }>('GET', 'media/index.php')
        const allFiles = Array.isArray(res.data?.files) ? res.data.files : []
        const filtered = type === 'all' ? allFiles : allFiles.filter((f) => f.type === type)
        return okResult({
          total: filtered.length,
          returned: Math.min(filtered.length, limit),
          files: filtered.slice(0, limit),
        })
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'upload_media',
    {
      title: 'Upload Media File',
      description:
        'Upload an image/video/audio file to PeachtreesCMS (requires "media:write" scope). Provide either a local file_path (stdio mode) or base64 + filename. Uploaded images automatically pass through EXIF orientation fix, max-edge resize, and configured watermarking.',
      inputSchema: {
        target: z
          .enum(['media', 'post_cover'])
          .optional()
          .default('media')
          .describe('"media" for inline post media; "post_cover" for big-picture or works cover_media'),
        file_path: z.string().optional().describe('Absolute local path to the file (for local stdio MCP usage)'),
        base64: z.string().optional().describe('Base64-encoded file bytes (alternative to file_path)'),
        filename: z.string().optional().describe('Filename with extension (required when using base64, e.g. "photo.jpg")'),
        mime_type: z.string().optional().describe('Optional MIME type override (inferred from extension if omitted)'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const res = await client.uploadMedia({
          target: args.target,
          filePath: args.file_path,
          base64: args.base64,
          filename: args.filename,
          mimeType: args.mime_type,
        })
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  // -------------------------------------------------------------------------
  // 5. Comments Moderation
  // -------------------------------------------------------------------------

  server.registerTool(
    'list_comments',
    {
      title: 'List Comments',
      description:
        'List comments (for admin moderation across all posts, requires admin token with "comments:read" scope; otherwise provide post_id to read approved public comments).',
      inputSchema: {
        post_id: z.number().int().positive().optional(),
        status: z
          .enum(['pending', 'approved', 'rejected', 'all'])
          .optional()
          .default('all')
          .describe('Comment status filter (pending/rejected/all require admin comments:read scope)'),
        page: z.number().int().min(1).optional().default(1),
        page_size: z.number().int().min(1).max(100).optional().default(20),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ post_id, status, page, page_size }) => {
      try {
        const statusMap: Record<string, number> = {
          all: 0,
          approved: 1,
          rejected: 2,
          pending: 0,
        }
        const res = await client.request<{ comments: Array<{ status: number }>; pagination: unknown }>(
          'GET',
          'comments/index.php',
          {
            requireToken: !post_id || status !== 'approved',
            query: {
              post_id,
              status: statusMap[status],
              page,
              page_size,
              flat: '1',
            },
          }
        )
        if (status === 'pending' && Array.isArray(res.data?.comments)) {
          return okResult({
            ...res.data,
            comments: res.data.comments.filter((c) => Number(c.status) === 0),
          })
        }
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'moderate_comment',
    {
      title: 'Moderate Comment',
      description: 'Approve, reject, or reset a comment to pending (requires admin token with "comments:moderate" scope).',
      inputSchema: {
        id: z.number().int().positive(),
        status: z.enum(['pending', 'approved', 'rejected']),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ id, status }) => {
      try {
        const statusCode = status === 'approved' ? 1 : status === 'rejected' ? 2 : 0
        const res = await client.request('PUT', 'comments/approve.php', {
          body: { id, status: statusCode },
        })
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  // -------------------------------------------------------------------------
  // 6. Site Settings, Themes & Page Styles
  // -------------------------------------------------------------------------

  server.registerTool(
    'get_settings',
    {
      title: 'Get Site Settings & Active Theme',
      description:
        'Retrieve site settings (site_title, site_description, footer_text, default_lang, show_logo, show_rss, show_archives, show_friend_links, nav_links, friend_links, plus max_image_edge and watermark settings when token holds "settings:read") and the currently active theme.',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => {
      try {
        const [optRes, themeRes] = await Promise.all([
          client.request('GET', 'options/index.php', { requireToken: false }),
          client.request('GET', 'themes/active.php', { requireToken: false }),
        ])
        return okResult({
          options: optRes.data,
          active_theme: themeRes.data,
        })
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'update_settings',
    {
      title: 'Update Site Settings',
      description:
        'Update whitelisted site settings (title, description, footer HTML, default language, display toggles, nav links, friend links, image max edge, or text watermark). Only fields explicitly provided are modified. Requires admin token with "settings:write" scope.',
      inputSchema: {
        site_title: z.string().optional().describe('Site title displayed in header and RSS'),
        site_description: z.string().optional().describe('Site meta/RSS description'),
        footer_text: z.string().optional().describe('Footer HTML/text (automatically sanitized)'),
        default_lang: SupportedLangSchema.optional().describe('Site language: zh-CN, en-US, ja-JP, ko-KR, de-DE, fr-FR, es-ES'),
        show_logo: z.boolean().optional().describe('Show theme logo.png in header'),
        show_rss: z.boolean().optional().describe('Show RSS link in footer'),
        show_archives: z.boolean().optional().describe('Show yearly archives widget'),
        show_friend_links: z.boolean().optional().describe('Show friend links widget'),
        comments_enabled: z.boolean().optional().describe('Global comments toggle'),
        nav_links: z
          .array(
            z.object({
              id: z.string().optional(),
              label: z.string().min(1),
              url: z.string().min(1),
              open_new_tab: z.boolean().optional().default(false),
            })
          )
          .optional()
          .describe('Custom navigation menu links appended after categories'),
        friend_links: z
          .array(
            z.object({
              id: z.string().optional(),
              name: z.string().min(1),
              url: z.string().url(),
              description: z.string().optional().default(''),
            })
          )
          .optional()
          .describe('Friend links widget entries'),
        max_image_edge: z.number().int().min(320).max(8192).optional().describe('Max long edge (px) for uploaded images'),
        watermark_type: z.enum(['none', 'text', 'image']).optional().describe('Watermark mode for uploaded images'),
        watermark_text: z.string().optional().describe('Watermark text when watermark_type="text"'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async (args) => {
      try {
        const payload: Record<string, string> = {}
        if (args.site_title !== undefined) payload.site_title = args.site_title
        if (args.site_description !== undefined) payload.site_description = args.site_description
        if (args.footer_text !== undefined) payload.footer_text = sanitizeHtml(args.footer_text)
        if (args.default_lang !== undefined) payload.default_lang = args.default_lang
        if (args.show_logo !== undefined) payload.show_logo = args.show_logo ? '1' : '0'
        if (args.show_rss !== undefined) payload.show_rss = args.show_rss ? '1' : '0'
        if (args.show_archives !== undefined) payload.show_archives = args.show_archives ? '1' : '0'
        if (args.show_friend_links !== undefined) payload.show_friend_links = args.show_friend_links ? '1' : '0'
        if (args.comments_enabled !== undefined) payload.comments_enabled = args.comments_enabled ? '1' : '0'
        if (args.nav_links !== undefined) {
          const normalized = args.nav_links.map((item, idx) => ({
            id: item.id || `nav-${Date.now()}-${idx}`,
            label: item.label.trim(),
            url: item.url.trim(),
            open_new_tab: Boolean(item.open_new_tab),
          }))
          payload.nav_links = JSON.stringify(normalized)
        }
        if (args.friend_links !== undefined) {
          const normalized = args.friend_links.map((item, idx) => ({
            id: item.id || `fl-${Date.now()}-${idx}`,
            name: item.name.trim(),
            url: item.url.trim(),
            description: (item.description || '').trim(),
          }))
          payload.friend_links = JSON.stringify(normalized)
        }
        if (args.max_image_edge !== undefined) payload.max_image_edge = String(args.max_image_edge)
        if (args.watermark_type !== undefined) payload.watermark_type = args.watermark_type
        if (args.watermark_text !== undefined) payload.watermark_text = args.watermark_text.trim()

        if (Object.keys(payload).length === 0) {
          return errResult(new PeachtreesApiError('At least one setting field must be provided', 400, 'VALIDATION_ERROR'))
        }

        const res = await client.request('POST', 'options/update.php', { body: payload })
        return okResult(res.data || { updated_keys: Object.keys(payload) })
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'list_themes',
    {
      title: 'List Installed Themes',
      description: 'List all installed PeachtreesCMS themes and indicate which theme is currently active (requires admin token with "settings:read" scope).',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => {
      try {
        const res = await client.request('GET', 'themes/index.php')
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'set_active_theme',
    {
      title: 'Switch Active Theme',
      description: 'Switch the active frontend theme by slug (call list_themes first to see installed slugs). Requires admin token with "settings:write" scope.',
      inputSchema: {
        slug: z.string().min(1).regex(/^[a-zA-Z0-9_-]+$/).describe('Installed theme directory slug (e.g. "default", "peach-editorial", "tech-enterprise")'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ slug }) => {
      try {
        const res = await client.request('PUT', 'themes/set-active.php', { body: { slug } })
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  server.registerTool(
    'list_page_styles',
    {
      title: 'List Page Styles (Patterns)',
      description: 'List installed page styles (patterns) that can be assigned to posts or categories via page_style (requires admin token with "settings:read" scope).',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => {
      try {
        const res = await client.request('GET', 'styles/index.php')
        return okResult(res.data)
      } catch (err) {
        return errResult(err)
      }
    }
  )

  // -------------------------------------------------------------------------
  // 7. Read-only MCP Resources
  // -------------------------------------------------------------------------

  server.registerResource(
    'site-overview',
    'peachtrees://site/overview',
    {
      title: 'PeachtreesCMS Site Overview',
      description: 'Public site settings and category menu structure (including works masonry categories).',
      mimeType: 'application/json',
    },
    async (uri) => {
      const [optRes, tagRes] = await Promise.all([
        client.request('GET', 'options/index.php', { requireToken: false }),
        client.request('GET', 'tags/index.php', { requireToken: false }),
      ])
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify({ options: optRes.data, tags: tagRes.data }, null, 2),
          },
        ],
      }
    }
  )

  server.registerResource(
    'categories',
    'peachtrees://tags',
    {
      title: 'PeachtreesCMS Categories',
      description: 'Ordered category list with display_mode ("list" | "works") and post counts.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const res = await client.request('GET', 'tags/index.php', { requireToken: false })
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(res.data, null, 2),
          },
        ],
      }
    }
  )

  server.registerResource(
    'themes',
    'peachtrees://themes',
    {
      title: 'PeachtreesCMS Active Theme',
      description: 'Currently active frontend theme metadata and CSS path.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const res = await client.request('GET', 'themes/active.php', { requireToken: false })
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(res.data, null, 2),
          },
        ],
      }
    }
  )

  server.registerResource(
    'post-detail',
    new ResourceTemplate('peachtrees://posts/{identifier}', { list: undefined }),
    {
      title: 'PeachtreesCMS Post Detail',
      description: 'Full post payload (content, cover_media, metadata) by post ID or slug.',
      mimeType: 'application/json',
    },
    async (uri, { identifier }) => {
      const idStr = Array.isArray(identifier) ? identifier[0] : String(identifier)
      const res = await client.request('GET', 'posts/view.php', {
        requireToken: false,
        query: { id: idStr },
      })
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(res.data, null, 2),
          },
        ],
      }
    }
  )

  return server
}
