<?php
/**
 * README 21.012 (V3.06, Salem I + Q): WordPress-side safety, in its own file so functions.php (the Astra hookup) stays as it was.
 *
 * 1) The old "CSRF" block in functions.php is gone. It called session_start() on every page and made a token that nothing ever
 *    checked, so it protected nothing, set a PHPSESSID cookie on every visitor and stopped pages from being cached.
 *    Forms now use WordPress's own nonces: uminion_csrf_field() in a form, uminion_csrf_ok() where the form is handled.
 *    The uHub (React + uhub-api) has its own CSRF guard (uhub-api/server/request-guards.ts, README 21.002).
 * 2) Small hardening that does not touch Astra or WooCommerce:
 *    - XML-RPC is switched off (an old door that password-guessing bots use; nothing on uminion.com uses it);
 *    - the WordPress version number is no longer printed in every page;
 *    - visitors who are not logged in to WordPress can't list WordPress user names (/wp-json/wp/v2/users, ?author=1).
 *
 * Undo: in functions.php put back the session_start() block and remove the require_once line for this file.
 */
if (!defined('ABSPATH')) { exit; }

function uminion_csrf_token($action = 'uminion_form') { return wp_create_nonce($action); }
function uminion_csrf_field($action = 'uminion_form') { wp_nonce_field($action, '_uminion_csrf'); }
function uminion_csrf_ok($action = 'uminion_form') {
    $token = isset($_POST['_uminion_csrf']) ? sanitize_text_field(wp_unslash($_POST['_uminion_csrf'])) : '';
    return $token !== '' && wp_verify_nonce($token, $action) !== false;
}

add_filter('xmlrpc_enabled', '__return_false');
add_filter('xmlrpc_methods', function () { return []; });
add_filter('wp_headers', function ($headers) { unset($headers['X-Pingback']); return $headers; });
remove_action('wp_head', 'wp_generator');
add_filter('the_generator', '__return_empty_string');

add_filter('rest_endpoints', function ($endpoints) {
    if (is_user_logged_in()) { return $endpoints; }
    foreach (array_keys($endpoints) as $route) {
        if (strpos($route, '/wp/v2/users') === 0) { unset($endpoints[$route]); }
    }
    return $endpoints;
});
add_action('template_redirect', function () {
    if (!is_user_logged_in() && isset($_GET['author']) && !is_admin()) { wp_safe_redirect(home_url('/'), 301); exit; }
}, 1);
