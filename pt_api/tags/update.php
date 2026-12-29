<?php
/**
 * PeachtreesCMS API - Update Tag
 * PUT /api/tags/update.php
 * Requires admin privileges
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';
require_once __DIR__ . '/../post_types.php';

if ($_SERVER['REQUEST_METHOD'] !== 'PUT' && $_SERVER['REQUEST_METHOD'] !== 'POST') {
    error('Method not allowed', 405);
}

requireAdmin('tags:write');

$input = getJsonInput();
$id = intval($input['id'] ?? 0);
$tag = trim($input['tag'] ?? '');
$tagLocal = trim($input['display_name'] ?? '');
$pageStyle = isset($input['page_style']) ? trim($input['page_style']) : null;
$hasDisplayMode = array_key_exists('display_mode', $input);
$displayMode = $hasDisplayMode ? trim((string)$input['display_mode']) : null;

if ($id <= 0) {
    error('Invalid tag ID');
}

if (empty($tag)) {
    error('Tag slug cannot be empty');
}

if (empty($tagLocal)) {
    error('Tag name cannot be empty');
}

if (!preg_match('/^[a-zA-Z0-9_-]+$/', $tag)) {
    error('Tag slug can only contain letters, numbers, underscores and hyphens');
}

if ($hasDisplayMode && !in_array($displayMode, PT_TAG_DISPLAY_MODES, true)) {
    error('Invalid category display mode');
}

try {
    $pdo = getDB();
    ensurePostTypeSchema($pdo);

    $checkStmt = $pdo->prepare("SELECT tag, display_mode FROM pt_tags WHERE id = ?");
    $checkStmt->execute([$id]);
    $oldTag = $checkStmt->fetch();

    if (!$oldTag) {
        notFound('Tag not found');
    }

    $dupStmt = $pdo->prepare("SELECT id FROM pt_tags WHERE tag = ? AND id != ?");
    $dupStmt->execute([$tag, $id]);
    if ($dupStmt->fetch()) {
        error('Tag slug already in use');
    }

    $oldTagName = $oldTag['tag'];
    $oldDisplayMode = $oldTag['display_mode'] ?: 'list';
    $finalDisplayMode = $hasDisplayMode ? $displayMode : $oldDisplayMode;

    // Prevent switching display_mode while posts exist under this category
    if ($finalDisplayMode !== $oldDisplayMode) {
        $countStmt = $pdo->prepare("SELECT COUNT(*) FROM pt_posts WHERE tag = ?");
        $countStmt->execute([$oldTagName]);
        $postCount = (int)$countStmt->fetchColumn();
        if ($postCount > 0) {
            error("Cannot change category mode while {$postCount} posts belong to this category");
        }
    }

    $pdo->beginTransaction();

    try {
        $updateStmt = $pdo->prepare("UPDATE pt_tags SET tag = ?, display_name = ?, page_style = ?, display_mode = ? WHERE id = ?");
        $updateStmt->execute([
            $tag,
            $tagLocal,
            $pageStyle !== null && $pageStyle !== '' ? $pageStyle : null,
            $finalDisplayMode,
            $id
        ]);

        if ($oldTagName !== $tag) {
            $updatePostsStmt = $pdo->prepare("UPDATE pt_posts SET tag = ? WHERE tag = ?");
            $updatePostsStmt->execute([$tag, $oldTagName]);
        }

        $pdo->commit();

        success([
            'id' => $id,
            'tag' => $tag,
            'display_name' => $tagLocal,
            'page_style' => $pageStyle,
            'display_mode' => $finalDisplayMode
        ], 'Tag updated successfully');
    } catch (Exception $e) {
        $pdo->rollBack();
        throw $e;
    }
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to update tag: ' . $e->getMessage());
    serverError('Failed to update tag');
}
