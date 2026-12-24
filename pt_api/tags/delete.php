<?php
/**
 * PeachtreesCMS API - Delete Tag
 * DELETE /api/tags/delete.php
 * Requires admin privileges
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';
require_once __DIR__ . '/../post_types.php';

if ($_SERVER['REQUEST_METHOD'] !== 'DELETE' && $_SERVER['REQUEST_METHOD'] !== 'POST') {
    error('Method not allowed', 405);
}

requireAdmin();

$input = getJsonInput();
$id = intval($input['id'] ?? 0);

if ($id <= 0) {
    error('Invalid tag ID');
}

try {
    $pdo = getDB();
    ensurePostTypeSchema($pdo);

    $checkStmt = $pdo->prepare("SELECT id, tag FROM pt_tags WHERE id = ?");
    $checkStmt->execute([$id]);
    $tag = $checkStmt->fetch();

    if (!$tag) {
        notFound('Tag not found');
    }

    $countStmt = $pdo->prepare("SELECT COUNT(*) FROM pt_posts WHERE tag = ?");
    $countStmt->execute([$tag['tag']]);
    $postCount = (int)$countStmt->fetchColumn();

    if ($postCount > 0) {
        error("Cannot delete: {$postCount} posts are using this tag");
    }

    $deleteStmt = $pdo->prepare("DELETE FROM pt_tags WHERE id = ?");
    $deleteStmt->execute([$id]);

    success(null, 'Tag deleted successfully');
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to delete tag: ' . $e->getMessage());
    serverError('Failed to delete tag');
}
