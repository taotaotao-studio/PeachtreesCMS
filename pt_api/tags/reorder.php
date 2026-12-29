<?php
/**
 * PeachtreesCMS API - Reorder Tags
 * POST /api/tags/reorder.php
 * Body: { "ids": [3, 1, 2, 4] }
 * Requires admin privileges
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';
require_once __DIR__ . '/../post_types.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST' && $_SERVER['REQUEST_METHOD'] !== 'PUT') {
    error('Method not allowed', 405);
}

requireAdmin('tags:write');

$input = getJsonInput();
$ids = $input['ids'] ?? null;

if (!is_array($ids) || count($ids) === 0) {
    error('Invalid tag order list');
}

$cleanIds = [];
foreach ($ids as $rawId) {
    $id = intval($rawId);
    if ($id > 0 && !in_array($id, $cleanIds, true)) {
        $cleanIds[] = $id;
    }
}

if (count($cleanIds) === 0) {
    error('Invalid tag order list');
}

try {
    $pdo = getDB();
    ensurePostTypeSchema($pdo);

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare("UPDATE pt_tags SET sort_order = ? WHERE id = ?");
        $order = 1;
        foreach ($cleanIds as $id) {
            $stmt->execute([$order++, $id]);
        }
        $pdo->commit();
    } catch (Exception $e) {
        $pdo->rollBack();
        throw $e;
    }

    success(null, 'Tag order updated successfully');
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to reorder tags: ' . $e->getMessage());
    serverError('Failed to reorder tags');
}
