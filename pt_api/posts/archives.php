<?php
/**
 * PeachtreesCMS API - Post Archives by Year
 * GET /api/posts/archives.php
 *
 * Returns published non-works post counts grouped by year (descending).
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../post_types.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    error('Method not allowed', 405);
}

try {
    $pdo = getDB();
    ensurePostTypeSchema($pdo);

    $sql = "SELECT YEAR(created_at) AS year, COUNT(*) AS count
            FROM pt_posts
            WHERE active = 1
              AND post_type != 'works'
              AND created_at IS NOT NULL
            GROUP BY YEAR(created_at)
            ORDER BY year DESC";
    $stmt = $pdo->query($sql);
    $rows = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];

    $archives = [];
    foreach ($rows as $row) {
        $y = (int)($row['year'] ?? 0);
        if ($y > 0) {
            $archives[] = [
                'year' => $y,
                'count' => (int)$row['count']
            ];
        }
    }

    success($archives);
} catch (PDOException $e) {
    error_log('[peachtrees] Failed to get post archives: ' . $e->getMessage());
    serverError('Failed to get post archives');
}
