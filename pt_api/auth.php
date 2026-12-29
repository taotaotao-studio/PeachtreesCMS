<?php
/**
 * PeachtreesCMS API - Authentication Middleware
 * Uses Session for authentication
 *
 * The database is the SINGLE authority for identity and role (fail-closed):
 * a session that no longer maps to a live `pt_users` row is treated as NOT
 * logged in, and a database failure likewise yields "not logged in". The
 * `role` kept in the session is NEVER trusted as an authority.
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/tokens.php';

/**
 * Per-request authentication context (populated by getCurrentUser()).
 *
 * @return array{method:string,scopes:string[],token:array|null,bearer_present:bool}
 */
function &_ptAuthState(): array {
    static $state = [
        'loaded'         => false,
        'cached_uid'     => null,
        'user'           => null,
        'method'         => 'none',
        'scopes'         => [],
        'token'          => null,
        'bearer_present' => false,
    ];
    return $state;
}

/**
 * Resolve the current user from Bearer API Token (preferred when header is present)
 * or PHP Session, consulting the database as the SINGLE authority (fail-closed).
 *
 * Rules:
 *   1. Authorization: Bearer <token> present -> validate exclusively against
 *      `pt_api_tokens` + `pt_users` (never fall back to a session cookie on bad token).
 *   2. Otherwise, check `$_SESSION['uid']` against `pt_users` (syncing session keys).
 *   3. Database error -> fail closed and return null.
 *
 * @return array|null User info `{id, username, nickname, email, role}` or null.
 */
function getCurrentUser(bool $forceRefresh = false): ?array {
    $state = &_ptAuthState();

    // 1. Check Bearer token first (stateless Agent / MCP clients)
    $bearer = extractBearerToken();
    if ($bearer !== null) {
        if (!$forceRefresh && $state['loaded'] && $state['bearer_present']) {
            return $state['user'];
        }
        $state['loaded'] = true;
        $state['bearer_present'] = true;
        $state['cached_uid'] = null;
        $state['user'] = null;
        $state['method'] = 'none';
        $state['scopes'] = [];
        $state['token'] = null;

        try {
            $pdo = getDB();
            $auth = authenticateBearerToken($pdo, $bearer);
            if ($auth !== null) {
                $state['user'] = $auth['user'];
                $state['method'] = 'token';
                $state['scopes'] = $auth['token']['scopes'];
                $state['token'] = $auth['token'];
                return $auth['user'];
            }
        } catch (Throwable $e) {
            error_log('[auth] Bearer token DB failure: ' . $e->getMessage());
        }
        return null;
    }

    // 2. Fall back to browser PHP Session
    if (!isset($_SESSION['uid'])) {
        $state['loaded'] = true;
        $state['bearer_present'] = false;
        $state['cached_uid'] = null;
        $state['user'] = null;
        $state['method'] = 'none';
        $state['scopes'] = [];
        $state['token'] = null;
        return null;
    }

    $uid = (int)$_SESSION['uid'];
    if (!$forceRefresh && $state['loaded'] && !$state['bearer_present'] && $state['cached_uid'] === $uid) {
        return $state['user'];
    }

    try {
        $pdo = getDB();
        $stmt = $pdo->prepare("SELECT id, username, nickname, email, role FROM pt_users WHERE id = ?");
        $stmt->execute([$uid]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($user) {
            $_SESSION['uid'] = $user['id'];
            $_SESSION['user'] = $user['username'];
            $_SESSION['role'] = (int)($user['role'] ?? 2);
            $resolved = [
                'id'       => (int)$user['id'],
                'username' => $user['username'],
                'nickname' => $user['nickname'] ?: $user['username'],
                'email'    => $user['email'],
                'role'     => (int)($user['role'] ?? 2),
            ];
            $state['loaded'] = true;
            $state['bearer_present'] = false;
            $state['cached_uid'] = $uid;
            $state['user'] = $resolved;
            $state['method'] = 'session';
            $state['scopes'] = PT_API_SCOPES;
            $state['token'] = null;
            return $resolved;
        }

        unset($_SESSION['uid'], $_SESSION['user'], $_SESSION['role']);
        $state['loaded'] = true;
        $state['bearer_present'] = false;
        $state['cached_uid'] = null;
        $state['user'] = null;
        $state['method'] = 'none';
        $state['scopes'] = [];
        $state['token'] = null;
        return null;
    } catch (Throwable $e) {
        error_log('[auth] getCurrentUser DB failure: ' . $e->getMessage());
        $state['loaded'] = false;
        $state['cached_uid'] = null;
        $state['user'] = null;
        $state['method'] = 'none';
        $state['scopes'] = [];
        $state['token'] = null;
        return null;
    }
}

/**
 * Return current authentication context `{method, scopes, token}`.
 */
function getAuthContext(): array {
    getCurrentUser();
    $state = &_ptAuthState();
    return [
        'method' => $state['method'],
        'scopes' => $state['scopes'],
        'token'  => $state['token'],
    ];
}

/**
 * True when the current request authenticated via Bearer API token.
 */
function isTokenAuth(): bool {
    return getAuthContext()['method'] === 'token';
}

/**
 * Check whether the current authenticated caller has the given scope.
 * Browser sessions implicitly hold all scopes; API tokens are restricted to their granted scopes.
 */
function hasScope(string $scope): bool {
    $ctx = getAuthContext();
    if ($ctx['method'] === 'session') {
        return true;
    }
    if ($ctx['method'] === 'token') {
        return in_array($scope, $ctx['scopes'], true);
    }
    return false;
}

/**
 * Require user to be logged in.
 *
 * Fail-closed for API tokens:
 *   - If $requiredScope is NULL, Bearer API tokens are REJECTED (session-only endpoint).
 *   - If $requiredScope is specified, Bearer tokens must carry that scope.
 *
 * @param string|null $requiredScope Scope required when authenticating with a Bearer token
 * @return array User info
 */
function requireAuth(?string $requiredScope = null): array {
    $user = getCurrentUser();
    $state = &_ptAuthState();

    if (!$user) {
        require_once __DIR__ . '/response.php';
        if ($state['bearer_present']) {
            unauthorized('Invalid, expired, or revoked API token', 'INVALID_TOKEN');
        }
        unauthorized('Please login first', 'UNAUTHORIZED');
    }

    if ($state['method'] === 'token') {
        require_once __DIR__ . '/response.php';
        if ($requiredScope === null) {
            forbidden('API tokens are not permitted on this endpoint', 'TOKEN_NOT_ALLOWED');
        }
        if (!in_array($requiredScope, $state['scopes'], true)) {
            forbidden("API token missing required scope: {$requiredScope}", 'INSUFFICIENT_SCOPE');
        }
    }

    return $user;
}

/**
 * Check if user is admin (role = 1)
 * @return bool
 */
function isAdmin(): bool {
    $user = getCurrentUser();
    return $user && (int)($user['role'] ?? 2) === 1;
}

/**
 * Require admin privileges (and scope if called with a Bearer token).
 * Passing null for $requiredScope makes the endpoint session-only.
 */
function requireAdmin(?string $requiredScope = null): void {
    requireAuth($requiredScope);
    if (!isAdmin()) {
        require_once __DIR__ . '/response.php';
        forbidden('Admin privileges required', 'FORBIDDEN');
    }
}
