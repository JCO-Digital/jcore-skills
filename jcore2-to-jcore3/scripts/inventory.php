<?php
/**
 * Inventory of a JCORE2 site before it is rebuilt on JCORE3.
 *
 * Run in the old project's WordPress container, from the project root:
 *   jcore run wp eval-file - < ~/.claude/skills/jcore2-to-jcore3/scripts/inventory.php > /tmp/inventory.md
 *
 * Prints Markdown: post types, taxonomies, every block used in content (with
 * the ACF field names of ACF blocks), block styles, classes and colour slugs
 * used in content, shortcodes, Elementor pages, menus, widgets, Customizer
 * settings, ACF options, page templates and plugins. Read-only.
 *
 * Prints IDs and counts, never post content or option values, so the report
 * holds no customer data and can be committed to the new project.
 *
 * @package jcore2-to-jcore3
 */

// A CLI report: plain Markdown to stdout, direct read-only queries.
// phpcs:disable WordPress.DB.DirectDatabaseQuery, WordPress.WP.AlternativeFunctions, WordPress.Security.EscapeOutput.OutputNotEscaped

global $wpdb;

/**
 * Print a Markdown table.
 *
 * @param string[] $head Column titles.
 * @param array[]  $rows Rows.
 */
$jinv_table = static function ( array $head, array $rows ): void {
	if ( ! $rows ) {
		echo "_none_\n\n";
		return;
	}
	echo '| ' . implode( ' | ', $head ) . " |\n";
	echo '|' . str_repeat( '---|', count( $head ) ) . "\n";
	foreach ( $rows as $row ) {
		$cells = array_map(
			static function ( $cell ) {
				return str_replace( array( '|', "\n" ), array( '\\|', ' ' ), (string) $cell );
			},
			$row
		);
		echo '| ' . implode( ' | ', $cells ) . " |\n";
	}
	echo "\n";
};

/**
 * First IDs of a list, for samples.
 *
 * @param int[] $ids IDs.
 * @param int   $max How many.
 */
$jinv_sample = static function ( array $ids, int $max = 6 ): string {
	$ids  = array_values( array_unique( $ids ) );
	$more = count( $ids ) > $max ? ' …' : '';
	return implode( ', ', array_slice( $ids, 0, $max ) ) . $more;
};

$theme = wp_get_theme();
echo "# JCORE2 inventory\n\n";
echo '- Generated: ' . gmdate( 'Y-m-d' ) . "\n";
echo '- WordPress ' . get_bloginfo( 'version' ) . ', PHP ' . PHP_VERSION . "\n";
echo '- Theme: `' . $theme->get_stylesheet() . '` (parent `' . $theme->get_template() . "`)\n";
echo '- Locale: `' . get_locale() . "`\n";
echo '- Permalinks: `' . ( get_option( 'permalink_structure' ) ? get_option( 'permalink_structure' ) : 'plain' ) . "`\n";
echo '- Front page: ' . get_option( 'show_on_front' ) . ' (page_on_front ' . (int) get_option( 'page_on_front' ) . ', page_for_posts ' . (int) get_option( 'page_for_posts' ) . ")\n";
echo '- Table prefix: `' . $wpdb->prefix . "`\n";
if ( function_exists( 'pll_languages_list' ) ) {
	echo '- Polylang languages: ' . implode( ', ', pll_languages_list( array( 'fields' => 'locale' ) ) ) . ' (default ' . pll_default_language( 'locale' ) . ")\n";
} elseif ( $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->term_taxonomy} WHERE taxonomy = 'language'" ) ) {
	echo '- Polylang languages exist in the database, but Polylang is not active here: ' . implode( ', ', $wpdb->get_col( "SELECT t.slug FROM {$wpdb->terms} t JOIN {$wpdb->term_taxonomy} tt USING (term_id) WHERE tt.taxonomy = 'language'" ) ) . "\n";
}
echo "\n";

// ---------------------------------------------------------------------------
echo "## Post types\n\n";
$skip_types = array( 'revision', 'nav_menu_item', 'custom_css', 'customize_changeset', 'oembed_cache', 'user_request', 'wp_global_styles', 'wp_navigation', 'wp_font_family', 'wp_font_face', 'acf-field', 'acf-field-group', 'acf-post-type', 'acf-taxonomy', 'acf-ui-options-page' );
$counts     = $wpdb->get_results( "SELECT post_type, post_status, COUNT(*) AS c FROM {$wpdb->posts} GROUP BY post_type, post_status", ARRAY_A );
$by_type    = array();
foreach ( $counts as $row ) {
	if ( in_array( $row['post_type'], $skip_types, true ) || ( in_array( $row['post_status'], array( 'auto-draft', 'inherit' ), true ) && 'attachment' !== $row['post_type'] ) ) {
		continue;
	}
	$by_type[ $row['post_type'] ][ $row['post_status'] ] = (int) $row['c'];
}
$rows = array();
foreach ( $by_type as $jinv_type => $statuses ) {
	$obj    = get_post_type_object( $jinv_type );
	$rows[] = array(
		'`' . $jinv_type . '`',
		$obj ? $obj->labels->name : '_not registered_',
		implode( ', ', array_map( static fn( $s, $c ) => "$s $c", array_keys( $statuses ), $statuses ) ),
		$obj ? ( $obj->public ? 'public' : 'private' ) : '',
		$obj && $obj->has_archive ? ( true === $obj->has_archive ? 'yes' : '`' . $obj->has_archive . '`' ) : '',
		$obj && ! empty( $obj->rewrite['slug'] ) ? '`' . $obj->rewrite['slug'] . '`' : '',
		$obj ? implode( ', ', get_object_taxonomies( $jinv_type ) ) : '',
	);
}
$jinv_table( array( 'Type', 'Label', 'Posts', 'Visibility', 'Archive', 'Rewrite slug', 'Taxonomies' ), $rows );

// ---------------------------------------------------------------------------
echo "## Taxonomies\n\n";
$rows = array();
foreach ( $wpdb->get_results( "SELECT taxonomy, COUNT(*) AS terms, SUM(count) AS uses FROM {$wpdb->term_taxonomy} GROUP BY taxonomy", ARRAY_A ) as $row ) {
	if ( in_array( $row['taxonomy'], array( 'nav_menu', 'language', 'term_language', 'post_translations', 'term_translations', 'wp_theme', 'wp_template_part_area' ), true ) ) {
		continue;
	}
	$jinv_tax = get_taxonomy( $row['taxonomy'] );
	$rows[]   = array(
		'`' . $row['taxonomy'] . '`',
		$jinv_tax ? $jinv_tax->labels->name : '_not registered_',
		$row['terms'],
		$row['uses'],
		$jinv_tax ? implode( ', ', $jinv_tax->object_type ) : '',
		$jinv_tax && $jinv_tax->hierarchical ? 'yes' : '',
		$jinv_tax && ! empty( $jinv_tax->rewrite['slug'] ) ? '`' . $jinv_tax->rewrite['slug'] . '`' : '',
	);
}
$jinv_table( array( 'Taxonomy', 'Label', 'Terms', 'Uses', 'Post types', 'Hierarchical', 'Rewrite slug' ), $rows );

// ---------------------------------------------------------------------------
// Blocks in content.
// Public post types and reusable blocks; plugin-internal types (logs, cookie notices, snippets) hold no site content.
$content_types = array_values(
	array_filter(
		array_keys( $by_type ),
		static function ( $jinv_type ) {
			$obj = get_post_type_object( $jinv_type );
			return 'wp_block' === $jinv_type || ( $obj && $obj->public && 'attachment' !== $jinv_type );
		}
	)
);
$placeholders  = implode( ',', array_fill( 0, count( $content_types ), '%s' ) );
$jinv_posts    = $wpdb->get_results(
	$wpdb->prepare( "SELECT ID, post_type, post_status, post_content FROM {$wpdb->posts} WHERE post_type IN ($placeholders) AND post_status NOT IN ('trash','auto-draft','inherit')", $content_types ), // phpcs:ignore WordPress.DB.PreparedSQLPlaceholders, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- $placeholders is a list of %s.
	ARRAY_A
);

$blocks      = array(); // Per block name: uses, post IDs, post types, ACF fields, other attributes.
$classic     = array(); // type => ids.
$empty       = array();
$shortcodes  = array();
$class_use   = array();
$style_use   = array();
$colour_use  = array();
$reusable_in = array();

$walk = static function ( array $jinv_list, int $post_id, string $jinv_type ) use ( &$walk, &$blocks, &$class_use, &$style_use, &$colour_use, &$reusable_in ): void {
	foreach ( $jinv_list as $block ) {
		$name = $block['blockName'];
		if ( null === $name ) {
			continue;
		}
		if ( ! isset( $blocks[ $name ] ) ) {
			$blocks[ $name ] = array(
				'count'  => 0,
				'posts'  => array(),
				'types'  => array(),
				'fields' => array(),
				'attrs'  => array(),
			);
		}
		++$blocks[ $name ]['count'];
		$blocks[ $name ]['posts'][]             = $post_id;
		$blocks[ $name ]['types'][ $jinv_type ] = true;
		$attrs                                  = $block['attrs'] ?? array();

		if ( isset( $attrs['data'] ) && is_array( $attrs['data'] ) ) {
			foreach ( array_keys( $attrs['data'] ) as $field ) {
				if ( '_' === $field[0] ) {
					continue;
				}
				// Repeater rows are stored as field_0_sub: keep the pattern, not each row.
				$field                               = preg_replace( '/_\d+_/', '_N_', $field );
				$blocks[ $name ]['fields'][ $field ] = true;
			}
		}
		foreach ( array_keys( $attrs ) as $attr ) {
			if ( 'data' !== $attr ) {
				$blocks[ $name ]['attrs'][ $attr ] = true;
			}
		}
		if ( 'core/block' === $name && ! empty( $attrs['ref'] ) ) {
			$reusable_in[ (int) $attrs['ref'] ][] = $post_id;
		}
		if ( ! empty( $attrs['className'] ) ) {
			foreach ( preg_split( '/\s+/', trim( $attrs['className'] ) ) as $class ) {
				if ( str_starts_with( $class, 'is-style-' ) ) {
					$style_use[ $name . ' ' . substr( $class, 9 ) ][] = $post_id;
				} else {
					$class_use[ $class ][] = $post_id;
				}
			}
		}
		foreach ( array( 'backgroundColor', 'textColor', 'overlayColor', 'gradient', 'borderColor' ) as $key ) {
			if ( ! empty( $attrs[ $key ] ) && is_string( $attrs[ $key ] ) ) {
				$colour_use[ $key . ': ' . $attrs[ $key ] ][] = $post_id;
			}
		}
		if ( ! empty( $block['innerBlocks'] ) ) {
			$walk( $block['innerBlocks'], $post_id, $jinv_type );
		}
	}
};

foreach ( $jinv_posts as $jinv_post ) {
	$content = $jinv_post['post_content'];
	$jinv_id = (int) $jinv_post['ID'];
	if ( '' === trim( $content ) ) {
		$empty[ $jinv_post['post_type'] ][] = $jinv_id;
		continue;
	}
	if ( ! has_blocks( $content ) ) {
		$classic[ $jinv_post['post_type'] ][] = $jinv_id;
	} else {
		$walk( parse_blocks( $content ), $jinv_id, $jinv_post['post_type'] );
	}
	if ( preg_match_all( '/\[([a-zA-Z][\w-]*)[\s\]]/', $content, $m ) ) {
		foreach ( $m[1] as $jinv_tag ) {
			if ( shortcode_exists( $jinv_tag ) || preg_match( '/\[' . preg_quote( $jinv_tag, '/' ) . '[\s\]][^\[]*\[\/' . preg_quote( $jinv_tag, '/' ) . '\]|\[' . preg_quote( $jinv_tag, '/' ) . '\s[^\]]*=/', $content ) ) {
				$shortcodes[ $jinv_tag ][] = $jinv_id;
			}
		}
	}
}

echo "## Blocks in content\n\n";
echo 'Counted in ' . count( $jinv_posts ) . ' posts of the types ' . implode( ', ', $content_types ) . " (all statuses except trash; reusable blocks are `wp_block` posts).\n\n";
uasort( $blocks, static fn( $a, $b ) => $b['count'] <=> $a['count'] );
$groups = array(
	'ACF blocks (`acf/*`): JCORE2 parent and child theme blocks' => static fn( $n ) => str_starts_with( $n, 'acf/' ),
	'Core blocks'         => static fn( $n ) => str_starts_with( $n, 'core/' ),
	'Other plugin blocks' => static fn( $n ) => ! str_starts_with( $n, 'acf/' ) && ! str_starts_with( $n, 'core/' ),
);
foreach ( $groups as $jinv_title => $test ) {
	echo "### $jinv_title\n\n";
	$rows = array();
	foreach ( $blocks as $name => $info ) {
		if ( ! $test( $name ) ) {
			continue;
		}
		$registered = WP_Block_Type_Registry::get_instance()->is_registered( $name ) ? '' : ' (not registered)';
		$detail     = $info['fields'] ? 'fields: ' . implode( ', ', array_keys( $info['fields'] ) ) : ( $info['attrs'] ? 'attrs: ' . implode( ', ', array_keys( $info['attrs'] ) ) : '' );
		$rows[]     = array(
			'`' . $name . '`' . $registered,
			$info['count'],
			count( array_unique( $info['posts'] ) ),
			implode( ', ', array_keys( $info['types'] ) ),
			$jinv_sample( $info['posts'] ),
			$detail,
		);
	}
	$jinv_table( array( 'Block', 'Uses', 'Posts', 'Post types', 'Sample IDs', 'Fields / attributes' ), $rows );
}

echo "### Posts without blocks\n\n";
$rows = array();
foreach ( $classic as $jinv_type => $ids ) {
	$rows[] = array( '`' . $jinv_type . '`', 'classic (no block markup)', count( $ids ), $jinv_sample( $ids ) );
}
foreach ( $empty as $jinv_type => $ids ) {
	$rows[] = array( '`' . $jinv_type . '`', 'empty content', count( $ids ), $jinv_sample( $ids ) );
}
$jinv_table( array( 'Post type', 'Content', 'Posts', 'Sample IDs' ), $rows );

echo "### Reusable blocks (`wp_block`)\n\n";
$rows = array();
foreach ( $wpdb->get_results( "SELECT ID, post_title, post_status FROM {$wpdb->posts} WHERE post_type = 'wp_block' AND post_status NOT IN ('trash','auto-draft')", ARRAY_A ) as $row ) {
	$used   = $reusable_in[ (int) $row['ID'] ] ?? array();
	$rows[] = array( $row['ID'], $row['post_title'], $row['post_status'], count( $used ), $jinv_sample( $used ) );
}
$jinv_table( array( 'ID', 'Title', 'Status', 'Used in posts', 'Sample IDs' ), $rows );

echo "### Block styles used (`is-style-*`)\n\n";
$rows = array();
ksort( $style_use );
foreach ( $style_use as $key => $ids ) {
	list( $block, $style ) = explode( ' ', $key, 2 );
	$rows[]                = array( '`' . $block . '`', '`' . $style . '`', count( $ids ), $jinv_sample( $ids ) );
}
$jinv_table( array( 'Block', 'Style', 'Uses', 'Sample IDs' ), $rows );

echo "### Custom classes in content (Advanced → Additional CSS classes)\n\n";
$rows = array();
uasort( $class_use, static fn( $a, $b ) => count( $b ) <=> count( $a ) );
foreach ( $class_use as $class => $ids ) {
	$rows[] = array( '`' . $class . '`', count( $ids ), $jinv_sample( $ids ) );
}
$jinv_table( array( 'Class', 'Uses', 'Sample IDs' ), $rows );

echo "### Colour and gradient slugs used in content\n\n";
echo "Every slug here must exist in the new theme.json palette (or be converted), or the blocks lose their colour.\n\n";
$rows = array();
ksort( $colour_use );
foreach ( $colour_use as $key => $ids ) {
	list( $attr, $slug ) = explode( ': ', $key, 2 );
	$rows[]              = array( $attr, '`' . $slug . '`', count( $ids ), $jinv_sample( $ids ) );
}
$jinv_table( array( 'Attribute', 'Slug', 'Uses', 'Sample IDs' ), $rows );

echo "### Shortcodes in content\n\n";
$rows = array();
foreach ( $shortcodes as $jinv_tag => $ids ) {
	$rows[] = array( '`[' . $jinv_tag . ']`', shortcode_exists( $jinv_tag ) ? 'registered' : 'not registered', count( $ids ), $jinv_sample( $ids ) );
}
$jinv_table( array( 'Shortcode', 'Here', 'Uses', 'Sample IDs' ), $rows );

echo "### Markup that needs a look\n\n";
$jinv_markup = array(
	'Font Awesome icons (`<i class="fa…">`): JCORE3 has no icon font' => '/<i[^>]+class="[^"]*\\bfa[srlbd]?\\b|\\bfa-[a-z]/',
	'`<iframe>` embeds'                                 => '/<iframe\\b/i',
	'`<script>` in content'                             => '/<script\\b/i',
	'Links to `/wp-content/uploads/` files (PDFs etc.)' => '/href="[^"]*\/wp-content\/uploads\/[^"]+\\.(?!jpe?g|png|gif|webp|svg)[a-z0-9]+"/i',
);
$rows        = array();
foreach ( $jinv_markup as $label => $re ) {
	$ids = array();
	foreach ( $jinv_posts as $jinv_post ) {
		if ( preg_match( $re, $jinv_post['post_content'] ) ) {
			$ids[] = (int) $jinv_post['ID'];
		}
	}
	if ( $ids ) {
		$rows[] = array( $label, count( $ids ), $jinv_sample( $ids ) );
	}
}
$jinv_table( array( 'What', 'Posts', 'Sample IDs' ), $rows );

// ---------------------------------------------------------------------------
echo "## Page builders\n\n";
$elementor = $wpdb->get_col( "SELECT p.ID FROM {$wpdb->posts} p JOIN {$wpdb->postmeta} m ON m.post_id = p.ID AND m.meta_key = '_elementor_edit_mode' AND m.meta_value = 'builder' WHERE p.post_status NOT IN ('trash','auto-draft','inherit')" );
echo '- Elementor (`_elementor_edit_mode = builder`): ' . ( $elementor ? count( $elementor ) . ' posts: ' . $jinv_sample( array_map( 'intval', $elementor ), 20 ) : 'none' ) . "\n\n";

// ---------------------------------------------------------------------------
echo "## Page templates (`_wp_page_template`)\n\n";
$rows = array();
foreach ( $wpdb->get_results( "SELECT m.meta_value AS tpl, COUNT(*) AS c, GROUP_CONCAT(p.ID ORDER BY p.ID) AS ids FROM {$wpdb->postmeta} m JOIN {$wpdb->posts} p ON p.ID = m.post_id WHERE m.meta_key = '_wp_page_template' AND p.post_status NOT IN ('trash','auto-draft','inherit') GROUP BY m.meta_value", ARRAY_A ) as $row ) {
	$rows[] = array( '`' . $row['tpl'] . '`', $row['c'], $jinv_sample( array_map( 'intval', explode( ',', $row['ids'] ) ) ) );
}
$jinv_table( array( 'Template', 'Posts', 'Sample IDs' ), $rows );

// ---------------------------------------------------------------------------
echo "## Menus\n\n";
$locations = get_nav_menu_locations();
$rows      = array();
foreach ( wp_get_nav_menus() as $jinv_menu ) {
	$at     = array_keys( array_filter( $locations, static fn( $jinv_id ) => (int) $jinv_id === (int) $jinv_menu->term_id ) );
	$items  = wp_get_nav_menu_items( $jinv_menu->term_id );
	$depth  = 0;
	$parent = array();
	foreach ( (array) $items as $item ) {
		$parent[ $item->ID ] = (int) $item->menu_item_parent;
	}
	foreach ( array_keys( $parent ) as $item_id ) {
		$d = 0;
		for ( $p = $parent[ $item_id ]; $p && $d < 10; $p = $parent[ $p ] ?? 0 ) {
			++$d;
		}
		$depth = max( $depth, $d + 1 );
	}
	$rows[] = array( $jinv_menu->term_id, $jinv_menu->name, count( (array) $items ), $depth, $at ? '`' . implode( '`, `', $at ) . '`' : '' );
}
$jinv_table( array( 'ID', 'Menu', 'Items', 'Levels', 'Locations' ), $rows );
echo 'Registered locations: `' . implode( '`, `', array_keys( get_registered_nav_menus() ) ) . "`\n\n";
$polylang = get_option( 'polylang' );
if ( ! empty( $polylang['nav_menus'] ) ) {
	echo "Polylang menu locations per language are stored in the `polylang` option (`nav_menus`).\n\n";
}

// ---------------------------------------------------------------------------
echo "## Widgets (footer and sidebars)\n\n";
global $wp_registered_sidebars;
$rows = array();
foreach ( (array) get_option( 'sidebars_widgets', array() ) as $sidebar => $widgets ) {
	if ( 'array_version' === $sidebar || ! is_array( $widgets ) || ! $widgets ) {
		continue;
	}
	$types = array();
	foreach ( $widgets as $widget_id ) {
		$base = preg_replace( '/-\d+$/', '', $widget_id );
		if ( 'block' === $base ) {
			$num        = (int) substr( $widget_id, 6 );
			$opt        = get_option( 'widget_block', array() );
			$jinv_names = array_filter( array_column( parse_blocks( $opt[ $num ]['content'] ?? '' ), 'blockName' ) );
			$base      .= ' (' . implode( ', ', $jinv_names ) . ')';
		}
		$types[] = $base;
	}
	$label  = $wp_registered_sidebars[ $sidebar ]['name'] ?? '';
	$rows[] = array( '`' . $sidebar . '`', $label, count( $widgets ), implode( ', ', $types ) );
}
$jinv_table( array( 'Sidebar', 'Name', 'Widgets', 'Widget types' ), $rows );

// ---------------------------------------------------------------------------
echo '## Customizer settings (theme mods of `' . $theme->get_stylesheet() . "`)\n\n";
echo "JCORE2 keeps header, footer and colour choices here. Keys only; read values with `wp theme mod get <key>`.\n\n";
$mods = get_theme_mods();
$mods = is_array( $mods ) ? $mods : array();
unset( $mods['nav_menu_locations'], $mods['sidebars_widgets'], $mods[0] );
$rows = array();
foreach ( $mods as $key => $value ) {
	$jinv_type = is_scalar( $value ) ? ( is_bool( $value ) ? 'bool' : gettype( $value ) ) : gettype( $value );
	$rows[]    = array( '`' . $key . '`', $jinv_type, '' === $value || null === $value || false === $value ? 'empty' : 'set' );
}
$jinv_table( array( 'Theme mod', 'Type', 'Value' ), $rows );
$css = wp_get_custom_css_post();
echo '- Additional CSS (Customizer): ' . ( $css && trim( $css->post_content ) ? strlen( $css->post_content ) . ' characters, post ' . $css->ID : 'none' ) . "\n\n";

// ---------------------------------------------------------------------------
echo "## ACF options (JCORE2 settings pages)\n\n";
echo "Keys of options saved through ACF options pages (`options_*`), e.g. JCORE2's tracking keys. Values are not printed.\n\n";
$rows  = array();
$other = array();
foreach ( $wpdb->get_results( "SELECT option_name, CHAR_LENGTH(option_value) AS len FROM {$wpdb->options} WHERE option_name LIKE 'options\\_%' ORDER BY option_name", ARRAY_A ) as $row ) {
	$key = substr( $row['option_name'], 8 );
	// JCORE2's own settings are jcore_*; the rest are mostly its security pages' CSP and permissions rows.
	if ( str_starts_with( $key, 'jcore_' ) ) {
		$rows[] = array( '`' . $key . '`', $row['len'] > 0 ? 'set' : 'empty' );
	} else {
		$other[ preg_replace( '/_.*$/', '', $key ) ] = true;
	}
}
$jinv_table( array( 'Option', 'Value' ), $rows );
if ( $other ) {
	echo '- Other `options_*` groups (JCORE2 security pages: CSP and permissions policy rows, or other options pages): `' . implode( '`, `', array_keys( $other ) ) . "`\n\n";
}

// ---------------------------------------------------------------------------
echo "## ACF field groups\n\n";
$rows = array();
if ( function_exists( 'acf_get_field_groups' ) ) {
	foreach ( acf_get_field_groups() as $group ) {
		$where = array();
		foreach ( (array) $group['location'] as $and ) {
			$where[] = implode( ' & ', array_map( static fn( $r ) => $r['param'] . $r['operator'] . $r['value'], $and ) );
		}
		$fields = acf_get_fields( $group );
		$source = ! empty( $group['local_file'] ) ? 'json' : ( ! empty( $group['local'] ) ? $group['local'] : 'db' );
		$rows[] = array( $group['title'], '`' . $group['key'] . '`', $source, implode( ' or ', $where ), implode( ', ', array_column( (array) $fields, 'name' ) ) );
	}
}
$jinv_table( array( 'Group', 'Key', 'Source', 'Location', 'Fields' ), $rows );

// ---------------------------------------------------------------------------
echo "## Plugins\n\n";
if ( ! function_exists( 'get_plugins' ) ) {
	require_once ABSPATH . 'wp-admin/includes/plugin.php';
}
$rows = array();
foreach ( get_plugins() as $file => $data ) {
	$rows[] = array( '`' . dirname( $file ) . '`', $data['Name'], $data['Version'], is_plugin_active( $file ) ? 'active' : 'inactive' );
}
foreach ( get_mu_plugins() as $file => $data ) {
	$rows[] = array( '`' . $file . '`', $data['Name'], $data['Version'], 'must-use' );
}
$jinv_table( array( 'Folder', 'Name', 'Version', 'Status' ), $rows );
echo "Plugins installed only on the server (jcore.toml `pluginInstall = \"remote\"`) are missing here unless they were pulled.\n";
