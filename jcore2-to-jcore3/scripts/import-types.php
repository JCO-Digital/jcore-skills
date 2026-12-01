<?php
/**
 * Import post types, taxonomies and field groups exported by export-types.php
 * into ACF on the new site. ACF saves them to the theme's acf-json/ (Ydin sets
 * the save paths), with the same slugs, rewrite settings and field keys.
 *
 * Run in the NEW project's container (the file must be inside the project):
 *   jcore run wp eval-file - /project/.jcore/types.json < import-types.php
 *
 * Running it again updates the existing ACF items instead of adding copies.
 * Check the acf-json diff afterwards.
 *
 * @package jcore2-to-jcore3
 */

$jcore_file = $args[0] ?? '';
if ( ! $jcore_file || ! is_readable( $jcore_file ) ) {
	WP_CLI::error( 'Pass the path of the JSON from export-types.php, inside the container (/project/…).' );
}
if ( ! function_exists( 'acf_get_internal_post_type_instance' ) ) {
	WP_CLI::error( 'ACF PRO (6.1 or newer) must be active.' );
}
$jcore_data = json_decode( (string) file_get_contents( $jcore_file ), true ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents
if ( ! is_array( $jcore_data ) ) {
	WP_CLI::error( 'Not valid JSON.' );
}

// Labels stay as they are: Ydin gives ACF the theme's text domain, and saving
// with translation on would write translated labels into the JSON.
acf_update_setting( 'l10n', false );
switch_to_locale( 'en_US' );

$jcore_types = acf_get_internal_post_type_instance( 'acf-post-type' );
foreach ( (array) ( $jcore_data['post_types'] ?? array() ) as $jcore_item ) {
	$jcore_result = $jcore_types->import_cptui_post_type( $jcore_item );
	WP_CLI::log( sprintf( 'Post type %s: %s', $jcore_item['name'], ! empty( $jcore_result['ID'] ) ? 'saved' : 'FAILED' ) );
}

$jcore_taxonomies = acf_get_internal_post_type_instance( 'acf-taxonomy' );
foreach ( (array) ( $jcore_data['taxonomies'] ?? array() ) as $jcore_item ) {
	$jcore_result = $jcore_taxonomies->import_cptui_taxonomy( $jcore_item );
	WP_CLI::log( sprintf( 'Taxonomy %s: %s', $jcore_item['name'], ! empty( $jcore_result['ID'] ) ? 'saved' : 'FAILED' ) );
}

foreach ( (array) ( $jcore_data['field_groups'] ?? array() ) as $jcore_group ) {
	$jcore_existing = acf_get_field_group( $jcore_group['key'] );
	if ( $jcore_existing && ! empty( $jcore_existing['ID'] ) ) {
		$jcore_group['ID'] = $jcore_existing['ID'];
	}
	$jcore_result = acf_import_field_group( $jcore_group );
	WP_CLI::log( sprintf( 'Field group %s (%s): %s', $jcore_group['title'], $jcore_group['key'], ! empty( $jcore_result['ID'] ) ? 'saved' : 'FAILED' ) );
}

flush_rewrite_rules( false );
WP_CLI::success( 'Done. Check the theme\'s acf-json/ diff, then flush rewrites again on a normal request if URLs 404.' );
