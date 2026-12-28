# 修改日志

记录 PeachtreesCMS 在本地测试环境中排查与迭代的关键修改。最近更新：2026-12-29（对应提交 `bf877ec`）。

## 上传目录权限与本地环境（2026-12-28）

- **问题**：`/var/www/html/content/uploads` 目录为 `nobody:nogroup 755`，除特定用户外无法写入，导致作品类图片上传失败。
- **根因**：后端 `pt_api/uploads/_helpers.php` 的 `storeUploadedFiles()` 使用 `mkdir($dir, 0755, true)` 创建月份子目录，父目录无 setgid 时新目录归属与权限不符合预期；同时 PHP-FPM 实际运行用户为 `www-data`，对 `lintao:nogroup` 的目录无写权限。
- **修复**：
  - `content/uploads` 目录树放宽为 `777`，文件 `644`；后端 `mkdir` 权限改为 `0775`。
  - `scripts/setup-local-nginx.sh` 改为 `chown -R lintao:www-data`、递归 `chmod 2775` 子目录。
  - 新增 `docs/nginx.local-dev.conf`：`client_max_body_size 50m`，禁止访问隐藏文件、session、rate_limits 等目录。
  - 新增 `scripts/setup-local-nginx.sh`：备份并更新 nginx 配置，调整 php.ini（`upload_max_filesize=32M`、`post_max_size=40M`），修复上传目录权限，reload nginx 并重启 PHP-FPM。
- **说明**：此前出现的 413 错误源于 nginx 默认 `client_max_body_size 1m` 与 PHP 默认上传限制，与目录权限无关，已通过上述配置一并解决。

## 功能改进

- **拖拽上传**：
  - 后台文章编辑页 `PostEdit.jsx` 在作品（works）模式下，媒体框改为 `.pt-dropzone` 拖拽区，支持点击选择与拖拽上传，保留“从媒体库选择”入口。
  - `TiptapEditor/index.jsx` 图片弹窗中的“上传媒体”按钮改为拖拽上传区。
  - `admin.css` 新增 `.pt-dropzone` 样式。
- **图片长边限制**：
  - 媒体库新增“上传图片长边最大宽度”设置，默认 2560 像素，保存于 `pt_options.max_image_edge`。
  - 后端新增 `uploadMaxImageEdge()` 与 `resizeUploadedImageIfNeeded()`，通过 GD 对 jpeg/png/webp 等比缩放（GIF 跳过），并更新落库文件大小；所有上传端点经 `storeUploadedFiles()` 统一生效。
- **语言切换**：
  - 删除 `Layout.jsx` 侧栏底部语言下拉框，仅保留系统设置中的“默认语言”。
  - `LanguageContext.jsx` 移除 localStorage 与浏览器语言探测覆盖逻辑，只读取 `siteOptions.default_lang`；请求语言包加 `cache: 'no-cache'`，并清除旧的 `pt_language` 本地存储。
  - 7 个语言包（zh-CN / en-US / ja-JP / ko-KR / de-DE / fr-FR / es-ES）统一补齐 373 个 key，包含拖拽上传与水印相关文案；zh-CN 清理残留英文括注，实现纯简体中文显示。

## 图片水印（2026-12-29）

- **后台设置**：媒体库新增水印设置卡片，可选“无 / 文字 / 图片”：
  - 文字水印：自定义文字，保存于 `pt_options.watermark_text`。
  - 图片水印：上传 PNG，保存于 `pt_options.watermark_image`；新增管理员接口 `pt_api/options/upload-watermark.php`（仅接受 PNG，校验文件类型与 GD 可解码，固定保存到 `content/watermark/watermark.png`）。
- **水印规格**：
  - 旋转 -30°，叠加在图片右下角，距右边与下边各 300px；水印过大时自动等比缩小，小图做边界回退。
  - 文字水印为半透明白字加 8 向深色描边，不透明度约 60%（GD 逐像素 alpha 合成实现）。
  - 字体采用 Times New Roman 风格衬线体：`LiberationSerif-Regular.ttf` → `NotoSerifCJK-Regular.ttc` → `FreeSerif.ttf` 依次回退。
  - 字号按图片短边 × 0.02 计算，限制在 18~60px（相比最初版本缩小一半）。
  - 仅处理 jpeg/png/webp，GIF 跳过。
- **竖图旋转修复**：
  - 手机照片携带 EXIF Orientation，GD 不识别且重写后剥离 EXIF，导致竖图变横图。环境无 exif 扩展，新增手写 `jpegExifOrientation()` 解析 APP1/TIFF 0x0112，并在缩放、加 watermark 前通过 `applyImageOrientation()` 旋转/翻转像素。
- **水印文字裁切修复**：
  - 修正 `buildTextWatermarkLayer()` 中用 bbox 计算文字高度的方式（由 `bbox[3]-bbox[1]` 改为最大/最小 Y 值），并在旋转后超出画布时执行等比缩小，解决文字显示不全。

## 问题修复

- **Tiptap 报错** `Uncaught TypeError: can't access property "cached", t is null`：
  - 根因：Tiptap v3 + React 18 StrictMode，`useEditor` 默认同步渲染，effect 双调用导致实例被销毁后仍执行 `getHTML()`。
  - 修复：`TiptapEditor` 与 `TiptapSimpleEditor` 的 `useEditor` 增加 `immediatelyRender: false`；effect 中增加 `if (!editor || editor.isDestroyed) return` 守卫。
  - 连带修复：将 `TiptapEditor` 中的 `modalFiles = useMemo(...)` 移至 `if (!editor) return null` 之前，避免 Hook 数量不一致（React #310）。
- **作品类上传 500**：由 `www-data` 对上传目录无写权限引起，随权限与脚本修复解决，端到端验证 3000×1500 JPEG 上传后落盘 2560×1280。
- **语言包仍显示英文**：系浏览器缓存旧版前端资源与旧 localStorage 偏好导致，已通过禁用缓存与全新构建产物 hash 解决。

## 涉及文件

- 后端：`pt_api/uploads/_helpers.php`、`pt_api/options/upload-watermark.php`
- 前端：`pt_frontend/src/pages/admin/PostEdit.jsx`、`pt_frontend/src/pages/admin/Media.jsx`、`pt_frontend/src/pages/admin/Layout.jsx`、`pt_frontend/src/components/TiptapEditor/index.jsx`、`pt_frontend/src/components/TiptapSimpleEditor/index.jsx`、`pt_frontend/src/contexts/LanguageContext.jsx`、`pt_frontend/src/services/api.js`、`pt_frontend/src/admin.css`
- 语言包：`pt_frontend/public/languages/*.json`（7 个语言）
- 本地环境：`docs/nginx.local-dev.conf`、`scripts/setup-local-nginx.sh`

## 注意事项

- 调试过程中测试脚本曾覆盖 `watermark_text`，如果后台“文字水印”内容为空，需在媒体库中重新填写并保存。
- 本地部署需重新执行 `vite build`，并将 `dist` 与 `pt_api` 同步到 `/var/www/html`；部署文件权限应为 `644`（目录 `755`），避免 nginx 返回 403。
