# Content conversion

`scripts/convert-content.js` converts JCORE2 post content to JCORE3 blocks. It
runs **in the new site's block editor**, not in PHP, for three reasons:

- Blocks with saved markup (Ruudukko's grid and column, Lohko's accordions,
  core groups, buttons, images) must match their `save()` exactly, or the
  editor says "This block contains unexpected or invalid content". The markup
  also differs between Lohko and Ruudukko versions. In the editor the
  converter builds blocks with `wp.blocks.createBlock()` and writes them with
  `wp.blocks.serialize()`, so the markup is whatever the project's own blocks
  save.
- ACF WYSIWYG fields hold HTML; `wp.blocks.rawHandler()` turns it into core
  blocks the way pasting into the editor does.
- The result is validated with the same parser the editor uses
  (`wp.blocks.parse()`), for every post, before anything is saved.

## How it converts

1. The post's content is parsed with the raw block parser, which keeps
   unregistered blocks (`acf/*`, `wp-bootstrap-blocks/*`) and their
   attributes.
2. Bottom-up, each block is either left alone, **transformed** (a function in
   `config.blocks` returns new blocks), or **rewritten** (its own colour,
   class, font size or spacer attributes change).
3. Output, block by block:
   - unchanged blocks are written back **byte for byte** (its own serializer:
     `wp.blocks.serializeRawBlock` collapses blank lines, also inside `<pre>`);
   - a block whose own attributes don't change but whose inner blocks did
     keeps its own markup, with the new inner blocks put in their places;
   - transformed and rewritten blocks are serialized by the editor.
4. The new content is parsed again: blocks that aren't registered
   (`core/missing`) or fail validation are reported as `problems`.

Running it on already converted content changes nothing, unless a map is
chained (below). Even so, the rule is to convert a **fresh import** of the old
database each round.

## Running it

`run-in-editor.cjs` opens `wp-admin/post-new.php` headless with Playwright,
adds the scripts and evaluates an expression:

```bash
# Playwright once, somewhere outside the projects:
npm i --prefix ~/.cache/jcore-pw playwright
# Login cookies for a local administrator (valid 2 hours; delete afterwards):
jcore run wp eval-file - < ~/.claude/skills/jcore2-to-jcore3/scripts/auth-cookies.php > /tmp/cookies.json
NODE_PATH=~/.cache/jcore-pw/node_modules node ~/.claude/skills/jcore2-to-jcore3/scripts/run-in-editor.cjs \
  --cookies /tmp/cookies.json \
  --script ~/.claude/skills/jcore2-to-jcore3/scripts/convert-content.js \
  --script bin/jcore2-migrate/transforms.js \
  --eval "jcoreMigrate.run({ types: ['pages','posts','blocks'], dryRun: true, diffs: true })" \
  --out /tmp/convert-dry.json
```

`run()` options:

| Option | |
|---|---|
| `types` | REST bases to convert: `pages`, `posts`, `blocks` (synced patterns), each custom post type's REST base (its name unless it sets `rest_base`: `wp eval 'echo get_post_type_object("<type>")->rest_base ?: "<type>";'`; the type needs `show_in_rest`), `jcore-global-content` for Maailma |
| `dryRun` | `true` (default): nothing is saved. `false`: changed posts are saved through REST (a revision each) |
| `include` | Only these post IDs, for trying a transform |
| `diffs` | Put `before` and `after` of each changed post in the report |

The browser alternative: open `wp-admin/post-new.php` logged in (the T3
browser or DevTools), paste `convert-content.js` and `transforms.js` into the
console, then `await jcoreMigrate.run({ … })`. For one string:
`await jcoreMigrate.loadMedia(); jcoreMigrate.convert( content )`.

`auth-cookies.php` makes a login session for the first administrator (or the
login given as its argument) without a password. Use it only on local sites.

## The report

| Key | |
|---|---|
| `summary` | Posts read, changed, saved; counts of warnings, problems, errors |
| `remaining` | What is left: `not registered acf/…` (no transform yet), `invalid markup …`. The goal is an empty list, or only what was agreed to leave |
| `totals` | `converted <block>` (transformed), `rewritten <block>` (attributes changed), `unconverted <block>` (no transform), `removed <block>` |
| `warnings` | Per post: things to look at (rounded grids, missing attachments, an unregistered parent whose classes couldn't change) |
| `info` | Settings that were dropped (Bootstrap gutters, alignment), rounded rows |
| `errors` | Transforms that threw, grouped by message with the posts. A post with an error is not converted at all |
| `chains` | Map entries whose new slug is also an old slug |
| `posts` | Each post: changed, saved, the steps; with `diffs`, before and after |

## Writing transforms

`bin/jcore2-migrate/transforms.js` in the new project calls
`jcoreMigrate.configure( { … } )`. Start from `scripts/transforms.example.js`.

```js
jcoreMigrate.configure( {
	colors: { primary: 'dark', warning: 'surface' },   // old slug → new slug, by VALUE
	gradients: {},
	fontSizes: { large: 'heading-4' },
	classes: { ingress: { fontSize: 'ingress' }, special: 'is-style-eyebrow', herospacer: null },
	// A function gets the block's attributes: a band the old CSS coloured by class.
	// classes: { band: ( a ) => ( a.backgroundColor ? null : { backgroundColor: 'dark', textColor: 'white' } ) },
	dropClasses: [ /^old-prefix-/ ],                  // added to the Bootstrap utility patterns
	rowStyles: { '5/6': 'is-style-narrow-first', '6/5': 'is-style-narrow-last' }, // rows six columns can't express → a grid block style
	columnsClass: 'is-columns',                        // on grids made from core Columns, so the theme can tell them from rows
	spacers: [ [ 24, 'sm' ], [ 48, 'md' ], [ 80, 'lg' ], [ Infinity, 'xl' ] ],
	classic: 'keep',                                   // or 'convert'
	before: [ async ( { apiFetch } ) => { /* load data transforms need */ } ],
	blocks: {
		'acf/my-block'( raw, h ) { /* return blocks */ },
		'acf/unused-block': null,                          // remove (only blocks with no content)
	},
} );
```

A transform gets the raw block (`raw.blockName`, `raw.attrs`, `raw.innerHTML`,
`raw.innerBlocks`) and the helpers `h`, and returns a block, an array of
blocks, `null` (remove) or `undefined` (leave it; reported as unconverted).
The blocks it returns get the colour, class and spacer rewrites too.

| Helper | |
|---|---|
| `h.block( name, attrs, inner )` | A new block; throws if `name` isn't registered on the site |
| `h.acf( raw )` | ACF field values from `raw.attrs.data`, without the `_field` keys |
| `h.rows( data, 'field' )` | A repeater's rows (`field_0_sub` …); call it again on a row for a nested repeater |
| `h.html( html )` | WYSIWYG HTML → core blocks |
| `h.text( string, attrs )` | A paragraph, or nothing for an empty string |
| `h.image( id, attrs, size )` | A `core/image` from an attachment ID (URL, alt, size from the media library), or nothing if it's missing |
| `h.media( id )` | `{ id, url, alt, sizes }` of an attachment |
| `h.link( value )` | ACF link field or URL → `{ url, text, target }` |
| `h.buttons( links, attrs, rowAttrs )` | `core/buttons` with a button per link; `rowAttrs` for the row (`{ layout: { type: 'flex', justifyContent: 'center' } }`) |
| `h.children()` | The block's own inner blocks, already converted |
| `h.parent` | The raw block this one is inside; `null` straight in the content. An old block as wide as its container is wide only there: `...( h.parent ? {} : { align: 'wide' } )` |
| `h.uid()` | An 8-character ID, the kind Lohko's accordion items use |
| `h.classes( raw )` | The raw block's classes |
| `h.warn( msg )`, `h.info( msg )` | Into the report |

Things learned so far:

- **Use the block names the project's Lohko registers.** Master Lohko has
  `lohko/accordions`; Lohko copies older than v1.0.0 (September 2026)
  register `jcore/accordions`. `wp.blocks.getBlockType()` tells which.
- **Lohko accordion items need an `id`** (`h.uid()`): the editor gives one
  only when the block is edited, and the front end uses it for the anchor.
- **Image fields are IDs.** `h.image()` looks them up in the media library,
  which `run()` loads first (or `jcoreMigrate.loadMedia()`). A missing
  attachment is a warning and the image is left out.
- **Transforms are synchronous.** Data from elsewhere (the FAQ posts a JCORE2
  FAQ block listed, a person's fields) is loaded in a `before` hook with
  `apiFetch` and kept in a variable the transform reads.
- **Map colours by value.** JCORE2 sites changed the values of fixed slugs
  (`dark` can be white). A map like `primary → dark, dark → white` is a
  chain: correct on the first run, wrong on a second. `chains` in the report
  lists them; that is one more reason to always convert a fresh import.
- **Don't drop content with `null`.** `null` removes the block and everything
  in it. A plugin block that is only HTML becomes `h.html( raw.innerHTML )`.
- **Bootstrap rows** like 5/6 (an offset or a gap left on purpose) round to
  two equal columns; a row with more than six columns (2/10, 1/11) is rounded
  to a 6-column grid. Both are in `info`; look at the pages.
- **Spacers**: the thresholds pick the Ydin spacer style closest to the old
  pixel height at desktop size; set them from the new theme's spacing sizes.
  A spacer that only existed to make room for a JCORE2 hero (a class such as
  `herospacer`) may be better removed: a transform for `core/spacer` that
  returns `null` when `h.classes( raw )` has the class.

## Checking a conversion

- Dry run until `remaining` and `errors` are what was agreed; read `warnings`.
- `diffs: true` with `include: [ … ]` on a few posts of each kind, and read
  the before and after.
- After the real run: open converted posts of every kind in the editor (no
  invalid content warnings), and compare the front end with the live site.

## Other content to convert

- **Footer widgets → Global Content.** The widget content is block markup in
  the `widget_block` option, the areas in `sidebars_widgets`. Create one Global
  Content post per column with that markup (`wp post create --post_type=jcore-global-content
  --post_title=footer-left --post_status=publish` with the content), then
  include `jcore-global-content` in `types`.
- **ACF fields of posts** (post meta) need no conversion when the field names
  and keys stay the same. A field whose type changes (an image URL field that
  becomes an image ID, a WYSIWYG that becomes blocks) needs a small
  `wp eval-file` script; write it like the transforms: re-runnable, from the
  old values.
- **Classic posts** stay as they are unless `classic: 'convert'`. Shortcodes
  of removed plugins stay in the text either way.
