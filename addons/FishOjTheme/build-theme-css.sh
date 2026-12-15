#!/usr/bin/env bash
# 重建 FishOJ 的三份静态样式表（解决 FOUC）。
#
# 为什么需要这个脚本：
#   Hydro 的前端构建会把 addons/*/frontend/*.css 全部打进 entry.js，
#   再由 window._hydroLoad 在运行时 document.head.appendChild(style)。
#   也就是说在 JS 下载/执行完之前，页面只有 Hydro 原生主题 —— 典型的 FOUC。
#   这里把所有插件样式提前抽成静态 CSS，由 layout/html5.html 用 <link> 渲染阻塞加载。
#
# 用法：改完 addons/**/frontend/*.css 之后
#   bash /root/FishOJ/addons/FishOjTheme/build-theme-css.sh
#   cp -a /root/FishOJ/addons/. /root/.hydro/addons/
#   pm2 restart hydrooj
set -euo pipefail
ADDON_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$ADDON_DIR/.." && pwd)"
OUT="$ADDON_DIR/public"
mkdir -p "$OUT"

# 1) 主题包：顺序必须与 theme.page.ts 里原来的 import 顺序一致
THEME_ORDER=(theme.css nav_apple.css tags_sidebar.css pages_gilded.css train_gilded.css contest_gilded.css \
             homework_gilded.css discussion_gilded.css apple_global.css manage_gilded.css login_apple.css problem_apple.css)
: > "$OUT/theme-fishoj.css"
for f in "${THEME_ORDER[@]}"; do
  printf '/* ===== %s ===== */\n' "$f" >> "$OUT/theme-fishoj.css"
  cat "$ADDON_DIR/frontend/$f" >> "$OUT/theme-fishoj.css"
  printf '\n' >> "$OUT/theme-fishoj.css"
done

# 2) 其余插件样式：按 Hydro 前端构建的打包顺序（ProblemIde → AiAssistant → 其余字母序）
#    顺序错了会导致 !important 的覆盖关系变化，请勿随意调整
ADDONS=(
  "$ROOT/ProblemIde/frontend/github-markdown.min.css"
  "$ROOT/ProblemIde/frontend/problem_ide.css"
  "$ROOT/ProblemIde/frontend/problem_ide_markdown.css"
  "$ROOT/AiAssistant/frontend/styles/assistant.css"
  "$ROOT/AiAssistant/frontend/styles/assistant-code.css"
  "$ROOT/AiAssistant/frontend/styles/assistant-welcome-lang.css"
  "$ROOT/AiAssistant/frontend/styles/assistant-mobile.css"
  "$ROOT/AiAssistant/frontend/styles/assistant-ide.css"
  "$ROOT/AiAnalysis/frontend/aiAnalysis.css"
  "$ROOT/HomePage/frontend/home.css"
  "$ROOT/LearningScaffold/frontend/scaffold.css"
  "$ROOT/OfficialSolution/frontend/official_solution.css"
  "$ROOT/OfficialSolution/frontend/textsol_ide.css"
  "$ROOT/VipIntroPage/frontend/vip.css"
)
: > "$OUT/fishoj-addons.css"
for f in "${ADDONS[@]}"; do
  cat "$f" >> "$OUT/fishoj-addons.css"
  printf '\n' >> "$OUT/fishoj-addons.css"
done

# 3) AI Tutor（构建时排在最后）
cat "$ROOT/AiTutor/frontend/aiTutor.css" > "$OUT/fishoj-tutor.css" 2>/dev/null || true

for f in theme-fishoj.css fishoj-addons.css fishoj-tutor.css; do
  printf '%-22s %8s bytes\n' "$f" "$(wc -c < "$OUT/$f")"
done

