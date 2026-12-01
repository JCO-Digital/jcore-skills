/**
 * JCORE2 → JCORE3 content converter.
 *
 * Runs in the NEW site's block editor (wp-admin/post-new.php, logged in as an
 * administrator), where the project's own Lohko, Ruudukko and plugin blocks
 * are registered. Every block it writes is made with wp.blocks.createBlock()
 * and wp.blocks.serialize(), so the saved markup is exactly what the block's
 * save() produces and the editor never reports "invalid content". Blocks that
 * don't need a change are written back byte for byte.
 *
 * Load this file, then the project's transforms (bin/jcore2-migrate/transforms.js,
 * which calls jcoreMigrate.configure()), then:
 *
 *   await jcoreMigrate.run( { types: [ 'pages', 'posts', 'blocks' ], dryRun: true } )
 *   await jcoreMigrate.loadMedia(); jcoreMigrate.convert( '<!-- wp:… -->' )   // one string, for trying a transform
 *
 * run-in-editor.cjs does all of this headless with Playwright.
 *
 * Always convert a fresh import of the old site's database. Running twice is
 * harmless for blocks (only JCORE2 block names match), but a colour or class
 * map whose new slug is also an old slug (primary → dark, dark → white)
 * converts again on a second run; configure() reports such chains. Fix a
 * transform and run again on a new import rather than patching converted
 * content by hand.
 */
( function () {
	'use strict';

	const blocks = window.wp.blocks;
	const rawParse = window.wp.blockSerializationDefaultParser.parse;

	// -----------------------------------------------------------------------
	// Configuration. Project transforms extend it with jcoreMigrate.configure().
	// -----------------------------------------------------------------------

	/** Bootstrap utility classes from JCORE2 content: dropped, they mean nothing in JCORE3. */
	const BOOTSTRAP_UTILITIES = [
		/^[mp][tbselrxy]?-(?:(?:sm|md|lg|xl|xxl)-)?(?:\d|auto|n\d)$/,
		/^order-(?:(?:sm|md|lg|xl|xxl)-)?(?:first|last|\d+)$/,
		/^(?:justify-content|align-items|align-self|align-content)-(?:(?:sm|md|lg|xl|xxl)-)?\w+$/,
		/^d-(?:(?:sm|md|lg|xl|xxl)-)?(?:none|block|flex|inline|inline-block|grid)$/,
		/^text-(?:(?:sm|md|lg|xl|xxl)-)?(?:left|right|center|start|end)$/,
		/^[wh]-(?:25|50|75|100|auto)$/,
		/^(?:lh|fs)-\d$/,
		/^(?:no-gutters|g-\d|gx-\d|gy-\d)$/,
	];

	const config = {
		/**
		 * Transforms by old block name: ( raw, h ) => block | block[] | null | undefined.
		 * null removes the block, undefined leaves it as it is.
		 */
		blocks: {},
		/** Colour slug in content → new palette slug (null: remove the colour). Map by VALUE, not by name. */
		colors: {},
		/** Gradient slug → new slug (null: remove). */
		gradients: {},
		/** Font size slug → new slug (null: remove). */
		fontSizes: {},
		/**
		 * Classes in className: class → null (drop), 'new-class' (rename), or
		 * an object of attributes to set on the block instead, e.g.
		 * { ingress: { fontSize: 'ingress' } } or { 'is-style-eyebrow': {…} }.
		 * A function gets the block's attributes and returns one of those,
		 * for a class whose meaning depends on the block: a band the old CSS
		 * coloured by class unless the block had a colour of its own,
		 * { band: ( a ) => ( a.backgroundColor ? null : { backgroundColor: 'dark' } ) }.
		 */
		classes: {},
		/**
		 * Bootstrap rows Ruudukko's six columns can't express, by their
		 * columns' twelfths from md up: '5/6' → a class for the grid (a block
		 * style the theme registers and styles as a 12-track grid). Rows not
		 * listed are rounded and reported.
		 */
		rowStyles: {},
		/** Class patterns to drop, in addition to `classes`. */
		dropClasses: BOOTSTRAP_UTILITIES,
		/**
		 * core/spacer heights → Ydin's responsive spacer styles. Each entry is
		 * [ max px, style ]; the first that fits wins. null: leave spacers alone.
		 */
		spacers: [
			[ 24, 'sm' ],
			[ 48, 'md' ],
			[ 80, 'lg' ],
			[ Infinity, 'xl' ],
		],
		/** Classic (non-block) posts: 'keep' as they are, or 'convert' with the editor's Convert to blocks. */
		classic: 'keep',
		/**
		 * The align of grids made from Bootstrap rows straight in the content
		 * (not inside a group or a column): '' (the content width), 'wide' or
		 * 'full'. Measure the old site: in some JCORE2 child themes
		 * every row is as wide as the container, in others only rows with the
		 * class content-wide.
		 */
		rowAlign: '',
		/**
		 * A class for grids made from core Columns, e.g. 'is-columns'. Core
		 * gave Columns their own gap and bottom margin (also nested in a
		 * Bootstrap column, where a row had neither); the class lets the theme
		 * style the two apart. '' adds none.
		 */
		columnsClass: '',
		/**
		 * Async functions run() awaits before converting, for data transforms
		 * need but can't fetch themselves (transforms are synchronous), e.g.
		 * the FAQ posts a JCORE2 FAQ block listed. Each gets { apiFetch, h }.
		 */
		before: [],
	};

	// -----------------------------------------------------------------------
	// Helpers handed to transforms as `h`.
	// -----------------------------------------------------------------------

	let log = null; // Set per conversion.
	const media = new Map(); // Attachment ID → { id, url, alt, sizes }, from loadMedia().

	function note( type, message ) {
		if ( log ) {
			log.push( { type, message } );
		}
	}

	const h = {
		/** A new block. Throws if the block isn't registered on this site. */
		block( name, attributes = {}, innerBlocks = [] ) {
			if ( ! blocks.getBlockType( name ) ) {
				throw new Error( `${ name } is not registered on this site` );
			}
			return blocks.createBlock( name, attributes, innerBlocks );
		},
		/**
		 * HTML (an ACF WYSIWYG field) → core blocks, like the editor's paste.
		 * ACF stores WYSIWYG text as typed, without <p> tags (WordPress adds
		 * them on output), so blank lines are made paragraphs first; without
		 * that, a field's paragraphs come out as one.
		 */
		html( html ) {
			if ( ! html || ! String( html ).trim() ) {
				return [];
			}
			const autop = window.wp && window.wp.autop && window.wp.autop.autop;
			return blocks.rawHandler( { HTML: autop ? autop( String( html ) ) : String( html ) } );
		},
		/** A paragraph, or nothing for empty text. */
		text( content, attributes = {} ) {
			if ( ! content || ! String( content ).trim() ) {
				return [];
			}
			return [ blocks.createBlock( 'core/paragraph', { ...attributes, content: String( content ) } ) ];
		},
		/** An ACF block's field values (without the _field key references). */
		acf( raw ) {
			const data = ( raw.attrs && raw.attrs.data ) || {};
			const out = {};
			Object.keys( data ).forEach( ( key ) => {
				if ( key[ 0 ] !== '_' ) {
					out[ key ] = data[ key ];
				}
			} );
			return out;
		},
		/**
		 * Rows of an ACF repeater or flexible content field stored flat in
		 * block data: rows( data, 'links' ) for links_0_link, links_1_link…
		 * Nested repeaters stay flat inside each row, so call rows() on the row.
		 */
		rows( data, name ) {
			const count = parseInt( data[ name ], 10 ) || ( Array.isArray( data[ name ] ) ? data[ name ].length : 0 );
			const list = [];
			for ( let i = 0; i < count; i++ ) {
				const prefix = `${ name }_${ i }_`;
				const row = {};
				Object.keys( data ).forEach( ( key ) => {
					if ( key.startsWith( prefix ) ) {
						row[ key.slice( prefix.length ) ] = data[ key ];
					}
				} );
				list.push( row );
			}
			return list;
		},
		/** An ACF link field ({title,url,target}) or a URL string → { url, text, target }. */
		link( value ) {
			if ( ! value ) {
				return null;
			}
			if ( typeof value === 'string' ) {
				return { url: value, text: value, target: '' };
			}
			return { url: value.url || '', text: value.title || value.url || '', target: value.target || '' };
		},
		/** core/buttons with one core/button per link (ACF link fields or {url,text}). */
		buttons( links, buttonAttributes = {}, rowAttributes = {} ) {
			const items = links.map( h.link ).filter( ( l ) => l && l.url );
			if ( ! items.length ) {
				return [];
			}
			return [
				blocks.createBlock(
					'core/buttons',
					rowAttributes,
					items.map( ( l ) =>
						blocks.createBlock( 'core/button', {
							...buttonAttributes,
							url: l.url,
							text: l.text,
							...( l.target ? { linkTarget: l.target, rel: 'noreferrer noopener' } : {} ),
						} )
					)
				),
			];
		},
		/** An attachment from the media library (loadMedia() fills the cache; run() calls it). */
		media( id ) {
			const item = media.get( parseInt( id, 10 ) );
			if ( ! item && id ) {
				note( 'warning', `Attachment ${ id } not found in the media library` );
			}
			return item || null;
		},
		/** A core/image for an attachment ID, or nothing if the attachment is missing. */
		image( id, attributes = {}, size = 'large' ) {
			const item = h.media( id );
			if ( ! item ) {
				return [];
			}
			const sized = ( item.sizes && item.sizes[ size ] ) || null;
			return [
				blocks.createBlock( 'core/image', {
					id: item.id,
					url: sized ? sized.source_url : item.url,
					alt: item.alt || '',
					sizeSlug: sized ? size : 'full',
					linkDestination: 'none',
					...attributes,
				} ),
			];
		},
		/** A short random ID, the kind Lohko's accordion items use. */
		uid() {
			return Math.random().toString( 16 ).slice( 2, 10 ).padEnd( 8, '0' );
		},
		/** The raw block's classes. */
		classes( raw ) {
			return String( ( raw.attrs && raw.attrs.className ) || '' ).split( /\s+/ ).filter( Boolean );
		},
		/**
		 * The raw block this one is inside (null straight in the content).
		 * Set per call. An old block as wide as its container is wide at the
		 * top level only: `h.parent ? {} : { align: 'wide' }`.
		 */
		parent: null,
		/** The block's children, already converted, as block objects. Set per call. */
		children: () => [],
		/** Record something a person has to look at. */
		warn( message ) {
			note( 'warning', message );
		},
		/** Record a decision for the report. */
		info( message ) {
			note( 'info', message );
		},
	};

	// -----------------------------------------------------------------------
	// Default transforms: what every JCORE2 site has.
	// -----------------------------------------------------------------------

	const BREAKPOINTS = [ 'xs', 'sm', 'md', 'lg', 'xl', 'xxl' ];
	const SIZE_ATTR = { xs: 'sizeXs', sm: 'sizeSm', md: 'sizeMd', lg: 'sizeLg', xl: 'sizeXl', xxl: 'sizeXxl' };
	const gcd = ( a, b ) => ( b ? gcd( b, a % b ) : a );

	/**
	 * wp-bootstrap-blocks/row → jcore/grid (Ruudukko). Bootstrap's 12 columns
	 * become the smallest grid that holds the row (6/6 → 2 columns, 4/8 → 3
	 * columns with a span of 2). Ruudukko has 1–6 columns and spans 2–6, so a
	 * row that needs more (5/7, 2/10) is rounded to a 6-column grid and reported.
	 */
	/**
	 * A Ruudukko grid for columns given as twelfths per breakpoint: the
	 * smallest grid that holds the row (6/6 → 2 columns, 4/8 → 3 columns with a
	 * span of 2). Ruudukko has 1–6 columns and spans 2–6, so a row that needs
	 * more (5/7, 2/10) is rounded to a 6-column grid and reported.
	 *
	 * @param {Object[]} sizes      Per column: { xs, sm, md, lg, xl, xxl } in twelfths.
	 * @param {Object[]} children   The converted columns (jcore/column blocks).
	 * @param {Object}   attributes Grid attributes to keep (className, align, colours).
	 * @param {string}   label      For the report.
	 */
	function gridFromTwelfths( sizes, children, attributes, label ) {
		const gridBps = {};
		const spanBps = sizes.map( () => ( {} ) );
		const styles = new Set(); // config.rowStyles classes for rounded rows.
		let previous = null;
		BREAKPOINTS.forEach( ( bp ) => {
			const at = sizes.map( ( s ) => s[ bp ] );
			const g = at.reduce( ( acc, v ) => gcd( acc, v ), 12 );
			let columns = 12 / g;
			let spans = at.map( ( v ) => v / g );
			let rounded = false;
			if ( columns > 6 ) {
				// Round to a 6-column grid, then reduce again: 6/5 → 3/3 of 6 → 1/1 of 2.
				spans = at.map( ( v ) => Math.max( 1, Math.round( v / 2 ) ) );
				const g2 = spans.reduce( ( acc, v ) => gcd( acc, v ), 6 );
				columns = 6 / g2;
				spans = spans.map( ( v ) => v / g2 );
				rounded = true;
			}
			const key = columns + ':' + spans.join( ',' );
			if ( key !== previous ) {
				if ( rounded && config.rowStyles[ at.join( '/' ) ] ) {
					styles.add( config.rowStyles[ at.join( '/' ) ] );
				} else if ( rounded ) {
					h.info( `${ label } ${ at.join( '/' ) } (of 12) rounded to ${ spans.join( '/' ) } of ${ columns } columns` );
				}
				gridBps[ bp ] = columns;
				spans.forEach( ( span, i ) => {
					spanBps[ i ][ bp ] = span;
				} );
				previous = key;
			}
		} );

		const columnBlocks = children.map( ( child, i ) => {
			if ( child.name !== 'jcore/column' ) {
				return child;
			}
			const bps = spanBps[ i ] || {};
			const spans = Object.values( bps );
			if ( spans.every( ( n ) => n === 1 ) ) {
				return child;
			}
			// Ruudukko has no span-<bp>-1 class: a column wider on md than on lg can't be expressed.
			let wider = false;
			spans.forEach( ( n, k ) => {
				if ( n === 1 && spans.slice( 0, k ).some( ( p ) => p > 1 ) ) {
					wider = true;
				}
			} );
			if ( wider ) {
				h.warn( `${ label } column narrower on a wide screen than on a smaller one (${ JSON.stringify( bps ) }): check the grid` );
			}
			child.attributes = { ...child.attributes, useBreakpoints: true, breakpoints: { ...bps } };
			return child;
		} );

		const className = [ attributes.className, ...styles ].filter( Boolean ).join( ' ' );
		return h.block(
			'jcore/grid',
			{ blockType: 'grid', autoSize: false, breakpoints: gridBps, ...attributes, ...( className ? { className } : {} ) },
			columnBlocks
		);
	}

	/** Attributes Ruudukko's blocks support (align, colours, spacing) copied from a raw block. */
	function gridSupports( raw, keys ) {
		const out = {};
		keys.forEach( ( k ) => {
			if ( raw.attrs && raw.attrs[ k ] !== undefined ) {
				out[ k ] = raw.attrs[ k ];
			}
		} );
		return { ...out, ...keptClassName( raw ) };
	}

	/** wp-bootstrap-blocks/row → jcore/grid. */
	function bootstrapRow( raw ) {
		const cols = raw.innerBlocks.filter( ( c ) => c.blockName === 'wp-bootstrap-blocks/column' );
		if ( ! cols.length ) {
			return h.children();
		}
		// Effective size of each column at each breakpoint (inherits upwards; unset = full width on phones).
		const sizes = cols.map( ( col ) => {
			const a = col.attrs || {};
			const out = {};
			let current = 12;
			let any = false;
			BREAKPOINTS.forEach( ( bp ) => {
				const v = parseInt( a[ SIZE_ATTR[ bp ] ], 10 );
				if ( v > 0 ) {
					current = v;
					any = true;
				}
				out[ bp ] = current;
			} );
			out.auto = ! any;
			return out;
		} );
		// Columns without any size are Bootstrap's equal-width .col from md up.
		sizes.forEach( ( s ) => {
			if ( s.auto ) {
				[ 'md', 'lg', 'xl', 'xxl' ].forEach( ( bp ) => {
					s[ bp ] = Math.max( 1, Math.round( 12 / cols.length ) );
				} );
			}
		} );

		const dropped = Object.keys( raw.attrs || {} ).filter( ( k ) => ! [ 'className', 'template', 'lock' ].includes( k ) );
		if ( dropped.length ) {
			h.info( `Bootstrap row settings not carried over: ${ dropped.join( ', ' ) }` );
		}
		return gridFromTwelfths(
			sizes,
			h.children(),
			// Only rows straight in the content: a row inside a group or a
			// column was as wide as that, whatever the container's width.
			{ ...( config.rowAlign && ! h.parent ? { align: config.rowAlign } : {} ), ...keptClassName( raw ) },
			'Bootstrap row'
		);
	}

	/**
	 * core/columns → jcore/grid. Ilme hides core columns (Ydin's restricted
	 * blocks), and column layouts are Ruudukko grids in JCORE3. Widths in % become
	 * twelfths; columns without a width share what is left. Core stacks columns
	 * below 782px unless isStackedOnMobile is off.
	 */
	function coreColumns( raw ) {
		const cols = raw.innerBlocks.filter( ( c ) => c.blockName === 'core/column' );
		if ( ! cols.length ) {
			return h.children();
		}
		// One column with a fixed width (500px): a way to keep text narrow,
		// not a column layout. A group with that content width, flush left,
		// without a group's top padding. Columns' bottom margin (1.75em) is
		// padding here: the column kept its last child's margin inside it,
		// and a margin on the group would collapse with that one.
		const only = cols.length === 1 ? String( ( cols[ 0 ].attrs && cols[ 0 ].attrs.width ) || '' ) : '';
		if ( only && ! /%$/.test( only ) ) {
			const column = h.children().find( ( c ) => c.name === 'jcore/column' );
			return h.block(
				'core/group',
				{
					layout: { type: 'constrained', contentSize: only, justifyContent: 'left' },
					style: { spacing: { padding: { top: '0', bottom: '1.75em' } } },
					...gridSupports( raw, [ 'anchor' ] ),
				},
				column ? column.innerBlocks : []
			);
		}
		const pct = cols.map( ( c ) => {
			const w = String( ( c.attrs && c.attrs.width ) || '' );
			return /%$/.test( w ) ? parseFloat( w ) : null;
		} );
		if ( cols.some( ( c ) => c.attrs && c.attrs.width && ! /%$/.test( String( c.attrs.width ) ) ) ) {
			h.info( 'Core column widths not in % (px, em) treated as equal shares' );
		}
		const fixed = pct.filter( ( v ) => v !== null ).reduce( ( a, v ) => a + v, 0 );
		const free = pct.filter( ( v ) => v === null ).length;
		const shares = pct.map( ( v ) => ( v !== null ? v : Math.max( 0, 100 - fixed ) / free ) );
		const stacked = ! raw.attrs || raw.attrs.isStackedOnMobile !== false;
		const sizes = shares.map( ( share ) => {
			const twelfths = Math.min( 12, Math.max( 1, Math.round( ( share * 12 ) / 100 ) ) );
			const out = {};
			BREAKPOINTS.forEach( ( bp ) => {
				out[ bp ] = stacked && ( bp === 'xs' || bp === 'sm' ) ? 12 : twelfths;
			} );
			return out;
		} );
		if ( raw.attrs && raw.attrs.verticalAlignment ) {
			h.info( 'Core columns vertical alignment not carried over' );
		}
		const attributes = gridSupports( raw, [ 'align', 'anchor', 'backgroundColor', 'textColor', 'gradient', 'style' ] );
		if ( config.columnsClass ) {
			attributes.className = [ attributes.className, config.columnsClass ].filter( Boolean ).join( ' ' );
		}
		return gridFromTwelfths( sizes, h.children(), attributes, 'Core columns' );
	}

	function coreColumn( raw ) {
		if ( raw.attrs && raw.attrs.verticalAlignment ) {
			h.info( 'Core column vertical alignment not carried over' );
		}
		return h.block( 'jcore/column', gridSupports( raw, [ 'anchor', 'backgroundColor', 'textColor', 'gradient', 'style' ] ), h.children() );
	}

	/** core/verse (hidden by Ydin) → a paragraph, line breaks kept. */
	function coreVerse( raw ) {
		const html = String( raw.innerHTML || '' ).replace( /^\s*<pre[^>]*>|<\/pre>\s*$/g, '' ).trim();
		return h.block( 'core/paragraph', { content: html.replace( /\r?\n/g, '<br>' ), ...keptClassName( raw ) } );
	}

	function bootstrapColumn( raw ) {
		const dropped = Object.keys( raw.attrs || {} ).filter(
			( k ) => ! [ 'className', 'lock' ].includes( k ) && ! Object.values( SIZE_ATTR ).includes( k )
		);
		if ( dropped.length ) {
			h.info( `Bootstrap column settings not carried over: ${ dropped.join( ', ' ) }` );
		}
		return h.block( 'jcore/column', { ...keptClassName( raw ) }, h.children() );
	}

	function bootstrapContainer( raw ) {
		const fluid = raw.attrs && raw.attrs.isFluid;
		return h.block(
			'core/group',
			{ layout: { type: 'constrained' }, ...( fluid ? { align: 'full' } : {} ), ...keptClassName( raw ) },
			h.children()
		);
	}

	function bootstrapButton( raw ) {
		const a = raw.attrs || {};
		const style = a.style && a.style !== 'primary' ? { className: `is-style-${ a.style }` } : {};
		if ( a.style && a.style !== 'primary' ) {
			h.warn( `Bootstrap button style "${ a.style }" became is-style-${ a.style }: register that block style or map it in config.classes` );
		}
		return h.block( 'core/buttons', a.alignment ? { layout: { type: 'flex', justifyContent: a.alignment } } : {}, [
			h.block( 'core/button', {
				url: a.url || '',
				text: a.text || '',
				...( a.openInNewTab ? { linkTarget: '_blank', rel: a.rel || 'noreferrer noopener' } : {} ),
				...style,
			} ),
		] );
	}

	config.blocks[ 'wp-bootstrap-blocks/row' ] = bootstrapRow;
	config.blocks[ 'wp-bootstrap-blocks/column' ] = bootstrapColumn;
	config.blocks[ 'wp-bootstrap-blocks/container' ] = bootstrapContainer;
	config.blocks[ 'wp-bootstrap-blocks/button' ] = bootstrapButton;
	// Core blocks Ilme hides. A project that keeps core columns can turn these
	// off with configure( { blocks: { 'core/columns': undefined, 'core/column': undefined } } ).
	config.blocks[ 'core/columns' ] = coreColumns;
	config.blocks[ 'core/column' ] = coreColumn;
	config.blocks[ 'core/verse' ] = coreVerse;

	// -----------------------------------------------------------------------
	// Attribute rewrites: colours, font sizes, classes, spacers.
	// -----------------------------------------------------------------------

	function classRule( cls, attrs ) {
		if ( Object.prototype.hasOwnProperty.call( config.classes, cls ) ) {
			const rule = config.classes[ cls ];
			return { rule: typeof rule === 'function' ? rule( attrs || {} ) : rule };
		}
		if ( config.dropClasses.some( ( re ) => re.test( cls ) ) ) {
			return { rule: null };
		}
		return null;
	}

	/** The raw block's className with dropped classes removed (for transforms building a new block). */
	function keptClassName( raw ) {
		// Dropped classes go; renamed ones are renamed; classes mapped to
		// attributes stay, so rewrite() turns them into attributes on the
		// new block (a row's "content-wide" → align: wide on the grid).
		const kept = h.classes( raw )
			.filter( ( c ) => {
				const r = classRule( c, raw.attrs );
				return ! r || ( r.rule && ( typeof r.rule === 'string' || typeof r.rule === 'object' ) );
			} )
			.map( ( c ) => {
				const r = classRule( c, raw.attrs );
				return r && typeof r.rule === 'string' ? r.rule : c;
			} );
		return kept.length ? { className: kept.join( ' ' ) } : {};
	}

	const COLOR_ATTRS = [ 'backgroundColor', 'textColor', 'overlayColor', 'borderColor', 'customOverlayColor' ];

	function rawNeedsRewrite( raw ) {
		const a = raw.attrs || {};
		if ( COLOR_ATTRS.some( ( k ) => a[ k ] && Object.prototype.hasOwnProperty.call( config.colors, a[ k ] ) ) ) {
			return true;
		}
		if ( a.gradient && Object.prototype.hasOwnProperty.call( config.gradients, a.gradient ) ) {
			return true;
		}
		if ( a.fontSize && Object.prototype.hasOwnProperty.call( config.fontSizes, a.fontSize ) ) {
			return true;
		}
		if ( a.style && /var:preset\|color\|/.test( JSON.stringify( a.style ) ) ) {
			const used = JSON.stringify( a.style ).match( /var:preset\|color\|([\w-]+)/g ) || [];
			if ( used.some( ( v ) => Object.prototype.hasOwnProperty.call( config.colors, v.split( '|' ).pop() ) ) ) {
				return true;
			}
		}
		if ( h.classes( raw ).some( ( c ) => classRule( c ) ) ) {
			return true;
		}
		if ( raw.blockName === 'core/spacer' && config.spacers && ! /\bis-style-/.test( a.className || '' ) ) {
			return true;
		}
		return false;
	}

	function spacerStyle( height ) {
		const px = parseFloat( height );
		const unit = String( height || '' ).replace( /[\d.\s]/g, '' ) || 'px';
		const value = unit === 'px' ? px : unit === 'rem' || unit === 'em' ? px * 16 : unit === 'vh' ? px * 9 : px;
		const hit = config.spacers.find( ( [ max ] ) => ( isNaN( value ) ? 100 : value ) <= max );
		return hit ? hit[ 1 ] : null;
	}

	/** Apply the rewrites to a block object (not its children). */
	function rewrite( block ) {
		const a = { ...block.attributes };
		COLOR_ATTRS.forEach( ( k ) => {
			if ( a[ k ] && Object.prototype.hasOwnProperty.call( config.colors, a[ k ] ) ) {
				if ( config.colors[ a[ k ] ] === null ) {
					delete a[ k ];
				} else {
					a[ k ] = config.colors[ a[ k ] ];
				}
			}
		} );
		if ( a.gradient && Object.prototype.hasOwnProperty.call( config.gradients, a.gradient ) ) {
			if ( config.gradients[ a.gradient ] === null ) {
				delete a.gradient;
			} else {
				a.gradient = config.gradients[ a.gradient ];
			}
		}
		if ( a.fontSize && Object.prototype.hasOwnProperty.call( config.fontSizes, a.fontSize ) ) {
			if ( config.fontSizes[ a.fontSize ] === null ) {
				delete a.fontSize;
			} else {
				a.fontSize = config.fontSizes[ a.fontSize ];
			}
		}
		if ( a.style ) {
			const json = JSON.stringify( a.style ).replace( /var:preset\|color\|([\w-]+)/g, ( m, slug ) => {
				if ( Object.prototype.hasOwnProperty.call( config.colors, slug ) && config.colors[ slug ] ) {
					return `var:preset|color|${ config.colors[ slug ] }`;
				}
				return m;
			} );
			a.style = JSON.parse( json );
		}
		if ( a.className ) {
			const kept = [];
			String( a.className ).split( /\s+/ ).filter( Boolean ).forEach( ( cls ) => {
				const r = classRule( cls, a );
				if ( ! r ) {
					kept.push( cls );
				} else if ( typeof r.rule === 'string' ) {
					kept.push( r.rule );
				} else if ( r.rule && typeof r.rule === 'object' ) {
					Object.assign( a, r.rule );
				}
			} );
			if ( kept.length ) {
				a.className = Array.from( new Set( kept ) ).join( ' ' );
			} else {
				delete a.className;
			}
		}
		if ( block.name === 'core/spacer' && config.spacers && ! /\bis-style-/.test( a.className || '' ) ) {
			const style = spacerStyle( a.height );
			if ( style ) {
				a.className = [ a.className, `is-style-${ style }` ].filter( Boolean ).join( ' ' );
			}
		}
		return { ...block, attributes: a };
	}

	function rewriteDeep( block ) {
		const out = rewrite( block );
		out.innerBlocks = ( block.innerBlocks || [] ).map( rewriteDeep );
		return out;
	}

	// -----------------------------------------------------------------------
	// The conversion.
	// -----------------------------------------------------------------------

	/** Block comment attributes, escaped the way WordPress writes them. */
	function serializeAttributes( attrs ) {
		return JSON.stringify( attrs )
			.replaceAll( '\\\\', '\\u005c' )
			.replaceAll( '--', '\\u002d\\u002d' )
			.replaceAll( '<', '\\u003c' )
			.replaceAll( '>', '\\u003e' )
			.replaceAll( '&', '\\u0026' )
			.replaceAll( '\\"', '\\u0022' );
	}

	/**
	 * A raw block back to markup, byte for byte. (wp.blocks.serializeRawBlock
	 * collapses blank lines, also inside <pre>, so it isn't used.) `slots`
	 * replaces inner block i with a string.
	 */
	function rawToString( raw, slots = null ) {
		if ( raw.blockName === null ) {
			return raw.innerHTML;
		}
		let i = 0;
		const content = ( raw.innerContent || [] )
			.map( ( part ) => {
				if ( part !== null ) {
					return part;
				}
				const n = i++;
				return slots ? slots[ n ] : rawToString( raw.innerBlocks[ n ] );
			} )
			.join( '' );
		const name = raw.blockName.startsWith( 'core/' ) ? raw.blockName.slice( 5 ) : raw.blockName;
		const attrs = raw.attrs && Object.keys( raw.attrs ).length ? serializeAttributes( raw.attrs ) + ' ' : '';
		if ( ! ( raw.innerContent || [] ).length ) {
			return `<!-- wp:${ name } ${ attrs }/-->`;
		}
		return `<!-- wp:${ name } ${ attrs }-->${ content }<!-- /wp:${ name } -->`;
	}

	/**
	 * A node is { raw } (unchanged, written back as it was), { block } (rebuilt
	 * with save()), or { raw, groups } (the block's own markup unchanged, some
	 * inner blocks changed: groups[i] holds the nodes that replace inner block i).
	 */
	function toBlocks( node ) {
		if ( node.block ) {
			return [ node.block ];
		}
		if ( node.groups ) {
			const parsed = blocks.parse( rawToString( node.raw ) )[ 0 ];
			return [ { ...parsed, innerBlocks: node.groups.flat().flatMap( toBlocks ) } ];
		}
		if ( node.raw.blockName === null ) {
			return node.raw.innerHTML.trim() ? blocks.rawHandler( { HTML: node.raw.innerHTML } ) : [];
		}
		return blocks.parse( rawToString( node.raw ) );
	}

	function convertList( rawList ) {
		const out = [];
		rawList.forEach( ( raw ) => {
			if ( raw.blockName === null ) {
				out.push( { raw } );
			} else {
				convertRaw( raw ).forEach( ( n ) => out.push( n ) );
			}
		} );
		return out;
	}

	/** Write a node back as block markup. */
	function serializeNode( node ) {
		if ( node.block ) {
			return blocks.serialize( [ node.block ] );
		}
		if ( node.groups ) {
			// This block's own markup as it was, with the changed inner blocks in their slots.
			return rawToString( node.raw, node.groups.map( ( group ) => group.map( serializeNode ).join( '\n\n' ) ) );
		}
		return rawToString( node.raw );
	}

	const isChanged = ( n ) => !! ( n.block || n.groups );

	function convertRaw( raw, parent = null ) {
		const groups = ( raw.innerBlocks || [] ).map( ( child ) => convertRaw( child, raw ) );
		const children = groups.flat();
		const childChanged = groups.some( ( g ) => g.length !== 1 || isChanged( g[ 0 ] ) );
		const transform = config.blocks[ raw.blockName ];

		if ( transform === null ) {
			note( 'removed', raw.blockName );
			return [];
		}
		if ( typeof transform === 'function' ) {
			const previous = [ h.children, h.parent ];
			h.children = () => children.flatMap( toBlocks ).filter( ( b ) => b.name !== 'core/freeform' || b.attributes.content.trim() );
			h.parent = parent;
			let result;
			try {
				result = transform( raw, h );
			} finally {
				[ h.children, h.parent ] = previous;
			}
			if ( result !== undefined ) {
				note( 'converted', raw.blockName );
				return [].concat( result || [] ).map( ( b ) => ( { block: rewriteDeep( b ) } ) );
			}
		}

		if ( ! childChanged && ! rawNeedsRewrite( raw ) ) {
			if ( ! blocks.getBlockType( raw.blockName ) ) {
				note( 'unconverted', raw.blockName );
			}
			return [ { raw } ];
		}
		if ( ! blocks.getBlockType( raw.blockName ) ) {
			// Can't run save() for it, but its inner blocks can still be replaced in place.
			note( 'unconverted', raw.blockName );
			if ( rawNeedsRewrite( raw ) ) {
				h.warn( `${ raw.blockName } isn't registered, so its own classes and colours were not rewritten` );
			}
			return childChanged ? [ { raw, groups } ] : [ { raw } ];
		}

		if ( ! rawNeedsRewrite( raw ) ) {
			// Only inner blocks changed: keep this block's own markup as it is.
			return [ { raw, groups } ];
		}
		const parsed = blocks.parse( rawToString( raw ) )[ 0 ];
		if ( ! parsed || parsed.isValid === false ) {
			h.warn( `${ raw.blockName } has invalid saved markup already; left as it was` );
			return childChanged ? [ { raw, groups } ] : [ { raw } ];
		}
		let block = rewrite( parsed );
		if ( childChanged ) {
			block = { ...block, innerBlocks: children.flatMap( toBlocks ) };
		}
		note( 'rewritten', raw.blockName );
		return [ { block } ];
	}

	/** Blocks that the current site can't render or that fail validation, with their path. */
	function problems( content ) {
		const found = [];
		const walk = ( list, path ) => {
			list.forEach( ( b, i ) => {
				const here = `${ path }${ path ? ' > ' : '' }${ b.name }[${ i }]`;
				if ( b.name === 'core/missing' ) {
					found.push( { block: b.attributes.originalName, path: here, problem: 'not registered' } );
				} else if ( b.isValid === false ) {
					found.push( { block: b.name, path: here, problem: 'invalid markup' } );
				}
				walk( b.innerBlocks || [], here );
			} );
		};
		walk( blocks.parse( content ), '' );
		return found;
	}

	/**
	 * Convert one post's content.
	 *
	 * @param {string} content Saved post_content.
	 * @return {{content: string, changed: boolean, log: Array, problems: Array}}
	 */
	function convert( content ) {
		log = [];
		let output;
		try {
			if ( content && ! /<!--\s+wp:/.test( content ) ) {
				// Classic content.
				if ( config.classic === 'convert' ) {
					const converted = blocks.rawHandler( { HTML: content } ).map( rewriteDeep );
					output = blocks.serialize( converted );
					note( 'converted', 'classic content' );
				} else {
					output = content;
				}
			} else {
				const nodes = convertList( rawParse( content || '' ) );
				output = nodes
					.map( serializeNode )
					.join( '' )
					// Rebuilt blocks next to each other need the blank line the editor puts between blocks.
					.replace( /(-->)(<!-- wp:)/g, '$1\n\n$2' );
			}
			return { content: output, changed: output !== content, log, problems: problems( output ) };
		} finally {
			log = null;
		}
	}

	function tally( list ) {
		const counts = {};
		list.forEach( ( k ) => {
			counts[ k ] = ( counts[ k ] || 0 ) + 1;
		} );
		return counts;
	}

	/**
	 * Convert every post of the given REST bases.
	 *
	 * @param {Object}   options
	 * @param {string[]} options.types   REST bases: pages, posts, blocks (synced patterns), a CPT's rest_base…
	 * @param {boolean}  options.dryRun  true: report only, save nothing.
	 * @param {number[]} options.include Only these IDs.
	 * @param {boolean}  options.diffs   Return before/after content for changed posts (dry runs).
	 */
	async function run( { types = [ 'pages', 'posts', 'blocks' ], dryRun = true, include = null, diffs = false } = {} ) {
		const apiFetch = window.wp.apiFetch;
		const report = { dryRun, posts: [], totals: {}, warnings: [], problems: [], errors: [], chains: chains() };
		if ( report.chains.length && ! dryRun ) {
			// eslint-disable-next-line no-console
			console.warn( 'Chained maps: run only on a fresh import of the old database.', report.chains );
		}
		if ( ! media.size ) {
			report.media = await loadMedia();
		}
		for ( const hook of config.before ) {
			await hook( { apiFetch, h } );
		}
		const allLogs = [];

		for ( const type of types ) {
			let page = 1;
			let pages = 1;
			do {
				const query = new URLSearchParams( {
					context: 'edit',
					per_page: '50',
					page: String( page ),
					status: 'publish,future,draft,pending,private',
					_fields: 'id,status,content,title,slug',
				} );
				if ( include ) {
					query.set( 'include', include.join( ',' ) );
				}
				const response = await apiFetch( { path: `/wp/v2/${ type }?${ query }`, parse: false } );
				pages = parseInt( response.headers.get( 'X-WP-TotalPages' ), 10 ) || 1;
				const items = await response.json();

				for ( const item of items ) {
					const title = item.title && ( item.title.raw !== undefined ? item.title.raw : item.title.rendered );
					try {
						const result = convert( item.content.raw );
						result.log.forEach( ( l ) => allLogs.push( l ) );
						result.log.filter( ( l ) => l.type === 'warning' ).forEach( ( l ) => report.warnings.push( { type, id: item.id, message: l.message } ) );
						result.problems.forEach( ( p ) => report.problems.push( { type, id: item.id, ...p } ) );
						const entry = { type, id: item.id, slug: item.slug, title, changed: result.changed, steps: tally( result.log.filter( ( l ) => l.type !== 'warning' && l.type !== 'info' ).map( ( l ) => `${ l.type } ${ l.message }` ) ) };
						if ( result.changed && diffs ) {
							entry.before = item.content.raw;
							entry.after = result.content;
						}
						if ( result.changed && ! dryRun ) {
							await apiFetch( { path: `/wp/v2/${ type }/${ item.id }`, method: 'POST', data: { content: result.content } } );
							entry.saved = true;
						}
						report.posts.push( entry );
					} catch ( e ) {
						const error = String( e && e.message ? e.message : e );
						const group = report.errors.find( ( g ) => g.error === error );
						if ( group ) {
							group.posts.push( `${ type } ${ item.id }` );
						} else {
							report.errors.push( { error, posts: [ `${ type } ${ item.id }` ] } );
						}
					}
				}
				page++;
			} while ( page <= pages );
		}

		report.totals = tally( allLogs.filter( ( l ) => l.type !== 'warning' && l.type !== 'info' ).map( ( l ) => `${ l.type } ${ l.message }` ) );
		report.info = tally( allLogs.filter( ( l ) => l.type === 'info' ).map( ( l ) => l.message ) );
		report.summary = {
			posts: report.posts.length,
			changed: report.posts.filter( ( p ) => p.changed ).length,
			saved: report.posts.filter( ( p ) => p.saved ).length,
			warnings: report.warnings.length,
			problems: report.problems.length,
			errors: report.errors.reduce( ( n, g ) => n + g.posts.length, 0 ),
		};
		// Problems grouped by block, so the summary shows what is left to convert.
		report.remaining = tally( report.problems.map( ( p ) => `${ p.problem } ${ p.block }` ) );
		window.jcoreMigrate.lastReport = report;
		return report;
	}

	/** Fill the media cache from the REST API (all attachments, 100 at a time). */
	async function loadMedia() {
		const apiFetch = window.wp.apiFetch;
		let page = 1;
		let pages = 1;
		do {
			const response = await apiFetch( {
				path: `/wp/v2/media?per_page=100&page=${ page }&context=edit&_fields=id,source_url,alt_text,media_details`,
				parse: false,
			} );
			pages = parseInt( response.headers.get( 'X-WP-TotalPages' ), 10 ) || 1;
			setMedia( await response.json() );
			page++;
		} while ( page <= pages );
		return media.size;
	}

	/** Add attachments to the cache: REST media items, or { id, url, alt, sizes } objects. */
	function setMedia( items ) {
		items.forEach( ( m ) => {
			media.set( parseInt( m.id, 10 ), {
				id: parseInt( m.id, 10 ),
				url: m.source_url || m.url,
				alt: m.alt_text !== undefined ? m.alt_text : m.alt || '',
				sizes: ( m.media_details && m.media_details.sizes ) || m.sizes || {},
			} );
		} );
	}

	/** Map entries whose new value is also an old key: a second run would convert them again. */
	function chains() {
		const found = [];
		[ 'colors', 'gradients', 'fontSizes', 'classes' ].forEach( ( key ) => {
			const map = config[ key ];
			Object.keys( map ).forEach( ( from ) => {
				const to = map[ from ];
				if ( typeof to === 'string' && to !== from && Object.prototype.hasOwnProperty.call( map, to ) ) {
					found.push( `${ key }: ${ from } → ${ to } → ${ map[ to ] }` );
				}
			} );
		} );
		return found;
	}

	/** Merge project settings into the configuration. */
	function configure( settings = {} ) {
		[ 'blocks', 'colors', 'gradients', 'fontSizes', 'classes', 'rowStyles' ].forEach( ( key ) => {
			if ( settings[ key ] ) {
				Object.assign( config[ key ], settings[ key ] );
			}
		} );
		if ( settings.dropClasses ) {
			config.dropClasses = config.dropClasses.concat( settings.dropClasses );
		}
		if ( settings.spacers !== undefined ) {
			config.spacers = settings.spacers;
		}
		if ( settings.classic ) {
			config.classic = settings.classic;
		}
		if ( settings.rowAlign !== undefined ) {
			config.rowAlign = settings.rowAlign;
		}
		if ( settings.columnsClass !== undefined ) {
			config.columnsClass = settings.columnsClass;
		}
		if ( settings.before ) {
			config.before = config.before.concat( settings.before );
		}
		return config;
	}

	window.jcoreMigrate = { configure, convert, run, problems, chains, loadMedia, setMedia, rawToString, h, config };
}() );
