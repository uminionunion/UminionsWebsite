<?php
/**
 * README 13.038 (moved here from the top of front-page.php in 21.013, V3.06; the code is unchanged).
 * Site pictures are cached for 7 days (13.019). So that a picture replaced under the same name is never shown stale, every
 * address to /includesUserPictures/, /EmojisForUminionWebsite/ and /defaultUminionUassets/ on the front page gets
 * ?v=<file date + size>. Unchanged pictures keep the same address. front-page.php turns it on with ob_start().
 */
if (!defined('ABSPATH')) { exit; }
if (!function_exists('uminion_site_picture_versions')) {
    function uminion_site_picture_versions($html) {
        static $versions = array();
        return preg_replace_callback(
            '#/(includesUserPictures|EmojisForUminionWebsite|defaultUminionUassets)/([^"\'\s)?<>\\\\]+)(\??)#',
            function ($m) use (&$versions) {
                if ($m[3] !== '') return $m[0]; // already has a ?query: leave it alone
                $key = $m[1] . '/' . $m[2];
                if (!array_key_exists($key, $versions)) {
                    $file = rtrim(ABSPATH, '/') . '/' . $key;
                    $versions[$key] = is_file($file) ? substr(md5(filemtime($file) . '-' . filesize($file)), 0, 10) : '';
                }
                return $versions[$key] === '' ? $m[0] : $m[0] . '?v=' . $versions[$key];
            },
            $html
        );
    }
}
