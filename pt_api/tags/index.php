<?php
/**
 * PeachtreesCMS API - Get Tag List
 * GET /api/tags/index.php
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../post_types.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    error('Method not allowed', 405);
}

try {
    $pdo = getDB();
    ensurePostTypeSchema($pdo);

    $sql = "SELECT id, tag, display_name, page_style, display_mode, sort_order, post_count
            FROM pt_tags
            ORDER BY sort_order ASC, id ASC";
    $stmt = $pdo->query($sql);
    $tags = $stmt->fetchAll();

    foreach ($tags as &$t) {
        $t['display_mode'] = in_array($t['display_mode'] ?? 'list', PT_TAG_DISPLAY_MODES, true)
            ? $t['display_mode']
            : 'list';
        $t['sort_order'] = (int)($t['sort_order'] ?? 0);
        $t['post_count'] = (int)($t['post_count'] ?? 0);
    }

    success($tags);
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to get tag list: ' . $e->getMessage());
    serverError('Failed to get tag list');
}
