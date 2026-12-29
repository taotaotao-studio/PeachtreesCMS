<?php
/**
 * PeachtreesCMS API - Revoke API Token (Session Admin Only)
 * POST/DELETE /api/tokens/revoke.php
 * Body: { "id": 1 }
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST' && $_SERVER['REQUEST_METHOD'] !== 'DELETE') {
    error('Method not allowed', 405, 'METHOD_NOT_ALLOWED');
}

// Session-only admin endpoint
requireAdmin();

$input = getJsonInput() ?: [];
$id = (int)($input['id'] ?? 0);
if ($id <= 0) {
    error('Invalid token ID', 400, 'VALIDATION_ERROR');
}

try {
    $pdo = getDB();
    ensureApiTokensTable($pdo);

    $checkStmt = $pdo->prepare("SELECT id, revoked_at FROM pt_api_tokens WHERE id = ? LIMIT 1");
    $checkStmt->execute([$id]);
    $row = $checkStmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        notFound('API token not found');
    }

    if ($row['revoked_at'] === null) {
        $stmt = $pdo->prepare("UPDATE pt_api_tokens SET revoked_at = NOW() WHERE id = ?");
        $stmt->execute([$id]);
    }

    success(['id' => $id], 'API token revoked successfully');
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to revoke API token: ' . $e->getMessage());
    serverError('Failed to revoke API token');
}
