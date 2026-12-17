<?php
// README 22.031: runs the real wp-content/themes/astra-child/inc/uminion-store-bridge.php against stand-in WordPress functions,
// to check picture finding, the uHub download and "Fix WooCommerce pictures" (check + fix). Run by tests/store-pictures-22031.test.mjs.
// Prints "OK <count>" and exits 0, or prints the first failure and exits 1.
$root = sys_get_temp_dir() . '/uminion-bridge-' . getmypid();
@mkdir($root . '/wp-admin/includes', 0777, true);
foreach (['file', 'media', 'image'] as $f) { file_put_contents("$root/wp-admin/includes/$f.php", "<?php\n"); }
foreach (['includesUserPictures', 'StoreProductsAndImagery', 'uploads', 'wp-content/uploads/2025/12'] as $d) { @mkdir("$root/$d", 0777, true); }
file_put_contents("$root/includesUserPictures/Scarf Front, #2 (red).webp", 'RIFF-webp');
file_put_contents("$root/includesUserPictures/BigPoster.webp", 'RIFF-small-webp');
file_put_contents("$root/uploads/legacy hat.png", 'PNG');
file_put_contents("$root/outside.png", 'PNG');
$big = fopen("$root/StoreProductsAndImagery/BigPoster.png", 'w'); fseek($big, 21 * 1024 * 1024); fwrite($big, 'x'); fclose($big);
define('ABSPATH', $root . '/');

class WP_Error { public $m; function __construct($c = '', $m = '') { $this->m = $m; } function get_error_message() { return $this->m; } }
class WP_REST_Response { private $d; private $s; function __construct($d = null, $s = 200) { $this->d = $d; $this->s = $s; }
  function get_data() { return $this->d; } function set_data($d) { $this->d = $d; } function get_status() { return $this->s; } }
class WC_Data_Exception extends Exception {}
class FakeProduct {
  public $id; public $image = 0; public $gallery = []; public $saved = 0;
  function __construct($id) { $this->id = $id; }
  function get_id() { return $this->id; } function get_parent_id() { return 0; } function get_type() { return 'simple'; }
  function is_type($t) { return $t === 'simple'; } function get_status() { return 'publish'; } function get_sku() { return 'SKU' . $this->id; }
  function get_name() { return 'Product ' . $this->id; } function get_price() { return '5'; } function get_regular_price() { return '5'; }
  function get_sale_price() { return ''; } function get_stock_status() { return 'instock'; } function managing_stock() { return false; }
  function is_purchasable() { return true; } function is_virtual() { return false; }
  function get_image_id() { return $GLOBALS['thumbs'][$this->id] ?? 0; }
  function get_gallery_image_ids() { return $this->gallery; } function set_gallery_image_ids($ids) { $this->gallery = $ids; }
  function save() { $this->saved++; return $this->id; }
}
$GLOBALS['meta'] = []; $GLOBALS['thumbs'] = []; $GLOBALS['attachments'] = []; $GLOBALS['products'] = []; $GLOBALS['requests'] = [];
$GLOBALS['uhub_files'] = []; $GLOBALS['options'] = []; $GLOBALS['next_attachment'] = 7000;
function add_action() {} function register_rest_route() {}
function home_url($p = '') { return 'https://www.uminion.com' . $p; }
function wp_parse_url($u, $c = -1) { return parse_url($u, $c); }
function is_wp_error($x) { return $x instanceof WP_Error; }
function get_post_meta($id, $k, $single = false) { return $GLOBALS['meta'][$id][$k] ?? ''; }
function update_post_meta($id, $k, $v) { $GLOBALS['meta'][$id][$k] = $v; return true; }
function delete_post_meta($id, $k) { unset($GLOBALS['meta'][$id][$k]); return true; }
function get_post_type($id) { return isset($GLOBALS['attachments'][$id]) ? 'attachment' : false; }
function get_attached_file($id) { return $GLOBALS['attachments'][$id] ?? false; }
function attachment_url_to_postid($u) { foreach ($GLOBALS['attachments'] as $id => $f) { if (home_url('/wp-content/uploads/' . basename($f)) === $u) return $id; } return 0; }
function get_posts($q) { $out = []; foreach ($GLOBALS['meta'] as $id => $m) { if (isset($GLOBALS['attachments'][$id]) && ($m[$q['meta_key']] ?? null) === $q['meta_value']) $out[] = $id; } return $out; }
function wp_tempnam($n = '') { return tempnam(sys_get_temp_dir(), 'umi'); }
function wp_remote_get($url, $args) {
  $GLOBALS['requests'][] = ['GET', $url, $args];
  $path = rawurldecode(substr($url, strlen('http://uhub-api:4001')));
  if (($args['redirection'] ?? 5) !== 0) { return new WP_Error('x', 'redirects must be off'); }
  if (!isset($GLOBALS['uhub_files'][$path])) { return ['response' => ['code' => 404]]; }
  file_put_contents($args['filename'], $GLOBALS['uhub_files'][$path]);
  return ['response' => ['code' => 200]];
}
function wp_remote_head($url, $args) { $GLOBALS['requests'][] = ['HEAD', $url, $args];
  return ['response' => ['code' => isset($GLOBALS['uhub_files'][rawurldecode(substr($url, strlen('http://uhub-api:4001')))]) ? 200 : 404]]; }
function download_url() { throw new Exception('download_url refuses http://uhub-api:4001 (private address, port 4001): must not be used'); }
function wp_remote_retrieve_response_code($a) { return $a['response']['code']; }
function wp_check_filetype_and_ext($tmp, $name) { return ['type' => preg_match('/\.(png|webp|jpe?g|gif)$/i', $name) ? 'image/x' : false]; }
function sanitize_file_name($n) { return preg_replace('/[^A-Za-z0-9._-]+/', '-', $n); }
function media_handle_sideload($file, $pid) {
  $id = ++$GLOBALS['next_attachment'];
  $dest = ABSPATH . 'wp-content/uploads/2025/12/' . $id . '-' . $file['name'];
  rename($file['tmp_name'], $dest); $GLOBALS['attachments'][$id] = $dest; return $id;
}
function set_post_thumbnail($pid, $aid) { $GLOBALS['thumbs'][$pid] = $aid; }
function get_post_thumbnail_id($pid) { return $GLOBALS['thumbs'][$pid] ?? 0; }
function delete_post_thumbnail($pid) { unset($GLOBALS['thumbs'][$pid]); }
function wc_get_product($id) { return $GLOBALS['products'][$id] ?? false; }
function wp_get_post_terms() { return []; } function get_permalink($id) { return "https://www.uminion.com/product/$id/"; }
function wp_strip_all_tags($t) { return strip_tags($t); }
function wp_get_attachment_image_url($id) { return 'https://www.uminion.com/wp-content/uploads/' . basename((string) ($GLOBALS['attachments'][$id] ?? '')); }
function get_option($k, $d = false) { return $GLOBALS['options'][$k] ?? $d; }
function update_option($k, $v) { $GLOBALS['options'][$k] = $v; }
function wp_mkdir_p($d) { return is_dir($d) || mkdir($d, 0777, true); }
function wp_generate_attachment_metadata($id, $f) { return []; } function wp_update_attachment_metadata($id, $m) { return true; }
class FakeWC { function plugin_path() { return ABSPATH . 'wp-content/plugins/woocommerce'; } }
function WC() { return new FakeWC(); }
function getenv_stub() {}
putenv('UMINION_UHUB_API_INTERNAL=http://uhub-api:4001');

require __DIR__ . '/../../../wp-content/themes/astra-child/inc/uminion-store-bridge.php';

$count = 0;
function check($ok, $what) { global $count; if (!$ok) { echo "FAIL: $what\n"; exit(1); } $count++; }
function same($a, $b, $what) { check($a === $b, $what . ' (got ' . json_encode($a) . ', wanted ' . json_encode($b) . ')'); }

// --- SKUs with commas (17 "Bad SKU" in Salem's first run)
check(preg_match(UMINION_STORE_SKU_PATTERN, 'iArt06,505.02.01A') === 1, 'a comma SKU is allowed');
check(preg_match(UMINION_STORE_SKU_PATTERN, ',iArt') === 0, 'a SKU still starts with a letter or number');
check(preg_match(UMINION_STORE_SKU_PATTERN, 'a b') === 0, 'no spaces in a SKU');

// --- where a picture lives
$src = uminion_store_picture_source('/api/uploads/1702000000000-iArt06,505.02.01A Front (1).png');
same($src, ['kind' => 'api', 'path' => '/api/uploads/1702000000000-iArt06,505.02.01A Front (1).png'], 'an old upload name with a comma, space and brackets');
same(uminion_store_picture_source('/api/uploads/1702-Sister%20Union%20%2306.jpg')['path'] ?? null, '/api/uploads/1702-Sister Union #06.jpg', 'a %-encoded address');
same(uminion_store_picture_source('https://www.uminion.com/api/uploads/a.png?v=3')['path'] ?? null, '/api/uploads/a.png', 'our full address');
same(uminion_store_picture_source('http://localhost:4001/api/uploads/a.png')['path'] ?? null, '/api/uploads/a.png', 'a localhost address uses only its path');
same(uminion_store_picture_source('api/uploads/a.png')['path'] ?? null, '/api/uploads/a.png', 'saved without the first slash');
same(uminion_store_picture_source('/data/broadcast-images/b.webp')['path'] ?? null, '/data/broadcast-images/b.webp', 'UnionNews pictures');
same(uminion_store_picture_source('https://evil.example/x.png'), 'outside', 'other websites are never fetched');
same(uminion_store_picture_source('/api/uploads/../database.sqlite'), 'not-found', '.. is refused');
same(uminion_store_picture_source('/api/uploads/a.php'), 'not-a-picture', 'only pictures');
same(uminion_store_picture_source("/api/uploads/a\n.png"), 'not-found', 'control characters are refused');
$local = uminion_store_picture_source('/includesUserPictures/Scarf%20Front,%20%232%20(red).webp');
same($local['kind'] ?? null, 'local', 'an includesUserPictures file with a comma, # and brackets');
same(uminion_store_picture_source('/uploads/legacy hat.png')['kind'] ?? null, 'local', 'the old /uploads folder on WordPress');
same(uminion_store_picture_source('/includesUserPictures/nope.webp'), 'not-found', 'a missing local file');
same(uminion_store_picture_source('/includesUserPictures/../outside.png'), 'not-found', 'never outside the folder');

// --- the uHub download: wp_remote_get on the inside address, redirects off, original → /data/originals → WebP copy
$GLOBALS['uhub_files']['/api/uploads/pictureAssets/old, name.png.webp'] = 'RIFF';
list($tmp, $name) = uminion_store_fetch_uhub_picture('/api/uploads/old, name.png');
check($tmp && is_file($tmp), 'the WebP copy is used when the original is gone');
same($name, 'old, name.png.webp', 'the copy keeps its name');
same(count(array_filter($GLOBALS['requests'], fn($r) => $r[0] === 'GET')), 3, 'tried the original, /data/originals, then the copy');
check(strpos($GLOBALS['requests'][0][1], 'old%2C%20name.png') !== false, 'each part of the address is encoded');
@unlink($tmp);
list($tmp, $why) = uminion_store_fetch_uhub_picture('/api/uploads/gone.png');
same($tmp, null, 'nothing anywhere');
same($why, 'the uHub answered 404', 'the reason names the uHub answer');

// --- one linked product at a time
$GLOBALS['uhub_files']['/api/uploads/hat, red.png'] = 'PNG';
$p1 = $GLOBALS['products'][101] = new FakeProduct(101);                          // no picture
$p2 = $GLOBALS['products'][102] = new FakeProduct(102);                          // broken main picture + a broken gallery picture
$GLOBALS['attachments'][50] = ABSPATH . 'wp-content/uploads/2025/12/gone.png';   // file is not there
$GLOBALS['attachments'][51] = ABSPATH . 'wp-content/uploads/2025/12/gone2.png';
$GLOBALS['thumbs'][102] = 50; $p2->gallery = [50, 51];
$p3 = $GLOBALS['products'][103] = new FakeProduct(103);                          // working picture
file_put_contents(ABSPATH . 'wp-content/uploads/2025/12/fine.png', 'PNG');
$GLOBALS['attachments'][52] = ABSPATH . 'wp-content/uploads/2025/12/fine.png'; $GLOBALS['thumbs'][103] = 52;
$p4 = $GLOBALS['products'][104] = new FakeProduct(104); update_post_meta(104, '_uhub_picture_removed', '1');  // removed on purpose
$p5 = $GLOBALS['products'][105] = new FakeProduct(105);                          // broken, and the uHub picture is gone too
$GLOBALS['attachments'][53] = ABSPATH . 'wp-content/uploads/2025/12/gone3.png'; $GLOBALS['thumbs'][105] = 53;

$check = fn($id, $url) => uminion_store_product_picture_sync(['wc_id' => $id, 'image_url' => $url, 'mode' => 'check'])->get_data();
$fix = fn($id, $url) => uminion_store_product_picture_sync(['wc_id' => $id, 'image_url' => $url, 'mode' => 'fix'])->get_data();
$before = $GLOBALS['thumbs'];
$c1 = $check(101, '/api/uploads/hat, red.png'); same([$c1['state'], $c1['can']], ['missing', 'yes'], 'check: missing, can copy');
$c2 = $check(102, '/includesUserPictures/Scarf Front, #2 (red).webp'); same([$c2['state'], $c2['can'], $c2['broken_gallery']], ['broken', 'yes', 1], 'check: broken main + 1 broken gallery picture');
$c3 = $check(103, '/api/uploads/hat, red.png'); same($c3['state'], 'ok', 'check: a working picture');
$c4 = $check(104, '/api/uploads/hat, red.png'); same($c4['state'], 'removed-by-admin', 'check: removed on purpose');
$c5 = $check(105, '/api/uploads/gone.png'); same([$c5['state'], $c5['can']], ['broken', 'download-failed'], 'check: the uHub picture is gone');
same($GLOBALS['thumbs'], $before, 'check changed nothing');
same($p2->gallery, [50, 51], 'check left the gallery alone');

$f1 = $fix(101, '/api/uploads/hat, red.png'); same($f1['result'], 'set', 'fix: missing picture set');
check(uminion_store_attachment_ok($GLOBALS['thumbs'][101]), 'fix: the new main picture has its file');
$f2 = $fix(102, '/includesUserPictures/Scarf Front, #2 (red).webp'); same([$f2['result'], $f2['gallery_cleared']], ['repaired', 1], 'fix: broken picture repaired');
check($GLOBALS['thumbs'][102] !== 50 && uminion_store_attachment_ok($GLOBALS['thumbs'][102]), 'fix: a new, working main picture');
same($p2->gallery, [], 'fix: broken pictures left the gallery');
$f3 = $fix(103, '/api/uploads/hat, red.png'); same([$f3['result'], $GLOBALS['thumbs'][103]], ['has-picture', 52], 'fix: a working picture is never replaced');
$f4 = $fix(104, '/api/uploads/hat, red.png'); same([$f4['result'], $GLOBALS['thumbs'][104] ?? 0], ['removed-by-admin', 0], 'fix: removed on purpose stays removed');
$f5 = $fix(105, '/api/uploads/gone.png'); same([$f5['result'], $GLOBALS['thumbs'][105] ?? 0], ['broken-cleared', 0], 'fix: a broken picture with no uHub copy is taken off');
same($f5['detail'], 'the uHub answered 404', 'fix: the reason is passed on');
$again = $fix(101, '/api/uploads/hat, red.png'); same($again['result'], 'has-picture', 'a second run does nothing');
$attachmentCount = count($GLOBALS['attachments']);
$GLOBALS['products'][106] = new FakeProduct(106);
same($fix(106, '/api/uploads/hat, red.png')['result'], 'set', 'the same uHub picture on another product');
same(count($GLOBALS['attachments']), $attachmentCount, 'the same picture is reused, not copied twice');
// a reused picture whose file has since gone is not reused
unlink($GLOBALS['attachments'][$GLOBALS['thumbs'][106]]);
$GLOBALS['products'][107] = new FakeProduct(107);
same($fix(107, '/api/uploads/hat, red.png')['result'], 'set', 'a gone file is copied again');
check(uminion_store_attachment_ok($GLOBALS['thumbs'][107]), 'the new copy has its file');
// Send the rest's route: same rules, old answers
$GLOBALS['products'][108] = new FakeProduct(108);
same(uminion_store_product_picture(['wc_id' => 108, 'image_url' => '/uploads/legacy hat.png'])->get_data()['result'], 'set', 'Send the rest: the old /uploads folder');
$GLOBALS['products'][109] = new FakeProduct(109);
same(uminion_store_product_picture(['wc_id' => 109, 'image_url' => '/StoreProductsAndImagery/BigPoster.png'])->get_data()['result'], 'set', 'a giant PNG uses its small WebP twin');
check(substr($GLOBALS['attachments'][$GLOBALS['thumbs'][109]], -14) === 'BigPoster.webp', 'the twin was used');

// --- WooCommerce's stand-in picture
same(uminion_store_picture_placeholder([])->get_data()['state'], 'built-in', 'no stand-in attachment: WooCommerce uses its own file');
$GLOBALS['options']['woocommerce_placeholder_image'] = 60; $GLOBALS['attachments'][60] = ABSPATH . 'wp-content/uploads/woocommerce-placeholder.png';
same(uminion_store_picture_placeholder(['mode' => 'check'])->get_data()['state'], 'broken', 'check: the stand-in file is gone');
@mkdir(ABSPATH . 'wp-content/plugins/woocommerce/assets/images', 0777, true);
file_put_contents(ABSPATH . 'wp-content/plugins/woocommerce/assets/images/placeholder-attachment.png', 'PNG');
same(uminion_store_picture_placeholder(['mode' => 'fix'])->get_data()['state'], 'repaired', 'fix: the stand-in file is put back');
same(uminion_store_picture_placeholder([])->get_data()['state'], 'ok', 'and is fine afterwards');

echo "OK $count\n";
exec('rm -rf ' . escapeshellarg($root));
