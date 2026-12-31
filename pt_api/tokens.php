<?php
/**
 * PeachtreesCMS API - Personal Access Token (PAT) Helpers for MCP / Agent Clients
 *
 * Security model:
 *   - Tokens are 256-bit random hex strings prefixed with `pt_`.
 *   - Only the SHA-256 hash is stored in `pt_api_tokens.token_hash` (never plaintext).
 *   - Every token carries an explicit comma-separated scope list.
 *   - Endpoints are fail-closed by default: any endpoint that calls `requireAuth()`
 *     or `requireAdmin()` WITHOUT specifying a scope rejects Bearer tokens.
 */

if (!defined('PT_API_SCOPES')) {
    define('PT_API_SCOPES', [
        'posts:read',
        'posts:write',
        'posts:delete',
        'tags:read',
        'tags:write',
        'media:read',
        'media:write',
        'comments:read',
        'comments:moderate',
        'settings:read',
        'settings:write',
    ]);
}

if (!defined('PT_API_DEFAULT_AGENT_SCOPES')) {
    define('PT_API_DEFAULT_AGENT_SCOPES', [
        'posts:read',
        'posts:write',
        'tags:read',
        'media:read',
        'media:write',
        'comments:read',
        'settings:read',
    ]);
}

if (!defined('PT_API_TOKEN_WRITABLE_OPTIONS')) {
    /**
     * Site option keys that a Bearer token with `settings:write` is allowed to modify.
     * Sensitive/internal keys (mail_publish_secret, plugin_enabled_*, pt_version, schema_*)
     * are strictly excluded and can only be managed by a browser session admin.
     */
    define('PT_API_TOKEN_WRITABLE_OPTIONS', [
        'site_title',
        'site_description',
        'site_url',
        'default_og_image',
        'twitter_site',
        'footer_text',
        'default_lang',
        'show_logo',
        'show_rss',
        'show_archives',
        'show_friend_links',
        'comments_enabled',
        'nav_links',
        'friend_links',
        'max_image_edge',
        'watermark_type',
        'watermark_text',
    ]);
}

if (!defined('PT_API_TOKEN_EXTRA_READABLE_OPTIONS')) {
    /**
     * Additional non-secret option keys readable by a Bearer token with `settings:read`
     * (in addition to the public whitelist in options/index.php).
     */
    define('PT_API_TOKEN_EXTRA_READABLE_OPTIONS', [
        'max_image_edge',
        'watermark_type',
        'watermark_text',
        'watermark_image',
    ]);
}

if (!function_exists('ensureApiTokensTable')) {
    /**
     * Idempotently create `pt_api_tokens` on legacy installs.
     */
    function ensureApiTokensTable(PDO $pdo): void {
        static $checked = false;
        if ($checked) {
            return;
        }
        $checked = true;

        try {
            $pdo->exec("
                CREATE TABLE IF NOT EXISTS `pt_api_tokens` (
                  `id` int NOT NULL AUTO_INCREMENT,
                  `user_id` int NOT NULL,
                  `name` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Token 备注名称',
                  `token_prefix` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Token 前缀用于识别',
                  `token_hash` char(64) CHARACTER SET ascii NOT NULL COMMENT 'SHA-256 哈希',
                  `scopes` varchar(500) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'posts:read,posts:write,tags:read,media:read,media:write,comments:read' COMMENT '逗号分隔权限范围',
                  `expires_at` datetime DEFAULT NULL COMMENT '过期时间，NULL 为永不过期',
                  `last_used_at` datetime DEFAULT NULL COMMENT '最近使用时间',
                  `revoked_at` datetime DEFAULT NULL COMMENT '吊销时间',
                  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
                  PRIMARY KEY (`id`),
                  UNIQUE KEY `uniq_token_hash` (`token_hash`),
                  KEY `idx_user_id` (`user_id`),
                  CONSTRAINT `pt_api_tokens_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `pt_users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            ");
        } catch (Throwable $e) {
            error_log('[peachtrees] ensureApiTokensTable failed: ' . $e->getMessage());
        }
    }
}

if (!function_exists('extractBearerToken')) {
    /**
     * Extract `Authorization: Bearer <token>` across Nginx, Apache CGI/FPM, and built-in PHP.
     */
    function extractBearerToken(): ?string {
        $header = $_SERVER['HTTP_AUTHORIZATION']
            ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
            ?? '';

        if ($header === '' && function_exists('getallheaders')) {
            $headers = getallheaders();
            if (is_array($headers)) {
                foreach ($headers as $k => $v) {
                    if (strcasecmp((string)$k, 'Authorization') === 0) {
                        $header = (string)$v;
                        break;
                    }
                }
            }
        } elseif ($header === '' && function_exists('apache_request_headers')) {
            $headers = apache_request_headers();
            if (is_array($headers)) {
                foreach ($headers as $k => $v) {
                    if (strcasecmp((string)$k, 'Authorization') === 0) {
                        $header = (string)$v;
                        break;
                    }
                }
            }
        }

        $header = trim((string)$header);
        if ($header === '') {
            return null;
        }
        if (preg_match('/^Bearer\s+(.+)$/i', $header, $matches) === 1) {
            $token = trim($matches[1]);
            return $token !== '' ? $token : null;
        }
        return null;
    }
}

if (!function_exists('parseTokenScopes')) {
    /**
     * Normalize a comma-separated string or array of scopes into valid unique scope names.
     *
     * @param string|array|null $raw
     * @return string[]
     */
    function parseTokenScopes(string|array|null $raw): array {
        if (is_string($raw)) {
            $items = explode(',', $raw);
        } elseif (is_array($raw)) {
            $items = $raw;
        } else {
            return [];
        }

        $valid = [];
        foreach ($items as $item) {
            $scope = trim((string)$item);
            if ($scope !== '' && in_array($scope, PT_API_SCOPES, true) && !in_array($scope, $valid, true)) {
                $valid[] = $scope;
            }
        }
        return $valid;
    }
}

if (!function_exists('generateApiToken')) {
    /**
     * Generate a cryptographically random PAT and its SHA-256 hash.
     *
     * @return array{token:string,prefix:string,hash:string}
     */
    function generateApiToken(): array {
        $token = 'pt_' . bin2hex(random_bytes(32));
        return [
            'token'  => $token,
            'prefix' => substr($token, 0, 12),
            'hash'   => hash('sha256', $token),
        ];
    }
}

if (!function_exists('authenticateBearerToken')) {
    /**
     * Validate a plaintext Bearer token against `pt_api_tokens` + live `pt_users` row.
     *
     * @return array{user:array,token:array}|null
     */
    function authenticateBearerToken(PDO $pdo, string $plainToken): ?array {
        // Fast structural check before touching the database
        if (!str_starts_with($plainToken, 'pt_') || strlen($plainToken) < 20 || strlen($plainToken) > 128) {
            return null;
        }

        ensureApiTokensTable($pdo);
        $hash = hash('sha256', $plainToken);

        $stmt = $pdo->prepare("
            SELECT
                t.id AS token_id,
                t.name AS token_name,
                t.token_prefix,
                t.scopes,
                t.expires_at,
                t.last_used_at,
                t.revoked_at,
                u.id AS user_id,
                u.username,
                u.nickname,
                u.email,
                u.role
            FROM pt_api_tokens t
            INNER JOIN pt_users u ON u.id = t.user_id
            WHERE t.token_hash = ?
            LIMIT 1
        ");
        $stmt->execute([$hash]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$row) {
            return null;
        }

        if ($row['revoked_at'] !== null) {
            return null;
        }

        if ($row['expires_at'] !== null && strtotime((string)$row['expires_at']) <= time()) {
            return null;
        }

        // Throttled last_used_at update (at most once per minute)
        try {
            $lastUsed = $row['last_used_at'] ? strtotime((string)$row['last_used_at']) : 0;
            if (time() - $lastUsed >= 60) {
                $upd = $pdo->prepare("UPDATE pt_api_tokens SET last_used_at = NOW() WHERE id = ?");
                $upd->execute([(int)$row['token_id']]);
            }
        } catch (Throwable $e) {
            // Non-fatal: never break API requests on telemetry write failure
        }

        return [
            'user' => [
                'id'       => (int)$row['user_id'],
                'username' => $row['username'],
                'nickname' => $row['nickname'] ?: $row['username'],
                'email'    => $row['email'],
                'role'     => (int)($row['role'] ?? 2),
            ],
            'token' => [
                'id'           => (int)$row['token_id'],
                'name'         => $row['token_name'],
                'token_prefix' => $row['token_prefix'],
                'scopes'       => parseTokenScopes($row['scopes']),
                'expires_at'   => $row['expires_at'],
            ],
        ];
    }
}
