#!/usr/bin/env bash
# The whole conversion in one run: copy the old local site's database, set the
# new site up (setup.sh) and convert the content in the block editor.
#
#   bin/jcore2-migrate/convert.sh [--dry-run] [--no-import] [report.json]
#
# --dry-run    convert without saving (the report says what would change)
# --no-import  keep the current database (only for a dry run, or for blocks
#              that had no transform before: converting converted content
#              maps colours twice)
#
# OLD_PROJECT   the old site's project folder (default: this folder's name
#               without -new, next to it)
# TYPES         REST bases to convert, comma separated: add the project's
#               post types (default pages,posts,blocks,jcore-global-content)
# JCORE_SKILL   the jcore2-to-jcore3 skill's scripts
# NODE_PATH     a node_modules folder with Playwright
set -euo pipefail
cd "$(dirname "$0")/../.."
skill="${JCORE_SKILL:-$HOME/.claude/skills/jcore2-to-jcore3/scripts}"
old="${OLD_PROJECT:-../$(basename "$PWD" | sed 's/-new$//')}"
types="'$(echo "${TYPES:-pages,posts,blocks,jcore-global-content}" | sed "s/,/','/g")'"
dry=false
import=true
report=.jcore/convert-report.json
for arg in "$@"; do
	case "$arg" in
		--dry-run) dry=true ;;
		--no-import) import=false ;;
		*) report="$arg" ;;
	esac
done

if $import; then
	( cd "$old" && jcore run wp db export - ) > .jcore/sql/update.sql
	jcore pull db < /dev/null
	bin/jcore2-migrate/setup.sh
fi

cookies="$(mktemp)"
trap 'rm -f "$cookies"' EXIT
jcore run wp eval-file - < "$skill/auth-cookies.php" > "$cookies"
node "$skill/run-in-editor.cjs" --cookies "$cookies" \
	--script "$skill/convert-content.js" \
	--script bin/jcore2-migrate/transforms.js \
	--eval "jcoreMigrate.run({ types: [ $types ], dryRun: $dry })" \
	--out "$report" > /dev/null

python3 - "$report" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
print('summary  ', d.get('summary'))
print('remaining', d.get('remaining'))
print('errors   ', d.get('errors'))
print('warnings ', len(d.get('warnings') or []))
PY
