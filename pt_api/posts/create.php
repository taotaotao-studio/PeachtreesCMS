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
    error('Method not allowed', 405);
}

// Verify authentication
$currentUser = requireAuth();
$authorId = (int)$currentUser['id'];

// Get request parameters
$input = getJsonInput();
$title = trim($input['title'] ?? '');
$slug = trim($input['slug'] ?? '');
$tag = trim($input['tag'] ?? '');
$postType = trim($input['post_type'] ?? 'normal');
$summary = trim($input['summary'] ?? '');
$coverMedia = $input['cover_media'] ?? [];
$pageStyle = trim($input['page_style'] ?? '');
$content = $input['content'] ?? '';
$allowComments = isset($input['allow_comments']) ? intval($input['allow_comments']) : 1;
// scheduled publish: accept created_at, force active=0 when future
$createdAt = null;
if (!empty($input['created_at'])) {
    $createdAt = trim($input['created_at']);
    // basic datetime validation
    if (!preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/', $createdAt)) {
        error('Invalid date format, expected YYYY-MM-DD HH:MM:SS');
    }
}
$isFuture = $createdAt && strtotime($createdAt) > time();

// Validate post type first so type-specific rules apply cleanly
if (!in_array($postType, PT_POST_TYPES, true)) {
    error('Invalid post type');
}

if ($postType === 'tweet') {
    $title = '';
    if (!hasPostContent($content)) {
        error('Tweet content cannot be empty');
    }
} else {
    if (empty($title)) {
        error('Post title cannot be empty');
    }
}

try {
    $pdo = getDB();
    ensurePostTypeSchema($pdo);

    // Validate slug
if (!empty($slug)) {
    // Check slug format: only allow letters, numbers, hyphens and underscores
    if (!preg_match('/^[a-zA-Z0-9_-]+$/', $slug)) {
        error('URL slug can only contain letters, numbers, hyphens and underscores');
    }
    // Check if slug already exists
    $slugCheckStmt = $pdo->prepare("SELECT id FROM pt_posts WHERE slug = ?");
    $slugCheckStmt->execute([$slug]);
    if ($slugCheckStmt->fetch()) {
        error('URL slug already exists');
    }
}

$tagValue = $tag !== '' ? $tag : null;

if (!in_array($allowComments, [0, 1])) {
    error('Invalid comment switch value');
}

if (!is_array($coverMedia)) {
    error('Invalid cover media format');
}

if (($postType === 'big-picture' || $postType === 'works') && count($coverMedia) === 0) {
    error($postType === 'works'
        ? 'Work post requires at least one media file'
        : 'Big-picture post requires at least one cover media file');
}

    // Check if tag exists and matches post type display_mode (optional — NULL means uncategorized)
    if ($tagValue !== null) {
        $tagStmt = $pdo->prepare("SELECT tag, display_mode FROM pt_tags WHERE tag = ?");
        $tagStmt->execute([$tagValue]);
        $tagRow = $tagStmt->fetch();
        if (!$tagRow) {
            error('Selected category does not exist');
        }
        $tagDisplayMode = $tagRow['display_mode'] ?? 'list';
        if ($postType === 'works' && $tagDisplayMode !== 'works') {
            error('Works post must belong to a works category');
        }
        if ($postType !== 'works' && $tagDisplayMode === 'works') {
            error('This category only accepts works posts');
        }
    }
    
    // Insert post — default active=1, created_at uses NOW() or custom value
    $active = $isFuture ? 0 : 1;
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
        'id' => $postId
    ], 'Post created successfully');
    
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to create post: ' . $e->getMessage());
    serverError('Failed to create post');
}
