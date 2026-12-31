---
title: Deployment & Upgrade Guide - PeachtreesCMS
layout: default
---

[Overview](./) · [Installation](installation) · **Deployment** · [GitHub Releases](https://github.com/taotaotao-studio/PeachtreesCMS/releases)

---

# Deployment & Upgrade Guide

PeachtreesCMS uses `BrowserRouter` paired with `pt_api/render.php` so every public page returns complete Open Graph and X/Twitter Card metadata in the initial HTML response, while static assets (`assets/`, `content/`, `languages/`) are served directly by your web server.

---

## Option 1: Combined Deployment on Nginx (Recommended)

Frontend assets and `pt_api/` live under the same web root (`/var/www/html`).

```nginx
server {
    listen 80;
    server_name your-domain.com;
    root /var/www/html;
    index index.html index.php;

    # Allow larger image/video uploads (also raise upload_max_filesize / post_max_size in php.ini)
    client_max_body_size 50m;

    # 1. Block dotfiles (.env, .installed, .git) while allowing Let's Encrypt ACME checks
    location ~ /\.(?!well-known) {
        deny all;
        return 404;
        log_not_found off;
        access_log off;
    }

    # 2. Block runtime session & rate-limit directories (CRITICAL — sessions hold captcha answers)
    location ~ ^/pt_api/(sessions|rate_limits)(/|$) {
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

    # 4. PHP-FPM handler
    location ~ \.php$ {
        include fastcgi_params;
        fastcgi_pass unix:/run/php/php-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
    }
}
```

> **Important**: `.htaccess` is ignored by Nginx. Always include both security blocks above in your Nginx `server {}` config.

---

## Option 2: Apache / Shared Hosting

The repository's root `.htaccess` works out of the box when `mod_rewrite` and `AllowOverride All` are enabled:

- Blocks directory listings (`Options -Indexes`), dotfiles (`.env`, `.installed`, `.git`), and `pt_api/sessions/` / `pt_api/rate_limits/`.
- Forwards `Authorization` headers to PHP (required for Bearer API tokens / MCP).
- Routes `/` and all non-file, non-`pt_api/` requests through `pt_api/render.php`.

### Extra Hardening on Shared Hosting

1. **Place `.env` outside the web root**: `pt_api/config.php` automatically searches up to 3 parent directories for `.env`:
   ```text
   /home/your_user/
   ├── .env                # Safe outside public_html
   └── public_html/
       ├── index.html
       ├── .htaccess
       └── pt_api/
   ```
2. **Move sessions outside the web root**: Set `SESSION_DIR=/home/your_user/pt_sessions` in `.env`.

---

## Option 3: Subdirectory & Separated Backend Deployment

For hardened setups where `pt_api/` lives outside the web root (e.g., `/var/www/php/pt_api/`) and the blog is served under `/blog/`:

1. **Build the frontend with your subdirectory base path**:
   ```bash
   VITE_BASE_PATH=/blog/ pnpm --dir pt_frontend build
   ```
2. **Configure `pt_api/.env`**:
   ```ini
   CONTENT_DIR=/var/www/html/blog/content
   SESSION_DIR=/var/www/php/sessions
   # Optional if index.html is in a different directory than dirname(CONTENT_DIR):
   # FRONTEND_INDEX_HTML=/var/www/html/blog/index.html
   ```
   Ensure PHP's `open_basedir` allows read/write access to `CONTENT_DIR` and `SESSION_DIR`.
3. **Nginx example (using a named location with `alias` or root)**:
   ```nginx
   location ^~ /blog/content/uploads/ {
       alias /var/www/html/blog/content/uploads/;
   }

   location = /blog {
       return 301 /blog/;
   }

   location = /blog/ {
       rewrite ^ /blog/pt_api/render.php last;
   }

   location /blog/ {
       alias /var/www/html/blog/;
       try_files $uri @blog_render;
   }

   location @blog_render {
       fastcgi_pass unix:/run/php/php-fpm.sock;
       include fastcgi_params;
       fastcgi_param SCRIPT_FILENAME /var/www/php/pt_api/render.php;
       fastcgi_param SCRIPT_NAME /blog/pt_api/render.php;
   }

   location ~ ^/blog/pt_api/(.+\.php)$ {
       fastcgi_pass unix:/run/php/php-fpm.sock;
       include fastcgi_params;
       fastcgi_param SCRIPT_FILENAME /var/www/php/pt_api/$1;
   }

   location /blog/pt_api/ {
       return 404;
   }
   ```

---

## Option 4: Docker

The official image (`docker/Dockerfile`) bundles `php:8.2-apache` (`AllowOverride All` and `mod_rewrite` pre-enabled) with the compiled frontend:

```bash
cd docker
docker compose up -d
```

User uploads, custom themes, and patterns are stored in the `content_data` volume so container upgrades never overwrite user data.

---

## Upgrading

Every deployment method follows one rule: **replace application code, never touch `content/` or `pt_api/.env`**.

### In-App One-Click Update (Recommended)
Open **Admin → Settings → System Update** and click **Check for Updates**. When a newer GitHub Release is available:
- The backend downloads `release.zip` and `release.zip.sha256` server-side from GitHub Releases.
- Verifies the SHA-256 checksum and checks required/forbidden archive entries.
- Updates code files while preserving `content/uploads`, `content/watermark`, `pt_api/.env`, `pt_api/.installed`, and `pt_api/sessions` (themes & patterns are updated additively without overwriting existing custom slugs).

> If your server hits GitHub's anonymous API rate limit (60 req/hr), set an optional `GITHUB_TOKEN` in `pt_api/.env`.

### Manual / Docker Upgrade
- **Docker**: `docker compose pull && docker compose up -d`
- **Manual**: Extract the new `release.zip` over your installation while preserving `content/`, `pt_api/.env`, and `pt_api/.installed`, then delete `pt_api/install.php` and `pt_api/data-init.sql`.

---

## Verifying X / Open Graph Preview Cards

Test your live article URL with X's crawler User-Agent:

```bash
curl -A "Twitterbot/1.0" -i "https://your-domain.com/post/your-article-slug"
```

Confirm that:
1. The response returns **`HTTP/2 200`** (with no `Set-Cookie` header).
2. `<head>` directly contains `og:title`, `og:description`, `og:image`, `twitter:card`, `twitter:title`, `twitter:description`, and `twitter:image`.
3. The `twitter:image` URL is a full `https://...` URL returning `200 OK` (JPG/PNG/WEBP/GIF under 5 MB; SVG is not supported by X).
