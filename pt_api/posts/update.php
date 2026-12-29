<?php
/**
 * PeachtreesCMS API - Update Post
 * PUT /api/posts/update.php
 * Requires authentication
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';
require_once __DIR__ . '/../post_types.php';

// Only accept PUT and POST requests
if ($_SERVER['REQUEST_METHOD'] !== 'PUT' && $_SERVER['REQUEST_METHOD'] !== 'POST') {
    error('Method not allowed', 405, 'METHOD_NOT_ALLOWED');
}

// Verify authentication (Bearer tokens require posts:write scope)
$currentUser = requireAuth('posts:write');

// Get request parameters (true PATCH semantics: omitted fields preserve existing DB values)
$input = getJsonInput() ?: [];
$id = intval($input['id'] ?? 0);
$hasTitle = array_key_exists('title', $input);
$title = $hasTitle ? trim((string)$input['title']) : '';
$tag = trim((string)($input['tag'] ?? ''));
$postType = trim((string)($input['post_type'] ?? 'normal'));
$summary = trim((string)($input['summary'] ?? ''));
$coverMedia = $input['cover_media'] ?? [];
$hasPageStyle = array_key_exists('page_style', $input);
$pageStyle = $hasPageStyle ? trim((string)$input['page_style']) : null;
$hasContent = array_key_exists('content', $input);
$content = $hasContent ? (string)$input['content'] : '';
$allowComments = isset($input['allow_comments']) ? intval($input['allow_comments']) : null;
$hasActive = array_key_exists('active', $input);
$requestedActive = $hasActive ? intval($input['active']) : null;

// scheduled publish: accept created_at
$createdAt = null;
$isFuture = false;
if (array_key_exists('created_at', $input)) {
    $createdAt = trim((string)($input['created_at'] ?? ''));
    if ($createdAt !== '') {
        if (!preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/', $createdAt)) {
            error('Invalid date format, expected YYYY-MM-DD HH:MM:SS', 400, 'VALIDATION_ERROR');
        }
        $isFuture = strtotime($createdAt) > time();
    }
}

// Handle slug - if not provided or empty string, set to null (use ID as URL)
$slug = null;
if (array_key_exists('slug', $input)) {
    $slug = trim((string)$input['slug']);
    if ($slug === '') {
        $slug = null;
    }
}

// Validate input (no database connection needed)
if ($id <= 0) {
    error('Invalid post ID', 400, 'VALIDATION_ERROR');
}

if (array_key_exists('post_type', $input) && !in_array($postType, PT_POST_TYPES, true)) {
    error('Invalid post type', 400, 'VALIDATION_ERROR');
}

if ($allowComments !== null && !in_array($allowComments, [0, 1])) {
    error('Invalid comment switch value', 400, 'VALIDATION_ERROR');
}

if ($hasActive && !in_array($requestedActive, [0, 1], true)) {
    error('Invalid active value (expected 0 or 1)', 400, 'VALIDATION_ERROR');
}

if (!is_array($coverMedia)) {
    error('Invalid cover media format', 400, 'VALIDATION_ERROR');
}

try {
    $pdo = getDB();
    ensurePostTypeSchema($pdo);

    // Validate slug (if provided, need database connection to check for duplicates)
    if ($slug !== null && $slug !== '') {
        // Check slug format: only allow letters, numbers, hyphens and underscores
        if (!preg_match('/^[a-zA-Z0-9_-]+$/', $slug)) {
            error('URL slug can only contain letters, numbers, hyphens and underscores', 400, 'VALIDATION_ERROR');
        }
        // Check if slug is already used by another post
        $slugCheckStmt = $pdo->prepare("SELECT id FROM pt_posts WHERE slug = ? AND id != ?");
        $slugCheckStmt->execute([$slug, $id]);
        if ($slugCheckStmt->fetch()) {
            error('URL slug already exists', 409, 'SLUG_CONFLICT');
        }
    }

    // Check if post exists (fetch all patchable columns so omitted fields stay intact)
    $checkStmt = $pdo->prepare("SELECT id, user_id, tag, post_type, page_style, title, slug, summary, cover_media, content, allow_comments, active, created_at FROM pt_posts WHERE id = ?");
    $checkStmt->execute([$id]);
    $oldPost = $checkStmt->fetch();

    if (!$oldPost) {
        notFound('Post not found');
    }

    // Role-based authorization check
    if ((int)($currentUser['role'] ?? 2) !== 1) {
        if ((int)$oldPost['user_id'] !== (int)$currentUser['id']) {
            forbidden('You do not have permission to edit this post');
        }
    }

    $oldTag = $oldPost['tag'];

    // Preserve omitted fields (true PATCH semantics — safe for Agent/MCP partial updates)
    if (!array_key_exists('post_type', $input)) {
        $postType = $oldPost['post_type'];
    }
    if (!$hasTitle) {
        $title = (string)($oldPost['title'] ?? '');
    }
    if (!$hasContent) {
        $content = (string)($oldPost['content'] ?? '');
    }
    if (!$hasPageStyle) {
        $pageStyle = $oldPost['page_style'];
    } elseif ($pageStyle === '') {
        $pageStyle = null;
    }

    if (!array_key_exists('tag', $input)) {
        $tagValue = ($oldPost['tag'] !== null && $oldPost['tag'] !== '') ? $oldPost['tag'] : null;
    } else {
        $tagValue = $tag !== '' ? $tag : null;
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

    if ($postType === 'tweet') {
        $title = '';
        if (!hasPostContent($content)) {
            error('Tweet content cannot be empty', 400, 'VALIDATION_ERROR');
        }
    } elseif (empty($title)) {
        error('Post title cannot be empty', 400, 'VALIDATION_ERROR');
    }

    if ($allowComments === null) {
        $allowComments = $oldPost['allow_comments'];
    }

    if (!array_key_exists('summary', $input)) {
        $summary = $oldPost['summary'] ?? '';
    }

    if (!array_key_exists('cover_media', $input)) {
        $coverMedia = json_decode($oldPost['cover_media'] ?? '[]', true);
        if (!is_array($coverMedia)) {
            $coverMedia = [];
        }
    }

    if (($postType === 'big-picture' || $postType === 'works') && count($coverMedia) === 0) {
        error($postType === 'works'
            ? 'Work post requires at least one media file'
            : 'Big-picture post requires at least one cover media file', 400, 'VALIDATION_ERROR');
    }

    // Handle final slug value
    if (!array_key_exists('slug', $input)) {
        $slug = $oldPost['slug'];
    } elseif ($slug === '' || $slug === null) {
        $slug = null;
    } elseif ($slug === $oldPost['slug']) {
        $slug = $oldPost['slug'];
    }

    // Update post — preserve existing active state unless explicitly changed or scheduled for the future
    if ($isFuture) {
        $active = 0;
    } elseif ($hasActive) {
        $active = $requestedActive;
    } else {
        $active = (int)$oldPost['active'];
    }
    $sql = "UPDATE pt_posts SET tag = ?, post_type = ?, page_style = ?, title = ?, slug = ?, summary = ?, cover_media = ?, content = ?, allow_comments = ?, active = ?, created_at = ?, updated_at = NOW() WHERE id = ?";
    $stmt = $pdo->prepare($sql);
    $stmt->execute([
        $tagValue,
        $postType,
        $pageStyle,
        $title,
        $slug,
        $summary,
        json_encode(array_values($coverMedia), JSON_UNESCAPED_UNICODE),
        $content,
        $allowComments,
        $active,
        ($createdAt !== null && $createdAt !== '') ? $createdAt : $oldPost['created_at'],
        $id
    ]);

    // Update old and new tag counts
    if ($oldTag !== null && $oldTag !== '' && $oldTag !== $tagValue) {
        $updateOldTag = $pdo->prepare("UPDATE pt_tags SET post_count = (SELECT COUNT(*) FROM pt_posts WHERE tag = ?) WHERE tag = ?");
        $updateOldTag->execute([$oldTag, $oldTag]);
    }
    if ($tagValue !== null) {
        $updateNewTag = $pdo->prepare("UPDATE pt_tags SET post_count = (SELECT COUNT(*) FROM pt_posts WHERE tag = ?) WHERE tag = ?");
        $updateNewTag->execute([$tagValue, $tagValue]);
    }

    success([
        'id'     => $id,
        'slug'   => $slug,
        'active' => $active,
    ], 'Post updated successfully');

} catch (PDOException $e) {
    error_log('[peachtrees] Failed to update post: ' . $e->getMessage());
    serverError('Failed to update post');
}
