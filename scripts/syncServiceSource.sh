#!/usr/bin/env bash
# 任务完成后的标准收尾：把当前源码同步到本机已安装的 transweb-service。
# 用法：bash scripts/syncServiceSource.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAGING="$(mktemp -d "${TMPDIR:-/tmp}/transweb-sync-bucket.XXXXXX")"
APP_DIR="$(npm root -g)/transweb-service/app"

cleanup() {
  rm -rf "$STAGING"
}
trap cleanup EXIT

if ! command -v transweb >/dev/null 2>&1; then
  echo "找不到 transweb 命令；请先全局安装 transweb-service。" >&2
  exit 127
fi

echo "[1/4] 同步服务端与 static（不包含 bucket）..."
cp "$APP_DIR/package.json" "$STAGING/package.before.json" 2>/dev/null || true
cp "$APP_DIR/package-lock.json" "$STAGING/package-lock.before.json" 2>/dev/null || true
SYNC_LOG="$STAGING/sync-all.log"
transweb sync all --source "$ROOT" --yes 2>&1 | tee "$SYNC_LOG"

# transweb sync 只要发现 package.json / package-lock.json 变化就会跳过自动重启。
# 本次新增 npm script 也属于这种变化：依赖声明未变时直接补一次 restart；
# 依赖声明或 lock 真的变化时停止并提示安装依赖，不自动猜测。
if grep -q '已跳过自动重启' "$SYNC_LOG"; then
  if node - "$STAGING/package.before.json" "$APP_DIR/package.json" "$STAGING/package-lock.before.json" "$APP_DIR/package-lock.json" <<'NODE'
const fs = require('fs');
const crypto = require('crypto');
const [beforePkg, afterPkg, beforeLock, afterLock] = process.argv.slice(2);
const pick = (file) => {
  const p = JSON.parse(fs.readFileSync(file, 'utf8'));
  return JSON.stringify({
    dependencies: p.dependencies || {},
    devDependencies: p.devDependencies || {},
    optionalDependencies: p.optionalDependencies || {},
    peerDependencies: p.peerDependencies || {},
    overrides: p.overrides || {}
  });
};
const hash = (file) => fs.existsSync(file)
  ? crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  : '';
process.exit(pick(beforePkg) === pick(afterPkg) && hash(beforeLock) === hash(afterLock) ? 0 : 1);
NODE
  then
    echo "package.json 仅脚本 / 元数据变化，依赖未变；补执行 Web 重启..."
    transweb restart
  else
    echo "依赖声明或 package-lock.json 已变化，请先执行：" >&2
    echo "  cd \"$APP_DIR\" && npm ci --omit=dev && transweb restart" >&2
    exit 2
  fi
fi

echo "[2/4] 准备过滤后的 bucket 同步源..."
mkdir -p "$STAGING/static/bucket"
rsync -a --delete \
  --exclude 'githubDemo/' \
  --exclude 'apps/micro-lesson_副本/' \
  --exclude 'personal/' \
  --exclude 'logs/' \
  --exclude 'wxPayLog/' \
  --exclude '.DS_Store' \
  --exclude '.transweb/' \
  --exclude '*.log' \
  --exclude '.env' \
  "$ROOT/static/bucket/" "$STAGING/static/bucket/"
printf '// staging source for transweb sync bucket\n' > "$STAGING/webServer.js"

echo "[3/4] 同步 bucket（跳过 githubDemo / 副本 / personal 等本地目录）..."
transweb sync bucket --source "$STAGING" --yes

echo "[4/4] 复查..."
DRY_RUN="$(transweb sync all --source "$ROOT" --dry-run 2>&1)"
printf '%s\n' "$DRY_RUN" | tail -3
if ! printf '%s' "$DRY_RUN" | grep -q '目标服务已是最新'; then
  echo "同步后仍有待更新文件，请检查上面的 dry-run 输出。" >&2
  exit 1
fi

transweb status | sed -n '1,14p'
