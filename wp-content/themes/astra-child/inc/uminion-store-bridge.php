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
    return preg_match('/^PIXELTICKETS?-(\d{1,6})$/i', (string) $product->get_sku(), $m) ? (int) $m[1] : 0;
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

/** Copies a uHub product picture (only uHub's own /api/uploads/... pictures) into the WordPress media library, once per picture. */
function uminion_store_picture($product_id, $image_url) {
    $image_url = (string) $image_url;
    if ($image_url === '' || !preg_match('#^/api/uploads/[A-Za-z0-9._-]{1,200}$#', $image_url)) { return; }
    if (get_post_meta($product_id, '_uhub_image_source', true) === $image_url) { return; }
    require_once ABSPATH . 'wp-admin/includes/file.php';
    require_once ABSPATH . 'wp-admin/includes/media.php';
    require_once ABSPATH . 'wp-admin/includes/image.php';
    $tmp = download_url(uminion_store_api_base() . $image_url, 20);
    if (is_wp_error($tmp)) { return; }
    $file = ['name' => basename($image_url), 'tmp_name' => $tmp];
    $attachment = media_handle_sideload($file, $product_id);
    if (is_wp_error($attachment)) { @unlink($tmp); return; }
    set_post_thumbnail($product_id, $attachment);
    update_post_meta($product_id, '_uhub_image_source', $image_url);
}

/**
 * A uHub product → WooCommerce.
 *   SKU not in WooCommerce   → a new WooCommerce product, marked _uhub_managed (later uHub edits update it).
 *   SKU made in WooCommerce  → only linked: WooCommerce stays the truth (name, price, stock are never overwritten).
 */
function uminion_store_product_upsert($body) {
    $sku = trim((string) ($body['sku'] ?? ''));
    if (!preg_match('/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/', $sku)) {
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
        if (!empty($line['data']) && uminion_store_pixeltickets_of($line['data']) > 0) { return true; }
    }
    return false;
}

function uminion_store_tag_order($order) {
    $user = uminion_store_uhub_user_id();
    if ($user > 0) { $order->update_meta_data('_uhub_user_id', (string) $user); }
}
add_action('woocommerce_checkout_create_order', function ($order) { uminion_store_tag_order($order); }, 10, 1);
add_action('woocommerce_store_api_checkout_update_order_meta', function ($order) { uminion_store_tag_order($order); }, 10, 1);

const UMINION_STORE_LOGIN_FOR_TICKETS = 'PixelTickets go into your uHub account, so please log in to the uHub before you buy them.';
add_action('woocommerce_after_checkout_validation', function ($data, $errors) {
    if (uminion_store_cart_has_pixeltickets() && uminion_store_uhub_user_id() <= 0) { $errors->add('uminion_login', UMINION_STORE_LOGIN_FOR_TICKETS); }
}, 10, 2);
add_action('woocommerce_store_api_checkout_update_order_from_request', function ($order, $request) {
    if (uminion_store_cart_has_pixeltickets() && uminion_store_uhub_user_id() <= 0
        && class_exists('\Automattic\WooCommerce\StoreApi\Exceptions\RouteException')) {
        throw new \Automattic\WooCommerce\StoreApi\Exceptions\RouteException('uminion_login', UMINION_STORE_LOGIN_FOR_TICKETS, 400);
    }
}, 10, 2);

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
    if ($wanted === '' || ctype_digit($wanted) || !preg_match('/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/', $wanted)) { return; }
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
