---
title: Installation Guide - PeachtreesCMS
layout: default
---

[Overview](./) · **Installation** · [Deployment](deployment) · [GitHub Releases](https://github.com/taotaotao-studio/PeachtreesCMS/releases)

---

# Installation Guide

## System Requirements

| Component | Requirement |
|---|---|
| PHP | **8.1+** with `pdo`, `pdo_mysql`, `fileinfo`, `gd` enabled (`zip` & `curl` recommended for one-click updates) |
| Database | **MySQL 5.7+** / **8.0+** or **MariaDB 10.5+** |
| Web Server | **Nginx** + PHP-FPM, or **Apache** with `mod_rewrite` & `AllowOverride All` |
| Node.js | Not required for release packages (Node 20+ & pnpm only needed if building from source) |

---

## Option 1: Install from Release Archive (Recommended)

### 1. Download and Extract

Download `release.zip` from [GitHub Releases](https://github.com/taotaotao-studio/PeachtreesCMS/releases) and extract it to your web root (e.g., `/var/www/html/`):

```bash
unzip release.zip -d /var/www/html
```

### 2. Set Directory Permissions

Ensure your web server / PHP-FPM user (e.g., `www-data`) can write to `pt_api/` (for initial `.env` creation and updates) and `content/uploads/` (and `content/watermark/`):

```bash
mkdir -p /var/www/html/content/uploads /var/www/html/content/watermark
chown -R www-data:www-data /var/www/html/content/uploads /var/www/html/content/watermark /var/www/html/pt_api
chmod 2775 /var/www/html/content/uploads /var/www/html/content/watermark
```

> Avoid `chmod 777` in production. Group-writable `2775` (directories) and `664` (files) keep uploads secure while letting PHP-FPM write cleanly.

### 3. Configure Your Web Server

Configure Nginx or Apache so that `/` and non-file routes pass through `pt_api/render.php` and sensitive paths (`.env`, `pt_api/sessions/`) are blocked. See the [Deployment Guide](deployment) for ready-to-use configs.

### 4. Create the Database

Create an empty UTF-8 database in MySQL / MariaDB:

```sql
CREATE DATABASE peachtrees DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

### 5. Run the Web Installer

Open `https://your-domain.com/pt_api/install.php` in your browser:

1. Verify all environment checks pass.
2. Enter your database host, database name, username, and password.
3. Choose your administrator username, email, and password.
4. Click **Install** — the wizard creates all tables, writes `pt_api/.env`, and drops the `.installed` lock file.

### 6. Post-Install Security Cleanup

Once installation finishes, **delete the installer and SQL schema files** from production:

```bash
rm -f /var/www/html/pt_api/install.php /var/www/html/pt_api/data-init.sql
```

### 7. Access Your Site

- **Homepage**: `https://your-domain.com/`
- **Admin Dashboard**: `https://your-domain.com/admin/login`

---

## Option 2: Docker Quick Start

```bash
git clone https://github.com/taotaotao-studio/PeachtreesCMS.git
cd PeachtreesCMS/docker
docker compose up -d
```

Then open `http://localhost:8080/pt_api/install.php` to finish setup. User data is persisted in named volumes (`content_data` and `db_data`), and PHP sessions are stored outside the web root at `/var/www/sessions`.

---

## Option 3: Build from Source

Use this if you are customizing the frontend or deploying under a **subdirectory** (e.g. `https://example.com/blog/`):

```bash
git clone https://github.com/taotaotao-studio/PeachtreesCMS.git
cd PeachtreesCMS
pnpm --dir pt_frontend install

# Root domain deployment (default base: '/'):
pnpm build

# Or subdirectory deployment (e.g., /blog/):
VITE_BASE_PATH=/blog/ pnpm --dir pt_frontend build
```

To build a clean, verified `release.zip` + `release.zip.sha256` archive locally:

```bash
pnpm package
```

---

## Recommended Post-Install Settings

After signing in to **Admin → Settings**:

- **Social Sharing & SEO (X / Open Graph)**: Set your **Site Description**, optional **Canonical Site URL** (recommended behind reverse proxies/CDNs), **X / Twitter Handle** (`@yourhandle`), and a **Default Share Cover Image** (`1200×630` JPG/PNG; SVG is not supported by X).
- **Website Analytics**: Optionally enter your **Google Analytics (GA4)** Measurement ID (e.g. `G-XXXXXXXXXX`) or **Baidu Tongji** site ID (or paste full `<script>` snippets). Analytics are injected on public pages only and never loaded inside `/admin/*`.
- **Media Settings**: In **Admin → Media**, configure max image long-edge resizing (default `2560px`) and optional text or PNG watermarking.
