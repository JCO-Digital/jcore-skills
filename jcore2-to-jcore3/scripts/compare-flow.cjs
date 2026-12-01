#!/usr/bin/env node
/**
 * Compare the vertical flow of a page on the old and the new site, block by
 * block: where each top-level block of the content starts and how tall it is.
 * A page that is "400px shorter" is usually three or four blocks that each
 * differ; this names them.
 *
 *   node compare-flow.cjs <old url> <new url> [width …]
 *   node compare-flow.cjs https://old.localhost/page/ https://new.localhost/page/ 1440 390
 *
 * Prints the main area's height on both, then every block where the drift
 * between the two changes by more than a few pixels ("step"): the block
 * BEFORE that line is the one that differs. With a different number of
 * blocks (one old block became two) it prints both lists instead.
 *
 * --root-old / --root-new: selector of the element whose children are the
 * blocks (default: .wp-block-post-content, .content-container or main).
 * --skip-old / --skip-new: selector of blocks to leave out of the list, for
 * an old block that became two (a list and its button row:
 * --skip-new ".wp-block-jcore-latest-posts + .wp-block-buttons"). The
 * skipped block's height shows as drift at the next one.
 * Needs Playwright (NODE_PATH=<dir>/node_modules). Local sites only.
 */
'use strict';

const args = process.argv.slice( 2 );
const opt = ( name, fallback ) => {
	const i = args.indexOf( name );
	return i === -1 ? fallback : args.splice( i, 2 )[ 1 ];
};
const rootOld = opt( '--root-old', '' );
const rootNew = opt( '--root-new', '' );
const skipOld = opt( '--skip-old', '' );
const skipNew = opt( '--skip-new', '' );
const tolerance = parseInt( opt( '--tolerance', '6' ), 10 );
const [ oldUrl, newUrl, ...widths ] = args;
if ( ! oldUrl || ! newUrl ) {
	console.error( 'Usage: node compare-flow.cjs <old url> <new url> [width …]' );
	process.exit( 1 );
}

function flow( { selector, skip } ) {
	const main = document.querySelector( 'main' ) || document.body;
	const root =
		( selector && document.querySelector( selector ) ) ||
		main.querySelector( '.wp-block-post-content' ) ||
		main.querySelector( '.content-container' ) ||
		main;
	const name = ( el ) =>
		el.className
			.toString()
			.replace( /wp-block-|wp-bootstrap-blocks-|is-layout-\S+|wp-container-\S+|has-\S+/g, '' )
			.trim()
			.split( /\s+/ )
			.slice( 0, 2 )
			.join( '.' )
			.slice( 0, 28 ) || el.tagName.toLowerCase();
	return {
		height: Math.round( main.getBoundingClientRect().height ),
		blocks: [ ...root.children ]
			.filter( ( el ) => ! [ 'SCRIPT', 'STYLE' ].includes( el.tagName ) && ! ( skip && el.matches( skip ) ) )
			.map( ( el ) => {
				const r = el.getBoundingClientRect();
				return [ name( el ), Math.round( r.top + window.scrollY ), Math.round( r.height ) ];
			} ),
	};
}

( async () => {
	const { chromium } = require( 'playwright' );
	const browser = await chromium.launch();
	for ( const width of widths.length ? widths : [ '1440', '390' ] ) {
		const measure = async ( url, selector, skip ) => {
			const page = await ( await browser.newContext( { viewport: { width: +width, height: 900 }, ignoreHTTPSErrors: true } ) ).newPage();
			await page.goto( url, { waitUntil: 'networkidle' } );
			// Lazy images get their height when they load.
			await page.evaluate( async () => {
				for ( let y = 0; y < document.body.scrollHeight; y += 600 ) {
					window.scrollTo( 0, y );
					await new Promise( ( r ) => setTimeout( r, 50 ) );
				}
				// A lazy image the quick scroll passed is never requested, and
				// its block then measures too short (or, with width and
				// height attributes, too tall): bring each one into view and
				// wait for it.
				const pending = Array.from( document.images ).filter( ( img ) => ! img.complete && img.getClientRects().length );
				for ( const img of pending ) {
					img.scrollIntoView( { block: 'center' } );
					await new Promise( ( r ) => {
						if ( img.complete ) {
							r();
							return;
						}
						img.addEventListener( 'load', r, { once: true } );
						img.addEventListener( 'error', r, { once: true } );
						setTimeout( r, 4000 );
					} );
				}
				window.scrollTo( 0, 0 );
			} );
			await page.waitForTimeout( 400 );
			const result = await page.evaluate( flow, { selector, skip } );
			await page.context().close();
			return result;
		};
		const a = await measure( oldUrl, rootOld, skipOld );
		const b = await measure( newUrl, rootNew, skipNew );
		console.log( `== ${ width }px: main ${ a.height } → ${ b.height } (${ b.height - a.height >= 0 ? '+' : '' }${ b.height - a.height }), blocks ${ a.blocks.length } / ${ b.blocks.length }` );
		if ( a.blocks.length !== b.blocks.length ) {
			console.log( '   old: ' + a.blocks.map( ( x ) => `${ x[ 0 ] }+${ x[ 2 ] }` ).join( ' | ' ) );
			console.log( '   new: ' + b.blocks.map( ( x ) => `${ x[ 0 ] }+${ x[ 2 ] }` ).join( ' | ' ) );
			continue;
		}
		let drift = 0;
		a.blocks.forEach( ( x, i ) => {
			const y = b.blocks[ i ];
			const d = y[ 1 ] - x[ 1 ];
			if ( Math.abs( d - drift ) > tolerance ) {
				const sign = ( n ) => ( n >= 0 ? '+' : '' ) + n;
				console.log( `   ${ x[ 0 ].padEnd( 28 ) } old y${ String( x[ 1 ] ).padStart( 6 ) } h${ String( x[ 2 ] ).padStart( 5 ) } | new ${ y[ 0 ].padEnd( 28 ) } y${ String( y[ 1 ] ).padStart( 6 ) } h${ String( y[ 2 ] ).padStart( 5 ) } | drift ${ sign( d ) } (step ${ sign( d - drift ) })` );
			}
			drift = d;
		} );
	}
	await browser.close();
} )();
