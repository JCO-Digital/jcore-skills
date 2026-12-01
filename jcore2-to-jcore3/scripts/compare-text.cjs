#!/usr/bin/env node
/**
 * Compare where every piece of text sits inside one element (the footer, the
 * header, a card) on the old and the new site: x, y, width and height of
 * each text, relative to the element, plus the element's height. The texts
 * are the same on both sites even when the markup isn't, so this shows
 * exactly which gap or line height differs.
 *
 *   node compare-text.cjs <old url> <new url> <selector> [width …]
 *   node compare-text.cjs https://old.localhost/ https://new.localhost/ footer 1440 768 390
 *
 * --new-selector <selector>  when the element has another selector on the new site
 * --click <list>             Playwright selectors to click first, comma separated,
 *                            to open what the element is in (a menu, an accordion):
 *                            "button.hamburger,text=Products"
 * --new-click <list>         the same for the new site, when its selectors differ
 * --also <selector>          more elements to place (icons, images), by index
 * --all                      print every text, not only the ones that differ
 * --tolerance <px>           default 1.5
 *
 * Needs Playwright (NODE_PATH=<dir>/node_modules). Local sites only.
 */
'use strict';

const args = process.argv.slice( 2 );
const opt = ( name, fallback ) => {
	const i = args.indexOf( name );
	return i === -1 ? fallback : args.splice( i, 2 )[ 1 ];
};
const flag = ( name ) => {
	const i = args.indexOf( name );
	return i === -1 ? false : !! args.splice( i, 1 );
};
const newSelector = opt( '--new-selector', '' );
const list = ( value ) => value.split( ',' ).map( ( item ) => item.trim() ).filter( Boolean );
const clicks = list( opt( '--click', '' ) );
const newClicks = list( opt( '--new-click', '' ) );
const also = opt( '--also', '' );
const tolerance = parseFloat( opt( '--tolerance', '1.5' ) );
const all = flag( '--all' );
const [ oldUrl, newUrl, selector, ...widths ] = args;
if ( ! oldUrl || ! newUrl || ! selector ) {
	console.error( 'Usage: node compare-text.cjs <old url> <new url> <selector> [width …]' );
	process.exit( 1 );
}

function measure( { selector: sel, also: extra } ) {
	const root = document.querySelector( sel );
	if ( ! root ) {
		return null;
	}
	const top = root.getBoundingClientRect().top;
	const r1 = ( n ) => Math.round( n * 10 ) / 10;
	const out = { '(height)': [ 0, 0, r1( root.getBoundingClientRect().width ), r1( root.getBoundingClientRect().height ) ] };
	const seen = {};
	const walker = document.createTreeWalker( root, NodeFilter.SHOW_TEXT );
	let node;
	while ( ( node = walker.nextNode() ) ) {
		const text = node.textContent.trim().replace( /\s+/g, ' ' );
		if ( ! text || node.parentElement.closest( 'script, style, .sr-only, .screen-reader-text' ) ) {
			continue;
		}
		const range = document.createRange();
		range.selectNodeContents( node );
		const box = range.getBoundingClientRect();
		if ( ! box.height ) {
			continue;
		}
		let key = text.slice( 0, 28 );
		seen[ key ] = ( seen[ key ] || 0 ) + 1;
		if ( seen[ key ] > 1 ) {
			key += ' #' + seen[ key ];
		}
		out[ key ] = [ r1( box.left ), r1( box.top - top ), r1( box.width ), r1( box.height ) ];
	}
	if ( extra ) {
		[ ...root.querySelectorAll( extra ) ].forEach( ( el, i ) => {
			const box = el.getBoundingClientRect();
			out[ `${ extra } [${ i }]` ] = [ r1( box.left ), r1( box.top - top ), r1( box.width ), r1( box.height ) ];
		} );
	}
	return out;
}

( async () => {
	const { chromium } = require( 'playwright' );
	const browser = await chromium.launch();
	for ( const width of widths.length ? widths : [ '1440' ] ) {
		const read = async ( url, sel, steps ) => {
			const page = await ( await browser.newContext( { viewport: { width: +width, height: 900 }, ignoreHTTPSErrors: true } ) ).newPage();
			await page.goto( url, { waitUntil: 'networkidle' } );
			// Lazy images and anything that loads on scroll.
			await page.evaluate( async () => {
				for ( let y = 0; y < document.body.scrollHeight; y += 600 ) {
					window.scrollTo( 0, y );
					await new Promise( ( r ) => setTimeout( r, 60 ) );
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
			for ( const step of steps ) {
				await page.locator( step ).locator( 'visible=true' ).first().click();
				await page.waitForTimeout( 900 );
			}
			const result = await page.evaluate( measure, { selector: sel, also } );
			await page.close();
			return result;
		};
		const [ before, after ] = [ await read( oldUrl, selector, clicks ), await read( newUrl, newSelector || selector, newClicks.length ? newClicks : clicks ) ];
		console.log( `== ${ width }px` );
		if ( ! before || ! after ) {
			console.log( `   ${ ! before ? 'old' : 'new' }: no element matches the selector` );
			continue;
		}
		let differing = 0;
		for ( const key of Object.keys( before ) ) {
			if ( ! after[ key ] ) {
				console.log( `   ${ key.padEnd( 30 ) } old ${ before[ key ].join( ' ' ) } | not on the new site` );
				differing++;
				continue;
			}
			const d = before[ key ].map( ( v, i ) => Math.round( ( after[ key ][ i ] - v ) * 10 ) / 10 );
			const off = d.some( ( v ) => Math.abs( v ) > tolerance );
			differing += off ? 1 : 0;
			if ( off || all ) {
				console.log( `   ${ key.padEnd( 30 ) } old ${ before[ key ].join( ' ' ).padEnd( 24 ) } new ${ after[ key ].join( ' ' ).padEnd( 24 ) } Δ x ${ d[ 0 ] } y ${ d[ 1 ] } w ${ d[ 2 ] } h ${ d[ 3 ] }` );
			}
		}
		Object.keys( after ).filter( ( key ) => ! before[ key ] ).forEach( ( key ) => console.log( `   ${ key.padEnd( 30 ) } only on the new site: ${ after[ key ].join( ' ' ) }` ) );
		console.log( `   ${ differing } of ${ Object.keys( before ).length } differ by more than ${ tolerance }px` );
	}
	await browser.close();
} )();
