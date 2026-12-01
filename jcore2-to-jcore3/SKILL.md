---
name: jcore2-to-jcore3
description: Convert a J&Co Digital JCORE2 WordPress site (jcore2 parent theme + child theme, ACF blocks, wp-bootstrap-blocks rows and columns, Customizer colours, footer widgets, Timber) into a JCORE3 site (Ilme theme, jcore/ydin, Lohko, Ruudukko, Dynamic Archive), keeping its content, URLs and data. Covers the inventory of the old site, setting up the new project on a copy of the old database, mapping every JCORE2 feature to JCORE3, a scripted and re-runnable content conversion done in the block editor, and the cutover. Use whenever the user wants to rebuild, migrate, convert, port or upgrade a jcore2 / JCORE2 project to jcore3 / JCORE3 / Ilme, start a "<project>-new" repo for an existing site, or convert old ACF or Bootstrap blocks in content to Lohko or Ruudukko blocks, even if they only say "move this site to the new template".
---

# JCORE2 → JCORE3 conversion

A conversion rebuilds an existing JCORE2 site as a JCORE3 project **on the same
content**: the same posts, media, users, terms, menus and URLs, with a new
theme, new blocks and converted post content. This skill covers what comes
from the old site. **How the new site is built is the `jcore3` skill: read it
too** (technical plan, theme.json tokens, base blocks, templates, footer, post
types, plugins, translations, deploy). Where the two differ, `jcore3` decides
how something is built and this skill decides what has to be carried over.

**What you're converting from.** A JCORE2 project has `jcore.toml` with
`template = "jcore2"`, the parent theme `wp-content/themes/jcore2` (a submodule
on a generation branch such as `fluffycritter`), the site's child theme
(`wp-content/themes/<theme>`, a copy of `jcore2-child`), ACF blocks in
`blocks/class-*.php` with Twig views in `views/blocks/`, Bootstrap SCSS, and
content built from `acf/*` blocks inside `wp-bootstrap-blocks/row` and
`column`. Settings live in the Customizer (`jcore_*` theme mods), in widget
areas (footer, top bar) and in ACF options pages (Settings → Keys, Security).

## The approach

Default to this unless the user decides otherwise:

- **A new repository, `<project>-new`**, made from the JCORE3 template next to
  the old project. The old repo stays as it is and keeps deploying the live
  site, which keeps getting content and fixes until the cutover. Not a
  branch in the old repo: that would mean a second worktree with its own
  `projectName` (the database, `vendor/` and plugins are per folder), copying
  the template by hand instead of `jcore init`, removing the jcore2
  submodules, and a forced merge into `main` at the end. A new repo is
  cleaner.
- **The new site runs on a copy of the old site's database.** Same table
  prefix, same IDs, so media, links, menus, terms, Yoast data and ACF post
  meta all carry over. Only the theme, the plugins and the block markup in
  post content change.
- **Content is converted by a script, never by hand.** Live content changes
  until the cutover, so the conversion is run again on a fresh copy of the live
  database at the end. Anything fixed by hand in converted content is lost on
  that run: fix the transform instead.
- **Keep the slugs that carry data and URLs**: post type and taxonomy slugs,
  rewrite slugs, ACF field names and keys, the permalink structure. Renaming
  any of them is a migration of its own (redirects, meta keys); do it only
  when the user asks.
- **The look**: a new design (Figma) follows `jcore3` as usual. If there is
  none, **the live site is the design**: tokens from the old site (see
  "Design tokens from the old site" below), checked against screenshots of the
  live pages.

Ask the user before: pulling anything from the live server (production is
read-only and needs their OK), creating the GitHub repository, choosing the
staging server, and anything in "Cutover".

## Workflow

### 1. Inventory the old site

Start the old project (`jcore start`; `jcore pull` only with the user's OK,
since it reads production) and run the inventory in its container:

```bash
cd ~/webprojects/<project>
jcore run wp eval-file - < ~/.claude/skills/jcore2-to-jcore3/scripts/inventory.php > /tmp/<project>-inventory.md
```

It prints Markdown, read-only: post types and taxonomies (with rewrite slugs
and archives), **every block used in content with counts, sample IDs and the
ACF field names of each `acf/*` block**, reusable blocks and where they're
used, block styles, classes typed into "Additional CSS classes", colour slugs
used in content, shortcodes, Elementor pages, page templates, menus and
locations, widget areas, Customizer settings, ACF options, field groups and
plugins. It prints IDs and keys, not content or option values.

Commit it in the new project as `docs/jcore2-inventory.md` and plan from it.
Also look at the old theme's code: the child theme's `functions.php` (filters
such as `jcore_archive_settings_<type>`, post types registered in PHP, enqueued
scripts), `blocks/`, `views/` (Twig templates: single, archive, tease, footer,
navigation) and `scss/_variables.scss`. A child theme block with the same
name as a parent block replaces it, so check which one the site uses.

### 2. Plan with the technical plan

Fill in (or read) the project's "tekninen suunnittelu" sheet as `jcore3`
describes, one row per part, and for a conversion add to each row **what the
old site has** and **how its content gets there**:

- every `acf/*` block in the inventory → its JCORE3 target
  (`references/block-map.md`), and whether it needs a new Lohko block;
- every post type, taxonomy, field group, menu location, widget area,
  Customizer setting and options page → where it lives in JCORE3;
- every plugin → keep, replace or drop (WP Bootstrap Blocks, Pattern Manager,
  Elementor and the like go; their content is converted first).

Write the decisions into the new project's `docs/` (the plan, decisions,
what's left), like a normal JCORE3 build. Ask about anything the inventory
shows that the plan doesn't cover.

### 3. Set up the new project on the old database

1. Create the project **from `~/webprojects`**: `jcore init` makes the folder
   in the current directory (not next to it, whatever its help says).
   `-t` and `-b` skip the prompts; the default Ilme branch is the template
   catalog's (`irishcoffee` at the time of writing):
   ```bash
   cd ~/webprojects && jcore init <project>-new -t jcore3 -b irishcoffee < /dev/null
   ```
   What `init` leaves to fix (as in `jcore3` "Plugins"):
   - **Composer fails** when `config.platform.php` is a bare minor version
     (`8.4`): `roave/security-advisories` blocks PHP below the latest patch.
     Set the server's PHP version with a current patch (e.g. `8.4.28`), then
     `make install` and `make build`.
   - **`jcore.toml`**: `init` writes `pluginGit = ['lohko', 'jcore-dynamic-archive',
     'jcore-turva']`; make it `pluginGit = []` and `pluginExclude = ['lohko']`,
     and add `!/wp-content/plugins/lohko/` to `.gitignore` so Lohko is
     committed.
   - **Ruudukko and Maailma aren't installed** (only Lohko, Dynamic Archive
     and Turva are). Get them from their releases:
     `gh release download -R JCO-Digital/jcore-ruudukko -p jcore-ruudukko.zip`
     (unzips to `jcore-ruudukko/`) and `jcore-maailma.zip`, **which has no
     top folder**: `unzip -d wp-content/plugins/jcore-maailma`.
2. `jcore.toml`: `dbPrefix` = the old site's prefix (the inventory prints it),
   `dbExclude` as in the old project, `replace` pairs for the old local domain
   (`//<project>.localhost|//<project>-new.localhost`) and, once it exists, the
   staging domain, and `remoteDomain` = the live domain. jcore's nginx fetches
   missing uploads from `remoteDomain` (public requests only, no SSH), which is
   how the old project shows its media too: JCORE projects usually have no
   media locally, so there is nothing to copy. No `remoteHost` until the new
   staging server exists; never the live server's.
   - jcore-cli renders `.config/nginx/site.conf` only while it still has the
     `{{.RemoteDomain}}` placeholder: `init` fills it in (as `localhost`
     without a `remoteDomain`), and later changes never reach it. Put the
     placeholder back in `proxy_pass` and `jcore restart`.
   - **A bot shield on the live server blocks the media proxy too** (403 for
     every upload, so neither local site shows images). Then the media has to
     come over SSH: `jcore pull media` in the old project (it has the live
     `remoteHost`; ask first, it reads production), then hard-link the
     folders into the new project (`cp -al ../<project>/wp-content/uploads/<year>
     wp-content/uploads/`: instant, no extra disk).
   - `jcore pull media` asks which upload folders to sync whenever stdin is a
     character device, **including `< /dev/null`**, and fails with "EOF"
     without a terminal; with stdin from a pipe or file it syncs everything.
     Take only the year folders: `gravity_forms` holds form attachments
     (customer data) and the plugin folders (`wpallimport`, `mainwp`,
     `elementor`…) aren't needed. In an agent session, answer the prompt
     through a pseudo-terminal: ← selects none, then space on each year,
     Enter. Check afterwards that every attachment's file exists
     (`_wp_attached_file` under `wp-content/uploads`).
3. Copy the old local database in, without touching production:
   ```bash
   mkdir -p ~/webprojects/<project>-new/.jcore/sql
   cd ~/webprojects/<project> && jcore run wp db export - > ../<project>-new/.jcore/sql/update.sql
   cd ../<project>-new && jcore start && jcore pull db   # imports update.sql, sets the prefix, runs the replace pairs
   ```
   Paid plugins the new site keeps (ACF Pro, Gravity Forms, Yoast, Polylang,
   Redirection…): copy them from the old project's `wp-content/plugins` for
   local work. With `pluginInstall = "remote"` the old project only has what
   was pulled: plugins that exist only on the server (Polylang Pro, say) are
   missing locally, and the inventory says so.
4. Activate the new theme and the JCORE3 plugins
   (`jcore run wp theme activate <project>-new`, then `wp plugin activate
   lohko jcore-ruudukko jcore-dynamic-archive jcore-maailma`; folder names
   vary between projects, e.g. `dynamic-archive`). Deactivate the plugins the
   plan drops **only after their content is converted**. The old content now
   shows `acf/*` blocks as "unsupported": that's expected until step 6.
   **Switching themes moves every widget to "Inactive widgets"**; the old
   areas stay in the old theme's mods (`theme_mods_<old theme>` →
   `sidebars_widgets`), which `widgets-to-global-content.php` reads (step 4,
   "Footer").
   **Settle the site language now**, before building and measuring anything
   (step 4, "Site language"): Finnish texts are longer, and a layout matched
   to English labels shifts when the language changes. Put
   `wp language core install fi --activate` and
   `wp language plugin install --all fi` in the project's setup script: the
   language is an option in the database, so every fresh import loses it.
5. **Post types and taxonomies** the old theme registered in PHP are gone now,
   with their URLs. Re-create them right away, before anything else depends on
   them (`export-types.php` / `import-types.php`, step 4), and compare a few
   URLs of each type on the old and the new site.
6. Menus, custom logo, site icon, Yoast settings and Polylang languages are in
   the database already. Assign the menus to the new theme's locations (Ilme
   registers `primary`, `top`, `footer_left`, `footer_middle`, `footer_right`,
   `footer_bottom`; JCORE2 had `primary`, `secondary`, `tertiary`; the old
   assignments are in `theme_mods_<old theme>` → `nav_menu_locations`):
   `jcore run wp menu location assign <menu id> primary`. With Polylang, per
   language (see `jcore3`'s `references/multisite.md`, "Menu locations with
   Polylang").

### 4. Build the site (the `jcore3` skill)

Theme tokens, base blocks and style guide, header and navigation, footer,
templates, post types and archives, all as `jcore3` describes. What's specific
to a conversion:

- **Post types and taxonomies registered in PHP** by the old child theme or by
  a jcore2 parent block (`contacts` and `contact_category` from the Contacts
  block, `faq_item` / `faq_type` from FAQ) are re-created as ACF post types and
  taxonomies in `acf-json/` (`jcore3` `references/post-types.md`) **with the
  same slug, rewrite slug, `has_archive` and hierarchy**, and their **field
  groups with the same field names and keys**, so the post meta in the
  database still matches. Export them from the running old site and import
  them with ACF's own importer:
  ```bash
  cd ~/webprojects/<project>
  jcore run wp eval-file - < ~/.claude/skills/jcore2-to-jcore3/scripts/export-types.php        # lists the candidates
  jcore run wp eval-file - <type> <taxonomy> … < ~/.claude/skills/jcore2-to-jcore3/scripts/export-types.php > ../<project>-new/.jcore/types.json
  cd ../<project>-new
  jcore run wp eval-file - /project/.jcore/types.json < ~/.claude/skills/jcore2-to-jcore3/scripts/import-types.php
  jcore run wp rewrite flush
  ```
  The export takes the field groups whose location points at the named types
  or at all taxonomies, wherever they were registered (PHP, JSON, database),
  and leaves out groups that only served ACF blocks: those blocks are
  converted. `show_in_rest` is always on: the content conversion reads and
  saves through REST. Terms of a taxonomy that the old site no longer
  registered (the inventory shows it as "not registered") are left alone;
  ask whether they still matter.
- **Archives**: every JCORE2 archive (`archive-dynamic*.twig`, the
  `jcore_archive_settings_<type>` filters in `functions.php`) becomes a
  `jcore/dynamic-archive` in `archive-<type>.html`: `taxonomy` → `taxonomies`
  and `filterTypes`, `columns`, `show_search` → `search`, `sort_by` →
  `orderBy`. The card's fields (`fields`) go into the theme's
  `tease-<type>.twig`.
  - **The text above an old archive is a page's content**: JCORE2 printed
    the page at the archive's address (the posts page above the news, a page
    with the post type's archive slug above its archive). Copy it into a
    Global Content post in the setup script (`news-intro`, `<type>-intro`)
    and place it in the template; the page itself can't be reached any more
    (the archive's address wins).
  - **Measure the rendered archive, not the Twig.** JCORE2's dynamic archive
    was a Vue app with its own card markup (`dynamic-archive/src/components/
    ArticleItem.vue` in the child theme); what the site shows can differ from
    `tease-<type>.twig` (classes in SCSS that never apply, other link texts).
  - Dynamic Archive covers the usual JCORE2 filters with theme overrides in
    `views/dynamic-archive/` and its `jcore_dynamic_archive_taxonomies_filter`
    (labels): brand logos as a hierarchical taxonomy's parent radio buttons
    (add `data-term-slug` to `filters/filter-radio.twig` and draw the logos in
    CSS), a dropdown's placeholder instead of "Select"
    (`partials/filter-content.twig`), the child dropdown shown before a
    parent is chosen (`partials/filters.twig`). Term order: the old site may
    sort by a custom field; CSS `order` on the buttons is enough for a few.
- **Pages**: a JCORE2 page template printed no title (jcore2's `page.twig`);
  heroes were content (a cover or group at the top of the post). The page
  template is then header, content, footer: no hero part, or every page gets
  its title twice.
- **Widths**: JCORE2's content container pads its children 16px, so the text
  column is `$container-narrow-cols` of the container minus 32px (e.g.
  880 → 848px for `contentSize`), and lists sit 16px inside `wideSize`.
  Whether Bootstrap rows are as wide as the container or only with the class
  `content-wide` differs per child theme: measure a row with and without the
  class and set the converter's `rowAlign` (and map `content-wide` to
  `{ align: 'wide' }`).
- **Old defaults to carry into transforms**: JCORE2's accordion opened its
  first item (`firstOpen` on Lohko's accordion); jump-link buttons
  (`btn-anchor`) had a down arrow (a button block style).
- **Single templates**: the old `single-<type>.twig` shows which fields and
  related content the single page has; rebuild it as `single-<type>.html` with
  block bindings or a Lohko block for the fields (a group of label/value pairs
  is a Lohko block reading the ACF group: `lohko/car-header` in one project).
  A reusable block that the old
  site placed on (nearly) every post of a type (the inventory's "Used in
  posts") belongs in that type's template, as a Global Content post or a
  pattern, and is removed from the posts by the conversion.
- **`main` keeps its side padding.** Ilme's templates put content in a
  full-width group with WordPress's root padding (`has-global-padding`);
  resetting that group's `padding` to 0 leaves full-width children pulling
  out by the root padding, so bands and cards run off the screen on phones.
  Reset only `padding-block`, and use `main.<class>` selectors (a plain
  class loses to `main.site-main`).
- **Site language**: JCORE2 sites often ran with `en_US` and Finnish
  content, so the front end showed English UI strings ("Read more", "Read
  also", the Vue archive's "Enter search-term", labels hard-coded in the
  child theme). Ask in step 3 whether to switch to Finnish (the answer is
  usually yes), and don't copy those English texts: write them in English in
  code, translated, as `jcore3`'s "Translations" says. Ilme and the project's
  Lohko copy may not have the helper scripts `jcore3` names
  (`bin/make-pot-extra.mjs`, `bin/make-pot-twig.mjs`); `scripts/pot-extra.mjs`
  does the same for both (Twig `__()`/`_x()`/`_n()` and ACF JSON labels, as
  a .pot for `wp i18n make-pot --merge`). Copy it and
  `scripts/make-translations.sh` to the project's `bin/`; the latter, per
  package, runs it, make-pot with `--merge`, `update-po`, `make-mo` and
  `make-php`, and for Lohko
  `make-json --use-map` with a map from `src/<block>/*.js` to
  `build/<block>/index.js` (`view.js` to `view.js`; `src/shared/*` to every
  bundle that imports it): the .po refers to `src/`, WordPress loads `build/`,
  and the JSON file name is the md5 of the built script's path. Run WP-CLI as
  the `jcore` user and keep the .pot in UTF-8 (WP-CLI, not Lohko's
  `make-pot` script). Texts that can't be translated where they are:
  - Block attributes in templates (Dynamic Archive's `searchLabel`) and
    plugin defaults that the plugin doesn't translate (its "Free text
    search"): leave the attribute out and print a translated default from the
    theme's override of the block's Twig.
  - ACF field labels that the old site wrote in Finnish stay Finnish in the
    .pot; leave those untranslated rather than rewriting the field groups.
  - Then scan the pages for leftover English (text, `aria-label`,
    `placeholder`) and measure the layouts again with the Finnish texts.
- **Header and navigation**: JCORE2's `views/navigation/*` and the Customizer's
  `jcore_navigation_*` settings (colours, top bar, third level, scroll) become
  Lohko's nav header and navigation, styled in `partials/_navigation.scss`.
  The top bar widget (`topbar-main`) is a Global Content post in the header
  part, or the `top` menu; a top bar that is only a coloured strip (an empty
  widget) is a border on the nav header.
  - **Read the old navigation templates whole.** JCORE2 child themes often
    hard-code content there: a contacts popup, phone numbers, a second menu
    in the dropdown. Content becomes a Global Content post, and a button
    that opens it in the header a small Lohko block using the browser's
    `popover` attribute (no script: Esc and a click outside close it).
  - **Copy the behaviour, not just the look.** Click through the old menu
    on desktop and phone before building: what opens on click or hover, at
    which level, what a parent item's link does (JCORE2 parents often have
    `href="#"`: the whole item opens the submenu), how the phone menu is laid
    out (full-screen? languages where?), what moves or animates (the old
    SCSS has the `@keyframes`). Screenshot each state with Playwright clicks
    and compare the same states on the new site, measuring positions with
    `getBoundingClientRect()`, **at two phone widths** (e.g. 355 and 390):
    old positions are often percentages of a container plus pixels, and one
    width can't tell them apart. Check every level open on the phone too; a
    full-screen menu (`position: fixed; inset: 0`) is a fixed-height flex
    column, so its rows need `flex-shrink: 0` or open submenus overlap the
    items below them. Copy the old icons exactly (the hamburger and close
    icons are often inline SVGs in `views/navigation/mobile.twig`).
  - **Mega menus**: a JCORE2 mega menu (`desktop-megamenu.twig`: a
    full-width panel, the second level in a column, the third beside it) can
    be Lohko's navigation styled as a panel in the theme: the level-1 list
    `position: absolute` against the header (the navigation and the level-0
    items `position: static`). Lohko's desktop menu wraps and centres its rows
    (`flex-wrap: wrap; align-content: center`), so set `nowrap` and
    `stretch` for items as tall as the bar, and its links are `nowrap`, so
    long third-level names need `white-space: normal`. What Lohko's
    navigation lacks goes into the project's Lohko copy: click toggles on
    the second level, a click on a parent item opening its submenu rather
    than following the link, headings grouping the third level (menu items
    with a heading class, shown as logos by the theme), a link to the
    category at the top of its panel, a second menu inside every panel.
  - **Icons**: JCORE2 sites use Font Awesome (often Pro, J&Co's licence, a
    subset in the child theme's `dist/fontawesome/`); JCORE3 has none, and
    look-alikes from another icon set are noticed (chevrons especially).
    `scripts/fa-to-svg.py` writes the old glyphs as SVG files for masks in
    `assets/images/`; editor-set icon classes on menu items (`taxi`, `rv`)
    are listed in the old `bin/fontawesome-icons.json` or the menu items'
    classes.
  - Match the old site's mobile breakpoint (JCORE2's `$mobile-menu-bp`,
    often `xl`); Lohko switches at `lg`.
  - **WordPress guesses menu locations on the theme switch** (it put an old
    `secondary` menu into `footer_left`). Set all locations explicitly in the
    setup script, replacing the theme mod rather than merging into it.
  - Older Ilme branches place the header and footer parts with
    `"tagName":"header"` / `"footer"` in every template: change them to
    `"div"` (`jcore3` `references/footer.md`).
- **Footer**: each JCORE2 footer widget area (`footer-*` in the inventory's
  widget table) becomes one Global Content post per footer column (`jcore3`
  `references/footer.md`). The script lists the old areas, then creates or
  updates one post per `area=slug` (several areas can go into one post):
  ```bash
  jcore run wp eval-file - <old theme> < ~/.claude/skills/jcore2-to-jcore3/scripts/widgets-to-global-content.php
  jcore run wp eval-file - <old theme> footer-left=footer-left footer-main=footer-middle footer-info=footer-bottom … < …/widgets-to-global-content.php
  ```
  Four content columns need the footer's `columns` setting (`references/footer.md`
  in `jcore3`). A logo row above the columns with something next to the logo
  (a brochure button) is a second change in the project's Lohko copy: a
  `logoRow` setting that renders the logo and a `footer-top` Global Content
  post in a row of their own; map that widget area to `footer-top`. Then
  convert the posts with the rest of the content (REST base
  `jcore-global-content`). The Customizer's `jcore_footer_*` colours go into
  the footer part.
  - Social icons the old footer took from Yoast (`wpseo_social`:
    `facebook_site`, `other_social_urls`) become `core/social-links` in the
    bottom Global Content post. **Ydin hides `core/social-links`**; allow it
    with the `jcore_restricted_blocks` filter in `includes/gutenberg.php`
    (and tell the user: `jcore3` asks before a hidden block is used).
  - **Lists in the footer**: Ilme's `blocks/_lists.scss` draws round
    bullets with an absolutely positioned `li::before` on
    `ul.wp-block-list:not(.wp-block-rss, .arrow-list)` and forces the items'
    padding with `!important`, and it loads after the partials. Footer
    chevrons need that selector's specificity plus `position: static`,
    `border-radius: 0` and `padding-left: 0 !important`.
  - Social icons: WordPress's social icons are other shapes than the old
    Font Awesome ones (`facebook-f`, not the round logo); mask the old glyphs
    over the links (`fa-to-svg.py` on `fa-brands-400`) and check the icon
    and circle colours against the old site.
  - **Shortcodes in Global Content** (`[cookie_settings]` from a cookie
    plugin) print as text: Maailma renders the posts without the
    `the_content` filters. Add `do_shortcode` on `render_block_core/shortcode`
    in the theme.
  - Content that the setup creates (a footer row, a popup) is generated as
    block markup in the editor (`wp.blocks.serialize( wp.blocks.createBlock(…) )`
    with `run-in-editor.cjs`), saved in `bin/jcore2-migrate/`, and written by
    the setup script, so it is valid and comes back on every run.
- **Old JavaScript features** (sliders, filters, hotspot images, Vue apps in
  the child theme's `js/` or `dynamic-archive/`): each is a Lohko block now;
  agree on each in the plan. Don't port Bootstrap's JS.
- **ACF options**: Settings → Keys (`jcore_keys_google_tag_manager`,
  `_google_analytics`, `_meta_pixel`) printed tracking code from the theme;
  JCORE3 doesn't. Ask where they go (GTM4WP, Site Kit, the cookie consent
  plugin, WPCode). For WPCode, create the snippets in the setup script
  (`new WPCode_Snippet( [ 'title', 'code', 'code_type' => 'html',
  'location' => 'site_wide_header' | 'site_wide_body', 'auto_insert' => 1,
  'active' => true ] )->save()`, reusing a snippet of the same title), with
  the ID read from `options_jcore_keys_google_tag_manager`, so the ID stays
  data. **Before porting a GA4 ID next to GTM**, look for it in the public
  container (`https://www.googletagmanager.com/gtm.js?id=GTM-…`): a Google
  tag (`__googtag`) for the same ID with `send_page_view` means the old site
  counted page views twice; keep GTM alone and tell the user, since their
  numbers change. Snippets the old site already had in WPCode come with the
  database. Settings → Security (CSP, permissions policy) goes to
  **JCORE Turva**, which detects JCORE2's settings and imports them ("Import
  from JCORE 2" on its CSP and Permissions Policy tabs).

#### Design tokens from the old site

When there is no new design:

- **Colours**: the Customizer's `jcore_color_<slug>` theme mods are the
  site's palette (`wp theme mod get jcore_color_primary`), plus colours
  hard-coded in the child theme's SCSS. **JCORE2's slugs are fixed Bootstrap
  names whose values were changed per site**, so a slug says nothing about the
  colour (a site's `dark` can be white, `success` its brand red). Name the new
  palette by role (`jcore3` `references/theme-json.md`) from the values, and
  map the old slugs to the new ones **by value** for the content conversion.
- **Fonts**: the child theme's `scss/fonts.scss` / `assets/fonts/` (self-hosted
  woff2) or its Google Fonts enqueue; `$font-family-*` and `$headings-*` in
  `scss/_variables.scss`. Copy the files to `assets/fonts/` (variable fonts
  preferred, as `jcore3` says).
- **Sizes and widths**: `$h1-font-size` … in `_variables.scss` (often computed
  from `$headings-font-size`; compute the px values), `$container-max-widths`
  for `wideSize`, and the live site's measured values. Bootstrap's
  breakpoints (576/768/992/1200/1400) differ from jcore-media's
  (360/768/992/1200/1536); use jcore-media's.
  - `wideSize` is the old container's max width (`$container-max-widths`,
    e.g. 1320px), so the logo, the header and the footer start where they
    did; `contentSize` is the width of the text column on a normal page
    (often 8 of 12 columns, e.g. 880px). Old footers and panels laid out as
    Bootstrap columns are equal columns of that width with padding inside
    (`grid-template-columns: repeat(4, minmax(0, 1fr))`), not columns sized
    by their content: compare the column x positions.
  - **Mobile sizes are on the live site**: JCORE2 headings shrink with
    Bootstrap's RFS below 1200px, so measure H1–H3 at 390 wide and use those as
    the fluid `min`. RFS reaches full size at 1200px; to match it, set
    `settings.typography.fluid` to `390px`–`1200px` instead of `jcore3`'s
    1024px-to-frame-width default, and say so.
  - The classes editors used for spacing and text (`special`, `ingress`,
    `internal`, `herospacer`…) are styled in the old SCSS (`_gutenberg.scss`,
    `_typography.scss`): read their sizes there, including desktop-only
    padding, before choosing block styles and spacer sizes.
- **Measure in a real browser.** JCORE servers often sit behind a bot shield
  that answers curl and headless Playwright with 403 ("Establishing a secure
  connection"); the T3 browser gets through. Read computed styles there
  (`getComputedStyle` on headings, body text, buttons, header, footer) at
  1440 and 390 wide. The old local site runs the same theme on the same
  database, so it works for comparing too, except for media (below).

**When the live site is the design**, read `references/fidelity.md` before
styling the content pages: it has the block-by-block comparison
(`scripts/compare-flow.cjs`) and the causes of differences that come back on
every site (spacer classes, Bootstrap utilities, gutters, group padding,
WYSIWYG paragraphs), and how to build Lohko blocks for the old ACF blocks.
The templates matching doesn't mean the pages do: compare a page of every
kind before calling the build done.

### 5. Write the content transforms

The content conversion (`references/content-conversion.md`) runs in the new
site's block editor, so the markup it writes is exactly what the project's own
blocks save. It already handles everything every JCORE2 site has:

- `wp-bootstrap-blocks/row` + `column` → Ruudukko `jcore/grid` + `jcore/column`
  (12 Bootstrap columns reduced to the smallest grid: 6/6 → 2 columns, 4/8 →
  3 columns with a span of 2; rows like 5/6 that don't fit Ruudukko's six
  columns are rounded and reported), `container` → group, `button` → buttons;
- `core/columns` + `column` → Ruudukko grid too (widths in % to the same
  grid maths), and `core/verse` → paragraph: Ydin hides those core blocks on
  Ilme, so they would show as unsupported;
- Bootstrap utility classes in className (`mb-4`, `pt-3`, `order-first`,
  `justify-content-between`…) dropped;
- `core/spacer` heights → Ydin's spacer styles (`is-style-sm` … `-xl`);
- colour, gradient and font size slugs remapped, project classes dropped,
  renamed or turned into attributes.

For the project, copy `scripts/transforms.example.js` to
`bin/jcore2-migrate/transforms.js` in the new repo and write one transform per
`acf/*` block in the inventory, the colour map (by value), the class map (every
class in the inventory's class table: drop, rename to a block style, or an
attribute) and the spacer thresholds. Build the Lohko blocks the transforms
need first. Commit the transforms: they are run again at cutover.

### 6. Convert, check, repeat

```bash
cd ~/webprojects/<project>-new
jcore run wp eval-file - < ~/.claude/skills/jcore2-to-jcore3/scripts/auth-cookies.php > /tmp/cookies.json
NODE_PATH=<dir with playwright>/node_modules node ~/.claude/skills/jcore2-to-jcore3/scripts/run-in-editor.cjs \
  --cookies /tmp/cookies.json \
  --script ~/.claude/skills/jcore2-to-jcore3/scripts/convert-content.js \
  --script bin/jcore2-migrate/transforms.js \
  --eval "jcoreMigrate.run({ types: ['pages','posts','blocks', '<cpt rest bases>'], dryRun: true })" \
  --out /tmp/convert-dry.json
```

Read the report (`summary`, `remaining`, `warnings`, `errors`, `chains`), fix
transforms, and run the dry run again until `remaining` lists only what was
agreed to leave (and `errors` is empty). Then run with `dryRun: false`, check
the pages (step 7), and **for the next round re-import the old database**
(step 3) instead of converting converted content. `rm /tmp/cookies.json`
afterwards.

### 7. Check

- `remaining` and `problems` in the report are empty after the real run: no
  `core/missing`, no invalid blocks.
- Open a sample of converted pages of every type in the editor: no "This block
  contains unexpected or invalid content", no "Your site doesn't include
  support for…".
- Compare each page template and a sample of each post type with the live
  site at 1440 and 390 wide (screenshots). Look especially at grids (column
  widths, order on mobile: Bootstrap `order-*` classes are gone), spacing
  (spacers), colours (slug map) and every converted ACF block.
- Every URL in the old sitemap answers on the new site (`/sitemap_index.xml`
  from Yoast on both, or the inventory's post types × slugs); changed URLs get
  redirects (Redirection plugin).
- Forms, search, 404, archives with filters, and the languages, if any.

Say what was checked and what wasn't.

### 8. Cutover

`references/cutover.md`: content freeze, a fresh copy of the live database,
the conversion run, theme and plugin switch, deploy, checks, redirects, and how
to roll back. Every step there that touches the live site or the server needs
the user's go-ahead.

## Gotchas

- **The old local database can change under you.** `jcore pull` in the old
  project (by the user, mid-session) replaces it with today's production
  data, and lists like a car or product stock change daily. Re-run the
  inventory before trusting its counts, take the database copy for the new
  project in one go, and plan the cutover freeze around content that changes
  every day.
- **Plugins that exist only on the server** (`pluginInstall = "remote"`) are
  missing from the local inventory; scripts they load show on the live site
  (a review widget, a chat bot). Compare the live site's page source with the
  inventory's plugin list, and ask.

- **Colour slugs by value, not by name** (see above). The same goes for font
  size slugs (`large`, `lead`), which JCORE2 sites often used with their own
  values.
- **Bootstrap grids**: 12 columns vs Ruudukko's 1–6. `order-*` classes
  (image first on mobile, last on desktop) have no equivalent in a Ruudukko
  grid; the report lists the dropped classes. Rows with gutters off
  (`noGutters`) or vertical alignment lose those settings: check them.
- **Content inside ACF blocks is in the block comment** (`attrs.data`), not in
  post meta. WYSIWYG fields hold HTML (converted to blocks with `h.html()`),
  image fields attachment IDs (`h.image()` needs the media library, loaded
  automatically), repeaters are flat keys (`links_0_link`, `h.rows()`).
- **Reusable blocks** (`wp_block`, "Synced patterns") are converted like posts
  (REST base `blocks`); a block placed on most posts of a type moves into the
  template instead.
- **Classic posts** (no block markup; many older posts) render as they are in
  JCORE3. Convert them (`classic: 'convert'`) only if the user wants to;
  check shortcodes in them first (the inventory lists shortcodes, and those of
  removed plugins print as text).
- **Elementor pages** in the inventory are rebuilt by hand or dropped; ask.
- **JCORE2 cover extension**: `core/cover` with `mobileImageURL` (a separate
  phone image) has no JCORE3 equivalent; the attribute stays but does nothing.
  List those covers for the user.
- **Lohko copies older than v1.0.0** register `jcore/accordions` etc.
  instead of `lohko/…`; transforms use the names registered in the project's
  own Lohko.
- **Polylang**: menu locations, Global Content and strings are per language.
  Converted content keeps its language; check each language's front page.
- **Timber**: JCORE3 runs Timber 2. Twig copied from the old theme (teases,
  partials) needs the Timber 2 changes; the `jcore-timber2` skill's scanner
  (`scan-timber1.sh`) finds them.
- The **`herospacer`/`internal`/`special`-style classes** that editors typed
  into content were styled in the old child theme's SCSS. Each needs a
  decision: a block style, an attribute (font size, colour), or dropped.

## Files

| File | What |
|---|---|
| `scripts/inventory.php` | Inventory of the old site (Markdown), run with `wp eval-file -` |
| `scripts/convert-content.js` | The content converter, loaded into the new site's editor |
| `scripts/transforms.example.js` | Example project transforms: ACF repeater blocks to Lohko, gallery, CTA, maps |
| `scripts/run-in-editor.cjs` | Runs scripts headless in the editor with Playwright, writes the JSON report |
| `scripts/auth-cookies.php` | Login cookies for the runner (local sites only) |
| `scripts/export-types.php`, `scripts/import-types.php` | Post types, taxonomies and their field groups from the old site into ACF on the new one |
| `scripts/widgets-to-global-content.php` | The old theme's widget areas into Global Content posts |
| `scripts/fa-to-svg.py` | The old site's Font Awesome glyphs as SVG files |
| `scripts/pot-extra.mjs` | Twig and ACF JSON strings as a .pot to merge into `wp i18n make-pot` |
| `scripts/make-translations.sh` | The theme's and Lohko's .pot, .po, .mo, .l10n.php and editor JSON in one run (project `bin/`) |
| `references/block-map.md` | JCORE2 blocks, settings and features → JCORE3 targets |
| `references/content-conversion.md` | How the converter works, writing transforms, reading the report |
| `scripts/compare-flow.cjs` | Old and new page side by side, block by block: where they start to differ |
| `scripts/compare-text.cjs` | Every text inside one element (footer, header, card) on both sites: which sit elsewhere |
| `scripts/compare-pixels.cjs` | One link, button or menu item on both sites, pixel by pixel, at rest and on hover |
| `scripts/convert.example.sh` | The whole pipeline in one run (old database, setup, conversion, report), for the project's `bin/jcore2-migrate/` |
| `references/fidelity.md` | Matching the old site: measuring, the causes that repeat, Lohko blocks for old ACF blocks |
| `references/cutover.md` | Going live: freeze, final conversion, deploy, checks, rollback |
