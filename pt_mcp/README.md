# PeachtreesCMS MCP Server (`pt_mcp`)

面向 AI Agent 的薄 MCP（Model Context Protocol）服务端，将 `pt_api` 封装为标准的 MCP **Tools** 与 **Resources**，支持 **stdio**（本地 Agent 直连）与 **Streamable HTTP**（远程无状态接入）两种传输模式。

## 安全设计

- **最小权限令牌**：在 PeachtreesCMS 后台「系统设置 → API 令牌（MCP / Agent 接入）」生成带 Scope 的 Bearer Token（仅存 SHA-256 哈希）。
- **高危接口自动隔离**：系统升级、用户管理、站点配置、插件管理、导入导出与令牌管理均自动拒绝 API Token（`403 TOKEN_NOT_ALLOWED`）。
- **默认发草稿**：`create_post` 默认 `active = false`，写完文章先保存为草稿供人工审校，显式传 `active = true` 或调用 `set_post_status` 才发布；`delete_post` 需要令牌显式勾选 `posts:delete` 权限。
- **Markdown 自动净化**：默认接收 Markdown 正文并转换为经过安全净化的 HTML，防止注入危险标签或事件属性。

## 构建

需要 Node.js >= 20：

```bash
cd pt_mcp
pnpm install
pnpm build
```

## 客户端接入配置

### 1. stdio 模式（推荐，适用于 Antigravity / Claude Desktop / Cursor）

在 MCP 客户端配置中加入：

```json
{
  "mcpServers": {
    "peachtrees": {
      "command": "node",
      "args": ["D:/PeachtreesCMS/pt_mcp/dist/index.js"],
      "env": {
        "PEACHTREES_API_URL": "http://localhost/PeachtreesCMS/pt_api",
        "PEACHTREES_API_TOKEN": "pt_your_token_here"
      }
    }
  }
}
```

### 2. Streamable HTTP 模式（无状态远程服务）

```bash
cp .env.example .env
# 编辑 .env 填入 PEACHTREES_API_URL 与 PEACHTREES_API_TOKEN
node dist/index.js --http
# 默认监听 http://127.0.0.1:3100/mcp（健康检查 GET /health）
```

## 暴露能力一览

### Tools（21 个）

| 工具名 | 所需 Scope | 说明 |
|---|---|---|
| `check_auth` | 任意有效令牌 | 校验令牌身份、角色与已授予的 Scope |
| `get_site_info` | 公开 | 获取站点基本信息与全部分类（含 `display_mode`） |
| `list_posts` | 读草稿需 `posts:read` | 按分类（含 `__uncategorized__`）、类型、状态、年份、关键词查询文章 |
| `get_post` | 读草稿需 `posts:read` | 按 ID 或 Slug 获取单篇文章完整内容 |
| `create_post` | `posts:write` | 创建文章（支持 `normal` / `big-picture` / `tweet` / `works`，默认草稿 + Markdown） |
| `update_post` | `posts:write` | 局部 Patch 更新文章，未传字段保持原值 |
| `set_post_status` | `posts:write` | 幂等发布（`active=true`）或下架为草稿（`active=false`） |
| `delete_post` | `posts:delete` | 永久删除文章（破坏性操作，默认不授权） |
| `list_tags` | 公开 | 获取按菜单顺序排列的分类列表 |
| `create_tag` | `tags:write`（管理员） | 新建文章列表分类或作品瀑布流分类 |
| `update_tag` | `tags:write`（管理员） | 修改分类名称、Slug、展示模式或页面风格 |
| `reorder_tags` | `tags:write`（管理员） | 调整主导航分类菜单顺序 |
| `list_media` | `media:read`（管理员） | 列出媒体库文件（支持按类型筛选与数量限制） |
| `upload_media` | `media:write` | 上传本地路径或 Base64 文件（自动走 EXIF 矫正、长边限宽与水印管线） |
| `list_comments` | 审核态需 `comments:read` | 查询文章评论或后台待审评论 |
| `moderate_comment` | `comments:moderate`（管理员） | 审核通过 / 拒绝 / 重置评论状态 |
| `get_settings` | `settings:read`（扩展项） | 读取站点设置（标题、语言、页脚、导航/友链、图片限宽/水印）与当前主题 |
| `update_settings` | `settings:write`（管理员） | 局部修改白名单站点设置（禁止修改内部密钥与插件开关） |
| `list_themes` | `settings:read`（管理员） | 列出全部已安装主题及当前激活项 |
| `set_active_theme` | `settings:write`（管理员） | 按主题 Slug 切换前台激活主题 |
| `list_page_styles` | `settings:read`（管理员） | 列出可用的页面风格（Pattern） |

### Resources（4 个）

- `peachtrees://site/overview`：站点公开配置与分类结构概览
- `peachtrees://tags`：分类菜单列表
- `peachtrees://themes`：当前激活主题元数据
- `peachtrees://posts/{identifier}`：按 ID 或 Slug 读取单篇文章 JSON
