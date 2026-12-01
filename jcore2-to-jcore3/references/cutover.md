# Cutover

Going live replaces a working production site, so **every step here that
reads from or writes to a server needs the user's go-ahead**, and the order is
agreed with them (and the customer) first. Production is read-only until the
moment of the switch.

## Where the new site goes

Ask which; it decides the steps:

- **A new server** (the usual case): the new project's staging site on a new
  SpinupWP server becomes production, and the live domain moves to it (DNS).
  The old server stays untouched, which makes the rollback simple.
- **The old server**: the new code is deployed over the old site. No DNS
  change, but the rollback needs a full backup of files and database.

## Before the day

- The build is done and approved on staging: every template, block, form and
  language; the style guide; the customer has seen it.
- Dry runs on a **recent** copy of the live database pass: `remaining` and
  `errors` empty (or agreed), warnings read. Transforms committed in
  `bin/jcore2-migrate/`.
- A list of everything done in the admin during the build that isn't in the
  database copy: theme and plugin activation, menu locations, Global Content
  posts (footer, header), Turva import, plugin settings, Yoast settings. Script
  what can be scripted (`bin/jcore2-migrate/setup.sh` with `wp` commands), so
  the day is a run, not a session of clicking.
- Redirects for URLs that change (Redirection plugin, exported/imported as
  JSON or created with WP-CLI).
- The deploy workflow has the production job (`main` → the production
  server), commented in only now (`jcore3` "Deploy workflow").
- DNS: lower the TTL a day before, if the domain moves.
- Agree on the **content freeze** with the customer: from the database copy
  until the switch, nobody edits the live site, or edits made meanwhile are
  redone on the new site afterwards.

## On the day

1. **Freeze** content on the live site.
2. **Copy the live database and media** (read-only on production, with the
   user's OK): `jcore pull db` and `jcore pull media` in the **old** project,
   whose `jcore.toml` points at the live server. Then
   `jcore run wp db export -` there into the new project's
   `.jcore/sql/update.sql` and `jcore pull db` in the new project, as in
   SKILL.md step 3. Copy the uploads over.
3. **Convert** locally: activate the theme and plugins, run the setup script
   (or the list), then the content conversion with `dryRun: false`. Read the
   report.
4. **Check locally** (SKILL.md step 7): the report, the editor, the pages
   against the live site.
5. **Move it to the production server**: database export from local, import on
   the server, `wp search-replace` from the local domain to the live domain
   (`--all-tables`, with `--dry-run` first), uploads with rsync, code by
   merging to `main` (the deploy workflow). On a new server, set the site's
   domain and TLS in SpinupWP.
   `wp-content/languages` isn't in the repo: if the setup script switched the
   site language, install the same language packs on the server
   (`wp language core install fi`, `wp language plugin install --all fi`).
6. **Switch**: DNS to the new server (or, on the old server, this was the
   deploy).
7. **Check live**: front page, each template, a sample of each post type,
   forms (mail arrives), search, 404, archives and filters, every language,
   the sitemap, `robots.txt` and Settings → Reading (staging sites often have
   "Discourage search engines" on: turn it off), analytics and the cookie
   consent, the security headers (Turva), page cache purged.
8. Submit the sitemap in Search Console; watch 404s in Redirection for a few
   days and add redirects.

## After

- The old project's `jcore.toml` still points at the live domain's old server:
  update or archive the old repository, so nobody pulls into or deploys to the
  wrong place. If the old repo also deploys sites that stay on JCORE2 (a
  branch per site, e.g. a second country's site), don't archive it: remove
  only the converted site's deploy job and its `jcore.toml` settings, and say
  in its readme where the converted site lives now.
- Keep the old server for a few weeks for a rollback, then ask about
  decommissioning it.
- Remove what the conversion needed: WP Bootstrap Blocks and other dropped
  plugins (deactivate, then delete), JCORE2's `options_*` settings if Turva has
  imported them, leftover field groups of converted ACF blocks.
- Update the technical plan with what was built and what's left.

## Rollback

- New server: point DNS back to the old server. Content created on the new
  site after the switch is not on the old one; tell the customer.
- Old server: restore the backup of files and database taken before step 5.
