<?php
/**
 * PeachtreesCMS API - Environment Loader
 *
 * Loaded idempotently by both cors.php and config.php so .env / .env.local
 * values (e.g. CORS_ALLOWED_ORIGINS, APP_DEBUG) are available before CORS
 * headers are emitted, without parsing files more than once per request.
 */

if (!defined('PT_ENV_LOADED')) {
    define('PT_ENV_LOADED', true);

    if (!function_exists('loadEnv')) {
        function loadEnv(string $file): bool {
            if (!file_exists($file)) {
                return false;
            }

            $lines = file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
            if ($lines === false) {
                return false;
            }

            foreach ($lines as $line) {
                if (strpos(trim($line), '#') === 0) {
                    continue;
                }

                if (strpos($line, '=') !== false) {
                    list($key, $value) = explode('=', $line, 2);
                    $key = trim($key);
                    $value = trim($value);

                    if ((strpos($value, '"') === 0 && strrpos($value, '"') === strlen($value) - 1) ||
                        (strpos($value, "'") === 0 && strrpos($value, "'") === strlen($value) - 1)) {
                        $value = substr($value, 1, -1);
                    }

                    $_ENV[$key] = $value;
                    putenv("$key=$value");
                }
            }
            return true;
        }
    }

    // Search pt_api/ and up to 3 parent directories (shared-hosting support)
    $searchDirs = [__DIR__];
    $parent = __DIR__;
    for ($i = 0; $i < 3; $i++) {
        $next = dirname($parent);
        if ($next === $parent) {
            break;
        }
        $searchDirs[] = $next;
        $parent = $next;
    }

    foreach ($searchDirs as $dir) {
        if (loadEnv($dir . '/.env')) {
            break;
        }
    }

    // .env.local in pt_api/ overrides for local development
    loadEnv(__DIR__ . '/.env.local');
}
