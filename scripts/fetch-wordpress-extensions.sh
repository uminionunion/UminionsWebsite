#!/bin/sh
# README 21.015 (V3.06, Quest 41 + Salem S/DD): runs once while the WordPress image is BUILT (docker compose build).
# It downloads the parts of the site that WordPress itself does not ship, and keeps them inside the image:
#   - the Astra parent theme (astra-child needs it; without it the front page falls back to a default theme),
#   - WooCommerce (the store, the source of truth for products),
#   - WooCommerce Stripe Gateway (card payments; Salem: Stripe only, production mode).
# start-wordpress.sh copies each one into wp-content ONLY when it is missing there, so a fresh or emptied WordPress
# volume still comes back as a working site. A copy that is already there is never replaced, so updates made in
# WordPress's admin (Dashboard -> Updates) are kept.
#
# Never fails the build: if wordpress.org can't be reached, it prints a warning and the image is built without them
# (the site then keeps whatever is already in its WordPress volume, exactly as before V3.06).
#
# Optional argument: another download address with the same layout (used by tests: file:///some/folder).
set -u

base="${1:-https://downloads.wordpress.org}"
dest=/opt/uminion-wp-extensions
work=/tmp/uminion-wp-extension-zips
mkdir -p "$dest/plugins" "$dest/themes" "$work"

# extract <zip> <folder> <expected top folder>: PHP's own zip reader (the WordPress image has no unzip program).
extract() {
  php -r '
    $zip = new ZipArchive();
    if ($zip->open($argv[1]) !== true) { fwrite(STDERR, "not a zip file\n"); exit(1); }
    for ($i = 0; $i < $zip->numFiles; $i++) {
      $name = $zip->getNameIndex($i);
      // Every file must sit inside the one expected folder, with no ".." (a damaged or unexpected zip is refused).
      if (strpos($name, $argv[3] . "/") !== 0 || strpos($name, "..") !== false) { fwrite(STDERR, "unexpected path $name\n"); exit(1); }
    }
    if (!$zip->extractTo($argv[2])) { fwrite(STDERR, "could not unpack\n"); exit(1); }
    $zip->close();
  ' "$1" "$2" "$3"
}

fetch() {
  kind="$1" # plugin or theme
  slug="$2"
  zip="$work/$slug.zip"
  rm -rf "$dest/${kind}s/$slug"
  for name in "$slug.latest-stable.zip" "$slug.zip"; do
    if curl -fsSL --retry 3 --connect-timeout 20 --max-time 300 -o "$zip" "$base/$kind/$name" \
      && extract "$zip" "$dest/${kind}s" "$slug" && [ -d "$dest/${kind}s/$slug" ]; then
      echo "[fetch-wordpress-extensions] $kind $slug ready."
      rm -f "$zip"
      return 0
    fi
    rm -rf "$dest/${kind}s/$slug"
  done
  rm -f "$zip"
  echo "[fetch-wordpress-extensions] WARNING: could not download the $kind \"$slug\". The image is built without it;" \
       "the site keeps the copy already in its WordPress volume." >&2
  return 0
}

fetch theme astra
fetch plugin woocommerce
fetch plugin woocommerce-gateway-stripe
rm -rf "$work"
exit 0
