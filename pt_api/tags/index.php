<?php
/**
 * PeachtreesCMS API - Get Tag List
 * GET /api/tags/index.php
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../post_types.php';

// Only accept GET requests
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    error('Method not allowed', 405);
}

try {
    $pdo = getDB();
    ensurePostTypeSchema($pdo);
    
    $sql = "SELECT id, tag, display_name, page_style, post_count FROM pt_tags ORDER BY id ASC";
    $stmt = $pdo->query($sql);
    $tags = $stmt->fetchAll();
    foreach ($tags as &$t) {
        $t['is_reserved'] = ($t['tag'] === PT_WORKS_TAG);
    }
    
    success($tags);
    
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to get tag list: ' . $e->getMessage());
    serverError('Failed to get tag list');
}
