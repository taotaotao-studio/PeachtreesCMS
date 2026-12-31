# PeachtreesCMS

A lightweight, open-source content management system built with a decoupled React frontend and PHP backend — ready out of the box, easy to deploy, and designed for personal blogs, portfolios, and micro-publishing.

> 📖 Documentation: [https://taotaotao-studio.github.io/PeachtreesCMS/](https://taotaotao-studio.github.io/PeachtreesCMS/)

## Tech Stack

### Backend
- PHP 8.1+ (PDO)
- MySQL 5.7+ / 8.0+ / MariaDB 10.5+
- RESTful JSON API + Server-side HTML meta/analytics renderer (`pt_api/render.php`)
- Session authentication (PHP Session + fail-closed DB validation) and scoped Personal Access Tokens (`Authorization: Bearer`) for MCP / Agent clients

### Frontend
- Vite 8.x (Rolldown)
- React 19.x
- React Router 7.x (`BrowserRouter` with clean `/post/:slug` URLs)
- Bootstrap 5.x & Bootstrap Icons (lazy-loaded and isolated to `/admin/*`)
- Axios
- TipTap (Rich-text editor)
- Swiper (Hero cover carousel)

## Requirements

- PHP >= 8.1
  - Required extensions: `pdo`, `pdo_mysql`, `fileinfo`, `gd` (captcha, image resizing & watermarking)
  - Optional extensions: `zip` (`ZipArchive`) & `curl` (for one-click in-app updates)
- MySQL >= 5.7 or MariaDB >= 10.5
- Nginx or Apache (includes `.htaccess` security & rewrite rules)

## Key Features

- **Ready to Deploy, Zero Server-Side Node Build**: Pre-built `release.zip` archives ship with compiled frontend assets — unzip and upload to run.
- **Clean URLs & Social Sharing Cards (X / Open Graph)**: Uses `BrowserRouter` (`/post/<slug>`) paired with server-side rendering in `pt_api/render.php` so X (`Twitterbot`), Telegram, Discord, and search engines automatically get rich title, excerpt, and `summary_large_image` cover previews.
- **Multiple Post Formats**: Supports standard articles (`normal`), full-bleed hero articles (`big-picture`), untitled micro-posts (`tweet`), and masonry portfolio galleries (`works`).
- **Built-In Multilingual Support**: 7 languages out of the box — **English, 简体中文, 日本語, 한국어, Deutsch, Français, Español**.
- **SEO & Analytics Settings**: Configure site description, canonical site URL, default OG share image, X/Twitter handle (`twitter:site`), and Google Analytics (GA4) / Baidu Tongji tracking codes (public pages only, with automatic SPA route-change tracking).
- **Media Processing Pipeline**: Drag-and-drop uploads with EXIF orientation correction, configurable max long-edge resizing, and optional text or PNG watermarking.
- **WordPress WXR Import & Export**: One-click XML import/export for categories, posts, and comments.
- **Built-In RSS Feed & Comment Moderation**: Auto-generated RSS 2.0 feed, CAPTCHA-protected comments, and trusted/blocked commenter whitelist.
- **One-Click Self-Updater**: Pulls verified `release.zip` + SHA-256 checksums directly from GitHub Releases while preserving `content/` user data and local configuration.
- **MCP Server Integration (`pt_mcp`)**: Optional Streamable HTTP MCP server for AI/agent-assisted publishing via scoped API tokens.

---

## Installation & Deployment

You do **not** need Node.js or pnpm on your production server to deploy a standard root-domain site.

### 1. Download & Upload
Download `release.zip` from [GitHub Releases](https://github.com/taotaotao-studio/PeachtreesCMS/releases) and extract it into your web root (e.g. `/var/www/html/`).

> **Subdirectory deployments** (e.g. `https://example.com/blog/`): Under `BrowserRouter`, build the frontend with `VITE_BASE_PATH=/blog/ pnpm --dir pt_frontend build` so asset paths and router basename match your subdirectory.

Standard extracted directory structure:
```text
/var/www/html/                    # Web root
├── index.html                    # SPA entry
├── admin.html                    # Legacy admin redirect helper
├── assets/                       # Compiled JS/CSS assets
├── imgs/                         # Built-in static images
├── languages/                    # Frontend i18n packs (.json)
├── content/                      # ★ User-mutable content (like WordPress wp-content)
│   ├── uploads/                  # Uploaded media
│   ├── watermark/                # Custom PNG watermark
│   ├── themes/                   # Theme packages
│   └── patterns/                 # Page style patterns
├── .htaccess                     # Apache security & BrowserRouter rewrite rules
└── pt_api/                       # PHP backend
    ├── install.php               # Web installer wizard
    ├── render.php                # Server-side OG/Twitter meta & analytics injector
    ├── .env.example              # Environment template (supports CONTENT_DIR overrides)
    └── ...
```

### 2. Run the Installer
Visit `https://your-domain.com/pt_api/install.php` in your browser:
- **Environment Check**: Verifies PHP version, required extensions (`pdo_mysql`, `fileinfo`, `gd`), and write permissions on `pt_api/` and `content/`.
- **Database & Admin Setup**: Initializes tables, creates your administrator account, and writes `pt_api/.env`.
- **Post-Install Cleanup**: Delete **`pt_api/install.php`** and **`pt_api/data-init.sql`** once installation finishes.

### 3. Nginx Configuration (Routing + Security)
If you use Nginx (`.htaccess` only applies to Apache with `AllowOverride All`), include both the **security blocks** and the **`BrowserRouter` + `render.php` routing rules** in your `server {}` block (see [docs/nginx.local-dev.conf](docs/nginx.local-dev.conf) and [docs/nginx.backend-separate.conf.example](docs/nginx.backend-separate.conf.example) for complete examples):

```nginx
# 1. Block dotfiles (.env, .installed, .git), while allowing ACME challenges
location ~ /\.(?!well-known) {
    deny all;
    return 404;
    log_not_found off;
    access_log off;
}

# 2. Block runtime session/rate-limit directories (CRITICAL — sessions hold captcha state)
location ~ ^/.*?pt_api/(sessions|rate_limits)(/|$) {
    deny all;
    return 404;
    log_not_found off;
    access_log off;
}

# 3. BrowserRouter + server-side X/OG meta & analytics injection
location = / {
    rewrite ^ /pt_api/render.php last;
}

location / {
    try_files $uri /pt_api/render.php?$query_string;
}
```

> 💡 **Hardening Tip**: Set `SESSION_DIR` in `pt_api/.env` to a directory **outside** the web root (e.g. `SESSION_DIR=/var/www/php/sessions`) so session files can never be served over HTTP even if web-server rules are misconfigured.

---

## Docker Deployment

Official multi-arch container images (`php:8.2-apache` + prebuilt frontend, `amd64`/`arm64`) are provided:

```bash
cd docker
docker compose up -d
# Open http://localhost:8080/pt_api/install.php to complete setup
```

- **Persistent Volumes**: `content_data` (user content) + `db_data` (MySQL 8.0). Upgrades only require `docker compose pull && docker compose up -d`.
- **First-Start Bootstrap**: Automatically generates `pt_api/.env` from compose environment variables and stores PHP sessions outside the web root.
- **Automated Image Builds**: Pushing a `v*` tag triggers GitHub Actions to publish multi-arch images to Docker Hub (`taotaotao-studio/peachtrees-cms`).

See [docker/docker-compose.yml](docker/docker-compose.yml) and [docker/Dockerfile](docker/Dockerfile) for details.

---

## Upgrading

All deployment methods follow the same principle: **replace application code, keep `content/` and `pt_api/.env`**.

### Option 1: In-App One-Click Update (Recommended)
Go to **Admin → Settings → System Update** and click **Check for Updates**. When a new release is detected, click **Install Update**. The backend downloads `release.zip` and `release.zip.sha256` from GitHub Releases, verifies the SHA-256 checksum and archive integrity, and updates application files while never touching `content/uploads`, `content/watermark`, `pt_api/.env`, `pt_api/.installed`, or `pt_api/sessions`.

> Defaults to `taotaotao-studio/PeachtreesCMS`. Override with `UPDATE_REPO` (and optionally `GITHUB_TOKEN` if hitting anonymous GitHub API rate limits) in `pt_api/.env`.

### Option 2: Docker
```bash
docker compose pull && docker compose up -d
```

### Option 3: Manual Upgrade
Download the latest `release.zip` and overwrite application files while preserving `content/`, `pt_api/.env`, and `pt_api/.installed`.

> For separated deployments (placing `pt_api/` outside the web root), see [docs/deploy-separate.md](docs/deploy-separate.md).

---

## Development Guide

> 📁 Read [docs/path-architecture.md](docs/path-architecture.md) first to understand the unified `content/` path contract and dev proxy setup.

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/taotaotao-studio/PeachtreesCMS.git
cd PeachtreesCMS
pnpm --dir pt_frontend install
```

### 2. Start the Dev Server
```bash
pnpm dev
```
The Vite dev server runs at `http://localhost:5173` and proxies API and `content/` requests to your local PHP server.

### 3. Custom Local Dev Paths (`.env.local`)
By default, Vite proxies API requests to `http://localhost/PeachtreesCMS/pt_api/`. If your local PHP path differs:
1. Copy `pt_frontend/.env.example` to `pt_frontend/.env.local`.
2. Set `VITE_API_BASE_URL=/your-path/pt_api/`.
3. Restart `pnpm dev`.

### 4. Building a Release Archive
Run from the repository root:
```bash
pnpm package
```
`scripts/package.js` automatically:
1. Installs dependencies and builds the React frontend (`pt_frontend/dist`).
2. Stages frontend assets, `pt_api/`, and root files (`.htaccess`, `LICENSE`, `README.md`) while stripping local `.env`, `.installed`, session payloads, and local uploads.
3. Compresses `release.zip`, verifies all required entries are present and all forbidden files are absent, and writes `release.zip.sha256`.

> Set `PT_SKIP_BUILD=1` to reuse an existing frontend build (`PT_SKIP_BUILD=1 pnpm package`).

---

## License

This project uses a custom non-commercial license. See the [LICENSE](LICENSE) file for details.
