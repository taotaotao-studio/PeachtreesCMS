# PeachtreesCMS

一个基于前后端分离架构、开箱即用、自适应部署的开源轻量级内容管理系统。

> 📖 在线文档：[https://taotaotao-studio.github.io/PeachtreesCMS/](https://taotaotao-studio.github.io/PeachtreesCMS/)

## 技术栈

### 后端
- PHP 8.1+ (PDO)
- MySQL 5.7+ (支持 5.7/8.0 及以上，已解决 1215 约束顺序问题)
- RESTful API
- Session 认证（基于 PHP Session + 数据库 fail-closed 验证）

### 前端
- Vite 6.x / 8.x (Rolldown)
- React 19.x
- React Router 7.x (HashRouter)
- Bootstrap 5.x
- Bootstrap Icons
- Axios
- TipTap (富文本编辑器)
- Swiper (轮播组件)


## 安装要求

- PHP >= 8.1
  - 必需扩展：`pdo`, `pdo_mysql`, `fileinfo`（文件上传必需）
- MySQL >= 5.7
- Nginx 或 Apache (提供 `.htaccess` 默认安全保护)


## 功能特性

- **开箱即用，免 Node 编译**：提供免编译的发布包，前端静态资源采用自适应路径设计，解压即用。
- **多语言内置支持**：系统安装器与管理后台完美支持 **简体中文、English、日本語、Deutsch、Français、Español** 六国语言，并支持根据浏览器语言自动切换。
- **数据导入导出**：支持 WordPress WXR 格式 XML 一键导入导出，完美同步分类、文章和评论。
- **一键更新**：后台内置系统更新通道（更新源为 GitHub Releases）；升级只替换程序文件，`content/` 用户内容目录永远保留。
- **RSS 订阅**：内置 RSS Feed 自动生成。
- **评论管理**：支持审核制、可信邮箱自动通过白名单、敏感邮箱封禁。
- **主题与风格管理**：支持自定义页面风格与主题布局。

---

## 安装部署 (面向使用者)

本系统采用 **“构建一次，到处运行（Build Once, Deploy Anywhere）”** 的架构设计。您**完全不需要**在生产服务器上安装 Node.js、pnpm 或执行任何编译指令。

### 1. 下载与上传
下载预编译的 `release.zip` 压缩包，解压后将其中的所有文件上传至您的 Web 服务器目录（支持主域名根目录或任意子目录，如 `/blog/`）。

解压后的标准目录树结构如下：
```markdown
/var/www/html/                    # 您的 Web 根目录（或子目录）
├── index.html                    # 前端入口
├── admin.html                    # 后台管理入口
├── assets/                       # 静态 JS/CSS 资源
├── imgs/                         # 静态图片，含用户头像
├── languages/                    # 前端多语言包 (.json)
├── content/                      # ★ 用户内容目录（类似 WordPress 的 wp-content）
│   ├── uploads/                  # 附件上传
│   ├── themes/                   # 主题包
│   └── patterns/                 # 页面风格
├── .htaccess                     # Apache 安全防护与重写规则
└── pt_api/                       # PHP 后端
    ├── install.php               # 安装向导
    ├── .env.example              # 环境配置模板（支持 CONTENT_DIR 路径覆盖）
    └── ...                       # 其他后端核心代码
```

### 2. 运行安装程序
在浏览器中访问：`http://your-domain.com/your-path/pt_api/install.php`
* **环境检测**：安装器会自动对 PHP 版本、PDO 扩展、Fileinfo/GD 扩展，以及 `pt_api/`、`content/uploads/`、`content/themes/`、`content/patterns/` 的可写权限进行绿灯检测（`zip`/`curl` 为可选的在线更新支持，不阻塞安装）。
* **安全配置**：安装程序在写入配置时，会自动生成安全的数据库配置与环境文件。
* **完成清理**：安装成功后，请根据页面提示，**删除 `pt_api/install.php`** 以及 **`pt_api/data-init.sql`** 文件，以确保生产环境安全。

### 3. Nginx 敏感文件防护
如果您使用的是 Nginx 服务器，请在您的 Nginx `server {}` 块中加入以下**两条**黄金规则。只加第一条是不够的：

```nginx
# ① 拒绝访问所有以点 (.) 开头的隐藏敏感文件或目录（如 .env, .installed, .git）
location ~ /\. {
    deny all;
    return 404;
    log_not_found off;
    access_log off;
}

# ② 拒绝访问运行时数据目录 —— 这条不能省。
# pt_api/sessions/ 没有前导点，① 匹配不到它；它也不以 .php 结尾，
# 因此不会命中 PHP location，最终会作为静态文件被原样吐出。
# 会话文件里存着【明文验证码答案】、文件名就是 session id，
# 一旦可读则验证码形同虚设。
location ~ ^/.*?pt_api/(sessions|rate_limits)(/|$) {
    deny all;
    return 404;
    log_not_found off;
    access_log off;
}
```

> ⚠️ **Apache 用户请注意**：仓库自带的 `.htaccess` 与 `pt_api/sessions/.htaccess` 已包含上述拒绝规则，但 `.htaccess` **仅在 Apache 且 `AllowOverride` 允许时生效**。用 Nginx 时必须在 `server {}` 里显式配置，仓库里的 `.htaccess` 对 Nginx 完全不起作用。
>
> 💡 **最强防护（可选）**：在 `pt_api/.env` 中设置 `SESSION_DIR` 把会话目录**移出 Web 根目录**，例如：
> ```ini
> SESSION_DIR=/var/www/php/sessions
> ```
> 这样即使服务器规则配置有误，会话文件也无法通过 URL 访问。

---

## Docker 部署

提供官方容器镜像（`php:8.2-apache` + 预构建前端，支持 amd64/arm64）：

```bash
cd docker
docker compose up -d
# 打开 http://localhost:8080/pt_api/install.php 完成安装向导
```

- **数据卷**：`content_data`（用户内容目录）+ `db_data`（MySQL 8.0）；升级只需 `docker compose pull && docker compose up -d`，数据永不丢失。
- **首次启动**：容器自动生成 `pt_api/.env`（数据库连接来自 compose 环境变量），并把 sessions 移出 web root。
- **镜像发布**：打 `v*` tag 时 GitHub Actions 自动构建多架构镜像并推送 Docker Hub（`taotaotao-studio/peachtrees-cms`）；需在仓库 Secrets 配置 `DOCKERHUB_USERNAME` / `DOCKERHUB_TOKEN`。

详见 [docker/docker-compose.yml](docker/docker-compose.yml) 与 [docker/Dockerfile](docker/Dockerfile)。

---

## 升级与更新

所有部署形态共用同一条升级规则：**替换代码文件，保留 `content/`**。

**方式一：后台一键更新（推荐）**

登录后台 → 系统设置 → 系统更新，点击"检查更新"；检测到新版本后一键安装。后端会自动从 GitHub Releases 下载 `release.zip`、回读自检（必需文件在位、敏感文件缺席）、然后覆盖程序文件——`content/`（附件、主题、风格）、`pt_api/.env`、`.installed`、sessions **永不被覆盖**；主题与风格按目录增量投放（已有修改保留，新包自动送达）。

> 更新源默认 `taotaotao-studio/PeachtreesCMS`，可在 `pt_api/.env` 用 `UPDATE_REPO` 覆盖。要求 PHP 启用 zip 扩展且服务器可访问外网。

**方式二：Docker**

```bash
docker compose pull && docker compose up -d
```

**方式三：手动覆盖（虚拟主机）**

下载新版 `release.zip`，解压覆盖站点目录下的程序文件，**保留 `content/` 目录**与 `pt_api/.env`、`pt_api/.installed` 即可。

> 分离部署（PHP 在 web root 之外）的说明见 [docs/deploy-separate.md](docs/deploy-separate.md) —— 它是同一 release 的高级配置，不是独立版本。

---

## 开发指南 (面向开发者)

> 📁 **前端路径体系（content/ 用户内容目录）请先阅读** [docs/path-architecture.md](docs/path-architecture.md)，了解前后端路径约定与开发代理原理。

本工程实现了极简的工作流，允许前端独立开发、一键热更新及一键自动化发布。

### 1. 克隆项目并安装依赖
```bash
git clone <repository-url>
cd PeachtreesCMS
pnpm --dir pt_frontend install # 安装前端依赖
```

### 2. 启动开发服务器
在根目录下直接运行：
```bash
pnpm dev
```
前端开发服务器将运行在 `http://localhost:5173`。
* **自动映射代理**：开发服务器会自动加载 `pt_frontend` 下的环境变量，并将本地接口、`content/` 静态资源请求通过反向代理映射至您的本地 PHP 路径下。

### 3. 开发路径自定义 (.env.local)
默认情况下，Vite 代理期望您的本地 PHP 服务运行在 `http://localhost/PeachtreesCMS/pt_api/` 下。
如果您的本地 PHP 文件夹名不同（例如为 `http://localhost/my-blog/`）：
1. 进入 `pt_frontend/` 目录。
2. 将 `.env.example` 复制一份并命名为 `.env.local` (该文件已被 git 忽略)。
3. 修改变量为您的实际本地路径：
   ```ini
   VITE_API_BASE_URL=/my-blog/pt_api/
   ```
4. 重新运行 `pnpm dev`，所有的代理重写和前端开发接口将完美自适应适配到新路径。

### 4. 自动化构建与打包（Release）
当您完成修改并准备发布时，无需手动拼装文件，只需在项目根目录下运行：
```bash
pnpm package
```
该脚本会自动：
1. 安装并编译前端，输出生产资源。
2. 创建暂存区，自动拼装、合并前端 HTML/CSS/JS、公共资源和 `pt_api/` 后端文件。
3. **安全过滤**：自动剔除开发产生的 `pt_api/.env`、`.env.local` 等本地环境文件、安装锁文件 `pt_api/.installed` 以及会话数据（`pt_api/sessions/` 下的会话文件，保留其 `.htaccess` 守卫）。
4. **一键压缩**：调用系统原生 zip 工具，在项目根目录下生成开箱即用的 `release.zip`。
5. **发布前自检**：回读压缩包并逐项断言（敏感文件必须缺席、`.htaccess` 等必需文件必须在位）。任一不满足会**删除 `release.zip` 并以非零码退出**，避免发出"脏包"。

> 仅需重新打包、复用已有前端产物时，可设置 `PT_SKIP_BUILD=1` 跳过第 1 步（例如 `PT_SKIP_BUILD=1 pnpm package` 或 `PT_SKIP_BUILD=1 node scripts/package.js`）。

---
This project uses a custom non-commercial license. See LICENSE file for details.

本项目使用了非商业性授权协议。请查看 LICENSE 文件以获得更多信息。
