<?php
/**
 * PeachtreesCMS API - Theme List (Admin)
 * GET /api/themes/index.php
 * Requires admin privileges
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';
require_once __DIR__ . '/_helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    error('Method not allowed', 405);
}

requireAdmin('settings:read');

try {
    $pdo = getDB();
    scanThemePackages($pdo);

    $stmt = $pdo->query("SELECT id, slug, description, version, author, entry_css, thumbnail, is_active FROM pt_themes ORDER BY id ASC");
    $themes = $stmt ? $stmt->fetchAll() : [];

    foreach ($themes as &$theme) {
        $theme['is_active'] = intval($theme['is_active']);
        $theme['css_url'] = themePublicCssUrl($theme['slug'], $theme['entry_css']);
    }

    success([
        'themes' => $themes
    ], 'Theme list retrieved successfully');
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to get theme list: ' . $e->getMessage());
    serverError('Failed to get theme list');
}
