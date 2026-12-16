#!/bin/sh
set -eu

# Refresh only application assets; retain WordPress configuration and uploads.
cp -a /opt/uminion-assets/. /var/www/html/

# README 21.015 (V3.06, Quest 41): put back the Astra parent theme, WooCommerce and the Stripe gateway when they are
# MISSING from the WordPress volume (a new or emptied volume). Copies that are already there are never touched, so
# updates made in WordPress's admin stay. Turning a plugin on or off is kept in the database, not here.
for kind in themes plugins; do
  for source in /opt/uminion-wp-extensions/"$kind"/*/; do
    [ -d "$source" ] || continue
    name="$(basename "$source")"
    target="/var/www/html/wp-content/$kind/$name"
    if [ ! -e "$target" ]; then
      mkdir -p "/var/www/html/wp-content/$kind"
      cp -a "$source" "$target"
      chown -R www-data:www-data "$target" 2>/dev/null || true
      echo "[start-wordpress] $name was missing from wp-content/$kind, so the copy inside the image was put back."
    fi
  done
done

exec docker-entrypoint.sh "$@"
