<?php
/**
 * PeachtreesCMS API - CORS Configuration
 */

require_once __DIR__ . '/env.php';

// Explicit allowed origins from environment variable (comma-separated)
$allowedOrigins = [];
$envOrigins = ($_ENV['CORS_ALLOWED_ORIGINS'] ?? getenv('CORS_ALLOWED_ORIGINS')) ?: '';
if ($envOrigins !== '') {
    foreach (explode(',', (string)$envOrigins) as $item) {
        $item = trim($item);
        if ($item !== '') {
            $allowedOrigins[] = $item;
        }
    }
}

// Localhost origin reflection is only enabled in debug mode (APP_DEBUG=1/true)
$appDebugRaw = strtolower(trim((string)(($_ENV['APP_DEBUG'] ?? getenv('APP_DEBUG')) ?: '0')));
$isAppDebug = in_array($appDebugRaw, ['1', 'true', 'on', 'yes'], true);

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';

// Caching proxies must not serve one origin's CORS headers to another.
header('Vary: Origin');

if ($origin !== '' && in_array($origin, $allowedOrigins, true)) {
    header("Access-Control-Allow-Origin: $origin");
} elseif ($isAppDebug && $origin !== '' && preg_match('#^https?://localhost(:\d+)?$#', $origin)) {
    // Development only: reflect localhost origin so cross-port credentials work
    header("Access-Control-Allow-Origin: $origin");
}
// Unknown origins: no ACAO header at all -> browser blocks the cross-origin read

// Allowed HTTP methods
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');

// Allowed request headers
header('Access-Control-Allow-Headers: Content-Type, X-Requested-With, Authorization');

// Allow credentials (cookies)
header('Access-Control-Allow-Credentials: true');

// Preflight request cache time (seconds)
header('Access-Control-Max-Age: 86400');

// Handle OPTIONS preflight request
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}
