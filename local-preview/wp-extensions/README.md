# Offline copies for the local preview (README 21.015)

Normally the preview downloads Astra, WooCommerce and the WooCommerce Stripe Gateway from wordpress.org while it builds.
If that can't be reached, put the zips here and build with
`--build-arg UMINION_WP_EXTENSIONS_FROM=file:///opt/uminion-wp-extension-source`:

- `theme/astra.zip`
- `plugin/woocommerce.zip`
- `plugin/woocommerce-gateway-stripe.zip`

The zips themselves are ignored by Git (see `.gitignore` in this folder).
