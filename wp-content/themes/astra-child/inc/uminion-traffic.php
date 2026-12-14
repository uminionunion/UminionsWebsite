<?php
/**
 * Uminion traffic counter + TrafficButton (README 13.042, Salem).
 *
 * WHAT IT COUNTS: every page someone lands on (a "hit"): any normal page view of the WordPress site (front page, shop, cart…),
 * not wp-admin, not background requests (AJAX, REST, feeds, cron), not 404s, not link previews / prefetches, and not known
 * robots (the BOT pattern below). The uHub API (/api) is not counted: it is not a page.
 *
 * WHAT IS STORED (privacy): only counts. Hits per hour (wp_uminion_traffic_hourly) and different visitors per day
 * (wp_uminion_traffic_daily). To tell visitors apart for one day, a one-way fingerprint (sha256 of the day + address + browser
 * + this site's secret salt) is kept in wp_uminion_traffic_seen for at most 2 days, then deleted. No addresses, no names,
 * no cookies are stored, and the fingerprint can't be turned back into an address.
 *
 * WHERE TO SEE IT: the "TrafficButton" in the uHub's top-left quadrant (the 6-slot one a high-high-high admin sees, in
 * the old "Admin Coming Soon" slot). It opens a window with the past day, week, 30, 90, 180 days and year, plus the last
 * 30 days day by day. ~~WordPress admin bar + Dashboard page~~ — out of date (Salem: "Not in wordpress").
 *
 * UPGRADE IDEAS (Salem: "we can upgrade it over time"): Quest 68 in the Quests file.
 * UNDO: remove the require line in ../functions.php and delete this file (and the TrafficButton in the uHub); the three
 * tables can be dropped or left.
 */

if (!defined('ABSPATH')) {
    exit;
}

const UMINION_TRAFFIC_DB_VERSION = '1';
const UMINION_TRAFFIC_BOT = '/bot|crawl|spider|slurp|facebookexternalhit|embedly|preview|monitor|uptime|curl|wget|python|httpclient|okhttp|go-http|java\/|headless|lighthouse|pingdom|semrush|ahrefs|bingpreview|scrapy/i';

function uminion_traffic_tables() {
    global $wpdb;
    return [
        'hourly' => $wpdb->prefix . 'uminion_traffic_hourly',
        'daily' => $wpdb->prefix . 'uminion_traffic_daily',
        'seen' => $wpdb->prefix . 'uminion_traffic_seen',
    ];
}

/** Creates the three small tables once (and again only if UMINION_TRAFFIC_DB_VERSION changes). */
function uminion_traffic_install() {
    if (get_option('uminion_traffic_db_version') === UMINION_TRAFFIC_DB_VERSION) {
        return;
    }
    global $wpdb;
    require_once ABSPATH . 'wp-admin/includes/upgrade.php';
    $t = uminion_traffic_tables();
    $charset = $wpdb->get_charset_collate();
    dbDelta("CREATE TABLE {$t['hourly']} (
  hour DATETIME NOT NULL,
  hits INT UNSIGNED NOT NULL DEFAULT 0,
  logged_in_hits INT UNSIGNED NOT NULL DEFAULT 0,
  mobile_hits INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY  (hour)
) $charset;");
    dbDelta("CREATE TABLE {$t['daily']} (
  day DATE NOT NULL,
  visitors INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY  (day)
) $charset;");
    dbDelta("CREATE TABLE {$t['seen']} (
  day DATE NOT NULL,
  visitor CHAR(64) NOT NULL,
  PRIMARY KEY  (day, visitor)
) $charset;");
    update_option('uminion_traffic_db_version', UMINION_TRAFFIC_DB_VERSION, false);
}

/** The visitor's address, only to make the one-way daily fingerprint (never stored). */
function uminion_traffic_address() {
    $forwarded = isset($_SERVER['HTTP_X_FORWARDED_FOR']) ? explode(',', (string) $_SERVER['HTTP_X_FORWARDED_FOR']) : [];
    foreach ($forwarded as $candidate) {
        $candidate = trim($candidate);
        if (filter_var($candidate, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            return $candidate;
        }
    }
    return isset($_SERVER['REMOTE_ADDR']) ? (string) $_SERVER['REMOTE_ADDR'] : '';
}

function uminion_traffic_should_count() {
    if (is_admin() || wp_doing_ajax() || wp_doing_cron() || (defined('REST_REQUEST') && REST_REQUEST) || is_feed() || is_robots() || is_404()) {
        return false;
    }
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
        return false;
    }
    $purpose = strtolower(($_SERVER['HTTP_SEC_PURPOSE'] ?? '') . ' ' . ($_SERVER['HTTP_PURPOSE'] ?? '') . ' ' . ($_SERVER['HTTP_X_MOZ'] ?? ''));
    if (strpos($purpose, 'prefetch') !== false || strpos($purpose, 'prerender') !== false) {
        return false;
    }
    $agent = (string) ($_SERVER['HTTP_USER_AGENT'] ?? '');
    return $agent !== '' && !preg_match(UMINION_TRAFFIC_BOT, $agent);
}

/** Counts one hit. Never breaks the page: any database problem is only logged. */
function uminion_traffic_count_hit() {
    if (!uminion_traffic_should_count()) {
        return;
    }
    global $wpdb;
    try {
        uminion_traffic_install();
        $t = uminion_traffic_tables();
        $hour = current_time('Y-m-d H:00:00'); // site time zone (Settings → General)
        $day = current_time('Y-m-d');
        $logged = is_user_logged_in() ? 1 : 0;
        $mobile = wp_is_mobile() ? 1 : 0;
        $wpdb->query($wpdb->prepare(
            "INSERT INTO {$t['hourly']} (hour, hits, logged_in_hits, mobile_hits) VALUES (%s, 1, %d, %d)
             ON DUPLICATE KEY UPDATE hits = hits + 1, logged_in_hits = logged_in_hits + %d, mobile_hits = mobile_hits + %d",
            $hour, $logged, $mobile, $logged, $mobile
        ));
        $fingerprint = hash('sha256', $day . '|' . uminion_traffic_address() . '|' . ($_SERVER['HTTP_USER_AGENT'] ?? '') . '|' . wp_salt('auth'));
        $new = $wpdb->query($wpdb->prepare("INSERT IGNORE INTO {$t['seen']} (day, visitor) VALUES (%s, %s)", $day, $fingerprint));
        if ($new === 1) {
            $wpdb->query($wpdb->prepare(
                "INSERT INTO {$t['daily']} (day, visitors) VALUES (%s, 1) ON DUPLICATE KEY UPDATE visitors = visitors + 1",
                $day
            ));
        }
        // Fingerprints older than yesterday are deleted (about once an hour).
        if (get_transient('uminion_traffic_cleaned') === false) {
            set_transient('uminion_traffic_cleaned', 1, HOUR_IN_SECONDS);
            $yesterday = date('Y-m-d', current_time('timestamp') - DAY_IN_SECONDS);
            $wpdb->query($wpdb->prepare("DELETE FROM {$t['seen']} WHERE day < %s", $yesterday));
        }
    } catch (Throwable $error) {
        error_log('[uminion-traffic] ' . $error->getMessage());
    }
}
// Priority 99: after WordPress's own redirects (priority 10), so a redirected address isn't counted twice.
add_action('template_redirect', 'uminion_traffic_count_hit', 99);

/**
 * The numbers for the TrafficButton (13.042 round 2, Salem: "The traffic button belongs in the top left quadrant that becomes
 * 6 slots when an admin is logged in. Not in wordpress"). The button lives in the uHub, which uses its own login (the uHub
 * "token" cookie), not WordPress's. So this asks the uHub API, over the private Docker network, who that cookie belongs to,
 * and answers only for a high-high-high admin (the same people who see the Admin Hub). No new secret is needed.
 * Address: /?rest_route=/uminion/v1/traffic (works with any permalink setting).
 */
function uminion_traffic_uhub_api_base() {
    if (defined('UMINION_UHUB_API_INTERNAL')) {
        return rtrim((string) UMINION_UHUB_API_INTERNAL, '/');
    }
    $env = getenv('UMINION_UHUB_API_INTERNAL');
    return rtrim($env ? (string) $env : 'http://uhub-api:4001', '/'); // the same address Apache's /api proxy uses
}

function uminion_traffic_is_uhub_top_admin() {
    $token = isset($_COOKIE['token']) ? (string) $_COOKIE['token'] : '';
    if ($token === '' || strlen($token) > 4096 || !preg_match('/^[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+$/', $token)) {
        return false;
    }
    $response = wp_remote_get(uminion_traffic_uhub_api_base() . '/api/auth/me', [
        'timeout' => 5,
        'redirection' => 0,
        'headers' => ['Cookie' => 'token=' . $token, 'Accept' => 'application/json'],
    ]);
    if (is_wp_error($response) || (int) wp_remote_retrieve_response_code($response) !== 200) {
        return false;
    }
    $me = json_decode(wp_remote_retrieve_body($response), true);
    return is_array($me) && (int) ($me['is_high_high_high_admin'] ?? 0) === 1;
}

/** Counts for the past day, week, 30, 90, 180 days and year, plus the last 30 days one by one. */
function uminion_traffic_stats() {
    global $wpdb;
    uminion_traffic_install();
    $t = uminion_traffic_tables();
    $now = current_time('timestamp');
    $periods = [
        ['Past day', 1], ['Past week', 7], ['Past 30 days', 30], ['Past 90 days', 90], ['Past 180 days', 180], ['Past year', 365],
    ];
    $rows = [];
    foreach ($periods as [$label, $days]) {
        $from_hour = date('Y-m-d H:00:00', $now - $days * DAY_IN_SECONDS + HOUR_IN_SECONDS);
        $from_day = date('Y-m-d', $now - ($days - 1) * DAY_IN_SECONDS);
        $hits = $wpdb->get_row($wpdb->prepare("SELECT COALESCE(SUM(hits),0) hits, COALESCE(SUM(mobile_hits),0) mobile, COALESCE(SUM(logged_in_hits),0) logged FROM {$t['hourly']} WHERE hour >= %s", $from_hour));
        $visitors = (int) $wpdb->get_var($wpdb->prepare("SELECT COALESCE(SUM(visitors),0) FROM {$t['daily']} WHERE day >= %s", $from_day));
        $rows[] = ['label' => $label, 'days' => $days, 'hits' => (int) $hits->hits, 'mobile' => (int) $hits->mobile, 'logged' => (int) $hits->logged, 'visitors' => $visitors];
    }
    $first_day = date('Y-m-d', $now - 29 * DAY_IN_SECONDS);
    $daily_hits = $wpdb->get_results($wpdb->prepare("SELECT DATE(hour) day, SUM(hits) hits FROM {$t['hourly']} WHERE hour >= %s GROUP BY DATE(hour)", $first_day . ' 00:00:00'), OBJECT_K);
    $daily_visitors = $wpdb->get_results($wpdb->prepare("SELECT day, visitors FROM {$t['daily']} WHERE day >= %s", $first_day), OBJECT_K);
    $days = [];
    for ($i = 29; $i >= 0; $i--) {
        $d = date('Y-m-d', $now - $i * DAY_IN_SECONDS);
        $days[] = ['day' => $d, 'hits' => isset($daily_hits[$d]) ? (int) $daily_hits[$d]->hits : 0, 'visitors' => isset($daily_visitors[$d]) ? (int) $daily_visitors[$d]->visitors : 0];
    }
    $since = $wpdb->get_var("SELECT MIN(hour) FROM {$t['hourly']}");
    return ['periods' => $rows, 'days' => $days, 'since' => $since ?: null, 'today' => current_time('Y-m-d')];
}

function uminion_traffic_rest() {
    register_rest_route('uminion/v1', '/traffic', [
        'methods' => 'GET',
        'permission_callback' => 'uminion_traffic_is_uhub_top_admin',
        'callback' => static function () {
            $response = rest_ensure_response(uminion_traffic_stats());
            $response->header('Cache-Control', 'no-store, private');
            return $response;
        },
    ]);
}
add_action('rest_api_init', 'uminion_traffic_rest');

// README 13.044 (2026-12-13, Salem): the WordPress side of the site-health Databases + Servers pages (TrafficButton → next
// pages). Same check as /traffic (the uHub top admin only). Sizes and timings only: never any row of data.
function uminion_health_stats() {
    global $wpdb;
    $started = microtime(true);
    $wpdb->get_var('SELECT 1');
    $ping_ms = round((microtime(true) - $started) * 1000, 2);
    $tables = $wpdb->get_results($wpdb->prepare(
        'SELECT TABLE_NAME AS name, TABLE_ROWS AS row_estimate, DATA_LENGTH + INDEX_LENGTH AS bytes, DATA_FREE AS free_bytes
         FROM information_schema.TABLES WHERE TABLE_SCHEMA = %s ORDER BY (DATA_LENGTH + INDEX_LENGTH) DESC',
        DB_NAME
    ), ARRAY_A);
    $total = 0;
    foreach ($tables as $t) { $total += (int) $t['bytes']; }
    $status = [];
    foreach ($wpdb->get_results("SHOW GLOBAL STATUS WHERE Variable_name IN ('Threads_connected','Max_used_connections','Uptime','Slow_queries','Questions','Aborted_connects')", ARRAY_A) ?: [] as $row) {
        $status[$row['Variable_name']] = (int) $row['Value'];
    }
    $max_connections = (int) $wpdb->get_var("SELECT @@max_connections");
    return [
        'database' => ['pingMs' => $ping_ms, 'bytes' => $total, 'tableCount' => count($tables), 'tables' => array_slice($tables, 0, 25),
            'version' => $wpdb->db_version(), 'status' => $status, 'maxConnections' => $max_connections],
        'php' => ['version' => PHP_VERSION, 'memoryLimit' => ini_get('memory_limit'), 'peakMemory' => memory_get_peak_usage(true)],
        'wordpress' => ['version' => get_bloginfo('version'), 'woocommerce' => defined('WC_VERSION') ? WC_VERSION : null],
    ];
}
function uminion_health_rest() {
    register_rest_route('uminion/v1', '/health', [
        'methods' => 'GET',
        'permission_callback' => 'uminion_traffic_is_uhub_top_admin',
        'callback' => static function () {
            $response = rest_ensure_response(uminion_health_stats());
            $response->header('Cache-Control', 'no-store, private');
            return $response;
        },
    ]);
}
add_action('rest_api_init', 'uminion_health_rest');

// ===================== README 13.045 (2026-12-13, Salem): more site-health numbers =====================

/** This container's memory/CPU from its own cgroup (Docker), plus MySQL's main numbers. Numbers only. */
function uminion_health_container() {
    $read = static function ($file) {
        $text = @file_get_contents($file);
        if ($text === false) { return null; }
        $text = trim($text);
        return $text === 'max' ? null : (float) preg_split('/\s+/', $text)[0];
    };
    $cpu = null;
    $stat = @file_get_contents('/sys/fs/cgroup/cpu.stat');
    if ($stat !== false && preg_match('/usage_usec\s+(\d+)/', $stat, $m)) { $cpu = (float) $m[1]; }
    global $wpdb;
    $mysql = [];
    foreach ($wpdb->get_results("SHOW GLOBAL STATUS WHERE Variable_name IN ('Threads_connected','Threads_running','Uptime','Questions','Innodb_buffer_pool_bytes_data')", ARRAY_A) ?: [] as $row) {
        $mysql[$row['Variable_name']] = (float) $row['Value'];
    }
    $mysql['bufferPoolSize'] = (float) $wpdb->get_var('SELECT @@innodb_buffer_pool_size');
    return [
        'name' => 'wordpress', 'memoryUsed' => $read('/sys/fs/cgroup/memory.current'), 'memoryLimit' => $read('/sys/fs/cgroup/memory.max'),
        'cpuUsec' => $cpu, 'at' => (int) round(microtime(true) * 1000), 'mysql' => $mysql,
    ];
}

/** Calls from inside the Docker network only (uhub-api's sampler): anything through nginx/Apache carries X-Forwarded-For. */
function uminion_health_internal_only() {
    if (!empty($_SERVER['HTTP_X_FORWARDED_FOR']) || !empty($_SERVER['HTTP_X_REAL_IP']) || !empty($_SERVER['HTTP_FORWARDED'])) { return false; }
    $ip = isset($_SERVER['REMOTE_ADDR']) ? (string) $_SERVER['REMOTE_ADDR'] : '';
    return $ip !== '' && filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false;
}

/** Emails WordPress sent / failed per day (wp_mail): kept 400 days by day, for good by month. Never who or what. */
function uminion_mail_count($ok, $error = '') {
    $stats = get_option('uminion_mail_stats', []);
    if (!is_array($stats)) { $stats = []; }
    $day = gmdate('Y-m-d');
    $month = gmdate('Y-m');
    $key = $ok ? 'sent' : 'failed';
    $stats['days'][$day][$key] = ($stats['days'][$day][$key] ?? 0) + 1;
    $stats['months'][$month][$key] = ($stats['months'][$month][$key] ?? 0) + 1;
    if (!$ok) { $stats['lastError'] = ['at' => gmdate('c'), 'message' => substr(wp_strip_all_tags((string) $error), 0, 300)]; }
    $cut = gmdate('Y-m-d', time() - 400 * DAY_IN_SECONDS);
    foreach (array_keys($stats['days'] ?? []) as $d) { if ($d < $cut) { unset($stats['days'][$d]); } }
    update_option('uminion_mail_stats', $stats, false);
}
add_action('wp_mail_succeeded', static function () { uminion_mail_count(true); });
add_action('wp_mail_failed', static function ($error) { uminion_mail_count(false, is_wp_error($error) ? $error->get_error_message() : ''); });

/** WooCommerce: orders per day by status (30 days), per month (24 months), failed payments, abandoned carts. Counts only. */
function uminion_store_stats() {
    global $wpdb;
    if (!class_exists('WooCommerce')) { return ['installed' => false]; }
    $hpos = get_option('woocommerce_custom_orders_table_enabled') === 'yes' && $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->prefix . 'wc_orders'));
    if ($hpos) {
        $table = $wpdb->prefix . 'wc_orders';
        $base = "FROM {$table} WHERE type = 'shop_order'";
        $date = 'date_created_gmt';
        $total = 'total_amount';
    } else {
        $base = "FROM {$wpdb->posts} p LEFT JOIN {$wpdb->postmeta} m ON m.post_id = p.ID AND m.meta_key = '_order_total' WHERE p.post_type = 'shop_order'";
        $date = 'p.post_date_gmt';
        $total = 'm.meta_value';
    }
    $status = $hpos ? 'status' : 'p.post_status';
    $days = $wpdb->get_results($wpdb->prepare("SELECT DATE($date) day, $status status, COUNT(*) n, COALESCE(SUM($total), 0) amount $base AND $date >= %s GROUP BY DATE($date), $status", gmdate('Y-m-d', time() - 29 * DAY_IN_SECONDS)), ARRAY_A) ?: [];
    $months = $wpdb->get_results($wpdb->prepare("SELECT DATE_FORMAT($date, '%%Y-%%m') month, $status status, COUNT(*) n, COALESCE(SUM($total), 0) amount $base AND $date >= %s GROUP BY DATE_FORMAT($date, '%%Y-%%m'), $status", gmdate('Y-m-01', strtotime('-23 months'))), ARRAY_A) ?: [];
    // Carts: WooCommerce keeps a visitor's cart in woocommerce_sessions for 48 h after their last visit (session_expiry = last visit + 48 h).
    $sessions = $wpdb->prefix . 'woocommerce_sessions';
    $carts = ['withItems' => null, 'abandoned' => null];
    if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $sessions))) {
        $filled = "session_value LIKE '%s:4:\"cart\";s:%' AND session_value NOT LIKE '%s:4:\"cart\";s:6:\"a:0:{}\"%'";
        $carts['withItems'] = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$sessions} WHERE {$filled}");
        // Abandoned: has items, and the visitor has been gone more than an hour (expiry is less than 47 h away).
        $carts['abandoned'] = (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$sessions} WHERE {$filled} AND session_expiry < %d", time() + 47 * HOUR_IN_SECONDS));
    }
    return ['installed' => true, 'currency' => function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : '', 'storage' => $hpos ? 'HPOS tables' : 'posts',
        'days' => $days, 'months' => $months, 'carts' => $carts];
}

function uminion_health_more_rest() {
    // The top admin's page: store + email numbers.
    register_rest_route('uminion/v1', '/store-health', [
        'methods' => 'GET',
        'permission_callback' => 'uminion_traffic_is_uhub_top_admin',
        'callback' => static function () {
            $mail = get_option('uminion_mail_stats', []);
            $response = rest_ensure_response(['store' => uminion_store_stats(), 'mail' => is_array($mail) ? $mail : [], 'adminEmailSet' => is_email(get_option('admin_email')) ? true : false]);
            $response->header('Cache-Control', 'no-store, private');
            return $response;
        },
    ]);
    // uhub-api's sampler (inside the Docker network only): this container's numbers.
    register_rest_route('uminion/v1', '/container', [
        'methods' => 'GET',
        'permission_callback' => 'uminion_health_internal_only',
        'callback' => static function () {
            $response = rest_ensure_response(uminion_health_container());
            $response->header('Cache-Control', 'no-store');
            return $response;
        },
    ]);
    // An alert from uhub-api (a site check failed twice in a row, or came back): WordPress fetches the text back from uhub-api
    // with the one-time code (so nobody can make this send made-up emails) and emails it to the WordPress admin address.
    register_rest_route('uminion/v1', '/alert-mail', [
        'methods' => 'POST',
        'permission_callback' => 'uminion_health_internal_only',
        'callback' => static function (WP_REST_Request $request) {
            $id = (int) $request->get_param('id');
            $code = (string) $request->get_param('code');
            if ($id <= 0 || !preg_match('/^[a-f0-9]{32,64}$/', $code)) { return new WP_REST_Response(['sent' => false, 'why' => 'bad request'], 400); }
            $answer = wp_remote_get(uminion_traffic_uhub_api_base() . '/api/monitor/alert-mail?id=' . $id . '&code=' . $code, ['timeout' => 5, 'redirection' => 0]);
            if (is_wp_error($answer) || (int) wp_remote_retrieve_response_code($answer) !== 200) { return new WP_REST_Response(['sent' => false, 'why' => 'not confirmed by uhub-api'], 403); }
            $alert = json_decode(wp_remote_retrieve_body($answer), true);
            $to = get_option('admin_email');
            if (!is_array($alert) || !is_email($to)) { return new WP_REST_Response(['sent' => false, 'why' => 'no admin email'], 200); }
            $sent = wp_mail($to, '[uminion.com] ' . substr((string) ($alert['subject'] ?? 'Site alert'), 0, 150), (string) ($alert['body'] ?? ''));
            return new WP_REST_Response(['sent' => (bool) $sent, 'why' => $sent ? null : 'WordPress could not send mail: see Traffic → Store + email, last failure'], 200);
        },
    ]);
}
add_action('rest_api_init', 'uminion_health_more_rest');

// ~~The TrafficButton in the WordPress admin bar + the Dashboard → Uminion Traffic page~~ — OUT OF DATE (13.042 round 2):
// Salem moved the TrafficButton into the uHub ("Not in wordpress"); the window is includes/uhub/src/features/hub/TrafficModal.tsx.
