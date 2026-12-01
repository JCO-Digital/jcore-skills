#!/usr/bin/env bash
# Regenerate the theme's and Lohko's .pot files, merge them into the Finnish
# .po files, and compile .mo, .l10n.php and (Lohko) the editor JSON files.
# Translate the new empty msgstr's in the .po files, then run this again.
#   bin/make-translations.sh [locale]   (default fi)
# The theme is the folder named after the project (THEME overrides it), Lohko
# is wp-content/plugins/lohko (LOHKO overrides it).
set -euo pipefail
cd "$(dirname "$0")/.."
locale="${1:-fi}"
container="$(basename "$PWD")-wordpress-1"
wp() { local dir="$1"; shift; docker exec -u jcore -w "/project/$dir" "$container" wp "$@"; }

# Theme: text domain jcore, files languages/<locale>.po.
theme="wp-content/themes/${THEME:-$(basename "$PWD")}"
node bin/pot-extra.mjs jcore "$theme/languages/extra.pot" "$theme/views" "$theme/acf-json"
wp "$theme" i18n make-pot . languages/jcore.pot --domain=jcore \
	--exclude=node_modules,dist,vendor,acf-json,bin --merge=languages/extra.pot
rm "$theme/languages/extra.pot"
po="languages/$locale.po"
[ -f "$theme/$po" ] || cp "$theme/languages/jcore.pot" "$theme/$po"
wp "$theme" i18n update-po languages/jcore.pot "$po"
wp "$theme" i18n make-mo "$po" languages/
wp "$theme" i18n make-php "$po" languages/

# Lohko: text domain lohko, files languages/lohko-<locale>.po. WP-CLI rather
# than the package's make-pot script, which writes ISO-8859-1.
lohko="wp-content/plugins/${LOHKO:-lohko}"
node bin/pot-extra.mjs lohko "$lohko/languages/extra.pot" "$lohko/src"
wp "$lohko" i18n make-pot . languages/lohko.pot --domain=lohko \
	--exclude=node_modules,build,vendor,bin --merge=languages/extra.pot
rm "$lohko/languages/extra.pot"
po="languages/lohko-$locale.po"
[ -f "$lohko/$po" ] || cp "$lohko/languages/lohko.pot" "$lohko/$po"
wp "$lohko" i18n update-po languages/lohko.pot "$po"
wp "$lohko" i18n make-mo "$po" languages/
wp "$lohko" i18n make-php "$po" languages/
# Editor strings: the .po refers to src/, WordPress loads build/<block>/*.js.
node - "$lohko" > "$lohko/languages/map.json" <<'JS'
const { readdirSync, existsSync, readFileSync } = require( 'node:fs' );
const root = process.argv[ 2 ];
const map = {};
const blocks = readdirSync( `${ root }/src` ).filter( ( b ) => existsSync( `${ root }/build/${ b }/index.js` ) );
for ( const b of blocks ) {
	for ( const f of readdirSync( `${ root }/src/${ b }` ).filter( ( f ) => f.endsWith( '.js' ) ) ) {
		map[ `src/${ b }/${ f }` ] = `build/${ b }/${ f === 'view.js' ? 'view' : 'index' }.js`;
	}
}
if ( existsSync( `${ root }/src/shared` ) ) {
	for ( const f of readdirSync( `${ root }/src/shared` ).filter( ( f ) => f.endsWith( '.js' ) ) ) {
		const name = f.replace( /\.js$/, '' );
		map[ `src/shared/${ f }` ] = blocks
			.filter( ( b ) => readdirSync( `${ root }/src/${ b }` ).some( ( x ) => x.endsWith( '.js' ) && readFileSync( `${ root }/src/${ b }/${ x }`, 'utf8' ).includes( `shared/${ name }` ) ) )
			.map( ( b ) => `build/${ b }/index.js` );
	}
}
console.log( JSON.stringify( map, null, 1 ) );
JS
rm -f "$lohko"/languages/lohko-"$locale"-*.json
wp "$lohko" i18n make-json "$po" languages/ --no-purge --use-map=languages/map.json
rm "$lohko/languages/map.json"

# Loco Translate backups are never committed.
rm -f "$theme"/languages/*.po~ "$lohko"/languages/*.po~
