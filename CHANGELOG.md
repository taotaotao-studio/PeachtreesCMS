# 修改日志

记录 PeachtreesCMS 的关键架构变更、功能迭代与发布说明。最近更新：2026-12-31。

## v1.0.0（2026-12-31）

### 路由方案切换：`HashRouter` → `BrowserRouter` + 服务端 Meta 注入

- **切换原因**：
  - 此前使用 `HashRouter` 时，文章 URL 形如 `/#/post/<slug>`。按 HTTP 规范，`#` 后的片段不会发送给服务器，且 X（Twitter）等社交平台爬虫（`Twitterbot`）及部分搜索引擎爬虫不执行客户端 JavaScript，导致分享文章链接到 X 时间线时无法抓取单篇文章的标题、摘要与封面图预览卡片。
  - 切换为 `BrowserRouter` 后，文章详情页使用标准的无 `#` 路径 `/post/<slug>`，由服务器直接感知具体文章并在首屏 HTML `<head>` 中注入完整的 Open Graph 与 X / Twitter Cards 元数据，兼顾社交分享预览与 SEO。
- **具体改造**：
  - **前端路由与路径**：`pt_frontend/src/main.jsx` 切换为 `BrowserRouter`（并保留对旧 `/#/post/...`、`'/#/admin/...'` 书签链接的自动无刷新跳转兼容）；`vite.config.js` 默认 `base` 调整为 `'/'`（子目录部署可通过 `VITE_BASE_PATH` 指定）；`api.js` 改为基于站点根路径推导 `pt_api/`；`sanitizeHtml.js` 与 `TiptapEditor` 统一将正文中的相对媒体路径（`content/uploads/...`）规范化为站点根路径，避免嵌套路由下资源 404。
  - **站内链接清理**：同步更新 `admin.html`、`CategoryNav`、`PostList`、`Comments`、`pt_api/rss.php`、`pt_api/data/export.php` 与 `pt_api/install.php`，去除历史 `/#/` 前缀；文章详情页动态同步浏览器 `document.title`。
  - **服务端入口 `pt_api/render.php`**：新增无会话（`PT_NO_SESSION`）服务端 HTML 渲染入口，为 `/post/<id|slug>` 与首页自动注入 `<title>`、`<meta name="description">`、`<link rel="canonical">`、`og:*`、`article:*` 与 `twitter:*`（有图自动使用 `summary_large_image`，按“封面图 → 正文首图 → 站点默认封面图”优先级选取并自动跳过 `.mp4`/`.svg`，无图回退 `summary`）。
  - **Web 服务器与容器配置**：更新根目录 `.htaccess`、`docs/nginx.local-dev.conf`、`docs/nginx.backend-separate.conf.example` 与 `docker/Dockerfile`（开启 `AllowOverride All`），将 `/` 及非静态文件路由交由 `pt_api/render.php` 处理，静态资源继续直出。

### 站点设置增强（社交分享与访问统计）

- **社交分享与 SEO 设置**：系统设置新增「社交分享与 SEO（X / Open Graph）」卡片，支持配置：
  - `site_description`（站点简介，用于首页摘要、默认分享描述及 RSS）
  - `site_url`（站点固定公网域名，可选，反向代理/CDN 环境下建议填写）
  - `twitter_site`（X / Twitter 账号，如 `@yourhandle`，输出 `twitter:site`）
  - `default_og_image`（默认分享封面图，支持直接填写路径/外链或从媒体库选择并预览）
- **Google / 百度访问统计**：系统设置新增「访问统计代码（Google / 百度）」卡片：
  - 支持直接填写 GA4 衡量 ID（如 `G-XXXXXXXXXX`）或百度统计 32 位站点 ID，也支持直接粘贴官方完整 `<script>` 代码片段；
  - 仅由会话管理员配置（禁止 API Token 修改，也不通过公开 options 接口暴露），服务端仅注入公开前台页面（绝不注入 `/admin/*`），并在 `ThemeContext` 中自动上报 SPA 路由切换 PV（`gtag` / `_hmt`）。
- **多语言同步**：7 国语言包（`zh-CN` / `en-US` / `ja-JP` / `ko-KR` / `de-DE` / `fr-FR` / `es-ES`）全部补齐新增设置项翻译（统一 418 个 key）。

### v1.0.0 发布与自动更新校验

- 版本号正式升级至 `1.0.0`（`pt_api/config.php` 的 `PT_VERSION` 与前后端 `package.json` 保持一致）。
- 加固后端自动检查与在线更新（`pt_api/update/check.php` & `apply.php`）：
  - `currentInstalledVersion()` 取代码常量 `PT_VERSION` 与数据库 `pt_options.pt_version` 的较高值，避免手动覆盖升级或 Docker 拉取新镜像后被旧库版本号误报可更新；
  - 检查更新同步校验 `release.zip` 与 `release.zip.sha256` 均存在才标记 `update_available`，并补充 GitHub API 403/429 限流提示与可选 `GITHUB_TOKEN` 支持；
  - `scripts/package.js` 校验清单补充 `admin.html` 与 `pt_api/render.php`，并在本地打包时同步生成 `release.zip.sha256`。

---

## 上传目录权限与本地环境（2026-12-28）

- **问题**：`/var/www/html/content/uploads` 归属与权限不符合 PHP-FPM 运行用户（`www-data`），导致作品类图片上传失败（500）；同时上传较大图片触发 413。
- **根因**：
  - 后端 `pt_api/uploads/_helpers.php` 原先使用 `mkdir($dir, 0755, true)` 创建 `YYYY/MM` 子目录，父目录无 setgid 时同组运行用户无写权限。
  - Nginx 默认 `client_max_body_size 1m` 与 PHP 默认上传大小限制偏小。
- **修复**：
  - 后端创建上传目录与水印目录统一使用 `0775`（移除此前 `upload-watermark.php` 的 `0777` 与脚本末尾覆盖性的 `chmod a+rwx`）。
  - 新增 `docs/nginx.local-dev.conf`：`client_max_body_size 50m`，静态入口回退改为 `/index.html`，禁止访问隐藏文件及 `sessions` / `rate_limits` 目录。
  - 新增 `scripts/setup-local-nginx.sh`：自动读取 `${SUDO_USER:-www-data}` 作为属主，统一对 `content/uploads` 与 `content/watermark` 设置 `chown` + `2775`（文件 `664`），同步调整 `php.ini`（`upload_max_filesize=32M`、`post_max_size=40M`）并重载 nginx / PHP-FPM。

## 功能改进

- **拖拽上传**：
  - 后台文章编辑页 `PostEdit.jsx` 在作品（works）模式下，媒体框改为 `.pt-dropzone` 拖拽区，支持点击选择与拖拽上传，保留“从媒体库选择”入口。
  - `TiptapEditor/index.jsx` 媒体弹窗改为拖拽上传区，并清理旧版未使用的上传 ref 与处理函数。
  - `admin.css` 新增 `.pt-dropzone` 样式，配色统一适配后台暖灰极简编辑风主题变量（`--admin-accent` / `--admin-accent-soft`）。
- **图片长边限制**：
  - 媒体库新增“上传图片长边最大宽度”设置，默认 `2560` 像素（范围 `320~8192`），保存于 `pt_options.max_image_edge`。
  - 后端在 `storeUploadedFiles()` 中统一生效，仅处理 `jpeg/png/webp`（GIF 跳过以保留动图），并更新落库文件大小。
- **语言切换**：
  - 删除 `Layout.jsx` 侧栏底部语言下拉框，仅保留系统设置中的“默认语言”。
  - `LanguageContext.jsx` 移除 localStorage 与浏览器语言探测覆盖逻辑，完全读取 `siteOptions.default_lang`；请求语言包加 `cache: 'no-cache'`，并清理旧的 `pt_language` 本地存储。
  - 7 个语言包（`zh-CN` / `en-US` / `ja-JP` / `ko-KR` / `de-DE` / `fr-FR` / `es-ES`）统一补齐 373 个 key；`zh-CN` 清理残留英文括注。

## 图片水印与单遍处理管线（2026-12-29）

- **后台设置与路径统一**：
  - 媒体库新增水印设置卡片，可选“无 / 文字 / 图片”：
    - 文字水印：保存于 `pt_options.watermark_text`。
    - 图片水印：新增管理员接口 `pt_api/options/upload-watermark.php`（仅接受 PNG，校验 `finfo` MIME 与 GD 可解码，保存至 `WATERMARK_DIR/watermark.png`，默认 `content/watermark/watermark.png`）。
  - `pt_api/config.php` 新增 `WATERMARK_DIR` 与 `WATERMARK_REL_PREFIX` 常量，`watermarkImageAbsolutePath()` 优先按 `WATERMARK_DIR` / `CONTENT_DIR` 解析并保留目录穿越防护；`pt_api/update/apply.php` 升级跳过列表加入 `content/watermark`；前端 `constants.js` 的 `STATIC_SUBDIRS` 加入 `watermark`。
- **水印规格**：
  - 旋转 `-30°`（GD 逆时针 `30°`），叠加在图片右下角、距右边与下边各 `300px`；水印过大时按主图短边 45% 等比缩小，旋转后超界或小图做边界回退。
  - 文字水印为 60% 不透明白字 + 8 向 35% 不透明深色描边；字号按主图短边 × `0.02` 计算并限制在 `18~60px`。
  - 字体按内容自动分流：含中日韩字符优先 `NotoSerifCJK`（回退 Linux 衬线体及 Windows 宋体/微软雅黑）；纯西文优先 `Times New Roman` / `LiberationSerif`（回退 Windows `times.ttf` / `georgia.ttf`）。
  - 仅处理 `jpeg/png/webp`，GIF 跳过。
- **单遍处理与性能/画质优化**：
  - 将原先“缩放落盘 + 水印再解码再落盘”重构为单遍管线 `processUploadedImage()`：**解码一次 → EXIF 方向矫正 → 长边缩放 → 水印合成 → 编码写回一次**，消除 JPEG 二次有损压缩、减半峰值内存，并在批量上传时仅查询一次 `pt_options` 水印配置。
  - 水印合成由逐像素 PHP 循环改为 GD 原生 C 层 `imagealphablending(..., true)` + `imagecopy()`，并兼容 8 位调色板 PNG（`imagepalettetotruecolor`）与 WebP 透明通道。
- **竖图旋转与文字裁切修复**：
  - 手写 `jpegExifOrientation()` 解析 JPEG APP1/TIFF `0x0112`，通过 `applyImageOrientation()` 矫正像素方向（并修复 `case 5/7` 中重复 `imagedestroy` 的问题）。
  - `buildTextWatermarkLayer()` 按 `imagettfbbox` 最小/最大 Y 计算高度，绘制白色主体前开启 alpha 混合，解决文字裁切与边缘毛边。

## 问题修复

- **大片文章（big-picture）详情页不显示文章标题**：
  - `PostDetail/index.jsx` 原先用 `{!isBigPicture && <h1 className="article-title">{post.title}</h1>}` 显式跳过了大片文章的标题，导致封面下方只有日期与正文。
  - 改为 `{post.title && <h1 className="article-title">{post.title}</h1>}`，大片文章正常显示标题，普通文章与作品文章保持不变。
- **媒体库水印关闭无法保存 & PNG 预览 404**：
  - 修复 `Media.jsx` 选择“无（关闭水印）”时保存按钮被隐藏导致无法保存关闭的问题。
  - 修复图片水印预览错误调用 `uploadUrl()`（拼出 `content/uploads/content/watermark/watermark.png` 导致 404）的问题，改为 `publicUrl()` 并增加深色预览底框便于查看白色透明水印。
- **Tiptap 报错** `Uncaught TypeError: can't access property "cached", t is null`：
  - `TiptapEditor` 与 `TiptapSimpleEditor` 的 `useEditor` 增加 `immediatelyRender: false`；effect 增加 `if (!editor || editor.isDestroyed) return` 守卫。
  - 将 `TiptapEditor` 中的 `modalFiles = useMemo(...)` 移至 `if (!editor) return null` 之前，避免 Hook 数量不一致（React #310）。
- **语言包仍显示英文**：通过 `cache: 'no-cache'`、清理旧 `pt_language` 本地存储及全新构建产物 hash 解决。

## 涉及文件

- 后端：`pt_api/config.php`、`pt_api/uploads/_helpers.php`、`pt_api/options/upload-watermark.php`、`pt_api/update/apply.php`
- 前端：`pt_frontend/src/constants.js`、`pt_frontend/src/pages/admin/PostEdit.jsx`、`pt_frontend/src/pages/admin/Media.jsx`、`pt_frontend/src/pages/admin/Layout.jsx`、`pt_frontend/src/components/TiptapEditor/index.jsx`、`pt_frontend/src/components/TiptapSimpleEditor/index.jsx`、`pt_frontend/src/contexts/LanguageContext.jsx`、`pt_frontend/src/services/api.js`、`pt_frontend/src/admin.css`
- 语言包：`pt_frontend/public/languages/*.json`（7 个语言）
- 本地环境：`docs/nginx.local-dev.conf`、`scripts/setup-local-nginx.sh`

## 注意事项

- 调试过程中测试脚本曾覆盖 `watermark_text`，如果后台“文字水印”内容为空，需在媒体库中重新填写并保存。
- 本地部署需重新执行 `vite build`，并将 `dist` 与 `pt_api` 同步到 `/var/www/html`；部署文件权限应为 `644`（目录 `755`，可写内容目录 `2775`），避免 nginx 返回 403。

## 作品列表与媒体库修复（2026-12-29）

- **作品列表显示为 2 列**：CSS `column-count: 3` 在懒加载图片高度变化后出现列平衡异常（4 张卡片只排了 2 列）。`Home/index.jsx` 改为按视口宽度（>900 三列 / ≤900 两列 / ≤560 单列）将作品分配到 `.works-masonry-col` 列容器；4 个主题的 `style.css` 追加 flex 列布局覆盖原多列规则，确保桌面端稳定显示 3 列。
- **作品卡片数量角标**：4 个主题的 `.work-card-count` 背景透明度由约 0.65~0.72 调整为 0.2。
- **媒体库卡片**：移除卡片上的文件路径（`filePath` / `file.path`）展示，大小与修改时间改为上下两行排布；查看/删除按钮容器改为不换行并等宽收缩，保持同一行。
- **后台按钮 hover 颜色异常**：`admin.css` 中针对 outline 按钮的 `background-color: #fff` 覆盖了 Bootstrap 的 hover 背景，导致 hover 时白底白字；补充 `:hover` / `:focus-visible` / `:active` 规则（primary 深色底白字、danger 红底白字、secondary 浅灰底深字）。
