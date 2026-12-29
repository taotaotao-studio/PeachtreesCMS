<?php
/**
 * PeachtreesCMS API - Create API Token (Session Admin Only)
 * POST /api/tokens/create.php
 * Body: { "name": "Claude MCP", "scopes": ["posts:read", "posts:write", ...], "expires_days": 90 }
 *
 * Returns the plaintext token ONCE. Only its SHA-256 hash is persisted.
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    error('Method not allowed', 405, 'METHOD_NOT_ALLOWED');
}

// Session-only admin endpoint
requireAdmin();
$currentUser = getCurrentUser();

$input = getJsonInput() ?: [];
$name = trim((string)($input['name'] ?? ''));
if ($name === '' || mb_strlen($name, 'UTF-8') > 100) {
    error('Token name is required (1-100 characters)', 400, 'VALIDATION_ERROR');
}

$rawScopes = array_key_exists('scopes', $input) ? $input['scopes'] : PT_API_DEFAULT_AGENT_SCOPES;
$scopes = parseTokenScopes($rawScopes);
if (empty($scopes)) {
    error('At least one valid scope is required', 400, 'VALIDATION_ERROR');
}

$expiresAt = null;
if (isset($input['expires_days']) && $input['expires_days'] !== '' && $input['expires_days'] !== null) {
    $days = (int)$input['expires_days'];
    if ($days < 0 || $days > 3650) {
        error('expires_days must be between 0 and 3650', 400, 'VALIDATION_ERROR');
    }
    if ($days > 0) {
        $expiresAt = date('Y-m-d H:i:s', time() + $days * 86400);
    }
}

try {
    $pdo = getDB();
    ensureApiTokensTable($pdo);

    $generated = generateApiToken();
    $scopesStr = implode(',', $scopes);

    $stmt = $pdo->prepare("
        INSERT INTO pt_api_tokens (user_id, name, token_prefix, token_hash, scopes, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, NOW())
    ");
    $stmt->execute([
        (int)$currentUser['id'],
        $name,
        $generated['prefix'],
        $generated['hash'],
        $scopesStr,
        $expiresAt,
    ]);

    $id = (int)$pdo->lastInsertId();

    success([
        'id'           => $id,
        'name'         => $name,
        'token'        => $generated['token'],
        'token_prefix' => $generated['prefix'],
        'scopes'       => $scopes,
        'expires_at'   => $expiresAt,
    ], 'API token created successfully');
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to create API token: ' . $e->getMessage());
    serverError('Failed to create API token');
}
