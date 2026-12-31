<?php
/**
 * PeachtreesCMS - Server-Side SPA Entry Renderer
 *
 * Serves the compiled frontend `index.html` with server-injected:
 *   1. Open Graph (`og:*`) and X / Twitter Card (`twitter:*`) meta tags
 *      for article detail pages (`/post/:identifier`) and homepage (`/`);
 *   2. Accurate `<title>`, `<meta name="description">`, and `<link rel="canonical">`;
 *   3. Google Analytics and Baidu Tongji tracking snippets (public pages only,
 *      never injected on `/admin/*`).
 *
 * Why this exists:
 *   Crawlers such as X's `Twitterbot` do not execute client-side JavaScript.
 *   Combined with `BrowserRouter` (clean `/post/:slug` URLs without `#`),
 *   routing HTML document requests through this script gives instant social
 *   preview cards and SEO metadata while keeping static assets fast.
 */

declare(strict_types=1);

define('PT_NO_SESSION', true);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/post_types.php';

/** Escape text for safe HTML attribute / element output. */
function ptRenderEscape(string $value): string {
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** Connect to MySQL gracefully; returns null if unconfigured or unavailable. */
function ptRenderConnectDB(): ?PDO {
    try {
        $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=' . DB_CHARSET;
        return new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_TIMEOUT => 3,
        ]);
    } catch (Throwable $e) {
        return null;
    }
}

/** Locate the built frontend index.html across combined and separated deployments. */
function ptRenderFindIndexHtml(): ?string {
    $candidates = [];
    $envPath = trim((string)($_ENV['FRONTEND_INDEX_HTML'] ?? ''));
    if ($envPath !== '') {
        $candidates[] = $envPath;
    }
    // Combined deployment: <projectRoot>/index.html
    $candidates[] = dirname(__DIR__) . '/index.html';
    // Separated deployment: CONTENT_DIR is <webRoot>/content -> <webRoot>/index.html
    if (defined('CONTENT_DIR')) {
        $candidates[] = dirname(CONTENT_DIR) . '/index.html';
    }
    // Separated Docker deployment where THEME_DIR is <frontendRoot>/content/themes
    if (defined('THEME_DIR')) {
        $candidates[] = dirname(THEME_DIR, 2) . '/index.html';
    }
    // Local dev fallback: pt_frontend/dist/index.html
    $candidates[] = dirname(__DIR__) . '/pt_frontend/dist/index.html';

    foreach ($candidates as $file) {
        if ($file !== '' && is_file($file) && is_readable($file)) {
            return $file;
        }
    }
    return null;
}

/** Derive base path (e.g. '' or '/blog') from SCRIPT_NAME. */
function ptRenderBasePath(): string {
    $scriptDir = str_replace('\\', '/', dirname((string)($_SERVER['SCRIPT_NAME'] ?? '/')));
    $basePath = preg_replace('#/pt_api(/.*)?$#i', '', $scriptDir);
    if ($basePath === null || $basePath === '/' || $basePath === '\\' || $basePath === '.') {
        return '';
    }
    return rtrim($basePath, '/');
}

/** Detect canonical public site origin + base path (no trailing slash). */
function ptRenderSiteUrl(array $options, string $basePath): string {
    $configured = trim((string)($options['site_url'] ?? ''));
    if ($configured !== '' && preg_match('#^https?://#i', $configured)) {
        return rtrim($configured, '/');
    }

    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (!empty($_SERVER['HTTP_X_FORWARDED_PROTO']) && strtolower(trim(explode(',', (string)$_SERVER['HTTP_X_FORWARDED_PROTO'])[0])) === 'https')
        || (!empty($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443);
    $scheme = $isHttps ? 'https' : 'http';

    $rawHost = (string)($_SERVER['HTTP_X_FORWARDED_HOST'] ?? $_SERVER['HTTP_HOST'] ?? 'localhost');
    $host = trim(explode(',', $rawHost)[0]);
    // Strip unexpected characters from Host header
    $host = preg_replace('/[^a-zA-Z0-9.\-:\[\]]/', '', $host) ?: 'localhost';

    return $scheme . '://' . $host . $basePath;
}

/** Normalize a plain text excerpt to at most $maxLen characters. */
function ptRenderExcerpt(string $text, int $maxLen = 160): string {
    $plain = html_entity_decode(strip_tags($text), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $plain = trim((string)preg_replace('/\s+/u', ' ', $plain));
    if ($plain === '') {
        return '';
    }
    $len = function_exists('mb_strlen') ? mb_strlen($plain, 'UTF-8') : strlen($plain);
    if ($len <= $maxLen) {
        return $plain;
    }
    $slice = function_exists('mb_substr') ? mb_substr($plain, 0, $maxLen, 'UTF-8') : substr($plain, 0, $maxLen);
    return rtrim($slice) . '…';
}

/** Return true if a URL/path points to a social-card-compatible raster image (not video, not SVG, not data URI). */
function ptRenderIsCardImage(string $path): bool {
    $trimmed = trim($path);
    if ($trimmed === '' || preg_match('/^(data|javascript|vbscript):/i', $trimmed)) {
        return false;
    }
    $clean = strtok($trimmed, '?#') ?: $trimmed;
    if (preg_match('/\.(mp4|webm|mov|m4v|avi|mkv|mp3|wav|ogg|svg)$/i', $clean)) {
        return false;
    }
    return true;
}

/** Convert a site-relative or absolute media path into a full absolute URL for OG/Twitter cards. */
function ptRenderAbsoluteImageUrl(string $rawPath, string $siteUrl): string {
    $path = trim($rawPath);
    if ($path === '' || !ptRenderIsCardImage($path)) {
        return '';
    }
    if (preg_match('#^https?://#i', $path)) {
        return $path;
    }
    if (str_starts_with($path, '//')) {
        $scheme = parse_url($siteUrl, PHP_URL_SCHEME) ?: 'https';
        return $scheme . ':' . $path;
    }

    $normalized = ltrim($path, './');
    $normalized = ltrim($normalized, '/');

    // Legacy path remapping (mirrors pt_api/posts/view.php & pt_frontend/src/utils/path.js)
    if (str_starts_with($normalized, UPLOAD_REL_PREFIX . '/bigpicture/')) {
        $normalized = UPLOAD_REL_PREFIX . '/' . substr($normalized, strlen(UPLOAD_REL_PREFIX . '/bigpicture/'));
    } elseif (str_starts_with($normalized, 'upload/bigpicture/')) {
        $normalized = UPLOAD_REL_PREFIX . '/' . substr($normalized, strlen('upload/bigpicture/'));
    } elseif (str_starts_with($normalized, 'upload/')) {
        $normalized = UPLOAD_REL_PREFIX . '/' . substr($normalized, strlen('upload/'));
    } elseif (str_starts_with($normalized, 'theme/')) {
        $normalized = THEMES_REL_PREFIX . '/' . substr($normalized, strlen('theme/'));
    } elseif (str_starts_with($normalized, 'pattern/')) {
        $normalized = PATTERNS_REL_PREFIX . '/' . substr($normalized, strlen('pattern/'));
    }

    // Separate query string if present and encode each path segment cleanly
    $query = '';
    if (($qPos = strpos($normalized, '?')) !== false) {
        $query = substr($normalized, $qPos);
        $normalized = substr($normalized, 0, $qPos);
    }
    $encodedPath = implode('/', array_map('rawurlencode', explode('/', $normalized)));
    return $siteUrl . '/' . $encodedPath . $query;
}

/** Pick the best preview image for a post: cover_media -> first <img> in content -> site default. */
function ptRenderPostImage(array $post, string $defaultOgImage, string $siteUrl): string {
    // 1. cover_media JSON (supports both ["path"] and [{"path": "...", "caption": "..."}])
    $coverMedia = json_decode((string)($post['cover_media'] ?? '[]'), true);
    if (is_array($coverMedia)) {
        foreach ($coverMedia as $item) {
            $candidate = is_string($item) ? $item : (is_array($item) ? (string)($item['path'] ?? '') : '');
            $abs = ptRenderAbsoluteImageUrl($candidate, $siteUrl);
            if ($abs !== '') {
                return $abs;
            }
        }
    }

    // 2. First usable <img> inside HTML content
    $content = (string)($post['content'] ?? '');
    if ($content !== '' && preg_match_all('/<img\b[^>]*\bsrc\s*=\s*(["\'])(.*?)\1/i', $content, $matches)) {
        foreach ($matches[2] as $src) {
            $abs = ptRenderAbsoluteImageUrl(html_entity_decode($src, ENT_QUOTES | ENT_HTML5, 'UTF-8'), $siteUrl);
            if ($abs !== '') {
                return $abs;
            }
        }
    }

    // 3. Site-wide default OG image
    if ($defaultOgImage !== '') {
        return ptRenderAbsoluteImageUrl($defaultOgImage, $siteUrl);
    }

    return '';
}

/** Format a MySQL datetime string as ISO 8601 (returns '' on failure). */
function ptRenderIsoDate(?string $dt): string {
    if (!$dt) {
        return '';
    }
    $ts = strtotime($dt);
    return $ts !== false ? date(DATE_ATOM, $ts) : '';
}

/** Build safe Google Analytics HTML snippet from either a Measurement ID or pasted official code. */
function ptRenderGoogleAnalytics(string $raw): string {
    $val = trim($raw);
    if ($val === '') {
        return '';
    }
    // Pure Measurement / Tag ID (e.g. G-XXXXXXXXXX, GT-XXXXXX, AW-XXXXXX, UA-XXXXX-Y)
    if (preg_match('/^(?:(?:G|GT|AW|DC)-[A-Za-z0-9_-]{4,32}|UA-\d{4,12}-\d{1,4})$/i', $val)) {
        $id = ptRenderEscape($val);
        $jsId = json_encode($val, JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_AMP | JSON_HEX_QUOT);
        return "    <!-- Google Analytics -->\n"
            . "    <script async src=\"https://www.googletagmanager.com/gtag/js?id={$id}\"></script>\n"
            . "    <script>\n"
            . "      window.dataLayer = window.dataLayer || [];\n"
            . "      function gtag(){dataLayer.push(arguments);}\n"
            . "      gtag('js', new Date());\n"
            . "      gtag('config', {$jsId});\n"
            . "    </script>\n";
    }
    // Admin pasted full official <script> snippet
    if (stripos($val, '<script') !== false) {
        return "    <!-- Google Analytics -->\n    " . $val . "\n";
    }
    return '';
}

/** Build safe Baidu Tongji HTML snippet from either a site hash ID or pasted official code. */
function ptRenderBaiduAnalytics(string $raw): string {
    $val = trim($raw);
    if ($val === '') {
        return '';
    }
    // Pure 32-char (16-64 hex) Baidu Tongji site ID
    if (preg_match('/^[a-f0-9]{16,64}$/i', $val)) {
        $jsSrc = json_encode('https://hm.baidu.com/hm.js?' . $val, JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_AMP | JSON_HEX_QUOT);
        return "    <!-- Baidu Analytics -->\n"
            . "    <script>\n"
            . "      var _hmt = _hmt || [];\n"
            . "      (function() {\n"
            . "        var hm = document.createElement(\"script\");\n"
            . "        hm.src = {$jsSrc};\n"
            . "        var s = document.getElementsByTagName(\"script\")[0];\n"
            . "        s.parentNode.insertBefore(hm, s);\n"
            . "      })();\n"
            . "    </script>\n";
    }
    // Admin pasted full official <script> snippet
    if (stripos($val, '<script') !== false) {
        return "    <!-- Baidu Analytics -->\n    " . $val . "\n";
    }
    return '';
}

// ---------------------------------------------------------------------------
// Main execution
// ---------------------------------------------------------------------------

header('Content-Type: text/html; charset=UTF-8');

$indexFile = ptRenderFindIndexHtml();
if ($indexFile === null) {
    http_response_code(500);
    echo '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>PeachtreesCMS</title></head><body>Frontend build not found (index.html missing).</body></html>';
    exit;
}

$html = (string)file_get_contents($indexFile);
$basePath = ptRenderBasePath();

// Resolve requested SPA route relative to site base path
$reqUriPath = (string)(parse_url((string)($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/');
if ($basePath !== '' && str_starts_with($reqUriPath, $basePath)) {
    $routePath = substr($reqUriPath, strlen($basePath));
} else {
    $routePath = $reqUriPath;
}
$routePath = '/' . ltrim($routePath, '/');
$isAdminRoute = preg_match('#^/admin(/|$)#i', $routePath) === 1;

// Load site options from DB (best-effort; never crash if DB isn't installed yet)
$options = [];
$pdo = ptRenderConnectDB();
if ($pdo !== null) {
    try {
        $stmt = $pdo->query(
            "SELECT option_key, option_value FROM pt_options WHERE option_key IN "
            . "('site_title', 'site_description', 'site_url', 'default_og_image', 'twitter_site', 'google_analytics', 'baidu_analytics')"
        );
        foreach ($stmt->fetchAll() as $row) {
            $options[$row['option_key']] = (string)$row['option_value'];
        }
    } catch (Throwable $e) {
        // Ignore — render defaults
    }
}

$siteTitle = trim($options['site_title'] ?? '') ?: 'PeachtreesCMS';
$siteDescription = ptRenderExcerpt((string)($options['site_description'] ?? ''), 160);
$siteUrl = ptRenderSiteUrl($options, $basePath);
$defaultOgImage = trim($options['default_og_image'] ?? '');
$twitterSite = trim($options['twitter_site'] ?? '');
if ($twitterSite !== '' && !str_starts_with($twitterSite, '@')) {
    $twitterSite = '@' . ltrim($twitterSite, '@');
}

// Defaults (site-level metadata)
$pageTitle = $isAdminRoute ? ($siteTitle . ' - admin') : $siteTitle;
$metaTitle = $siteTitle;
$metaDesc = $siteDescription;
$metaType = 'website';
$metaUrl = $siteUrl . ($routePath === '/' ? '/' : $routePath);
$metaImage = ptRenderAbsoluteImageUrl($defaultOgImage, $siteUrl);
$publishedIso = '';
$modifiedIso = '';

// Article detail route: /post/:identifier
if (!$isAdminRoute && $pdo !== null && preg_match('#^/post/([^/]+)/?$#', $routePath, $routeMatch)) {
    $identifier = rawurldecode($routeMatch[1]);
    if ($identifier !== '') {
        try {
            if (ctype_digit($identifier)) {
                $stmt = $pdo->prepare(
                    'SELECT id, title, slug, summary, cover_media, content, created_at, updated_at '
                    . 'FROM pt_posts WHERE id = ? AND active = 1 LIMIT 1'
                );
                $stmt->execute([(int)$identifier]);
            } else {
                $stmt = $pdo->prepare(
                    'SELECT id, title, slug, summary, cover_media, content, created_at, updated_at '
                    . 'FROM pt_posts WHERE slug = ? AND active = 1 LIMIT 1'
                );
                $stmt->execute([$identifier]);
            }
            $post = $stmt->fetch();
            if ($post) {
                $postTitle = postFallbackTitle($post['title'] ?? '', $post['content'] ?? '', (int)$post['id'], 70);
                $pageTitle = $postTitle !== '' ? ($postTitle . ' - ' . $siteTitle) : $siteTitle;
                $metaTitle = $postTitle !== '' ? $postTitle : $siteTitle;

                $summaryExcerpt = ptRenderExcerpt((string)($post['summary'] ?? ''), 160);
                $contentExcerpt = ptRenderExcerpt((string)($post['content'] ?? ''), 160);
                $metaDesc = $summaryExcerpt !== '' ? $summaryExcerpt : ($contentExcerpt !== '' ? $contentExcerpt : $siteDescription);

                $metaType = 'article';
                $canonicalId = trim((string)($post['slug'] ?? '')) !== '' ? (string)$post['slug'] : (string)$post['id'];
                $metaUrl = $siteUrl . '/post/' . rawurlencode($canonicalId);
                $metaImage = ptRenderPostImage($post, $defaultOgImage, $siteUrl);
                $publishedIso = ptRenderIsoDate($post['created_at'] ?? null);
                $modifiedIso = ptRenderIsoDate($post['updated_at'] ?? null);
            }
        } catch (Throwable $e) {
            // Fall back to site-level metadata
        }
    }
}

// Assemble injected <head> tags
$injected = '';
if (!$isAdminRoute) {
    $twitterCard = $metaImage !== '' ? 'summary_large_image' : 'summary';

    if ($metaDesc !== '') {
        $injected .= '    <meta name="description" content="' . ptRenderEscape($metaDesc) . '" />' . "\n";
    }
    $injected .= '    <link rel="canonical" href="' . ptRenderEscape($metaUrl) . '" />' . "\n";

    // Open Graph
    $injected .= '    <meta property="og:type" content="' . ptRenderEscape($metaType) . '" />' . "\n";
    $injected .= '    <meta property="og:site_name" content="' . ptRenderEscape($siteTitle) . '" />' . "\n";
    $injected .= '    <meta property="og:url" content="' . ptRenderEscape($metaUrl) . '" />' . "\n";
    $injected .= '    <meta property="og:title" content="' . ptRenderEscape($metaTitle) . '" />' . "\n";
    if ($metaDesc !== '') {
        $injected .= '    <meta property="og:description" content="' . ptRenderEscape($metaDesc) . '" />' . "\n";
    }
    if ($metaImage !== '') {
        $injected .= '    <meta property="og:image" content="' . ptRenderEscape($metaImage) . '" />' . "\n";
    }
    if ($metaType === 'article') {
        if ($publishedIso !== '') {
            $injected .= '    <meta property="article:published_time" content="' . ptRenderEscape($publishedIso) . '" />' . "\n";
        }
        if ($modifiedIso !== '') {
            $injected .= '    <meta property="article:modified_time" content="' . ptRenderEscape($modifiedIso) . '" />' . "\n";
        }
    }

    // X / Twitter Cards
    $injected .= '    <meta name="twitter:card" content="' . ptRenderEscape($twitterCard) . '" />' . "\n";
    $injected .= '    <meta name="twitter:title" content="' . ptRenderEscape($metaTitle) . '" />' . "\n";
    if ($metaDesc !== '') {
        $injected .= '    <meta name="twitter:description" content="' . ptRenderEscape($metaDesc) . '" />' . "\n";
    }
    if ($metaImage !== '') {
        $injected .= '    <meta name="twitter:image" content="' . ptRenderEscape($metaImage) . '" />' . "\n";
    }
    if ($twitterSite !== '') {
        $injected .= '    <meta name="twitter:site" content="' . ptRenderEscape($twitterSite) . '" />' . "\n";
    }

    // Analytics (Google Analytics & Baidu Tongji) — public pages only
    $injected .= ptRenderGoogleAnalytics((string)($options['google_analytics'] ?? ''));
    $injected .= ptRenderBaiduAnalytics((string)($options['baidu_analytics'] ?? ''));
}

// Replace <title>...</title> safely
$safeTitleTag = '<title>' . ptRenderEscape($pageTitle) . '</title>';
if (preg_match('/<title>.*?<\/title>/is', $html)) {
    $html = (string)preg_replace('/<title>.*?<\/title>/is', str_replace(['\\', '$'], ['\\\\', '\\$'], $safeTitleTag), $html, 1);
} else {
    $injected = '    ' . $safeTitleTag . "\n" . $injected;
}

// Inject before </head>
if ($injected !== '') {
    $pos = stripos($html, '</head>');
    if ($pos !== false) {
        $html = substr($html, 0, $pos) . $injected . substr($html, $pos);
    }
}

echo $html;
