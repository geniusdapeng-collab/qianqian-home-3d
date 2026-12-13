#!/bin/sh
set -eu
cd "$(dirname "$0")"
for runtime in "$(command -v node || true)" /opt/homebrew/bin/node /usr/local/bin/node /Applications/ChatGPT.app/Contents/Resources/node; do
  if [ -x "$runtime" ] && "$runtime" -e 'process.exit(+process.versions.node.split(".")[0] >= 24 ? 0 : 1)'; then
    exec "$runtime" launch.mjs
  fi
done
echo "未找到 Node.js 24 或更新版本。可直接打开 docs/index.html 体验浏览器版。"
exit 1
