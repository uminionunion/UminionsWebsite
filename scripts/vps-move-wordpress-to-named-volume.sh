#!/usr/bin/env bash
# README 21.015 (V3.06, Quest 41). Run ONCE on the VPS, BEFORE the first deploy of V3.06, while the site is still running:
#
#   cd /docker/uminionclassicv001 && bash scripts/vps-move-wordpress-to-named-volume.sh
#
# (Before the V3.06 pull, the script isn't on the VPS yet: README 21 VPS step 2 shows how to fetch just this file.)
#
# Why: until V3.06, WordPress kept /var/www/html (WordPress itself, Astra, WooCommerce, plugins, media uploads) in an
# ANONYMOUS Docker volume. "docker compose down" then "up" made a new, empty one, so the site came back broken.
# V3.06's docker-compose.yml uses the NAMED volume "uminion_wordpress_site" instead. This script copies everything from the
# volume the running WordPress uses now into that named volume, so the first V3.06 start finds the site exactly as it was.
#
# Safe: it only READS the old volume (mounted read-only) and never deletes anything. Running it again copies again
# (newer files win); it refuses if the named volume is already the one in use.
#
# Already ran "docker compose down" before this? The old volume still exists (unless volumes were pruned):
#   bash scripts/vps-move-wordpress-to-named-volume.sh --find            lists volumes that look like the old WordPress
#   bash scripts/vps-move-wordpress-to-named-volume.sh --from <volume>   copies from that one
set -Eeuo pipefail

target='uminion_wordpress_site'
container='uminionclassicv001-wordpress-1'
source_volume=''
helper_image=''

case "${1:-}" in
  --find)
    image="$(docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -m1 -E '(^|/)wordpress:' || true)"
    [[ -n "$image" ]] || image="$(docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -m1 uminionclassicv001 || true)"
    [[ -n "$image" ]] || { echo 'No WordPress image found to look inside volumes with.' >&2; exit 1; }
    echo "Volumes not used by any container that hold a WordPress site with WooCommerce (newest first):"
    for volume in $(docker volume ls -q --filter dangling=true); do
      [[ "$volume" == "$target" ]] && continue
      if docker run --rm --entrypoint sh -v "$volume":/v:ro "$image" -c \
        'test -f /v/wp-config.php && test -d /v/wp-content/plugins/woocommerce' >/dev/null 2>&1; then
        created="$(docker volume inspect -f '{{.CreatedAt}}' "$volume")"
        echo "  $created  $volume"
      fi
    done | sort -r
    exit 0
    ;;
  --from)
    source_volume="${2:?Give the volume name after --from}"
    ;;
  '')
    ;;
  *)
    echo "Unknown option $1 (use --find or --from <volume>)" >&2
    exit 1
    ;;
esac

if [[ -z "$source_volume" ]]; then
  docker inspect "$container" >/dev/null 2>&1 || {
    echo "Container $container is not there (was it stopped with docker compose down?). Use --find, then --from <volume>." >&2
    exit 1
  }
  source_volume="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/www/html"}}{{.Name}}{{end}}{{end}}' "$container")"
  helper_image="$(docker inspect -f '{{.Config.Image}}' "$container")"
fi
[[ -n "$source_volume" ]] || { echo 'Could not find the volume mounted at /var/www/html.' >&2; exit 1; }
if [[ "$source_volume" == "$target" ]]; then
  echo "WordPress already uses $target. Nothing to do."
  exit 0
fi
if [[ -z "$helper_image" ]]; then
  helper_image="$(docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -m1 -E '(^|/)wordpress:|uminionclassicv001' || true)"
fi
[[ -n "$helper_image" ]] || { echo 'No WordPress image found to copy with.' >&2; exit 1; }

echo "Copying WordPress files"
echo "  from: $source_volume (read-only)"
echo "  to:   $target"
docker volume create "$target" >/dev/null
docker run --rm --entrypoint sh -v "$source_volume":/from:ro -v "$target":/to "$helper_image" -c '
  set -e
  test -f /from/wp-config.php || { echo "The source has no wp-config.php, so it is not a WordPress site. Stopped." >&2; exit 1; }
  cp -a /from/. /to/
  echo "  files in source: $(find /from | wc -l)"
  echo "  files in target: $(find /to | wc -l)"
  for part in wp-content/themes/astra wp-content/plugins/woocommerce wp-content/plugins/woocommerce-gateway-stripe wp-content/uploads; do
    if [ -e "/to/$part" ]; then echo "  ok: $part"; else echo "  not there (fine if the site never had it): $part"; fi
  done
'
echo "Done. Now run the usual deploy (docker compose down ... docker compose up -d)."
echo "The old volume $source_volume was NOT deleted. Keep it until the site has been checked; never prune volumes."
