<?php
// Enqueue parent theme styles
function enqueue_parent_styles() {
    wp_enqueue_style( 'parent-style', get_template_directory_uri() . '/style.css' );
}
add_action( 'wp_enqueue_scripts', 'enqueue_parent_styles' );

// Add custom functionality only to the homepage
function custom_homepage_code() {
    if ( is_front_page() ) {
        // Custom homepage content
        ?>
        <style>
            body {
                background-color: #f0f0f0;
                /* Additional custom styles */
            }
        </style>
        <script>
            console.log("Custom homepage JavaScript code executed.");
        </script>
        <?php
    }
}
add_action( 'wp_head', 'custom_homepage_code' );

// Ensure custom code doesn't interfere with cart, checkout, and shop pages
function custom_page_code_exclusions() {
    if ( is_page( 'cart' ) || is_page( 'checkout' ) || is_page( 'shop' ) ) {
        // Exclude custom code from these pages
    } else {
        // Your custom code for other pages
    }
}
add_action( 'wp_head', 'custom_page_code_exclusions' );

// 13.042 (Salem): page-hit counter + "TrafficButton" in the admin bar (administrators only). Details in the file.
require_once get_stylesheet_directory() . '/inc/uminion-traffic.php';

// ~~session_start() + $_SESSION['csrf_token']~~ Out of date (README 21.012, V3.06): the token was never checked, and the session
// cookie on every page stopped caching. Replaced by WordPress nonces in inc/uminion-security.php.
// 21.012 (V3.06): WordPress hardening (XML-RPC off, no user-name listing, form nonces). Details in the file.
require_once get_stylesheet_directory() . '/inc/uminion-security.php';
// 21.007 (V3.06): the WooCommerce store bridge for the uHub (products by SKU, orders, checkout panel). Details in the file.
require_once get_stylesheet_directory() . '/inc/uminion-store-bridge.php';
?>
