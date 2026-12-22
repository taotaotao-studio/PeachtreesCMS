<?php
/**
 * PeachtreesCMS API - Active Theme (Frontend)
 * GET /api/themes/active.php
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/_helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    error('Method not allowed', 405);
}

try {
    $pdo = getDB();
    // NOTE: no scanThemePackages() here — this endpoint runs on EVERY frontend
    // page load; scanning content/themes/* and writing to pt_themes on each
    // visit was pure waste. The scan runs from the admin theme list
    // (themes/index.php) instead, so new packages are picked up when an admin
    // opens the theme management page.

    $stmt = $pdo->query("SELECT id, slug, description, version, author, entry_css FROM pt_themes WHERE is_active = 1 LIMIT 1");
    $theme = $stmt ? $stmt->fetch() : null;

    if (!$theme) {
        success(null, 'No active theme');
    }

    $theme['css_url'] = themePublicCssUrl($theme['slug'], $theme['entry_css']);

    // Optional layout metadata from theme.json (e.g. "layout": "two-column")
    $metaFile = themesBaseDir() . '/' . $theme['slug'] . '/theme.json';
    if (is_file($metaFile)) {
        $decoded = json_decode((string)file_get_contents($metaFile), true);
        if (is_array($decoded) && !empty($decoded['layout']) && is_string($decoded['layout'])) {
            $theme['layout'] = trim($decoded['layout']);
        }
    }

    success($theme, 'Active theme retrieved successfully');
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to get active theme: ' . $e->getMessage());
    serverError('Failed to get active theme');
}
