<?php
/**
 * PeachtreesCMS API - Update Site Settings
 * POST /api/options/update.php
 * Requires admin privileges
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    error('Method not allowed', 405, 'METHOD_NOT_ALLOWED');
}

// Check admin privileges (Bearer tokens require explicit settings:write scope)
requireAdmin('settings:write');

// Get input
$input = json_decode(file_get_contents('php://input'), true);
if (!$input || !is_array($input)) {
    error('Invalid settings data', 400, 'VALIDATION_ERROR');
}

// Basic validation for SEO / sharing fields (applies to both session admin & API tokens)
if (array_key_exists('site_url', $input)) {
    $siteUrl = trim((string)$input['site_url']);
    if ($siteUrl !== '' && !preg_match('#^https?://[^\s/$.?#].[^\s]*$#i', $siteUrl)) {
        error('Invalid site_url (must start with http:// or https://)', 400, 'VALIDATION_ERROR');
    }
    $input['site_url'] = rtrim($siteUrl, '/');
}
if (array_key_exists('twitter_site', $input)) {
    $handle = trim((string)$input['twitter_site']);
    if ($handle !== '') {
        $handle = '@' . ltrim($handle, '@');
        if (!preg_match('/^@[A-Za-z0-9_]{1,30}$/', $handle)) {
            error('Invalid twitter_site handle', 400, 'VALIDATION_ERROR');
        }
    }
    $input['twitter_site'] = $handle;
}
if (array_key_exists('default_og_image', $input)) {
    $img = trim((string)$input['default_og_image']);
    if ($img !== '' && preg_match('/^(javascript|vbscript|data):/i', preg_replace('/[\x00-\x20\x7F]/', '', $img))) {
        error('Invalid default_og_image URL', 400, 'VALIDATION_ERROR');
    }
    $input['default_og_image'] = $img;
}

// When called via Bearer API token, strictly enforce safe option whitelist and value validation
if (isTokenAuth()) {
    $supportedLangs = ['zh-CN', 'en-US', 'ja-JP', 'ko-KR', 'de-DE', 'fr-FR', 'es-ES'];
    foreach ($input as $key => $value) {
        if (!is_string($key) || !in_array($key, PT_API_TOKEN_WRITABLE_OPTIONS, true)) {
            forbidden("API tokens are not allowed to modify option: {$key}", 'OPTION_NOT_ALLOWED');
        }
        if ($key === 'default_lang' && !in_array((string)$value, $supportedLangs, true)) {
            error('Unsupported default_lang value', 400, 'VALIDATION_ERROR');
        }
        if ($key === 'max_image_edge') {
            $edge = (int)$value;
            if ($edge < 320 || $edge > 8192) {
                error('max_image_edge must be between 320 and 8192', 400, 'VALIDATION_ERROR');
            }
            $input[$key] = (string)$edge;
        }
        if ($key === 'watermark_type' && !in_array((string)$value, ['none', 'text', 'image'], true)) {
            error('Invalid watermark_type (expected none, text, or image)', 400, 'VALIDATION_ERROR');
        }
        if (in_array($key, ['show_logo', 'show_rss', 'show_archives', 'show_friend_links', 'comments_enabled'], true)) {
            $input[$key] = ($value === true || $value === 1 || $value === '1') ? '1' : '0';
        }
    }
}

try {
    $pdo = getDB();
    $pdo->beginTransaction();
    
    $stmt = $pdo->prepare("INSERT INTO pt_options (option_key, option_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE option_value = ?");
    
    foreach ($input as $key => $value) {
        $stmt->execute([$key, (string)$value, (string)$value]);
    }
    
    $pdo->commit();
    success(['updated_keys' => array_keys($input)], 'Settings saved successfully');
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('[peachtrees] Failed to save settings: ' . $e->getMessage());
    serverError('Failed to save settings');
}
