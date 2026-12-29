#!/usr/bin/env bash
# PeachtreesCMS MCP Server（pt_mcp）本地部署脚本
#
# 用法（在【你自己的本地终端】执行，需要 root 权限）：
#   sudo bash scripts/deploy-pt-mcp.sh
#
# 作用：
#   1. 构建 pt_mcp（依赖缺失时自动安装，产出 dist/）
#   2. 部署到 /var/www/pt_mcp（dist、node_modules、package.json；保留已有 .env）
#   3. 首次部署时生成 .env 模板（需填入后台生成的 API Token）
#   4. 更新 /etc/nginx/conf.d/default.conf（增加 /mcp 与 /mcp-health 反向代理）并 reload nginx
#   5. 启动 / 重启服务：优先 systemd（pt-mcp.service），无 systemd 时用后台进程 + /run/pt-mcp.pid
#
# 反向代理后 MCP 入口：http://<host>/mcp（POST JSON-RPC），健康检查：http://<host>/mcp-health
# 服务实际监听：127.0.0.1:3100（仅本机）

set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_DIR="$REPO_DIR/pt_mcp"
DEPLOY_DIR="/var/www/pt_mcp"
NGINX_CONF="/etc/nginx/conf.d/default.conf"
NGINX_TEMPLATE="$REPO_DIR/docs/nginx.local-dev.conf"
SERVICE_NAME="pt-mcp"
SERVICE_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
PID_FILE="/run/pt-mcp.pid"
LOG_FILE="/var/log/pt_mcp.log"
ENV_FILE="$DEPLOY_DIR/.env"
RUN_USER="www-data"
TS="$(date +%Y%m%d-%H%M%S)"

if [ "$(id -u)" -ne 0 ]; then
    echo "错误：请用 sudo 运行本脚本" >&2
    exit 1
fi

# ---------- 0. 查找 Node.js >= 20 ----------
NODE_BIN="${NODE_BIN:-}"
if [ -z "$NODE_BIN" ]; then
    for cand in /usr/local/bin/node "$(command -v node 2>/dev/null || true)"; do
        if [ -n "$cand" ] && [ -x "$cand" ]; then
            major="$("$cand" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
            if [ "$major" -ge 20 ]; then
                NODE_BIN="$cand"
                break
            fi
        fi
    done
fi
if [ -z "$NODE_BIN" ]; then
    echo "错误：未找到 Node.js >= 20，可用 NODE_BIN=/path/to/node 指定后重试" >&2
    exit 1
fi
echo "使用 Node: $NODE_BIN ($("$NODE_BIN" -v))"

# 运行用户（www-data 不存在时退回 root）
if ! id "$RUN_USER" >/dev/null 2>&1; then
    RUN_USER="root"
fi

# ---------- 1. 构建 pt_mcp ----------
echo "==> 1/5 构建 pt_mcp"
cd "$SRC_DIR"
NPM_BIN="${NPM_BIN:-$(command -v npm 2>/dev/null || true)}"
if [ -z "$NPM_BIN" ] && [ -x "$(dirname "$NODE_BIN")/npm" ]; then
    NPM_BIN="$(dirname "$NODE_BIN")/npm"
fi
if [ ! -d node_modules ]; then
    if command -v pnpm >/dev/null 2>&1; then
        pnpm install --frozen-lockfile
    elif [ -n "$NPM_BIN" ]; then
        "$NPM_BIN" install --no-audit --no-fund
    else
        echo "错误：未找到 pnpm/npm，无法安装依赖" >&2
        exit 1
    fi
fi
if [ -n "$NPM_BIN" ]; then
    "$NPM_BIN" run build
else
    "$NODE_BIN" node_modules/typescript/bin/tsc -p tsconfig.json
fi
if [ ! -f "$SRC_DIR/dist/index.js" ]; then
    echo "错误：构建失败，未生成 $SRC_DIR/dist/index.js" >&2
    exit 1
fi

# ---------- 2. 同步部署文件 ----------
echo "==> 2/5 部署到 $DEPLOY_DIR"
mkdir -p "$DEPLOY_DIR"
rm -rf "$DEPLOY_DIR/dist"
cp -a "$SRC_DIR/dist" "$DEPLOY_DIR/dist"
cp -f "$SRC_DIR/package.json" "$DEPLOY_DIR/package.json"
if [ -d "$SRC_DIR/node_modules" ]; then
    if command -v rsync >/dev/null 2>&1; then
        rsync -a --delete "$SRC_DIR/node_modules/" "$DEPLOY_DIR/node_modules/"
    else
        rm -rf "$DEPLOY_DIR/node_modules"
        cp -a "$SRC_DIR/node_modules" "$DEPLOY_DIR/node_modules"
    fi
fi
chown -R root:root "$DEPLOY_DIR" 2>/dev/null || true
chmod -R u=rwX,go=rX "$DEPLOY_DIR"

# .env：首次生成模板，已有则保留
if [ ! -f "$ENV_FILE" ]; then
    cat > "$ENV_FILE" <<'EOF'
# PeachtreesCMS MCP Server 环境变量
# CMS API 地址（站点根路径部署时对应 http://localhost/pt_api）
PEACHTREES_API_URL=http://localhost/pt_api

# 在后台「系统设置 → API 令牌（MCP / Agent 接入）」生成的 Bearer Token
PEACHTREES_API_TOKEN=

# 可选：请求超时毫秒（默认 30000，范围 1000~120000）
# PEACHTREES_TIMEOUT_MS=30000

# 可选：HTTP 监听地址与端口（默认 127.0.0.1:3100，由 nginx 反代 /mcp）
# MCP_HTTP_HOST=127.0.0.1
# MCP_HTTP_PORT=3100
EOF
    echo "已生成 $ENV_FILE 模板"
else
    echo "保留已有 $ENV_FILE"
fi
ENV_OWNER="${SUDO_USER:-root}"
chown "$ENV_OWNER:$RUN_USER" "$ENV_FILE" 2>/dev/null || chown root:root "$ENV_FILE"
chmod 640 "$ENV_FILE"

TOKEN_VALUE="$(grep -E '^PEACHTREES_API_TOKEN=' "$ENV_FILE" | head -1 | cut -d= -f2- | tr -d "\"' " || true)"
if [ -z "$TOKEN_VALUE" ] || echo "$TOKEN_VALUE" | grep -qE 'replace_with|your_token|^pt_probe'; then
    echo "⚠️  $ENV_FILE 中 PEACHTREES_API_TOKEN 尚未配置：请到后台「系统设置 → API 令牌」创建 Token 后填入，再重新运行本脚本。"
fi

# ---------- 3. 更新 Nginx 配置 ----------
echo "==> 3/5 更新 Nginx 配置（/mcp 反向代理 → 127.0.0.1:3100）"
if [ -f "$NGINX_CONF" ]; then
    cp -a "$NGINX_CONF" "${NGINX_CONF}.bak.${TS}"
fi
cp -f "$NGINX_TEMPLATE" "$NGINX_CONF"
nginx -t

# ---------- 4. 启动 / 重启服务 ----------
echo "==> 4/5 启动 pt_mcp 服务"
if [ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1; then
    cat > "$SERVICE_FILE" <<EOF
[Unit]
Description=PeachtreesCMS MCP Server (Streamable HTTP)
After=network.target

[Service]
Type=simple
User=$RUN_USER
Group=$RUN_USER
WorkingDirectory=$DEPLOY_DIR
EnvironmentFile=$ENV_FILE
ExecStart=$NODE_BIN $DEPLOY_DIR/dist/index.js --http
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
    systemctl daemon-reload
    systemctl enable "$SERVICE_NAME" >/dev/null
    systemctl restart "$SERVICE_NAME"
    echo "已通过 systemd 启动：systemctl status $SERVICE_NAME"
else
    # 无 systemd：停止旧进程后以运行用户后台启动
    if [ -f "$PID_FILE" ]; then
        OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
        if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
            kill "$OLD_PID" 2>/dev/null || true
        fi
    fi
    pkill -f "$DEPLOY_DIR/dist/index.js" 2>/dev/null || true
    sleep 1
    touch "$LOG_FILE"
    chown "$RUN_USER:$RUN_USER" "$LOG_FILE" 2>/dev/null || true
    if [ "$RUN_USER" = "root" ]; then
        nohup "$NODE_BIN" "$DEPLOY_DIR/dist/index.js" --http >> "$LOG_FILE" 2>&1 &
    elif command -v runuser >/dev/null 2>&1; then
        nohup runuser -u "$RUN_USER" -- "$NODE_BIN" "$DEPLOY_DIR/dist/index.js" --http >> "$LOG_FILE" 2>&1 &
    else
        nohup su -s /bin/sh "$RUN_USER" -c "exec '$NODE_BIN' '$DEPLOY_DIR/dist/index.js' --http" >> "$LOG_FILE" 2>&1 &
    fi
    echo $! > "$PID_FILE"
    chmod 644 "$PID_FILE"
    echo "已以后台进程启动（PID $(cat "$PID_FILE")），日志：$LOG_FILE"
fi

# ---------- 5. 重载 nginx 与健康检查 ----------
echo "==> 5/5 重载 Nginx 并做健康检查"
if command -v service >/dev/null 2>&1; then
    service nginx reload || nginx -s reload
else
    nginx -s reload
fi

READY=0
for _ in $(seq 1 20); do
    if curl -fsS "http://127.0.0.1:3100/health" >/dev/null 2>&1; then
        READY=1
        break
    fi
    sleep 0.5
done

if [ "$READY" -eq 1 ]; then
    echo "MCP 服务健康检查通过："
    curl -fsS "http://127.0.0.1:3100/health"; echo
    echo "Nginx 反代检查："
    curl -fsS "http://localhost/mcp-health" && echo || echo "（/mcp-health 未就绪，请检查 nginx 配置与错误日志）"
else
    echo "⚠️  MCP 服务未在 127.0.0.1:3100 就绪，请查看日志：$LOG_FILE"
fi

echo
echo "部署完成。后续步骤："
echo "  1. 在后台「系统设置 → API 令牌（MCP / Agent 接入）」创建 Token（按需勾选 Scope）"
echo "  2. 编辑 $ENV_FILE 填入 PEACHTREES_API_TOKEN=<token>"
echo "  3. 重新运行：sudo bash $REPO_DIR/scripts/deploy-pt-mcp.sh"
echo "  4. MCP 客户端（Streamable HTTP）地址：http://localhost/mcp"
