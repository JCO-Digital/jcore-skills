# Matching the old site

When the live JCORE2 site is the design, "looks about right" isn't the bar:
the customer compares the two side by side. This is how to find what differs
and the causes that keep coming back. Read it before styling content pages.

## Measure, don't eyeball

- **Compare pages block by block** with `scripts/compare-flow.cjs`:

  ```sh
  NODE_PATH=<dir with playwright>/node_modules node scripts/compare-flow.cjs \
    https://<project>.localhost/<page>/ https://<project>-new.localhost/<page>/ 1440 390
  ```

  It prints the main area's height on both sites and each block where the
  two start to drift. A page that is 400px off is usually four causes of
  20–200px; the block *before* each printed line is the one to open. Run it
  on one page of every kind (front page, a model page, a text page, the
  contact page) after every round of fixes: a global rule that fixes one
  page often moves another.
  When one old block became two (a list and its button row), leave the
  extra one out so the lists line up:
  `--skip-new ".wp-block-jcore-latest-posts + .wp-block-buttons"`. Both
  scripts scroll the page and then bring every lazy image that still hasn't
  loaded into view and wait for it. That matters: an image that was never
  requested has no height of its own on the old site (the block measures
  too short, as tall as its `min-height`), while on the new site its
  `width` and `height` attributes reserve the room, so the two differ by
  tens of pixels although the real pages are equal. If a block with an
  image differs, check `naturalWidth` of that image on both sites before
  touching CSS; a file that is really missing on the old local site gives
  the same picture. And a cookie-consent placeholder stands in for videos
  until marketing cookies are accepted; compare with the consent cookies
  set as well.
- `compare-text.cjs` positions are relative to the element you name. A
  margin on that element itself (the old `main` has 32px above it on single
  pages) doesn't show: check the element's own top and the footer's top on
  the page too, and compare the first 200px of both sites as images when
  the numbers agree (a missing shadow or a strip of colour has no text).
- Compare the front page block by block as well, with `--root-old` when
  the script picks the wrong element there: a hero that matches says
  nothing about the blocks under it.
- **Compare a template part text by text** with `scripts/compare-text.cjs`
  (footer, header, a card):

  ```sh
  node scripts/compare-text.cjs https://<project>.localhost/ \
    https://<project>-new.localhost/ footer 1440 768 390
  ```

  It places every text inside the element on both sites and prints the ones
  that sit somewhere else. With `--click` (and `--new-click` when the
  selectors differ) it first opens what the element is in:
  `--click "#mobile-menu-toggle,text=Products" --new-click
  "button.hamburger,text=Products"`. The texts are the same even when the markup
  isn't, so each line names one gap, margin or line height to fix. Run it
  at a width between the breakpoints too (600): a row that wraps "by
  itself" at 390 may sit side by side there.
- For one block, measure its parts on both sites with
  `getBoundingClientRect()` and `getComputedStyle()` (position, size, font,
  margin), at a desktop and a phone width, and compare the numbers. The old
  SCSS says why; the measured page says what.
- **Compare links, buttons and menu items pixel by pixel, at rest and on
  hover**, with `scripts/compare-pixels.cjs`:

  ```bash
  node scripts/compare-pixels.cjs https://<project>.localhost/<page>/ \
    https://<project>-new.localhost/<page>/ "a.btn-link" ".is-style-link a" \
    1440 390 --text "Read more" --out <dir>
  ```

  Heights and text positions say nothing about an underline that is 1px
  lower, an arrow that is dimmer or a hover state that does something else,
  and a reviewer who looks closely sees exactly those. Run it for every kind
  of link the old site has (in the content, in a card, on a dark band, in the
  open menu with `--click`, in the phone menu) and for one that wraps onto
  two rows. Aim for 0 pixels. What is left when the element starts at a
  different fraction of a pixel on the two pages (`y 3716.52 → 3716.3`) is
  the page above it, not the element.
- Take the screenshots with the cookie banner hidden, and scroll the page
  first so lazy images have loaded. A quick scroll in headless Chromium
  doesn't request all of them: for your own probes, `scrollIntoView()` each
  image that isn't `complete` and wait for its `load` event.
- **Sweep every published page before calling the content done**, not the
  handful you have been working on. List the paths
  (`wp eval` over `get_posts()` with `wp_parse_url( get_permalink() )`),
  run `compare-flow.cjs` on each at five widths (390, 600, 768, 1024, 1440;
  four at a time with `xargs -P 4`, about ten minutes for fifty pages) and
  list the pages that differ by more than 3px. On one site the first sweep
  after "everything matches" found a third of the pages off: page-specific
  CSS, core font sizes, a row variant used once, a block that is wide only
  on one page. Every cause was a general rule that the sample pages just
  didn't exercise. Sweep again after the fixes; a rule for one page moves
  others.
- Keep the helper scripts in the project (`bin/`) or the skill. A scratch
  folder doesn't survive a reboot.

## Causes that repeat

**Text**

- ACF WYSIWYG fields are stored without `<p>` tags. `h.html()` runs
  `wp.autop` first; a transform that builds paragraphs itself has to do the
  same, or a field's paragraphs become one.
- ACF textarea fields: look at the field's `new_lines` setting. With `br`
  or `wpautop` the breaks show (`replace( /\r?\n/g, '<br>' )`); with none
  (`'new_lines' => ''`) the old site printed the text into a `<p>` and a
  line break showed as a space, whatever the editor meant.

- **Core font sizes** (`has-medium-font-size`, `has-large-font-size`) are
  fixed on a classic theme (20px, 36px) and fluid on a block theme with
  `typography.fluid` on: 14px and 22px on a phone. Count the size classes
  in the old content; for each core slug in use add a theme preset with the
  same slug, the old size and `"fluid": false` (or map it in `fontSizes`).
- **Bootstrap's reboot is gone.** What it did silently: `mark` has
  `padding: 0.1875em`, `img` is `vertical-align: middle` (a paragraph that
  holds only an image is 6px taller without it), and form controls inherit
  the font (`input[type="file"]` and its `::file-selector-button` are 13px
  Arial otherwise).
- **Lists**: the old container rule replaced a list's indent where the
  list was a direct child of the content or a group (16px from the text
  edge) and left it alone in columns (24px). Compare the x of the first
  list item's text with the paragraph above it, in each context.
- **The article template**: read the old `single.twig` and the
  `.single-post` rules, and sweep thirty or forty articles, old ones too.
  What only some posts show: a written excerpt printed between the title
  and the image (a `core/post-excerpt` block the theme hides when the post
  has none), a featured image smaller than the column (not stretched on the
  old site), lists and headings with article-only spacing, and the bottom
  margin of an empty element that closed the old content (it shows when the
  content ends in a button or an image).
- **Page-specific CSS**: grep the old SCSS for `.page-`, `.postid-`,
  `.page-id-` and `.parent-pageid-`. Ilme adds `page-<slug>` to the body as
  JCORE2 did, so the rules port as they are (new selectors inside).

**Spacing**

- **The old spacer classes**: read their rule in the child theme's
  `_gutenberg.scss` *and* measure one on the page. A spacer with an inline
  height and a `padding-bottom` rule is as tall as the larger of the two
  (border-box), not their sum. Give them the theme's own spacer block styles
  (`register_block_style( 'core/spacer', … )`) with the measured heights.
- **Plain spacers have fixed heights** on a JCORE2 site. Ydin's fluid spacer
  styles make them smaller on phones: set `spacers: null` in the transforms
  when the old site is the design.
- **Bootstrap utility classes on blocks carry layout.** The converter drops
  them; check the inventory's class list for the ones in real use (`pt-3`,
  `mb-4`, `order-first`, `order-md-last`…) and keep those
  (`classes: { 'pt-3': 'pt-3' }`) with the same CSS in a small
  `_utilities.scss`, scoped to `.wp-block-post-content`.
- **The gutter**: Bootstrap's container has 16px at every width; Ilme's root
  padding is fluid (20–32px). Set theme.json's root padding to the old
  gutter. Rows put their columns' content 16px inside the container and 32px
  apart: give wide grids `padding-inline: 1rem` and `column-gap: 2rem` in
  the content.
- **Groups**: Ilme's theme.json gives every group margin and padding; the
  old theme gave groups only a little vertical padding. Reset groups in
  `.wp-block-post-content`, not in theme.json: the header, the footer and
  Global Content may already be tuned on top of the defaults.
  Three things the old container rule did that a reset misses: every
  direct child of a group had the 16px gutter as padding, so text in a
  group *inside a column* is 32px narrower than the column (rows, nested
  groups and wide images were exempt); a row or stack group (flex layout)
  has no inner container in a classic theme, so no padding at all, and its
  headings keep their bottom margin; and the content's first and last
  block have 32px above and below them unless they are full width (a
  full-width image that ends a group or cover has no bottom margin either).
- **Headings** start flush in Bootstrap (`margin-top: 0`); buttons keep a
  16px bottom margin on both; a button row has none of its own.
- A group whose children are `alignwide` (a page-top group with a wide
  cover image) needs the wide width itself, or its children can't be wider
  than the content width.

- **Cards**: the old tease image is a fixed height (`max-height: 230px`),
  not a ratio, at every width. The rows are further apart than the SCSS's
  one number says: the card's bottom margin *plus* the grid gap. And the
  same card in a block on a page can differ from the archive's (colour of
  the term, title size, padding): measure both.
- **Breakpoint names differ**: Bootstrap's `sm` is 576px, Ilme's
  (`jcore-media`) is 360px. Where the old layout changes at 576px, write the
  media query out.
- **A named grid area with nothing in it** still makes a row, and a row gap
  with it (Lohko's footer keeps a `copyright` row). Redefine
  `grid-template-areas` without it instead of spanning columns.
- **The footer**: line heights in px on the old site (22px paragraphs, 25px
  list items) add up over ten lines; set them, don't rely on 1.4.

**Scope every fidelity rule.** A rule written for the content
(`.has-text-color h2 { color: inherit }`, a padding on `.has-background`
groups) also hits the footer and the header if it isn't under
`.wp-block-post-content`. After a global change, measure a template that was
already right.

**Widths**

- Work out the old site's width rule per template before styling blocks.
  Typical JCORE2: on pages, blocks straight in the content are as wide as
  the container (text 16px inside it), text inside a group is narrower
  (the theme's content width minus the 16px the group's children have on
  each side), and posts and custom post types sit in one narrow container
  where "wide" means that container. One `contentSize` can't say that: set
  `layout` on each template's post-content block
  (`{"type":"constrained","contentSize":"1288px","wideSize":"1320px"}` on
  pages; a `contentSize` without a `wideSize` makes wide blocks that
  narrow too).
- An old block is as wide as what it is in. A transform that always sets
  `align: 'wide'` makes a block inside a group container-wide: use
  `h.parent`. `rowAlign` only applies to rows straight in the content.
  But first count the `align` each old ACF block stored
  (`$block['attrs']['align']`, per block name, nested and not): where
  editors set it (a people list that is wide on the contact page only),
  carry `raw.attrs.align` over instead of guessing.
- A class the old CSS styled (a dark band, `no-padding`, equal-height
  boxes) is still on the block and means nothing on the new site. Go
  through the inventory's class list against the old SCSS: each class
  becomes attributes (colours), a kept utility, or a rule on the block
  itself. A band that lost its background shows up as "the page is the
  right height but white".
- Buttons: a side margin on the button link (theme.json) makes every button
  wider by that margin, because the link is `width: 100%` of a wrapper
  sized to the link's margin box. Rows of buttons already have a gap.

**Between the breakpoints**

- Bootstrap's container isn't fluid: it is a fixed width at each breakpoint
  (540, 720, 960, 1140, 1320px). A fluid new site matches at the widths
  you tested and nowhere else. Step the container with a custom property
  per breakpoint and point `--wp--style--global--wide-size` at it (on
  `html body`, to outrank the `:root` rule theme.json prints); the header,
  the footer and every wide block follow. Blocks that inset their content
  16px "inside the container" need that inset from 576px up, not only at
  the full width.
- The narrow column is a share of the container too (`col-lg-8`: two
  thirds from 992px, the whole container below), not a fixed 848px.
- Don't put `contentSize`/`wideSize` on a template's post-content block for
  this: those print literal values that a media query can't change. Rules
  on `body.page` / `body.single` with the custom properties can.
- The old mobile header is its own element with its own rules: a top bar
  or strip the desktop header has may be `display: none` there.
- **The open menus are pages of their own: compare every state.** The
  phone menu closed, with each first-level item open, with a second level
  open and scrolled to its end, at 390, 768 and 1024; each desktop panel at
  the first desktop width, one in between and 1440. `compare-text.cjs
  --click` for the positions (tolerance 0.6), then full-screen screenshots
  for the icons. What the first comparison of a finished-looking phone menu
  found on one site:
  - Rows spaced by nested margins that collapse (8px above, 16px under
    every item, 32px around a heading), where the new menu had even 48px
    rows.
  - A grid column of 32px for the chevron button on every row, also where
    there is none: long links wrap 32px before the edge.
  - Chevrons in another weight (`font-weight: 900` on the button is Font
    Awesome solid; the desktop ones were light) and 6px further in.
  - The secondary menu (language links) inside the phone menu, in a box
    `100vh` tall under the items, so it scrolls with them. A strip fixed to
    the bottom of the screen covers the open submenus instead. Lohko's
    navigation has no place for a second menu in the phone menu: give the
    project's copy an attribute for it (a menu location, printed as the
    last item of the first level, hidden until the theme shows it).
  - Desktop columns that are a fraction of the container (a quarter of an
    8/12 column) and narrow with it, where the new ones had a fixed width
    and wrapped at 1280.
- **Lohko's navigation becomes a desktop menu at 992px**; a JCORE2 child
  theme often keeps the hamburger up to 1200px. Between the two the theme's
  phone rules must undo the block's row layout (`flex-wrap`, `align-items`,
  `align-content`, `gap`, `min-height` on the first level). It shows as
  soon as the menu has a tall last item: test the open menu at 1024.
- The old phone menu may be a Bootstrap container (540, 720, 960px wide,
  against the left edge) that leaves a strip of the page showing beside it
  on tablets. That is a bug, not the design: cover the screen and say so.
- The header: read where each part is anchored on the old site before
  tuning margins at one width. A menu centred on the page with a button
  after it and the languages at the container's edge is a three-column
  grid (`1fr auto 1fr`), with the navigation block spanning it as a
  subgrid; margins that add up at 1440px drift apart at 1280px.
- Old breakpoints for behaviour are Bootstrap's and core's: `down(sm)` is
  below 576px, core Columns stack below 782px (not 768px, so a tablet held
  upright is stacked).
- Check 600, 768, 1024 and 1280 as well as 390 and 1440, and a card or a
  band in a half-width column at 768: floats that dropped under each other
  there need `flex-wrap`. Where the old site is simply broken at a width
  (text over the next photo), don't copy it; say so.
- Cards: measure the image box at three card widths before deciding it is
  a fixed height. `max-height` with a percentage-padding box is a ratio up
  to a cap (`aspect-ratio: 100 / 66; max-height: 230px`).

**Text and line heights**

- Heading sizes between phone and desktop: JCORE2 themes use Bootstrap's
  RFS, not a clamp between two sizes. A size above 1.25rem is
  `calc(1.25rem + (size − 1.25rem) / 10 + (size − 1.25rem) × 0.9 × 100 / 1200 vw)`
  below 1200px (42px: `calc(1.3875rem + 1.65vw)`; read the exact values
  from the old compiled CSS). Put it in theme.json as the preset's size,
  `"size": "min(calc(1.3875rem + 1.65vw), 2.625rem)", "fluid": false`:
  headings then wrap as on the old site at every width, and a dozen
  one-pixel differences per page go away.

- Compare `line-height` on `body`, `p`, `li` and `ol` first. Bootstrap's
  body is 1.5 with paragraphs often set separately; a theme at 1.4 is off
  by a pixel or two per line everywhere, which looks like many unrelated
  small differences. Fix the base, then re-measure the header, the footer
  and the cards: everything inherits it.
- Icon fonts in Custom HTML blocks (`<i class="fa-thin fa-eye fa-4x">`)
  render as nothing without the font, and the box around them just gets
  shorter. Search the content for `<i class=` and give the same class
  names SVG masks (`fa-to-svg.py`; the glyph's advance width from the
  font's `hmtx` sets the box).

**Columns**

- Bootstrap's twelfths don't all fit Ruudukko's six columns: 5 + 6 with a
  gap becomes two halves, and the report lists these ("rounded to"). When
  one combination repeats (text beside an image, 5 + 6 with
  `justify-content-between`), register a grid block style for it, map it
  with `rowStyles`, and style it as a 12-track grid from md up
  (`--jcore-columns: 12`, `--jcore-span` and `grid-column-start` on the
  columns): with the row's gutter as the gap the columns are exactly
  Bootstrap's widths.
- A row of boxes that was a flex row on the old site (`flex-basis` a
  share, default `min-width: auto`) can't get narrower than a box's
  longest word; equal grid columns can, and the word then sticks out of
  its box at tablet widths. Give those rows the old flex rule (Ruudukko
  sets `min-width: 0` on columns: put `min-width: auto` back).
- An arrow after a text link that the old site positioned absolutely
  doesn't count towards the link's width; as a flex item it does and wraps
  the text a line early. Keep it in the flow with a negative right margin
  of its own width.
- Stacked Bootstrap columns have no gap between them; Ruudukko's grid has
  a row gap. Core Columns had one (the block gap). Grids from rows get
  `row-gap: 0` in the content, grids from core Columns keep theirs. Core
  Columns also had their bottom margin (1.75em) wherever they were, also
  inside a row's column, where the two can't be told apart by position:
  set the converter's `columnsClass` and style that class.
- A core Columns block with one column of a fixed width (`"width":"500px"`)
  was a way to keep a text narrow. The converter makes it a group with that
  content width (class `is-content-justification-left`); core stacked the
  column to full width below 782px, so lift the `max-width` of the group's
  children there in the theme. Other widths that aren't percentages are
  shared equally and reported.
- List the rows whose columns don't add up to 12, and the rows with
  `justify-content-*` classes, with a count and the pages
  (`sizeMd` of each column, per row). Each combination is a row style
  (`rowStyles`), also the one used on a single page: two 5/12 columns
  pushed apart are not two halves.
- Row gutter settings (`gx-5 gy-5`) may do nothing on the old site (the
  theme's row mixin wins). Measure before carrying them over.

**Blocks**

- Ydin hides `core/media-text` and `core/quote` as well as columns and
  verse. An image-beside-text band is a two-column grid with a block style,
  not Media & Text.
- A block that listed posts with its own card (contacts, staff) becomes
  Dynamic Archive's post picker **and** a `views/partials/tease-<post
  type>.twig` in the theme; without it the people show as news cards.
- Headings inside a coloured group inherit the group's text colour on the
  old site; Ilme's headings have their own colour.
- **A list block with nothing to list** (stock cars of a model that is sold
  out): the old block still had its margins and its button. Open a page
  where the list is empty; a rule keyed on the cards
  (`:has(.tease-<type>)`) doesn't match there. Give the converted block a
  class and style that.
- **Repeater rows left empty** (a gallery with 28 rows, 9 of them with an
  image) showed as empty boxes on the old site. The converter drops them;
  the new page is shorter there, and that is the old page's fault. Note it
  as intended.
- **An embed has the aspect ratio WordPress gave it**
  (`wp-embed-aspect-4-3`); old themes often forced one ratio on every
  video. Keeping the real ratio is a difference to list, not to fix.
- An image cropped to a column's height (`object-fit: cover` in a tall box)
  is shown larger than the column is wide. WordPress gives lazy images
  `sizes="auto"`, so the browser picks a file for the column's width and
  stretches it: set `sizes` for those images (`render_block_<name>`), and
  strip the `auto` WordPress adds afterwards (`wp_content_img_tag`).
- **Read the old block's Twig and JS before choosing its replacement.** A
  block named "gallery" may be a slideshow (one large image, arrows,
  thumbnails that swap it), which `core/gallery` isn't: that is a new Lohko
  block. Its screenshot may also show holes where lazy images hadn't
  loaded; scroll first.
- A list block that printed its own "all items" button becomes the list
  block plus `h.buttons( links, {}, { layout: … } )`; the old block's own
  margins (above the list, under the last row, around the button) go on
  those two in the content's CSS. Compare the distance from the block
  before to the block after, not the blocks' heights: margins sit outside
  the new blocks and inside the old one.
- **Excerpts on cards**: read how the old theme made them (JCORE2's
  `post_preview()` takes the first N words of the whole text and cuts at
  the nearest sentence end; N is a Customizer setting). WordPress's and
  Timber's own excerpts differ twice over: another length, and
  `excerpt_remove_blocks()` skips everything inside blocks it doesn't know
  as wrappers, so text in a Ruudukko grid is missing from them. Port the
  old rule as a small theme function and call it from the tease template.
- An old block that listed posts in its own layout (a featured post with
  a panel over its image, posts as text) isn't "latest posts with a
  heading": it is a new dynamic Lohko block. Mirror the old block's query
  rules (what is featured when nothing is chosen) and, if it printed
  Timber 1's `post.preview.length(n)`, its word count: n pieces of the
  *rendered* content with inline tags kept, so a link's attributes count
  as words. Same text, same line count, same height.
- In such a block make the post one link with a stretched pseudo-element
  on "Read more". A positioned child (a panel moved with `top`) becomes
  the pseudo-element's containing block and the image stops being
  clickable: move the panel with margins instead.
- Block CSS that sets margins on paragraphs and headings needs the block's
  class in front (`.wp-block-<name> .<name>__date`): the theme's content
  rules for `p` and `h3` otherwise win.
- **"Related" lists**: check the old query before choosing Dynamic
  Archive's related mode. JCORE2's "Read also" is the newest other posts,
  not posts sharing a term (`jcore_latest_posts_args` to leave out the
  current post).
- A rule with `margin: … 0` on an `alignfull` block removes the negative
  side margins that make it full width: set `margin-block`.
- **Arrow links and other hover states**: read the old rule for `:hover`,
  `::before` and `::after` before writing the new one, and don't invent a
  hover (a colour change) where the old site has another. JCORE2 child
  themes often replace the underline by a line that grows from the left (a
  `::before` with `width: 0` → `100%`) and move the arrow with
  `padding-left`. Where the new link already uses `::before` (a stretched
  link over a card), draw the line as a background instead:
  `linear-gradient(…) left bottom 4px / 0 1px no-repeat`, `background-size:
  100% 1px` on hover.
- **An icon the old site prints with `content: url(file.svg)` is not the
  same as a mask** in the new theme. The browser draws the image on whole
  pixels; a masked box at `y = 17.6` is smeared over two rows and looks
  dimmer (a 1px arrow shaft most of all), and `mask-size: contain` in a box
  of rounded size (29×10 for a 28.968×10.224 file) scales it on top of
  that. For a pixel match use the image the same way (`content: url()`, same
  `position` and alignment) and keep masks for icons that must follow a
  colour.
- **A button styled as a text link keeps the block's `text-align: center`**:
  one row looks right, two rows are centred. Set `text-align: left` (and
  follow the buttons block's justification).
- **`letter-spacing` in px stays in px**: `0.48px` is `0.03em` at 16px but
  not on the 18px link in the phone menu.
- **Text that looks thinner in one place** (a menu panel, a band) with the
  same font, size and weight on both sites: the browser has dropped subpixel
  smoothing there. Chromium only uses it over a background it knows is
  opaque, so text over a `linear-gradient()` background (a two-colour panel
  drawn as one gradient), or in an absolutely positioned box with no
  background of its own, is drawn in greys. Count the pixels where the
  colour channels differ (`max(r,g,b) - min(r,g,b) > 25`) in a screenshot of
  the text on both sites: hundreds on one and none on the other is this.
  Paint the area with a box of plain `background-color` (a `::before` with
  `z-index: -1` for a column) and give the positioned box the panel's colour
  again.
- **A mask's SVG is drawn at a whole number of pixels, rounded down**: in
  a 13.78×7.875px box (a glyph's exact size) Chromium draws it 12×7, visibly
  smaller and thinner than the font glyph. Give mask boxes whole pixels
  (14×8).
- **An icon-font glyph is smaller than its box**: Font Awesome's
  chevron-right at 16px is a 10×16 box with a glyph 13.44px tall, a little
  right of the middle. A mask with `contain` in that box draws it too big.
  Size it from the glyph (`mask-size: auto <font-size × glyph height ÷ 512>`)
  and check the weight too: `fa-regular` and `fa-light` chevrons differ by a
  pixel in every direction.
- **A colour made with a CSS `filter`** (`brightness(0) invert(…) sepia(…)`
  on a decorative SVG) can't be read from the rule. Take a screenshot of the
  old page and read the pixel; then compare the same pixel on the new page.
- The old site's bugs are not the design: an English label on a Finnish
  site, a filter whose logo collapsed to nothing. Fix them and tell the
  user.

## New Lohko blocks for old ACF blocks

- **Repeater of free content** (tabs, slides): a parent block and a child
  block per row with InnerBlocks, so the content is ordinary blocks. The
  parent is dynamic (`save` returns the inner blocks) and reads its
  children's attributes from `$block->parsed_block['innerBlocks']` for what
  it prints itself (tab buttons, images); `WP_HTML_Tag_Processor` adds ids
  and ARIA attributes to the children's wrappers.
- **Parent and child that share editor state** (which tab is showing) are
  registered in one script: the child's `block.json` names the parent's
  script handle (`"editorScript": "lohko-<parent>-editor-script"`). Each
  block's own script would get its own copy of a shared module, React
  context included.
- **Repeater of fixed fields** (hotspots, filters): an array attribute,
  edited in the sidebar and, where it makes sense, on the canvas (click to
  place, drag to move).
- Images are stored as attachment IDs and printed with
  `wp_get_attachment_image()`; text the old block hard-coded in its Twig
  becomes attributes the transform fills.
- Lohko's Twig doesn't escape: `|e` every attribute value.
- Panels that stay in the layout while hidden (stacked in one grid cell so
  the box doesn't jump) get `inert`, on the server and in the script:
  `visibility: hidden` alone left a stray stop in the tab order.
- Test each block with the keyboard (arrow keys on tabs, Enter and Esc on
  popups, where Tab goes next), not only with the mouse.
- After building, open a converted page in the editor and check for invalid
  blocks and block warnings, not only the front end.

## Patterns and tools

- Block attributes with translated text in a pattern: build the JSON in a
  PHP variable and echo it inside the block comment on one line
  (`<!-- wp:search <?php echo $attrs; ?> /-->`). `phpcbf` splits a one-line
  `wp_json_encode( array( … ) )`, and PHP swallows the newline after `?>`,
  so the JSON runs into `/-->` and the block loses its attributes without
  an error.
- `fa-to-svg.py`: brand icons are in `brands.css`, not `fontawesome.css`;
  if a `.woff2` won't decode, use the `.ttf`.
- `scripts/convert.example.sh` runs the whole pipeline (old database →
  setup → conversion → report). Copy it to `bin/jcore2-migrate/convert.sh`;
  every change to the transforms means a fresh run, and it takes minutes.
