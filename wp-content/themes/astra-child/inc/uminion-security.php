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

/**
 * README 22.014 (Quest 75): alert emails to the address list Salem keeps in the Admin Hub (Site settings → Alerts).
 * uhub-api calls this from inside Docker with a one-time code, exactly like uminion-traffic.php's /alert-mail (which keeps sending
 * to the WordPress admin address and is unchanged). This one reads the list back from uhub-api with the same code and mails each address.
 * No address is kept in WordPress. Undo: delete this block (alerts then reach only the admin address).
 */
function uminion_alert_mail_list_route() {
    register_rest_route('uminion/v1', '/alert-mail-list', [
        'methods' => 'POST',
        'permission_callback' => static function () {
            return function_exists('uminion_health_internal_only') && uminion_health_internal_only();
        },
        'callback' => static function (WP_REST_Request $request) {
            $id = (int) $request->get_param('id');
            $code = (string) $request->get_param('code');
            if ($id <= 0 || !preg_match('/^[a-f0-9]{32,64}$/', $code) || !function_exists('uminion_traffic_uhub_api_base')) {
                return new WP_REST_Response(['sent' => false, 'why' => 'bad request'], 400);
            }
            $answer = wp_remote_get(uminion_traffic_uhub_api_base() . '/api/monitor/alert-mail?id=' . $id . '&code=' . $code, ['timeout' => 5, 'redirection' => 0]);
            if (is_wp_error($answer) || (int) wp_remote_retrieve_response_code($answer) !== 200) {
                return new WP_REST_Response(['sent' => false, 'why' => 'not confirmed by uhub-api'], 403);
            }
            $alert = json_decode(wp_remote_retrieve_body($answer), true);
            $list = is_array($alert) && isset($alert['to']) && is_array($alert['to']) ? array_slice($alert['to'], 0, 10) : [];
            $subject = '[uminion.com] ' . substr((string) ($alert['subject'] ?? 'Site alert'), 0, 150);
            $body = (string) ($alert['body'] ?? '');
            $sent = 0;
            foreach ($list as $to) {
                $to = sanitize_email((string) $to);
                if ($to !== '' && is_email($to) && wp_mail($to, $subject, $body)) { $sent++; }
            }
            if (!$list) { return new WP_REST_Response(['sent' => false, 'why' => 'no addresses'], 200); }
            return new WP_REST_Response(['sent' => $sent, 'why' => $sent ? null : 'WordPress could not send mail'], 200);
        },
    ]);
}
add_action('rest_api_init', 'uminion_alert_mail_list_route');

/**
 * README 22.034 (Salem C, 2026-12-17): the Traffic window for admins Salem gave ONLY the Traffic button (user id 10, "uA").
 * uminion-traffic.php is protected, so its three routes still answer the top admin only. This one route answers anyone whose
 * /api/auth/me says can_view_traffic = 1 (the top admin too) and returns the very same numbers by calling the same functions.
 * Address: /?rest_route=/uminion/v1/traffic-viewer&part=traffic|health|store-health. Counts and sizes only, never rows of data.
 * Undo: delete this block (the Traffic window then shows "Only the admins with the Traffic button…" on those pages for uA).
 */
function uminion_traffic_viewer_allowed() {
    $token = isset($_COOKIE['token']) ? (string) $_COOKIE['token'] : '';
    if ($token === '' || strlen($token) > 4096 || !preg_match('/^[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+$/', $token)) {
        return false;
    }
    if (!function_exists('uminion_traffic_uhub_api_base')) { return false; }
    $response = wp_remote_get(uminion_traffic_uhub_api_base() . '/api/auth/me', [
        'timeout' => 5,
        'redirection' => 0,
        'headers' => ['Cookie' => 'token=' . $token, 'Accept' => 'application/json'],
    ]);
    if (is_wp_error($response) || (int) wp_remote_retrieve_response_code($response) !== 200) {
        return false;
    }
    $me = json_decode(wp_remote_retrieve_body($response), true);
    return is_array($me) && ((int) ($me['can_view_traffic'] ?? 0) === 1 || (int) ($me['is_high_high_high_admin'] ?? 0) === 1);
}
function uminion_traffic_viewer_route() {
    register_rest_route('uminion/v1', '/traffic-viewer', [
        'methods' => 'GET',
        'permission_callback' => 'uminion_traffic_viewer_allowed',
        'callback' => static function (WP_REST_Request $request) {
            $part = (string) $request->get_param('part');
            if ($part === 'traffic' && function_exists('uminion_traffic_stats')) {
                $body = uminion_traffic_stats();
            } elseif ($part === 'health' && function_exists('uminion_health_stats')) {
                $body = uminion_health_stats();
            } elseif ($part === 'store-health' && function_exists('uminion_store_stats')) {
                $mail = get_option('uminion_mail_stats', []);
                $body = ['store' => uminion_store_stats(), 'mail' => is_array($mail) ? $mail : [], 'adminEmailSet' => is_email(get_option('admin_email')) ? true : false];
            } else {
                return new WP_REST_Response(['error' => 'unknown part'], 400);
            }
            $response = rest_ensure_response($body);
            $response->header('Cache-Control', 'no-store, private');
            return $response;
        },
    ]);
}
add_action('rest_api_init', 'uminion_traffic_viewer_route');
