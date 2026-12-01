#!/bin/bash
# 一键重打 Windows 免安装版（在 macOS 上交叉打包）
# 产物：~/Desktop/白塔营造-Windows版.zip
set -e

SHELL_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SHELL_DIR/.." && pwd)"
APP_NAME="白塔营造"
# 国内网络直连 GitHub 会失败，Electron 二进制走镜像
export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"

printf '\n=== 1/5 构建前端产物 ===\n'
cd "$ROOT"
npm run build

printf '\n=== 2/5 准备 Electron 依赖 ===\n'
cd "$SHELL_DIR"
[ -d node_modules ] || npm install --no-audit --no-fund
node node_modules/electron/install.js 2>/dev/null || true

printf '\n=== 3/5 拷贝产物 ===\n'
rm -rf app
cp -R "$ROOT/dist" app

printf '\n=== 4/5 打包 win32 x64 ===\n'
rm -rf out
npx @electron/packager . "$APP_NAME" \
  --platform=win32 --arch=x64 --out=out --overwrite \
  --icon="$SHELL_DIR/icon.ico" --app-version=1.0.0 --build-version=1.0.0

STAGE="$SHELL_DIR/out/$APP_NAME-win32-x64"
[ -d "$STAGE" ] || STAGE="$(ls -d "$SHELL_DIR"/out/*-win32-x64 | head -1)"
if [ "$(basename "$STAGE")" != "$APP_NAME" ]; then
  mv "$STAGE" "$SHELL_DIR/out/$APP_NAME"
  STAGE="$SHELL_DIR/out/$APP_NAME"
fi
# 只留中英文语言包，省 45MB
python3 - "$STAGE" <<'PY'
import os, sys, zipfile, glob
stage = sys.argv[1]
keep = {'zh-CN.pak', 'zh-TW.pak', 'en-US.pak', 'en-GB.pak'}
loc = os.path.join(stage, 'locales')
if os.path.isdir(loc):
    for f in glob.glob(os.path.join(loc, '*.pak')):
        if os.path.basename(f) not in keep:
            os.remove(f)
    if not os.listdir(loc):
        raise SystemExit('locales 被清空了，检查 keep 名单')
PY
cp extra/使用说明.txt extra/白塔营造-低配.bat "$STAGE/"

printf '\n=== 5/5 压缩 ===\n'
python3 - "$STAGE" "$HOME/Desktop/$APP_NAME-Windows版.zip" <<'PY'
import os, sys, zipfile
src, out = sys.argv[1], sys.argv[2]
if os.path.exists(out):
    os.remove(out)
files = []
for root, _dirs, fs in os.walk(src):
    for f in fs:
        p = os.path.join(root, f)
        files.append((p, os.path.relpath(p, os.path.dirname(src))))
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=6, allowZip64=True) as z:
    for p, arc in files:
        z.write(p, arc)
print('写出', out, round(os.path.getsize(out) / 1048576, 1), 'MB，共', len(files), '个文件')
PY

printf '\n完成：%s\n' "$HOME/Desktop/$APP_NAME-Windows版.zip"
