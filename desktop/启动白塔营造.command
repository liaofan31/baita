#!/bin/bash
# 白塔营造（Tidewater）本地启动器
# 双击即可：启动 Vite 开发服务器并打开浏览器。关掉本窗口或按 Ctrl+C 停止。

DIR="$(cd "$(dirname "$0")" && pwd)"
PORT=5189
URL="http://127.0.0.1:$PORT/"
PROXY_OFF=(--noproxy '*')

# ---- 找到 Node（本机 Node 装在 WorkBuddy 的运行时目录里，不在默认 PATH 上） ----
NODE_CUR="$(cat "$HOME/.workbuddy/binaries/node/current" 2>/dev/null | tr -d '[:space:]')"
for d in \
  "$HOME/.workbuddy/binaries/node/versions/$NODE_CUR/bin" \
  /opt/homebrew/bin \
  /usr/local/bin \
  "$HOME/.nvm/versions/node/"*/bin ; do
  if [ -x "$d/node" ]; then PATH="$d:$PATH"; break; fi
done

printf '\033[1;36m'
printf '  白塔营造 · 高原寺院\n'
printf '\033[0m'
printf '  目录：%s\n\n' "$DIR"

if ! command -v node >/dev/null 2>&1; then
  printf '\033[1;31m没找到 Node.js。\033[0m请先安装 Node 20+（推荐 22）：https://nodejs.org/\n'
  printf '装好后重新双击本文件即可。\n'
  read -n 1 -s -r -p '按任意键关闭窗口…'
  exit 1
fi
printf '  Node %s\n\n' "$(node -v | tr -d v)"

cd "$DIR" || { echo "无法进入项目目录：$DIR"; read -n 1 -s -r -p '按任意键关闭…'; exit 1; }

# ---- 已经在跑就直接开浏览器 ----
if curl -s "${PROXY_OFF[@]}" -o /dev/null --max-time 2 "$URL"; then
  echo '服务已在运行，直接打开页面。'
  [ "${TW_NO_OPEN:-0}" = "1" ] || open "$URL"
  exit 0
fi

# ---- 首次运行装依赖 ----
if [ ! -d node_modules ]; then
  echo '首次运行，正在安装依赖（约十几秒）…'
  if ! npm install; then
    printf '\n\033[1;31m依赖安装失败。\033[0m检查一下网络，或在本窗口手动执行 npm install 看报错。\n'
    read -n 1 -s -r -p '按任意键关闭窗口…'
    exit 1
  fi
  echo
fi

# ---- 等服务起来后自动打开浏览器 ----
(
  for _ in $(seq 1 60); do
    if curl -s "${PROXY_OFF[@]}" -o /dev/null --max-time 1 "$URL"; then
      [ "${TW_NO_OPEN:-0}" = "1" ] || open "$URL"
      exit 0
    fi
    sleep 0.5
  done
) &

echo "启动开发服务器：$URL"
echo '首次进入要编译几百个着色器，加载条会停一会儿（约 30 秒），之后有缓存就快了。'
echo '----------------------------------------------------------------'
echo

exec npm run dev
