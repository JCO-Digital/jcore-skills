#!/usr/bin/env node
/**
 * Run scripts in a local WordPress block editor, headless, and print what the
 * last expression returns as JSON.
 *
 *   node run-in-editor.cjs --cookies cookies.json \
 *     --script convert-content.js --script bin/jcore2-migrate/transforms.js \
 *     --eval "jcoreMigrate.run({ types: ['pages'], dryRun: true })" \
 *     --out report.json
 *
 * cookies.json comes from auth-cookies.php (it also holds the site URL; pass
 * --site to override). Opens wp-admin/post-new.php, waits until the editor
 * has registered its blocks, adds the scripts in order and awaits --eval.
 *
 * Needs Playwright: `npm i --prefix <dir> playwright` and NODE_PATH=<dir>/node_modules,
 * or run it from a project that has Playwright installed.
 */
'use strict';

const fs = require( 'fs' );
const path = require( 'path' );

function args( argv ) {
	const out = { script: [] };
	for ( let i = 2; i < argv.length; i++ ) {
		const key = argv[ i ].replace( /^--/, '' );
		const value = argv[ i + 1 ];
		i++;
		if ( key === 'script' ) {
			out.script.push( value );
		} else {
			out[ key ] = value;
		}
	}
	return out;
}

( async () => {
	const opts = args( process.argv );
	if ( ! opts.cookies || ! opts.eval ) {
		console.error( 'Usage: run-in-editor.cjs --cookies cookies.json [--site URL] --script file.js … --eval "expression" [--out file.json] [--timeout ms]' );
		process.exit( 2 );
	}
	let playwright;
	try {
		playwright = require( 'playwright' );
	} catch ( e ) {
		console.error( 'Playwright not found. npm i --prefix /some/dir playwright, then NODE_PATH=/some/dir/node_modules node run-in-editor.cjs …' );
		process.exit( 2 );
	}

	const auth = JSON.parse( fs.readFileSync( opts.cookies, 'utf8' ) );
	const site = ( opts.site || auth.site ).replace( /\/?$/, '/' );
	const timeout = parseInt( opts.timeout || '600000', 10 );

	const browser = await playwright.chromium.launch();
	const context = await browser.newContext( { ignoreHTTPSErrors: true } );
	await context.addCookies( auth.cookies.map( ( c ) => ( { name: c.name, value: c.value, url: site } ) ) );
	const page = await context.newPage();
	page.setDefaultTimeout( timeout );
	page.on( 'pageerror', ( e ) => console.error( 'page error:', e.message ) );

	try {
		await page.goto( site + 'wp-admin/post-new.php', { waitUntil: 'domcontentloaded' } );
		if ( page.url().includes( 'wp-login.php' ) ) {
			throw new Error( 'Not logged in: the cookies are expired or for another site. Generate them again with auth-cookies.php.' );
		}
		await page.waitForFunction(
			() => window.wp && window.wp.blocks && window.wp.blockSerializationDefaultParser && window.wp.apiFetch && window.wp.blocks.getBlockTypes().length > 50,
			null,
			{ timeout: 120000 }
		);
		// Server-registered and plugin blocks register a moment after core.
		await page.waitForTimeout( 1500 );
		for ( const file of opts.script ) {
			await page.addScriptTag( { content: fs.readFileSync( path.resolve( file ), 'utf8' ) + `\n//# sourceURL=${ path.basename( file ) }` } );
		}
		const result = await page.evaluate( ( expression ) => Promise.resolve( ( 0, eval )( expression ) ), opts.eval );
		const json = JSON.stringify( result, null, '\t' );
		if ( opts.out ) {
			fs.writeFileSync( opts.out, json );
			console.log( `Wrote ${ opts.out }` );
			if ( result && result.summary ) {
				console.log( JSON.stringify( result.summary ) );
			}
		} else {
			console.log( json );
		}
	} catch ( e ) {
		console.error( e.message );
		process.exitCode = 1;
	} finally {
		await browser.close();
	}
} )();
