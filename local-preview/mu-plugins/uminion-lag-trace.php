<?php
/**
 * Plugin Name: Uminion Lag Trace (LOCAL PREVIEW ONLY)
 * Description: Quest 39. Inserts local-preview/lag-trace/lag-trace.js at the top of <head>
 *              after visiting any page with ?lagtrace=1 (remembered in a cookie; ?lagtrace=0 turns it off).
 *
 * Only Dockerfile.preview copies this file into WordPress. The production Dockerfile does not,
 * so production visitors never load the tracker.
 */

if (!defined('ABSPATH')) {
    exit;
}

add_action('template_redirect', function () {
    if (is_admin()) {
        return;
    }

    $enabled = isset($_COOKIE['uminion_lagtrace']) && $_COOKIE['uminion_lagtrace'] === '1';
    if (isset($_GET['lagtrace'])) {
        $enabled = $_GET['lagtrace'] === '1';
        setcookie('uminion_lagtrace', $enabled ? '1' : '0', [
            'expires' => time() + 30 * DAY_IN_SECONDS,
            'path' => '/',
            'samesite' => 'Lax',
        ]);
    }
    if (!$enabled) {
        return;
    }

    $file = ABSPATH . 'lag-trace/lag-trace.js';
    $version = file_exists($file) ? (string) filemtime($file) : (string) time();
    $tag = '<script src="/lag-trace/lag-trace.js?ver=' . rawurlencode($version) . '"></script>';

    // The front page is a full custom document without wp_head(), so add the tag by
    // rewriting the finished HTML: right after the first <head ...> tag.
    ob_start(function ($html) use ($tag) {
        $count = 0;
        $result = preg_replace('/<head(\s[^>]*)?>/i', '$0' . $tag, $html, 1, $count);
        return ($count > 0 && is_string($result)) ? $result : $html;
    });
}, 0);
