<?php
/**
 * README 21.007 + 21.008 (V3.06): the WordPress / WooCommerce side of the uHub store.
 *
 * WooCommerce is the source of truth for products, prices, stock, carts, checkout and payment (Stripe).
 * The uHub API (uhub-api, Node) keeps its own copy and reacts to orders (seller escrow, PixelTickets, umiMail).
 *
 *   uhub-api ── POST /?rest_route=/uminion/v1/store/<route> ──▶ this file      (inside Docker only)
 *                header X-Uminion-Store-Code: <id>.<code>
 *   this file ── GET  uhub-api/api/store/internal/verify ──▶ "yes, I asked"     (the code works once, for that route, 2 minutes)
 *   this file ── POST uhub-api/api/store/internal/event (non-blocking) ──▶ "order 123 changed, come and look"
 *
 * Nothing here trusts the caller's words about money: uhub-api always reads the order from here.
 * Requests that came through the public website carry X-Forwarded-For (nginx/Apache add it) and are refused.
 *
 * This file is separate on purpose: functions.php only requires it, so the Astra parent/child hookup is untouched.
 * Undo: remove the require_once line for this file from functions.php (the store pages then work as plain WooCommerce).
 */
if (!defined('ABSPATH')) { exit; }

const UMINION_STORE_CATEGORIES = 30; // union-store-00 .. union-store-30, plus member-stores and pixeltickets
// 22.031 (Salem 2026-12-17): commas are allowed in a SKU (the Sister Union SKUs look like iArt06,505.02.01A; WooCommerce takes them).
// Same pattern as SKU_PATTERN in uhub-api/server/store/catalog.ts and includes/uhub/src/features/store/SkuField.tsx.
const UMINION_STORE_SKU_PATTERN = '/^[A-Za-z0-9][A-Za-z0-9.,_-]{1,63}$/';

function uminion_store_api_base() {
    if (function_exists('uminion_traffic_uhub_api_base')) { return uminion_traffic_uhub_api_base(); }
    $env = getenv('UMINION_UHUB_API_INTERNAL');
    return rtrim($env ? (string) $env : 'http://uhub-api:4001', '/');
}

function uminion_store_wc_ready() {
    return function_exists('wc_get_product') && function_exists('wc_get_order') && class_exists('WC_Product_Simple');
}

/* ------------------------------------------------------------------ the internal door ------------------------------------------------------------------ */

function uminion_store_internal_only() {
    if (function_exists('uminion_health_internal_only')) { return uminion_health_internal_only(); }
    if (!empty($_SERVER['HTTP_X_FORWARDED_FOR']) || !empty($_SERVER['HTTP_X_REAL_IP']) || !empty($_SERVER['HTTP_FORWARDED'])) { return false; }
    $ip = isset($_SERVER['REMOTE_ADDR']) ? (string) $_SERVER['REMOTE_ADDR'] : '';
    return $ip !== '' && filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false;
}

/** Asks uhub-api whether it really sent this one-time code for this route. */
function uminion_store_permission(WP_REST_Request $request) {
    if (!uminion_store_internal_only()) { return false; }
    $header = (string) $request->get_header('x_uminion_store_code');
    if (!preg_match('/^([a-f0-9]{18})\.([a-f0-9]{48})$/', $header, $m)) { return false; }
    $route = (string) $request->get_param('route');
    $answer = wp_remote_get(
        uminion_store_api_base() . '/api/store/internal/verify?id=' . $m[1] . '&code=' . $m[2] . '&route=' . rawurlencode($route),
        ['timeout' => 5, 'redirection' => 0]
    );
    return !is_wp_error($answer) && (int) wp_remote_retrieve_response_code($answer) === 200;
}

add_action('rest_api_init', function () {
    register_rest_route('uminion/v1', '/store/(?P<route>[a-z-]{2,30})', [
        'methods' => 'POST',
        'permission_callback' => 'uminion_store_permission',
        'callback' => 'uminion_store_route',
    ]);
});

$GLOBALS['uminion_store_quiet'] = false; // true while uhub-api itself is changing things (no nudge back)

function uminion_store_route(WP_REST_Request $request) {
    if (!uminion_store_wc_ready()) {
        return new WP_REST_Response(['ok' => false, 'error' => 'WooCommerce is not active on this WordPress.'], 503);
    }
    $body = $request->get_json_params();
    if (!is_array($body)) { $body = []; }
    $GLOBALS['uminion_store_quiet'] = true;
    try {
        switch ((string) $request->get_param('route')) {
            case 'catalog':           return uminion_store_catalog($body);
            case 'product-upsert':    return uminion_store_product_upsert($body);
            case 'product-status':    return uminion_store_product_status($body);
            case 'order':             return uminion_store_order($body);
            case 'orders-changed':    return uminion_store_orders_changed($body);
            case 'order-note':        return uminion_store_order_note($body);
            case 'refund-line':       return uminion_store_refund_line($body);
            case 'ensure-categories': return new WP_REST_Response(['ok' => true, 'categories' => uminion_store_ensure_categories()]);
            // v3.6.01 miniPatch (README 22.021–22.023): the Admin Hub's WooCommerce editor and "Send the rest" (user id 1 only, on the uHub side).
            case 'product-get':       return uminion_store_product_get($body);
            case 'product-edit':      return uminion_store_product_edit($body);
            case 'product-set-sku':   return uminion_store_product_set_sku($body);
            case 'product-picture':   return uminion_store_product_picture($body);
            // 22.031 (Salem 2026-12-17): "Fix WooCommerce pictures" (check, then fix) and WooCommerce's own stand-in picture.
            case 'picture-sync':      return uminion_store_product_picture_sync($body);
            case 'picture-placeholder': return uminion_store_picture_placeholder($body);
            // 22.035 (Salem 2026-12-17): the same button also merges the twins Send the rest made (the original WooCommerce product is kept).
            case 'duplicate-merge':   return uminion_store_duplicate_merge($body);
        }
        return new WP_REST_Response(['ok' => false, 'error' => 'Unknown store route'], 404);
    } catch (Throwable $e) {
        return new WP_REST_Response(['ok' => false, 'error' => substr($e->getMessage(), 0, 300)], 500);
    } finally {
        $GLOBALS['uminion_store_quiet'] = false;
    }
}

/* ------------------------------------------------------------------ products ------------------------------------------------------------------ */

function uminion_store_pixeltickets_of($product) {
    if (!$product) { return 0; }
    $id = $product->get_parent_id() ? $product->get_parent_id() : $product->get_id();
    $meta = (int) get_post_meta($product->get_id(), '_uhub_pixeltickets', true);
    if ($meta <= 0 && $id !== $product->get_id()) { $meta = (int) get_post_meta($id, '_uhub_pixeltickets', true); }
    if ($meta > 0) { return $meta; }
    if (preg_match('/^PIXELTICKETS?-(\d{1,6})$/i', (string) $product->get_sku(), $m)) { return (int) $m[1]; }
    // 22.037 (v3.6.9, Salem): Salem's ticket products have no SKU and no meta; their name says it ("Pro- 1 GoldTicket = 250 PixelTickets").
    // Only for a product made in WooCommerce: never a variation, never one the uHub made or a member seller sells (see catalog.ts).
    if ($product->get_parent_id()) { return 0; }
    foreach (['_uhub_managed', '_uhub_product_id', '_uhub_seller_user_id'] as $key) {
        if ((string) get_post_meta($id, $key, true) !== '') { return 0; }
    }
    return uminion_store_pixeltickets_from_name($product->get_name());
}

/** 22.037: N from a name that ends in "= N PixelTicket(s)" (one "=", N up to 1,000,000, commas only as thousands), else 0.
 *  Same rule as PIXELTICKET_NAME in uhub-api/server/store/catalog.ts. */
function uminion_store_pixeltickets_from_name($name) {
    $name = trim(preg_replace('/\s+/u', ' ', wp_strip_all_tags((string) $name)));
    if (!preg_match('/^[^=]{1,200}=\s*(\d{1,3}(?:,\d{3}){1,2}|\d{1,7})\s*PixelTickets?\s*$/i', $name, $m)) { return 0; }
    $count = (int) str_replace(',', '', $m[1]);
    return ($count > 0 && $count <= 1000000) ? $count : 0;
}

/** 22.082 (Salem 2026-12-30, MiiiiniPatch): a pack of N unionTokens for umiRO: a product made in WooCommerce whose whole name is
 *  "N -UnionToken" (or "-UnionTokens"; N from 1 to 10,000). Never a variation, a uHub product or a member seller's product.
 *  Same rule as UNIONTOKEN_NAME in uhub-api/server/store/catalog.ts. */
function uminion_store_uniontokens_from_name($name) {
    $name = trim(preg_replace('/\s+/u', ' ', wp_strip_all_tags((string) $name)));
    if (!preg_match('/^(\d{1,2},\d{3}|\d{1,5})\s*-\s*UnionTokens?$/i', $name, $m)) { return 0; }
    $count = (int) str_replace(',', '', $m[1]);
    return ($count > 0 && $count <= 10000) ? $count : 0;
}
function uminion_store_uniontokens_of($product) {
    if (!$product || $product->get_parent_id()) { return 0; }
    if (uminion_store_pixeltickets_of($product) > 0) { return 0; }
    foreach (['_uhub_managed', '_uhub_product_id', '_uhub_seller_user_id'] as $key) {
        if ((string) get_post_meta($product->get_id(), $key, true) !== '') { return 0; }
    }
    return uminion_store_uniontokens_from_name($product->get_name());
}

function uminion_store_item($product) {
    $parent = $product->get_parent_id();
    $image_id = $product->get_image_id();
    if (!$image_id && $parent) { $parent_product = wc_get_product($parent); $image_id = $parent_product ? $parent_product->get_image_id() : 0; }
    $categories = [];
    foreach (wp_get_post_terms($parent ? $parent : $product->get_id(), 'product_cat', ['fields' => 'slugs']) as $slug) { $categories[] = $slug; }
    $uhub_id = (int) get_post_meta($parent ? $parent : $product->get_id(), '_uhub_product_id', true);
    return [
        'id' => $product->get_id(),
        'parent_id' => $parent,
        'type' => $product->get_type(),
        'sku' => (string) $product->get_sku(),
        'name' => wp_strip_all_tags($product->get_name()),
        'status' => $product->get_status(),
        'price' => (string) $product->get_price(),
        'regular_price' => (string) $product->get_regular_price(),
        'sale_price' => (string) $product->get_sale_price(),
        'stock_status' => (string) $product->get_stock_status(),
        'stock_quantity' => $product->managing_stock() ? $product->get_stock_quantity() : null,
        'purchasable' => (bool) $product->is_purchasable() && $product->get_status() === 'publish',
        'virtual' => (bool) $product->is_virtual(),
        'permalink' => get_permalink($product->get_id()),
        'image' => $image_id ? wp_get_attachment_image_url($image_id, 'woocommerce_thumbnail') : null,
        'categories' => $categories,
        'attributes' => $product->is_type('variation') ? $product->get_variation_attributes() : null,
        'uhub_product_id' => $uhub_id > 0 ? $uhub_id : null,
        'pixeltickets' => uminion_store_pixeltickets_of($product),
        'uniontokens' => uminion_store_uniontokens_of($product), // 22.082
    ];
}

/** Every product and variation (drafts and trashed ones too, so uhub-api knows what is gone), 100 at a time. */
function uminion_store_catalog($body) {
    $page = max(1, (int) ($body['page'] ?? 1));
    $per_page = min(200, max(1, (int) ($body['per_page'] ?? 100)));
    $query = new WP_Query([
        'post_type' => ['product', 'product_variation'],
        'post_status' => ['publish', 'draft', 'pending', 'private', 'trash'],
        'posts_per_page' => $per_page,
        'paged' => $page,
        'orderby' => 'ID',
        'order' => 'ASC',
        'fields' => 'ids',
        'no_found_rows' => false,
    ]);
    $items = [];
    foreach ($query->posts as $id) {
        $product = wc_get_product($id);
        if ($product) { $items[] = uminion_store_item($product); }
    }
    return new WP_REST_Response(['ok' => true, 'items' => $items, 'more' => $page < (int) $query->max_num_pages]);
}

function uminion_store_ensure_categories() {
    $wanted = ['member-stores' => 'Member stores', 'pixeltickets' => 'PixelTickets'];
    for ($i = 0; $i <= UMINION_STORE_CATEGORIES; $i++) {
        $slug = 'union-store-' . str_pad((string) $i, 2, '0', STR_PAD_LEFT);
        $wanted[$slug] = 'Union store ' . str_pad((string) $i, 2, '0', STR_PAD_LEFT);
    }
    $made = 0;
    foreach ($wanted as $slug => $name) {
        if (!term_exists($slug, 'product_cat')) { wp_insert_term($name, 'product_cat', ['slug' => $slug]); $made++; }
    }
    return $made;
}

function uminion_store_category_id($slug) {
    $slug = sanitize_title((string) $slug);
    if (!preg_match('/^(union-store-\d{2}|member-stores|pixeltickets)$/', $slug)) { return 0; }
    $term = get_term_by('slug', $slug, 'product_cat');
    if (!$term) { uminion_store_ensure_categories(); $term = get_term_by('slug', $slug, 'product_cat'); }
    return $term ? (int) $term->term_id : 0;
}

/**
 * Where a uHub picture lives (v3.6.01: union-store pictures too, not only /api/uploads). Returns an array, or a reason string:
 *   /api/uploads/<file>, /data/uploads|originals|broadcast-images|profile-images/<file> → fetched from uhub-api (inside Docker)
 *   /wp-content/uploads/...                                       → the picture already in the media library (or its file)
 *   /includesUserPictures/, /StoreProductsAndImagery/, /uploads/, /uploadsSecondary/, /defaultUminionUassets/,
 *   /EmojisForUminionWebsite/, /uhub/dist/ <file>                 → the file on this WordPress (never outside that folder)
 *   https://uminion.com/... (or this site's own address)          → the same, by its path
 *   any other website                                             → 'outside' (never fetched)
 * 22.031 (Salem 2026-12-17): file names may hold spaces, commas, #, &, ', parentheses and other letters (the old uploads were saved as
 * <time>-<the member's own file name>, like "1702…-iArt06,505.02.01A Front.png"). Only these are refused: "..", a backslash, control
 * characters, and anything that does not end in .jpg/.jpeg/.png/.gif/.webp. The realpath check still keeps local files inside their folder.
 */
function uminion_store_picture_source($image_url) {
    $url = trim((string) $image_url);
    if ($url === '') { return 'not-found'; }
    if (preg_match('#^https?://#i', $url)) {
        $host = strtolower((string) wp_parse_url($url, PHP_URL_HOST));
        $home = strtolower((string) wp_parse_url(home_url(), PHP_URL_HOST));
        $ours = in_array($host, ['uminion.com', 'www.uminion.com', 'localhost', '127.0.0.1', 'uhub-api', 'wordpress'], true) || ($home !== '' && $host === $home);
        if (!$ours) { return 'outside'; }
        $url = (string) wp_parse_url($url, PHP_URL_PATH);
    } elseif (preg_match('#^(api|data)/#', $url)) {
        $url = '/' . $url; // saved without the first slash
    }
    $url = (string) strtok($url, '?');
    if (!preg_match('/\.(jpe?g|png|gif|webp)$/i', $url)) { $url = (string) strtok($url, '#'); } // a # inside a file name stays
    $url = rawurldecode($url);
    if ($url === '' || strpos($url, '..') !== false || strpos($url, "\0") !== false || strpos($url, '\\') !== false || preg_match('/[\x00-\x1f\x7f]/', $url)) { return 'not-found'; }
    if (!preg_match('/\.(jpe?g|png|gif|webp)$/i', $url)) { return 'not-a-picture'; }
    $part = '[^/]{1,240}';
    if (preg_match('#^/api/uploads/((?:' . $part . '/){0,3}' . $part . ')$#u', $url, $m)) {
        return ['kind' => 'api', 'path' => '/api/uploads/' . $m[1]];
    }
    if (preg_match('#^/data/(uploads|originals|broadcast-images|profile-images)/((?:' . $part . '/){0,3}' . $part . ')$#u', $url, $m)) {
        return ['kind' => 'api', 'path' => '/data/' . $m[1] . '/' . $m[2]];
    }
    if (strpos($url, '/wp-content/uploads/') === 0) {
        $known = attachment_url_to_postid(home_url($url));
        if ($known && uminion_store_attachment_ok($known)) { return ['kind' => 'media', 'id' => (int) $known]; }
    }
    if (preg_match('#^/(includesUserPictures|StoreProductsAndImagery|wp-content/uploads|uploadsSecondary|uploads|defaultUminionUassets|EmojisForUminionWebsite|uhub/dist)/((?:' . $part . '/){0,4}' . $part . ')$#u', $url, $m)) {
        $base = realpath(ABSPATH . $m[1]);
        $file = realpath(ABSPATH . ltrim($url, '/'));
        if (!$base || !$file || strpos($file, $base . DIRECTORY_SEPARATOR) !== 0 || !is_file($file)) { return 'not-found'; }
        return ['kind' => 'local', 'file' => $file, 'folder' => $m[1]];
    }
    return 'not-found';
}

/** True when the media-library item is a picture whose file is still on this server (22.031: a missing file shows as a broken picture). */
function uminion_store_attachment_ok($attachment_id) {
    $attachment_id = (int) $attachment_id;
    if ($attachment_id <= 0 || get_post_type($attachment_id) !== 'attachment') { return false; }
    $file = get_attached_file($attachment_id);
    return $file && is_file($file) && filesize($file) > 0;
}

/**
 * 22.035: the smaller copies WordPress made of a picture (the shop shows those, not the original). If the original is there but a copy
 * the shop uses is gone, the shop shows a broken picture although the original is fine. true = every listed copy is there.
 */
function uminion_store_attachment_sizes_ok($attachment_id) {
    $meta = wp_get_attachment_metadata((int) $attachment_id);
    if (!is_array($meta) || empty($meta['sizes']) || !is_array($meta['sizes'])) { return true; } // no copies listed: the original is shown
    $dir = dirname((string) get_attached_file((int) $attachment_id));
    foreach (['woocommerce_thumbnail', 'woocommerce_single', 'woocommerce_gallery_thumbnail', 'thumbnail'] as $size) {
        $file = $meta['sizes'][$size]['file'] ?? '';
        if ($file !== '' && !is_file($dir . '/' . $file)) { return false; }
    }
    return true;
}

const UMINION_STORE_PICTURE_MAX_BYTES = 20 * 1024 * 1024; // bigger originals use their small WebP copy (1200 px wide) instead

/** Downloads one uHub picture into a temporary file. Tries the original, then the original kept in /data/originals, then the WebP copy.
 *  Uses wp_remote_get on the fixed inside-Docker address (download_url refuses private addresses and port 4001, which is why every
 *  /api/uploads picture used to end as "could not fetch"). Returns [temp file, name] or [null, why]. */
function uminion_store_fetch_uhub_picture($path) {
    $tries = [$path];
    if (preg_match('#^/api/uploads/(?!pictureAssets/)(.+)$#', $path, $m)) {
        $tries[] = '/data/originals/' . $m[1];
        $tries[] = '/api/uploads/pictureAssets/' . $m[1] . '.webp';
    } elseif (preg_match('#^/data/uploads/(.+)$#', $path, $m)) {
        $tries[] = '/api/uploads/pictureAssets/' . $m[1] . '.webp';
    }
    $why = 'not on the uHub';
    foreach ($tries as $try) {
        $address = uminion_store_api_base() . '/' . implode('/', array_map('rawurlencode', explode('/', ltrim($try, '/'))));
        $tmp = wp_tempnam(basename($try));
        if (!$tmp) { return [null, 'no temporary file']; }
        $answer = wp_remote_get($address, ['timeout' => 60, 'redirection' => 0, 'stream' => true, 'filename' => $tmp,
            'limit_response_size' => UMINION_STORE_PICTURE_MAX_BYTES + 1]);
        $code = is_wp_error($answer) ? 0 : (int) wp_remote_retrieve_response_code($answer);
        $size = is_file($tmp) ? (int) filesize($tmp) : 0;
        if ($code === 200 && $size > 0 && $size <= UMINION_STORE_PICTURE_MAX_BYTES) { return [$tmp, basename($try)]; }
        @unlink($tmp);
        if ($code === 200 && $size > UMINION_STORE_PICTURE_MAX_BYTES) { $why = 'bigger than 20 MB and no small copy'; continue; }
        if ($try === $path) { $why = is_wp_error($answer) ? 'the uHub did not answer (' . substr($answer->get_error_message(), 0, 120) . ')' : 'the uHub answered ' . $code; }
    }
    return [null, $why];
}

/** Puts a uHub picture in the media library (once per picture) and returns [result, attachment id, detail]; result 'set' when it worked. */
function uminion_store_attach_picture($product_id, $image_url) {
    $source = uminion_store_picture_source($image_url);
    if (is_string($source)) { return [$source, 0, '']; }
    if ($source['kind'] === 'media') { return ['set', (int) $source['id'], '']; }
    $already = get_posts(['post_type' => 'attachment', 'post_status' => 'inherit', 'numberposts' => 5, 'fields' => 'ids',
        'meta_key' => '_uhub_image_source', 'meta_value' => (string) $image_url]);
    foreach ($already as $old) {
        if (uminion_store_attachment_ok($old)) { return ['set', (int) $old, '']; }
        delete_post_meta($old, '_uhub_image_source'); // its file is gone: never reuse it (the record itself is left alone)
    }
    require_once ABSPATH . 'wp-admin/includes/file.php';
    require_once ABSPATH . 'wp-admin/includes/media.php';
    require_once ABSPATH . 'wp-admin/includes/image.php';
    if ($source['kind'] === 'api') {
        list($tmp, $name) = uminion_store_fetch_uhub_picture($source['path']);
        if (!$tmp) { return ['download-failed', 0, (string) $name]; }
    } else {
        $file = $source['file'];
        if (filesize($file) > UMINION_STORE_PICTURE_MAX_BYTES) {
            // The giant /StoreProductsAndImagery PNGs have a small WebP twin in /includesUserPictures (Quest 44).
            $twin = realpath(ABSPATH . 'includesUserPictures/' . pathinfo($file, PATHINFO_FILENAME) . '.webp');
            if (!$twin || !is_file($twin) || filesize($twin) > UMINION_STORE_PICTURE_MAX_BYTES) { return ['too-big', 0, 'bigger than 20 MB and no small copy']; }
            $file = $twin;
        }
        $name = basename($file);
        $tmp = wp_tempnam($name);
        if (!$tmp || !@copy($file, $tmp)) { if ($tmp) { @unlink($tmp); } return ['save-failed', 0, 'could not copy the file']; }
    }
    $check = wp_check_filetype_and_ext($tmp, $name);
    if (empty($check['type']) || strpos((string) $check['type'], 'image/') !== 0) { @unlink($tmp); return ['not-a-picture', 0, '']; }
    $attachment = media_handle_sideload(['name' => sanitize_file_name($name), 'tmp_name' => $tmp], $product_id);
    if (is_wp_error($attachment)) { @unlink($tmp); return ['save-failed', 0, substr($attachment->get_error_message(), 0, 160)]; }
    update_post_meta($attachment, '_uhub_image_source', (string) $image_url);
    return ['set', (int) $attachment, ''];
}

/** Makes a uHub picture the product's main picture, once per picture. Returns 'set', 'same' or the reason it could not. */
function uminion_store_picture($product_id, $image_url) {
    $image_url = (string) $image_url;
    $GLOBALS['uminion_store_picture_detail'] = '';
    if ($image_url === '') { return 'not-found'; }
    if (get_post_meta($product_id, '_uhub_image_source', true) === $image_url && uminion_store_attachment_ok(get_post_thumbnail_id($product_id))) { return 'same'; }
    list($result, $attachment, $detail) = uminion_store_attach_picture($product_id, $image_url);
    $GLOBALS['uminion_store_picture_detail'] = (string) $detail;
    if ($result !== 'set') { return $result; }
    set_post_thumbnail($product_id, $attachment);
    update_post_meta($product_id, '_uhub_image_source', $image_url);
    delete_post_meta($product_id, '_uhub_picture_removed');
    return 'set';
}

/**
 * A uHub product → WooCommerce.
 *   SKU not in WooCommerce   → a new WooCommerce product, marked _uhub_managed (later uHub edits update it).
 *   SKU made in WooCommerce  → only linked: WooCommerce stays the truth (name, price, stock are never overwritten).
 */
function uminion_store_product_upsert($body) {
    $sku = trim((string) ($body['sku'] ?? ''));
    if (!preg_match(UMINION_STORE_SKU_PATTERN, $sku)) {
        return new WP_REST_Response(['ok' => false, 'error' => 'Bad SKU'], 400);
    }
    $uhub_id = (int) ($body['uhub_product_id'] ?? 0);
    $existing = wc_get_product_id_by_sku($sku);
    if ($existing) {
        $product = wc_get_product($existing);
        $root = $product && $product->get_parent_id() ? $product->get_parent_id() : $existing;
        if (get_post_meta($root, '_uhub_managed', true) !== '1') {
            return new WP_REST_Response(['ok' => true, 'id' => (int) $existing, 'managed' => false, 'created' => false, 'status' => $product ? $product->get_status() : 'publish']);
        }
        $owner = (int) get_post_meta($root, '_uhub_product_id', true);
        if ($owner && $uhub_id && $owner !== $uhub_id) {
            return new WP_REST_Response(['ok' => false, 'error' => 'That SKU belongs to another uHub product in WooCommerce.'], 409);
        }
        $created = false;
    } else {
        $product = new WC_Product_Simple();
        $product->set_sku($sku);
        $created = true;
    }
    $price = is_numeric($body['price'] ?? null) ? wc_format_decimal((string) $body['price'], 2) : '';
    $product->set_name(sanitize_text_field((string) ($body['name'] ?? $sku)));
    $product->set_description(wp_kses_post((string) ($body['description'] ?? '')));
    $product->set_regular_price($price);
    $product->set_status(($body['status'] ?? 'publish') === 'draft' ? 'draft' : 'publish');
    $category = uminion_store_category_id($body['category'] ?? '');
    if ($category) { $product->set_category_ids([$category]); }
    $id = $product->save();
    update_post_meta($id, '_uhub_managed', '1');
    if ($uhub_id) { update_post_meta($id, '_uhub_product_id', (string) $uhub_id); }
    $seller = (int) ($body['seller_user_id'] ?? 0);
    if ($seller > 0) { update_post_meta($id, '_uhub_seller_user_id', (string) $seller); } else { delete_post_meta($id, '_uhub_seller_user_id'); }
    uminion_store_picture($id, $body['image_url'] ?? '');
    return new WP_REST_Response(['ok' => true, 'id' => (int) $id, 'managed' => true, 'created' => $created, 'status' => $product->get_status()]);
}

/** trash → draft (hidden, kept), restore → published, delete → WooCommerce's trash. Only for products the uHub made. */
function uminion_store_product_status($body) {
    $action = (string) ($body['action'] ?? '');
    $id = (int) ($body['wc_id'] ?? 0);
    if (!$id && !empty($body['sku'])) { $id = (int) wc_get_product_id_by_sku((string) $body['sku']); }
    if (!$id) { return new WP_REST_Response(['ok' => true, 'skipped' => 'not in WooCommerce']); }
    $product = wc_get_product($id);
    if (!$product) { return new WP_REST_Response(['ok' => true, 'skipped' => 'not in WooCommerce']); }
    $root = $product->get_parent_id() ? $product->get_parent_id() : $id;
    if (get_post_meta($root, '_uhub_managed', true) !== '1') {
        // A product made in WooCommerce is managed in WooCommerce (Products screen), never hidden or deleted from the uHub.
        return new WP_REST_Response(['ok' => true, 'skipped' => 'made in WooCommerce; change it there']);
    }
    $root_product = wc_get_product($root);
    if ($action === 'trash') { $root_product->set_status('draft'); $root_product->save(); }
    elseif ($action === 'restore') {
        if (get_post_status($root) === 'trash') { wp_untrash_post($root); }
        $root_product = wc_get_product($root);
        $root_product->set_status('publish'); $root_product->save();
    } elseif ($action === 'delete') {
        // The SKU is freed so another product may use it (WooCommerce keeps the trashed product 30 days).
        $root_product->set_sku(''); $root_product->save();
        update_post_meta($root, '_uhub_deleted_sku', (string) ($body['sku'] ?? ''));
        wp_trash_post($root);
    } else { return new WP_REST_Response(['ok' => false, 'error' => 'Unknown action'], 400); }
    return new WP_REST_Response(['ok' => true, 'id' => $root, 'action' => $action]);
}

/* -------------------------------- v3.6.01 miniPatch: the Admin Hub's WooCommerce editor (README 22.021–22.023) -------------------------------- */
// uhub-api lets only the logged-in user id 1 reach these (and only from inside Docker, with a one-time code, like every route here).
// Unlike product-upsert, product-edit changes ANY product, also one made in WooCommerce: it is the admin's own edit.

function uminion_store_product_by_id($body) {
    $id = (int) ($body['wc_id'] ?? 0);
    if ($id <= 0) { return null; }
    $product = wc_get_product($id);
    if (!$product || $product->is_type('variation') || $product->get_status() === 'trash') { return null; }
    return $product;
}

function uminion_store_product_detail($product) {
    $id = $product->get_id();
    $main = (int) $product->get_image_id();
    $images = [];
    if ($main) { $images[] = ['id' => $main, 'url' => wp_get_attachment_image_url($main, 'medium'), 'main' => true]; }
    foreach ($product->get_gallery_image_ids() as $g) {
        if ((int) $g === $main) { continue; }
        $images[] = ['id' => (int) $g, 'url' => wp_get_attachment_image_url((int) $g, 'medium'), 'main' => false];
    }
    $classes = [];
    $terms = get_terms(['taxonomy' => 'product_shipping_class', 'hide_empty' => false]);
    if (is_array($terms)) { foreach ($terms as $t) { $classes[] = ['slug' => $t->slug, 'name' => $t->name]; } }
    return [
        'id' => $id,
        'type' => $product->get_type(),
        'status' => $product->get_status(),
        'name' => wp_strip_all_tags($product->get_name()),
        'slug' => $product->get_slug(),
        'sku' => (string) $product->get_sku(),
        'permalink' => get_permalink($id),
        'description' => (string) $product->get_description(),
        'short_description' => (string) $product->get_short_description(),
        'regular_price' => (string) $product->get_regular_price(),
        'sale_price' => (string) $product->get_sale_price(),
        'price' => (string) $product->get_price(),
        'price_editable' => !$product->is_type('variable') && !$product->is_type('grouped'),
        'weight' => (string) $product->get_weight(),
        'length' => (string) $product->get_length(),
        'width' => (string) $product->get_width(),
        'height' => (string) $product->get_height(),
        'shipping_class' => (string) $product->get_shipping_class(),
        'shipping_classes' => $classes,
        'virtual' => (bool) $product->is_virtual(),
        'weight_unit' => (string) get_option('woocommerce_weight_unit', 'lbs'),
        'dimension_unit' => (string) get_option('woocommerce_dimension_unit', 'in'),
        'managed' => get_post_meta($id, '_uhub_managed', true) === '1',
        'images' => $images,
    ];
}

function uminion_store_product_get($body) {
    $product = uminion_store_product_by_id($body);
    if (!$product) { return new WP_REST_Response(['ok' => false, 'error' => 'No such product in WooCommerce (or it is in the trash).'], 404); }
    return new WP_REST_Response(['ok' => true, 'product' => uminion_store_product_detail($product), 'item' => uminion_store_item($product)]);
}

function uminion_store_decimal($value) {
    $text = trim((string) $value);
    if ($text === '') { return ''; }
    return preg_match('/^\d{1,9}(\.\d{1,4})?$/', $text) ? wc_format_decimal($text) : null;
}

function uminion_store_product_edit($body) {
    $product = uminion_store_product_by_id($body);
    if (!$product) { return new WP_REST_Response(['ok' => false, 'error' => 'No such product in WooCommerce (or it is in the trash).'], 404); }
    $id = $product->get_id();
    $pictures = [];
    try {
        if (isset($body['name'])) {
            $name = sanitize_text_field((string) $body['name']);
            if ($name === '') { return new WP_REST_Response(['ok' => false, 'error' => 'The name cannot be empty.'], 400); }
            $product->set_name($name);
        }
        if (isset($body['slug']) && trim((string) $body['slug']) !== '') { $product->set_slug(sanitize_title((string) $body['slug'])); }
        if (isset($body['sku'])) {
            $sku = trim((string) $body['sku']);
            if (!preg_match(UMINION_STORE_SKU_PATTERN, $sku)) { return new WP_REST_Response(['ok' => false, 'error' => 'Bad SKU'], 400); }
            $other = (int) wc_get_product_id_by_sku($sku);
            if ($other && $other !== $id) { return new WP_REST_Response(['ok' => false, 'error' => 'Another WooCommerce product already has that SKU.'], 409); }
            $product->set_sku($sku);
        }
        if (isset($body['description'])) { $product->set_description(wp_kses_post((string) $body['description'])); }
        if (isset($body['short_description'])) { $product->set_short_description(wp_kses_post((string) $body['short_description'])); }
        $can_price = !$product->is_type('variable') && !$product->is_type('grouped');
        if ($can_price && (isset($body['regular_price']) || isset($body['sale_price']))) {
            $regular = isset($body['regular_price']) ? uminion_store_decimal($body['regular_price']) : (string) $product->get_regular_price();
            $sale = isset($body['sale_price']) ? uminion_store_decimal($body['sale_price']) : (string) $product->get_sale_price();
            if ($regular === null || $sale === null) { return new WP_REST_Response(['ok' => false, 'error' => 'Prices must be numbers like 12.50.'], 400); }
            if ($sale !== '' && $regular !== '' && (float) $sale >= (float) $regular) {
                return new WP_REST_Response(['ok' => false, 'error' => 'The sale price must be lower than the regular price.'], 400);
            }
            $product->set_regular_price($regular);
            $product->set_sale_price($sale);
        }
        foreach (['weight', 'length', 'width', 'height'] as $field) {
            if (!isset($body[$field])) { continue; }
            $value = uminion_store_decimal($body[$field]);
            if ($value === null) { return new WP_REST_Response(['ok' => false, 'error' => ucfirst($field) . ' must be a number.'], 400); }
            $product->{'set_' . $field}($value);
        }
        if (isset($body['shipping_class'])) {
            $slug = sanitize_title((string) $body['shipping_class']);
            if ($slug === '') { $product->set_shipping_class_id(0); }
            else {
                $term = get_term_by('slug', $slug, 'product_shipping_class');
                if (!$term) { return new WP_REST_Response(['ok' => false, 'error' => 'No such shipping class.'], 400); }
                $product->set_shipping_class_id((int) $term->term_id);
            }
        }
        // Pictures: remove, choose another main one, a new main one, more for the gallery. The old main picture is kept in the gallery.
        $main = (int) $product->get_image_id();
        $gallery = array_map('intval', $product->get_gallery_image_ids());
        $all = array_merge($main ? [$main] : [], $gallery);
        $removed = array_map('intval', (array) ($body['remove_image_ids'] ?? []));
        if ($removed) {
            $gallery = array_values(array_diff($gallery, $removed));
            if ($main && in_array($main, $removed, true)) { $main = 0; update_post_meta($id, '_uhub_picture_removed', '1'); }
        }
        $chosen = (int) ($body['main_image_id'] ?? 0);
        if ($chosen && in_array($chosen, $all, true) && !in_array($chosen, $removed, true)) {
            if ($main && $main !== $chosen) { $gallery[] = $main; }
            $main = $chosen;
        }
        if (!empty($body['main_image_url'])) {
            $url = (string) $body['main_image_url'];
            list($result, $attachment) = uminion_store_attach_picture($id, $url);
            $pictures[$url] = $result;
            if ($result === 'set') {
                if ($main && $main !== $attachment) { $gallery[] = $main; }
                $main = $attachment;
                update_post_meta($id, '_uhub_image_source', $url);
                delete_post_meta($id, '_uhub_picture_removed');
            }
        }
        foreach (array_slice((array) ($body['gallery_add_urls'] ?? []), 0, 10) as $url) {
            list($result, $attachment) = uminion_store_attach_picture($id, (string) $url);
            $pictures[(string) $url] = $result;
            if ($result === 'set') { $gallery[] = $attachment; }
        }
        if ($main) { delete_post_meta($id, '_uhub_picture_removed'); }
        $product->set_image_id($main ? $main : '');
        $product->set_gallery_image_ids(array_values(array_unique(array_diff($gallery, [$main]))));
        $uhub = (int) ($body['uhub_product_id'] ?? 0);
        if ($uhub > 0) { update_post_meta($id, '_uhub_product_id', (string) $uhub); }
        $product->save();
    } catch (WC_Data_Exception $e) {
        return new WP_REST_Response(['ok' => false, 'error' => substr($e->getMessage(), 0, 300)], 400);
    }
    $product = wc_get_product($id);
    return new WP_REST_Response(['ok' => true, 'product' => uminion_store_product_detail($product), 'item' => uminion_store_item($product), 'pictures' => (object) $pictures]);
}

/** "Send the rest": a WooCommerce product with no SKU and the same name as a uHub product gets the uHub product's new SKU. */
function uminion_store_product_set_sku($body) {
    $product = uminion_store_product_by_id($body);
    if (!$product) { return new WP_REST_Response(['ok' => false, 'error' => 'No such product in WooCommerce (or it is in the trash).'], 404); }
    $sku = trim((string) ($body['sku'] ?? ''));
    if (!preg_match(UMINION_STORE_SKU_PATTERN, $sku)) { return new WP_REST_Response(['ok' => false, 'error' => 'Bad SKU'], 400); }
    if ((string) $product->get_sku() !== '') { return new WP_REST_Response(['ok' => false, 'error' => 'That WooCommerce product already has a SKU.'], 409); }
    $other = (int) wc_get_product_id_by_sku($sku);
    if ($other && $other !== $product->get_id()) { return new WP_REST_Response(['ok' => false, 'error' => 'Another WooCommerce product already has that SKU.'], 409); }
    try { $product->set_sku($sku); } catch (WC_Data_Exception $e) { return new WP_REST_Response(['ok' => false, 'error' => substr($e->getMessage(), 0, 300)], 400); }
    $uhub = (int) ($body['uhub_product_id'] ?? 0);
    if ($uhub > 0) { update_post_meta($product->get_id(), '_uhub_product_id', (string) $uhub); }
    $product->save();
    return new WP_REST_Response(['ok' => true, 'item' => uminion_store_item(wc_get_product($product->get_id()))]);
}

/** "Send the rest": a WooCommerce product with no picture (or a broken one, 22.031) gets its uHub product's picture
 *  (never replaces a working one, never one the admin removed). */
function uminion_store_product_picture($body) {
    $body['mode'] = 'fix';
    $answer = uminion_store_product_picture_sync($body);
    $data = $answer->get_data();
    if (!empty($data['ok'])) {
        $map = ['repaired' => 'set', 'broken-cleared' => $data['detail_result'] ?? 'not-found'];
        $data['result'] = $map[$data['result']] ?? $data['result'];
        $answer->set_data($data);
    }
    return $answer;
}

/** Can the uHub picture be copied? 'yes' or the reason (the same words as the copy would give). Changes nothing. */
function uminion_store_picture_can_copy($image_url) {
    $source = uminion_store_picture_source($image_url);
    if (is_string($source)) { return [$source, '']; }
    if ($source['kind'] !== 'api') {
        if ($source['kind'] === 'local' && filesize($source['file']) > UMINION_STORE_PICTURE_MAX_BYTES) {
            $twin = realpath(ABSPATH . 'includesUserPictures/' . pathinfo($source['file'], PATHINFO_FILENAME) . '.webp');
            if (!$twin || !is_file($twin)) { return ['too-big', 'bigger than 20 MB and no small copy']; }
        }
        return ['yes', ''];
    }
    $tries = [$source['path']];
    if (preg_match('#^/api/uploads/(?!pictureAssets/)(.+)$#', $source['path'], $m)) {
        $tries[] = '/data/originals/' . $m[1];
        $tries[] = '/api/uploads/pictureAssets/' . $m[1] . '.webp';
    }
    $why = '';
    foreach ($tries as $try) {
        $address = uminion_store_api_base() . '/' . implode('/', array_map('rawurlencode', explode('/', ltrim($try, '/'))));
        $answer = wp_remote_head($address, ['timeout' => 10, 'redirection' => 0]);
        $code = is_wp_error($answer) ? 0 : (int) wp_remote_retrieve_response_code($answer);
        if ($code === 200) { return ['yes', '']; }
        if ($try === $source['path']) { $why = is_wp_error($answer) ? 'the uHub did not answer (' . substr($answer->get_error_message(), 0, 120) . ')' : 'the uHub answered ' . $code; }
    }
    return ['download-failed', $why];
}

/**
 * 22.031 (Salem 2026-12-17) "Fix WooCommerce pictures": one linked product. mode 'check' changes nothing; mode 'fix' repairs.
 *   main picture fine                     → 'has-picture' (never replaced: WooCommerce is the truth)
 *   main picture fine, but the shop's smaller copies are gone → 'sizes-remade' (22.035: WordPress makes them again; state 'sizes-missing')
 *   main picture's file is gone (broken)  → the uHub picture becomes the main picture → 'repaired'. When the uHub picture can't be
 *                                           copied, the broken one is taken off ('broken-cleared'), so WooCommerce shows its stand-in
 *                                           picture instead of a broken one (and the next run tries again).
 *   no main picture, the admin removed it → 'removed-by-admin' (left alone)
 *   no main picture                       → 'set'
 *   gallery pictures whose file is gone are taken out of the gallery (fix mode; counted in gallery_cleared).
 * Answers state ('ok', 'broken', 'missing', 'removed-by-admin'), result, can (check mode: 'yes' or why not) and detail.
 */
function uminion_store_product_picture_sync($body) {
    $product = uminion_store_product_by_id($body);
    if (!$product) { return new WP_REST_Response(['ok' => false, 'error' => 'No such product in WooCommerce (or it is in the trash).'], 404); }
    $id = $product->get_id();
    $fix = ($body['mode'] ?? 'check') === 'fix';
    $image_url = (string) ($body['image_url'] ?? '');
    // 22.035: leave_main = fix only what needs no uHub picture (gallery, the small copies); a missing or broken main picture is left as it is.
    $leave_main = !empty($body['leave_main']);
    $main = (int) $product->get_image_id();
    $gallery = array_map('intval', $product->get_gallery_image_ids());
    $broken_gallery = array_values(array_filter($gallery, function ($g) use ($main) { return $g !== $main && !uminion_store_attachment_ok($g); }));
    if ($main && uminion_store_attachment_ok($main)) { $state = uminion_store_attachment_sizes_ok($main) ? 'ok' : 'sizes-missing'; }
    elseif ($main) { $state = 'broken'; }
    elseif (get_post_meta($id, '_uhub_picture_removed', true) === '1') { $state = 'removed-by-admin'; }
    else { $state = 'missing'; }
    $out = ['ok' => true, 'state' => $state, 'result' => $state === 'ok' ? 'has-picture' : $state, 'detail' => '', 'broken_gallery' => count($broken_gallery), 'gallery_cleared' => 0];
    if (!$fix) {
        if ($state === 'sizes-missing') { $out['can'] = 'yes'; } // the original is there: WordPress can make the small copies again
        if ($state === 'broken' || $state === 'missing') {
            list($can, $detail) = uminion_store_picture_can_copy($image_url);
            $out['can'] = $can; $out['detail'] = $detail;
        }
        $out['item'] = uminion_store_item($product);
        return new WP_REST_Response($out);
    }
    if ($broken_gallery) {
        $product->set_gallery_image_ids(array_values(array_diff($gallery, $broken_gallery)));
        $product->save();
        $out['gallery_cleared'] = count($broken_gallery);
    }
    if ($state === 'sizes-missing') {
        // 22.035: the original is fine but the shop's smaller copies are gone: make them again (nothing is replaced or removed).
        require_once ABSPATH . 'wp-admin/includes/image.php';
        $made = wp_generate_attachment_metadata($main, (string) get_attached_file($main));
        if (is_array($made) && !empty($made)) { wp_update_attachment_metadata($main, $made); }
        $out['result'] = uminion_store_attachment_sizes_ok($main) ? 'sizes-remade' : 'sizes-failed';
    }
    if (!$leave_main && ($state === 'broken' || $state === 'missing')) {
        delete_post_meta($id, '_uhub_image_source');
        $result = uminion_store_picture($id, $image_url);
        if ($result === 'set') {
            $out['result'] = $state === 'broken' ? 'repaired' : 'set';
            if ($state === 'broken') {
                $product = wc_get_product($id);
                $product->set_gallery_image_ids(array_values(array_diff(array_map('intval', $product->get_gallery_image_ids()), [$main])));
                $product->save();
            }
        } else {
            $out['detail_result'] = $result;
            $out['result'] = $result;
            if ($state === 'broken') {
                delete_post_thumbnail($id);
                $out['result'] = 'broken-cleared';
            }
        }
        $out['detail'] = (string) ($GLOBALS['uminion_store_picture_detail'] ?? '');
    }
    $out['item'] = uminion_store_item(wc_get_product($id));
    return new WP_REST_Response($out);
}

/**
 * 22.031: WooCommerce's own stand-in picture (shown on every product with no picture). If its file is gone, every such product shows a
 * broken picture. check → 'ok' / 'built-in' / 'broken'. fix → puts WooCommerce's own placeholder file back where the media library
 * expects it ('repaired'), or else lets WooCommerce use the copy inside the plugin ('built-in-now'). Nothing else is changed.
 */
function uminion_store_picture_placeholder($body) {
    $fix = ($body['mode'] ?? 'check') === 'fix';
    $id = get_option('woocommerce_placeholder_image', 0);
    if (!is_numeric($id) || (int) $id <= 0) { return new WP_REST_Response(['ok' => true, 'state' => 'built-in']); }
    $id = (int) $id;
    if (uminion_store_attachment_ok($id)) { return new WP_REST_Response(['ok' => true, 'state' => 'ok']); }
    if (!$fix) { return new WP_REST_Response(['ok' => true, 'state' => 'broken']); }
    $file = get_post_type($id) === 'attachment' ? get_attached_file($id) : '';
    $source = function_exists('WC') ? WC()->plugin_path() . '/assets/images/placeholder-attachment.png' : '';
    if ($file && $source && is_file($source) && wp_mkdir_p(dirname($file)) && @copy($source, $file)) {
        require_once ABSPATH . 'wp-admin/includes/image.php';
        wp_update_attachment_metadata($id, wp_generate_attachment_metadata($id, $file));
        return new WP_REST_Response(['ok' => true, 'state' => 'repaired']);
    }
    update_option('woocommerce_placeholder_image', 0);
    return new WP_REST_Response(['ok' => true, 'state' => 'built-in-now']);
}

/* ------------------------------ 22.035 (Salem 2026-12-17): twins made by "Send the rest" (kept: the original) ------------------------------ */
// Salem: "I dont want twice; i want original but with picture fixed and duplicates not in there."
// A twin is a WooCommerce product that "Send the rest" made (marked _uhub_managed, SKU starting 2026_) for a uHub product that already had
// a WooCommerce product of its own under a slightly different name (made in WooCommerce, not linked). uhub-api finds the pairs by a careful
// name match; this route checks one pair and, in fix mode, keeps the ORIGINAL: the twin goes to WooCommerce's Trash (restorable for 30 days,
// never deleted for good), the original is linked to the uHub product (its own SKU, or the twin's 2026_ SKU when it had none) and takes the
// twin's seller. A twin with orders or reviews is never touched. Runs only when user id 1 presses "Fix WooCommerce pictures".

/** How many order lines point at this product (or variation). Read straight from WooCommerce's order item table. */
function uminion_store_product_order_lines($id) {
    global $wpdb;
    if (!isset($wpdb) || !is_object($wpdb)) { return 0; }
    $table = $wpdb->prefix . 'woocommerce_order_itemmeta';
    return (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$table} WHERE meta_key IN ('_product_id', '_variation_id') AND meta_value = %s", (string) (int) $id));
}

/** Reviews and comments on the product (approved or waiting). */
function uminion_store_product_reviews($id) {
    return (int) get_comments(['post_id' => (int) $id, 'count' => true, 'status' => 'all']);
}

/** One pair: mode check → can ('yes' or why not); mode fix → result 'merged' or why not. Never deletes anything for good. */
function uminion_store_duplicate_merge($body) {
    $fix = ($body['mode'] ?? 'check') === 'fix';
    $original_id = (int) ($body['original_id'] ?? 0);
    $copy_id = (int) ($body['copy_id'] ?? 0);
    $uhub = (int) ($body['uhub_product_id'] ?? 0);
    if ($original_id <= 0 || $copy_id <= 0 || $uhub <= 0 || $original_id === $copy_id) {
        return new WP_REST_Response(['ok' => false, 'error' => 'original_id, copy_id and uhub_product_id are needed'], 400);
    }
    $no = function ($can, $detail = '') { return new WP_REST_Response(['ok' => true, 'can' => $can, 'result' => $can, 'detail' => $detail]); };
    $original = wc_get_product($original_id);
    $copy = wc_get_product($copy_id);
    if (!$original || $original->is_type('variation') || $original->get_status() === 'trash') { return $no('original-gone'); }
    if (!$copy || $copy->get_status() === 'trash') { return $no('copy-gone'); }
    if (!$copy->is_type('simple')) { return $no('copy-not-simple'); }
    $copy_sku = (string) $copy->get_sku();
    if (stripos($copy_sku, '2026_') !== 0) { return $no('copy-not-2026'); }
    if (get_post_meta($copy_id, '_uhub_managed', true) !== '1') { return $no('copy-made-in-woocommerce'); }
    $copy_owner = (int) get_post_meta($copy_id, '_uhub_product_id', true);
    if ($copy_owner && $copy_owner !== $uhub) { return $no('copy-other-uhub'); }
    if (get_post_meta($original_id, '_uhub_managed', true) === '1') { return $no('original-made-by-uhub'); }
    $original_owner = (int) get_post_meta($original_id, '_uhub_product_id', true);
    if ($original_owner && $original_owner !== $uhub) { return $no('original-other-uhub'); }
    $lines = uminion_store_product_order_lines($copy_id);
    if ($lines > 0) { return $no('copy-has-orders', $lines . ' order line' . ($lines === 1 ? '' : 's')); }
    $reviews = uminion_store_product_reviews($copy_id);
    if ($reviews > 0) { return $no('copy-has-reviews', $reviews . ' review' . ($reviews === 1 ? '' : 's')); }
    $original_sku = trim((string) $original->get_sku());
    $sku = $original_sku !== '' ? $original_sku : $copy_sku;
    $out = ['ok' => true, 'can' => 'yes', 'result' => 'can-merge', 'sku' => $sku, 'original_had_sku' => $original_sku !== '', 'detail' => ''];
    if (!$fix) {
        $out['original'] = uminion_store_item($original);
        $out['copy'] = uminion_store_item($copy);
        return new WP_REST_Response($out);
    }
    // The twin: remember what it was, free its SKU (so the original may take it) and move it to WooCommerce's Trash.
    $copy_status = $copy->get_status();
    update_post_meta($copy_id, '_uhub_duplicate_of', (string) $original_id);
    update_post_meta($copy_id, '_uhub_deleted_sku', $copy_sku);
    $copy->set_sku('');
    $copy->save();
    wp_trash_post($copy_id);
    if ($original_sku === '') {
        try {
            $original->set_sku($sku);
            $original->save();
        } catch (Throwable $e) {
            // Put the twin back exactly as it was, so nothing is lost.
            wp_untrash_post($copy_id);
            $back = wc_get_product($copy_id);
            if ($back) { $back->set_status($copy_status); $back->set_sku($copy_sku); $back->save(); }
            delete_post_meta($copy_id, '_uhub_duplicate_of');
            delete_post_meta($copy_id, '_uhub_deleted_sku');
            return $no('sku-failed', substr($e->getMessage(), 0, 200));
        }
    }
    update_post_meta($original_id, '_uhub_product_id', (string) $uhub);
    $seller = (int) get_post_meta($copy_id, '_uhub_seller_user_id', true);
    if ($seller > 0) { update_post_meta($original_id, '_uhub_seller_user_id', (string) $seller); }
    $out['result'] = 'merged';
    $out['original'] = uminion_store_item(wc_get_product($original_id));
    $trashed = wc_get_product($copy_id);
    if ($trashed) { $out['copy'] = uminion_store_item($trashed); }
    return new WP_REST_Response($out);
}

/* ------------------------------------------------------------------ orders ------------------------------------------------------------------ */

function uminion_store_order($body) {
    $order = wc_get_order((int) ($body['id'] ?? 0));
    if (!$order || $order->get_type() !== 'shop_order') { return new WP_REST_Response(['ok' => true, 'order' => null]); }
    $lines = [];
    foreach ($order->get_items('line_item') as $item_id => $item) {
        $product = $item->get_product();
        $root = $product ? ($product->get_parent_id() ? $product->get_parent_id() : $product->get_id()) : 0;
        $uhub_id = $root ? (int) get_post_meta($root, '_uhub_product_id', true) : 0;
        $seller = $root ? (int) get_post_meta($root, '_uhub_seller_user_id', true) : 0;
        $lines[] = [
            'item_id' => (int) $item_id,
            'product_id' => (int) $item->get_product_id(),
            'variation_id' => (int) $item->get_variation_id(),
            'sku' => $product ? (string) $product->get_sku() : '',
            'name' => wp_strip_all_tags($item->get_name()),
            'quantity' => (int) $item->get_quantity(),
            'total' => (string) $item->get_total(),
            'total_tax' => (string) $item->get_total_tax(),
            'refunded_total' => (string) $order->get_total_refunded_for_item($item_id),
            'refunded_qty' => abs((int) $order->get_qty_refunded_for_item($item_id)),
            'uhub_product_id' => $uhub_id > 0 ? $uhub_id : null,
            'seller_user_id' => $seller > 0 ? $seller : null,
            'pixeltickets' => uminion_store_pixeltickets_of($product),
            'uniontokens' => uminion_store_uniontokens_of($product), // 22.082
        ];
    }
    $created = $order->get_date_created();
    $paid = $order->get_date_paid();
    $uhub_user = (int) $order->get_meta('_uhub_user_id');
    return new WP_REST_Response(['ok' => true, 'order' => [
        'id' => $order->get_id(),
        'status' => $order->get_status(),
        'is_paid' => (bool) $order->is_paid(),
        'currency' => $order->get_currency(),
        'total' => (string) $order->get_total(),
        'total_tax' => (string) $order->get_total_tax(),
        'shipping_total' => (string) $order->get_shipping_total(),
        'shipping_tax' => (string) $order->get_shipping_tax(),
        'total_refunded' => (string) $order->get_total_refunded(),
        'payment_method' => (string) $order->get_payment_method(),
        // 22.047 (Salem: the seller pays the card fee): Stripe's real fee for this order, saved by the WooCommerce Stripe plugin ('' until known).
        'stripe_fee' => (string) $order->get_meta('_stripe_fee'),
        'date_created' => $created ? $created->date('c') : null,
        'date_paid' => $paid ? $paid->date('c') : null,
        'uhub_user_id' => $uhub_user > 0 ? $uhub_user : null,
        'delivered' => $order->get_meta('_uhub_delivered') === '1',
        'lines' => $lines,
        // Asked for only when a seller opens their Sales Section (never stored by the uHub): where to send the item.
        'ship_to' => !empty($body['ship_to']) ? uminion_store_ship_to($order) : null,
    ]]);
}

/** The shipping address (or the billing address when the order has no shipping address), as plain text lines. */
function uminion_store_ship_to($order) {
    $kind = trim((string) $order->get_shipping_address_1()) !== '' ? 'shipping' : 'billing';
    $get = function ($field) use ($order, $kind) {
        $method = 'get_' . $kind . '_' . $field;
        return method_exists($order, $method) ? trim(wp_strip_all_tags((string) $order->$method())) : '';
    };
    $name = trim($get('first_name') . ' ' . $get('last_name'));
    $city_line = trim($get('city') . ($get('state') !== '' ? ', ' . $get('state') : '') . ' ' . $get('postcode'));
    $lines = array_values(array_filter([$name, $get('company'), $get('address_1'), $get('address_2'), $city_line, $get('country')], 'strlen'));
    $phone = $kind === 'shipping' ? $get('phone') : '';
    if ($phone === '') { $phone = trim(wp_strip_all_tags((string) $order->get_billing_phone())); }
    return ['lines' => $lines, 'phone' => $phone];
}

/**
 * README 21.026 (Salem H): user id 1 denied a member's sale, so the buyer gets that sale's whole amount back (the item, its tax and
 * its share of shipping), through the order's own payment method (Stripe). uhub-api logged the denial before calling this, and
 * never calls it again by itself: if the refund fails, user 1 decides (Refund again, or refund by hand in WooCommerce → Orders).
 */
function uminion_store_refund_line($body) {
    $order = wc_get_order((int) ($body['order_id'] ?? 0));
    $item_id = (int) ($body['item_id'] ?? 0);
    $amount = round(((int) ($body['amount_cents'] ?? 0)) / 100, 2);
    if (!$order || $order->get_type() !== 'shop_order') { return new WP_REST_Response(['ok' => false, 'error' => 'No such order'], 404); }
    $item = $order->get_item($item_id);
    if (!$item || $item->get_type() !== 'line_item') { return new WP_REST_Response(['ok' => false, 'error' => 'That item is not in this order'], 404); }
    if ($amount <= 0) { return new WP_REST_Response(['ok' => false, 'error' => 'Nothing to refund'], 400); }
    $left = (float) $order->get_remaining_refund_amount();
    if ($amount > $left + 0.001) {
        return new WP_REST_Response(['ok' => false, 'error' => sprintf('Only %s is left to refund on order #%d.', wc_format_decimal($left, 2), $order->get_id())], 409);
    }
    $qty = max(0, (int) $item->get_quantity() - abs((int) $order->get_qty_refunded_for_item($item_id)));
    $refund = wc_create_refund([
        'order_id' => $order->get_id(),
        'amount' => $amount,
        'reason' => sanitize_text_field((string) ($body['reason'] ?? 'Sale not approved by the Union')),
        'line_items' => [$item_id => ['qty' => $qty, 'refund_total' => max(0, (float) $item->get_total() - (float) $order->get_total_refunded_for_item($item_id))]],
        'refund_payment' => true,
        'restock_items' => true,
    ]);
    if (is_wp_error($refund)) { return new WP_REST_Response(['ok' => false, 'error' => $refund->get_error_message()], 502); }
    $order->add_order_note(sprintf('uHub: sale not approved by user id 1, %s refunded to the buyer (item %d).', wc_format_decimal($amount, 2), $item_id));
    return new WP_REST_Response(['ok' => true, 'refund_id' => (int) $refund->get_id()]);
}

function uminion_store_orders_changed($body) {
    $since = strtotime((string) ($body['since'] ?? ''));
    if (!$since) { $since = time() - 30 * DAY_IN_SECONDS; }
    $ids = wc_get_orders([
        'type' => 'shop_order',
        'limit' => 1000,
        'return' => 'ids',
        'date_modified' => '>' . ($since - 60),
        'orderby' => 'modified',
        'order' => 'ASC',
    ]);
    return new WP_REST_Response(['ok' => true, 'ids' => array_map('intval', (array) $ids)]);
}

function uminion_store_order_note($body) {
    $order = wc_get_order((int) ($body['id'] ?? 0));
    if (!$order) { return new WP_REST_Response(['ok' => false, 'error' => 'No such order'], 404); }
    if (!empty($body['delivered']) && $order->get_meta('_uhub_delivered') !== '1') {
        $order->update_meta_data('_uhub_delivered', '1');
        $order->add_order_note(sanitize_text_field((string) ($body['note'] ?? 'uHub: delivered.')));
        $order->save();
    }
    return new WP_REST_Response(['ok' => true]);
}

/* ------------------------------------------------------------------ nudges to uhub-api ------------------------------------------------------------------ */

function uminion_store_nudge($type, $id) {
    if (!empty($GLOBALS['uminion_store_quiet'])) { return; }
    wp_remote_post(uminion_store_api_base() . '/api/store/internal/event', [
        'timeout' => 1,
        'blocking' => false,
        'redirection' => 0,
        'headers' => ['Content-Type' => 'application/json'],
        'body' => wp_json_encode(['type' => $type, 'id' => (int) $id]),
    ]);
}
add_action('woocommerce_order_status_changed', function ($id) { uminion_store_nudge('order.status', $id); }, 20, 1);
add_action('woocommerce_payment_complete', function ($id) { uminion_store_nudge('order.paid', $id); }, 20, 1);
add_action('woocommerce_order_refunded', function ($id) { uminion_store_nudge('order.refunded', $id); }, 20, 1);
add_action('woocommerce_new_product', function ($id) { uminion_store_nudge('product.created', $id); }, 20, 1);
add_action('woocommerce_update_product', function ($id) { uminion_store_nudge('product.updated', $id); }, 20, 1);
add_action('woocommerce_update_product_variation', function ($id) { uminion_store_nudge('product.updated', $id); }, 20, 1);
add_action('trashed_post', function ($id) { if (get_post_type($id) === 'product') { uminion_store_nudge('product.trashed', $id); } }, 20, 1);

/* ------------------------------------------------------------------ checkout: who is buying ------------------------------------------------------------------ */

/** The uHub account of the person at the checkout (from their uHub login cookie, checked by uhub-api), or 0. */
function uminion_store_uhub_user_id() {
    static $cached = null;
    if ($cached !== null) { return $cached; }
    $cached = 0;
    $token = isset($_COOKIE['token']) ? (string) $_COOKIE['token'] : '';
    if ($token === '' || strlen($token) > 4096 || !preg_match('/^[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+$/', $token)) { return $cached; }
    $response = wp_remote_get(uminion_store_api_base() . '/api/auth/me', [
        'timeout' => 5,
        'redirection' => 0,
        'headers' => ['Cookie' => 'token=' . $token, 'Accept' => 'application/json'],
    ]);
    if (is_wp_error($response) || (int) wp_remote_retrieve_response_code($response) !== 200) { return $cached; }
    $me = json_decode(wp_remote_retrieve_body($response), true);
    $cached = is_array($me) ? max(0, (int) ($me['id'] ?? 0)) : 0;
    return $cached;
}

function uminion_store_cart_has_pixeltickets() {
    if (!function_exists('WC') || !WC()->cart) { return false; }
    foreach (WC()->cart->get_cart() as $line) {
        // 22.082: unionTokens go into the uHub account too, so they need a logged-in member like PixelTickets.
        if (!empty($line['data']) && (uminion_store_pixeltickets_of($line['data']) > 0 || uminion_store_uniontokens_of($line['data']) > 0)) { return true; }
    }
    return false;
}

function uminion_store_tag_order($order) {
    $user = uminion_store_uhub_user_id();
    if ($user > 0) { $order->update_meta_data('_uhub_user_id', (string) $user); }
}
add_action('woocommerce_checkout_create_order', function ($order) { uminion_store_tag_order($order); }, 10, 1);
add_action('woocommerce_store_api_checkout_update_order_meta', function ($order) { uminion_store_tag_order($order); }, 10, 1);

// ~~const UMINION_STORE_LOGIN_FOR_TICKETS = 'PixelTickets go into your uHub account, so please log in to the uHub before you buy them.';~~ (22.082: + unionTokens)
const UMINION_STORE_LOGIN_FOR_TICKETS = 'PixelTickets and unionTokens go into your uHub account, so please log in to the uHub before you buy them.';
add_action('woocommerce_after_checkout_validation', function ($data, $errors) {
    if (uminion_store_cart_has_pixeltickets() && uminion_store_uhub_user_id() <= 0) { $errors->add('uminion_login', UMINION_STORE_LOGIN_FOR_TICKETS); }
}, 10, 2);
add_action('woocommerce_store_api_checkout_update_order_from_request', function ($order, $request) {
    if (uminion_store_cart_has_pixeltickets() && uminion_store_uhub_user_id() <= 0
        && class_exists('\Automattic\WooCommerce\StoreApi\Exceptions\RouteException')) {
        throw new \Automattic\WooCommerce\StoreApi\Exceptions\RouteException('uminion_login', UMINION_STORE_LOGIN_FOR_TICKETS, 400);
    }
}, 10, 2);

/* 22.062 (Salem): "Every every every potential customer that wants to buy anything (except pixel tickets) must be able to purchase and
 * checkout without logging in." uHub accounts are not WordPress accounts, so every buyer reaches WooCommerce's checkout as a guest:
 * WooCommerce's own setting "Allow customers to place orders without an account" is kept on here, whatever the settings page says.
 * A guest's order is tied to the buyer's email only (WooCommerce emails the receipt and order updates); it has no _uhub_user_id.
 * PixelTickets stay for logged-in members: refused when added to the cart and again at checkout (above). */
add_filter('pre_option_woocommerce_enable_guest_checkout', function () { return 'yes'; });
add_filter('woocommerce_add_to_cart_validation', function ($passed, $product_id, $quantity, $variation_id = 0) {
    if (!$passed || !function_exists('wc_get_product')) { return $passed; }
    $product = wc_get_product($variation_id ? $variation_id : $product_id);
    if ($product && (uminion_store_pixeltickets_of($product) > 0 || uminion_store_uniontokens_of($product) > 0) && uminion_store_uhub_user_id() <= 0) {
        if (function_exists('wc_add_notice')) { wc_add_notice(UMINION_STORE_LOGIN_FOR_TICKETS, 'error'); }
        return false;
    }
    return $passed;
}, 10, 4);

/* 22.063 (Salem, 2026-12-23: "yes"): on a shared device WooCommerce remembers the last name, email and address typed at checkout (in this
 * browser's WooCommerce session, about two days), so the next person could see them filled in. When someone logs out of the uHub, the
 * uHub calls this route and WooCommerce forgets this browser's session: the remembered checkout details and the WooCommerce cart (the
 * uHub's own Main Cart is untouched). It acts only on the caller's own session cookie and returns nothing about it, so it needs no login.
 * Refused from other websites, so another page can't empty a visitor's checkout. */
add_action('rest_api_init', function () {
    register_rest_route('uminion/v1', '/forget-checkout', [
        'methods' => 'POST',
        'permission_callback' => '__return_true',
        'callback' => 'uminion_store_forget_checkout',
    ]);
});

function uminion_store_forget_checkout(WP_REST_Request $request) {
    $origin = (string) $request->get_header('origin');
    if ($origin !== '') {
        $home = wp_parse_url(home_url(), PHP_URL_HOST);
        $from = wp_parse_url($origin, PHP_URL_HOST);
        $bare = function ($host) { return preg_replace('/^www\./i', '', strtolower((string) $host)); };
        if (!$from || $bare($from) !== $bare($home)) {
            return new WP_REST_Response(['ok' => false], 403);
        }
    }
    if (!uminion_store_wc_ready()) { return new WP_REST_Response(['ok' => true, 'forgot' => false]); }
    if (!WC()->session && method_exists(WC(), 'initialize_session')) { WC()->initialize_session(); }
    if (WC()->session && method_exists(WC()->session, 'destroy_session')) {
        WC()->session->destroy_session(); // deletes the stored session (checkout details + cart) and clears its cookie
    }
    $response = new WP_REST_Response(['ok' => true, 'forgot' => true]);
    $response->header('Cache-Control', 'no-store');
    return $response;
}

/* ------------------------------------------------------------------ checkout inside the uHub's side panel ------------------------------------------------------------------ */

/** On the cart/checkout pages: when shown inside the uHub's right-side panel (an iframe), hide the site header and footer,
 *  and tell the panel when the order is placed. Outside the panel nothing changes. */
add_action('wp_head', function () {
    if (!function_exists('is_checkout') || !(is_checkout() || is_cart())) { return; }
    $received = function_exists('is_wc_endpoint_url') && is_wc_endpoint_url('order-received');
    ?>
<script>(function(){if(window.top===window.self)return;document.documentElement.className+=' uhub-in-panel';<?php if ($received) : ?>try{window.parent.postMessage({type:'uminion-order-received'},window.location.origin);}catch(e){}<?php endif; ?>})();</script>
<style>
html.uhub-in-panel #masthead,html.uhub-in-panel .site-header,html.uhub-in-panel #colophon,html.uhub-in-panel .site-footer,
html.uhub-in-panel .ast-above-header-wrap,html.uhub-in-panel .ast-below-header-wrap,html.uhub-in-panel #wpadminbar{display:none!important}
html.uhub-in-panel{margin-top:0!important}html.uhub-in-panel body{background:#fff}
html.uhub-in-panel .site-content>.ast-container{padding:12px!important;max-width:100%!important}
</style>
    <?php
}, 5);

/* ------------------------------------------------------------------ cart links by SKU (21.014, Quest 15) ------------------------------------------------------------------ */

/** Old uHub cart buttons link to /cart/?add-to-cart=<SKU>, but WooCommerce's own add-to-cart only understands product ids.
 *  Before WooCommerce handles the link (wp_loaded, priority 20), a SKU is swapped for its product id. A variation SKU also
 *  fills in its parent and options. An unknown SKU is left alone, so WooCommerce shows its usual "cannot be added" notice. */
add_action('wp_loaded', function () {
    if (!isset($_REQUEST['add-to-cart']) || !function_exists('wc_get_product_id_by_sku')) { return; }
    $wanted = sanitize_text_field(wp_unslash($_REQUEST['add-to-cart']));
    if ($wanted === '' || ctype_digit($wanted) || !preg_match(UMINION_STORE_SKU_PATTERN, $wanted)) { return; }
    $id = (int) wc_get_product_id_by_sku($wanted);
    if ($id <= 0) { return; }
    $product = wc_get_product($id);
    if (!$product) { return; }
    if ($product->is_type('variation')) {
        $_REQUEST['add-to-cart'] = $_GET['add-to-cart'] = (string) $product->get_parent_id();
        $_REQUEST['variation_id'] = $_GET['variation_id'] = (string) $id;
        foreach ($product->get_variation_attributes() as $name => $value) {
            if ($value !== '' && !isset($_REQUEST[$name])) { $_REQUEST[$name] = $_GET[$name] = $value; }
        }
    } else {
        $_REQUEST['add-to-cart'] = $_GET['add-to-cart'] = (string) $id;
    }
}, 1);
