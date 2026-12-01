<?php
/**
 * Turn the old theme's widget areas into Global Content posts (jcore-maailma).
 *
 * Run in the NEW project's container, after the database copy and the theme
 * switch. Switching themes moves every widget to "Inactive widgets", but
 * WordPress keeps the old theme's areas in its theme mods
 * (theme_mods_<old theme> → sidebars_widgets), which is what this reads.
 *
 *   # List the old areas and their widgets:
 *   jcore run wp eval-file - <old-theme> < widgets-to-global-content.php
 *   # Create or update one Global Content post per mapping area=slug:
 *   jcore run wp eval-file - <old-theme> footer-left=footer-left footer-main=footer-middle < widgets-to-global-content.php
 *
 * Several areas can map to the same slug; their widgets are joined in the
 * order given. Block widgets keep their block markup; text and custom HTML
 * widgets become paragraphs and HTML blocks; other widget types are reported.
 * Running it again updates the posts (by slug) instead of adding copies. The
 * content still has JCORE2 blocks and classes: convert it with the content
 * converter afterwards (REST base jcore-global-content).
 *
 * @package jcore2-to-jcore3
 */

// phpcs:disable WordPress.Security.EscapeOutput.OutputNotEscaped -- CLI output.

$jcore_old = $args[0] ?? '';
if ( ! $jcore_old ) {
	WP_CLI::error( 'Pass the old theme\'s folder name (its stylesheet), e.g. the JCORE2 child theme.' );
}
$jcore_mods  = get_option( 'theme_mods_' . $jcore_old );
$jcore_areas = $jcore_mods['sidebars_widgets']['data'] ?? null;
if ( ! is_array( $jcore_areas ) ) {
	// The old theme may still be active (run before the switch).
	$jcore_areas = get_stylesheet() === $jcore_old ? get_option( 'sidebars_widgets' ) : null;
}
if ( ! is_array( $jcore_areas ) ) {
	WP_CLI::error( "No widget areas saved for the theme $jcore_old (theme_mods_$jcore_old → sidebars_widgets)." );
}
unset( $jcore_areas['array_version'], $jcore_areas['wp_inactive_widgets'] );

/**
 * One widget as block markup, or null if it can't be converted.
 *
 * @param string $widget_id Widget ID, e.g. block-7.
 */
$jcore_widget_markup = static function ( string $widget_id ): ?string {
	if ( ! preg_match( '/^(.+)-(\d+)$/', $widget_id, $m ) ) {
		return null;
	}
	$jcore_instances = get_option( 'widget_' . $m[1], array() );
	$jcore_instance  = $jcore_instances[ (int) $m[2] ] ?? null;
	if ( ! is_array( $jcore_instance ) ) {
		return null;
	}
	switch ( $m[1] ) {
		case 'block':
			return (string) ( $jcore_instance['content'] ?? '' );
		case 'text':
		case 'custom_html':
			$jcore_title = ! empty( $jcore_instance['title'] ) ? serialize_block(
				array(
					'blockName'    => 'core/heading',
					'attrs'        => array( 'level' => 3 ),
					'innerHTML'    => '<h3 class="wp-block-heading">' . esc_html( $jcore_instance['title'] ) . '</h3>',
					'innerContent' => array( '<h3 class="wp-block-heading">' . esc_html( $jcore_instance['title'] ) . '</h3>' ),
					'innerBlocks'  => array(),
				)
			) . "\n\n" : '';
			$jcore_text  = (string) ( $jcore_instance['text'] ?? $jcore_instance['content'] ?? '' );
			if ( 'text' === $m[1] && ! empty( $jcore_instance['filter'] ) ) {
				$jcore_text = wpautop( $jcore_text );
			}
			return $jcore_title . "<!-- wp:html -->\n" . $jcore_text . "\n<!-- /wp:html -->";
	}
	return null;
};

$jcore_map = array();
foreach ( array_slice( $args, 1 ) as $jcore_pair ) {
	if ( ! str_contains( $jcore_pair, '=' ) ) {
		WP_CLI::error( "Mappings are area=slug, got: $jcore_pair" );
	}
	list( $jcore_area, $jcore_slug ) = array_map( 'trim', explode( '=', $jcore_pair, 2 ) );
	$jcore_map[ $jcore_slug ][]      = $jcore_area;
}

if ( ! $jcore_map ) {
	WP_CLI::log( "Widget areas of $jcore_old:" );
	foreach ( $jcore_areas as $jcore_area => $jcore_ids ) {
		$jcore_ids = (array) $jcore_ids;
		$jcore_ok  = array_filter( $jcore_ids, static fn( $id ) => null !== $jcore_widget_markup( $id ) );
		WP_CLI::log( sprintf( '  %-24s %d widgets (%s)%s', $jcore_area, count( $jcore_ids ), implode( ', ', $jcore_ids ), count( $jcore_ok ) < count( $jcore_ids ) ? ' – some not convertible' : '' ) );
	}
	WP_CLI::log( 'Map them: area=slug … (Global Content slugs such as footer-left, footer-middle, footer-right, footer-bottom).' );
	return;
}

if ( ! post_type_exists( 'jcore-global-content' ) ) {
	WP_CLI::error( 'jcore-maailma is not active (no jcore-global-content post type).' );
}

foreach ( $jcore_map as $jcore_slug => $jcore_from ) {
	$jcore_parts = array();
	foreach ( $jcore_from as $jcore_area ) {
		if ( ! isset( $jcore_areas[ $jcore_area ] ) ) {
			WP_CLI::warning( "No widget area $jcore_area." );
			continue;
		}
		foreach ( (array) $jcore_areas[ $jcore_area ] as $jcore_id ) {
			$jcore_markup = $jcore_widget_markup( $jcore_id );
			if ( null === $jcore_markup ) {
				WP_CLI::warning( "$jcore_area: widget $jcore_id is not a block, text or HTML widget; rebuild it by hand." );
				continue;
			}
			$jcore_parts[] = trim( $jcore_markup );
		}
	}
	$jcore_existing = get_posts(
		array(
			'post_type'   => 'jcore-global-content',
			'name'        => $jcore_slug,
			'post_status' => 'any',
			'numberposts' => 1,
		)
	);
	$jcore_post     = array(
		'post_type'    => 'jcore-global-content',
		'post_title'   => $jcore_slug,
		'post_name'    => $jcore_slug,
		'post_status'  => 'publish',
		'post_content' => implode( "\n\n", $jcore_parts ),
	);
	if ( $jcore_existing ) {
		$jcore_post['ID'] = $jcore_existing[0]->ID;
	}
	// wp_insert_post would unslash the content and break JSON in block comments.
	$jcore_result = wp_insert_post( wp_slash( $jcore_post ), true );
	if ( is_wp_error( $jcore_result ) ) {
		WP_CLI::warning( "$jcore_slug: " . $jcore_result->get_error_message() );
		continue;
	}
	WP_CLI::log( sprintf( '%s %s (post %d) from %s', $jcore_existing ? 'Updated' : 'Created', $jcore_slug, $jcore_result, implode( ' + ', $jcore_from ) ) );
}
