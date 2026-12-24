<?php
/**
 * PeachtreesCMS API - Post Type & Tag Display Mode Helpers
 *
 * Supported post types:
 *   - normal       : standard blog article (belongs to display_mode='list' category)
 *   - big-picture  : full-screen hero cover article (belongs to display_mode='list' category)
 *   - tweet        : untitled short note shown inline in feed (belongs to display_mode='list' category)
 *   - works        : gallery work item (belongs to any display_mode='works' category, shown in masonry view)
 *
 * Supported tag display modes:
 *   - list         : regular article list category
 *   - works        : portfolio / works masonry category (can create as many as needed: photography, design, games, ...)
 */

if (!defined('PT_POST_TYPES')) {
    define('PT_POST_TYPES', ['normal', 'big-picture', 'tweet', 'works']);
}

if (!defined('PT_TAG_DISPLAY_MODES')) {
    define('PT_TAG_DISPLAY_MODES', ['list', 'works']);
}

if (!function_exists('ensurePostTypeSchema')) {
    /**
     * Idempotently migrate legacy installs to schema v3:
     *   1. Widen pt_posts.post_type from ENUM('normal','big-picture') to VARCHAR(32)
     *   2. Add pt_tags.display_mode ('list' | 'works') and mark legacy 'works' tag as 'works'
     *   3. Add pt_tags.sort_order and seed sequential order for existing tags
     * Records schema_post_types_v3 = '1' in pt_options to avoid per-request DDL.
     */
    function ensurePostTypeSchema(PDO $pdo): void {
        static $checked = false;
        if ($checked) {
            return;
        }
        $checked = true;

        try {
            $optStmt = $pdo->prepare("SELECT option_value FROM pt_options WHERE option_key = 'schema_post_types_v3' LIMIT 1");
            $optStmt->execute();
            if ($optStmt->fetchColumn() === '1') {
                return;
            }

            // 1. Widen pt_posts.post_type if still legacy ENUM
            $colStmt = $pdo->query("SHOW COLUMNS FROM pt_posts LIKE 'post_type'");
            $col = $colStmt ? $colStmt->fetch(PDO::FETCH_ASSOC) : null;
            if ($col && isset($col['Type']) && stripos((string)$col['Type'], 'enum(') === 0) {
                $pdo->exec(
                    "ALTER TABLE pt_posts MODIFY COLUMN `post_type` varchar(32) " .
                    "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'normal' " .
                    "COMMENT '文章类型: normal/big-picture/tweet/works'"
                );
            }

            // 2. Add pt_tags.display_mode if missing
            $modeColStmt = $pdo->query("SHOW COLUMNS FROM pt_tags LIKE 'display_mode'");
            if (!$modeColStmt || !$modeColStmt->fetch(PDO::FETCH_ASSOC)) {
                $pdo->exec(
                    "ALTER TABLE pt_tags ADD COLUMN `display_mode` varchar(32) " .
                    "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'list' " .
                    "COMMENT '展示模式: list/works' AFTER `page_style`"
                );
            }

            // Mark legacy 'works' category (if present) or any category already holding works posts
            $pdo->exec("UPDATE pt_tags SET display_mode = 'works' WHERE tag = 'works'");
            $pdo->exec(
                "UPDATE pt_tags t SET t.display_mode = 'works' " .
                "WHERE EXISTS (SELECT 1 FROM pt_posts p WHERE p.tag = t.tag AND p.post_type = 'works')"
            );

            // 3. Add pt_tags.sort_order if missing
            $sortColStmt = $pdo->query("SHOW COLUMNS FROM pt_tags LIKE 'sort_order'");
            if (!$sortColStmt || !$sortColStmt->fetch(PDO::FETCH_ASSOC)) {
                $pdo->exec(
                    "ALTER TABLE pt_tags ADD COLUMN `sort_order` int NOT NULL DEFAULT '0' " .
                    "COMMENT '菜单排序权重（越小越靠前）' AFTER `display_mode`"
                );
                $pdo->exec("UPDATE pt_tags SET sort_order = id WHERE sort_order = 0");
            }

            // 4. Mark migration completed
            $markStmt = $pdo->prepare(
                "INSERT INTO pt_options (option_key, option_value) VALUES ('schema_post_types_v3', '1') " .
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
