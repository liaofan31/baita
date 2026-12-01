#!/bin/bash
# 白塔营造 iOS：一键打包并上传 TestFlight
#
# 双击运行，或在终端里 ./打包上传.command
# 每次运行会自动把构建号 +1，然后归档 → 签名导出 → 上传 App Store Connect。
#
# 原理：本机没有登记过任何 iPhone，Xcode 归档阶段的「开发签名」必须绑定设备，
# 一定会失败。所以这里让归档不签名（CODE_SIGNING_ALLOWED=NO），签名放到导出
# 阶段由分发流程完成 —— App Store 分发证书不需要设备。
#
# 想只打包不上传：DRY_RUN=1 ./打包上传.command

set -uo pipefail
cd "$(dirname "$0")" || exit 1

PROJ="BaiTa.xcodeproj"
SCHEME="BaiTa"
ARCHIVE="build/BaiTa.xcarchive"
EXPORT_DIR="build/export"
DRY_RUN="${DRY_RUN:-0}"

blue() { printf '\033[1;34m%s\033[0m\n' "$*"; }
red()  { printf '\033[1;31m%s\033[0m\n' "$*"; }

# ── 0. 环境检查 ────────────────────────────────────────────────────────────
command -v xcodebuild >/dev/null || { red "找不到 xcodebuild，请先安装 Xcode"; exit 1; }
[ -d "$PROJ" ] || { red "当前目录找不到 $PROJ"; exit 1; }

# ── 1. 构建号 +1（Release 配置） ──────────────────────────────────────────
python3 - <<'PY'
import re
p = 'BaiTa.xcodeproj/project.pbxproj'
s = open(p).read()
mark = '0A000000000000000000000E /* Release */ = {'
i = s.index(mark); j = s.index('\n\t\t};', i)
block = s[i:j]
m = re.search(r'CURRENT_PROJECT_VERSION = (\d+);', block)
cur = int(m.group(1))
nxt = cur + 1
block = block.replace(m.group(0), 'CURRENT_PROJECT_VERSION = %d;' % nxt)
open(p, 'w').write(s[:i] + block + s[j:])
print('构建号: %d → %d' % (cur, nxt))
PY

# ── 2. 归档（不签名） ─────────────────────────────────────────────────────
blue "① 归档中…"
rm -rf "$ARCHIVE"
if ! xcodebuild -project "$PROJ" -scheme "$SCHEME" -configuration Release \
        -destination 'generic/platform=iOS' \
        -archivePath "$ARCHIVE" archive > /tmp/baita-archive.log 2>&1; then
    red "归档失败，日志 /tmp/baita-archive.log"
    grep -E "error:" /tmp/baita-archive.log | head -10
    exit 1
fi
echo "   归档成功"

# ── 3. 导出（自动重签分发证书） ───────────────────────────────────────────
if [ "$DRY_RUN" = "1" ]; then
    OPT="ExportOptions.plist"
    blue "② 导出中（DRY_RUN，不上传）…"
else
    OPT="ExportOptions-upload.plist"
    blue "② 签名导出并上传中…"
fi

rm -rf "$EXPORT_DIR"
if ! xcodebuild -exportArchive -archivePath "$ARCHIVE" \
        -exportOptionsPlist "$OPT" -exportPath "$EXPORT_DIR" \
        -allowProvisioningUpdates > /tmp/baita-export.log 2>&1; then
    red "导出/上传失败，日志 /tmp/baita-export.log"
    grep -E "error:|ITMS-" /tmp/baita-export.log | head -10
    exit 1
fi

if [ "$DRY_RUN" = "1" ]; then
    blue "完成：$(ls -lh "$EXPORT_DIR"/*.ipa 2>/dev/null | awk '{print $5, $9}')"
    echo "（未上传，去掉 DRY_RUN 再跑一次就会传到 TestFlight）"
else
    blue "上传完成。等苹果处理 10~40 分钟，之后在 App Store Connect → TestFlight 就能看到新构建。"
fi
