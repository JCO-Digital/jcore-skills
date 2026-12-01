<?php
/**
 * Print login cookies for an administrator as JSON, for run-in-editor.cjs.
 *
 * LOCAL SITES ONLY. Run in the new project's container:
 *   jcore run wp eval-file - [user_login] < auth-cookies.php > cookies.json
 *
 * Without a login, the first administrator is used. The cookies are valid for
 * two hours. Treat the file like a password and delete it after the run.
 *
 * @package jcore2-to-jcore3
 */

$jcore_login = $args[0] ?? '';
$jcore_user  = $jcore_login ? get_user_by( 'login', $jcore_login ) : null;
if ( ! $jcore_user ) {
	$jcore_admins = get_users(
		array(
			'role'    => 'administrator',
			'number'  => 1,
			'orderby' => 'ID',
		)
	);
	$jcore_user   = $jcore_admins[0] ?? null;
}
if ( ! $jcore_user || ! user_can( $jcore_user, 'manage_options' ) ) {
	WP_CLI::error( 'No administrator found. Pass a user login, or create one with `jcore create user`.' );
}

$jcore_expires = time() + 2 * HOUR_IN_SECONDS;
$jcore_token   = WP_Session_Tokens::get_instance( $jcore_user->ID )->create( $jcore_expires );
$jcore_cookies = array(
	array(
		'name'  => SECURE_AUTH_COOKIE,
		'value' => wp_generate_auth_cookie( $jcore_user->ID, $jcore_expires, 'secure_auth', $jcore_token ),
	),
	array(
		'name'  => AUTH_COOKIE,
		'value' => wp_generate_auth_cookie( $jcore_user->ID, $jcore_expires, 'auth', $jcore_token ),
	),
	array(
		'name'  => LOGGED_IN_COOKIE,
		'value' => wp_generate_auth_cookie( $jcore_user->ID, $jcore_expires, 'logged_in', $jcore_token ),
	),
);

echo wp_json_encode(
	array(
		'site'    => home_url( '/' ),
		'user'    => $jcore_user->user_login,
		'cookies' => $jcore_cookies,
	)
);
