#!/usr/bin/env bash
# PeachtreesCMS 本地测试环境：Nginx + PHP 上传限制与目录权限一键配置
#
# 用法（在【你自己的本地终端】执行，本脚本需要 root 权限）：
#   sudo bash /home/lintao/work/PeachtreesCMS/scripts/setup-local-nginx.sh
#
# 作用：
#   1. 备份并更新 /etc/nginx/conf.d/default.conf（client_max_body_size 50m + 安全规则）
#   2. 调大 /usr/local/php83/etc/php.ini 的 upload_max_filesize / post_max_size
#   3. 修复 /var/www/html/content/uploads 属主与权限
#   4. 校验并 reload nginx，优雅重启 php-fpm

set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NGINX_CONF="/etc/nginx/conf.d/default.conf"
PHP_INI="/usr/local/php83/etc/php.ini"
UPLOAD_DIR="/var/www/html/content/uploads"
TS="$(date +%Y%m%d-%H%M%S)"

if [ "$(id -u)" -ne 0 ]; then
    echo "错误：请用 sudo 运行本脚本" >&2
    exit 1
fi

echo "==> 1/4 备份并更新 Nginx 配置"
cp -a "$NGINX_CONF" "${NGINX_CONF}.bak.${TS}"
cp -f "$REPO_DIR/docs/nginx.local-dev.conf" "$NGINX_CONF"
nginx -t

echo "==> 2/4 调大 PHP 上传限制"
cp -a "$PHP_INI" "${PHP_INI}.bak.${TS}"
set_ini() {
    local key="$1" val="$2"
    if grep -qE "^;?\s*${key}\s*=" "$PHP_INI"; then
        sed -i -E "s|^;?\s*${key}\s*=.*|${key} = ${val}|" "$PHP_INI"
    else
        printf '\n%s = %s\n' "$key" "$val" >> "$PHP_INI"
    fi
}
set_ini upload_max_filesize 32M
set_ini post_max_size 40M
set_ini max_file_uploads 20

echo "==> 3/4 修复上传目录权限（含已存在的 YYYY/MM 子目录）"
mkdir -p "$UPLOAD_DIR"
# PHP-FPM 实际以 www-data:www-data 运行（见 www.conf 与 posix_geteuid()）；
# 属组设为 www-data + setgid，确保运行时用户与 lintao 均可写，且新建子目录继承属组。
chown -R lintao:www-data "$UPLOAD_DIR"
chmod 2775 /var/www/html/content
# 关键：必须递归处理子目录，否则 PHP-FPM 无法写入已存在的 YYYY/MM 目录
find "$UPLOAD_DIR" -type d -exec chmod 2775 {} +
find "$UPLOAD_DIR" -type f -exec chmod 664 {} +
# 兼容以 nobody 运行的环境：目录开放 world-writable（本地测试环境）
find "$UPLOAD_DIR" -type d -exec chmod a+rwx {} +

echo "==> 4/4 重载服务"
service nginx reload
if [ -f /run/php/php83-fpm.pid ]; then
    kill -USR2 "$(cat /run/php/php83-fpm.pid)" && echo "php-fpm 已优雅重启"
else
    echo "未找到 /run/php/php83-fpm.pid，若 php.ini 未生效请手动重启 php-fpm"
fi

echo "完成。当前配置："
nginx -T 2>/dev/null | grep -i client_max_body_size | head -3
php -i 2>/dev/null | grep -iE '^(upload_max_filesize|post_max_size)' | head -3
stat -c '%a %A %U:%G %n' "$UPLOAD_DIR"
