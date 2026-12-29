<?php
/**
 * PeachtreesCMS API - Create Post
 * POST /api/posts/create.php
 * Requires authentication
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';
require_once __DIR__ . '/../post_types.php';

// Only accept POST requests
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    error('Method not allowed', 405, 'METHOD_NOT_ALLOWED');
}

// Verify authentication (Bearer tokens require posts:write scope)
$currentUser = requireAuth('posts:write');
$authorId = (int)$currentUser['id'];

// Get request parameters
$input = getJsonInput() ?: [];
$title = trim($input['title'] ?? '');
$slug = trim($input['slug'] ?? '');
$tag = trim($input['tag'] ?? '');
$postType = trim($input['post_type'] ?? 'normal');
$summary = trim($input['summary'] ?? '');
$coverMedia = $input['cover_media'] ?? [];
$pageStyle = trim($input['page_style'] ?? '');
$content = $input['content'] ?? '';
$allowComments = isset($input['allow_comments']) ? intval($input['allow_comments']) : 1;
$requestedActive = array_key_exists('active', $input) ? intval($input['active']) : 1;
if (!in_array($requestedActive, [0, 1], true)) {
    error('Invalid active value (expected 0 or 1)', 400, 'VALIDATION_ERROR');
}
// scheduled publish: accept created_at, force active=0 when future
$createdAt = null;
if (!empty($input['created_at'])) {
    $createdAt = trim($input['created_at']);
    // basic datetime validation
    if (!preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/', $createdAt)) {
        error('Invalid date format, expected YYYY-MM-DD HH:MM:SS', 400, 'VALIDATION_ERROR');
    }
}
$isFuture = $createdAt && strtotime($createdAt) > time();

// Validate post type first so type-specific rules apply cleanly
if (!in_array($postType, PT_POST_TYPES, true)) {
    error('Invalid post type', 400, 'VALIDATION_ERROR');
}

if ($postType === 'tweet') {
    $title = '';
    if (!hasPostContent($content)) {
        error('Tweet content cannot be empty', 400, 'VALIDATION_ERROR');
    }
} else {
    if (empty($title)) {
        error('Post title cannot be empty', 400, 'VALIDATION_ERROR');
    }
}

try {
    $pdo = getDB();
    ensurePostTypeSchema($pdo);

    // Validate slug
if (!empty($slug)) {
    // Check slug format: only allow letters, numbers, hyphens and underscores
    if (!preg_match('/^[a-zA-Z0-9_-]+$/', $slug)) {
        error('URL slug can only contain letters, numbers, hyphens and underscores', 400, 'VALIDATION_ERROR');
    }
    // Check if slug already exists
    $slugCheckStmt = $pdo->prepare("SELECT id FROM pt_posts WHERE slug = ?");
    $slugCheckStmt->execute([$slug]);
    if ($slugCheckStmt->fetch()) {
        error('URL slug already exists', 409, 'SLUG_CONFLICT');
    }
}

$tagValue = $tag !== '' ? $tag : null;

if (!in_array($allowComments, [0, 1])) {
    error('Invalid comment switch value', 400, 'VALIDATION_ERROR');
}

if (!is_array($coverMedia)) {
    error('Invalid cover media format', 400, 'VALIDATION_ERROR');
}

if (($postType === 'big-picture' || $postType === 'works') && count($coverMedia) === 0) {
    error($postType === 'works'
        ? 'Work post requires at least one media file'
        : 'Big-picture post requires at least one cover media file', 400, 'VALIDATION_ERROR');
}

    // Check if tag exists and matches post type display_mode (optional — NULL means uncategorized)
    if ($tagValue !== null) {
        $tagStmt = $pdo->prepare("SELECT tag, display_mode FROM pt_tags WHERE tag = ?");
        $tagStmt->execute([$tagValue]);
        $tagRow = $tagStmt->fetch();
        if (!$tagRow) {
            error('Selected category does not exist', 400, 'TAG_NOT_FOUND');
        }
        $tagDisplayMode = $tagRow['display_mode'] ?? 'list';
        if ($postType === 'works' && $tagDisplayMode !== 'works') {
            error('Works post must belong to a works category', 400, 'TAG_MODE_MISMATCH');
        }
        if ($postType !== 'works' && $tagDisplayMode === 'works') {
            error('This category only accepts works posts', 400, 'TAG_MODE_MISMATCH');
        }
    }
    
    // Insert post — allow explicit draft (active=0); future created_at forces active=0
    $active = $isFuture ? 0 : $requestedActive;
    $now = date('Y-m-d H:i:s');
    $sql = "INSERT INTO pt_posts (user_id, tag, post_type, page_style, title, slug, summary, cover_media, content, allow_comments, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
    $stmt = $pdo->prepare($sql);
    $stmt->execute([
        $authorId,
        $tagValue,
        $postType,
        $pageStyle !== '' ? $pageStyle : null,
        $title,
        !empty($slug) ? $slug : null,
        $summary,
        json_encode(array_values($coverMedia), JSON_UNESCAPED_UNICODE),
        $content,
        $allowComments,
        $active,
        $createdAt ?: $now,
        $now
    ]);
    
    $postId = $pdo->lastInsertId();
    
    // Update tag count
    if ($tagValue !== null) {
        $updateCountStmt = $pdo->prepare("UPDATE pt_tags SET post_count = (SELECT COUNT(*) FROM pt_posts WHERE tag = ?) WHERE tag = ?");
        $updateCountStmt->execute([$tagValue, $tagValue]);
    }
    
    success([
        'id'     => (int)$postId,
        'slug'   => !empty($slug) ? $slug : null,
        'active' => $active,
    ], 'Post created successfully');
    
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to create post: ' . $e->getMessage());
    serverError('Failed to create post');
}
