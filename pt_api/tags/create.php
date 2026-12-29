<?php
/**
 * PeachtreesCMS API - Create Tag
 * POST /api/tags/create.php
 * Requires admin privileges
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';
require_once __DIR__ . '/../post_types.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    error('Method not allowed', 405);
}

requireAdmin('tags:write');

$input = getJsonInput();
$tag = trim($input['tag'] ?? '');
$tagLocal = trim($input['display_name'] ?? '');
$pageStyle = trim($input['page_style'] ?? '');
$displayMode = trim($input['display_mode'] ?? 'list');

if (empty($tag)) {
    error('Tag slug cannot be empty');
}

if (empty($tagLocal)) {
    error('Tag name cannot be empty');
}

if (!preg_match('/^[a-zA-Z0-9_-]+$/', $tag)) {
    error('Tag slug can only contain letters, numbers, underscores and hyphens');
}

if (!in_array($displayMode, PT_TAG_DISPLAY_MODES, true)) {
    error('Invalid category display mode');
}

try {
    $pdo = getDB();
    ensurePostTypeSchema($pdo);

    $checkStmt = $pdo->prepare("SELECT id FROM pt_tags WHERE tag = ?");
    $checkStmt->execute([$tag]);
    if ($checkStmt->fetch()) {
        error('Tag slug already exists');
    }

    $maxOrder = (int)$pdo->query("SELECT COALESCE(MAX(sort_order), 0) FROM pt_tags")->fetchColumn();
    $sortOrder = $maxOrder + 1;

    $sql = "INSERT INTO pt_tags (tag, display_name, page_style, display_mode, sort_order, post_count)
            VALUES (?, ?, ?, ?, ?, 0)";
    $stmt = $pdo->prepare($sql);
    $stmt->execute([
        $tag,
        $tagLocal,
        $pageStyle !== '' ? $pageStyle : null,
        $displayMode,
        $sortOrder
    ]);

    $tagId = $pdo->lastInsertId();

    success([
        'id' => (int)$tagId,
        'tag' => $tag,
        'display_name' => $tagLocal,
        'page_style' => $pageStyle !== '' ? $pageStyle : null,
        'display_mode' => $displayMode,
        'sort_order' => $sortOrder,
        'post_count' => 0
    ], 'Tag created successfully');
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to create tag: ' . $e->getMessage());
    serverError('Failed to create tag');
}
