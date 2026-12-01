#!/usr/bin/env node
/**
 * Compare one small element (a link, a button, a menu item) pixel by pixel on
 * the old and the new site, at rest and with the pointer over it. Heights and
 * positions can match while the look doesn't: an underline 1px lower, an
 * arrow that is a little dimmer, a hover state that does something else.
 *
 *   node compare-pixels.cjs <old url> <new url> <old selector> <new selector> [width …]
 *   node compare-pixels.cjs https://old.localhost/page/ https://new.localhost/page/ \
 *     "a.btn-link" ".is-style-link a" 1440 390 --text "Read more" --out /tmp/shots
 *
 * --text <text>     take the first visible match that contains this text
 * --click <list>    Playwright selectors to click first, comma separated, to
 *                   open what the element is in ("text=Products,text=Vans")
 * --pad <px>        room around the element in the screenshot (default 8)
 * --pad-right <px>  room after it, for an arrow that moves (default 110)
 * --out <dir>       write <width>-rest.png and <width>-hover.png there: the
 *                   old site above the new one, three times enlarged
 *
 * Prints the number of pixels that differ and the box they are in (relative
 * to the screenshot), and where the element starts on both pages. A handful
 * of pixels in a thin line or an icon, with a start that differs by a
 * fraction of a pixel, is the page above it and not this element.
 * Needs Playwright (NODE_PATH=<dir>/node_modules). Local sites only.
 */
'use strict';

const fs = require( 'fs' );
const path = require( 'path' );

const args = process.argv.slice( 2 );
const opt = ( name, fallback ) => {
	const i = args.indexOf( name );
	return i === -1 ? fallback : args.splice( i, 2 )[ 1 ];
};
const text = opt( '--text', '' );
const clicks = opt( '--click', '' ).split( ',' ).map( ( s ) => s.trim() ).filter( Boolean );
const pad = parseInt( opt( '--pad', '8' ), 10 );
const padRight = parseInt( opt( '--pad-right', '110' ), 10 );
const out = opt( '--out', '' );
const [ oldUrl, newUrl, oldSelector, newSelector, ...widths ] = args;
if ( ! oldUrl || ! newUrl || ! oldSelector || ! newSelector ) {
	console.error( 'Usage: node compare-pixels.cjs <old url> <new url> <old selector> <new selector> [width …]' );
	process.exit( 1 );
}

// Cookie banners cover what is under them.
const HIDE = '[class*="cookie"], [id*="cookie"], [class*="cmplz"], [class*="cky-"], #CybotCookiebotDialog { display: none !important; }';

async function shoot( browser, url, selector, width ) {
	const page = await ( await browser.newContext( { viewport: { width: +width, height: 900 }, ignoreHTTPSErrors: true } ) ).newPage();
	await page.goto( url, { waitUntil: 'networkidle' } );
	await page.addStyleTag( { content: HIDE } );
	for ( const click of clicks ) {
		await page.locator( click ).locator( 'visible=true' ).first().click();
		await page.waitForTimeout( 900 );
	}
	let found = page.locator( selector );
	if ( text ) {
		found = found.filter( { hasText: text } );
	}
	const el = found.locator( 'visible=true' ).first();
	if ( ! ( await el.count() ) ) {
		await page.close();
		return null;
	}
	await el.scrollIntoViewIfNeeded();
	await page.mouse.move( 0, 0 );
	await page.waitForTimeout( 500 );
	const box = await el.boundingBox();
	const top = await el.evaluate( ( e ) => Math.round( ( e.getBoundingClientRect().top + window.scrollY ) * 100 ) / 100 );
	const clip = { x: Math.max( 0, box.x - pad ), y: Math.max( 0, box.y - pad ), width: box.width + pad + padRight, height: box.height + 2 * pad };
	const rest = await page.screenshot( { clip } );
	// Over the element's start: a link that wraps has nothing in its middle.
	await page.mouse.move( box.x + Math.min( 10, box.width / 2 ), box.y + Math.min( 10, box.height / 2 ) );
	await page.waitForTimeout( 800 );
	const hover = await page.screenshot( { clip } );
	await page.close();
	return { rest, hover, top, size: `${ Math.round( box.width * 10 ) / 10 }×${ Math.round( box.height * 10 ) / 10 }` };
}

// Runs in a blank page: decode both screenshots, count the pixels that
// differ and draw the old one above the new one.
async function diff( [ a, b, picture ] ) {
	const load = ( data ) => new Promise( ( resolve ) => {
		const img = new Image();
		img.onload = () => resolve( img );
		img.src = 'data:image/png;base64,' + data;
	} );
	const [ ia, ib ] = [ await load( a ), await load( b ) ];
	const w = Math.min( ia.width, ib.width );
	const h = Math.min( ia.height, ib.height );
	const pixels = ( img ) => {
		const canvas = document.createElement( 'canvas' );
		canvas.width = w;
		canvas.height = h;
		const ctx = canvas.getContext( '2d' );
		ctx.drawImage( img, 0, 0 );
		return ctx.getImageData( 0, 0, w, h ).data;
	};
	const [ da, db ] = [ pixels( ia ), pixels( ib ) ];
	let count = 0;
	const box = [ w, h, 0, 0 ];
	for ( let i = 0; i < da.length; i += 4 ) {
		if ( Math.abs( da[ i ] - db[ i ] ) + Math.abs( da[ i + 1 ] - db[ i + 1 ] ) + Math.abs( da[ i + 2 ] - db[ i + 2 ] ) > 48 ) {
			const x = ( i / 4 ) % w;
			const y = Math.floor( i / 4 / w );
			count++;
			box[ 0 ] = Math.min( box[ 0 ], x );
			box[ 1 ] = Math.min( box[ 1 ], y );
			box[ 2 ] = Math.max( box[ 2 ], x );
			box[ 3 ] = Math.max( box[ 3 ], y );
		}
	}
	let png = '';
	if ( picture ) {
		const canvas = document.createElement( 'canvas' );
		const scale = 3;
		canvas.width = Math.max( ia.width, ib.width ) * scale;
		canvas.height = ( ia.height + ib.height + 2 ) * scale;
		const ctx = canvas.getContext( '2d' );
		ctx.imageSmoothingEnabled = false;
		ctx.fillStyle = '#f0f';
		ctx.fillRect( 0, 0, canvas.width, canvas.height );
		ctx.drawImage( ia, 0, 0, ia.width * scale, ia.height * scale );
		ctx.drawImage( ib, 0, ( ia.height + 2 ) * scale, ib.width * scale, ib.height * scale );
		png = canvas.toDataURL( 'image/png' ).split( ',' )[ 1 ];
	}
	return { count, total: w * h, box: count ? box : null, sameSize: ia.width === ib.width && ia.height === ib.height, png };
}

( async () => {
	const { chromium } = require( 'playwright' );
	const browser = await chromium.launch();
	const blank = await browser.newPage();
	if ( out ) {
		fs.mkdirSync( out, { recursive: true } );
	}
	for ( const width of widths.length ? widths : [ '1440' ] ) {
		const [ before, after ] = await Promise.all( [ shoot( browser, oldUrl, oldSelector, width ), shoot( browser, newUrl, newSelector, width ) ] );
		console.log( `== ${ width }px` );
		if ( ! before || ! after ) {
			console.log( `   ${ ! before ? 'old' : 'new' }: no visible element matches` );
			continue;
		}
		console.log( `   element ${ before.size } at y ${ before.top } → ${ after.size } at y ${ after.top }` );
		for ( const state of [ 'rest', 'hover' ] ) {
			const result = await blank.evaluate( diff, [ before[ state ].toString( 'base64' ), after[ state ].toString( 'base64' ), !! out ] );
			const where = result.box ? ` in x ${ result.box[ 0 ] }–${ result.box[ 2 ] }, y ${ result.box[ 1 ] }–${ result.box[ 3 ] }` : '';
			console.log( `   ${ state.padEnd( 5 ) } ${ result.count } of ${ result.total } pixels differ${ where }${ result.sameSize ? '' : ' (the screenshots differ in size)' }` );
			if ( out ) {
				fs.writeFileSync( path.join( out, `${ width }-${ state }.png` ), Buffer.from( result.png, 'base64' ) );
			}
		}
	}
	await browser.close();
} )();
