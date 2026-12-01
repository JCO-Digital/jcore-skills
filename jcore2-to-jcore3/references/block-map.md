# JCORE2 → JCORE3 map

Where each JCORE2 block, setting and feature goes. The targets follow the
`jcore3` skill (core block first, then a block style, a pattern, a plugin
block, a Lohko block); agree on each in the technical plan before writing its
transform. Field names below are the jcore2 parent theme's (`fluffycritter`
generation): always check the inventory, because a child theme block with the
same name replaces the parent's and usually has other fields.

## Blocks in content

### WP Bootstrap Blocks (handled by `convert-content.js`)

| JCORE2 | JCORE3 | Notes |
|---|---|---|
| `wp-bootstrap-blocks/row` | `jcore/grid` (Ruudukko, `autoSize: false`, `breakpoints`) | 12 columns reduced to the smallest grid per breakpoint (`xs`…`xxl`, same widths from md up as jcore-media). Ruudukko has 1–6 columns and spans 2–6: other rows are rounded and reported. `noGutters`, gutters and alignment settings are dropped (reported). |
| `wp-bootstrap-blocks/column` | `jcore/column` (`useBreakpoints` + `breakpoints` when it spans more than one column) | `sizeXs`…`sizeXxl`; no size = equal width from md. `contentVerticalAlignment`, `bgColor`, `padding` dropped (reported). |
| `wp-bootstrap-blocks/container` | `core/group`, constrained (`isFluid` → `align: full`) | |
| `wp-bootstrap-blocks/button` | `core/buttons` + `core/button` | `style` other than primary → `is-style-<style>`: register it or map it in `classes`. |

After the conversion the plugin can be deactivated; check the report first.

### Core blocks Ilme hides (handled by `convert-content.js`)

Ydin's restricted blocks (`jcore_restricted_blocks`) unregister some core
blocks on Ilme, so content using them shows as unsupported. Which ones depends
on the Ilme branch: check the report's `remaining` for `not registered core/…`.

| JCORE2 content | JCORE3 | Notes |
|---|---|---|
| `core/columns` + `core/column` | `jcore/grid` + `jcore/column` | Widths in % → twelfths → the same grid as Bootstrap rows; columns without a width share the rest; `isStackedOnMobile` off keeps columns on phones. Align, colours and spacing carried; vertical alignment dropped (reported). A project that allows core columns turns this off: `blocks: { 'core/columns': undefined, 'core/column': undefined }` |
| `core/verse` | `core/paragraph`, line breaks kept | |
| `core/quote`, `core/details`, others | Look at each in `remaining`; `core/details` → Lohko accordion, `core/quote` → pullquote | No default transform |

### JCORE2 parent theme ACF blocks (`acf/<name>`)

| Block | Fields | JCORE3 target |
|---|---|---|
| `acf/accordion` | `tuoteryhma` (repeater: `ryhman_nimi`, `ryhman_teksti`, `tuotteet`: `tuotteen_nimi`, `tuotteen_teksti`) | `lohko/accordions` + `lohko/accordion-item` (title, inner blocks from `h.html()`); a group's name and text as a heading and paragraph before its accordion. Child themes often have a flat version (`categories`: `heading`, `content`). |
| `acf/faq` | `faq_type`, `link_to`, `group_by_type`; lists `faq_item` posts | `lohko/accordions` with "FAQ schema" on, its items written from the `faq_item` posts. Transforms are synchronous: load the posts in a `before` hook (`references/content-conversion.md`). Then the `faq_item` post type can go, if nothing else uses it. |
| `acf/contacts` | `contact_category`, `tooltip`; shows `contacts` posts (`jobtitle`, `email`, `phone`, `text`) | Keep the `contacts` post type and fields (ACF JSON, same keys). A Lohko container + item pair choosing people (`jcore3` `references/post-types.md`, "Choosing people"), or a `jcore/post-picker` with the theme's `tease-contacts.twig`. Child themes often pick posts directly (`henkilot`: post IDs). |
| `acf/files-gallery` | `files` (repeater: `tiedosto`) | One `core/file` per file (`h.media()` gives the URL), or a list of links. |
| `acf/full-width-video` | `placeholder_video`, `full_video`, `poster_image` | `core/cover` with the video as background, or `core/video`. |
| `acf/google-map` | `map` (ACF Google Map field) | `core/html` / `core/embed` with a Maps embed, or a Lohko block if it needs the API key. Ask. |
| `acf/latest-posts-grid` | `heading`, `number_of_posts`, `columns`, `post_type`, `post_category`, `show_button`, `button_link` | `jcore/latest-posts` (`postTypes`, `postsPerPage`, `columns`, `heading`, `selectedTaxonomies`), button as `h.buttons()` after it. |
| `acf/lightbox-images` | `style`, `lightbox_gallery` (repeater: `image`, `desc_info`, `information`) | `core/gallery`, images with `lightbox: { enabled: true }` and captions. |
| `acf/multi-part-hero` | `parts` (`background_image`, `overlay_color`, `content`, `heading`, `text`, `button`, `link`) | A front page hero pattern (`core/cover`); page heroes are template parts in JCORE3 (`jcore3` `references/templates.md`). |
| `acf/partners` | `carousel`, `partners` (repeater: `partner_logo`, `link`) | `lohko/logocloud` with a `core/image` per logo (`h.image( id, { href: url, linkDestination: 'custom' } )`). A carousel: ask. |
| `acf/post-carousel` | `posts_to_lift` (post IDs) | `jcore/post-picker` (`mode: 'posts'`, `postIds`). A carousel: ask. |
| `acf/post-grid` | `posts_to_show`, `custom_columns`, `columns` | `jcore/post-picker` (`postIds`, `columns`). |
| `acf/post-date` | `date_format` | `core/post-date` (`format`), usually in a template rather than content. |
| `acf/scrollcounter` | `counters` (repeater: `icon`, `amount`, `text`) | A Lohko block. |
| `acf/social-media-icons` | `show_all` (Yoast's social profiles) | `core/social-links` with the profile URLs from Yoast's settings (`wpseo_social` option), usually in a footer Global Content post. |
| `acf/testimonial` | `testimonial` (repeater: `picture`, `text`, `name`, `title`), colours | `core/pullquote` (one per testimonial), or a Lohko block if it has pictures and a layout. |
| `acf/video-hero` | `youtube_link`, `cover_image`, `overlay_color`, `text_color`, `overlay_height` | `core/cover` with the image and an embed, or a hero pattern. |
| `acf/add-to-cart-button` | – | WooCommerce's product button block. |
| `acf/vue` | `appid` | A custom app: ask. |
| `acf/example-block`, `acf/example-custom-render-callback` | – | Template examples: remove (`null`) if any are in content. |

### Typical child theme blocks

Every child theme has its own; the inventory lists them with their fields.
Common kinds and where they usually go:

| Kind | JCORE3 |
|---|---|
| CTA: image, eyebrow, heading, text, links | Core blocks in a group with a block style (a flat pattern), or a Lohko block when the layout must not break (`jcore3` "Styling the editor can break") |
| CTA columns / cards / icon boxes | Lohko `<name>-container` + `<name>-item` pair |
| Gallery from a repeater of images | `core/gallery` if it showed a grid; a slideshow (large image, arrows, thumbnails) is a new Lohko block (see `fidelity.md`) |
| Hero with tabs, slides or several views | A Lohko block, or one hero pattern if the extra views aren't needed; ask |
| A list of a post type filtered by its taxonomies (e.g. a stock list) | `jcore/dynamic-archive` with `postType`, `taxonomies` and `forcedCategories`, or `jcore/post-picker` in `term` mode; the card is the theme's `tease-<type>.twig` |
| Chosen posts with one highlighted ("showcase") | `jcore/post-picker`, or a Lohko block if the highlight matters |
| Filterable items that aren't posts | A Lohko block (interactivity API), or make them posts and use Dynamic Archive |
| Image with hotspots | A Lohko block (hotspots as items) |
| References / logos | `lohko/logocloud` or a post type with Dynamic Archive |

### Core blocks with JCORE2 extras

| JCORE2 | JCORE3 |
|---|---|
| `core/cover` with `mobileImageURL` (jcore2's phone image) | Not supported: list those covers, ask whether one image with a focal point (Kuva Kohde) is enough |
| `core/spacer` with a height | Ydin spacer styles (converter) |
| Classes typed into "Additional CSS classes" (`ingress`, `special`, `herospacer`, `content-wide`, Bootstrap utilities) | Per class: a block style, an attribute (`fontSize: 'ingress'`), `align`, or dropped (converter `classes`) |
| Colour and font size slugs | New palette and sizes, mapped by value (converter `colors`, `fontSizes`) |
| `core/html` with Bootstrap markup, Font Awesome `<i class="fa…">`, `<script>` | Look at each (the inventory's "Markup that needs a look"); JCORE3 has neither Bootstrap nor Font Awesome |
| `[shortcodes]` of plugins that are gone | Replace or remove; they print as text |
| Reusable blocks (`wp_block`) | Stay synced patterns (converted too); one on most posts of a type → the type's template |

## Site settings and features

| JCORE2 | JCORE3 |
|---|---|
| Customizer `jcore_color_*` | theme.json palette, named by role, mapped by value |
| `jcore_site_background_color`, `jcore_site_text_color` | `styles.color` in theme.json |
| `jcore_navigation_*` (colours, top bar, third level, scroll, hover) | `parts/header.html` (Lohko nav header, navigation), `partials/_navigation.scss` |
| `jcore_footer_*` | `parts/footer.html` colours, footer styles |
| `jcore_article_*` (author, category, image, share buttons, related "highlight" posts) | `single.html`: post terms, author, featured image, a share block, related posts (`jcore/latest-posts` related) |
| `custom_logo`, site icon | Kept (database). For a logo that follows the text colour: inline SVG (`jcore3` "Logo") |
| Additional CSS (Customizer) | Into the theme's SCSS; then empty it |
| Widget areas `footer-*` | One Global Content post per footer column (`footer-left`, …), the content from `widget_block` |
| Widget area `topbar-main` | Global Content in the header part, or the `top` menu |
| Menu locations `primary`, `secondary`, `tertiary` | `primary`, `top`, `footer_left` … `footer_bottom` (assign per language with Polylang) |
| Settings → Keys: Google Tag Manager, Analytics, Meta pixel | Not in JCORE3: a plugin (GTM4WP, Site Kit, the consent plugin) or WPCode snippets from the setup script; ask. Check the GTM container before adding GA4 separately (SKILL.md "ACF options") |
| Settings → Keys: Google Maps key | `acf/settings/google_api_key` in the theme if an ACF map field stays |
| Settings → Security (CSP, HSTS, permissions policy) | JCORE Turva: "Import from JCORE 2" on its CSP and Permissions Policy tabs |
| `jcore_archive_settings_<type>` filters, `archive-dynamic*.twig`, the Vue dynamic archive | `jcore/dynamic-archive` in `archive-<type>.html` (`taxonomies`, `filterTypes`, `search`, `columns`, `orderBy`); query changes through Dynamic Archive's filters |
| `jcore_tease_term` and other tease filters | The theme's `tease-<type>.twig` and Dynamic Archive's filters |
| Post types / taxonomies registered in PHP (child theme, jcore2 blocks) | ACF post types and taxonomies in `acf-json/`, same slugs and rewrite |
| Field groups in PHP (`acf_add_local_field_group`) | `acf-json/`, same names and keys; block-only groups not needed |
| `includes/block-patterns.php`, Pattern Manager | Theme `patterns/` (translatable) |
| Twig views (`views/*.twig`) on Timber 1 | Block templates; Twig only for teases and blocks, on Timber 2 (`jcore-timber2` skill for the API changes) |
| Bootstrap SCSS, utilities, breakpoints | None; jcore-media breakpoints (`media.breakpoint(lg)`) |
| Font Awesome | SVG icons in `assets/images/` as CSS masks (`jcore3` "Icons in CSS") |
| Lightbox script (`jcore_load_gallery_lightbox_script`) | Core image lightbox ("Expand on click") |
| Swiper (`jcore_load_swiper_script`) | A Lohko block with its own slider, only where the plan keeps a slider |
| `jcore2` / `jcore2-child` submodules, `vendor` Timber 1 | Gone: Ydin and Timber 2 from Composer |
| Deploy paths `wp-content/themes/jcore2/` | `jcore3` deploy workflow (theme, `plugins/lohko/`, mu-plugins, `vendor/`) |
