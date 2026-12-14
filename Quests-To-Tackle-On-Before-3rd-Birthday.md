# Quests to Tackle on Before 3rd Birthday

The prioritized work list for the Uminion Union website (**uminion.com**), most important first. Owner: StorytellingSalem, Union Secretary of the Uminion Union and Head Developer. **Security is deliberately last:** build and fix everything first, then secure it all.

**How we use this list:**
- One quest at a time, top to bottom. Nothing starts until Salem gives the go-ahead.
- Make sure everything works (local preview, then production) before moving on.
- When a quest is done:
  - tick its box;
  - add a new numbered entry under [README.md section 13](README.md#13-change-log) (13.001, 13.002, …);
  - update [CLAUDE.md](CLAUDE.md).

**Every quest stays in this file, including finished ones** (ticked `[x]`), so we never lose track of what was covered. **Quest numbers are permanent IDs, not ranks.** The order in this file is the priority. A new quest gets the next unused number and is placed where it belongs. That's why Quest 39 comes first. Numbers never change, so the README change log and other notes can always refer to them.

**Source tags:** `(1-J)` means item J of Salem's first request message (2026-12-10). `(2-B)` means item B of the second, `(3-D)` item D of the third, `(4-C)` item C of the fourth, `(5-B)` item B of the fifth, and `(6-A)` item A of the sixth (2026-12-12, the private-folder pictures message). Untagged items were found by Claude during code review.

**Status key:** `[ ]` not started · `[~]` in progress · `[x]` done.

---

## Part 1: Lag

**Lag work called done for the birthday (Salem, 2026-12-12, after lag session 5 / README 13.026).** The quests below that are still `[~]` or `[ ]`
stay open with their leftovers noted; they're follow-ups, not blockers.

**Moved out of Part 1 (Salem, 2026-12-12, README 13.038):** Quest 5 → Part 2 (all caching with WooCommerce); Quests 50, 47 and 10 → Optional Extras (10 last). Quest 3 done.

### [x] Quest 59: Chat messages appear fast when a chat is opened (added 2026-12-12)
- **What (Salem):** opening one of the chats took a very long time before its messages showed. Show at least **the most recent 10 messages of that day**
  straight away, then load everything else.
- **What happens today (found 2026-12-12):** opening a chat runs these steps one after another before anything shows:
  1. a `/api/auth/me` check;
  2. a brand-new Socket.IO connection for that chat (handshake, polling, then the WebSocket upgrade);
  3. `joinRoom`, where the server first runs the midnight archive check (`checkAndArchiveIfNeeded`, a database read) and only then
  4. loads the messages: just the newest **3**, plus a count of every message in the room.
- **Ideas:** answer the newest 10 of today first (one indexed query; index `idx_messages_room_timestamp` exists since 13.020) before the archive check
  and the count; reuse one chat connection instead of a new one per open/tab; start the auth check and the connection at the same time; show
  skeleton message rows while waiting; keep the last messages of each room in the browser so reopening is instant; load older messages after.
- **Done when:** the newest messages show within 0.33–0.50 s of clicking a chat (measured with the lag tracker), and older ones still load.

> **Ground rule for every lag quest (1-S):** before changing anything, record about 10 seconds in Chrome DevTools (Performance tab plus the Network waterfall) on a throttled connection ("Fast 4G" or "Slow 4G"). Do the same after the change. Fix **one thing at a time** and re-measure. Save the before/after numbers in that quest's change-log entry. Once Quest 39 is done, its lag tracker does this measuring.
- **Done (13.028):** one chat connection per open chat window (no login check first), rooms switch on that connection, the newest **10** of today come
  first (no counting the whole room), each room's last messages are remembered for reopening, skeleton rows while loading, and an empty room says
  "No messages yet today. Say hi!" (it used to spin forever until someone posted). Preview: first open 0.14–0.33 s, reopen 0.04–0.09 s, empty room
  0.12–0.14 s, switching rooms about 0.03 s.
### [x] Quest 39: Live lag-tracking session in the preview, Salem and Claude together (3-D) ← START HERE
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
- **Status:** done (13.008 tracker, 13.011 baseline). Session 2 with production data measured 780 MB downloaded, 400 s of freezes, and an API freeze of up to 57.7 s. Ranked culprits are in README 13.011. How to use it: README section 8, "Lag tracker (local preview only)". Reader: `node local-preview/lag-watch.mjs` (live) or `--report`.
- **Done when:** the tracker works, production visitors never load it, and a ranked "lag culprits" list with baseline numbers is saved in the README change log. That list becomes the starting measurement for Quests 1–14.

> **Recommended lag order after the baseline (13.011), measured biggest-first:**
> 1. ~~**Quest 44**~~ done (13.012)
> 2. ~~**Quest 1**~~ done (13.013)
> **Update 2026-12-12 (13.015–13.021):** Quests 50, 2, 8, 45, 46, 6, 7, 9 done in the preview; 3, 10, 14, 42 partly. Next: final lag check with Salem.
> 3. **Quests 2 + 8** (MemeBox: 26.2 MB feed × 9 = 236 MB, 498 comment requests; session 3's #1 culprit)
> 4. **Quest 46** (10,000-button scroll redraws the whole hub; small, self-contained)
> 5. **Quests 3 + 10 + 45** (440 product images) ~~needs Quest 47 first~~ out of date: Quest 47 moved to Part 2 (stores); the code part is done (13.017)
> 6. **Quest 14** (legacy timers)
> 7. **Quest 42** (chat polling)
> 8. **Quest 13** (hub redraws)
> 9. **Quests 7 + 6 + 9** (API freezes, logging, uploads)
> 10. **Quests 12, 5, 11** (bundle split, caching)
>
> Updated after session 3 (2026-12-12). ~~Quest 47 (Salem exports the uHub `uploads/` folder) can happen any time.~~ Out of date: Quest 47 now sits in Part 2 with WooCommerce.
> The file order below is unchanged. Salem picks.

### [x] Quest 44: Shrink the giant store and legacy images (lag session 2) ← biggest single culprit
- **What (13.011):** `/StoreProductsAndImagery` holds print-resolution originals served directly to visitors:
  - `TapestryVersion001.png` is **378 MB**;
  - about 40 `UminionLogo0xx.0x.202xClassic.png` files are **~40 MB each**.

  The legacy front page ([front-page.php](wp-content/themes/astra-child/front-page.php): the `initialImage…` carousels and the placard rotations) loads them, and session 2 downloaded **1.5 GB** of them. Decoding them froze the page for most of the 168 s of "style/layout/paint" freezes, and jammed the connection so other requests (the Pantry) were cancelled.
- **Plan:**
  1. Write a `sharp` script that makes web versions: max 1600 px wide, WebP or optimised PNG/JPEG, target under about 300 KB each. Test it on the preview copy first and measure with the lag tracker.
  2. **Out of date (13.012: Salem chose a separate `includesUserPictures` folder in git instead):** ~~**Never overwrite the only copy.** On the VPS (with Salem), keep the originals in a backup folder, then put the web versions in their place under the **same file names**, so every existing link keeps working without a code change. Alternatively, add a `/web/` subfolder and update the references in `front-page.php` and `init-data.cjs`.~~
  3. **Out of date (13.012):** ~~These files live in `/root/private-includes/StoreProductsAndImagery` (not in git). Ties in with Quest 43 later.~~ The originals stay there untouched; only clicks load them.
  4. Re-measure: target under 10 MB of images on first load.
- **Done when:** no image over about 1 MB is loaded on the front page, and the tracker shows the paint freezes gone.
- **DONE in the local preview (13.012, batch L1):** 93 originals (2,021 MB) → 13.8 MB of WebP in `includesUserPictures/`; store pictures
  per visit 1.5 GB → 1.8 MB; worst freeze 32 s → 2.3 s. Clicking a zoomable image opens the original. Production follows Salem's push.

### [x] Quest 1: Remove the forced reload 6 seconds after the first visit (1-J)
- **What:** [main.tsx](includes/uhub/src/main.tsx) `scheduleFirstLoadRefresh()` reloads the whole page 6 s after a tab's first visit. It was added to give the cache room to breathe, and it didn't help. Every first visit downloads everything twice, right in the "lag after a few seconds" window.
- **Plan:**
  1. Record the baseline.
  2. Delete `scheduleFirstLoadRefresh` and its call.
  3. Remove or replace `uhub-api/tests/startup-refresh.test.mjs` and the matching README paragraph ("[main.tsx] schedules one full-page reload…").
  4. Rebuild uHub.
  5. Measure again.
- **Done when:** a first visit causes exactly one page load, and DevTools shows the difference.
- **DONE in the local preview (13.013, batch L1):** the lag tracker recorded exactly 1 page load. Plan step 3 changed per Salem:
  the old test and README paragraph were kept, struck through and labelled "out of date" instead of deleted. Production follows Salem's push.

### [x] Quest 2: Stop the MemeBox request flood (1-K)
- **What:** each MemeBox loads up to **100** viral posts plus all user posts, then fires **one comments request per post, all at once**. "MemeBoxes 2–6" repeat this. That's hundreds of simultaneous requests, which jam the browser's ~6-per-site queue for images, login and chat.
- **Salem's direction:**
  - Retrieve only **10 posts** plus **up to 10 user posts**.
  - Load them only when the user is about to see them.
  - Keep rotating through different retrieved entries.
  - Load comments only when the comments panel is opened.
  - To be designed together in detail when this quest starts.
- **Measured with production data (13.010):** `/api/memes/posts/viral` returns **26.8 MB in about 10 s per request** (base64 images, see Quest 8), and `/user-submitted` returns 0.67 MB. At 9 fetches per session, that would be about 240 MB. **Likely the #1 lag culprit.**
- **Session 2 (13.011):** the viral feed took up to **113 s** on the server under load. The memebox database ran one image query per post: `select image_url from MemeImplementation001Images where post_id = ?`, 93 times, 25.6 s in total. Comments: **103** separate `/comments` requests, averaging **18 s**. Uploading one image (`POST /api/memes/posts`) took 46 s. One stored meme image is a **68.7 MB** PNG.
- **Ideas:**
  - Return only small image URLs in the feed, never base64 (after Quest 8).
  - One joined query for the images of all 10 posts.
  - Comments only when opened (Salem's direction).
  - Resize uploaded images on the server (max about 2000 px) so nobody receives a 68 MB meme.
- **Idle sample (2026-12-11):** a page left open with no clicks, after production data was loaded, froze **70 times (69 s in total; worst single freeze 29.5 s)**, with frames per second dropping to 1. Most likely it was refetching and decoding that feed in the background. Session 2, with the script attribution added to the tracker, should confirm it.
- **Measured (lag session 1, 2026-12-11, near-empty preview data):** each MemeBox feed (`/api/memes/posts/viral`, `/user-submitted`) was fetched **9 times** in 4 minutes, because MemeBoxes 1–6 and view changes each refetch. Re-measure with production data.
- **Rejected approaches (do not use):** sharing one copy of the posts across all MemeBoxes; paginating the posts.
- **Where:**
  - [TheMemeBoxImplementation001.jsx](includes/uhub/src/features/profile/TheMemeBoxImplementation001.jsx): the post load (`fetch("/api/memes/posts/viral")`) and the per-post `/comments` loop.
  - [memes.ts](uhub-api/server/memes.ts): `/api/memes/posts/viral` (limit 100) and `/user-submitted`.
- **Session 3 (2026-12-12, after batch L1, Salem logged in and clicked for about 7 minutes):** the MemeBox is now the **#1 culprit**.
  - `/api/memes/posts/viral` was downloaded **9 times = 236 MB** (26.2 MB each, 35–96 s per request, 55.6 s worst on the server). Cause confirmed in
    [TheMemeBoxRenderer.tsx](includes/uhub/src/TheMemeBoxRenderer.tsx): MemeBox 1 plus MemeBoxes 2–6 each mount their own `TheMemeBoxImplementation001`, and each one
    fetches both feeds and then **one `/comments` request for every post** → **498 comment requests** (average 20 s each, because they queue behind each other).
  - The server ran `select image_url from MemeImplementation001Images where post_id = ?` **191 times (33.5 s)**: one query per post, per MemeBox (Quest 7).
  - The API's event loop froze up to **29.8 s** while building these responses, which stalls every other request (chat, stores, login) at the same time.
  - Until the feed arrives (over 80 s in Claude's headless check), MemeBox 1 says "No posts available" and the World Feed says "No posts yet".
- **DONE in the local preview (13.016):** 10 + 10 posts per batch, one query per batch, comments on demand, new batches when all were shown. Feed 26.2 MB / 35–96 s → **3.9 KB / 0.3 s**. Production after Salem's push.

### [x] Quest 42: Live chat uses a real WebSocket instead of constant polling (lag session 1)
- **What:** the uHub build forces Socket.IO to `transports: ['polling']` in production, in [MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx) (~line 4128) and [MainUhubFeatureV001ForChatModal.tsx](includes/uhub/src/features/uminion/MainUhubFeatureV001ForChatModal.tsx) (~line 147). So chat never holds one live connection. It keeps asking the server, with requests hanging open for up to 25 s each. Session 1 recorded **45 polling requests in 4 minutes**, and one of the browser's few request slots stays permanently busy, so images and API calls wait behind it.
- **Plan:**
  1. Find out why polling was forced. Most likely the WebSocket upgrade didn't pass through nginx → Apache.
  2. The preview's Apache already proxies WebSocket upgrades ([apache-uhub-proxy.conf](apache-uhub-proxy.conf)), so test `['websocket', 'polling']` in the preview first.
  3. For production, VPS nginx (`/etc/nginx/sites-available/uminion`) needs the `Upgrade` / `Connection` headers for `/socket.io/`. That's a VPS change with Salem: back up the config, run `nginx -t`, then reload.
  4. Ship the frontend change only once nginx passes WebSockets through. Socket.IO still falls back to polling if it can't upgrade.
- **Session 2 (13.011):** **223** polling requests.
- **Done when:** the lag tracker shows one WebSocket connection instead of a stream of polling requests, and chat still works.
- **Session 3 (2026-12-12):** 60 Socket.IO polling requests, some held open 20–26 s.
- **Partly done (13.019):** chat starts with polling and upgrades to a WebSocket when possible. Confirm in production; if it stays on polling, the host nginx needs WebSocket upgrade headers.
- **Final lag batch (13.024):** the `upgrade: false` line that kept the production build on polling is struck out in both chat files. In the preview
  the whole scripted session made only **3** Socket.IO requests, so the WebSocket upgrade works. **Still to do with Salem:** add the `Upgrade` /
  `Connection` headers for `/socket.io/` to the VPS nginx (step 3 above), then confirm in production. Quest 54 adds the fallback alert.
- **Production check (2026-12-12, read-only, 13.035):** a WebSocket handshake to `https://www.uminion.com/socket.io/` answers **101 Switching Protocols**, so the VPS nginx already passes WebSockets (step 3 is not needed). Left: confirm in a browser that chat stays on one WebSocket in production.
- **Login bug found by Salem in production (2026-12-12), fixed in 13.038:** the Log In form never appeared and the console showed two `/api/auth/me`
  calls and `NotFoundError: removeChild`. Cause: since Quest 12 (13.032) the split-off chunks imported `../uhub.js` **without** `?ver=`, while WordPress loads
  `uhub.js?ver=…`. The browser treated them as two different files and **ran the whole uHub twice** (two React apps fighting over one spot on the page)
  when the first chunk loaded (the Pantry warm-up about 6 s in). That was also the "launches twice" Salem saw. Now `uhub.js` is a tiny loader and
  nothing imports it, plus a guard so the uHub can never start twice. **Left:** after the push, log in on uminion.com and open a chat, then this quest is done.
- **DONE (Salem, 2026-12-12, README 13.039):** after the 13.038 push, Salem tested chat on uminion.com: "it works well… to the point of calling this particular quest complete."

### [x] Quest 3: UnionNews#14 images and store products load at a convenient time (2-B)
- **What:** the UnionNews#14 two-per-page carousel images and the store product thumbnails (UnionSAM#20, Stores #01–#30, the mountain browser) should appear when they're useful **without competing with everything else at startup**.
- **Session 2 (13.011):** **923** `/api/uploads/*` image requests for **436 distinct** product images, mostly CSS `background-image`. So all ~440 store product images load at once, 2–4 times each, averaging about 11 s each while the connection was jammed. The Pantry list request was cancelled (AbortError) because the connection was saturated; the endpoint itself returns 5,705 pantries (1.6 MB) in 0.7 s.
- **Ideas:** show product images only for the store that's open or on screen; use thumbnails (Quest 10); stop re-creating the background-image elements on every redraw, which causes the repeats; give the Pantry list a shorter payload or a map-area query.
- **Measured (session 1):** store products were fetched **32 times** (`/api/products/store/:n`). The store image timings from that session were preview artifacts (missing files); re-measure with production data (13.010).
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
- **Session 3 (2026-12-12):** in the preview, **all 440 store product images 404**, because the production data copy didn't include the uHub `uploads/` folder (Quest 47).
  The "Retry" boxes in the Stores pages and the empty squares in the right-hand Union Store column are that. Production has the files (checked: `200`, about 800 KB
  PNG each). In production the same "Retry" can still appear when the network is jammed: [product-image-cache.ts](includes/uhub/src/lib/product-image-cache.ts) gives
  up after **30 s** (`LOAD_TIMEOUT_MS`), and during session 3 an upload took 10 s on average. Fixing Quest 2 removes the jam; Quest 45 makes the files about 10× smaller.
- **Mostly done (13.017):** thumbnails load when near the screen as small WebP, no bulk preload, 90 s timeout + one automatic retry. Can't be measured in the preview until Quest 47 (the product photos aren't in the preview).
- **Final lag batch (13.024):** no picture queues any more; every store page shows all its products at once with skeletons while loading, failed
  photos retry by themselves (3 s, 10 s, 30 s, 90 s), and all store product lists load in the background when the store window opens.
  In the preview the stores no longer freeze the page (worst 0.27 s, right after a click). **Not counted done:** the real product photos can only be
  measured once Quest 47 brings in the `uploads/` folder.
- **DONE (Salem, 2026-12-12, README 13.038):** checked on uminion.com: the store pictures load fast, with the real product photos. Quest 47 (the preview copy of the photos) no longer blocks it.

### [x] Quest 45: Every uploaded image gets an automatic small WebP copy; the original loads only on click (5-B)
- **Salem's direction (2026-12-12):**
  - When someone uploads a **profile picture, banner/cover, MemeBox image or store product image**, the code makes a small WebP copy right after the upload succeeds.
  - The site shows that small copy everywhere. The **real original loads only when the image is clicked.**
  - This stops future uploads from causing the lag that Quest 44 had to fix by hand.
- **Where the copies live:** in a `pictureAssets` folder inside the uploads storage on the server (the uHub data volume, for example `DATA_DIRECTORY/uploads/pictureAssets/`). **Not in git:** uploads are created on the live server and are members' content, and the repo is public. The automatic backups (Quest 20) must include that folder.
- **Plan:**
  1. One shared helper in uhub-api (using `sharp`, as the Photo Library already does) makes `<name>.webp` (max about 1600 px for banners, smaller for profile pictures and thumbnails).
  2. Call it from every upload route: profile and cover images, MemeBox posts, store products (`products.ts`), `/api/upload`, and UmiMatch.
  3. API responses include both the small URL (shown) and the original URL (opened on click).
  4. The frontend shows the small URL and opens the original on click.
  5. **Backfill once:** make small copies for existing uploads, including the **436 store product images** (culprit #2 in 13.011) and the old memes (after Quest 8). Idempotent and re-runnable.
  6. Measure with the lag tracker.
- **Related:** this is the concrete version of Quest 10 ("serve smaller images") and the server-side resize idea in Quests 2 and 9. Quest 10 gets marked as covered by this quest when it's done.
- **Session 3 (2026-12-12):** still needed. The 440 product images are about 800 KB PNGs each (about 350 MB if all were loaded), and one MemeBox upload is a **70 MB PNG**
  that took 81.5 s to serve.
- **DONE in the local preview (13.017):** `uhub-api/server/picture-assets.ts` + `includes/uhub/src/lib/picture-assets.ts`; copies in `uploads/pictureAssets/`, backfilled at start-up (89 in the preview). Profile/cover photos are left out (same-name replacement).

### [x] Quest 4: Map which server serves what, then choose caches (2-C)
- **Result (13.009, 2026-12-11):** uminion.com and www resolve to the VPS (72.61.7.100), served by nginx and Express with no LiteSpeed. `uminion.com` 301-redirects to `www.uminion.com`. The Business Web Hosting plan only serves the old `page001` subdomain, whose SSL certificate has expired. So Hostinger's LiteSpeed/CDN settings don't affect the live site; VPS caching (Quest 5) is what counts.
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

### [x] Quest 6: Stop logging every database query (1-M)
- **What:** `log: ['query', 'error']` in [db.ts](uhub-api/server/db.ts) writes every SQL query to the console. Many routes add more `console.log` lines; products logs whole request bodies.
- **Plan:** log only errors in production. Allow query logging only when a `DEBUG` env var is set. Trim the noisy route logs.
- **DONE (13.020):** the main database logs errors only.

### [x] Quest 7: SQLite WAL mode, indexes and one-query-per-item loops (1-N)
- **What:** none of the three uHub databases is in WAL mode, so reads wait whenever something writes, and the database driver blocks the whole server while it waits. Feeds such as `buildMergedFeed` in [social-posts.ts](uhub-api/server/social-posts.ts) run one query per item.
- **Plan:**
  - Set `journal_mode = WAL` on `database.sqlite`, `memebox.sqlite` and `usersAddedProfileAndCoverImages.sqlite`. Check that the MemeBox migration in [meme-db.ts](uhub-api/server/meme-db.ts) still works.
  - Add lookup indexes.
  - Replace the per-item loops with joined or batched queries.
  - Back up first; the `-wal` / `-shm` files must be included in backups.
- **Session 2 (13.011):** with production data the API froze for up to **57.7 s**, and in 202 of 417 two-second windows for over 100 ms. The main causes are building and sending the 26.8 MB MemeBox JSON and synchronous SQLite reads of base64 images (Quest 8 removes most of this).
- **Measured (session 1):** the API's event loop froze for up to **924 ms** in its first 15 s after starting (startup migrations and first queries), and once for **706 ms** while browsing. Find out which queries or startup steps cause it, with the lag tracker's slow-query list on production data.
- **Session 3 (2026-12-12):** the per-post image query ran 191 times (33.5 s in total); `GET /api/products/stores/all/with-products` took up to 2.3 s.
- **DONE (13.016, 13.020):** WAL + NORMAL sync + busy wait on both connections; chat index; MemeBox feed and comments use batch queries.

### [x] Quest 8: Convert legacy base64 MemeBox images into files (1-L)
- **What:** old MemeBox posts store images as base64 text inside `MemeImplementation001Images`, so a post-list response can be megabytes. **Measured (13.010):** the viral feed is **26.8 MB** per request with production data. Newer uploads are already files under `uploads/memes`.
- **Plan:**
  - Write a one-time, idempotent migration: decode → run the media sanitizer → write the file → replace `image_url` with `/api/uploads/memes/<uuid>.<ext>`.
  - Back up `memebox.sqlite` and the media folder first. Verify the post counts and that every image displays.
- **DONE in the local preview (13.016):** one-time move of every base64 picture into `uploads/memes/` files, with a full backup first (86 moved in the preview). Production runs it on the first start after the push.

### [x] Quest 9: Stop holding big uploads in memory (1-O)
- **What:** `express-fileupload` keeps whole files in RAM with a 50 GB limit, and `express.json` / `urlencoded` also allow 50 GB ([server/index.ts](uhub-api/server/index.ts)). One large upload can stall or crash the API container.
- **Plan:**
  - Use temporary files on disk (`useTempFiles`) for the routes still using `express-fileupload`.
  - Set JSON and form limits to about 1 MB.
  - Leave the MemeBox and photo streaming uploads, which already stream to disk, unchanged.
- **Session 2 (13.011):** a single MemeBox upload took 46 s, and a stored meme image is 68.7 MB. Add a sensible upload size cap and server-side resizing (pairs with Quest 2).
- **DONE (13.020):** general uploads use temporary files instead of memory.

### [x] Quest 12: Split the 1.3 MB bundle (1-P)
- **What:** `uhub.js` is a single 1.3 MB file.
- **Plan:** load Pantry/Leaflet, UmiMatch, Million-Pixel, the Snake game and the MemeBox only when they're opened (`React.lazy` / dynamic `import()`).
- **Watch out:**
  - The Vite output names in [vite.config.js](includes/uhub/vite.config.js) assume a single `uhub.js`.
  - The extra chunk files must ship in the WordPress image.
  - The deploy byte-check in `scripts/deploy-vps.sh` only compares `uhub.js`.
- **Final lag batch (13.024):** still one 1.3 MB file. After the lag batch it's the biggest remaining start-up cost besides the 774 ms first layout (Quest 14).
- **Partly done (13.032):** the map stack (Leaflet) is split off: the Pantry finder and the UmiMatch location map load from `dist/chunks/` only when
  opened (Pantry is also fetched quietly ~6 s after the page settles, so it stays instant). `uhub.js` 1.29 MB → 0.91 MB (262 KB compressed). All CSS
  stays in `uhub.css`. **Left:** Million-Pixel and Snake live inside the hub file itself, so they can only be split after they move into their own
  files (Quest 25). The deploy byte-check still compares only `uhub.js` (fine: the chunks ship in the same `dist/` folder).
- **Million-Pixel and Snake split off too (13.036):** each loads from `dist/chunks/` only when opened (small: 3 KB and 5 KB). `uhub.js` now 0.90 MB (260 KB compressed). Left: nothing big that is opened rarely; the MemeBox shows on every page load, so splitting it wouldn't help.
- **Fix (13.038):** the 13.032 split made the chunks import `../uhub.js` without `?ver=`, so the uHub ran twice in production (Quest 42 note).
  `uhub.js` is now a ~0.1 KB loader; the app itself is `dist/chunks/main-<hash>.js`, and the Admin Hub (Quest 25) is its own chunk too. The deploy
  byte-check still compares `uhub.js` (it changes whenever the main chunk's name changes, so it still proves a fresh deploy).
- **DONE (Salem, 2026-12-12, README 13.040):** everything big that opens rarely loads separately, and the double-start it caused is fixed and confirmed in production.

### [x] Quest 13: Stop whole-dashboard re-renders (1-Q)
- **What:** the main hub component has 148 pieces of state. The mobile 6.7 s and 7.6 s slot timers (`useAlternatingFeatureSlot`) re-render the entire dashboard on every tick.
- **Plan:** move those timers, and any other ticking state, into small components of their own.
- **Measured (session 1):** after the page loaded, clicking around caused **26 freezes totalling 2.8 s** (worst 359 ms), with frames per second dropping to **7**. No downloads finished just before them, so they're the page's own JavaScript redrawing. The tracker now records which script and which click caused each slow frame.
- **Session 2 (13.011):** React's scheduler (`MessagePort.onmessage`) caused 89 slow frames (42 s in total). The hub's click handler caused 28 s, with clicks such as "View product details" taking up to 5 s. Store action code ("Add to cart" buttons) on a `setTimeout` caused 16 s, and CSS animation-event handlers (`onanimationiteration`) 3 s. Total page DOM reached **13,193 elements**.
- **Session 3 (2026-12-12):** React's scheduler caused 129 slow frames (48 s in total, worst 4.6 s); the hub's click handler 14.6 s ("Custom 5" froze the page 1.9 s).
  The 10,000-button scroll is a separate, specific case: Quest 46.
- **Salem OK'd this quest (2026-12-12):** give the busiest parts of the hub their own small stores/components.
- **Partly done (13.018, 13.024):** the 10,000-button scroll (Quest 46), the bottom promo carousel (`BottomPromoCarousel`) and every carousel timer no
  longer redraw the whole hub; carousels switch with `startTransition`; the Everything list no longer reshuffles 433 products on each redraw.
  **Left:** clicks like "View product details" still cost up to about 0.28 s (desktop, 40 random clicks: 57 slow frames, 4.1 s in total), and the
  Users Stores grid holds 3,897 of the front page's 5,450 elements. Next: move the product-details modal and the store grids into their own components.
- **Lag session 5 (13.026):** opening the stores window 654 ms → 79–109 ms (one batched store load, page changes as transitions, Everything list
  drawn in steps). **Left:** "Custom 5" 351 ms; switching between mobile and desktop layout (window crossing 767 px) 525 ms; Find a Pantry about 0.2 s.
- **Called done by Salem (2026-12-12):** the leftovers ("Custom 5" 0.35 s, the mobile/desktop layout switch 0.5 s, "View product details") are fine as they are.
### [x] Quest 46: Scrolling the 10,000 Customizable-Buttons redraws the whole hub (session 3)
- **What:** Salem's last action in session 3 was scrolling the top-right 10,000-button panel with its scroll bar. The tracker recorded a run of **230–436 ms frames**
  (about 3–4 frames per second instead of 60) for the whole scroll, all from React's scheduler.
- **Cause:** the panel's `onScroll` in [MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx)
  (around line 5250) calls `setCustomizableButtonPage` for every page it passes. That state lives in the ~6,000-line main hub component, so **every page crossed
  redraws the entire hub**, including the long `customizableButtonPage === … ? … :` icon chain for all 16 buttons.
- **Plan:** move the 10,000-button panel (its page state, scroll handler and grid) into its own small component, so scrolling redraws only those 16 buttons.
  Tell the hub the page only when the scroll stops (or when a button is clicked). Replace the long icon chain with a small lookup.
- **Done when:** scrolling the panel stays near 60 fps in the tracker, and every button still does what it does today.
- **DONE in the local preview (13.018):** only the 16-button grid redraws while scrolling; the hub gets the page 200 ms after scrolling stops.

### [x] Quest 14: Legacy front-page timers (not yet discussed)
- **What:** the old script in [front-page.php](wp-content/themes/astra-child/front-page.php) still runs placard rotations every 3 s, 4.5 s and 9 s, a GIF rotation every 5 s, and schedule retry/reorder loops alongside uHub.
- **Plan:** decide which legacy sections are still visible, and turn off the rest.
- **Session 2 (13.011):** one legacy `setInterval` (the page's inline script) caused a single **14.8 s** render. The placard rotations (`showNextPlacard…` every 3 s, 4.5 s and 9 s) swap ~40 MB PNGs, so each swap means decoding a giant image. Quest 44 shrinks the images; this quest also stops the hidden rotations.
- **Session 3 (2026-12-12):** `/includes/*.png` placard ads (`WYSad001.png`, `Uminionad001.png`, up to 612 KB) were downloaded **25 times**: the rotations re-request them.
- **Partly done (13.015, 13.019):** the pictures the timers swap are small WebP now and browsers keep them 7 days, so rotations stop re-downloading. The legacy timers themselves still run (decide later which sections are still visible).
- **Final lag batch (13.024):** 47 legacy `<img>` tags in `front-page.php` got `loading="lazy" decoding="async"`. **Left:** the WordPress page's first
  layout frame takes about **774 ms** (the big inline CSS and markup of `front-page.php`), and the legacy timers still run.
- **Called done by Salem (2026-12-12):** "everythings working wonderfully lag wise." The legacy timers stay as they are.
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
- **(13.009) Confirmed broken:** `page001.uminion.com` points to the Business Web Hosting servers, and its **SSL certificate has expired**, so browsers refuse those links. Also, `uminion.com` 301-redirects to `www.uminion.com`. Decide whether cart links should use `https://www.uminion.com/cart?...` directly to skip the redirect (same site either way).
- **Check first:** images now loaded from `page001.uminion.com/wp-content/...` and `/StoreProductsAndImagery/...` must exist at the same paths on `uminion.com`.
- **Recount for Salem's double-check (2026-12-12, README 13.038; nothing changed yet):**
  - **Links to `page001.uminion.com` in code:** [MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx)
    `broadcasts` object (2 pictures `iArt06505.15/16-Made-on-NC-JPEG.png`); [init-data.cjs](uhub-api/scripts/init-data.cjs) default carousel links
    (`/cart/?add-to-cart=UStoreButton005.026–028.01A` and `/product/official-uminion-union-card/`); [host-pantry-form.tsx](includes/pantry-finder/src/pages/home/host-pantry-form.tsx)
    poster link. `init-data.cjs` also *recognises* the old host in two picture migrations (keep that until the database is cleaned).
  - **Internal names:** `emojiLineForGitHubQuest34onFrontPage001` (front-page.php ×3 incl. CSS, main.tsx, index.html, local-preview lag scripts);
    `CustomButtonsPage001sNextPageButton` (main hub ×4, mobile-dashboard test ×2); "FrontPage001"/"page001" comments (App.tsx, main.tsx);
    the BetaButton label "Page001" and a "page001" comment in front-page.php.
  - **Tests and docs:** startup-api and product-images tests (cart-link fixtures), README, CLAUDE.md, this file. Old lag-trace logs in `local-preview/` (not in git) also mention it.
  - **Database (can only be listed on production, with Salem):** saved carousel links from the defaults above, member product `payment_url` values, and any
    other saved text containing `page001` (one search query per table, read-only, before the clean-up).

### [ ] Quest 16: Connect stores #01–#30 and the Main Cart to WooCommerce (1-B, 1-D)
- **Salem (2026-12-13, README 13.041):** during the WooCommerce work, move the **stores** and **Main Cart** code out of
  `MainUhubFeatureV001ForMyProfileModal.tsx` into their own files (like `features/hub/` and `features/custom-buttons/` in 13.041), and document how
  they connect in the README. Also decide about `ProductBox` in that file: an old store product card with add-to-cart that **nothing uses**
  (reuse it or delete it).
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
- **Ideas for Salem to choose from (2026-12-12, README 13.038; free plugins only; nothing built):**
  - **What exists today (keep and upgrade it):** products live in uHub's database with name, description, price, pictures and a WooCommerce **SKU**
    field already in the product forms (`MainUhubFeatureV001ForAddProductModal/EditProductModal`); each has a seller (`seller_id`) and a store (#01–#30 or
    a user store). The Main Cart (`internal-cart.ts`, `MainCartView.tsx`, `/api/products/cart`) already holds union **and** user items for a logged-in
    member, with quantities and "saved for later"; only its Checkout button is switched off. WooCommerce runs on the same domain (VPS WordPress).
  - **Idea A, recommended: "uHub bridge" (no extra plugin).** When a member saves a product, uhub-api creates/updates the matching WooCommerce product
    through WooCommerce's built-in REST API (name, description, price, SKU, picture, plus `seller_id` and store as hidden product data). Checkout happens
    **inside the uHub** in a side panel next to the product, using WooCommerce's built-in **Store API** (`/wp-json/wc/store/v1/cart` and `/checkout`), so
    nobody leaves the page; the Main Cart is copied into the WooCommerce cart by SKU at that moment. Payment through the free WooCommerce Stripe or
    PayPal Payments plugin. The Union receives all money. A signed "order paid" webhook tells uhub-api, which records what is owed to each seller; the
    seller marks "shipped" (with tracking); admin 1 presses **Release payment** in the Admin Hub, and the payout is sent (by hand at first: PayPal/bank).
  - **Idea B: a free marketplace plugin** (Dokan Lite, WCFM Marketplace free, or MultiVendorX free). User stores become "vendors"; the plugins keep a
    per-seller balance and a **withdrawal request that the admin approves**, which matches the middleman idea out of the box. Downsides: sellers'
    products must still be synced from the uHub forms (as in A), the plugins add their own dashboards and pages, and automatic split payouts are often
    paid add-ons (check each plugin's free list first).
  - **Idea C: quickest start.** Keep the uHub cart, and open WooCommerce's own checkout page in a pop-over window (an iframe on the same domain) after
    adding the items by SKU. Works fast, looks less built-in; good as step 1 of A.
  - **Idea D: free side-cart / direct-checkout plugins** (for example "Side Cart for WooCommerce" or "Direct Checkout for WooCommerce") for the legacy
    WordPress pages. They don't reach inside the React uHub, so they only help the old front-page buttons.
  - **Idea E: Stripe Connect (later).** Lets the money go to sellers automatically after the admin's release, with Stripe doing the seller identity
    checks. Usually needs a paid plugin or our own code with Stripe's API; worth it once volume grows.
  - **Important before real money:** holding buyers' money for other sellers can count as acting as a payment middleman (money-transmission rules,
    taxes, seller tax forms). Payment companies' marketplace products (PayPal/Stripe marketplace features) handle much of this; check with an
    accountant or lawyer before launch. Backups (Quest 20) must be running first.

### [ ] Quest 73: WooCommerce email: let WordPress send email (an SMTP mail plugin) (Part 2; moved from Optional Extras by Salem, 2026-12-14; first added 2026-12-13: "we have no mail or email plugin right now")
- **Why:** the 13.045 alert emails, WooCommerce order emails ("thank you for your order", "new order" to the shop), and WordPress password
  resets all use WordPress's `wp_mail`. With no mail plugin, WordPress hands mail to the server's own mail program, which **the preview does not
  have, and production most likely does not either** (Docker WordPress images ship without one). Traffic → Store + email then shows the
  emails as failed, with the reason ("WordPress could not send mail").
  > Salem's note (13.045): "The emails don't actually arrive yet. The preview can't send mail, and production WordPress probably can't
  > either until an email-sending service (SMTP) is set up. The page says so when it happens."
- **Two parts:** (1) a plugin that sends WordPress mail through a proper mail service, and (2) the mail service itself (an account that
  sends mail for `@uminion.com`). Salem enters the account details in WordPress (never in chat, code or GitHub).
- **Recommended plugins (pick one):**
  - **FluentSMTP** (free, fully open source, no paid version holding features back): works with most mail services, can keep a **backup
    service** that takes over when the first one fails, keeps an email log with resend, and its own failure alerts. First choice for Uminion.
  - **WP Mail SMTP** (by WPForms; the most installed): very easy setup wizard and good guides; the free version covers the basics, and the
    email log, alerts and backup connection are paid extras.
  - **Post SMTP**: free email log with resend, and failure notifications (also to a phone app); a good choice if seeing every sent email matters most.
- **Recommended mail services (check each one's current free allowance and price when choosing):**
  - **Brevo** (formerly Sendinblue): a free daily allowance that fits a small site; simple SMTP or API setup; works with all three plugins.
  - **Amazon SES**: very cheap per email and very reliable, but setup is more technical (AWS account, leaving its "sandbox").
  - **Postmark** or **Mailgun**: built for site emails (orders, resets, alerts), very good delivery, paid after a trial or small free tier.
  - **Hostinger email** (the mailbox that comes with the hosting plan, if `@uminion.com` mail is set up there): no new company, but mailbox
    sending limits are low and it is not made for shop emails.
- **Also needed (in the domain's DNS):** SPF, DKIM and DMARC records for `uminion.com`, given by the mail service, so mail is not marked as spam.
- **Done when:** a plugin and a service are chosen and set up in production WordPress, a test email arrives, WooCommerce order emails arrive,
  and Traffic → Store + email shows emails as sent. Then Quest 75 (more alerts, choose the addresses) can start.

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
- **Salem's decision (2026-12-12):** Quest 17 is done **with the WooCommerce batch**, later. Don't do the "0 tickets" part on its own now.
- **The goal, in depth (from reading every Million-Pixel file: [million-pixel.ts](uhub-api/server/million-pixel.ts),
  [MillionPixelView.tsx](includes/uhub/src/features/profile/MillionPixelView.tsx), the three tables in `init-data.cjs`, center view `Million-Pixel#23`):**
  - **What it is:** one shared 1,000 × 1,000 canvas (a million pixels), opened as center view `Million-Pixel#23` (the palm-tree button: button 4 on page 1 of the
    10,000 buttons; on phones it shows in place of the MemeBox). Members pick a pixel, pick a colour, and pay **PixelTickets** to paint it.
  - **Rising price, limited changes:** each pixel can be changed **at most 10 times**; each change costs double the last: 1, 2, 4, 8, 16, 32, 64, 128,
    256, 512 tickets (1,023 tickets for a pixel's whole life). Early pixels are cheap; fought-over pixels get expensive.
  - **History:** every change is saved (`MillionPixelHistory`). The buttons **1–10** show the canvas as it looked at each round of changes (every pixel's
    1st colour, 2nd colour, …); **Live** shows today's colours. So the canvas is also a record of how it grew.
  - **How tickets are bought (the part this quest builds):** PixelTickets are **WooCommerce products** (for example packs of 10 / 100 / 1,000 tickets,
    each with its own SKU), bought in the same combined cart and checkout as everything else (Quest 16). When WooCommerce reports the order as paid
    (a signed webhook), uhub-api adds the tickets to the buyer's balance (`MillionPixelUserTickets`), and writes the order and line number into a new
    purchases table so **each order credits exactly once**, even if the webhook arrives twice. Refunds take the tickets back (or flag the account if
    they were already spent: Salem decides).
  - **Which account gets the tickets:** the checkout started from the uHub sends the uHub user id with the order (hidden order data), so tickets never
    depend on guessing by email.
  - **Free tickets end:** new balances start at **0**. The 1,000 free tickets already saved for accounts that opened Million-Pixel: count them in
    production, then Salem decides (reset to 0 with a backup, or keep as a launch gift). Only then remove the `userId !== 1` gate.
  - **Seen in the code, to fix in the same batch:** `GET /api/million-pixel/pixels` sends every painted pixel in one answer (at a million pixels that's
    tens of MB; send a picture of the canvas or tiles instead); the change route has no rate limit; the pixel panel doesn't show the next price; the
    "Log in" state shows no Buy button yet (add one that opens the PixelTicket products).
  - **Analytics:** tickets bought, tickets spent, pixels painted per day (Quest 54).
- **Done when:** buying a ticket pack in test payment mode credits the right account once, painting spends it, refunds behave as decided, no account
  gets free tickets, and the user-1 gate is removed.

### [~] Quest 5: Caching for the VPS app: uHub bundle, uploads, media and public API reads (2-C)
- **What:** Hostinger's cache tools don't cover the Docker apps, so the VPS has to send good caching instructions itself. All free.
- **Plan:**
  - **Uploaded media** (`/data/...`, `/api/uploads/...`): file names are already unique per upload, so send `Cache-Control: public, max-age=31536000, immutable` from Express static. Keep `no-store` where it's deliberate (the photo library).
  - **`/uhub/dist/uhub.js` and `.css`:** already cache-busted with `?ver=<file time>` in `front-page.php`, so they can be cached long-term too. (13.009: production currently sends an ETag but **no `Cache-Control`**.)
  - **Public reads that rarely change** (`/api/carousels/:slot/items`, `/api/broadcasts/union-news-14/images`, `/api/products/store/:id`, `/api/uhome-hub-buttons`, site pages): send `ETag` plus a short `max-age`, and optionally a small in-memory cache that admin edits clear.
  - **Host nginx on the VPS** (in front of port 4002; config `/etc/nginx/sites-available/uminion`, per section 15): enable gzip/brotli and `proxy_cache` for static media. Back up the config file first, and test with `nginx -t` before reloading.
  - **Optional, needs Salem's approval (not in Kodee's list):** a free Cloudflare plan in front of the VPS as its CDN, if Hostinger's CDN can't front the VPS.
- **Never:** run `docker prune` or delete volumes to "refresh" anything (Kodee agrees).
- **Cache ideas from the final lag batch (13.024, Salem: "if theres cache ideas; you write them in the quests"):**
  - **Preload the pantry list while the Pantry view is closed:** after the page has settled (idle time), fetch `/pantry-api/api/pantries` into the shared
    list (`loadPantryList()`), so opening Pantry is instant. Send it with `ETag` + a short `max-age` so repeat visits cost nothing.
  - **Skeletons ready before pictures:** keep the skeleton CSS in the first CSS the page loads (not behind the bundle), so skeletons show from the very
    first frame, then pictures replace them.
  - **Store product lists:** cache `/api/products/store/:n` (`ETag`, short `max-age`, cleared on admin edits) and keep the 31 lists in the browser
    (sessionStorage) so a second visit shows the stores without asking the server.
  - **Picture caching:** WebP copies under `/api/uploads/pictureAssets/` never change under the same name, so they can be `immutable` for a year.
  - **Emojis (Salem's reminder, 2026-12-12):** add the emoji pictures (`/EmojisForUminionWebsite/*.webp`, also under `/uhub/dist/`) to the cache
    plan. They're small WebP since 13.024 and Apache already sends them a 7-day cache (13.019); decide on a longer, `immutable` cache and preload
    the few used on every page.
  - **HTTP/2 on the VPS nginx:** browsers allow only 6 connections per site over HTTP/1.1, so pictures queue behind each other. HTTP/2 removes that
    limit (check `listen 443 ssl http2;`, back up the config, `nginx -t`, reload).
- **Slow pictures to replace in production (Salem, item G: over 0.33 s is slow; measured in session 4):**
  - Store pictures (missing in the preview, so not measurable here; check in production): `/data/uploads/store-images/4-banner-1771887057668.jpg`,
    `3-banner-1771437963208.jpg`, `3-badge-1771469210690.jpg`, `4-badge-1771887052337.jpg`.
  - UnionNews#14: `/data/broadcast-images/union-news-14-1784299009676.jpg` (555 KB, 0.40 s) and `union-news-14-1784299024337.jpg` (283 KB, 0.39 s).
    New uploads get WebP copies automatically; replacing these two with smaller pictures helps the first page.
  - `includesUserPictures` WebPs at 0.34–0.58 s, slow mainly because many loaded at once (HTTP/2 above fixes most of it): UnionRadioLogoVersion002
    (313 KB, the biggest), WYSad001 (330 KB), ReportABugImage001, ShareToSocialsBanner002.01, UminionUversion002, Banner002, BraceletsVersion001,
    UminionCardVersion001, UminionLogo000.01.2025Classic, UnionRadioLogoVersion003, tshirtsversion002, Banner001, UminionUversion001,
    UkraineLogo001, Tshirtbatchversion001, Uminionad001. Ones over 150 KB are worth re-saving smaller.
  - Fixed in 13.024: `UminionAnchor.png`, `defaultUminionUbadge.png` and the emoji PNGs (now small WebP).
- **Code side done (13.030):** WebP copies (`/api/uploads/pictureAssets/`) cached a year (`immutable`); UnionNews#14 pictures (`/data/broadcast-images/`)
  7 days; `uhub.js` / `uhub.css` a year when loaded with `?ver=` (every deploy changes the address), otherwise checked each time; split-off chunks a year.
  Public API answers already carry ETags, so unchanged answers come back as a tiny "not modified". **Left (needs Salem, VPS):** the nginx part
  (gzip/brotli, HTTP/2, optional `proxy_cache`) and the emoji reminder above.
- **Production check (2026-12-12, read-only, 13.035):** nginx already serves **HTTP/2** and **gzips `uhub.js`**; the 7-day picture cache (13.019) is live. JSON API answers are not compressed (small; Quest 55). So the nginx part shrinks to optional `proxy_cache` and JSON compression.
- **Moved to Part 2 (stores, cart, WooCommerce) by Salem (2026-12-12, README 13.038)**, together with every caching quest (Quest 11 too).

### [ ] Quest 11: WordPress-side caching with LiteSpeed and Hostinger CDN (2-C)
- **(13.009) Mostly moot:** Quest 4 showed uminion.com is served by the VPS, not the LiteSpeed hosting plan. The LiteSpeed/Hostinger-CDN parts only matter if the site ever moves there. The `session_start()` point below still applies to any future page caching on the VPS.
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
- ~~**Moved to Optional Extras by Salem (2026-12-12), at the end).**~~ (out of date)
- **Moved to Part 2 with Quest 5 (Salem, 2026-12-12, README 13.038):** all caching quests now sit with the WooCommerce work.

---

## Part 3: Reliability, deploys and code health

### [ ] Quest 40: Make the code itself refuse to mix preview and production (3-A)
- **What:** nothing in the code knows whether it's the preview or production. The safety today comes only from separate computers and from which Compose file is run (see README 13.000 Open warnings). One wrong command could point test code at real data, or the reverse, and nothing would stop it.
- **Plan:**
  - Add an `UMINION_ENVIRONMENT` setting, `production` or `preview`, written into each Compose file. uhub-api and pantry-api refuse to start without it, print it at startup, and report it in their health check.
  - Mark each data volume on first start: write a small file such as `.uminion-environment` into the data folder. If a container's setting doesn't match its volume's mark, it refuses to start. This stops the preview from opening production data, and production from opening preview data.
  - The preview shows a visible "PREVIEW – local test data" banner, so nobody mistakes it for the live site.
  - `launch.ps1` refuses to run if Docker is pointed at a remote machine (`docker context show` must be local). `deploy-vps.sh` confirms it is starting `production`.
  - Document how to reset only the preview's data (never production's), and add tests.
- **Done when:** each mismatch has been tried in the preview and was refused, and the README warning #1 is removed in this quest's change-log entry.

### [x] Quest 22: Delete the five unused components (1-EE)
`MainHubUpgradeV001ForMyProfileModal.tsx`, `MainHubUpgradeV001ForSisterUnionRoutes.tsx`, `MyStoreView.tsx`, `MyStoreAddProductForm.tsx`, `MyStoreProductSection.tsx`. Re-check for importers first, delete them, rebuild, and run the tests.
- **Done (13.029):** the five files are deleted. `MainHubUpgradeV001ForChatModal.tsx` was only used by one of them and is now unused too (left for Salem to decide).
- **The six old `MainHubUpgradeV001For…` files were deleted too (Salem, 2026-12-12, README 13.039)** after a deep check found nothing connected.

### [x] Quest 23: Remove the production debug patches (1-FF)
- In [uhub-api/server/index.ts](uhub-api/server/index.ts): `sanitizeStringRoute`, `patchMethodOn` and the Router prototype patching.
- In [pantry-api/server/index.ts](pantry-api/server/index.ts): the path-to-regexp `parse` patch and `installMountLogging`.
- **Done (13.029):** removed from both servers. Every route is registered with a plain written path, so the patches never changed anything; the pantry ones only wrote log lines.
### [x] Quest 24: One authentication middleware (1-GG)
`server/index.ts` defines its own `authMiddleware`, which duplicates `authenticate` in [auth-middleware.ts](uhub-api/server/auth-middleware.ts), and several modules read `JWT_SECRET` separately. Keep one middleware and one place that reads the secret.
- **Done (13.029):** `auth-middleware.ts` is the one login check (`authenticate`, `authenticateOptional`, `readTokenUser`) and the one place that reads the sign-in secret. `index.ts`, `memes.ts`, `auth.ts` and `chat.ts` use it. 401 answers carry both `message` and `error`. The weak fallback secret is left for the security quests.
### [x] Quest 25: Gradually split the giant files (1-HH)
- **Rule:** don't rewrite.
- **Plan:** move one feature per change out of the 6,070-line hub into its own file (UnionRadio, Admin Hub, the stores browser `QuadrantsModal`, Snake), testing after each move. Do the same later for the legacy `front-page.php` script.
- **First step done (13.031):** the stores window (`QuadrantsModal`, ~1,070 lines) moved to [QuadrantsModal.tsx](includes/uhub/src/features/profile/QuadrantsModal.tsx); the store list and `Product` type to [stores-data.ts](includes/uhub/src/features/profile/stores-data.ts). Next candidates: Million-Pixel, Snake (this also lets Quest 12 split them off), UnionRadio, Admin Hub.
- **Second step done (13.036):** Million-Pixel → [MillionPixelView.tsx](includes/uhub/src/features/profile/MillionPixelView.tsx) and the Snake game (with all its state) → [SnakeGame.tsx](includes/uhub/src/features/profile/SnakeGame.tsx). Snake's 150 ms game tick used to redraw the whole hub while playing; now it redraws only its own window. Next candidates: UnionRadio, Admin Hub.
- **Third step done (13.038, Salem approved the Admin Hub only):** the Admin Hub window and the two editors only it opens (30BKG and the L/C/R/Up/Down
  carousel editor) → [AdminHub.tsx](includes/uhub/src/features/profile/AdminHub.tsx), with the small shared types/helpers in
  [admin-hub-shared.ts](includes/uhub/src/features/profile/admin-hub-shared.ts). It loads only when a high-high-high admin opens it (15 KB chunk).
  ~~Next candidates: UnionRadio, Admin Hub.~~ (out of date) **The UnionRadio split moved into Quest 48 (Salem, 2026-12-12).** No other candidates are planned.
- **DONE (Salem, 2026-12-12, README 13.040):** the planned steps are done. The UnionRadio split is part of Quest 48 and the UmiMatch split is part of
  Quest 62. Other parts that could move out later are listed in README 13.040 (deep dive of the hub file); each needs Salem's go-ahead.

---

### [x] Quest 62: UmiMatch#22 overhaul (Salem, 2026-12-12; done in the preview, README 13.040 + README section 17)
- **Why:** Salem asked for UmiMatch to be done before UnionRadio, with everything in one place for easy upkeep, using the deep-dive findings.
- **Done (13.040):**
  - **Bug fixed:** saving UmiMatch Settings failed for everyone in production (it wrote `priority_image`, and the map read `lat`/`lng`, columns that
    never existed). `init-data.cjs` adds the missing columns on the next start; errors now show on screen instead of failing silently.
  - **Own folder:** `includes/uhub/src/features/umimatch/` (window, Settings, map, shared helpers), loaded only when UmiMatch opens. ~270 lines left
    the hub file (4,504 → 4,241). Server: [umimatch.ts](uhub-api/server/umimatch.ts) + [umimatch-rules.ts](uhub-api/server/umimatch-rules.ts).
  - **Location done safely (Quest 32):** city + a spot rounded to ~1.7 miles; others see the city and a rounded distance; the map shows one circle per
    city with a count. Pin pictures no longer load from GitHub/unpkg/cdnjs.
  - **Discover (Quest 33):** mutual gender / interested-in, both people's distance, random order, 10 at a time, skipped people come back after 30 days,
    ~~"Undo last swipe" (10 minutes, not after messaging).~~ Out of date (13.041): undo brings back the previous person only.
  - **Messages (Quest 31):** only between matches; live over the existing Socket.IO connection; unread counts; a real "It's a Match!" screen.
  - **Safety:** 18+ confirmation and short rules before signing up (wording in `umimatch-shared.ts`, Salem can change it); unmatch / block / report;
    reports keep a copy of the chat and show in a Reports tab for top admins.
  - **Photos (Quest 34, UmiMatch part):** checked to really be pictures, 20 MB max, small WebP copies, replaced/removed photos are deleted.
  - **Checks:** 8 new tests (`uhub-api/tests/umimatch.test.mjs`), 30-step API walk-through and a browser check in the preview; all passed.
- **Left for Salem:** check it in production after the push (sign up, Settings save, city, a photo). The rules wording is a first draft.
- **Round 2 (13.041, Salem 2026-12-13, preview):** nobody who never signed up is kept in any UmiMatch record (old rows from just opening it are
  removed on start); undo = previous person only; no read receipts (read times never leave the server); swipe the card (right Like, left Skip, up
  **Supah-Interested**) or use the buttons; tap a card for the full profile (all photos, swipe between them, bio; X top-left closes); "It's a Match!"
  must be swiped **up to talk** or **down to keep swiping** (no buttons, so bots can't click through); "Would you like notifications?" asked right
  after signing up, never before (text: "There's ppl Chanting Yo Name Ovah-at: UmiMatch"); Reports only for **user id 1**, with archiveButton /
  delete / removeUser / PermaBan, every click logged, closed records packed weekly. Closed-browser notifications: Quest 65.
- **Round 3 (13.042, Salem 2026-12-13, preview):** prompts (like one exact answer + a note up to 500 characters, which becomes the first message
  on a match); 10-second voice hello (heard only by pressing the voice button on an opened profile; stored privately); private profile tips (only
  in your own Settings); a prompt behind each photo that only matches can flip to (press and hold, or the Flip button), with a "flipped by N"
  count for the owner; 3 interests (emoji + up to 15 characters); intention + "show me people here for"; **swipe down = game invite**: two invites
  = a game match whose chat opens after 90 s of playing; tic-tac-toe in any match's chat (games vanish on unmatch; more games: Quest 67);
  reactions with the site's emojis (how to add more: README section 17); scam-word warnings + the **scamMessagesButton** for user 1; heat-glow
  map, pulse when someone in your town is Supah-Interested, draw-your-own search area, hide my town / hide my marker; arrows on desktop
  (keys or click) and on phones only with "On-screen arrows"; **Supah-Interested 3 a day**; **PermaBan greyed out until Quest 66**; user 1 can
  look after reports without signing up for UmiMatch.
- **Throwaway test accounts (preview only, 13.041):** `UmiTester01`–`UmiTester20` plus the script-made `uumitest…` / `uumi2…` accounts. **Delete them
  (restore the preview from its backup volumes) when Salem's testing is done.**

### [ ] Quest 48: UnionRadio overhaul (before security; 6-D/H)
- **What:** everything UnionRadio: the legacy player and schedule in [front-page.php](wp-content/themes/astra-child/front-page.php), its PHP endpoints in
  `/root/private-includes` (`getScheduledMp3s.php`, `submitMp3.php`, `uploadRecordedAudio.php`, …), the audio in `/URTesting001/uploads` (31 M4A, 8 MP3)
  and `/uploads` (44 WAV), the UnionRadio GIF/MP4 rotations and logos.
- **Status:** **paused during the lag work** (Quest 50): uploads disabled and autoplay off, with notes in the code on how to turn them back on.
- **Salem's copies:** `includes`, `uploads`, `URTesting001` folders and zips on Salem's desktop are the safe copy while the quests run.
- **To decide here:** the permanent home of the audio (git folder vs. server volume), and whether the MP4s are used.
- **Includes the UnionRadio split (moved here from Quest 25 by Salem, 2026-12-12):** move the uHub's `UnionRadioPlayer` (and its paused notice) out of
  `MainUhubFeatureV001ForMyProfileModal.tsx` into its own file, the same way as the stores window, Million-Pixel, Snake and the Admin Hub
  (move unchanged, test, then load it only when opened). Do it as part of this overhaul, not before.
- **13.047 (Salem, 2026-12-14): split into Quests 78–82 below, in that order. Nothing is built until Salem says go.** The findings that shaped them
  (what is in Salem's `Documents\Folders4Claude`, `db.Conn.Ver01.php`, where the old radio showed things) are in README 13.047.
  The `UserBroadcastEpisodes` / `…Plays` / `…Votes` / `…Favorites` / `…Comments` / `…Media` tables already exist in `database.sqlite`; use them
  rather than adding new ones where they fit.

### [ ] Quest 78: Legacy UnionRadio entries in development only ("legacyUnionRadioEntriesBeforeV3.4..5+") (Salem, 2026-12-14)
- **Why (Salem):** prove the whole flow (upload → schedule → play → archive → votes) with real old entries before anything new goes live.
- **Source:** Salem's `Documents\Folders4Claude\URTesting001\uploads` (31 M4A, 8 MP3, 36 logo pictures; names are PHP `uniqid` stamps, about
  April–October 2025) and `Folders4Claude\uploads` (44 WAV browser recordings). Titles, descriptions, air times and votes are only in production
  MySQL (`audios`, `AudioUserVotes`); the preview's MariaDB has none of them. Ask Salem whether to export those rows for the preview, or to
  name the entries from their files.
- **Rules (Salem):** every one of these files is labelled `legacyUnionRadioEntriesBeforeV3.4..5+`; **none may ever reach production or GitHub.**
  A seed script copies them into the preview's data volume only, and refuses to run unless a preview-only switch is set in
  `docker-compose.preview.yml` (until Quest 40 the computers are the only other guard). The rows get a `legacy` mark so Quest 82 can find them all.
- **Done when:** the legacy entries play, archive and vote in the preview, and a check proves none of the files is tracked by git.

### [ ] Quest 79: One UnionRadio, in its own folder, modelled on the old front-page radio (Salem B + C, 2026-12-14)
- **What:** combine the old front-page radio (`front-page.php` + 24 PHP endpoints) and the uHub's `UnionRadioPlayer.tsx` into ONE working radio in
  `includes/uhub/src/features/unionradio/`, loaded only when opened. The old radio is the model; upgrade it and clean the code.
- **Keep from the old radio:** the UnionRadio logo as the record button; "Upload Mp3?" form (title, description up to 1000 characters,
  "When to Air?", logo); the schedule; the GIF logo rotation; archive tabs (Archive, Most Upvoted, Random, This Year's, Recently Played,
  Last Year's); ⬆️/⬇️ votes with totals; logo up to 100 px; "Show More". Videos (`#submitVideo`) are decided here: keep or drop.
- **Server:** the PHP endpoints become uhub-api (Express) routes with the usual login check, upload cleaning (Quest 74) and rate limits.
- **Lag split (approved by Salem once agreed):** a tiny always-loaded part holds the one `<audio>` element and the site-wide mute, so sound keeps
  playing when the uHub window or the radio view closes; the radio window itself (archive, upload form, calendar) loads only when opened.
- **Done when:** one radio works on desktop and phone in the preview with the legacy entries, and the old front-page radio is switched off
  (removed only after Salem has read README 13.047's "where everything showed up / where it will go").

### [ ] Quest 80: Playback order, never cut off, 3-second preload (Salem, 2026-12-14)
- **Order:** a new visitor hears the most recently uploaded episode first. A logged-in member hears their favorited broadcasters' newest
  episodes first, then everyone else's newest. (A "favorite broadcaster" list does not exist yet; today favorites are per episode,
  `UserBroadcastEpisodeFavorites`. Add it here.)
- **Never interrupted:** an episode always plays to its end; anything newer waits its turn.
- **Between episodes:** 3 seconds of quiet while the next one preloads.
- **Played:** "marks played for everyone" is fine (Salem): `last_played_at` / `play_count` are shared.
- **Browsers:** sound can only start after the visitor has tapped or clicked the page once (every browser's autoplay rule); the mute button starts muted.
- **Done when:** both orders, the no-interruption rule and the 3-second gap are tested with throwaway accounts in the preview.

### [ ] Quest 81: Listener comforts (waiting for Salem's answer on "other views")
- **Ideas:** keep playing while the member moves to other center views (MemeBox, UmiMatch, Stores…) or closes the uHub window; lock-screen and
  headphone controls on phones (Media Session); a small "now live" notice when a scheduled episode starts. Salem approves each one first.

### [ ] Quest 82: LAST UnionRadio quest: remove every legacy entry (Salem, 2026-12-14)
- Delete all `legacy` rows and their files from the preview (and from any other development copy), and confirm production never had them.
- **Done when:** a search for the legacy mark and the legacy file names finds nothing anywhere.

### [ ] Quest 88: Room for more visitors at once (Apache workers and the proxy path) (from the 13.047 heavy test; Salem decides)
- **Found (preview, 13.047):** every open uHub keeps one live connection (Socket.IO), and in the WordPress container's Apache (prefork) each one
  holds one of 150 workers. About 150 open uHubs at once could leave no worker for anyone, including WordPress and WooCommerce pages. With only 5–10
  spare workers, bursts of messages waited for Apache to start more (send p95 2.9 s, worst 13 s); with 40 spares the same test gave p95 0.25 s.
  The API itself answered every route in about 10 ms of work.
- **Options (Salem picks; each is a server change):** (1) raise Apache's spare and maximum workers; (2) let production nginx send `/api` and
  `/socket.io` straight to uhub-api, skipping Apache (the bigger win); (3) both. Measure with the 13.047 load test before and after.
- **Done when:** the chosen change is live and a load test of at least 200 open uHubs stays smooth.

## Part 4: Security (last, by Salem's choice)

### [ ] Quest 51: ⚠ TOP OF SECURITY. Follow-up to the `/data` database leak (found 2026-12-12)
- **What happened:** the website address `/data` served the whole uHub data folder, including the database files, not only pictures. The code fix
  (13.021: `/data` serves picture folders only) is in the 2026-12-12 batch. **Push it as soon as possible, ahead of the rest of security; that closes the hole.**
- **Check right after the push:** the database files under `/data` answer 404 on uminion.com; pictures still load. Then remove README 13.000 warning #4.
- **Decide with Salem (first thing in security):**
  1. Whether anything was downloaded before the fix (check the nginx/Apache access logs on the VPS, if they still go back far enough).
  2. Whether to change the app's sign-in secret (`JWT_SECRET`, see Quest 27). This signs everyone out once and makes old tokens useless.
  3. Whether to ask admins (and possibly all members) to change their passwords. Passwords are stored as bcrypt hashes, not plain text, but weak
     ones can be guessed offline from a copied file.
  4. What the members deserve to be told.
- **Related quests:** 52 (find and close every other opening), 53 (databases in their own never-served folder), 36 (firewall, last).
- **Done when:** the push is confirmed in production and each decision above is made and carried out.

### [ ] Quest 52: Find and close every opening like `/data` (security; added 2026-12-12)
- **Why:** `/data` showed that one served folder can leak valuable files. Recheck that fix, then look for every other opening of the same kind.
- **Check:**
  - Recheck `/data`: only `broadcast-images`, `profile-images`, `uploads` and `originals` load; everything else 404.
  - Every static folder served by Express, Apache and nginx: what is in it, and could a private file ever land there (databases, backups, `.env`, logs, zips)?
  - Every API route that answers without login: does it return more than it should (emails, phone numbers, password hashes, exact locations)?
  - Git-tracked files that are also served (for example the `database.sqlite` files tracked in git, Quest 21).
  - Ports reachable from outside the VPS (overlaps with Quest 36).
- **13.046:** uhub-api now opens plain connections (no passwords) from inside Docker to WordPress :80, pantry-api :4000 and MySQL :3306 to see
  they are up; the Traffic → Databases + ports page lists every port, where it is published and where to change it (a good starting map for this quest).
- **13.045 check:** WordPress's `/?rest_route=/uminion/v1/container` (memory/CPU/MySQL numbers, no personal data) and `alert-mail` answer only
  requests with no forwarding headers from a private address. Confirm production nginx adds `X-Forwarded-For` to requests it passes to
  WordPress, so these cannot be reached from outside. pantry-api's `/api/internal/container` is already refused through Apache (checked).
- **Extra layer:** Apache/nginx refuse any request ending in `.sqlite`, `.sqlite-wal`, `.sqlite-shm`, `.db`, `.bak`, `.env`, `.zip`, `.tar.gz`, and anything
  under `/data/backups`, before it reaches the app.
- **Done when:** a written list of every public path exists, each one is intended, and a test proves the private files can't be downloaded.

### [ ] Quest 70: No keys or passwords left where anyone can read them (security; Salem, 2026-12-13)
- **Why (Salem):** check for API keys that are open for anyone to see, or accidentally hard-coded. The repo is PUBLIC on GitHub, so anything ever
  committed (even if deleted later) can be read by anyone.
- **Already known (checked 2026-12-13 by length and pattern only; no value was printed):**
  - [docker-compose.yml](docker-compose.yml) (production) holds only the placeholder `JWT_SECRET` (the `secret00N` kind, see Quest 27); whether
    the server really uses something else is Quest 27's check.
  - [docker-compose.preview.yml](docker-compose.preview.yml) holds a real-looking 37-character `JWT_SECRET`. It is the preview's, but it must
    never be reused in production; move it to a git-ignored `.env` like production.
  - `uhub-api/server/auth-middleware.ts` falls back to a hard-coded secret when `JWT_SECRET` is missing (Quest 27: fail at startup instead).
  - Chatroom 3's password (`(P)` tab) is checked only in the browser's JavaScript, so anyone can read it in the page; if it should really
    protect something, the server must check it.
  - `db.Conn.Ver01.php` stays in the private folder (Quest 49).
- **Do:**
  1. Scan every tracked file AND the whole git history for keys, passwords, tokens and private keys (for example with gitleaks or trufflehog,
     run locally; never paste what it finds into chat, issues or logs). Include `dist/` bundles: anything in the browser's code is public.
  2. Check the front-end bundles for keys that must stay on the server (payment, email, map or AI keys; there are none today).
  3. For anything real that was ever committed: **rotate it** (make a new one, switch over, then retire the old one, in the order from README
     section 14 "Credential rotation dependencies"). Deleting it from git is not enough, because the history and forks keep it.
  4. Move every remaining value into the server's env / root-only `.env` (names only in git), and add a pre-commit or CI secret scan so it can't
     happen again.
- **Done when:** the scan of files + history is clean (or every hit is rotated and listed in README section 13 without its value), and the CI scan runs.

### [ ] Quest 71: Every member can only reach their own data ("row-level security"; security; Salem, 2026-12-13)
- **Why (Salem):** make sure row-level security is in place wherever it is needed.
- **How it works here:** the uHub uses SQLite and WordPress uses MySQL; neither has PostgreSQL-style row-level security built in. So the rule
  "you may only read or change your own rows" must be enforced in **every API route**, using the signed-in id from `authenticate` (never an id
  sent by the browser), plus the database user's rights on the MySQL side.
- **Already done and tested by script in the preview (13.044):** friends, friend requests, direct messages (friends only), blocks, reports
  (top admin only), chat rooms (private socket rooms can't be joined; login-only rooms checked on the server), World Feed edit/delete (owner
  only), every UmiMatch route (13.040–13.043), the Traffic health pages (top admin only).
- **Still to go through, route by route:** stores and products (owner or store admin only), MemeBox posts and comments, profile and cover
  pictures, uploads (`/api/upload`), Million-Pixel, broadcasts, settings and privacy, account deletion, carousel and site pages (admins only),
  and the legacy PHP endpoints in `includes/*.php` (Quest 38). For each: try it as another member and as a guest (a script like 13.044's
  `bigtest`), and check that answers never include other people's private fields (email, phone, password hash, exact place, last address).
- **MySQL (WordPress):** the WordPress database user should have rights only on `uminiondb`, and no app should use the MySQL root user.
- **Done when:** a written list of every route with its owner rule exists and a test script proves each one refuses other members and guests.

### [ ] Quest 74: MemeBox uploads: check the cleaning ("sanitization") end to end (security; Salem, 2026-12-13)
- **Why (Salem):** "add as a quest in security for the sanitization of memebox uploads". Every MemeBox file comes from a stranger's computer,
  so it must be a real picture or video, with nothing hidden inside, before anyone else's browser opens it.
- **What happens today (13.045/13.046, `uhub-api/server/meme-upload.ts`, `media-sanitizer.ts`, `memes.ts`):**
  - Uploads stream to a temporary folder (never into memory); at most 10 files per post (no limit for user 3), each at most 50 GB.
  - Only `.mp4 .mov .gif .jpg .jpeg .png` are accepted, by the file's ending AND by its contents.
  - **Pictures:** `sharp` reads the file; its real type must match the ending; it is turned the right way up and written out again as a new file,
    which drops everything that is not the picture (camera data, GPS position, hidden extra data). Then a new random name.
  - **Videos:** the first bytes must be an MP4/QuickTime header; `ffmpeg` copies only the first video track and the sound into a new MP4 and drops
    metadata, chapters and any other streams (no re-encoding). A `.mov` is stored as `.mp4`.
  - Comment pictures (sent as text inside the comment) go through the same picture cleaning.
- **To check and decide:**
  - The 50 GB limit per file is far more than any meme needs and lets one upload fill the disk: pick a sane limit (for example 200 MB for videos,
    25 MB for pictures) for members, maybe higher for user 3.
  - Very large pictures ("decompression bombs", a small file that opens to billions of pixels): set `sharp`'s pixel limit explicitly.
  - Keep `ffmpeg` and `sharp` up to date (both read untrusted files; security fixes come out regularly), see Quest 77.
  - Files are served with the right type and `X-Content-Type-Options: nosniff`, never as HTML (check `/api/uploads` and `/data`, ties in with Quest 52).
  - Rate limits: how many uploads per member per hour (ties in with Quest 29).
  - Try a set of known-bad files (a script renamed to `.jpg`, an HTML file renamed to `.gif`, a broken MP4, a picture with GPS data) and record
    that each is refused or cleaned. The 13.045 test already showed a fake `.mov` is refused.
- **Same work elsewhere:** product uploads and `/api/upload` still skip the cleaning (Quest 34).
- **Done when:** every point above is checked or fixed and the known-bad-file test is written down here.
- **13.047 (Salem HH): how 50 GB compares with the big sites.** The figures change often, and the guides that list them disagree, so check each
  site's own help page before choosing ours. Roughly: **Instagram** pictures ~8 MB, videos up to ~512 MB–4 GB; **Facebook** pictures ~8–10 MB,
  videos up to ~10 GB; **X** pictures ~5 MB, videos ~512 MB; **Imgur** still pictures 20 MB (one newer source says 50 MB), GIFs/videos 200 MB
  (60–180 s); **Snapchat** videos ~1 GB in most guides (some features less). Our **50 GB per file is 5–100× the largest of these**, and above
  anything a meme needs. Suggested for members: pictures 25 MB, videos 500 MB (more for user 3 if Salem wants). Sources: HubSpot, Wyzowl,
  Heyorca, SocialPilot, Canva help pages; Imgur API notes; Snapchat guides (2026).
- **13.047 (Salem JJ):** user 3's mixed JPG/PNG/GIF/MOV/MP4 uploads over 20 files all go through (43-file test passed in 13.046 and again in 13.047).

### [ ] Quest 75: More alerts, and choose where they are sent (security; Salem, 2026-12-13)
- **Why (Salem):** expand the 13.045 alerts "so we can create more alerts and where emails get sent too".
- **Today (13.045/13.046):** every 5-minute check (pages, APIs, each database, the WordPress / pantry-api / MySQL ports, and the tables + columns
  check) opens an alert after **two failures in a row**: a red dot on the TrafficButton, a line on Endpoints + uptime, and an email from WordPress
  to the site's admin address (Settings → General). It closes with a second email when the check passes again. Code: `monitor-extras.ts`
  (`noteCheckResult`), WordPress `uminion-traffic.php` (`uminion/v1/alert-mail`).
- **Ideas for more alerts (each needs Salem's OK):** many failed log-ins in an hour (someone guessing passwords, with Quest 29); disk over 85 %;
  memory over 90 %; the newest backup older than 2 days; the SSL certificate under 14 days (already a check, could email earlier); a burst of
  server errors (5xx); WooCommerce failed payments; a sudden jump in UmiMatch or community reports; user 3's MemeBox queue stuck.
- **Where they go:** a list of addresses kept in the Admin Hub (not in the code; email addresses are private data), each alert type choosing
  its addresses; later a phone push (Quest 65) or a chat message. A "quiet hours" setting, and a limit so one problem cannot send hundreds of emails.
- **Needs first:** WordPress must be able to send mail (Quest 73).
- **Done when:** Salem has chosen the alerts and the addresses, they are settable in the Admin Hub, and each one was tested in the preview.

### [ ] Quest 86: Walk through every volume and database: what each holds, how to protect it, speed and redundancy (security; Salem DD, 2026-12-14)
- **Salem asked:** "go through all my volumes and databases; tell me which ones hold what; and give me ideas on how to secure them better or
  what i can do for faster or redundancy or both and if i need to do kubernetes with my servers as docker containers and which volumes or
  databases would be better merged together."
- **Starting map (from the code and README sections 14–15; confirm on the VPS read-only):** MySQL volume (`uminiondb`: WordPress, WooCommerce
  orders, the old radio's `audios` tables); WordPress's anonymous `/var/www/html` volume (Quest 41); the uHub data volume (`database.sqlite`
  accounts and most data, `memebox.sqlite`, `usersAddedProfileAndCoverImages.sqlite`, `logs.sqlite`, `uploads/`, `originals/`, backups);
  the pantry data volume (its own SQLite); `/root/private-includes` (PHP + media; never touched by Claude).
- **Questions to answer:** who can read each (files, ports, users); encrypted backups off the server (Quest 20); which could merge (for example
  `usersAddedProfileAndCoverImages.sqlite` into `database.sqlite`; the pantry DB stays apart because it is a separate service); faster disks or
  WAL settings; whether Kubernetes is worth it. **First view: not for one VPS.** Docker Compose fits one server; Kubernetes helps once there are
  several servers to fail over between, and adds a lot to run. A second VPS with copies (Litestream, MySQL replica) is the simpler step.
- **Done when:** Salem has a written table (volume → contents → risk → recommendation) and has picked what to do.

### [ ] Quest 53: Move the databases into their own never-served folder in the volume (security; added 2026-12-12)
- **What:** today the three uHub SQLite files sit in the same `DATA_DIRECTORY` folder as the picture folders. Move them into their own subfolder
  (for example `DATA_DIRECTORY/db/`) that no web route points at, so pictures and databases never share a served folder. Backups
  (`DATA_DIRECTORY/backups/`) also stay outside anything served, and later go off the server (Quest 20).
- **Careful:** back up first; move with the API stopped; update `db.ts`, `meme-db.ts`, `init-data.cjs`, the sqlite-web services and README sections 4, 14 and 15;
  test in the preview first. Never `down -v` (README 13.000 warning #3).
- **Done when:** the databases live in their own folder in production, the site works, and no web route can reach them.

### [ ] Quest 60: Stop tracking the two repo-folder databases, after a VPS backup (security, top 5; added 2026-12-12)
- **Reminder for Salem (asked 2026-12-12):** the databases in the repo folders (`uhub-api/data/database.sqlite`, `pantry-api/data/database.sqlite`) are
  unused leftovers: the apps read the Docker volumes. Clean them up during security so nobody mistakes them for live data.
- **Salem's question to answer at that time:** "Can I run `git rm --cached` on `uhub-api/data/database.sqlite` and `pantry-api/data/database.sqlite`,
  after you've backed up those files on the VPS?"
- **Steps:**
  1. **Salem, on the VPS:** copy both repo-folder databases and the untracked `uhub-api/data/memebox.sqlite` into a dated backup folder outside the repo.
  2. **Claude:** `git rm --cached uhub-api/data/database.sqlite pantry-api/data/database.sqlite` (the files stay on disk; `.gitignore` already
     excludes them). `uhub-api/seed/database.sqlite` stays tracked: a brand-new install needs it.
  3. **Salem pushes.** On the VPS pull, git removes the two working-tree copies (nothing uses them); `memebox.sqlite` stays. The VPS copy of
     `database.sqlite` has local changes, so the pull may need the same `git stash` steps as on 2026-12-12; step 1's backup makes that safe.
- **Background:** Quest 21 (VPS findings: no accounts were ever in the public git history).
- **Done when:** both files are untracked, the VPS deploy is healthy, and the backup copies exist.

### [ ] Quest 28: Save signup email and phone (security, next to the database quests; 1-H; moved here by Salem 2026-12-13)
[AuthModal.tsx](includes/uhub/src/features/auth/AuthModal.tsx) sends `email` and `phoneNumber`, but `/api/auth/signup` ignores them, so members who
signed up gave them and they were never stored. Save them (new columns via `init-data.cjs`), validate them, and keep them private (never in any public
API answer; Quest 52 checks). Also fix: AuthModal shows "An error occurred." because it reads `data.message` while the API returns `{ error }`.
- **Note:** members who already signed up can't be fixed afterwards (the values were never kept); ask them to add email/phone in Settings later.
- **Privacy policy (Quest 63):** add email and phone to "what members give us".
- **13.047 correction:** a 13.046 comment in `init-data.cjs` said sign-up writes `users.phone_number`; it does not (comment fixed). Sign-up still keeps only username
  and password; only deleting an account touches that column. **What the old code asked for:** the uHub sign-up window shows Email and Phone,
  neither required; the old PHP sign-up on the front page asked for username, password and email (an email field, not marked required) and
  stored the email. Salem wants at least one of email or phone required from now on (Quest 87).

### [ ] Quest 87: Settings: change password, change or add phone and email (security; Salem II, 2026-12-14)
- **Add to the uHub Settings:** change password (asks for the current one), add or change email, add or change phone. Each saved privately
  (never in a public answer, Quest 52) and checked (format; later a confirm code by email/SMS once Quest 73 sends mail).
- **Nudge:** members with no email and no phone see placeholder text in those boxes asking them to add one ("Add an email or phone so you can
  get back in if you forget your password").
- **Sign-up:** require at least one of email or phone (Salem); goes with Quest 28.
- **Done when:** all three changes work for a throwaway account in the preview, the nudge shows only for members missing both, and a test
  proves no other member can read them.

### [ ] Quest 29: Login lockout and rate limits (security, with Quest 28; 1-T; Salem's rules added 2026-12-13)
Neither login nor signup has any limit today. **Salem's rules:**
1. **5 failed log-in attempts → blocked for 1 hour.**
2. **10 failed attempts from the same internet address within 24 hours → that address is banned for 1 month.**
3. The failed-attempt records **delete themselves** (they are only for counting) unless they led to a ban.
4. Banned addresses are **kept and archived**, so attack patterns can be looked at over time (they can be packed weekly like UmiMatch's closed reports, 13.041).
- **Salem decides when we start:** rule 1 per *username + address* (recommended: an attacker can't lock a real member out of their own account from
  elsewhere) or per *account* (stricter, but anyone could lock any member out by typing wrong passwords on purpose).
- **Building blocks already there:** `uhub-api/server/client-address.ts` (13.041) finds the visitor's real address behind nginx/Apache and returns
  nothing when it can't (so a proxy's address is never banned). Check once in production that real addresses arrive before turning bans on.
- Also limit signups per address (spam accounts), and do the same for the legacy PHP login (Quest 38).
- **Privacy policy (Quest 63):** failed log-ins and banned addresses are stored (how long).
- **Rechecked 2026-12-13 (13.044 big test):** still no limit on login or sign-up. The new Traffic pages show failed log-ins per day once this quest logs them.
- **Done when:** the rules work in the preview (tested by script), a banned address gets a clear message, records clean themselves up, and the archive exists.

### [~] Quest 21: Stop committing `node_modules` (1-DD, 1-I)
- **What:** about 42,000 `node_modules` files are tracked even though `.gitignore` excludes them. Any `npm ci` rewrites about 15,000 of them, mostly line endings, which happened on 2026-12-10. The tracked copies are also incomplete: locally, `includes/uhub` was missing `leaflet`, and `uhub-api` is missing `sanitize-html`.
- **Plan:** `git rm -r --cached` every `node_modules` folder and commit. The Dockerfiles already run `npm ci`. Coordinate with Quest 18.
- **Also (section 15):** `uhub-api/data/database.sqlite` and `pantry-api/data/database.sqlite` are tracked in git even though `.gitignore` excludes them. The running APIs read their Docker volumes (`/app/data`), not these files. Section 15 calls the server's working-tree copy "live data", so first check on the VPS whether anything uses it. Then stop tracking both with `git rm --cached`. **Careful:** this keeps the files on the PC where it's run, but when the VPS pulls that commit, git **deletes** them from the server's working tree. So copy the server's files somewhere safe first, and put them back after the deploy if anything uses them. After that, a future push can never overwrite them. The same deletion happens to `node_modules` on the server, which is fine because the Dockerfiles run `npm ci`.
- **`node_modules` part done (13.033):** all four `node_modules` folders (42,038 files) are untracked (`git rm -r --cached`); the files stay on disk and
  `.gitignore` keeps them out. Docker builds ignore them and run `npm ci`; the GitHub check uses only Node's built-ins. When the VPS pulls this, git removes
  its working-tree `node_modules` too, which is fine. **Left (needs Salem on the VPS):** the two tracked databases, per the "Also" note above.
- **Moved into Security by Salem (2026-12-12, README 13.038).**
- **VPS check done by Salem (2026-12-12):**
  - No container uses the repo's `uhub-api/data` or `pantry-api/data` folders. The APIs use the named volumes `uminionclassicv001_uhub_data` and
    `uminionclassicv001_pantry_data`, so the repo-folder databases are unused leftovers.
  - Git history (checked by Claude, table names and row counts only): only **small early copies** were ever committed, each once in Aug 2026:
    `uhub-api/data/database.sqlite` 45 KB (all tables empty), `uhub-api/seed/database.sqlite` 86 KB (users table empty, 5 sample products; the seed is used
    by `init-data.cjs` for a brand-new install, so it stays tracked), `pantry-api/data/database.sqlite` 61 KB (535 politicians, 3 candidates).
    **No accounts or passwords are in the public history.** The 27.6 MB `database.sqlite` on the VPS was never committed: it is a change that exists only on
    the VPS (which is why `git stash` picked it up).
  - ~~**Proposed steps (waiting for Salem's OK):**~~ (out of date: these steps are now **Quest 60**, right below Quest 53) (1) on the VPS, copy both repo-folder databases (and the untracked `memebox.sqlite`) to a dated backup folder
    outside the repo; (2) Claude runs `git rm --cached uhub-api/data/database.sqlite pantry-api/data/database.sqlite`; (3) Salem pushes; on the VPS pull,
    git deletes the two working-tree copies (nothing uses them), the untracked `memebox.sqlite` stays. Because the VPS copy has local changes, the pull may
    need the same `git stash` steps as before; the backup in step 1 makes that safe.

### [ ] Quest 49: Move the database connection settings off the private server folder (~~FIRST security quest~~ out of date: right after Quests 51–53; 6-E)
- **What:** `db.Conn.Ver01.php` (in `/root/private-includes`, never in git because the repo is public) holds the legacy PHP database connection.
  Salem likes where it is for now; it stays untouched until this quest.
- **Plan:** move the settings into the VPS environment / secrets, out of Hostinger's private folder, and deal with everything this brings up (Quests 38, 43).
- ~~**Start of Part 4:** this is the quest that begins security.~~ Out of date (2026-12-12): Salem moved Quest 51 (the `/data` follow-up) to the top of security, then 52 and 53. This quest comes right after them.

### [ ] Quest 55: Compress and secure every API answer (security; added 2026-12-12, item I of the final lag batch)
- **What (Salem):** "add it as a quest to tackle on sometime during security so we can also secure any API during that time aswell."
- **Compression** means the server squeezes its answers before sending (gzip or brotli) and the browser unpacks them. Text answers such as JSON
  shrink about 5–8 times. The pantry list already does this since 13.024 (1.6 MB → 211 KB, [apache-pantry-proxy.conf](apache-pantry-proxy.conf)).
- **Plan:** turn on compression for all JSON, HTML, CSS and JS (Express `compression` or Apache `mod_deflate`, or nginx gzip/brotli in Quest 5); not
  for pictures/videos, which are already compressed. While going through every API route, also check each one: who may call it, what it returns
  (nothing private in public answers), size limits and rate limits (ties in with Quests 29, 37 and 52).
- **Watch out:** compression and secret tokens in the same answer can leak (BREACH); keep tokens out of compressed public answers.
- **Done when:** every text answer is compressed and every API route has been reviewed.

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

~~Quest 28 and Quest 29 were here.~~ Out of date (2026-12-13): moved up, right after Quest 60, next to the database quests (Salem).

### [ ] Quest 30: Make chat "anonymous" actually anonymous (1-U)
In [chat.ts](uhub-api/server/chat.ts), when a logged-in user posts anonymously, the message is stored and shown as `Anonymous_<userId>`.

### [x] Quest 31: UmiMatch messaging requires a match (1-V)
- **Done in Quest 62 (13.040, Salem moved UmiMatch ahead of security):** reading and sending messages both need a mutual like.
`POST /api/umimatch/messages/:userId` in [umimatch.ts](uhub-api/server/umimatch.ts) doesn't check for a mutual like, contrary to [umimatch-goal.md](umimatch-goal.md).

### [x] Quest 32: UmiMatch map exposes exact locations (1-W)
- **Done in Quest 62 (13.040):** exact spots are never stored (rounded to ~1.7 miles); the map shows one circle per city with a count.
`/api/umimatch/all-markers` returns the exact lat/lng of every enrolled user to any logged-in user. Round or blur them, or show approximate areas only.

### [x] Quest 33: UmiMatch Discover ignores distance and preferences (1-X)
- **Done in Quest 62 (13.040):** mutual gender / interested-in and both people's distance are applied.
`/api/umimatch/discover` never applies `max_distance`, `gender` or `interested_in`.

### [ ] Quest 34: Product uploads: safe filenames and sanitizer (1-Y)
[products.ts](uhub-api/server/products.ts) saves files as `${Date.now()}-${originalName}` and skips [media-sanitizer.ts](uhub-api/server/media-sanitizer.ts). The same applies to `/api/upload` and the UmiMatch image uploads.
- **UmiMatch part done in Quest 62 (13.040):** photos are checked to really be pictures and get safe names. Products and `/api/upload` are still open.

### [ ] Quest 35: Restrict Socket.IO origins (1-Z)
In production Socket.IO accepts connections from any website (`origin: true`). Allow only `https://uminion.com`.

### [ ] Quest 37: Pantry API write routes need auth
`POST`, `PUT` and `DELETE /api/pantries` in [pantry-api/server/index.ts](pantry-api/server/index.ts) accept requests from anyone.

### [ ] Quest 38: Legacy PHP login: SQL injection and plaintext passwords
[front-page.php](wp-content/themes/astra-child/front-page.php) lines ~10–60 put `$_POST` values directly into SQL and compare plaintext passwords. Use prepared statements and `password_hash`, or retire this legacy login. Related: the `session_start()` note in Quest 11.

### [ ] Quest 63: Privacy policy: tell members what we store, in their browser and on our server (Salem, 2026-12-12; near the end of security)
- **13.047:** add to "what we store": two ban switches on each account (`is_permabanned`, `is_banned_from_umimatch`) and, for a PermaBan,
  the internet address it was given from (never the admin's own); the browser keeps nothing about bans.
- **Why (Salem):** the site leaves things in visitors' browsers (cached pictures and more), so tell people plainly, enough to stay out of legal trouble,
  without describing how our creations are built. Claude is not a lawyer: have the final text checked by someone qualified.
- **Facts collected from the code (2026-12-12), to put in plain words:**
  - **Browser cache:** site pictures are kept up to 7 days, small WebP copies of uploads up to a year, the uHub program files until a new version
    (README 13.019, 13.030, 13.038). Nothing personal is in these.
  - **Cookies:** `token` (stays signed in to the uHub, 7 days); `worldFeedVisitor` (a random number so visitors' World Feed likes/views count once,
    1 year); WordPress / WooCommerce cookies (sign-in and cart); a PHP session cookie from the legacy front-page login.
  - **Saved settings in the browser (localStorage):** `uHubAutoLaunch` (open the uHub automatically) and the sound on/off choice.
  - **No tracking:** no Google Analytics, Facebook pixel or ad networks were found in the code. (Re-check before publishing; Quest 54 plans own logs.)
  - **Other sites the browser contacts (they see the visitor's IP address):** OpenStreetMap map tiles (Pantry and UmiMatch maps) and its town-name lookup
    (UmiMatch, gets the clicked map spot); raw.githubusercontent.com (pantry pins, TikTok/X icons); cdnjs.cloudflare.com (pantry pin shadow);
    upload.wikimedia.org and 1000logos.net (logos on the legacy front page). Links to social sites load nothing until clicked.
  - **What members give us:** username and password (uHub passwords are hashed; the legacy PHP login is not, Quest 38), profile and cover photos,
    posts, MemeBox entries, chat messages (anonymous posts still store who wrote them, Quest 30), stores and products, Million-Pixel, broadcasts,
    and for UmiMatch: photos, bio, gender, interest, city, a spot rounded to ~1.7 miles, likes/skips, messages, blocks, reports (with a chat copy),
    and when they confirmed 18+.
  - **Kept after deleting:** deleting an account keeps a full copy (`DeletedUserAccounts`); leaving UmiMatch keeps a copy (`DeletedUmiMatchAccounts`);
    reports and blocks are kept.
  - **Server logs:** the web servers record IP addresses and pages visited (how long: Quest 54).
  - **Payments (once Quest 16/17 are done):** handled by WooCommerce and the payment company; link their privacy policy.
- **UmiMatch notes for the policy (Salem, 2026-12-13):**
  - **We never track anyone's location.** Nothing on uminion.com asks the browser or phone for its location (checked 2026-12-13: no
    `geolocation` anywhere in the code). In UmiMatch the member **chooses** a spot on the map themselves (where they want to meet people around);
    we store only that city and the spot rounded to about 1.7 miles, and others see only the city and a rough distance.
  - The member's last internet address while using UmiMatch is kept **only** so the admin's PermaBan button can ban it, and is removed when they
    leave UmiMatch (13.041). Banned addresses are kept.
  - Notifications: asked once when signing up (Yes/No), changeable in UmiMatch Settings; the browser asks its own permission too.
  - Admin report actions are logged (`UmiMatchModerationLog`); closed reports and left/removed members' copies are packed weekly, not deleted.
  - Nobody who never signed up appears in any UmiMatch record (13.041 removed old rows from just opening UmiMatch).
- **Where the policy button goes (Salem asked which of the 10,000 buttons it is, checked 2026-12-13):** there is **no Privacy Policy button yet**.
  The nearest are on button page 715: **Button 9999 = "Terms of Use & Service"** and Button 9998 = "About Us" (both open
  `features/hub/SitePageModal.tsx`, text saved by admins). The legacy front page has a footer link **"Terms of Service & Privacy Policy"**
  (`front-page.php`, currently `href="#"`) plus a long hover text that mentions a "Privacy Statement" (2/1/25). Suggestion: a third site page
  `privacy` on a free page-715 button (for example 10005), linked from that footer link.
- **Merge the old privacy text into Button 9999 (Salem, 2026-12-13):** the new Terms/Privacy text goes into **Button 9999** ("Terms of Use &
  Service", `SitePageModal.tsx`); the old pieces are then **retired**:
  - the footer link "Terms of Service & Privacy Policy" in [front-page.php](wp-content/themes/astra-child/front-page.php) (~line 3994, `href="#"`):
    point it at Button 9999 (or remove it);
  - its click tooltip (~line 11793, `showTooltip(... 'Privacy Statement' ...)`): a long "Terms of Service/Terms of Use -&- Privacy Statement for
    Uminion.com" text (the 24th-of-the-month rallies, shared content becoming Uminion's property, the G.U.S. runs the site, how store profits are
    split, dated 2/1/25). Read it whole, carry over what is still true into Button 9999's text (with the new privacy facts above), then delete
    the tooltip text and its script.
- **13.043 facts to add:** voice notes are kept privately (no public address), only the receiver can hear them and only after matching, and every
  voice note is deleted 7 days after it was sent (a reported one is kept for the admin until the report is closed); which photo someone liked
  (and their note) is stored with the like; drawings from Make Art Together are stored with the match and deleted on unmatch; the map's fog uses
  only your own swipes (nothing new is stored).
- **13.042 facts to add:** voice hellos are kept privately (no public address; only signed-up members who press the button can hear one) and are
  deleted when the member removes it or leaves UmiMatch; the TrafficButton counts page hits and different visitors per day using a one-way daily
  fingerprint kept 2 days (no addresses or cookies stored, see Quest 68); messages are checked against scam-warning words (only a warning flag is
  stored); who flipped which photo is stored (the owner sees only a count); reactions and games are deleted when two people unmatch.
- **13.046 facts to add:** the MemeBox counts how many times each post was viewed per day (a post on screen for 2 seconds, once per post per
  browser tab per day; who viewed is never stored, kept 400 days) and which MemeBox buttons are pressed (counts only, like the other clicks).
- **13.045 facts to add:** the date each member signed up is stored; the server counts how many different members used the uHub each day
  (counts only, which member is not kept in the logs); the uHub sends one anonymous "opened the uHub" mark per tab per day; failed log-ins
  and sign-ups are counted per day (no names or addresses); WordPress counts emails sent and failed; abandoned carts are counted from
  WooCommerce's own cart sessions (counts only).
- **13.044 facts to add:** the uHub sends anonymous usage numbers (which buttons are clicked, time on each window, page speed, and browser
  errors) with a random code per browser tab; no account, address or cookie is attached, and nothing but errors is sent when the browser asks
  not to be tracked (Do Not Track / Global Privacy Control). The server times every request (route, status, time, member or guest; never who
  or the address). Raw records delete after 7 days, errors after 90 days, daily totals after 400 days; monthly totals are kept. Friends' direct
  messages are stored and readable only by the two friends (and the top admin when one of them reports it); reports keep a copy of what was
  reported; a talking ban is stored until lifted.
- **Also add (13.041 and Quests 28/29):** email and phone once Quest 28 saves them; failed log-ins and banned addresses (Quest 29).
- **Salem decides (approve / disapprove each):**
  1. How long deleted-account copies are kept (today: forever).
  2. Move the outside pictures (GitHub, cdnjs, Wikimedia, 1000logos) onto our own server, so visitors' browsers stop contacting those sites.
  3. A cookie notice: only sign-in, cart and visitor-count cookies are used; whether a notice is needed depends on where visitors live (ask a lawyer).
  4. A minimum age for the whole site (UmiMatch is already 18+).
  5. A contact address for privacy questions and for "send me / delete my data" requests, and how those are handled.
  6. Where it lives: a new "Privacy Policy" page next to the existing "Terms of Use & Service" page (Button 9999), linked from both sites.
- **Done when:** Salem approved the text, it's published and linked, and the decisions above are written into README section 13.

### [ ] Quest 36: Firewalls so bots can't reach Docker services (1-AA, 2-C) ← LAST security quest (Salem, 2026-12-12)
- **Plan:**
  - VPS firewall: allow only SSH (key-only, ideally with fail2ban), 80 and 443.
  - **Note:** production [docker-compose.yml](docker-compose.yml) publishes `"4002:80"` on **all** interfaces, and Docker-published ports bypass `ufw`. Bind it to `127.0.0.1:4002:80` so only the host's nginx reaches it. Then check from outside that `http://<VPS IP>:4002/` no longer answers (the IP is in README section 15).
  - The sqlite-web ports are already loopback-only.
  - Also use Hostinger's VPS firewall.
  - **Hostinger CDN WAF** (free, currently **off** per Kodee): turn it on for the WordPress site once Quest 4 confirms the setup.
  - Moved to the end of security at Salem's request (2026-12-12). A firewall does not fix leaks through the website port itself (see Quests 51–52), so it comes after them.

---

## Part 5: Optional Extras (after security; look into, nothing has to be done now)

Added by Salem on 2026-12-12. These are "second or third look" quests: read up, decide, and only then change anything.

### [ ] Quest 20: Automatic backups and a database redundancy plan (1-CC)
- **What:** nothing backs up the databases automatically. Salem's priority: never lose data, **especially when users buy items**.
- **13.045:** Traffic → Databases now shows how old the newest backup is (files in `DATA_DIRECTORY/backups`, plus any folders listed in
  `UMINION_BACKUP_DIRS`, plus "I made a backup today" marks). When this quest adds automatic backups, write them where that card looks.
- **Plan:**
  - Before each deploy, take consistent SQLite backups (the SQLite backup API, not a file copy) of all three uHub databases, the pantry database and the upload folders.
  - Add daily scheduled backups with a retention policy.
  - Keep an **off-server copy**.
  - Back up the WordPress MySQL database (WooCommerce orders).
  - **Practise a restore.**
  - Consider continuous replication (for example Litestream).
  - Take a backup before any cache change or theme update (Kodee's advice).
  - **Template (section 15):** the recovery backup set already covers what's needed: MySQL dump, MySQL volume, WordPress volume, uHub data volume, Pantry data volume, `/root/private-includes`, Compose files and inventory, plus SHA256 checksums. Automate that set on a schedule and keep copies off the server. Today the only copies are the external WinSCP downloads.
- **Moved to Optional Extras by Salem (2026-12-12), first of the top three).**
- **Reminder from Salem (2026-12-13):** when we do backups, consider doing them **with Docker**: a backup container (or several) that connects to
  the data volumes through Docker and saves copies quickly and redundantly. Salem enjoys the VPS's Docker manager and wants Docker and Docker images
  wherever they help. **Every new Docker image needs Salem's approval first.**

### [ ] Quest 76: Allow more than 10 pictures per MemeBox post for everyone (optional; Salem, 2026-12-13; do it next to the database quests)
- **Why (Salem):** "maybe increase 10images per post for ppl in memebox to something more ... we will tackle it on around any database optional
  quests together so we can store em properly."
- **Today:** members 10 per post (`MAX_MEME_FILES` in `uhub-api/server/meme-upload.ts`, `MAX_UPLOAD_IMAGES` in `TheMemeBoxImplementation001.jsx`);
  user 3 has no limit, and above 20 files user 3's upload is split into "." posts of 20, 5 minutes apart (13.046).
- **Think about first:** disk space (Traffic → Databases + Growth show the uploads folder), the 50 GB per-file limit (Quest 74), backups of the
  uploads folder (Quest 20), and how the MemeBox shows many pictures in one post (the zoom view pages through them; the feed loads only the
  first). A higher limit for trusted members only is also possible (like user 3).
- **Done when:** Salem has picked the new number (and for whom), it is set in both places, and a post with that many files was tested.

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
- **Moved to Optional Extras by Salem (2026-12-12); right after Quest 20).**

### [ ] Quest 19: Astra parent theme update (from Kodee's report)
- **What:** Astra 4.14.0 has an update available.
- **Plan:** don't update during recovery. Afterwards, take a backup (Quest 20), update in the local preview first, check the child theme still looks and behaves the same, then update production.
- **Confirm the active theme first (section 15):** section 15 says "Astra is the intended active theme". The uHub front page ([front-page.php](wp-content/themes/astra-child/front-page.php)) is in the **child** theme, so the WordPress options should read `stylesheet = astra-child` and `template = astra`. If `stylesheet` were `astra`, the uHub front page wouldn't load at all.
- The Astra parent files sit in WordPress's anonymous volume, so do Quest 41 before this one.
- **Moved to Optional Extras by Salem (2026-12-12); right after Quest 41).**

### [ ] Quest 18: CI rebuilds the frontend and fails if `dist/` is stale (1-BB)
- **What:** [deploy.yml](.github/workflows/deploy.yml) ships whatever `dist/` was committed. The history shows "previous commit didn't have updated bundle".
- **Plan:** in the `validate` job, run `npm ci` and `npm run build` for `includes/uhub` and `includes/pantry-finder`, then fail if `git diff --exit-code -- '*/dist'` finds differences. Run the full `uhub-api` test suite there too.
- **Moved to Optional Extras by Salem (2026-12-12):** "our code is working fine now with the bundles and i dont want this to mess it up."

### [ ] Quest 85: Move the old PHP into the React/Express app (optional, top 10; Salem, 2026-12-14)
- **Doable:** the 24 radio PHP files and the legacy PHP login in `front-page.php` are plain "read the form, talk to MySQL, answer" scripts; each
  becomes an Express route in uhub-api, and the page parts become React. WordPress itself (and WooCommerce) stays PHP; only our own PHP moves.
- **Also removes:** `require_once('/app/includes/db.Conn.Ver01.php')` at the top of `front-page.php`, which stops the whole page from loading
  when that private file is missing or MySQL refuses it (it has broken loading before), and the hand-written SQL in the old login (Quest 38).
- **Order:** the radio files go with Quests 79–82; the login and the rest after that. Until then: make that `require_once` fail softly.

### [ ] Quest 83: Auto-DJ (optional; Salem, 2026-12-14: "if nothing is scheduled nothing plays", revisit later)
- **Today's rule stays:** nothing scheduled → silence. Later idea: when nothing is scheduled, play from the archive (most upvoted, or the
  member's favorite broadcasters), clearly marked "replay".

### [ ] Quest 84: Convert uploaded audio and even out the volume (optional; Salem, 2026-12-14)
- > Salem: "i dont want to do this cause we dont know what our users are gonna upload…"
- **Idea only:** turn every upload into one format (for example AAC/M4A) and level the loudness so no episode is much louder than the next.
  ffmpeg is already in uhub-api. Not planned; revisit if members complain about volume jumps or a format that won't play.

### [ ] Quest 54: One place for all logs, kept 7 days, turned into analytics (~~before security~~ out of date: moved to Optional Extras, top 10; added 2026-12-12)
- **What (Salem):** gather the logs of everything (uhub-api, pantry-api, WordPress/Apache, nginx, deploys) into one area we can look at, and turn them into
  analytics for traffic and other purposes. **Not during the lag work.**
- **Keep for 7 days, then delete automatically** (log rotation), so logs never fill the disk.
- **First alert to build: chat falling back from WebSocket to polling.** Only when it happens, record the time, the visitor's browser, whether
  the WebSocket was refused or dropped, the error message and the reason Socket.IO gives. (Chat tries WebSocket first since 13.019 and quietly
  falls back to polling, so without this log nobody would notice.)
- **Never log** passwords, tokens or other secrets; keep personal details to what the analytics really need.
- **Done when:** one place shows all logs, old logs delete themselves after 7 days, and the WebSocket-fallback log works.
- **What to track (Claude's ideas, 2026-12-12, for Salem to pick from):**
  - **Visitors and traffic:** page views, unique visitors per day (counted without keeping full IP addresses), where they came from (referrers, social
    links), phone vs desktop and screen width (the 767 px layout switch), browser, rough country/region, time of day, returning visitors.
  - **Speed (what the lag tracker measured, but for real visitors):** first paint, uHub shown, MemeBox shown, freezes per visit, slow pictures (over
    0.33 s), missing pictures (404), chunk-load failures, slow API routes (over 200 ms), slow database queries (over 20 ms), server event-loop freezes.
  - **Stores and money (most important):** store window opens, views per store (01–30, user stores, the main Union Store), product views, searches,
    add-to-cart clicks, Main Cart opens, checkout clicks to WooCommerce, finished orders and failed payments (once Quest 16/17 webhooks exist), and the
    funnel between them (view → cart → checkout → paid).
  - **Million-Pixel:** tickets bought and used, pixels placed (after Quest 17).
  - **Pantry:** Find a Pantry opens, country/state picks, pin clicks, "View Details" clicks, new pantry submissions, geocoding failures.
  - **MemeBox:** posts viewed, upvotes, comments opened and written, uploads (count, type, size), upload failures.
  - **Chat:** rooms opened, time until the first messages show (Quest 59 target 0.33–0.50 s), messages sent per room (counts only, never contents),
    logged-in vs anonymous share, WebSocket-to-polling fallbacks (the first alert above), reconnects, the midnight archive runs.
  - **Accounts:** sign-ups, log-ins, failed log-ins (also a security signal, Quest 29), account deletions, profile/cover photo changes, friend requests.
  - **UmiMatch:** profiles created, matches, location-map use.
  - **UnionNews#14 and broadcasts:** carousel paging, pictures opened in full (originals), broadcasts created.
  - **UnionRadio (after Quest 48):** plays, listening time, uploads.
  - **The 10,000 buttons:** which page/slot buttons are clicked most, which center views are opened.
  - **Admin audit log:** who changed products, stores, carousels, UnionNews#14 pictures or admin settings, and when.
  - **Server health:** errors per route (4xx/5xx), health checks, container restarts, each deploy's result (including the bundle byte check), disk
    space, database and `-wal` sizes, backup results (Quest 20), memory use.
  - **Web server (nginx/Apache):** status codes, bots vs people, the most-hit missing addresses, attempts on private paths like `/data` or
    `wp-login.php` (security signals for Quests 51–52).
  - **WordPress/WooCommerce:** PHP errors, plugin errors, order events.
  - **Browser errors:** script errors and failed requests, with the page and the click before them.
- **Decisions for Salem:** which of these to keep; raw logs 7 days as decided, but should daily **totals** (no personal details) be kept longer for
  trends?; where to look at them (a simple page in the Admin Hub, or a ready-made free tool on the VPS).
- **Moved into the top 10 of Optional Extras by Salem (2026-12-12, README 13.038).**

### [ ] Quest 56: Decide whether to replace `sanitize-html`, `sharp` and `ffmpeg-static` (consistent developer and production setup)
- **13.047:** both `sharp` and `sanitize-html` install and work on this Windows computer with a plain `npm ci`; the gap was a stale local
  install, not the packages. Nothing needs replacing for that reason.
- **Why:** these three packages behave differently on a developer's Windows computer than on the VPS. `sharp` and `ffmpeg-static` download a
  different program for each operating system, and `sanitize-html` is missing from the local `uhub-api/node_modules`. So some tests
  (`startup-api`, `user-photos`, `testing01-migration`) only pass inside the Docker container (13.024).
- **Look into:** keep them but always run tests in the same container as production; or swap them for alternatives that work the same
  everywhere. Check what each one is used for first (`sharp`: WebP copies and photo thumbnails; `ffmpeg-static`: video handling;
  `sanitize-html`: cleaning user text and uploads, which is also a security matter, so ties in with Quest 34).
- **Done when:** Salem has decided keep / replace for each, and the tests pass the same way on a developer computer and on the VPS.

### [ ] Quest 57: Read up on development environments so every contributor gets the same setup
- **What (Salem):** find out which kinds of environments exist (for example a dev container, running everything in Docker, pinned Node
  versions, a setup script) so others can work in exactly the same setup as production.
- **Done when:** a short comparison with a recommendation is written in the README (section 16 or later, for contributors), and Salem has chosen one.

### [ ] Quest 61: Run the four locally failing tests the production way, once (added 2026-12-12)
- **13.047:** after `npm ci` in `uhub-api` on this computer all four now pass here too (full folder: 101 pass, 5 skipped, 0 fail). What is left
  is one run in the production image, to record it; then this quest can be ticked.
- **Why (Salem: "so we dont have to keep bringing it up"):** on a Windows PC four `uhub-api` tests fail for reasons that are not the code:
  `startup-api` (`sanitize-html` not installed locally), `user-photos` (ffmpeg), `testing01-migration` (`sharp`), and `meme-database` ~~(Windows locks
  a temporary database file while the test deletes its folder)~~ (out of date, 13.046: it stops at the missing local `sharp`; the lock message
  only came from the clean-up after that stop, Quest 77). The rest pass, and these four passed inside the Docker image earlier (13.024).
- **Do:** run the whole test folder inside the same image production uses (the container method in 13.024: a throwaway `node_modules` volume, never
  touching live data), record the result here, and if any test fails there, open a fix.
- **Pairs with:** Quests 56 and 57 (same setup for every developer).
- **Done when:** a full run in the production image is recorded here, and the local-only failures are written down as known so they stop coming up.

### [ ] Quest 64: Find hand-written styles nothing uses (Salem, 2026-12-13)
- **Why:** `uhub.css` is generated by Tailwind at every build, so it never keeps unused styles (README 13.040). The **hand-written** CSS was never checked:
  the big `<style>` blocks in `front-page.php`, `style.css`, `includes/uhub/src/index.css` and any CSS files of the pantry finder.
- **Do:** list every hand-written selector that no page, PHP file or script seems to use, and put this comment next to each one (do not delete):
  `/* this might not be getting used; please double check */`. Some classes are added by JavaScript or WordPress at run time, so a search alone
  can't prove a style is unused; that's why it's a comment, not a deletion.
- **Done when:** the comments are in, the page looks the same in the preview, and Salem decides later what to remove.

### [ ] Quest 65: UmiMatch notifications when the browser is closed (Web Push) (added 2026-12-13)
- **Today (13.041):** notifications show while uminion.com is open in a tab (a browser notification if allowed, otherwise a note on the page).
- **To reach a closed browser or a phone in a pocket:** a service worker on uminion.com, a Web Push server key pair kept in the VPS env (never in git),
  the `web-push` package in uhub-api, and a table of members' push subscriptions. Salem approves the new package and the key setup first.
- **Done when:** a member who said Yes gets the notification with the site closed, and can turn it off in UmiMatch Settings.

### Efficiency Upgrades

### [ ] Quest 58: Replace the slow pictures (over 0.33 s) in production
- **What (Salem, item G of the final lag batch):** each picture should load in 0.33–0.50 s or faster. These were slower in session 4
  (details and sizes in Quest 5's "Slow pictures" note):
  - store 3 and 4 badges and banners in `/data/uploads/store-images/` (4 files; missing in the preview copy, so check them in production);
  - the two UnionNews#14 pictures `union-news-14-1784299009676.jpg` (555 KB) and `union-news-14-1784299024337.jpg` (283 KB);
  - WebP pictures in `includesUserPictures` at 0.34–0.58 s, mostly because many load at once: UnionRadioLogoVersion002 (313 KB),
    WYSad001 (330 KB) and 14 smaller ones.
- **Tips:** re-save pictures over 150 KB smaller; HTTP/2 (Quest 5) removes most of the "many at once" delay.
- **Done when:** each of these loads in 0.50 s or less in production.

### [~] Quest 50: Move every picture off the private server folder (2026-12-12, 6-A/B/G)
- **What:** pictures served from `/root/private-includes` (`/StoreProductsAndImagery`, `/includes/*.png|gif`) are huge and live outside git and backups.
  Production serves `includes/WYSad001.png` at **59.7 MB** and `includes/Uminionad001.png` at **38.4 MB**, re-downloaded by the placard rotations.
- **Salem's decisions (2026-12-12):**
  - On screen: small WebP from `includesUserPictures/` (in git).
  - On click: the **true original**, never lower quality. Originals move into the uHub data volume (`/data/originals/…`): PNG/GIF as **lossless WebP**
    (pixel-identical), JPG kept as JPG. A catalog table lists them.
  - The tapestry (`TapestryVersion001`, 20,450 px) is retired: removed from rotations, the T-shirt shows in its place.
  - Anything UnionRadio that causes lag is **paused** until Quest 48 (uploads disabled, autoplay off); the site must not break.
  - After production is confirmed, Salem deletes the pictures from `/root/private-includes`. `db.Conn.Ver01.php` and the PHP stay (Quests 48, 49).
- **Done when:** no page picture comes from `/root/private-includes`, clicks open originals from `/data/originals/`, and Salem has deleted the old copies.
- **Code done in the local preview (13.015):** WebP on screen, lossless originals store with click fallback, tapestry retired, UnionRadio paused. **Waiting for:** Salem's push, the VPS step in 13.015, then deleting the pictures from `/root/private-includes`.
- **Moved to Optional Extras by Salem (2026-12-12, README 13.038).** The code is done (13.015); what's left is Salem's VPS step and deleting the old copies, with no rush.

### [ ] Quest 47: Bring in the uHub `uploads/` folder (440 store product photos) (session 3; moved to Part 2 on 2026-12-12)
- **Moved out of the lag part (Salem, 2026-12-12)** so it doesn't get mixed up with the lag quests. It is store work and belongs with WooCommerce (Quest 16).
- **What:** the preview's production data copy (13.010) has the uHub databases and the UnionNews#14 images, but **not** the uHub `uploads/` folder. So in the preview
  every store product image (about 440 links like `/api/uploads/1768292104589-S01A.png`) shows "Retry" or an empty square. This is a preview gap, not a bug:
  the same files load on uminion.com. The folder lives on the VPS at `/var/lib/docker/volumes/uminionclassicv001_uhub_data/_data/uploads`.
- **Salem does (on the VPS, read-only):** archive that folder into a tar.gz (without changing it) and put it next to the other development-data files.
  Claude extracts it into the preview volume only (never into git), like 13.010.
- **How to handle the pictures so they don't bring the lag back (what the lag quests built; README section 5 "Uploads and pictures"):**
  - Pictures are **files**, never base64 inside a database row.
  - Every upload gets a small WebP copy automatically (`uhub-api/server/picture-assets.ts`): new uploads at once, older files by the start-up backfill.
    After the folder is extracted, restart uhub-api and the backfill makes the copies. Don't make them by hand.
  - On screen, show `pictureAsset(url)` (the small WebP) with `data-original={url}`. Clicking opens the untouched original. Never show the full file in a list.
  - Product lists use `ProductQueuedImage`: a picture loads only when it comes near the screen. Never preload a whole store's pictures at once.
  - When products move to WooCommerce (Quest 16), use WordPress's own smaller image sizes (thumbnail/medium) in lists, and the full image only on click.
  - Measure with the lag tracker (`?lagtrace=1`) before and after, as in Quest 39.
- **Done when:** the Stores pages and the Union Store column show their pictures in the preview, and a lag-tracker run shows no big picture downloads.
- **Moved to Optional Extras, near the end next to Quest 10, by Salem (2026-12-12, README 13.038).** Production already shows the real photos (Quest 3 done), so this only matters for preview checks.

### [~] Quest 10: Serve smaller images (1-R)
- **What:** product and carousel images are served at full size.
- **Plan:** generate thumbnails with `sharp`, like the Photo Library already does ([user-photos.ts](uhub-api/server/user-photos.ts)). Pairs with Quests 3 and 5.
- **Measured (smoke test and session 1):**
  - `defaultUminionUbadge.png` is **1.1 MB** on its own.
  - **Correction:** the `/StoreProductsAndImagery` and `/includes` "image" numbers from those runs were **preview artifacts**. Those folders didn't exist in the preview, so each "image" was a WordPress redirect plus error page, taking 1–6 s. Re-measure with production imagery loaded (13.010). `/includes` images live only in the server's private folder, so they're still missing in the preview.
- **Mostly done (13.012, 13.015, 13.017):** site pictures are small WebP; uploads get WebP copies. Measure product photos after Quest 47.
- **Final lag batch (13.024):** `UminionAnchor` (521 → 64 KB), `defaultUminionUbadge` (1083 → 21 KB) and 13 emojis (up to 393 KB → 4–12 KB) are WebP now;
  carousel, cover, badge and banner pictures use their WebP copies. **Still big but unused:** `uhub/dist` favicon.ico, android-chrome and apple-touch
  PNGs (1.1 MB each). Nothing loads them today; shrink them before anything starts using them. Product photos: measure after Quest 47.
- **Favicons done (13.030):** the five icon files (each the same 1.1 MB file, a 1600×1700 picture) are now real icons at their sizes: 3 KB to 77 KB.
- **Moved to the very end of Optional Extras by Salem (2026-12-12, README 13.038):** an optimization quest for after the birthday.

### [ ] Quest 66: Check UmiMatch PermaBan saves the real address in production ~~, then switch it back on~~ (Salem, 2026-12-13)
- **13.047 (Salem BB):** bans are now two 0/1 switches on each member in `database.sqlite` → `users`: `is_permabanned` (whole site: the uHub will
  not open, a black-and-orange notice says "You've been PermaBanned. Please Contact an Admin if you think this is Wrong or a Mistake.") and
  `is_banned_from_umimatch` (the uHub works; the UmiMatch button shows "You've been Banned from UmiMatch. …"). Flip either by hand in
  uhub-sqlite-web (127.0.0.1:8092 through the SSH tunnel) → `users` → set 0 or 1; it takes effect within 30 seconds. Reports → Lift ban sets both
  back to match what is left. User 1 is never banned, even with a switch set to 1 by mistake.
- **13.046 (Salem: "if i accidentally permabanned my own IP or account; how would i unpermaban myself?"):** the admin account (user 1) can
  never be banned and is never checked against bans, so Reports → Lift ban always stays reachable. New: PermaBan never saves the admin's own
  current address (a shared home connection); it bans the account only and says so. Other accounts on a banned address: UmiMatch → Reports →
  PermaBanned → Lift ban. Last resort on the VPS: delete the row from `UmiMatchBans` (uhub-sqlite-web, 127.0.0.1:8092 through an SSH tunnel).
- **13.045 (Salem: "If it works it goes into prod. If it dont it stays disabled."):** it worked in the 13.044 tests, so PermaBan **stays ON**
  for production. The production address check below is still to do after the push.
- **13.044 (Salem: "this time; turn on permaban"):** PermaBan is **ON** again in the code (`PERMABAN_ENABLED = true`, button enabled) and was
  tested in the preview, including the address part (with a made-up public address, since the preview only sees private ones). A new
  **Lift ban** button undoes it. What is left of this quest is the production check below: if production only sees the proxy's address,
  PermaBan still bans the account but saves no address (it never bans a shared private address).
- **Why:** PermaBan bans an account AND the internet address it last used UmiMatch from. The local preview only ever sees private network
  addresses (Docker's), and the code refuses to save those (13.041, `uhub-api/server/client-address.ts`), so it could not be checked there.
  If production also only saw the proxy's address, a PermaBan would save nothing (or, before 13.041's fix, could have banned everyone).
- ~~**Today (13.042):** the PermaBan button is kept but greyed out with a note; the server refuses it too (`PERMABAN_ENABLED = false` in
  `uhub-api/server/umimatch-rules.ts`, scamMessagesButton included). removeUser (account-only ban) works.~~ (out of date: switched on in 13.044)
- **Do:** after the push, sign in to UmiMatch on production from a phone on mobile data, then (read-only) check that `UmiMatchProfiles.last_ip`
  for that test account holds a public address (look at it, don't paste it anywhere). If yes: set `PERMABAN_ENABLED = true`, remove
  `disabled: true` from the PermaBan entry in `UmiMatchView.tsx`, rebuild both, test once on a throwaway account. If no: fix nginx/Apache so the
  real address is passed on (`X-Forwarded-For`), then repeat.
- **Done when:** a test PermaBan in production stores a public address and blocks that address from UmiMatch.

### [ ] Quest 67: More games for UmiMatch matches (Salem, 2026-12-13)
- **Today:** ~~tic-tac-toe only (13.042)~~ — out of date: **13.043 added Make Art Together** (idea 15's cousin: quick doodles, one shared page
  for 10 minutes, once per match; `UmiMatchArt.tsx`). **Salem (13.043): the game is always picked at random — nobody chooses** (so no "pick the
  game" button, ever). Code: `includes/uhub/src/features/umimatch/UmiMatchGames.tsx`; rules in `umimatch-rules.ts` (`GAME_KINDS`, `pickGame`). Every game must: be playable by two people who just met, in turns or short rounds, inside the chat;
  be decided by the server (no cheating from the page); disappear on unmatch; count towards the 90 seconds of play for game matches.
- **20 ideas that are easy to build this way** (turn-based ones are easiest; the realtime ones need the server to run a clock):
  1. Connect Four. 2. Dots and Boxes. 3. Mini Battleship (6×6). 4. Rock-Paper-Scissors, best of 5 (both choose secretly, then reveal).
  5. Hangman (one picks a word, the other guesses). 6. Word chain (next word starts with the last letter, 15-second turns). 7. Memory pairs
  (one shared board, take turns flipping two cards). 8. Snake duel (two snakes on one board; realtime). 9. Pong (realtime). 10. Reversi.
  11. Checkers. 12. Five in a row (Gomoku, 15×15). 13. Mancala. 14. Nim (take 1–3 sticks; whoever takes the last loses). 15. Doodle guess
  (one draws, the other picks the answer from 4 words). 16. Higher or Lower (cards). 17. Twenty questions (yes/no buttons). 18. Code breaker
  (Mastermind with colors). 19. Co-op Sudoku (fill one puzzle together, race the clock as a team). 20. Reaction duel (first to tap when it
  turns green, best of 5).
- **Salem picks** which to build, in what order.

### [ ] Quest 68: Grow the TrafficButton (Salem, 2026-12-13: "once that's up and going we can upgrade it over time")
- **Today (13.042 round 2):** the **Traffic** button in the uHub's top-left quadrant (old "Admin Coming Soon" slot, high-high-high admins;
  ~~WordPress admin bar → Dashboard → Uminion Traffic~~ out of date, Salem: "Not in wordpress") opens a window with page hits and different
  visitors for the past day, week, 30, 90, 180 days and year, plus the last 30 days per day. Code: `wp-content/themes/astra-child/inc/uminion-traffic.php`
  (counting + `/?rest_route=/uminion/v1/traffic`, which checks the uHub login with uhub-api) and `includes/uhub/src/features/hub/TrafficModal.tsx`.
  Only counts are stored; visitors are told apart for one day by a one-way fingerprint deleted after 2 days.
- **Ideas (each needs Salem's OK; some change what we store, so update the privacy policy, Quest 63):** which pages get the most hits; where
  visitors came from (the referring site, e.g. Facebook); busiest hours of the day; how many opened the uHub, UmiMatch, the stores; phone vs
  computer split per period; compare with the period before ("up 12%"); download as a spreadsheet (CSV); a live "visitors right now" count;
  ~~showing it inside the uHub for user 1 as well~~ (done in 13.042 round 2).
- **13.044 (Salem asked for health pages):** the window now has **9 pages with Previous/Next page** (and Go to page): 1 Visitors (as before),
  2 Endpoints + uptime (every API route with status, checks every 5 min, a tester), 3 Errors + logs (why, where, 90 days), 4 Speed, 5 Clicks +
  time on page, 6 Databases (sizes, free space, queries, slow queries, MySQL), 7 Servers (CPU, memory, disk, load), 8 Connections, 9 Growth +
  capacity (month-by-month graphs that keep growing after raw logs delete, rough user limits, what to upgrade next). Every page ends with
  "What to look for". Logs live in their own database `logs.sqlite` (raw 7 days, errors 90 days, daily totals 400 days, monthly totals for good).
  README 13.044.
- ~~**Next ideas for these pages (each needs Salem's OK):** failed log-ins and sign-ups per day (with Quest 29); how fresh the last backup is;
  WooCommerce orders, failed payments and abandoned carts (Part 2); the sign-up funnel (visited → opened uHub → signed up → came back); how many
  come back after 1/7/30 days; email delivery; per-container Docker numbers; an alert (email or push, Quest 65) when a check fails twice in a row.~~
  (out of date: all built in 13.045, below)
- **13.045 (Salem: "lets go ahead and also implement these"):** now **11 pages**. New page 10 **Members + sign-ups** (failed and refused log-ins
  and sign-ups per day, the funnel WordPress visitors → opened the uHub → signed up → came back, and how many come back after 1, 7 and 30 days);
  new page 11 **Store + email** (WooCommerce orders per day/month by status, failed payments, carts left more than an hour, emails sent/failed).
  Endpoints page: **alerts** (a check that fails twice in a row opens an alert, emails the WordPress admin address and puts a red dot on the
  TrafficButton; a later pass closes it with a second email). Databases page: **how old the newest backup is** (+ an "I made a backup today" mark).
  Servers page: **each container** (uhub-api, pantry-api, WordPress, MySQL via WordPress). README 13.045.
- **13.046 (Salem):** pages 12 **UmiMatch** (joining, swipes, matches, messages, games, safety, clicks; 24 hours to 1 year), 13 **MemeBox**
  (votes, favorites, comments, button clicks, views per post, user 3's queue; 24 hours to 1 year) and 14 **Databases + ports** (each database
  up/down, every table + column the code needs, every port and where to change it). Ports also on the Servers page. README 13.046.
- **Still open:** emails only arrive once WordPress can send mail (Quest 73) (it needs an SMTP mail service set up; the preview cannot send at all); push
  alerts wait for Quest 65; the funnel's "visited" step uses WordPress's own visitor count, so it is approximate.

### [ ] Quest 69: Finger, mouse and tablet check of the whole site (Salem, 2026-12-13)
- **Why (Salem):** everything must work with a finger and with a mouse, without a touch being read as a mouse click (or the other way) by accident.
- **Known (13.042):** UmiMatch uses pointer events (one code path for finger, mouse and pen) and was checked at phone and desktop sizes. Not yet
  checked: places that listen for touch AND mouse separately, which can fire twice on some phones: the centre-view dividers in
  `features/hub/BroadcastView.tsx` and the hub file `MainUhubFeatureV001ForMyProfileModal.tsx`, and the MemeBox (`TheMemeBoxImplementation001.jsx`).
  The legacy front page has no touch listeners.
- **Do:** switch those to pointer events; check tap targets are at least ~44 px; check nothing only works on hover; then click through the site on a
  real phone, a tablet and a desktop (and with a mouse on a touch laptop).
- **Done when:** the list of checked screens is written here with any fixes.

### [ ] Quest 72: Tidy the z-index numbers (which layer sits on top) (optional; Salem, 2026-12-13)
- **Why (Salem):** keep everything layered correctly, but with smaller numbers, so it stays manageable as the site grows.
- **Today (13.045):** dialogs and popovers use the browser's top number `2147483647` (8 places; popovers raised in 13.044 so they show over
  dialogs), and about 22 places use `z-[100000]` to `z-[100010]` (the profile modal is `z-[100010]`); the legacy front page and WordPress/Astra
  have their own numbers too.
- **Do:** list every z-index (uHub `src/`, `front-page.php`, the MemeBox, the pantry finder); write one small ladder (for example page 0, sticky
  bars 10, hub 100, windows 200, dialogs 300, popovers/menus 400, toasts 500, the top-most 900) as named CSS variables or Tailwind theme values;
  move everything onto it; then click through every window, menu, popover, toast and the MemeBox over the hub to check nothing is now hidden.
- **Careful:** the uHub sits inside the WordPress page, so its windows must still beat Astra's header and any WooCommerce pop-ups.
- **Done when:** every z-index uses a named step from the ladder and the click-through list is written here.

### ~~Quest 73: Let WordPress send email~~ (out of date, 13.047: moved to Part 2 as "WooCommerce email", after Quest 16, by Salem)

### [ ] Quest 77: `sharp`: what it does, where we use it, and why it keeps "failing" (optional; Salem, 2026-12-13: "Do i need it?")
- **Short answer: yes, production needs it.** `sharp` is the picture tool inside uhub-api. It is installed in the uhub-api Docker image
  (`npm ci` in `uhub-api/Dockerfile`), so it works on the VPS and in the preview. It is only **missing on this Windows computer's local
  `uhub-api/node_modules`**, which is why a few tests stop when they are run outside Docker. Nothing on the live site fails because of it.
- **Where it is used and what for:**
  - `uhub-api/server/media-sanitizer.ts`: checks every MemeBox picture (and comment picture) really is the picture type it claims, turns it the
    right way up, and rewrites it without hidden data (security, Quest 74).
  - `uhub-api/server/picture-assets.ts`: makes the small WebP copies the MemeBox and stores show on screen (the reason the MemeBox doesn't lag;
    the original opens on click).
  - `uhub-api/server/user-photos.ts`: profile/cover photo thumbnails (320 px).
  - `uhub-api/server/umimatch.ts`: checks UmiMatch photos are real pictures, and makes the admin's reaction emojis (96 px WebP).
  - `scripts/make-web-pictures.cjs` and `scripts/make-original-pictures.cjs`: one-off tools that made the site pictures' WebP copies (Quest 44/50).
- **Where it "fails" (local only, never production):**
  - `uhub-api/tests/meme-database.test.mjs`: the comment-picture test stops at `import('sharp')` (13.045 and 13.046: 5 of 6 pass; the earlier
    "Windows file lock" message was this same stop, hiding behind the clean-up).
  - `uhub-api/tests/testing01-migration.test.mjs` and `tests/user-photos.test.mjs`: they import `sharp` at the top, so they cannot start.
  - Earlier sessions also hit it when making test pictures with `sharp` inside the container from a temporary folder (13.045; used ffmpeg instead).
- **Why it is missing locally:** `sharp` downloads a ready-made program for each operating system when it is installed; the local
  `uhub-api/node_modules` was installed without it (the same kind of gap as `sanitize-html`, Quest 56).
- **Options:** run `npm ci` in `uhub-api` on this computer (installs the Windows version; nothing changes for production), or run the tests in
  the production image (Quest 61), or both. Replacing `sharp` is not recommended: it is the fastest, most used picture tool for Node.
- **Pairs with:** Quests 56, 57 and 61.
- **Done when:** the three tests above pass on this computer (or are run in Docker by habit), so `sharp` stops coming up.
- **13.047 (Salem GG):** `npm ci` run in `uhub-api` on this computer (lock file unchanged; `node_modules` is not tracked). `sharp` 0.34.5 and
  `sanitize-html` now load, and the whole test folder passes here: 106 tests, 101 pass, 5 skipped, 0 fail. Done when Salem agrees.

## Part 6: The very last quest (after security)

### [ ] Quest 43: Move content out of the server's private folder into proper, versioned places (4-C)
- **Why last (Salem's choice):** it works fine in production today, so it waits until everything else is done.
- **What:** production WordPress gets several folders from `/root/private-includes` on the VPS (README sections 14–15), so they exist only on the server, outside git:
  - `includes/` (legacy UnionRadio PHP endpoints, `db.Conn.Ver01.php`, and theme images such as `ReportABugImage001.png`, `ShareToSocialsBanner002.01.png`);
  - `StoreProductsAndImagery/`, `uploads/`, `uploadsSecondary/`, `URTesting001/`.

  Problems this causes:
  - The repo copies of the `includes/*.php` files may differ from what's live.
  - The local preview is missing the `/includes` images (13.010), so it can't fully match production.
  - A server loss would depend entirely on backups of that folder.
- **Plan:**
  1. Take an inventory (with Salem, on the VPS) of what's in each folder: code, images, or user uploads.
  2. **Code and theme images** go into the repo, so they're versioned and the preview matches production. Compare the server copies with the repo copies first and keep the live versions.
  3. **Credentials never go into the repo. It's public.** `db.Conn.Ver01.php` reads its values from environment variables instead (Quest 27 pattern), and the file itself can then live in git.
  4. **User uploads and large media** (store imagery, uploads, URTesting) move into named Docker volumes, included in the automatic backups (Quest 20), instead of a hand-managed host folder.
  5. Update `docker-compose.yml`, the Dockerfile and README sections 14–15, and test in the preview first.
  6. Only after production works without them, retire the old mounts. Keep `/root/private-includes` itself until Salem decides, and never delete it as part of a deploy.
- **Done when:** production no longer depends on hand-managed files in `/root/private-includes`, the preview matches production, and no secret is in git.
