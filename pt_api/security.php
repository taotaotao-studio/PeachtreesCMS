<?php
/**
 * PeachtreesCMS API - Security helpers (atomic file-based rate limiting)
 *
 * File-based fixed-window rate limiter using flock() over a single fopen('c+')
 * handle so concurrent requests cannot race between read and write.
 * Counters live in pt_api/rate_limits/ (override with RATE_LIMIT_DIR in .env).
 */

if (!function_exists('ptRateLimitDir')) {
    function ptRateLimitDir(): string {
        global $projectRoot;
        $dir = trim((string)($_ENV['RATE_LIMIT_DIR'] ?? ''));
        if ($dir !== '') {
            if (!preg_match('/^(\/|[a-zA-Z]:[\/\\\\])/', $dir)) {
                $dir = $projectRoot . '/' . $dir;
            }
        } else {
            $dir = __DIR__ . '/rate_limits';
        }
        if (!is_dir($dir)) {
            @mkdir($dir, 0755, true);
        }
        if (is_dir($dir)) {
            $guard = $dir . '/.htaccess';
            if (!file_exists($guard)) {
                @file_put_contents($guard,
                    "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n" .
                    "<IfModule !mod_authz_core.c>\n  Order allow,deny\n  Deny from all\n</IfModule>\n");
            }
        }
        return $dir;
    }
}

if (!function_exists('ptClientIp')) {
    /** Client IP for rate-limit keys. REMOTE_ADDR only — never trust proxy headers. */
    function ptClientIp(): string {
        return $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    }
}

if (!function_exists('ptRateLimitGc')) {
    /** Opportunistically prune stale counter files (1% chance per call). */
    function ptRateLimitGc(string $dir, int $maxAgeSec): void {
        if (mt_rand(1, 100) !== 1) {
            return;
        }
        $cutoff = time() - max($maxAgeSec, 3600);
        $files = @glob($dir . '/*.json');
        if (!is_array($files)) {
            return;
        }
        foreach ($files as $f) {
            $mtime = @filemtime($f);
            if ($mtime !== false && $mtime < $cutoff) {
                @unlink($f);
            }
        }
    }
}

if (!function_exists('ptRateLimitCheck')) {
    /**
     * Fixed-window limiter check (atomic shared/exclusive lock).
     * Returns true when fewer than $max attempts are recorded in the active window.
     * Does NOT increment the counter — pair failures with ptRateLimitRecord().
     */
    function ptRateLimitCheck(string $key, int $max, int $windowSec): bool {
        $file = ptRateLimitDir() . '/' . hash('sha256', $key) . '.json';
        if (!is_file($file)) {
            return true;
        }
        $fp = @fopen($file, 'r');
        if ($fp === false) {
            return true;
        }
        try {
            if (!flock($fp, LOCK_SH)) {
                return true;
            }
            $raw = stream_get_contents($fp);
            flock($fp, LOCK_UN);
            $decoded = json_decode((string)$raw, true);
            if (!is_array($decoded) || !isset($decoded['count'], $decoded['start'])) {
                return true;
            }
            if (time() - (int)$decoded['start'] > $windowSec) {
                return true;
            }
            return (int)$decoded['count'] < $max;
        } finally {
            fclose($fp);
        }
    }
}

if (!function_exists('ptRateLimitRecord')) {
    /** Atomically record one attempt for $key inside a single flock() critical section. */
    function ptRateLimitRecord(string $key, int $windowSec): void {
        $dir = ptRateLimitDir();
        $file = $dir . '/' . hash('sha256', $key) . '.json';
        $fp = @fopen($file, 'c+');
        if ($fp === false) {
            return;
        }
        try {
            if (!flock($fp, LOCK_EX)) {
                return;
            }
            $now = time();
            $raw = stream_get_contents($fp);
            $decoded = json_decode((string)$raw, true);
            $data = ['count' => 0, 'start' => $now];
            if (is_array($decoded) && isset($decoded['count'], $decoded['start']) && ($now - (int)$decoded['start'] <= $windowSec)) {
                $data = [
                    'count' => (int)$decoded['count'],
                    'start' => (int)$decoded['start'],
                ];
            }
            $data['count']++;

            rewind($fp);
            ftruncate($fp, 0);
            fwrite($fp, json_encode($data));
            fflush($fp);
            flock($fp, LOCK_UN);
        } finally {
            fclose($fp);
        }
        ptRateLimitGc($dir, $windowSec);
    }
}

if (!function_exists('ptRateLimitConsume')) {
    /**
     * Atomically check AND record one attempt in a single flock() critical section.
     * Returns true when allowed (and increments), false when limit is exceeded.
     */
    function ptRateLimitConsume(string $key, int $max, int $windowSec): bool {
        $dir = ptRateLimitDir();
        $file = $dir . '/' . hash('sha256', $key) . '.json';
        $fp = @fopen($file, 'c+');
        if ($fp === false) {
            return true;
        }
        $allowed = true;
        try {
            if (!flock($fp, LOCK_EX)) {
                return true;
            }
            $now = time();
            $raw = stream_get_contents($fp);
            $decoded = json_decode((string)$raw, true);
            $data = ['count' => 0, 'start' => $now];
            if (is_array($decoded) && isset($decoded['count'], $decoded['start']) && ($now - (int)$decoded['start'] <= $windowSec)) {
                $data = [
                    'count' => (int)$decoded['count'],
                    'start' => (int)$decoded['start'],
                ];
            }
            if ($data['count'] >= $max) {
                $allowed = false;
            } else {
                $data['count']++;
                rewind($fp);
                ftruncate($fp, 0);
                fwrite($fp, json_encode($data));
                fflush($fp);
            }
            flock($fp, LOCK_UN);
        } finally {
            fclose($fp);
        }
        ptRateLimitGc($dir, $windowSec);
        return $allowed;
    }
}
