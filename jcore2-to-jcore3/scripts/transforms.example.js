/**
 * Project transforms for convert-content.js: an example to copy to the new
 * project as bin/jcore2-migrate/transforms.js and rewrite from the inventory.
 *
 * Every key under `blocks` is an old block name; the function gets the raw
 * block (raw.attrs.data holds ACF fields) and `h`, the helpers, and returns
 * new blocks. Return undefined to leave the block as it is (it shows up in
 * the report as unconverted), null to remove it.
 *
 * Helpers: h.block(name, attrs, inner), h.acf(raw), h.rows(data, 'field'),
 * h.html(wysiwyg), h.text(string), h.image(id), h.media(id), h.link(acfLink),
 * h.buttons(links), h.uid(), h.children() (the block's own inner blocks,
 * converted), h.warn(msg), h.info(msg).
 */
jcoreMigrate.configure( {
	/*
	 * Colour slugs used in content (inventory: "Colour and gradient slugs") →
	 * the new palette. JCORE2's slugs are fixed Bootstrap names whose values
	 * the Customizer changed, so map by the VALUE each slug had on the old site
	 * (`wp theme mod get jcore_color_<slug>`), not by its name.
	 */
	colors: {
		primary: 'dark', // #202224 on the old site.
		warning: 'surface', // #f0f0f0: a light grey background, not a warning.
		info: 'grey', // #d9d9d9
		success: 'brand', // #f22f2e: the brand red.
		dark: 'white', // #ffffff
		// primary → dark and dark → white is a chain: a second run would turn
		// primary into white. The report lists chains; convert a fresh import.
	},

	/*
	 * Classes editors typed into "Additional CSS classes". null drops one, a
	 * string renames it, an object sets attributes instead. Bootstrap utilities
	 * (mb-4, pt-3, order-first…) are dropped by default.
	 */
	classes: {
		ingress: { fontSize: 'ingress' },
		special: 'is-style-eyebrow', // Register the block style in includes/gutenberg.php.
		herospacer: null,
		internal: null,
		'content-wide': null, // Width is the block's align now.
	},

	/* core/spacer heights → Ydin spacer styles: [ max px, style ]. */
	spacers: [
		[ 24, 'sm' ],
		[ 48, 'md' ],
		[ 80, 'lg' ],
		[ Infinity, 'xl' ],
	],

	blocks: {
		/*
		 * A child theme accordion: repeater `categories` of heading + WYSIWYG
		 * content → Lohko's accordion. JCORE2's parent accordion has nested
		 * groups instead (tuoteryhma → tuotteet); check the inventory's fields.
		 */
		'acf/accordion'( raw, h ) {
			// Lohko v1.0.0 and later name them lohko/…; older copies register jcore/accordions.
			const ns = wp.blocks.getBlockType( 'lohko/accordions' ) ? 'lohko' : 'jcore';
			const data = h.acf( raw );
			const items = h.rows( data, 'categories' ).map( ( row ) =>
				h.block( `${ ns }/accordion-item`, { title: row.heading || '', id: h.uid() }, h.html( row.content ) )
			);
			if ( data.theme && data.theme !== 'light' ) {
				h.info( `Accordion theme "${ data.theme }" not carried over` );
			}
			return items.length ? h.block( `${ ns }/accordions`, {}, items ) : null;
		},

		/* Gallery from a repeater of image IDs → core/gallery (lightbox from the image settings). */
		'acf/galleria'( raw, h ) {
			const data = h.acf( raw );
			const images = h.rows( data, 'images' ).flatMap( ( row ) => h.image( row.image, { lightbox: { enabled: true } } ) );
			return images.length ? h.block( 'core/gallery', { linkTo: 'none', sizeSlug: 'large' }, images ) : null;
		},

		/*
		 * A flat CTA (image, eyebrow, heading, text, links) → core blocks in a
		 * group with a block style. If the look depends on an arrangement an
		 * editor could break, build a Lohko block instead and convert to that.
		 */
		'acf/cta-block'( raw, h ) {
			const data = h.acf( raw );
			const links = h.rows( data, 'links' ).map( ( row ) => row.link );
			return h.block( 'core/group', { className: 'is-style-cta', layout: { type: 'constrained' } }, [
				...h.image( data.image ),
				...h.text( data.sub_heading, { className: 'is-style-eyebrow' } ),
				...( data.heading ? [ h.block( 'core/heading', { content: data.heading, level: 2 } ) ] : [] ),
				...h.html( data.content ),
				...h.buttons( links ),
			] );
		},

		/*
		 * Chosen people → a project Lohko block pair. Until the block exists on
		 * the site, return undefined: the block stays and the report lists it.
		 */
		'acf/contacts'( raw, h ) {
			if ( ! wp.blocks.getBlockType( 'lohko/contact-people' ) ) {
				return undefined;
			}
			const ids = [].concat( h.acf( raw ).henkilot || [] ).map( ( id ) => parseInt( id, 10 ) );
			return h.block( 'lohko/contact-people', {}, ids.map( ( personId ) => h.block( 'lohko/contact-person', { personId } ) ) );
		},

		/* A plugin block that is only HTML (TinyMCE Advanced's classic paragraph) → core blocks. */
		'tadv/classic-paragraph'( raw, h ) {
			return h.html( raw.innerHTML );
		},

		/* null removes a block with everything in it: only for blocks that hold no content. */
		'acf/example-empty-block': null,
	},
} );
