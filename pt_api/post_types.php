<?php
/**
 * PeachtreesCMS API - Post Type & Reserved Category Helpers
 *
 * Supported post types:
 *   - normal       : standard blog article
 *   - big-picture  : full-screen hero cover article
 *   - tweet        : untitled short note shown inline in feed with horizontal image strip
 *   - works        : gallery work collected under reserved tag 'works' (作品), shown in masonry view
 */

if (!defined('PT_WORKS_TAG')) {
    define('PT_WORKS_TAG', 'works');
}

if (!defined('PT_WORKS_DEFAULT_NAME')) {
    define('PT_WORKS_DEFAULT_NAME', '作品');
}

if (!defined('PT_POST_TYPES')) {
    define('PT_POST_TYPES', ['normal', 'big-picture', 'tweet', 'works']);
}

if (!function_exists('ensurePostTypeSchema')) {
    /**
     * Idempotently migrate legacy installs:
     *   1. Widen pt_posts.post_type from ENUM('normal','big-picture') to VARCHAR(32)
     *   2. Ensure reserved category ('works', '作品') exists in pt_tags
     * Runs once and records schema_post_types_v2 = '1' in pt_options to avoid per-request DDL.
     */
    function ensurePostTypeSchema(PDO $pdo): void {
        static $checked = false;
        if ($checked) {
            return;
        }
        $checked = true;

        try {
            $optStmt = $pdo->prepare("SELECT option_value FROM pt_options WHERE option_key = 'schema_post_types_v2' LIMIT 1");
            $optStmt->execute();
            if ($optStmt->fetchColumn() === '1') {
                return;
            }

            // 1. Widen post_type column if still using legacy ENUM
            $colStmt = $pdo->query("SHOW COLUMNS FROM pt_posts LIKE 'post_type'");
            $col = $colStmt ? $colStmt->fetch(PDO::FETCH_ASSOC) : null;
            if ($col && isset($col['Type']) && stripos((string)$col['Type'], 'enum(') === 0) {
                $pdo->exec(
                    "ALTER TABLE pt_posts MODIFY COLUMN `post_type` varchar(32) " .
                    "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'normal' " .
                    "COMMENT '文章类型: normal/big-picture/tweet/works'"
                );
            }

            // 2. Ensure reserved 'works' category exists
            $tagStmt = $pdo->prepare("SELECT id FROM pt_tags WHERE tag = ? LIMIT 1");
            $tagStmt->execute([PT_WORKS_TAG]);
            if (!$tagStmt->fetch()) {
                $insTag = $pdo->prepare("INSERT INTO pt_tags (tag, display_name, page_style, post_count) VALUES (?, ?, NULL, 0)");
                $insTag->execute([PT_WORKS_TAG, PT_WORKS_DEFAULT_NAME]);
            }

            // 3. Mark migration completed
            $markStmt = $pdo->prepare(
                "INSERT INTO pt_options (option_key, option_value) VALUES ('schema_post_types_v2', '1') " .
                "ON DUPLICATE KEY UPDATE option_value = '1'"
            );
            $markStmt->execute();
        } catch (Throwable $e) {
            error_log('[peachtrees] ensurePostTypeSchema failed: ' . $e->getMessage());
        }
    }
}

if (!function_exists('postFallbackTitle')) {
    /**
     * Build a readable fallback title for untitled posts (e.g. tweet mode)
     * for admin lists, prev/next nav, comments table, and RSS items.
     */
    function postFallbackTitle(?string $title, ?string $content = '', int $id = 0, int $maxLen = 40): string {
        $cleanTitle = trim((string)$title);
        if ($cleanTitle !== '') {
            return $cleanTitle;
        }
        $plain = trim((string)preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags((string)$content), ENT_QUOTES | ENT_HTML5, 'UTF-8')));
        if ($plain !== '') {
            $slice = function_exists('mb_substr') ? mb_substr($plain, 0, $maxLen, 'UTF-8') : substr($plain, 0, $maxLen);
            $len = function_exists('mb_strlen') ? mb_strlen($plain, 'UTF-8') : strlen($plain);
            return $len > $maxLen ? ($slice . '...') : $slice;
        }
        return $id > 0 ? ('#' . $id) : 'Tweet';
    }
}

if (!function_exists('hasPostContent')) {
    /** Return true when HTML content has visible text or embedded media (img/video/audio). */
    function hasPostContent(?string $html): bool {
        $raw = (string)$html;
        if (trim(strip_tags($raw)) !== '') {
            return true;
        }
        return preg_match('/<(img|video|audio)\b/i', $raw) === 1;
    }
}
