<?php
/**
 * PeachtreesCMS API - List API Tokens (Session Admin Only)
 * GET /api/tokens/index.php
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    error('Method not allowed', 405, 'METHOD_NOT_ALLOWED');
}

// Session-only admin endpoint (Bearer tokens are automatically rejected)
requireAdmin();

try {
    $pdo = getDB();
    ensureApiTokensTable($pdo);

    $stmt = $pdo->query("
        SELECT
            t.id,
            t.user_id,
            t.name,
            t.token_prefix,
            t.scopes,
            t.expires_at,
            t.last_used_at,
            t.revoked_at,
            t.created_at,
            u.username,
            u.nickname
        FROM pt_api_tokens t
        INNER JOIN pt_users u ON u.id = t.user_id
        ORDER BY t.revoked_at IS NOT NULL ASC, t.created_at DESC, t.id DESC
    ");
    $rows = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];

    $tokens = [];
    $now = time();
    foreach ($rows as $row) {
        $isRevoked = $row['revoked_at'] !== null;
        $isExpired = !$isRevoked && $row['expires_at'] !== null && strtotime((string)$row['expires_at']) <= $now;
        $tokens[] = [
            'id'           => (int)$row['id'],
            'user_id'      => (int)$row['user_id'],
            'username'     => $row['username'],
            'nickname'     => $row['nickname'] ?: $row['username'],
            'name'         => $row['name'],
            'token_prefix' => $row['token_prefix'],
            'scopes'       => parseTokenScopes($row['scopes']),
            'expires_at'   => $row['expires_at'],
            'last_used_at' => $row['last_used_at'],
            'revoked_at'   => $row['revoked_at'],
            'created_at'   => $row['created_at'],
            'status'       => $isRevoked ? 'revoked' : ($isExpired ? 'expired' : 'active'),
        ];
    }

    success([
        'tokens'           => $tokens,
        'available_scopes' => PT_API_SCOPES,
        'default_scopes'   => PT_API_DEFAULT_AGENT_SCOPES,
    ]);
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to list API tokens: ' . $e->getMessage());
    serverError('Failed to list API tokens');
}
