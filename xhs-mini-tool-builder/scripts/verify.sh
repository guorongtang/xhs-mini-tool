#!/usr/bin/env bash
# verify.sh — 技能自检入口：切到技能根，运行端到端 self-check。
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT}"

if ! command -v node >/dev/null 2>&1; then
  echo "错误: 未找到 node，需要 Node >= 22（本引擎零第三方依赖）" >&2
  exit 1
fi

if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)'; then
  echo "错误: 当前 node $(node --version)，需要 Node >= 22" >&2
  exit 1
fi

exec node scripts/self-check.mjs "$@"
