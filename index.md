---
title: PeachtreesCMS Documentation
layout: default
---

**Overview** · [Installation](installation) · [Deployment](deployment) · [GitHub Releases](https://github.com/taotaotao-studio/PeachtreesCMS/releases)

---

# PeachtreesCMS

A lightweight, open-source content management system built with **React 19 + PHP 8.1+**. Designed for personal blogs, creative portfolios, and micro-publishing — ships as a pre-built release archive with zero server-side Node.js required.

## Highlights

- **Single-Entry SPA with Clean URLs** — React 19 + `BrowserRouter` (`/post/<slug>`), with admin styles lazily loaded and isolated to `/admin/*`.
- **Rich Social Sharing Cards (X / Open Graph)** — Server-side HTML injection via `pt_api/render.php` automatically outputs `<title>`, `<meta name="description">`, `<link rel="canonical">`, Open Graph (`og:*`), and X / Twitter Cards (`summary_large_image` / `summary`) so link previews work natively on X, Telegram, Discord, and search engines.
- **Four Post Formats** — Standard articles (`normal`), full-bleed hero cover articles (`big-picture`), untitled micro-posts (`tweet`), and masonry portfolio galleries (`works`).
- **Unified `content/` Directory** — User uploads, custom PNG watermarks, themes, and page styles live under `content/` (similar to WordPress `wp-content`), cleanly separated from upgradeable application code.
- **7 Built-In Languages** — English, 简体中文, 日本語, 한국어, Deutsch, Français, Español.
- **SEO & Analytics Settings** — Configure site description, canonical URL, default OG share image, X handle (`twitter:site`), and Google Analytics (GA4) / Baidu Tongji codes (public pages only, with automatic SPA route-change tracking).
- **Single-Pass Media Pipeline** — Drag-and-drop uploads with automatic EXIF orientation fix, configurable max long-edge resizing, and optional text or PNG watermarking.
- **WordPress WXR Import/Export & RSS 2.0** — Migrate categories, posts, and comments with one click, plus built-in RSS feed generation.
- **Comment Moderation & Whitelist** — CAPTCHA protection, approval workflow, trusted auto-approve emails, and blocklists.
- **One-Click Self-Updater** — Verifies `release.zip` + SHA-256 checksums directly from GitHub Releases while preserving `content/` and `pt_api/.env`.
- **Optional MCP Server (`pt_mcp`)** — Streamable HTTP Model Context Protocol server with scoped Personal Access Tokens (`Authorization: Bearer`) for AI-assisted publishing.

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, React Router 7 (`BrowserRouter`), Vite 8 (Rolldown), Bootstrap 5 (admin-only), TipTap, Swiper |
| Backend | PHP 8.1+ (PDO), MySQL 5.7+ / MariaDB 10.5+, Session Auth + Scoped API Tokens |
| Deployment | Nginx / Apache + PHP-FPM, or official Docker image (`php:8.2-apache`) |

## Directory Structure

### Repository Layout

```text
PeachtreesCMS/
├── pt_api/                  # PHP RESTful API & server-side renderer (render.php)
├── pt_frontend/             # React + Vite frontend source
├── pt_mcp/                  # Optional Streamable HTTP MCP server
├── docker/                  # Official Dockerfile & docker-compose.yml
├── docs/                    # Architecture, Nginx examples & deployment guides
└── scripts/                 # Release packager (package.js) & local Nginx setup
```

### Deployed Runtime Layout

```text
/var/www/html/               # Web root
├── index.html               # Single-entry SPA HTML
├── admin.html               # Legacy admin redirect helper
├── assets/                  # Compiled JS/CSS bundles
├── languages/               # 7 frontend i18n JSON packs
├── imgs/                    # Built-in static images
├── content/                 # ★ User-mutable data (preserved across upgrades)
│   ├── uploads/             # Uploaded images & videos
│   ├── watermark/           # Custom PNG watermark
│   ├── themes/              # Theme packages
│   └── patterns/            # Page style patterns
├── .htaccess                # Apache security & BrowserRouter rewrite rules
└── pt_api/                  # PHP backend
    ├── render.php           # Server-side OG/Twitter meta & analytics injector
    ├── rss.php              # RSS 2.0 feed
    ├── config.php           # Core config & path resolution
    └── ...
```

## Next Steps

- Ready to install? Continue to the [Installation Guide](installation).
- Configuring Nginx, Apache, Docker, or a subdirectory? See the [Deployment Guide](deployment).
