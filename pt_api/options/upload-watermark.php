<?php
/**
 * PeachtreesCMS API - Upload Watermark PNG
 * POST /api/options/upload-watermark.php
 * Requires admin privileges
 *
 * 保存水印 PNG 到 content/watermark/watermark.png（固定文件名覆盖），
 * 独立于 UPLOAD_DIR，避免被媒体库扫描或再次叠加水印。
 */

require_once __DIR__ . '/../cors.php';
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../auth.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    error('Method not allowed', 405);
}

requireAdmin();

// 兼容 file 与 files[] 两种表单键
$source = $_FILES['file'] ?? ($_FILES['files'] ?? null);
if (!$source || !isset($source['name'])) {
    error('No watermark image received');
}

// 多文件表单时取第一个
$name = is_array($source['name']) ? ($source['name'][0] ?? '') : $source['name'];
$tmpName = is_array($source['tmp_name']) ? ($source['tmp_name'][0] ?? '') : $source['tmp_name'];
$errCode = is_array($source['error']) ? ($source['error'][0] ?? UPLOAD_ERR_NO_FILE) : $source['error'];
$size = is_array($source['size']) ? ($source['size'][0] ?? 0) : $source['size'];

if ((int)$errCode !== UPLOAD_ERR_OK) {
    error('Upload failed (error code: ' . (int)$errCode . ')');
}
if ((int)$size === 0 || !is_uploaded_file((string)$tmpName)) {
    error('Uploaded file is empty');
}
if (!function_exists('finfo_open')) {
    serverError('Server configuration error: fileinfo extension not enabled');
}

$finfo = finfo_open(FILEINFO_MIME_TYPE);
$mime = $finfo ? finfo_file($finfo, $tmpName) : false;
if ($finfo) {
    finfo_close($finfo);
}
if ($mime !== 'image/png') {
    error('Watermark image must be a PNG file');
}

// 校验能被 GD 正常解码（防止伪造 MIME）
if (!function_exists('imagecreatefrompng')) {
    serverError('Server configuration error: GD extension not enabled');
}
$probe = @imagecreatefrompng($tmpName);
if (!$probe) {
    error('Invalid PNG image');
}
imagedestroy($probe);

$projectRoot = dirname(__DIR__, 2);
$watermarkDir = $projectRoot . '/content/watermark';
$relativePath = 'content/watermark/watermark.png';
$absolutePath = $watermarkDir . '/watermark.png';

if (!is_dir($watermarkDir)) {
    if (!@mkdir($watermarkDir, 0777, true) && !is_dir($watermarkDir)) {
        serverError('Failed to create watermark directory');
    }
}
if (!is_writable($watermarkDir)) {
    serverError('Watermark directory is not writable');
}
if (!@move_uploaded_file($tmpName, $absolutePath)) {
    error_log('[peachtrees] Failed to save watermark PNG to ' . $absolutePath);
    serverError('Failed to save watermark image');
}
@chmod($absolutePath, 0644);

success([
    'path' => $relativePath,
    'url'  => $relativePath,
], 'Watermark image uploaded');
