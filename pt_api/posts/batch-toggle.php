<?php
/**
 * PeachtreesCMS API - Batch Toggle Post Publication Status
 * PUT /api/posts/batch-toggle.php
 * Requires authentication
 * Body: { ids: [1,2,3], active: 0 }
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';

if ($_SERVER['REQUEST_METHOD'] !== 'PUT' && $_SERVER['REQUEST_METHOD'] !== 'POST') {
    error('Method not allowed', 405);
}

$currentUser = requireAuth('posts:write');

$input = getJsonInput() ?: [];
$ids = $input['ids'] ?? [];
$active = isset($input['active']) ? intval($input['active']) : 0;

if (!in_array($active, [0, 1], true)) {
    error('Invalid active value (expected 0 or 1)', 400, 'VALIDATION_ERROR');
}

if (!is_array($ids) || empty($ids)) {
    error('No post IDs provided');
}

$ids = array_map('intval', $ids);
$ids = array_filter($ids, fn($id) => $id > 0);
$ids = array_unique($ids);

if (empty($ids)) {
    error('No valid post IDs');
}

try {
    $pdo = getDB();

    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $params = array_merge([$active], $ids);

    if ((int)($currentUser['role'] ?? 2) !== 1) {
        // For non-admins, only allow toggling their own posts
        $sql = "UPDATE pt_posts SET active = ?, updated_at = NOW() WHERE id IN ($placeholders) AND user_id = ?";
        $params[] = (int)$currentUser['id'];
    } else {
        // Admins can toggle any posts
        $sql = "UPDATE pt_posts SET active = ?, updated_at = NOW() WHERE id IN ($placeholders)";
    }
    
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);

    success([
        'affected' => $stmt->rowCount(),
        'ids' => $ids,
        'active' => $active
    ], $active == 1 ? 'Posts published' : 'Posts unpublished');

} catch (PDOException $e) {
    error_log('[peachtrees] Failed to batch toggle posts: ' . $e->getMessage());
    serverError('Failed to batch toggle posts');
}
