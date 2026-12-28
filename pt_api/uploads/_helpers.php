<?php
/**
 * PeachtreesCMS API - Media Upload Helpers
 *
 * 三个上传端点（posts/upload-media.php、posts/upload-bigpicture.php、
 * media/upload.php）原本各自手写一份 MIME 白名单、一份 normalizeUploadFiles()
 * 和一套错误文案，三份互相不一致（见 OPTIMIZATION-SUGGESTIONS.md P-08）。
 * 本文件是这些逻辑的**单一事实来源**：白名单、文件数组规范化、校验顺序、
 * 错误文案、落盘与落库都在这里实现，端点只负责鉴权和响应形状。
 *
 * 统一后的处理顺序（三个端点完全一致）：
 *   1. 取文件 -> 2. 逐个校验（PHP 错误码 / 空文件 / MIME 白名单）
 *   -> 3. 检查并创建目标目录 -> 4. 落盘 -> 5. 落库
 * 校验先于任何文件系统写入，因此"类型不合法的文件"不会再在半个批次已经落盘之后才报错
 * （原先 bigpicture / media 两个端点是先做目录守卫再校验类型，上传目录不可用时
 * 任何请求都塌陷成 500，而不是给出准确的 400）。
 *
 * 注意：本文件只做"校验 + 落盘"，**尚未**实现 P-09 要求的整批事务回滚 ——
 * move_uploaded_file() 中途失败时，此前已落盘的文件仍会留在磁盘上。
 */

require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../response.php';
require_once __DIR__ . '/../media/_helpers.php';

/**
 * 允许上传的 MIME 分组（扩展名由此推导，全站唯一一份）。
 *
 * 说明：audio/ogg 与 video/ogg 都落到 .ogg —— Ogg 只是容器，单凭 MIME
 * 无法区分音频还是视频，这也是这两个键必须同时保留的原因。
 *
 * @return array<string, array<string, string>>
 */
function uploadMimeGroups(): array
{
    return [
        'image' => [
            'image/jpeg' => 'jpg',
            'image/png'  => 'png',
            'image/webp' => 'webp',
            'image/gif'  => 'gif',
        ],
        'video' => [
            'video/mp4'  => 'mp4',
            'video/webm' => 'webm',
            'video/ogg'  => 'ogg',
        ],
        'audio' => [
            'audio/mpeg'  => 'mp3',
            'audio/mp3'   => 'mp3',
            'audio/wav'   => 'wav',
            'audio/x-wav' => 'wav',
            'audio/ogg'   => 'ogg',
            'audio/mp4'   => 'm4a',
            'audio/aac'   => 'aac',
        ],
    ];
}

/**
 * 按用途取白名单（MIME => 扩展名）。
 *
 * 档案定义刻意保持"够用即可"，而不是把三处并成一个超集 —— 每个端点的
 * 前端 file picker 都写死了 accept，服务端放宽只会扩大攻击面：
 *
 *   media      通用媒体。编辑器内联媒体（TiptapEditor 的 accept 会给出 video/*，
 *              其中包含 webm/ogv）与后台媒体库都用它。
 *   post_cover 大图封面。前端 accept="image/*,video/mp4"，所以只放行图片 + mp4，
 *              不加音频 —— 封面位渲染不了音频，加进来没有意义。
 *
 * @param string $profile 档案名，见上方说明
 * @return array<string, string>
 */
function uploadWhitelist(string $profile): array
{
    $groups = uploadMimeGroups();

    switch ($profile) {
        case 'media':
            return $groups['image'] + $groups['video'] + $groups['audio'];
        case 'post_cover':
            return $groups['image'] + ['video/mp4' => 'mp4'];
        default:
            // 编程错误（未知档案名），交给调用方的 try/catch 记录
            throw new InvalidArgumentException('Unknown upload whitelist profile: ' . $profile);
    }
}

/**
 * 白名单允许的扩展名列表（用于拼错误文案）
 *
 * @param array<string, string> $whitelist
 * @return string[]
 */
function uploadAllowedExtensions(array $whitelist): array
{
    return array_values(array_unique(array_values($whitelist)));
}

/**
 * 文件类型不被允许时的统一文案。
 *
 * 统一句式的意义：前端可以只匹配这一种句式。同时**不回显探测到的 MIME**
 * （bigpicture 端点原本会把它回显出去，既是轻微信息泄漏，也让文案变成非常量）。
 *
 * @param array<string, string> $whitelist
 */
function uploadTypeRejectionMessage(array $whitelist): string
{
    return 'Unsupported file type. Allowed types: ' . implode(', ', uploadAllowedExtensions($whitelist));
}

/** PHP 上传错误码 -> 统一文案 */
function uploadErrorMessage(int $code): string
{
    $map = [
        UPLOAD_ERR_INI_SIZE   => 'File exceeds the server upload limit',
        UPLOAD_ERR_FORM_SIZE  => 'File exceeds the form size limit',
        UPLOAD_ERR_PARTIAL    => 'File was only partially uploaded',
        UPLOAD_ERR_NO_FILE    => 'No file was uploaded',
        UPLOAD_ERR_NO_TMP_DIR => 'Server temporary directory is unavailable',
        UPLOAD_ERR_CANT_WRITE => 'Server failed to write the uploaded file',
        UPLOAD_ERR_EXTENSION  => 'Upload was stopped by a server extension',
    ];
    return $map[$code] ?? ('File upload failed (error code: ' . $code . ')');
}

/** ini 尺寸写法（如 "8M" / "512K"）转字节数；无法解析时返回 0 */
function uploadIniSizeToBytes(string $size): int
{
    $size = trim($size);
    if ($size === '') {
        return 0;
    }

    $value = (int)$size;
    switch (strtoupper(substr($size, -1))) {
        case 'G':
            return $value * 1024 * 1024 * 1024;
        case 'M':
            return $value * 1024 * 1024;
        case 'K':
            return $value * 1024;
        default:
            return $value;
    }
}

/**
 * 请求里没有任何上传文件时的统一报错。
 *
 * 优先识别"请求体超过 post_max_size，PHP 直接把 $_FILES 整个丢掉"这种最常见的情形 ——
 * 否则用户只看到"没收到文件"，完全无从下手。原先只有 bigpicture 端点做了这个诊断。
 */
function uploadMissingFileError(): never
{
    $contentLength = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
    $postMaxSize = (string)ini_get('post_max_size');
    $limit = uploadIniSizeToBytes($postMaxSize);

    if ($limit > 0 && $contentLength > $limit) {
        error("Upload content too large ({$contentLength} bytes), exceeds the server post_max_size limit ({$postMaxSize}). Please reduce the number of files or compress them and try again.");
    }

    error('No upload file received. Please make sure at least one file is selected and that it does not exceed the server upload limit.');
}

/**
 * 取出请求里的上传文件并规范化（兼容单文件与 files[] 数组两种形式）。
 *
 * 本函数取代原先在 bigpicture / media 两个端点里各写一份的同名实现 ——
 * 那两份签名还不一样（一份带 ": array"、一份不带），只是因为每个请求
 * 只加载一个端点文件才没有触发 "Cannot redeclare"。
 *
 * @param string[] $keys 依次尝试的 $_FILES 键名
 * @return array<int, array{name:string,type:string,tmp_name:string,error:int,size:int}>
 */
function normalizeUploadFiles(array $keys = ['files', 'file']): array
{
    $source = null;
    foreach ($keys as $key) {
        if (isset($_FILES[$key])) {
            $source = $_FILES[$key];
            break;
        }
    }

    if ($source === null || !isset($source['name'])) {
        uploadMissingFileError();
    }

    // 单文件形式：name 是字符串；多文件形式：name 是数组
    if (!is_array($source['name'])) {
        return [[
            'name'     => (string)$source['name'],
            'type'     => (string)($source['type'] ?? ''),
            'tmp_name' => (string)($source['tmp_name'] ?? ''),
            'error'    => (int)($source['error'] ?? UPLOAD_ERR_NO_FILE),
            'size'     => (int)($source['size'] ?? 0),
        ]];
    }

    $normalized = [];
    $count = count($source['name']);
    for ($i = 0; $i < $count; $i++) {
        $normalized[] = [
            'name'     => (string)$source['name'][$i],
            'type'     => (string)($source['type'][$i] ?? ''),
            'tmp_name' => (string)($source['tmp_name'][$i] ?? ''),
            'error'    => (int)($source['error'][$i] ?? UPLOAD_ERR_NO_FILE),
            'size'     => (int)($source['size'][$i] ?? 0),
        ];
    }
    return $normalized;
}

/**
 * 校验并规范化待上传文件 —— **不触碰文件系统**。
 *
 * 类型判定一律用 finfo 嗅探真实内容，不信任 $_FILES['type']（浏览器可伪造）。
 *
 * @param array $files normalizeUploadFiles() 的结果
 * @param array<string, string> $whitelist uploadWhitelist() 的结果
 * @return array<int, array{name:string,mime:string,ext:string,size:int,tmp_name:string}>
 */
function validateUploadFiles(array $files, array $whitelist): array
{
    if (!function_exists('finfo_open')) {
        serverError('Server configuration error: fileinfo extension not enabled. Please enable this extension and try again.');
    }

    $validated = [];
    foreach ($files as $file) {
        if ($file['error'] !== UPLOAD_ERR_OK) {
            error(uploadErrorMessage($file['error']));
        }

        if ($file['size'] === 0) {
            error('Uploaded file is empty');
        }

        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        $mime = $finfo ? finfo_file($finfo, $file['tmp_name']) : false;
        if ($finfo) {
            finfo_close($finfo);
        }

        if (!is_string($mime) || !isset($whitelist[$mime])) {
            error(uploadTypeRejectionMessage($whitelist));
        }

        $validated[] = [
            'name'     => $file['name'],
            'mime'     => $mime,
            'ext'      => $whitelist[$mime],
            'size'     => $file['size'],
            'tmp_name' => $file['tmp_name'],
        ];
    }

    if (empty($validated)) {
        uploadMissingFileError();
    }
    return $validated;
}

/**
 * 读取上传图片长边最大限制（像素）。
 *
 * 由 pt_options.max_image_edge 配置，默认 2560，允许范围 320~8192。
 * 配置缺失或非法时回退默认值，保证上传链路永远可用。
 */
function uploadMaxImageEdge(): int
{
    $default = 2560;
    try {
        $stmt = getDB()->prepare('SELECT option_value FROM pt_options WHERE option_key = ? LIMIT 1');
        $stmt->execute(['max_image_edge']);
        $raw = $stmt->fetchColumn();
        if ($raw === false || $raw === null || trim((string)$raw) === '') {
            return $default;
        }
        $value = (int)$raw;
        if ($value < 320) return 320;
        if ($value > 8192) return 8192;
        return $value;
    } catch (Throwable $e) {
        error_log('[peachtrees] Failed to read max_image_edge: ' . $e->getMessage());
        return $default;
    }
}

/**
 * 读取 JPEG 的 EXIF Orientation（1~8）。
 *
 * 本环境未安装 exif 扩展，这里手工解析 JPEG 的 APP1(Exif) 段中 TIFF 0x0112 标签。
 * 非 JPEG、无 EXIF 或解析失败时统一返回 1（正常方向）。
 */
function jpegExifOrientation(string $path): int
{
    if (!is_file($path)) {
        return 1;
    }
    $fh = @fopen($path, 'rb');
    if (!$fh) {
        return 1;
    }
    $orientation = 1;
    try {
        if (fread($fh, 2) !== "\xFF\xD8") {
            fclose($fh);
            return 1;
        }
        while (!feof($fh)) {
            $marker = fread($fh, 2);
            if ($marker === false || strlen($marker) < 2 || $marker[0] !== "\xFF") {
                break;
            }
            $code = ord($marker[1]);
            while ($code === 0xFF) {
                $b = fread($fh, 1);
                if ($b === false || $b === '') {
                    break 2;
                }
                $code = ord($b);
            }
            // 无长度字段的标记
            if ($code === 0xD8 || $code === 0x01 || ($code >= 0xD0 && $code <= 0xD7)) {
                continue;
            }
            if ($code === 0xDA) { // 图像数据开始
                break;
            }
            $lenBytes = fread($fh, 2);
            if ($lenBytes === false || strlen($lenBytes) < 2) {
                break;
            }
            $len = unpack('n', $lenBytes)[1];
            if ($len < 2) {
                break;
            }
            if ($code === 0xE1) {
                $app1 = fread($fh, $len - 2);
                if (is_string($app1) && strlen($app1) >= 14 && substr($app1, 0, 6) === "Exif\x00\x00") {
                    $tiff = substr($app1, 6);
                    $order = substr($tiff, 0, 2);
                    if ($order === 'II') {
                        $shortFmt = 'v';
                        $longFmt = 'V';
                    } elseif ($order === 'MM') {
                        $shortFmt = 'n';
                        $longFmt = 'N';
                    } else {
                        break;
                    }
                    $ifdOffset = unpack($longFmt, substr($tiff, 4, 4))[1];
                    if ($ifdOffset + 2 > strlen($tiff)) {
                        break;
                    }
                    $entries = unpack($shortFmt, substr($tiff, $ifdOffset, 2))[1];
                    for ($i = 0; $i < $entries; $i++) {
                        $off = $ifdOffset + 2 + $i * 12;
                        if ($off + 12 > strlen($tiff)) {
                            break;
                        }
                        $tag = unpack($shortFmt, substr($tiff, $off, 2))[1];
                        if ($tag === 0x0112) {
                            $val = unpack($shortFmt, substr($tiff, $off + 8, 2))[1];
                            if ($val >= 1 && $val <= 8) {
                                $orientation = $val;
                            }
                            break 2;
                        }
                    }
                    break;
                }
                continue;
            }
            if (fseek($fh, $len - 2, SEEK_CUR) !== 0) {
                break;
            }
        }
    } catch (Throwable $e) {
        // 解析失败按正常方向处理
    }
    fclose($fh);
    return $orientation;
}

/**
 * 按 EXIF Orientation 把 GD 图像旋转/翻转到正确的显示方向。
 *
 * GD 不识别 EXIF Orientation，重写图片（缩放/加水印）后会丢失该标记，
 * 必须在重写前把像素真正转到正确方向，否则竖图会变成横图。
 * 返回处理后的 GD 图像；原图像会在产生新图像时被销毁。
 *
 * @param resource|\GdImage $img
 * @return resource|\GdImage
 */
function applyImageOrientation($img, int $orientation, bool $isPng)
{
    if ($orientation <= 1 || $orientation > 8) {
        return $img;
    }
    imagealphablending($img, false);
    if ($isPng) {
        imagesavealpha($img, true);
    }
    $bg = imagecolorallocatealpha($img, 0, 0, 0, $isPng ? 127 : 0);
    $out = $img;
    switch ($orientation) {
        case 2: // 水平镜像
            imageflip($img, IMG_FLIP_HORIZONTAL);
            $out = $img;
            break;
        case 3: // 旋转 180°
            $out = imagerotate($img, 180, $bg) ?: $img;
            break;
        case 4: // 垂直镜像
            imageflip($img, IMG_FLIP_VERTICAL);
            $out = $img;
            break;
        case 5: // 转置：顺时针 90° + 水平镜像
            $r = imagerotate($img, -90, $bg) ?: $img;
            if ($r !== $img) {
                imagedestroy($img);
            }
            imageflip($r, IMG_FLIP_HORIZONTAL);
            $out = $r;
            break;
        case 6: // 顺时针 90°（手机竖拍最常见）
            $out = imagerotate($img, -90, $bg) ?: $img;
            break;
        case 7: // 横置：逆时针 90° + 水平镜像
            $r = imagerotate($img, 90, $bg) ?: $img;
            if ($r !== $img) {
                imagedestroy($img);
            }
            imageflip($r, IMG_FLIP_HORIZONTAL);
            $out = $r;
            break;
        case 8: // 逆时针 90°
            $out = imagerotate($img, 90, $bg) ?: $img;
            break;
    }
    if ($out !== $img) {
        imagedestroy($img);
    }
    imagealphablending($out, true);
    if ($isPng) {
        imagesavealpha($out, true);
    }
    return $out;
}

/**
 * 若图片长边超过上限，则按比例等比缩放并覆盖写回原文件。
 * 同时按 EXIF Orientation 把像素转到正确显示方向（重写会丢失 EXIF 标记）。
 *
 * 仅处理 jpeg/png/webp（GD 可用时）；GIF 保持原样以免破坏动画。
 * 未缩放且无需方向修正返回 null；否则返回写回后的文件字节数。
 */
function resizeUploadedImageIfNeeded(string $path, string $mime, int $maxEdge): ?int
{
    if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) {
        return null;
    }
    if (!function_exists('imagecreatetruecolor') || !is_file($path)) {
        return null;
    }

    $info = @getimagesize($path);
    if (!$info || !isset($info[0], $info[1])) {
        return null;
    }
    $width = (int)$info[0];
    $height = (int)$info[1];
    $orientation = $mime === 'image/jpeg' ? jpegExifOrientation($path) : 1;
    $longEdge = max($width, $height);
    if ($longEdge <= $maxEdge && $orientation === 1) {
        return null;
    }

    switch ($mime) {
        case 'image/jpeg':
            $src = @imagecreatefromjpeg($path);
            break;
        case 'image/png':
            $src = @imagecreatefrompng($path);
            break;
        case 'image/webp':
            $src = @imagecreatefromwebp($path);
            break;
        default:
            return null;
    }
    if (!$src) {
        return null;
    }

    // 先按 EXIF Orientation 把像素转到正确方向（重写会剥离 EXIF，必须在此之前修正）
    $src = applyImageOrientation($src, $orientation, $mime === 'image/png');
    $width = imagesx($src);
    $height = imagesy($src);
    $longEdge = max($width, $height);

    if ($longEdge > $maxEdge) {
        $ratio = $maxEdge / $longEdge;
        $newWidth = max(1, (int)round($width * $ratio));
        $newHeight = max(1, (int)round($height * $ratio));
        $dst = imagecreatetruecolor($newWidth, $newHeight);
        if (!$dst) {
            imagedestroy($src);
            return null;
        }

        if ($mime === 'image/png') {
            imagealphablending($dst, false);
            imagesavealpha($dst, true);
            $transparent = imagecolorallocatealpha($dst, 0, 0, 0, 127);
            imagefilledrectangle($dst, 0, 0, $newWidth, $newHeight, $transparent);
        } else {
            imagealphablending($dst, true);
        }

        imagecopyresampled($dst, $src, 0, 0, 0, 0, $newWidth, $newHeight, $width, $height);
        imagedestroy($src);
    } else {
        // 仅做了方向修正，无需缩放
        $dst = $src;
    }

    switch ($mime) {
        case 'image/jpeg':
            $ok = imagejpeg($dst, $path, 85);
            break;
        case 'image/png':
            imagesavealpha($dst, true);
            $ok = imagepng($dst, $path, 6);
            break;
        case 'image/webp':
            $ok = imagewebp($dst, $path, 85);
            break;
    }
    imagedestroy($dst);

    clearstatcache(true, $path);
    return !empty($ok) && is_file($path) ? (int)filesize($path) : null;
}

/**
 * 读取水印配置（pt_options 中的 watermark_type / watermark_text / watermark_image）。
 *
 * watermark_type: 'text' | 'image' | 'none'（默认 none）
 * watermark_text: 文字水印内容
 * watermark_image: PNG 水印文件的站点相对路径（如 content/watermark/watermark.png）
 *
 * 配置缺失或读取失败时返回 type=none，保证上传链路永远可用。
 *
 * @return array{type:string,text:string,image:string}
 */
function uploadWatermarkConfig(): array
{
    try {
        $stmt = getDB()->prepare(
            "SELECT option_key, option_value FROM pt_options
             WHERE option_key IN ('watermark_type', 'watermark_text', 'watermark_image')"
        );
        $stmt->execute();
        $map = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $map[$row['option_key']] = (string)$row['option_value'];
        }
        $type = $map['watermark_type'] ?? 'none';
        if (!in_array($type, ['text', 'image'], true)) {
            return ['type' => 'none', 'text' => '', 'image' => ''];
        }
        return [
            'type'  => $type,
            'text'  => trim($map['watermark_text'] ?? ''),
            'image' => trim($map['watermark_image'] ?? ''),
        ];
    } catch (Throwable $e) {
        error_log('[peachtrees] Failed to read watermark config: ' . $e->getMessage());
        return ['type' => 'none', 'text' => '', 'image' => ''];
    }
}

/**
 * 解析水印 PNG 的绝对路径，并做目录穿越防护。
 */
function watermarkImageAbsolutePath(string $relativePath): ?string
{
    if ($relativePath === '' || !str_ends_with(strtolower($relativePath), '.png')) {
        return null;
    }
    $projectRoot = dirname(__DIR__, 2); // /var/www/html
    $normalized = ltrim(str_replace('\\', '/', $relativePath), '/');
    // 仅允许 content/ 下的相对路径
    if (!str_starts_with($normalized, 'content/')) {
        return null;
    }
    if (str_contains($normalized, '..')) {
        return null;
    }
    $absolute = $projectRoot . '/' . $normalized;
    return is_file($absolute) ? $absolute : null;
}

/**
 * 给水印图层生成半透明文字（支持中文，自动选系统字体）。
 *
 * @return resource|null GD 图像
 */
function buildTextWatermarkLayer(string $text, int $baseSize)
{
    // Times New Roman 风格衬线字体：
    //   - 纯西文优先真正的 Times New Roman，缺失时用 Liberation Serif（开源的度量兼容替代，字形几乎一致）
    //   - 含中文时用 Noto Serif CJK（中文衬线体），避免 Liberation Serif 无中文字形而缺字
    $hasCjk = preg_match('/[\x{3400}-\x{4DBF}\x{4E00}-\x{9FFF}\x{3040}-\x{30FF}\x{AC00}-\x{D7AF}]/u', $text) === 1;
    $fontCandidates = $hasCjk ? [
        '/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc',
        '/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc',
        '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf',
        '/usr/share/fonts/truetype/freefont/FreeSerif.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',
    ] : [
        '/usr/share/fonts/truetype/msttcorefonts/Times_New_Roman.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf',
        '/usr/share/fonts/truetype/freefont/FreeSerif.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',
        '/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc',
    ];
    $font = null;
    foreach ($fontCandidates as $candidate) {
        if (is_file($candidate)) {
            $font = $candidate;
            break;
        }
    }
    if (!$font || !function_exists('imagettfbbox')) {
        return null;
    }

    // 字号随图片尺寸自适应，限制在 18~60 之间（原 36~120 的一半）
    $size = max(18, min(60, (int)round($baseSize * 0.02)));
    $bbox = @imagettfbbox($size, 0, $font, $text);
    if (!$bbox) {
        return null;
    }
    // imagettfbbox 返回：左下(0,1) 右下(2,3) 右上(4,5) 左上(6,7)
    // 高度必须按 顶部(minY) 到 底部(maxY) 计算；旧写法用 bbox[3]-bbox[1] 仅是基线附近高度，
    // 会把文字顶部裁掉，表现为"水印文字显示不全"。
    $minX = min($bbox[0], $bbox[6]);
    $maxX = max($bbox[2], $bbox[4]);
    $minY = min($bbox[5], $bbox[7]);
    $maxY = max($bbox[1], $bbox[3]);
    $textW = (int)($maxX - $minX);
    $textH = (int)($maxY - $minY);
    if ($textW <= 0 || $textH <= 0) {
        return null;
    }
    $pad = 24;
    $layer = imagecreatetruecolor($textW + $pad * 2, $textH + $pad * 2);
    if (!$layer) {
        return null;
    }
    imagealphablending($layer, false);
    imagesavealpha($layer, true);
    $transparent = imagecolorallocatealpha($layer, 0, 0, 0, 127);
    imagefilledrectangle($layer, 0, 0, imagesx($layer), imagesy($layer), $transparent);

    // 文字水印不透明度 60%（GD alpha: 127=全透明, 0=全不透明 → 127*(1-0.6)≈51）
    $shadow = imagecolorallocatealpha($layer, 0, 0, 0, 82);   // 描边约 35% 不透明，保证明暗背景可读
    $white  = imagecolorallocatealpha($layer, 255, 255, 255, 51); // 主体 60% 不透明
    $x = $pad - (int)$minX;
    $y = $pad - (int)$minY;
    // 四向深色描边（让浅色背景上也能看清）+ 白色主体
    foreach ([[-2, 0], [2, 0], [0, -2], [0, 2], [2, 2], [-2, -2], [2, -2], [-2, 2]] as $offset) {
        imagettftext($layer, $size, 0, $x + $offset[0], $y + $offset[1], $shadow, $font, $text);
    }
    imagettftext($layer, $size, 0, $x, $y, $white, $font, $text);
    return $layer;
}

/**
 * 把带透明通道的水印图层按 alpha 逐像素合成到主图上。
 *
 * GD 的 imagecopy 对 JPEG 这类无 alpha 的目标只做像素覆盖，会把水印文字变成
 * 100% 不透明；这里按 alpha 比例混合，RGBA 图层（PNG 主图）同时保留目标原有 alpha。
 */
function compositeWatermarkLayer($dst, $src, int $dstX, int $dstY, bool $keepDstAlpha): void
{
    $srcW = imagesx($src);
    $srcH = imagesy($src);
    $dstW = imagesx($dst);
    $dstH = imagesy($dst);

    imagealphablending($dst, false);
    if ($keepDstAlpha) {
        imagesavealpha($dst, true);
    }

    for ($sy = 0; $sy < $srcH; $sy++) {
        $dy = $dstY + $sy;
        if ($dy < 0 || $dy >= $dstH) {
            continue;
        }
        for ($sx = 0; $sx < $srcW; $sx++) {
            $dx = $dstX + $sx;
            if ($dx < 0 || $dx >= $dstW) {
                continue;
            }
            $sc = imagecolorat($src, $sx, $sy);
            $sa = ($sc >> 24) & 0x7F; // GD alpha: 0=全不透明, 127=全透明
            if ($sa >= 127) {
                continue;
            }
            $opacity = (127 - $sa) / 127.0;
            $inv = 1.0 - $opacity;
            $sr = ($sc >> 16) & 0xFF;
            $sg = ($sc >> 8) & 0xFF;
            $sb = $sc & 0xFF;

            $dc = imagecolorat($dst, $dx, $dy);
            $dr = ($dc >> 16) & 0xFF;
            $dg = ($dc >> 8) & 0xFF;
            $db = $dc & 0xFF;

            $r = (int)round($sr * $opacity + $dr * $inv);
            $g = (int)round($sg * $opacity + $dg * $inv);
            $b = (int)round($sb * $opacity + $db * $inv);

            if ($keepDstAlpha) {
                $da = ($dc >> 24) & 0x7F;
                $outA = $sa + (int)round($da * $inv);
                if ($outA > 127) {
                    $outA = 127;
                }
                $pixel = ($outA << 24) | ($r << 16) | ($g << 8) | $b;
            } else {
                $pixel = ($r << 16) | ($g << 8) | $b;
            }
            imagesetpixel($dst, $dx, $dy, $pixel);
        }
    }

    imagealphablending($dst, true);
}

/**
 * 给已落盘的图片添加旋转 -30° 的水印，位置在右下角、距右边和下边各 300px。
 *
 * 仅处理 jpeg/png/webp（GD 可用时）；GIF 保持原样以免破坏动画。
 * 水印配置关闭、内容为空或资源不可用时静默跳过，不阻断上传。
 * 成功写回后返回新的文件字节数；未加水印返回 null。
 *
 * @return int|null
 */
function applyUploadWatermark(string $path, string $mime): ?int
{
    if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) {
        return null;
    }
    if (!function_exists('imagecreatetruecolor') || !function_exists('imagerotate') || !is_file($path)) {
        return null;
    }

    $config = uploadWatermarkConfig();
    if ($config['type'] === 'none') {
        return null;
    }
    if ($config['type'] === 'text' && $config['text'] === '') {
        return null;
    }
    $pngPath = null;
    if ($config['type'] === 'image') {
        $pngPath = watermarkImageAbsolutePath($config['image']);
        if ($pngPath === null) {
            return null;
        }
    }

    // 先载入主图并矫正 EXIF 方向（重写会剥离 EXIF，若不矫正竖图会变横图）
    switch ($mime) {
        case 'image/jpeg':
            $dst = @imagecreatefromjpeg($path);
            break;
        case 'image/png':
            $dst = @imagecreatefrompng($path);
            break;
        default:
            $dst = @imagecreatefromwebp($path);
            break;
    }
    if (!$dst) {
        return null;
    }
    if ($mime === 'image/jpeg') {
        $orientation = jpegExifOrientation($path);
        if ($orientation !== 1) {
            $dst = applyImageOrientation($dst, $orientation, false);
        }
    }
    $dstW = imagesx($dst);
    $dstH = imagesy($dst);

    $layer = null;
    if ($config['type'] === 'text') {
        $layer = buildTextWatermarkLayer($config['text'], min($dstW, $dstH));
    } else {
        $layer = @imagecreatefrompng($pngPath);
        if ($layer) {
            imagealphablending($layer, false);
            imagesavealpha($layer, true);
        }
    }
    if (!$layer) {
        imagedestroy($dst);
        return null;
    }

    // 水印过大时等比缩小，避免遮挡整张图（最大边不超过主图短边的 45%）
    $shortSide = min($dstW, $dstH);
    $layerW = imagesx($layer);
    $layerH = imagesy($layer);
    $maxLayerEdge = max(1, (int)round($shortSide * 0.45));
    if (max($layerW, $layerH) > $maxLayerEdge) {
        $ratio = $maxLayerEdge / max($layerW, $layerH);
        $newW = max(1, (int)round($layerW * $ratio));
        $newH = max(1, (int)round($layerH * $ratio));
        $scaled = imagecreatetruecolor($newW, $newH);
        imagealphablending($scaled, false);
        imagesavealpha($scaled, true);
        $trans = imagecolorallocatealpha($scaled, 0, 0, 0, 127);
        imagefilledrectangle($scaled, 0, 0, $newW, $newH, $trans);
        imagecopyresampled($scaled, $layer, 0, 0, 0, 0, $newW, $newH, $layerW, $layerH);
        imagedestroy($layer);
        $layer = $scaled;
    }

    // 旋转 -30°（GD 正角度为逆时针，视觉上文字向右上倾斜，等同 CSS rotate(-30deg)）
    $rotBg = imagecolorallocatealpha($layer, 0, 0, 0, 127);
    $rotated = imagerotate($layer, 30, $rotBg);
    imagedestroy($layer);
    if (!$rotated) {
        imagedestroy($dst);
        return null;
    }
    imagealphablending($rotated, false);
    imagesavealpha($rotated, true);
    $wmW = imagesx($rotated);
    $wmH = imagesy($rotated);

    // 兜底：旋转后的水印外接框仍超出画布时等比缩小，避免复制时被裁切导致文字显示不全
    $maxW = max(1, $dstW - 40);
    $maxH = max(1, $dstH - 40);
    if ($wmW > $maxW || $wmH > $maxH) {
        $ratio = min($maxW / $wmW, $maxH / $wmH);
        $newW = max(1, (int)round($wmW * $ratio));
        $newH = max(1, (int)round($wmH * $ratio));
        $fit = imagecreatetruecolor($newW, $newH);
        if ($fit) {
            imagealphablending($fit, false);
            imagesavealpha($fit, true);
            $trans = imagecolorallocatealpha($fit, 0, 0, 0, 127);
            imagefilledrectangle($fit, 0, 0, $newW, $newH, $trans);
            imagecopyresampled($fit, $rotated, 0, 0, 0, 0, $newW, $newH, $wmW, $wmH);
            imagedestroy($rotated);
            $rotated = $fit;
            $wmW = $newW;
            $wmH = $newH;
        }
    }

    // 右下角，距右边和下边各 300px；小图放不下时回退到画布内，避免负坐标
    $margin = 300;
    $x = $dstW - $margin - $wmW;
    $y = $dstH - $margin - $wmH;
    if ($x < 0) {
        $x = max(0, $dstW - $wmW - 20);
    }
    if ($y < 0) {
        $y = max(0, $dstH - $wmH - 20);
    }

    compositeWatermarkLayer($dst, $rotated, $x, $y, $mime === 'image/png');
    imagedestroy($rotated);

    switch ($mime) {
        case 'image/jpeg':
            $ok = imagejpeg($dst, $path, 88);
            break;
        case 'image/png':
            imagealphablending($dst, false);
            imagesavealpha($dst, true);
            $ok = imagepng($dst, $path, 6);
            break;
        default:
            $ok = imagewebp($dst, $path, 88);
            break;
    }
    imagedestroy($dst);

    clearstatcache(true, $path);
    return !empty($ok) && is_file($path) ? (int)filesize($path) : null;
}

/**
 * 建目录、落盘、写 pt_media。
 *
 * 目录结构沿用历史约定：UPLOAD_DIR/<Y>/<m>/<d>-<16位随机>.<ext>，
 * 对外路径固定为站点相对形式 content/uploads/<Y>/<m>/<file>。
 * 图片落盘后按 pt_options.max_image_edge（默认 2560）等比缩放长边，
 * 再按 pt_options.watermark_* 配置叠加水印。
 *
 * @param array $validated validateUploadFiles() 的结果
 * @param int|null $userId 上传者 id（邮件发布等匿名场景为 null）
 * @return array<int, array{path:string,url:string}>
 */
function storeUploadedFiles(array $validated, ?int $userId): array
{
    $uploadRoot = rtrim(UPLOAD_DIR, '/\\');
    $relativeDir = date('Y') . '/' . date('m');
    $absoluteDir = $uploadRoot . '/' . $relativeDir;

    if (!is_dir($absoluteDir)) {
        if (!is_dir($uploadRoot) || !is_writable($uploadRoot)) {
            // 路径只写日志，不回显给客户端（避免泄漏服务器目录结构）
            error_log('[peachtrees] Upload directory is not writable: ' . $uploadRoot);
            serverError('Upload directory is not writable. Please check the upload directory permissions on the server.');
        }
        // 0775：让同组（nogroup / www-data）用户也能写入，避免属主与运行用户不一致时上传失败
        if (!@mkdir($absoluteDir, 0775, true) && !is_dir($absoluteDir)) {
            error_log('[peachtrees] Failed to create upload directory: ' . $absoluteDir);
            serverError('Failed to create the upload directory.');
        }
    }

    $maxEdge = null;
    $saved = [];
    foreach ($validated as $item) {
        $filename = date('d') . '-' . bin2hex(random_bytes(8)) . '.' . $item['ext'];
        $absolutePath = $absoluteDir . '/' . $filename;
        $relativePath = UPLOAD_REL_PREFIX . '/' . $relativeDir . '/' . $filename;

        if (!move_uploaded_file($item['tmp_name'], $absolutePath)) {
            error_log('[peachtrees] Failed to move uploaded file to ' . $absolutePath);
            serverError('Failed to save the uploaded file.');
        }

        $size = $item['size'];
        if (str_starts_with($item['mime'], 'image/')) {
            if ($maxEdge === null) {
                $maxEdge = uploadMaxImageEdge();
            }
            $resizedSize = resizeUploadedImageIfNeeded($absolutePath, $item['mime'], $maxEdge);
            if ($resizedSize !== null) {
                $size = $resizedSize;
            }
            // 叠加水印（配置关闭时静默跳过），并以处理后的实际大小落库
            $watermarkedSize = applyUploadWatermark($absolutePath, $item['mime']);
            if ($watermarkedSize !== null) {
                $size = $watermarkedSize;
            }
        }

        // 落库：DB 失败不阻断上传，syncMediaLibrary() 会兜底补录
        try {
            $pdo = getDB();
            ensureMediaTable($pdo);
            addMediaRecord($pdo, $userId, $relativePath, $item['name'], $item['mime'], $size);
        } catch (Throwable $e) {
            error_log('pt_media insert failed: ' . $e->getMessage());
        }

        $saved[] = [
            'path' => $relativePath,
            'url'  => $relativePath,
        ];
    }
    return $saved;
}

/**
 * 一个上传端点的完整流程（取文件 -> 校验 -> 建目录 -> 落盘 -> 落库）。
 *
 * @param string $profile 白名单档案名，见 uploadWhitelist()
 * @param int|null $userId 上传者 id，匿名场景传 null
 * @param string[] $fileKeys 依次尝试的 $_FILES 键名
 * @param int|null $maxFiles 单请求文件数上限（null = 不限）
 * @return array<int, array{path:string,url:string}>
 */
function processMediaUpload(string $profile, ?int $userId, array $fileKeys = ['files', 'file'], ?int $maxFiles = null): array
{
    $whitelist = uploadWhitelist($profile);
    $files = normalizeUploadFiles($fileKeys);

    if ($maxFiles !== null && count($files) > $maxFiles) {
        error('Too many files: at most ' . $maxFiles . ' can be uploaded per request');
    }

    return storeUploadedFiles(validateUploadFiles($files, $whitelist), $userId);
}
