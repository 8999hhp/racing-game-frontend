#!/usr/bin/env bash
# 在云主机上的 frontend 仓库目录内执行：bash deploy/deploy-frontend.sh
# 作用：构建静态站点并原子替换 Nginx 托管的目录（默认 /var/www/vesper/frontend/dist）。
set -euo pipefail
cd "$(dirname "$0")/.."

TARGET="${FRONTEND_DIR:-/var/www/vesper/frontend}"

echo "[1/3] 安装依赖"
pnpm install --frozen-lockfile

echo "[2/3] 构建生产版本"
pnpm build

echo "[3/3] 发布到 ${TARGET}/dist"
sudo mkdir -p "${TARGET}/dist.new" "${TARGET}/dist.prev"
sudo rm -rf "${TARGET}/dist.new"
sudo cp -r dist "${TARGET}/dist.new"
sudo rm -rf "${TARGET}/dist.prev"
if [ -d "${TARGET}/dist" ]; then sudo mv "${TARGET}/dist" "${TARGET}/dist.prev"; fi
sudo mv "${TARGET}/dist.new" "${TARGET}/dist"
sudo chown -R www-data:www-data "${TARGET}/dist" 2>/dev/null || true
sudo nginx -t
sudo systemctl reload nginx
echo "前端已发布。Nginx 会直接提供 ${TARGET}/dist 下的静态资源。"
