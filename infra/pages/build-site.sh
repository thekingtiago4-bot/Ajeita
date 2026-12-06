#!/usr/bin/env bash
# Builds the public demo site for GitHub Pages (DEC-030):
#   /            landing (Next.js static export)
#   /demo/       presenter page (app in a phone frame + script)
#   /app/        Expo web build in demo mode (in-browser fake API, fictional data)
# Usage: PAGES_BASE=/Ajeita infra/pages/build-site.sh  → output in ./site
set -euo pipefail
BASE="${PAGES_BASE:?set PAGES_BASE, e.g. /Ajeita}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$ROOT/site"
rm -rf "$OUT"

(cd "$ROOT" && pnpm exec turbo run build --filter=@ajeita/web^... --filter=@ajeita/mobile^... >/dev/null)
(cd "$ROOT/apps/web" && PAGES_BASE="$BASE" npx next build >/dev/null)
cp -r "$ROOT/apps/web/out" "$OUT"

(cd "$ROOT/apps/mobile" && CI=1 EXPO_PUBLIC_DEMO=1 EXPO_BASE_URL="$BASE/app" \
  npx expo export --platform web --output-dir "$OUT/app" >/dev/null)

# GitHub Pages serves /404.html for unknown paths. The app keeps state in memory, so a deep link
# (e.g. a reload on /app/booking/x) restarts the demo at /app/.
python3 - "$OUT/404.html" "$BASE" <<'PY'
import sys
path, base = sys.argv[1], sys.argv[2]
html = open(path, encoding='utf-8').read()
script = f"<script>if(location.pathname.startsWith('{base}/app/'))location.replace('{base}/app/');</script>"
open(path, 'w', encoding='utf-8').write(html.replace('<head>', '<head>' + script, 1))
PY
touch "$OUT/.nojekyll" # keep _next/ and _expo/ folders
echo "site built at $OUT ($(du -sh "$OUT" | cut -f1))"
