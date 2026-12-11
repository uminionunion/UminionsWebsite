# Quests to Tackle on Before 3rd Birthday

The prioritized work list for the Uminion Union website (**uminion.com**), most important first. Owner: StorytellingSalem, Union Secretary of the Uminion Union and Head Developer. **Security is deliberately last:** build and fix everything first, then secure it all.

**How we use this list:**
- One quest at a time, top to bottom. Nothing starts until Salem gives the go-ahead.
- Make sure everything works (local preview, then production) before moving on.
- When a quest is done:
  - tick its box;
  - add a new numbered entry under [README.md section 13](README.md#13-change-log) (13.001, 13.002, …);
  - update [CLAUDE.md](CLAUDE.md).

**Quest numbers are permanent IDs, not ranks.** The order in this file is the priority. A new quest gets the next unused number and is placed where it belongs. That's why Quest 39 comes first. Numbers never change, so the README change log and other notes can always refer to them.

**Source tags:** `(1-J)` means item J of Salem's first request message (2026-12-10). `(2-B)` means item B of the second, and `(3-D)` item D of the third. Untagged items were found by Claude during code review.

**Status key:** `[ ]` not started · `[~]` in progress · `[x]` done.

---

## Part 1: Lag

> **Ground rule for every lag quest (1-S):** before changing anything, record about 10 seconds in Chrome DevTools (Performance tab plus the Network waterfall) on a throttled connection ("Fast 4G" or "Slow 4G"). Do the same after the change. Fix **one thing at a time** and re-measure. Save the before/after numbers in that quest's change-log entry. Once Quest 39 is done, its lag tracker does this measuring.

### [ ] Quest 39: Live lag-tracking session in the preview, Salem and Claude together (3-D) ← START HERE
- **Goal:** watch the lag *as it happens*, find exactly what causes it, and bend it down to near nothing, one cause at a time (Quests 1–14).
- **Set up beforehand (Claude writes it; preview only, never loaded for production visitors):**
  - **Browser lag tracker**, switched on by a setting only the preview has, for example `?lagtrace=1`:
    - frozen moments, meaning long tasks over 50 ms and dropped frames;
    - how many network requests are waiting at once, and the slowest and largest ones;
    - how long the big pieces take to draw (the hub, the MemeBox, the stores);
    - memory growth;
    - markers for key moments: first paint, uHub ready, MemeBox loaded, and the 6 s reload while Quest 1 is still open.
  - **A small on-screen meter**, so Salem sees lag spikes live while clicking around.
  - **Server lag tracker** in uhub-api, preview only: event-loop delay, slow API routes (over 200 ms) and slow SQLite queries.
  - **One live log file.** Browser and server both write to a preview-only file (`lag-trace.jsonl` in the preview data folder). Claude reads it from the terminal *while Salem uses the site*. Claude can't see the screen, so this file is how Claude "watches".
  - **Optional repeatable run:** Claude also loads the page in a headless Chrome (Playwright) and records a trace, so every before/after comparison uses the same conditions.
- **The session:**
  1. Launch the preview.
  2. Salem opens it: **Ctrl+Shift+P → "Simple Browser: Show" → `http://localhost:4002/?lagtrace=1`**. Chrome works too and has fuller DevTools; there, Ctrl+Shift+P inside DevTools opens its command menu, e.g. "Show Performance monitor".
  3. Salem uses the site normally while Claude reads the live log and names each lag spike's cause as it happens.
- **Done when:** the tracker works, production visitors never load it, and a ranked "lag culprits" list with baseline numbers is saved in the README change log. That list becomes the starting measurement for Quests 1–14.

### [ ] Quest 1: Remove the forced reload 6 seconds after the first visit (1-J)
- **What:** [main.tsx](includes/uhub/src/main.tsx) `scheduleFirstLoadRefresh()` reloads the whole page 6 s after a tab's first visit. It was added to give the cache room to breathe, and it didn't help. Every first visit downloads everything twice, right in the "lag after a few seconds" window.
- **Plan:**
  1. Record the baseline.
  2. Delete `scheduleFirstLoadRefresh` and its call.
  3. Remove or replace `uhub-api/tests/startup-refresh.test.mjs` and the matching README paragraph ("[main.tsx] schedules one full-page reload…").
  4. Rebuild uHub.
  5. Measure again.
- **Done when:** a first visit causes exactly one page load, and DevTools shows the difference.

### [ ] Quest 2: Stop the MemeBox request flood (1-K)
- **What:** each MemeBox loads up to **100** viral posts plus all user posts, then fires **one comments request per post, all at once**. "MemeBoxes 2–6" repeat this. That's hundreds of simultaneous requests, which jam the browser's ~6-per-site queue for images, login and chat.
- **Salem's direction:**
  - Retrieve only **10 posts** plus **up to 10 user posts**.
  - Load them only when the user is about to see them.
  - Keep rotating through different retrieved entries.
  - Load comments only when the comments panel is opened.
  - To be designed together in detail when this quest starts.
- **Rejected approaches (do not use):** sharing one copy of the posts across all MemeBoxes; paginating the posts.
- **Where:**
  - [TheMemeBoxImplementation001.jsx](includes/uhub/src/features/profile/TheMemeBoxImplementation001.jsx): the post load (`fetch("/api/memes/posts/viral")`) and the per-post `/comments` loop.
  - [memes.ts](uhub-api/server/memes.ts): `/api/memes/posts/viral` (limit 100) and `/user-submitted`.

### [ ] Quest 3: UnionNews#14 images and store products load at a convenient time (2-B)
- **What:** the UnionNews#14 two-per-page carousel images and the store product thumbnails (UnionSAM#20, Stores #01–#30, the mountain browser) should appear when they're useful **without competing with everything else at startup**.
- **Ideas:**
  - Load the first UnionNews#14 page (2 images) after the page's first content is shown, using idle time (`requestIdleCallback`). Fetch the next page in the background only after the current one has finished.
  - Load store thumbnails only when their column or store is actually on screen (`IntersectionObserver`).
  - Serve small thumbnails instead of originals (see Quest 10), with long cache lifetimes (see Quest 5), so repeat visits cost nothing.
  - Keep the existing product queue ([product-image-cache.ts](includes/uhub/src/lib/product-image-cache.ts)) and general queue ([image-load-queue.ts](includes/uhub/src/lib/image-load-queue.ts)) separate. Just start them at the right moment.
- **Where:**
  - [BroadcastCarousel.tsx](includes/uhub/src/features/profile/BroadcastCarousel.tsx).
  - The `unionNews14Images` fetch in the main hub.
  - `GET /api/broadcasts/union-news-14/images` in [uhub-api/server/index.ts](uhub-api/server/index.ts).
  - The store loaders in the main hub.

### [ ] Quest 4: Map which server serves what, then choose caches (2-C)
- **Why first:** Kodee (Hostinger's AI) reported the caching tools available, and they apply to **two different places**:
  - the WordPress site on the Hostinger **Business Web Hosting** plan (LiteSpeed Cache plugin, Hostinger server cache, Hostinger CDN);
  - the **VPS Docker** applications (uHub API, MemeBox, UnionNews#14), which Hostinger's web-hosting cache tools **do not** cover.

  This repo also deploys a WordPress container to the VPS (via `deploy.yml`, port 4002 behind host nginx), and there's a legacy FTP workflow for the hosting plan. So we need to confirm which one visitors to `uminion.com` actually reach.
- **Update from Salem's VPS document ([README section 14](README.md#14-hostinger-vps-explanation-by-salem)):** the VPS stack `uminionclassicv001` serves uminion.com, and VPS nginx keeps uminion.com and www active. WordPress and WooCommerce (database `uminiondb`, 144 products, 72 variations) run there, in `uminionclassicv001-wordpress-1`. So the remaining question is mainly what the **Business Web Hosting** plan in Kodee's report still does: old copy, other site, or unused. Its LiteSpeed/CDN settings may not touch the live site at all. Steps 1–2 confirm it.
- **Steps:**
  1. Check where the DNS for `uminion.com` points (Hostinger hosting IP or the VPS IP).
  2. Check which server answers `/uhub/dist/uhub.js` and `/api/...` (response headers such as `x-litespeed-cache`, `server`).
  3. Check where WooCommerce actually lives.
  4. Write the map into README and CLAUDE.md.
- **(section 15)** VPS facts are in [README section 15](README.md#15-vps-architecture-by-salem): nginx config `/etc/nginx/sites-available/uminion`, and uminion.com and www served by `uminionclassicv001-wordpress-1`.
- **Kodee's current settings (2026-12-10):**
  - Hostinger server cache: **off**.
  - Cacheless mode: off.
  - LiteSpeed Cache 7.9.4: active.
  - Hostinger CDN: available. Image optimization **on**, WebP **on**, quality 85 desktop / 70 mobile, widths 1600 / 800 px. CSS/JS minify **off**, WAF **off**.
  - Astra 4.14.0: update available.
  - All of these are free on the plan.

### [ ] Quest 5: Caching for the VPS app: uHub bundle, uploads, media and public API reads (2-C)
- **What:** Hostinger's cache tools don't cover the Docker apps, so the VPS has to send good caching instructions itself. All free.
- **Plan:**
  - **Uploaded media** (`/data/...`, `/api/uploads/...`): file names are already unique per upload, so send `Cache-Control: public, max-age=31536000, immutable` from Express static. Keep `no-store` where it's deliberate (the photo library).
  - **`/uhub/dist/uhub.js` and `.css`:** already cache-busted with `?ver=<file time>` in `front-page.php`, so they can be cached long-term too.
  - **Public reads that rarely change** (`/api/carousels/:slot/items`, `/api/broadcasts/union-news-14/images`, `/api/products/store/:id`, `/api/uhome-hub-buttons`, site pages): send `ETag` plus a short `max-age`, and optionally a small in-memory cache that admin edits clear.
  - **Host nginx on the VPS** (in front of port 4002; config `/etc/nginx/sites-available/uminion`, per section 15): enable gzip/brotli and `proxy_cache` for static media. Back up the config file first, and test with `nginx -t` before reloading.
  - **Optional, needs Salem's approval (not in Kodee's list):** a free Cloudflare plan in front of the VPS as its CDN, if Hostinger's CDN can't front the VPS.
- **Never:** run `docker prune` or delete volumes to "refresh" anything (Kodee agrees).

### [ ] Quest 6: Stop logging every database query (1-M)
- **What:** `log: ['query', 'error']` in [db.ts](uhub-api/server/db.ts) writes every SQL query to the console. Many routes add more `console.log` lines; products logs whole request bodies.
- **Plan:** log only errors in production. Allow query logging only when a `DEBUG` env var is set. Trim the noisy route logs.

### [ ] Quest 7: SQLite WAL mode, indexes and one-query-per-item loops (1-N)
- **What:** none of the three uHub databases is in WAL mode, so reads wait whenever something writes, and the database driver blocks the whole server while it waits. Feeds such as `buildMergedFeed` in [social-posts.ts](uhub-api/server/social-posts.ts) run one query per item.
- **Plan:**
  - Set `journal_mode = WAL` on `database.sqlite`, `memebox.sqlite` and `usersAddedProfileAndCoverImages.sqlite`. Check that the MemeBox migration in [meme-db.ts](uhub-api/server/meme-db.ts) still works.
  - Add lookup indexes.
  - Replace the per-item loops with joined or batched queries.
  - Back up first; the `-wal` / `-shm` files must be included in backups.

### [ ] Quest 8: Convert legacy base64 MemeBox images into files (1-L)
- **What:** old MemeBox posts store images as base64 text inside `MemeImplementation001Images`, so a post-list response can be megabytes. Newer uploads are already files under `uploads/memes`.
- **Plan:**
  - Write a one-time, idempotent migration: decode → run the media sanitizer → write the file → replace `image_url` with `/api/uploads/memes/<uuid>.<ext>`.
  - Back up `memebox.sqlite` and the media folder first. Verify the post counts and that every image displays.

### [ ] Quest 9: Stop holding big uploads in memory (1-O)
- **What:** `express-fileupload` keeps whole files in RAM with a 50 GB limit, and `express.json` / `urlencoded` also allow 50 GB ([server/index.ts](uhub-api/server/index.ts)). One large upload can stall or crash the API container.
- **Plan:**
  - Use temporary files on disk (`useTempFiles`) for the routes still using `express-fileupload`.
  - Set JSON and form limits to about 1 MB.
  - Leave the MemeBox and photo streaming uploads, which already stream to disk, unchanged.

### [ ] Quest 10: Serve smaller images (1-R)
- **What:** product and carousel images are served at full size.
- **Plan:** generate thumbnails with `sharp`, like the Photo Library already does ([user-photos.ts](uhub-api/server/user-photos.ts)). Pairs with Quests 3 and 5.

### [ ] Quest 11: WordPress-side caching with LiteSpeed and Hostinger CDN (2-C)
- **Wait until:** Quest 4 is done **and** the current WooCommerce/content recovery is finished. Kodee advises keeping the server cache off during recovery, so stale pages don't confuse the checks.
- **Plan** (only the parts Quest 4 shows actually serve `uminion.com`):
  - **LiteSpeed Cache** (keep it as the *only* WordPress cache plugin):
    - Cache pages for visitors who aren't logged in.
    - Turn on browser cache for static files.
    - Keep WooCommerce cart, checkout and my-account uncached (its defaults).
    - **Exclude `/uhub/dist/` from LiteSpeed's CSS/JS combine and minify**; Vite already minifies it, and combining can break the module script.
  - **Hostinger server-side cache:** turn it on after recovery, with the same cart/checkout/account exclusions.
  - **Hostinger CDN** (free): use it for images, CSS, JS and fonts. Keep image optimization and WebP on. Leave CDN CSS/JS minify **off** for the same reason as above.
  - **Watch out:** [functions.php](wp-content/themes/astra-child/functions.php) calls `session_start()` on every request, and `front-page.php` shows login state from `$_SESSION`. A session cookie on every visit can stop full-page caching from working, or show one visitor's page to another. Decide whether the legacy PHP session can be limited to the pages that need it (ties in with Quest 38).
  - **Add to the deploy checklist:** after a WordPress-side change, purge LiteSpeed → flush the Hostinger CDN → hard refresh / private window. The VPS app is checked directly through its API instead.

### [ ] Quest 12: Split the 1.3 MB bundle (1-P)
- **What:** `uhub.js` is a single 1.3 MB file.
- **Plan:** load Pantry/Leaflet, UmiMatch, Million-Pixel, the Snake game and the MemeBox only when they're opened (`React.lazy` / dynamic `import()`).
- **Watch out:**
  - The Vite output names in [vite.config.js](includes/uhub/vite.config.js) assume a single `uhub.js`.
  - The extra chunk files must ship in the WordPress image.
  - The deploy byte-check in `scripts/deploy-vps.sh` only compares `uhub.js`.

### [ ] Quest 13: Stop whole-dashboard re-renders (1-Q)
- **What:** the main hub component has 148 pieces of state. The mobile 6.7 s and 7.6 s slot timers (`useAlternatingFeatureSlot`) re-render the entire dashboard on every tick.
- **Plan:** move those timers, and any other ticking state, into small components of their own.

### [ ] Quest 14: Legacy front-page timers (not yet discussed)
- **What:** the old script in [front-page.php](wp-content/themes/astra-child/front-page.php) still runs placard rotations every 3 s, 4.5 s and 9 s, a GIF rotation every 5 s, and schedule retry/reorder loops alongside uHub.
- **Plan:** decide which legacy sections are still visible, and turn off the rest.

---

## Part 2: Stores, cart, WooCommerce and Million-Pixel

### [ ] Quest 15: Remove every `page001`; use `uminion.com` only (1-A, 2-H)
- **Decisions (Salem):**
  - `page001.uminion.com` doesn't exist. Our website is **uminion.com**, and there must be **no `page001` anywhere**.
  - Cart links are `https://uminion.com/cart?add-to-cart=SKU`.
  - Internal names containing "Page001" are **renamed too**, to remove confusion.
- **Real `page001.uminion.com` links (as of 2026-12-10):**
  - [MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx): the `broadcasts` object (UnionNews#14 and UnionRadio#15 logos and extra images).
  - [init-data.cjs](uhub-api/scripts/init-data.cjs): default carousel cart and union-card links. **Already saved in the production database**, so this quest includes a one-time, idempotent database update.
  - Member-saved product `payment_url` values (database).
  - [host-pantry-form.tsx](includes/pantry-finder/src/pages/home/host-pantry-form.tsx): poster link.
  - [front-page.php](wp-content/themes/astra-child/front-page.php): a "Page001" link.
  - README text, and the test fixtures `startup-api.test.mjs` / `product-images.test.mjs`.
- **Internal names to rename:**
  - `emojiLineForGitHubQuest34onFrontPage001`, used in `front-page.php` (markup and CSS), [main.tsx](includes/uhub/src/main.tsx), [index.html](includes/uhub/index.html) and README.
  - `CustomButtonsPage001sNextPageButton` (main hub and `mobile-dashboard.test.mjs`).
  - "page001" comments, for example in [App.tsx](includes/uhub/src/App.tsx).
  - Rename the theme, mount code, CSS and tests **together in one change**, then rebuild.
- **More urgent than it looks (section 15):** nginx has **retired page001–page005** (page004/page005 return 404). So every `page001.uminion.com` link still in code or in the database probably points at a dead address **right now**: the UnionNews#14 / UnionRadio#15 logos and extra images, and the default carousel cart links. Salem may want to move this quest up.
- **Check first:** images now loaded from `page001.uminion.com/wp-content/...` and `/StoreProductsAndImagery/...` must exist at the same paths on `uminion.com`.

### [ ] Quest 16: Connect stores #01–#30 and the Main Cart to WooCommerce (1-B, 1-D)
- **Current state:**
  - Products live only in uHub's SQLite (`MainHubUpgradeV001ForProducts`). The SKU is stored but only used to build add-to-cart links.
  - The 🛒 buttons fill uHub's own Main Cart, and its Checkout button is intentionally disabled.
  - The theme's 34 legacy cart buttons call `/wp-json/custom/v1/add-to-cart`, which doesn't exist.
- **Recommended plan (approved by Salem, to start when Salem says it's time):**
  1. **Plumbing:** confirm where WooCommerce is installed and active. Kodee's report suggested the **Business Web Hosting** WordPress, but Salem's VPS document ([README section 14](README.md#14-hostinger-vps-explanation-by-salem)) says WooCommerce runs in the VPS WordPress container (`uminiondb`, 144 products, 72 variations). That is good news for same-domain cart links. Quest 4 confirms it.
     - If WooCommerce and uHub run on different servers, step 4 can't rely on sharing the same cart cookie directly. Every link and the Main Cart handoff must go to the WooCommerce site's own `uminion.com/cart`.
  2. **Single source of truth:** WooCommerce owns products, prices, stock and orders. Map stores #01–#30 to categories `union-store-01` … `union-store-30`, with the main store as its own category.
  3. **Server-side catalog:** uhub-api reads `/wp-json/wc/v3/products?category=…` with a read-only key kept in the VPS env (never in React), caches it in SQLite, and serves `GET /api/products/store/:id` from the cache.
  4. **Checkout through WooCommerce:**
     - per-product `https://uminion.com/cart?add-to-cart=ID&quantity=N` links;
     - for the Main Cart, a small authenticated `custom/v1/add-to-cart` route in the WooCommerce site's child theme `functions.php` that adds several items and redirects to `/checkout`;
     - then re-enable Checkout.
  5. **Webhooks:** "order created" and "order paid" → a signed endpoint in uhub-api. This notifies the member whose store sold something (buyer's shipping details plus earnings), which is the README's seller-notification TODO.
  6. **Member payouts:** decide on a marketplace plugin (Dokan, WCFM) or Stripe Connect **before** step 5.
  7. **Canonical domain:** `uminion.com` (decided).
- **Dependency:** Quest 20 (backups and redundancy) must be in place before real purchases go live.

### [ ] Quest 17: ⚠ DANGEROUS. Million-Pixel: no free PixelTickets; tickets only by purchase (2-I, 3-B)
- **Why it's dangerous:** PixelTickets will be sold, so free tickets are free money. Every account that opens Million-Pixel already gets 1,000 saved in the database. The only thing stopping them being spent today is the user-1 gate. **Rule until this quest is done: never remove the `userId !== 1` gate.** This is also listed in README 13.000 Open warnings.
- **Current state (2026-12-10):**
  - There are **no webhooks anywhere in the code** (no WooCommerce or Stripe receivers or senders).
  - `ensureInventory()` in [million-pixel.ts](uhub-api/server/million-pixel.ts) gives **every user 1,000 free PixelTickets** on first use. This happens in `GET /inventory` and in the change route.
  - Only user ID 1 can change pixels ("until Stripe/WooCommerce is finished").
  - There's no way to buy tickets.
- **Decision (Salem):** it should **not** give free PixelTickets to anyone.
- **Plan:**
  - New inventories start at **0**.
  - Count how many accounts already hold free tickets in production. Decide whether to reset them to 0, using a migration that is backed up and recorded.
  - Tickets are credited only by a verified payment webhook (WooCommerce "order paid" for a PixelTicket product, or Stripe), recorded so each order credits exactly once.
  - Remove the user-1-only gate when purchasing works.
- **Depends on:** Quest 16 (webhooks) and Quest 27 (keys in env).

---

## Part 3: Reliability, deploys and code health

### [ ] Quest 41: Give production WordPress a named volume (section 15)
- **What:** production WordPress keeps `/var/www/html` (WordPress core, the WooCommerce plugin, the Astra parent theme, `wp-content/uploads`) in an **anonymous** Docker volume. `docker compose up -d` keeps it, but `docker compose down` followed by `up` starts WordPress on a new empty volume. See README 13.000 warning #3. That may be how WooCommerce and Astra files went missing before the recovery, though that isn't confirmed.
- **Plan (on the VPS, with Salem, during a quiet window):**
  1. Take a full backup (Quest 20 set).
  2. `docker inspect uminionclassicv001-wordpress-1` to record the current anonymous volume's name.
  3. Copy its contents into a named volume. Use `uminionclassicv001_wordpress_html`, or a new one, after checking what that named volume currently holds.
  4. Add `wordpress_html:/var/www/html` to [docker-compose.yml](docker-compose.yml) and declare it under `volumes:`.
  5. Deploy, then run section 15's "verify after any rebuild" list.
  6. Only after everything works, and after a waiting period, consider removing the old anonymous volume. Never by `prune`.
- **Done when:** WordPress uses a named volume, `docker compose down` then `up` keeps WooCommerce, Astra and media, and warning #3 is removed in this quest's change-log entry.

### [ ] Quest 40: Make the code itself refuse to mix preview and production (3-A)
- **What:** nothing in the code knows whether it's the preview or production. The safety today comes only from separate computers and from which Compose file is run (see README 13.000 Open warnings). One wrong command could point test code at real data, or the reverse, and nothing would stop it.
- **Plan:**
  - Add an `UMINION_ENVIRONMENT` setting, `production` or `preview`, written into each Compose file. uhub-api and pantry-api refuse to start without it, print it at startup, and report it in their health check.
  - Mark each data volume on first start: write a small file such as `.uminion-environment` into the data folder. If a container's setting doesn't match its volume's mark, it refuses to start. This stops the preview from opening production data, and production from opening preview data.
  - The preview shows a visible "PREVIEW – local test data" banner, so nobody mistakes it for the live site.
  - `launch.ps1` refuses to run if Docker is pointed at a remote machine (`docker context show` must be local). `deploy-vps.sh` confirms it is starting `production`.
  - Document how to reset only the preview's data (never production's), and add tests.
- **Done when:** each mismatch has been tried in the preview and was refused, and the README warning #1 is removed in this quest's change-log entry.

### [ ] Quest 18: CI rebuilds the frontend and fails if `dist/` is stale (1-BB)
- **What:** [deploy.yml](.github/workflows/deploy.yml) ships whatever `dist/` was committed. The history shows "previous commit didn't have updated bundle".
- **Plan:** in the `validate` job, run `npm ci` and `npm run build` for `includes/uhub` and `includes/pantry-finder`, then fail if `git diff --exit-code -- '*/dist'` finds differences. Run the full `uhub-api` test suite there too.

### [ ] Quest 19: Astra parent theme update (from Kodee's report)
- **What:** Astra 4.14.0 has an update available.
- **Plan:** don't update during recovery. Afterwards, take a backup (Quest 20), update in the local preview first, check the child theme still looks and behaves the same, then update production.
- **Confirm the active theme first (section 15):** section 15 says "Astra is the intended active theme". The uHub front page ([front-page.php](wp-content/themes/astra-child/front-page.php)) is in the **child** theme, so the WordPress options should read `stylesheet = astra-child` and `template = astra`. If `stylesheet` were `astra`, the uHub front page wouldn't load at all.
- The Astra parent files sit in WordPress's anonymous volume, so do Quest 41 before this one.

### [ ] Quest 20: Automatic backups and a database redundancy plan (1-CC)
- **What:** nothing backs up the databases automatically. Salem's priority: never lose data, **especially when users buy items**.
- **Plan:**
  - Before each deploy, take consistent SQLite backups (the SQLite backup API, not a file copy) of all three uHub databases, the pantry database and the upload folders.
  - Add daily scheduled backups with a retention policy.
  - Keep an **off-server copy**.
  - Back up the WordPress MySQL database (WooCommerce orders).
  - **Practise a restore.**
  - Consider continuous replication (for example Litestream).
  - Take a backup before any cache change or theme update (Kodee's advice).
  - **Template (section 15):** the recovery backup set already covers what's needed: MySQL dump, MySQL volume, WordPress volume, uHub data volume, Pantry data volume, `/root/private-includes`, Compose files and inventory, plus SHA256 checksums. Automate that set on a schedule and keep copies off the server. Today the only copies are the external WinSCP downloads.

### [ ] Quest 21: Stop committing `node_modules` (1-DD, 1-I)
- **What:** about 42,000 `node_modules` files are tracked even though `.gitignore` excludes them. Any `npm ci` rewrites about 15,000 of them, mostly line endings, which happened on 2026-12-10. The tracked copies are also incomplete: locally, `includes/uhub` was missing `leaflet`, and `uhub-api` is missing `sanitize-html`.
- **Plan:** `git rm -r --cached` every `node_modules` folder and commit. The Dockerfiles already run `npm ci`. Coordinate with Quest 18.
- **Also (section 15):** `uhub-api/data/database.sqlite` and `pantry-api/data/database.sqlite` are tracked in git even though `.gitignore` excludes them. The running APIs read their Docker volumes (`/app/data`), not these files. Section 15 calls the server's working-tree copy "live data", so first check on the VPS whether anything uses it. Then stop tracking both with `git rm --cached`. **Careful:** this keeps the files on the PC where it's run, but when the VPS pulls that commit, git **deletes** them from the server's working tree. So copy the server's files somewhere safe first, and put them back after the deploy if anything uses them. After that, a future push can never overwrite them. The same deletion happens to `node_modules` on the server, which is fine because the Dockerfiles run `npm ci`.

### [ ] Quest 22: Delete the five unused components (1-EE)
`MainHubUpgradeV001ForMyProfileModal.tsx`, `MainHubUpgradeV001ForSisterUnionRoutes.tsx`, `MyStoreView.tsx`, `MyStoreAddProductForm.tsx`, `MyStoreProductSection.tsx`. Re-check for importers first, delete them, rebuild, and run the tests.

### [ ] Quest 23: Remove the production debug patches (1-FF)
- In [uhub-api/server/index.ts](uhub-api/server/index.ts): `sanitizeStringRoute`, `patchMethodOn` and the Router prototype patching.
- In [pantry-api/server/index.ts](pantry-api/server/index.ts): the path-to-regexp `parse` patch and `installMountLogging`.

### [ ] Quest 24: One authentication middleware (1-GG)
`server/index.ts` defines its own `authMiddleware`, which duplicates `authenticate` in [auth-middleware.ts](uhub-api/server/auth-middleware.ts), and several modules read `JWT_SECRET` separately. Keep one middleware and one place that reads the secret.

### [ ] Quest 25: Gradually split the giant files (1-HH)
- **Rule:** don't rewrite.
- **Plan:** move one feature per change out of the 6,070-line hub into its own file (UnionRadio, Admin Hub, the stores browser `QuadrantsModal`, Snake), testing after each move. Do the same later for the legacy `front-page.php` script.

---

## Part 4: Security (last, by Salem's choice)

### [ ] Quest 26: Admin roles granted by username → move to the VPS env / database (1-E)
- **What:** [auth.ts:61](uhub-api/server/auth.ts#L61) makes `uAdmin`, `uminion`, `uminionunion` and `uSalem` top admins, and `uStorytellingSalem` second-tier admin, purely by the name chosen at signup. Signup adds a `u`, so registering "Salem", "minion" or "Admin" would claim the role if that name is free in production.
- **Plan (Salem):** hide the list in the VPS env. Even better, stop granting roles at signup and set them only in the database.
- **Immediate check:** confirm all five names are already registered in production.

### [ ] Quest 27: Review the VPS env together (1-E, 1-F)
- **What:** go through every environment value with Salem:
  - `JWT_SECRET`;
  - the database credentials (placeholders in [docker-compose.yml](docker-compose.yml), filled in on the server);
  - `.env.migration`;
  - future WooCommerce/Stripe keys and webhook secrets (Quests 16 and 17);
  - the admin list (Quest 26).
- **Fix:** `JWT_SECRET` falls back to the hard-coded `'your-super-secret-key'` if missing. Fail at startup instead.
- **Credential rotation:** follow the 8-step order in [README section 14](README.md#14-hostinger-vps-explanation-by-salem) ("Credential rotation dependencies"): external backup first, add the new credential before removing the old one, test every app, and never paste secrets into chat, logs or shell history.
- **Compose file in git vs the server (section 15):** the repo's [docker-compose.yml](docker-compose.yml) still holds placeholder values (`secret001`–`secret004`), while the server uses `${VARIABLE}` references with values in Docker Manager Environment plus a root-only `.env`. Commit the `${VARIABLE}` form (names only, never values), so the server has no uncommitted edits for the deploy script to stash and reapply. Also check that the server's `JWT_SECRET` isn't literally `secret004`; section 15 says the application signing secret hasn't been rotated yet.
- **Webhooks note (1-F, 2-I):** as of 2026-12-10 there are no webhooks in the code. Million-Pixel's free-ticket behavior is in Quest 17.

### [ ] Quest 28: Save signup email and phone (1-H)
[AuthModal.tsx](includes/uhub/src/features/auth/AuthModal.tsx) sends `email` and `phoneNumber`, but `/api/auth/signup` ignores them. Save them, validate them, and keep them private. Also fix: AuthModal shows "An error occurred." because it reads `data.message` while the API returns `{ error }`.

### [ ] Quest 29: Rate-limit login and signup (1-T)
Neither login nor signup has any rate limit. Add per-IP and per-username limits.

### [ ] Quest 30: Make chat "anonymous" actually anonymous (1-U)
In [chat.ts](uhub-api/server/chat.ts), when a logged-in user posts anonymously, the message is stored and shown as `Anonymous_<userId>`.

### [ ] Quest 31: UmiMatch messaging requires a match (1-V)
`POST /api/umimatch/messages/:userId` in [umimatch.ts](uhub-api/server/umimatch.ts) doesn't check for a mutual like, contrary to [umimatch-goal.md](umimatch-goal.md).

### [ ] Quest 32: UmiMatch map exposes exact locations (1-W)
`/api/umimatch/all-markers` returns the exact lat/lng of every enrolled user to any logged-in user. Round or blur them, or show approximate areas only.

### [ ] Quest 33: UmiMatch Discover ignores distance and preferences (1-X)
`/api/umimatch/discover` never applies `max_distance`, `gender` or `interested_in`.

### [ ] Quest 34: Product uploads: safe filenames and sanitizer (1-Y)
[products.ts](uhub-api/server/products.ts) saves files as `${Date.now()}-${originalName}` and skips [media-sanitizer.ts](uhub-api/server/media-sanitizer.ts). The same applies to `/api/upload` and the UmiMatch image uploads.

### [ ] Quest 35: Restrict Socket.IO origins (1-Z)
In production Socket.IO accepts connections from any website (`origin: true`). Allow only `https://uminion.com`.

### [ ] Quest 36: Firewalls so bots can't reach Docker services (1-AA, 2-C)
- **Plan:**
  - VPS firewall: allow only SSH (key-only, ideally with fail2ban), 80 and 443.
  - **Note:** production [docker-compose.yml](docker-compose.yml) publishes `"4002:80"` on **all** interfaces, and Docker-published ports bypass `ufw`. Bind it to `127.0.0.1:4002:80` so only the host's nginx reaches it. Then check from outside that `http://<VPS IP>:4002/` no longer answers (the IP is in README section 15).
  - The sqlite-web ports are already loopback-only.
  - Also use Hostinger's VPS firewall.
  - **Hostinger CDN WAF** (free, currently **off** per Kodee): turn it on for the WordPress site once Quest 4 confirms the setup.

### [ ] Quest 37: Pantry API write routes need auth
`POST`, `PUT` and `DELETE /api/pantries` in [pantry-api/server/index.ts](pantry-api/server/index.ts) accept requests from anyone.

### [ ] Quest 38: Legacy PHP login: SQL injection and plaintext passwords
[front-page.php](wp-content/themes/astra-child/front-page.php) lines ~10–60 put `$_POST` values directly into SQL and compare plaintext passwords. Use prepared statements and `password_hash`, or retire this legacy login. Related: the `session_start()` note in Quest 11.
