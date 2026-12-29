<?php
/**
 * PeachtreesCMS API - Check Login Status
 * GET /api/auth/check.php
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';

// Only accept GET requests
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    error('Method not allowed', 405);
}

$user = getCurrentUser();
$authCtx = getAuthContext();

// Installer presence — surfaced by the admin UI as a security banner
// (install.php left on a production server is a re-install / overwrite risk)
$installPhpExists = is_file(__DIR__ . '/../install.php');

if ($user) {
    $payload = [
        'loggedIn'         => true,
        'user'             => $user,
        'authMethod'       => $authCtx['method'],
        'scopes'           => $authCtx['scopes'],
        'installPhpExists' => $installPhpExists,
    ];
    if ($authCtx['token'] !== null) {
        $payload['token'] = $authCtx['token'];
    }
    success($payload);
} else {
    success([
        'loggedIn'         => false,
        'user'             => null,
        'authMethod'       => 'none',
        'scopes'           => [],
        'installPhpExists' => $installPhpExists,
    ]);
}
