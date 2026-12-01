#!/usr/bin/env node
/**
 * Strings `wp i18n make-pot` can't see, as a .pot to merge into its output:
 * Twig `__()`, `_x()` and `_n()` calls of one text domain, and the labels in
 * ACF JSON (field groups, post types, taxonomies, options pages).
 *
 *   node pot-extra.mjs <domain> <out.pot> <dir> [<dir> …]
 *
 * Then, in the container:
 *   wp i18n make-pot . languages/<domain>.pot --domain=<domain> \
 *     --exclude=node_modules,dist,build,vendor,acf-json,bin --merge=<out.pot>
 *
 * Directories are searched recursively; node_modules, vendor, dist and build
 * are skipped. A directory named acf-json is read for ACF labels. References
 * are relative to the folder above the .pot's (the theme or plugin, for
 * languages/extra.pot), as make-pot writes them.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const [ domain, out, ...dirs ] = process.argv.slice( 2 );
if ( ! domain || ! out || ! dirs.length ) {
	console.error( 'Usage: node pot-extra.mjs <domain> <out.pot> <dir> [<dir> …]' );
	process.exit( 1 );
}

const SKIP = new Set( [ 'node_modules', 'vendor', 'dist', 'build', '.git' ] );
const entries = new Map(); // key: context \u0004 msgid → { msgid, plural, context, refs:Set, comment }

function add( msgid, ref, { context = '', plural = '', comment = '' } = {} ) {
	if ( ! msgid || typeof msgid !== 'string' ) {
		return;
	}
	const key = `${ context }\u0004${ msgid }`;
	const entry = entries.get( key ) || { msgid, plural, context, refs: new Set(), comment };
	entry.refs.add( ref );
	entries.set( key, entry );
}

function walk( dir, fn ) {
	for ( const name of readdirSync( dir ) ) {
		if ( SKIP.has( name ) ) {
			continue;
		}
		const path = join( dir, name );
		if ( statSync( path ).isDirectory() ) {
			walk( path, fn );
		} else {
			fn( path );
		}
	}
}

// A quoted Twig string: '…' or "…" with backslash escapes.
const STR = String.raw`(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")`;
const unq = ( a, b ) => ( a ?? b ).replace( /\\(.)/g, '$1' );
const lineOf = ( text, index ) => text.slice( 0, index ).split( '\n' ).length;

function twig( path, root ) {
	const text = readFileSync( path, 'utf8' );
	const ref = ( i ) => `${ relative( root, path ) }:${ lineOf( text, i ) }`;
	const d = String.raw`\s*,\s*['"]${ domain.replace( /[-]/g, '\\-' ) }['"]\s*\)`;
	for ( const m of text.matchAll( new RegExp( String.raw`\b__\(\s*${ STR }${ d }`, 'g' ) ) ) {
		add( unq( m[ 1 ], m[ 2 ] ), ref( m.index ) );
	}
	for ( const m of text.matchAll( new RegExp( String.raw`\b_x\(\s*${ STR }\s*,\s*${ STR }${ d }`, 'g' ) ) ) {
		add( unq( m[ 1 ], m[ 2 ] ), ref( m.index ), { context: unq( m[ 3 ], m[ 4 ] ) } );
	}
	for ( const m of text.matchAll( new RegExp( String.raw`\b_n\(\s*${ STR }\s*,\s*${ STR }\s*,[^,]+${ d }`, 'g' ) ) ) {
		add( unq( m[ 1 ], m[ 2 ] ), ref( m.index ), { plural: unq( m[ 3 ], m[ 4 ] ) } );
	}
}

// ACF JSON: the keys ACF passes through its translation on load.
const ACF_KEYS = new Set( [
	'title', 'label', 'instructions', 'prepend', 'append', 'placeholder', 'button_label',
	'message', 'description', 'menu_title', 'page_title', 'update_button', 'updated_message',
] );
const ACF_LABEL_GROUPS = new Set( [ 'labels' ] );

function acf( path, root ) {
	let data;
	try {
		data = JSON.parse( readFileSync( path, 'utf8' ) );
	} catch {
		return;
	}
	const ref = relative( root, path );
	( function visit( node, parent ) {
		if ( Array.isArray( node ) ) {
			node.forEach( ( item ) => visit( item, parent ) );
			return;
		}
		if ( ! node || typeof node !== 'object' ) {
			return;
		}
		for ( const [ key, value ] of Object.entries( node ) ) {
			if ( typeof value === 'string' && value.trim() && ( ACF_KEYS.has( key ) || ACF_LABEL_GROUPS.has( parent ) ) ) {
				add( value, ref );
			} else if ( key === 'choices' && value && typeof value === 'object' && ! Array.isArray( value ) ) {
				Object.values( value ).forEach( ( choice ) => typeof choice === 'string' && add( choice, ref ) );
			} else if ( typeof value === 'object' ) {
				visit( value, key );
			}
		}
	} )( data, '' );
}

const root = dirname( dirname( resolve( out ) ) );
for ( const dir of dirs ) {
	walk( dir, ( path ) => {
		if ( path.endsWith( '.twig' ) ) {
			twig( path, root );
		} else if ( path.endsWith( '.json' ) && /(^|\/)acf-json\//.test( path ) ) {
			acf( path, root );
		}
	} );
}

const esc = ( s ) => s.replace( /\\/g, '\\\\' ).replace( /"/g, '\\"' ).replace( /\n/g, '\\n' ).replace( /\t/g, '\\t' );
let pot = `msgid ""\nmsgstr ""\n"Content-Type: text/plain; charset=UTF-8\\n"\n"X-Domain: ${ domain }\\n"\n`;
for ( const e of entries.values() ) {
	pot += `\n#: ${ [ ...e.refs ].join( ' ' ) }\n`;
	if ( e.context ) {
		pot += `msgctxt "${ esc( e.context ) }"\n`;
	}
	pot += `msgid "${ esc( e.msgid ) }"\n`;
	if ( e.plural ) {
		pot += `msgid_plural "${ esc( e.plural ) }"\nmsgstr[0] ""\nmsgstr[1] ""\n`;
	} else {
		pot += 'msgstr ""\n';
	}
}
writeFileSync( out, pot );
console.error( `${ entries.size } strings → ${ out }` );
