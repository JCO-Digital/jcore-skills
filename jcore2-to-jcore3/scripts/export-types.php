<?php
/**
 * Export post types, taxonomies and field groups from a running JCORE2 site,
 * for import-types.php on the new site.
 *
 * Run in the OLD project's container, naming what to export:
 *   jcore run wp eval-file - auto contacts autotyypit automallit < export-types.php > ../<project>-new/.jcore/types.json
 *
 * Without names it lists the candidates (custom post types and taxonomies not
 * built into WordPress) and exports nothing. Field groups are exported when
 * their location rules point at one of the named post types or taxonomies (or
 * all taxonomies), whatever registered them (PHP, JSON, database); groups that
 * only served ACF blocks are left out. Read-only.
 *
 * Post types and taxonomies are exported as registered, so slugs, rewrite
 * slugs, archives, hierarchy and supports stay the same. show_in_rest is
 * always on: the content conversion reads and saves through REST.
 *
 * @package jcore2-to-jcore3
 */

// phpcs:disable WordPress.Security.EscapeOutput.OutputNotEscaped -- CLI output.

$jcore_names = array_values( array_filter( (array) ( $args ?? array() ) ) );

if ( ! $jcore_names ) {
	WP_CLI::log( 'Name the post types and taxonomies to export. Candidates:' );
	foreach ( get_post_types( array( '_builtin' => false ), 'objects' ) as $jcore_type ) {
		WP_CLI::log( sprintf( '  post type  %-24s %s', $jcore_type->name, $jcore_type->label ) );
	}
	foreach ( get_taxonomies( array( '_builtin' => false ), 'objects' ) as $jcore_tax ) {
		WP_CLI::log( sprintf( '  taxonomy   %-24s %s (%s)', $jcore_tax->name, $jcore_tax->label, implode( ', ', $jcore_tax->object_type ) ) );
	}
	return;
}

/**
 * Labels as a plain array without empty values.
 *
 * @param object $labels Labels object.
 */
$jcore_labels = static function ( $labels ): array {
	return array_filter( (array) $labels, 'is_string' );
};

$jcore_out = array(
	'post_types'   => array(),
	'taxonomies'   => array(),
	'field_groups' => array(),
);

foreach ( $jcore_names as $jcore_name ) {
	$jcore_type = get_post_type_object( $jcore_name );
	if ( $jcore_type ) {
		$jcore_rewrite             = $jcore_type->rewrite;
		$jcore_out['post_types'][] = array(
			// Keys as in Custom Post Type UI's export, which ACF imports (import_cptui_post_type).
			'name'                => $jcore_type->name,
			'label'               => $jcore_type->label,
			'singular_label'      => $jcore_type->labels->singular_name,
			'labels'              => $jcore_labels( $jcore_type->labels ),
			'description'         => $jcore_type->description,
			'public'              => (bool) $jcore_type->public,
			'hierarchical'        => (bool) $jcore_type->hierarchical,
			'exclude_from_search' => (bool) $jcore_type->exclude_from_search,
			'publicly_queryable'  => (bool) $jcore_type->publicly_queryable,
			'show_ui'             => (bool) $jcore_type->show_ui,
			'show_in_menu'        => (bool) $jcore_type->show_in_menu,
			'show_in_nav_menus'   => (bool) $jcore_type->show_in_nav_menus,
			'show_in_admin_bar'   => (bool) $jcore_type->show_in_admin_bar,
			'show_in_rest'        => true,
			'rest_base'           => is_string( $jcore_type->rest_base ) ? $jcore_type->rest_base : '',
			'menu_position'       => $jcore_type->menu_position ?? '',
			'menu_icon'           => is_string( $jcore_type->menu_icon ) ? $jcore_type->menu_icon : '',
			'supports'            => array_keys( get_all_post_type_supports( $jcore_type->name ) ),
			'taxonomies'          => array_values( array_intersect( get_object_taxonomies( $jcore_type->name ), $jcore_names ) ),
			'has_archive'         => (bool) $jcore_type->has_archive,
			'has_archive_string'  => is_string( $jcore_type->has_archive ) ? $jcore_type->has_archive : '',
			'rewrite'             => (bool) $jcore_rewrite,
			'rewrite_slug'        => is_array( $jcore_rewrite ) && $jcore_rewrite['slug'] !== $jcore_type->name ? $jcore_rewrite['slug'] : '',
			'rewrite_withfront'   => is_array( $jcore_rewrite ) ? (bool) $jcore_rewrite['with_front'] : true,
			'query_var'           => (bool) $jcore_type->query_var,
			'can_export'          => (bool) $jcore_type->can_export,
			'delete_with_user'    => (bool) $jcore_type->delete_with_user,
			'capability_type'     => is_array( $jcore_type->capability_type ) ? implode( ',', $jcore_type->capability_type ) : $jcore_type->capability_type,
		);
		continue;
	}
	$jcore_tax = get_taxonomy( $jcore_name );
	if ( $jcore_tax ) {
		$jcore_rewrite             = $jcore_tax->rewrite;
		$jcore_out['taxonomies'][] = array(
			'name'                 => $jcore_tax->name,
			'label'                => $jcore_tax->label,
			'singular_label'       => $jcore_tax->labels->singular_name,
			'labels'               => $jcore_labels( $jcore_tax->labels ),
			'object_type'          => array_values( $jcore_tax->object_type ),
			'description'          => $jcore_tax->description,
			'public'               => (bool) $jcore_tax->public,
			'publicly_queryable'   => (bool) $jcore_tax->publicly_queryable,
			'hierarchical'         => (bool) $jcore_tax->hierarchical,
			'show_ui'              => (bool) $jcore_tax->show_ui,
			'show_in_menu'         => (bool) $jcore_tax->show_in_menu,
			'show_in_nav_menus'    => (bool) $jcore_tax->show_in_nav_menus,
			'show_admin_column'    => (bool) $jcore_tax->show_admin_column,
			'show_in_quick_edit'   => (bool) $jcore_tax->show_in_quick_edit,
			'show_tagcloud'        => (bool) $jcore_tax->show_tagcloud,
			'show_in_rest'         => true,
			'rest_base'            => is_string( $jcore_tax->rest_base ) ? $jcore_tax->rest_base : '',
			'rewrite'              => (bool) $jcore_rewrite,
			'rewrite_slug'         => is_array( $jcore_rewrite ) && $jcore_rewrite['slug'] !== $jcore_tax->name ? $jcore_rewrite['slug'] : '',
			'rewrite_withfront'    => is_array( $jcore_rewrite ) ? (bool) $jcore_rewrite['with_front'] : true,
			'rewrite_hierarchical' => is_array( $jcore_rewrite ) && ! empty( $jcore_rewrite['hierarchical'] ),
			'query_var'            => (bool) $jcore_tax->query_var,
			'sort'                 => (bool) ( $jcore_tax->sort ?? false ),
		);
		continue;
	}
	WP_CLI::warning( "$jcore_name is neither a registered post type nor a taxonomy here: skipped." );
}

// Field groups whose rules point at what is exported.
if ( function_exists( 'acf_get_field_groups' ) ) {
	foreach ( acf_get_field_groups() as $jcore_group ) {
		$jcore_match = false;
		foreach ( (array) $jcore_group['location'] as $jcore_and ) {
			foreach ( $jcore_and as $jcore_rule ) {
				if ( in_array( $jcore_rule['param'], array( 'post_type', 'taxonomy' ), true ) && '==' === $jcore_rule['operator']
					&& ( in_array( $jcore_rule['value'], $jcore_names, true ) || 'all' === $jcore_rule['value'] ) ) {
					$jcore_match = true;
				}
			}
		}
		if ( ! $jcore_match ) {
			continue;
		}
		$jcore_group['fields'] = acf_get_fields( $jcore_group['key'] );
		$jcore_strip           = static function ( array $item ) use ( &$jcore_strip ): array {
			unset( $item['ID'], $item['id'], $item['local'], $item['local_file'], $item['_valid'], $item['parent'], $item['prefix'], $item['value'], $item['class'], $item['_name'] );
			if ( ! empty( $item['sub_fields'] ) ) {
				$item['sub_fields'] = array_map( $jcore_strip, $item['sub_fields'] );
			}
			return $item;
		};
		$jcore_group['fields'] = array_map( $jcore_strip, (array) $jcore_group['fields'] );
		unset( $jcore_group['ID'], $jcore_group['local'], $jcore_group['local_file'], $jcore_group['_valid'] );
		$jcore_out['field_groups'][] = $jcore_group;
	}
}

// To stderr: stdout is the JSON.
fwrite( STDERR, sprintf( "Exporting %d post types, %d taxonomies, %d field groups.\n", count( $jcore_out['post_types'] ), count( $jcore_out['taxonomies'] ), count( $jcore_out['field_groups'] ) ) ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fwrite
echo wp_json_encode( $jcore_out, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
